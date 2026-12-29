"""Native OS desktop bridge for LUTFILMS · 潜影台 v2.1 standalone desktop workstation.

Provides zero-dependency cross-platform native integration:
  - Win32 `comdlg32` (`GetSaveFileNameW` / `GetOpenFileNameW`) & `shell32` (`SHBrowseForFolderW`),
    macOS `osascript`, and Linux `zenity` native file/folder dialogs (works inside frozen `.exe`!).
  - Native file manager highlight/reveal (`explorer.exe /select,...`, `open -R`, `xdg-open`).
  - Loopback-only security enforcement so LAN browser clients never trigger dialogs on the host PC.
  - Desktop window heartbeat & lifecycle tracking for clean background engine shutdown.
"""

from __future__ import annotations

import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Any

from fastapi import HTTPException, Request

from .runtime_paths import (
    get_backend_root,
    get_desktop_icon_file,
    get_user_appdata_dir,
    is_desktop_runtime,
    is_frozen_bundle,
)
from .version import APP_VERSION

_DIALOG_LOCK = threading.Lock()
_LAUNCH_QUEUE_LOCK = threading.Lock()
_PENDING_LAUNCH_PATHS: list[str] = []
_REGISTERED_WIN32_HWND: int = 0
_CACHED_WIN32_HICONS: dict[str, tuple[int, int]] = {}

STUDIO_WINDOW_THEMES: dict[str, dict[str, Any]] = {
    "titanium": {
        "bg_hex": "#14171B",
        "fg_hex": "#ECEFF4",
        "sub_hex": "#9DA6B5",
        "accent_hex": "#D84A38",
        "immersive_dark": 1,
        "caption_bgr": 0x001B1714,  # #14171B in 0x00BBGGRR
        "text_bgr": 0x00F4EFEC,     # #ECEFF4 in 0x00BBGGRR
        "border_bgr": 0x00362D27,   # #272D36 in 0x00BBGGRR
    },
    "linen": {
        "bg_hex": "#E6E0D5",
        "fg_hex": "#1D1C19",
        "sub_hex": "#6E675E",
        "accent_hex": "#A83E30",
        "immersive_dark": 0,
        "caption_bgr": 0x00D5E0E6,  # #E6E0D5 in 0x00BBGGRR
        "text_bgr": 0x00191C1D,     # #1D1C19 in 0x00BBGGRR
        "border_bgr": 0x00B8C5CC,   # #CCC5B8 in 0x00BBGGRR
    },
    "safelight": {
        "bg_hex": "#0D0909",
        "fg_hex": "#EEDBD4",
        "sub_hex": "#B4948B",
        "accent_hex": "#CF4B3A",
        "immersive_dark": 1,
        "caption_bgr": 0x0009090D,  # #0D0909 in 0x00BBGGRR
        "text_bgr": 0x00D4DBEE,     # #EEDBD4 in 0x00BBGGRR
        "border_bgr": 0x0019192C,   # #2C1919 in 0x00BBGGRR
    },
    "obsidian": {
        "bg_hex": "#111110",
        "fg_hex": "#ECE9E2",
        "sub_hex": "#A6A198",
        "accent_hex": "#CCA05A",
        "immersive_dark": 1,
        "caption_bgr": 0x00101111,  # #111110 in 0x00BBGGRR
        "text_bgr": 0x00E2E9EC,     # #ECE9E2 in 0x00BBGGRR
        "border_bgr": 0x00222527,   # #272522 in 0x00BBGGRR
    },
}


def get_studio_window_palette(studio_theme: str | None) -> tuple[str, dict[str, Any]]:
    norm = str(studio_theme or "titanium").strip().lower()
    if norm not in STUDIO_WINDOW_THEMES:
        norm = "titanium"
    return norm, STUDIO_WINDOW_THEMES[norm]


def register_native_window_handle(hwnd: int) -> None:
    """Record the active process's native Win32 top-level HWND for instant DWM theme updates."""
    global _REGISTERED_WIN32_HWND
    if hwnd and int(hwnd) > 0:
        _REGISTERED_WIN32_HWND = int(hwnd)
        os.environ["LUTFILMS_WIN32_HWND"] = str(int(hwnd))


def apply_native_window_theme(
    studio_theme: str | None,
    icon_path: Path | None = None,
    title: str = "LUTFILMS · 潜影台",
    wait_for_window: bool = False,
) -> dict[str, Any]:
    """Synchronize the native Windows 10/11 DWM titlebar caption, text, border & caption buttons with studioTheme."""
    norm_theme, pal = get_studio_window_palette(studio_theme)
    if platform.system().lower() != "windows" or not is_desktop_runtime():
        return {"applied": False, "theme": norm_theme, "reason": "non-win32-desktop"}

    try:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32  # type: ignore[attr-defined]
        dwmapi = ctypes.windll.dwmapi  # type: ignore[attr-defined]
        cur_pid = os.getpid()

        user32.IsWindow.argtypes = [wintypes.HWND]
        user32.IsWindow.restype = wintypes.BOOL
        user32.IsWindowVisible.argtypes = [wintypes.HWND]
        user32.IsWindowVisible.restype = wintypes.BOOL
        user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user32.GetWindowThreadProcessId.restype = wintypes.DWORD
        user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        user32.FindWindowW.restype = wintypes.HWND
        user32.SendMessageW.argtypes = [
            wintypes.HWND,
            wintypes.UINT,
            wintypes.WPARAM,
            wintypes.LPARAM,
        ]
        user32.SendMessageW.restype = wintypes.LPARAM
        user32.SetWindowPos.argtypes = [
            wintypes.HWND,
            wintypes.HWND,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            wintypes.UINT,
        ]
        user32.SetWindowPos.restype = wintypes.BOOL
        user32.RedrawWindow.argtypes = [
            wintypes.HWND,
            ctypes.c_void_p,
            wintypes.HRGN,
            wintypes.UINT,
        ]
        user32.RedrawWindow.restype = wintypes.BOOL
        dwmapi.DwmSetWindowAttribute.argtypes = [
            wintypes.HWND,
            wintypes.DWORD,
            ctypes.c_void_p,
            wintypes.DWORD,
        ]
        dwmapi.DwmSetWindowAttribute.restype = ctypes.c_long

        def _belongs_to_current_pid(candidate: int) -> bool:
            if not candidate or not user32.IsWindow(candidate):
                return False
            win_pid = wintypes.DWORD(0)
            user32.GetWindowThreadProcessId(candidate, ctypes.byref(win_pid))
            return int(win_pid.value) == cur_pid

        def _locate_hwnd() -> int:
            if _belongs_to_current_pid(_REGISTERED_WIN32_HWND):
                return _REGISTERED_WIN32_HWND
            env_val = os.environ.get("LUTFILMS_WIN32_HWND", "").strip()
            if env_val.isdigit() and _belongs_to_current_pid(int(env_val)):
                return int(env_val)
            by_title = int(user32.FindWindowW(None, title) or 0)
            if _belongs_to_current_pid(by_title):
                return by_title

            found: list[int] = []
            WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

            def _enum_cb(h: int, _lp: int) -> bool:
                if user32.IsWindowVisible(h) and _belongs_to_current_pid(h):
                    length = user32.GetWindowTextLengthW(h)
                    if length > 0:
                        buf = ctypes.create_unicode_buffer(length + 1)
                        user32.GetWindowTextW(h, buf, length + 1)
                        if "LUTFILMS" in buf.value or title in buf.value:
                            found.append(int(h))
                            return False
                return True

            user32.EnumWindows(WNDENUMPROC(_enum_cb), 0)
            return found[0] if found else 0

        hwnd = _locate_hwnd()
        if not hwnd and wait_for_window:
            for _ in range(35):
                time.sleep(0.03)
                hwnd = _locate_hwnd()
                if hwnd:
                    break

        if not hwnd:
            return {"applied": False, "theme": norm_theme, "reason": "hwnd-not-found"}

        register_native_window_handle(hwnd)

        # DWMWA_USE_IMMERSIVE_DARK_MODE = 20 (and 19 on older Win10 builds)
        dark_val = ctypes.c_int(int(pal["immersive_dark"]))
        dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(dark_val), ctypes.sizeof(dark_val))
        dwmapi.DwmSetWindowAttribute(hwnd, 19, ctypes.byref(dark_val), ctypes.sizeof(dark_val))

        # Windows 11 DWM caption (35), text (36), and border (34) COLORREF (0x00BBGGRR)
        caption_bgr = ctypes.c_uint32(int(pal["caption_bgr"]))
        text_bgr = ctypes.c_uint32(int(pal["text_bgr"]))
        border_bgr = ctypes.c_uint32(int(pal["border_bgr"]))
        dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(caption_bgr), ctypes.sizeof(caption_bgr))
        dwmapi.DwmSetWindowAttribute(hwnd, 36, ctypes.byref(text_bgr), ctypes.sizeof(text_bgr))
        dwmapi.DwmSetWindowAttribute(hwnd, 34, ctypes.byref(border_bgr), ctypes.sizeof(border_bgr))

        effective_icon = icon_path if (icon_path and icon_path.is_file()) else get_desktop_icon_file()
        if effective_icon and effective_icon.is_file() and effective_icon.suffix.lower() == ".ico":
            ico_key = str(effective_icon.resolve())
            cached_pair = _CACHED_WIN32_HICONS.get(ico_key)
            if cached_pair is None:
                IMAGE_ICON = 1
                LR_LOADFROMFILE = 0x0010
                user32.LoadImageW.argtypes = [
                    wintypes.HINSTANCE,
                    wintypes.LPCWSTR,
                    wintypes.UINT,
                    ctypes.c_int,
                    ctypes.c_int,
                    wintypes.UINT,
                ]
                user32.LoadImageW.restype = wintypes.HANDLE
                hb = int(user32.LoadImageW(None, ico_key, IMAGE_ICON, 48, 48, LR_LOADFROMFILE) or 0)
                hs = int(user32.LoadImageW(None, ico_key, IMAGE_ICON, 16, 16, LR_LOADFROMFILE) or 0)
                if hb or hs:
                    cached_pair = (hb, hs)
                    _CACHED_WIN32_HICONS[ico_key] = cached_pair
            if cached_pair:
                hicon_big, hicon_small = cached_pair
                WM_SETICON = 0x0080
                if hicon_big:
                    user32.SendMessageW(hwnd, WM_SETICON, 1, hicon_big)
                if hicon_small:
                    user32.SendMessageW(hwnd, WM_SETICON, 0, hicon_small)
                # Update Win32 window class icons (GCLP_HICON=-14, GCLP_HICONSM=-34) for Win11 Task Manager child row
                try:
                    if ctypes.sizeof(ctypes.c_void_p) == 8 and hasattr(user32, "SetClassLongPtrW"):
                        user32.SetClassLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_void_p]
                        user32.SetClassLongPtrW.restype = ctypes.c_void_p
                        if hicon_big:
                            user32.SetClassLongPtrW(hwnd, -14, ctypes.c_void_p(hicon_big))
                        if hicon_small:
                            user32.SetClassLongPtrW(hwnd, -34, ctypes.c_void_p(hicon_small))
                except Exception:
                    pass

        # Force immediate non-client DWM frame & caption button repaint (< 1ms)
        SWP_FLAGS = 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020  # NOSIZE|NOMOVE|NOZORDER|NOACTIVATE|FRAMECHANGED
        user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_FLAGS)
        RDW_FLAGS = 0x0001 | 0x0100 | 0x0400  # RDW_INVALIDATE | RDW_UPDATENOW | RDW_FRAME
        user32.RedrawWindow(hwnd, None, None, RDW_FLAGS)

        return {"applied": True, "theme": norm_theme, "bgHex": pal["bg_hex"]}
    except Exception as exc:
        return {"applied": False, "theme": norm_theme, "reason": str(exc)}

LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}

FILE_KIND_FILTERS: dict[str, tuple[str, str, list[tuple[str, str]]]] = {
    "jpg": ("导出 JPEG 母版", "jpg", [("JPEG 4:4:4 图像 (*.jpg;*.jpeg)", "*.jpg;*.jpeg"), ("所有文件 (*.*)", "*.*")]),
    "png": ("导出无损 PNG 母版", "png", [("PNG 无损图像 (*.png)", "*.png"), ("所有文件 (*.*)", "*.*")]),
    "tiff": ("导出印刷级 TIFF 母版", "tif", [("TIFF 无损母版 (*.tif;*.tiff)", "*.tif;*.tiff"), ("所有文件 (*.*)", "*.*")]),
    "recipe-card": ("保存隐写配方分享卡", "png", [("LUTFILMS 配方分享卡 (*.png)", "*.png"), ("所有文件 (*.*)", "*.*")]),
    "pdf": ("导出 300 DPI 摄影画册 PDF", "pdf", [("PDF 摄影画册 (*.pdf)", "*.pdf"), ("所有文件 (*.*)", "*.*")]),
    "cube": ("导出 33×33×33 3D LUT", "cube", [("3D LUT 色彩查找表 (*.cube)", "*.cube"), ("所有文件 (*.*)", "*.*")]),
    "zip": ("保存批量冲印归档包", "zip", [("ZIP 归档包 (*.zip)", "*.zip"), ("所有文件 (*.*)", "*.*")]),
    "project": (
        "保存 LUTFILMS 潜影工程",
        "lutfilmsproj",
        [
            ("LUTFILMS 潜影工程 (*.lutfilmsproj)", "*.lutfilmsproj"),
            ("兼容旧版潜影工程 (*.actinorproj)", "*.actinorproj"),
            ("JSON 文件 (*.json)", "*.json"),
        ],
    ),
}


def is_loopback_request(request: Request) -> bool:
    """Check whether an HTTP request originates from the local machine or holds the desktop token."""
    expected_token = (
        os.environ.get("LUTFILMS_DESKTOP_TOKEN", "").strip()
        or os.environ.get("ACTINOR_DESKTOP_TOKEN", "").strip()
    )
    supplied_token = (
        request.headers.get("X-LutFilms-Desktop-Token", "").strip()
        or request.headers.get("X-Actinor-Desktop-Token", "").strip()
    )
    if expected_token and supplied_token and supplied_token == expected_token:
        return True

    client_host = (request.client.host if request.client else "").strip().lower()
    if client_host in LOOPBACK_HOSTS or client_host.startswith("127."):
        return True
    return False


def verify_desktop_loopback_access(request: Request) -> None:
    """Guard host-OS dialog and file-reveal endpoints strictly to local loopback requests."""
    if not is_loopback_request(request):
        raise HTTPException(
            status_code=403,
            detail="原生桌面系统对话框与文件定位仅限本机客户端调用。",
        )


def sanitize_filename(filename: str, fallback: str = "LutFilms_Export.jpg") -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", (filename or "").strip())
    cleaned = cleaned.strip(" .")
    return cleaned[:180] if cleaned else fallback


# ==================== Desktop Window Heartbeat Tracker ====================


class DesktopLifecycleTracker:
    """Tracks live desktop WebView client heartbeats so standalone mode shuts down on window close."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.boot_ts = time.monotonic()
        self.last_ping_ts = 0.0
        self.ever_connected = False
        self.closing_requested = False
        self.active_clients: dict[str, float] = {}

    def record_heartbeat(self, client_id: str = "main", action: str = "ping") -> dict[str, Any]:
        now = time.monotonic()
        cid = (client_id or "main").strip()[:64]
        with self._lock:
            if action == "closing":
                self.active_clients.pop(cid, None)
                if not self.active_clients:
                    self.closing_requested = True
                    self.last_ping_ts = now
            else:
                self.ever_connected = True
                self.closing_requested = False
                self.last_ping_ts = now
                self.active_clients[cid] = now
            return {
                "ok": True,
                "activeClients": len(self.active_clients),
                "closingRequested": self.closing_requested,
                "hasPendingLaunch": has_pending_launch_paths(),
            }

    def should_auto_exit(self, idle_timeout_sec: float = 12.0, close_grace_sec: float = 2.2) -> bool:
        now = time.monotonic()
        with self._lock:
            # Prune stale tabs older than idle_timeout_sec
            stale = [k for k, ts in self.active_clients.items() if (now - ts) > idle_timeout_sec]
            for k in stale:
                self.active_clients.pop(k, None)

            if not self.ever_connected:
                return False
            if self.active_clients:
                return False
            if self.closing_requested and (now - self.last_ping_ts) >= close_grace_sec:
                return True
            if (now - self.last_ping_ts) >= idle_timeout_sec:
                return True
            return False


_LIFECYCLE = DesktopLifecycleTracker()


def get_lifecycle_tracker() -> DesktopLifecycleTracker:
    return _LIFECYCLE


# ==================== Native Cross-Platform OS Dialogs ====================


def _build_win32_filter_string(filters: list[tuple[str, str]]) -> str:
    parts: list[str] = []
    for label, pattern in filters:
        parts.append(label)
        parts.append(pattern)
    return "\0".join(parts) + "\0\0"


def _win32_save_file_dialog(
    default_filename: str,
    initial_dir: str,
    title: str,
    def_ext: str,
    filters: list[tuple[str, str]],
) -> str:
    """Open native Windows 10/11 Explorer 'Save As' dialog via ctypes comdlg32.GetSaveFileNameW."""
    import ctypes
    from ctypes import wintypes

    class OPENFILENAMEW(ctypes.Structure):
        _fields_ = [
            ("lStructSize", wintypes.DWORD),
            ("hwndOwner", wintypes.HWND),
            ("hInstance", wintypes.HINSTANCE),
            ("lpstrFilter", wintypes.LPCWSTR),
            ("lpstrCustomFilter", wintypes.LPWSTR),
            ("nMaxCustFilter", wintypes.DWORD),
            ("nFilterIndex", wintypes.DWORD),
            ("lpstrFile", wintypes.LPWSTR),
            ("nMaxFile", wintypes.DWORD),
            ("lpstrFileTitle", wintypes.LPWSTR),
            ("nMaxFileTitle", wintypes.DWORD),
            ("lpstrInitialDir", wintypes.LPCWSTR),
            ("lpstrTitle", wintypes.LPCWSTR),
            ("Flags", wintypes.DWORD),
            ("nFileOffset", wintypes.WORD),
            ("nFileExtension", wintypes.WORD),
            ("lpstrDefExt", wintypes.LPCWSTR),
            ("lCustData", wintypes.LPARAM),
            ("lpfnHook", wintypes.LPVOID),
            ("lpTemplateName", wintypes.LPCWSTR),
            ("pvReserved", wintypes.LPVOID),
            ("dwReserved", wintypes.DWORD),
            ("FlagsEx", wintypes.DWORD),
        ]

    buf_len = 4096
    file_buf = ctypes.create_unicode_buffer(default_filename, buf_len)
    filter_str = _build_win32_filter_string(filters)

    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    user32.GetForegroundWindow.restype = wintypes.HWND
    hwnd = user32.GetForegroundWindow()

    ofn = OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(OPENFILENAMEW)
    ofn.hwndOwner = hwnd
    ofn.lpstrFilter = filter_str
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(file_buf, wintypes.LPWSTR)
    ofn.nMaxFile = buf_len
    ofn.lpstrInitialDir = os.path.normpath(initial_dir) if initial_dir and os.path.isdir(initial_dir) else None
    ofn.lpstrTitle = title
    # OFN_EXPLORER | OFN_OVERWRITEPROMPT | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST
    ofn.Flags = 0x00080000 | 0x00000002 | 0x00000008 | 0x00000800
    ofn.lpstrDefExt = def_ext.lstrip(".")[:16] if def_ext else None

    comdlg32 = ctypes.windll.comdlg32  # type: ignore[attr-defined]
    comdlg32.GetSaveFileNameW.argtypes = [ctypes.POINTER(OPENFILENAMEW)]
    comdlg32.GetSaveFileNameW.restype = wintypes.BOOL

    ok = comdlg32.GetSaveFileNameW(ctypes.byref(ofn))
    return os.path.normpath(file_buf.value.strip()) if ok and file_buf.value.strip() else ""


def _win32_open_file_dialog(
    initial_dir: str,
    title: str,
    filters: list[tuple[str, str]],
) -> str:
    """Open native Windows 10/11 Explorer 'Open File' dialog via ctypes comdlg32.GetOpenFileNameW."""
    import ctypes
    from ctypes import wintypes

    class OPENFILENAMEW(ctypes.Structure):
        _fields_ = [
            ("lStructSize", wintypes.DWORD),
            ("hwndOwner", wintypes.HWND),
            ("hInstance", wintypes.HINSTANCE),
            ("lpstrFilter", wintypes.LPCWSTR),
            ("lpstrCustomFilter", wintypes.LPWSTR),
            ("nMaxCustFilter", wintypes.DWORD),
            ("nFilterIndex", wintypes.DWORD),
            ("lpstrFile", wintypes.LPWSTR),
            ("nMaxFile", wintypes.DWORD),
            ("lpstrFileTitle", wintypes.LPWSTR),
            ("nMaxFileTitle", wintypes.DWORD),
            ("lpstrInitialDir", wintypes.LPCWSTR),
            ("lpstrTitle", wintypes.LPCWSTR),
            ("Flags", wintypes.DWORD),
            ("nFileOffset", wintypes.WORD),
            ("nFileExtension", wintypes.WORD),
            ("lpstrDefExt", wintypes.LPCWSTR),
            ("lCustData", wintypes.LPARAM),
            ("lpfnHook", wintypes.LPVOID),
            ("lpTemplateName", wintypes.LPCWSTR),
            ("pvReserved", wintypes.LPVOID),
            ("dwReserved", wintypes.DWORD),
            ("FlagsEx", wintypes.DWORD),
        ]

    buf_len = 4096
    file_buf = ctypes.create_unicode_buffer("", buf_len)
    filter_str = _build_win32_filter_string(filters)

    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    user32.GetForegroundWindow.restype = wintypes.HWND
    hwnd = user32.GetForegroundWindow()

    ofn = OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(OPENFILENAMEW)
    ofn.hwndOwner = hwnd
    ofn.lpstrFilter = filter_str
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(file_buf, wintypes.LPWSTR)
    ofn.nMaxFile = buf_len
    ofn.lpstrInitialDir = os.path.normpath(initial_dir) if initial_dir and os.path.isdir(initial_dir) else None
    ofn.lpstrTitle = title
    # OFN_EXPLORER | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR
    ofn.Flags = 0x00080000 | 0x00001000 | 0x00000800 | 0x00000008

    comdlg32 = ctypes.windll.comdlg32  # type: ignore[attr-defined]
    comdlg32.GetOpenFileNameW.argtypes = [ctypes.POINTER(OPENFILENAMEW)]
    comdlg32.GetOpenFileNameW.restype = wintypes.BOOL

    ok = comdlg32.GetOpenFileNameW(ctypes.byref(ofn))
    return os.path.normpath(file_buf.value.strip()) if ok and file_buf.value.strip() else ""


def win32_pick_folder_dialog(initial_dir: str = "", title: str = "选择文件夹") -> str:
    """In-process Win32 `SHBrowseForFolderW` folder dialog that works inside frozen `.exe` bundles."""
    import ctypes
    from ctypes import wintypes

    BROWSECBPROC = ctypes.WINFUNCTYPE(ctypes.c_int, wintypes.HWND, wintypes.UINT, wintypes.LPARAM, wintypes.LPARAM)

    class BROWSEINFOW(ctypes.Structure):
        _fields_ = [
            ("hwndOwner", wintypes.HWND),
            ("pidlRoot", wintypes.LPVOID),
            ("pszDisplayName", wintypes.LPWSTR),
            ("lpszTitle", wintypes.LPCWSTR),
            ("ulFlags", wintypes.UINT),
            ("lpfn", BROWSECBPROC),
            ("lParam", wintypes.LPARAM),
            ("iImage", ctypes.c_int),
        ]

    init_norm = os.path.normpath(initial_dir) if initial_dir and os.path.isdir(initial_dir) else ""
    init_buf = ctypes.create_unicode_buffer(init_norm, 1024)

    BFFM_INITIALIZED = 1
    BFFM_SETSELECTIONW = 0x0400 + 103

    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    user32.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.SendMessageW.restype = wintypes.LPARAM
    user32.GetForegroundWindow.restype = wintypes.HWND

    @BROWSECBPROC
    def _on_browse_event(hwnd: int, msg: int, _lp: int, _data: int) -> int:
        if msg == BFFM_INITIALIZED and init_norm:
            user32.SendMessageW(hwnd, BFFM_SETSELECTIONW, 1, ctypes.addressof(init_buf))
        return 0

    ole32 = ctypes.windll.ole32  # type: ignore[attr-defined]
    ole32.CoInitializeEx(None, 0x2)  # COINIT_APARTMENTTHREADED

    disp_buf = ctypes.create_unicode_buffer("", 260)
    bi = BROWSEINFOW()
    bi.hwndOwner = user32.GetForegroundWindow()
    bi.pidlRoot = None
    bi.pszDisplayName = ctypes.cast(disp_buf, wintypes.LPWSTR)
    bi.lpszTitle = title
    # BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE | BIF_EDITBOX
    bi.ulFlags = 0x0001 | 0x0040 | 0x0010
    bi.lpfn = _on_browse_event
    bi.lParam = 0

    shell32 = ctypes.windll.shell32  # type: ignore[attr-defined]
    shell32.SHBrowseForFolderW.argtypes = [ctypes.POINTER(BROWSEINFOW)]
    shell32.SHBrowseForFolderW.restype = wintypes.LPVOID
    shell32.SHGetPathFromIDListW.argtypes = [wintypes.LPVOID, wintypes.LPWSTR]
    shell32.SHGetPathFromIDListW.restype = wintypes.BOOL
    ole32.CoTaskMemFree.argtypes = [wintypes.LPVOID]

    pidl = shell32.SHBrowseForFolderW(ctypes.byref(bi))
    if not pidl:
        return ""
    try:
        out_buf = ctypes.create_unicode_buffer("", 2048)
        ok = shell32.SHGetPathFromIDListW(pidl, out_buf)
        return os.path.normpath(out_buf.value.strip()) if ok and out_buf.value.strip() else ""
    finally:
        ole32.CoTaskMemFree(pidl)


def prompt_native_save_file(
    suggested_filename: str,
    kind: str = "jpg",
    initial_dir: str = "",
) -> dict[str, Any]:
    """Open native OS 'Save As' dialog across Windows, macOS, and Linux."""
    if not _DIALOG_LOCK.acquire(blocking=False):
        raise RuntimeError("系统文件对话框已打开，请先完成当前选择。")
    try:
        title, def_ext, filters = FILE_KIND_FILTERS.get(kind, FILE_KIND_FILTERS["jpg"])
        clean_name = sanitize_filename(suggested_filename, f"LutFilms_Export.{def_ext}")
        if "." not in clean_name and def_ext:
            clean_name = f"{clean_name}.{def_ext}"

        init_dir = initial_dir if initial_dir and os.path.isdir(initial_dir) else str(Path.home())
        sys_name = platform.system().lower()
        chosen = ""

        if sys_name == "windows":
            chosen = _win32_save_file_dialog(clean_name, init_dir, title, def_ext, filters)
        elif sys_name == "darwin":
            safe_title = title.replace('"', "")
            safe_name = clean_name.replace('"', "")
            safe_dir = init_dir.replace('"', "")
            script = (
                f'POSIX path of (choose file name with prompt "{safe_title}" '
                f'default name "{safe_name}" default location POSIX file "{safe_dir}")'
            )
            proc = subprocess.run(["osascript", "-e", script], capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        elif shutil.which("zenity"):
            target_guess = str(Path(init_dir) / clean_name)
            cmd = [
                "zenity",
                "--file-selection",
                "--save",
                "--confirm-overwrite",
                f"--title={title}",
                f"--filename={target_guess}",
            ]
            proc = subprocess.run(cmd, capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        else:
            raise NotImplementedError("当前操作系统未检测到原生文件保存对话框组件")

        if not chosen:
            return {"path": "", "cancelled": True}

        final_path = Path(os.path.normpath(chosen))
        if not final_path.suffix and def_ext:
            final_path = final_path.with_suffix(f".{def_ext}")
        return {"path": str(final_path), "cancelled": False}
    finally:
        _DIALOG_LOCK.release()


def prompt_native_open_file(
    kind: str = "project",
    initial_dir: str = "",
) -> dict[str, Any]:
    """Open native OS 'Open File' dialog (used for opening `.lutfilmsproj` / `.actinorproj` projects)."""
    if not _DIALOG_LOCK.acquire(blocking=False):
        raise RuntimeError("系统文件对话框已打开，请先完成当前选择。")
    try:
        if kind == "project":
            title = "打开 LUTFILMS 潜影工程"
            filters = [
                ("LUTFILMS 潜影工程 (*.lutfilmsproj;*.actinorproj;*.json)", "*.lutfilmsproj;*.actinorproj;*.json"),
                ("所有文件 (*.*)", "*.*"),
            ]
        else:
            title = "选择文件"
            filters = [("所有文件 (*.*)", "*.*")]

        init_dir = initial_dir if initial_dir and os.path.isdir(initial_dir) else str(Path.home())
        sys_name = platform.system().lower()
        chosen = ""

        if sys_name == "windows":
            chosen = _win32_open_file_dialog(init_dir, title, filters)
        elif sys_name == "darwin":
            safe_title = title.replace('"', "")
            safe_dir = init_dir.replace('"', "")
            script = f'POSIX path of (choose file with prompt "{safe_title}" default location POSIX file "{safe_dir}")'
            proc = subprocess.run(["osascript", "-e", script], capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        elif shutil.which("zenity"):
            cmd = ["zenity", "--file-selection", f"--title={title}", f"--filename={init_dir.rstrip('/')}/"]
            proc = subprocess.run(cmd, capture_output=True, timeout=900)
            chosen = proc.stdout.decode("utf-8", errors="ignore").strip() if proc.returncode == 0 else ""
        else:
            raise NotImplementedError("当前操作系统未检测到原生文件打开对话框组件")

        if not chosen:
            return {"path": "", "cancelled": True}
        return {"path": os.path.normpath(chosen), "cancelled": False}
    finally:
        _DIALOG_LOCK.release()


def reveal_in_file_manager(target_path: str) -> dict[str, Any]:
    """Highlight a saved file or open a directory in Windows Explorer / macOS Finder / Linux."""
    if not target_path or not target_path.strip():
        raise FileNotFoundError("未提供有效的文件或目录路径。")

    resolved = Path(target_path.strip()).expanduser().resolve()
    if not resolved.exists():
        raise FileNotFoundError(f"目标路径不存在: {resolved}")

    sys_name = platform.system().lower()
    if sys_name == "windows":
        norm = os.path.normpath(str(resolved))
        if resolved.is_file():
            subprocess.Popen(["explorer.exe", f"/select,{norm}"])
        else:
            subprocess.Popen(["explorer.exe", norm])
    elif sys_name == "darwin":
        if resolved.is_file():
            subprocess.Popen(["open", "-R", str(resolved)])
        else:
            subprocess.Popen(["open", str(resolved)])
    else:
        folder = resolved if resolved.is_dir() else resolved.parent
        subprocess.Popen(["xdg-open", str(folder)])

    return {
        "revealed": str(resolved),
        "isFile": resolved.is_file(),
    }


def open_external_url_in_os(target_url: str) -> dict[str, Any]:
    """Safely launch an external HTTPS/HTTP/mailto link in the host OS default browser or mail client."""
    clean = (target_url or "").strip()
    if not clean or len(clean) > 2048 or any(ch in clean for ch in ("\r", "\n", "\x00")):
        raise ValueError("无效的链接地址。")

    parsed = urllib.parse.urlparse(clean)
    scheme = (parsed.scheme or "").lower()
    if scheme in ("https", "http"):
        if not parsed.netloc:
            raise ValueError("无效的网页域名地址。")
    elif scheme == "mailto":
        if not parsed.path or "@" not in parsed.path:
            raise ValueError("无效的电子邮箱地址。")
    else:
        raise ValueError("仅支持打开 https、http 或 mailto 协议链接。")

    opened = bool(webbrowser.open(clean, new=2))
    return {"opened": opened, "url": clean}


def enqueue_launch_paths(paths: list[str] | None) -> int:
    """Queue CLI or OS file-association paths to be opened by the workstation UI."""
    if not paths:
        return 0
    added = 0
    with _LAUNCH_QUEUE_LOCK:
        for raw in paths:
            clean = (raw or "").strip().strip('"')
            if not clean or clean.startswith("-"):
                continue
            try:
                resolved = str(Path(clean).expanduser().resolve())
            except Exception:
                continue
            if Path(resolved).exists() and resolved not in _PENDING_LAUNCH_PATHS:
                _PENDING_LAUNCH_PATHS.append(resolved)
                added += 1
    return added


def has_pending_launch_paths() -> bool:
    with _LAUNCH_QUEUE_LOCK:
        return len(_PENDING_LAUNCH_PATHS) > 0


def pop_pending_launch_paths() -> list[str]:
    with _LAUNCH_QUEUE_LOCK:
        items = list(_PENDING_LAUNCH_PATHS)
        _PENDING_LAUNCH_PATHS.clear()
        return items


def _resolve_desktop_launch_command() -> tuple[str, str, str]:
    """Return (command_str, target_exe, icon_path) for file association & desktop shortcuts."""
    icon = get_desktop_icon_file()
    icon_str = str(icon) if icon and icon.is_file() else ""
    if is_frozen_bundle():
        exe = str(Path(sys.executable).resolve())
        return f'"{exe}" "%1"', exe, (icon_str or f"{exe},0")

    desktop_py = (get_backend_root() / "desktop_app.py").resolve()
    py_exe = Path(sys.executable).resolve()
    pyw = py_exe.with_name("pythonw.exe")
    runner = str(pyw if pyw.is_file() else py_exe)
    return f'"{runner}" "{desktop_py}" "%1"', runner, icon_str


def get_file_association_status() -> dict[str, Any]:
    """Check current-user (`HKCU\\Software\\Classes`) `.lutfilmsproj` file association status on Windows."""
    sys_name = platform.system().lower()
    cmd_str, exe_path, _ = _resolve_desktop_launch_command()
    if sys_name != "windows":
        return {
            "supported": False,
            "registered": False,
            "platform": sys_name,
            "executable": exe_path,
        }
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Classes\.lutfilmsproj") as k_ext:
            prog_id, _ = winreg.QueryValueEx(k_ext, "")
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER, rf"Software\Classes\{prog_id}\shell\open\command"
        ) as k_cmd:
            cur_cmd, _ = winreg.QueryValueEx(k_cmd, "")
        is_reg = bool(prog_id == "LutFilms.Project" and cur_cmd and "lutfilms" in cur_cmd.lower())
        return {
            "supported": True,
            "registered": is_reg,
            "platform": sys_name,
            "executable": exe_path,
            "command": str(cur_cmd or ""),
            "expectedCommand": cmd_str,
        }
    except OSError:
        return {
            "supported": True,
            "registered": False,
            "platform": sys_name,
            "executable": exe_path,
            "command": "",
            "expectedCommand": cmd_str,
        }


def set_file_association(register: bool = True) -> dict[str, Any]:
    """Register or remove current-user (`HKCU`) `.lutfilmsproj` / `.actinorproj` double-click file association."""
    if platform.system().lower() != "windows":
        raise NotImplementedError("系统文件双击关联注册仅在 Windows 桌面环境下支持（macOS 由 Info.plist 自动声明）。")

    import ctypes
    import winreg

    prog_id = "LutFilms.Project"
    cmd_str, _, icon_str = _resolve_desktop_launch_command()

    if register:
        for ext in (".lutfilmsproj", ".actinorproj"):
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"Software\Classes\{ext}") as k_ext:
                winreg.SetValueEx(k_ext, "", 0, winreg.REG_SZ, prog_id)

        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"Software\Classes\{prog_id}") as k_prog:
            winreg.SetValueEx(k_prog, "", 0, winreg.REG_SZ, "LUTFILMS 潜影工程归档")

        if icon_str:
            with winreg.CreateKey(
                winreg.HKEY_CURRENT_USER, rf"Software\Classes\{prog_id}\DefaultIcon"
            ) as k_ico:
                winreg.SetValueEx(k_ico, "", 0, winreg.REG_SZ, icon_str)

        with winreg.CreateKey(
            winreg.HKEY_CURRENT_USER, rf"Software\Classes\{prog_id}\shell\open\command"
        ) as k_cmd:
            winreg.SetValueEx(k_cmd, "", 0, winreg.REG_SZ, cmd_str)
    else:
        def _del_tree(subkey: str) -> None:
            try:
                with winreg.OpenKey(
                    winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_READ | winreg.KEY_WRITE
                ) as k:
                    while True:
                        try:
                            child = winreg.EnumKey(k, 0)
                            _del_tree(f"{subkey}\\{child}")
                        except OSError:
                            break
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, subkey)
            except OSError:
                pass

        for ext in (".lutfilmsproj", ".actinorproj"):
            _del_tree(rf"Software\Classes\{ext}")
        _del_tree(rf"Software\Classes\{prog_id}")

    try:
        # SHCNE_ASSOCCHANGED = 0x08000000, SHCNF_IDLIST = 0x0000
        ctypes.windll.shell32.SHChangeNotify(0x08000000, 0x0000, None, None)  # type: ignore[attr-defined]
    except Exception:
        pass

    return get_file_association_status()


def create_desktop_shortcut() -> dict[str, Any]:
    """Create a `LUTFILMS · 潜影台.lnk` shortcut on the Windows user's Desktop."""
    if platform.system().lower() != "windows":
        raise NotImplementedError("创建桌面 .lnk 快捷方式仅支持 Windows 平台。")

    _, runner_exe, icon_str = _resolve_desktop_launch_command()
    args_str = ""
    work_dir = str(Path(runner_exe).parent)
    if not is_frozen_bundle():
        desktop_py = (get_backend_root() / "desktop_app.py").resolve()
        args_str = f'"{desktop_py}"'
        work_dir = str(desktop_py.parent)

    ps_script = (
        "$desk = [Environment]::GetFolderPath('Desktop'); "
        "$lnkPath = Join-Path $desk 'LUTFILMS · 潜影台.lnk'; "
        "$ws = New-Object -ComObject WScript.Shell; "
        "$sc = $ws.CreateShortcut($lnkPath); "
        f"$sc.TargetPath = {runner_exe!r}; "
        f"$sc.Arguments = {args_str!r}; "
        f"$sc.WorkingDirectory = {work_dir!r}; "
        "$sc.Description = 'LUTFILMS · 潜影台 81λ 光谱暗房工作站'; "
        + (f"$sc.IconLocation = {icon_str!r}; " if icon_str else "")
        + "$sc.Save(); Write-Output $lnkPath"
    )
    proc = subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
        capture_output=True,
        timeout=15,
    )
    out_path = proc.stdout.decode("utf-8", errors="replace").strip()
    if proc.returncode != 0 or not out_path:
        err_msg = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(err_msg or "创建桌面快捷方式失败")
    return {"created": True, "shortcutPath": out_path}


def get_desktop_runtime_info(request: Request, last_export_dir: str = "", log_file: str = "") -> dict[str, Any]:
    """Build full desktop environment capability descriptor for the frontend."""
    loopback = is_loopback_request(request)
    desktop_mode = is_desktop_runtime()
    frozen = is_frozen_bundle()
    shell_kind = (
        os.environ.get("LUTFILMS_DESKTOP_SHELL", "").strip()
        or os.environ.get("ACTINOR_DESKTOP_SHELL", "").strip()
        or ("tauri-sidecar" if "--sidecar" in os.sys.argv else ("native-app" if desktop_mode else "web"))
    )
    return {
        "version": APP_VERSION,
        "isDesktopRuntime": desktop_mode,
        "isFrozenBundle": frozen,
        "isLoopbackClient": loopback,
        "allowNativeDialogs": bool(desktop_mode and loopback),
        "allowRevealInOs": bool(loopback),
        "hasPendingLaunch": bool(loopback and has_pending_launch_paths()),
        "windowShell": shell_kind,
        "platform": platform.system().lower(),
        "arch": platform.machine().lower(),
        "appdataDir": str(get_user_appdata_dir()),
        "logFile": log_file,
        "lastExportDir": last_export_dir,
    }

