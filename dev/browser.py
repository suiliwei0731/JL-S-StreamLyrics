# -*- coding: utf-8 -*-
"""Run with python3 dev/browser.py. Only serve the local console and preview actions."""
import json
import mimetypes
import ssl
import sys
import urllib.request
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from _version import VERSION
from app_paths import DATA_DIR, FRONTEND_DIR
from core import ipc
from core.service_api import ServiceApi
from licensing.device import DeviceIdentity
from licensing.service import LicenseService
from skins.service import SkinService

HERE = Path(__file__).resolve().parent
ROOT = Path(FRONTEND_DIR).resolve()
ADDRESS = ("127.0.0.1", 8877)
HOST = "%s:%d" % ADDRESS
ORIGIN = "http://" + HOST


class SessionStore:
    def __init__(self):
        self.values = {}

    def read(self, key, default):
        return self.values.get(key, default)

    def write(self, key, value):
        self.values[key] = value

    def remove(self, key):
        self.values.pop(key, None)


class Preview:
    def __init__(self, api, directory):
        directory.mkdir(parents=True, exist_ok=True)
        identity = str(directory / "install.json")
        device = DeviceIdentity(identity, platform="preview")
        if ipc.read_json(identity, {}).get("install_id") != device.install_id:
            raise RuntimeError("无法保存联调设备标识，已停止启动。")
        self.lock = threading.Lock()
        self.license = LicenseService(
            api, device, store=SessionStore(), credential_path="credential",
            pending_path="pending", entitlement_path="entitlement", app_version=VERSION,
            on_change=lambda _: self.skins.refresh_catalog_async(), start_thread=False,
        )
        self.skins = SkinService(
            api, self.license, bundled_dir=directory / "empty", start_thread=False,
            catalog_path=directory / "catalog.json", installed_path=directory / "installed.json",
            releases_dir=directory / "releases", downloads_dir=directory / "downloads",
            staging_dir=directory / "staging", previews_dir=directory / "previews",
        )
        self.skins.start()

    def action(self, name, code):
        with self.lock:
            member = self.license.state()
            if name == "state":
                return dict(member=member, motion_effects=self.skins.effects(),
                            skin_service=self.skins.service_state(), version=VERSION)
            if name == "catalog":
                self.skins.refresh_catalog_async()
                return dict(started=True)
            if member["busy"]:
                return dict(started=False, message="正在处理上一次请求。")
            if name == "activate" and isinstance(code, str) and 0 < len(code) <= 256:
                return dict(started=self.license.activate(code))
            if name == "sync":
                return dict(started=self.license.refresh())
            if name == "remove":
                self.license.remove_local()
                return dict(started=True)
            raise ValueError()


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def reply(self, body, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' https: data:; "
                         "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.send_error(403)
        path = urlsplit(self.path).path
        if path in ("/", "/console.html"):
            html = (ROOT / "console.html").read_text(encoding="utf-8")
            html = html.replace('<script src="js/console.js">', '<script src="browser.js"></script>\n<script src="js/console.js">')
            return self.reply(html.encode(), "text/html; charset=utf-8")
        if path == "/browser.js":
            return self.reply((HERE / "browser.js").read_bytes(), "text/javascript")
        file = (ROOT / path.lstrip("/")).resolve()
        if not file.is_relative_to(ROOT) or not file.is_file() or file.suffix not in {
            ".js", ".css", ".png", ".jpg", ".svg", ".ico", ".webp", ".woff2",
        }:
            return self.send_error(404)
        self.reply(file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")

    def do_POST(self):
        if (self.headers.get("Host") != HOST or self.headers.get("Origin") != ORIGIN
                or self.path != "/preview" or self.headers.get_content_type() != "application/json"):
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                raise ValueError()
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError()
            result = self.server.preview.action(data.get("action"), data.get("code"))
        except ValueError:
            return self.send_error(400)
        self.reply(json.dumps(result, ensure_ascii=False).encode(), "application/json")


if __name__ == "__main__":
    # Some python.org macOS installations have no configured CA bundle.
    context = ssl.create_default_context()
    if sys.platform == "darwin" and not context.get_ca_certs():
        context.load_verify_locations(cafile="/etc/ssl/cert.pem")
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context))
    api = ServiceApi(opener=opener.open)
    if urlsplit(api.base_url).scheme != "https":
        sys.exit("浏览器联调需要 HTTPS 服务地址。")
    with ThreadingHTTPServer(ADDRESS, Handler) as server:
        server.preview = Preview(api, Path(DATA_DIR) / "browser-preview")
        print(f"浏览器联调 {ORIGIN}/  后端 {api.base_url}  按 Ctrl+C 停止", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
