# -*- coding: utf-8 -*-
"""Background catalog sync and apply-time download/update orchestration."""
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from app_paths import (
    BUNDLED_SKINS_DIR,
    FRONTEND_DIR,
    SKIN_CATALOG_PATH,
    SKIN_DOWNLOADS_DIR,
    SKIN_INSTALLED_PATH,
    SKIN_PREVIEWS_DIR,
    SKIN_RELEASES_DIR,
    SKIN_STAGING_DIR,
)
from core import ipc
from core.service_api import ServiceError
from skins import installer


def _utc_epoch(value):
    try:
        return datetime.strptime(value, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    except (TypeError, ValueError):
        return 0.0


def _display_time(value):
    try:
        parsed = datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
    except (TypeError, ValueError):
        return ""
    return parsed.strftime("%Y.%m.%d %H:%M")


class SkinService:
    def __init__(self, api, license_service, app_version="", bundled_dir=BUNDLED_SKINS_DIR,
                 runtime_motion_dir=None, frontend_dir=FRONTEND_DIR,
                 catalog_path=SKIN_CATALOG_PATH, installed_path=SKIN_INSTALLED_PATH,
                 releases_dir=SKIN_RELEASES_DIR, downloads_dir=SKIN_DOWNLOADS_DIR,
                 staging_dir=SKIN_STAGING_DIR, previews_dir=SKIN_PREVIEWS_DIR,
                 on_apply=None, event_queue=None, get_current=None, start_thread=True):
        self.api = api
        self.license = license_service
        self.app_version = app_version
        self.bundled_dir = Path(bundled_dir)
        self.frontend_dir = Path(frontend_dir)
        self.runtime_motion_dir = Path(runtime_motion_dir or (self.frontend_dir / "motion"))
        self.catalog_path = str(catalog_path)
        self.installed_path = str(installed_path)
        self.releases_dir = Path(releases_dir)
        self.downloads_dir = Path(downloads_dir)
        self.staging_dir = Path(staging_dir)
        self.previews_dir = Path(previews_dir)
        self.on_apply = on_apply or (lambda _skin_id: None)
        self.event_queue = event_queue
        self.get_current = get_current or (lambda: 0)
        self.lock = threading.RLock()
        self._catalog = {}
        self._installed = {}
        self._fallbacks = []
        self._fallback_by_id = {}
        self._catalog_error = ""
        self._job = {}
        self._sync_busy = False
        self._closed = False
        self._thread = None
        self._wake = threading.Event()
        for directory in (self.downloads_dir, self.staging_dir, self.releases_dir, self.previews_dir):
            directory.mkdir(parents=True, exist_ok=True)
        self._load_state()
        self.ensure_fallbacks()
        if start_thread:
            self.start()

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._run_catalog, name="jls-skin-catalog", daemon=True)
        self._thread.start()

    def _load_state(self):
        manifest = ipc.read_json(str(self.bundled_dir / "manifest.json"), {})
        skins = manifest.get("skins") if isinstance(manifest, dict) else []
        self._fallbacks = [entry for entry in skins if isinstance(entry, dict) and str(entry.get("skin_id", "")).isdigit()] if isinstance(skins, list) else []
        self._fallback_by_id = {int(entry["skin_id"]): entry for entry in self._fallbacks}
        catalog = ipc.read_json(self.catalog_path, {})
        items = catalog.get("items") if isinstance(catalog, dict) else []
        self._catalog = {
            "binding_id": catalog.get("binding_id") if isinstance(catalog, dict) else None,
            "fetched_epoch": float(catalog.get("fetched_epoch") or 0) if isinstance(catalog, dict) else 0,
            "items": items if isinstance(items, list) else [],
        }
        installed = ipc.read_json(self.installed_path, {})
        records = installed.get("installs") if isinstance(installed, dict) else {}
        self._installed = records if isinstance(records, dict) else {}

    def close(self):
        self._closed = True
        self._wake.set()

    def ensure_fallbacks(self):
        changed = False
        for entry in self._fallbacks:
            skin_id = int(entry["skin_id"])
            sha = str(entry.get("sha256") or "")
            size = int(entry.get("package_size") or 0)
            current = self._installed.get(str(skin_id))
            if isinstance(current, dict) and current.get("sha256") == sha and self._release_exists(skin_id, sha):
                continue
            result = installer.install_package(
                self.bundled_dir / str(entry["file"]), sha, size, skin_id,
                self.releases_dir, self.staging_dir, self.runtime_motion_dir,
            )
            self._installed[str(skin_id)] = self._install_record(result, self._fallback_item(entry))
            changed = True
        if changed:
            self._save_installed()

    def _release_exists(self, skin_id, sha):
        root = self.releases_dir / str(int(skin_id)) / str(sha) / "motion"
        return (root / str(int(skin_id)) / "effect.json").is_file() and (root / "sdk" / "jl-sdk.js").is_file()

    @staticmethod
    def _install_record(result, item):
        return {
            "skin_id": result.skin_id,
            "name": item.get("name") or str(result.skin_id),
            "author": item.get("author") or "",
            "sha256": result.sha256,
            "package_size": result.package_size,
            "installed_epoch": time.time(),
        }

    def _save_installed(self):
        with self.lock:
            payload = {"schema_version": 1, "installs": dict(self._installed)}
        if not ipc.atomic_write_json(self.installed_path, payload, indent=2):
            raise OSError("unable to write installed skin index")

    def _fallback_item(self, entry):
        return {
            "skin_id": int(entry["skin_id"]),
            "name": entry.get("name") or str(entry["skin_id"]),
            "author": entry.get("author") or "",
            "description": entry.get("description") or "",
            "access_type": entry.get("access_type") or "free",
            "state": 1,
            "style_name": entry.get("style") or "",
            "is_new": bool(entry.get("is_new")),
            "is_hot": bool(entry.get("is_hot")),
            "created_at": entry.get("created_at") or "",
            "size": entry.get("size") or [672, 378],
            "thumb_url": None,
            "preview_url": None,
            "sha256": entry.get("sha256"),
            "package_size": int(entry.get("package_size") or 0),
        }

    def _server_items(self):
        binding = (self.license.auth() or {}).get("binding_id")
        with self.lock:
            # A previously public skin may now be private. Never reuse a different binding's list.
            if self._catalog.get("binding_id") != binding:
                return []
            items = [dict(item) for item in self._catalog.get("items", []) if isinstance(item, dict)]
        return [
            item for item in items
            if item.get("access_type") in ("free", "level")
            or (item.get("access_type") == "license" and binding
                and item.get("can_use") is True and self.license.can_use(item))
        ]

    def _items_with_fallbacks(self):
        items = self._server_items()
        by_id = {}
        for item in items:
            try:
                by_id[int(item["skin_id"])] = item
            except (KeyError, TypeError, ValueError):
                continue
        for entry in self._fallbacks:
            skin_id = int(entry["skin_id"])
            if skin_id not in by_id:
                by_id[skin_id] = self._fallback_item(entry)
        return list(by_id.values())

    def _find_item(self, skin_id):
        for item in self._items_with_fallbacks():
            if int(item.get("skin_id") or 0) == int(skin_id):
                return item
        return None

    def _preview_url(self, item, bundled_entry=None):
        skin_id = int(item["skin_id"])
        if bundled_entry and bundled_entry.get("preview"):
            path = self.bundled_dir / str(bundled_entry["preview"])
            if path.is_file():
                return path.resolve().as_uri()
        cached = self.previews_dir / ("%d.png" % skin_id)
        if cached.is_file():
            return cached.resolve().as_uri()
        for key in ("thumb_url", "preview_url"):
            value = item.get(key)
            if isinstance(value, str) and value.startswith(("http://", "https://")):
                return value
        return ""

    def effects(self):
        with self.lock:
            installed = {key: dict(value) for key, value in self._installed.items() if isinstance(value, dict)}
            job = dict(self._job)
        items = []
        for item in self._items_with_fallbacks():
            try:
                skin_id = int(item.get("skin_id"))
            except (TypeError, ValueError):
                continue
            access = item.get("access_type") or "free"
            can_use = self.license.can_use(item)
            if access == "license" and not can_use:
                continue
            record = installed.get(str(skin_id))
            installed_ok = bool(record and self._release_exists(skin_id, record.get("sha256")))
            latest_sha = str(item.get("sha256") or "")
            update_available = bool(installed_ok and latest_sha and record.get("sha256") != latest_sha)
            state = "installed" if installed_ok else "not_installed"
            if not can_use:
                state = "locked"
            elif update_available:
                state = "update_available"
            if job.get("skin_id") == skin_id and job.get("state"):
                state = job["state"]
            created = str(item.get("created_at") or "")
            size = item.get("size") or [672, 378]
            w, h = int(size[0]), int(size[1])
            items.append({
                **item,
                "id": str(skin_id),
                "skin_id": skin_id,
                "name": item.get("name") or str(skin_id),
                "author": item.get("author") or "",
                "price": 0.0 if access == "free" else 1.0,
                "style": item.get("style_name") or "",
                "tags": [],
                "uploaded_at": _display_time(created),
                "upload_ts": _utc_epoch(created),
                "recommended": bool(item.get("is_hot")),
                "is_new": bool(item.get("is_new")),
                "orientation": "portrait" if h > w else "landscape",
                "can_use": can_use,
                "can_download": bool(can_use and latest_sha and item.get("package_size")),
                "skin_state": state,
                "installed": installed_ok,
                "update_available": update_available,
                "installed_sha256": record.get("sha256") if record else None,
                "preview_url": self._preview_url(item, self._fallback_by_id.get(skin_id)),
                "job_message": job.get("message", "") if job.get("skin_id") == skin_id else "",
            })
        return items

    def refresh_catalog_async(self):
        self._wake.set()

    def service_state(self):
        with self.lock:
            return {
                "syncing": self._sync_busy,
                "error": self._catalog_error,
                "bundled_ids": [int(item["skin_id"]) for item in self._fallbacks],
            }

    def _run_catalog(self):
        while not self._closed:
            # Clear before fetching so a license change during the request queues another pass.
            self._wake.clear()
            self._sync_catalog()
            if self.event_queue:
                self.event_queue.flush_once()
            if not self._closed:
                self._wake.wait(15 * 60)

    def _sync_catalog(self):
        with self.lock:
            if self._sync_busy:
                return
            self._sync_busy = True
        try:
            auth = self.license.auth()
            items = []
            page = 1
            while page <= 20:
                response = self.api.catalog(page, 100, auth)
                current = response.get("items") if isinstance(response, dict) else None
                if not isinstance(current, list):
                    raise ServiceError("invalid_response", "皮肤目录格式不正确。")
                items.extend(item for item in current if isinstance(item, dict))
                total = int(response.get("total") or len(items))
                if len(items) >= total or not current:
                    break
                page += 1
            if auth != self.license.auth():
                self.refresh_catalog_async()
                return
            catalog = {"binding_id": (auth or {}).get("binding_id"),
                       "fetched_epoch": time.time(), "items": items}
            if not ipc.atomic_write_json(self.catalog_path, catalog, indent=2):
                raise OSError("unable to save catalog")
            with self.lock:
                self._catalog = catalog
                self._catalog_error = ""
        except (ServiceError, OSError) as exc:
            with self.lock:
                self._catalog_error = getattr(exc, "message", str(exc))
        finally:
            with self.lock:
                self._sync_busy = False

    def request_apply(self, skin_id):
        try:
            skin_id = int(skin_id)
        except (TypeError, ValueError):
            return False
        item = self._find_item(skin_id)
        if not item:
            with self.lock:
                self._job = {"skin_id": skin_id, "state": "error", "message": "皮肤不存在或尚未同步。"}
            return False
        if not self.license.can_use(item):
            with self.lock:
                self._job = {"skin_id": skin_id, "state": "locked", "message": "当前激活码没有使用这套皮肤的权限。"}
            return False
        with self.lock:
            if self._job.get("state") in ("checking", "downloading", "verifying", "applying"):
                return False
            self._job = {"skin_id": skin_id, "state": "checking", "message": "正在检查服务器最新版…"}
        threading.Thread(target=self._apply_worker, args=(skin_id, item), daemon=True).start()
        return True

    def _set_job(self, skin_id, state, message):
        with self.lock:
            self._job = {"skin_id": int(skin_id), "state": state, "message": message}

    def _update_cached_package(self, skin_id, sha, size):
        with self.lock:
            changed = False
            for item in self._catalog.get("items", []):
                if int(item.get("skin_id") or 0) == int(skin_id):
                    item["sha256"] = sha
                    item["package_size"] = int(size)
                    changed = True
                    break
            if changed:
                ipc.atomic_write_json(self.catalog_path, self._catalog, indent=2)

    def _apply_local(self, skin_id, item):
        if not self._release_exists(skin_id, self._installed[str(skin_id)]["sha256"]):
            raise installer.SkinPackageError("本地皮肤文件不完整，请联网重新下载。")
        self._set_job(skin_id, "applying", "正在应用皮肤…")
        self.on_apply(skin_id)
        self._set_job(skin_id, "installed", "皮肤已应用。")

    def _apply_worker(self, skin_id, item):
        auth = self.license.auth() if item.get("access_type") != "free" else None
        installed = self._installed.get(str(skin_id))
        try:
            try:
                info = self.api.package_info(skin_id, auth=auth)
                sha = str(info.get("sha256") or "")
                size = int(info.get("size") or 0)
                if len(sha) != 64 or size < 1:
                    raise ServiceError("invalid_response", "皮肤包信息不完整。")
            except ServiceError as exc:
                if exc.code == "network" and isinstance(installed, dict):
                    self._apply_local(skin_id, item)
                    if self.event_queue:
                        self.event_queue.record("skin_applied", skin_id)
                    return
                raise
            self._update_cached_package(skin_id, sha, size)
            if isinstance(installed, dict) and installed.get("sha256") == sha and self._release_exists(skin_id, sha):
                self._apply_local(skin_id, item)
                if self.event_queue:
                    self.event_queue.record("skin_applied", skin_id)
                return
            self._set_job(skin_id, "downloading", "正在下载最新版皮肤…")
            part = self.downloads_dir / ("%d-%s.part" % (skin_id, sha[:12]))
            try:
                self.api.download_package(skin_id, sha, part, auth=auth)
                self._set_job(skin_id, "verifying", "正在校验并安装皮肤…")
                result = installer.install_package(
                    part, sha, size, skin_id, self.releases_dir, self.staging_dir, self.runtime_motion_dir
                )
            finally:
                try:
                    part.unlink()
                except OSError:
                    pass
            with self.lock:
                self._installed[str(skin_id)] = self._install_record(result, item)
                self._save_installed()
            self._apply_local(skin_id, item)
            if self.event_queue:
                self.event_queue.record("skin_applied", skin_id)
        except ServiceError as exc:
            self._set_job(skin_id, "error", exc.message)
        except installer.SkinPackageError as exc:
            self._set_job(skin_id, "error", str(exc))
        except OSError:
            self._set_job(skin_id, "error", "皮肤安装失败，请检查用户数据目录权限。")
        except Exception:
            self._set_job(skin_id, "error", "皮肤安装失败，请稍后重试。")

    def reconcile_access(self):
        try:
            current = int(self.get_current() or 0)
        except (TypeError, ValueError):
            current = 0
        if not self._fallbacks:
            return current
        fallback = int(self._fallbacks[0]["skin_id"])
        if current:
            item = self._find_item(current)
            if item and self.license.can_use(item):
                return current
        if current != fallback:
            self._apply_local(fallback, self._fallback_item(self._fallbacks[0]))
            return fallback
        return current
