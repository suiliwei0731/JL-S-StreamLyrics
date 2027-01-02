# -*- coding: utf-8 -*-
"""Background activation, periodic synchronization, and offline entitlement state."""
import os
import secrets
import threading
import time
import uuid
from datetime import datetime, timezone

from core.service_api import ServiceError
from licensing.protection import ProtectedJsonStore, ProtectionUnavailable

_ACTIVE_STATES = {"active", "offline_active"}


def _timestamp(value):
    if not isinstance(value, str) or not value:
        return 0.0
    try:
        return datetime.strptime(value, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return 0.0


def _normalize_code(code):
    return "".join(ch for ch in str(code or "").upper() if ch not in " -\t\r\n")


class LicenseService:
    def __init__(self, api, device, store=None, credential_path=None, pending_path=None,
                 entitlement_path=None, app_version="", on_change=None, analytics_enabled=None,
                 now=None, start_thread=True):
        self.api = api
        self.device = device
        self.paths = {
            "credential": credential_path,
            "pending": pending_path,
            "entitlement": entitlement_path,
        }
        self.app_version = app_version
        self.on_change = on_change or (lambda _reason: None)
        self.analytics_enabled = analytics_enabled or (lambda: True)
        self.now = now or time.time
        self.lock = threading.RLock()
        self._event = threading.Event()
        self._closed = False
        self._thread = None
        self._event_queue = None
        self._credential = {}
        self._pending = {}
        self._entitlement = {}
        self._blocked_code = ""
        self._last_error = ""
        self._network_error = False
        self._busy = ""
        self._last_sync_attempt = 0.0
        self._storage_available = True
        try:
            self.store = store or ProtectedJsonStore()
            self._load()
        except ProtectionUnavailable:
            self.store = None
            self._storage_available = False
            self._last_error = "当前系统不支持安全凭据存储。"
        if start_thread:
            self.start()

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._run, name="jls-license", daemon=True)
        self._thread.start()

    def _load(self):
        self._credential = self.store.read(self.paths["credential"], {}) or {}
        self._pending = self.store.read(self.paths["pending"], {}) or {}
        self._entitlement = self.store.read(self.paths["entitlement"], {}) or {}
        self._blocked_code = str(self._entitlement.get("blocked_code") or "")

    def set_event_queue(self, queue):
        self._event_queue = queue

    def close(self):
        self._closed = True
        self._event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=1.0)

    def _persist(self, kind, value):
        if not self.store:
            raise ProtectionUnavailable("secure storage unavailable")
        self.store.write(self.paths[kind], value)

    def _run(self):
        initial = True
        last_flush = 0.0
        while not self._closed:
            if initial:
                initial = False
                if self._pending and not self._busy:
                    self._start_activation(self._pending.get("code"), pending=self._pending)
                elif self._credential:
                    self.refresh()
            if self._event_queue and self.now() - last_flush >= 30:
                last_flush = self.now()
                self._event_queue.flush_once()
            with self.lock:
                snapshot = self._entitlement.get("snapshot") or {}
                interval = max(300, int(snapshot.get("sync_hours") or 6) * 3600)
                credential_active = bool(self._credential)
            if credential_active and self.now() - self._last_sync_attempt >= interval and not self._busy:
                self.refresh()
            self._event.wait(15.0)
            self._event.clear()

    def activate(self, code):
        normalized = _normalize_code(code)
        if not normalized:
            with self.lock:
                self._last_error = "请输入激活码。"
            return False
        with self.lock:
            if self._busy == "activate":
                return False
            if self._pending and _normalize_code(self._pending.get("code")) != normalized:
                self._pending = {}
                if self.store:
                    self.store.remove(self.paths["pending"])
        self._start_activation(normalized)
        return True

    def _start_activation(self, code, pending=None):
        if not code:
            return
        with self.lock:
            self._busy = "activate"
            self._last_error = ""
        if not pending:
            pending = {
                "code": code,
                "request_id": str(uuid.uuid4()),
                "device_token": secrets.token_hex(32),
                "app_version": self.app_version,
                **self.device.activation_fields(),
            }
        else:
            pending = {
                **pending,
                "app_version": self.app_version,
                **self.device.activation_fields(),
            }
        with self.lock:
            self._pending = pending
        try:
            self._persist("pending", pending)
        except Exception as exc:
            with self.lock:
                self._busy = ""
                self._storage_available = False
                self._last_error = str(exc) or "无法安全保存激活信息。"
            return
        threading.Thread(target=self._activate_worker, args=(pending,), daemon=True).start()

    def _activate_worker(self, pending):
        try:
            snapshot = self.api.activate({
                "code": pending["code"],
                "fingerprint": pending["fingerprint"],
                "install_id": pending["install_id"],
                "request_id": pending["request_id"],
                "device_token": pending["device_token"],
                "app_version": pending["app_version"],
            })
            credential = {
                "device_token": pending["device_token"],
                "binding_id": snapshot["binding_id"],
                "license_id": snapshot["license_id"],
                "install_id": pending["install_id"],
            }
            entitlement = {
                "snapshot": snapshot,
                "synced_epoch": self.now(),
                "blocked_code": "",
            }
            self._persist("credential", credential)
            self._persist("entitlement", entitlement)
            if self.store:
                self.store.remove(self.paths["pending"])
            with self.lock:
                self._credential = credential
                self._entitlement = entitlement
                self._pending = {}
                self._blocked_code = ""
                self._last_error = ""
                self._network_error = False
        except ServiceError as exc:
            with self.lock:
                self._last_error = exc.message
                if not exc.retryable and self.store:
                    self._pending = {}
                    self.store.remove(self.paths["pending"])
        except Exception:
            with self.lock:
                self._last_error = "激活信息保存失败，请稍后重试。"
        finally:
            with self.lock:
                self._busy = ""
            self.on_change("license")
            self._event.set()

    def refresh(self):
        with self.lock:
            if not self._credential or self._busy:
                return False
            self._busy = "sync"
            self._last_sync_attempt = self.now()
        threading.Thread(target=self._sync_worker, args=(dict(self._credential),), daemon=True).start()
        return True

    def _sync_worker(self, credential):
        try:
            snapshot = self.api.sync(credential)
            entitlement = {
                "snapshot": snapshot,
                "synced_epoch": self.now(),
                "blocked_code": "",
            }
            self._persist("entitlement", entitlement)
            with self.lock:
                self._entitlement = entitlement
                self._blocked_code = ""
                self._last_error = ""
                self._network_error = False
        except ServiceError as exc:
            with self.lock:
                self._last_error = exc.message
                if exc.code in ("unauthorized", "binding_revoked"):
                    self._blocked_code = "binding_revoked"
                elif exc.code in ("license_expired", "license_disabled"):
                    self._blocked_code = exc.code
                self._network_error = exc.code == "network" or exc.status >= 500 or exc.retryable
                if self._blocked_code and self.store:
                    entitlement = dict(self._entitlement)
                    entitlement["blocked_code"] = self._blocked_code
                    self._entitlement = entitlement
                    self._persist("entitlement", entitlement)
        except Exception:
            with self.lock:
                self._last_error = "授权同步失败，继续使用上次有效状态。"
                self._network_error = True
        finally:
            with self.lock:
                self._busy = ""
            self.on_change("license")
            self._event.set()

    def _effective(self):
        snapshot = self._entitlement.get("snapshot") or {}
        now = self.now()
        if not self._credential or not snapshot:
            return "unactivated", False
        if now > _timestamp(snapshot.get("expires_at")):
            return "expired", False
        if self._blocked_code == "license_disabled":
            return "disabled", False
        if self._blocked_code in ("license_expired",):
            return "expired", False
        if self._blocked_code in ("binding_revoked", "unauthorized"):
            return "revoked", False
        offline_until = _timestamp(snapshot.get("offline_until"))
        if offline_until and now <= offline_until:
            return ("offline_active" if self._network_error else "active"), True
        return "offline_expired", False

    def effective_allowed_ids(self):
        with self.lock:
            status, effective = self._effective()
            if not effective:
                return set()
            return {int(value) for value in (self._entitlement.get("snapshot", {}).get("allowed_skin_ids") or [])}

    def can_use(self, item):
        if not isinstance(item, dict):
            return False
        access = item.get("access_type")
        if access == "free":
            return True
        try:
            skin_id = int(item.get("skin_id", item.get("id")))
        except (TypeError, ValueError):
            return False
        return skin_id in self.effective_allowed_ids()

    def auth(self):
        with self.lock:
            _status, effective = self._effective()
            if not effective or not self._credential:
                return None
            return dict(self._credential)

    def current_credential(self):
        with self.lock:
            return dict(self._credential) if self._credential else None

    def state(self):
        with self.lock:
            status, effective = self._effective()
            snapshot = self._entitlement.get("snapshot") or {}
            return {
                "status": status,
                "effective": effective,
                "level_id": snapshot.get("level_id"),
                "license_number": snapshot.get("license_number") or "",
                "level_name": snapshot.get("level_name") or "",
                "activated_at": snapshot.get("activated_at") or "",
                "expires_at": snapshot.get("expires_at") or "",
                "valid_days": int(snapshot.get("valid_days") or 0),
                "used_devices": int(snapshot.get("used_devices") or 0),
                "max_devices": int(snapshot.get("max_devices") or 0),
                "offline_until": snapshot.get("offline_until") or "",
                "allowed_skin_ids": sorted(self.effective_allowed_ids()) if effective else [],
                "online": not self._network_error,
                "message": self._last_error,
                "busy": self._busy,
                "secure_storage": self._storage_available,
                "pending": bool(self._pending),
                "has_credentials": bool(self._credential),
            }

    def remove_local(self):
        """Remove this computer's credential only; never calls a server unbind endpoint."""
        with self.lock:
            self._credential = {}
            self._pending = {}
            self._entitlement = {}
            self._blocked_code = ""
            self._last_error = ""
            self._network_error = False
            if self.store:
                for path in self.paths.values():
                    if path:
                        self.store.remove(path)
        self.on_change("license")
        self._event.set()
