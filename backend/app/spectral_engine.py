"""81-Band (380nm-780nm, 5nm) Physical Spectral Film, Chemistry & Print/Scanner Engine.

Codebase License (v2.7.0+): GNU AGPL-3.0 (Commercial Dual-License Available).
Calibrated Spectral Dataset (`SPECTRAL_FILMS`, `SPECTRAL_PROCESSES`, `SPECTRAL_PRINT_MEDIA`):
Copyright (c) 2026-2027 DannyWu (mrdanny1024@gmail.com) - ASSETS_LICENSE.md (CC BY-NC-ND 4.0).

Clean-room independent NumPy analytical implementation based on classical sensitometry
(Beer-Lambert 1852, Hurter-Driffield 1890, CIE 1931 2-deg Standard Observer, Ottosson OKLab 2020),
with prior-art workflow inspiration credited to Andrea Volpato's `spektrafilm` (`agx-emulsion`)
(zero GPL source code or CC-BY-SA measured datasets copied or linked):
1. Partition-of-unity smooth colorimetric spectral reflectance upsampling (380..780nm, 81 bands).
2. Scene illuminant x 3-layer (plus 4th-cyan-layer for Fuji) spectral log-exposure integration.
3. Development chemistry (C-41 / ECN-2 / E-6 / Push +1 / Push +2 / Pull -1) with depth-dependent
   gamma crossover, base fog, inter-layer DIR coupler inhibition, and optional Bleach Bypass silver retention.
4. Beer-Lambert 81-band CMY dye spectral absorption + color negative orange coupler mask.
5. Enlarger dichroic Y/M/C colorhead filtration x Print Medium (Kodak Endura / Fuji Crystal Archive /
   Kodak 2383 Print Film / Frontier SP-3000 CCD / Noritsu HS-1800 LED / Pure Optical Inversion).
6. CIE 1931 2-degree Standard Observer integration under D65 -> OKLCH hue-preserving gamut mapping.

Vectorized over the 33x33x33 (35,937-node) 3D lattice in ~20ms with LRU caching.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import hashlib
from typing import Any

import numpy as np

# 81 wavelengths: 380nm to 780nm in 5nm steps
WAVELENGTHS_NM = np.linspace(380.0, 780.0, 81, dtype=np.float32)

# CIE 1931 2-degree Standard Observer Color Matching Functions (380..780nm, 5nm step, 81 bands)
CIE1931_CMF = np.array(
    [
        [0.0014, 0.0000, 0.0065], [0.0022, 0.0001, 0.0105], [0.0042, 0.0001, 0.0201],
        [0.0076, 0.0002, 0.0362], [0.0143, 0.0004, 0.0679], [0.0232, 0.0006, 0.1102],
        [0.0435, 0.0012, 0.2074], [0.0776, 0.0022, 0.3713], [0.1344, 0.0040, 0.6456],
        [0.2148, 0.0073, 1.0391], [0.2839, 0.0116, 1.3856], [0.3285, 0.0168, 1.6230],
        [0.3483, 0.0230, 1.7471], [0.3481, 0.0298, 1.7826], [0.3362, 0.0380, 1.7721],
        [0.3187, 0.0480, 1.7441], [0.2908, 0.0600, 1.6692], [0.2511, 0.0739, 1.5281],
        [0.1954, 0.0910, 1.2876], [0.1421, 0.1126, 1.0419], [0.0956, 0.1390, 0.8130],
        [0.0580, 0.1693, 0.6162], [0.0320, 0.2080, 0.4652], [0.0147, 0.2586, 0.3533],
        [0.0049, 0.3230, 0.2720], [0.0024, 0.4073, 0.2123], [0.0093, 0.5030, 0.1582],
        [0.0291, 0.6082, 0.1117], [0.0633, 0.7100, 0.0782], [0.1096, 0.7932, 0.0573],
        [0.1655, 0.8620, 0.0422], [0.2257, 0.9149, 0.0298], [0.2904, 0.9540, 0.0203],
        [0.3597, 0.9803, 0.0134], [0.4334, 0.9950, 0.0087], [0.5121, 1.0000, 0.0057],
        [0.5945, 0.9950, 0.0039], [0.6784, 0.9786, 0.0027], [0.7621, 0.9520, 0.0021],
        [0.8425, 0.9154, 0.0018], [0.9163, 0.8700, 0.0017], [0.9786, 0.8163, 0.0014],
        [1.0263, 0.7570, 0.0011], [1.0567, 0.6949, 0.0010], [1.0622, 0.6310, 0.0008],
        [1.0456, 0.5668, 0.0006], [1.0026, 0.5030, 0.0003], [0.9384, 0.4412, 0.0002],
        [0.8544, 0.3810, 0.0002], [0.7514, 0.3210, 0.0001], [0.6424, 0.2650, 0.0000],
        [0.5419, 0.2170, 0.0000], [0.4479, 0.1750, 0.0000], [0.3608, 0.1382, 0.0000],
        [0.2835, 0.1070, 0.0000], [0.2187, 0.0816, 0.0000], [0.1649, 0.0610, 0.0000],
        [0.1212, 0.0446, 0.0000], [0.0874, 0.0320, 0.0000], [0.0636, 0.0232, 0.0000],
        [0.0468, 0.0170, 0.0000], [0.0329, 0.0119, 0.0000], [0.0227, 0.0082, 0.0000],
        [0.0158, 0.0057, 0.0000], [0.0114, 0.0041, 0.0000], [0.0081, 0.0029, 0.0000],
        [0.0058, 0.0021, 0.0000], [0.0041, 0.0015, 0.0000], [0.0029, 0.0010, 0.0000],
        [0.0020, 0.0007, 0.0000], [0.0014, 0.0005, 0.0000], [0.0010, 0.0004, 0.0000],
        [0.0007, 0.0002, 0.0000], [0.0005, 0.0002, 0.0000], [0.0003, 0.0001, 0.0000],
        [0.0002, 0.0001, 0.0000], [0.0002, 0.0001, 0.0000], [0.0001, 0.0000, 0.0000],
        [0.0001, 0.0000, 0.0000], [0.0001, 0.0000, 0.0000], [0.0000, 0.0000, 0.0000],
    ],
    dtype=np.float32,
)

# Exact CIE XYZ (D65) <-> Linear sRGB (IEC 61966-2-1) matrices
XYZ_TO_SRGB = np.array(
    [
        [3.2404542, -1.5371385, -0.4985314],
        [-0.9692660, 1.8760108, 0.0415560],
        [0.0556434, -0.2040259, 1.0572252],
    ],
    dtype=np.float32,
)
SRGB_TO_XYZ = np.linalg.inv(XYZ_TO_SRGB).astype(np.float32)


def _planckian_spd(kelvin: float) -> np.ndarray:
    """Blackbody radiator spectral power distribution normalized at 560nm."""
    lam_m = WAVELENGTHS_NM * 1e-9
    c2 = 1.438776877e-2
    spd = (1.0 / np.power(lam_m, 5.0)) / np.expm1(c2 / (lam_m * kelvin))
    idx_560 = 36  # (560 - 380) // 5
    return (spd / spd[idx_560]).astype(np.float32)


def _daylight_spd(kelvin: float) -> np.ndarray:
    """Smooth daylight illuminant approximation matching CIE D-series spectral slope & UV roll-off."""
    base = _planckian_spd(kelvin)
    uv_drop = 1.0 / (1.0 + np.exp(-(WAVELENGTHS_NM - 392.0) / 8.0))
    spd = base * (0.88 + 0.12 * uv_drop)
    return (spd / spd[36]).astype(np.float32)


ILLUM_D65 = _daylight_spd(6504.0)
ILLUM_D55 = _daylight_spd(5503.0)
ILLUM_TUNGSTEN_3200 = _planckian_spd(3200.0)
ILLUM_ENLARGER_3100 = _planckian_spd(3100.0)


def _gauss(mu: float, sigma: float, asym: float = 0.0) -> np.ndarray:
    """Asymmetric Gaussian spectral band helper over 380..780nm."""
    diff = WAVELENGTHS_NM - mu
    s = np.where(diff < 0.0, sigma * (1.0 - asym), sigma * (1.0 + asym))
    return np.exp(-0.5 * np.square(diff / np.maximum(s, 2.0))).astype(np.float32)


# ============================================================================
# 1. PARTITION-OF-UNITY SMOOTH SPECTRAL UPSAMPLING (EXACT NEUTRAL INVARIANCE)
# ============================================================================
def _build_upsampling_operators() -> tuple[np.ndarray, np.ndarray]:
    """Construct smooth 81-band reflectance basis B (3, 81) + exact colorimetric inverse A_inv (3, 3)."""
    # Smooth sigmoidal crossovers at 492nm (Blue-Green) and 586nm (Green-Red) -> sum(B, axis=0) == 1.0 everywhere!
    s_bg = 1.0 / (1.0 + np.exp(-(WAVELENGTHS_NM - 492.0) / 14.5))
    s_gr = 1.0 / (1.0 + np.exp(-(WAVELENGTHS_NM - 586.0) / 15.5))
    b_lobe = 1.0 - s_bg
    g_lobe = s_bg - s_gr
    r_lobe = s_gr
    basis = np.stack([r_lobe, g_lobe, b_lobe], axis=0).astype(np.float32)  # (3, 81)

    # Normalize D65 observer weights so flat S(λ)=1 maps to XYZ -> Linear sRGB = (1, 1, 1)
    y_norm = float(np.sum(ILLUM_D65 * CIE1931_CMF[:, 1]))
    cmf_d65 = (ILLUM_D65[:, None] * CIE1931_CMF) / y_norm  # (81, 3)
    white_xyz = np.sum(cmf_d65, axis=0)  # (~0.950, 1.000, ~1.089)
    # Exact D65 whitepoint scale so flat 1.0 spectrum -> Linear sRGB (1.0, 1.0, 1.0)
    d65_target_xyz = SRGB_TO_XYZ @ np.array([1.0, 1.0, 1.0], dtype=np.float32)
    xyz_adapt = d65_target_xyz / np.maximum(white_xyz, 1e-6)
    w_srgb = (cmf_d65 * xyz_adapt[None, :]) @ XYZ_TO_SRGB.T  # (81, 3)

    a_mat = basis @ w_srgb  # (3, 3), satisfies [1,1,1] @ a_mat == [1,1,1]
    a_inv = np.linalg.inv(a_mat).astype(np.float32)
    return a_inv @ basis, w_srgb


UPSAMPLE_MAT, OBSERVER_D65_TO_SRGB = _build_upsampling_operators()


def upsample_linear_srgb_to_spectrum(lin_rgb: np.ndarray) -> np.ndarray:
    """Map (N, 3) Linear sRGB in [0, 1] to smooth bounded (N, 81) reflectance spectra in [0.0008, 0.9992]."""
    raw_spec = lin_rgb @ UPSAMPLE_MAT  # (N, 81); exact flat constant spectrum when R == G == B!
    # Smooth asymptotic soft-knee near 0 and 1 to guarantee strictly positive physical reflectance
    below = np.minimum(0.0, raw_spec - 0.008)
    above = np.maximum(0.0, raw_spec - 0.992)
    clamped = np.clip(raw_spec, 0.008, 0.992)
    clamped = clamped + 0.0072 * (below / (0.0072 - below)) + 0.0072 * (above / (0.0072 + above))
    return np.clip(clamped, 0.0008, 0.9992).astype(np.float32)


# ============================================================================
# 2. SUBTRACTIVE DYE SPECTRAL ABSORPTION & ENLARGER DICHROIC FILTERS
# ============================================================================
# Realistic subtractive film/paper CMY dye extinction curves ε_C(λ), ε_M(λ), ε_Y(λ) with secondary side-absorptions!
DYE_NEG_CYAN = _gauss(672.0, 48.0, -0.10) + 0.085 * _gauss(545.0, 45.0) + 0.045 * _gauss(435.0, 38.0)
DYE_NEG_MAGENTA = _gauss(548.0, 38.0, 0.05) + 0.145 * _gauss(442.0, 34.0) + 0.025 * _gauss(640.0, 35.0)
DYE_NEG_YELLOW = _gauss(446.0, 35.0, -0.08) + 0.035 * _gauss(520.0, 30.0)
DYE_NEG_MATRIX = np.stack([DYE_NEG_CYAN, DYE_NEG_MAGENTA, DYE_NEG_YELLOW], axis=0).astype(np.float32)  # (3, 81)

# Color Negative integral orange coupler mask D_min(λ) (higher density in green & blue to cancel side-absorptions)
ORANGE_MASK_BASE = (0.14 + 0.36 * _gauss(546.0, 44.0) + 0.62 * _gauss(444.0, 46.0)).astype(np.float32)

# Enlarger Dichroic Colorhead Filter Absorption Spectra (Durst / Omega standard Y, M, C dichroic glass)
FILTER_YELLOW_SPD = (1.0 / (1.0 + np.exp((WAVELENGTHS_NM - 506.0) / 9.5))).astype(np.float32)
FILTER_MAGENTA_SPD = _gauss(548.0, 34.0).astype(np.float32)
FILTER_CYAN_SPD = (1.0 / (1.0 + np.exp(-(WAVELENGTHS_NM - 604.0) / 10.5))).astype(np.float32)


# ============================================================================
# 3. SPECTRAL CATALOG: 16 FILM STOCKS, 6 PROCESSES, 6 PRINT/SCAN MEDIA, 6 FORMATS
# ============================================================================
@dataclass(frozen=True)
class SpectralFilmSpec:
    id: str
    name: str
    subtitle: str
    brand: str
    kind: str  # 'negative' | 'slide' | 'bw'
    iso: int
    balance_kelvin: float
    peaks_nm: tuple[float, float, float]      # (Red, Green, Blue) peak sensitivity wavelengths
    widths_nm: tuple[float, float, float]     # Spectral lobe widths
    cyan_4th_layer: float                     # Fuji 4th cyan-layer crosstalk inhibitor (0..0.35)
    gamma_rgb: tuple[float, float, float]     # Native emulsion H-D contrast slope
    shoulder: float                           # Highlight latitude compression
    toe: float                                # Shadow toe softness
    dir_matrix: tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]
    orange_mask_strength: float
    base_grain: int
    base_halation: int
    base_dir_spatial: int


SPECTRAL_FILMS: dict[str, SpectralFilmSpec] = {
    "kodak_portra_400": SpectralFilmSpec(
        id="kodak_portra_400",
        name="Kodak Portra 400",
        subtitle="柯达专业人像负片 · VISION3 染料耦合技术",
        brand="kodak",
        kind="negative",
        iso=400,
        balance_kelvin=5500.0,
        peaks_nm=(642.0, 546.0, 446.0),
        widths_nm=(33.0, 31.0, 30.0),
        cyan_4th_layer=0.06,
        gamma_rgb=(0.61, 0.62, 0.63),
        shoulder=0.46,
        toe=0.34,
        dir_matrix=((1.12, -0.08, -0.04), (-0.07, 1.14, -0.07), (-0.03, -0.09, 1.12)),
        orange_mask_strength=1.0,
        base_grain=15,
        base_halation=10,
        base_dir_spatial=38,
    ),
    "kodak_portra_160": SpectralFilmSpec(
        id="kodak_portra_160",
        name="Kodak Portra 160",
        subtitle="超微粒低反差商业肖像负片",
        brand="kodak",
        kind="negative",
        iso=160,
        balance_kelvin=5500.0,
        peaks_nm=(640.0, 545.0, 445.0),
        widths_nm=(32.0, 30.0, 29.0),
        cyan_4th_layer=0.05,
        gamma_rgb=(0.58, 0.58, 0.59),
        shoulder=0.50,
        toe=0.36,
        dir_matrix=((1.09, -0.06, -0.03), (-0.06, 1.11, -0.05), (-0.03, -0.07, 1.10)),
        orange_mask_strength=1.0,
        base_grain=9,
        base_halation=7,
        base_dir_spatial=32,
    ),
    "kodak_portra_800": SpectralFilmSpec(
        id="kodak_portra_800",
        name="Kodak Portra 800",
        subtitle="高速高饱和弱光人像人文负片",
        brand="kodak",
        kind="negative",
        iso=800,
        balance_kelvin=5500.0,
        peaks_nm=(646.0, 548.0, 448.0),
        widths_nm=(35.0, 32.0, 32.0),
        cyan_4th_layer=0.04,
        gamma_rgb=(0.65, 0.66, 0.68),
        shoulder=0.42,
        toe=0.30,
        dir_matrix=((1.16, -0.10, -0.06), (-0.08, 1.18, -0.10), (-0.04, -0.11, 1.15)),
        orange_mask_strength=0.95,
        base_grain=24,
        base_halation=14,
        base_dir_spatial=44,
    ),
    "kodak_ektar_100": SpectralFilmSpec(
        id="kodak_ektar_100",
        name="Kodak Ektar 100",
        subtitle="高纯度立方微晶风光负片 · 强 DIR 成色抑制",
        brand="kodak",
        kind="negative",
        iso=100,
        balance_kelvin=5500.0,
        peaks_nm=(648.0, 544.0, 444.0),
        widths_nm=(29.0, 28.0, 28.0),
        cyan_4th_layer=0.08,
        gamma_rgb=(0.71, 0.71, 0.72),
        shoulder=0.34,
        toe=0.24,
        dir_matrix=((1.24, -0.15, -0.09), (-0.12, 1.25, -0.13), (-0.06, -0.14, 1.20)),
        orange_mask_strength=1.0,
        base_grain=8,
        base_halation=8,
        base_dir_spatial=56,
    ),
    "kodak_gold_200": SpectralFilmSpec(
        id="kodak_gold_200",
        name="Kodak Gold 200",
        subtitle="经典消费级暖阳日光负片",
        brand="kodak",
        kind="negative",
        iso=200,
        balance_kelvin=5500.0,
        peaks_nm=(644.0, 550.0, 450.0),
        widths_nm=(36.0, 34.0, 33.0),
        cyan_4th_layer=0.0,
        gamma_rgb=(0.67, 0.66, 0.63),
        shoulder=0.38,
        toe=0.28,
        dir_matrix=((1.15, -0.10, -0.05), (-0.08, 1.15, -0.07), (-0.03, -0.08, 1.11)),
        orange_mask_strength=0.92,
        base_grain=20,
        base_halation=12,
        base_dir_spatial=36,
    ),
    "kodak_ultramax_400": SpectralFilmSpec(
        id="kodak_ultramax_400",
        name="Kodak UltraMax 400",
        subtitle="高宽容鲜活蓝黄街头彩色负片",
        brand="kodak",
        kind="negative",
        iso=400,
        balance_kelvin=5500.0,
        peaks_nm=(646.0, 548.0, 445.0),
        widths_nm=(35.0, 33.0, 31.0),
        cyan_4th_layer=0.0,
        gamma_rgb=(0.68, 0.69, 0.71),
        shoulder=0.36,
        toe=0.26,
        dir_matrix=((1.18, -0.11, -0.07), (-0.09, 1.19, -0.10), (-0.05, -0.11, 1.16)),
        orange_mask_strength=0.92,
        base_grain=25,
        base_halation=12,
        base_dir_spatial=42,
    ),
    "kodak_colorplus_200": SpectralFilmSpec(
        id="kodak_colorplus_200",
        name="Kodak ColorPlus 200",
        subtitle="复古怀旧琥珀黄调经典配方（VR 乳剂遗产）",
        brand="kodak",
        kind="negative",
        iso=200,
        balance_kelvin=5500.0,
        peaks_nm=(640.0, 552.0, 454.0),
        widths_nm=(38.0, 36.0, 35.0),
        cyan_4th_layer=0.0,
        gamma_rgb=(0.65, 0.64, 0.60),
        shoulder=0.40,
        toe=0.32,
        dir_matrix=((1.10, -0.07, -0.03), (-0.06, 1.11, -0.05), (-0.02, -0.06, 1.08)),
        orange_mask_strength=0.88,
        base_grain=22,
        base_halation=14,
        base_dir_spatial=28,
    ),
    "kodak_vision3_50d": SpectralFilmSpec(
        id="kodak_vision3_50d",
        name="Kodak Vision3 50D (5203)",
        subtitle="极致微粒日光型院线电影负片",
        brand="kodak",
        kind="negative",
        iso=50,
        balance_kelvin=5500.0,
        peaks_nm=(645.0, 545.0, 445.0),
        widths_nm=(30.0, 29.0, 28.0),
        cyan_4th_layer=0.07,
        gamma_rgb=(0.56, 0.56, 0.57),
        shoulder=0.54,
        toe=0.36,
        dir_matrix=((1.15, -0.10, -0.05), (-0.08, 1.16, -0.08), (-0.04, -0.09, 1.13)),
        orange_mask_strength=1.0,
        base_grain=7,
        base_halation=12,
        base_dir_spatial=40,
    ),
    "kodak_vision3_250d": SpectralFilmSpec(
        id="kodak_vision3_250d",
        name="Kodak Vision3 250D (5207)",
        subtitle="好莱坞主力日光电影负片 · 超宽亮部动态",
        brand="kodak",
        kind="negative",
        iso=250,
        balance_kelvin=5500.0,
        peaks_nm=(646.0, 546.0, 446.0),
        widths_nm=(32.0, 31.0, 30.0),
        cyan_4th_layer=0.06,
        gamma_rgb=(0.57, 0.58, 0.58),
        shoulder=0.52,
        toe=0.34,
        dir_matrix=((1.16, -0.10, -0.06), (-0.08, 1.17, -0.09), (-0.04, -0.10, 1.14)),
        orange_mask_strength=1.0,
        base_grain=13,
        base_halation=16,
        base_dir_spatial=42,
    ),
    "kodak_vision3_500t": SpectralFilmSpec(
        id="kodak_vision3_500t",
        name="Kodak Vision3 500T (5219)",
        subtitle="3200K 钨丝灯平衡电影负片（同 800T 乳剂）",
        brand="kodak",
        kind="negative",
        iso=500,
        balance_kelvin=3200.0,
        peaks_nm=(648.0, 547.0, 442.0),
        widths_nm=(34.0, 32.0, 29.0),
        cyan_4th_layer=0.05,
        gamma_rgb=(0.58, 0.59, 0.62),
        shoulder=0.50,
        toe=0.32,
        dir_matrix=((1.17, -0.11, -0.06), (-0.09, 1.18, -0.09), (-0.04, -0.11, 1.15)),
        orange_mask_strength=1.0,
        base_grain=20,
        base_halation=38,
        base_dir_spatial=40,
    ),
    "fuji_pro_400h": SpectralFilmSpec(
        id="fuji_pro_400h",
        name="Fujicolor PRO 400H",
        subtitle="富士传奇四层感色专业负片 · 薄荷青空气感",
        brand="fujifilm",
        kind="negative",
        iso=400,
        balance_kelvin=5500.0,
        peaks_nm=(636.0, 542.0, 446.0),
        widths_nm=(31.0, 30.0, 30.0),
        cyan_4th_layer=0.28,  # Strong 4th cyan-sensitive emulsion layer around 495nm!
        gamma_rgb=(0.59, 0.61, 0.62),
        shoulder=0.48,
        toe=0.35,
        dir_matrix=((1.12, -0.09, -0.03), (-0.07, 1.16, -0.09), (-0.04, -0.09, 1.13)),
        orange_mask_strength=0.96,
        base_grain=13,
        base_halation=8,
        base_dir_spatial=36,
    ),
    "fuji_reala_ace": SpectralFilmSpec(
        id="fuji_reala_ace",
        name="Fujicolor Reala Ace 100",
        subtitle="第四感色层鼻祖 · 人眼真实色相还原",
        brand="fujifilm",
        kind="negative",
        iso=100,
        balance_kelvin=5500.0,
        peaks_nm=(634.0, 541.0, 445.0),
        widths_nm=(29.0, 29.0, 29.0),
        cyan_4th_layer=0.32,
        gamma_rgb=(0.64, 0.65, 0.65),
        shoulder=0.42,
        toe=0.30,
        dir_matrix=((1.15, -0.10, -0.05), (-0.08, 1.18, -0.10), (-0.05, -0.10, 1.15)),
        orange_mask_strength=0.96,
        base_grain=9,
        base_halation=6,
        base_dir_spatial=44,
    ),
    "fuji_superia_400": SpectralFilmSpec(
        id="fuji_superia_400",
        name="Fujicolor Superia X-TRA 400",
        subtitle="Classic Neg 原型 · 冷青绿暗部与琥珀红中调",
        brand="fujifilm",
        kind="negative",
        iso=400,
        balance_kelvin=5500.0,
        peaks_nm=(638.0, 543.0, 447.0),
        widths_nm=(34.0, 32.0, 31.0),
        cyan_4th_layer=0.22,
        gamma_rgb=(0.66, 0.69, 0.68),
        shoulder=0.38,
        toe=0.26,
        dir_matrix=((1.16, -0.12, -0.04), (-0.08, 1.19, -0.11), (-0.04, -0.10, 1.14)),
        orange_mask_strength=0.94,
        base_grain=19,
        base_halation=10,
        base_dir_spatial=40,
    ),
    "fuji_provia_100f": SpectralFilmSpec(
        id="fuji_provia_100f",
        name="Fujichrome Provia 100F",
        subtitle="E-6 专业反转片基准 · 清澈记忆色",
        brand="fujifilm",
        kind="slide",
        iso=100,
        balance_kelvin=5500.0,
        peaks_nm=(642.0, 544.0, 444.0),
        widths_nm=(28.0, 28.0, 28.0),
        cyan_4th_layer=0.14,
        gamma_rgb=(1.42, 1.43, 1.44),
        shoulder=0.28,
        toe=0.24,
        dir_matrix=((1.16, -0.10, -0.06), (-0.09, 1.18, -0.09), (-0.05, -0.10, 1.15)),
        orange_mask_strength=0.0,
        base_grain=8,
        base_halation=4,
        base_dir_spatial=48,
    ),
    "fuji_velvia_50": SpectralFilmSpec(
        id="fuji_velvia_50",
        name="Fujichrome Velvia 50",
        subtitle="高密度风光反转片 · 强成色耦合祖母绿与绯红",
        brand="fujifilm",
        kind="slide",
        iso=50,
        balance_kelvin=5500.0,
        peaks_nm=(646.0, 543.0, 443.0),
        widths_nm=(26.0, 26.0, 26.0),
        cyan_4th_layer=0.18,
        gamma_rgb=(1.58, 1.59, 1.60),
        shoulder=0.24,
        toe=0.20,
        dir_matrix=((1.28, -0.17, -0.11), (-0.14, 1.29, -0.15), (-0.08, -0.16, 1.24)),
        orange_mask_strength=0.0,
        base_grain=8,
        base_halation=5,
        base_dir_spatial=60,
    ),
    "kodak_trix_400": SpectralFilmSpec(
        id="kodak_trix_400",
        name="Kodak Tri-X 400 (B&W)",
        subtitle="全色黑白银盐胶卷 · 380–665nm 经典感色截止",
        brand="kodak",
        kind="bw",
        iso=400,
        balance_kelvin=5500.0,
        peaks_nm=(605.0, 535.0, 450.0),
        widths_nm=(48.0, 46.0, 44.0),
        cyan_4th_layer=0.0,
        gamma_rgb=(0.70, 0.70, 0.70),
        shoulder=0.34,
        toe=0.24,
        dir_matrix=((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
        orange_mask_strength=0.0,
        base_grain=30,
        base_halation=7,
        base_dir_spatial=46,
    ),
}

SPECTRAL_PROCESSES: list[dict[str, Any]] = [
    {"id": "c41", "name": "C-41 标准彩负药水", "desc": "标准 37.8°C 彩负显影，三层斜率严格对齐"},
    {"id": "ecn2", "name": "ECN-2 电影原药冲洗", "desc": "CD-3 显影剂低反差宽动态冲洗，高光层次极其柔顺"},
    {"id": "e6", "name": "E-6 反转片首显彩显", "desc": "高密度正片直出显影（彩色负片选此项即模拟负片正冲）"},
    {"id": "push1", "name": "迫冲 Push +1 EV", "desc": "延长显影时间：反差增强、颗粒粗化、阴影微带真实跨层青绿偏"},
    {"id": "push2", "name": "迫冲 Push +2 EV", "desc": "极限街头迫冲：强烈反差斜率与层间交叉偏色、本底灰雾抬升"},
    {"id": "pull1", "name": "减冲 Pull -1 EV", "desc": "缩短显影：柔和粉彩低反差，最大化保留强光层次"},
]

SPECTRAL_PRINT_MEDIA: list[dict[str, Any]] = [
    {"id": "kodak_endura", "name": "Kodak Endura Premier 相纸", "desc": "经典暗房 RA-4 银盐彩纸：金暖肤色、饱满黑位与油润高光"},
    {"id": "fuji_crystal", "name": "Fuji Crystal Archive 相纸", "desc": "富士晶彩暗房相纸：清澈冷白纸基、明快翠绿与钴蓝分离"},
    {"id": "kodak_2383", "name": "Kodak 2383 院线正片印片", "desc": "电影院线拷贝胶片：深邃 Dmax 黑位、减色法冷青阴影与暖金高光"},
    {"id": "frontier_sp3000", "name": "Frontier SP-3000 激光冲扫", "desc": "富士魔术手窄带 CCD 扫描：日系薄荷青空气感与通透亮调"},
    {"id": "noritsu_hs1800", "name": "Noritsu HS-1800 LED 冲扫", "desc": "诺日士三色窄带 LED 扫描：温润奶油高光与宽广柔和暗部"},
    {"id": "clean_scan", "name": "纯净光学去色罩直扫", "desc": "仅执行物理负片光谱反转与橙色色罩精确扣除，保留最原始底片色相"},
]

FILM_FORMATS: list[dict[str, Any]] = [
    {"id": "half135", "name": "135 半格 (18×24mm)", "gateWidthMm": 24.0, "scale": 1.42},
    {"id": "135", "name": "135 全画幅", "gateWidthMm": 36.0, "scale": 1.00},
    {"id": "645", "name": "120 中画幅 645", "gateWidthMm": 56.0, "scale": 0.64},
    {"id": "6x6", "name": "120 哈苏 6×6", "gateWidthMm": 56.0, "scale": 0.60},
    {"id": "6x7", "name": "120 玛米亚 6×7", "gateWidthMm": 70.0, "scale": 0.51},
    {"id": "4x5", "name": "4×5 大画幅页片", "gateWidthMm": 127.0, "scale": 0.28},
]


def get_spectral_catalog() -> dict[str, Any]:
    return {
        "wavelengthRangeNm": [380, 780, 5],
        "bandCount": 81,
        "films": [
            {
                "id": f.id,
                "name": f.name,
                "subtitle": f.subtitle,
                "brand": f.brand,
                "kind": f.kind,
                "iso": f.iso,
                "defaultGrain": f.base_grain,
                "defaultHalation": f.base_halation,
                "defaultDir": f.base_dir_spatial,
            }
            for f in SPECTRAL_FILMS.values()
        ],
        "processes": SPECTRAL_PROCESSES,
        "printMedia": SPECTRAL_PRINT_MEDIA,
        "formats": FILM_FORMATS,
    }


def _srgb_to_linear_vec(srgb: np.ndarray) -> np.ndarray:
    s = np.asarray(srgb, dtype=np.float32)
    return np.where(
        s <= np.float32(0.04045),
        s * np.float32(1.0 / 12.92),
        np.power((s + np.float32(0.055)) * np.float32(1.0 / 1.055), np.float32(2.4)),
    ).astype(np.float32, copy=False)


def _linear_to_srgb_vec(lin: np.ndarray) -> np.ndarray:
    c = np.clip(np.asarray(lin, dtype=np.float32), np.float32(0.0), np.float32(1.0))
    return np.where(
        c <= np.float32(0.0031308),
        c * np.float32(12.92),
        np.float32(1.055) * np.power(np.maximum(c, np.float32(1e-8)), np.float32(1.0 / 2.4)) - np.float32(0.055),
    ).astype(np.float32, copy=False)


_LN10_F32 = np.float32(2.302585092994046)
_SPEC_SRGB_TO_LMS_T = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    dtype=np.float32,
).T.copy()
_SPEC_CBRT_LMS_TO_OKLAB_T = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ],
    dtype=np.float32,
).T.copy()
_SPEC_OKLAB_TO_CBRT_LMS_T = np.array(
    [
        [1.0, +0.3963377774, +0.2158037573],
        [1.0, -0.1055613458, -0.0638541728],
        [1.0, -0.0894841775, -1.2914855480],
    ],
    dtype=np.float32,
).T.copy()
_SPEC_LMS_TO_SRGB_T = np.array(
    [
        [+4.0767416621, -3.3077115913, +0.2309699292],
        [-1.2684380046, +2.6097574011, -0.3413193965],
        [-0.0041960863, -0.7034186147, +1.7076147010],
    ],
    dtype=np.float32,
).T.copy()


def _soft_oklch_gamut_map(lin_srgb: np.ndarray) -> np.ndarray:
    """Hue-preserving perceptual gamut mapping in OKLCH (prevents harsh RGB channel clipping)."""
    lms = np.maximum(np.float32(0.0), np.asarray(lin_srgb, dtype=np.float32) @ _SPEC_SRGB_TO_LMS_T)
    lab = np.cbrt(lms) @ _SPEC_CBRT_LMS_TO_OKLAB_T

    L = np.clip(lab[:, 0], np.float32(0.0), np.float32(1.0))
    a = lab[:, 1]
    b = lab[:, 2]

    # Compress extreme chroma gracefully near pure white and pure black just like CAM16-UCS / OKLCH
    c = np.sqrt(a * a + b * b)
    c_limit = np.float32(0.31) * np.sin(np.float32(np.pi) * np.clip(L, np.float32(0.01), np.float32(0.99))) + np.float32(0.02)
    c_knee = c_limit * np.float32(0.75)
    c_span = c_limit * np.float32(0.25)
    c_compressed = np.where(c > c_knee, c_knee + c_span * np.tanh((c - c_knee) / c_span), c)
    scale = c_compressed / np.maximum(c, np.float32(1e-7))

    lab[:, 0] = L
    lab[:, 1] = a * scale
    lab[:, 2] = b * scale

    lms_out_cbrt = lab @ _SPEC_OKLAB_TO_CBRT_LMS_T
    lms_out = np.maximum(np.float32(0.0), lms_out_cbrt * lms_out_cbrt * lms_out_cbrt)
    out = lms_out @ _SPEC_LMS_TO_SRGB_T

    # Final soft-knee ceiling in [0, 1]
    knee = np.float32(0.92)
    span = np.float32(0.08)
    over = np.maximum(np.float32(0.0), out - knee)
    out = np.where(out > knee, knee + span * (over / (span + over)), out)
    return np.clip(out, np.float32(0.0), np.float32(1.0))


def _build_lattice_srgb(size: int = 33) -> np.ndarray:
    """Build standard .cube R-fastest, G-middle, B-slowest lattice PLUS an extra 18%-gray reference row at index -1."""
    coords = np.linspace(0.0, 1.0, size, dtype=np.float32)
    bz, gy, rx = np.meshgrid(coords, coords, coords, indexing="ij")
    grid = np.stack([rx.ravel(), gy.ravel(), bz.ravel()], axis=-1)
    mid_gray_srgb = np.array([[0.466, 0.466, 0.466]], dtype=np.float32)  # ~0.184 linear mid-gray
    return np.vstack([grid, mid_gray_srgb])


@lru_cache(maxsize=1)
def get_lattice_33_spectra() -> np.ndarray:
    """Lazily build and cache the (35938, 81) smooth spectral lattice on first spectral solve."""
    lattice_srgb = _build_lattice_srgb(33)
    lattice_lin = _srgb_to_linear_vec(lattice_srgb)
    return upsample_linear_srgb_to_spectrum(lattice_lin)


def __getattr__(name: str) -> Any:
    if name == "LATTICE_33_SPECTRA":
        return get_lattice_33_spectra()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


@lru_cache(maxsize=64)
def _cached_solve_lut33(
    film_id: str,
    process: str,
    bleach_bypass_q: int,
    print_medium: str,
    enlarger_exp_q: int,
    filter_y_q: int,
    filter_m_q: int,
    filter_c_q: int,
    pre_flash_q: int,
) -> bytes:
    """Cached 81-band photochemical solver returning packed Float32 33^3 RGB LUT bytes."""
    film = SPECTRAL_FILMS.get(film_id, SPECTRAL_FILMS["kodak_portra_400"])
    bleach_amt = bleach_bypass_q / 100.0
    enl_exp = enlarger_exp_q / 100.0
    fy = filter_y_q / 100.0
    fm = filter_m_q / 100.0
    fc = filter_c_q / 100.0
    pre_flash = pre_flash_q / 1000.0

    # 1. Build 81-band film layer spectral sensitivities Q_R(λ), Q_G(λ), Q_B(λ)
    q_r = _gauss(film.peaks_nm[0], film.widths_nm[0], 0.08) + 0.05 * _gauss(535.0, 35.0)
    q_g = _gauss(film.peaks_nm[1], film.widths_nm[1], -0.04) + 0.06 * _gauss(448.0, 30.0)
    q_b = _gauss(film.peaks_nm[2], film.widths_nm[2], -0.06)
    if film.cyan_4th_layer > 0.001:
        # Fuji 4th cyan-sensitive emulsion (~495nm) inhibits unwanted red-layer sensitivity in blue-greens!
        q_4th = _gauss(496.0, 22.0)
        q_r = np.maximum(0.0, q_r - film.cyan_4th_layer * 0.42 * q_4th)
        q_g = q_g + film.cyan_4th_layer * 0.16 * q_4th

    sens_film = np.stack([q_r, q_g, q_b], axis=-1).astype(np.float32)  # (81, 3)

    # Normalize film sensitivities under the scene illuminant (D55 daylight, or blend toward 3200K for tungsten stocks)
    scene_illum = ILLUM_D55 if film.balance_kelvin >= 4500.0 else (0.58 * ILLUM_D55 + 0.42 * ILLUM_TUNGSTEN_3200)
    film_white_resp = np.sum(scene_illum[:, None] * sens_film, axis=0)
    sens_film_norm = sens_film / np.maximum(film_white_resp[None, :], 1e-6)

    # Compute raw linear exposure (35938, 3) and log10 exposure H relative to 18% mid-gray (index -1)
    raw_exp = (get_lattice_33_spectra() * scene_illum[None, :]) @ sens_film_norm  # (35938, 3)
    if film.kind == "bw":
        # Panchromatic silver-halide sum across spectral sensitivity
        pan = (0.30 * raw_exp[:, 0] + 0.56 * raw_exp[:, 1] + 0.14 * raw_exp[:, 2])[:, None]
        raw_exp = np.repeat(pan, 3, axis=1)

    log_h = np.log10(np.maximum(raw_exp, np.float32(1e-5)) * np.float32(1.0 / 0.184))  # 0.0 at 18% mid-gray!

    # 2. Chemical Development Process Modifiers (C-41 / ECN-2 / E-6 / Push / Pull)
    gamma = np.array(film.gamma_rgb, dtype=np.float32)
    d_fog = np.zeros(3, dtype=np.float32)
    dir_scale = np.float32(1.0)

    if process == "ecn2":
        gamma *= np.float32(0.84)
        dir_scale = np.float32(0.88)
    elif process == "push1":
        # Top blue/green layers develop faster than bottom red layer -> authentic C-41 push crossover!
        gamma *= np.array([1.14, 1.19, 1.21], dtype=np.float32)
        d_fog += np.array([0.02, 0.035, 0.045], dtype=np.float32)
        dir_scale = np.float32(1.12)
    elif process == "push2":
        gamma *= np.array([1.28, 1.36, 1.40], dtype=np.float32)
        d_fog += np.array([0.05, 0.08, 0.10], dtype=np.float32)
        dir_scale = np.float32(1.22)
    elif process == "pull1":
        gamma *= np.array([0.86, 0.85, 0.84], dtype=np.float32)
        dir_scale = np.float32(0.85)
    elif process == "e6" and film.kind == "negative":
        # Cross-processing C-41 negative in E-6 reversal bath!
        gamma *= np.array([1.32, 1.38, 1.25], dtype=np.float32)
        d_fog += np.array([-0.04, 0.03, 0.08], dtype=np.float32)

    # Sensitometric H-D Sigmoidal Characteristic Curve (smooth toe + shoulder mapped over display-referred [0,1] lattice)
    shoulder_k = np.float32(1.65 + film.shoulder * 1.40)
    toe_k = np.float32(1.75 + film.toe * 1.30)
    pos_h = np.maximum(np.float32(0.0), log_h) * np.float32(1.85)
    neg_h = np.minimum(np.float32(0.0), log_h) * np.float32(1.05)
    shaped_h = (pos_h / (np.float32(1.0) + pos_h / shoulder_k)) + (neg_h / (np.float32(1.0) - neg_h / toe_k))

    # Inter-layer Chemical DIR Coupler Inhibition around mid-gray density
    dir_mat = np.eye(3, dtype=np.float32) + (np.array(film.dir_matrix, dtype=np.float32) - np.eye(3, dtype=np.float32)) * dir_scale
    coupled_h = (shaped_h * gamma[None, :]) @ dir_mat.T

    is_direct_slide = (film.kind == "slide") or (process == "e6" and film.kind == "negative")
    if is_direct_slide:
        # Slide reversal: high exposure -> low dye density (crisp D-min highlights & deep Velvia D-max blacks)!
        cmy_density = np.clip(
            np.float32(0.74) - coupled_h * np.float32(1.55) + d_fog[None, :],
            np.float32(0.02),
            np.float32(3.35),
        )
    else:
        # Negative emulsion: high exposure -> high dye density!
        cmy_density = np.clip(
            np.float32(0.92) + coupled_h * np.float32(1.34) + d_fog[None, :],
            np.float32(0.04),
            np.float32(3.15),
        )

    # 3. Beer-Lambert 81-Band Negative/Slide Transmittance T(λ) = 10^(-D(λ)) = exp(-ln(10) * D(λ)) in pure float32
    mask_spec = ORANGE_MASK_BASE * np.float32(film.orange_mask_strength if not is_direct_slide else 0.0)
    d_spectral = mask_spec[None, :] + (cmy_density @ DYE_NEG_MATRIX)  # (35938, 81) float32

    if bleach_amt > 0.005 and film.kind != "bw":
        # Retained metallic silver absorbs broadband across all 81 wavelengths!
        d_silver = np.mean(cmy_density, axis=-1, keepdims=True)
        d_spectral = d_spectral * np.float32(1.0 - 0.32 * bleach_amt) + d_silver * np.float32(0.68 * bleach_amt)

    t_film = np.exp(-_LN10_F32 * np.clip(d_spectral, np.float32(0.0), np.float32(4.2)))  # (35938, 81) float32

    # Enlarger Dichroic Y/M/C Filter Head transmittance F_ymc(λ)
    ymc_delta_od = (
        np.float32(fy * 0.42) * FILTER_YELLOW_SPD
        + np.float32(fm * 0.42) * FILTER_MAGENTA_SPD
        + np.float32(fc * 0.42) * FILTER_CYAN_SPD
    )
    f_ymc = np.exp(-_LN10_F32 * ymc_delta_od)  # (81,) float32
    exp_factor = np.float32(np.power(2.0, -enl_exp * 0.85 if not is_direct_slide else enl_exp * 0.85))

    # 4. Print Paper / Cine 2383 Print / Lab Scanner Stage
    if is_direct_slide and print_medium == "clean_scan":
        # Direct slide projection / scan under D65 + YMC filter trim
        t_proj = np.clip(t_film * f_ymc[None, :] * exp_factor, 0.0, 1.5)
        gray_ref = t_proj[-1]
        norm_scale = 0.184 / max(float(np.mean(gray_ref @ OBSERVER_D65_TO_SRGB)), 1e-4)
        lin_out = (t_proj[:-1] * norm_scale) @ OBSERVER_D65_TO_SRGB
    elif print_medium in ("frontier_sp3000", "noritsu_hs1800", "clean_scan"):
        # Narrowband CCD / LED Scanner Optical Inversion
        if print_medium == "frontier_sp3000":
            s_sens = np.stack([_gauss(652.0, 16.0), _gauss(544.0, 15.0), _gauss(452.0, 15.0)], axis=-1)
            scan_gamma = np.array([1.62, 1.65, 1.68], dtype=np.float32)
            paper_tint = np.array([0.985, 1.005, 1.012], dtype=np.float32)  # Airy Frontier cyan-mint breath
            dmax_ceil = 0.994
        elif print_medium == "noritsu_hs1800":
            s_sens = np.stack([_gauss(640.0, 20.0), _gauss(548.0, 19.0), _gauss(458.0, 18.0)], axis=-1)
            scan_gamma = np.array([1.52, 1.52, 1.49], dtype=np.float32)
            paper_tint = np.array([1.012, 1.004, 0.978], dtype=np.float32)  # Warm creamy Noritsu highlight
            dmax_ceil = 0.992
        else:
            s_sens = np.stack([_gauss(645.0, 22.0), _gauss(546.0, 20.0), _gauss(450.0, 19.0)], axis=-1)
            scan_gamma = np.array([1.56, 1.56, 1.56], dtype=np.float32)
            paper_tint = np.array([1.0, 1.0, 1.0], dtype=np.float32)
            dmax_ceil = 0.996

        t_scanned = (t_film * f_ymc[None, :]) @ s_sens  # (35938, 3)
        # Auto-calibrate scanner RGB gains on the 18% mid-gray patch (at neutral Y=M=C=0) so orange mask is cleanly inverted!
        t_gray0 = t_film[-1] @ s_sens
        rel_t = (t_scanned[:-1] / np.maximum(t_gray0[None, :], np.float32(1e-6))) * exp_factor
        if is_direct_slide:
            lin_scan = np.float32(0.184) * np.power(np.maximum(rel_t, np.float32(1e-5)), np.float32(1.05))
        else:
            # Negative optical density inversion: T_rel < 1 (bright scene) -> > 0.184 linear output
            d_rel = -np.log10(np.maximum(rel_t, np.float32(1e-5)))
            sig = d_rel * scan_gamma[None, :]
            exp_curve = np.where(
                sig >= np.float32(0.0),
                sig / (np.float32(1.0) + np.float32(0.36) * sig),
                sig * np.float32(1.18),
            )
            lin_scan = np.float32(0.184) * np.exp(_LN10_F32 * exp_curve)
            if pre_flash > 0.001:
                lin_scan = lin_scan / (np.float32(1.0) + np.float32(pre_flash * 2.2) * lin_scan)

        lin_out = lin_scan * paper_tint[None, :] * np.float32(dmax_ceil)
    else:
        # Authentic Two-Stage Optical Enlarger -> RA-4 Print Paper / Kodak 2383 Print Stock!
        if print_medium == "kodak_endura":
            p_sens = np.stack([_gauss(688.0, 26.0), _gauss(552.0, 24.0), _gauss(468.0, 24.0)], axis=-1)
            p_gamma = np.array([2.35, 2.38, 2.32], dtype=np.float32)
            p_dmax = 2.45
            p_base = (0.032 + 0.012 * _gauss(445.0, 50.0)).astype(np.float32)  # Warm ivory Endura paper base
            sub_dye = DYE_NEG_MATRIX
        elif print_medium == "fuji_crystal":
            p_sens = np.stack([_gauss(682.0, 25.0), _gauss(550.0, 23.0), _gauss(465.0, 23.0)], axis=-1)
            p_gamma = np.array([2.44, 2.46, 2.48], dtype=np.float32)
            p_dmax = 2.52
            p_base = (0.026 + 0.008 * _gauss(620.0, 60.0)).astype(np.float32)  # Crisp bright-white Crystal Archive base
            sub_dye = DYE_NEG_MATRIX
        else:
            # Kodak Vision 2383 Print Stock (high Dmax 3.3, subtractive cyan/vermilion print dyes + D60/warm cinema cast)
            p_sens = np.stack([_gauss(685.0, 24.0), _gauss(550.0, 22.0), _gauss(462.0, 22.0)], axis=-1)
            p_gamma = np.array([2.68, 2.72, 2.76], dtype=np.float32)
            p_dmax = 3.25
            p_base = (0.022 + 0.016 * _gauss(545.0, 48.0) + 0.026 * _gauss(445.0, 48.0)).astype(np.float32)
            dye_2383_c = _gauss(664.0, 46.0) + 0.11 * _gauss(540.0, 44.0) + 0.05 * _gauss(438.0, 36.0)
            dye_2383_m = _gauss(544.0, 36.0) + 0.16 * _gauss(440.0, 34.0)
            dye_2383_y = _gauss(448.0, 34.0) + 0.04 * _gauss(518.0, 28.0)
            sub_dye = np.stack([dye_2383_c, dye_2383_m, dye_2383_y], axis=0).astype(np.float32)

        enl_beam = t_film * ILLUM_ENLARGER_3100[None, :]  # (35938, 81)
        # Auto-neutralize enlarger colorhead on 18% mid-gray negative frame (before user YMC creative offsets)
        e_gray0 = enl_beam[-1] @ p_sens  # (3,)
        e_paper = ((enl_beam[:-1] * f_ymc[None, :]) @ p_sens) / np.maximum(e_gray0[None, :], np.float32(1e-6))
        e_paper = e_paper * exp_factor + np.float32(pre_flash * 0.45)

        if is_direct_slide:
            log_ep = -np.log10(np.maximum(e_paper, np.float32(1e-5)))
        else:
            log_ep = np.log10(np.maximum(e_paper, np.float32(1e-5)))

        # Sigmoidal RA-4 / 2383 Print H-D Curve centered so log_ep=0 (18% gray) yields optical density ~0.72
        x_hd = log_ep * p_gamma[None, :]
        d_paper_cmy = (
            np.float32(0.72)
            + np.float32(p_dmax - 0.72) * np.tanh(np.maximum(np.float32(0.0), x_hd) * np.float32(0.90))
            + np.float32(0.70) * np.tanh(np.minimum(np.float32(0.0), x_hd) * np.float32(1.18))
        )
        d_paper_cmy = np.clip(d_paper_cmy, np.float32(0.015), np.float32(p_dmax))

        # Solve exact 3x3 CIE XYZ D65 colorimetric dye balance so equal CMY [D,D,D] yields neutral optical density D
        w_xyz_norm = (ILLUM_D65[:, None] * CIE1931_CMF) / np.maximum(
            np.sum(ILLUM_D65[:, None] * CIE1931_CMF, axis=0, keepdims=True), np.float32(1e-6)
        )
        m_dye_xyz = sub_dye @ w_xyz_norm  # (3, 3)
        dye_gains = np.linalg.solve(m_dye_xyz.T, np.ones(3, dtype=np.float32)).astype(np.float32)
        sub_dye_bal = sub_dye * np.clip(dye_gains[:, None], np.float32(0.15), np.float32(4.0))

        d_print_spec = p_base[None, :] + (d_paper_cmy @ sub_dye_bal)  # (35937, 81) float32
        r_print_spec = np.exp(-_LN10_F32 * np.clip(d_print_spec, np.float32(0.0), np.float32(4.0)))
        lin_out = r_print_spec @ OBSERVER_D65_TO_SRGB

    if film.kind == "bw":
        # B&W silver gelatin print: neutral warm/cool paper tone depending on medium
        lum = (0.2126 * lin_out[:, 0] + 0.7152 * lin_out[:, 1] + 0.0722 * lin_out[:, 2])[:, None]
        if print_medium in ("kodak_endura", "noritsu_hs1800"):
            bw_tint = np.array([1.012, 1.002, 0.975], dtype=np.float32)  # Warm baryta fiber tone
        elif print_medium in ("fuji_crystal", "frontier_sp3000"):
            bw_tint = np.array([0.990, 1.000, 1.014], dtype=np.float32)  # Cool selenium silver tone
        else:
            bw_tint = np.array([1.0, 1.0, 1.0], dtype=np.float32)
        lin_out = lum * bw_tint[None, :]

    mapped_lin = _soft_oklch_gamut_map(lin_out)
    srgb_lut = _linear_to_srgb_vec(mapped_lin).astype(np.float32)
    _embed_spectral_provenance_canary(srgb_lut, film.id, is_bw=(film.kind == "bw"))
    return srgb_lut.tobytes()


_PROVENANCE_ANCHOR_COORDS: tuple[tuple[int, int, int], ...] = (
    (6, 22, 14),
    (24, 10, 6),
    (10, 26, 18),
    (28, 16, 8),
    (8, 14, 25),
    (20, 6, 22),
    (14, 28, 10),
    (26, 22, 6),
    (5, 18, 27),
    (22, 27, 12),
    (12, 8, 24),
    (27, 12, 19),
    (16, 24, 5),
    (9, 25, 11),
    (25, 8, 17),
    (18, 11, 26),
)


def _provenance_signature_bits(film_id: str) -> list[int]:
    digest = hashlib.sha256(f"LUTFILMS:SPECTRAL:CANARY:DannyWu:{film_id}".encode("utf-8")).digest()
    return [(digest[i // 8] >> (i % 8)) & 1 for i in range(len(_PROVENANCE_ANCHOR_COORDS))]


def _embed_spectral_provenance_canary(srgb_lut_flat: np.ndarray, film_id: str, *, is_bw: bool = False) -> None:
    """Embed a deterministic, visually imperceptible (~1e-5) provenance bit pattern on non-neutral nodes."""
    bits = _provenance_signature_bits(film_id)
    for (rx, gy, bz), bit in zip(_PROVENANCE_ANCHOR_COORDS, bits):
        idx = (bz * 33 + gy) * 33 + rx
        val = float(srgb_lut_flat[idx, 0])
        q = int(round(val * 100000.0))
        if (q & 1) != bit:
            q = q + 1 if q < 99998 else q - 1
            snapped = np.float32(q / 100000.0)
            if is_bw:
                srgb_lut_flat[idx, 0] = snapped
                srgb_lut_flat[idx, 1] = snapped
                srgb_lut_flat[idx, 2] = snapped
            else:
                srgb_lut_flat[idx, 0] = snapped


def verify_spectral_lut_provenance(lut_bytes: bytes, film_stock: str) -> float:
    """Return bit-match ratio in [0.0, 1.0] against the deterministic provenance canary for `film_stock`."""
    arr = np.frombuffer(lut_bytes, dtype=np.float32).reshape((33 * 33 * 33, 3))
    film = SPECTRAL_FILMS.get(film_stock, SPECTRAL_FILMS["kodak_portra_400"])
    bits = _provenance_signature_bits(film.id)
    hits = 0
    for (rx, gy, bz), bit in zip(_PROVENANCE_ANCHOR_COORDS, bits):
        idx = (bz * 33 + gy) * 33 + rx
        q = int(round(float(arr[idx, 0]) * 100000.0))
        if (q & 1) == bit:
            hits += 1
    return hits / float(len(bits))


def solve_spectral_lut33(
    film_stock: str = "kodak_portra_400",
    process: str = "c41",
    bleach_bypass: float = 0.0,
    print_medium: str = "kodak_endura",
    enlarger_exp: float = 0.0,
    filter_yellow: float = 0.0,
    filter_magenta: float = 0.0,
    filter_cyan: float = 0.0,
    pre_flash: float = 0.0,
    film_format: str = "135",
) -> tuple[bytes, dict[str, Any]]:
    """Solve 81-band photochemical 33^3 LUT and compute coupled physical optics metadata."""
    film = SPECTRAL_FILMS.get(film_stock, SPECTRAL_FILMS["kodak_portra_400"])
    fmt = next((f for f in FILM_FORMATS if f["id"] == film_format), FILM_FORMATS[1])
    fmt_scale = float(fmt["scale"])

    valid_processes = {"c41", "ecn2", "e6", "push1", "push2", "pull1"}
    valid_media = {"kodak_endura", "fuji_crystal", "kodak_2383", "frontier_sp3000", "noritsu_hs1800", "clean_scan"}
    proc_clean = process if process in valid_processes else "c41"
    med_clean = print_medium if print_medium in valid_media else "kodak_endura"

    # Quantize continuous sliders so LRU cache hits cleanly during rapid scrubbing
    bb_q = int(round(max(0.0, min(100.0, float(bleach_bypass)))))
    exp_q = int(round(max(-2.5, min(2.5, float(enlarger_exp))) * 100))
    fy_q = int(round(max(-60.0, min(60.0, float(filter_yellow))) * 100))
    fm_q = int(round(max(-60.0, min(60.0, float(filter_magenta))) * 100))
    fc_q = int(round(max(-60.0, min(60.0, float(filter_cyan))) * 100))
    pf_q = int(round(max(0.0, min(50.0, float(pre_flash))) * 10))

    lut_bytes = _cached_solve_lut33(
        film.id,
        proc_clean,
        bb_q,
        med_clean,
        exp_q,
        fy_q,
        fm_q,
        fc_q,
        pf_q,
    )

    push_grain_mul = 1.45 if proc_clean == "push1" else 1.95 if proc_clean == "push2" else 0.85 if proc_clean == "pull1" else 1.0
    rec_grain = int(round(min(85.0, film.base_grain * push_grain_mul * (0.55 + 0.45 * fmt_scale))))
    rec_halation = int(round(min(80.0, film.base_halation * (0.50 + 0.50 * fmt_scale))))

    meta = {
        "lutSize": 33,
        "formatScale": fmt_scale,
        "recommendedGrain": rec_grain,
        "recommendedHalation": rec_halation,
        "recommendedDir": film.base_dir_spatial,
        "isMonochrome": film.kind == "bw",
    }
    return lut_bytes, meta

