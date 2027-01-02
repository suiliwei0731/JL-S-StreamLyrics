# -*- coding: utf-8 -*-
"""Authenticated JSON and binary client for the bundled WordPress service."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request


DEFAULT_SERVICE_BASE = os.environ.get(
    "JLS_API_BASE_URL", "https://jls.tonggao123.com/wp-json/jls/v1"
)


class ServiceError(Exception):
    def __init__(self, code, message, status=0, retryable=False, data=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = int(status or 0)
        self.retryable = bool(retryable)
        self.data = data if isinstance(data, dict) else {}


class ServiceApi:
    def __init__(self, base_url=None, opener=None, timeout=8):
        self.base_url = str(base_url or DEFAULT_SERVICE_BASE).rstrip("/")
        parsed = urllib.parse.urlparse(self.base_url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("service base URL must be http(s)")
        self._opener = opener or urllib.request.urlopen
        self.timeout = timeout

    def _url(self, path, query=None):
        url = self.base_url + "/" + str(path).lstrip("/")
        if query:
            url += "?" + urllib.parse.urlencode(query)
        return url

    @staticmethod
    def _headers(auth=None, json_body=False, user_agent=True):
        headers = {}
        if user_agent:
            headers["User-Agent"] = "JL-S-StreamLyrics"
        if json_body:
            headers["Content-Type"] = "application/json"
        if isinstance(auth, dict) and auth.get("device_token") and auth.get("binding_id"):
            headers["Authorization"] = "Bearer " + str(auth["device_token"])
            headers["X-JLS-Binding"] = str(auth["binding_id"])
        return headers

    @staticmethod
    def _error_from_body(raw, status):
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            body = {}
        error = body.get("error") if isinstance(body, dict) else None
        if isinstance(error, dict):
            return ServiceError(
                error.get("code") or "service_error",
                error.get("message") or "服务器返回错误，请稍后重试。",
                status,
                bool(error.get("retryable")) or status == 429 or status >= 500,
                body.get("data"),
            )
        return ServiceError(
            "service_error",
            "服务器返回错误，请稍后重试。",
            status,
            status == 429 or status >= 500,
        )

    def request_json(self, method, path, payload=None, auth=None, timeout=None):
        data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            self._url(path),
            data=data,
            headers=self._headers(auth, json_body=data is not None),
            method=method.upper(),
        )
        try:
            with self._opener(request, timeout=timeout or self.timeout) as response:
                raw = response.read(4 * 1024 * 1024 + 1)
        except urllib.error.HTTPError as exc:
            try:
                raw = exc.read(1024 * 1024)
            finally:
                exc.close()
            raise self._error_from_body(raw, exc.code) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ServiceError("network", "网络连接失败，请稍后重试。", retryable=True) from exc
        if len(raw) > 4 * 1024 * 1024:
            raise ServiceError("invalid_response", "服务器响应过大。")
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise ServiceError("invalid_response", "服务器返回了无法识别的数据。", retryable=True) from exc
        if not isinstance(body, dict) or not isinstance(body.get("ok"), bool):
            raise ServiceError("invalid_response", "服务器响应格式不正确。", retryable=True)
        if not body["ok"]:
            error = body.get("error") if isinstance(body.get("error"), dict) else {}
            raise ServiceError(
                error.get("code") or "service_error",
                error.get("message") or "请求失败，请稍后重试。",
                400,
                bool(error.get("retryable")),
                body.get("data"),
            )
        return body.get("data")

    def activate(self, payload):
        return self.request_json("POST", "/activate", payload)

    def sync(self, auth):
        return self.request_json("POST", "/license/sync", {}, auth)

    def catalog(self, page, per_page, auth=None):
        query = "?page=%d&per_page=%d" % (int(page), int(per_page))
        return self.request_json("GET", "/catalog" + query, auth=auth)

    def package_info(self, skin_id, auth=None, timeout=6):
        return self.request_json("GET", "/skins/%d/package-info" % int(skin_id), auth=auth, timeout=timeout)

    def events(self, items, auth=None):
        result = self.request_json("POST", "/events", {"events": items}, auth)
        return result.get("items", []) if isinstance(result, dict) else []

    def download_package(self, skin_id, expected_sha, destination, auth=None, timeout=15):
        request = urllib.request.Request(
            self._url("/skins/%d/package" % int(skin_id), {"sha256": expected_sha}),
            headers=self._headers(auth),
            method="GET",
        )
        target = str(destination)
        try:
            with self._opener(request, timeout=timeout) as response, open(target, "wb") as output:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)
        except urllib.error.HTTPError as exc:
            try:
                raw = exc.read(1024 * 1024)
            finally:
                exc.close()
            try:
                os.remove(target)
            except OSError:
                pass
            raise self._error_from_body(raw, exc.code) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            try:
                os.remove(target)
            except OSError:
                pass
            raise ServiceError("network", "皮肤下载失败，请检查网络后重试。", retryable=True) from exc
        return target
