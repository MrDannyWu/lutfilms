"""Calibrated Optical ColorChecker & Natural Chromatic Test Plate Generator."""

from __future__ import annotations

from functools import lru_cache

import numpy as np

# Standard Macbeth / X-Rite 24-patch ColorChecker sRGB values (D65 reference)
COLORCHECKER_SRGB = np.array(
    [
        # Row 1: Natural tones (Dark Skin, Light Skin, Blue Sky, Foliage, Blue Flower, Bluish Green)
        [115, 82, 68],
        [194, 150, 130],
        [98, 122, 157],
        [87, 108, 67],
        [133, 128, 177],
        [103, 189, 170],
        # Row 2: Chromatic secondaries (Orange, Purplish Blue, Moderate Red, Purple, Yellow Green, Orange Yellow)
        [214, 126, 44],
        [80, 91, 166],
        [193, 90, 99],
        [94, 60, 108],
        [157, 188, 64],
        [224, 163, 46],
        # Row 3: Primaries (Blue, Green, Red, Yellow, Magenta, Cyan)
        [56, 61, 150],
        [70, 148, 73],
        [175, 54, 60],
        [231, 199, 31],
        [187, 86, 149],
        [8, 133, 161],
        # Row 4: 6-step Neutral Optical Density Grayscale (White 9.5 -> Black 2.0)
        [243, 243, 242],
        [200, 200, 200],
        [160, 160, 160],
        [122, 122, 121],
        [85, 85, 85],
        [52, 52, 52],
    ],
    dtype=np.uint8,
)


@lru_cache(maxsize=4)
def _generate_calibrated_plate_cached(kind: str = "botanical") -> tuple[np.ndarray, dict]:
    """Generate and memoize a high-resolution studio test image for immediate grading."""
    w, h = 1800, 1200
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = xx / float(w - 1)
    ny = yy / float(h - 1)

    if kind == "chart":
        canvas = np.full((h, w, 3), 34, dtype=np.float32)
        # Upper half: smooth continuous daylight sky, skin-tone gradient & specular roll-off bar
        sky_h = int(h * 0.36)
        sky_ny = ny[:sky_h] / 0.36
        canvas[:sky_h, :, 0] = 52 + 165 * (1.0 - sky_ny) * (0.35 + 0.65 * nx[:sky_h])
        canvas[:sky_h, :, 1] = 98 + 125 * (1.0 - sky_ny * 0.7)
        canvas[:sky_h, :, 2] = 158 + 86 * (1.0 - sky_ny * 0.45)

        # Continuous grayscale & highlight roll-off wedge
        wedge_y0, wedge_y1 = int(h * 0.38), int(h * 0.44)
        wedge_val = np.clip(nx[wedge_y0:wedge_y1] * 255.0, 0.0, 255.0)
        canvas[wedge_y0:wedge_y1, :, 0] = wedge_val
        canvas[wedge_y0:wedge_y1, :, 1] = wedge_val
        canvas[wedge_y0:wedge_y1, :, 2] = wedge_val

        # Lower half: 6x4 Macbeth 24-patch ColorChecker in matte black bezel
        pad_x, pad_y0, pad_y1 = int(w * 0.08), int(h * 0.47), int(h * 0.94)
        cols, rows = 6, 4
        cell_w = (w - 2 * pad_x) // cols
        cell_h = (pad_y1 - pad_y0) // rows
        gap = 12
        for r in range(rows):
            for c in range(cols):
                idx = r * cols + c
                x0 = pad_x + c * cell_w + gap
                x1 = pad_x + (c + 1) * cell_w - gap
                y0 = pad_y0 + r * cell_h + gap
                y1 = pad_y0 + (r + 1) * cell_h - gap
                canvas[y0:y1, x0:x1] = COLORCHECKER_SRGB[idx]

        meta = {
            "filename": "Calibrated_ColorChecker_24Patch.tif",
            "brandKey": "hasselblad",
            "make": "Hasselblad",
            "model": "X2D 100C",
            "cameraFull": "Hasselblad X2D 100C",
            "lens": "XCD 2,5/55V",
            "focalLength": "55mm",
            "aperture": "f/4.0",
            "shutterSpeed": "1/250s",
            "iso": "ISO 64",
            "dateTime": "2026.12.01 14:20",
            "dateStamp": "'26 12 01",
            "gps": "",
            "artist": "LutFilms Optical Lab",
            "exifDetected": True,
            "detectedFields": ["camera", "lens", "focalLength", "aperture", "shutterSpeed", "iso", "dateTime"],
            "isRaw": False,
            "bitDepth": 16,
            "workingGamut": "Linear Display-P3 (16F)",
            "originalWidth": w,
            "originalHeight": h,
            "width": w,
            "height": h,
            "megapixels": 2.2,
            "format": "LAB-CHART",
        }
        return np.clip(np.rint(canvas), 0, 255).astype(np.uint8), meta

    # Default: Multi-chromatic architectural & botanical daylight composition (rich greens, reds, cobalt sky, warm stone)
    img = np.zeros((h, w, 3), dtype=np.float32)

    # 1. Atmospheric cobalt-to-horizon sky gradient
    sky_r = 68.0 + 148.0 * np.power(ny, 1.35) + 28.0 * (1.0 - nx)
    sky_g = 114.0 + 106.0 * np.power(ny, 1.15)
    sky_b = 178.0 + 52.0 * np.power(ny, 0.85)
    img[..., 0] = sky_r
    img[..., 1] = sky_g
    img[..., 2] = sky_b

    # 2. Sunlit warm limestone architectural facade on left-center
    wall_mask = (nx > 0.06) & (nx < 0.46) & (ny > 0.22) & (ny < 0.88)
    shadow_diag = np.clip((nx + ny * 0.55 - 0.48) * 14.0, 0.0, 1.0)
    light_falloff = 0.62 + 0.38 * (1.0 - shadow_diag) * (1.0 - (ny - 0.22) * 0.35)
    img[wall_mask, 0] = 228.0 * light_falloff[wall_mask]
    img[wall_mask, 1] = 206.0 * light_falloff[wall_mask]
    img[wall_mask, 2] = 176.0 * light_falloff[wall_mask]

    # Deep recessed architectural window frames
    for wy0, wy1 in [(0.30, 0.50), (0.56, 0.78)]:
        win = (nx > 0.14) & (nx < 0.28) & (ny > wy0) & (ny < wy1)
        img[win] = np.stack(
            [
                36.0 + 22.0 * ny[win],
                48.0 + 28.0 * ny[win],
                62.0 + 35.0 * ny[win],
            ],
            axis=-1,
        )

    # Crimson signage / awning accent on facade (tests Leica/Kodak red rendering vs Selective Green)
    awning = (nx > 0.31) & (nx < 0.44) & (ny > 0.34) & (ny < 0.46)
    awning_shade = 0.72 + 0.28 * np.cos((ny - 0.34) * 26.0)
    img[awning, 0] = 188.0 * awning_shade[awning]
    img[awning, 1] = 44.0 * awning_shade[awning]
    img[awning, 2] = 48.0 * awning_shade[awning]

    # Amber brass lamp / ochre geometric accent
    amber = ((xx - w * 0.375) ** 2 + (yy - h * 0.62) ** 2) < (h * 0.065) ** 2
    img[amber] = [226.0, 168.0, 48.0]

    # 3. Layered rich botanical foliage canopy & foreground leaves (emerald, olive, sunlit chartreuse)
    canopy_centers = [
        (0.68, 0.42, 0.24, (52.0, 118.0, 62.0)),
        (0.82, 0.52, 0.22, (42.0, 98.0, 54.0)),
        (0.58, 0.56, 0.19, (76.0, 146.0, 68.0)),
        (0.73, 0.66, 0.23, (62.0, 132.0, 58.0)),
        (0.88, 0.72, 0.20, (36.0, 82.0, 46.0)),
        (0.52, 0.74, 0.17, (98.0, 158.0, 64.0)),
    ]
    tex_wave = (
        np.sin(xx * 0.045 + np.cos(yy * 0.038) * 2.4) * 0.5
        + np.cos(yy * 0.062 - xx * 0.025) * 0.5
    )
    for cx, cy, rad, (gr, gg, gb) in canopy_centers:
        dx = (nx - cx) * (w / float(h))
        dy = ny - cy
        dist = np.sqrt(dx * dx + dy * dy) + tex_wave * 0.018
        mask = dist < rad
        # Sunlit top-left highlight to shaded bottom-right foliage volume
        illum = np.clip(1.12 - (dx * 1.4 + dy * 1.7) - (dist / rad) * 0.22, 0.48, 1.32)
        leaf_mod = 1.0 + tex_wave * 0.11
        img[mask, 0] = gr * illum[mask] * leaf_mod[mask]
        img[mask, 1] = gg * illum[mask] * leaf_mod[mask]
        img[mask, 2] = gb * illum[mask] * (0.94 + 0.06 * leaf_mod[mask])

    # 4. Slate cobblestone foreground street with natural reflection gradient
    ground = ny > 0.84
    g_shade = 0.55 + 0.45 * ((ny - 0.84) / 0.16)
    ripple = 1.0 + 0.06 * np.sin(xx * 0.09) * np.cos(yy * 0.16)
    img[ground, 0] = 68.0 * g_shade[ground] * ripple[ground]
    img[ground, 1] = 72.0 * g_shade[ground] * ripple[ground]
    img[ground, 2] = 78.0 * g_shade[ground] * ripple[ground]

    meta = {
        "filename": "Kyoto_Daylight_Foliage_Test.raf",
        "brandKey": "fujifilm",
        "make": "Fujifilm",
        "model": "GFX100 II",
        "cameraFull": "Fujifilm GFX100 II",
        "lens": "GF 55mm F1.7 R WR",
        "focalLength": "44mm",
        "aperture": "f/2.8",
        "shutterSpeed": "1/640s",
        "iso": "ISO 80",
        "dateTime": "2026.12.01 15:42",
        "dateStamp": "'26 12 01",
        "gps": "35°00'42.0\"N  135°46'05.2\"E",
        "artist": "",
        "exifDetected": True,
        "detectedFields": ["camera", "lens", "focalLength", "aperture", "shutterSpeed", "iso", "dateTime"],
        "isRaw": True,
        "bitDepth": 16,
        "workingGamut": "Linear Display-P3 (16F)",
        "originalWidth": w,
        "originalHeight": h,
        "width": w,
        "height": h,
        "megapixels": 2.2,
        "format": "RAF-SIM",
    }
    out_u8 = np.clip(np.rint(img), 0, 255).astype(np.uint8)
    out_u8.flags.writeable = False
    return out_u8, meta


def generate_calibrated_plate(kind: str = "botanical") -> tuple[np.ndarray, dict]:
    """Return memoized studio test plate and metadata."""
    arr, meta = _generate_calibrated_plate_cached(kind)
    return arr, dict(meta)

