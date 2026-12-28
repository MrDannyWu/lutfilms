import { evaluateMonotoneSpline256, normalizeDevelopRecipe } from './colorMath';
import type {
  LutFilmsPortablePackage,
  PaletteSwatch,
  PhotoMetadata,
} from '../types';

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXT_KEYWORD = 'LutFilmsRecipe';
const ACCEPTED_TEXT_KEYWORDS = new Set(['LutFilmsRecipe', 'ActinorRecipe']);

// Precomputed IEEE 802.3 CRC-32 lookup table for lossless PNG chunk embedding
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Inject an ASCII-safe Base64 `tEXt` chunk (`LutFilmsRecipe\0<base64>`) right before PNG `IEND`.
 * Allows visual Recipe Share Cards (.png) to double as drag-and-drop executable presets!
 */
export function embedRecipeIntoPngBytes(pngBytes: Uint8Array, pkg: LutFilmsPortablePackage): Uint8Array {
  if (pngBytes.length < 24) return pngBytes;
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return pngBytes;
  }

  const b64Payload = utf8ToBase64(JSON.stringify(pkg));
  const keyBytes = new TextEncoder().encode(TEXT_KEYWORD);
  const valBytes = new TextEncoder().encode(b64Payload);
  const chunkData = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  chunkData.set(keyBytes, 0);
  chunkData[keyBytes.length] = 0;
  chunkData.set(valBytes, keyBytes.length + 1);

  const typeBytes = new Uint8Array([116, 69, 88, 116]); // 'tEXt'
  const crcInput = new Uint8Array(4 + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, 4);
  const crc = crc32Bytes(crcInput);

  const fullChunk = new Uint8Array(12 + chunkData.length);
  const dv = new DataView(fullChunk.buffer);
  dv.setUint32(0, chunkData.length, false);
  fullChunk.set(typeBytes, 4);
  fullChunk.set(chunkData, 8);
  dv.setUint32(8 + chunkData.length, crc, false);

  // Locate IEND chunk
  let offset = 8;
  let iendOffset = pngBytes.length - 12;
  while (offset + 12 <= pngBytes.length) {
    const len = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 4).getUint32(0, false);
    const t0 = pngBytes[offset + 4];
    const t1 = pngBytes[offset + 5];
    const t2 = pngBytes[offset + 6];
    const t3 = pngBytes[offset + 7];
    if (t0 === 73 && t1 === 69 && t2 === 78 && t3 === 68) {
      iendOffset = offset;
      break;
    }
    offset += 12 + len;
  }

  const out = new Uint8Array(pngBytes.length + fullChunk.length);
  out.set(pngBytes.subarray(0, iendOffset), 0);
  out.set(fullChunk, iendOffset);
  out.set(pngBytes.subarray(iendOffset), iendOffset + fullChunk.length);
  return out;
}

export function extractRecipeFromPngBytes(pngBytes: Uint8Array): LutFilmsPortablePackage | null {
  if (pngBytes.length < 24) return null;
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return null;
  }

  let offset = 8;
  while (offset + 12 <= pngBytes.length) {
    const len = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 4).getUint32(0, false);
    if (offset + 12 + len > pngBytes.length) break;
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    if (type === 'tEXt') {
      const data = pngBytes.subarray(offset + 8, offset + 8 + len);
      const nulIdx = data.indexOf(0);
      if (nulIdx > 0) {
        const key = new TextDecoder().decode(data.subarray(0, nulIdx));
        if (ACCEPTED_TEXT_KEYWORDS.has(key)) {
          const b64 = new TextDecoder().decode(data.subarray(nulIdx + 1));
          const parsed = JSON.parse(base64ToUtf8(b64)) as LutFilmsPortablePackage;
          parsed.recipe = normalizeDevelopRecipe(parsed.recipe);
          return parsed;
        }
      }
    }
    if (type === 'IEND') break;
    offset += 12 + len;
  }
  return null;
}

export async function parseLutFilmsRecipeFile(file: File): Promise<LutFilmsPortablePackage> {
  if (file.name.toLowerCase().endsWith('.png') || file.type === 'image/png') {
    const buf = new Uint8Array(await file.arrayBuffer());
    const embedded = extractRecipeFromPngBytes(buf);
    if (!embedded) {
      throw new Error('该 PNG 图片中未检测到 LUTFILMS 潜影光学配方隐写数据块。');
    }
    return embedded;
  }

  const txt = await file.text();
  const parsed = JSON.parse(txt) as LutFilmsPortablePackage;
  if (!parsed || typeof parsed !== 'object' || !parsed.recipe) {
    throw new Error('无效的 .lutfilms.json 潜影配方文件结构。');
  }
  return {
    magic: 'LUTFILMS_RECIPE_V1',
    name: parsed.name || file.name.replace(/(\.(lutfilms|actinor))?\.json$/i, ''),
    createdAt: parsed.createdAt || new Date().toISOString().slice(0, 10),
    recipe: normalizeDevelopRecipe(parsed.recipe),
    frameStyle: parsed.frameStyle,
    customLut: parsed.customLut,
  };
}

export const parseActinorRecipeFile = parseLutFilmsRecipeFile;

/**
 * Render an artisanal 1080x1520 Warm-Obsidian & Champagne Recipe Share Card PNG
 * with lossless `LutFilmsRecipe` PNG tEXt chunk steganography embedded inside!
 */
export async function renderLutFilmsRecipeCardBlob(
  gradedCanvas: HTMLCanvasElement,
  meta: PhotoMetadata,
  palette: PaletteSwatch[],
  pkg: LutFilmsPortablePackage,
  emulsionLabel: string
): Promise<Blob> {
  const W = 1080;
  const H = 1520;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;

  // 1. Warm Obsidian Card Body & Subtle Brass Hairline Frame
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#161513');
  grad.addColorStop(1, '#0F0E0D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(204, 160, 90, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  const fontSans = '"MiSans VF", "MiSans", sans-serif';

  // 2. Top Masthead
  ctx.fillStyle = '#ECE9E2';
  ctx.font = `600 26px ${fontSans}`;
  ctx.fillText('LUTFILMS  //  潜影台', 64, 86);

  ctx.fillStyle = '#CCA05A';
  ctx.font = `460 16px ${fontSans}`;
  ctx.fillText('OPTICAL & 81λ SPECTRAL RECIPE DOSSIER', 64, 114);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(236, 233, 226, 0.55)';
  ctx.font = `440 15px ${fontSans}`;
  ctx.fillText(`DATE ${pkg.createdAt}  ·  IMPORTABLE PNG`, W - 64, 86);
  ctx.fillStyle = '#E0B877';
  ctx.fillText(pkg.name.slice(0, 28), W - 64, 114);
  ctx.textAlign = 'left';

  // 3. Hero Graded Preview Window (64..1016 x 146..786)
  const boxX = 64;
  const boxY = 144;
  const boxW = W - 128;
  const boxH = 620;
  ctx.fillStyle = '#090909';
  ctx.fillRect(boxX, boxY, boxW, boxH);

  const srcAspect = gradedCanvas.width / Math.max(1, gradedCanvas.height);
  const dstAspect = boxW / boxH;
  let dw = boxW;
  let dh = boxH;
  if (srcAspect > dstAspect) {
    dh = boxW / srcAspect;
  } else {
    dw = boxH * srcAspect;
  }
  ctx.drawImage(gradedCanvas, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  // 4. Extracted 5-Swatch OKLab Chromatic Bar
  const swY = 786;
  const swW = (boxW - 32) / 5;
  (palette.length ? palette.slice(0, 5) : []).forEach((sw, i) => {
    const sx = boxX + i * (swW + 8);
    ctx.fillStyle = sw.hex;
    ctx.beginPath();
    ctx.roundRect(sx, swY, swW, 32, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(236, 233, 226, 0.62)';
    ctx.font = `450 12px ${fontSans}`;
    ctx.fillText(sw.hex.toUpperCase(), sx + 4, swY + 50);
  });

  // 5. Emulsion / Spectral Chemistry Banner
  const r = pkg.recipe;
  const spec = r.spectral;
  const bannerY = 860;
  ctx.fillStyle = '#1E1C19';
  ctx.strokeStyle = 'rgba(204, 160, 90, 0.30)';
  ctx.beginPath();
  ctx.roundRect(boxX, bannerY, boxW, 96, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#CCA05A';
  ctx.font = `500 14px ${fontSans}`;
  ctx.fillText(spec?.enabled ? '81-BAND SPECTRAL DARKROOM CHAIN' : 'CALIBRATED SILVER & PRISM MATRIX', boxX + 22, bannerY + 32);

  ctx.fillStyle = '#F2EFE9';
  ctx.font = `560 21px ${fontSans}`;
  ctx.fillText(emulsionLabel, boxX + 22, bannerY + 68);

  if (spec?.enabled) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(236, 233, 226, 0.78)';
    ctx.font = `460 15px ${fontSans}`;
    ctx.fillText(
      `GATE ${spec.filmFormat.toUpperCase()}  ·  Y${spec.filterYellow >= 0 ? '+' : ''}${spec.filterYellow} M${spec.filterMagenta >= 0 ? '+' : ''}${spec.filterMagenta} C${spec.filterCyan >= 0 ? '+' : ''}${spec.filterCyan}  ·  BLEACH ${spec.bleachBypass}%`,
      boxX + boxW - 22,
      bannerY + 66
    );
    ctx.textAlign = 'left';
  }

  // 6. Left 2x6 Telemetry Grid + Right 4-Channel Tone Curve Miniature
  const gridY = 982;
  const gridW = 608;
  const fmtSigned = (n: number, dec = 0) => `${n >= 0 ? '+' : ''}${n.toFixed(dec)}`;
  const cells: Array<[string, string]> = [
    ['曝光 Exposure', `${fmtSigned(r.exposure, 2)} EV`],
    ['色温 / 色调', `${fmtSigned(r.temperature)} / ${fmtSigned(r.tint)}`],
    ['对比度 Contrast', fmtSigned(r.contrast)],
    ['高光 / 阴影', `${fmtSigned(r.highlights)} / ${fmtSigned(r.shadows)}`],
    ['白场 / 黑场', `${fmtSigned(r.whites)} / ${fmtSigned(r.blacks)}`],
    ['趾部 / 肩部 / 灰雾', `${r.toe} / ${r.shoulder} / ${r.matteFade}`],
    ['自然饱和 / 饱和度', `${fmtSigned(r.vibrance)} / ${fmtSigned(r.saturation)}`],
    ['颗粒 / 红晕 / 柔焦', `${r.grainAmount}% / ${r.halationAmount}% / ${r.bloomAmount}%`],
    ['旋焦 / 口蚀 / 色散', `${r.swirlBokeh}% / ${r.catsEyeVignette}% / ${r.chromaticAberration}%`],
    ['漏光 / 片头烧灼', `${r.lightLeakAmount}% / ${r.firstFrameBurn}%`],
  ];

  const colW = (gridW - 14) / 2;
  const rowH = 68;
  cells.forEach(([k, v], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = boxX + col * (colW + 14);
    const cy = gridY + row * (rowH + 10);

    ctx.fillStyle = '#181715';
    ctx.strokeStyle = 'rgba(255, 248, 236, 0.08)';
    ctx.beginPath();
    ctx.roundRect(cx, cy, colW, rowH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(236, 233, 226, 0.52)';
    ctx.font = `420 13px ${fontSans}`;
    ctx.fillText(k, cx + 16, cy + 25);

    ctx.fillStyle = '#ECE9E2';
    ctx.font = `540 17px ${fontSans}`;
    ctx.fillText(v, cx + 16, cy + 52);
  });

  // Right Curve Box (696..1016)
  const curveX = boxX + gridW + 24;
  const curveW = boxW - gridW - 24;
  const curveH = 380;
  ctx.fillStyle = '#141312';
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.12)';
  ctx.beginPath();
  ctx.roundRect(curveX, gridY, curveW, curveH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(236, 233, 226, 0.58)';
  ctx.font = `480 13px ${fontSans}`;
  ctx.fillText('TONE SPLINE MATRIX', curveX + 18, gridY + 28);

  const plotX = curveX + 20;
  const plotY = gridY + 48;
  const plotS = curveW - 40;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.strokeRect(plotX, plotY, plotS, plotS);
  for (const f of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(plotX + plotS * f, plotY);
    ctx.lineTo(plotX + plotS * f, plotY + plotS);
    ctx.moveTo(plotX, plotY + plotS * f);
    ctx.lineTo(plotX + plotS, plotY + plotS * f);
    ctx.stroke();
  }

  const drawCurveLine = (pts: Array<[number, number]>, color: string, width: number) => {
    const lut = evaluateMonotoneSpline256(pts);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const px = plotX + (i / 255) * plotS;
      const py = plotY + (1 - lut[i]) * plotS;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };
  drawCurveLine(r.curves.red, 'rgba(219, 91, 84, 0.75)', 1.5);
  drawCurveLine(r.curves.green, 'rgba(85, 184, 116, 0.75)', 1.5);
  drawCurveLine(r.curves.blue, 'rgba(92, 148, 232, 0.75)', 1.5);
  drawCurveLine(r.curves.master, '#F0EDE6', 2.4);

  ctx.fillStyle = 'rgba(236, 233, 226, 0.48)';
  ctx.font = `420 12.5px ${fontSans}`;
  const camSummary = [meta.cameraFull, meta.lens].filter(Boolean).join(' · ') || 'Optical Plate';
  ctx.fillText(camSummary.slice(0, 32), curveX + 20, plotY + plotS + 34);

  // 7. Footer Steganography Hint
  ctx.fillStyle = 'rgba(204, 160, 90, 0.78)';
  ctx.font = `460 14px ${fontSans}`;
  ctx.fillText('此 PNG 含配方数据 · 拖入 LUTFILMS 窗口即可应用', boxX, H - 56);

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('配方卡生成失败'))), 'image/png');
  });
  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const stegoBytes = embedRecipeIntoPngBytes(rawBytes, pkg);
  return new Blob([stegoBytes as Uint8Array<ArrayBuffer>], { type: 'image/png' });
}

export const renderActinorRecipeCardBlob = renderLutFilmsRecipeCardBlob;

/**
 * Render high-resolution landscape Monograph Zine spreads (Cover + Photo Plates + Colophon Index)
 * at 2400x1697 (A4 Landscape proportion) for 300-DPI multi-page PDF compilation.
 */
export async function renderZineMonographPageBlobs(
  items: Array<{
    canvas: HTMLCanvasElement;
    meta: PhotoMetadata;
    emulsionLabel: string;
    caption?: string;
  }>,
  zineTitle: string,
  authorName: string
): Promise<Blob[]> {
  const PW = 2400;
  const PH = 1697;
  const fontSans = '"MiSans VF", "MiSans", sans-serif';
  const fontSerif = '"Source Han Serif SC", "Noto Serif SC", Georgia, serif';

  const canvasToJpgBlob = (c: HTMLCanvasElement) =>
    new Promise<Blob>((resolve, reject) => {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('画册页渲染失败'))), 'image/jpeg', 0.95);
    });

  const blobs: Blob[] = [];

  // ==================== 1. COVER PAGE ====================
  {
    const cv = document.createElement('canvas');
    cv.width = PW;
    cv.height = PH;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#F4F0E8';
    ctx.fillRect(0, 0, PW, PH);

    ctx.strokeStyle = 'rgba(30, 28, 25, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(96, 96, PW - 192, PH - 192);

    ctx.fillStyle = '#181715';
    ctx.font = `500 22px ${fontSans}`;
    ctx.fillText('LUTFILMS MONOGRAPH EDITION  //  ARCHIVE PORTFOLIO', 160, 186);

    ctx.font = `600 68px ${fontSerif}`;
    ctx.fillText(zineTitle || '光化学潜影与银盐纪事', 160, 340);

    ctx.fillStyle = 'rgba(24, 23, 21, 0.62)';
    ctx.font = `420 26px ${fontSans}`;
    ctx.fillText(
      `${authorName ? `PHOTOGRAPHS BY ${authorName.toUpperCase()}  ·  ` : ''}${items.length} PLATES  ·  ${new Date().toISOString().slice(0, 10)}`,
      160,
      408
    );

    // Hero miniature tipping plate on right half of cover
    const hero = items[0]?.canvas;
    if (hero) {
      const maxW = 1060;
      const maxH = 980;
      const s = Math.min(maxW / hero.width, maxH / hero.height);
      const dw = Math.round(hero.width * s);
      const dh = Math.round(hero.height * s);
      const dx = PW - 180 - dw;
      const dy = Math.round((PH - dh) / 2) + 80;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.16)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
      ctx.drawImage(hero, dx, dy, dw, dh);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(24, 23, 21, 0.45)';
    ctx.font = `420 20px ${fontSans}`;
    ctx.fillText('PRINTED VIA 81-BAND SPECTRAL & 16F WIDE-GAMUT PIPELINE', 160, PH - 156);
    blobs.push(await canvasToJpgBlob(cv));
  }

  // ==================== 2. INDIVIDUAL MONOGRAPH PLATES ====================
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const cv = document.createElement('canvas');
    cv.width = PW;
    cv.height = PH;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#F7F4ED';
    ctx.fillRect(0, 0, PW, PH);

    const availW = PW - 340;
    const availH = PH - 340;
    const s = Math.min(availW / it.canvas.width, availH / it.canvas.height);
    const dw = Math.round(it.canvas.width * s);
    const dh = Math.round(it.canvas.height * s);
    const dx = Math.round((PW - dw) / 2);
    const dy = Math.round((PH - 80 - dh) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(it.canvas, dx, dy, dw, dh);
    ctx.restore();

    // Museum Plate Number & Technical Caption Footer
    const footY = PH - 104;
    ctx.fillStyle = 'rgba(24, 23, 21, 0.48)';
    ctx.font = `500 19px ${fontSans}`;
    ctx.fillText(`PLATE ${String(i + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`, 170, footY);

    const specs = [
      it.meta.cameraFull,
      it.meta.lens,
      [it.meta.focalLength, it.meta.aperture, it.meta.shutterSpeed, it.meta.iso].filter(Boolean).join(' '),
      it.emulsionLabel,
    ]
      .filter(Boolean)
      .join('   ·   ');
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(24, 23, 21, 0.68)';
    ctx.font = `420 19px ${fontSans}`;
    ctx.fillText(specs.slice(0, 95), PW - 170, footY);
    ctx.textAlign = 'left';

    blobs.push(await canvasToJpgBlob(cv));
  }

  // ==================== 3. COLOPHON INDEX BACK PAGE ====================
  {
    const cv = document.createElement('canvas');
    cv.width = PW;
    cv.height = PH;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#141312';
    ctx.fillRect(0, 0, PW, PH);

    ctx.fillStyle = '#CCA05A';
    ctx.font = `520 22px ${fontSans}`;
    ctx.fillText('COLOPHON  //  TECHNICAL PLATE INDEX', 180, 190);

    ctx.fillStyle = '#ECE9E2';
    ctx.font = `560 40px ${fontSerif}`;
    ctx.fillText('潜影台光学印相索引表', 180, 260);

    const maxListed = Math.min(18, items.length);
    for (let i = 0; i < maxListed; i++) {
      const it = items[i];
      const ry = 350 + i * 64;
      ctx.fillStyle = '#CCA05A';
      ctx.font = `520 20px ${fontSans}`;
      ctx.fillText(String(i + 1).padStart(2, '0'), 180, ry);

      ctx.fillStyle = '#ECE9E2';
      ctx.font = `450 20px ${fontSans}`;
      ctx.fillText(it.meta.filename.slice(0, 28), 240, ry);

      ctx.fillStyle = 'rgba(236, 233, 226, 0.58)';
      const line = [it.meta.cameraFull, it.meta.lens, it.emulsionLabel].filter(Boolean).join('  ·  ');
      ctx.fillText(line.slice(0, 72), 680, ry);
    }

    ctx.fillStyle = 'rgba(236, 233, 226, 0.38)';
    ctx.font = `420 18px ${fontSans}`;
    ctx.fillText('COMPILED BY LUTFILMS OPTICAL BENCH  ·  300 DPI ARCHIVAL ZINE', 180, PH - 130);
    blobs.push(await canvasToJpgBlob(cv));
  }

  return blobs;
}
