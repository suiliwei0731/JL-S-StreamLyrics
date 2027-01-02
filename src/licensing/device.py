# -*- coding: utf-8 -*-
"""Stable install ID and privacy-preserving Windows device fingerprint."""
import hashlib
import os
import re
import subprocess
import uuid

from core import ipc

_UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_INVALID_SMBIOS = {
    "00000000-0000-0000-0000-000000000000",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
}


def _digest(value):
    return hashlib.sha256(value).hexdigest()


class DeviceIdentity:
    def __init__(self, path, platform=None, runner=None):
        self.path = path
        self.platform = os.name if platform is None else platform
        self.runner = runner or subprocess.run
        saved = ipc.read_json(path, {})
        if not isinstance(saved, dict):
            saved = {}
        install_id = str(saved.get("install_id") or "")
        try:
            install_id = str(uuid.UUID(install_id))
        except (ValueError, AttributeError):
            install_id = str(uuid.uuid4())
            saved = {}
        self.install_id = install_id
        fingerprint = str(saved.get("fingerprint") or "")
        if not _UUID_RE.fullmatch(fingerprint):
            fingerprint = self._fingerprint(install_id, saved.get("fingerprint_source") or "")
            saved["fingerprint_source"] = fingerprint[1]
            fingerprint = fingerprint[0]
        self.fingerprint = fingerprint
        saved["install_id"] = install_id
        saved["fingerprint"] = fingerprint
        if saved != ipc.read_json(path, {}):
            ipc.atomic_write_json(path, saved)

    def _smbios_uuid(self):
        if self.platform != "nt":
            return ""
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        try:
            completed = self.runner(
                [
                    "powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                    "(Get-CimInstance Win32_ComputerSystemProduct).UUID",
                ],
                capture_output=True,
                text=True,
                timeout=4,
                creationflags=creationflags,
                check=False,
            )
        except Exception:
            return ""
        value = str(getattr(completed, "stdout", "") or "").strip().strip("{}").lower()
        if value in _INVALID_SMBIOS or not _UUID_RE.fullmatch(value):
            return ""
        return str(uuid.UUID(value))

    def _fingerprint(self, install_id, previous_source):
        if previous_source != "install-id-fallback-v1":
            hardware = self._smbios_uuid()
            if hardware:
                return _digest(("JLS-SMBIOS-UUID-V1:" + hardware).encode("ascii")), "smbios-uuid-v1"
        return _digest(("JLS-INSTALL-ID-FALLBACK-V1:" + install_id).encode("ascii")), "install-id-fallback-v1"

    def activation_fields(self):
        return {"fingerprint": self.fingerprint, "install_id": self.install_id}
