# -*- coding: utf-8 -*-
"""Validate immutable skin ZIPs and install them under user-owned versioned paths."""
import hashlib
import os
import re
import shutil
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from core.config import _validate_effect

MAX_ZIP_SIZE = 50 * 1024 * 1024
MAX_EXTRACTED_SIZE = 200 * 1024 * 1024
MAX_SINGLE_FILE = 50 * 1024 * 1024
MAX_FILES = 2000
MAX_COMPRESSION_RATIO = 100
_SAFE_ID = re.compile(r"^[1-9][0-9]*$")
_SHA256 = re.compile(r"^[0-9a-f]{64}$")
_BLOCKED_EXTENSIONS = {
    ".exe", ".dll", ".py", ".php", ".phtml", ".bat", ".cmd", ".ps1",
    ".com", ".scr", ".msi", ".vbs", ".lnk", ".url",
}
_WINDOWS_RESERVED = re.compile(r"^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)", re.I)


class SkinPackageError(ValueError):
    """The ZIP is unsafe, malformed, or does not satisfy the SDK contract."""


@dataclass(frozen=True)
class PackageInfo:
    name: str
    effect: dict
    members: tuple


@dataclass(frozen=True)
class InstalledPackage:
    skin_id: int
    sha256: str
    package_size: int
    root: Path
    motion_dir: Path
    entry_path: Path


def file_sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _safe_name(name):
    if not isinstance(name, str) or not name or len(name) > 240:
        raise SkinPackageError("压缩包包含非法路径")
    if "\\" in name or ":" in name or "%" in name or any(ord(ch) < 32 for ch in name):
        raise SkinPackageError("压缩包包含非法路径")
    trimmed = name.rstrip("/")
    if not trimmed:
        raise SkinPackageError("压缩包包含非法目录")
    parts = trimmed.split("/")
    for part in parts:
        if not part or part in (".", "..") or part.endswith((".", " ")):
            raise SkinPackageError("压缩包路径越界或不受支持")
        if part.startswith(".") or _WINDOWS_RESERVED.match(part):
            raise SkinPackageError("压缩包包含隐藏或 Windows 保留路径")
    if parts[0].lower() in ("sdk", "vendor"):
        raise SkinPackageError("资源包不能替换公共 SDK 或 vendor")
    if not name.endswith("/") and Path(parts[-1]).suffix.lower() in _BLOCKED_EXTENSIONS:
        raise SkinPackageError("资源包不能包含宿主可执行文件或脚本")
    return "/".join(parts)


def validate_package(path):
    package = Path(path)
    try:
        size = package.stat().st_size
    except OSError as exc:
        raise SkinPackageError("皮肤包不存在或无法读取") from exc
    if size < 1 or size > MAX_ZIP_SIZE:
        raise SkinPackageError("皮肤 ZIP 为空或超过 50MiB")
    members = []
    seen = set()
    total = 0
    try:
        with zipfile.ZipFile(package) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_FILES:
                raise SkinPackageError("皮肤包文件数量超过限制")
            for info in infos:
                name = _safe_name(info.filename)
                key = name.lower()
                if key in seen:
                    raise SkinPackageError("皮肤包含重复或大小写冲突路径")
                seen.add(key)
                mode = (info.external_attr >> 16) & 0o170000
                if mode and mode not in (0o100000, 0o040000):
                    raise SkinPackageError("皮肤包不允许链接或特殊文件")
                declared = int(info.file_size)
                compressed = max(1, int(info.compress_size))
                total += declared
                if declared > MAX_SINGLE_FILE or total > MAX_EXTRACTED_SIZE:
                    raise SkinPackageError("皮肤解压大小超过限制")
                if declared > 0 and declared > compressed * MAX_COMPRESSION_RATIO:
                    raise SkinPackageError("皮肤包压缩比异常")
                members.append((name, info))
            if archive.testzip() is not None:
                raise SkinPackageError("皮肤 ZIP 校验失败")
            names = {name for name, _info in members}
            for required in ("effect.json", "skin.js"):
                if required not in names:
                    raise SkinPackageError("皮肤包缺少 effect.json 或 skin.js")
            try:
                effect_info = next(info for name, info in members if name == "effect.json")
                if effect_info.file_size > 65536:
                    raise SkinPackageError("effect.json 过大")
                effect = __import__("json").loads(archive.read(effect_info).decode("utf-8"))
            except (KeyError, UnicodeError, ValueError) as exc:
                raise SkinPackageError("effect.json 不是有效 JSON") from exc
            if not isinstance(effect, dict) or effect.get("api") != 1 or type(effect.get("api")) is not int:
                raise SkinPackageError("effect.json 的 SDK API 不正确")
            dimensions = effect.get("size")
            if (not isinstance(dimensions, list) or len(dimensions) != 2
                    or any(type(value) is not int or value < 1 or value > 16384 for value in dimensions)):
                raise SkinPackageError("effect.json 的窗口尺寸不正确")
            if type(effect.get("splitPer")) is not int or effect["splitPer"] < 1:
                raise SkinPackageError("effect.json 的拆句参数不正确")
            if effect.get("lineFeed") not in ("current", "pair", "words"):
                raise SkinPackageError("effect.json 的 lineFeed 不正确")
            if not isinstance(effect.get("params"), dict):
                raise SkinPackageError("effect.json 的 params 必须为对象")
            entry = effect.get("entry")
            if not isinstance(entry, str):
                raise SkinPackageError("effect.json 缺少入口页面")
            entry = _safe_name(entry)
            if entry not in names or entry.endswith("/"):
                raise SkinPackageError("effect.json 入口页面不存在")
    except zipfile.BadZipFile as exc:
        raise SkinPackageError("皮肤文件不是有效 ZIP") from exc
    return PackageInfo(name="package", effect=effect, members=tuple(members))


def _copy_shared_runtime(source_motion_dir, target_motion_dir):
    source = Path(source_motion_dir)
    target = Path(target_motion_dir)
    for name in ("sdk", "vendor"):
        source_dir = source / name
        if not source_dir.is_dir():
            raise SkinPackageError("客户端缺少公共 %s 运行时" % name)
        shutil.copytree(source_dir, target / name)


def install_package(package_path, expected_sha, expected_size, skin_id,
                    releases_dir, staging_dir, shared_motion_dir):
    try:
        skin_id = int(skin_id)
        expected_size = int(expected_size)
    except (TypeError, ValueError) as exc:
        raise SkinPackageError("皮肤身份或包大小不正确") from exc
    if skin_id < 1 or not _SAFE_ID.fullmatch(str(skin_id)):
        raise SkinPackageError("皮肤 ID 必须为正整数")
    if not isinstance(expected_sha, str) or not _SHA256.fullmatch(expected_sha):
        raise SkinPackageError("皮肤摘要格式不正确")
    package = Path(package_path)
    if not package.is_file() or package.stat().st_size != expected_size:
        raise SkinPackageError("皮肤包大小与服务器记录不一致")
    if file_sha256(package) != expected_sha:
        raise SkinPackageError("皮肤包 SHA-256 校验失败")
    package_info = validate_package(package)

    releases = Path(releases_dir)
    staging = Path(staging_dir)
    destination = releases / str(skin_id) / expected_sha
    if destination.is_dir():
        shared = destination / "motion" / "sdk" / "jl-sdk.js"
        stored_effect = destination / "motion" / str(skin_id) / "effect.json"
        if not stored_effect.is_file() or not shared.is_file():
            raise SkinPackageError("已安装皮肤目录不完整，请重新下载")
        stored = __import__("json").loads(stored_effect.read_text(encoding="utf-8"))
        entry = destination / "motion" / str(skin_id) / Path(*PurePosixPath(stored["entry"]).parts)
        return InstalledPackage(skin_id, expected_sha, expected_size, destination.resolve(),
                                destination / "motion" / str(skin_id), entry.resolve())

    releases.mkdir(parents=True, exist_ok=True)
    (releases / str(skin_id)).mkdir(parents=True, exist_ok=True)
    staging.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="skin-%s-" % skin_id, dir=staging))
    motion_root = work / "motion"
    skin_root = motion_root / str(skin_id)
    skin_root.mkdir(parents=True)
    try:
        with zipfile.ZipFile(package) as archive:
            for name, zip_info in package_info.members:
                target = skin_root.joinpath(*PurePosixPath(name).parts)
                if name.endswith("/"):
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(zip_info) as source, open(target, "wb") as output:
                    shutil.copyfileobj(source, output, length=65536)
        _copy_shared_runtime(shared_motion_dir, motion_root)
        spec = _validate_effect(package_info.effect, skin_id, skin_root / "effect.json")
        if not spec:
            raise SkinPackageError("解压后的皮肤配置无效")
        try:
            os.replace(work, destination)
        except OSError:
            if not destination.is_dir():
                raise
        root = destination.resolve()
        entry = (root / "motion" / str(skin_id) / Path(*PurePosixPath(package_info.effect["entry"]).parts)).resolve()
        if root not in entry.parents:
            raise SkinPackageError("皮肤入口越界")
        return InstalledPackage(skin_id, expected_sha, expected_size, root,
                                root / "motion" / str(skin_id), entry)
    finally:
        if work.exists():
            shutil.rmtree(work, ignore_errors=True)
