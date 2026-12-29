"""FastAPI entry point for LutFilms Spectral & Optical Bench."""

from __future__ import annotations

import base64
import io
import json
import logging
import os
import time
import uuid
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

from .color_analyzer import analyze_scene_photometry, extract_reference_lut
from .desktop_bridge import (
    apply_native_window_theme,
    create_desktop_shortcut,
    enqueue_launch_paths,
    get_desktop_runtime_info,
    get_file_association_status,
    get_lifecycle_tracker,
    open_external_url_in_os,
    pop_pending_launch_paths,
    prompt_native_open_file,
    prompt_native_save_file,
    reveal_in_file_manager,
    sanitize_filename,
    set_file_association,
    verify_desktop_loopback_access,
)
from .update_checker import check_for_updates, load_builtin_changelog
from .export_writer import encode_master_image, encode_zine_pdf
from .logger import (
    LOG_FILE,
    format_diagnostic_report,
    get_active_log_file,
    get_log_summary,
    get_logger,
    get_recent_logs,
    log_event,
    setup_logging,
)
from .raw_decoder import (
    HAS_RAWPY,
    RAW_EXTENSIONS,
    SRGB_TO_P3_MAT,
    _srgb_float_to_linear,
    decode_image_bytes,
    decode_image_linear_p3,
)
from .runtime_paths import get_static_dir, is_desktop_runtime
from .sample_generator import generate_calibrated_plate
from .spectral_engine import get_spectral_catalog, solve_spectral_lut33
from .version import APP_VERSION
from .workspace_store import (
    _atomic_write_bytes,
    get_workspace_store,
    list_system_drives,
    pick_folder_with_os_dialog,
)

setup_logging()
api_logger = get_logger("api")
client_logger = get_logger("client")
log_event(
    api_logger,
    logging.INFO,
    "app_startup",
    f"LutFilms Spectral & Optical Bench v{APP_VERSION} initialized",
    context={
        "version": APP_VERSION,
        "desktopRuntime": is_desktop_runtime(),
        "rawSupport": HAS_RAWPY,
        "logFile": str(get_active_log_file()),
    },
)

app = FastAPI(
    title="LutFilms Spectral & Optical Bench",
    version=APP_VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[
        "X-Width",
        "X-Height",
        "X-Gamut",
        "X-Request-Id",
        "X-Process-Time-Ms",
        "X-Lut-Size",
        "X-Format-Scale",
        "X-Rec-Grain",
        "X-Rec-Halation",
        "X-Rec-Dir",
        "X-Cache-Hit",
    ],
)


@app.middleware("http")
async def request_telemetry_middleware(request: Request, call_next):
    req_id = uuid.uuid4().hex[:8]
    t0 = time.perf_counter()
    path = request.url.path
    try:
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        response.headers["X-Request-Id"] = req_id
        response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
        # Log API requests (skip static font/asset/heartbeat noise unless status >= 400)
        if (
            path.startswith("/api/")
            and path not in ("/api/logs", "/api/client-log", "/api/desktop/heartbeat")
            or response.status_code >= 400
        ):
            lvl = logging.WARNING if response.status_code >= 400 else logging.INFO
            log_event(
                api_logger,
                lvl,
                "http_request",
                f"{request.method} {path} -> {response.status_code}",
                duration_ms=elapsed_ms,
                context={"reqId": req_id, "status": response.status_code},
            )
        return response
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        log_event(
            api_logger,
            logging.ERROR,
            "http_unhandled_error",
            f"Unhandled exception on {request.method} {path}: {exc}",
            duration_ms=elapsed_ms,
            context={"reqId": req_id},
            exc_info=True,
        )
        raise


def _encode_png_data_url(rgb_arr: np.ndarray) -> str:
    buf = io.BytesIO()
    Image.fromarray(rgb_arr).save(buf, format="PNG", compress_level=1)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _encode_fast_444_jpeg_data_url(rgb_arr: np.ndarray, quality: int = 95) -> str:
    buf = io.BytesIO()
    Image.fromarray(rgb_arr).save(buf, format="JPEG", quality=quality, subsampling=0)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


_SAMPLE_MEM_JSON: dict[str, dict[str, Any]] = {}
_SAMPLE_MEM_16F: dict[str, tuple[int, int, bytes]] = {}


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": APP_VERSION,
        "rawSupport": HAS_RAWPY,
        "wideGamut16F": True,
        "exifIccExport": True,
        "logFile": str(LOG_FILE),
        "supportedRawFormats": sorted(ext.lstrip(".").upper() for ext in RAW_EXTENSIONS),
        "workspaceReady": True,
        "desktopRuntime": is_desktop_runtime(),
    }


class SettingsUpdatePayload(BaseModel):
    cacheDir: str | None = None
    maxCacheSizeMB: int | None = None
    previewMaxEdge: int | None = None
    autoNormalizeOnImport: bool | None = None
    autoSaveSession: bool | None = None
    defaultOutputGamut: str | None = None
    jpegQuality: int | None = None
    exportFileSuffix: str | None = None
    canvasBackdrop: str | None = None
    studioTheme: str | None = None
    uiLanguage: str | None = None
    autoCheckUpdates: bool | None = None
    onboardingCompleted: bool | None = None
    lastExportDir: str | None = None


class CacheClearPayload(BaseModel):
    clearImports: bool = False


class OpenOsFolderPayload(BaseModel):
    path: str | None = None


class NativePickFolderPayload(BaseModel):
    initialDir: str | None = None
    title: str | None = None


class FolderOpenPayload(BaseModel):
    folderPath: str
    limit: int = 500


class WorkspaceLoadPhotoPayload(BaseModel):
    filePath: str
    maxEdge: int | None = None


class RestoreImportPayload(BaseModel):
    importId: str
    filename: str = ""
    maxEdge: int | None = None


@app.get("/api/settings")
def read_app_settings() -> dict[str, Any]:
    store = get_workspace_store()
    return {
        "settings": store.get_settings(),
        "cacheStats": store.get_cache_stats(),
    }


@app.get("/api/bootstrap")
def read_workstation_bootstrap(request: Request) -> dict[str, Any]:
    """Single-roundtrip startup payload combining settings, desktop info, spectral catalog & session."""
    store = get_workspace_store()
    settings = store.get_settings()
    last_exp = str(settings.get("lastExportDir", "") or "")
    return {
        "settings": settings,
        "cacheStats": store.get_cache_stats(),
        "desktopInfo": get_desktop_runtime_info(request, last_export_dir=last_exp, log_file=str(LOG_FILE)),
        "spectralCatalog": get_spectral_catalog(),
        "session": store.load_session() if settings.get("autoSaveSession", True) else {"hasSession": False},
    }


@app.put("/api/settings")
def update_app_settings(payload: SettingsUpdatePayload) -> dict[str, Any]:
    store = get_workspace_store()
    patch = {k: v for k, v in payload.model_dump().items() if v is not None}
    try:
        settings = store.update_settings(patch)
        if "studioTheme" in patch and is_desktop_runtime():
            apply_native_window_theme(str(settings.get("studioTheme", "titanium")))
        return {
            "settings": settings,
            "cacheStats": store.get_cache_stats(),
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"保存首选项失败（请检查缓存目录权限与路径）: {exc}") from exc


@app.get("/api/cache/stats")
def read_cache_stats() -> dict[str, Any]:
    return get_workspace_store().get_cache_stats()


@app.post("/api/cache/clear")
def clear_disk_cache(payload: CacheClearPayload) -> dict[str, Any]:
    store = get_workspace_store()
    stats = store.clear_cache(clear_imports=payload.clearImports)
    log_event(
        api_logger,
        logging.INFO,
        "cache_cleared",
        f"Cleared disk cache ({stats.get('freedMB', 0)} MB freed)",
        context={"clearImports": payload.clearImports},
    )
    return stats


@app.get("/api/fs/list")
def list_local_directories(path: str | None = Query(default=None)) -> dict[str, Any]:
    try:
        return get_workspace_store().list_directory_browser(path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"读取目录失败: {exc}") from exc


@app.get("/api/fs/drives")
def list_mounted_drives(refresh: bool = Query(default=False)) -> dict[str, Any]:
    return {"drives": list_system_drives(force=refresh)}


@app.post("/api/fs/pick-folder")
def pick_folder_via_system_dialog(payload: NativePickFolderPayload) -> dict[str, Any]:
    """Open the host OS folder chooser (blocks until the user confirms or cancels)."""
    try:
        return pick_folder_with_os_dialog(payload.initialDir, payload.title)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"打开系统文件夹窗口失败: {exc}") from exc


@app.post("/api/fs/open-in-os")
def open_folder_in_system_shell(payload: OpenOsFolderPayload) -> dict[str, Any]:
    try:
        return get_workspace_store().open_directory_in_os(payload.path)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"打开本地目录失败: {exc}") from exc


@app.post("/api/decode-cached")
async def decode_and_cache_single_pass(
    request: Request,
    file: UploadFile = File(...),
    max_edge: int | None = Form(default=None),
) -> dict[str, Any]:
    """Single-pass decode & disk LRU cache for uploaded photos (avoids double upload & double LibRaw decode)."""
    t0 = time.perf_counter()
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的文件为空。")
    filename = file.filename or "untitled.jpg"
    try:
        res = get_workspace_store().decode_and_cache_bytes(data, filename, max_edge=max_edge, persist_import=True)
        log_event(
            api_logger,
            logging.INFO,
            "decode_cached",
            f"Decoded & cached {filename} (hit={res.get('cacheHit')})",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"filename": filename, "cacheKey": res.get("cacheKey"), "cacheHit": res.get("cacheHit")},
        )
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"图像解析失败: {exc}") from exc


@app.post("/api/workspace/restore-import")
def restore_cached_import_photo(payload: RestoreImportPayload) -> dict[str, Any]:
    try:
        return get_workspace_store().decode_and_cache_import_id(
            payload.importId,
            payload.filename,
            max_edge=payload.maxEdge,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"恢复缓存原片失败: {exc}") from exc


@app.post("/api/workspace/open-folder")
def open_local_folder_workspace(payload: FolderOpenPayload) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        res = get_workspace_store().open_folder_workspace(payload.folderPath, limit=payload.limit)
        log_event(
            api_logger,
            logging.INFO,
            "workspace_open_folder",
            f"Opened folder workspace {res['folderName']} ({res['loadedCount']} photos)",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"folderPath": res["folderPath"], "count": res["loadedCount"]},
        )
        return res
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"打开文件夹工作区失败: {exc}") from exc


@app.post("/api/workspace/load-photo")
def load_workspace_photo_on_demand(payload: WorkspaceLoadPhotoPayload) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        res = get_workspace_store().decode_and_cache_local_file(payload.filePath, max_edge=payload.maxEdge)
        log_event(
            api_logger,
            logging.INFO,
            "workspace_load_photo",
            f"Loaded workspace photo {Path(payload.filePath).name} (hit={res.get('cacheHit')})",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"cacheKey": res.get("cacheKey"), "cacheHit": res.get("cacheHit")},
        )
        return res
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"读取工作区照片失败: {exc}") from exc


@app.get("/api/cache/16f/{cache_key}")
def stream_cached_16f_texture(cache_key: str) -> Response:
    try:
        w, h, raw_16f = get_workspace_store().read_cached_16f_buffer(cache_key)
        return Response(
            content=raw_16f,
            media_type="application/octet-stream",
            headers={
                "X-Width": str(w),
                "X-Height": str(h),
                "X-Gamut": "linear-p3",
                "X-Cache-Hit": "1",
            },
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"读取 16F 缓存块失败: {exc}") from exc


@app.get("/api/session")
def read_persisted_session() -> dict[str, Any]:
    return get_workspace_store().load_session()


@app.post("/api/session")
async def save_persisted_session(request: Request) -> dict[str, Any]:
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError("会话数据格式无效")
        return get_workspace_store().save_session(payload)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"保存工程会话失败: {exc}") from exc


@app.delete("/api/session")
def delete_persisted_session() -> dict[str, Any]:
    return get_workspace_store().clear_session()


# ==================== v2.1 Desktop OS Bridge & .lutfilmsproj Archive ====================


class DesktopHeartbeatPayload(BaseModel):
    clientId: str = "main"
    action: str = "ping"


class DesktopRevealPayload(BaseModel):
    path: str


class DesktopOpenUrlPayload(BaseModel):
    url: str


class DesktopOpenProjectDialogPayload(BaseModel):
    initialDir: str | None = None


@app.get("/api/desktop/info")
def read_desktop_runtime_info(request: Request) -> dict[str, Any]:
    store = get_workspace_store()
    last_exp = str(store.get_settings().get("lastExportDir", "") or "")
    return get_desktop_runtime_info(request, last_export_dir=last_exp, log_file=str(LOG_FILE))


@app.post("/api/desktop/heartbeat")
async def desktop_window_heartbeat(request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    client_id = request.query_params.get("clientId", "main")
    action = request.query_params.get("action", "ping")
    try:
        raw = await request.body()
        if raw:
            body = json.loads(raw)
            if isinstance(body, dict):
                client_id = str(body.get("clientId", client_id))
                action = str(body.get("action", action))
    except Exception:
        pass
    return get_lifecycle_tracker().record_heartbeat(client_id=client_id, action=action)


@app.post("/api/desktop/save-file")
async def desktop_native_save_file(
    request: Request,
    file: UploadFile = File(...),
    suggested_filename: str = Form("LutFilms_Export.jpg"),
    kind: str = Form("jpg"),
    initial_dir: str = Form(""),
    direct_dir: str = Form(""),
) -> dict[str, Any]:
    """Save an exported binary or project file via native OS Save-As dialog (or direct folder write)."""
    verify_desktop_loopback_access(request)
    t0 = time.perf_counter()
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="待保存的文件数据为空。")

    store = get_workspace_store()
    settings = store.get_settings()
    clean_name = sanitize_filename(suggested_filename)

    try:
        if direct_dir.strip():
            out_dir = Path(direct_dir.strip()).expanduser().resolve()
            if not out_dir.is_dir():
                raise FileNotFoundError(f"导出目标文件夹不存在: {out_dir}")
            target_path = out_dir / clean_name
        else:
            fallback_dir = initial_dir.strip() or str(settings.get("lastExportDir", "") or "")
            picked = prompt_native_save_file(
                suggested_filename=clean_name,
                kind=kind,
                initial_dir=fallback_dir,
            )
            if picked.get("cancelled") or not picked.get("path"):
                return {"saved": False, "cancelled": True, "filePath": ""}
            target_path = Path(picked["path"]).resolve()

        _atomic_write_bytes(target_path, data)
        store.update_settings({"lastExportDir": str(target_path.parent)})
        log_event(
            api_logger,
            logging.INFO,
            "desktop_save_file",
            f"Saved {target_path.name} ({round(len(data) / 1024.0, 1)} KB) -> {target_path.parent}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"kind": kind, "path": str(target_path), "sizeKB": round(len(data) / 1024.0, 1)},
        )
        return {
            "saved": True,
            "cancelled": False,
            "filePath": str(target_path),
            "filename": target_path.name,
            "directory": str(target_path.parent),
            "sizeBytes": len(data),
        }
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"保存文件失败: {exc}") from exc


@app.post("/api/desktop/reveal")
def desktop_reveal_file_in_os(payload: DesktopRevealPayload, request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    try:
        return reveal_in_file_manager(payload.path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"无法在系统文件管理器中定位: {exc}") from exc


class DesktopWindowThemePayload(BaseModel):
    theme: str = "titanium"


class DesktopLaunchPathsPayload(BaseModel):
    paths: list[str] = []


class DesktopFileAssociationPayload(BaseModel):
    enabled: bool = True


@app.get("/api/system/changelog")
def read_system_changelog(limit: int = Query(default=25, ge=1, le=100)) -> dict[str, Any]:
    """Return structured release notes parsed from the bundled `CHANGELOG.md`."""
    return load_builtin_changelog(limit=limit)


@app.post("/api/system/check-update")
def trigger_system_update_check() -> dict[str, Any]:
    """Query dual zero-cost static/GitHub update sources and compare against current `APP_VERSION`."""
    res = check_for_updates(current_version=APP_VERSION)
    log_event(
        api_logger,
        logging.INFO,
        "system_check_update",
        f"Update check -> {res.get('status')} (current={APP_VERSION}, latest={res.get('latestVersion')})",
        duration_ms=float(res.get("durationMs") or 0.0),
        context={"source": res.get("source"), "hasUpdate": res.get("hasUpdate")},
    )
    return res


@app.post("/api/desktop/launch-paths")
def desktop_enqueue_launch_paths(payload: DesktopLaunchPathsPayload, request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    added = enqueue_launch_paths(payload.paths)
    return {"queued": added}


@app.get("/api/desktop/launch-paths")
def desktop_consume_pending_launch_paths(request: Request) -> dict[str, Any]:
    """Consume and hydrate CLI or OS double-clicked `.lutfilmsproj`, recipe, LUT, folder, or photo paths."""
    verify_desktop_loopback_access(request)
    raw_paths = pop_pending_launch_paths()
    if not raw_paths:
        return {"items": []}

    store = get_workspace_store()
    hydrated: list[dict[str, Any]] = []
    for p_str in raw_paths:
        p = Path(p_str)
        if not p.exists():
            continue
        try:
            if p.is_dir():
                hydrated.append({"kind": "folder", "path": str(p), "filename": p.name})
                continue
            low_name = p.name.lower()
            suffix = p.suffix.lower()
            if suffix in (".lutfilmsproj", ".actinorproj"):
                parsed_json = json.loads(p.read_text(encoding="utf-8"))
                proj_res = store.import_project_archive(parsed_json)
                proj_res["cancelled"] = False
                proj_res["projectFilePath"] = str(p)
                hydrated.append({"kind": "project", "path": str(p), "filename": p.name, "project": proj_res})
            elif low_name.endswith(".lutfilms.json") or low_name.endswith(".actinor.json") or suffix == ".json":
                hydrated.append(
                    {
                        "kind": "recipe-json",
                        "path": str(p),
                        "filename": p.name,
                        "text": p.read_text(encoding="utf-8"),
                    }
                )
            elif suffix == ".cube":
                hydrated.append(
                    {
                        "kind": "cube",
                        "path": str(p),
                        "filename": p.name,
                        "text": p.read_text(encoding="utf-8", errors="replace"),
                    }
                )
            else:
                decoded = store.decode_and_cache_local_file(str(p))
                hydrated.append(
                    {
                        "kind": "photo",
                        "path": str(p),
                        "filename": p.name,
                        "decoded": decoded,
                    }
                )
        except Exception as exc:
            hydrated.append({"kind": "error", "path": str(p), "filename": p.name, "error": str(exc)})
    return {"items": hydrated}


@app.get("/api/desktop/file-association")
def desktop_read_file_association(request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    return get_file_association_status()


@app.post("/api/desktop/file-association")
def desktop_update_file_association(payload: DesktopFileAssociationPayload, request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    try:
        status = set_file_association(register=payload.enabled)
        log_event(
            api_logger,
            logging.INFO,
            "desktop_file_assoc",
            f"Updated .lutfilmsproj file association (enabled={payload.enabled})",
        )
        return status
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"配置文件关联失败: {exc}") from exc


@app.post("/api/desktop/shortcut")
def desktop_create_os_shortcut(request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    try:
        return create_desktop_shortcut()
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"创建桌面快捷方式失败: {exc}") from exc


@app.post("/api/desktop/window-theme")
def desktop_sync_native_window_theme(payload: DesktopWindowThemePayload, request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    return apply_native_window_theme(payload.theme)


@app.post("/api/desktop/open-url")
def desktop_open_external_url(payload: DesktopOpenUrlPayload, request: Request) -> dict[str, Any]:
    verify_desktop_loopback_access(request)
    try:
        return open_external_url_in_os(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"无法在系统默认浏览器中打开链接: {exc}") from exc


@app.post("/api/desktop/open-project-dialog")
def desktop_open_project_via_dialog(payload: DesktopOpenProjectDialogPayload, request: Request) -> dict[str, Any]:
    """Open native OS file picker for `.lutfilmsproj` (or `.actinorproj`) and hydrate project state."""
    verify_desktop_loopback_access(request)
    store = get_workspace_store()
    init_dir = (payload.initialDir or "").strip() or str(store.get_settings().get("lastExportDir", "") or "")
    try:
        picked = prompt_native_open_file(kind="project", initial_dir=init_dir)
        if picked.get("cancelled") or not picked.get("path"):
            return {"imported": False, "cancelled": True}
        proj_path = Path(picked["path"]).resolve()
        raw_json = json.loads(proj_path.read_text(encoding="utf-8"))
        result = store.import_project_archive(raw_json)
        result["cancelled"] = False
        result["projectFilePath"] = str(proj_path)
        store.update_settings({"lastExportDir": str(proj_path.parent)})
        log_event(
            api_logger,
            logging.INFO,
            "project_opened_native",
            f"Loaded project {proj_path.name} ({result.get('itemCount', 0)} items)",
            context={"path": str(proj_path)},
        )
        return result
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"打开工程文件失败: {exc}") from exc


@app.post("/api/project/export")
async def export_portable_project_archive(request: Request) -> Response:
    """Serialize current darkroom session into a downloadable/saveable `.lutfilmsproj` archive."""
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("工程数据格式无效")
        project_name = str(body.get("projectName", "") or "")
        archive = get_workspace_store().build_project_archive(body, project_name=project_name)
        raw_bytes = json.dumps(archive, ensure_ascii=False, indent=2).encode("utf-8")
        return Response(content=raw_bytes, media_type="application/json")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"导出工程文件失败: {exc}") from exc


@app.post("/api/project/import")
async def import_portable_project_archive(file: UploadFile = File(...)) -> dict[str, Any]:
    """Import an uploaded or dropped `.lutfilmsproj` / `.actinorproj` file and restore session/sidecar state."""
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="工程文件为空。")
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
        res = get_workspace_store().import_project_archive(parsed)
        log_event(
            api_logger,
            logging.INFO,
            "project_imported",
            f"Imported project {file.filename or 'untitled.lutfilmsproj'} ({res.get('itemCount', 0)} items)",
        )
        return res
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"解析 .lutfilmsproj 工程文件失败: {exc}") from exc


class ClientLogPayload(BaseModel):
    timestamp: str = ""
    level: str = "WARNING"
    event: str = "client_event"
    durationMs: float | None = None
    message: str
    context: dict[str, Any] | None = None


@app.get("/api/logs")
def read_diagnostic_logs(
    limit: int = Query(120, ge=1, le=500),
    min_level: str = Query("INFO"),
    event: str = Query(""),
) -> dict[str, Any]:
    """Return recent structured diagnostic log entries and ring-buffer health summary."""
    return {
        "logFile": str(get_active_log_file()),
        "summary": get_log_summary(),
        "entries": get_recent_logs(limit=limit, min_level=min_level, event_filter=event),
    }


@app.get("/api/logs/export")
def export_diagnostic_log_bundle(
    limit: int = Query(300, ge=10, le=500),
    redact: bool = Query(True),
) -> Response:
    """Export a sanitized plain-text diagnostic report bundle for troubleshooting & issue reports."""
    store = get_workspace_store()
    cache_stats = store.get_cache_stats()
    report_text = format_diagnostic_report(
        app_version=APP_VERSION,
        extra_meta={
            "Desktop Mode": is_desktop_runtime(),
            "LibRaw/rawpy": HAS_RAWPY,
            "Cache Usage": f"{cache_stats.get('usedMB', 0)} MB / {cache_stats.get('maxCacheSizeMB', 0)} MB "
            f"(blocks={cache_stats.get('blockCount', 0)}, thumbs={cache_stats.get('thumbCount', 0)})",
        },
        limit=limit,
        redact_paths=redact,
    )
    return Response(
        content=report_text.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="lutfilms-diagnostics-v{APP_VERSION}.log"'
        },
    )


@app.post("/api/client-log")
def ingest_client_log(payload: ClientLogPayload) -> dict[str, str]:
    """Persist frontend WebGL/Canvas/UI warnings and errors into the unified rotating log."""
    lvl_map = {"INFO": logging.INFO, "WARNING": logging.WARNING, "ERROR": logging.ERROR}
    lvl = lvl_map.get(payload.level.upper(), logging.WARNING)
    log_event(
        client_logger,
        lvl,
        payload.event,
        payload.message,
        duration_ms=payload.durationMs,
        context=payload.context or {},
    )
    return {"status": "logged"}


@app.post("/api/decode")
async def decode_and_analyze(
    file: UploadFile = File(...),
    max_edge: int = Form(4096),
) -> dict[str, Any]:
    """Decode standard or Camera RAW image, extract multi-layer EXIF, and run photometry."""
    t0 = time.perf_counter()
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的文件为空。")

    filename = file.filename or "untitled.jpg"
    try:
        clamped_edge = max(512, min(int(max_edge), 8192))
        _, rgb_preview, meta = decode_image_linear_p3(data, filename, max_edge=clamped_edge)
        analysis = analyze_scene_photometry(rgb_preview)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        ap = analysis.get("autoParams", {})
        log_event(
            api_logger,
            logging.INFO,
            "decode_photo",
            f"Decoded {filename} ({meta.get('originalWidth')}x{meta.get('originalHeight')}, {meta.get('bitDepth')}-bit)",
            duration_ms=elapsed_ms,
            context={
                "filename": filename,
                "sizeKB": round(len(data) / 1024.0, 1),
                "isRaw": meta.get("isRaw"),
                "camera": meta.get("cameraFull"),
                "exifFields": meta.get("detectedFields"),
                "autoEV": ap.get("exposure"),
                "autoBlacks": ap.get("blacks"),
            },
        )
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "decode_failed",
            f"Failed decoding {filename}: {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"filename": filename, "sizeKB": round(len(data) / 1024.0, 1)},
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"图像解析失败: {exc}") from exc

    return {
        "imageDataUrl": _encode_png_data_url(rgb_preview),
        "meta": meta,
        "analysis": analysis,
    }


@app.post("/api/decode-16f")
async def decode_float16_wide_gamut(
    request: Request,
    file: UploadFile = File(...),
    max_edge: int = Form(2560),
) -> Response:
    """Return IEEE-754 RGBA16F Linear Display-P3 buffer directly for WebGL2 HALF_FLOAT upload."""
    t0 = time.perf_counter()
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的文件为空。")

    filename = file.filename or "untitled.raw"
    try:
        clamped_edge = max(256, min(int(max_edge), 6400))
        lin_p3, _, _ = decode_image_linear_p3(data, filename, max_edge=clamped_edge)
        h, w = lin_p3.shape[:2]
        sanitized = np.clip(np.nan_to_num(lin_p3, nan=0.0, posinf=16.0, neginf=0.0), 0.0, 16.0)
        rgba16f = np.empty((h, w, 4), dtype=np.float16)
        rgba16f[..., :3] = sanitized.astype(np.float16)
        rgba16f[..., 3] = np.float16(1.0)
        payload = rgba16f.tobytes()
        log_event(
            api_logger,
            logging.INFO,
            "decode_16f_p3",
            f"Prepared RGBA16F Linear-P3 texture for {filename} ({w}x{h})",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"filename": filename, "width": w, "height": h, "bufferMB": round(len(payload) / 1048576.0, 2)},
        )
        return Response(
            content=payload,
            media_type="application/octet-stream",
            headers={
                "X-Width": str(w),
                "X-Height": str(h),
                "X-Gamut": "linear-p3",
            },
        )
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "decode_16f_failed",
            f"RGBA16F buffer generation failed for {filename}: {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"16-bit 宽色域缓冲生成失败: {exc}") from exc


@app.get("/api/sample/{kind}")
def load_sample_plate(kind: str) -> dict[str, Any]:
    """Return a studio-calibrated ColorChecker or daylight botanical test plate (memory + disk cached)."""
    if kind not in ("botanical", "chart"):
        raise HTTPException(status_code=404, detail="未知的测试标板类型。")

    if kind in _SAMPLE_MEM_JSON:
        return _SAMPLE_MEM_JSON[kind]

    cache_dir: Path | None = None
    try:
        cache_dir = get_workspace_store().cache_root / "samples"
        disk_json = cache_dir / f"{kind}_v3.json"
        if disk_json.is_file():
            cached_payload = json.loads(disk_json.read_text(encoding="utf-8"))
            if isinstance(cached_payload, dict) and "imageDataUrl" in cached_payload:
                _SAMPLE_MEM_JSON[kind] = cached_payload
                return cached_payload
    except Exception:
        pass

    rgb, meta = generate_calibrated_plate(kind)
    analysis = analyze_scene_photometry(rgb)
    payload = {
        "imageDataUrl": _encode_fast_444_jpeg_data_url(rgb, quality=95) if kind == "botanical" else _encode_png_data_url(rgb),
        "meta": meta,
        "analysis": analysis,
    }
    _SAMPLE_MEM_JSON[kind] = payload
    if cache_dir is not None:
        try:
            cache_dir.mkdir(parents=True, exist_ok=True)
            (cache_dir / f"{kind}_v3.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
    return payload


@app.get("/api/sample-16f/{kind}")
def load_sample_plate_16f(kind: str) -> Response:
    """Return 16-bit Linear Display-P3 buffer for built-in calibrated test plates (memory + disk cached)."""
    if kind not in ("botanical", "chart"):
        raise HTTPException(status_code=404, detail="未知的测试标板类型。")

    if kind in _SAMPLE_MEM_16F:
        w, h, raw_bytes = _SAMPLE_MEM_16F[kind]
        return Response(
            content=raw_bytes,
            media_type="application/octet-stream",
            headers={"X-Width": str(w), "X-Height": str(h), "X-Gamut": "linear-p3"},
        )

    cache_dir: Path | None = None
    try:
        cache_dir = get_workspace_store().cache_root / "samples"
        disk_bin = cache_dir / f"{kind}_v2.16f"
        if disk_bin.is_file():
            blob = disk_bin.read_bytes()
            if len(blob) > 16 and blob[:4] == b"A16F":
                w = int.from_bytes(blob[4:8], "little")
                h = int.from_bytes(blob[8:12], "little")
                raw_bytes = blob[12:]
                if len(raw_bytes) == w * h * 8:
                    _SAMPLE_MEM_16F[kind] = (w, h, raw_bytes)
                    return Response(
                        content=raw_bytes,
                        media_type="application/octet-stream",
                        headers={"X-Width": str(w), "X-Height": str(h), "X-Gamut": "linear-p3"},
                    )
    except Exception:
        pass

    rgb, _ = generate_calibrated_plate(kind)
    lin_srgb = _srgb_float_to_linear(rgb.astype(np.float32) / 255.0)
    lin_p3 = np.clip(np.nan_to_num(lin_srgb @ SRGB_TO_P3_MAT.T, nan=0.0, posinf=16.0, neginf=0.0), 0.0, 16.0)
    h, w = lin_p3.shape[:2]
    rgba16f = np.empty((h, w, 4), dtype=np.float16)
    rgba16f[..., :3] = lin_p3.astype(np.float16)
    rgba16f[..., 3] = np.float16(1.0)
    raw_bytes = rgba16f.tobytes()
    _SAMPLE_MEM_16F[kind] = (w, h, raw_bytes)

    if cache_dir is not None:
        try:
            cache_dir.mkdir(parents=True, exist_ok=True)
            header = b"A16F" + int(w).to_bytes(4, "little") + int(h).to_bytes(4, "little")
            _atomic_write_bytes(cache_dir / f"{kind}_v2.16f", header + raw_bytes)
        except Exception:
            pass

    return Response(
        content=raw_bytes,
        media_type="application/octet-stream",
        headers={
            "X-Width": str(w),
            "X-Height": str(h),
            "X-Gamut": "linear-p3",
        },
    )


@app.post("/api/match-reference")
async def match_reference_photo(
    reference: UploadFile = File(...),
    source: UploadFile | None = File(default=None),
    source_path: str = Form(""),
    source_import_id: str = Form(""),
    strength: float = Form(0.82),
) -> dict[str, Any]:
    """Extract a 33x33x33 3D LUT (.cube) from any reference photograph via OKLab Optimal Transport."""
    t0 = time.perf_counter()
    ref_bytes = await reference.read()
    if not ref_bytes:
        raise HTTPException(status_code=400, detail="参考样片为空。")

    ref_name = reference.filename or "reference.jpg"
    try:
        ref_rgb, ref_meta = decode_image_bytes(ref_bytes, ref_name, max_edge=1024)
        src_rgb = None
        if source is not None:
            src_bytes = await source.read()
            if src_bytes:
                src_rgb, _ = decode_image_bytes(src_bytes, source.filename or "source.jpg", max_edge=1024)
        elif source_path.strip() and Path(source_path.strip()).is_file():
            sp = Path(source_path.strip())
            src_rgb, _ = decode_image_bytes(sp.read_bytes(), sp.name, max_edge=1024)
        elif source_import_id.strip():
            imp_file = get_workspace_store().cache_root / "imports" / Path(source_import_id.strip()).name
            if imp_file.is_file():
                src_rgb, _ = decode_image_bytes(imp_file.read_bytes(), imp_file.name, max_edge=1024)

        clamped_strength = max(0.15, min(float(strength), 1.25))
        result = extract_reference_lut(ref_rgb, src_rgb, lut_size=33, strength=clamped_strength)
        result["referenceMeta"] = ref_meta
        log_event(
            api_logger,
            logging.INFO,
            "match_reference",
            f"Extracted 33^3 Optimal-Transport LUT from {ref_name}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"reference": ref_name, "strength": clamped_strength, "hasSource": src_rgb is not None},
        )
        return result
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "match_reference_failed",
            f"Reference LUT extraction failed for {ref_name}: {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"参考样片色彩提取失败: {exc}") from exc


class SpectralSolvePayload(BaseModel):
    filmStock: str = "kodak_portra_400"
    process: str = "c41"
    bleachBypass: float = 0.0
    printMedium: str = "kodak_endura"
    enlargerExp: float = 0.0
    filterYellow: float = 0.0
    filterMagenta: float = 0.0
    filterCyan: float = 0.0
    preFlash: float = 0.0
    filmFormat: str = "135"


@app.get("/api/spectral/catalog")
def read_spectral_catalog() -> dict[str, Any]:
    """Return 81-band spectral film stocks, chemical processes, print/scanner media, and film gate formats."""
    return get_spectral_catalog()


@app.post("/api/spectral/solve-lut")
def solve_spectral_darkroom_lut(payload: SpectralSolvePayload) -> Response:
    """Solve 81-band (380-780nm) photochemical chain into a binary Float32 33^3 3D LUT."""
    t0 = time.perf_counter()
    try:
        lut_bytes, meta = solve_spectral_lut33(
            film_stock=payload.filmStock,
            process=payload.process,
            bleach_bypass=payload.bleachBypass,
            print_medium=payload.printMedium,
            enlarger_exp=payload.enlargerExp,
            filter_yellow=payload.filterYellow,
            filter_magenta=payload.filterMagenta,
            filter_cyan=payload.filterCyan,
            pre_flash=payload.preFlash,
            film_format=payload.filmFormat,
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        log_event(
            api_logger,
            logging.INFO,
            "spectral_solve_lut",
            f"Solved 81-band LUT ({payload.filmStock} -> {payload.process} -> {payload.printMedium})",
            duration_ms=elapsed_ms,
            context={
                "film": payload.filmStock,
                "process": payload.process,
                "medium": payload.printMedium,
                "format": payload.filmFormat,
                "ymc": [payload.filterYellow, payload.filterMagenta, payload.filterCyan],
            },
        )
        return Response(
            content=lut_bytes,
            media_type="application/octet-stream",
            headers={
                "X-Lut-Size": str(meta["lutSize"]),
                "X-Format-Scale": str(meta["formatScale"]),
                "X-Rec-Grain": str(meta["recommendedGrain"]),
                "X-Rec-Halation": str(meta["recommendedHalation"]),
                "X-Rec-Dir": str(meta["recommendedDir"]),
            },
        )
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "spectral_solve_failed",
            f"Spectral LUT solver failed: {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"81波段光谱解算失败: {exc}") from exc


@app.post("/api/export-encode")
async def export_master_with_metadata(
    image: UploadFile = File(...),
    format: str = Form("jpg"),
    color_space: str = Form("srgb"),
    quality: int = Form(96),
    metadata_json: str = Form("{}"),
) -> Response:
    """Encode final rendered canvas into 4:4:4 JPEG, PNG, or archival TIFF with EXIF & ICC profile."""
    t0 = time.perf_counter()
    png_bytes = await image.read()
    if not png_bytes:
        raise HTTPException(status_code=400, detail="待编码图像数据为空。")

    try:
        meta_dict = json.loads(metadata_json) if metadata_json else {}
        encoded, mime_type, ext = encode_master_image(
            png_bytes=png_bytes,
            fmt=format,
            color_space=color_space,
            meta=meta_dict,
            quality=int(quality),
        )
        log_event(
            api_logger,
            logging.INFO,
            "export_master",
            f"Encoded master {ext.upper()} ({color_space}, {round(len(encoded) / 1024.0, 1)} KB)",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={
                "format": ext,
                "colorSpace": color_space,
                "outputKB": round(len(encoded) / 1024.0, 1),
                "camera": meta_dict.get("cameraText", ""),
            },
        )
        return Response(
            content=encoded,
            media_type=mime_type,
            headers={"X-File-Ext": ext},
        )
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "export_master_failed",
            f"Master export encoding failed ({format}/{color_space}): {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"母版图像编码与元数据封装失败: {exc}") from exc


@app.post("/api/export-zine-pdf")
async def export_zine_monograph_pdf(
    pages: list[UploadFile] = File(...),
    title: str = Form("LUTFILMS Optical Monograph"),
    author: str = Form(""),
) -> Response:
    """Assemble multiple rendered monograph page images into a 300-DPI multi-page Zine PDF."""
    t0 = time.perf_counter()
    if not pages:
        raise HTTPException(status_code=400, detail="未收到画册页面数据。")

    try:
        raw_pages: list[bytes] = []
        for pf in pages:
            b = await pf.read()
            if b:
                raw_pages.append(b)
        pdf_bytes = encode_zine_pdf(raw_pages, title=title, author=author)
        log_event(
            api_logger,
            logging.INFO,
            "export_zine_pdf",
            f"Compiled {len(raw_pages)}-page Zine PDF ({round(len(pdf_bytes) / 1024.0, 1)} KB)",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            context={"pageCount": len(raw_pages), "sizeKB": round(len(pdf_bytes) / 1024.0, 1)},
        )
        return Response(content=pdf_bytes, media_type="application/pdf")
    except Exception as exc:
        log_event(
            api_logger,
            logging.ERROR,
            "export_zine_pdf_failed",
            f"Zine PDF compilation failed: {exc}",
            duration_ms=(time.perf_counter() - t0) * 1000.0,
            exc_info=True,
        )
        raise HTTPException(status_code=400, detail=f"摄影集 PDF 排版封装失败: {exc}") from exc


STATIC_DIR = get_static_dir()
if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = STATIC_DIR / full_path
        if full_path and candidate.is_file() and STATIC_DIR in candidate.resolve().parents:
            return FileResponse(str(candidate))
        index_file = STATIC_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Static frontend not built yet.")
