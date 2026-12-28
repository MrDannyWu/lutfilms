"""Custom PyInstaller hook for Pydantic v2 compatibility across PyInstaller 5.x and 6.x.

Older `pyinstaller-hooks-contrib` releases query `pydantic.compiled` (removed in Pydantic v2).
Overriding `hook-pydantic.py` via `hookspath` cleanly collects Pydantic v2 dynamic submodules
and `pydantic_core` native extensions on all PyInstaller versions.
"""

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

hiddenimports = collect_submodules("pydantic") + collect_submodules("pydantic_core")
datas = collect_data_files("pydantic")

