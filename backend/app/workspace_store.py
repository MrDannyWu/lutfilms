"""Cross-platform preferences, configurable disk LRU cache, folder workspace scanner, and session store."""

from __future__ import annotations

import base64
import hashlib
import io
import json
import logging
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps

from .color_analyzer import analyze_scene_photometry
from .desktop_bridge import win32_pick_folder_dialog
from .logger import get_logger, log_event
from .raw_decoder import (
    HAS_RAWPY,
    RAW_EXTENSIONS,
    decode_image_linear_p3,
    extract_exif_metadata,
    rawpy,
)
from .runtime_paths import get_user_appdata_dir
from .version import APP_VERSION

store_logger = get_logger("workspace_store")

STANDARD_IMAGE_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".tif",
    ".tiff",
    ".webp",
    ".bmp",
}
SUPPORTED_PHOTO_EXTENSIONS = STANDARD_IMAGE_EXTENSIONS | RAW_EXTENSIONS

VALID_PREVIEW_EDGES = (1920, 2560, 3840)
VALID_OUTPUT_GAMUTS = ("srgb", "display-p3")
VALID_CANVAS_BACKDROPS = ("obsidian", "pure-black", "gray-18")
VALID_STUDIO_THEMES = ("titanium", "linen", "safelight", "obsidian")
VALID_UI_LANGUAGES = ("zh", "en")


def get_default_appdata_dir() -> Path:
    """Resolve OS-standard user application data directory (overrideable via LUTFILMS_DATA_DIR)."""
    return get_user_appdata_dir()


_WIN_DRIVE_KIND = {2: "removable", 3: "fixed", 4: "network", 5: "optical", 6: "ram"}
_WIN_DRIVE_LABEL = {2: "可移动磁盘", 3: "本地磁盘", 4: "网络驱动器", 5: "光驱", 6: "内存盘"}
_WIN_HIDDEN_OR_SYSTEM = 0x2 | 0x4
_DRIVE_CACHE_TTL_SEC = 8.0
_drive_cache: dict[str, Any] = {"ts": 0.0, "items": []}
_drive_cache_lock = threading.Lock()


def _list_windows_drives() -> list[dict[str, str]]:
    """Enumerate every mounted drive letter via GetLogicalDrives (no blocking exists() probes)."""
    import ctypes

    k32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
    mask = int(k32.GetLogicalDrives())
    # SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX: suppress "no disk in drive" OS popups
    prev_mode = k32.SetErrorMode(0x0001 | 0x8000)
    items: list[dict[str, str]] = []
    try:
        for i in range(26):
            if not mask & (1 << i):
                continue
            letter = chr(65 + i)
            root = f"{letter}:\\"
            dtype = int(k32.GetDriveTypeW(ctypes.c_wchar_p(root)))
            if dtype in (0, 1):
                continue
            volume_label = ""
            if dtype == 3:  # Only query labels of fixed disks; network/removable queries may block
                buf = ctypes.create_unicode_buffer(261)
                if k32.GetVolumeInformationW(ctypes.c_wchar_p(root), buf, 261, None, None, None, None, 0):
                    volume_label = buf.value.strip()
            base = volume_label or _WIN_DRIVE_LABEL.get(dtype, "磁盘")
            items.append(
                {
                    "label": f"{base} ({letter}:)",
                    "path": root,
                    "kind": _WIN_DRIVE_KIND.get(dtype, "fixed"),
                }
            )
    finally:
        k32.SetErrorMode(prev_mode)
    return items


def _list_posix_volumes() -> list[dict[str, str]]:
    items: list[dict[str, str]] = [{"label": "根目录 (/)", "path": "/", "kind": "fixed"}]
    candidates: list[Path] = [Path("/Volumes")]
    user = os.environ.get("USER", "")
    if user:
        candidates += [Path("/media") / user, Path("/run/media") / user]
    candidates.append(Path("/mnt"))
    for base in candidates:
        try:
            with os.scandir(base) as it:
                for entry in it:
                    if entry.is_dir() and not entry.name.startswith("."):
                        items.append({"label": entry.name, "path": entry.path, "kind": "removable"})
        except OSError:
            continue
    return items


def list_system_drives(force: bool = False) -> list[dict[str, str]]:
    with _drive_cache_lock:
        now = time.monotonic()
        if not force and _drive_cache["items"] and now - _drive_cache["ts"] < _DRIVE_CACHE_TTL_SEC:
            return list(_drive_cache["items"])
        try:
            items = _list_windows_drives() if platform.system().lower() == "windows" else _list_posix_volumes()
        except Exception:
            items = []
        _drive_cache["items"] = items
        _drive_cache["ts"] = now
        return list(items)


def _normalize_dir_input(raw: str) -> str:
    text = raw.strip().strip('"').strip()
    if re.fullmatch(r"[A-Za-z]:", text):
        text += "\\"
    return os.path.abspath(os.path.expanduser(text))


# Native OS folder dialog executed in an isolated interpreter so Tk never touches server worker threads
_TK_PICK_SCRIPT = r'''
import os, sys, tkinter
from tkinter import filedialog
root = tkinter.Tk()
root.withdraw()
try:
    root.attributes("-topmost", True)
except Exception:
    pass
root.update()
init = sys.argv[1] if len(sys.argv) > 1 else ""
title = sys.argv[2] if len(sys.argv) > 2 else ""
kw = {"parent": root, "mustexist": True}
if init and os.path.isdir(init):
    kw["initialdir"] = init
if title:
    kw["title"] = title
path = filedialog.askdirectory(**kw)
root.destroy()
sys.stdout.write(path or "")
'''

_native_pick_lock = threading.Lock()


def pick_folder_with_os_dialog(initial_dir: str | None = None, title: str | None = None) -> dict[str, Any]:
    """Open the operating system folder chooser on the host machine and return the selected path."""
    if not _native_pick_lock.acquire(blocking=False):
        raise RuntimeError("系统文件夹选择窗口已打开")
    try:
        init = initial_dir if initial_dir and os.path.isdir(initial_dir) else ""
        dialog_title = (title or "选择文件夹").strip()[:60]
        sys_name = platform.system().lower()
        env = {**os.environ, "PYTHONIOENCODING": "utf-8"}

        if sys_name == "darwin":
            script = f'POSIX path of (choose folder with prompt "{dialog_title.replace(chr(34), "")}"'
            if init:
                script += f' default location POSIX file "{init.replace(chr(34), "")}"'
            script += ")"
            proc = subprocess.run(["osascript", "-e", script], capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        elif sys_name == "linux" and shutil.which("zenity"):
            cmd = ["zenity", "--file-selection", "--directory", f"--title={dialog_title}"]
            if init:
                cmd.append(f"--filename={init.rstrip('/')}/")
            proc = subprocess.run(cmd, capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        else:
            if sys_name == "windows" and getattr(sys, "frozen", False):
                chosen = win32_pick_folder_dialog(init, dialog_title)
            elif getattr(sys, "frozen", False):
                raise NotImplementedError("当前打包环境暂不支持系统文件夹窗口")
            else:
                flags = 0x08000000 if sys_name == "windows" else 0  # CREATE_NO_WINDOW
                proc = subprocess.run(
                    [sys.executable, "-c", _TK_PICK_SCRIPT, init, dialog_title],
                    capture_output=True,
                    timeout=900,
                    env=env,
                    creationflags=flags,
                )
                if proc.returncode != 0:
                    if sys_name == "windows":
                        chosen = win32_pick_folder_dialog(init, dialog_title)
                    else:
                        err = proc.stderr.decode("utf-8", errors="ignore").strip().splitlines()
                        raise NotImplementedError(f"系统文件夹窗口不可用: {err[-1] if err else proc.returncode}")
                else:
                    chosen = proc.stdout.decode("utf-8", errors="ignore").strip()

        if not chosen:
            return {"path": "", "cancelled": True}
        return {"path": os.path.normpath(chosen), "cancelled": False}
    except subprocess.TimeoutExpired:
        return {"path": "", "cancelled": True}
    finally:
        _native_pick_lock.release()


def _natural_sort_key(text: str) -> list[int | str]:
    return [int(tok) if tok.isdigit() else tok.lower() for tok in re.split(r"(\d+)", text)]


def _encode_jpeg_data_url(rgb_arr: np.ndarray, quality: int = 92) -> str:
    buf = io.BytesIO()
    Image.fromarray(rgb_arr).save(buf, format="JPEG", quality=quality, subsampling=0)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _atomic_write_bytes(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(target.suffix + f".{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        tmp.write_bytes(data)
        os.replace(tmp, target)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def _atomic_write_json(target: Path, payload: Any) -> None:
    raw = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    _atomic_write_bytes(target, raw)


class LutFilmsWorkspaceStore:
    """Thread-safe manager for preferences, disk LRU cache blocks, folder workspaces, and auto-saved sessions."""

    def __init__(self, appdata_dir: Path | None = None) -> None:
        self._lock = threading.RLock()
        self.appdata_dir = (appdata_dir or get_default_appdata_dir()).resolve()
        self.appdata_dir.mkdir(parents=True, exist_ok=True)
        self.default_cache_dir = (self.appdata_dir / "Cache").resolve()
        self.settings_file = self.appdata_dir / "settings.json"
        self.session_file = self.appdata_dir / "session.json"
        self.folder_states_dir = self.appdata_dir / "folder_states"
        self.folder_states_dir.mkdir(parents=True, exist_ok=True)
        self._settings = self._load_or_init_settings()
        self._ensured_cache_root: Path | None = None
        self._ensure_cache_subdirs(Path(self._settings["cacheDir"]))
        self._ensured_cache_root = Path(self._settings["cacheDir"])

    # -------------------- Preferences (settings.json) --------------------

    def _default_settings(self) -> dict[str, Any]:
        return {
            "cacheDir": str(self.default_cache_dir),
            "maxCacheSizeMB": 10240,  # 10 GB default
            "previewMaxEdge": 2560,
            "autoNormalizeOnImport": False,
            "autoSaveSession": True,
            "defaultOutputGamut": "srgb",
            "jpegQuality": 96,
            "exportFileSuffix": "_LutFilms",
            "canvasBackdrop": "obsidian",
            "studioTheme": "titanium",
            "uiLanguage": "zh",
            "autoCheckUpdates": True,
            "onboardingCompleted": False,
            "lastExportDir": "",
            "recentFolders": [],
        }

    def _sanitize_settings(self, candidate: dict[str, Any], base: dict[str, Any] | None = None) -> dict[str, Any]:
        merged = dict(base or self._default_settings())

        if "cacheDir" in candidate and isinstance(candidate["cacheDir"], str):
            raw_dir = candidate["cacheDir"].strip()
            target_dir = Path(raw_dir).expanduser().resolve() if raw_dir else self.default_cache_dir
            self._ensure_cache_subdirs(target_dir)
            merged["cacheDir"] = str(target_dir)

        if "maxCacheSizeMB" in candidate:
            try:
                val = int(candidate["maxCacheSizeMB"])
                merged["maxCacheSizeMB"] = max(256, min(val, 102400))
            except (TypeError, ValueError):
                pass

        if "previewMaxEdge" in candidate:
            try:
                edge = int(candidate["previewMaxEdge"])
                merged["previewMaxEdge"] = edge if edge in VALID_PREVIEW_EDGES else 2560
            except (TypeError, ValueError):
                pass

        if "autoNormalizeOnImport" in candidate:
            merged["autoNormalizeOnImport"] = bool(candidate["autoNormalizeOnImport"])

        if "autoSaveSession" in candidate:
            merged["autoSaveSession"] = bool(candidate["autoSaveSession"])

        if "defaultOutputGamut" in candidate and candidate["defaultOutputGamut"] in VALID_OUTPUT_GAMUTS:
            merged["defaultOutputGamut"] = candidate["defaultOutputGamut"]

        if "jpegQuality" in candidate:
            try:
                merged["jpegQuality"] = max(75, min(int(candidate["jpegQuality"]), 100))
            except (TypeError, ValueError):
                pass

        if "exportFileSuffix" in candidate and isinstance(candidate["exportFileSuffix"], str):
            cleaned_suffix = re.sub(r'[\\/:*?"<>|]+', "_", candidate["exportFileSuffix"].strip())[:32]
            merged["exportFileSuffix"] = cleaned_suffix

        if "canvasBackdrop" in candidate and candidate["canvasBackdrop"] in VALID_CANVAS_BACKDROPS:
            merged["canvasBackdrop"] = candidate["canvasBackdrop"]

        if "studioTheme" in candidate and candidate["studioTheme"] in VALID_STUDIO_THEMES:
            merged["studioTheme"] = candidate["studioTheme"]

        if "uiLanguage" in candidate and candidate["uiLanguage"] in VALID_UI_LANGUAGES:
            merged["uiLanguage"] = candidate["uiLanguage"]

        if "autoCheckUpdates" in candidate:
            merged["autoCheckUpdates"] = bool(candidate["autoCheckUpdates"])

        if "onboardingCompleted" in candidate:
            merged["onboardingCompleted"] = bool(candidate["onboardingCompleted"])

        if "lastExportDir" in candidate and isinstance(candidate["lastExportDir"], str):
            raw_exp = candidate["lastExportDir"].strip()
            if not raw_exp:
                merged["lastExportDir"] = ""
            else:
                exp_path = Path(raw_exp).expanduser()
                if exp_path.is_dir():
                    merged["lastExportDir"] = str(exp_path.resolve())

        if "recentFolders" in candidate and isinstance(candidate["recentFolders"], list):
            seen: list[str] = []
            for item in candidate["recentFolders"]:
                if isinstance(item, str) and item.strip():
                    norm = str(Path(item.strip()))
                    if norm not in seen:
                        seen.append(norm)
                if len(seen) >= 8:
                    break
            merged["recentFolders"] = seen

        return merged

    def _ensure_cache_subdirs(self, cache_root: Path) -> None:
        cache_root.mkdir(parents=True, exist_ok=True)
        (cache_root / "blocks").mkdir(parents=True, exist_ok=True)
        (cache_root / "thumbs").mkdir(parents=True, exist_ok=True)
        (cache_root / "imports").mkdir(parents=True, exist_ok=True)
        # Verify write permission explicitly
        probe = cache_root / ".write_probe"
        probe.write_bytes(b"ok")
        try:
            probe.unlink()
        except OSError:
            pass

    def _load_or_init_settings(self) -> dict[str, Any]:
        defaults = self._default_settings()
        if self.settings_file.is_file():
            try:
                loaded = json.loads(self.settings_file.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    return self._sanitize_settings(loaded, defaults)
            except Exception as exc:
                log_event(store_logger, logging.WARNING, "settings_read_fallback", f"Fallback default settings: {exc}")
        self._ensure_cache_subdirs(Path(defaults["cacheDir"]))
        _atomic_write_json(self.settings_file, defaults)
        return defaults

    def get_settings(self) -> dict[str, Any]:
        with self._lock:
            out = dict(self._settings)
            out["defaultCacheDir"] = str(self.default_cache_dir)
            out["appDataDir"] = str(self.appdata_dir)
            return out

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            updated = self._sanitize_settings(patch, self._settings)
            self._settings = updated
            _atomic_write_json(self.settings_file, self._settings)
        # Enforce LRU limit immediately in case maxCacheSizeMB was lowered
        self.enforce_lru_limit()
        return self.get_settings()

    def _record_recent_folder(self, folder_path: Path) -> None:
        norm = str(folder_path.resolve())
        with self._lock:
            existing = [p for p in self._settings.get("recentFolders", []) if p != norm]
            self._settings["recentFolders"] = [norm, *existing][:8]
            _atomic_write_json(self.settings_file, self._settings)

    # -------------------- Disk Cache & LRU Management --------------------

    @property
    def cache_root(self) -> Path:
        with self._lock:
            p = Path(self._settings["cacheDir"])
            # Only create subdirs + write probe once per cache root (was executed on every access)
            if self._ensured_cache_root != p:
                self._ensure_cache_subdirs(p)
                self._ensured_cache_root = p
        return p

    def get_cache_stats(self) -> dict[str, Any]:
        root = self.cache_root
        blocks_dir = root / "blocks"
        thumbs_dir = root / "thumbs"
        imports_dir = root / "imports"

        def _dir_usage(d: Path) -> tuple[int, int]:
            total = 0
            count = 0
            if d.is_dir():
                for entry in d.iterdir():
                    if entry.is_file():
                        try:
                            total += entry.stat().st_size
                            count += 1
                        except OSError:
                            pass
            return total, count

        b_bytes, b_files = _dir_usage(blocks_dir)
        t_bytes, t_files = _dir_usage(thumbs_dir)
        i_bytes, i_files = _dir_usage(imports_dir)
        total_bytes = b_bytes + t_bytes + i_bytes
        block_triplets = len([f for f in blocks_dir.glob("*.16f.bin")]) if blocks_dir.is_dir() else 0

        with self._lock:
            max_mb = int(self._settings["maxCacheSizeMB"])

        return {
            "cacheDir": str(root),
            "defaultCacheDir": str(self.default_cache_dir),
            "usedBytes": total_bytes,
            "usedMB": round(total_bytes / 1048576.0, 2),
            "maxCacheSizeMB": max_mb,
            "blockCount": block_triplets,
            "thumbCount": t_files // 2 if t_files else 0,
            "importCount": i_files,
        }

    def enforce_lru_limit(self) -> int:
        """Evict oldest cache block & thumbnail files when disk usage exceeds maxCacheSizeMB."""
        root = self.cache_root
        with self._lock:
            limit_bytes = int(self._settings["maxCacheSizeMB"]) * 1024 * 1024

        evictable_groups: dict[str, list[Path]] = {}
        total_bytes = 0

        for sub_name in ("blocks", "thumbs", "imports"):
            sub = root / sub_name
            if not sub.is_dir():
                continue
            for f in sub.iterdir():
                if not f.is_file():
                    continue
                try:
                    sz = f.stat().st_size
                except OSError:
                    continue
                total_bytes += sz
                if sub_name in ("blocks", "thumbs"):
                    stem_key = f"{sub_name}:{f.name.split('.')[0]}"
                    evictable_groups.setdefault(stem_key, []).append(f)

        if total_bytes <= limit_bytes or not evictable_groups:
            return 0

        def _group_mtime(paths: list[Path]) -> float:
            mtimes = []
            for p in paths:
                try:
                    mtimes.append(p.stat().st_mtime)
                except OSError:
                    pass
            return max(mtimes) if mtimes else 0.0

        ordered = sorted(evictable_groups.values(), key=_group_mtime)
        freed_bytes = 0
        for group in ordered:
            if total_bytes - freed_bytes <= limit_bytes:
                break
            for p in group:
                try:
                    sz = p.stat().st_size
                    p.unlink()
                    freed_bytes += sz
                except OSError:
                    pass

        if freed_bytes > 0:
            log_event(
                store_logger,
                logging.INFO,
                "cache_lru_evict",
                f"LRU cache evicted {round(freed_bytes / 1048576.0, 2)} MB",
            )
        return freed_bytes

    def clear_cache(self, clear_imports: bool = False) -> dict[str, Any]:
        """Clear decoded cache blocks & thumbnails (optionally keeping quick-import source files)."""
        root = self.cache_root
        freed = 0
        targets = ["blocks", "thumbs"] + (["imports"] if clear_imports else [])
        for sub_name in targets:
            sub = root / sub_name
            if not sub.is_dir():
                continue
            for f in sub.iterdir():
                if f.is_file():
                    try:
                        freed += f.stat().st_size
                        f.unlink()
                    except OSError:
                        pass
        stats = self.get_cache_stats()
        stats["freedMB"] = round(freed / 1048576.0, 2)
        return stats

    # -------------------- Single-Pass Decode + Disk Block Cache --------------------

    @staticmethod
    def _pack_16f_binary(lin_p3: np.ndarray) -> bytes:
        h, w = lin_p3.shape[:2]
        sanitized = np.clip(
            np.nan_to_num(lin_p3, nan=0.0, posinf=16.0, neginf=0.0),
            0.0,
            16.0,
        )
        rgba16f = np.empty((h, w, 4), dtype=np.float16)
        rgba16f[..., :3] = sanitized.astype(np.float16)
        rgba16f[..., 3] = np.float16(1.0)
        header = struct.pack("<II", int(w), int(h))
        return header + rgba16f.tobytes()

    @staticmethod
    def _unpack_16f_binary(blob: bytes) -> tuple[int, int, bytes]:
        if len(blob) < 8:
            raise ValueError("损坏的 16F 缓存块")
        w, h = struct.unpack("<II", blob[:8])
        return int(w), int(h), blob[8:]

    def _touch_files(self, paths: list[Path]) -> None:
        now = time.time()
        for p in paths:
            try:
                os.utime(p, (now, now))
            except OSError:
                pass

    def decode_and_cache_bytes(
        self,
        data: bytes,
        filename: str,
        max_edge: int | None = None,
        persist_import: bool = True,
    ) -> dict[str, Any]:
        """Single-pass decode for uploaded files: stores deduplicated import source + 16F/preview cache block."""
        edge = int(max_edge or self.get_settings()["previewMaxEdge"])
        edge = max(512, min(edge, 6400))

        content_hash = hashlib.sha256(data).hexdigest()[:24]
        ext = Path(filename).suffix.lower() or ".img"
        safe_ext = ext if re.match(r"^\.[a-z0-9]{1,6}$", ext) else ".img"
        import_id = f"{content_hash}{safe_ext}"

        root = self.cache_root
        if persist_import:
            import_file = root / "imports" / import_id
            if not import_file.is_file():
                _atomic_write_bytes(import_file, data)

        cache_key = hashlib.sha256(f"bytes:{content_hash}:{edge}".encode("utf-8")).hexdigest()[:24]
        return self._load_or_build_cache_block(
            cache_key=cache_key,
            filename=filename,
            max_edge=edge,
            raw_bytes_loader=lambda: data,
            extra_result={"importId": import_id if persist_import else ""},
        )

    def decode_and_cache_import_id(self, import_id: str, filename: str, max_edge: int | None = None) -> dict[str, Any]:
        """Restore a previously quick-imported file from <cacheDir>/imports/{import_id}."""
        clean_name = Path(import_id).name
        import_file = self.cache_root / "imports" / clean_name
        if not import_file.is_file():
            raise FileNotFoundError(f"找不到缓存的导入原片: {clean_name}")
        edge = int(max_edge or self.get_settings()["previewMaxEdge"])
        edge = max(512, min(edge, 6400))
        content_hash = clean_name.split(".")[0]
        cache_key = hashlib.sha256(f"bytes:{content_hash}:{edge}".encode("utf-8")).hexdigest()[:24]
        return self._load_or_build_cache_block(
            cache_key=cache_key,
            filename=filename or clean_name,
            max_edge=edge,
            raw_bytes_loader=lambda: import_file.read_bytes(),
            extra_result={"importId": clean_name},
        )

    def decode_and_cache_local_file(self, file_path: str | Path, max_edge: int | None = None) -> dict[str, Any]:
        """Single-pass decode for a photo inside a Folder Workspace, backed by disk LRU cache."""
        target = Path(file_path).expanduser().resolve()
        if not target.is_file():
            raise FileNotFoundError(f"照片文件不存在: {target}")
        st = target.stat()
        edge = int(max_edge or self.get_settings()["previewMaxEdge"])
        edge = max(512, min(edge, 6400))
        sig = f"path:{target}:{st.st_mtime_ns}:{st.st_size}:{edge}"
        cache_key = hashlib.sha256(sig.encode("utf-8")).hexdigest()[:24]
        return self._load_or_build_cache_block(
            cache_key=cache_key,
            filename=target.name,
            max_edge=edge,
            raw_bytes_loader=lambda: target.read_bytes(),
            extra_result={"filePath": str(target)},
        )

    def _load_or_build_cache_block(
        self,
        cache_key: str,
        filename: str,
        max_edge: int,
        raw_bytes_loader: Any,
        extra_result: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        blocks_dir = self.cache_root / "blocks"
        meta_path = blocks_dir / f"{cache_key}.meta.json"
        prev_path = blocks_dir / f"{cache_key}.prev.jpg"
        f16_path = blocks_dir / f"{cache_key}.16f.bin"

        if meta_path.is_file() and prev_path.is_file() and f16_path.is_file():
            try:
                cached = json.loads(meta_path.read_text(encoding="utf-8"))
                prev_b64 = base64.b64encode(prev_path.read_bytes()).decode("ascii")
                self._touch_files([meta_path, prev_path, f16_path])
                res = {
                    "cacheKey": cache_key,
                    "cacheHit": True,
                    "imageDataUrl": f"data:image/jpeg;base64,{prev_b64}",
                    "meta": cached["meta"],
                    "analysis": cached["analysis"],
                }
                if extra_result:
                    res.update(extra_result)
                return res
            except Exception:
                pass

        # Cache miss: single-pass decode producing BOTH 16-bit Linear-P3 and 8-bit preview + photometry
        data = raw_bytes_loader()
        lin_p3, rgb_preview, meta = decode_image_linear_p3(data, filename, max_edge=max_edge)
        analysis = analyze_scene_photometry(rgb_preview)

        jpg_buf = io.BytesIO()
        Image.fromarray(rgb_preview).save(jpg_buf, format="JPEG", quality=94, subsampling=0)
        jpg_bytes = jpg_buf.getvalue()

        _atomic_write_bytes(prev_path, jpg_bytes)
        _atomic_write_bytes(f16_path, self._pack_16f_binary(lin_p3))
        _atomic_write_json(meta_path, {"meta": meta, "analysis": analysis})

        self.enforce_lru_limit()

        prev_b64 = base64.b64encode(jpg_bytes).decode("ascii")
        res = {
            "cacheKey": cache_key,
            "cacheHit": False,
            "imageDataUrl": f"data:image/jpeg;base64,{prev_b64}",
            "meta": meta,
            "analysis": analysis,
        }
        if extra_result:
            res.update(extra_result)
        return res

    def read_cached_16f_buffer(self, cache_key: str) -> tuple[int, int, bytes]:
        if not re.match(r"^[a-f0-9]{16,40}$", cache_key):
            raise ValueError("非法缓存键")
        f16_path = self.cache_root / "blocks" / f"{cache_key}.16f.bin"
        if not f16_path.is_file():
            raise FileNotFoundError(f"16F 缓存块不存在或已被淘汰: {cache_key}")
        self._touch_files([f16_path])
        return self._unpack_16f_binary(f16_path.read_bytes())

    # -------------------- Fast Folder Workspace Scanner --------------------

    def _extract_fast_thumb_and_meta(self, photo_path: Path, thumb_edge: int = 360) -> dict[str, Any]:
        """Extract embedded RAW/JPEG thumbnail + header EXIF in milliseconds, cached in <cacheDir>/thumbs."""
        st = photo_path.stat()
        sig = f"thumb:{photo_path}:{st.st_mtime_ns}:{st.st_size}:{thumb_edge}"
        tkey = hashlib.sha256(sig.encode("utf-8")).hexdigest()[:22]
        thumbs_dir = self.cache_root / "thumbs"
        t_img_path = thumbs_dir / f"{tkey}.jpg"
        t_meta_path = thumbs_dir / f"{tkey}.json"

        if t_img_path.is_file() and t_meta_path.is_file():
            try:
                meta = json.loads(t_meta_path.read_text(encoding="utf-8"))
                b64 = base64.b64encode(t_img_path.read_bytes()).decode("ascii")
                self._touch_files([t_img_path, t_meta_path])
                return {
                    "thumbDataUrl": f"data:image/jpeg;base64,{b64}",
                    "meta": meta,
                }
            except Exception:
                pass

        ext = photo_path.suffix.lower()
        is_raw = ext in RAW_EXTENSIONS

        # Read first 2MB header slice for fast EXIF extraction without reading 100MB RAW payload
        with photo_path.open("rb") as fh:
            head_bytes = fh.read(2 * 1024 * 1024)
        exif_meta = extract_exif_metadata(head_bytes, photo_path.name)

        orig_w = 0
        orig_h = 0
        thumb_rgb: np.ndarray | None = None

        if is_raw and HAS_RAWPY and rawpy is not None:
            try:
                with rawpy.imread(str(photo_path)) as raw:
                    orig_w = int(raw.sizes.width)
                    orig_h = int(raw.sizes.height)
                    thumb = raw.extract_thumb()
                    if thumb.format == rawpy.ThumbFormat.JPEG:
                        with Image.open(io.BytesIO(thumb.data)) as timg:
                            timg = ImageOps.exif_transpose(timg).convert("RGB")
                            timg.thumbnail((thumb_edge, thumb_edge), Image.Resampling.BILINEAR)
                            thumb_rgb = np.asarray(timg, dtype=np.uint8)
                    elif thumb.format == rawpy.ThumbFormat.BITMAP:
                        timg = Image.fromarray(thumb.data).convert("RGB")
                        timg.thumbnail((thumb_edge, thumb_edge), Image.Resampling.BILINEAR)
                        thumb_rgb = np.asarray(timg, dtype=np.uint8)
            except Exception:
                thumb_rgb = None

        if thumb_rgb is None and not is_raw:
            try:
                with Image.open(photo_path) as img:
                    img = ImageOps.exif_transpose(img)
                    orig_w, orig_h = img.size
                    cp = img.convert("RGB")
                    cp.thumbnail((thumb_edge, thumb_edge), Image.Resampling.BILINEAR)
                    thumb_rgb = np.asarray(cp, dtype=np.uint8)
            except Exception:
                thumb_rgb = None

        if thumb_rgb is None:
            # Fallback to standard decoder downsampled to thumb_edge
            _, thumb_rgb, full_meta = decode_image_linear_p3(photo_path.read_bytes(), photo_path.name, max_edge=thumb_edge)
            orig_w = int(full_meta.get("originalWidth", thumb_rgb.shape[1]))
            orig_h = int(full_meta.get("originalHeight", thumb_rgb.shape[0]))
            exif_meta = full_meta

        th_h, th_w = thumb_rgb.shape[:2]
        if orig_w <= 0 or orig_h <= 0:
            orig_w, orig_h = th_w, th_h

        exif_meta.update(
            {
                "isRaw": is_raw,
                "bitDepth": 16 if is_raw else int(exif_meta.get("bitDepth", 8)),
                "workingGamut": "Linear Display-P3 (16F)",
                "originalWidth": orig_w,
                "originalHeight": orig_h,
                "width": th_w,
                "height": th_h,
                "megapixels": round((orig_w * orig_h) / 1_000_000.0, 1),
                "format": ext.lstrip(".").upper() or "IMG",
            }
        )

        buf = io.BytesIO()
        Image.fromarray(thumb_rgb).save(buf, format="JPEG", quality=86)
        jpg_bytes = buf.getvalue()

        _atomic_write_bytes(t_img_path, jpg_bytes)
        _atomic_write_json(t_meta_path, exif_meta)

        b64 = base64.b64encode(jpg_bytes).decode("ascii")
        return {
            "thumbDataUrl": f"data:image/jpeg;base64,{b64}",
            "meta": exif_meta,
        }

    def list_directory_browser(self, dir_path: str | None = None) -> dict[str, Any]:
        """List drives, quick folders, and ALL subdirectories (single os.scandir pass) for the folder picker."""
        drives = list_system_drives()

        home = Path.home()
        quick_candidates = [
            ("图片", home / "Pictures"),
            ("桌面", home / "Desktop"),
            ("下载", home / "Downloads"),
            ("个人目录", home),
        ]
        quick_links = [{"label": label, "path": str(p)} for label, p in quick_candidates if p.is_dir()]

        if dir_path and dir_path.strip():
            current = _normalize_dir_input(dir_path)
        else:
            recents = self.get_settings().get("recentFolders", [])
            if recents and os.path.isdir(recents[0]):
                current = recents[0]
            elif (home / "Pictures").is_dir():
                current = str(home / "Pictures")
            else:
                current = str(home)

        if not os.path.isdir(current):
            raise FileNotFoundError(f"目录不存在: {current}")

        cur_path = Path(current)
        parent_path = str(cur_path.parent) if cur_path.parent != cur_path else ""
        is_windows = platform.system().lower() == "windows"
        subdirs: list[dict[str, Any]] = []
        photo_count_here = 0
        raw_count_here = 0

        try:
            with os.scandir(current) as it:
                for entry in it:
                    name = entry.name
                    if name.startswith((".", "$")):
                        continue
                    try:
                        if entry.is_dir():
                            if is_windows:
                                # Cached from FindNextFile on Windows: zero extra syscalls
                                attrs = getattr(entry.stat(follow_symlinks=False), "st_file_attributes", 0)
                                if attrs & _WIN_HIDDEN_OR_SYSTEM:
                                    continue
                            subdirs.append({"name": name, "path": entry.path})
                        else:
                            ext = os.path.splitext(name)[1].lower()
                            if ext in SUPPORTED_PHOTO_EXTENSIONS:
                                photo_count_here += 1
                                if ext in RAW_EXTENSIONS:
                                    raw_count_here += 1
                    except OSError:
                        continue
        except PermissionError as exc:
            raise PermissionError(f"无权限访问该目录: {current}") from exc

        subdirs.sort(key=lambda d: _natural_sort_key(d["name"]))
        max_subdirs = 5000

        return {
            "currentPath": current,
            "currentName": cur_path.name or current,
            "parentPath": parent_path,
            "photoCount": photo_count_here,
            "rawCount": raw_count_here,
            "subdirs": subdirs[:max_subdirs],
            "subdirTotal": len(subdirs),
            "truncated": len(subdirs) > max_subdirs,
            "drives": drives,
            "quickLinks": quick_links,
            "recentFolders": [p for p in self.get_settings().get("recentFolders", []) if isinstance(p, str)],
        }

    def _folder_sidecar_paths(self, folder: Path) -> tuple[Path, Path, Path]:
        in_folder = folder / ".lutfilms" / "workspace.json"
        legacy_in_folder = folder / ".actinor" / "workspace.json"
        fallback_hash = hashlib.sha256(str(folder.resolve()).encode("utf-8")).hexdigest()[:24]
        fallback = self.folder_states_dir / f"{fallback_hash}.json"
        return in_folder, legacy_in_folder, fallback

    def load_folder_sidecar(self, folder: Path) -> dict[str, Any]:
        in_folder, legacy_in_folder, fallback = self._folder_sidecar_paths(folder)
        for candidate in (in_folder, legacy_in_folder, fallback):
            if candidate.is_file():
                try:
                    data = json.loads(candidate.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        return data
                except Exception:
                    continue
        return {}

    def save_folder_sidecar(self, folder: Path, state: dict[str, Any]) -> None:
        in_folder, _, fallback = self._folder_sidecar_paths(folder)
        try:
            _atomic_write_json(in_folder, state)
        except OSError:
            _atomic_write_json(fallback, state)

    def open_folder_workspace(self, folder_path: str, limit: int = 500) -> dict[str, Any]:
        """Scan a local photo folder in milliseconds, extracting thumbnails + EXIF + saved sidecar edits."""
        folder = Path(folder_path.strip()).expanduser().resolve()
        if not folder.is_dir():
            raise FileNotFoundError(f"找不到文件夹: {folder}")

        photo_files: list[Path] = []
        for entry in folder.iterdir():
            if not entry.is_file() or entry.name.startswith("."):
                continue
            if entry.suffix.lower() in SUPPORTED_PHOTO_EXTENSIONS:
                photo_files.append(entry)

        photo_files.sort(key=lambda p: _natural_sort_key(p.name))
        total_found = len(photo_files)
        photo_files = photo_files[: max(1, min(limit, 1000))]

        sidecar = self.load_folder_sidecar(folder)
        saved_items_by_name: dict[str, dict[str, Any]] = {}
        for item in sidecar.get("items", []):
            if isinstance(item, dict) and isinstance(item.get("filename"), str):
                saved_items_by_name[item["filename"]] = item

        _ = self.cache_root  # ensure cache subdirs once before parallel workers write thumbnails

        def _safe_extract(pf: Path) -> tuple[Path, dict[str, Any] | None]:
            try:
                return pf, self._extract_fast_thumb_and_meta(pf)
            except Exception as exc:
                log_event(store_logger, logging.WARNING, "folder_item_skip", f"Skipped {pf.name}: {exc}")
                return pf, None

        workers = max(2, min(8, os.cpu_count() or 4))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            extracted = list(pool.map(_safe_extract, photo_files))

        items: list[dict[str, Any]] = []
        for pf, fast in extracted:
            if fast is None:
                continue

            saved = saved_items_by_name.get(pf.name, {})
            item_id = saved.get("id") or f"ws-{hashlib.sha256(str(pf).encode('utf-8')).hexdigest()[:14]}"
            items.append(
                {
                    "id": item_id,
                    "filename": pf.name,
                    "filePath": str(pf),
                    "thumbDataUrl": fast["thumbDataUrl"],
                    "meta": fast["meta"],
                    "savedState": saved if saved else None,
                }
            )

        self._record_recent_folder(folder)
        self.enforce_lru_limit()

        return {
            "folderPath": str(folder),
            "folderName": folder.name or str(folder),
            "totalFound": total_found,
            "loadedCount": len(items),
            "activePhotoFilename": sidecar.get("activePhotoFilename", ""),
            "filterMode": sidecar.get("filterMode", "all"),
            "items": items,
        }

    # -------------------- Automatic Session Persistence --------------------

    def save_session(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            if not self._settings.get("autoSaveSession", True):
                return {"saved": False, "reason": "disabled"}

        workspace_folder = payload.get("workspaceFolderPath", "")
        if isinstance(workspace_folder, str) and workspace_folder.strip():
            folder = Path(workspace_folder.strip())
            if folder.is_dir():
                self.save_folder_sidecar(
                    folder,
                    {
                        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "activePhotoFilename": payload.get("activePhotoFilename", ""),
                        "filterMode": payload.get("filterMode", "all"),
                        "items": payload.get("items", []),
                    },
                )

        _atomic_write_json(
            self.session_file,
            {
                "version": 1,
                "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "workspaceFolderPath": workspace_folder if isinstance(workspace_folder, str) else "",
                "activePhotoId": payload.get("activePhotoId", ""),
                "activePhotoFilename": payload.get("activePhotoFilename", ""),
                "filterMode": payload.get("filterMode", "all"),
                "customLuts": payload.get("customLuts", []),
                "items": payload.get("items", []),
            },
        )
        return {"saved": True, "updatedAt": time.strftime("%H:%M:%S")}

    def load_session(self) -> dict[str, Any]:
        with self._lock:
            if not self._settings.get("autoSaveSession", True):
                return {"hasSession": False}

        if not self.session_file.is_file():
            return {"hasSession": False}

        try:
            data = json.loads(self.session_file.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                return {"hasSession": False}
            wf = data.get("workspaceFolderPath", "")
            items = data.get("items", [])
            if wf and Path(wf).is_dir():
                return {"hasSession": True, "mode": "folder", "session": data}
            if isinstance(items, list) and len(items) > 0:
                return {"hasSession": True, "mode": "quick", "session": data}
            return {"hasSession": False}
        except Exception as exc:
            log_event(store_logger, logging.WARNING, "session_load_failed", f"Could not load session.json: {exc}")
            return {"hasSession": False}

    def clear_session(self) -> dict[str, Any]:
        if self.session_file.is_file():
            try:
                self.session_file.unlink()
            except OSError:
                pass
        return {"cleared": True}

    # -------------------- Portable .lutfilmsproj Project Archive (v2.1 + .actinorproj Compat) --------------------

    def build_project_archive(self, payload: dict[str, Any], project_name: str = "") -> dict[str, Any]:
        """Serialize a complete editing workspace/session into a portable `.lutfilmsproj` v2.1 archive."""
        workspace_folder = payload.get("workspaceFolderPath", "")
        if not isinstance(workspace_folder, str):
            workspace_folder = ""
        default_name = Path(workspace_folder).name if workspace_folder.strip() else "LutFilms_Session"
        clean_title = (project_name or default_name or "LutFilms_Session").strip()[:80]
        items = payload.get("items", [])
        if not isinstance(items, list):
            items = []
        custom_luts = payload.get("customLuts", [])
        if not isinstance(custom_luts, list):
            custom_luts = []

        return {
            "format": "lutfilms-project",
            "schemaVersion": "2.1",
            "appVersion": APP_VERSION,
            "projectName": clean_title,
            "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "workspaceFolderPath": workspace_folder,
            "activePhotoId": payload.get("activePhotoId", ""),
            "activePhotoFilename": payload.get("activePhotoFilename", ""),
            "filterMode": payload.get("filterMode", "all"),
            "customLuts": custom_luts,
            "items": items,
        }

    def import_project_archive(self, archive: dict[str, Any]) -> dict[str, Any]:
        """Validate and hydrate a `.lutfilmsproj` (or legacy `.actinorproj`) project archive into active session."""
        if not isinstance(archive, dict):
            raise ValueError("工程文件格式无效（非 JSON 对象）。")

        fmt = str(archive.get("format", "")).strip()
        items = archive.get("items")
        if fmt not in ("lutfilms-project", "actinor-project", "") or not isinstance(items, list):
            raise ValueError("不是有效的 LUTFILMS 潜影工程文件 (.lutfilmsproj)。")

        workspace_folder = archive.get("workspaceFolderPath", "")
        if not isinstance(workspace_folder, str):
            workspace_folder = ""

        session_obj = {
            "version": 2,
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "workspaceFolderPath": workspace_folder,
            "activePhotoId": str(archive.get("activePhotoId", "")),
            "activePhotoFilename": str(archive.get("activePhotoFilename", "")),
            "filterMode": str(archive.get("filterMode", "all")),
            "customLuts": archive.get("customLuts", []) if isinstance(archive.get("customLuts"), list) else [],
            "items": items,
        }

        if workspace_folder.strip():
            folder = Path(workspace_folder.strip())
            if folder.is_dir():
                self.save_folder_sidecar(
                    folder,
                    {
                        "updatedAt": session_obj["updatedAt"],
                        "activePhotoFilename": session_obj["activePhotoFilename"],
                        "filterMode": session_obj["filterMode"],
                        "items": items,
                    },
                )

        _atomic_write_json(self.session_file, session_obj)
        has_valid_folder = bool(workspace_folder.strip() and Path(workspace_folder.strip()).is_dir())
        return {
            "imported": True,
            "projectName": str(archive.get("projectName", "") or "LUTFILMS 工程"),
            "schemaVersion": str(archive.get("schemaVersion", "1.0")),
            "mode": "folder" if has_valid_folder else "quick",
            "folderMissing": bool(workspace_folder.strip() and not has_valid_folder),
            "itemCount": len(items),
            "session": session_obj,
        }

    def open_directory_in_os(self, target_dir: str | None = None) -> dict[str, Any]:
        target = Path(target_dir).expanduser().resolve() if target_dir and target_dir.strip() else self.cache_root
        if not target.is_dir():
            raise FileNotFoundError(f"目录不存在: {target}")
        sys_name = platform.system().lower()
        if sys_name == "windows" and hasattr(os, "startfile"):
            os.startfile(str(target))  # type: ignore[attr-defined]
        elif sys_name == "darwin":
            subprocess.Popen(["open", str(target)])
        else:
            subprocess.Popen(["xdg-open", str(target)])
        return {"opened": str(target)}


ActinorWorkspaceStore = LutFilmsWorkspaceStore

_GLOBAL_STORE: LutFilmsWorkspaceStore | None = None
_STORE_INIT_LOCK = threading.Lock()


def get_workspace_store() -> LutFilmsWorkspaceStore:
    global _GLOBAL_STORE
    with _STORE_INIT_LOCK:
        env_dir = (
            os.environ.get("LUTFILMS_DATA_DIR", "").strip()
            or os.environ.get("ACTINOR_DATA_DIR", "").strip()
        )
        if _GLOBAL_STORE is None or (env_dir and _GLOBAL_STORE.appdata_dir != Path(env_dir).expanduser().resolve()):
            _GLOBAL_STORE = LutFilmsWorkspaceStore()
        return _GLOBAL_STORE
