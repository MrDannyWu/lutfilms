"""Master export encoder embedding full EXIF IFDs and sRGB / Display P3 ICC profiles."""

from __future__ import annotations

import datetime
import io
import re
import struct
import zlib
from fractions import Fraction
from typing import Any

import piexif
from PIL import Image, ImageCms, TiffImagePlugin

from .version import APP_VERSION


def _s15Fixed16(val: float) -> bytes:
    return struct.pack(">i", int(round(val * 65536.0)))


def _xyz_tag(x: float, y: float, z: float) -> bytes:
    return b"XYZ \x00\x00\x00\x00" + _s15Fixed16(x) + _s15Fixed16(y) + _s15Fixed16(z)


def _text_desc_tag(desc: str) -> bytes:
    ascii_bytes = desc.encode("ascii", errors="replace") + b"\x00"
    # ICC v2 'desc' type
    payload = (
        b"desc\x00\x00\x00\x00"
        + struct.pack(">I", len(ascii_bytes))
        + ascii_bytes
        + struct.pack(">II", 0, 0)
        + b"\x00" * 70
    )
    return payload


def _curv_srgb_parametric_v2() -> bytes:
    # 1024-entry sRGB transfer curve for universal ICC v2 compatibility (Photoshop, Lightroom, browsers)
    n = 1024
    entries = []
    for i in range(n):
        x = i / float(n - 1)
        lin = x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
        entries.append(int(round(max(0.0, min(1.0, lin)) * 65535.0)))
    return b"curv\x00\x00\x00\x00" + struct.pack(">I", n) + struct.pack(f">{n}H", *entries)


def build_display_p3_icc_bytes() -> bytes:
    """Construct a standards-compliant ICC v2.4 Display P3 (D65, sRGB TRC, Bradford PCS D50) profile."""
    # Bradford-adapted PCS D50 colorants for Display P3 primaries:
    # R=(0.680, 0.320), G=(0.265, 0.690), B=(0.150, 0.060), White=D65 -> D50
    tags: list[tuple[bytes, bytes]] = [
        (b"desc", _text_desc_tag("Display P3")),
        (b"cprt", b"text\x00\x00\x00\x00Copyright LutFilms Optical Bench\x00"),
        (b"wtpt", _xyz_tag(0.95045, 1.00000, 1.08905)),
        (b"rXYZ", _xyz_tag(0.51512, 0.24120, -0.00105)),
        (b"gXYZ", _xyz_tag(0.29198, 0.69225, 0.04189)),
        (b"bXYZ", _xyz_tag(0.15710, 0.06657, 0.78407)),
    ]
    trc = _curv_srgb_parametric_v2()
    # Share identical TRC curve offset for rTRC, gTRC, bTRC
    tag_count = len(tags) + 3
    header_size = 128
    table_size = 4 + tag_count * 12
    offset = header_size + table_size

    dir_entries: list[bytes] = []
    data_chunks: list[bytes] = []

    for sig, payload in tags:
        padded = payload + b"\x00" * ((4 - len(payload) % 4) % 4)
        dir_entries.append(struct.pack(">4sII", sig, offset, len(payload)))
        data_chunks.append(padded)
        offset += len(padded)

    trc_padded = trc + b"\x00" * ((4 - len(trc) % 4) % 4)
    for sig in (b"rTRC", b"gTRC", b"bTRC"):
        dir_entries.append(struct.pack(">4sII", sig, offset, len(trc)))
    data_chunks.append(trc_padded)
    offset += len(trc_padded)

    total_size = offset
    header = bytearray(128)
    struct.pack_into(">I", header, 0, total_size)
    header[4:8] = b"appl"
    struct.pack_into(">I", header, 8, 0x02400000)  # ICC v2.4.0
    header[12:16] = b"mntr"
    header[16:20] = b"RGB "
    header[20:24] = b"XYZ "
    struct.pack_into(">6H", header, 24, 2026, 12, 1, 0, 0, 0)
    header[36:40] = b"acsp"
    header[40:44] = b"APPL"
    # PCS Illuminant D50
    header[68:80] = _s15Fixed16(0.9642) + _s15Fixed16(1.0000) + _s15Fixed16(0.8249)

    return bytes(header) + struct.pack(">I", tag_count) + b"".join(dir_entries) + b"".join(data_chunks)


def get_icc_profile_bytes(color_space: str) -> bytes:
    if color_space.lower() in ("display-p3", "p3"):
        return build_display_p3_icc_bytes()
    srgb = ImageCms.createProfile("sRGB")
    return ImageCms.ImageCmsProfile(srgb).tobytes()


def _parse_focal_rational(text: str) -> tuple[int, int] | None:
    m = re.search(r"(\d+(?:\.\d+)?)", text or "")
    if not m:
        return None
    val = float(m.group(1))
    if val <= 0:
        return None
    return (int(round(val * 10)), 10)


def _parse_aperture_rational(text: str) -> tuple[int, int] | None:
    m = re.search(r"(\d+(?:\.\d+)?)", text or "")
    if not m:
        return None
    val = float(m.group(1))
    if val <= 0:
        return None
    return (int(round(val * 100)), 100)


def _parse_shutter_rational(text: str) -> tuple[int, int] | None:
    s = (text or "").strip().lower().rstrip("s").strip()
    if not s:
        return None
    if "/" in s:
        parts = s.split("/", 1)
        try:
            num = int(round(float(parts[0])))
            den = int(round(float(parts[1])))
            if num > 0 and den > 0:
                return (num, den)
        except ValueError:
            return None
    try:
        sec = float(s)
        if sec <= 0:
            return None
        frac = Fraction(sec).limit_denominator(32000)
        return (frac.numerator, frac.denominator)
    except ValueError:
        return None


def _parse_iso_int(text: str) -> int | None:
    m = re.search(r"(\d+)", text or "")
    if not m:
        return None
    val = int(m.group(1))
    return max(1, min(65535, val))


def _normalize_exif_datetime(text: str) -> str:
    m = re.match(r"(\d{4})[.\-/](\d{2})[.\-/](\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?", (text or "").strip())
    if m:
        yyyy, mm, dd, hh, mi, ss = m.groups()
        return f"{yyyy}:{mm}:{dd} {hh or '12'}:{mi or '00'}:{ss or '00'}"
    return datetime.datetime.now().strftime("%Y:%m:%d %H:%M:%S")


def build_exif_bytes(meta: dict[str, Any], color_space: str = "srgb") -> bytes:
    """Build standard binary EXIF payload from user/original photographic metadata."""
    make = str(meta.get("make") or "").strip()
    camera_text = str(meta.get("cameraText") or meta.get("model") or "").strip()
    if not make and camera_text:
        parts = camera_text.split(" ", 1)
        make = parts[0]
        model = camera_text
    else:
        model = camera_text or make

    lens = str(meta.get("lensText") or meta.get("lens") or "").strip()
    photographer = str(meta.get("photographer") or "").strip()
    caption = str(meta.get("captionText") or "").strip()
    dt_exif = _normalize_exif_datetime(str(meta.get("dateText") or meta.get("dateTime") or ""))

    zeroth_ifd: dict[int, Any] = {
        piexif.ImageIFD.Software: f"LutFilms Optical Bench {APP_VERSION}".encode("utf-8"),
        piexif.ImageIFD.DateTime: dt_exif.encode("ascii"),
    }
    if make:
        zeroth_ifd[piexif.ImageIFD.Make] = make.encode("utf-8")
    if model:
        zeroth_ifd[piexif.ImageIFD.Model] = model.encode("utf-8")
    if photographer:
        zeroth_ifd[piexif.ImageIFD.Artist] = photographer.encode("utf-8")
        zeroth_ifd[piexif.ImageIFD.Copyright] = f"Copyright (c) {photographer}".encode("utf-8")
    if caption:
        zeroth_ifd[piexif.ImageIFD.ImageDescription] = caption.encode("utf-8")

    exif_ifd: dict[int, Any] = {
        piexif.ExifIFD.DateTimeOriginal: dt_exif.encode("ascii"),
        piexif.ExifIFD.DateTimeDigitized: dt_exif.encode("ascii"),
        piexif.ExifIFD.ColorSpace: 65535 if color_space.lower() in ("display-p3", "p3") else 1,
    }
    if lens:
        exif_ifd[piexif.ExifIFD.LensModel] = lens.encode("utf-8")

    focal_rat = _parse_focal_rational(str(meta.get("focalText") or meta.get("focalLength") or ""))
    if focal_rat:
        exif_ifd[piexif.ExifIFD.FocalLength] = focal_rat
        exif_ifd[piexif.ExifIFD.FocalLengthIn35mmFilm] = int(round(focal_rat[0] / focal_rat[1]))

    ap_rat = _parse_aperture_rational(str(meta.get("apertureText") or meta.get("aperture") or ""))
    if ap_rat:
        exif_ifd[piexif.ExifIFD.FNumber] = ap_rat

    sh_rat = _parse_shutter_rational(str(meta.get("shutterText") or meta.get("shutterSpeed") or ""))
    if sh_rat:
        exif_ifd[piexif.ExifIFD.ExposureTime] = sh_rat

    iso_int = _parse_iso_int(str(meta.get("isoText") or meta.get("iso") or ""))
    if iso_int:
        exif_ifd[piexif.ExifIFD.ISOSpeedRatings] = iso_int

    exif_dict = {"0th": zeroth_ifd, "Exif": exif_ifd, "GPS": {}, "1st": {}}
    return piexif.dump(exif_dict)


def encode_master_image(
    png_bytes: bytes,
    fmt: str,
    color_space: str,
    meta: dict[str, Any],
    quality: int = 96,
) -> tuple[bytes, str, str]:
    """Encode rendered PNG buffer into JPEG (4:4:4), PNG, or archival TIFF with EXIF & ICC."""
    icc_bytes = get_icc_profile_bytes(color_space)
    exif_bytes = build_exif_bytes(meta, color_space=color_space)

    with Image.open(io.BytesIO(png_bytes)) as src:
        rgb = src.convert("RGB")
        out = io.BytesIO()
        fmt_clean = fmt.lower().strip(".")

        if fmt_clean in ("jpg", "jpeg"):
            # subsampling=0 preserves 4:4:4 full chroma resolution so Leica red logos & fine text never blur
            rgb.save(
                out,
                format="JPEG",
                quality=max(70, min(100, quality)),
                subsampling=0,
                optimize=True,
                exif=exif_bytes,
                icc_profile=icc_bytes,
            )
            return out.getvalue(), "image/jpeg", "jpg"

        if fmt_clean in ("tif", "tiff"):
            ifd = TiffImagePlugin.ImageFileDirectory_v2()
            make = str(meta.get("make") or "").strip()
            camera_text = str(meta.get("cameraText") or meta.get("model") or "").strip()
            if not make and camera_text:
                make = camera_text.split(" ", 1)[0]
            if make:
                ifd[271] = make
            if camera_text:
                ifd[272] = camera_text
            ifd[305] = f"LutFilms Optical Bench {APP_VERSION}"
            ifd[306] = _normalize_exif_datetime(str(meta.get("dateText") or meta.get("dateTime") or ""))
            photographer = str(meta.get("photographer") or "").strip()
            if photographer:
                ifd[315] = photographer
            caption = str(meta.get("captionText") or "").strip()
            if caption:
                ifd[270] = caption
            lens = str(meta.get("lensText") or meta.get("lens") or "").strip()
            if lens:
                ifd[42036] = lens
                ifd.tagtype[42036] = 2  # ASCII
            focal_rat = _parse_focal_rational(str(meta.get("focalText") or meta.get("focalLength") or ""))
            if focal_rat:
                ifd[37386] = TiffImagePlugin.IFDRational(focal_rat[0], focal_rat[1])
                ifd.tagtype[37386] = 5  # RATIONAL
            ap_rat = _parse_aperture_rational(str(meta.get("apertureText") or meta.get("aperture") or ""))
            if ap_rat:
                ifd[33437] = TiffImagePlugin.IFDRational(ap_rat[0], ap_rat[1])
                ifd.tagtype[33437] = 5  # RATIONAL
            sh_rat = _parse_shutter_rational(str(meta.get("shutterText") or meta.get("shutterSpeed") or ""))
            if sh_rat:
                ifd[33434] = TiffImagePlugin.IFDRational(sh_rat[0], sh_rat[1])
                ifd.tagtype[33434] = 5  # RATIONAL
            iso_int = _parse_iso_int(str(meta.get("isoText") or meta.get("iso") or ""))
            if iso_int:
                ifd[34855] = iso_int
                ifd.tagtype[34855] = 3  # SHORT

            rgb.save(
                out,
                format="TIFF",
                tiffinfo=ifd,
                icc_profile=icc_bytes,
            )
            return out.getvalue(), "image/tiff", "tiff"

        # Lossless PNG with embedded eXIf + iCCP chunks
        rgb.save(
            out,
            format="PNG",
            compress_level=4,
            exif=exif_bytes,
            icc_profile=icc_bytes,
        )
        return out.getvalue(), "image/png", "png"


def encode_zine_pdf(
    page_blobs: list[bytes],
    title: str = "LUTFILMS Optical Monograph",
    author: str = "",
) -> bytes:
    """Compile rendered monograph spreads into a 300-DPI multi-page archival Zine PDF."""
    if not page_blobs:
        raise ValueError("至少需要一页画册图像以合成 PDF。")

    pil_pages: list[Image.Image] = []
    try:
        for raw in page_blobs:
            with Image.open(io.BytesIO(raw)) as im:
                pil_pages.append(im.convert("RGB"))

        out = io.BytesIO()
        first, rest = pil_pages[0], pil_pages[1:]
        first.save(
            out,
            format="PDF",
            save_all=True,
            append_images=rest,
            resolution=300.0,
            quality=94,
            title=title or "LUTFILMS Monograph",
            author=author or "LUTFILMS Optical Bench",
            creator=f"LutFilms Optical Bench {APP_VERSION}",
        )
        return out.getvalue()
    finally:
        for im in pil_pages:
            im.close()
