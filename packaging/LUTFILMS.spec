# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller standalone desktop packaging specification for LUTFILMS · 潜影台 v2.1.

Usage (from repository root):
  backend\.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean packaging\LUTFILMS.spec
"""

from __future__ import annotations

import sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs

SPEC_DIR = Path(SPECPATH).resolve()
REPO_ROOT = SPEC_DIR.parent
BACKEND_DIR = REPO_ROOT / "backend"
STATIC_DIR = BACKEND_DIR / "static"
ICONS_DIR = REPO_ROOT / "desktop" / "icons"
VERSION_FILE = REPO_ROOT / "VERSION"
CHANGELOG_FILE = REPO_ROOT / "CHANGELOG.md"
LICENSE_FILE = REPO_ROOT / "LICENSE"
NOTICE_FILE = REPO_ROOT / "NOTICE"
ASSETS_LICENSE_FILE = REPO_ROOT / "ASSETS_LICENSE.md"
THIRD_PARTY_NOTICES_FILE = REPO_ROOT / "THIRD_PARTY_NOTICES.md"
ICON_ICO = ICONS_DIR / "lutfilms.ico"
ICON_ICNS = ICONS_DIR / "lutfilms.icns"

app_version = VERSION_FILE.read_text(encoding="utf-8").strip() if VERSION_FILE.is_file() else "2.7.0"

datas = [
    (str(VERSION_FILE), "."),
    (str(STATIC_DIR), "static"),
    (str(ICONS_DIR), "icons"),
]
if CHANGELOG_FILE.is_file():
    datas.append((str(CHANGELOG_FILE), "."))
if LICENSE_FILE.is_file():
    datas.append((str(LICENSE_FILE), "."))
if NOTICE_FILE.is_file():
    datas.append((str(NOTICE_FILE), "."))
if ASSETS_LICENSE_FILE.is_file():
    datas.append((str(ASSETS_LICENSE_FILE), "."))
if THIRD_PARTY_NOTICES_FILE.is_file():
    datas.append((str(THIRD_PARTY_NOTICES_FILE), "."))

for gui_pkg in ("webview", "pythonnet", "clr_loader"):
    try:
        datas += collect_data_files(gui_pkg)
    except Exception:
        pass

binaries = []
for bin_pkg in ("rawpy", "webview", "pythonnet", "clr_loader"):
    try:
        binaries += collect_dynamic_libs(bin_pkg)
    except Exception:
        pass

hiddenimports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "multipart",
    "python_multipart",
    "piexif",
    "exifread",
    "rawpy",
    "numpy._pytesttester",
    "PIL._tkinter_finder",
    "webview",
    "bottle",
    "proxy_tools",
    "cffi",
    "_cffi_backend",
    "clr",
    "pythonnet",
    "clr_loader",
]

if sys.platform == "win32":
    hiddenimports += [
        "webview.platforms.winforms",
        "webview.platforms.edgechromium",
    ]
elif sys.platform == "darwin":
    hiddenimports += [
        "webview.platforms.cocoa",
    ]
else:
    hiddenimports += [
        "webview.platforms.gtk",
    ]

# Strictly exclude heavy unrelated packages that may exist in developer system site-packages
excludes = [
    "scipy",
    "torch",
    "torchvision",
    "torchaudio",
    "tensorflow",
    "keras",
    "matplotlib",
    "pandas",
    "PySide6",
    "shiboken6",
    "PyQt5",
    "PyQt6",
    "wx",
    "tkinter",
    "_tkinter",
    "cv2",
    "IPython",
    "jupyter",
    "notebook",
    "pytest",
    "Django",
    "django",
    "vnpy",
    "xgboost",
    "sklearn",
    "scikit-learn",
    "sympy",
    "sqlalchemy",
    "SQLAlchemy",
    "selenium",
    "pyppeteer",
    "botocore",
    "aiobotocore",
    "zmq",
    "pyzmq",
    "altair",
    "plotly",
    "seaborn",
    "pygame",
    "cryptography",
    "bcrypt",
    "paramiko",
    "nacl",
    "traitlets",
    "matplotlib_inline",
    "jedi",
    "parso",
    "win32com",
    "pythoncom",
]

a = Analysis(
    [str(BACKEND_DIR / "desktop_app.py")],
    pathex=[str(BACKEND_DIR)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[str(SPEC_DIR / "pyi_hooks")],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=None,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=None)

exe_icon = str(ICON_ICO) if sys.platform == "win32" and ICON_ICO.is_file() else (
    str(ICON_ICNS) if sys.platform == "darwin" and ICON_ICNS.is_file() else None
)

win_version_info = None
if sys.platform == "win32":
    from PyInstaller.utils.win32.versioninfo import (
        FixedFileInfo,
        StringFileInfo,
        StringStruct,
        StringTable,
        VarFileInfo,
        VarStruct,
        VSVersionInfo,
    )

    ver_nums = [int(x) for x in app_version.split(".")[:3] if x.isdigit()]
    while len(ver_nums) < 4:
        ver_nums.append(0)
    ver_tuple = tuple(ver_nums[:4])
    ver_quad_str = ".".join(str(n) for n in ver_tuple)

    def _build_str_table(lang_hex: str) -> StringTable:
        return StringTable(
            lang_hex,
            [
                StringStruct("CompanyName", "DannyWu (www.lutfilms.com)"),
                StringStruct("FileDescription", "LUTFILMS · 潜影台"),
                StringStruct("FileVersion", ver_quad_str),
                StringStruct("InternalName", "LUTFILMS"),
                StringStruct("LegalCopyright", "Copyright (c) 2026-2027 DannyWu. AGPL-3.0 / Assets CC BY-NC-ND 4.0."),
                StringStruct("OriginalFilename", "LUTFILMS.exe"),
                StringStruct("ProductName", "LUTFILMS · 潜影台"),
                StringStruct("ProductVersion", app_version),
            ],
        )

    win_version_info = VSVersionInfo(
        ffi=FixedFileInfo(
            filevers=ver_tuple,
            prodvers=ver_tuple,
            mask=0x3F,
            flags=0x0,
            OS=0x40004,
            fileType=0x1,
            subtype=0x0,
            date=(0, 0),
        ),
        kids=[
            StringFileInfo([_build_str_table("080404B0"), _build_str_table("040904B0")]),
            VarFileInfo([VarStruct("Translation", [2052, 1200, 1033, 1200])]),
        ],
    )

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="LUTFILMS",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=exe_icon,
    version=win_version_info,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="LUTFILMS",
)

if sys.platform == "darwin":
    app = BUNDLE(
        coll,
        name="LUTFILMS.app",
        icon=exe_icon,
        bundle_identifier="com.lutfilms.opticalbench",
        info_plist={
            "CFBundleDisplayName": "LUTFILMS · 潜影台",
            "CFBundleShortVersionString": app_version,
            "CFBundleVersion": app_version,
            "NSHighResolutionCapable": True,
            "LSMinimumSystemVersion": "12.0",
        },
    )

