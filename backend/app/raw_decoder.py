"""Native Camera RAW 16-bit Wide-Gamut (Linear P3-D65) decoder and multi-layer EXIF parser."""

from __future__ import annotations

import io
import logging
import math
import os
import re
from fractions import Fraction
from typing import Any

import exifread
import numpy as np
import piexif
from PIL import ExifTags, Image, ImageCms, ImageOps

from .logger import get_logger, log_event

raw_logger = get_logger("raw_decoder")

try:
    import rawpy

    HAS_RAWPY = True
except ImportError:  # pragma: no cover
    rawpy = None  # type: ignore[assignment]
    HAS_RAWPY = False

RAW_EXTENSIONS = {
    ".arw",
    ".raf",
    ".cr2",
    ".cr3",
    ".nef",
    ".nrw",
    ".dng",
    ".orf",
    ".rw2",
    ".pef",
    ".srw",
    ".3fr",
    ".fff",
    ".iiq",
    ".erf",
    ".kdc",
    ".mos",
    ".mrw",
    ".x3f",
}

BRAND_MAP: list[tuple[re.Pattern[str], tuple[str, str]]] = [
    (re.compile(r"fujifilm|fuji", re.I), ("fujifilm", "Fujifilm")),
    (re.compile(r"hasselblad", re.I), ("hasselblad", "Hasselblad")),
    (re.compile(r"leica", re.I), ("leica", "Leica")),
    (re.compile(r"om\s*digital|om\s*system", re.I), ("olympus", "OM System")),
    (re.compile(r"olympus", re.I), ("olympus", "Olympus")),
    (re.compile(r"konica\s*minolta|minolta", re.I), ("minolta", "Minolta")),
    (re.compile(r"pentax", re.I), ("pentax", "Pentax")),
    (re.compile(r"ricoh", re.I), ("ricoh", "Ricoh")),
    (re.compile(r"kodak", re.I), ("kodak", "Kodak")),
    (re.compile(r"sony", re.I), ("sony", "Sony")),
    (re.compile(r"nikon", re.I), ("nikon", "Nikon")),
    (re.compile(r"canon", re.I), ("canon", "Canon")),
    (re.compile(r"contax", re.I), ("contax", "Contax")),
    (re.compile(r"zeiss", re.I), ("zeiss", "Zeiss")),
    (re.compile(r"mamiya|phase\s*one", re.I), ("mamiya", "Mamiya")),
    (re.compile(r"ilford", re.I), ("ilford", "Ilford")),
    (re.compile(r"cinestill", re.I), ("cinestill", "CineStill")),
    (re.compile(r"polaroid", re.I), ("polaroid", "Polaroid")),
    (re.compile(r"apple|iphone", re.I), ("apple", "Apple")),
    (re.compile(r"panasonic|lumix", re.I), ("leica", "Lumix")),
]

# Exact linear Bradford-matched matrix: Linear sRGB (D65) -> Linear Display P3 (D65)
SRGB_TO_P3_MAT = np.array(
    [
        [0.8224621, 0.1775380, 0.0000000],
        [0.0331941, 0.9668058, 0.0000000],
        [0.0170827, 0.0723974, 0.9105199],
    ],
    dtype=np.float32,
)

# Inverse: Linear Display P3 (D65) -> Linear sRGB (D65)
P3_TO_SRGB_MAT = np.array(
    [
        [1.2249401, -0.2249404, 0.0000000],
        [-0.0420569, 1.0420571, 0.0000000],
        [-0.0196376, -0.0786361, 1.0982735],
    ],
    dtype=np.float32,
)

# Fused float32 OKLab / Display-P3 matrices & precomputed 1D LUTs for fast SIMD RAW & 8-bit decoding
_SRGB_TO_LMS_MAT = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    dtype=np.float32,
)
_LMS_TO_SRGB_MAT = np.array(
    [
        [+4.0767416621, -3.3077115913, +0.2309699292],
        [-1.2684380046, +2.6097574011, -0.3413193965],
        [-0.0041960863, -0.7034186147, +1.7076147010],
    ],
    dtype=np.float32,
)
_CBRT_LMS_TO_OKLAB_T = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ],
    dtype=np.float32,
).T.copy()
_OKLAB_TO_CBRT_LMS_T = np.array(
    [
        [1.0, +0.3963377774, +0.2158037573],
        [1.0, -0.1055613458, -0.0638541728],
        [1.0, -0.0894841775, -1.2914855480],
    ],
    dtype=np.float32,
).T.copy()
_P3_TO_LMS_T = (_SRGB_TO_LMS_MAT @ P3_TO_SRGB_MAT).T.astype(np.float32).copy()
_LMS_TO_P3_T = (SRGB_TO_P3_MAT @ _LMS_TO_SRGB_MAT).T.astype(np.float32).copy()

_U8_GRID = np.linspace(0.0, 1.0, 256, dtype=np.float64)
_SRGB_U8_TO_LINEAR_LUT = np.where(
    _U8_GRID <= 0.04045,
    _U8_GRID / 12.92,
    np.power((_U8_GRID + 0.055) / 1.055, 2.4),
).astype(np.float32)

_LIN_GRID_4096 = np.linspace(0.0, 1.0, 4097, dtype=np.float64)
_LINEAR_TO_SRGB_U8_LUT = np.clip(
    np.rint(
        np.where(
            _LIN_GRID_4096 <= 0.0031308,
            _LIN_GRID_4096 * 12.92,
            1.055 * np.power(np.maximum(_LIN_GRID_4096, 1e-8), 1.0 / 2.4) - 0.055,
        )
        * 255.0
    ),
    0,
    255,
).astype(np.uint8)

_ISP_SCURVE_LUT = np.where(
    _LIN_GRID_4096 <= 0.48,
    0.48 * np.power(np.maximum(0.0, _LIN_GRID_4096 / 0.48), 1.15),
    1.0 - 0.52 * np.power(np.maximum(0.0, (1.0 - _LIN_GRID_4096) / 0.52), 1.15),
).astype(np.float32)

_CBRT_MAX_VAL = 2.5
_CBRT_LUT_SIZE = 32768
_CBRT_LUT = np.cbrt(np.linspace(0.0, _CBRT_MAX_VAL, _CBRT_LUT_SIZE + 1, dtype=np.float64)).astype(np.float32)


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bytes):
        text = value.decode("utf-8", errors="ignore")
    else:
        text = str(value)
    text = text.strip().strip("\x00").strip()
    text = re.sub(r"\s+", " ", text)
    if text.lower() in ("none", "n/a", "unknown", "0/0"):
        return ""
    return text


def _parse_ratio(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(float(val)) else None
    if hasattr(val, "numerator") and hasattr(val, "denominator"):
        den = float(val.denominator)
        return float(val.numerator) / den if den != 0 else None
    if hasattr(val, "num") and hasattr(val, "den"):
        den = float(val.den)
        return float(val.num) / den if den != 0 else None
    if isinstance(val, (tuple, list)) and len(val) == 2:
        try:
            den = float(val[1])
            return float(val[0]) / den if den != 0 else None
        except (TypeError, ValueError):
            return None
    text = _clean_text(val)
    if not text:
        return None
    if "/" in text:
        parts = text.split("/", 1)
        try:
            den = float(parts[1])
            return float(parts[0]) / den if den != 0 else None
        except ValueError:
            return None
    try:
        return float(text)
    except ValueError:
        return None


def _format_shutter(seconds: float | None) -> str:
    if seconds is None or seconds <= 0:
        return ""
    if seconds >= 0.4:
        if abs(seconds - round(seconds)) < 0.05:
            return f"{int(round(seconds))}s"
        return f"{seconds:.1f}s"
    recip = 1.0 / seconds
    standard_denominators = [
        2, 3, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30, 40, 50, 60, 80, 100,
        125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600,
        2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 32000,
    ]
    closest = min(standard_denominators, key=lambda d: abs(d - recip) / d)
    if abs(closest - recip) / max(recip, 1.0) < 0.08:
        return f"1/{closest}s"
    frac = Fraction(seconds).limit_denominator(16000)
    if frac.numerator == 1:
        return f"1/{frac.denominator}s"
    return f"1/{int(round(recip))}s"


def _format_aperture(f_num: float | None) -> str:
    if f_num is None or f_num <= 0:
        return ""
    if abs(f_num - round(f_num)) < 0.06:
        return f"f/{int(round(f_num))}.0" if f_num < 3 else f"f/{int(round(f_num))}"
    return f"f/{f_num:.1f}".rstrip("0").rstrip(".")


def _format_focal(mm: float | None) -> str:
    if mm is None or mm <= 0:
        return ""
    if abs(mm - round(mm)) < 0.12:
        return f"{int(round(mm))}mm"
    return f"{mm:.1f}mm"


def _normalize_brand_and_model(raw_make: str, raw_model: str) -> tuple[str, str, str]:
    combined = f"{raw_make} {raw_model}".strip()
    brand_key = "minimal"
    clean_make = raw_make
    for pattern, (b_key, b_label) in BRAND_MAP:
        if pattern.search(combined):
            brand_key = b_key
            clean_make = b_label
            break

    clean_model = raw_model
    if clean_make and clean_model:
        prefix_re = re.compile(rf"^(?:{re.escape(clean_make)}|{re.escape(raw_make)})\s*[-_]?\s*", re.I)
        stripped = prefix_re.sub("", clean_model).strip()
        if stripped:
            clean_model = stripped

    return brand_key, clean_make, clean_model


def _format_datetime(dt_raw: str) -> tuple[str, str]:
    text = _clean_text(dt_raw)
    if not text:
        return "", ""
    m = re.match(r"(\d{4})[:.\-/](\d{2})[:.\-/](\d{2})(?:\s+(\d{2}):(\d{2}))?", text)
    if not m:
        return text, ""
    yyyy, mm, dd, hh, minute = m.groups()
    display = f"{yyyy}.{mm}.{dd}" + (f" {hh}:{minute}" if hh and minute else "")
    stamp = f"'{yyyy[2:]} {mm} {dd}"
    return display, stamp


def _parse_gps_coord(values: Any, ref: str) -> str:
    if not values or not hasattr(values, "values") or len(values.values) < 3:
        return ""
    deg = _parse_ratio(values.values[0])
    minute = _parse_ratio(values.values[1])
    sec = _parse_ratio(values.values[2])
    if deg is None or minute is None or sec is None:
        return ""
    ref_clean = _clean_text(ref).upper()[:1]
    return f"{int(deg)}°{int(minute):02d}'{sec:04.1f}\"{ref_clean}"


def _scan_embedded_exif_slices(data: bytes) -> list[bytes]:
    """Locate embedded TIFF/EXIF headers inside RAF, CR3 (CMT1/CMT2), or HEIC containers."""
    head = data[: min(len(data), 4 * 1024 * 1024)]
    slices: list[bytes] = []

    # 1. Scan up to 4 Exif\x00\x00 markers (avoids thumbnail EXIF shadowing main IFD in RAF/DNG/multi-APP1)
    search_pos = 0
    found_exif = 0
    while found_exif < 4:
        idx = head.find(b"Exif\x00\x00", search_pos)
        if idx == -1 or idx + 14 >= len(head):
            break
        tiff_start = idx + 6
        if head[tiff_start : tiff_start + 2] in (b"II", b"MM"):
            slices.append(head[tiff_start : min(len(head), tiff_start + 262144)])
            found_exif += 1
        search_pos = idx + 6

    # 2. Canon CR3 ISO-BMFF CMT1 (IFD0) & CMT2 (ExifIFD) boxes
    for box_sig in (b"CMT1", b"CMT2"):
        b_idx = head.find(box_sig)
        if b_idx >= 4:
            box_len = int.from_bytes(head[b_idx - 4 : b_idx], "big")
            payload_start = b_idx + 4
            if 16 < box_len < 524288 and payload_start + 8 < len(head):
                slices.append(head[payload_start : min(len(head), payload_start + box_len - 8)])

    return slices


def extract_exif_metadata(data: bytes, filename: str) -> dict[str, Any]:
    """Multi-layer photographic EXIF extraction across exifread, Pillow IFDs, piexif & raw containers."""
    raw_make = ""
    raw_model = ""
    lens = ""
    artist = ""
    focal_mm: float | None = None
    focal_35mm: float | None = None
    f_number: float | None = None
    shutter_sec: float | None = None
    iso_val = ""
    dt_raw = ""
    gps_str = ""

    def _ingest_exifread_tags(tags: dict[str, Any]) -> None:
        nonlocal raw_make, raw_model, lens, artist, focal_mm, focal_35mm, f_number, shutter_sec, iso_val, dt_raw, gps_str
        if not tags:
            return
        raw_make = raw_make or _clean_text(tags.get("Image Make", ""))
        raw_model = raw_model or _clean_text(tags.get("Image Model", ""))
        artist = artist or _clean_text(tags.get("Image Artist", ""))
        lens = lens or _clean_text(
            tags.get("EXIF LensModel")
            or tags.get("MakerNote LensType")
            or ""
        )
        if focal_mm is None and "EXIF FocalLength" in tags and tags["EXIF FocalLength"].values:
            focal_mm = _parse_ratio(tags["EXIF FocalLength"].values[0])
        if focal_35mm is None and "EXIF FocalLengthIn35mmFilm" in tags and tags["EXIF FocalLengthIn35mmFilm"].values:
            focal_35mm = _parse_ratio(tags["EXIF FocalLengthIn35mmFilm"].values[0])
        if f_number is None and "EXIF FNumber" in tags and tags["EXIF FNumber"].values:
            f_number = _parse_ratio(tags["EXIF FNumber"].values[0])
        if f_number is None and "EXIF ApertureValue" in tags and tags["EXIF ApertureValue"].values:
            av = _parse_ratio(tags["EXIF ApertureValue"].values[0])
            if av is not None and 0 < av < 16:
                f_number = math.pow(2.0, av * 0.5)
        if shutter_sec is None and "EXIF ExposureTime" in tags and tags["EXIF ExposureTime"].values:
            shutter_sec = _parse_ratio(tags["EXIF ExposureTime"].values[0])
        if shutter_sec is None and "EXIF ShutterSpeedValue" in tags and tags["EXIF ShutterSpeedValue"].values:
            tv = _parse_ratio(tags["EXIF ShutterSpeedValue"].values[0])
            if tv is not None and -15 < tv < 20:
                shutter_sec = math.pow(2.0, -tv)
        if not iso_val:
            for iso_key in ("EXIF ISOSpeedRatings", "EXIF PhotographicSensitivity", "EXIF RecommendedExposureIndex"):
                if iso_key in tags:
                    digits = re.findall(r"\d+", _clean_text(tags[iso_key]))
                    if digits:
                        iso_val = f"ISO {digits[0]}"
                        break
        dt_raw = dt_raw or _clean_text(
            tags.get("EXIF DateTimeOriginal")
            or tags.get("EXIF DateTimeDigitized")
            or tags.get("Image DateTime")
            or ""
        )
        if not gps_str:
            lat = _parse_gps_coord(tags.get("GPS GPSLatitude"), _clean_text(tags.get("GPS GPSLatitudeRef", "N")))
            lon = _parse_gps_coord(tags.get("GPS GPSLongitude"), _clean_text(tags.get("GPS GPSLongitudeRef", "E")))
            if lat and lon:
                gps_str = f"{lat}  {lon}"

    # Layer 1: Primary exifread pass
    try:
        _ingest_exifread_tags(exifread.process_file(io.BytesIO(data), details=False))
    except Exception:
        pass

    # Layer 2: Always merge Pillow getexif() + Exif IFD (essential for PNG eXIf, WebP, modern JPEGs)
    try:
        with Image.open(io.BytesIO(data)) as pil_img:
            exif = pil_img.getexif()
            if exif:
                raw_make = raw_make or _clean_text(exif.get(0x010F, ""))
                raw_model = raw_model or _clean_text(exif.get(0x0110, ""))
                artist = artist or _clean_text(exif.get(0x013B, ""))
                dt_raw = dt_raw or _clean_text(exif.get(0x0132, ""))

                ifd = exif.get_ifd(0x8769)
                # Also merge top-level TIFF tag_v2 when shooting tags live directly in TIFF IFD0
                tag_v2 = getattr(pil_img, "tag_v2", None)
                for src_map in [ifd, tag_v2]:
                    if not src_map:
                        continue
                    lens = lens or _clean_text(src_map.get(0xA434, ""))
                    dt_raw = _clean_text(src_map.get(0x9003, "")) or _clean_text(src_map.get(0x9004, "")) or dt_raw
                    if focal_mm is None:
                        focal_mm = _parse_ratio(src_map.get(0x920A))
                    if focal_35mm is None:
                        focal_35mm = _parse_ratio(src_map.get(0xA405))
                    if f_number is None:
                        f_number = _parse_ratio(src_map.get(0x829D))
                    if f_number is None and src_map.get(0x9202) is not None:
                        av = _parse_ratio(src_map.get(0x9202))
                        if av is not None and 0 < av < 16:
                            f_number = math.pow(2.0, av * 0.5)
                    if shutter_sec is None:
                        shutter_sec = _parse_ratio(src_map.get(0x829A))
                    if shutter_sec is None and src_map.get(0x9201) is not None:
                        tv = _parse_ratio(src_map.get(0x9201))
                        if tv is not None and -15 < tv < 20:
                            shutter_sec = math.pow(2.0, -tv)
                    if not iso_val:
                        for tag_id in (0x8827, 0x8832, 0x8830):
                            if src_map.get(tag_id):
                                digits = re.findall(r"\d+", _clean_text(src_map.get(tag_id)))
                                if digits:
                                    iso_val = f"ISO {digits[0]}"
                                    break
    except Exception:
        pass

    # Layer 3: Binary container EXIF scanner for .CR3 / .RAF / HEIC embedded TIFF slices
    if not (raw_make and focal_mm and f_number):
        for tiff_slice in _scan_embedded_exif_slices(data):
            try:
                _ingest_exifread_tags(exifread.process_file(io.BytesIO(tiff_slice), details=False))
            except Exception:
                pass
            try:
                px = piexif.load(tiff_slice)
                z0 = px.get("0th", {})
                ex = px.get("Exif", {})
                raw_make = raw_make or _clean_text(z0.get(piexif.ImageIFD.Make))
                raw_model = raw_model or _clean_text(z0.get(piexif.ImageIFD.Model))
                artist = artist or _clean_text(z0.get(piexif.ImageIFD.Artist))
                lens = lens or _clean_text(ex.get(piexif.ExifIFD.LensModel))
                dt_raw = dt_raw or _clean_text(ex.get(piexif.ExifIFD.DateTimeOriginal)) or _clean_text(z0.get(piexif.ImageIFD.DateTime))
                if focal_mm is None:
                    focal_mm = _parse_ratio(ex.get(piexif.ExifIFD.FocalLength))
                if focal_35mm is None:
                    focal_35mm = _parse_ratio(ex.get(piexif.ExifIFD.FocalLengthIn35mmFilm))
                if f_number is None:
                    f_number = _parse_ratio(ex.get(piexif.ExifIFD.FNumber))
                if shutter_sec is None:
                    shutter_sec = _parse_ratio(ex.get(piexif.ExifIFD.ExposureTime))
                if not iso_val and ex.get(piexif.ExifIFD.ISOSpeedRatings):
                    iso_val = f"ISO {ex.get(piexif.ExifIFD.ISOSpeedRatings)}"
            except Exception:
                pass

    brand_key, clean_make, clean_model = _normalize_brand_and_model(raw_make, raw_model)
    effective_focal = focal_35mm if (focal_mm and focal_mm < 10.0 and focal_35mm) else (focal_mm or focal_35mm)
    display_dt, date_stamp = _format_datetime(dt_raw)

    focal_str = _format_focal(effective_focal)
    aperture_str = _format_aperture(f_number)
    shutter_str = _format_shutter(shutter_sec)
    camera_full = f"{clean_make} {clean_model}".strip()

    detected_fields: list[str] = []
    if camera_full:
        detected_fields.append("camera")
    if lens:
        detected_fields.append("lens")
    if focal_str:
        detected_fields.append("focalLength")
    if aperture_str:
        detected_fields.append("aperture")
    if shutter_str:
        detected_fields.append("shutterSpeed")
    if iso_val:
        detected_fields.append("iso")
    if display_dt:
        detected_fields.append("dateTime")
    if artist:
        detected_fields.append("artist")

    return {
        "filename": filename,
        "brandKey": brand_key,
        "make": clean_make,
        "model": clean_model,
        "cameraFull": camera_full,
        "lens": lens,
        "focalLength": focal_str,
        "aperture": aperture_str,
        "shutterSpeed": shutter_str,
        "iso": iso_val,
        "dateTime": display_dt,
        "dateStamp": date_stamp,
        "gps": gps_str,
        "artist": artist,
        "exifDetected": len(detected_fields) > 0,
        "detectedFields": detected_fields,
    }


def _srgb_float_to_linear(c: np.ndarray) -> np.ndarray:
    v = np.clip(c, np.float32(0.0), np.float32(1.0)).astype(np.float32, copy=False)
    return np.where(
        v <= np.float32(0.04045),
        v * np.float32(1.0 / 12.92),
        np.power((v + np.float32(0.055)) * np.float32(1.0 / 1.055), np.float32(2.4)),
    ).astype(np.float32, copy=False)


def _linear_to_srgb_uint8(linear_rgb: np.ndarray) -> np.ndarray:
    idx = np.clip(
        np.rint(np.clip(linear_rgb, np.float32(0.0), np.float32(1.0)) * np.float32(4096.0)),
        0,
        4096,
    ).astype(np.int32)
    return _LINEAR_TO_SRGB_U8_LUT[idx]


def _apply_raw_isp_colorimetric_base(lin_p3: np.ndarray) -> np.ndarray:
    """Transform flat scene-linear sensor data into vibrant camera-standard reference rendering.

    Processed in L3-cache-resident row tiles (128 rows) with fused float32 OKLab/P3 matrices and
    high-density 1D cube-root & S-curve LUTs so multi-megapixel buffers never thrash main RAM bandwidth.
    """
    p3_f32 = np.asarray(lin_p3, dtype=np.float32)
    h, w = p3_f32.shape[:2]
    out_p3 = np.empty((h, w, 3), dtype=np.float32)
    cbrt_scale = np.float32(_CBRT_LUT_SIZE / _CBRT_MAX_VAL)
    cbrt_ceil = np.float32(_CBRT_MAX_VAL)

    for y0 in range(0, h, 128):
        chunk = p3_f32[y0 : y0 + 128]
        lms = chunk @ _P3_TO_LMS_T
        np.clip(lms, np.float32(0.0), cbrt_ceil, out=lms)
        lms_cbrt = _CBRT_LUT[(lms * cbrt_scale).astype(np.int32)]
        lab = lms_cbrt @ _CBRT_LMS_TO_OKLAB_T

        L = lab[..., 0]
        a = lab[..., 1]
        b = lab[..., 2]

        L_excess = np.maximum(np.float32(0.0), L - np.float32(1.0))
        s_idx = np.clip((L * np.float32(4096.0)).astype(np.int32), 0, 4096)
        L_out = _ISP_SCURVE_LUT[s_idx] + L_excess * np.float32(0.85)

        chroma = np.sqrt(a * a + b * b)
        vibrance_env = np.float32(1.38) - np.float32(0.24) * np.clip(
            chroma * np.float32(1.0 / 0.18), np.float32(0.0), np.float32(1.0)
        )
        shadow_noise_guard = np.clip(
            L_out * np.float32(1.0 / 0.07), np.float32(0.25), np.float32(1.0)
        )
        chroma_gain = np.float32(1.0) + (vibrance_env - np.float32(1.0)) * shadow_noise_guard

        lab[..., 0] = L_out
        lab[..., 1] = a * chroma_gain
        lab[..., 2] = b * chroma_gain

        lms_out = lab @ _OKLAB_TO_CBRT_LMS_T
        np.maximum(lms_out, np.float32(0.0), out=lms_out)
        lms_out *= lms_out * lms_out
        p3_tile = lms_out @ _LMS_TO_P3_T
        np.maximum(p3_tile, np.float32(0.0), out=out_p3[y0 : y0 + 128])

    return out_p3


def _decode_raw_linear_p3(
    data: bytes,
    max_edge: int | None = None,
) -> tuple[np.ndarray, int, tuple[int, int]]:
    """Decode camera RAW buffer via LibRaw into vibrant 16-bit Display-P3 float32."""
    if not HAS_RAWPY:
        raise RuntimeError("当前环境未安装 rawpy，无法解码相机原生 RAW 文件。")

    with rawpy.imread(io.BytesIO(data)) as raw:
        try:
            # Note: Avoid HighlightMode.Blend which desaturates upper-midtone channels on many CMOS sensors!
            linear16 = raw.postprocess(
                use_camera_wb=True,
                no_auto_bright=True,
                output_bps=16,
                output_color=rawpy.ColorSpace.P3D65,
                gamma=(1, 1),
                highlight_mode=rawpy.HighlightMode.Clip,
            )
            orig_h, orig_w = int(linear16.shape[0]), int(linear16.shape[1])
            # Fast anti-aliased 2x2 integer box-binning while still in uint16 when full sensor >= 2x max_edge
            while max_edge and max(linear16.shape[1], linear16.shape[0]) >= max_edge * 2:
                eh = (linear16.shape[0] // 2) * 2
                ew = (linear16.shape[1] // 2) * 2
                if eh < 64 or ew < 64:
                    break
                linear16 = (
                    (
                        linear16[0:eh:2, 0:ew:2].astype(np.uint32)
                        + linear16[1:eh:2, 0:ew:2]
                        + linear16[0:eh:2, 1:ew:2]
                        + linear16[1:eh:2, 1:ew:2]
                    )
                    >> 2
                ).astype(np.uint16)
            lin_p3 = linear16.astype(np.float32) * np.float32(1.0 / 65535.0)
            if max_edge and max(lin_p3.shape[1], lin_p3.shape[0]) > max_edge:
                lin_p3 = _resize_float_rgb(lin_p3, max_edge)

            step = max(1, max(lin_p3.shape[0], lin_p3.shape[1]) // 640)
            sub = lin_p3[::step, ::step]
            luma_sub = (
                np.float32(0.22897) * sub[..., 0]
                + np.float32(0.69174) * sub[..., 1]
                + np.float32(0.07929) * sub[..., 2]
            )

            # Subtract optical flare / sensor black pedestal so RAW shadows have crisp black density
            black_pedestal = float(np.percentile(luma_sub, 0.35)) * 0.86
            if 0.0002 < black_pedestal < 0.08:
                ped_f = np.float32(black_pedestal)
                inv_ped = np.float32(1.0 / (1.0 - black_pedestal))
                lin_p3 = np.maximum(np.float32(0.0), (lin_p3 - ped_f) * inv_ped)
                luma_sub = np.maximum(np.float32(0.0), (luma_sub - ped_f) * inv_ped)

            # Matrix metering: single-pass percentiles anchoring midtones without letting speculars underexpose
            p50, p85, p992 = [float(v) for v in np.percentile(luma_sub, [50.0, 85.0, 99.2])]
            gain_mid = 0.185 / max(p50, 1e-4)
            gain_upper = 0.56 / max(p85, 1e-4)
            gain_hi_guard = 1.25 / max(p992, 1e-4)
            gain = float(
                np.clip(
                    min(max(gain_mid * 0.65 + gain_upper * 0.35, gain_hi_guard * 0.85), gain_hi_guard * 1.45),
                    0.35,
                    10.0,
                )
            )

            lin_exposed = np.clip(lin_p3 * np.float32(gain), np.float32(0.0), np.float32(2.2))
            lin_developed = _apply_raw_isp_colorimetric_base(lin_exposed)
            log_event(
                raw_logger,
                logging.INFO,
                "raw_16bit_p3",
                f"LibRaw 16-bit P3D65 developed ({orig_w}x{orig_h} -> {lin_developed.shape[1]}x{lin_developed.shape[0]})",
                context={"pedestal": round(black_pedestal, 5), "exposureGain": round(gain, 3)},
            )
            return np.clip(lin_developed, np.float32(0.0), np.float32(2.2)), 16, (orig_w, orig_h)
        except Exception as exc:
            log_event(
                raw_logger,
                logging.WARNING,
                "raw_fallback_8bit",
                f"16-bit P3D65 path fell back to 8-bit sRGB postprocess: {exc}",
            )
            rgb8 = raw.postprocess(
                use_camera_wb=True,
                output_bps=8,
                output_color=rawpy.ColorSpace.sRGB,
            )
            orig_h, orig_w = int(rgb8.shape[0]), int(rgb8.shape[1])
            if max_edge and max(orig_w, orig_h) > max_edge:
                scale = max_edge / float(max(orig_w, orig_h))
                nw = max(1, int(round(orig_w * scale)))
                nh = max(1, int(round(orig_h * scale)))
                rgb8 = np.asarray(Image.fromarray(rgb8).resize((nw, nh), Image.Resampling.BILINEAR), dtype=np.uint8)
            lin_srgb = _SRGB_U8_TO_LINEAR_LUT[rgb8]
            lin_p3 = np.maximum(np.float32(0.0), lin_srgb @ SRGB_TO_P3_MAT.T)
            return np.clip(lin_p3, np.float32(0.0), np.float32(1.0)), 8, (orig_w, orig_h)


def _resize_float_rgb(arr: np.ndarray, max_edge: int) -> np.ndarray:
    cur = np.asarray(arr, dtype=np.float32)
    # Anti-aliased 2x2 box decimation first when source is >= 2x target max_edge
    while max(cur.shape[0], cur.shape[1]) >= max_edge * 2:
        eh = (cur.shape[0] // 2) * 2
        ew = (cur.shape[1] // 2) * 2
        if eh < 64 or ew < 64:
            break
        cur = (
            cur[0:eh:2, 0:ew:2]
            + cur[1:eh:2, 0:ew:2]
            + cur[0:eh:2, 1:ew:2]
            + cur[1:eh:2, 1:ew:2]
        ) * np.float32(0.25)
    h, w = cur.shape[:2]
    if max(h, w) <= max_edge:
        return cur
    scale = max_edge / float(max(w, h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    # Contiguous per-channel resize in float32 via Pillow mode='F' preserving >1.0 HDR float headroom
    chans = [
        np.asarray(
            Image.fromarray(np.ascontiguousarray(cur[..., c]), mode="F").resize(
                (nw, nh), Image.Resampling.BILINEAR
            ),
            dtype=np.float32,
        )
        for c in range(3)
    ]
    return np.stack(chans, axis=-1)


def decode_image_linear_p3(
    data: bytes,
    filename: str,
    max_edge: int | None = None,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Decode any RAW or standard image into BOTH Linear P3-D65 float32 AND sRGB uint8 preview."""
    ext = os.path.splitext(filename.lower())[1]
    exif_meta = extract_exif_metadata(data, filename)
    is_raw = ext in RAW_EXTENSIONS
    bit_depth = 8

    lin_p3: np.ndarray
    orig_w: int
    orig_h: int
    if is_raw:
        lin_p3, bit_depth, (orig_w, orig_h) = _decode_raw_linear_p3(data, max_edge=max_edge)
    else:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img = ImageOps.exif_transpose(img)
                orig_w, orig_h = img.size
                icc = img.info.get("icc_profile")
                is_p3_tagged = bool(icc and b"Display P3" in icc)

                if img.mode in ("I;16", "I;16L", "I;16B", "I"):
                    bit_depth = 16
                    arr = np.asarray(img, dtype=np.float32)
                    max_val = np.float32(65535.0 if arr.max() > 255 else 255.0)
                    norm = np.clip(arr / max_val, np.float32(0.0), np.float32(1.0))
                    lin_gray = _srgb_float_to_linear(norm)
                    lin_p3 = np.stack([lin_gray, lin_gray, lin_gray], axis=-1)
                else:
                    # Convert embedded non-sRGB ICC (if not Display P3) safely or handle Display P3 natively
                    if icc and not is_p3_tagged:
                        try:
                            src_prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
                            dst_prof = ImageCms.createProfile("sRGB")
                            img = ImageCms.profileToProfile(img.convert("RGB"), src_prof, dst_prof, outputMode="RGB")
                        except Exception:
                            img = img.convert("RGB")
                    else:
                        img = img.convert("RGB")

                    if max_edge and max(orig_w, orig_h) > max_edge:
                        scale = max_edge / float(max(orig_w, orig_h))
                        nw = max(1, int(round(orig_w * scale)))
                        nh = max(1, int(round(orig_h * scale)))
                        img = img.resize((nw, nh), Image.Resampling.BILINEAR)

                    arr_u8 = np.asarray(img, dtype=np.uint8)
                    lin = _SRGB_U8_TO_LINEAR_LUT[arr_u8]
                    if is_p3_tagged:
                        lin_p3 = lin
                    else:
                        lin_p3 = np.maximum(np.float32(0.0), lin @ SRGB_TO_P3_MAT.T)
        except Exception:
            if HAS_RAWPY:
                lin_p3, bit_depth, (orig_w, orig_h) = _decode_raw_linear_p3(data, max_edge=max_edge)
                is_raw = True
            else:
                raise ValueError(f"不支持或已损坏的图像文件: {filename}")

    if max_edge and max(lin_p3.shape[1], lin_p3.shape[0]) > max_edge:
        lin_p3 = _resize_float_rgb(lin_p3, max_edge)

    # Convert Linear P3 -> Linear sRGB with soft shoulder for 8-bit preview & OKLab photometry
    lin_srgb = np.maximum(np.float32(0.0), lin_p3 @ P3_TO_SRGB_MAT.T)
    knee = np.float32(0.82)
    one_minus_knee = np.float32(0.18)
    over = np.maximum(lin_srgb - knee, np.float32(0.0))
    lin_srgb_rolled = np.where(
        lin_srgb > knee,
        knee + one_minus_knee * (over / (over + one_minus_knee)),
        lin_srgb,
    )
    rgb_uint8 = _linear_to_srgb_uint8(lin_srgb_rolled)

    exif_meta.update(
        {
            "isRaw": is_raw,
            "bitDepth": bit_depth,
            "workingGamut": "Linear Display-P3 (16F)",
            "originalWidth": int(orig_w),
            "originalHeight": int(orig_h),
            "width": int(lin_p3.shape[1]),
            "height": int(lin_p3.shape[0]),
            "megapixels": round((orig_w * orig_h) / 1_000_000.0, 1),
            "format": ext.lstrip(".").upper() or "IMG",
        }
    )
    return lin_p3, rgb_uint8, exif_meta


def decode_image_bytes(
    data: bytes,
    filename: str,
    max_edge: int | None = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Compatibility wrapper returning sRGB uint8 preview and normalized metadata."""
    _, rgb_uint8, meta = decode_image_linear_p3(data, filename, max_edge=max_edge)
    return rgb_uint8, meta
