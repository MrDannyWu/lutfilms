import type { DevelopRecipe, FilmProfileSpec } from '../types';
import {
  angularDistanceDeg,
  buildBradfordWhiteBalanceGains,
  buildCameraCalibrationMatrix,
  evaluateMonotoneSpline256,
  linearSrgbToOklab,
  linearToSrgb,
  MIXER_BAND_ORDER,
  oklabToLinearSrgb,
  srgbToLinear,
} from './colorMath';

interface HueAnchorMod {
  centerDeg: number;
  widthDeg: number;
  hueShiftDeg?: number;
  chromaMul?: number;
  lightnessShift?: number;
}

interface FilmCalibrationSpec {
  // 3x3 linear cross-coupling matrix (row-normalized around neutral or subtle film base tint)
  matrix?: [
    number, number, number,
    number, number, number,
    number, number, number,
  ];
  // Sensitometric H-D curve in perceptual lightness L
  blackFloor?: number;      // Dmin lift (0..0.06)
  whiteCeiling?: number;    // Dmax paper ceiling (0.94..1.0)
  contrastGamma?: number;   // S-curve contrast around pivot
  pivot?: number;           // Contrast pivot (default 0.50)
  shoulderKnee?: number;    // Highlight compression strength (0..1)
  toeDensity?: number;      // Shadow density weight (-0.5..+0.8)

  // Global chroma & luminance-coupled chroma envelope
  chromaScale?: number;
  shadowChromaDrop?: number;    // How much chroma compresses in deep shadows
  highlightChromaDrop?: number; // How much chroma rolls off in bright highlights (key to authentic film!)

  // Split-toning emulsion dye cast in OKLab (a, b)
  shadowCast?: [number, number];
  midtoneCast?: [number, number];
  highlightCast?: [number, number];

  // Luminance-coupled hue twist (e.g. Fuji Classic Neg cool shadows / warm midtones)
  shadowHueTwistDeg?: number;

  // Targeted 3D OKLCH lattice warping
  hueMods?: HueAnchorMod[];

  // Monochrome panchromatic mode
  monochrome?: {
    weights: [number, number, number];
    toneAb?: [number, number];
  };
}

const LUT_CACHE = new Map<string, Float32Array>();

function smoothWindow(dist: number, width: number): number {
  if (dist >= width) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / width));
}

const PROVENANCE_CANARY_COORDS: ReadonlyArray<readonly [number, number, number]> = [
  [6, 22, 14],
  [24, 10, 6],
  [10, 26, 18],
  [28, 16, 8],
  [8, 14, 25],
  [20, 6, 22],
  [14, 28, 10],
  [26, 22, 6],
  [5, 18, 27],
  [22, 27, 12],
  [12, 8, 24],
  [27, 12, 19],
  [16, 24, 5],
  [9, 25, 11],
  [25, 8, 17],
  [18, 11, 26],
];

function computeProfileCanaryBit(profileId: string, anchorIdx: number): number {
  let h = 2166136261 ^ anchorIdx;
  const seed = `LUTFILMS:PROFILE:CANARY:DannyWu:${profileId}`;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 3) & 1;
}

function embedProfileProvenanceCanary(
  lut: Float32Array,
  size: number,
  profileId: string,
  isMonochrome: boolean
): void {
  if (size !== 33 || profileId === 'neutral') return;
  for (let i = 0; i < PROVENANCE_CANARY_COORDS.length; i++) {
    const [rx, gy, bz] = PROVENANCE_CANARY_COORDS[i];
    const ptr = ((bz * size + gy) * size + rx) * 3;
    const bit = computeProfileCanaryBit(profileId, i);
    let q = Math.round(lut[ptr] * 100000);
    if ((q & 1) !== bit) {
      q = q < 99998 ? q + 1 : q - 1;
      const snapped = q / 100000;
      lut[ptr] = snapped;
      if (isMonochrome) {
        lut[ptr + 1] = snapped;
        lut[ptr + 2] = snapped;
      }
    }
  }
}

function synthesizeCalibratedLut(id: string, spec: FilmCalibrationSpec, size = 33): Float32Array {
  const cached = LUT_CACHE.get(id);
  if (cached) return cached;

  const total = size * size * size;
  const out = new Float32Array(total * 3);

  const mat = spec.matrix ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const blackFloor = spec.blackFloor ?? 0;
  const whiteCeil = spec.whiteCeiling ?? 1;
  const gamma = spec.contrastGamma ?? 1.0;
  const pivot = spec.pivot ?? 0.50;
  const shoulder = spec.shoulderKnee ?? 0.25;
  const toe = spec.toeDensity ?? 0;
  const chromaScale = spec.chromaScale ?? 1.0;
  const shDrop = spec.shadowChromaDrop ?? 0.18;
  const hiDrop = spec.highlightChromaDrop ?? 0.28;
  const shCast = spec.shadowCast ?? [0, 0];
  const midCast = spec.midtoneCast ?? [0, 0];
  const hiCast = spec.highlightCast ?? [0, 0];
  const shTwistRad = ((spec.shadowHueTwistDeg ?? 0) * Math.PI) / 180;
  const hueMods = spec.hueMods ?? [];

  let ptr = 0;
  // WebGL 3D texture memory layout: R varies fastest (x), then G (y), then B (z) — matches standard .cube!
  for (let bz = 0; bz < size; bz++) {
    const sb = bz / (size - 1);
    for (let gy = 0; gy < size; gy++) {
      const sg = gy / (size - 1);
      for (let rx = 0; rx < size; rx++) {
        const sr = rx / (size - 1);

        let lr = srgbToLinear(sr);
        let lg = srgbToLinear(sg);
        let lb = srgbToLinear(sb);

        if (spec.monochrome) {
          const w = spec.monochrome.weights;
          const monoSrgb = Math.max(0, Math.min(1, sr * w[0] + sg * w[1] + sb * w[2]));
          const monoLin = srgbToLinear(monoSrgb);
          lr = monoLin;
          lg = monoLin;
          lb = monoLin;
        } else {
          const mr = Math.max(0, mat[0] * lr + mat[1] * lg + mat[2] * lb);
          const mg = Math.max(0, mat[3] * lr + mat[4] * lg + mat[5] * lb);
          const mb = Math.max(0, mat[6] * lr + mat[7] * lg + mat[8] * lb);
          lr = mr;
          lg = mg;
          lb = mb;
        }

        let [L, a, b] = linearSrgbToOklab(lr, lg, lb);
        let C = Math.hypot(a, b);
        let hRad = Math.atan2(b, a);
        const hDeg = ((hRad * 180) / Math.PI + 360) % 360;

        // 1. 3D Hue-Dependent Lightness, Chroma & Hue Lattice Warping
        if (!spec.monochrome && hueMods.length > 0 && C > 0.004) {
          const cGate = Math.min(1, C / 0.045);
          let dH = 0;
          let cMul = 1;
          let dL = 0;
          for (const mod of hueMods) {
            const dist = angularDistanceDeg(hDeg, mod.centerDeg);
            const w = smoothWindow(dist, mod.widthDeg) * cGate;
            if (w > 0) {
              if (mod.hueShiftDeg) dH += ((mod.hueShiftDeg * Math.PI) / 180) * w;
              if (mod.chromaMul !== undefined) cMul += (mod.chromaMul - 1) * w;
              if (mod.lightnessShift) dL += mod.lightnessShift * w * Math.min(1, C * 5.2);
            }
          }
          hRad += dH;
          C *= Math.max(0, cMul);
          L = Math.max(0, Math.min(1, L + dL));
        }

        // 2. Sensitometric H-D Tone Curve (Contrast Slope + Shadow Toe + Highlight Shoulder)
        if (Math.abs(gamma - 1.0) > 0.001) {
          if (L <= pivot) {
            L = pivot * Math.pow(Math.max(0, L / Math.max(pivot, 0.01)), gamma);
          } else {
            L = 1 - (1 - pivot) * Math.pow(Math.max(0, (1 - L) / Math.max(1 - pivot, 0.01)), gamma);
          }
        }

        if (Math.abs(toe) > 0.001) {
          const tMask = Math.pow(Math.max(0, 1 - L / 0.55), 1.8);
          L = Math.max(0, Math.min(1, L - toe * 0.085 * tMask * L * 2.2));
        }

        if (shoulder > 0.001 && L > 0.60) {
          const t = (L - 0.60) / 0.40;
          const comp = t / (1 + shoulder * 0.62 * t * (1 - 0.32 * t)) * (1 + shoulder * 0.62 * 0.68);
          L = 0.60 + 0.40 * Math.min(1, comp);
        }

        L = blackFloor + L * (whiteCeil - blackFloor);
        L = Math.max(0, Math.min(1, L));

        // 3. Luminance-Coupled Chroma Compression (authentic film highlight/shadow roll-off)
        if (spec.monochrome) {
          const tone = spec.monochrome.toneAb ?? [0, 0];
          const midWeight = Math.sin(Math.PI * Math.max(0, Math.min(1, L)));
          a = tone[0] * midWeight;
          b = tone[1] * midWeight;
        } else {
          const shEnv = 1 - shDrop * 0.72 * Math.pow(Math.max(0, 1 - L / 0.30), 1.7);
          const hiEnv = 1 - hiDrop * 0.72 * Math.pow(Math.max(0, (L - 0.74) / 0.26), 1.6);
          const richScale = id === 'neutral' ? chromaScale : chromaScale * 1.13;
          C *= richScale * Math.max(0.22, shEnv * hiEnv);

          if (Math.abs(shTwistRad) > 0.001) {
            const shW = Math.pow(Math.max(0, 1 - L / 0.48), 1.4);
            hRad += shTwistRad * shW;
          }

          a = C * Math.cos(hRad);
          b = C * Math.sin(hRad);

          // Emulsion dye split-toning (guarded at pure white & pure black)
          const neutralGuard = Math.min(1, L / 0.06) * Math.min(1, (1 - L) / 0.05);
          const wSh = Math.pow(Math.max(0, 1 - L / 0.48), 1.5);
          const wHi = Math.pow(Math.max(0, (L - 0.52) / 0.48), 1.5);
          const wMid = Math.max(0, 1 - wSh - wHi);

          a += (wSh * shCast[0] + wMid * midCast[0] + wHi * hiCast[0]) * neutralGuard;
          b += (wSh * shCast[1] + wMid * midCast[1] + wHi * hiCast[1]) * neutralGuard;
        }

        const [or, og, ob] = oklabToLinearSrgb(L, a, b);
        out[ptr++] = linearToSrgb(or);
        out[ptr++] = linearToSrgb(og);
        out[ptr++] = linearToSrgb(ob);
      }
    }
  }

  embedProfileProvenanceCanary(out, size, id, Boolean(spec.monochrome));
  LUT_CACHE.set(id, out);
  return out;
}

interface BlackGoldSpec {
  goldHueDeg: number;         // e.g. 72 = 24K Gold, 78 = Champagne, 59 = Burnished Amber
  goldPurity: number;         // Chroma multiplier for converged warm gold
  coolResidualChroma: number; // 0 = pure obsidian monochrome, 0.14 = subtle cold gunmetal/steel
  coolHueDeg: number;         // e.g. 244 = deep midnight tungsten-steel
  dayToNightStrength: number; // 0.15 = Night enhancer, 1.0 = Full Day-to-Night sky/ambient extinction!
  blackFloor: number;
  contrastPower: number;
  highlightGoldGlow: number;  // Golden sheen injected into bright highlights
}

function synthesizeBlackGoldLut(id: string, spec: BlackGoldSpec, size = 33): Float32Array {
  const cached = LUT_CACHE.get(id);
  if (cached) return cached;

  const out = new Float32Array(size * size * size * 3);
  const goldRad = (spec.goldHueDeg * Math.PI) / 180;
  const coolRad = (spec.coolHueDeg * Math.PI) / 180;
  const d2n = spec.dayToNightStrength;

  let ptr = 0;
  for (let bz = 0; bz < size; bz++) {
    const sb = bz / (size - 1);
    for (let gy = 0; gy < size; gy++) {
      const sg = gy / (size - 1);
      for (let rx = 0; rx < size; rx++) {
        const sr = rx / (size - 1);

        const lr = srgbToLinear(sr);
        const lg = srgbToLinear(sg);
        const lb = srgbToLinear(sb);

        let [L, a, b] = linearSrgbToOklab(lr, lg, lb);
        const origC = Math.hypot(a, b);
        const hDeg = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

        // 1. Spectral Classification: Warm (Red..Orange..Yellow) vs Foliage vs Sky/Cyan/Blue
        const distWarm = angularDistanceDeg(hDeg, 62);
        const warmHueMask = smoothWindow(distWarm, 62); // Covers 0°..124° smoothly
        const chromaGate = Math.min(1, origC / 0.032);
        const warmWeight = warmHueMask * chromaGate;

        const distSky = angularDistanceDeg(hDeg, 236);
        const skyWeight = smoothWindow(distSky, 64) * Math.min(1, origC / 0.025);

        const distFoliage = angularDistanceDeg(hDeg, 145);
        const foliageWeight = smoothWindow(distFoliage, 42) * Math.min(1, origC / 0.028);

        // 2. Day-to-Night Spectral Extinction (turns bright blue/cyan skies & green daylight into dark nocturnal obsidian!)
        if (d2n > 0.01) {
          // Blue/cyan sky drops up to 68% in lightness so daytime sky becomes deep midnight obsidian!
          const skyDarken = 1 - d2n * 0.68 * skyWeight * (0.35 + 0.65 * L);
          // Green foliage drops into nocturnal shadow unless warm sunlit yellow-green
          const foliageDarken = 1 - d2n * 0.48 * foliageWeight * (1 - warmWeight * 0.65);
          L *= Math.max(0.10, skyDarken * foliageDarken);

          // Nocturnal low-key ambient pull: compresses neutral overcast midtones while preserving bright light sources & gold!
          const lightProtect = Math.max(warmWeight * 0.72, Math.pow(Math.max(0, (L - 0.58) / 0.42), 1.35));
          const nocturnalCurve = Math.pow(Math.max(0, L), 1 + d2n * 0.62);
          L = nocturnalCurve * (1 - lightProtect * 0.55) + L * (lightProtect * 0.55);
        } else {
          // Standard night enhancer: gently deepen noisy blue/green night sky & muddy shadows
          L *= 1 - 0.18 * skyWeight - 0.14 * foliageWeight;
        }

        // 3. Obsidian Black-Gold S-Curve Contrast & Warm Luminance Lift
        if (L <= 0.52) {
          L = 0.52 * Math.pow(Math.max(0, L / 0.52), spec.contrastPower);
        } else {
          L = 1 - 0.48 * Math.pow(Math.max(0, (1 - L) / 0.48), Math.max(1.0, spec.contrastPower * 0.86));
        }
        // Lift golden emissive signs, windows, car trails & warm highlights
        L = Math.min(1, L + warmWeight * 0.085 * Math.sin(Math.PI * Math.min(1, L)));
        L = spec.blackFloor + L * (0.995 - spec.blackFloor);
        L = Math.max(0, Math.min(1, L));

        // 4. Dual-Pole Chromatic Convergence: Obsidian/Cold-Steel Darks + 24K Metallic Gold
        const goldC = origC * spec.goldPurity * (0.65 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.pow(L, 0.75))));
        const goldA = goldC * Math.cos(goldRad);
        const goldB = goldC * Math.sin(goldRad);

        const coolC = origC * spec.coolResidualChroma * (1 - 0.55 * Math.pow(L, 2.0));
        const coolA = coolC * Math.cos(coolRad);
        const coolB = coolC * Math.sin(coolRad);

        a = coolA * (1 - warmWeight) + goldA * warmWeight;
        b = coolB * (1 - warmWeight) + goldB * warmWeight;

        // Inject subtle 24K golden specular sheen into bright neutral streetlamps/headlights/sunlit rims
        if (spec.highlightGoldGlow > 0.001) {
          const specSheen =
            Math.pow(Math.max(0, (L - 0.55) / 0.45), 1.4) *
            (1 - Math.pow(Math.max(0, (L - 0.92) / 0.08), 1.8)) *
            (1 - skyWeight * 0.75);
          a += Math.cos(goldRad) * spec.highlightGoldGlow * specSheen;
          b += Math.sin(goldRad) * spec.highlightGoldGlow * specSheen;
        }

        const [or, og, ob] = oklabToLinearSrgb(L, a, b);
        out[ptr++] = linearToSrgb(Math.max(0, or));
        out[ptr++] = linearToSrgb(Math.max(0, og));
        out[ptr++] = linearToSrgb(Math.max(0, ob));
      }
    }
  }

  LUT_CACHE.set(id, out);
  return out;
}

export const BUILTIN_FILM_PROFILES: FilmProfileSpec[] = [
  // ======================== 0. REFERENCE ========================
  {
    id: 'neutral',
    name: 'Linear Reference',
    subtitle: '零染色光学基准',
    brand: 'neutral',
    brandLogo: 'minimal',
    filmCode: 'OPTICAL STANDARD D65',
    categoryLabel: '基准',
    sceneTags: ['日常', '人像', '风光'],
    description: '不叠加任何胶片染色，仅执行线性空间白平衡与影调校正，适合作为手动调色起点。',
    accentSwatch: ['#3a3a3a', '#7c7c7c', '#d4d4d4'],
    defaultOptics: {
      grainAmount: 0, grainSize: 25, grainRoughness: 35,
      halationAmount: 0, halationThreshold: 80, halationRadius: 30,
      vignetteAmount: 0, toe: 0, shoulder: 10, matteFade: 0, clarity: 0,
    },
    lutSize: 33,
    buildLut: () => synthesizeCalibratedLut('neutral', { shoulderKnee: 0, shadowChromaDrop: 0, highlightChromaDrop: 0 }),
  },

  // ======================== 1. FUJIFILM ========================
  {
    id: 'fuji-reala-ace',
    name: 'REALA ACE · RA',
    subtitle: '富士第四感色层 · 忠实微反差',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM REALA ACE (RA)',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['日常', '人像', '街拍', '风光'],
    description: '承袭 Superia Reala 100 第四青敏乳剂层科学：消除荧光黄绿偏色，中性记忆色精准纯净，暗部硬朗而高光肤色柔顺。',
    accentSwatch: ['#284c63', '#497d64', '#de9b82'],
    defaultOptics: {
      grainAmount: 11, grainSize: 25, grainRoughness: 34,
      halationAmount: 5, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -5, toe: 14, shoulder: 26, matteFade: 1, clarity: 9,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-reala-ace', {
        matrix: [
          1.015, -0.010, -0.005,
          -0.008, 1.016, -0.008,
          -0.006, 0.018, 0.988,
        ],
        blackFloor: 0.008,
        whiteCeiling: 0.996,
        contrastGamma: 1.09,
        pivot: 0.48,
        toeDensity: 0.16,
        shoulderKnee: 0.34,
        chromaScale: 0.95,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.30,
        shadowCast: [-0.0020, -0.0015],
        midtoneCast: [0.0010, 0.0020],
        highlightCast: [0.0005, 0.0035],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +2, chromaMul: 0.98, lightnessShift: -0.010 },
          { centerDeg: 54, widthDeg: 28, hueShiftDeg: -1, chromaMul: 0.95, lightnessShift: +0.018 }, // True porcelain-natural skin
          { centerDeg: 112, widthDeg: 26, hueShiftDeg: +6, chromaMul: 0.88, lightnessShift: -0.008 }, // Suppress fluorescent yellow-green
          { centerDeg: 144, widthDeg: 40, hueShiftDeg: +5, chromaMul: 0.94, lightnessShift: -0.015 }, // Crisp true foliage green
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -4, chromaMul: 1.02, lightnessShift: -0.018 }, // Clean cobalt-cerulean sky
        ],
      }),
  },
  {
    id: 'fuji-classic-neg',
    name: 'CLASSIC Neg.',
    subtitle: '富士经典负片 · Superia',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM CLASSIC NEG.',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['街拍', '日常', '胶片', '人像'],
    description: '标志性明度耦合色彩反差：暗部偏冷调青灰绿、中间调肤色与暖色呈琥珀橘红，层次硬朗立体。',
    accentSwatch: ['#214548', '#c86a4b', '#dfd5c5'],
    defaultOptics: {
      grainAmount: 18, grainSize: 34, grainRoughness: 46,
      halationAmount: 8, halationThreshold: 76, halationRadius: 34,
      vignetteAmount: -10, toe: 16, shoulder: 26, matteFade: 4, clarity: 10,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-classic-neg', {
        matrix: [
          1.03, -0.02, -0.01,
          -0.02, 1.01, 0.01,
          -0.01, 0.04, 0.97,
        ],
        blackFloor: 0.016,
        whiteCeiling: 0.992,
        contrastGamma: 1.15,
        pivot: 0.48,
        toeDensity: 0.22,
        shoulderKnee: 0.42,
        chromaScale: 0.94,
        shadowChromaDrop: 0.24,
        highlightChromaDrop: 0.38,
        shadowCast: [-0.0085, -0.0055],   // Cool cyan-slate shadow undertone
        midtoneCast: [0.0045, 0.0050],    // Warm amber-salmon midtone presence
        highlightCast: [0.0015, 0.0065],  // Soft warm cream highlights
        shadowHueTwistDeg: -8,
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +8, chromaMul: 1.06, lightnessShift: -0.02 },   // Reds -> terracotta/amber-red
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: -3, chromaMul: 0.96, lightnessShift: +0.015 },  // Skin -> clean warm peach
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +14, chromaMul: 0.78, lightnessShift: -0.045 }, // Greens -> deep muted cyan-pine
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -10, chromaMul: 0.88, lightnessShift: -0.03 },  // Blues -> slate cyan-blue
        ],
      }),
  },
  {
    id: 'fuji-classic-chrome',
    name: 'CLASSIC CHROME',
    subtitle: '富士经典正片 · 纪实画报',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM CLASSIC CHROME',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['街拍', '日常', '风光'],
    description: '复刻 20 世纪纪实杂志印刷质感：压低天空与植被彩度，青蓝天空与深橄榄绿沉稳克制，暗部扎实。',
    accentSwatch: ['#2c3e47', '#586950', '#d6cfc2'],
    defaultOptics: {
      grainAmount: 14, grainSize: 30, grainRoughness: 40,
      halationAmount: 4, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -8, toe: 18, shoulder: 24, matteFade: 3, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-classic-chrome', {
        blackFloor: 0.012,
        contrastGamma: 1.13,
        pivot: 0.47,
        toeDensity: 0.28,
        shoulderKnee: 0.36,
        chromaScale: 0.84,
        shadowChromaDrop: 0.28,
        highlightChromaDrop: 0.42,
        shadowCast: [-0.004, -0.003],
        highlightCast: [0.001, 0.0055],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +5, chromaMul: 0.90, lightnessShift: -0.02 },
          { centerDeg: 95, widthDeg: 32, hueShiftDeg: -8, chromaMul: 0.82, lightnessShift: -0.02 },
          { centerDeg: 142, widthDeg: 45, hueShiftDeg: -10, chromaMul: 0.74, lightnessShift: -0.05 }, // Deep bronze-olive foliage
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: -14, chromaMul: 0.78, lightnessShift: -0.035 }, // Cyan-slate documentary sky
        ],
      }),
  },
  {
    id: 'fuji-nostalgic-neg',
    name: 'NOSTALGIC Neg.',
    subtitle: '富士怀旧负片 · 新彩色主义',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM NOSTALGIC NEG.',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['胶片', '日常', '人像', '街拍'],
    description: '致敬 1970 年代美国新彩色摄影：高光泛柔和琥珀暖金，暗部保有浓郁棕褐色彩层次，过渡温润。',
    accentSwatch: ['#4c3528', '#c88746', '#efe0c4'],
    defaultOptics: {
      grainAmount: 16, grainSize: 32, grainRoughness: 42,
      halationAmount: 10, halationThreshold: 75, halationRadius: 36,
      vignetteAmount: -8, toe: 10, shoulder: 32, matteFade: 3, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-nostalgic-neg', {
        blackFloor: 0.014,
        contrastGamma: 1.06,
        pivot: 0.49,
        toeDensity: 0.08,
        shoulderKnee: 0.46,
        chromaScale: 1.04,
        shadowChromaDrop: 0.08, // Preserves rich shadow chroma!
        highlightChromaDrop: 0.30,
        shadowCast: [0.0035, 0.0065],
        midtoneCast: [0.003, 0.0085],
        highlightCast: [0.0025, 0.012], // Signature amber highlight glow
        hueMods: [
          { centerDeg: 56, widthDeg: 32, hueShiftDeg: +4, chromaMul: 1.05, lightnessShift: +0.02 },
          { centerDeg: 96, widthDeg: 34, hueShiftDeg: -6, chromaMul: 1.08, lightnessShift: +0.01 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -8, chromaMul: 0.90, lightnessShift: -0.02 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -8, chromaMul: 0.92, lightnessShift: -0.01 },
        ],
      }),
  },
  {
    id: 'fuji-provia',
    name: 'PROVIA / 标准',
    subtitle: '富士专业反转片基准',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJICHROME PROVIA 100F',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['日常', '人像', '风光'],
    description: '通透自然的反转片基准发色，记忆色还原准确，肤色清透，适合全天候人像与风光。',
    accentSwatch: ['#2c588c', '#4a935a', '#e07a5f'],
    defaultOptics: {
      grainAmount: 8, grainSize: 24, grainRoughness: 32,
      halationAmount: 3, halationThreshold: 82, halationRadius: 26,
      vignetteAmount: -4, toe: 8, shoulder: 18, matteFade: 0, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-provia', {
        contrastGamma: 1.07,
        shoulderKnee: 0.24,
        chromaScale: 1.05,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.22,
        hueMods: [
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +1, chromaMul: 1.0, lightnessShift: +0.015 },
          { centerDeg: 142, widthDeg: 40, hueShiftDeg: +4, chromaMul: 1.06, lightnessShift: -0.01 },
          { centerDeg: 254, widthDeg: 40, hueShiftDeg: -4, chromaMul: 1.08, lightnessShift: -0.015 },
        ],
      }),
  },
  {
    id: 'fuji-velvia',
    name: 'Velvia / 鲜艳',
    subtitle: '富士风光反转片 · 50',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJICHROME VELVIA 50',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['风光', '胶片'],
    description: '传奇高密度风光反转片：深邃黑位、浓郁祖母绿与钴蓝天空、晚霞洋红与绯红层次极具冲击力。',
    accentSwatch: ['#1d3f7a', '#2d7a47', '#c93b3b'],
    defaultOptics: {
      grainAmount: 9, grainSize: 22, grainRoughness: 30,
      halationAmount: 5, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -10, toe: 20, shoulder: 22, matteFade: 0, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-velvia', {
        contrastGamma: 1.18,
        pivot: 0.50,
        toeDensity: 0.30,
        shoulderKnee: 0.28,
        chromaScale: 1.26,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.24,
        shadowCast: [0.002, -0.003],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: -2, chromaMul: 1.14, lightnessShift: -0.02 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +5, chromaMul: 1.18, lightnessShift: -0.035 },
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: -3, chromaMul: 1.20, lightnessShift: -0.04 },
          { centerDeg: 328, widthDeg: 36, hueShiftDeg: +3, chromaMul: 1.15, lightnessShift: -0.01 },
        ],
      }),
  },
  {
    id: 'fuji-eterna',
    name: 'ETERNA / 电影',
    subtitle: '富士宽动态院线胶片',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM ETERNA 250D',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['电影', '人像', '日常'],
    description: '低反差超宽容度电影院线色彩：柔和暗部与绵长高光滚降，克制低饱和，极具叙事静谧感。',
    accentSwatch: ['#32464c', '#7c8d84', '#d8d2c5'],
    defaultOptics: {
      grainAmount: 14, grainSize: 28, grainRoughness: 38,
      halationAmount: 12, halationThreshold: 74, halationRadius: 38,
      vignetteAmount: -6, toe: 6, shoulder: 42, matteFade: 6, clarity: 2,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-eterna', {
        blackFloor: 0.024,
        whiteCeiling: 0.975,
        contrastGamma: 0.94,
        shoulderKnee: 0.54,
        chromaScale: 0.78,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.42,
        shadowCast: [-0.004, -0.002],
        highlightCast: [0.001, 0.005],
      }),
  },
  {
    id: 'fuji-astia',
    name: 'ASTIA / 柔和',
    subtitle: '富士丝滑人像反转片 · 100F',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJICHROME ASTIA 100F (RAP)',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['人像', '日常', '风光'],
    description: '传奇时尚人像反转片：柔化中灰阶反差的同时保留明快饱和的蓝天与花草，肤色呈粉桃透亮质感。',
    accentSwatch: ['#4682b4', '#e8a28e', '#f5ebe2'],
    defaultOptics: {
      grainAmount: 8, grainSize: 22, grainRoughness: 30,
      halationAmount: 4, halationThreshold: 82, halationRadius: 28,
      bloomAmount: 6, vignetteAmount: -4, toe: 6, shoulder: 30, matteFade: 1, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-astia', {
        blackFloor: 0.008,
        contrastGamma: 1.03,
        pivot: 0.47,
        toeDensity: 0.06,
        shoulderKnee: 0.36,
        chromaScale: 1.06,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.24,
        midtoneCast: [0.0015, 0.0020],
        highlightCast: [0.0012, 0.0035],
        hueMods: [
          { centerDeg: 52, widthDeg: 30, hueShiftDeg: -2, chromaMul: 0.96, lightnessShift: +0.026 },
          { centerDeg: 142, widthDeg: 40, hueShiftDeg: +5, chromaMul: 1.05, lightnessShift: +0.008 },
          { centerDeg: 250, widthDeg: 42, hueShiftDeg: -5, chromaMul: 1.08, lightnessShift: +0.006 },
        ],
      }),
  },
  {
    id: 'fuji-pro-neg-hi',
    name: 'PRO Neg. Hi',
    subtitle: '富士专业棚拍负片 · 立体阶调',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM PRO NEG. HI',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['人像', '街拍', '日常'],
    description: '源自 Fujicolor Pro 160C 商业人像负片：在平顺光线下赋予干脆的暗部立体轮廓，同时保持素净自然的肤色。',
    accentSwatch: ['#353c42', '#d29985', '#eae6df'],
    defaultOptics: {
      grainAmount: 10, grainSize: 24, grainRoughness: 34,
      halationAmount: 4, halationThreshold: 81, halationRadius: 26,
      vignetteAmount: -6, toe: 14, shoulder: 30, matteFade: 2, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-pro-neg-hi', {
        blackFloor: 0.010,
        contrastGamma: 1.11,
        pivot: 0.48,
        toeDensity: 0.18,
        shoulderKnee: 0.38,
        chromaScale: 0.90,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.0018, -0.0010],
        highlightCast: [0.0008, 0.0028],
        hueMods: [
          { centerDeg: 54, widthDeg: 28, hueShiftDeg: -1, chromaMul: 0.93, lightnessShift: +0.018 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 0.86, lightnessShift: -0.018 },
          { centerDeg: 252, widthDeg: 40, hueShiftDeg: -4, chromaMul: 0.92, lightnessShift: -0.015 },
        ],
      }),
  },
  {
    id: 'fuji-eterna-bb',
    name: 'ETERNA 跳漂',
    subtitle: '富士院线留银 · Bleach Bypass',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM ETERNA BLEACH BYPASS',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['电影', '街拍', '人像'],
    description: '模拟电影冲洗跳过漂白工序保留金属银：陡峭冷峻的高反差灰阶与极低彩度青铁暗部，充满凛冽戏剧张力。',
    accentSwatch: ['#1d262b', '#6d7873', '#cfd1cc'],
    defaultOptics: {
      grainAmount: 20, grainSize: 30, grainRoughness: 44,
      halationAmount: 7, halationThreshold: 78, halationRadius: 32,
      vignetteAmount: -12, toe: 24, shoulder: 34, matteFade: 3, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-eterna-bb', {
        blackFloor: 0.012,
        whiteCeiling: 0.985,
        contrastGamma: 1.23,
        pivot: 0.49,
        toeDensity: 0.28,
        shoulderKnee: 0.44,
        chromaScale: 0.56,
        shadowChromaDrop: 0.36,
        highlightChromaDrop: 0.46,
        shadowCast: [-0.0045, -0.0035],
        midtoneCast: [-0.0015, 0.0005],
        highlightCast: [0.0005, 0.0030],
      }),
  },
  {
    id: 'fuji-acros',
    name: 'ACROS + G',
    subtitle: '富士超微粒黑白 + 绿镜',
    brand: 'fujifilm',
    brandLogo: 'fujifilm',
    filmCode: 'NEOPAN 100 ACROS II',
    categoryLabel: '富士 Fujifilm',
    sceneTags: ['黑白', '胶片', '人像', '街拍'],
    isMonochrome: true,
    description: '超细腻银盐灰阶过渡，叠加光学绿滤镜提亮植被与肤色质感、压深天空层次，黑位绵密纯净。',
    accentSwatch: ['#181818', '#6e6e6e', '#e6e6e4'],
    defaultOptics: {
      grainAmount: 15, grainSize: 22, grainRoughness: 35,
      halationAmount: 4, halationThreshold: 82, halationRadius: 26,
      vignetteAmount: -8, toe: 18, shoulder: 26, matteFade: 1, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-acros', {
        contrastGamma: 1.14,
        pivot: 0.49,
        toeDensity: 0.24,
        shoulderKnee: 0.32,
        monochrome: {
          weights: [0.25, 0.63, 0.12],
          toneAb: [0.0, 0.0012],
        },
      }),
  },

  // ======================== 2. RICOH GR ========================
  {
    id: 'ricoh-positive',
    name: 'GR Positive Film',
    subtitle: '理光 GR 经典正片',
    brand: 'ricoh',
    brandLogo: 'ricoh',
    filmCode: 'RICOH GR POSITIVE FILM',
    categoryLabel: '理光 Ricoh',
    sceneTags: ['街拍', '日常', '胶片'],
    description: '理光 GR 灵魂街拍发色：陡峭深沉的暗部、微冷品蓝暗调、深邃钴蓝与绯红对比，极具街头临场感。',
    accentSwatch: ['#1e2d44', '#a8383b', '#c9c4b8'],
    defaultOptics: {
      grainAmount: 16, grainSize: 30, grainRoughness: 44,
      halationAmount: 6, halationThreshold: 78, halationRadius: 30,
      vignetteAmount: -18, toe: 24, shoulder: 22, matteFade: 2, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ricoh-positive', {
        matrix: [
          1.02, -0.01, -0.01,
          -0.01, 0.99, 0.02,
          0.01, -0.02, 1.01,
        ],
        blackFloor: 0.008,
        contrastGamma: 1.19,
        pivot: 0.51,
        toeDensity: 0.36,
        shoulderKnee: 0.30,
        chromaScale: 1.06,
        shadowChromaDrop: 0.20,
        highlightChromaDrop: 0.32,
        shadowCast: [0.0025, -0.0065], // Subtle cool cobalt-plum GR shadow signature
        highlightCast: [0.0005, 0.0035],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: -3, chromaMul: 1.12, lightnessShift: -0.025 },
          { centerDeg: 95, widthDeg: 32, hueShiftDeg: -6, chromaMul: 0.88, lightnessShift: -0.02 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +8, chromaMul: 0.84, lightnessShift: -0.05 }, // Deep subdued street greens
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: +2, chromaMul: 1.14, lightnessShift: -0.045 }, // Dense GR deep blue
        ],
      }),
  },
  {
    id: 'ricoh-negative',
    name: 'GR Negative Film',
    subtitle: '理光 GR 柔和负片',
    brand: 'ricoh',
    brandLogo: 'ricoh',
    filmCode: 'RICOH GR NEGATIVE FILM',
    categoryLabel: '理光 Ricoh',
    sceneTags: ['日常', '街拍', '人像'],
    description: '基于理光 GR III/IIIx 负片曲线标定：保留充沛暗部细节，微暖阳光空气感，适合日常人文随拍。',
    accentSwatch: ['#434b4d', '#c78c5e', '#e5dfd3'],
    defaultOptics: {
      grainAmount: 14, grainSize: 28, grainRoughness: 38,
      halationAmount: 7, halationThreshold: 78, halationRadius: 32,
      vignetteAmount: -10, toe: 10, shoulder: 30, matteFade: 5, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ricoh-negative', {
        blackFloor: 0.020,
        contrastGamma: 1.04,
        pivot: 0.48,
        toeDensity: 0.06,
        shoulderKnee: 0.38,
        chromaScale: 0.93,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.002, 0.002],
        highlightCast: [0.002, 0.007],
        hueMods: [
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 1.02, lightnessShift: +0.02 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -4, chromaMul: 0.88, lightnessShift: +0.01 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -8, chromaMul: 0.90, lightnessShift: +0.01 },
        ],
      }),
  },
  {
    id: 'ricoh-bw-hi',
    name: 'GR Hi-Contrast B&W',
    subtitle: '森山大道高反差街头黑白',
    brand: 'ricoh',
    brandLogo: 'ricoh',
    filmCode: 'RICOH GR HI-CONTRAST B&W',
    categoryLabel: '理光 Ricoh',
    sceneTags: ['黑白', '街拍'],
    isMonochrome: true,
    description: '粗粝银盐颗粒与极致黑白张力，浓重墨黑与锐利高光并存，复刻东京街头黑白摄影集视觉冲击。',
    accentSwatch: ['#0b0b0b', '#525252', '#f2f2f0'],
    defaultOptics: {
      grainAmount: 42, grainSize: 48, grainRoughness: 68,
      halationAmount: 9, halationThreshold: 72, halationRadius: 30,
      vignetteAmount: -22, toe: 32, shoulder: 18, matteFade: 0, clarity: 24,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ricoh-bw-hi', {
        contrastGamma: 1.42,
        pivot: 0.50,
        toeDensity: 0.48,
        shoulderKnee: 0.18,
        monochrome: {
          weights: [0.48, 0.42, 0.10],
          toneAb: [0.0, -0.0008],
        },
      }),
  },
  {
    id: 'ricoh-cross',
    name: 'GR Cross Process',
    subtitle: '理光正片负冲实验色彩',
    brand: 'ricoh',
    brandLogo: 'ricoh',
    filmCode: 'RICOH E6->C41 CROSS',
    categoryLabel: '理光 Ricoh',
    sceneTags: ['街拍', '胶片', '夜景'],
    description: '反转片药水负冲工艺特征：高光泛黄青色偏、暗部深蓝绿反差强烈，适合先锋视觉与夜景街拍。',
    accentSwatch: ['#14383b', '#3e8a75', '#dce09b'],
    defaultOptics: {
      grainAmount: 22, grainSize: 36, grainRoughness: 50,
      halationAmount: 14, halationThreshold: 74, halationRadius: 36,
      vignetteAmount: -18, toe: 22, shoulder: 26, matteFade: 3, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ricoh-cross', {
        contrastGamma: 1.20,
        toeDensity: 0.28,
        shoulderKnee: 0.32,
        chromaScale: 1.12,
        shadowCast: [-0.011, -0.008],
        midtoneCast: [-0.004, 0.006],
        highlightCast: [-0.005, 0.015],
      }),
  },
  {
    id: 'pentax-satobi',
    name: 'PENTAX 里び · Satobi',
    subtitle: '宾得自定义影像 · 七十年代乡愁',
    brand: 'ricoh',
    brandLogo: 'pentax',
    filmCode: 'PENTAX CUSTOM IMAGE // SATOBI',
    categoryLabel: '宾得 Pentax',
    sceneTags: ['街拍', '风光', '胶片', '日常'],
    description: '复刻昭和七十年代旧相册色彩：微偏松石青的天空、褪色陶土朱红与枯草黄绿，漫溢静谧怀旧叙事感。',
    accentSwatch: ['#3b6e75', '#a66846', '#cbbd9d'],
    defaultOptics: {
      grainAmount: 15, grainSize: 28, grainRoughness: 38,
      halationAmount: 7, halationThreshold: 78, halationRadius: 32,
      vignetteAmount: -10, toe: 12, shoulder: 32, matteFade: 6, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('pentax-satobi', {
        blackFloor: 0.020,
        whiteCeiling: 0.986,
        contrastGamma: 1.08,
        pivot: 0.48,
        toeDensity: 0.14,
        shoulderKnee: 0.40,
        chromaScale: 0.86,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.36,
        shadowCast: [-0.0035, 0.0020],
        midtoneCast: [0.0020, 0.0055],
        highlightCast: [0.0010, 0.0080],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: +9, chromaMul: 0.88, lightnessShift: -0.015 },  // Weathered terracotta red
          { centerDeg: 86, widthDeg: 32, hueShiftDeg: -6, chromaMul: 0.92, lightnessShift: -0.010 },  // Dry straw ochre
          { centerDeg: 138, widthDeg: 44, hueShiftDeg: -14, chromaMul: 0.72, lightnessShift: -0.030 }, // Faded olive foliage
          { centerDeg: 250, widthDeg: 46, hueShiftDeg: -16, chromaMul: 0.88, lightnessShift: -0.012 }, // Dusty turquoise-cyan sky
        ],
      }),
  },
  {
    id: 'pentax-miyabi',
    name: 'PENTAX 雅 · Miyabi',
    subtitle: '宾得经典雅致 · 东方青翠与绯紫',
    brand: 'ricoh',
    brandLogo: 'pentax',
    filmCode: 'PENTAX CUSTOM IMAGE // MIYABI',
    categoryLabel: '宾得 Pentax',
    sceneTags: ['风光', '日常', '人像'],
    description: '宾得 Limited 镜头绝配「雅（MIYABI）」发色：翠竹绿与青碧晴空清丽通透，朱砂红与紫阳花色泽典雅醇厚。',
    accentSwatch: ['#2c608a', '#3d8254', '#b84258'],
    defaultOptics: {
      grainAmount: 9, grainSize: 24, grainRoughness: 32,
      halationAmount: 4, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -6, toe: 12, shoulder: 26, matteFade: 1, clarity: 10,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('pentax-miyabi', {
        blackFloor: 0.008,
        contrastGamma: 1.10,
        pivot: 0.48,
        toeDensity: 0.16,
        shoulderKnee: 0.30,
        chromaScale: 1.08,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.26,
        hueMods: [
          { centerDeg: 24, widthDeg: 32, hueShiftDeg: -3, chromaMul: 1.12, lightnessShift: -0.015 },
          { centerDeg: 140, widthDeg: 42, hueShiftDeg: +6, chromaMul: 1.10, lightnessShift: -0.018 },
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -6, chromaMul: 1.12, lightnessShift: -0.020 },
          { centerDeg: 320, widthDeg: 36, hueShiftDeg: +4, chromaMul: 1.10, lightnessShift: -0.010 },
        ],
      }),
  },

  // ======================== 3. KODAK (民用名卷 / 专业人像 / 2383 院线印片 / Vision3 电影负片) ========================
  {
    id: 'kodak-portra-400',
    name: 'Kodak Portra 400',
    subtitle: '柯达专业人像负片标杆',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK PORTRA 400',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['人像', '胶片', '日常'],
    description: '全球专业人像胶卷标杆：温润通透的金桃色肤质、绵长奶油高光肩部滚降、清透微青暗部与柔和草木绿。',
    accentSwatch: ['#4a6b78', '#d99b78', '#f2e8d9'],
    defaultOptics: {
      grainAmount: 15, grainSize: 30, grainRoughness: 38,
      halationAmount: 9, halationThreshold: 76, halationRadius: 34,
      vignetteAmount: -6, toe: 8, shoulder: 38, matteFade: 3, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-portra-400', {
        blackFloor: 0.016,
        whiteCeiling: 0.992,
        contrastGamma: 1.04,
        pivot: 0.47,
        toeDensity: 0.04,
        shoulderKnee: 0.48,
        chromaScale: 0.97,
        shadowChromaDrop: 0.20,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.0035, -0.0020],  // Airy pastel cyan-cool shadow balance
        midtoneCast: [0.0025, 0.0055],   // Golden-warm midtones
        highlightCast: [0.0015, 0.0075], // Creamy sunlit highlights
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +6, chromaMul: 0.96, lightnessShift: +0.02 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 0.98, lightnessShift: +0.032 },  // Luminous Portra skin lift!
          { centerDeg: 96, widthDeg: 32, hueShiftDeg: -6, chromaMul: 0.94, lightnessShift: +0.015 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +6, chromaMul: 0.84, lightnessShift: +0.01 },  // Soft sage-emerald foliage
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -10, chromaMul: 0.92, lightnessShift: +0.015 }, // Pastel cyan-sky
        ],
      }),
  },
  {
    id: 'kodak-ultramax-400',
    name: 'Kodak UltraMax 400',
    subtitle: '柯达全能街拍负片 · 鲜活皇家蓝与暖黄撞色',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK ULTRAMAX 400',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['胶片', '街拍', '日常', '人像'],
    description: '街头随拍人气王 UltraMax 400：高饱和宝石蓝晴空与明快金黄形成鲜活撞色，暗部微带暖紫棕彩色药膜颗粒，宽容讨喜。',
    accentSwatch: ['#1b4f8f', '#e3b130', '#d94e34'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 52,
      grainAmount: 24, grainSize: 38, grainRoughness: 48,
      halationAmount: 10, halationThreshold: 75, halationRadius: 34,
      vignetteAmount: -10, toe: 16, shoulder: 28, matteFade: 2, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-ultramax-400', {
        matrix: [
          1.025, -0.015, -0.010,
          -0.010, 1.005, 0.005,
          0.005, -0.020, 1.015,
        ],
        blackFloor: 0.014,
        contrastGamma: 1.13,
        pivot: 0.49,
        toeDensity: 0.18,
        shoulderKnee: 0.32,
        chromaScale: 1.15,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.25,
        shadowCast: [0.0032, -0.0042], // Signature consumer film warm-plum shadow undertone
        midtoneCast: [0.0018, 0.0045],
        highlightCast: [0.0022, 0.0095],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +2, chromaMul: 1.12, lightnessShift: -0.012 }, // Punchy street red
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 1.02, lightnessShift: +0.018 }, // Warm lively skin
          { centerDeg: 92, widthDeg: 36, hueShiftDeg: -4, chromaMul: 1.18, lightnessShift: +0.016 }, // Vivid canary-amber yellow
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 0.96, lightnessShift: -0.015 },
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: +3, chromaMul: 1.18, lightnessShift: -0.022 }, // Deep royal cobalt blue sky
        ],
      }),
  },
  {
    id: 'kodak-gold-200',
    name: 'Kodak Gold 200',
    subtitle: '柯达金卷 200 · 暖阳日光',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK GOLD 200',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['胶片', '日常', '人像', '街拍'],
    description: '充满午后阳光温度的经典日光负片：金黄通透的高光、温暖棕褐暗部与饱满明快的红黄发色。',
    accentSwatch: ['#543a26', '#dba237', '#f5e6c4'],
    defaultOptics: {
      grainAmount: 20, grainSize: 36, grainRoughness: 46,
      halationAmount: 11, halationThreshold: 75, halationRadius: 34,
      vignetteAmount: -8, toe: 12, shoulder: 30, matteFade: 3, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-gold-200', {
        blackFloor: 0.015,
        contrastGamma: 1.09,
        pivot: 0.49,
        toeDensity: 0.14,
        shoulderKnee: 0.36,
        chromaScale: 1.08,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.28,
        shadowCast: [0.003, 0.005],
        midtoneCast: [0.003, 0.009],
        highlightCast: [0.002, 0.013],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +4, chromaMul: 1.08, lightnessShift: +0.01 },
          { centerDeg: 92, widthDeg: 36, hueShiftDeg: -4, chromaMul: 1.14, lightnessShift: +0.02 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -6, chromaMul: 0.92, lightnessShift: -0.01 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -6, chromaMul: 0.96, lightnessShift: -0.01 },
        ],
      }),
  },
  {
    id: 'kodak-ektar-100',
    name: 'Kodak Ektar 100',
    subtitle: '柯达超微粒高饱和风光负片',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK EKTAR 100',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['风光', '胶片', '街拍'],
    description: '全球颗粒最细腻的彩色负片：接近反转片的高锐度与色彩纯度，正红与松石青蓝表现极其惊艳。',
    accentSwatch: ['#165b78', '#c8372d', '#e6b84c'],
    defaultOptics: {
      grainAmount: 9, grainSize: 22, grainRoughness: 30,
      halationAmount: 6, halationThreshold: 79, halationRadius: 28,
      vignetteAmount: -6, toe: 18, shoulder: 26, matteFade: 0, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-ektar-100', {
        contrastGamma: 1.15,
        pivot: 0.50,
        toeDensity: 0.24,
        shoulderKnee: 0.30,
        chromaScale: 1.18,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.24,
        shadowCast: [-0.003, -0.003],
        highlightCast: [0.002, 0.005],
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: -2, chromaMul: 1.15, lightnessShift: -0.015 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 1.06, lightnessShift: -0.02 },
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: -10, chromaMul: 1.14, lightnessShift: -0.025 },
        ],
      }),
  },
  {
    id: 'kodak-2383-d55',
    name: 'Kodak 2383 · D55',
    subtitle: '柯达院线印片正片 · 5500K 暖金放映白点',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK VISION PRINT 2383 (D55)',
    categoryLabel: '柯达 2383',
    sceneTags: ['电影', '胶片', '人像', '街拍'],
    description: '达芬奇经典 Kodak 2383 暖色温放映版（D55）：浓郁复古暖金高光与幽深青蓝暗部形成强烈胶片冷暖张力，黑位厚重油润。',
    accentSwatch: ['#112f3d', '#c75c32', '#f2dcb3'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 42,
      grainAmount: 15, grainSize: 28, grainRoughness: 38,
      halationAmount: 14, halationThreshold: 74, halationRadius: 38,
      bloomAmount: 10, vignetteAmount: -12, toe: 24, shoulder: 36, matteFade: 2, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-2383-d55', {
        matrix: [
          1.03, -0.02, -0.01,
          -0.015, 1.01, 0.005,
          -0.01, 0.035, 0.975,
        ],
        blackFloor: 0.007,
        whiteCeiling: 0.990,
        contrastGamma: 1.19,
        pivot: 0.50,
        toeDensity: 0.30,
        shoulderKnee: 0.42,
        chromaScale: 1.05,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.35,
        shadowCast: [-0.0085, -0.0065],  // Deep subtractive cyan-teal 2383 shadow dye
        midtoneCast: [0.0022, 0.0078],   // Warm D55 xenon-tungsten midtone shift
        highlightCast: [0.0028, 0.0185], // Characteristic D55 golden-cream projector white point
        shadowHueTwistDeg: -9,
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +6, chromaMul: 1.12, lightnessShift: -0.028 },  // Dense vermilion-red print dye
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +2, chromaMul: 1.00, lightnessShift: +0.014 },  // Unified cinema skin line
          { centerDeg: 95, widthDeg: 32, hueShiftDeg: -6, chromaMul: 1.04, lightnessShift: -0.010 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +8, chromaMul: 0.84, lightnessShift: -0.042 }, // Deep cinema pine foliage
          { centerDeg: 254, widthDeg: 46, hueShiftDeg: -18, chromaMul: 1.08, lightnessShift: -0.046 }, // Subtractive teal-blue sky density
        ],
      }),
  },
  {
    id: 'kodak-2383-d60',
    name: 'Kodak 2383 · D60',
    subtitle: '柯达院线印片正片 · 6000K 学院标准白点',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK VISION PRINT 2383 (D60)',
    categoryLabel: '柯达 2383',
    sceneTags: ['电影', '胶片', '人像', '风光'],
    description: '好莱坞 DI 调色工业使用率最高的 DCI/ACES D60 标准版 2383：高光呈温润象牙白而不偏黄，红蓝减色法分离度与立体感极佳。',
    accentSwatch: ['#133342', '#c45335', '#ede3cf'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 38,
      grainAmount: 14, grainSize: 27, grainRoughness: 36,
      halationAmount: 12, halationThreshold: 75, halationRadius: 36,
      bloomAmount: 8, vignetteAmount: -10, toe: 22, shoulder: 36, matteFade: 1, clarity: 9,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-2383-d60', {
        matrix: [
          1.025, -0.018, -0.007,
          -0.012, 1.008, 0.004,
          -0.008, 0.032, 0.976,
        ],
        blackFloor: 0.006,
        whiteCeiling: 0.993,
        contrastGamma: 1.18,
        pivot: 0.50,
        toeDensity: 0.28,
        shoulderKnee: 0.40,
        chromaScale: 1.05,
        shadowChromaDrop: 0.17,
        highlightChromaDrop: 0.33,
        shadowCast: [-0.0075, -0.0055],  // Balanced slate-teal cinema shadow
        midtoneCast: [0.0014, 0.0042],   // Academy 6000K balanced midtone
        highlightCast: [0.0016, 0.0105], // Clean ivory cinema highlight
        shadowHueTwistDeg: -7,
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +5, chromaMul: 1.12, lightnessShift: -0.026 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.99, lightnessShift: +0.016 },
          { centerDeg: 95, widthDeg: 32, hueShiftDeg: -5, chromaMul: 1.02, lightnessShift: -0.010 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +7, chromaMul: 0.85, lightnessShift: -0.038 },
          { centerDeg: 254, widthDeg: 46, hueShiftDeg: -17, chromaMul: 1.10, lightnessShift: -0.044 },
        ],
      }),
  },
  {
    id: 'kodak-2383-d65',
    name: 'Kodak 2383 · D65',
    subtitle: '柯达院线印片正片 · 6500K 清透标准白点',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK VISION PRINT 2383 (D65)',
    categoryLabel: '柯达 2383',
    sceneTags: ['电影', '风光', '街拍', '日常'],
    description: '适配现代 sRGB / Display P3 显示器 6500K 标准白点的 2383 印片版：云层与高光纯净清爽不泛黄，完整保留 2383 陡峭反差与色相密度。',
    accentSwatch: ['#14364a', '#bf4b38', '#eaeef0'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 36,
      grainAmount: 13, grainSize: 26, grainRoughness: 35,
      halationAmount: 10, halationThreshold: 76, halationRadius: 34,
      vignetteAmount: -10, toe: 22, shoulder: 34, matteFade: 1, clarity: 10,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-2383-d65', {
        matrix: [
          1.02, -0.015, -0.005,
          -0.01, 1.005, 0.005,
          -0.005, 0.028, 0.977,
        ],
        blackFloor: 0.006,
        whiteCeiling: 0.996,
        contrastGamma: 1.18,
        pivot: 0.50,
        toeDensity: 0.28,
        shoulderKnee: 0.38,
        chromaScale: 1.04,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.30,
        shadowCast: [-0.0068, -0.0062],  // Crisp cool teal-cobalt shadow
        midtoneCast: [0.0008, 0.0014],   // Neutral D65 midtones
        highlightCast: [-0.0004, 0.0022], // Pure clean D65 specular whites
        shadowHueTwistDeg: -6,
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +5, chromaMul: 1.10, lightnessShift: -0.024 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.98, lightnessShift: +0.018 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +6, chromaMul: 0.86, lightnessShift: -0.036 },
          { centerDeg: 254, widthDeg: 46, hueShiftDeg: -16, chromaMul: 1.12, lightnessShift: -0.042 },
        ],
      }),
  },
  {
    id: 'kodak-5207-d55',
    name: 'Kodak 5207 · 250D (D55)',
    subtitle: 'Vision3 250D 日光电影负片 · 5500K 暖阳版',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK VISION3 250D 5207 (D55)',
    categoryLabel: '柯达 5207',
    sceneTags: ['电影', '胶片', '人像', '日常'],
    description: '《爱乐之城》《好莱坞往事》同款 5207 日光电影负片 D55 暖阳调：极高阳光宽容度、细腻金桃色肤质与加州午后暖金空气感。',
    accentSwatch: ['#2c5973', '#d98952', '#f5e6c8'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 44,
      grainAmount: 14, grainSize: 27, grainRoughness: 36,
      halationAmount: 16, halationThreshold: 72, halationRadius: 40,
      bloomAmount: 12, vignetteAmount: -8, toe: 10, shoulder: 46, matteFade: 3, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-5207-d55', {
        blackFloor: 0.015,
        whiteCeiling: 0.994,
        contrastGamma: 1.06,
        pivot: 0.48,
        toeDensity: 0.08,
        shoulderKnee: 0.48,
        chromaScale: 1.04,
        shadowChromaDrop: 0.15,
        highlightChromaDrop: 0.30,
        shadowCast: [-0.0025, 0.0010],
        midtoneCast: [0.0030, 0.0070],
        highlightCast: [0.0025, 0.0135],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +5, chromaMul: 1.06, lightnessShift: +0.010 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 1.02, lightnessShift: +0.026 }, // Radiant Vision3 daylight skin
          { centerDeg: 92, widthDeg: 34, hueShiftDeg: -4, chromaMul: 1.08, lightnessShift: +0.012 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 0.92, lightnessShift: -0.010 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -10, chromaMul: 1.06, lightnessShift: -0.012 },
        ],
      }),
  },
  {
    id: 'kodak-5207-d60',
    name: 'Kodak 5207 · 250D (D60)',
    subtitle: 'Vision3 250D × 2383 负正冲印 · 6000K 院线版',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK 5207 NEG -> 2383 D60',
    categoryLabel: '柯达 5207',
    sceneTags: ['电影', '胶片', '街拍', '风光'],
    description: '完整复刻好莱坞 5207 日光负片拍摄 + 2383 D60 院线印片双级光学链路：兼具 5207 宽广阳光动态与院线正片扎实冷青暗部。',
    accentSwatch: ['#1d4659', '#d16b43', '#efe4cf'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 42,
      grainAmount: 15, grainSize: 28, grainRoughness: 38,
      halationAmount: 15, halationThreshold: 73, halationRadius: 38,
      bloomAmount: 10, vignetteAmount: -10, toe: 16, shoulder: 44, matteFade: 2, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-5207-d60', {
        matrix: [
          1.02, -0.015, -0.005,
          -0.01, 1.005, 0.005,
          -0.005, 0.025, 0.980,
        ],
        blackFloor: 0.011,
        whiteCeiling: 0.993,
        contrastGamma: 1.13,
        pivot: 0.49,
        toeDensity: 0.20,
        shoulderKnee: 0.44,
        chromaScale: 1.06,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.32,
        shadowCast: [-0.0055, -0.0040],
        midtoneCast: [0.0020, 0.0045],
        highlightCast: [0.0018, 0.0085],
        shadowHueTwistDeg: -5,
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +5, chromaMul: 1.08, lightnessShift: -0.012 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 1.00, lightnessShift: +0.022 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +6, chromaMul: 0.88, lightnessShift: -0.025 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -14, chromaMul: 1.10, lightnessShift: -0.028 },
        ],
      }),
  },
  {
    id: 'kodak-5207-d65',
    name: 'Kodak 5207 · 250D (D65)',
    subtitle: 'Vision3 250D 清透日光负片 · 6500K 宽动态版',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK VISION3 250D 5207 (D65)',
    categoryLabel: '柯达 5207',
    sceneTags: ['电影', '人像', '风光', '日常'],
    description: '基于 6500K 标准日光白点直扫的 5207 电影负片：充分发挥 DLT 染料分层技术的超柔和亮部滚降与洁净白场，晴天逆光人像风光皆宜。',
    accentSwatch: ['#266285', '#d67856', '#eef1f2'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 38,
      grainAmount: 13, grainSize: 26, grainRoughness: 34,
      halationAmount: 12, halationThreshold: 75, halationRadius: 36,
      bloomAmount: 8, vignetteAmount: -6, toe: 8, shoulder: 50, matteFade: 2, clarity: 5,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-5207-d65', {
        blackFloor: 0.013,
        whiteCeiling: 0.996,
        contrastGamma: 1.05,
        pivot: 0.48,
        toeDensity: 0.06,
        shoulderKnee: 0.52,
        chromaScale: 1.03,
        shadowChromaDrop: 0.15,
        highlightChromaDrop: 0.28,
        shadowCast: [-0.0032, -0.0028],
        midtoneCast: [0.0012, 0.0020],
        highlightCast: [0.0004, 0.0028],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +4, chromaMul: 1.06, lightnessShift: +0.008 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +1, chromaMul: 0.99, lightnessShift: +0.026 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +5, chromaMul: 0.94, lightnessShift: -0.008 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -11, chromaMul: 1.08, lightnessShift: -0.012 },
        ],
      }),
  },
  {
    id: 'kodak-vision3-500t',
    name: 'Kodak Vision3 500T',
    subtitle: '柯达 5219 钨丝灯电影负片',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK 500T 5219 / 800T',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['电影', '夜景', '胶片', '街拍'],
    description: '好莱坞院线 5219 钨丝灯底片（同 CineStill 800T 片基）：幽深冷青蓝暗部、暖橙高光与标志性红橙光晕。',
    accentSwatch: ['#163847', '#d45a38', '#e6d3b3'],
    defaultOptics: {
      grainAmount: 22, grainSize: 36, grainRoughness: 46,
      halationAmount: 36, halationThreshold: 68, halationRadius: 48,
      vignetteAmount: -12, toe: 14, shoulder: 40, matteFade: 4, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-vision3-500t', {
        blackFloor: 0.018,
        contrastGamma: 1.08,
        pivot: 0.49,
        toeDensity: 0.16,
        shoulderKnee: 0.48,
        chromaScale: 1.02,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.32,
        shadowCast: [-0.010, -0.009],   // Tungsten cyan-blue shadow base
        midtoneCast: [-0.002, 0.002],
        highlightCast: [0.006, 0.010],  // Warm practical tungsten highlights
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +5, chromaMul: 1.10, lightnessShift: +0.01 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 1.04, lightnessShift: +0.015 },
          { centerDeg: 254, widthDeg: 46, hueShiftDeg: -14, chromaMul: 1.08, lightnessShift: -0.02 },
        ],
      }),
  },
  {
    id: 'kodachrome-64',
    name: 'Kodachrome 64',
    subtitle: '柯达克罗姆 KR64 · 国家地理传奇外显影反转',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODACHROME 64 (K-14)',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['胶片', '街拍', '风光'],
    description: '复刻已绝迹的 K-14 外偶合显影反转片工艺：博物馆级厚重黑位、古典朱砂红与姜黄暖调，极具人文历史厚重感。',
    accentSwatch: ['#1d3b59', '#b83728', '#d99e38'],
    defaultOptics: {
      grainAmount: 14, grainSize: 25, grainRoughness: 38,
      halationAmount: 5, halationThreshold: 80, halationRadius: 26,
      vignetteAmount: -12, toe: 24, shoulder: 26, matteFade: 1, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodachrome-64', {
        blackFloor: 0.008,
        contrastGamma: 1.18,
        pivot: 0.50,
        toeDensity: 0.32,
        shoulderKnee: 0.30,
        chromaScale: 1.08,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.28,
        shadowCast: [0.0015, -0.0020],
        midtoneCast: [0.0025, 0.0055],
        highlightCast: [0.0015, 0.0080],
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +3, chromaMul: 1.14, lightnessShift: -0.025 },
          { centerDeg: 88, widthDeg: 34, hueShiftDeg: -6, chromaMul: 1.12, lightnessShift: -0.01 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -8, chromaMul: 0.82, lightnessShift: -0.04 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -6, chromaMul: 1.08, lightnessShift: -0.035 },
        ],
      }),
  },
  {
    id: 'kodak-trix-400',
    name: 'Kodak Tri-X 400',
    subtitle: '柯达传奇新闻纪实黑白',
    brand: 'kodak',
    brandLogo: 'kodak',
    filmCode: 'KODAK 400TX TRI-X',
    categoryLabel: '柯达 Kodak',
    sceneTags: ['黑白', '胶片', '街拍'],
    isMonochrome: true,
    description: '马格南图片社经典纪实黑白胶卷：饱满有力的中间调微反差、立体银盐颗粒结构与扎实暗部。',
    accentSwatch: ['#141414', '#636363', '#eceae4'],
    defaultOptics: {
      grainAmount: 30, grainSize: 40, grainRoughness: 56,
      halationAmount: 6, halationThreshold: 78, halationRadius: 30,
      vignetteAmount: -12, toe: 22, shoulder: 26, matteFade: 2, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('kodak-trix-400', {
        blackFloor: 0.010,
        contrastGamma: 1.22,
        pivot: 0.49,
        toeDensity: 0.28,
        shoulderKnee: 0.30,
        monochrome: {
          weights: [0.38, 0.51, 0.11],
          toneAb: [0.0005, 0.0022], // Subtle warm silver-baryta paper tone
        },
      }),
  },

  // ======================== 4. HASSELBLAD ========================
  {
    id: 'hasselblad-hncs',
    name: 'HNCS Natural',
    subtitle: '哈苏自然色彩解决方案基准',
    brand: 'hasselblad',
    brandLogo: 'hasselblad',
    filmCode: 'HASSELBLAD HNCS 16-BIT',
    categoryLabel: '哈苏 Hasselblad',
    sceneTags: ['日常', '人像', '风光'],
    description: '复刻哈苏中画幅 HNCS 核心理念：全色域连续平滑相角过渡、零数码荧光绿、肤色真实细腻、16-bit 级宽广高光层次。',
    accentSwatch: ['#35597a', '#5d7d59', '#d8a487'],
    defaultOptics: {
      grainAmount: 3, grainSize: 20, grainRoughness: 25,
      halationAmount: 0, halationThreshold: 85, halationRadius: 24,
      vignetteAmount: -3, toe: 6, shoulder: 34, matteFade: 0, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('hasselblad-hncs', {
        matrix: [
          0.99, 0.01, 0.00,
          0.00, 0.995, 0.005,
          0.00, 0.01, 0.99,
        ],
        blackFloor: 0.004,
        whiteCeiling: 0.998,
        contrastGamma: 1.035,
        pivot: 0.49,
        toeDensity: 0.05,
        shoulderKnee: 0.42,
        chromaScale: 0.98,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.32, // Smooth medium-format highlight chroma roll-off
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +3, chromaMul: 0.97, lightnessShift: +0.008 },
          { centerDeg: 54, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.96, lightnessShift: +0.018 },  // True-to-life skin phase
          { centerDeg: 112, widthDeg: 32, hueShiftDeg: +6, chromaMul: 0.88, lightnessShift: -0.012 }, // Eliminates cheap yellow-green digital fluorescence
          { centerDeg: 145, widthDeg: 40, hueShiftDeg: +3, chromaMul: 0.94, lightnessShift: -0.010 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -4, chromaMul: 1.02, lightnessShift: -0.008 },
        ],
      }),
  },
  {
    id: 'hasselblad-portrait',
    name: 'HNCS Portrait Soft',
    subtitle: '哈苏中画幅商业人像柔调',
    brand: 'hasselblad',
    brandLogo: 'hasselblad',
    filmCode: 'HASSELBLAD HNCS PORTRAIT',
    categoryLabel: '哈苏 Hasselblad',
    sceneTags: ['人像', '日常'],
    description: '针对人像肤质精调的 HNCS 曲线：平抑皮肤泛红杂色、适度提亮肤色明度，暗部柔润通透。',
    accentSwatch: ['#5b6c75', '#dfb199', '#f2ece6'],
    defaultOptics: {
      grainAmount: 4, grainSize: 20, grainRoughness: 25,
      halationAmount: 2, halationThreshold: 84, halationRadius: 28,
      vignetteAmount: -4, toe: 4, shoulder: 38, matteFade: 1, clarity: 2,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('hasselblad-portrait', {
        blackFloor: 0.008,
        contrastGamma: 1.01,
        pivot: 0.48,
        shoulderKnee: 0.46,
        chromaScale: 0.95,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.35,
        highlightCast: [0.001, 0.003],
        hueMods: [
          { centerDeg: 24, widthDeg: 26, hueShiftDeg: +7, chromaMul: 0.90, lightnessShift: +0.024 },  // Calms skin redness smoothly
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +2, chromaMul: 0.94, lightnessShift: +0.028 },
          { centerDeg: 142, widthDeg: 40, hueShiftDeg: +4, chromaMul: 0.88, lightnessShift: 0.0 },
        ],
      }),
  },
  {
    id: 'hasselblad-landscape',
    name: 'HNCS Landscape Crisp',
    subtitle: '哈苏风光高动态通透色彩',
    brand: 'hasselblad',
    brandLogo: 'hasselblad',
    filmCode: 'HASSELBLAD HNCS SCENIC',
    categoryLabel: '哈苏 Hasselblad',
    sceneTags: ['风光', '日常'],
    description: '充分发挥风光建筑的微反差与空气透视感，远山蓝调与自然岩木肌理细腻分明，绝不过饱和。',
    accentSwatch: ['#254c73', '#4e7851', '#c79a6b'],
    defaultOptics: {
      grainAmount: 2, grainSize: 20, grainRoughness: 24,
      halationAmount: 0, halationThreshold: 86, halationRadius: 24,
      vignetteAmount: -5, toe: 10, shoulder: 36, matteFade: 0, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('hasselblad-landscape', {
        contrastGamma: 1.08,
        pivot: 0.49,
        toeDensity: 0.12,
        shoulderKnee: 0.40,
        chromaScale: 1.06,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.28,
        hueMods: [
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +4, chromaMul: 1.02, lightnessShift: -0.018 },
          { centerDeg: 205, widthDeg: 34, hueShiftDeg: -2, chromaMul: 1.08, lightnessShift: -0.015 },
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: -3, chromaMul: 1.10, lightnessShift: -0.022 },
        ],
      }),
  },

  // ======================== 5. LEICA ========================
  {
    id: 'leica-classic',
    name: 'Leica Classic',
    subtitle: '徕卡经典德味 · M 系光学影调',
    brand: 'leica',
    brandLogo: 'leica',
    filmCode: 'LEICA LOOK — CLASSIC',
    categoryLabel: '徕卡 Leica',
    sceneTags: ['街拍', '日常', '人像'],
    description: '油润深邃的暗部重量感与微反差：深普鲁士蓝、丝绒胭脂红与沉稳暗调绿，复刻 Summilux 镜头空气感。',
    accentSwatch: ['#1b2f4d', '#9e2a2b', '#c8bfa8'],
    defaultOptics: {
      grainAmount: 10, grainSize: 26, grainRoughness: 36,
      halationAmount: 6, halationThreshold: 78, halationRadius: 28,
      vignetteAmount: -16, toe: 22, shoulder: 28, matteFade: 1, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('leica-classic', {
        matrix: [
          1.015, -0.01, -0.005,
          -0.01, 1.00, 0.01,
          0.005, -0.015, 1.01,
        ],
        blackFloor: 0.006,
        contrastGamma: 1.15,
        pivot: 0.51,
        toeDensity: 0.30,
        shoulderKnee: 0.34,
        chromaScale: 1.02,
        shadowChromaDrop: 0.15,
        highlightChromaDrop: 0.30,
        shadowCast: [0.001, -0.0035],
        midtoneCast: [0.0015, 0.0025],
        highlightCast: [0.001, 0.0045],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: -4, chromaMul: 1.12, lightnessShift: -0.032 },  // Deep velvety Leica carmine red
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.96, lightnessShift: +0.01 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +6, chromaMul: 0.86, lightnessShift: -0.042 }, // Grounded sculptural foliage
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: +3, chromaMul: 1.10, lightnessShift: -0.040 }, // Dense Prussian blue
        ],
      }),
  },
  {
    id: 'leica-contemporary',
    name: 'Leica Contemporary',
    subtitle: '徕卡现代人文 · FOTOS 原厂曲线',
    brand: 'leica',
    brandLogo: 'leica',
    filmCode: 'LEICA LOOK — CONTEMPORARY',
    categoryLabel: '徕卡 Leica',
    sceneTags: ['街拍', '日常'],
    description: '源自 Leica FOTOS 现代纪实美学：克制低饱和暖灰基调、细腻开放的暗部细节与干净利落的轮廓反差。',
    accentSwatch: ['#2f383d', '#8c725c', '#ded9cf'],
    defaultOptics: {
      grainAmount: 8, grainSize: 24, grainRoughness: 32,
      halationAmount: 4, halationThreshold: 80, halationRadius: 26,
      vignetteAmount: -12, toe: 14, shoulder: 30, matteFade: 3, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('leica-contemporary', {
        blackFloor: 0.014,
        contrastGamma: 1.09,
        pivot: 0.49,
        toeDensity: 0.16,
        shoulderKnee: 0.36,
        chromaScale: 0.86,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.36,
        shadowCast: [-0.0015, -0.001],
        highlightCast: [0.0015, 0.005],
        hueMods: [
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +4, chromaMul: 0.82, lightnessShift: -0.025 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -6, chromaMul: 0.88, lightnessShift: -0.02 },
        ],
      }),
  },
  {
    id: 'leica-eternal',
    name: 'Leica Eternal',
    subtitle: '徕卡浓郁色阶 · 高反差人文',
    brand: 'leica',
    brandLogo: 'leica',
    filmCode: 'LEICA LOOK — ETERNAL',
    categoryLabel: '徕卡 Leica',
    sceneTags: ['街拍', '风光'],
    description: '强化原色颜料密度与暗部陡度，高反差光影切割感极强，适合黄金时刻光影与建筑街头。',
    accentSwatch: ['#16263b', '#b83228', '#d9a443'],
    defaultOptics: {
      grainAmount: 12, grainSize: 28, grainRoughness: 38,
      halationAmount: 8, halationThreshold: 76, halationRadius: 30,
      vignetteAmount: -18, toe: 26, shoulder: 26, matteFade: 1, clarity: 18,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('leica-eternal', {
        blackFloor: 0.005,
        contrastGamma: 1.21,
        pivot: 0.51,
        toeDensity: 0.34,
        shoulderKnee: 0.30,
        chromaScale: 1.14,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.28,
        shadowCast: [0.002, -0.004],
        highlightCast: [0.002, 0.006],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: -3, chromaMul: 1.15, lightnessShift: -0.03 },
          { centerDeg: 254, widthDeg: 44, hueShiftDeg: +2, chromaMul: 1.14, lightnessShift: -0.04 },
        ],
      }),
  },
  {
    id: 'leica-monochrom',
    name: 'Leica Monochrom',
    subtitle: '徕卡 M11 Monochrom 纯黑白传感器',
    brand: 'leica',
    brandLogo: 'leica',
    filmCode: 'LEICA M MONOCHROM + Y',
    categoryLabel: '徕卡 Leica',
    sceneTags: ['黑白', '街拍', '人像'],
    isMonochrome: true,
    description: '模拟无拜耳滤镜纯黑白传感器直出：铂金印相般绵密的中灰阶丰富度与高光银色金属光泽。',
    accentSwatch: ['#101010', '#737373', '#f0efec'],
    defaultOptics: {
      grainAmount: 10, grainSize: 22, grainRoughness: 30,
      halationAmount: 3, halationThreshold: 82, halationRadius: 24,
      vignetteAmount: -14, toe: 20, shoulder: 32, matteFade: 0, clarity: 18,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('leica-monochrom', {
        blackFloor: 0.004,
        contrastGamma: 1.16,
        pivot: 0.49,
        toeDensity: 0.24,
        shoulderKnee: 0.36,
        monochrome: {
          weights: [0.40, 0.49, 0.11], // Optical Yellow contrast filter response
          toneAb: [0.0, 0.0006],
        },
      }),
  },

  // ======================== 6. BLACK-GOLD NOCTURNE (黑金夜景与全域昼转夜) ========================
  {
    id: 'bg-day-to-night',
    name: '全域昼转黑金夜景',
    subtitle: '任意白昼 / 阴天 / 黄昏一键化为黑金夜幕',
    brand: 'blackgold',
    brandLogo: 'leica',
    filmCode: 'NOCTURNE // DAY-TO-BLACK-GOLD',
    categoryLabel: '黑金夜景',
    sceneTags: ['夜景', '电影', '街拍', '风光'],
    description: '光谱定向昼转夜引擎：自动将明亮蓝天与冷调白昼环境压入深邃曜石夜幕，同时点亮暖色建筑、车灯与阳光边缘为 24K 流光金。',
    accentSwatch: ['#0b0d12', '#c9973f', '#f2da99'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 24,
      grainAmount: 12, grainSize: 26, grainRoughness: 34,
      halationAmount: 18, halationThreshold: 70, halationRadius: 40,
      bloomAmount: 22, vignetteAmount: -26, toe: 26, shoulder: 28, matteFade: 2, clarity: 18,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeBlackGoldLut('bg-day-to-night', {
        goldHueDeg: 72,
        goldPurity: 1.32,
        coolResidualChroma: 0.12,
        coolHueDeg: 244,
        dayToNightStrength: 0.96,
        blackFloor: 0.008,
        contrastPower: 1.34,
        highlightGoldGlow: 0.036,
      }),
  },
  {
    id: 'bg-obsidian-24k',
    name: '曜石鎏金 · 标准夜景',
    subtitle: '城市夜景纯化 · 24K 纯金光轨',
    brand: 'blackgold',
    brandLogo: 'leica',
    filmCode: 'NOCTURNE // OBSIDIAN 24K',
    categoryLabel: '黑金夜景',
    sceneTags: ['夜景', '街拍', '风光'],
    description: '专为城市夜景与建筑车流标定：彻底净化杂乱霓虹绿紫噪色，暗部沉入丝绒黑曜石，暖色灯光统一收拢为纯正 24K 金。',
    accentSwatch: ['#090a0c', '#d4a03e', '#f7e5b2'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 20,
      grainAmount: 10, grainSize: 24, grainRoughness: 32,
      halationAmount: 16, halationThreshold: 72, halationRadius: 38,
      bloomAmount: 18, vignetteAmount: -18, toe: 22, shoulder: 26, matteFade: 1, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeBlackGoldLut('bg-obsidian-24k', {
        goldHueDeg: 71,
        goldPurity: 1.28,
        coolResidualChroma: 0.10,
        coolHueDeg: 242,
        dayToNightStrength: 0.22,
        blackFloor: 0.006,
        contrastPower: 1.22,
        highlightGoldGlow: 0.028,
      }),
  },
  {
    id: 'bg-champagne-mist',
    name: '香槟铂金 · 商业高级灰',
    subtitle: '哑光炭黑 · 柔焦低饱和浅香槟金',
    brand: 'blackgold',
    brandLogo: 'hasselblad',
    filmCode: 'NOCTURNE // CHAMPAGNE HDF',
    categoryLabel: '黑金夜景',
    sceneTags: ['夜景', '电影', '人像'],
    description: '豪车与现代建筑摄影质感：克制典雅的浅香槟铂金色调搭配微灰雾哑光炭黑底，叠加黑柔镜高光漫射，绝不俗艳。',
    accentSwatch: ['#17181b', '#bca06d', '#ede4cf'],
    defaultOptics: {
      grainMode: 'silver', grainColorAmount: 0,
      grainAmount: 8, grainSize: 22, grainRoughness: 28,
      halationAmount: 8, halationThreshold: 76, halationRadius: 34,
      bloomAmount: 26, vignetteAmount: -16, toe: 16, shoulder: 34, matteFade: 6, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeBlackGoldLut('bg-champagne-mist', {
        goldHueDeg: 78,
        goldPurity: 0.92,
        coolResidualChroma: 0.07,
        coolHueDeg: 238,
        dayToNightStrength: 0.58,
        blackFloor: 0.020,
        contrastPower: 1.18,
        highlightGoldGlow: 0.022,
      }),
  },
  {
    id: 'bg-amber-nocturne',
    name: '流光琥珀 · 钨丝夜曲',
    subtitle: '冷钢幽蓝暗部 · 浓郁赤金琥珀灯火',
    brand: 'blackgold',
    brandLogo: 'kodak',
    filmCode: 'NOCTURNE // TUNGSTEN AMBER',
    categoryLabel: '黑金夜景',
    sceneTags: ['夜景', '电影', '街拍'],
    description: '电影冷暖对撞黑金美学：暗部保留深邃冷钢微蓝基底，路灯与窗光化作浓郁温暖的赤铜琥珀金，带明显红橙胶片光晕。',
    accentSwatch: ['#0e1621', '#cc7a33', '#f2cf94'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 36,
      grainAmount: 16, grainSize: 30, grainRoughness: 40,
      halationAmount: 28, halationThreshold: 68, halationRadius: 44,
      bloomAmount: 16, vignetteAmount: -20, toe: 20, shoulder: 30, matteFade: 2, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeBlackGoldLut('bg-amber-nocturne', {
        goldHueDeg: 59,
        goldPurity: 1.35,
        coolResidualChroma: 0.22,
        coolHueDeg: 246,
        dayToNightStrength: 0.62,
        blackFloor: 0.010,
        contrastPower: 1.25,
        highlightGoldGlow: 0.032,
      }),
  },
  {
    id: 'bg-gilded-mono',
    name: '银盐描金 · 纯粹双色',
    subtitle: '零杂色纯黑银盐 · 唯留鎏金光影',
    brand: 'blackgold',
    brandLogo: 'leica',
    filmCode: 'NOCTURNE // GILDED MONOCHROM',
    categoryLabel: '黑金夜景',
    sceneTags: ['夜景', '黑白', '街拍'],
    description: '极致纯粹的黑金双极结构：除暖金光源与金色物体外，其余一切冷杂色 100% 转化为高反差银盐纯黑灰阶。',
    accentSwatch: ['#080808', '#c7963b', '#e8e6e1'],
    defaultOptics: {
      grainMode: 'silver', grainColorAmount: 0,
      grainAmount: 15, grainSize: 26, grainRoughness: 36,
      halationAmount: 12, halationThreshold: 74, halationRadius: 34,
      bloomAmount: 14, vignetteAmount: -22, toe: 28, shoulder: 24, matteFade: 0, clarity: 20,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeBlackGoldLut('bg-gilded-mono', {
        goldHueDeg: 73,
        goldPurity: 1.30,
        coolResidualChroma: 0.0,
        coolHueDeg: 240,
        dayToNightStrength: 0.72,
        blackFloor: 0.005,
        contrastPower: 1.32,
        highlightGoldGlow: 0.018,
      }),
  },

  // ======================== 7. SONY ALPHA PRISM MATRIX (索系 α 光矩谱系 · 原色相位标定) ========================
  {
    id: 'sony-fl',
    name: 'Alpha FL · 沉青银盐',
    subtitle: '索系 α 光矩谱系 · 沉青高反差纪实',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'ALPHA PRISM // FL',
    categoryLabel: '索尼 Sony',
    sceneTags: ['街拍', '日常', '胶片', '风光'],
    description: '基于 α 全画幅传感器色度矩阵标定的沉青纪实光矩：压沉晴空青蓝明度、收紧暗部反差，同时赋予高光温润琥珀记忆色。',
    accentSwatch: ['#214559', '#c46d45', '#e8dfd1'],
    defaultOptics: {
      grainAmount: 12, grainSize: 26, grainRoughness: 36,
      halationAmount: 5, halationThreshold: 79, halationRadius: 28,
      vignetteAmount: -8, toe: 18, shoulder: 28, matteFade: 2, clarity: 10,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-fl', {
        blackFloor: 0.012,
        contrastGamma: 1.14,
        pivot: 0.49,
        toeDensity: 0.24,
        shoulderKnee: 0.36,
        chromaScale: 0.96,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.0055, -0.0045],
        midtoneCast: [0.0020, 0.0040],
        highlightCast: [0.0015, 0.0065],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +5, chromaMul: 1.04, lightnessShift: -0.015 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.96, lightnessShift: +0.016 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +8, chromaMul: 0.80, lightnessShift: -0.040 },
          { centerDeg: 248, widthDeg: 44, hueShiftDeg: -12, chromaMul: 0.94, lightnessShift: -0.038 },
        ],
      }),
  },
  {
    id: 'sony-fl2',
    name: 'Alpha FL2 · 柔雾琥珀',
    subtitle: '索系 α 光矩谱系 · 低彩度温润负片',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'ALPHA PRISM // FL2',
    categoryLabel: '索尼 Sony',
    sceneTags: ['日常', '胶片', '人像', '街拍'],
    description: '索系新一代低彩度琥珀负片光矩：柔和收敛杂乱艳色，暗部轻盈透气不死黑，高光带细腻暖米色银盐纸感。',
    accentSwatch: ['#3e4e52', '#bf8360', '#ebe3d5'],
    defaultOptics: {
      grainAmount: 15, grainSize: 29, grainRoughness: 40,
      halationAmount: 7, halationThreshold: 77, halationRadius: 32,
      vignetteAmount: -6, toe: 10, shoulder: 36, matteFade: 5, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-fl2', {
        blackFloor: 0.022,
        whiteCeiling: 0.986,
        contrastGamma: 1.05,
        pivot: 0.47,
        toeDensity: 0.08,
        shoulderKnee: 0.44,
        chromaScale: 0.87,
        shadowChromaDrop: 0.24,
        highlightChromaDrop: 0.38,
        shadowCast: [-0.0030, 0.0015],
        midtoneCast: [0.0025, 0.0055],
        highlightCast: [0.0020, 0.0085],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +6, chromaMul: 0.92, lightnessShift: +0.01 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 0.94, lightnessShift: +0.024 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -5, chromaMul: 0.78, lightnessShift: -0.015 },
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -9, chromaMul: 0.86, lightnessShift: +0.005 },
        ],
      }),
  },
  {
    id: 'sony-fl3',
    name: 'Alpha FL3 · 澄澈琉璃',
    subtitle: '索系 α 光矩谱系 · 晶透色相分离正片',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'ALPHA PRISM // FL3',
    categoryLabel: '索尼 Sony',
    sceneTags: ['日常', '人像', '风光', '胶片'],
    description: '兼顾琉璃光泽感与银盐色相分离的晶透光矩：蓝青色晴空澄澈通透，肤色净白自然，适合晴日旅拍与自然光环境。',
    accentSwatch: ['#226487', '#538c67', '#e6a587'],
    defaultOptics: {
      grainAmount: 9, grainSize: 24, grainRoughness: 32,
      halationAmount: 4, halationThreshold: 80, halationRadius: 28,
      bloomAmount: 8, vignetteAmount: -5, toe: 12, shoulder: 30, matteFade: 1, clarity: 9,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-fl3', {
        blackFloor: 0.009,
        contrastGamma: 1.09,
        pivot: 0.48,
        toeDensity: 0.14,
        shoulderKnee: 0.32,
        chromaScale: 1.03,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.26,
        shadowCast: [-0.0035, -0.0035],
        highlightCast: [0.0005, 0.0045],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +3, chromaMul: 1.02, lightnessShift: +0.01 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.96, lightnessShift: +0.026 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +6, chromaMul: 0.96, lightnessShift: -0.01 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -10, chromaMul: 1.08, lightnessShift: -0.012 },
        ],
      }),
  },
  {
    id: 'sony-in',
    name: 'Alpha IN · 雾灰纪实',
    subtitle: '索系 α 光矩谱系 · 丝绒哑光空气感灰阶',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'ALPHA PRISM // IN',
    categoryLabel: '索尼 Sony',
    sceneTags: ['日常', '街拍', '人像'],
    description: '丝绒哑光纪实光矩：微抬光学黑位形成柔和雾面灰阶，收敛高饱和杂色，契合阴天街巷与室内静物叙事。',
    accentSwatch: ['#3c4347', '#879184', '#e3dfd7'],
    defaultOptics: {
      grainAmount: 11, grainSize: 26, grainRoughness: 34,
      halationAmount: 4, halationThreshold: 80, halationRadius: 30,
      vignetteAmount: -6, toe: 6, shoulder: 38, matteFade: 8, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-in', {
        blackFloor: 0.028,
        whiteCeiling: 0.978,
        contrastGamma: 0.98,
        pivot: 0.48,
        toeDensity: 0.04,
        shoulderKnee: 0.46,
        chromaScale: 0.80,
        shadowChromaDrop: 0.26,
        highlightChromaDrop: 0.40,
        shadowCast: [-0.0025, -0.0015],
        highlightCast: [0.0015, 0.0045],
        hueMods: [
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +2, chromaMul: 0.94, lightnessShift: +0.02 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +5, chromaMul: 0.76, lightnessShift: -0.01 },
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -8, chromaMul: 0.82, lightnessShift: 0.0 },
        ],
      }),
  },
  {
    id: 'sony-sh',
    name: 'Alpha SH · 浮光清透',
    subtitle: '索系 α 光矩谱系 · 亮调粉桃奶油肤色',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'ALPHA PRISM // SH',
    categoryLabel: '索尼 Sony',
    sceneTags: ['人像', '日常'],
    description: '高宽容度清透亮调人像光矩：阴影自然舒展，高光绵密柔顺，肤色呈清透粉桃奶油质感，逆光人像温润纯净。',
    accentSwatch: ['#6c8c99', '#e6b5a1', '#f7f3ed'],
    defaultOptics: {
      grainAmount: 6, grainSize: 22, grainRoughness: 28,
      halationAmount: 6, halationThreshold: 78, halationRadius: 34,
      bloomAmount: 18, vignetteAmount: 0, toe: 2, shoulder: 42, matteFade: 4, clarity: -4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-sh', {
        blackFloor: 0.024,
        whiteCeiling: 0.996,
        contrastGamma: 0.94,
        pivot: 0.42,
        toeDensity: -0.08,
        shoulderKnee: 0.48,
        chromaScale: 0.90,
        shadowChromaDrop: 0.22,
        highlightChromaDrop: 0.36,
        shadowCast: [-0.0035, -0.0025],
        midtoneCast: [0.0020, 0.0030],
        highlightCast: [0.0015, 0.0045],
        hueMods: [
          { centerDeg: 26, widthDeg: 28, hueShiftDeg: +5, chromaMul: 0.92, lightnessShift: +0.028 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +1, chromaMul: 0.93, lightnessShift: +0.036 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +8, chromaMul: 0.84, lightnessShift: +0.025 },
          { centerDeg: 248, widthDeg: 42, hueShiftDeg: -12, chromaMul: 0.90, lightnessShift: +0.022 },
        ],
      }),
  },
  {
    id: 'sony-scinetone',
    name: 'Sony S-Cinetone',
    subtitle: 'FX3 / VENICE 电影摄影机直出肤色',
    brand: 'sony',
    brandLogo: 'sony',
    filmCode: 'SONY VENICE // S-CINETONE',
    categoryLabel: '索尼 Sony',
    sceneTags: ['电影', '人像', '夜景'],
    description: '源自索尼旗舰电影机 VENICE 色彩科学：柔美饱满的中调肤色血色感、绵长顺滑的电影高光拐点与深青灰暗部。',
    accentSwatch: ['#203640', '#cf8668', '#e6ded3'],
    defaultOptics: {
      grainAmount: 10, grainSize: 25, grainRoughness: 34,
      halationAmount: 10, halationThreshold: 75, halationRadius: 36,
      bloomAmount: 14, vignetteAmount: -8, toe: 12, shoulder: 44, matteFade: 3, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('sony-scinetone', {
        blackFloor: 0.015,
        whiteCeiling: 0.985,
        contrastGamma: 1.03,
        pivot: 0.48,
        toeDensity: 0.10,
        shoulderKnee: 0.52,
        chromaScale: 0.96,
        shadowChromaDrop: 0.20,
        highlightChromaDrop: 0.38,
        shadowCast: [-0.0050, -0.0035],
        midtoneCast: [0.0030, 0.0045],
        highlightCast: [0.0015, 0.0055],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +4, chromaMul: 1.02, lightnessShift: +0.012 },
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +1, chromaMul: 1.02, lightnessShift: +0.022 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +6, chromaMul: 0.86, lightnessShift: -0.018 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -10, chromaMul: 0.94, lightnessShift: -0.015 },
        ],
      }),
  },

  // ======================== 8. CANON & NIKON (佳能红润人像 / 尼康富色调) ========================
  {
    id: 'canon-portrait',
    name: 'Canon Portrait · 红润肤色',
    subtitle: '佳能 EOS R5 II 清透粉白人像色彩科学',
    brand: 'canikon',
    brandLogo: 'canon',
    filmCode: 'CANON PICTURE STYLE // PORTRAIT',
    categoryLabel: '佳能 Canon',
    sceneTags: ['人像', '日常'],
    description: '精准复刻佳能人像直出口碑：巧妙抑制亚洲肤色暗黄相角，赋予面颊清透红润光泽，高光白净柔和。',
    accentSwatch: ['#54728c', '#e39e8c', '#f5efe9'],
    defaultOptics: {
      grainAmount: 4, grainSize: 20, grainRoughness: 26,
      halationAmount: 3, halationThreshold: 82, halationRadius: 28,
      bloomAmount: 10, vignetteAmount: -4, toe: 6, shoulder: 34, matteFade: 0, clarity: 2,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('canon-portrait', {
        blackFloor: 0.008,
        contrastGamma: 1.03,
        pivot: 0.47,
        toeDensity: 0.05,
        shoulderKnee: 0.38,
        chromaScale: 0.99,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.30,
        midtoneCast: [0.0028, 0.0012],
        highlightCast: [0.0015, 0.0025],
        hueMods: [
          { centerDeg: 26, widthDeg: 28, hueShiftDeg: +2, chromaMul: 1.02, lightnessShift: +0.018 },
          { centerDeg: 58, widthDeg: 30, hueShiftDeg: -5, chromaMul: 0.95, lightnessShift: +0.030 }, // Shifts sallow yellow-orange toward rosy peach!
          { centerDeg: 92, widthDeg: 28, hueShiftDeg: -6, chromaMul: 0.90, lightnessShift: +0.015 },
          { centerDeg: 252, widthDeg: 40, hueShiftDeg: -3, chromaMul: 1.02, lightnessShift: +0.005 },
        ],
      }),
  },
  {
    id: 'canon-standard',
    name: 'Canon Standard · 明快直出',
    subtitle: '佳能经典明快记忆色与通透风光',
    brand: 'canikon',
    brandLogo: 'canon',
    filmCode: 'CANON EOS COLOR SCIENCE',
    categoryLabel: '佳能 Canon',
    sceneTags: ['日常', '风光', '人像'],
    description: '温暖讨喜的佳能标准直出影调：绯红与暖橙鲜活饱满，晴空蔚蓝清澈，反差明快自然，全题材稳妥耐看。',
    accentSwatch: ['#286098', '#cf4838', '#edd6b4'],
    defaultOptics: {
      grainAmount: 4, grainSize: 20, grainRoughness: 26,
      halationAmount: 2, halationThreshold: 84, halationRadius: 26,
      vignetteAmount: -5, toe: 10, shoulder: 26, matteFade: 0, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('canon-standard', {
        contrastGamma: 1.09,
        pivot: 0.49,
        toeDensity: 0.14,
        shoulderKnee: 0.28,
        chromaScale: 1.06,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.24,
        midtoneCast: [0.0015, 0.0020],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +2, chromaMul: 1.08, lightnessShift: -0.008 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: -3, chromaMul: 0.98, lightnessShift: +0.018 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 1.02, lightnessShift: -0.01 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -2, chromaMul: 1.06, lightnessShift: -0.012 },
        ],
      }),
  },
  {
    id: 'nikon-rich-tone',
    name: 'Nikon Rich Tone · 富色调',
    subtitle: '尼康 Zf / Z8 高宽容度富色调人像风光',
    brand: 'canikon',
    brandLogo: 'nikon',
    filmCode: 'NIKON Z // RICH TONE PORTRAIT',
    categoryLabel: '尼康 Nikon',
    sceneTags: ['人像', '风光', '日常'],
    description: '源自尼康 Zf/Z8 富色调曲线：完整保留婚纱礼服与云层高光纹理，中低阶色彩饱满醇厚而不过度锐化反差。',
    accentSwatch: ['#2f4d66', '#c98f70', '#ede8df'],
    defaultOptics: {
      grainAmount: 5, grainSize: 22, grainRoughness: 28,
      halationAmount: 3, halationThreshold: 82, halationRadius: 28,
      vignetteAmount: -6, toe: 8, shoulder: 40, matteFade: 1, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('nikon-rich-tone', {
        blackFloor: 0.008,
        whiteCeiling: 0.994,
        contrastGamma: 1.02,
        pivot: 0.48,
        toeDensity: 0.08,
        shoulderKnee: 0.46,
        chromaScale: 1.01,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.26,
        hueMods: [
          { centerDeg: 54, widthDeg: 28, hueShiftDeg: +2, chromaMul: 0.97, lightnessShift: +0.020 },
          { centerDeg: 95, widthDeg: 30, hueShiftDeg: -3, chromaMul: 0.96, lightnessShift: +0.005 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +4, chromaMul: 0.96, lightnessShift: -0.012 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -4, chromaMul: 1.04, lightnessShift: -0.010 },
        ],
      }),
  },
  {
    id: 'nikon-carbon',
    name: 'Nikon Graphite · 曜石冷炭',
    subtitle: 'Z 光学谱系 · 石墨冷炭深沉人文街拍',
    brand: 'canikon',
    brandLogo: 'nikon',
    filmCode: 'NIKON OPTICS // GRAPHITE CARBON',
    categoryLabel: '尼康 Nikon',
    sceneTags: ['街拍', '电影', '日常'],
    description: '石墨冷炭纪实光矩：深邃冷炭暗部搭配低彩度橄榄灰绿与暖铜肤色，街头建筑与金属器物质感凌厉硬朗。',
    accentSwatch: ['#1d2124', '#636b59', '#c99362'],
    defaultOptics: {
      grainAmount: 16, grainSize: 28, grainRoughness: 42,
      halationAmount: 6, halationThreshold: 78, halationRadius: 30,
      vignetteAmount: -14, toe: 22, shoulder: 32, matteFade: 4, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('nikon-carbon', {
        blackFloor: 0.014,
        contrastGamma: 1.16,
        pivot: 0.50,
        toeDensity: 0.28,
        shoulderKnee: 0.36,
        chromaScale: 0.85,
        shadowChromaDrop: 0.30,
        highlightChromaDrop: 0.36,
        shadowCast: [-0.0030, -0.0025],
        midtoneCast: [0.0020, 0.0035],
        highlightCast: [0.0010, 0.0050],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +6, chromaMul: 0.96, lightnessShift: -0.02 },
          { centerDeg: 142, widthDeg: 45, hueShiftDeg: -8, chromaMul: 0.70, lightnessShift: -0.045 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: -8, chromaMul: 0.82, lightnessShift: -0.035 },
        ],
      }),
  },

  // ======================== 9. LAB SCANNERS & ARCHIVAL ROLLS (冲扫名机与传奇名卷) ========================
  {
    id: 'lab-frontier-sp3000',
    name: 'Frontier SP-3000',
    subtitle: '富士魔术手冲扫仪 · 日系青透空气感',
    brand: 'lab',
    brandLogo: 'fujifilm',
    filmCode: 'FUJIFILM FRONTIER SP-3000 SCAN',
    categoryLabel: '冲扫 Lab',
    sceneTags: ['胶片', '人像', '日常', '街拍'],
    description: '精准还原富士 Frontier SP-3000 激光冲扫仪灵魂：高光微泛薄荷青碧空气感、阴影微反差清脆、肤色粉白通透。',
    accentSwatch: ['#2c6b73', '#de9e85', '#e8f2ef'],
    defaultOptics: {
      grainAmount: 16, grainSize: 28, grainRoughness: 40,
      halationAmount: 8, halationThreshold: 76, halationRadius: 32,
      bloomAmount: 12, vignetteAmount: -6, toe: 12, shoulder: 36, matteFade: 3, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('lab-frontier-sp3000', {
        blackFloor: 0.015,
        whiteCeiling: 0.994,
        contrastGamma: 1.08,
        pivot: 0.46,
        toeDensity: 0.12,
        shoulderKnee: 0.42,
        chromaScale: 0.98,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.32,
        shadowCast: [-0.0055, -0.0015],  // Signature Frontier cool emerald-cyan shadow tint
        midtoneCast: [0.0015, 0.0035],
        highlightCast: [-0.0035, 0.0025], // Mint-airy Frontier sky/highlight breath
        hueMods: [
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.96, lightnessShift: +0.028 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +10, chromaMul: 0.88, lightnessShift: +0.012 }, // Emerald-cyan Japanese foliage
          { centerDeg: 248, widthDeg: 44, hueShiftDeg: -14, chromaMul: 0.98, lightnessShift: +0.015 }, // Turquoise-cyan sky
        ],
      }),
  },
  {
    id: 'lab-noritsu-hs1800',
    name: 'Noritsu HS-1800',
    subtitle: '诺日士冲扫仪 · 温润奶油黄调胶片',
    brand: 'lab',
    brandLogo: 'kodak',
    filmCode: 'NORITSU KOKI HS-1800 SCAN',
    categoryLabel: '冲扫 Lab',
    sceneTags: ['胶片', '人像', '日常'],
    description: '复刻独立暗房钟爱的诺日士 HS-1800 冲扫风格：宽广平顺的暗部阶调、温暖象牙奶油高光与自然真实的草木还原。',
    accentSwatch: ['#4f4a3f', '#d69e6b', '#f5ebd6'],
    defaultOptics: {
      grainAmount: 15, grainSize: 28, grainRoughness: 36,
      halationAmount: 8, halationThreshold: 77, halationRadius: 34,
      vignetteAmount: -5, toe: 6, shoulder: 40, matteFade: 4, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('lab-noritsu-hs1800', {
        blackFloor: 0.018,
        whiteCeiling: 0.992,
        contrastGamma: 1.02,
        pivot: 0.47,
        toeDensity: 0.04,
        shoulderKnee: 0.46,
        chromaScale: 0.96,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.30,
        shadowCast: [0.0010, 0.0030],
        midtoneCast: [0.0025, 0.0065],
        highlightCast: [0.0020, 0.0095],
        hueMods: [
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +2, chromaMul: 0.98, lightnessShift: +0.025 },
          { centerDeg: 95, widthDeg: 32, hueShiftDeg: -4, chromaMul: 1.02, lightnessShift: +0.015 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: -2, chromaMul: 0.90, lightnessShift: +0.005 },
        ],
      }),
  },
  {
    id: 'fuji-pro400h',
    name: 'Fujicolor PRO 400H',
    subtitle: '传奇停产四层感色负片 · 青碧高光',
    brand: 'lab',
    brandLogo: 'fujifilm',
    filmCode: 'FUJICOLOR PRO 400H (120)',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '人像', '日常', '风光'],
    description: '致敬富士停产中画幅传奇名卷 PRO 400H：第四感色层带来的清透薄荷青阴影与粉调肤色，婚礼与外景人像圣杯。',
    accentSwatch: ['#4a8280', '#e0a994', '#edf2ee'],
    defaultOptics: {
      grainAmount: 13, grainSize: 26, grainRoughness: 34,
      halationAmount: 7, halationThreshold: 78, halationRadius: 32,
      bloomAmount: 10, vignetteAmount: -4, toe: 6, shoulder: 42, matteFade: 3, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-pro400h', {
        blackFloor: 0.018,
        contrastGamma: 1.03,
        pivot: 0.46,
        toeDensity: 0.04,
        shoulderKnee: 0.48,
        chromaScale: 0.94,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.0060, -0.0020],
        midtoneCast: [-0.0010, 0.0025],
        highlightCast: [-0.0025, 0.0040],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +4, chromaMul: 0.95, lightnessShift: +0.02 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: +1, chromaMul: 0.94, lightnessShift: +0.032 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +12, chromaMul: 0.86, lightnessShift: +0.018 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -12, chromaMul: 0.94, lightnessShift: +0.020 },
        ],
      }),
  },
  {
    id: 'fuji-pro160ns',
    name: 'Fujicolor PRO 160NS',
    subtitle: '中画幅细腻影室人像负片',
    brand: 'lab',
    brandLogo: 'fujifilm',
    filmCode: 'FUJICOLOR PRO 160NS',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '人像', '日常'],
    description: '日本本土限定的 120 专业人像负片：极细颗粒与极其克制的反差斜率，中性偏清透的肤色还原如丝绸般顺滑。',
    accentSwatch: ['#5b7075', '#d9a693', '#f2efea'],
    defaultOptics: {
      grainAmount: 9, grainSize: 22, grainRoughness: 30,
      halationAmount: 5, halationThreshold: 80, halationRadius: 30,
      vignetteAmount: -4, toe: 4, shoulder: 44, matteFade: 2, clarity: 2,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('fuji-pro160ns', {
        blackFloor: 0.014,
        contrastGamma: 1.00,
        pivot: 0.47,
        toeDensity: 0.03,
        shoulderKnee: 0.48,
        chromaScale: 0.91,
        shadowChromaDrop: 0.20,
        highlightChromaDrop: 0.36,
        shadowCast: [-0.0030, -0.0010],
        highlightCast: [0.0010, 0.0035],
        hueMods: [
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +2, chromaMul: 0.93, lightnessShift: +0.026 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +7, chromaMul: 0.84, lightnessShift: +0.01 },
        ],
      }),
  },
  {
    id: 'cinestill-800t',
    name: 'CineStill 800T',
    subtitle: '除碳层钨丝电影卷 · 赛博雨夜红橙光晕',
    brand: 'lab',
    brandLogo: 'cinestill',
    filmCode: 'CINESTILL 800T TUNGSTEN',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '电影', '夜景', '街拍'],
    description: '剥离石墨防光晕层的电影钨丝卷：雨夜霓虹呈现迷幻冷翠青蓝，点光源周围绽放强烈朱红光晕（Halation）。',
    accentSwatch: ['#103c4a', '#e04832', '#b8e0dc'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 54,
      grainAmount: 24, grainSize: 36, grainRoughness: 46,
      halationAmount: 52, halationThreshold: 62, halationRadius: 56,
      bloomAmount: 20, vignetteAmount: -14, toe: 16, shoulder: 42, matteFade: 3, clarity: 6,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('cinestill-800t', {
        blackFloor: 0.016,
        contrastGamma: 1.10,
        pivot: 0.49,
        toeDensity: 0.18,
        shoulderKnee: 0.48,
        chromaScale: 1.08,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.28,
        shadowCast: [-0.013, -0.011],  // Deep tungsten teal-blue night balance
        midtoneCast: [-0.005, -0.003],
        highlightCast: [0.008, 0.009], // Hot glowing practicals
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: +4, chromaMul: 1.16, lightnessShift: +0.015 },
          { centerDeg: 195, widthDeg: 38, hueShiftDeg: -4, chromaMul: 1.14, lightnessShift: +0.01 },
          { centerDeg: 254, widthDeg: 46, hueShiftDeg: -16, chromaMul: 1.12, lightnessShift: -0.015 },
        ],
      }),
  },
  {
    id: 'ilford-fp4-125',
    name: 'Ilford FP4 Plus 125',
    subtitle: '伊尔福英伦古典银盐 · 细腻中灰阶',
    brand: 'lab',
    brandLogo: 'ilford',
    filmCode: 'ILFORD FP4 PLUS 125',
    categoryLabel: '名卷 Roll',
    sceneTags: ['黑白', '胶片', '风光', '人像'],
    isMonochrome: true,
    description: '英国伊尔福经典中速全色黑白胶卷：以极宽容的中灰阶过渡与古典冷调银盐纸基著称，建筑与肖像质感温雅。',
    accentSwatch: ['#17181a', '#787a7d', '#ededeb'],
    defaultOptics: {
      grainMode: 'silver', grainColorAmount: 0,
      grainAmount: 18, grainSize: 28, grainRoughness: 40,
      halationAmount: 5, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -8, toe: 14, shoulder: 36, matteFade: 2, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ilford-fp4-125', {
        blackFloor: 0.012,
        contrastGamma: 1.10,
        pivot: 0.48,
        toeDensity: 0.16,
        shoulderKnee: 0.38,
        monochrome: {
          weights: [0.33, 0.54, 0.13],
          toneAb: [-0.0004, -0.0008], // Subtle cool selenium-silver archival tone
        },
      }),
  },
  {
    id: 'ilford-hp5-400',
    name: 'Ilford HP5 Plus 400',
    subtitle: '伊尔福纪实黑白 · 街头粗犷银盐',
    brand: 'lab',
    brandLogo: 'ilford',
    filmCode: 'ILFORD HP5 PLUS 400',
    categoryLabel: '名卷 Roll',
    sceneTags: ['黑白', '街拍', '胶片'],
    isMonochrome: true,
    description: '新闻纪实与街头摄影长青黑白胶卷：宽广暗部宽容度配合硬朗中高光反差与扎实立方体银盐颗粒。',
    accentSwatch: ['#161615', '#6e6d6a', '#ebe9e4'],
    defaultOptics: {
      grainMode: 'silver', grainColorAmount: 0,
      grainAmount: 26, grainSize: 36, grainRoughness: 48,
      halationAmount: 6, halationThreshold: 78, halationRadius: 30,
      vignetteAmount: -10, toe: 18, shoulder: 32, matteFade: 3, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('ilford-hp5-400', {
        blackFloor: 0.016,
        contrastGamma: 1.16,
        pivot: 0.49,
        toeDensity: 0.20,
        shoulderKnee: 0.34,
        monochrome: {
          weights: [0.36, 0.52, 0.12],
          toneAb: [0.0004, 0.0014],
        },
      }),
  },
  {
    id: 'cinestill-400d',
    name: 'CineStill 400D',
    subtitle: '电影日光负片 · 柔金高光微红晕',
    brand: 'lab',
    brandLogo: 'cinestill',
    filmCode: 'CINESTILL 400DYNAMIC DAYLIGHT',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '电影', '日常', '人像'],
    description: '全天候日光型除碳层电影卷：温润柔和的暖金日光阶调、自然健康的肤色与高光边缘标志性珊瑚红光晕。',
    accentSwatch: ['#335d6e', '#d9694c', '#f2dfc4'],
    defaultOptics: {
      grainMode: 'color-dye', grainColorAmount: 46,
      grainAmount: 19, grainSize: 31, grainRoughness: 42,
      halationAmount: 36, halationThreshold: 68, halationRadius: 48,
      bloomAmount: 12, vignetteAmount: -8, toe: 10, shoulder: 42, matteFade: 3, clarity: 5,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('cinestill-400d', {
        blackFloor: 0.015,
        contrastGamma: 1.06,
        pivot: 0.48,
        toeDensity: 0.10,
        shoulderKnee: 0.46,
        chromaScale: 1.02,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.30,
        shadowCast: [-0.0035, -0.0020],
        midtoneCast: [0.0022, 0.0048],
        highlightCast: [0.0045, 0.0080],
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +4, chromaMul: 1.10, lightnessShift: +0.010 },
          { centerDeg: 56, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.98, lightnessShift: +0.020 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +4, chromaMul: 0.92, lightnessShift: -0.010 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -10, chromaMul: 1.04, lightnessShift: -0.012 },
        ],
      }),
  },
  {
    id: 'agfa-vista-200',
    name: 'AgfaPhoto Vista 200',
    subtitle: '阿格法绝版红标 · 德系浓烈暖红',
    brand: 'lab',
    brandLogo: 'minimal',
    filmCode: 'AGFAPHOTO VISTA PLUS 200',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '街拍', '日常', '风光'],
    description: '致敬停产绝版的阿格法红标民用卷：极具辨识度的艳丽阿格法正红、温暖明朗的午后黄调与生机盎然的草木翠绿。',
    accentSwatch: ['#c9302c', '#3c854b', '#ebd69c'],
    defaultOptics: {
      grainAmount: 19, grainSize: 32, grainRoughness: 42,
      halationAmount: 9, halationThreshold: 76, halationRadius: 34,
      vignetteAmount: -8, toe: 14, shoulder: 32, matteFade: 3, clarity: 8,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('agfa-vista-200', {
        blackFloor: 0.014,
        contrastGamma: 1.11,
        pivot: 0.48,
        toeDensity: 0.16,
        shoulderKnee: 0.36,
        chromaScale: 1.10,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.26,
        midtoneCast: [0.0025, 0.0055],
        highlightCast: [0.0020, 0.0075],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: +2, chromaMul: 1.20, lightnessShift: -0.012 }, // Iconic Agfa Red
          { centerDeg: 88, widthDeg: 32, hueShiftDeg: -3, chromaMul: 1.10, lightnessShift: +0.012 },
          { centerDeg: 140, widthDeg: 42, hueShiftDeg: +3, chromaMul: 1.08, lightnessShift: -0.015 },
          { centerDeg: 252, widthDeg: 40, hueShiftDeg: -6, chromaMul: 1.04, lightnessShift: -0.015 },
        ],
      }),
  },
  {
    id: 'polaroid-sx70',
    name: 'Polaroid SX-70 · 宝丽来',
    subtitle: '一次成像相纸 · 乳白褪色青棕梦境',
    brand: 'lab',
    brandLogo: 'polaroid',
    filmCode: 'POLAROID SX-70 INTEGRAL FILM',
    categoryLabel: '名卷 Roll',
    sceneTags: ['胶片', '日常', '人像'],
    description: '模拟宝丽来吐片显影药膜扩散特征：微抬乳灰黑位、温暖奶油桃粉高光与怀旧青绿阴影漂移，自带柔润光学呼吸感。',
    accentSwatch: ['#3c6361', '#d69d76', '#f2e8d5'],
    defaultOptics: {
      grainAmount: 14, grainSize: 34, grainRoughness: 38,
      halationAmount: 10, halationThreshold: 74, halationRadius: 38,
      bloomAmount: 16, vignetteAmount: -14, toe: 6, shoulder: 46, matteFade: 10, clarity: -4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('polaroid-sx70', {
        blackFloor: 0.036,
        whiteCeiling: 0.978,
        contrastGamma: 1.03,
        pivot: 0.48,
        toeDensity: 0.06,
        shoulderKnee: 0.50,
        chromaScale: 0.88,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.34,
        shadowCast: [-0.0075, -0.0015],
        midtoneCast: [0.0025, 0.0075],
        highlightCast: [0.0045, 0.0135],
        shadowHueTwistDeg: -10,
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +8, chromaMul: 0.96, lightnessShift: +0.010 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +12, chromaMul: 0.78, lightnessShift: -0.015 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -16, chromaMul: 0.86, lightnessShift: +0.010 },
        ],
      }),
  },

  // ======================== 10. OLYMPUS / OM SYSTEM (奥林巴斯瑞光色彩) ========================
  {
    id: 'olympus-zuiko-blue',
    name: 'Olympus Blue · 奥巴蓝',
    subtitle: 'E-1 柯达 CCD · 瑞光深海钴蓝',
    brand: 'olympus',
    brandLogo: 'olympus',
    filmCode: 'OLYMPUS E-1 // KODAK KAF-5101 CCD',
    categoryLabel: '奥林巴斯 Olympus',
    sceneTags: ['风光', '街拍', '日常'],
    description: '复刻传奇奥林巴斯 E-1 柯达全帧转移 CCD 灵魂「奥巴蓝」：晴空呈现深邃浓郁的地中海宝石钴蓝，阳光暖白石墙厚重通透。',
    accentSwatch: ['#12468a', '#2e7568', '#ece4d3'],
    defaultOptics: {
      grainAmount: 8, grainSize: 22, grainRoughness: 30,
      halationAmount: 3, halationThreshold: 82, halationRadius: 26,
      vignetteAmount: -8, toe: 16, shoulder: 26, matteFade: 0, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('olympus-zuiko-blue', {
        matrix: [
          1.020, -0.012, -0.008,
          -0.010, 1.015, -0.005,
          -0.016, -0.008, 1.024,
        ],
        blackFloor: 0.006,
        whiteCeiling: 0.996,
        contrastGamma: 1.11,
        pivot: 0.49,
        toeDensity: 0.18,
        shoulderKnee: 0.30,
        chromaScale: 1.08,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.24,
        shadowCast: [-0.0015, -0.0030],
        midtoneCast: [0.0010, 0.0025],
        highlightCast: [0.0018, 0.0060],
        hueMods: [
          { centerDeg: 28, widthDeg: 30, hueShiftDeg: +2, chromaMul: 1.06, lightnessShift: -0.012 },
          { centerDeg: 86, widthDeg: 30, hueShiftDeg: -2, chromaMul: 1.08, lightnessShift: +0.010 },
          { centerDeg: 142, widthDeg: 40, hueShiftDeg: +3, chromaMul: 1.04, lightnessShift: -0.020 },
          { centerDeg: 206, widthDeg: 34, hueShiftDeg: +6, chromaMul: 1.16, lightnessShift: -0.028 }, // Pull cyan sky toward deep cobalt!
          { centerDeg: 252, widthDeg: 48, hueShiftDeg: +3, chromaMul: 1.24, lightnessShift: -0.052 }, // Signature dense Olympus Blue!
        ],
      }),
  },
  {
    id: 'olympus-vivid-nature',
    name: 'Zuiko Natural · 瑞光灵动',
    subtitle: 'OM 自然浓郁 · 翠绿与通透晴空',
    brand: 'olympus',
    brandLogo: 'olympus',
    filmCode: 'OM SYSTEM // ZUIKO NATURAL VIVID',
    categoryLabel: '奥林巴斯 Olympus',
    sceneTags: ['风光', '日常', '人像'],
    description: '瑞光 Zuiko Digital 标志性山野旅拍色彩：清澈碧水与鲜嫩翡翠植被层次分明，肤色红润明快而不过饱和溢出。',
    accentSwatch: ['#2168a6', '#2e8b57', '#e39878'],
    defaultOptics: {
      grainAmount: 6, grainSize: 20, grainRoughness: 28,
      halationAmount: 3, halationThreshold: 84, halationRadius: 24,
      vignetteAmount: -4, toe: 10, shoulder: 24, matteFade: 0, clarity: 10,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('olympus-vivid-nature', {
        contrastGamma: 1.08,
        pivot: 0.48,
        toeDensity: 0.12,
        shoulderKnee: 0.28,
        chromaScale: 1.10,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.24,
        hueMods: [
          { centerDeg: 54, widthDeg: 28, hueShiftDeg: +1, chromaMul: 0.98, lightnessShift: +0.018 },
          { centerDeg: 140, widthDeg: 42, hueShiftDeg: +5, chromaMul: 1.14, lightnessShift: -0.012 },
          { centerDeg: 204, widthDeg: 36, hueShiftDeg: +2, chromaMul: 1.14, lightnessShift: -0.015 },
          { centerDeg: 252, widthDeg: 44, hueShiftDeg: +2, chromaMul: 1.16, lightnessShift: -0.028 },
        ],
      }),
  },
  {
    id: 'olympus-penf-chrome',
    name: 'PEN-F Color 2 · 复古正片',
    subtitle: 'PEN-F 色彩转盘 · 半格街头浓彩',
    brand: 'olympus',
    brandLogo: 'olympus',
    filmCode: 'OLYMPUS PEN-F // COLOR PROFILE 2',
    categoryLabel: '奥林巴斯 Olympus',
    sceneTags: ['街拍', '胶片', '日常'],
    description: '致敬一代神机 PEN-F 前置创意转盘 Color Profile 2：扎实厚重的暗部密度、浓郁琥珀暖黄与微青深蓝街头正片感。',
    accentSwatch: ['#1d4259', '#c98832', '#bc3e34'],
    defaultOptics: {
      grainAmount: 18, grainSize: 30, grainRoughness: 42,
      halationAmount: 7, halationThreshold: 78, halationRadius: 30,
      vignetteAmount: -14, toe: 22, shoulder: 28, matteFade: 2, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('olympus-penf-chrome', {
        blackFloor: 0.010,
        contrastGamma: 1.16,
        pivot: 0.49,
        toeDensity: 0.24,
        shoulderKnee: 0.34,
        chromaScale: 1.06,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.30,
        shadowCast: [-0.0030, -0.0020],
        midtoneCast: [0.0020, 0.0040],
        highlightCast: [0.0015, 0.0065],
        hueMods: [
          { centerDeg: 26, widthDeg: 34, hueShiftDeg: +3, chromaMul: 1.12, lightnessShift: -0.020 },
          { centerDeg: 86, widthDeg: 34, hueShiftDeg: -4, chromaMul: 1.15, lightnessShift: -0.010 },
          { centerDeg: 140, widthDeg: 42, hueShiftDeg: -6, chromaMul: 0.88, lightnessShift: -0.035 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -8, chromaMul: 1.10, lightnessShift: -0.038 },
        ],
      }),
  },
  {
    id: 'olympus-penf-mono2',
    name: 'PEN-F Mono 2 · 经典银盐',
    subtitle: 'PEN-F 黑白转盘 · 橙黄镜高反差',
    brand: 'olympus',
    brandLogo: 'olympus',
    filmCode: 'OLYMPUS PEN-F // MONO PROFILE 2',
    categoryLabel: '奥林巴斯 Olympus',
    sceneTags: ['黑白', '街拍', '胶片'],
    isMonochrome: true,
    description: '复刻 PEN-F 前置黑白转盘最受追捧的 Mono Profile 2：内置光学橙黄滤镜压暗蓝天，配合粗犷银盐颗粒与自然暗角。',
    accentSwatch: ['#111214', '#6c6e70', '#f0efeb'],
    defaultOptics: {
      grainMode: 'silver', grainColorAmount: 0,
      grainAmount: 24, grainSize: 34, grainRoughness: 46,
      halationAmount: 5, halationThreshold: 80, halationRadius: 28,
      vignetteAmount: -18, toe: 26, shoulder: 28, matteFade: 2, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('olympus-penf-mono2', {
        blackFloor: 0.008,
        contrastGamma: 1.22,
        pivot: 0.50,
        toeDensity: 0.28,
        shoulderKnee: 0.30,
        monochrome: {
          weights: [0.48, 0.42, 0.10],
          toneAb: [0.0002, 0.0008],
        },
      }),
  },

  // ======================== 11. MINOLTA / ROKKOR (美能达绿袖与甜美色彩科学) ========================
  {
    id: 'minolta-rokkor-warm',
    name: 'Minolta Rokkor · 绿袖油润',
    subtitle: 'MC/MD 绿膜镜头 · 温润油画感',
    brand: 'minolta',
    brandLogo: 'minolta',
    filmCode: 'MINOLTA MC ROKKOR // ACHROMATIC',
    categoryLabel: '美能达 Minolta',
    sceneTags: ['日常', '胶片', '人像', '风光'],
    description: '还原美能达著名的双层绿膜（Achromatic Coating）光学发色：中间调如古典油画般温润醇厚，草木呈雅致苍翠橄榄调。',
    accentSwatch: ['#395949', '#c47b52', '#ebd9be'],
    defaultOptics: {
      grainAmount: 14, grainSize: 28, grainRoughness: 36,
      halationAmount: 9, halationThreshold: 76, halationRadius: 34,
      bloomAmount: 10, vignetteAmount: -8, toe: 10, shoulder: 38, matteFade: 3, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('minolta-rokkor-warm', {
        matrix: [
          1.022, -0.010, -0.012,
          -0.006, 1.012, -0.006,
          -0.010, 0.016, 0.994,
        ],
        blackFloor: 0.016,
        whiteCeiling: 0.992,
        contrastGamma: 1.05,
        pivot: 0.48,
        toeDensity: 0.10,
        shoulderKnee: 0.44,
        chromaScale: 1.02,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.30,
        shadowCast: [0.0010, 0.0025],
        midtoneCast: [0.0028, 0.0052],
        highlightCast: [0.0022, 0.0075],
        hueMods: [
          { centerDeg: 28, widthDeg: 32, hueShiftDeg: +3, chromaMul: 1.06, lightnessShift: -0.010 },
          { centerDeg: 56, widthDeg: 30, hueShiftDeg: -1, chromaMul: 0.98, lightnessShift: +0.020 },
          { centerDeg: 140, widthDeg: 44, hueShiftDeg: -5, chromaMul: 0.96, lightnessShift: -0.018 }, // Painterly Rokkor olive-jade
          { centerDeg: 250, widthDeg: 42, hueShiftDeg: -6, chromaMul: 0.98, lightnessShift: -0.015 },
        ],
      }),
  },
  {
    id: 'minolta-alpha-sweet',
    name: 'Minolta α-Sweet · 粉润人像',
    subtitle: 'α-7D CCD 色彩计标定 · 奶油肤色',
    brand: 'minolta',
    brandLogo: 'minolta',
    filmCode: 'KONICA MINOLTA ALPHA-7 DIGITAL',
    categoryLabel: '美能达 Minolta',
    sceneTags: ['人像', '日常'],
    description: '源自柯尼卡美能达光学色彩计实验室的传奇 CCD 人像曲线：褪去亚洲肤色暗沉黄气，赋予粉润象牙透亮感与奶油般虚化高光。',
    accentSwatch: ['#54728c', '#e6a394', '#f7efe8'],
    defaultOptics: {
      grainAmount: 7, grainSize: 22, grainRoughness: 28,
      halationAmount: 4, halationThreshold: 82, halationRadius: 28,
      bloomAmount: 8, vignetteAmount: -4, toe: 6, shoulder: 36, matteFade: 1, clarity: 2,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('minolta-alpha-sweet', {
        blackFloor: 0.010,
        whiteCeiling: 0.996,
        contrastGamma: 1.03,
        pivot: 0.47,
        toeDensity: 0.06,
        shoulderKnee: 0.42,
        chromaScale: 0.98,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.28,
        midtoneCast: [0.0022, 0.0018],
        highlightCast: [0.0018, 0.0032],
        hueMods: [
          { centerDeg: 46, widthDeg: 28, hueShiftDeg: -3, chromaMul: 0.97, lightnessShift: +0.028 }, // Rosy-ivory skin lift
          { centerDeg: 78, widthDeg: 28, hueShiftDeg: -7, chromaMul: 0.88, lightnessShift: +0.022 }, // Remove muddy yellow-ochre skin cast
          { centerDeg: 142, widthDeg: 40, hueShiftDeg: +6, chromaMul: 0.96, lightnessShift: +0.010 },
          { centerDeg: 250, widthDeg: 42, hueShiftDeg: -4, chromaMul: 1.02, lightnessShift: +0.008 },
        ],
      }),
  },
  {
    id: 'minolta-tc1-street',
    name: 'Minolta TC-1 · 钛金街拍',
    subtitle: 'G-Rokkor 28/3.5 · 东京暮色纪实',
    brand: 'minolta',
    brandLogo: 'minolta',
    filmCode: 'MINOLTA TC-1 // G-ROKKOR 28MM',
    categoryLabel: '美能达 Minolta',
    sceneTags: ['街拍', '胶片', '夜景'],
    description: '致敬美能达钛金属袖珍机皇 TC-1 与传奇 G-Rokkor 28mm 镜片：极具氛围的天然圆润暗角、深邃靛蓝暮色与清脆中心锐度。',
    accentSwatch: ['#1b2f4d', '#c96f44', '#d8d2c7'],
    defaultOptics: {
      grainAmount: 17, grainSize: 30, grainRoughness: 42,
      halationAmount: 10, halationThreshold: 76, halationRadius: 34,
      vignetteAmount: -22, toe: 18, shoulder: 30, matteFade: 2, clarity: 14,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('minolta-tc1-street', {
        blackFloor: 0.012,
        contrastGamma: 1.14,
        pivot: 0.49,
        toeDensity: 0.22,
        shoulderKnee: 0.34,
        chromaScale: 1.02,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.28,
        shadowCast: [-0.0025, -0.0040],
        midtoneCast: [0.0015, 0.0030],
        highlightCast: [0.0025, 0.0065],
        hueMods: [
          { centerDeg: 28, widthDeg: 34, hueShiftDeg: +4, chromaMul: 1.08, lightnessShift: -0.012 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +4, chromaMul: 0.88, lightnessShift: -0.025 },
          { centerDeg: 256, widthDeg: 44, hueShiftDeg: +2, chromaMul: 1.10, lightnessShift: -0.032 },
        ],
      }),
  },
  {
    id: 'minolta-cle-chronicle',
    name: 'Minolta CLE · 旁轴纪实',
    subtitle: 'M-Rokkor 40/2 · 清朗人文胶片',
    brand: 'minolta',
    brandLogo: 'minolta',
    filmCode: 'MINOLTA CLE // M-ROKKOR 40MM F2',
    categoryLabel: '美能达 Minolta',
    sceneTags: ['街拍', '日常', '人像'],
    description: '源自美能达经典旁轴 CLE 与 M-Rokkor 40mm 镜头：开放通透的暗部细节、克制干净的人文纪实色彩与清朗空气感。',
    accentSwatch: ['#36566e', '#768c74', '#e3dcd0'],
    defaultOptics: {
      grainAmount: 13, grainSize: 26, grainRoughness: 36,
      halationAmount: 6, halationThreshold: 79, halationRadius: 30,
      vignetteAmount: -10, toe: 10, shoulder: 32, matteFade: 2, clarity: 9,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('minolta-cle-chronicle', {
        blackFloor: 0.014,
        contrastGamma: 1.07,
        pivot: 0.48,
        toeDensity: 0.10,
        shoulderKnee: 0.36,
        chromaScale: 0.94,
        shadowChromaDrop: 0.18,
        highlightChromaDrop: 0.32,
        shadowCast: [-0.0015, -0.0010],
        highlightCast: [0.0012, 0.0040],
        hueMods: [
          { centerDeg: 26, widthDeg: 30, hueShiftDeg: +3, chromaMul: 1.04, lightnessShift: -0.010 },
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: 0, chromaMul: 0.95, lightnessShift: +0.016 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +3, chromaMul: 0.90, lightnessShift: -0.012 },
          { centerDeg: 252, widthDeg: 42, hueShiftDeg: -5, chromaMul: 0.98, lightnessShift: -0.015 },
        ],
      }),
  },

  // ======================== 12. ZEISS & CONTAX (蔡司 T* 德味立体与康泰时传奇) ========================
  {
    id: 'zeiss-tstar-pop',
    name: 'ZEISS T* · 德味立体',
    subtitle: '蔡司 T* 镀膜 · 高微反差与蔡司红',
    brand: 'zeiss',
    brandLogo: 'zeiss',
    filmCode: 'CARL ZEISS T* MULTI-COATING',
    categoryLabel: '蔡司 ZEISS',
    sceneTags: ['风光', '街拍', '人像'],
    description: '复刻卡尔·蔡司 T* 多层镀膜著名的「3D 立体剥离感」：零眩光纯净深黑底、极具穿透力的微反差、醇厚蔡司绯红与皇家深蓝。',
    accentSwatch: ['#163878', '#b0232a', '#d9d5cc'],
    defaultOptics: {
      grainAmount: 7, grainSize: 22, grainRoughness: 30,
      halationAmount: 3, halationThreshold: 84, halationRadius: 24,
      vignetteAmount: -10, toe: 20, shoulder: 24, matteFade: 0, clarity: 16,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('zeiss-tstar-pop', {
        matrix: [
          1.025, -0.015, -0.010,
          -0.010, 1.020, -0.010,
          -0.012, -0.012, 1.024,
        ],
        blackFloor: 0.004,
        whiteCeiling: 0.998,
        contrastGamma: 1.14,
        pivot: 0.50,
        toeDensity: 0.22,
        shoulderKnee: 0.28,
        chromaScale: 1.07,
        shadowChromaDrop: 0.12,
        highlightChromaDrop: 0.22,
        hueMods: [
          { centerDeg: 25, widthDeg: 32, hueShiftDeg: -2, chromaMul: 1.16, lightnessShift: -0.022 },  // Signature deep Zeiss crimson
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +4, chromaMul: 1.04, lightnessShift: -0.026 }, // Dense Black Forest pine green
          { centerDeg: 256, widthDeg: 44, hueShiftDeg: +3, chromaMul: 1.15, lightnessShift: -0.030 }, // Deep royal blue
        ],
      }),
  },
  {
    id: 'contax-t3-sonnar',
    name: 'CONTAX T3 · 钛金胶片',
    subtitle: 'Sonnar 35/2.8 T* · 时尚杂志暖调',
    brand: 'zeiss',
    brandLogo: 'contax',
    filmCode: 'CONTAX T3 // SONNAR 2.8/35 T*',
    categoryLabel: '康泰时 CONTAX',
    sceneTags: ['胶片', '人像', '日常', '街拍'],
    description: '千禧年代时尚摄影师随身胶片机皇 CONTAX T2 / T3 质感：油润浓黑的蔡司暗部搭配温暖金润的闪光灯肤色与鲜明原色。',
    accentSwatch: ['#242220', '#c94c38', '#ebd3b0'],
    defaultOptics: {
      grainAmount: 16, grainSize: 28, grainRoughness: 38,
      halationAmount: 9, halationThreshold: 76, halationRadius: 32,
      vignetteAmount: -12, toe: 18, shoulder: 32, matteFade: 2, clarity: 12,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('contax-t3-sonnar', {
        blackFloor: 0.010,
        contrastGamma: 1.13,
        pivot: 0.48,
        toeDensity: 0.20,
        shoulderKnee: 0.36,
        chromaScale: 1.06,
        shadowChromaDrop: 0.14,
        highlightChromaDrop: 0.28,
        shadowCast: [-0.0010, 0.0010],
        midtoneCast: [0.0028, 0.0052],
        highlightCast: [0.0020, 0.0078],
        hueMods: [
          { centerDeg: 26, widthDeg: 32, hueShiftDeg: +2, chromaMul: 1.12, lightnessShift: -0.015 },
          { centerDeg: 55, widthDeg: 28, hueShiftDeg: +1, chromaMul: 1.00, lightnessShift: +0.020 },
          { centerDeg: 142, widthDeg: 42, hueShiftDeg: +2, chromaMul: 0.96, lightnessShift: -0.020 },
          { centerDeg: 254, widthDeg: 42, hueShiftDeg: -3, chromaMul: 1.08, lightnessShift: -0.022 },
        ],
      }),
  },
  {
    id: 'contax-645-planar',
    name: 'CONTAX 645 · 奶油中画幅',
    subtitle: 'Planar 80/2 T* · 空气感清透人像',
    brand: 'zeiss',
    brandLogo: 'contax',
    filmCode: 'CONTAX 645 // PLANAR T* 80MM F2',
    categoryLabel: '康泰时 CONTAX',
    sceneTags: ['人像', '胶片', '风光'],
    description: '婚礼与艺术人像殿堂组合（CONTAX 645 + Planar 80/2 + 120 负片）：柔滑绵长的高光溢出过渡、清雅薄荷灰绿草木与白皙肤质。',
    accentSwatch: ['#547a76', '#dfa995', '#f5f2eb'],
    defaultOptics: {
      grainAmount: 10, grainSize: 22, grainRoughness: 30,
      halationAmount: 6, halationThreshold: 79, halationRadius: 32,
      bloomAmount: 12, vignetteAmount: -6, toe: 6, shoulder: 44, matteFade: 2, clarity: 4,
    },
    lutSize: 33,
    buildLut: () =>
      synthesizeCalibratedLut('contax-645-planar', {
        blackFloor: 0.014,
        whiteCeiling: 0.996,
        contrastGamma: 1.04,
        pivot: 0.46,
        toeDensity: 0.06,
        shoulderKnee: 0.46,
        chromaScale: 0.95,
        shadowChromaDrop: 0.16,
        highlightChromaDrop: 0.32,
        shadowCast: [-0.0035, -0.0010],
        midtoneCast: [0.0005, 0.0030],
        highlightCast: [-0.0010, 0.0045],
        hueMods: [
          { centerDeg: 54, widthDeg: 30, hueShiftDeg: +1, chromaMul: 0.95, lightnessShift: +0.030 },
          { centerDeg: 142, widthDeg: 44, hueShiftDeg: +9, chromaMul: 0.86, lightnessShift: +0.018 },
          { centerDeg: 250, widthDeg: 44, hueShiftDeg: -10, chromaMul: 0.96, lightnessShift: +0.016 },
        ],
      }),
  },
];

export const NO_LUT_PROFILE_ID = 'none';

export function isNoLutProfile(id?: string | null): boolean {
  return !id || id === NO_LUT_PROFILE_ID;
}

const IDENTITY_LUT_CACHE = new Map<number, Float32Array>();

export function buildIdentityLut33(size = 33): Float32Array {
  const hit = IDENTITY_LUT_CACHE.get(size);
  if (hit) return hit;
  const out = new Float32Array(size * size * size * 3);
  let ptr = 0;
  for (let bz = 0; bz < size; bz++) {
    const sb = bz / (size - 1);
    for (let gy = 0; gy < size; gy++) {
      const sg = gy / (size - 1);
      for (let rx = 0; rx < size; rx++) {
        out[ptr++] = rx / (size - 1);
        out[ptr++] = sg;
        out[ptr++] = sb;
      }
    }
  }
  IDENTITY_LUT_CACHE.set(size, out);
  return out;
}

export function getProfileById(id: string): FilmProfileSpec {
  const found = BUILTIN_FILM_PROFILES.find((p) => p.id === id) ?? BUILTIN_FILM_PROFILES[1];
  return {
    ...found,
    defaultOptics: {
      grainMode: found.isMonochrome ? 'silver' : 'color-dye',
      grainColorAmount: found.isMonochrome ? 0 : 48,
      bloomAmount: found.id === 'ricoh-negative' ? 16 : found.id === 'kodak-vision3-500t' ? 14 : 0,
      ...found.defaultOptics,
    },
  };
}

// Bake full recipe (active 3D LUT + parametric tone/WB/calibration/mixer/grading) into a standard 33^3 .cube LUT string!
export function exportRecipeAsCubeLut(
  recipe: DevelopRecipe,
  baseLutData: Float32Array,
  baseLutSize: number,
  title = 'LutFilms Optical Recipe'
): string {
  const outSize = 33;
  const wb = buildBradfordWhiteBalanceGains(recipe.temperature, recipe.tint);
  const expGain = Math.pow(2, recipe.exposure);
  const cal = buildCameraCalibrationMatrix(
    recipe.calRedHue, recipe.calRedSat,
    recipe.calGreenHue, recipe.calGreenSat,
    recipe.calBlueHue, recipe.calBlueSat
  );

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
    return t * t * (3 - 2 * t);
  };

  const maxIdx = baseLutSize - 1;
  const fetchNode = (rx: number, gy: number, bz: number): [number, number, number] => {
    const x = Math.min(maxIdx, Math.max(0, rx));
    const y = Math.min(maxIdx, Math.max(0, gy));
    const z = Math.min(maxIdx, Math.max(0, bz));
    const idx = ((z * baseLutSize + y) * baseLutSize + x) * 3;
    return [baseLutData[idx], baseLutData[idx + 1], baseLutData[idx + 2]];
  };

  // Exact Tetrahedral 3D LUT interpolation (eliminates nearest-neighbor stair-stepping in exported .cube)
  const sampleBaseTetrahedral = (sr: number, sg: number, sb: number): [number, number, number] => {
    const pr = clamp01(sr) * maxIdx;
    const pg = clamp01(sg) * maxIdx;
    const pb = clamp01(sb) * maxIdx;
    const bx = Math.min(maxIdx, Math.floor(pr));
    const by = Math.min(maxIdx, Math.floor(pg));
    const bz = Math.min(maxIdx, Math.floor(pb));
    const fr = pr - bx;
    const fg = pg - by;
    const fb = pb - bz;

    const c000 = fetchNode(bx, by, bz);
    const c111 = fetchNode(bx + 1, by + 1, bz + 1);
    let cA: [number, number, number];
    let cB: [number, number, number];
    let w1: number, w2: number, w3: number;

    if (fr >= fg) {
      if (fg >= fb) {
        cA = fetchNode(bx + 1, by, bz);
        cB = fetchNode(bx + 1, by + 1, bz);
        w1 = fr; w2 = fg; w3 = fb;
      } else if (fr >= fb) {
        cA = fetchNode(bx + 1, by, bz);
        cB = fetchNode(bx + 1, by, bz + 1);
        w1 = fr; w2 = fb; w3 = fg;
      } else {
        cA = fetchNode(bx, by, bz + 1);
        cB = fetchNode(bx + 1, by, bz + 1);
        w1 = fb; w2 = fr; w3 = fg;
      }
    } else {
      if (fb >= fg) {
        cA = fetchNode(bx, by, bz + 1);
        cB = fetchNode(bx, by + 1, bz + 1);
        w1 = fb; w2 = fg; w3 = fr;
      } else if (fb >= fr) {
        cA = fetchNode(bx, by + 1, bz);
        cB = fetchNode(bx, by + 1, bz + 1);
        w1 = fg; w2 = fb; w3 = fr;
      } else {
        cA = fetchNode(bx, by + 1, bz);
        cB = fetchNode(bx + 1, by + 1, bz);
        w1 = fg; w2 = fr; w3 = fb;
      }
    }

    return [
      clamp01(c000[0] + w1 * (cA[0] - c000[0]) + w2 * (cB[0] - cA[0]) + w3 * (c111[0] - cB[0])),
      clamp01(c000[1] + w1 * (cA[1] - c000[1]) + w2 * (cB[1] - cA[1]) + w3 * (c111[1] - cB[1])),
      clamp01(c000[2] + w1 * (cA[2] - c000[2]) + w2 * (cB[2] - cA[2]) + w3 * (c111[2] - cB[2])),
    ];
  };

  const wheelToVec = (w: { hue: number; sat: number; luma: number }): [number, number, number] => {
    const rad = (w.hue * Math.PI) / 180;
    const amp = (w.sat / 100) * 0.055;
    return [Math.cos(rad) * amp, Math.sin(rad) * amp, w.luma / 100];
  };
  const gSh = wheelToVec(recipe.shadowsWheel);
  const gMid = wheelToVec(recipe.midtonesWheel);
  const gHi = wheelToVec(recipe.highlightsWheel);
  const uGradeBal = recipe.gradingBalance / 100;

  const uShadows = recipe.shadows / 100;
  const uBlacks = recipe.blacks / 100;
  const uHighlights = recipe.highlights / 100;
  const uWhites = recipe.whites / 100;
  const uToe = recipe.toe / 100;
  const uShoulder = recipe.shoulder / 100;
  const uMatte = recipe.matteFade / 100;
  const uSkinProt = recipe.skinProtection / 100;
  const uVibrance = recipe.vibrance / 100;
  const uSat = recipe.saturation / 100;
  const totalContrast = (recipe.contrast + recipe.slope) / 100;

  const lines: string[] = [
    '# Created by LUTFILMS · 潜影台 (https://www.lutfilms.com | https://github.com/MrDannyWu/lutfilms)',
    '# Software License: GNU AGPL-3.0 | Master Presets & Spectral Tables: CC BY-NC-ND 4.0',
    `TITLE "${title.replace(/"/g, '')}"`,
    `LUT_3D_SIZE ${outSize}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
  ];

  const bandCenters = [26, 56, 96, 142, 196, 254, 298, 338];
  const bandWidths = [34, 30, 34, 44, 42, 44, 38, 36];
  const cMaster = evaluateMonotoneSpline256(recipe.curves.master);
  const cRed = evaluateMonotoneSpline256(recipe.curves.red);
  const cGreen = evaluateMonotoneSpline256(recipe.curves.green);
  const cBlue = evaluateMonotoneSpline256(recipe.curves.blue);
  const sample1D = (arr: Float32Array, v: number) => {
    const pos = clamp01(v) * 255;
    const i0 = Math.min(255, Math.floor(pos));
    const i1 = Math.min(255, i0 + 1);
    const f = pos - i0;
    return arr[i0] + (arr[i1] - arr[i0]) * f;
  };

  for (let bz = 0; bz < outSize; bz++) {
    const sb = bz / (outSize - 1);
    for (let gy = 0; gy < outSize; gy++) {
      const sg = gy / (outSize - 1);
      for (let rx = 0; rx < outSize; rx++) {
        const sr = rx / (outSize - 1);

        const lr = srgbToLinear(sr) * wb[0] * expGain;
        const lg = srgbToLinear(sg) * wb[1] * expGain;
        const lb = srgbToLinear(sb) * wb[2] * expGain;

        // Column-major mat3 multiply + soft highlight knee above 0.76
        const softKnee = (v: number) => {
          const pos = Math.max(0, v);
          if (pos <= 0.76) return pos;
          const over = pos - 0.76;
          return 0.76 + over / (1 + over * (0.45 + uShoulder * 0.95));
        };
        const cr = softKnee(cal[0] * lr + cal[3] * lg + cal[6] * lb);
        const cg = softKnee(cal[1] * lr + cal[4] * lg + cal[7] * lb);
        const cb = softKnee(cal[2] * lr + cal[5] * lg + cal[8] * lb);

        let [L, a, b] = linearSrgbToOklab(cr, cg, cb);
        L = Math.max(0, Math.min(1.35, L));

        const shadowMask = Math.pow(clamp01(1 - L / 0.60), 1.55);
        L += uShadows * 0.36 * shadowMask * (0.22 + 0.78 * smoothstep(0.0, 0.05, L));
        const blackMask = Math.pow(clamp01(1 - L / 0.38), 1.95);
        L += uBlacks * 0.24 * blackMask;
        const hiMask = Math.pow(clamp01((L - 0.38) / 0.68), 1.40);
        L += uHighlights * 0.36 * hiMask;
        const whiteMask = Math.pow(clamp01((L - 0.62) / 0.44), 1.65);
        L += uWhites * 0.24 * whiteMask;
        L = clamp01(L);

        if (Math.abs(totalContrast) > 0.001) {
          const s = L - 0.5;
          L = clamp01(0.5 + Math.sign(s) * Math.pow(Math.abs(s) * 2, Math.max(0.45, 1 - totalContrast * 0.52)) * 0.5);
        }
        if (uToe > 0.001) {
          const tm = (1 - L) * (1 - L);
          const smooth = L * L * (3 - 2 * L);
          L = L + (smooth - L) * (uToe * 0.42 * tm);
        }
        if (uShoulder > 0.001 && L > 0.58) {
          const t = (L - 0.58) / 0.42;
          const rolled = 0.58 + 0.42 * (t / (1 + uShoulder * 0.75 * t * (1 - t * 0.35))) * (1 + uShoulder * 0.75 * 0.65);
          L = L + (clamp01(rolled) - L) * (uShoulder * 0.65);
        }
        if (uMatte > 0.001) {
          L = uMatte * 0.18 + L * (1 - uMatte * 0.16);
        }

        const darkGuard = smoothstep(0.0, 0.025, L);
        a *= darkGuard;
        b *= darkGuard;

        const preC = Math.hypot(a, b);
        const preHue = (((Math.atan2(b, a) * 180) / Math.PI) + 360) % 360;
        const skinConf =
          (1 - smoothstep(14, 28, angularDistanceDeg(preHue, 50))) *
          smoothstep(0.018, 0.042, preC) *
          (1 - smoothstep(0.125, 0.175, preC)) *
          smoothstep(0.24, 0.38, L) *
          (1 - smoothstep(0.84, 0.96, L));

        const [pr, pg, pb] = oklabToLinearSrgb(L, a, b);
        const preR = sample1D(cRed, sample1D(cMaster, linearToSrgb(Math.max(0, pr))));
        const preG = sample1D(cGreen, sample1D(cMaster, linearToSrgb(Math.max(0, pg))));
        const preB = sample1D(cBlue, sample1D(cMaster, linearToSrgb(Math.max(0, pb))));

        const [lutR, lutG, lutB] = sampleBaseTetrahedral(preR, preG, preB);
        const str = recipe.profileStrength / 100;
        const mixR = clamp01(preR + (lutR - preR) * str);
        const mixG = clamp01(preG + (lutG - preG) * str);
        const mixB = clamp01(preB + (lutB - preB) * str);

        let [pL, pa, pbLab] = linearSrgbToOklab(srgbToLinear(mixR), srgbToLinear(mixG), srgbToLinear(mixB));
        if (uSkinProt > 0.005 && skinConf > 0.01) {
          const prot = skinConf * uSkinProt * 0.72;
          pa = pa + (a * 0.96 - pa) * prot;
          pbLab = pbLab + (b * 0.96 - pbLab) * prot;
          pL = pL + (Math.max(pL, L) - pL) * (prot * 0.35);
        }

        let C = Math.hypot(pa, pbLab);
        let hRad = Math.atan2(pbLab, pa);
        const hDeg = ((hRad * 180) / Math.PI + 360) % 360;
        const chromaGate = smoothstep(0.008, 0.042, C);

        MIXER_BAND_ORDER.forEach((bandId, i) => {
          const m = recipe.mixer[bandId];
          if (Math.abs(m.hue) + Math.abs(m.chroma) + Math.abs(m.lightness) > 0.01) {
            const d = angularDistanceDeg(hDeg, bandCenters[i]);
            if (d < bandWidths[i]) {
              const w = 0.5 * (1 + Math.cos((Math.PI * d) / bandWidths[i])) * chromaGate;
              hRad += ((m.hue * Math.PI) / 180) * w;
              C *= Math.max(0, 1 + (m.chroma / 100) * w);
              pL = clamp01(pL + (m.lightness / 100) * 0.16 * w * C * 4.5);
            }
          }
        });

        if (Math.abs(uVibrance) > 0.001) {
          const skinDist = angularDistanceDeg(hDeg, 52);
          const skinProt = 1 - 0.48 * smoothstep(28, 0, skinDist);
          const lowCw = (1 - smoothstep(0.03, 0.22, C)) * skinProt;
          C *= Math.max(0, 1 + uVibrance * (0.35 + 0.65 * lowCw));
        }
        C *= Math.max(0, 1 + uSat);
        pa = C * Math.cos(hRad);
        pbLab = C * Math.sin(hRad);

        const pivotSplit = Math.max(0.2, Math.min(0.8, 0.5 + uGradeBal * 0.35));
        const wSh = Math.pow(clamp01(1 - pL / pivotSplit), 1.5);
        const wHi = Math.pow(clamp01((pL - pivotSplit) / Math.max(0.1, 1 - pivotSplit)), 1.5);
        const wMid = Math.max(0, 1 - wSh - wHi);
        const nGuard = smoothstep(0.0, 0.04, pL) * smoothstep(1.0, 0.94, pL);
        pa += (wSh * gSh[0] + wMid * gMid[0] + wHi * gHi[0]) * nGuard;
        pbLab += (wSh * gSh[1] + wMid * gMid[1] + wHi * gHi[1]) * nGuard;
        pL = clamp01(pL + (wSh * gSh[2] + wMid * gMid[2] + wHi * gHi[2]) * 0.12);

        let [fr, fg, fb] = oklabToLinearSrgb(pL, pa, pbLab);
        const lumaOut = 0.2126 * fr + 0.7152 * fg + 0.0722 * fb;
        const minC = Math.min(fr, fg, fb);
        if (minC < 0 && lumaOut > 1e-5) {
          const t = clamp01(lumaOut / (lumaOut - minC * 1.08));
          fr = lumaOut + (fr - lumaOut) * t;
          fg = lumaOut + (fg - lumaOut) * t;
          fb = lumaOut + (fb - lumaOut) * t;
        }
        const compShoulder = (v: number) => {
          const cl = Math.max(0, v);
          if (cl <= 0.92) return cl;
          const over = cl - 0.92;
          return Math.min(1, 0.92 + 0.08 * (over / (over + 0.08)));
        };

        lines.push(
          `${linearToSrgb(compShoulder(fr)).toFixed(6)} ${linearToSrgb(compShoulder(fg)).toFixed(6)} ${linearToSrgb(compShoulder(fb)).toFixed(6)}`
        );
      }
    }
  }

  return lines.join('\n') + '\n';
}

