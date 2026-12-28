"""Single source of truth version loader for LUTFILMS Optical Bench."""

from __future__ import annotations

from .runtime_paths import get_version_file


def _load_version() -> str:
    try:
        text = get_version_file().read_text(encoding="utf-8").strip()
        return text if text else "2.1.0"
    except OSError:
        return "2.1.0"


APP_VERSION: str = _load_version()
