"""Deterministic Color Science Analyzer, Auto-Photometry & Zero-Training Reference LUT Extractor.

Operates in exact IEC 61966-2-1 Linear sRGB and Björn Ottosson's perceptual OKLab / OKLCH color spaces.
"""

from __future__ import annotations

from functools import lru_cache
import math
from typing import Any

import numpy as np
from PIL import Image

_CA_U8_GRID = np.linspace(0.0, 1.0, 256, dtype=np.float64)
_SRGB_U8_TO_LINEAR_LUT = np.where(
    _CA_U8_GRID <= 0.04045,
    _CA_U8_GRID / 12.92,
    np.power((_CA_U8_GRID + 0.055) / 1.055, 2.4),
).astype(np.float32)

_CA_LIN_GRID_8192 = np.linspace(0.0, 1.0, 8193, dtype=np.float64)
_LINEAR_TO_SRGB_F32_LUT = np.where(
    _CA_LIN_GRID_8192 <= 0.0031308,
    _CA_LIN_GRID_8192 * 12.92,
    1.055 * np.power(np.maximum(_CA_LIN_GRID_8192, 1e-8), 1.0 / 2.4) - 0.055,
).astype(np.float32)

_SRGB_TO_LMS_T = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    dtype=np.float32,
).T.copy()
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
_LMS_TO_SRGB_T = np.array(
    [
        [+4.0767416621, -3.3077115913, +0.2309699292],
        [-1.2684380046, +2.6097574011, -0.3413193965],
        [-0.0041960863, -0.7034186147, +1.7076147010],
    ],
    dtype=np.float32,
).T.copy()

_BW_CANDIDATES = [
    [0.30, 0.59, 0.11],  # Classic Panchromatic
    [0.42, 0.48, 0.10],  # Yellow Filter K2 (darkens sky, crisp clouds/foliage)
    [0.54, 0.39, 0.07],  # Orange Filter G (dramatic architectural/street contrast)
    [0.24, 0.64, 0.12],  # Green Filter X1 (lifts foliage & skin separation)
    [0.36, 0.52, 0.12],  # Leica Monochrom balanced response
]
_BW_CANDIDATES_T = np.array(_BW_CANDIDATES, dtype=np.float32).T.copy()


def _spd_matrix_sqrt(mat: np.ndarray) -> np.ndarray:
    """Exact real-valued matrix square root for symmetric positive-definite matrices via `np.linalg.eigh`."""
    sym = 0.5 * (np.asarray(mat, dtype=np.float64) + np.asarray(mat, dtype=np.float64).T)
    eigvals, eigvecs = np.linalg.eigh(sym)
    sqrt_vals = np.sqrt(np.maximum(eigvals, 1e-12))
    return (eigvecs * sqrt_vals[None, :]) @ eigvecs.T


def srgb_to_linear(srgb: np.ndarray) -> np.ndarray:
    c = np.clip(np.asarray(srgb, dtype=np.float32), np.float32(0.0), np.float32(1.0))
    return np.where(
        c <= np.float32(0.04045),
        c * np.float32(1.0 / 12.92),
        np.power((c + np.float32(0.055)) * np.float32(1.0 / 1.055), np.float32(2.4)),
    ).astype(np.float32, copy=False)


def linear_to_srgb(lin: np.ndarray) -> np.ndarray:
    c = np.clip(np.asarray(lin, dtype=np.float32), np.float32(0.0), np.float32(1.0))
    idx_f = c * np.float32(8192.0)
    i0 = idx_f.astype(np.int32)
    i1 = np.minimum(i0 + 1, 8192)
    frac = idx_f - i0
    return _LINEAR_TO_SRGB_F32_LUT[i0] + (_LINEAR_TO_SRGB_F32_LUT[i1] - _LINEAR_TO_SRGB_F32_LUT[i0]) * frac


def linear_srgb_to_oklab(lin: np.ndarray) -> np.ndarray:
    """Convert Linear sRGB [..., 3] to perceptual OKLab [..., 3] (L, a, b) in float32."""
    arr = np.asarray(lin, dtype=np.float32)
    lms = np.maximum(np.float32(0.0), arr @ _SRGB_TO_LMS_T)
    return np.cbrt(lms) @ _CBRT_LMS_TO_OKLAB_T


def oklab_to_linear_srgb(lab: np.ndarray) -> np.ndarray:
    """Convert perceptual OKLab [..., 3] back to Linear sRGB [..., 3] in float32."""
    arr = np.asarray(lab, dtype=np.float32)
    lms_cbrt = arr @ _OKLAB_TO_CBRT_LMS_T
    lms = lms_cbrt * lms_cbrt * lms_cbrt
    return lms @ _LMS_TO_SRGB_T


def _downsample_for_analysis(rgb_uint8: np.ndarray, max_side: int = 512) -> np.ndarray:
    h, w = rgb_uint8.shape[:2]
    if max(h, w) <= max_side:
        return rgb_uint8
    scale = max_side / float(max(h, w))
    nw, nh = max(16, int(round(w * scale))), max(16, int(round(h * scale)))
    return np.asarray(Image.fromarray(rgb_uint8).resize((nw, nh), Image.Resampling.BILINEAR), dtype=np.uint8)


def _estimate_white_balance_shifts(lin: np.ndarray, lab: np.ndarray) -> tuple[float, float]:
    """Shades-of-Gray (Minkowski p=6) illuminant estimation with chroma gating.

    Returns conservative corrective shifts:
    - tempShift in [-35, +35] (negative = cool down overly warm cast, positive = warm up cool cast)
    - tintShift in [-25, +25] (negative = shift toward green, positive = shift toward magenta)
    """
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    L = lab[..., 0]
    # Exclude clipped highlights, deep noise shadows, and strongly saturated single-color regions
    valid = (L > 0.14) & (L < 0.94) & (chroma < 0.14)
    if np.count_nonzero(valid) < 200:
        valid = (L > 0.08) & (L < 0.96)
    if np.count_nonzero(valid) < 50:
        return 0.0, 0.0

    px = lin[valid]
    p = 6.0
    norm_rgb = np.power(np.mean(np.power(np.maximum(px, 1e-5), p), axis=0), 1.0 / p)
    g_ref = max(float(norm_rgb[1]), 1e-4)
    r_ratio = float(norm_rgb[0]) / g_ref
    b_ratio = float(norm_rgb[2]) / g_ref

    # Log-ratio relative to neutral D65 illuminant; damped by 0.55 to preserve intentional scene mood
    rb_log = math.log(max(b_ratio, 1e-3) / max(r_ratio, 1e-3))
    gm_log = math.log(g_ref / max(math.sqrt(max(float(norm_rgb[0]) * float(norm_rgb[2]), 1e-6)), 1e-4))

    temp_shift = float(np.clip(rb_log * 34.0 * 0.55, -28.0, 28.0))
    tint_shift = float(np.clip(gm_log * 32.0 * 0.50, -18.0, 18.0))
    return round(temp_shift, 1), round(tint_shift, 1)


def _compute_optimal_bw_weights_from_srgb(
    srgb: np.ndarray, exclude_mask: np.ndarray | None = None
) -> tuple[list[float], float]:
    """Find spectral R/G/B monochrome channel weights maximizing inter-zone tonal contrast."""
    srgb_pts = (
        srgb[~exclude_mask]
        if (exclude_mask is not None and np.count_nonzero(~exclude_mask) > 200)
        else srgb.reshape(-1, 3)
    )
    if srgb_pts.shape[0] > 12000:
        idx = np.linspace(0, srgb_pts.shape[0] - 1, 12000, dtype=np.int32)
        srgb_pts = srgb_pts[idx]

    # Evaluate all 5 panchromatic filter candidates simultaneously in one float32 GEMM: (N, 3) @ (3, 5)
    luma_all = srgb_pts @ _BW_CANDIDATES_T
    p95_all, p90_all, p10_all, p05_all = np.percentile(luma_all, [95, 90, 10, 5], axis=0)
    std_all = np.std(luma_all, axis=0)
    clip_pen_all = np.mean((luma_all < 0.02) | (luma_all > 0.98), axis=0) * 0.5
    scores = std_all * 0.65 + (p90_all - p10_all) * 0.35 - clip_pen_all
    best_idx = int(np.argmax(scores))

    best_weights = _BW_CANDIDATES[best_idx]
    spread = float(p95_all[best_idx] - p05_all[best_idx])
    bw_contrast = float(np.clip((0.76 - spread) * 58.0 + 14.0, 6.0, 38.0))
    return [round(x, 3) for x in best_weights], round(bw_contrast, 1)


def _compute_optimal_bw_weights(lin: np.ndarray, exclude_mask: np.ndarray | None = None) -> tuple[list[float], float]:
    return _compute_optimal_bw_weights_from_srgb(linear_to_srgb(lin), exclude_mask)


def _extract_oklab_palette(rgb_small: np.ndarray, lab: np.ndarray, k: int = 5) -> list[dict[str, Any]]:
    """Extract k distinct, representative chromatic swatches in perceptual OKLab."""
    flat_rgb = rgb_small.reshape(-1, 3).astype(np.float32) / 255.0
    flat_lab = lab.reshape(-1, 3)

    if flat_lab.shape[0] > 6000:
        idx = np.linspace(0, flat_lab.shape[0] - 1, 6000, dtype=np.int32)
        flat_rgb = flat_rgb[idx]
        flat_lab = flat_lab[idx]

    # Filter extreme specular white / crushed noise if enough midtone pixels exist
    valid = (flat_lab[:, 0] > 0.08) & (flat_lab[:, 0] < 0.97)
    if np.count_nonzero(valid) > 200:
        flat_rgb = flat_rgb[valid]
        flat_lab = flat_lab[valid]

    chroma = np.hypot(flat_lab[:, 1], flat_lab[:, 2])
    # Deterministic farthest-point initialization weighted by perceptual chroma & density
    seed_idx = int(np.argmax(chroma * 0.7 + (0.5 - np.abs(flat_lab[:, 0] - 0.55)) * 0.3))
    centers = [flat_lab[seed_idx].copy()]
    min_dist_sq = np.sum((flat_lab - centers[0]) ** 2, axis=1)

    for _ in range(1, k):
        weighted = min_dist_sq * (1.0 + chroma * 2.2)
        next_idx = int(np.argmax(weighted))
        centers.append(flat_lab[next_idx].copy())
        dist_sq = np.sum((flat_lab - centers[-1]) ** 2, axis=1)
        min_dist_sq = np.minimum(min_dist_sq, dist_sq)

    centers_arr = np.stack(centers, axis=0)
    # 8 Lloyd K-means iterations in perceptual OKLab
    labels = np.zeros(flat_lab.shape[0], dtype=np.int32)
    for _ in range(8):
        dists = np.sum((flat_lab[:, None, :] - centers_arr[None, :, :]) ** 2, axis=2)
        labels = np.argmin(dists, axis=1)
        for ci in range(k):
            mask = labels == ci
            if np.any(mask):
                centers_arr[ci] = np.mean(flat_lab[mask], axis=0)

    swatches: list[dict[str, Any]] = []
    total = float(flat_lab.shape[0])
    for ci in range(k):
        mask = labels == ci
        count = int(np.count_nonzero(mask))
        if count == 0:
            continue
        mean_lab = centers_arr[ci]
        lin_c = oklab_to_linear_srgb(mean_lab)
        srgb_c = np.clip(np.rint(linear_to_srgb(lin_c) * 255.0), 0, 255).astype(int)
        hex_code = f"#{srgb_c[0]:02X}{srgb_c[1]:02X}{srgb_c[2]:02X}"
        c_val = float(math.hypot(float(mean_lab[1]), float(mean_lab[2])))
        h_deg = (math.degrees(math.atan2(float(mean_lab[2]), float(mean_lab[1]))) + 360.0) % 360.0
        swatches.append(
            {
                "hex": hex_code,
                "rgb": [int(srgb_c[0]), int(srgb_c[1]), int(srgb_c[2])],
                "lightness": round(float(mean_lab[0]) * 100.0, 1),
                "chroma": round(c_val, 3),
                "hue": round(h_deg, 1),
                "ratio": round(count / total, 3),
            }
        )

    swatches.sort(key=lambda s: s["lightness"])
    return swatches


COLOR_BANDS = [
    ("red", "朱红 / 绯红", 28.0, 32.0),
    ("orange", "暖橙 / 肤色", 58.0, 26.0),
    ("yellow", "明黄 / 琥珀", 95.0, 28.0),
    ("green", "翠绿 / 植被", 142.0, 38.0),
    ("cyan", "青碧 / 湖蓝", 198.0, 30.0),
    ("blue", "钴蓝 / 天空", 256.0, 36.0),
    ("purple", "堇紫 / 洋红", 322.0, 36.0),
]


def _angular_diff_deg(a: np.ndarray | float, b: float) -> np.ndarray | float:
    return np.abs((a - b + 180.0) % 360.0 - 180.0)


def analyze_scene_photometry(rgb_uint8: np.ndarray) -> dict[str, Any]:
    """Compute automatic base normalization parameters, selective-color bands, and OKLab palette."""
    small = _downsample_for_analysis(rgb_uint8, max_side=512)
    srgb = small.astype(np.float32) * np.float32(1.0 / 255.0)
    lin = _SRGB_U8_TO_LINEAR_LUT[small]
    lab = linear_srgb_to_oklab(lin)

    L = lab[..., 0]
    a_ch = lab[..., 1]
    b_ch = lab[..., 2]
    chroma = np.sqrt(a_ch * a_ch + b_ch * b_ch)

    # Percentiles of perceptual lightness L in [0, 1]
    p01, p05, p18, p50, p85, p95, p992 = [
        float(v) for v in np.percentile(L, [1.0, 5.0, 18.0, 50.0, 85.0, 95.0, 99.2])
    ]
    mean_L = float(np.mean(L))
    log_key = float(np.exp(np.mean(np.log(np.maximum(L, 1e-3)))))

    # 1. Zone-balanced Exposure (targeting perceptual mid-key ~0.55 in OKLab L, ~0.19 linear)
    target_L = 0.55
    effective_mid = mean_L * 0.58 + p50 * 0.42
    raw_ev = math.log2(max(target_L, 0.1) / max(effective_mid, 0.075)) * 1.25
    # Protect highlights on high-contrast scenes while still lifting dark subjects
    if p992 > 0.95 and raw_ev > 0.35:
        raw_ev = min(raw_ev, 0.35 + (raw_ev - 0.35) * 0.42)
    exposure = float(np.clip(raw_ev, -1.50, 1.50))

    # Predict post-exposure lightness percentiles so Zone mapping complements EV shift
    ev_scale = math.pow(2.0, exposure * 0.34)
    p01_e = min(1.0, p01 * ev_scale)
    p05_e = min(1.0, p05 * ev_scale)
    p18_e = min(1.0, p18 * ev_scale)
    p95_e = min(1.15, p95 * ev_scale)
    p992_e = min(1.25, p992 * ev_scale)

    # 2. Dynamic range & Highlight Roll-off / Shadow Recovery
    dyn_spread = p95 - p05
    highlights = 0.0
    if p992_e > 0.86 or p95_e > 0.78:
        highlights = -float(np.clip((p992_e - 0.82) * 260.0 + (p95_e - 0.75) * 105.0, 10.0, 68.0))
    elif p992_e < 0.74:
        highlights = float(np.clip((0.78 - p992_e) * 75.0, 4.0, 22.0))

    shadows = 0.0
    if p18_e < 0.38 or log_key < 0.40:
        shadows = float(np.clip((0.40 - p18_e) * 185.0, 8.0, 62.0))
    elif p05_e > 0.24:
        shadows = -float(np.clip((p05_e - 0.20) * 85.0, 6.0, 26.0))

    # 3. Crisp Optical Black (anchor p01 -> 0.032) & Specular White (anchor p992 -> 0.955)
    blacks = float(np.clip((0.032 - p01_e) * 175.0, -36.0, 14.0))
    whites = float(np.clip((0.955 - p992_e) * 135.0, -24.0, 30.0))
    contrast = float(np.clip((0.68 - dyn_spread) * 72.0 + 10.0, -16.0, 36.0))

    # 4. White Balance & Adaptive Vibrance / Saturation / Micro-Contrast
    temp_shift, tint_shift = _estimate_white_balance_shifts(lin, lab)
    mean_chroma = float(np.mean(chroma))
    p85_chroma = float(np.percentile(chroma, 85.0))
    # Strongly boost pale/flat files (e.g. RAW / Log / hazy daylight) while keeping already-vivid photos natural
    vibrance = float(np.clip((0.118 - mean_chroma) * 275.0, -4.0, 36.0))
    saturation = float(np.clip((0.150 - p85_chroma) * 150.0, 0.0, 18.0))
    clarity = float(np.clip((0.66 - dyn_spread) * 32.0 + 9.0, 4.0, 22.0))

    # 5. Chromatic Band Census for One-Click Selective Color via direct cosine projection (zero arctan2 / modulo!)
    chromatic_mask = (chroma > np.float32(0.036)) & (L > np.float32(0.08)) & (L < np.float32(0.96))
    inv_chroma = np.float32(1.0) / np.maximum(chroma, np.float32(1e-6))
    unit_cos = a_ch * inv_chroma
    unit_sin = b_ch * inv_chroma
    total_px = float(L.size)
    global_bw_weights, global_bw_contrast = _compute_optimal_bw_weights_from_srgb(srgb, None)
    detected_bands: list[dict[str, Any]] = []
    for key, label, center_deg, half_width in COLOR_BANDS:
        c_rad = math.radians(center_deg)
        cos_thresh = np.float32(math.cos(math.radians(half_width)))
        proj = unit_cos * np.float32(math.cos(c_rad)) + unit_sin * np.float32(math.sin(c_rad))
        in_band = chromatic_mask & (proj >= cos_thresh)
        cnt = int(np.count_nonzero(in_band))
        coverage = cnt / total_px
        if cnt > 25:
            mean_angle = (
                math.degrees(math.atan2(float(np.mean(unit_sin[in_band])), float(np.mean(unit_cos[in_band]))))
                + 360.0
            ) % 360.0
            band_bw_weights, band_bw_contrast = _compute_optimal_bw_weights_from_srgb(srgb, in_band)
            mean_band_c = float(np.mean(chroma[in_band]))
        else:
            mean_angle = center_deg
            band_bw_weights, band_bw_contrast = global_bw_weights, global_bw_contrast
            mean_band_c = 0.0

        detected_bands.append(
            {
                "id": key,
                "label": label,
                "defaultHue": center_deg,
                "optimalHue": round(mean_angle, 1),
                "hueRange": half_width,
                "coverage": round(coverage * 100.0, 1),
                "meanChroma": round(mean_band_c, 3),
                "bwWeights": band_bw_weights,
                "bwContrast": band_bw_contrast,
            }
        )

    palette = _extract_oklab_palette(small, lab, k=5)

    # Fast O(N) 64-bin RGB + Luma histogram via integer bincount
    hist_bins = 64
    hist_r = np.bincount((small[..., 0].ravel().astype(np.int32)) >> 2, minlength=hist_bins)[:hist_bins].tolist()
    hist_g = np.bincount((small[..., 1].ravel().astype(np.int32)) >> 2, minlength=hist_bins)[:hist_bins].tolist()
    hist_b = np.bincount((small[..., 2].ravel().astype(np.int32)) >> 2, minlength=hist_bins)[:hist_bins].tolist()
    l_bins = np.clip((L.ravel() * np.float32(hist_bins)).astype(np.int32), 0, hist_bins - 1)
    hist_l = np.bincount(l_bins, minlength=hist_bins)[:hist_bins].tolist()

    return {
        "autoParams": {
            "exposure": round(exposure, 2),
            "contrast": round(contrast, 1),
            "highlights": round(highlights, 1),
            "shadows": round(shadows, 1),
            "whites": round(whites, 1),
            "blacks": round(blacks, 1),
            "temperature": temp_shift,
            "tint": tint_shift,
            "clarity": round(clarity, 1),
            "vibrance": round(vibrance, 1),
            "saturation": round(saturation, 1),
            "toe": round(float(np.clip((0.12 - p05) * 80.0 + 8.0, 0.0, 24.0)), 1),
            "shoulder": round(float(np.clip((p95 - 0.72) * 110.0 + 18.0, 10.0, 48.0)), 1),
        },
        "monochromeOptimal": {
            "bwWeights": global_bw_weights,
            "bwContrast": global_bw_contrast,
        },
        "colorBands": detected_bands,
        "palette": palette,
        "photometry": {
            "meanLightness": round(mean_L * 100.0, 1),
            "dynamicSpread": round(dyn_spread * 100.0, 1),
            "meanChroma": round(mean_chroma, 3),
        },
        "histogram": {
            "r": hist_r,
            "g": hist_g,
            "b": hist_b,
            "l": hist_l,
        },
    }


@lru_cache(maxsize=4)
def _get_cached_cube_grid_lab(lut_size: int) -> np.ndarray:
    axis = np.linspace(0.0, 1.0, lut_size, dtype=np.float32)
    bb, gg, rr = np.meshgrid(axis, axis, axis, indexing="ij")
    grid_srgb = np.stack([rr, gg, bb], axis=-1).reshape(-1, 3)
    return linear_srgb_to_oklab(srgb_to_linear(grid_srgb))


def extract_reference_lut(
    reference_rgb: np.ndarray,
    source_rgb: np.ndarray | None = None,
    lut_size: int = 33,
    strength: float = 0.82,
) -> dict[str, Any]:
    """Zero-training mathematical style extraction via Regularized Optimal Transport in OKLab.

    Generates a real 33x33x33 3D LUT (.cube compatible) capturing the reference photo's
    tonal density curve, split-toning, and 2D chrominance manifold without artifacts.
    """
    ref_small_u8 = _downsample_for_analysis(reference_rgb, max_side=384)
    ref_lab = linear_srgb_to_oklab(_SRGB_U8_TO_LINEAR_LUT[ref_small_u8]).reshape(-1, 3)

    if source_rgb is not None:
        src_small_u8 = _downsample_for_analysis(source_rgb, max_side=384)
        src_lab = linear_srgb_to_oklab(_SRGB_U8_TO_LINEAR_LUT[src_small_u8]).reshape(-1, 3)
    else:
        # Canonical balanced natural scene prior in OKLab
        src_lab = None

    # 1. Quantile Luminance Tone Curve (smooth 17-knot monotonic transfer)
    knots = np.linspace(0.0, 100.0, 17)
    ref_q = np.percentile(ref_lab[:, 0], knots)
    if src_lab is not None:
        src_q = np.percentile(src_lab[:, 0], knots)
    else:
        # Standard filmic neutral distribution
        src_q = np.array([0.02, 0.08, 0.14, 0.21, 0.28, 0.35, 0.42, 0.49, 0.55, 0.61, 0.67, 0.73, 0.79, 0.84, 0.89, 0.94, 0.985])

    # Ensure strict monotonicity and anchor [0, 1] endpoints smoothly
    src_q_ext = np.concatenate([[0.0], np.maximum.accumulate(np.clip(src_q, 0.01, 0.99)), [1.0]])
    ref_q_ext = np.concatenate([[max(0.0, float(ref_q[0]) * 0.45)], np.maximum.accumulate(ref_q), [min(1.0, 0.5 + float(ref_q[-1]) * 0.5)]])

    # 2. Regularized 2D Monge-Kantorovich Chrominance Transport + Shadow/Highlight Split Cast
    mu_r = np.mean(ref_lab[:, 1:3], axis=0)
    cov_r = np.cov(ref_lab[:, 1:3], rowvar=False) + np.eye(2) * 1e-4

    if src_lab is not None:
        mu_s = np.mean(src_lab[:, 1:3], axis=0)
        cov_s = np.cov(src_lab[:, 1:3], rowvar=False) + np.eye(2) * 1e-4
    else:
        mu_s = np.array([0.002, 0.006], dtype=np.float64)
        cov_s = np.array([[0.0028, 0.0002], [0.0002, 0.0032]], dtype=np.float64)

    cov_s_sqrt = _spd_matrix_sqrt(cov_s)
    cov_s_inv_sqrt = np.linalg.inv(cov_s_sqrt)
    middle = _spd_matrix_sqrt(cov_s_sqrt @ cov_r @ cov_s_sqrt)
    ot_matrix = cov_s_inv_sqrt @ middle @ cov_s_inv_sqrt
    # Regularize chromatic eigenvalues to [0.55, 1.45] to prevent unnatural neon clipping
    u, s_vals, vt = np.linalg.svd(ot_matrix)
    s_clamped = np.clip(s_vals, 0.55, 1.45)
    ot_reg = (1.0 - strength) * np.eye(2) + strength * (u @ np.diag(s_clamped) @ vt)

    # Luminance-stratified split-toning cast (Shadow / Midtone / Highlight color bias of reference)
    sh_mask = ref_lab[:, 0] < 0.35
    hi_mask = ref_lab[:, 0] > 0.72
    cast_sh = np.mean(ref_lab[sh_mask, 1:3], axis=0) if np.count_nonzero(sh_mask) > 30 else mu_r
    cast_hi = np.mean(ref_lab[hi_mask, 1:3], axis=0) if np.count_nonzero(hi_mask) > 30 else mu_r
    cast_sh = np.clip(cast_sh - mu_s, -0.045, 0.045) * 0.55 * strength
    cast_hi = np.clip(cast_hi - mu_s, -0.045, 0.045) * 0.55 * strength

    # 3. Synthesize 33^3 lattice in standard .cube order (R fastest, then G, then B)
    grid_lab = _get_cached_cube_grid_lab(lut_size)

    L_in = grid_lab[:, 0]
    L_mapped = np.interp(L_in, src_q_ext, ref_q_ext).astype(np.float32)
    w_str = np.float32(strength * 0.78)
    L_out = (np.float32(1.0) - w_str) * L_in + w_str * L_mapped

    ab_in = grid_lab[:, 1:3]
    chroma_in = np.sqrt(ab_in[:, 0] * ab_in[:, 0] + ab_in[:, 1] * ab_in[:, 1])[:, None]
    ab_centered = ab_in - mu_s.astype(np.float32) * np.clip(
        chroma_in * np.float32(8.0), np.float32(0.0), np.float32(1.0)
    )
    ab_ot = ab_centered @ ot_reg.T.astype(np.float32)

    # Smooth shadow/highlight split-toning weight with filmic highlight desaturation protection
    w_sh = np.clip(np.float32(1.0) - L_out * np.float32(1.0 / 0.45), np.float32(0.0), np.float32(1.0))[:, None]
    w_hi = np.clip((L_out - np.float32(0.55)) * np.float32(1.0 / 0.45), np.float32(0.0), np.float32(1.0))[:, None]
    edge_protect = np.power(
        np.maximum(np.float32(0.0), np.float32(4.0) * L_out * (np.float32(1.0) - L_out)),
        np.float32(0.45),
    )[:, None]
    ab_out = ab_ot + (w_sh * cast_sh.astype(np.float32) + w_hi * cast_hi.astype(np.float32)) * edge_protect

    out_lab = np.stack([L_out, ab_out[:, 0], ab_out[:, 1]], axis=-1)
    out_srgb = np.clip(linear_to_srgb(oklab_to_linear_srgb(out_lab)), np.float32(0.0), np.float32(1.0))

    lines = [
        "TITLE \"LutFilms Reference Extracted LUT\"",
        f"LUT_3D_SIZE {lut_size}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    lines.extend(f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in out_srgb.tolist())

    ref_palette = _extract_oklab_palette(
        ref_small_u8,
        ref_lab.reshape(ref_small_u8.shape),
        k=5,
    )

    return {
        "lutSize": lut_size,
        "lutData": np.round(out_srgb.reshape(-1), 5).tolist(),
        "cubeText": "\n".join(lines) + "\n",
        "palette": ref_palette,
    }

