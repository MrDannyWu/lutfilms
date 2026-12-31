"""Backend v2.2 test suite: 81-band Spectral Darkroom, 16-bit Display-P3 pipeline, EXIF & ICC master export."""

from __future__ import annotations

import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("OMP_NUM_THREADS", "2")

import io
import json
import time
import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from app.color_analyzer import (
    analyze_scene_photometry,
    linear_srgb_to_oklab,
    linear_to_srgb,
    oklab_to_linear_srgb,
    srgb_to_linear,
)
from app.main import app
from app.raw_decoder import (
    _apply_raw_isp_colorimetric_base,
    _format_aperture,
    _format_shutter,
    _normalize_brand_and_model,
    _scan_embedded_exif_slices,
)
from app.sample_generator import generate_calibrated_plate
from app.spectral_engine import (
    get_spectral_catalog,
    solve_spectral_lut33,
    upsample_linear_srgb_to_spectrum,
)
from app.version import APP_VERSION

client = TestClient(app)


def test_oklab_roundtrip_precision():
    rgb = np.random.default_rng(42).uniform(0.0, 1.0, size=(32, 32, 3)).astype(np.float32)
    lin = srgb_to_linear(rgb)
    lab = linear_srgb_to_oklab(lin)
    lin_back = oklab_to_linear_srgb(lab)
    rgb_back = linear_to_srgb(lin_back)
    assert np.max(np.abs(rgb - rgb_back)) < 1e-4


def test_spectral_upsampling_neutral_invariance_and_bounds():
    # 18% neutral gray must upsample to an exact flat 81-band constant spectrum (zero synthetic metamerism)
    neutral = np.array([[0.18, 0.18, 0.18], [0.50, 0.50, 0.50]], dtype=np.float32)
    spec_neutral = upsample_linear_srgb_to_spectrum(neutral)
    assert spec_neutral.shape == (2, 81)
    assert float(np.std(spec_neutral[0])) < 1e-5
    assert float(np.abs(np.mean(spec_neutral[0]) - 0.18)) < 1e-4
    assert float(np.std(spec_neutral[1])) < 1e-5

    # Arbitrary saturated RGB corners must remain strictly physical within (0, 1)
    extremes = np.array(
        [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [1.0, 1.0, 1.0]],
        dtype=np.float32,
    )
    spec_ext = upsample_linear_srgb_to_spectrum(extremes)
    assert float(np.min(spec_ext)) > 0.0
    assert float(np.max(spec_ext)) < 1.0


def test_spectral_darkroom_physics_monotonicity_and_dichroic_filters():
    t0 = time.perf_counter()
    lut_c41_bytes, meta_c41 = solve_spectral_lut33(
        film_stock="kodak_portra_400",
        process="c41",
        print_medium="kodak_endura",
        film_format="6x6",
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 1500.0
    assert meta_c41["lutSize"] == 33
    assert abs(meta_c41["formatScale"] - 0.60) < 1e-3

    lut_c41 = np.frombuffer(lut_c41_bytes, dtype=np.float32).reshape((33, 33, 33, 3))
    # Neutral diagonal [i, i, i] must be monotonically non-decreasing in luminance from black to white
    diag_c41 = np.array([lut_c41[i, i, i] for i in range(33)], dtype=np.float32)
    luma_c41 = 0.2126 * diag_c41[:, 0] + 0.7152 * diag_c41[:, 1] + 0.0722 * diag_c41[:, 2]
    diffs = np.diff(luma_c41)
    assert float(np.min(diffs)) >= -1e-3
    assert float(luma_c41[-1] - luma_c41[0]) > 0.65

    # Push +2 must produce steeper midtone contrast slope than standard C-41
    lut_push2_bytes, _ = solve_spectral_lut33(
        film_stock="kodak_portra_400",
        process="push2",
        print_medium="kodak_endura",
    )
    lut_push2 = np.frombuffer(lut_push2_bytes, dtype=np.float32).reshape((33, 33, 33, 3))
    slope_c41 = float(np.mean(lut_c41[22, 22, 22] - lut_c41[10, 10, 10]))
    slope_push2 = float(np.mean(lut_push2[22, 22, 22] - lut_push2[10, 10, 10]))
    assert slope_push2 > slope_c41

    # Bleach Bypass (90%) must reduce average chroma saturation while increasing silver density contrast
    lut_bb_bytes, _ = solve_spectral_lut33(
        film_stock="kodak_portra_400",
        process="c41",
        bleach_bypass=90.0,
        print_medium="kodak_endura",
    )
    lut_bb = np.frombuffer(lut_bb_bytes, dtype=np.float32).reshape((33, 33, 33, 3))
    chroma_c41 = float(np.mean(np.std(lut_c41, axis=-1)))
    chroma_bb = float(np.mean(np.std(lut_bb, axis=-1)))
    assert chroma_bb < chroma_c41 * 0.85

    # Dichroic Yellow filter (+35Y blocks blue enlarger light -> less yellow paper dye -> cooler/bluer print!)
    lut_plus_y_bytes, _ = solve_spectral_lut33(
        film_stock="kodak_portra_400",
        process="c41",
        print_medium="kodak_endura",
        filter_yellow=35.0,
    )
    lut_minus_y_bytes, _ = solve_spectral_lut33(
        film_stock="kodak_portra_400",
        process="c41",
        print_medium="kodak_endura",
        filter_yellow=-35.0,
    )
    mid_plus_y = np.frombuffer(lut_plus_y_bytes, dtype=np.float32).reshape((33, 33, 33, 3))[16, 16, 16]
    mid_minus_y = np.frombuffer(lut_minus_y_bytes, dtype=np.float32).reshape((33, 33, 33, 3))[16, 16, 16]
    assert float(mid_plus_y[2] - mid_plus_y[0]) > float(mid_minus_y[2] - mid_minus_y[0])

    # Verify all 6 print/scanner media preserve balanced mid-gray without channel wipeout
    for medium in ("kodak_endura", "fuji_crystal", "kodak_2383", "frontier_sp3000", "noritsu_hs1800", "clean_scan"):
        b_med, _ = solve_spectral_lut33(film_stock="kodak_portra_400", process="c41", print_medium=medium)
        lut_med = np.frombuffer(b_med, dtype=np.float32).reshape((33, 33, 33, 3))
        mid_rgb = lut_med[15, 15, 15]
        assert float(np.min(mid_rgb)) > 0.32, f"{medium} mid-gray channel collapsed: {mid_rgb}"
        assert float(np.max(mid_rgb) - np.min(mid_rgb)) < 0.09, f"{medium} mid-gray cast too strong: {mid_rgb}"


def test_spectral_http_endpoints():
    cat_res = client.get("/api/spectral/catalog")
    assert cat_res.status_code == 200
    cat = cat_res.json()
    assert cat["bandCount"] == 81
    assert len(cat["films"]) >= 16
    assert len(cat["processes"]) == 6
    assert len(cat["printMedia"]) == 6
    assert len(cat["formats"]) == 6

    solve_res = client.post(
        "/api/spectral/solve-lut",
        json={
            "filmStock": "kodak_vision3_250d",
            "process": "ecn2",
            "bleachBypass": 15.0,
            "printMedium": "kodak_2383",
            "enlargerExp": 0.15,
            "filterYellow": 6.0,
            "filterMagenta": -4.0,
            "filterCyan": 0.0,
            "preFlash": 5.0,
            "filmFormat": "6x7",
        },
    )
    assert solve_res.status_code == 200
    assert len(solve_res.content) == 33 * 33 * 33 * 3 * 4
    assert solve_res.headers["X-Lut-Size"] == "33"
    assert float(solve_res.headers["X-Format-Scale"]) == 0.51

    # Fallback validation: unknown process or printMedium strings must safely normalize without crashing or channel wipeout
    fallback_bytes, fallback_meta = solve_spectral_lut33(
        film_stock="unknown_roll",
        process="unknown_bath",
        print_medium="unknown_paper",
        film_format="half135",
    )
    assert len(fallback_bytes) == 33 * 33 * 33 * 3 * 4
    assert abs(fallback_meta["formatScale"] - 1.42) < 1e-3


def test_exif_normalization_helpers():
    b_key, make, model = _normalize_brand_and_model("FUJIFILM", "FUJIFILM X-T5")
    assert b_key == "fujifilm"
    assert make == "Fujifilm"
    assert model == "X-T5"

    b_key2, make2, model2 = _normalize_brand_and_model("LEICA CAMERA AG", "LEICA M11")
    assert b_key2 == "leica"
    assert make2 == "Leica"
    assert model2 == "M11"

    b_key3, make3, model3 = _normalize_brand_and_model("OM Digital Solutions", "OM-1 Mark II")
    assert b_key3 == "olympus"
    assert make3 == "OM System"
    assert model3 == "OM-1 Mark II"

    b_key3b, make3b, model3b = _normalize_brand_and_model("OLYMPUS IMAGING CORP.", "E-M5MarkIII")
    assert b_key3b == "olympus"
    assert make3b == "Olympus"
    assert model3b == "E-M5MarkIII"

    b_key4, make4, model4 = _normalize_brand_and_model("KONICA MINOLTA", "ALPHA-7 DIGITAL")
    assert b_key4 == "minolta"
    assert make4 == "Minolta"

    b_key5, make5, _ = _normalize_brand_and_model("RICOH IMAGING COMPANY, LTD.", "PENTAX K-3 Mark III")
    assert b_key5 == "pentax"
    assert make5 == "Pentax"

    assert _format_shutter(0.002) == "1/500s"
    assert _format_shutter(1.0 / 125.0) == "1/125s"
    assert _format_aperture(1.4) == "f/1.4"
    assert _format_aperture(2.0) == "f/2.0"


def test_scene_photometry_and_green_band():
    rgb, meta = generate_calibrated_plate("botanical")
    assert rgb.shape == (1200, 1800, 3)
    assert meta["brandKey"] == "fujifilm"
    assert meta["exifDetected"] is True

    res = analyze_scene_photometry(rgb)
    assert "autoParams" in res
    assert len(res["palette"]) == 5
    green_band = next(b for b in res["colorBands"] if b["id"] == "green")
    assert green_band["coverage"] > 5.0
    assert 100.0 <= green_band["optimalHue"] <= 185.0
    assert len(green_band["bwWeights"]) == 3


def test_16f_linear_p3_endpoints():
    res = client.get("/api/sample-16f/botanical")
    assert res.status_code == 200
    w = int(res.headers["X-Width"])
    h = int(res.headers["X-Height"])
    assert res.headers["X-Gamut"] == "linear-p3"
    arr = np.frombuffer(res.content, dtype=np.float16)
    assert arr.size == w * h * 4
    assert float(np.max(arr)) <= 2.25


def test_export_exif_and_display_p3_icc_roundtrip():
    rgb = np.full((240, 360, 3), [180, 62, 54], dtype=np.uint8)
    png_buf = io.BytesIO()
    Image.fromarray(rgb).save(png_buf, format="PNG")

    custom_meta = {
        "make": "Leica",
        "model": "M11-P",
        "cameraText": "Leica M11-P",
        "lensText": "APO-Summicron-M 1:2/35 ASPH.",
        "focalText": "35mm",
        "apertureText": "f/2.0",
        "shutterText": "1/500s",
        "isoText": "ISO 125",
        "dateText": "2026.12.02",
        "photographer": "Danny Studio",
        "captionText": "LEICA LOOK CLASSIC",
    }

    for fmt in ("jpg", "tiff", "png"):
        exp_res = client.post(
            "/api/export-encode",
            files={"image": ("master.png", png_buf.getvalue(), "image/png")},
            data={
                "format": fmt,
                "color_space": "display-p3",
                "quality": "96",
                "metadata_json": json.dumps(custom_meta),
            },
        )
        assert exp_res.status_code == 200
        with Image.open(io.BytesIO(exp_res.content)) as out_img:
            icc = out_img.info.get("icc_profile", b"")
            assert b"Display P3" in icc

        dec_res = client.post(
            "/api/decode",
            files={"file": (f"exported.{fmt}", exp_res.content, f"image/{fmt}")},
        )
        assert dec_res.status_code == 200
        m = dec_res.json()["meta"]
        assert m["exifDetected"] is True
        assert m["brandKey"] == "leica"
        assert "M11-P" in m["cameraFull"]
        assert "Summicron" in m["lens"]
        assert m["focalLength"] == "35mm"
        assert m["aperture"] == "f/2.0"
        assert m["shutterSpeed"] == "1/500s"
        assert m["iso"] == "ISO 125"
        assert m["artist"] == "Danny Studio"


def test_no_exif_image_leaves_fields_clean():
    rgb = np.zeros((100, 120, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="PNG")
    dec = client.post("/api/decode", files={"file": ("stripped.png", buf.getvalue(), "image/png")})
    assert dec.status_code == 200
    meta = dec.json()["meta"]
    assert meta["exifDetected"] is False
    assert meta["cameraFull"] == ""
    assert meta["lens"] == ""


def test_api_reference_lut_and_static_ui():
    rgb_src, _ = generate_calibrated_plate("botanical")
    rgb_ref = np.clip(rgb_src.astype(np.float32) * np.array([1.12, 1.02, 0.82]), 0, 255).astype(np.uint8)

    buf_src = io.BytesIO()
    Image.fromarray(rgb_src[:300, :450]).save(buf_src, format="JPEG", quality=92)
    buf_ref = io.BytesIO()
    Image.fromarray(rgb_ref[:300, :450]).save(buf_ref, format="JPEG", quality=92)

    match_res = client.post(
        "/api/match-reference",
        files={
            "reference": ("kodak_ref.jpg", buf_ref.getvalue(), "image/jpeg"),
            "source": ("street.jpg", buf_src.getvalue(), "image/jpeg"),
        },
        data={"strength": "0.85"},
    )
    assert match_res.status_code == 200
    assert len(match_res.json()["lutData"]) == 33 * 33 * 33 * 3

    ui = client.get("/")
    assert ui.status_code == 200
    assert "LUTFILMS" in ui.text


def test_raw_isp_colorimetric_base_boosts_chroma_and_preserves_neutral():
    neutral = np.full((4, 4, 3), 0.18, dtype=np.float32)
    out_neutral = _apply_raw_isp_colorimetric_base(neutral)
    assert np.max(np.abs(out_neutral[..., 0] - out_neutral[..., 1])) < 1e-4
    assert np.max(np.abs(out_neutral[..., 1] - out_neutral[..., 2])) < 1e-4

    pale_green = np.full((4, 4, 3), [0.10, 0.22, 0.11], dtype=np.float32)
    out_green = _apply_raw_isp_colorimetric_base(pale_green)
    lab_before = linear_srgb_to_oklab(pale_green)
    lab_after = linear_srgb_to_oklab(out_green)
    c_before = float(np.hypot(lab_before[0, 0, 1], lab_before[0, 0, 2]))
    c_after = float(np.hypot(lab_after[0, 0, 1], lab_after[0, 0, 2]))
    assert c_after > c_before * 1.25


def test_auto_photometry_anchors_hazy_blacks_and_recovers_underexposure():
    rng = np.random.default_rng(7)
    hazy = rng.integers(48, 175, size=(64, 64, 3), dtype=np.uint8)
    ap_hazy = analyze_scene_photometry(hazy)["autoParams"]
    assert ap_hazy["blacks"] < -10.0
    assert ap_hazy["contrast"] > 10.0

    dark = rng.integers(4, 58, size=(64, 64, 3), dtype=np.uint8)
    ap_dark = analyze_scene_photometry(dark)["autoParams"]
    assert ap_dark["exposure"] > 0.5
    assert ap_dark["shadows"] > 10.0


def test_diagnostic_logs_and_telemetry_headers():
    health = client.get("/api/health")
    assert health.status_code == 200
    assert "X-Request-Id" in health.headers
    assert "X-Process-Time-Ms" in health.headers
    body = health.json()
    assert body["version"] == APP_VERSION
    assert "logFile" in body

    post_log = client.post(
        "/api/client-log",
        json={
            "level": "WARNING",
            "event": "unit_test_probe",
            "message": "Simulated client diagnostic warning",
            "context": {"probe": True},
        },
    )
    assert post_log.status_code == 200

    logs_res = client.get("/api/logs?limit=30")
    assert logs_res.status_code == 200
    entries = logs_res.json()["entries"]
    assert any(e["event"] == "unit_test_probe" for e in entries)


def test_export_zine_pdf_endpoint():
    pages_files = []
    for idx, color in enumerate(([244, 240, 232], [42, 68, 92], [28, 26, 24])):
        arr = np.full((320, 460, 3), color, dtype=np.uint8)
        buf = io.BytesIO()
        Image.fromarray(arr).save(buf, format="JPEG", quality=92)
        pages_files.append(("pages", (f"page_{idx + 1}.jpg", buf.getvalue(), "image/jpeg")))

    res = client.post(
        "/api/export-zine-pdf",
        files=pages_files,
        data={"title": "LUTFILMS Monograph v2.1.0", "author": "Danny Studio"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/pdf")
    assert res.content.startswith(b"%PDF-")
    assert b"/Count 3" in res.content
    assert f"LutFilms Optical Bench {APP_VERSION}".encode("utf-16-be") in res.content


def test_multi_segment_embedded_exif_scanner():
    blob = (
        b"\x00" * 32
        + b"Exif\x00\x00II*\x00\x08\x00\x00\x00"
        + b"\x00" * 64
        + b"Exif\x00\x00MM\x00*\x00\x00\x00\x08"
        + b"\x00" * 32
    )
    slices = _scan_embedded_exif_slices(blob)
    assert len(slices) == 2
    assert slices[0][:2] == b"II"
    assert slices[1][:2] == b"MM"


def test_preferences_and_configurable_disk_cache(tmp_path, monkeypatch):
    appdata = tmp_path / "lutfilms_appdata"
    custom_cache = tmp_path / "nvme_cache_drive"
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))

    get_res = client.get("/api/settings")
    assert get_res.status_code == 200
    bundle = get_res.json()
    assert bundle["settings"]["maxCacheSizeMB"] == 10240
    assert bundle["settings"]["previewMaxEdge"] == 2560
    assert bundle["settings"]["studioTheme"] == "titanium"

    put_res = client.put(
        "/api/settings",
        json={
            "cacheDir": str(custom_cache),
            "maxCacheSizeMB": 2048,
            "previewMaxEdge": 3840,
            "canvasBackdrop": "gray-18",
            "studioTheme": "linen",
            "jpegQuality": 92,
            "exportFileSuffix": "_Print",
        },
    )
    assert put_res.status_code == 200
    updated = put_res.json()["settings"]
    assert updated["cacheDir"] == str(custom_cache.resolve())
    assert updated["maxCacheSizeMB"] == 2048
    assert updated["previewMaxEdge"] == 3840
    assert updated["canvasBackdrop"] == "gray-18"
    assert updated["studioTheme"] == "linen"
    assert updated["jpegQuality"] == 92
    assert updated["exportFileSuffix"] == "_Print"

    for valid_theme in ("safelight", "obsidian", "titanium"):
        theme_res = client.put("/api/settings", json={"studioTheme": valid_theme})
        assert theme_res.status_code == 200
        assert theme_res.json()["settings"]["studioTheme"] == valid_theme

    # Invalid studioTheme values must be ignored by sanitizer without corrupting state
    invalid_theme_res = client.put("/api/settings", json={"studioTheme": "invalid-theme"})
    assert invalid_theme_res.status_code == 200
    assert invalid_theme_res.json()["settings"]["studioTheme"] == "titanium"

    # Single-pass cached decode: miss on first upload, hit on second upload
    arr = np.full((180, 240, 3), [182, 128, 94], dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="JPEG", quality=92)
    raw_jpg = buf.getvalue()

    dec1 = client.post(
        "/api/decode-cached",
        files={"file": ("frame_01.jpg", raw_jpg, "image/jpeg")},
        data={"max_edge": "1024"},
    )
    assert dec1.status_code == 200
    d1 = dec1.json()
    assert d1["cacheHit"] is False
    assert d1["importId"]
    cache_key = d1["cacheKey"]

    dec2 = client.post(
        "/api/decode-cached",
        files={"file": ("frame_01.jpg", raw_jpg, "image/jpeg")},
        data={"max_edge": "1024"},
    )
    assert dec2.status_code == 200
    assert dec2.json()["cacheHit"] is True

    f16_res = client.get(f"/api/cache/16f/{cache_key}")
    assert f16_res.status_code == 200
    w = int(f16_res.headers["X-Width"])
    h = int(f16_res.headers["X-Height"])
    assert (w, h) == (240, 180)
    assert f16_res.headers["X-Gamut"] == "linear-p3"
    assert len(f16_res.content) == w * h * 4 * 2

    restored = client.post(
        "/api/workspace/restore-import",
        json={"importId": d1["importId"], "filename": "frame_01.jpg", "maxEdge": 1024},
    )
    assert restored.status_code == 200
    assert restored.json()["cacheHit"] is True

    stats = client.get("/api/cache/stats").json()
    assert stats["blockCount"] == 1
    assert stats["importCount"] == 1

    cleared = client.post("/api/cache/clear", json={"clearImports": False}).json()
    assert cleared["blockCount"] == 0
    assert cleared["importCount"] == 1


def test_disk_cache_lru_eviction(tmp_path):
    from app.workspace_store import LutFilmsWorkspaceStore

    store = LutFilmsWorkspaceStore(appdata_dir=tmp_path / "lru_store")
    blocks_dir = store.cache_root / "blocks"
    # Write two synthetic ~180 MB block groups and set limit to 256 MB (minimum clamped limit)
    old_bin = blocks_dir / "aaaa1111aaaa1111.16f.bin"
    new_bin = blocks_dir / "bbbb2222bbbb2222.16f.bin"
    chunk = b"\x00" * (160 * 1024 * 1024)
    old_bin.write_bytes(chunk)
    new_bin.write_bytes(chunk)
    import os as _os

    _os.utime(old_bin, (1_700_000_000, 1_700_000_000))
    _os.utime(new_bin, (1_700_050_000, 1_700_050_000))

    store.update_settings({"maxCacheSizeMB": 256})
    assert not old_bin.exists()
    assert new_bin.exists()


def test_folder_workspace_scan_sidecar_and_session_persistence(tmp_path, monkeypatch):
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(tmp_path / "ws_appdata"))
    shoot_dir = tmp_path / "Kyoto_Roll_2026"
    shoot_dir.mkdir(parents=True)

    for fname, color in (
        ("DSC_10.jpg", [190, 140, 110]),
        ("DSC_2.jpg", [95, 130, 165]),
        ("DSC_1.jpg", [120, 155, 115]),
    ):
        arr = np.full((120, 160, 3), color, dtype=np.uint8)
        Image.fromarray(arr).save(shoot_dir / fname, format="JPEG", quality=90)

    listing = client.get("/api/fs/list", params={"path": str(shoot_dir)})
    assert listing.status_code == 200
    assert listing.json()["photoCount"] == 3

    opened = client.post("/api/workspace/open-folder", json={"folderPath": str(shoot_dir)})
    assert opened.status_code == 200
    ws_data = opened.json()
    assert ws_data["loadedCount"] == 3
    # Natural sort order: DSC_1.jpg -> DSC_2.jpg -> DSC_10.jpg
    assert [it["filename"] for it in ws_data["items"]] == ["DSC_1.jpg", "DSC_2.jpg", "DSC_10.jpg"]
    assert ws_data["items"][0]["thumbDataUrl"].startswith("data:image/jpeg;base64,")

    # Lazy on-demand load of second photo
    lazy_res = client.post(
        "/api/workspace/load-photo",
        json={"filePath": ws_data["items"][1]["filePath"], "maxEdge": 1920},
    )
    assert lazy_res.status_code == 200
    assert lazy_res.json()["cacheKey"]

    # Auto-save session & sidecar (.lutfilms/workspace.json)
    save_res = client.post(
        "/api/session",
        json={
            "workspaceFolderPath": str(shoot_dir),
            "activePhotoId": ws_data["items"][1]["id"],
            "activePhotoFilename": "DSC_2.jpg",
            "filterMode": "picked",
            "customLuts": [],
            "items": [
                {
                    "id": ws_data["items"][1]["id"],
                    "filename": "DSC_2.jpg",
                    "filePath": ws_data["items"][1]["filePath"],
                    "rating": 5,
                    "picked": True,
                    "recipe": {"profileId": "fuji-reala-ace"},
                    "frame": {"enabled": True, "styleId": "classic-bar"},
                    "snapshots": [],
                }
            ],
        },
    )
    assert save_res.status_code == 200
    assert (shoot_dir / ".lutfilms" / "workspace.json").is_file()

    sess = client.get("/api/session").json()
    assert sess["hasSession"] is True
    assert sess["mode"] == "folder"
    assert sess["session"]["activePhotoFilename"] == "DSC_2.jpg"

    reopened = client.post("/api/workspace/open-folder", json={"folderPath": str(shoot_dir)}).json()
    dsc2_saved = reopened["items"][1]["savedState"]
    assert dsc2_saved is not None
    assert dsc2_saved["rating"] == 5
    assert dsc2_saved["picked"] is True
    assert reopened["filterMode"] == "picked"

    del_res = client.delete("/api/session")
    assert del_res.status_code == 200
    assert client.get("/api/session").json()["hasSession"] is False


def test_directory_browser_lists_all_subdirs_and_drives(tmp_path, monkeypatch):
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(tmp_path / "fs_appdata"))
    root = tmp_path / "Archive"
    root.mkdir()
    for i in range(1, 421):
        (root / f"Roll_{i}").mkdir()
    (root / ".hidden_cache").mkdir()
    (root / "$RECYCLE.BIN").mkdir()

    res = client.get("/api/fs/list", params={"path": str(root)})
    assert res.status_code == 200
    body = res.json()
    # Previously capped at 300 entries; every subfolder must now be returned
    assert body["subdirTotal"] == 420
    assert len(body["subdirs"]) == 420
    assert body["truncated"] is False
    names = [s["name"] for s in body["subdirs"]]
    assert names[:3] == ["Roll_1", "Roll_2", "Roll_3"]
    assert names[-1] == "Roll_420"
    assert ".hidden_cache" not in names and "$RECYCLE.BIN" not in names
    assert len(body["drives"]) >= 1
    assert all("path" in d and "label" in d for d in body["drives"])

    drives_res = client.get("/api/fs/drives", params={"refresh": "true"})
    assert drives_res.status_code == 200
    assert len(drives_res.json()["drives"]) >= 1


def test_native_folder_picker_endpoint(monkeypatch, tmp_path):
    import app.main as main_mod

    picked = tmp_path / "Picked_Roll"
    picked.mkdir()
    calls: list[tuple] = []

    def _fake_pick(initial_dir=None, title=None):
        calls.append((initial_dir, title))
        return {"path": str(picked), "cancelled": False}

    monkeypatch.setattr(main_mod, "pick_folder_with_os_dialog", _fake_pick)
    res = client.post("/api/fs/pick-folder", json={"initialDir": str(tmp_path), "title": "选择照片文件夹"})
    assert res.status_code == 200
    assert res.json() == {"path": str(picked), "cancelled": False}
    assert calls == [(str(tmp_path), "选择照片文件夹")]

    def _busy(*_a, **_k):
        raise RuntimeError("系统文件夹选择窗口已打开")

    monkeypatch.setattr(main_mod, "pick_folder_with_os_dialog", _busy)
    assert client.post("/api/fs/pick-folder", json={}).status_code == 409


def test_v26_open_source_full_feature_unlock_and_onboarding_settings(tmp_path, monkeypatch):
    """Verify Apache-2.0 open-source distribution unlocks all spectral baths, full-res TIFF/PNG/JPG, and Zine PDF with zero paywall endpoints."""
    appdata = tmp_path / "oss_appdata"
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))

    # 1. Clean machine starts with onboardingCompleted = False and zero commercial license object
    bundle = client.get("/api/settings").json()
    assert bundle["settings"]["onboardingCompleted"] is False
    assert "license" not in bundle

    boot = client.get("/api/bootstrap").json()
    assert "license" not in boot

    # Onboarding completion flag persists cleanly
    upd = client.put("/api/settings", json={"onboardingCompleted": True}).json()
    assert upd["settings"]["onboardingCompleted"] is True

    # 2. All 81-band spectral emulsions, ECN-2 / bleach baths, and Kodak 2383 print media solve directly without gates
    spec_res = client.post(
        "/api/spectral/solve-lut",
        json={"filmStock": "kodak_vision3_500t", "process": "ecn2", "bleachBypass": 45.0, "printMedium": "kodak_2383"},
    )
    assert spec_res.status_code == 200
    assert len(spec_res.content) == 33 * 33 * 33 * 3 * 4

    # 3. Full-resolution (> 2048px) lossless TIFF, PNG, JPG, and 300-DPI Zine PDF export with zero resolution cap
    big_rgb = np.full((1600, 2600, 3), [122, 148, 172], dtype=np.uint8)
    big_png = io.BytesIO()
    Image.fromarray(big_rgb).save(big_png, format="PNG")

    full_jpg = client.post(
        "/api/export-encode",
        files={"image": ("master.png", big_png.getvalue(), "image/png")},
        data={"format": "jpg", "color_space": "srgb"},
    )
    assert full_jpg.status_code == 200
    with Image.open(io.BytesIO(full_jpg.content)) as out_jpg:
        assert out_jpg.size == (2600, 1600)

    full_tiff = client.post(
        "/api/export-encode",
        files={"image": ("master.png", big_png.getvalue(), "image/png")},
        data={"format": "tiff", "color_space": "display-p3"},
    )
    assert full_tiff.status_code == 200
    with Image.open(io.BytesIO(full_tiff.content)) as out_tiff:
        assert out_tiff.size == (2600, 1600)

    zine_pdf = client.post(
        "/api/export-zine-pdf",
        files=[("pages", ("p1.jpg", full_jpg.content, "image/jpeg"))],
        data={"title": "Open-Source Monograph"},
    )
    assert zine_pdf.status_code == 200
    assert zine_pdf.content.startswith(b"%PDF")

    # 4. Commercial activation API routes must not be registered on the open-source FastAPI app
    api_paths = {getattr(r, "path", "") for r in app.routes}
    assert "/api/license" not in api_paths
    assert "/api/license/activate" not in api_paths
    assert "/api/license/deactivate" not in api_paths


def test_v2_frozen_runtime_paths(tmp_path, monkeypatch) -> None:
    """Verify PyInstaller frozen _MEIPASS path resolution and OS AppData isolation."""
    import sys

    from app import runtime_paths
    from app.version import APP_VERSION

    assert APP_VERSION.startswith("2.")

    fake_meipass = tmp_path / "frozen_bundle"
    (fake_meipass / "static").mkdir(parents=True)
    (fake_meipass / "static" / "index.html").write_text("<html><div id='root'></div></html>", encoding="utf-8")
    (fake_meipass / "VERSION").write_text("2.6.0\n", encoding="utf-8")
    fake_appdata = tmp_path / "user_appdata"

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(fake_meipass), raising=False)
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(fake_appdata))
    monkeypatch.delenv("LUTFILMS_LOG_DIR", raising=False)
    monkeypatch.delenv("LUTFILMS_STATIC_DIR", raising=False)

    assert runtime_paths.is_frozen_bundle() is True
    assert runtime_paths.is_desktop_runtime() is True
    assert runtime_paths.get_version_file() == (fake_meipass / "VERSION").resolve()
    assert runtime_paths.get_static_dir() == (fake_meipass / "static").resolve()
    assert runtime_paths.get_log_dir() == (fake_appdata.resolve() / "logs")


def test_v2_desktop_native_bridge_save_reveal_and_loopback_guard(tmp_path, monkeypatch) -> None:
    """Verify desktop info, silent heartbeat, native Save-As dialog bridge, OS reveal, and LAN 403 guard."""
    import subprocess
    from fastapi.testclient import TestClient

    from app import desktop_bridge, main as main_mod
    from app.main import app

    appdata = tmp_path / "appdata_desk"
    export_dir = tmp_path / "exports"
    export_dir.mkdir(parents=True)
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))
    monkeypatch.setenv("LUTFILMS_DESKTOP", "1")

    client = TestClient(app)

    info = client.get("/api/desktop/info").json()
    assert info["version"].startswith("2.")
    assert info["isDesktopRuntime"] is True
    assert info["allowNativeDialogs"] is True
    assert info["allowRevealInOs"] is True

    boot = client.get("/api/bootstrap").json()
    assert boot["desktopInfo"]["isDesktopRuntime"] is True
    assert len(boot["spectralCatalog"]["films"]) >= 16
    assert "settings" in boot and "session" in boot

    # Heartbeat lifecycle (ping -> closing) and zero log-spam check
    hb1 = client.post("/api/desktop/heartbeat", json={"clientId": "win-1", "action": "ping"}).json()
    assert hb1["ok"] is True
    assert hb1["activeClients"] >= 1
    hb2 = client.post("/api/desktop/heartbeat", json={"clientId": "win-1", "action": "closing"}).json()
    assert hb2["ok"] is True
    recent_events = [r.get("message", "") for r in client.get("/api/logs?limit=30").json()["entries"]]
    assert not any("/api/desktop/heartbeat" in msg for msg in recent_events)

    # Native Save-As via mocked OS dialog + lastExportDir persistence
    chosen_target = export_dir / "Sunset_LutFilms.jpg"
    monkeypatch.setattr(
        main_mod,
        "prompt_native_save_file",
        lambda suggested_filename, kind="jpg", initial_dir="": {"path": str(chosen_target), "cancelled": False},
    )
    save_res = client.post(
        "/api/desktop/save-file",
        files={"file": ("Sunset_LutFilms.jpg", b"\xff\xd8\xff\xe0MOCKJPEG", "image/jpeg")},
        data={"suggested_filename": "Sunset_LutFilms.jpg", "kind": "jpg"},
    )
    assert save_res.status_code == 200
    saved_json = save_res.json()
    assert saved_json["saved"] is True
    assert chosen_target.read_bytes() == b"\xff\xd8\xff\xe0MOCKJPEG"
    assert client.get("/api/settings").json()["settings"]["lastExportDir"] == str(export_dir.resolve())

    # User cancelling native Save-As dialog returns clean cancelled flag
    monkeypatch.setattr(
        main_mod,
        "prompt_native_save_file",
        lambda suggested_filename, kind="jpg", initial_dir="": {"path": "", "cancelled": True},
    )
    cancel_res = client.post(
        "/api/desktop/save-file",
        files={"file": ("Cancel.jpg", b"1234", "image/jpeg")},
        data={"suggested_filename": "Cancel.jpg", "kind": "jpg"},
    ).json()
    assert cancel_res["saved"] is False
    assert cancel_res["cancelled"] is True

    # Reveal saved file in OS Explorer/Finder
    spawned_cmds: list[list[str]] = []
    monkeypatch.setattr(subprocess, "Popen", lambda cmd, **kw: spawned_cmds.append(list(cmd)))
    rev_res = client.post("/api/desktop/reveal", json={"path": str(chosen_target)})
    assert rev_res.status_code == 200
    assert rev_res.json()["isFile"] is True
    assert len(spawned_cmds) == 1

    # Safe external URL opener (website / GitHub / mailto allowed; file:// & javascript: rejected)
    opened_urls: list[str] = []
    monkeypatch.setattr(desktop_bridge.webbrowser, "open", lambda u, new=2: opened_urls.append(u) or True)
    assert client.post("/api/desktop/open-url", json={"url": "https://www.lutfilms.com"}).status_code == 200
    assert client.post("/api/desktop/open-url", json={"url": "mailto:mrdanny1024@gmail.com"}).status_code == 200
    assert opened_urls == ["https://www.lutfilms.com", "mailto:mrdanny1024@gmail.com"]
    assert client.post("/api/desktop/open-url", json={"url": "file:///C:/Windows/System32/calc.exe"}).status_code == 400
    assert client.post("/api/desktop/open-url", json={"url": "javascript:alert(1)"}).status_code == 400

    # Studio window DWM palette & loopback-guarded window-theme sync endpoint
    norm_linen, pal_linen = desktop_bridge.get_studio_window_palette("linen")
    assert norm_linen == "linen"
    assert pal_linen["immersive_dark"] == 0
    assert pal_linen["bg_hex"] == "#E6E0D5"
    norm_ti, pal_ti = desktop_bridge.get_studio_window_palette("titanium")
    assert norm_ti == "titanium"
    assert pal_ti["immersive_dark"] == 1
    win_theme_res = client.post("/api/desktop/window-theme", json={"theme": "linen"})
    assert win_theme_res.status_code == 200
    assert win_theme_res.json()["theme"] == "linen"

    # Non-loopback LAN request must be blocked with HTTP 403 on host dialog/reveal/open-url/window-theme endpoints
    monkeypatch.setattr(desktop_bridge, "is_loopback_request", lambda req: False)
    lan_info = client.get("/api/desktop/info").json()
    assert lan_info["allowNativeDialogs"] is False
    assert client.post("/api/desktop/reveal", json={"path": str(chosen_target)}).status_code == 403
    assert client.post("/api/desktop/open-url", json={"url": "https://www.lutfilms.com"}).status_code == 403
    assert client.post("/api/desktop/window-theme", json={"theme": "linen"}).status_code == 403
    assert (
        client.post(
            "/api/desktop/save-file",
            files={"file": ("x.jpg", b"123", "image/jpeg")},
            data={"suggested_filename": "x.jpg"},
        ).status_code
        == 403
    )


def test_v2_lutfilmsproj_portable_project_export_and_import_roundtrip(tmp_path, monkeypatch) -> None:
    """Verify `.lutfilmsproj` v2.1 project archive export, import, legacy `.actinorproj` compat, and sidecar sync."""
    from fastapi.testclient import TestClient

    from app import main as main_mod
    from app.main import app

    appdata = tmp_path / "appdata_proj"
    photos_dir = tmp_path / "shoot_day1"
    photos_dir.mkdir(parents=True)
    sample_img = np.full((120, 180, 3), [136, 112, 88], dtype=np.uint8)
    Image.fromarray(sample_img).save(photos_dir / "IMG_0001.jpg", format="JPEG", quality=92)

    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))
    monkeypatch.setenv("LUTFILMS_DESKTOP", "1")
    client = TestClient(app)

    session_payload = {
        "projectName": "Iceland Editorial",
        "workspaceFolderPath": str(photos_dir),
        "activePhotoId": "ws-001",
        "activePhotoFilename": "IMG_0001.jpg",
        "filterMode": "picked",
        "customLuts": [
            {"id": "custom-1", "name": "Warm Silver", "subtitle": "33^3", "size": 2, "data": [0.0] * 24}
        ],
        "items": [
            {
                "id": "ws-001",
                "filename": "IMG_0001.jpg",
                "filePath": str(photos_dir / "IMG_0001.jpg"),
                "rating": 5,
                "picked": True,
                "recipe": {
                    "profileId": "fuji-reala-ace",
                    "exposure": 0.45,
                    "dehaze": 18,
                    "localMasks": [{"id": "m1", "type": "linear", "enabled": True, "opacity": 100}],
                },
                "frame": {"enabled": True, "styleId": "stamp-postage"},
                "snapshots": [],
            }
        ],
    }

    exp_res = client.post("/api/project/export", json=session_payload)
    assert exp_res.status_code == 200
    proj_bytes = exp_res.content
    parsed_proj = json.loads(proj_bytes.decode("utf-8"))
    assert parsed_proj["format"] == "lutfilms-project"
    assert parsed_proj["schemaVersion"] == "2.1"
    assert parsed_proj["appVersion"].startswith("2.")
    assert parsed_proj["projectName"] == "Iceland Editorial"

    proj_file = tmp_path / "Iceland_Editorial.lutfilmsproj"
    proj_file.write_bytes(proj_bytes)

    # Clear active session, then open via native dialog endpoint
    client.delete("/api/session")
    assert client.get("/api/session").json()["hasSession"] is False

    monkeypatch.setattr(
        main_mod,
        "prompt_native_open_file",
        lambda kind="project", initial_dir="": {"path": str(proj_file), "cancelled": False},
    )
    open_res = client.post("/api/desktop/open-project-dialog", json={"initialDir": str(tmp_path)})
    assert open_res.status_code == 200
    opened = open_res.json()
    assert opened["imported"] is True
    assert opened["mode"] == "folder"
    assert opened["itemCount"] == 1
    assert (photos_dir / ".lutfilms" / "workspace.json").is_file()

    # Also test direct multipart `.lutfilmsproj` and legacy `.actinorproj` drop/upload import
    imp_res = client.post(
        "/api/project/import",
        files={"file": ("Iceland_Editorial.lutfilmsproj", proj_bytes, "application/json")},
    )
    assert imp_res.status_code == 200
    assert imp_res.json()["session"]["items"][0]["rating"] == 5

    legacy_proj = dict(parsed_proj, format="actinor-project", schemaVersion="2.0")
    legacy_imp = client.post(
        "/api/project/import",
        files={"file": ("Legacy.actinorproj", json.dumps(legacy_proj).encode("utf-8"), "application/json")},
    )
    assert legacy_imp.status_code == 200
    assert legacy_imp.json()["imported"] is True


def test_v23_changelog_parser_and_dual_source_update_checker(monkeypatch) -> None:
    """Verify bundled CHANGELOG.md parser, SemVer comparator, static manifest & GitHub Releases fallback."""
    import urllib.error
    import urllib.request
    from fastapi.testclient import TestClient

    from app import update_checker
    from app.main import app

    client = TestClient(app)

    assert update_checker.compare_semver("2.2.1", "2.3.0") == -1
    assert update_checker.compare_semver("v2.3.0", "2.3.0") == 0
    assert update_checker.compare_semver("2.4.0", "2.3.9") == 1

    cl_res = client.get("/api/system/changelog", params={"limit": 10})
    assert cl_res.status_code == 200
    cl_body = cl_res.json()
    assert cl_body["available"] is True
    assert len(cl_body["releases"]) >= 10
    assert cl_body["releases"][0]["version"] == update_checker.APP_VERSION

    class _FakeHttpResp:
        def __init__(self, status: int, payload: dict):
            self.status = status
            self._bytes = json.dumps(payload).encode("utf-8")

        def read(self, _n: int = -1) -> bytes:
            return self._bytes

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

    # Case 1: Primary static manifest reports newer version 2.4.0
    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        lambda req, timeout=4.0: _FakeHttpResp(
            200,
            {
                "version": "2.4.0",
                "publishedAt": "2026-12-30",
                "downloadUrl": "https://www.lutfilms.com/releases/LUTFILMS_Setup_v2.4.0_x64.exe",
                "notes": "- Spectral print engine upgrade",
            },
        ),
    )
    up_avail = update_checker.check_for_updates(current_version="2.3.0")
    assert up_avail["ok"] is True
    assert up_avail["hasUpdate"] is True
    assert up_avail["status"] == "update_available"
    assert up_avail["latestVersion"] == "2.4.0"

    # Case 2: Primary fails (URLError), fallback GitHub Releases returns same version v2.3.0 -> up_to_date
    def _fallback_urlopen(req, timeout=4.0):
        url = req.full_url
        if "lutfilms.com" in url:
            raise urllib.error.URLError("primary cdn unreachable")
        return _FakeHttpResp(
            200,
            {
                "tag_name": "v2.3.0",
                "published_at": "2026-12-22T08:00:00Z",
                "html_url": "https://github.com/MrDannyWu/lutfilms/releases/tag/v2.3.0",
                "body": "Current release",
                "assets": [
                    {
                        "name": "LUTFILMS_Setup_v2.3.0_x64.exe",
                        "browser_download_url": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.3.0/LUTFILMS_Setup_v2.3.0_x64.exe",
                    }
                ],
            },
        )

    monkeypatch.setattr(urllib.request, "urlopen", _fallback_urlopen)
    up_cur = client.post("/api/system/check-update")
    assert up_cur.status_code == 200
    assert up_cur.json()["hasUpdate"] is False
    assert up_cur.json()["status"] == "up_to_date"
    assert up_cur.json()["source"] == "github"

    # Case 3: Fully offline studio workstation -> graceful offline response
    def _offline_urlopen(req, timeout=4.0):
        raise urllib.error.URLError("network unreachable")

    monkeypatch.setattr(urllib.request, "urlopen", _offline_urlopen)
    off = update_checker.check_for_updates(current_version="2.3.0")
    assert off["ok"] is False
    assert off["status"] == "offline"
    assert off["hasUpdate"] is False


def test_v23_cli_launch_queue_and_ui_language_settings(tmp_path, monkeypatch) -> None:
    """Verify zh/en UI language settings and CLI/double-click `.lutfilmsproj` & photo launch queue hydration."""
    from fastapi.testclient import TestClient

    from app import desktop_bridge
    from app.main import app

    appdata = tmp_path / "appdata_v23"
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))
    monkeypatch.setenv("LUTFILMS_DESKTOP", "1")
    client = TestClient(app)

    # 1. Default & persisted uiLanguage + autoCheckUpdates
    s0 = client.get("/api/settings").json()["settings"]
    assert s0["uiLanguage"] == "zh"
    assert s0["autoCheckUpdates"] is True

    s1 = client.put("/api/settings", json={"uiLanguage": "en", "autoCheckUpdates": False}).json()["settings"]
    assert s1["uiLanguage"] == "en"
    assert s1["autoCheckUpdates"] is False

    # Invalid uiLanguage must be ignored cleanly
    s2 = client.put("/api/settings", json={"uiLanguage": "fr"}).json()["settings"]
    assert s2["uiLanguage"] == "en"

    # 2. Enqueue & consume CLI / file-association paths (photo + folder + .cube)
    roll_dir = tmp_path / "Street_Roll"
    roll_dir.mkdir()
    jpg_path = roll_dir / "Frame01.jpg"
    Image.fromarray(np.full((80, 120, 3), [120, 140, 160], dtype=np.uint8)).save(jpg_path, format="JPEG")
    cube_path = tmp_path / "Test.cube"
    cube_path.write_text("LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n", encoding="utf-8")

    desktop_bridge.pop_pending_launch_paths()
    q_res = client.post(
        "/api/desktop/launch-paths",
        json={"paths": [str(roll_dir), str(jpg_path), str(cube_path)]},
    )
    assert q_res.status_code == 200
    assert q_res.json()["queued"] == 3

    hb = client.post("/api/desktop/heartbeat", json={"clientId": "test", "action": "ping"}).json()
    assert hb["hasPendingLaunch"] is True

    popped = client.get("/api/desktop/launch-paths")
    assert popped.status_code == 200
    kinds = [it["kind"] for it in popped.json()["items"]]
    assert kinds == ["folder", "photo", "cube"]
    # Queue must now be empty
    assert client.get("/api/desktop/launch-paths").json()["items"] == []

    # File association status endpoint works on loopback and blocks non-loopback LAN clients
    assoc_res = client.get("/api/desktop/file-association")
    assert assoc_res.status_code == 200
    assert "registered" in assoc_res.json()

    monkeypatch.setattr(desktop_bridge, "is_loopback_request", lambda req: False)
    assert client.get("/api/desktop/launch-paths").status_code == 403
    assert client.get("/api/desktop/file-association").status_code == 403


def test_v24_open_source_legal_notices_and_website_assets() -> None:
    """Verify AGPL-3.0 + NOTICE + ASSETS_LICENSE legal files, trademark disclaimer, spec bundling, zero commercial files, and website bundle."""
    from pathlib import Path

    repo_root = Path(__file__).resolve().parents[2]
    assert not (repo_root / "backend" / "app" / "license_engine.py").exists()
    assert not (repo_root / "backend" / "tools" / "generate_license.py").exists()

    license_txt = (repo_root / "LICENSE").read_text(encoding="utf-8")
    notice_txt = (repo_root / "NOTICE").read_text(encoding="utf-8")
    assets_lic_txt = (repo_root / "ASSETS_LICENSE.md").read_text(encoding="utf-8")
    notices_txt = (repo_root / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    spec_txt = (repo_root / "packaging" / "LUTFILMS.spec").read_text(encoding="utf-8")

    assert "GNU AFFERO GENERAL PUBLIC LICENSE" in license_txt
    assert "Official Releases" in notice_txt and "Third-Party Trademark Non-Affiliation Disclaimer" in notice_txt
    assert "CC BY-NC-ND 4.0" in assets_lic_txt
    assert "spektrafilm" in notices_txt
    assert "第三方商标非官方关联声明" in notices_txt
    for req_tok in ("LICENSE_FILE", "NOTICE_FILE", "ASSETS_LICENSE_FILE", "THIRD_PARTY_NOTICES_FILE"):
        assert req_tok in spec_txt

    web_dir = repo_root / "website"
    for req_file in [
        "index.html",
        "fonts/misans-vf.css",
        "atelier.css",
        "atelier.js",
        "i18n-web.js",
        "plates.js",
        "sitemap.xml",
        "robots.txt",
        "site.webmanifest",
        "assets/og-cover.jpg",
        "assets/plates/kyoto.jpg",
        "assets/plates/portrait.jpg",
        "assets/plates/alpine.jpg",
        "assets/plates/chart.jpg",
        "releases/latest.json",
    ]:
        target = web_dir / req_file
        assert target.is_file() and target.stat().st_size > 32, f"Missing website asset: {req_file}"

    index_html = (web_dir / "index.html").read_text(encoding="utf-8")
    atelier_css = (web_dir / "atelier.css").read_text(encoding="utf-8")
    atelier_js = (web_dir / "atelier.js").read_text(encoding="utf-8")
    i18n_web = (web_dir / "i18n-web.js").read_text(encoding="utf-8")
    assert "LUTFILMS" in index_html
    assert "fonts/misans-vf.css" in index_html
    assert "footerTrademarkNotice" in index_html and "footerTrademarkNotice" in i18n_web
    assert "Ed25519" not in index_html and "Ed25519" not in i18n_web
    assert "LTF1" not in index_html and "LTF1" not in i18n_web
    assert "Consolas" not in atelier_css and "STSong" not in atelier_css
    assert "Consolas" not in atelier_js and "Source Han Serif" not in atelier_js
    assert 'property="og:image"' in index_html
    assert "application/ld+json" in index_html
    assert "recipe-gallery" in index_html
    assert 'title="' not in index_html, "Website HTML must use custom data-tip instead of native browser title tooltips"


def test_v25_advanced_darkroom_workflows_and_hygiene(tmp_path, monkeypatch) -> None:
    """Verify v2.5.0 version truth, spotHeals + 9-grid watermark + batch customLut archive persistence, zero emojis, and zero native HTML titles."""
    import re
    from pathlib import Path

    from fastapi.testclient import TestClient

    from app.main import app

    repo_root = Path(__file__).resolve().parents[2]
    version_txt = (repo_root / "VERSION").read_text(encoding="utf-8").strip()
    pkg_json = json.loads((repo_root / "frontend" / "package.json").read_text(encoding="utf-8"))
    assert version_txt == "2.7.0"
    assert pkg_json["version"] == version_txt

    # 1. Verify all v2.5.0 workflow modules exist and uphold AGENTS.md hygiene (zero native title=, zero emojis)
    v25_files = [
        repo_root / "frontend" / "src" / "engine" / "spotHealEngine.ts",
        repo_root / "frontend" / "src" / "engine" / "customLutStore.ts",
        repo_root / "frontend" / "src" / "engine" / "watermarkStore.ts",
        repo_root / "frontend" / "src" / "components" / "SpotHealStageOverlay.tsx",
        repo_root / "frontend" / "src" / "components" / "ContactLightboxOverlay.tsx",
        repo_root / "frontend" / "src" / "components" / "DualCompareStage.tsx",
        repo_root / "frontend" / "src" / "components" / "SelectiveSyncModal.tsx",
    ]
    emoji_re = re.compile(
        "["
        "\U0001F300-\U0001F9FF"
        "\U0001FA00-\U0001FAFF"
        "\U00002702-\U000027B0"
        "]"
    )
    native_title_attr_re = re.compile(r"\s+title\s*=\s*[\"{]")

    for fpath in v25_files:
        assert fpath.is_file(), f"Missing v2.5 module: {fpath}"
        src = fpath.read_text(encoding="utf-8")
        assert not emoji_re.search(src), f"Emoji prohibited by AGENTS.md in {fpath.name}"
        if fpath.suffix == ".tsx":
            assert not native_title_attr_re.search(src), f"Native HTML title= prohibited in {fpath.name}"

    changelog_src = (repo_root / "CHANGELOG.md").read_text(encoding="utf-8")
    assert "## [2.5.0]" in changelog_src
    assert not emoji_re.search(changelog_src)

    # 2. Verify session & .lutfilmsproj round-trip preserves spotHeals, 9-grid watermark, and folder-grouped customLuts
    appdata = tmp_path / "appdata_v25"
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(appdata))
    client = TestClient(app)

    payload = {
        "projectName": "v2.5 Studio Workflow",
        "workspaceFolderPath": "",
        "activePhotoId": "p-1",
        "activePhotoFilename": "Portrait_01.RAF",
        "filterMode": "picked",
        "customLuts": [
            {
                "id": "cube-batch-1",
                "name": "Cine Teal 33",
                "subtitle": "Fuji_Pack · 65³→33³ .cube",
                "folder": "Fuji_Pack",
                "pinned": True,
                "sourceSize": 65,
                "size": 2,
                "data": [0.0] * 24,
            }
        ],
        "items": [
            {
                "id": "p-1",
                "filename": "Portrait_01.RAF",
                "sampleKind": "botanical",
                "rating": 5,
                "picked": True,
                "recipe": {
                    "profileId": "cube-batch-1",
                    "spotHeals": [
                        {
                            "id": "spot-1",
                            "tx": 0.42,
                            "ty": 0.28,
                            "sx": 0.46,
                            "sy": 0.28,
                            "radius": 0.018,
                            "feather": 70,
                            "mode": "heal",
                        }
                    ],
                },
                "frame": {
                    "enabled": False,
                    "styleId": "classic-bar",
                    "watermarkEnabled": True,
                    "watermarkUrl": "data:image/png;base64,iVBORw0KGgo=",
                    "watermarkPosition": "bottom-right",
                    "watermarkScale": 115,
                    "watermarkOpacity": 80,
                    "watermarkMarginX": 4.5,
                    "watermarkMarginY": 4.0,
                    "watermarkTone": "auto-contrast",
                },
                "snapshots": [],
            }
        ],
    }

    save_res = client.post("/api/session", json=payload)
    assert save_res.status_code == 200
    loaded = client.get("/api/session").json()
    assert loaded["hasSession"] is True
    saved_item = loaded["session"]["items"][0]
    assert len(saved_item["recipe"]["spotHeals"]) == 1
    assert saved_item["recipe"]["spotHeals"][0]["mode"] == "heal"
    assert saved_item["frame"]["enabled"] is False
    assert saved_item["frame"]["watermarkEnabled"] is True
    assert saved_item["frame"]["watermarkPosition"] == "bottom-right"
    assert saved_item["frame"]["watermarkTone"] == "auto-contrast"
    assert loaded["session"]["customLuts"][0]["folder"] == "Fuji_Pack"
    assert loaded["session"]["customLuts"][0]["pinned"] is True


def test_v2_6_1_bugfixes_float16_guard_platform_updates_and_log_diagnostics(tmp_path, monkeypatch) -> None:
    """Verify v2.6.1 OM System EXIF fix, Float16 NaN/Inf sanitization, macOS/Windows update asset matching, and log export."""
    import re
    import sys
    from pathlib import Path
    from fastapi.testclient import TestClient

    from app import update_checker
    from app.logger import _redact_user_paths
    from app.main import app
    from app.raw_decoder import _normalize_brand_and_model
    from app.workspace_store import LutFilmsWorkspaceStore

    # 1. OM System vs Olympus brand normalization
    b_om, make_om, model_om = _normalize_brand_and_model("OM Digital Solutions", "OM-1 Mark II")
    assert b_om == "olympus"
    assert make_om == "OM System"
    assert model_om == "OM-1 Mark II"

    b_oly, make_oly, model_oly = _normalize_brand_and_model("OLYMPUS CORPORATION", "Olympus PEN-F")
    assert b_oly == "olympus"
    assert make_oly == "Olympus"
    assert model_oly == "PEN-F"

    # 2. Float16 NaN / +Inf / -Inf finite-range guard in 16F binary block packer
    dirty_p3 = np.array(
        [[[np.nan, np.inf, -np.inf], [0.42, 99.0, -0.5]]],
        dtype=np.float32,
    )
    packed = LutFilmsWorkspaceStore._pack_16f_binary(dirty_p3)
    w, h, raw_f16 = LutFilmsWorkspaceStore._unpack_16f_binary(packed)
    assert (w, h) == (2, 1)
    unpacked_arr = np.frombuffer(raw_f16, dtype=np.float16).reshape((1, 2, 4))
    assert np.all(np.isfinite(unpacked_arr))
    assert float(unpacked_arr[0, 0, 0]) == 0.0
    assert float(unpacked_arr[0, 0, 1]) == 16.0
    assert float(unpacked_arr[0, 0, 2]) == 0.0
    assert float(unpacked_arr[0, 1, 1]) == 16.0
    assert float(unpacked_arr[0, 1, 2]) == 0.0

    # 3. Platform & 64-bit CPU architecture-aware update asset selection (Windows x64 vs macOS arm64 vs macOS x86_64)
    import platform as _platform

    gh_release = {
        "tag_name": "v2.7.0",
        "draft": False,
        "prerelease": False,
        "html_url": "https://github.com/MrDannyWu/lutfilms/releases/tag/v2.7.0",
        "published_at": "2026-12-30T10:00:00Z",
        "body": "Optical release",
        "assets": [
            {
                "name": "LUTFILMS_Setup_v2.7.0_x64.exe",
                "browser_download_url": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS_Setup_v2.7.0_x64.exe",
            },
            {
                "name": "LUTFILMS-v2.7.0-macOS-x86_64.dmg",
                "browser_download_url": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS-v2.7.0-macOS-x86_64.dmg",
            },
            {
                "name": "LUTFILMS-v2.7.0-macOS-arm64.dmg",
                "browser_download_url": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS-v2.7.0-macOS-arm64.dmg",
            },
        ],
    }
    static_manifest = {
        "version": "2.7.0",
        "publishedAt": "2026-12-30",
        "downloadUrl": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS_Setup_v2.7.0_x64.exe",
        "downloads": {
            "windows_x64": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS_Setup_v2.7.0_x64.exe",
            "macos_arm64": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS-v2.7.0-macOS-arm64.dmg",
            "macos_x86_64": "https://github.com/MrDannyWu/lutfilms/releases/download/v2.7.0/LUTFILMS-v2.7.0-macOS-x86_64.dmg",
        },
        "releaseUrl": "https://github.com/MrDannyWu/lutfilms/releases/tag/v2.7.0",
    }

    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(_platform, "machine", lambda: "arm64")
    norm_mac_arm = update_checker._normalize_remote_payload(gh_release, "https://api.github.com/repos/MrDannyWu/lutfilms/releases/latest")
    assert norm_mac_arm is not None and norm_mac_arm["downloadUrl"].endswith("-macOS-arm64.dmg")
    norm_manifest_arm = update_checker._normalize_remote_payload(static_manifest, "https://www.lutfilms.com/releases/latest.json")
    assert norm_manifest_arm is not None and norm_manifest_arm["downloadUrl"].endswith("-macOS-arm64.dmg")

    monkeypatch.setattr(_platform, "machine", lambda: "x86_64")
    norm_mac_intel = update_checker._normalize_remote_payload(gh_release, "https://api.github.com/repos/MrDannyWu/lutfilms/releases/latest")
    assert norm_mac_intel is not None and norm_mac_intel["downloadUrl"].endswith("-macOS-x86_64.dmg")
    norm_manifest_intel = update_checker._normalize_remote_payload(static_manifest, "https://www.lutfilms.com/releases/latest.json")
    assert norm_manifest_intel is not None and norm_manifest_intel["downloadUrl"].endswith("-macOS-x86_64.dmg")

    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(_platform, "machine", lambda: "AMD64")
    norm_win = update_checker._normalize_remote_payload(gh_release, "https://api.github.com/repos/MrDannyWu/lutfilms/releases/latest")
    assert norm_win is not None and norm_win["downloadUrl"].endswith("_x64.exe")
    norm_manifest_win = update_checker._normalize_remote_payload(static_manifest, "https://www.lutfilms.com/releases/latest.json")
    assert norm_manifest_win is not None and norm_manifest_win["downloadUrl"].endswith("_x64.exe")

    # 4. Structured diagnostic summary, event filter, and privacy-redacted report export
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(tmp_path / "appdata_diag"))
    client = TestClient(app)
    client.post(
        "/api/client-log",
        json={
            "level": "WARNING",
            "event": "webgl_context_restored",
            "message": "GPU context recovered cleanly at C:\\Users\\TestPhotographer\\Pictures\\RAW",
        },
    )
    logs_res = client.get("/api/logs?limit=50&event=webgl_context").json()
    assert "summary" in logs_res
    assert logs_res["summary"]["capacity"] == 500
    assert any(e["event"] == "webgl_context_restored" and e.get("source") == "client" for e in logs_res["entries"])

    export_res = client.get("/api/logs/export?redact=true")
    assert export_res.status_code == 200
    report_txt = export_res.text
    assert "LUTFILMS Optical Darkroom Workstation - Diagnostic Report" in report_txt
    assert "TestPhotographer" not in report_txt
    assert _redact_user_paths("/Users/Alice/Pictures/DSC001.ARW") == "/Users/<USER>/Pictures/DSC001.ARW"

    # 5. Documentation emoji-free, GitHub relative-link & MrDannyWu/lutfilms hygiene audit
    repo_root = Path(__file__).resolve().parents[2]
    assert "MrDannyWu/lutfilms" in update_checker.DEFAULT_GITHUB_RELEASE_API_URL
    about_ts = (repo_root / "frontend" / "src" / "aboutConfig.ts").read_text(encoding="utf-8")
    assert "https://github.com/MrDannyWu/lutfilms" in about_ts
    assert "github.com/DannyWu/" not in about_ts

    emoji_re = re.compile(r"[\U0001F300-\U0001FAFF]")
    md_targets = (
        "README.md",
        "README_EN.md",
        "CONTRIBUTING.md",
        "SECURITY.md",
        "AGENTS.md",
        "CHANGELOG.md",
        "THIRD_PARTY_NOTICES.md",
        "docs/ARCHITECTURE.md",
        "docs/DEVELOPMENT.md",
        "docs/USER_GUIDE.md",
        ".github/ISSUE_TEMPLATE/bug_report.md",
        ".github/ISSUE_TEMPLATE/feature_request.md",
    )
    for doc_rel in md_targets:
        doc_text = (repo_root / doc_rel).read_text(encoding="utf-8")
        assert not emoji_re.search(doc_text), f"Emoji found in {doc_rel}"
        assert "i:\\Workspace\\Ai\\chromalab" not in doc_text, f"Stale chromalab path found in {doc_rel}"
        assert "file:///i:" not in doc_text.lower(), f"Non-portable file:/// link found in {doc_rel}"
        assert "github.com/DannyWu/" not in doc_text, f"Stale GitHub username found in {doc_rel}"


def test_v27_agpl3_dual_track_licensing_notice_and_provenance_canary(tmp_path, monkeypatch) -> None:
    """Verify v2.7.0 AGPL-3.0 + CC BY-NC-ND 4.0 split, NOTICE & anti-reselling notices, and deterministic spectral canary."""
    from pathlib import Path
    from fastapi.testclient import TestClient

    from app.main import app
    from app.spectral_engine import solve_spectral_lut33, verify_spectral_lut_provenance

    repo_root = Path(__file__).resolve().parents[2]
    assert (repo_root / "NOTICE").is_file()
    assert (repo_root / "ASSETS_LICENSE.md").is_file()
    assert (repo_root / "frontend" / "src" / "frames" / "LICENSE.md").is_file()
    assert (repo_root / "docs" / "IP_AND_ARCHITECTURE_SECURITY.md").is_file()

    # 1. Verify UI onboarding & about anti-reselling notices and dual-track metadata
    about_ts = (repo_root / "frontend" / "src" / "aboutConfig.ts").read_text(encoding="utf-8")
    tour_tsx = (repo_root / "frontend" / "src" / "components" / "OnboardingTour.tsx").read_text(encoding="utf-8")
    assert "AGPL-3.0" in about_ts and "CC BY-NC-ND 4.0" in about_ts
    assert "antiScalpingNoticeCn" in about_ts
    assert "github.com/MrDannyWu/lutfilms" in tour_tsx

    # 2. Verify packaging scripts bundle LICENSE, NOTICE, ASSETS_LICENSE.md, and THIRD_PARTY_NOTICES.md
    ps1 = (repo_root / "packaging" / "build_windows.ps1").read_text(encoding="utf-8")
    sh = (repo_root / "packaging" / "build_macos.sh").read_text(encoding="utf-8")
    for fname in ("NOTICE", "ASSETS_LICENSE.md", "THIRD_PARTY_NOTICES.md"):
        assert fname in ps1 and fname in sh

    # 3. Verify diagnostic report header includes official free release origin notice
    monkeypatch.setenv("LUTFILMS_DATA_DIR", str(tmp_path / "appdata_v27"))
    client = TestClient(app)
    report_txt = client.get("/api/logs/export").text
    assert "Official Free Open Source" in report_txt
    assert "https://github.com/MrDannyWu/lutfilms" in report_txt
    assert "AGPL-3.0" in report_txt

    # 4. Verify deterministic 16-bit provenance canary on both color and B&W spectral LUTs without neutral distortion
    for stock in ("kodak_portra_400", "fuji_reala_ace", "kodak_trix_400"):
        med = "clean_scan" if stock == "kodak_trix_400" else "kodak_endura"
        lut_bytes, _ = solve_spectral_lut33(film_stock=stock, process="c41", print_medium=med)
        assert verify_spectral_lut_provenance(lut_bytes, stock) == 1.0
        if stock == "kodak_trix_400":
            arr = np.frombuffer(lut_bytes, dtype=np.float32).reshape((33, 33, 33, 3))
            # Check exact monochrome neutrality across entire 3D grid (both neutral diagonal & canary anchors)
            assert float(np.max(np.abs(arr[..., 0] - arr[..., 2]))) < 1e-4








