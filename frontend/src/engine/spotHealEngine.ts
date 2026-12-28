import type { CropGeometryConfig, SpotHealMode, SpotHealPatch } from '../types';
import {
  computeStraightenInscribedZoom,
  createDefaultGeometryConfig,
  getUprightDimensions,
  linearToSrgb,
  srgbToLinear,
} from './colorMath';

// Fast precomputed IEEE-754 Half-Float (Uint16) -> Float32 lookup table (65536 entries, ~256 KB)
const FLOAT16_TO_FLOAT32_LUT = (() => {
  const lut = new Float32Array(65536);
  const buf = new ArrayBuffer(4);
  const u32 = new Uint32Array(buf);
  const f32 = new Float32Array(buf);

  for (let h = 0; h < 65536; h++) {
    const s = (h & 0x8000) << 16;
    const e = (h >> 10) & 0x1f;
    const m = h & 0x03ff;
    if (e === 0) {
      if (m === 0) {
        u32[0] = s;
      } else {
        let mant = m;
        let exp = -14;
        while ((mant & 0x0400) === 0) {
          mant <<= 1;
          exp--;
        }
        mant &= 0x03ff;
        u32[0] = s | ((exp + 127) << 23) | (mant << 13);
      }
    } else if (e === 31) {
      u32[0] = s | 0x7f800000 | (m << 13);
    } else {
      u32[0] = s | ((e - 15 + 127) << 23) | (m << 13);
    }
    lut[h] = f32[0];
  }
  return lut;
})();

const _f32ScratchBuf = new ArrayBuffer(4);
const _f32ScratchView = new Float32Array(_f32ScratchBuf);
const _u32ScratchView = new Uint32Array(_f32ScratchBuf);

export function float16ToFloat32(h: number): number {
  return FLOAT16_TO_FLOAT32_LUT[h & 0xffff];
}

export function float32ToFloat16(val: number): number {
  if (!Number.isFinite(val)) return 0;
  _f32ScratchView[0] = val;
  const x = _u32ScratchView[0];
  const sign = (x >> 16) & 0x8000;
  let exp = ((x >> 23) & 0xff) - 127 + 15;
  let mant = x & 0x007fffff;

  if (exp <= 0) {
    if (exp < -10) return sign;
    mant = (mant | 0x00800000) >> (1 - exp);
    return sign | ((mant + 0x00001000) >> 13);
  }
  if (exp >= 31) {
    return sign | 0x7bff;
  }
  const rounded = mant + 0x00001000;
  if (rounded & 0x00800000) {
    exp += 1;
    if (exp >= 31) return sign | 0x7bff;
    return sign | (exp << 10);
  }
  return sign | (exp << 10) | (rounded >> 13);
}

/**
 * Exact TypeScript mirror of `MASTER_GRADE_SHADER`'s `mapOutUvToSourceUv`:
 * Maps post-crop/straighten/flip/rotate90 canvas UV [0..1, 0..1] to native source image UV [0..1, 0..1].
 */
export function mapOutUvToSourceUvTS(
  outX: number,
  outY: number,
  srcW: number,
  srcH: number,
  geometry?: CropGeometryConfig | null,
  bypassCrop = false
): [number, number] {
  const g = geometry ?? createDefaultGeometryConfig();
  const up = getUprightDimensions(srcW, srcH, g.rotate90);
  const upAspect = up.aspect;
  const cropX = bypassCrop ? 0 : g.cropX;
  const cropY = bypassCrop ? 0 : g.cropY;
  const cropW = bypassCrop ? 1 : g.cropW;
  const cropH = bypassCrop ? 1 : g.cropH;

  const upUvX = cropX + outX * cropW;
  const upUvY = cropY + outY * cropH;

  const zoom = Math.max(1.0, computeStraightenInscribedZoom(g.straighten, upAspect));
  let px = ((upUvX - 0.5) * upAspect) / zoom;
  let py = (upUvY - 0.5) / zoom;

  const rad = (g.straighten * Math.PI) / 180;
  if (Math.abs(rad) > 1e-5) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const rx = px * c + py * s;
    const ry = -px * s + py * c;
    px = rx;
    py = ry;
  }

  let uUvX = px / upAspect + 0.5;
  let uUvY = py + 0.5;

  if (g.flipH) uUvX = 1.0 - uUvX;
  if (g.flipV) uUvY = 1.0 - uUvY;

  if (g.rotate90 === 1) return [uUvY, 1.0 - uUvX];
  if (g.rotate90 === 2) return [1.0 - uUvX, 1.0 - uUvY];
  if (g.rotate90 === 3) return [1.0 - uUvY, uUvX];
  return [uUvX, uUvY];
}

/**
 * Exact analytical inverse of `mapOutUvToSourceUvTS`:
 * Maps native source image UV [0..1, 0..1] to displayed post-crop/straighten/rotate canvas UV.
 */
export function mapSourceUvToOutUvTS(
  srcUvX: number,
  srcUvY: number,
  srcW: number,
  srcH: number,
  geometry?: CropGeometryConfig | null,
  bypassCrop = false
): { x: number; y: number; insideCrop: boolean } {
  const g = geometry ?? createDefaultGeometryConfig();
  const up = getUprightDimensions(srcW, srcH, g.rotate90);
  const upAspect = up.aspect;

  let uUvX = srcUvX;
  let uUvY = srcUvY;
  if (g.rotate90 === 1) {
    uUvX = 1.0 - srcUvY;
    uUvY = srcUvX;
  } else if (g.rotate90 === 2) {
    uUvX = 1.0 - srcUvX;
    uUvY = 1.0 - srcUvY;
  } else if (g.rotate90 === 3) {
    uUvX = srcUvY;
    uUvY = 1.0 - srcUvX;
  }

  if (g.flipH) uUvX = 1.0 - uUvX;
  if (g.flipV) uUvY = 1.0 - uUvY;

  let px = (uUvX - 0.5) * upAspect;
  let py = uUvY - 0.5;

  const rad = (g.straighten * Math.PI) / 180;
  if (Math.abs(rad) > 1e-5) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    // Inverse rotation (-rad)
    const rx = px * c - py * s;
    const ry = px * s + py * c;
    px = rx;
    py = ry;
  }

  const zoom = Math.max(1.0, computeStraightenInscribedZoom(g.straighten, upAspect));
  const upUvX = (px * zoom) / upAspect + 0.5;
  const upUvY = py * zoom + 0.5;

  const cropX = bypassCrop ? 0 : g.cropX;
  const cropY = bypassCrop ? 0 : g.cropY;
  const cropW = bypassCrop ? 1 : g.cropW;
  const cropH = bypassCrop ? 1 : g.cropH;

  const outX = (upUvX - cropX) / Math.max(1e-5, cropW);
  const outY = (upUvY - cropY) / Math.max(1e-5, cropH);
  const insideCrop = outX >= -0.02 && outX <= 1.02 && outY >= -0.02 && outY <= 1.02;
  return { x: outX, y: outY, insideCrop };
}

export function buildSpotHealsSignature(spots?: SpotHealPatch[] | null): string {
  if (!spots || spots.length === 0) return 's0';
  return spots
    .map(
      (s) =>
        `${s.tx.toFixed(4)},${s.ty.toFixed(4)},${s.sx.toFixed(4)},${s.sy.toFixed(4)},${s.radius.toFixed(4)},${Math.round(
          s.feather
        )},${s.mode[0]}`
    )
    .join(';');
}

/**
 * Automatically search 16 candidate offsets around `(tx, ty)` on 2 concentric rings
 * to locate a clean, continuous source patch whose perimeter matches the target perimeter
 * while avoiding image borders, previously healed targets, and interior dust/specular spikes.
 */
export function findOptimalHealSourceUv(
  tx: number,
  ty: number,
  radiusNorm: number,
  existingSpots: SpotHealPatch[],
  sampleRgbAtSourceUv: (u: number, v: number) => [number, number, number],
  srcW: number,
  srcH: number
): [number, number] {
  const minSide = Math.max(1, Math.min(srcW, srcH));
  const rx = (radiusNorm * minSide) / Math.max(1, srcW);
  const ry = (radiusNorm * minSide) / Math.max(1, srcH);

  // Sample 8 perimeter points around target circle (at 1.18 * R just outside blemish core)
  const ringAngles: number[] = [];
  const targetRing: Array<[number, number, number]> = [];
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI * 2) / 8;
    ringAngles.push(ang);
    const u = Math.max(0.002, Math.min(0.998, tx + Math.cos(ang) * rx * 1.18));
    const v = Math.max(0.002, Math.min(0.998, ty + Math.sin(ang) * ry * 1.18));
    targetRing.push(sampleRgbAtSourceUv(u, v));
  }

  let bestScore = Number.POSITIVE_INFINITY;
  let bestSx = Math.max(0.02, Math.min(0.98, tx + (tx > 0.5 ? -rx * 2.5 : rx * 2.5)));
  let bestSy = Math.max(0.02, Math.min(0.98, ty));

  const ringMultipliers = [2.35, 3.55];
  const dirs = 12;

  for (const mult of ringMultipliers) {
    for (let d = 0; d < dirs; d++) {
      const theta = (d * Math.PI * 2) / dirs + (mult > 3 ? Math.PI / dirs : 0);
      const candX = tx + Math.cos(theta) * rx * mult;
      const candY = ty + Math.sin(theta) * ry * mult;

      if (
        candX - rx * 1.25 < 0.005 ||
        candX + rx * 1.25 > 0.995 ||
        candY - ry * 1.25 < 0.005 ||
        candY + ry * 1.25 > 0.995
      ) {
        continue;
      }

      // Avoid overlapping existing blemish targets
      let overlapsTarget = false;
      for (const prev of existingSpots) {
        const dx = (candX - prev.tx) / Math.max(1e-5, rx);
        const dy = (candY - prev.ty) / Math.max(1e-5, ry);
        if (Math.hypot(dx, dy) < 1.85) {
          overlapsTarget = true;
          break;
        }
      }
      if (overlapsTarget) continue;

      // 1. Perimeter color & gradient continuity error
      let ringErr = 0;
      let meanR = 0;
      let meanG = 0;
      let meanB = 0;
      for (let k = 0; k < 8; k++) {
        const ang = ringAngles[k];
        const su = candX + Math.cos(ang) * rx * 1.18;
        const sv = candY + Math.sin(ang) * ry * 1.18;
        const sc = sampleRgbAtSourceUv(su, sv);
        const tc = targetRing[k];
        const dr = sc[0] - tc[0];
        const dg = sc[1] - tc[1];
        const db = sc[2] - tc[2];
        ringErr += dr * dr + dg * dg + db * db;
        meanR += sc[0];
        meanG += sc[1];
        meanB += sc[2];
      }
      meanR /= 8;
      meanG /= 8;
      meanB /= 8;

      // 2. Interior anomaly check (penalize candidate centers that contain another dust spot or sharp edge!)
      const centerRgb = sampleRgbAtSourceUv(candX, candY);
      const midA = sampleRgbAtSourceUv(candX + rx * 0.42, candY);
      const midB = sampleRgbAtSourceUv(candX, candY + ry * 0.42);
      const interiorSpike =
        Math.pow(centerRgb[0] - meanR, 2) +
        Math.pow(centerRgb[1] - meanG, 2) +
        Math.pow(centerRgb[2] - meanB, 2) +
        0.5 *
          (Math.pow(midA[0] - meanR, 2) +
            Math.pow(midA[1] - meanG, 2) +
            Math.pow(midB[0] - meanR, 2) +
            Math.pow(midB[1] - meanG, 2));

      // Slight preference for closer ring when quality is similar
      const distPenalty = mult * 0.0012;
      const totalScore = ringErr / 8 + interiorSpike * 1.35 + distPenalty;
      if (totalScore < bestScore) {
        bestScore = totalScore;
        bestSx = candX;
        bestSy = candY;
      }
    }
  }

  return [
    Math.max(0.004, Math.min(0.996, bestSx)),
    Math.max(0.004, Math.min(0.996, bestSy)),
  ];
}

export function createSpotHealPatch(params: {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  radius: number;
  feather: number;
  mode: SpotHealMode;
}): SpotHealPatch {
  return {
    id: `spot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tx: Math.max(0.002, Math.min(0.998, params.tx)),
    ty: Math.max(0.002, Math.min(0.998, params.ty)),
    sx: Math.max(0.002, Math.min(0.998, params.sx)),
    sy: Math.max(0.002, Math.min(0.998, params.sy)),
    radius: Math.max(0.003, Math.min(0.14, params.radius)),
    feather: Math.max(0, Math.min(100, params.feather)),
    mode: params.mode,
  };
}

/**
 * Compute smooth planar illumination offset (c0 + gx*dx + gy*dy per channel) between Target perimeter
 * and Source perimeter so `mode === 'heal'` seamlessly matches directional sky / skin lighting gradients
 * while transferring clean high-frequency sensor/film texture from Source!
 */
function solvePlanarBoundaryDelta(
  sampleLinearRgb: (px: number, py: number) => [number, number, number],
  tcx: number,
  tcy: number,
  scx: number,
  scy: number,
  radPx: number
): {
  c0: [number, number, number];
  gx: [number, number, number];
  gy: [number, number, number];
} {
  const N = 16;
  const ringR = Math.max(2, radPx * 1.04);
  const c0: [number, number, number] = [0, 0, 0];
  const gx: [number, number, number] = [0, 0, 0];
  const gy: [number, number, number] = [0, 0, 0];
  let sumCos2 = 0;
  let sumSin2 = 0;

  for (let i = 0; i < N; i++) {
    const a = (i * Math.PI * 2) / N;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tRgb = sampleLinearRgb(tcx + ca * ringR, tcy + sa * ringR);
    const sRgb = sampleLinearRgb(scx + ca * ringR, scy + sa * ringR);
    for (let ch = 0; ch < 3; ch++) {
      const diff = tRgb[ch] - sRgb[ch];
      c0[ch] += diff;
      gx[ch] += diff * ca;
      gy[ch] += diff * sa;
    }
    sumCos2 += ca * ca;
    sumSin2 += sa * sa;
  }

  for (let ch = 0; ch < 3; ch++) {
    c0[ch] /= N;
    gx[ch] = sumCos2 > 1e-5 ? gx[ch] / (sumCos2 * ringR) : 0;
    gy[ch] = sumSin2 > 1e-5 ? gy[ch] / (sumSin2 * ringR) : 0;
  }
  return { c0, gx, gy };
}

/**
 * Apply non-destructive Spot Healing patches directly in 16-bit IEEE-754 Half-Float Linear Display-P3 space!
 * Executes upstream of WebGL2 Halation, Bloom, 81-band Spectral LUT, and Film Grain so healed spots
 * never emit false halation and naturally receive unified silver-halide film grain.
 */
export function applySpotHealsToFloat16P3(
  baseData: Uint16Array,
  width: number,
  height: number,
  spots?: SpotHealPatch[] | null
): Uint16Array {
  if (!spots || spots.length === 0 || width < 4 || height < 4) {
    return baseData;
  }

  const out = new Uint16Array(baseData);
  const minSide = Math.min(width, height);

  const sampleBilinear = (fx: number, fy: number): [number, number, number] => {
    const cx = Math.max(0, Math.min(width - 1.001, fx));
    const cy = Math.max(0, Math.min(height - 1.001, fy));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = cx - x0;
    const ty = cy - y0;

    const i00 = (y0 * width + x0) * 4;
    const i10 = (y0 * width + x1) * 4;
    const i01 = (y1 * width + x0) * 4;
    const i11 = (y1 * width + x1) * 4;

    const res: [number, number, number] = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const v00 = float16ToFloat32(out[i00 + ch]);
      const v10 = float16ToFloat32(out[i10 + ch]);
      const v01 = float16ToFloat32(out[i01 + ch]);
      const v11 = float16ToFloat32(out[i11 + ch]);
      const v0 = v00 + (v10 - v00) * tx;
      const v1 = v01 + (v11 - v01) * tx;
      res[ch] = v0 + (v1 - v0) * ty;
    }
    return res;
  };

  for (const sp of spots) {
    const tcx = sp.tx * width;
    const tcy = sp.ty * height;
    const scx = sp.sx * width;
    const scy = sp.sy * height;
    const radPx = Math.max(1.5, sp.radius * minSide);
    const innerCore = Math.max(0.05, 1.0 - (sp.feather / 100) * 0.88);

    const plane =
      sp.mode === 'heal'
        ? solvePlanarBoundaryDelta(sampleBilinear, tcx, tcy, scx, scy, radPx)
        : null;

    const xMin = Math.max(0, Math.floor(tcx - radPx - 1));
    const xMax = Math.min(width - 1, Math.ceil(tcx + radPx + 1));
    const yMin = Math.max(0, Math.floor(tcy - radPx - 1));
    const yMax = Math.min(height - 1, Math.ceil(tcy + radPx + 1));

    // Snapshot source patch first so overlapping target/source never feedbacks into itself
    const boxW = xMax - xMin + 1;
    const boxH = yMax - yMin + 1;
    if (boxW <= 0 || boxH <= 0) continue;
    const patchBuf = new Float32Array(boxW * boxH * 3);

    for (let y = yMin; y <= yMax; y++) {
      const dy = y - tcy;
      for (let x = xMin; x <= xMax; x++) {
        const dx = x - tcx;
        const distNorm = Math.hypot(dx, dy) / radPx;
        if (distNorm >= 1.0) continue;

        const srcRgb = sampleBilinear(scx + dx, scy + dy);
        const pIdx = ((y - yMin) * boxW + (x - xMin)) * 3;
        if (plane) {
          patchBuf[pIdx + 0] = Math.max(0, srcRgb[0] + plane.c0[0] + plane.gx[0] * dx + plane.gy[0] * dy);
          patchBuf[pIdx + 1] = Math.max(0, srcRgb[1] + plane.c0[1] + plane.gx[1] * dx + plane.gy[1] * dy);
          patchBuf[pIdx + 2] = Math.max(0, srcRgb[2] + plane.c0[2] + plane.gx[2] * dx + plane.gy[2] * dy);
        } else {
          patchBuf[pIdx + 0] = srcRgb[0];
          patchBuf[pIdx + 1] = srcRgb[1];
          patchBuf[pIdx + 2] = srcRgb[2];
        }
      }
    }

    for (let y = yMin; y <= yMax; y++) {
      const dy = y - tcy;
      for (let x = xMin; x <= xMax; x++) {
        const dx = x - tcx;
        const distNorm = Math.hypot(dx, dy) / radPx;
        if (distNorm >= 1.0) continue;

        let w = 1.0;
        if (distNorm > innerCore) {
          const t = (distNorm - innerCore) / Math.max(1e-4, 1.0 - innerCore);
          w = 1.0 - t * t * (3.0 - 2.0 * t);
        }

        const dstIdx = (y * width + x) * 4;
        const pIdx = ((y - yMin) * boxW + (x - xMin)) * 3;
        for (let ch = 0; ch < 3; ch++) {
          const cur = float16ToFloat32(out[dstIdx + ch]);
          const healed = cur + (patchBuf[pIdx + ch] - cur) * w;
          out[dstIdx + ch] = float32ToFloat16(healed);
        }
      }
    }
  }

  return out;
}

/**
 * Apply identical non-destructive Spot Healing to an 8-bit HTMLImageElement / HTMLCanvasElement
 * in scene-linearized RGB space for 8-bit preview stubs or web-imported JPEGs.
 */
export function applySpotHealsToCanvas2D(
  source: HTMLImageElement | HTMLCanvasElement,
  targetW: number,
  targetH: number,
  spots?: SpotHealPatch[] | null,
  reuseCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const cv = reuseCanvas ?? document.createElement('canvas');
  if (cv.width !== targetW || cv.height !== targetH) {
    cv.width = targetW;
    cv.height = targetH;
  }
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  if (!spots || spots.length === 0 || targetW < 4 || targetH < 4) {
    return cv;
  }

  const minSide = Math.min(targetW, targetH);

  for (const sp of spots) {
    const tcx = sp.tx * targetW;
    const tcy = sp.ty * targetH;
    const scx = sp.sx * targetW;
    const scy = sp.sy * targetH;
    const radPx = Math.max(1.5, sp.radius * minSide);
    const innerCore = Math.max(0.05, 1.0 - (sp.feather / 100) * 0.88);
    const pad = Math.ceil(radPx * 1.15) + 2;

    const tx0 = Math.max(0, Math.floor(tcx - pad));
    const ty0 = Math.max(0, Math.floor(tcy - pad));
    const tx1 = Math.min(targetW - 1, Math.ceil(tcx + pad));
    const ty1 = Math.min(targetH - 1, Math.ceil(tcy + pad));
    const tw = tx1 - tx0 + 1;
    const th = ty1 - ty0 + 1;
    if (tw < 2 || th < 2) continue;

    const sx0 = Math.max(0, Math.floor(scx - pad));
    const sy0 = Math.max(0, Math.floor(scy - pad));
    const sx1 = Math.min(targetW - 1, Math.ceil(scx + pad));
    const sy1 = Math.min(targetH - 1, Math.ceil(scy + pad));
    const sw = sx1 - sx0 + 1;
    const sh = sy1 - sy0 + 1;
    if (sw < 2 || sh < 2) continue;

    const tImg = ctx.getImageData(tx0, ty0, tw, th);
    const sImg = ctx.getImageData(sx0, sy0, sw, sh);
    const tData = tImg.data;
    const sData = sImg.data;

    const sampleLinearFromBox = (
      buf: Uint8ClampedArray,
      bx0: number,
      by0: number,
      bw: number,
      bh: number,
      gx: number,
      gy: number
    ): [number, number, number] => {
      const lx = Math.max(0, Math.min(bw - 1, Math.round(gx - bx0)));
      const ly = Math.max(0, Math.min(bh - 1, Math.round(gy - by0)));
      const idx = (ly * bw + lx) * 4;
      return [
        srgbToLinear(buf[idx] / 255),
        srgbToLinear(buf[idx + 1] / 255),
        srgbToLinear(buf[idx + 2] / 255),
      ];
    };

    // Solve planar boundary lighting delta between target box & source box
    const N = 16;
    const ringR = Math.max(2, radPx * 1.04);
    const c0: [number, number, number] = [0, 0, 0];
    const gxVec: [number, number, number] = [0, 0, 0];
    const gyVec: [number, number, number] = [0, 0, 0];
    let sumCos2 = 0;
    let sumSin2 = 0;

    if (sp.mode === 'heal') {
      for (let i = 0; i < N; i++) {
        const a = (i * Math.PI * 2) / N;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const tRgb = sampleLinearFromBox(tData, tx0, ty0, tw, th, tcx + ca * ringR, tcy + sa * ringR);
        const sRgb = sampleLinearFromBox(sData, sx0, sy0, sw, sh, scx + ca * ringR, scy + sa * ringR);
        for (let ch = 0; ch < 3; ch++) {
          const diff = tRgb[ch] - sRgb[ch];
          c0[ch] += diff;
          gxVec[ch] += diff * ca;
          gyVec[ch] += diff * sa;
        }
        sumCos2 += ca * ca;
        sumSin2 += sa * sa;
      }
      for (let ch = 0; ch < 3; ch++) {
        c0[ch] /= N;
        gxVec[ch] = sumCos2 > 1e-5 ? gxVec[ch] / (sumCos2 * ringR) : 0;
        gyVec[ch] = sumSin2 > 1e-5 ? gyVec[ch] / (sumSin2 * ringR) : 0;
      }
    }

    for (let y = ty0; y <= ty1; y++) {
      const dy = y - tcy;
      for (let x = tx0; x <= tx1; x++) {
        const dx = x - tcx;
        const distNorm = Math.hypot(dx, dy) / radPx;
        if (distNorm >= 1.0) continue;

        let w = 1.0;
        if (distNorm > innerCore) {
          const t = (distNorm - innerCore) / Math.max(1e-4, 1.0 - innerCore);
          w = 1.0 - t * t * (3.0 - 2.0 * t);
        }

        const srcLin = sampleLinearFromBox(sData, sx0, sy0, sw, sh, scx + dx, scy + dy);
        const dstIdx = ((y - ty0) * tw + (x - tx0)) * 4;

        for (let ch = 0; ch < 3; ch++) {
          const curLin = srgbToLinear(tData[dstIdx + ch] / 255);
          const patchedLin =
            sp.mode === 'heal'
              ? Math.max(0, srcLin[ch] + c0[ch] + gxVec[ch] * dx + gyVec[ch] * dy)
              : srcLin[ch];
          const outLin = curLin + (patchedLin - curLin) * w;
          tData[dstIdx + ch] = Math.max(0, Math.min(255, Math.round(linearToSrgb(outLin) * 255)));
        }
      }
    }

    ctx.putImageData(tImg, tx0, ty0);
  }

  return cv;
}

