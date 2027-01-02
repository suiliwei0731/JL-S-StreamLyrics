# -*- coding: utf-8 -*-
"""Windows DPAPI CurrentUser storage for device credentials and entitlement snapshots."""
import base64
import ctypes
import json
import os
from ctypes import wintypes

from core import ipc


class ProtectionUnavailable(RuntimeError):
    """Secure credential storage is only available on Windows."""


class _DataBlob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


class WindowsDpapiProtector:
    entropy = b"JL-S-StreamLyrics-Service-v1"

    def __init__(self):
        if os.name != "nt":
            raise ProtectionUnavailable("DPAPI is only available on Windows")
        self.crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
        self.kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        self.crypt32.CryptProtectData.argtypes = [
            ctypes.POINTER(_DataBlob), wintypes.LPCWSTR, ctypes.POINTER(_DataBlob),
            ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DataBlob),
        ]
        self.crypt32.CryptProtectData.restype = wintypes.BOOL
        self.crypt32.CryptUnprotectData.argtypes = [
            ctypes.POINTER(_DataBlob), ctypes.POINTER(wintypes.LPWSTR), ctypes.POINTER(_DataBlob),
            ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DataBlob),
        ]
        self.crypt32.CryptUnprotectData.restype = wintypes.BOOL
        self.kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        self.kernel32.LocalFree.restype = ctypes.c_void_p

    @staticmethod
    def _blob(data):
        buffer = ctypes.create_string_buffer(data, len(data))
        return _DataBlob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char))), buffer

    def _call(self, function, data):
        source, source_buffer = self._blob(data)
        entropy, entropy_buffer = self._blob(self.entropy)
        output = _DataBlob()
        ok = function(
            ctypes.byref(source), None, ctypes.byref(entropy), None, None, 0x1, ctypes.byref(output)
        )
        del source_buffer, entropy_buffer
        if not ok:
            raise OSError(ctypes.get_last_error(), "Windows credential protection failed")
        try:
            return ctypes.string_at(output.pbData, output.cbData)
        finally:
            self.kernel32.LocalFree(ctypes.cast(output.pbData, ctypes.c_void_p))

    def protect(self, data):
        return self._call(self.crypt32.CryptProtectData, data)

    def unprotect(self, data):
        return self._call(self.crypt32.CryptUnprotectData, data)


def default_protector():
    return WindowsDpapiProtector()


class ProtectedJsonStore:
    def __init__(self, protector=None):
        self.protector = protector or default_protector()

    def write(self, path, value):
        raw = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        encrypted = self.protector.protect(raw)
        envelope = {
            "version": 1,
            "protection": "windows-dpapi-current-user",
            "payload": base64.b64encode(encrypted).decode("ascii"),
        }
        if not ipc.atomic_write_json(path, envelope):
            raise OSError("unable to write protected credential")

    def read(self, path, default=None):
        envelope = ipc.read_json(path)
        if not isinstance(envelope, dict) or envelope.get("version") != 1:
            return default
        if envelope.get("protection") != "windows-dpapi-current-user":
            return default
        try:
            raw = self.protector.unprotect(base64.b64decode(envelope["payload"], validate=True))
            value = json.loads(raw.decode("utf-8"))
        except Exception:
            return default
        return value if isinstance(value, type(default)) else default

    def remove(self, path):
        try:
            os.remove(path)
        except FileNotFoundError:
            pass
