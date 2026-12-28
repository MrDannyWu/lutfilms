import type {
  ColorMixerBand,
  CropAspectPresetId,
  CropGeometryConfig,
  DevelopRecipe,
  DodgeBurnConfig,
  FilmFormatId,
  FrameConfig,
  LocalMaskAdjustments,
  LocalMaskLayer,
  LocalMaskType,
  MixerBandId,
  SpectralDarkroomConfig,
  SpotHealPatch,
  ToneCurvesConfig,
  WatermarkGridPosition,
  WatermarkToneMode,
} from '../types';

export const MAX_SPOT_HEAL_PATCHES = 128;

export const MAX_LOCAL_MASK_LAYERS = 8;

export const LOCAL_MASK_TYPE_LABELS: Record<LocalMaskType, string> = {
  linear: '线性渐变',
  radial: '径向椭圆',
  brush: '自由画笔',
  'luma-range': '明度范围',
  'color-range': '色相范围',
};

export function createDefaultLocalMaskAdjustments(): LocalMaskAdjustments {
  return {
    exposure: 0,
    temperature: 0,
    tint: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    saturation: 0,
    clarity: 0,
    dehaze: 0,
    sharpen: 0,
  };
}

export function isLocalMaskAdjustmentsZero(adj: LocalMaskAdjustments): boolean {
  return (
    Math.abs(adj.exposure) < 0.001 &&
    adj.temperature === 0 &&
    adj.tint === 0 &&
    adj.contrast === 0 &&
    adj.highlights === 0 &&
    adj.shadows === 0 &&
    adj.saturation === 0 &&
    adj.clarity === 0 &&
    adj.dehaze === 0 &&
    adj.sharpen === 0
  );
}

export function createLocalMaskLayer(
  type: LocalMaskType,
  indexHint = 1,
  initHue = 210
): LocalMaskLayer {
  const adj = createDefaultLocalMaskAdjustments();
  // Give intuitive gentle default presets for common studio masks or neutral 0
  return {
    id: `lmask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${LOCAL_MASK_TYPE_LABELS[type]} ${indexHint}`,
    type,
    enabled: true,
    invert: false,
    opacity: 100,

    linearStart: [0.5, 0.14],
    linearEnd: [0.5, 0.54],

    radialCenter: [0.5, 0.46],
    radialRx: 0.28,
    radialRy: 0.28,
    radialAngle: 0,
    radialFeather: 58,

    lumaMin: 0.62,
    lumaMax: 1.0,
    lumaFeather: 0.16,

    colorHue: initHue,
    colorRange: 28,
    colorFeather: 20,
    colorMinChroma: 0.032,

    hasBrushData: false,
    adjustments: adj,
  };
}

export function normalizeLocalMaskLayer(raw: Partial<LocalMaskLayer>, idx = 1): LocalMaskLayer {
  const validTypes: LocalMaskType[] = ['linear', 'radial', 'brush', 'luma-range', 'color-range'];
  const t: LocalMaskType =
    raw.type && validTypes.includes(raw.type) ? raw.type : 'linear';
  const base = createLocalMaskLayer(t, idx);
  return {
    ...base,
    ...structuredClone(raw),
    type: t,
    opacity: Math.max(0, Math.min(100, Number.isFinite(raw.opacity) ? raw.opacity! : 100)),
    radialRx: Math.max(0.03, Math.min(1.2, Number.isFinite(raw.radialRx) ? raw.radialRx! : 0.28)),
    radialRy: Math.max(0.03, Math.min(1.2, Number.isFinite(raw.radialRy) ? raw.radialRy! : 0.28)),
    radialFeather: Math.max(0, Math.min(100, Number.isFinite(raw.radialFeather) ? raw.radialFeather! : 58)),
    lumaMin: Math.max(0, Math.min(1, Number.isFinite(raw.lumaMin) ? raw.lumaMin! : 0.62)),
    lumaMax: Math.max(0, Math.min(1, Number.isFinite(raw.lumaMax) ? raw.lumaMax! : 1.0)),
    lumaFeather: Math.max(0.01, Math.min(0.5, Number.isFinite(raw.lumaFeather) ? raw.lumaFeather! : 0.16)),
    adjustments: {
      ...base.adjustments,
      ...(raw.adjustments ? structuredClone(raw.adjustments) : {}),
    },
  };
}

export const FILM_FORMAT_SCALE_MAP: Record<FilmFormatId, number> = {
  half135: 1.42,
  '135': 1.00,
  '645': 0.64,
  '6x6': 0.60,
  '6x7': 0.51,
  '4x5': 0.28,
};

export function createDefaultSpectralConfig(): SpectralDarkroomConfig {
  return {
    enabled: false,
    filmStock: 'kodak_portra_400',
    process: 'c41',
    bleachBypass: 0,
    printMedium: 'kodak_endura',
    enlargerExp: 0,
    filterYellow: 0,
    filterMagenta: 0,
    filterCyan: 0,
    preFlash: 0,
    dirCoupler: 38,
    filmFormat: '135',
  };
}

export const MIXER_BAND_ORDER: MixerBandId[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
];

export const MIXER_BAND_META: Record<MixerBandId, { label: string; centerHue: number; color: string }> = {
  red: { label: '红 Red', centerHue: 26, color: '#c84b47' },
  orange: { label: '橙 Orange', centerHue: 56, color: '#d47d3b' },
  yellow: { label: '黄 Yellow', centerHue: 96, color: '#cbb13c' },
  green: { label: '绿 Green', centerHue: 142, color: '#4d9b5d' },
  aqua: { label: '青 Aqua', centerHue: 196, color: '#3e969e' },
  blue: { label: '蓝 Blue', centerHue: 254, color: '#476fb8' },
  purple: { label: '紫 Purple', centerHue: 298, color: '#7d59b0' },
  magenta: { label: '洋红 Magenta', centerHue: 338, color: '#b34e88' },
};

export function createEmptyMixer(): Record<MixerBandId, ColorMixerBand> {
  return {
    red: { hue: 0, chroma: 0, lightness: 0 },
    orange: { hue: 0, chroma: 0, lightness: 0 },
    yellow: { hue: 0, chroma: 0, lightness: 0 },
    green: { hue: 0, chroma: 0, lightness: 0 },
    aqua: { hue: 0, chroma: 0, lightness: 0 },
    blue: { hue: 0, chroma: 0, lightness: 0 },
    purple: { hue: 0, chroma: 0, lightness: 0 },
    magenta: { hue: 0, chroma: 0, lightness: 0 },
  };
}

export function createIdentityCurves(): ToneCurvesConfig {
  return {
    master: [[0, 0], [1, 1]],
    red: [[0, 0], [1, 1]],
    green: [[0, 0], [1, 1]],
    blue: [[0, 0], [1, 1]],
  };
}

export function isCurvesIdentity(curves: ToneCurvesConfig): boolean {
  const check = (pts: Array<[number, number]>) =>
    pts.length === 2 &&
    Math.abs(pts[0][0]) < 1e-3 &&
    Math.abs(pts[0][1]) < 1e-3 &&
    Math.abs(pts[1][0] - 1) < 1e-3 &&
    Math.abs(pts[1][1] - 1) < 1e-3;
  return check(curves.master) && check(curves.red) && check(curves.green) && check(curves.blue);
}

/**
 * Fritsch-Carlson Monotone Cubic Hermite Spline evaluator -> 256 samples in [0, 1].
 * Guarantees zero overshoot/oscillation on high-slope photographic S-curves.
 */
export function evaluateMonotoneSpline256(points: Array<[number, number]>): Float32Array {
  const lut = new Float32Array(256);
  const sorted = [...points]
    .map(([x, y]): [number, number] => [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))])
    .sort((a, b) => a[0] - b[0]);

  // Deduplicate nearly identical x knots
  const knots: Array<[number, number]> = [];
  for (const pt of sorted) {
    if (knots.length > 0 && Math.abs(pt[0] - knots[knots.length - 1][0]) < 0.004) {
      knots[knots.length - 1] = pt;
    } else {
      knots.push(pt);
    }
  }

  if (knots.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i / 255;
    return lut;
  }
  if (knots.length === 1) {
    lut.fill(knots[0][1]);
    return lut;
  }

  const n = knots.length;
  const dx = new Array<number>(n - 1);
  const secant = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-5, knots[i + 1][0] - knots[i][0]);
    secant[i] = (knots[i + 1][1] - knots[i][1]) / dx[i];
  }

  const m = new Array<number>(n);
  m[0] = secant[0];
  m[n - 1] = secant[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (secant[i - 1] * secant[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (secant[i - 1] + secant[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity constraint
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(secant[i]) < 1e-6) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / secant[i];
      const beta = m[i + 1] / secant[i];
      const hyp = Math.hypot(alpha, beta);
      if (hyp > 3.0) {
        const tau = 3.0 / hyp;
        m[i] = tau * alpha * secant[i];
        m[i + 1] = tau * beta * secant[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= knots[0][0]) {
      lut[i] = knots[0][1];
      continue;
    }
    if (x >= knots[n - 1][0]) {
      lut[i] = knots[n - 1][1];
      continue;
    }
    while (seg < n - 2 && x > knots[seg + 1][0]) {
      seg++;
    }
    const h = dx[seg];
    const t = (x - knots[seg][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * knots[seg][1] + h10 * h * m[seg] + h01 * knots[seg + 1][1] + h11 * h * m[seg + 1];
    lut[i] = Math.max(0, Math.min(1, y));
  }
  return lut;
}

export function buildCurvesTexture256(curves: ToneCurvesConfig): Float32Array {
  const m = evaluateMonotoneSpline256(curves.master);
  const r = evaluateMonotoneSpline256(curves.red);
  const g = evaluateMonotoneSpline256(curves.green);
  const b = evaluateMonotoneSpline256(curves.blue);
  const packed = new Float32Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    packed[i * 4 + 0] = r[i];
    packed[i * 4 + 1] = g[i];
    packed[i * 4 + 2] = b[i];
    packed[i * 4 + 3] = m[i];
  }
  return packed;
}

export function createDefaultDodgeBurnConfig(): DodgeBurnConfig {
  return {
    enabled: false,
    gndEnabled: false,
    gndStops: -1.0,
    gndPosition: 42,
    gndSoftness: 45,
    gndAngle: 0,
    gndWarmth: 0,

    radialEnabled: false,
    radialStops: 0.65,
    radialCenter: [0.5, 0.45],
    radialInner: 20,
    radialOuter: 62,
    radialInvert: false,

    brushEnabled: true,
  };
}

export const CROP_ASPECT_PRESETS: Array<{
  id: CropAspectPresetId;
  label: string;
  baseRatio: number | null; // null = free, 0 = original upright ratio
}> = [
  { id: 'free', label: '自由', baseRatio: null },
  { id: 'original', label: '原比例', baseRatio: 0 },
  { id: '3:2', label: '3:2', baseRatio: 3 / 2 },
  { id: '4:5', label: '4:5', baseRatio: 4 / 5 },
  { id: '1:1', label: '1:1', baseRatio: 1 },
  { id: '16:9', label: '16:9', baseRatio: 16 / 9 },
  { id: '4:3', label: '4:3', baseRatio: 4 / 3 },
  { id: '65:24', label: 'XPAN 65:24', baseRatio: 65 / 24 },
  { id: '6:7', label: '6×7', baseRatio: 7 / 6 },
  { id: '2.39:1', label: '2.39:1', baseRatio: 2.39 },
];

export function createDefaultGeometryConfig(): CropGeometryConfig {
  return {
    rotate90: 0,
    flipH: false,
    flipV: false,
    straighten: 0,
    aspectPreset: 'free',
    aspectPortrait: false,
    cropX: 0,
    cropY: 0,
    cropW: 1,
    cropH: 1,
  };
}

export function isGeometryIdentity(g?: CropGeometryConfig | null): boolean {
  if (!g) return true;
  return (
    g.rotate90 === 0 &&
    !g.flipH &&
    !g.flipV &&
    Math.abs(g.straighten) < 0.01 &&
    g.cropX <= 0.0005 &&
    g.cropY <= 0.0005 &&
    g.cropW >= 0.9995 &&
    g.cropH >= 0.9995
  );
}

export function getUprightDimensions(
  srcW: number,
  srcH: number,
  rotate90: 0 | 1 | 2 | 3 = 0
): { width: number; height: number; aspect: number } {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const swapped = rotate90 === 1 || rotate90 === 3;
  const width = swapped ? safeH : safeW;
  const height = swapped ? safeW : safeH;
  return { width, height, aspect: width / height };
}

/**
 * Exact closed-form inscribed zoom factor k(theta, A) so rotating a frame of aspect A by theta
 * leaves zero black corners for any sub-crop inside [0, 1]^2.
 */
export function computeStraightenInscribedZoom(straightenDeg: number, uprightAspect: number): number {
  const rad = (Math.min(45, Math.abs(straightenDeg)) * Math.PI) / 180;
  if (rad < 1e-5) return 1.0;
  const safeA = Math.max(0.1, uprightAspect);
  const maxAxisRatio = Math.max(safeA, 1 / safeA);
  return Math.cos(rad) + Math.sin(rad) * maxAxisRatio;
}

export function resolveCropTargetAspect(
  preset: CropAspectPresetId,
  uprightAspect: number,
  aspectPortrait: boolean
): number | null {
  if (preset === 'free') return null;
  if (preset === 'original') {
    return aspectPortrait ? 1 / Math.max(0.05, uprightAspect) : Math.max(0.05, uprightAspect);
  }
  const found = CROP_ASPECT_PRESETS.find((p) => p.id === preset);
  if (!found || !found.baseRatio) return null;
  if (preset === '1:1') return 1;
  return aspectPortrait ? 1 / found.baseRatio : found.baseRatio;
}

export function computeAspectLockedCropRect(
  uprightAspect: number,
  targetAspect: number,
  anchorCenter?: [number, number],
  scaleHint?: number
): { cropX: number; cropY: number; cropW: number; cropH: number } {
  const rel = Math.max(0.05, targetAspect) / Math.max(0.05, uprightAspect);
  const maxW = rel >= 1 ? 1 : rel;
  const maxH = rel >= 1 ? 1 / rel : 1;
  const scale = scaleHint !== undefined ? Math.max(0.08, Math.min(1, scaleHint)) : 1;
  const cropW = maxW * scale;
  const cropH = maxH * scale;
  const cx = anchorCenter ? anchorCenter[0] : 0.5;
  const cy = anchorCenter ? anchorCenter[1] : 0.5;
  const cropX = Math.max(0, Math.min(1 - cropW, cx - cropW * 0.5));
  const cropY = Math.max(0, Math.min(1 - cropH, cy - cropH * 0.5));
  return { cropX, cropY, cropW, cropH };
}

export function getCroppedOutputDimensions(
  srcW: number,
  srcH: number,
  geometry?: CropGeometryConfig | null,
  bypassCrop = false
): { width: number; height: number; uprightW: number; uprightH: number; uprightAspect: number } {
  const g = geometry ?? createDefaultGeometryConfig();
  const up = getUprightDimensions(srcW, srcH, g.rotate90);
  if (bypassCrop) {
    return {
      width: up.width,
      height: up.height,
      uprightW: up.width,
      uprightH: up.height,
      uprightAspect: up.aspect,
    };
  }
  const cw = Math.max(0.05, Math.min(1, g.cropW));
  const ch = Math.max(0.05, Math.min(1, g.cropH));
  return {
    width: Math.max(16, Math.round(up.width * cw)),
    height: Math.max(16, Math.round(up.height * ch)),
    uprightW: up.width,
    uprightH: up.height,
    uprightAspect: up.aspect,
  };
}

export function createDefaultRecipe(): DevelopRecipe {
  return {
    profileId: 'none',
    profileStrength: 100,
    outputGamut: 'srgb',
    spectral: createDefaultSpectralConfig(),
    geometry: createDefaultGeometryConfig(),
    dodgeBurn: createDefaultDodgeBurnConfig(),
    localMasks: [],
    spotHeals: [],

    exposure: 0,
    temperature: 0,
    tint: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,

    toe: 0,
    slope: 0,
    shoulder: 0,
    matteFade: 0,
    curves: createIdentityCurves(),

    clarity: 0,
    dehaze: 0,
    sharpenAmount: 0,
    sharpenRadius: 1.0,
    sharpenMasking: 25,
    lumaDenoise: 0,
    chromaDenoise: 0,
    vibrance: 0,
    saturation: 0,
    skinProtection: 0,

    calRedHue: 0,
    calRedSat: 0,
    calGreenHue: 0,
    calGreenSat: 0,
    calBlueHue: 0,
    calBlueSat: 0,

    mixer: createEmptyMixer(),

    shadowsWheel: { hue: 215, sat: 0, luma: 0 },
    midtonesWheel: { hue: 45, sat: 0, luma: 0 },
    highlightsWheel: { hue: 52, sat: 0, luma: 0 },
    gradingBalance: 0,

    selective: {
      enabled: false,
      targets: [{ id: 'green', label: '翠绿 / 植被', hue: 142, range: 38 }],
      feather: 22,
      minChroma: 0.036,
      keptChromaBoost: 12,
      keptLightness: 2,
      excludeSkin: false,
      bwRedWeight: 0.36,
      bwGreenWeight: 0.52,
      bwBlueWeight: 0.12,
      bwContrast: 20,
      bwToneHue: 55,
      bwToneStrength: 0,

      spatialMode: 'global',
      radialCenter: [0.5, 0.5],
      radialInner: 28,
      radialOuter: 68,
      radialInvert: false,
    },

    grainMode: 'color-dye',
    grainAmount: 0,
    grainSize: 34,
    grainRoughness: 46,
    grainColorAmount: 48,

    halationAmount: 0,
    halationThreshold: 76,
    halationRadius: 34,

    bloomAmount: 0,
    bloomThreshold: 72,
    bloomRadius: 42,

    vignetteAmount: 0,
    vignetteMidpoint: 52,

    swirlBokeh: 0,
    catsEyeVignette: 0,
    chromaticAberration: 0,
    anamorphicStreak: 0,
    anamorphicTint: 'cyan',
    tiltShiftAmount: 0,
    tiltShiftY: 50,
    tiltShiftWidth: 26,
    tiltShiftAngle: 0,

    lightLeakAmount: 0,
    lightLeakStyle: 'warm-amber',
    lightLeakSeed: 1,
    firstFrameBurn: 0,
    filmDustAmount: 0,
  };
}

export function normalizeDevelopRecipe(partial?: Partial<DevelopRecipe> | null): DevelopRecipe {
  const def = createDefaultRecipe();
  if (!partial) return def;
  const rawGeom = partial.geometry ? structuredClone(partial.geometry) : undefined;
  const rotRaw = rawGeom?.rotate90 ?? 0;
  const rot: 0 | 1 | 2 | 3 = rotRaw === 1 || rotRaw === 2 || rotRaw === 3 ? rotRaw : 0;
  const cw = Math.max(0.05, Math.min(1, Number.isFinite(rawGeom?.cropW) ? rawGeom!.cropW : 1));
  const ch = Math.max(0.05, Math.min(1, Number.isFinite(rawGeom?.cropH) ? rawGeom!.cropH : 1));
  const cx = Math.max(0, Math.min(1 - cw, Number.isFinite(rawGeom?.cropX) ? rawGeom!.cropX : 0));
  const cy = Math.max(0, Math.min(1 - ch, Number.isFinite(rawGeom?.cropY) ? rawGeom!.cropY : 0));
  const straighten = Math.max(
    -45,
    Math.min(45, Number.isFinite(rawGeom?.straighten) ? rawGeom!.straighten : 0)
  );

  return {
    ...def,
    ...structuredClone(partial),
    dehaze: Number.isFinite(partial.dehaze) ? Math.max(-50, Math.min(100, partial.dehaze!)) : 0,
    sharpenAmount: Number.isFinite(partial.sharpenAmount)
      ? Math.max(0, Math.min(150, partial.sharpenAmount!))
      : 0,
    sharpenRadius: Number.isFinite(partial.sharpenRadius)
      ? Math.max(0.5, Math.min(3.0, partial.sharpenRadius!))
      : 1.0,
    sharpenMasking: Number.isFinite(partial.sharpenMasking)
      ? Math.max(0, Math.min(100, partial.sharpenMasking!))
      : 25,
    lumaDenoise: Number.isFinite(partial.lumaDenoise)
      ? Math.max(0, Math.min(100, partial.lumaDenoise!))
      : 0,
    chromaDenoise: Number.isFinite(partial.chromaDenoise)
      ? Math.max(0, Math.min(100, partial.chromaDenoise!))
      : 0,
    geometry: {
      ...def.geometry,
      ...(rawGeom ?? {}),
      rotate90: rot,
      straighten,
      cropX: cx,
      cropY: cy,
      cropW: cw,
      cropH: ch,
    },
    spectral: {
      ...def.spectral,
      ...(partial.spectral ? structuredClone(partial.spectral) : {}),
    },
    dodgeBurn: {
      ...def.dodgeBurn,
      ...(partial.dodgeBurn ? structuredClone(partial.dodgeBurn) : {}),
    },
    localMasks: Array.isArray(partial.localMasks)
      ? partial.localMasks
          .slice(0, MAX_LOCAL_MASK_LAYERS)
          .map((m, i) => normalizeLocalMaskLayer(m, i + 1))
      : [],
    spotHeals: Array.isArray(partial.spotHeals)
      ? partial.spotHeals
          .slice(0, MAX_SPOT_HEAL_PATCHES)
          .filter((sp): sp is SpotHealPatch => Boolean(sp && Number.isFinite(sp.tx) && Number.isFinite(sp.ty)))
          .map((sp, idx) => ({
            id: typeof sp.id === 'string' && sp.id ? sp.id : `spot-${idx + 1}`,
            tx: Math.max(0.002, Math.min(0.998, sp.tx)),
            ty: Math.max(0.002, Math.min(0.998, sp.ty)),
            sx: Math.max(0.002, Math.min(0.998, Number.isFinite(sp.sx) ? sp.sx : sp.tx)),
            sy: Math.max(0.002, Math.min(0.998, Number.isFinite(sp.sy) ? sp.sy : sp.ty)),
            radius: Math.max(0.003, Math.min(0.14, Number.isFinite(sp.radius) ? sp.radius : 0.016)),
            feather: Math.max(0, Math.min(100, Number.isFinite(sp.feather) ? sp.feather : 68)),
            mode: sp.mode === 'clone' ? 'clone' : 'heal',
          }))
      : [],
    selective: {
      ...def.selective,
      ...(partial.selective ? structuredClone(partial.selective) : {}),
    },
    mixer: {
      ...def.mixer,
      ...(partial.mixer ? structuredClone(partial.mixer) : {}),
    },
    curves: {
      ...def.curves,
      ...(partial.curves ? structuredClone(partial.curves) : {}),
    },
  };
}

export function createDefaultFrame(): FrameConfig {
  return {
    enabled: false,
    styleId: 'classic-bar',
    brandLogo: 'fujifilm',
    // Default false so importing a Sony/Leica/Canon/iPhone photo automatically matches its real camera brand!
    syncBrandWithProfile: false,
    logoColorMode: 'authentic',
    logoScale: 100,
    aspectRatio: 'original',
    paperStock: 'pure-white',
    fontVoice: 'sans',
    borderScale: 100,
    shadowIntensity: 48,
    innerHairline: true,
    showPalette: true,
    showDateStamp: false,

    partnerPhotoId: '',

    customStampUrl: '',
    stampScale: 100,
    stampOpacity: 88,
    stampPosition: 'bar-right',

    watermarkEnabled: false,
    watermarkUrl: '',
    watermarkPosition: 'bottom-right' as WatermarkGridPosition,
    watermarkScale: 100,
    watermarkOpacity: 82,
    watermarkMarginX: 4,
    watermarkMarginY: 4,
    watermarkTone: 'original' as WatermarkToneMode,

    cameraText: '',
    lensText: '',
    focalText: '',
    apertureText: '',
    shutterText: '',
    isoText: '',
    photographer: '',
    captionText: '',
    dateText: '',
    stampText: '',
    manualOverrides: {},
  };
}

export function srgbToLinear(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function linearSrgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));

  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

export function oklabToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

export function srgbPixelToOklch(r255: number, g255: number, b255: number): { L: number; C: number; h: number } {
  const lr = srgbToLinear(r255 / 255);
  const lg = srgbToLinear(g255 / 255);
  const lb = srgbToLinear(b255 / 255);
  const [L, a, b] = linearSrgbToOklab(lr, lg, lb);
  const C = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { L, C, h };
}

export function angularDistanceDeg(a: number, b: number): number {
  const d = ((a - b + 180) % 360 + 360) % 360 - 180;
  return Math.abs(d);
}

export function buildCameraCalibrationMatrix(
  rHue: number,
  rSat: number,
  gHue: number,
  gSat: number,
  bHue: number,
  bSat: number
): Float32Array {
  const rh = (rHue / 100) * 0.22;
  const gh = (gHue / 100) * 0.22;
  const bh = (bHue / 100) * 0.22;

  const rs = 1 + (rSat / 100) * 0.38;
  const gs = 1 + (gSat / 100) * 0.38;
  const bs = 1 + (bSat / 100) * 0.38;

  let r_r = 1.0, r_g = Math.max(-0.25, rh), r_b = Math.max(-0.25, -rh * 0.7);
  let g_r = Math.max(-0.25, -gh * 0.75), g_g = 1.0, g_b = Math.max(-0.25, gh * 0.85);
  let b_r = Math.max(-0.25, bh * 0.65), b_g = Math.max(-0.25, -bh * 0.85), b_b = 1.0;

  r_r = 1 / 3 + (r_r - 1 / 3) * rs;
  g_r = 1 / 3 + (g_r - 1 / 3) * rs;
  b_r = 1 / 3 + (b_r - 1 / 3) * rs;

  r_g = 1 / 3 + (r_g - 1 / 3) * gs;
  g_g = 1 / 3 + (g_g - 1 / 3) * gs;
  b_g = 1 / 3 + (b_g - 1 / 3) * gs;

  r_b = 1 / 3 + (r_b - 1 / 3) * bs;
  g_b = 1 / 3 + (g_b - 1 / 3) * bs;
  b_b = 1 / 3 + (b_b - 1 / 3) * bs;

  const sumR = r_r + g_r + b_r || 1;
  const sumG = r_g + g_g + b_g || 1;
  const sumB = r_b + g_b + b_b || 1;

  return new Float32Array([
    r_r / sumR, r_g / sumG, r_b / sumB,
    g_r / sumR, g_g / sumG, g_b / sumB,
    b_r / sumR, b_g / sumG, b_b / sumB,
  ]);
}

export function buildBradfordWhiteBalanceGains(temperature: number, tint: number): [number, number, number] {
  const t = temperature / 100;
  const m = tint / 100;

  const rGain = Math.exp(t * 0.36 + m * 0.11);
  const gGain = Math.exp(-m * 0.18);
  const bGain = Math.exp(-t * 0.38 + m * 0.11);

  const luma = 0.2126 * rGain + 0.7152 * gGain + 0.0722 * bGain;
  return [rGain / luma, gGain / luma, bGain / luma];
}

export function parseCubeLutFile(text: string): { size: number; data: Float32Array; title: string } {
  const lines = text.split(/\r?\n/);
  let size3d = 0;
  let size1d = 0;
  let title = 'Imported 3D LUT';
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const triplets: Array<[number, number, number]> = [];

  for (const rawLine of lines) {
    const cleanLine = rawLine.split('#')[0].trim();
    if (!cleanLine) continue;
    const upper = cleanLine.toUpperCase();

    if (upper.startsWith('TITLE')) {
      const quoted = cleanLine.match(/"([^"]+)"/);
      title = quoted ? quoted[1].trim() : cleanLine.slice(5).trim() || title;
      continue;
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const parts = cleanLine.split(/\s+/);
      size3d = parseInt(parts[1], 10);
      continue;
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      const parts = cleanLine.split(/\s+/);
      size1d = parseInt(parts[1], 10);
      continue;
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      const p = cleanLine.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMin = [p[0], p[1], p[2]];
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      const p = cleanLine.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMax = [p[0], p[1], p[2]];
      continue;
    }
    if (upper.startsWith('LUT_1D_INPUT_RANGE') || upper.startsWith('LUT_3D_INPUT_RANGE')) {
      continue;
    }

    const nums = cleanLine.split(/\s+/).map(Number);
    if (nums.length >= 3 && Number.isFinite(nums[0]) && Number.isFinite(nums[1]) && Number.isFinite(nums[2])) {
      triplets.push([nums[0], nums[1], nums[2]]);
    }
  }

  const expected3d = size3d * size3d * size3d;
  if (!size3d || size3d < 2 || size3d > 129) {
    throw new Error('无效的 .cube 文件：未检测到合法的 LUT_3D_SIZE（支持 2³ 至 129³）');
  }

  // Handle combined 1D shaper + 3D LUT .cube files (e.g. DaVinci Resolve / Fujifilm official LUTs)
  let startIdx = 0;
  if (size1d > 0 && triplets.length === size1d + expected3d) {
    startIdx = size1d;
  } else if (triplets.length !== expected3d) {
    throw new Error(`无效的 .cube 3D LUT 节点数量（期望 ${expected3d} 个节点，实际读取 ${triplets.length} 个节点）`);
  }

  const spanR = Math.max(1e-6, domainMax[0] - domainMin[0]);
  const spanG = Math.max(1e-6, domainMax[1] - domainMin[1]);
  const spanB = Math.max(1e-6, domainMax[2] - domainMin[2]);

  const data = new Float32Array(expected3d * 3);
  for (let i = 0; i < expected3d; i++) {
    const [r, g, b] = triplets[startIdx + i];
    data[i * 3 + 0] = (r - domainMin[0]) / spanR;
    data[i * 3 + 1] = (g - domainMin[1]) / spanG;
    data[i * 3 + 2] = (b - domainMin[2]) / spanB;
  }
  return { size: size3d, data, title };
}

/**
 * Resample any N^3 3D LUT (e.g. 17^3, 32^3, 64^3, 65^3) to a canonical target grid (default 33^3)
 * using exact trilinear interpolation so GPU cross-dissolve and IndexedDB vault remain fast & uniform.
 */
export function resampleLut3D(
  srcData: Float32Array,
  srcSize: number,
  dstSize = 33
): Float32Array {
  if (srcSize === dstSize) {
    return srcData;
  }
  const out = new Float32Array(dstSize * dstSize * dstSize * 3);
  const maxSrc = Math.max(1, srcSize - 1);
  const maxDst = Math.max(1, dstSize - 1);
  const strideG = srcSize;
  const strideB = srcSize * srcSize;

  const sample = (ri: number, gi: number, bi: number, ch: number): number =>
    srcData[(bi * strideB + gi * strideG + ri) * 3 + ch];

  let ptr = 0;
  for (let b = 0; b < dstSize; b++) {
    const bf = (b / maxDst) * maxSrc;
    const b0 = Math.min(srcSize - 1, Math.floor(bf));
    const b1 = Math.min(srcSize - 1, b0 + 1);
    const tb = bf - b0;

    for (let g = 0; g < dstSize; g++) {
      const gf = (g / maxDst) * maxSrc;
      const g0 = Math.min(srcSize - 1, Math.floor(gf));
      const g1 = Math.min(srcSize - 1, g0 + 1);
      const tg = gf - g0;

      for (let r = 0; r < dstSize; r++) {
        const rf = (r / maxDst) * maxSrc;
        const r0 = Math.min(srcSize - 1, Math.floor(rf));
        const r1 = Math.min(srcSize - 1, r0 + 1);
        const tr = rf - r0;

        for (let ch = 0; ch < 3; ch++) {
          const c000 = sample(r0, g0, b0, ch);
          const c100 = sample(r1, g0, b0, ch);
          const c010 = sample(r0, g1, b0, ch);
          const c110 = sample(r1, g1, b0, ch);
          const c001 = sample(r0, g0, b1, ch);
          const c101 = sample(r1, g0, b1, ch);
          const c011 = sample(r0, g1, b1, ch);
          const c111 = sample(r1, g1, b1, ch);

          const c00 = c000 + (c100 - c000) * tr;
          const c10 = c010 + (c110 - c010) * tr;
          const c01 = c001 + (c101 - c001) * tr;
          const c11 = c011 + (c111 - c011) * tr;
          const c0 = c00 + (c10 - c00) * tg;
          const c1 = c01 + (c11 - c01) * tg;
          out[ptr++] = c0 + (c1 - c0) * tb;
        }
      }
    }
  }
  return out;
}
