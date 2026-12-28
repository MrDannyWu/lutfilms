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
    (re.compile(r"olympus|om\s*digital|om\s*system", re.I), ("olympus", "Olympus")),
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
    (re.compile(r"olympus|om\s*digital", re.I), ("minimal", "OM System")),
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
    v = np.clip(c, 0.0, 1.0)
    return np.where(v <= 0.04045, v / 12.92, np.power((v + 0.055) / 1.055, 2.4))


def _linear_to_srgb_uint8(linear_rgb: np.ndarray) -> np.ndarray:
    c = np.clip(linear_rgb, 0.0, 1.0)
    srgb = np.where(
        c <= 0.0031308,
        c * 12.92,
        1.055 * np.power(np.maximum(c, 1e-8), 1.0 / 2.4) - 0.055,
    )
    return np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.uint8)


def _apply_raw_isp_colorimetric_base(lin_p3: np.ndarray) -> np.ndarray:
    """Transform flat scene-linear sensor data into vibrant camera-standard reference rendering.

    Camera JPEGs bake in black-pedestal subtraction, an ISP perceptual S-curve, and ~1.34x chroma purity
    compensation (Hunt effect). Without this IDT, linear RAW looks washed-out and pale under film LUTs.
    """
    # 1. Convert Linear P3 -> Linear sRGB -> Perceptual OKLab
    lin_srgb = lin_p3 @ P3_TO_SRGB_MAT.T
    l_lms = np.maximum(0.0, 0.4122214708 * lin_srgb[..., 0] + 0.5363325363 * lin_srgb[..., 1] + 0.0514459929 * lin_srgb[..., 2])
    m_lms = np.maximum(0.0, 0.2119034982 * lin_srgb[..., 0] + 0.6806995451 * lin_srgb[..., 1] + 0.1073969566 * lin_srgb[..., 2])
    s_lms = np.maximum(0.0, 0.0883024619 * lin_srgb[..., 0] + 0.2817188376 * lin_srgb[..., 1] + 0.6299787005 * lin_srgb[..., 2])

    l_ = np.cbrt(l_lms)
    m_ = np.cbrt(m_lms)
    s_ = np.cbrt(s_lms)

    L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_

    # 2. Gentle Camera-Standard sensitometric midtone contrast S-curve on [0..1] portion while keeping >1.0 headroom
    L_clamped = np.clip(L, 0.0, 1.0)
    L_excess = np.maximum(0.0, L - 1.0)
    centered = L_clamped - 0.48
    L_curved = np.where(
        L_clamped <= 0.48,
        0.48 * np.power(np.maximum(0.0, L_clamped / 0.48), 1.15),
        1.0 - 0.52 * np.power(np.maximum(0.0, (1.0 - L_clamped) / 0.52), 1.15),
    )
    L_out = L_curved + L_excess * 0.85

    # 3. Colorimetric Purity Boost (1.36x base chroma + adaptive vibrance for low-to-mid saturation colors)
    chroma = np.hypot(a, b)
    vibrance_env = 1.38 - 0.24 * np.clip(chroma / 0.18, 0.0, 1.0)
    shadow_noise_guard = np.clip(L_out / 0.07, 0.25, 1.0)
    chroma_gain = 1.0 + (vibrance_env - 1.0) * shadow_noise_guard
    a_out = a * chroma_gain
    b_out = b * chroma_gain

    # Convert back OKLab -> Linear sRGB -> Linear P3
    lo_ = L_out + 0.3963377774 * a_out + 0.2158037573 * b_out
    mo_ = L_out - 0.1055613458 * a_out - 0.0638541728 * b_out
    so_ = L_out - 0.0894841775 * a_out - 1.2914855480 * b_out

    l_lin = np.maximum(0.0, lo_ * lo_ * lo_)
    m_lin = np.maximum(0.0, mo_ * mo_ * mo_)
    s_lin = np.maximum(0.0, so_ * so_ * so_)

    r_srgb = +4.0767416621 * l_lin - 3.3077115913 * m_lin + 0.2309699292 * s_lin
    g_srgb = -1.2684380046 * l_lin + 2.6097574011 * m_lin - 0.3413193965 * s_lin
    b_srgb = -0.0041960863 * l_lin - 0.7034186147 * m_lin + 1.7076147010 * s_lin

    out_srgb = np.stack([r_srgb, g_srgb, b_srgb], axis=-1)
    out_p3 = np.maximum(0.0, out_srgb @ SRGB_TO_P3_MAT.T)
    return out_p3.astype(np.float32)


def _decode_raw_linear_p3(data: bytes) -> tuple[np.ndarray, int]:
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
            lin_p3 = linear16.astype(np.float32) / 65535.0
            luma = 0.22897 * lin_p3[..., 0] + 0.69174 * lin_p3[..., 1] + 0.07929 * lin_p3[..., 2]

            # Subtract optical flare / sensor black pedestal so RAW shadows have crisp black density
            black_pedestal = float(np.percentile(luma, 0.35)) * 0.86
            if 0.0002 < black_pedestal < 0.08:
                lin_p3 = np.maximum(0.0, (lin_p3 - black_pedestal) / (1.0 - black_pedestal))
                luma = 0.22897 * lin_p3[..., 0] + 0.69174 * lin_p3[..., 1] + 0.07929 * lin_p3[..., 2]

            # Matrix metering: anchor midtones (P50 / P75) to lively camera exposure without letting tiny speculars underexpose
            p50 = float(np.percentile(luma, 50.0))
            p85 = float(np.percentile(luma, 85.0))
            p992 = float(np.percentile(luma, 99.2))
            gain_mid = 0.185 / max(p50, 1e-4)
            gain_upper = 0.56 / max(p85, 1e-4)
            gain_hi_guard = 1.25 / max(p992, 1e-4)
            gain = float(np.clip(min(max(gain_mid * 0.65 + gain_upper * 0.35, gain_hi_guard * 0.85), gain_hi_guard * 1.45), 0.35, 10.0))

            lin_exposed = np.clip(lin_p3 * gain, 0.0, 2.2)
            lin_developed = _apply_raw_isp_colorimetric_base(lin_exposed)
            log_event(
                raw_logger,
                logging.INFO,
                "raw_16bit_p3",
                f"LibRaw 16-bit P3D65 developed ({lin_p3.shape[1]}x{lin_p3.shape[0]})",
                context={"pedestal": round(black_pedestal, 5), "exposureGain": round(gain, 3)},
            )
            return np.clip(lin_developed, 0.0, 2.2).astype(np.float32), 16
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
            lin_srgb = _srgb_float_to_linear(rgb8.astype(np.float32) / 255.0)
            lin_p3 = np.maximum(0.0, lin_srgb @ SRGB_TO_P3_MAT.T)
            return np.clip(lin_p3, 0.0, 1.0).astype(np.float32), 8


def _resize_float_rgb(arr: np.ndarray, max_edge: int) -> np.ndarray:
    h, w = arr.shape[:2]
    if max(h, w) <= max_edge:
        return arr
    scale = max_edge / float(max(w, h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    # Resize per-channel in float32 via Pillow mode='F' to preserve >1.0 HDR float headroom!
    chans = [
        np.asarray(
            Image.fromarray(arr[..., c], mode="F").resize((nw, nh), Image.Resampling.BILINEAR),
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
    if is_raw:
        lin_p3, bit_depth = _decode_raw_linear_p3(data)
    else:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img = ImageOps.exif_transpose(img)
                icc = img.info.get("icc_profile")
                is_p3_tagged = bool(icc and b"Display P3" in icc)

                if img.mode in ("I;16", "I;16L", "I;16B", "I"):
                    bit_depth = 16
                    arr = np.asarray(img, dtype=np.float32)
                    max_val = 65535.0 if arr.max() > 255 else 255.0
                    norm = np.clip(arr / max_val, 0.0, 1.0)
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

                    arr_f = np.asarray(img, dtype=np.float32) / 255.0
                    lin = _srgb_float_to_linear(arr_f)
                    if is_p3_tagged:
                        lin_p3 = lin
                    else:
                        lin_p3 = np.maximum(0.0, lin @ SRGB_TO_P3_MAT.T)
        except Exception:
            if HAS_RAWPY:
                lin_p3, bit_depth = _decode_raw_linear_p3(data)
                is_raw = True
            else:
                raise ValueError(f"不支持或已损坏的图像文件: {filename}")

    orig_h, orig_w = lin_p3.shape[:2]
    if max_edge and max(orig_w, orig_h) > max_edge:
        lin_p3 = _resize_float_rgb(lin_p3, max_edge)

    # Convert Linear P3 -> Linear sRGB with soft shoulder for 8-bit preview & OKLab photometry
    lin_srgb = np.maximum(0.0, lin_p3 @ P3_TO_SRGB_MAT.T)
    knee = 0.82
    over = np.maximum(lin_srgb - knee, 0.0)
    lin_srgb_rolled = np.where(
        lin_srgb > knee,
        knee + (1.0 - knee) * (over / (over + (1.0 - knee))),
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
