# -*- coding: utf-8 -*-
"""Bounded, retryable queue for the two approved usage events."""
import threading
import time
import uuid
from datetime import datetime, timezone

from core import ipc
from core.service_api import ServiceError

MAX_EVENTS = 500
MAX_AGE_SECONDS = 7 * 24 * 60 * 60


class EventQueue:
    def __init__(self, path, device, app_version, enabled, api, auth_provider, now=None):
        self.path = path
        self.device = device
        self.app_version = app_version
        self.enabled = enabled
        self.api = api
        self.auth_provider = auth_provider
        self.now = now or time.time
        self.lock = threading.Lock()

    def _load(self):
        raw = ipc.read_json(self.path, {})
        items = raw.get("events") if isinstance(raw, dict) else None
        return items if isinstance(items, list) else []

    def _prune(self, items):
        cutoff = self.now() - MAX_AGE_SECONDS
        valid = [item for item in items if isinstance(item, dict) and float(item.get("_created_epoch") or 0) >= cutoff]
        return valid[-MAX_EVENTS:]

    def record(self, event_name, skin_id=None):
        if not self.enabled():
            return None
        if event_name not in ("app_started", "skin_applied"):
            return None
        credential = self.auth_provider() or {}
        created = self.now()
        item = {
            "event_id": str(uuid.uuid4()),
            "event_name": event_name,
            "create_at": datetime.fromtimestamp(created, timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
            "install_id": self.device.install_id,
            "app_version": self.app_version,
            "extra_json": {},
            "_created_epoch": created,
            "_license_id": credential.get("license_id"),
            "_binding_id": credential.get("binding_id"),
            "_force_anonymous": False,
        }
        if event_name == "skin_applied":
            item["skin_id"] = int(skin_id)
        with self.lock:
            items = self._prune(self._load())
            items.append(item)
            ipc.atomic_write_json(self.path, {"schema_version": 1, "events": items[-MAX_EVENTS:]})
        return item["event_id"]

    @staticmethod
    def _payload(item):
        return {key: value for key, value in item.items() if not key.startswith("_")}

    def flush_once(self):
        if not self.enabled():
            return {"sent": 0, "retry": 0}
        with self.lock:
            items = self._prune(self._load())
            ipc.atomic_write_json(self.path, {"schema_version": 1, "events": items})
        if not items:
            return {"sent": 0, "retry": 0}
        batch = items[:50]
        credential = self.auth_provider() or {}
        contexts = {
            (item.get("_license_id"), item.get("_binding_id"))
            for item in batch if not item.get("_force_anonymous")
        }
        auth = None
        if len(contexts) == 1 and not any(item.get("_force_anonymous") for item in batch):
            context = next(iter(contexts))
            if context == (credential.get("license_id"), credential.get("binding_id")) and credential.get("device_token"):
                auth = credential
        try:
            results = self.api.events([self._payload(item) for item in batch], auth)
        except ServiceError as exc:
            if auth and exc.code in ("unauthorized", "binding_revoked"):
                ids = {item["event_id"] for item in batch}
                with self.lock:
                    current = self._load()
                    for item in current:
                        if item.get("event_id") in ids:
                            item["_force_anonymous"] = True
                    ipc.atomic_write_json(self.path, {"schema_version": 1, "events": self._prune(current)})
            return {"sent": 0, "retry": len(batch), "error": exc.code}
        except Exception:
            return {"sent": 0, "retry": len(batch), "error": "client_error"}
        completed = {
            result.get("event_id")
            for result in (results or [])
            if isinstance(result, dict) and result.get("status") in ("accepted", "duplicate", "rejected")
        }
        with self.lock:
            remaining = [item for item in self._load() if item.get("event_id") not in completed]
            ipc.atomic_write_json(self.path, {"schema_version": 1, "events": self._prune(remaining)})
        return {"sent": len(completed), "retry": len(batch) - len(completed)}
