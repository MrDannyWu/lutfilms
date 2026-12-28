"""Frozen-binary and source-tree path resolution for LUTFILMS · 潜影台 (v2.1+).

Supports three execution topologies transparently:
  1. Source developer / LAN server mode (`python backend/run_server.py`, `启动.bat`)
  2. Standalone frozen desktop executable (`PyInstaller` / `Nuitka` Windows `.exe` & macOS `.app`)
  3. Tauri v2 native sidecar process (`LUTFILMS_DESKTOP=1` / `--sidecar`)
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import sys
from pathlib import Path

_MIGRATED_LEGACY_APPDATA = False


def is_frozen_bundle() -> bool:
    """Return True when running inside a PyInstaller / Nuitka frozen binary."""
    return bool(getattr(sys, "frozen", False))


def is_desktop_runtime() -> bool:
    """Return True when launched as the standalone desktop workstation or Tauri sidecar."""
    if is_frozen_bundle():
        return True
    flag = (
        os.environ.get("LUTFILMS_DESKTOP", "").strip()
        or os.environ.get("ACTINOR_DESKTOP", "").strip()
    ).lower()
    return flag in ("1", "true", "yes", "desktop", "sidecar")


def get_bundle_root() -> Path:
    """Return the read-only resource bundle root (`sys._MEIPASS` when frozen, repo root in source)."""
    meipass = getattr(sys, "_MEIPASS", None)
    if is_frozen_bundle() and meipass:
        return Path(meipass).resolve()
    if is_frozen_bundle():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[2]


def get_backend_root() -> Path:
    """Return backend root directory (`sys._MEIPASS` when frozen, `backend/` in source)."""
    meipass = getattr(sys, "_MEIPASS", None)
    if is_frozen_bundle() and meipass:
        return Path(meipass).resolve()
    if is_frozen_bundle():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def _migrate_legacy_appdata_once(new_dir: Path, legacy_dir: Path) -> None:
    """Seamlessly migrate user settings and session from legacy `Actinor` AppData if present."""
    global _MIGRATED_LEGACY_APPDATA
    if _MIGRATED_LEGACY_APPDATA:
        return
    _MIGRATED_LEGACY_APPDATA = True

    try:
        if not legacy_dir.is_dir() or legacy_dir.resolve() == new_dir.resolve():
            return
        new_dir.mkdir(parents=True, exist_ok=True)
        for fname in ("session.json",):
            src = legacy_dir / fname
            dst = new_dir / fname
            if src.is_file() and not dst.exists():
                shutil.copy2(src, dst)

        src_settings = legacy_dir / "settings.json"
        dst_settings = new_dir / "settings.json"
        if src_settings.is_file() and not dst_settings.exists():
            raw = json.loads(src_settings.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                if raw.get("exportFileSuffix") == "_Actinor":
                    raw["exportFileSuffix"] = "_LutFilms"
                old_default_cache = (legacy_dir / "Cache").resolve()
                cur_cache = str(raw.get("cacheDir", "")).strip()
                if not cur_cache or Path(cur_cache).resolve() == old_default_cache:
                    raw["cacheDir"] = str((new_dir / "Cache").resolve())
                dst_settings.write_text(json.dumps(raw, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def get_user_appdata_dir() -> Path:
    """Resolve OS-standard user application data directory (overrideable via LUTFILMS_DATA_DIR)."""
    env_override = (
        os.environ.get("LUTFILMS_DATA_DIR", "").strip()
        or os.environ.get("ACTINOR_DATA_DIR", "").strip()
    )
    if env_override:
        base = Path(env_override).expanduser().resolve()
        base.mkdir(parents=True, exist_ok=True)
        return base

    sys_name = platform.system().lower()
    if sys_name == "windows":
        local_app = os.environ.get("LOCALAPPDATA", "").strip()
        root = Path(local_app) if local_app else (Path.home() / "AppData" / "Local")
        base = root / "LutFilms"
        legacy = root / "Actinor"
    elif sys_name == "darwin":
        root = Path.home() / "Library" / "Application Support"
        base = root / "LutFilms"
        legacy = root / "Actinor"
    else:
        xdg = os.environ.get("XDG_DATA_HOME", "").strip()
        root = Path(xdg) if xdg else (Path.home() / ".local" / "share")
        base = root / "lutfilms"
        legacy = root / "actinor"

    base.mkdir(parents=True, exist_ok=True)
    _migrate_legacy_appdata_once(base, legacy)
    return base


def get_version_file() -> Path:
    """Locate the single-source-of-truth VERSION file across frozen and source layouts."""
    candidates = [
        get_bundle_root() / "VERSION",
        get_backend_root() / "VERSION",
        Path(__file__).resolve().parents[2] / "VERSION",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return candidates[0]


def get_static_dir() -> Path:
    """Locate the compiled React/WebGL2 static directory across frozen and source layouts."""
    env_static = (
        os.environ.get("LUTFILMS_STATIC_DIR", "").strip()
        or os.environ.get("ACTINOR_STATIC_DIR", "").strip()
    )
    if env_static:
        return Path(env_static).expanduser().resolve()

    candidates = [
        get_bundle_root() / "static",
        get_backend_root() / "static",
        Path(__file__).resolve().parent.parent / "static",
    ]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate
    return candidates[-1]


def get_log_dir() -> Path:
    """Return writable diagnostic log directory (AppData in desktop/frozen mode, backend/logs in dev)."""
    env_log = (
        os.environ.get("LUTFILMS_LOG_DIR", "").strip()
        or os.environ.get("ACTINOR_LOG_DIR", "").strip()
    )
    if env_log:
        return Path(env_log).expanduser().resolve()

    if is_desktop_runtime():
        return get_user_appdata_dir() / "logs"

    return Path(__file__).resolve().parent.parent / "logs"


def get_desktop_icon_file() -> Path | None:
    """Locate bundled `lutfilms.ico` / `icon.png` across frozen and source layouts."""
    ext_names = (
        ("lutfilms.ico", "icon.png")
        if platform.system().lower() == "windows"
        else ("lutfilms.icns", "icon.png")
    )
    roots = [
        get_bundle_root() / "icons",
        get_bundle_root() / "desktop" / "icons",
        Path(__file__).resolve().parents[2] / "desktop" / "icons",
    ]
    for root in roots:
        for name in ext_names:
            candidate = root / name
            if candidate.is_file():
                return candidate
    return None
