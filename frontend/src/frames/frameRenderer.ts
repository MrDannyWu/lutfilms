import type {
  FrameAspectRatio,
  FrameCategoryId,
  FrameConfig,
  FrameFontVoice,
  FrameStyleId,
  PaletteSwatch,
  PaperStockId,
  TestStripMode,
  WatermarkGridPosition,
} from '../types';
import { drawBrandEmblem } from './brandLogos';

export interface FrameStyleMeta {
  id: FrameStyleId;
  name: string;
  subtitle: string;
  tag: string;
  category: Exclude<FrameCategoryId, 'all'>;
}

export const FRAME_STYLES: FrameStyleMeta[] = [
  { id: 'classic-bar', name: '经典铭牌底栏', subtitle: '光学参数分栏 · 矢量品牌印记', tag: '经典', category: 'gallery' },
  { id: 'museum-matte', name: '美术馆典藏卡纸', subtitle: '无酸棉纸宽留白 · 压凹内线与铭文', tag: '画廊', category: 'gallery' },
  { id: 'ambient-palette', name: '漫射光影色卡框', subtitle: '同源光学漫射底色 · OKLab 五色卡', tag: '人气', category: 'gallery' },
  { id: 'postage-stamp', name: '镂空齿孔集邮邮票', subtitle: '真实半圆齿孔裁切 · 雕版线框与波浪邮戳', tag: '邮票', category: 'signature' },
  { id: 'lutfilms-prism', name: '潜影 81λ 光谱棱镜', subtitle: '380-780nm 连续色散谱尺 · 波长刻度铭牌', tag: '独创', category: 'signature' },
  { id: 'cyanotype-herbarium', name: '古典蓝晒手刷标本笺', subtitle: '普鲁士蓝排刷飞白边缘 · 标本馆编号栏', tag: '独创', category: 'signature' },
  { id: 'kintsugi-wabi', name: '侘寂金缮描金装池', subtitle: '粗陶微肌理留白 · 24K 泥金修补细脉', tag: '独创', category: 'signature' },
  { id: 'song-brocade', name: '宋锦宣纸立轴装池', subtitle: '宣和装天地头比例 · 米金绫边与朱砂闲章', tag: '独创', category: 'signature' },
  { id: 'architect-blueprint', name: '建筑测绘十字坐标框', subtitle: '毫米游标尺刻度 · 四角准星与工程图签栏', tag: '独创', category: 'signature' },
  { id: 'festival-spring', name: '岁朝泥金春帖 · 春节', subtitle: '万年红洒金宣底 · 八角回纹锦框与春印', tag: '春节', category: 'festival' },
  { id: 'festival-midautumn', name: '望舒月相诗笺 · 中秋', subtitle: '子夜宋黛底色 · 七阶阴晴圆缺流金月相轨', tag: '中秋', category: 'festival' },
  { id: 'festival-dragonboat', name: '苍筤艾绿竹简 · 端午', subtitle: '竹青宣纸留白 · 五彩丝缕经纬与端阳印', tag: '端午', category: 'festival' },
  { id: 'festival-national', name: '山河丹青礼卷 · 国庆', subtitle: '盛世绛红鎏金装池 · 云雷角花与纪年铭牌', tag: '国庆', category: 'festival' },
  { id: 'festival-christmas', name: '冬夜松金礼笺 · 圣诞', subtitle: '冷杉深绿鎏金双线 · 八芒星辉与火漆蜡封', tag: '圣诞', category: 'festival' },
  { id: 'kinfolk-linen', name: '慢生活亚麻志页', subtitle: '北欧独立杂志留白 · 刊号眉线与衬线铭文', tag: '文艺', category: 'gallery' },
  { id: 'haiku-card', name: '留白诗笺明信片', subtitle: '古典邮资戳记框 · 诗意短句与光学小字', tag: '文艺', category: 'gallery' },
  { id: 'vinyl-ecm', name: 'ECM 黑胶唱片封套', subtitle: '先锋爵士唱片方构图 · 编号与极简色带', tag: '创意', category: 'signature' },
  { id: 'gallery-ticket', name: '美术馆展览票根', subtitle: '半圆齿孔撕线 · 展览副券条码与参数栏', tag: '创意', category: 'signature' },
  { id: 'platinum-print', name: '铂金手涂显影相纸', subtitle: '暗房药水手刷边缘 · 凹版印痕与藏品编号', tag: '高级', category: 'gallery' },
  { id: 'floating-shadowbox', name: '立体悬浮装裱画匣', subtitle: '45° 斜接外框线 · 悬浮深影与金属铭牌', tag: '高级', category: 'gallery' },
  { id: 'magazine-bleed', name: '先锋画报半出血页', subtitle: '左上满出血构图 · L 型非对称焦段水印', tag: '先锋', category: 'gallery' },
  { id: 'diptych-side', name: '双联并置叙事框', subtitle: '左右双图或全景+局部特写并置排版', tag: '双联', category: 'multi' },
  { id: 'diptych-stack', name: '电影上下双帧框', subtitle: '纵向双帧蒙太奇 · 摄影集跨页叙事', tag: '双联', category: 'multi' },
  { id: 'triptych-cinema', name: '三联蒙太奇长卷', subtitle: 'I·II·III 三帧叙事并置 · 画册折页感', tag: '三联', category: 'multi' },
  { id: 'contact-sheet', name: '暗房接触印相表', subtitle: '马格南 35mm 小样页 · 红笔选片框', tag: '印相', category: 'multi' },
  { id: 'hasselblad-v', name: '哈苏 6×6 暗盒片基', subtitle: '经典双三角暗盒缺口 · 胶片边码曝光', tag: '中画幅', category: 'film' },
  { id: 'film-35mm', name: '135 齿孔胶片暗房条', subtitle: 'KS-1870 精确齿孔 · 边码与石英日期戳', tag: '胶片', category: 'film' },
  { id: 'darkroom-carrier', name: '暗房锉口银盐相纸', subtitle: '马格南全画幅黑片夹边 · 版数铅笔铭文', tag: '暗房', category: 'film' },
  { id: 'shashin-editorial', name: '日式写真集志面', subtitle: '非对称留白 · 竖排书脊索引与参数列', tag: '独创', category: 'signature' },
  { id: 'swiss-grid', name: '瑞士国际主义网格', subtitle: '包豪斯几何细线矩阵 · 展览海报版式', tag: '独创', category: 'signature' },
  { id: 'cinema-scope', name: '院线宽银幕配光卡', subtitle: 'DI 调色审片遮幅 · 密度灰阶与色卡条', tag: '电影', category: 'film' },
  { id: 'rangefinder-hud', name: '旁轴光学取景亮线', subtitle: 'M 系光学亮线框角 · 测距仪底部读数', tag: '光学', category: 'film' },
  { id: 'instant-integral', name: '即时显影银盐相纸', subtitle: '经典宽底药包比例 · 极简档案印字', tag: '复古', category: 'film' },
  { id: 'editorial-stamp', name: '画册无边极简角标', subtitle: '保持原图长宽比 · 自适应对比内嵌印记', tag: '内嵌', category: 'gallery' },
];

export interface FrameExtraAssets {
  partnerSource?: HTMLCanvasElement | HTMLImageElement | null;
  contactSources?: Array<{ source: HTMLCanvasElement | HTMLImageElement; label: string; isHero?: boolean }>;
  customStampImg?: HTMLImageElement | null;
  watermarkImg?: HTMLImageElement | null;
  suppressWatermark?: boolean;
}

interface PaperPalette {
  bg: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  rule: string;
  isDark: boolean;
}

const MISANS_STACK = '"MiSans VF", "MiSans", "Alibaba PuHuiTi 3.0", "HarmonyOS Sans SC", sans-serif';
const TECH_NUM_STACK = '"MiSans VF", "MiSans", "Cascadia Code", sans-serif';
const SERIF_STACK = '"Source Han Serif SC", "Noto Serif SC", Georgia, "Times New Roman", serif';

function resolveFontStack(voice: FrameFontVoice): string {
  if (voice === 'serif') return SERIF_STACK;
  if (voice === 'mono') return '"Cascadia Code", "MiSans VF", "MiSans", monospace';
  return MISANS_STACK;
}

const MONO_STACK = TECH_NUM_STACK;

/**
 * Collision-proof text renderer:
 * Automatically scales font size down (up to 62%) to fit `maxWidth`, and cleanly truncates with '…'
 * if still overflowing — guaranteeing zero text collisions on narrow portrait images or long lens names!
 */
function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontStyleWeight: string,
  baseFontSize: number,
  fontFamily: string,
  align: CanvasTextAlign = 'left',
  baseline: CanvasTextBaseline = 'alphabetic'
): number {
  const clean = text.trim();
  if (!clean || maxWidth <= 12) return 0;

  ctx.save();
  ctx.textAlign = align;
  ctx.textBaseline = baseline;

  let size = Math.max(9, Math.round(baseFontSize));
  const minSize = Math.max(9, Math.round(baseFontSize * 0.62));
  ctx.font = `${fontStyleWeight} ${size}px ${fontFamily}`;
  let measured = ctx.measureText(clean).width;

  if (measured > maxWidth && size > minSize) {
    size = Math.max(minSize, Math.floor(size * (maxWidth / measured)));
    ctx.font = `${fontStyleWeight} ${size}px ${fontFamily}`;
    measured = ctx.measureText(clean).width;
  }

  let finalStr = clean;
  if (measured > maxWidth) {
    let lo = 0;
    let hi = clean.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const cand = clean.slice(0, mid) + '…';
      if (ctx.measureText(cand).width <= maxWidth) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    finalStr = lo > 0 ? clean.slice(0, lo) + '…' : '';
    measured = finalStr ? ctx.measureText(finalStr).width : 0;
  }

  if (finalStr) {
    ctx.fillText(finalStr, x, y);
  }
  ctx.restore();
  return Math.min(measured, maxWidth);
}

function resolvePaperPalette(stock: PaperStockId, palette: PaletteSwatch[]): PaperPalette {
  switch (stock) {
    case 'pure-white':
      return {
        bg: '#FFFFFF',
        inkPrimary: '#141414',
        inkSecondary: '#4A4A4A',
        inkMuted: '#848484',
        rule: 'rgba(20,20,20,0.14)',
        isDark: false,
      };
    case 'museum-cream':
      return {
        bg: '#F5F2EB',
        inkPrimary: '#1C1B19',
        inkSecondary: '#54504A',
        inkMuted: '#8A847B',
        rule: 'rgba(28,27,25,0.15)',
        isDark: false,
      };
    case 'darkroom-charcoal':
      return {
        bg: '#1B1C1E',
        inkPrimary: '#EFECE6',
        inkSecondary: '#A8A49D',
        inkMuted: '#706D67',
        rule: 'rgba(255,255,255,0.14)',
        isDark: true,
      };
    case 'obsidian-black':
      return {
        bg: '#0B0B0C',
        inkPrimary: '#F2F0EC',
        inkSecondary: '#9E9B95',
        inkMuted: '#66645F',
        rule: 'rgba(255,255,255,0.14)',
        isDark: true,
      };
    case 'auto-ambient': {
      const mid = palette[Math.floor(palette.length / 2)] ?? palette[0];
      if (!mid) {
        return resolvePaperPalette('darkroom-charcoal', []);
      }
      const [r, g, b] = mid.rgb;
      const dr = Math.round(r * 0.28 + 20);
      const dg = Math.round(g * 0.28 + 20);
      const db = Math.round(b * 0.28 + 22);
      return {
        bg: `rgb(${dr}, ${dg}, ${db})`,
        inkPrimary: '#F4F2ED',
        inkSecondary: 'rgba(244,242,237,0.74)',
        inkMuted: 'rgba(244,242,237,0.48)',
        rule: 'rgba(244,242,237,0.18)',
        isDark: true,
      };
    }
  }
}

function parseAspectRatio(ratio: FrameAspectRatio, fallbackW: number, fallbackH: number): number {
  switch (ratio) {
    case '4:5': return 4 / 5;
    case '1:1': return 1;
    case '3:2': return 3 / 2;
    case '4:3': return 4 / 3;
    case '16:9': return 16 / 9;
    case '9:16': return 9 / 16;
    default: return fallbackW / Math.max(1, fallbackH);
  }
}

function joinSpecs(frame: FrameConfig, separator = '  '): string {
  return [frame.focalText, frame.apertureText, frame.shutterText, frame.isoText]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(separator);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement | HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  zoom = 1.0,
  focusX = 0.5,
  focusY = 0.5
): void {
  const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  if (!sw || !sh) return;

  const targetAspect = dw / Math.max(1, dh);
  const srcAspect = sw / sh;
  let cropW = sw;
  let cropH = sh;
  if (srcAspect > targetAspect) {
    cropW = sh * targetAspect;
  } else {
    cropH = sw / targetAspect;
  }
  cropW /= Math.max(1, zoom);
  cropH /= Math.max(1, zoom);
  const sx = Math.max(0, Math.min(sw - cropW, sw * focusX - cropW / 2));
  const sy = Math.max(0, Math.min(sh - cropH, sh * focusY - cropH / 2));
  ctx.drawImage(src, sx, sy, cropW, cropH, dx, dy, dw, dh);
}

let _lastRenderedPhotoRect = { x: 0, y: 0, w: 1, h: 1 };

export function getLastFramedPhotoRect(): { x: number; y: number; w: number; h: number } {
  return { ..._lastRenderedPhotoRect };
}

/**
 * Draw authentic 5-Band Darkroom Enlarger Test Strip divider hairlines & amber sensitometric step badges.
 * Works seamlessly inside all 34 gallery frames AND exports 1:1 as a darkroom test-strip art print!
 */
export function drawTestStripOverlay(
  sourceCanvas: HTMLCanvasElement,
  mode: TestStripMode,
  stepVal: number,
  isDiagonal = true,
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w < 8 || h < 8 || mode === 'off') return sourceCanvas;

  const out = targetCanvas ?? document.createElement('canvas');
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  const ctx = out.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0);

  const shortSide = Math.min(w, h);
  const lineW = Math.max(1.25, shortSide * 0.0018);

  // Exact inverse of shader sCoord = isDiag ? ((u - 0.5)*0.90 + (v - 0.5)*0.20 + 0.5) : u
  const xAtBoundary = (boundaryFrac: number, vNorm: number): number => {
    if (!isDiagonal) return boundaryFrac * w;
    const u = 0.5 + (boundaryFrac - 0.5 - (vNorm - 0.5) * 0.20) / 0.90;
    return u * w;
  };

  ctx.save();
  ctx.strokeStyle = 'rgba(14, 13, 12, 0.82)';
  ctx.lineWidth = lineW * 2.1;
  for (let b = 1; b <= 4; b++) {
    const frac = b / 5;
    ctx.beginPath();
    ctx.moveTo(xAtBoundary(frac, 0), 0);
    ctx.lineTo(xAtBoundary(frac, 1), h);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 248, 236, 0.74)';
  ctx.lineWidth = lineW * 0.9;
  for (let b = 1; b <= 4; b++) {
    const frac = b / 5;
    ctx.beginPath();
    ctx.moveTo(xAtBoundary(frac, 0), 0);
    ctx.lineTo(xAtBoundary(frac, 1), h);
    ctx.stroke();
  }

  const fontSize = Math.max(10, Math.round(shortSide * 0.014));
  const pillH = Math.round(fontSize * 1.9);
  const padX = Math.round(fontSize * 0.72);
  const botY = h - Math.max(14, Math.round(shortSide * 0.036)) - pillH;
  ctx.font = `540 ${fontSize}px ${MONO_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  for (let idx = 0; idx < 5; idx++) {
    const delta = idx - 2;
    let label = '';
    if (mode === 'exposure') {
      const ev = delta * stepVal;
      label = delta === 0 ? '0.00 EV' : `${ev > 0 ? '+' : ''}${ev.toFixed(2)} EV`;
    } else if (mode === 'ymc-yellow') {
      const cc = Math.round(delta * stepVal);
      label = delta === 0 ? '0 CC' : `${cc > 0 ? '+' : ''}${cc}Y`;
    } else if (mode === 'ymc-magenta') {
      const cc = Math.round(delta * stepVal);
      label = delta === 0 ? '0 CC' : `${cc > 0 ? '+' : ''}${cc}M`;
    } else {
      const gr = Math.round(delta * stepVal);
      label = delta === 0 ? 'GRADE #3' : `${gr > 0 ? '+' : ''}${gr} CON`;
    }

    const centerFrac = (idx + 0.5) / 5;
    const cx = xAtBoundary(centerFrac, (botY + pillH * 0.5) / h);
    const pw = ctx.measureText(label).width + padX * 2;
    const px = Math.max(4, Math.min(w - pw - 4, cx - pw / 2));

    ctx.fillStyle = delta === 0 ? 'rgba(32, 26, 18, 0.88)' : 'rgba(14, 14, 14, 0.80)';
    ctx.strokeStyle = delta === 0 ? 'rgba(218, 170, 92, 0.78)' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(1, lineW * 0.65);
    ctx.beginPath();
    ctx.roundRect(px, botY, pw, pillH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = delta === 0 ? '#EEC985' : '#EDEAE2';
    ctx.fillText(label, px + pw / 2, botY + pillH / 2 + fontSize * 0.04);
  }
  ctx.restore();

  return out;
}

/**
 * Draw a resolution-independent Before/After split hairline & optional optical capsule tags
 * directly onto a composite photo canvas so split-screen works seamlessly inside ALL 34 frames
 * AND exports 1:1 to master JPEG / PNG / TIFF!
 */
export function drawSplitCompareOverlay(
  sourceCanvas: HTMLCanvasElement,
  splitPos: number,
  showLabels = true,
  splitAxis: 'horizontal' | 'vertical' = 'horizontal',
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w < 4 || h < 4 || splitPos <= 0.002 || splitPos >= 0.998) {
    return sourceCanvas;
  }

  const out = targetCanvas ?? document.createElement('canvas');
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  const ctx = out.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0);

  const isVert = splitAxis === 'vertical';
  const sx = Math.round(splitPos * w) + 0.5;
  const sy = Math.round(splitPos * h) + 0.5;
  const shortSide = Math.min(w, h);
  const lineW = Math.max(1.5, shortSide * 0.0020);

  // 1. Crisp warm-ivory optical split hairline with subtle contrast shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.max(4, lineW * 3.5);
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.92)';
  ctx.lineWidth = lineW;
  ctx.beginPath();
  if (isVert) {
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  } else {
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  ctx.stroke();
  ctx.restore();

  if (!showLabels) {
    return out;
  }

  // 2. Subtle center optical grip ring with opposing chevrons (left/right or up/down)
  const handleR = Math.max(11, Math.round(shortSide * 0.017));
  const gx = isVert ? w * 0.5 : sx;
  const gy = isVert ? sy : h * 0.5;
  ctx.save();
  ctx.fillStyle = 'rgba(18, 17, 16, 0.78)';
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.72)';
  ctx.lineWidth = Math.max(1.1, lineW * 0.8);
  ctx.beginPath();
  ctx.arc(gx, gy, handleR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const ch = handleR * 0.30;
  const off = handleR * 0.32;
  ctx.strokeStyle = '#F2EFE9';
  ctx.lineWidth = Math.max(1.2, lineW * 0.85);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (isVert) {
    // Up & Down chevrons
    ctx.moveTo(gx - ch, gy - off + ch * 0.5);
    ctx.lineTo(gx, gy - off - ch * 0.5);
    ctx.lineTo(gx + ch, gy - off + ch * 0.5);
    ctx.moveTo(gx - ch, gy + off - ch * 0.5);
    ctx.lineTo(gx, gy + off + ch * 0.5);
    ctx.lineTo(gx + ch, gy + off - ch * 0.5);
  } else {
    // Left & Right chevrons
    ctx.moveTo(gx - off + ch * 0.5, gy - ch);
    ctx.lineTo(gx - off - ch * 0.5, gy);
    ctx.lineTo(gx - off + ch * 0.5, gy + ch);
    ctx.moveTo(gx + off - ch * 0.5, gy - ch);
    ctx.lineTo(gx + off + ch * 0.5, gy);
    ctx.lineTo(gx + off - ch * 0.5, gy + ch);
  }
  ctx.stroke();
  ctx.restore();

  // 3. Before / After capsule badges ('ORIGINAL' | 'GRADED')
  const fontSize = Math.max(10, Math.round(shortSide * 0.0145));
  const padX = Math.round(fontSize * 0.82);
  const pillH = Math.round(fontSize * 1.95);
  const marginEdge = Math.max(12, Math.round(shortSide * 0.032));
  const gapFromLine = Math.max(10, Math.round(shortSide * 0.016));

  ctx.save();
  ctx.font = `520 ${fontSize}px ${MISANS_STACK}`;
  ctx.textBaseline = 'middle';

  const drawPillAt = (text: string, px: number, py: number, isGraded: boolean) => {
    const tw = ctx.measureText(text).width;
    const pw = tw + padX * 2;
    if (px < 6 || px + pw > w - 6 || py < 6 || py + pillH > h - 6) return;

    ctx.fillStyle = 'rgba(18, 17, 16, 0.76)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(1, lineW * 0.65);
    ctx.beginPath();
    ctx.roundRect(px, py, pw, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isGraded ? '#E8C48E' : 'rgba(240, 238, 233, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(text, px + pw / 2, py + pillH / 2 + fontSize * 0.04);
  };

  if (isVert) {
    // Top-left above horizontal split line = ORIGINAL, below horizontal split line = GRADED
    drawPillAt('ORIGINAL', marginEdge, sy - gapFromLine - pillH, false);
    drawPillAt('GRADED', marginEdge, sy + gapFromLine, true);
  } else {
    const origW = ctx.measureText('ORIGINAL').width + padX * 2;
    drawPillAt('ORIGINAL', sx - gapFromLine - origW, marginEdge, false);
    drawPillAt('GRADED', sx + gapFromLine, marginEdge, true);
  }
  ctx.restore();

  return out;
}

function drawCustomStampOverlay(
  ctx: CanvasRenderingContext2D,
  stampImg: HTMLImageElement | null | undefined,
  frame: FrameConfig,
  outW: number,
  outH: number,
  imgX: number,
  imgY: number,
  imgW: number,
  imgH: number
): void {
  _lastRenderedPhotoRect = {
    x: imgX / Math.max(1, outW),
    y: imgY / Math.max(1, outH),
    w: imgW / Math.max(1, outW),
    h: imgH / Math.max(1, outH),
  };
  if (!stampImg || !stampImg.naturalWidth) return;
  const shortSide = Math.min(imgW, imgH);
  const targetH = Math.max(18, shortSide * 0.065 * (frame.stampScale / 100));
  const aspect = stampImg.naturalWidth / Math.max(1, stampImg.naturalHeight);
  const targetW = targetH * aspect;
  const margin = shortSide * 0.032;

  let sx = imgX + imgW - targetW - margin;
  let sy = imgY + imgH - targetH - margin;
  if (frame.stampPosition === 'bottom-left') {
    sx = imgX + margin;
    sy = imgY + imgH - targetH - margin;
  } else if (frame.stampPosition === 'bar-right') {
    const hasBottomMargin = outH - (imgY + imgH) > targetH * 0.9;
    // Only place in bottom-right margin if no right-aligned brand logo occupies that slot
    if (hasBottomMargin && frame.brandLogo === 'none') {
      const barMidY = imgY + imgH + (outH - (imgY + imgH)) * 0.5;
      sx = imgX + imgW - targetW;
      sy = barMidY - targetH / 2;
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0.1, Math.min(1, frame.stampOpacity / 100));
  ctx.drawImage(stampImg, sx, sy, targetW, targetH);
  ctx.restore();
}

function drawQuartzDateStamp(
  ctx: CanvasRenderingContext2D,
  stamp: string,
  imgX: number,
  imgY: number,
  imgW: number,
  imgH: number
): void {
  if (!stamp.trim()) return;
  const unit = Math.min(imgW, imgH);
  const fontSize = Math.max(13, Math.round(unit * 0.026));
  const x = imgX + imgW - unit * 0.042;
  const y = imgY + imgH - unit * 0.038;

  ctx.save();
  ctx.font = `560 ${fontSize}px "MiSans VF", "MiSans", sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';

  ctx.shadowColor = 'rgba(255, 72, 18, 0.85)';
  ctx.shadowBlur = fontSize * 0.45;
  ctx.fillStyle = '#FF7A2F';
  ctx.fillText(stamp.trim(), x, y);

  ctx.shadowBlur = fontSize * 0.12;
  ctx.fillStyle = '#FFB469';
  ctx.fillText(stamp.trim(), x, y);
  ctx.restore();
}

function drawPaletteSwatches(
  ctx: CanvasRenderingContext2D,
  palette: PaletteSwatch[],
  cx: number,
  cy: number,
  swatchSize: number,
  gap: number,
  borderColor: string,
  align: 'left' | 'center' | 'right' = 'center'
): number {
  if (!palette.length) return 0;
  const items = palette.slice(0, 5);
  const totalW = items.length * swatchSize + (items.length - 1) * gap;
  let startX = cx;
  if (align === 'center') startX = cx - totalW / 2;
  else if (align === 'right') startX = cx - totalW;

  ctx.save();
  items.forEach((sw, i) => {
    const sx = startX + i * (swatchSize + gap);
    const sy = cy - swatchSize / 2;
    ctx.fillStyle = sw.hex;
    ctx.fillRect(sx, sy, swatchSize, swatchSize);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = Math.max(0.75, swatchSize * 0.04);
    ctx.strokeRect(sx, sy, swatchSize, swatchSize);
  });
  ctx.restore();
  return totalW;
}

function drawElevatedImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement | HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  shadowIntensity: number,
  innerHairline: boolean,
  hairlineColor: string
): void {
  ctx.save();
  if (shadowIntensity > 1) {
    const s = shadowIntensity / 100;
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.18 + s * 0.36).toFixed(2)})`;
    ctx.shadowBlur = Math.min(w, h) * (0.012 + s * 0.038);
    ctx.shadowOffsetY = Math.min(w, h) * (0.004 + s * 0.012);
  }
  ctx.drawImage(source, x, y, w, h);
  ctx.restore();

  if (innerHairline) {
    ctx.save();
    ctx.strokeStyle = hairlineColor;
    ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.0012);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
}

/**
 * Collision-proof two-sided metadata bar renderer used by bottom-bar styles.
 * Draws Right block (Specs + Divider + Brand Logo) within at most 52% of bar width,
 * and fits Left block (Camera + Lens) strictly inside the remaining width!
 */
function renderBalancedBottomBar(
  ctx: CanvasRenderingContext2D,
  frame: FrameConfig,
  leftX: number,
  rightX: number,
  barCy: number,
  barH: number,
  inkPrimary: string,
  inkSecondary: string,
  inkMuted: string,
  ruleColor: string,
  primaryFont: string,
  logoMul: number
): void {
  const totalAvail = Math.max(120, rightX - leftX);
  const minCenterGap = Math.max(18, barH * 0.30);
  const specsLine = joinSpecs(frame, '  ');

  // 1. Measure & cap right-side EXIF block to at most 34% of total bar width
  const maxSpecW = totalAvail * 0.34;
  const hasDate = Boolean(frame.dateText.trim());
  ctx.fillStyle = inkPrimary;
  const specDrawnW = specsLine
    ? drawFittedText(
        ctx,
        specsLine,
        rightX,
        hasDate ? barCy - barH * 0.11 : barCy,
        maxSpecW,
        '560',
        barH * 0.175,
        MONO_STACK,
        'right',
        'middle'
      )
    : 0;

  let dateDrawnW = 0;
  if (hasDate) {
    ctx.fillStyle = inkMuted;
    dateDrawnW = drawFittedText(
      ctx,
      frame.dateText,
      rightX,
      specsLine ? barCy + barH * 0.13 : barCy,
      maxSpecW,
      '420',
      barH * 0.135,
      MONO_STACK,
      'right',
      'middle'
    );
  }

  let rightLeftmostX = rightX - Math.max(specDrawnW, dateDrawnW);

  // 2. Brand logo + vertical hairline divider (auto-scaled within 22% of bar width)
  if (frame.brandLogo !== 'none') {
    const logoH = Math.min(barH * 0.38 * logoMul, totalAvail * 0.08);
    const maxLogoW = totalAvail * 0.22;
    const divGap = Math.max(12, barH * 0.24);
    if (rightLeftmostX < rightX - 2) {
      const divX = rightLeftmostX - divGap;
      ctx.strokeStyle = ruleColor;
      ctx.lineWidth = Math.max(1, barH * 0.013);
      ctx.beginPath();
      ctx.moveTo(divX, barCy - barH * 0.23);
      ctx.lineTo(divX, barCy + barH * 0.23);
      ctx.stroke();

      const m = drawBrandEmblem(
        ctx,
        frame.brandLogo,
        divX - divGap,
        barCy,
        logoH,
        inkPrimary,
        frame.logoColorMode,
        'right',
        maxLogoW
      );
      rightLeftmostX = divX - divGap - m.width;
    } else {
      const m = drawBrandEmblem(
        ctx,
        frame.brandLogo,
        rightX,
        barCy,
        logoH,
        inkPrimary,
        frame.logoColorMode,
        'right',
        maxLogoW
      );
      rightLeftmostX = rightX - m.width;
    }
  }

  // 3. Left block strictly bounded so it can NEVER touch the logo or right specs!
  const leftMaxW = Math.max(60, rightLeftmostX - leftX - minCenterGap);
  const leftSub = [frame.lensText, frame.photographer ? `Photo by ${frame.photographer}` : '']
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' · ');

  ctx.fillStyle = inkPrimary;
  drawFittedText(
    ctx,
    frame.cameraText || frame.captionText || 'Optical Archive',
    leftX,
    leftSub ? barCy - barH * 0.11 : barCy,
    leftMaxW,
    '620',
    barH * 0.20,
    primaryFont,
    'left',
    'middle'
  );

  if (leftSub) {
    ctx.fillStyle = inkSecondary;
    drawFittedText(
      ctx,
      leftSub,
      leftX,
      barCy + barH * 0.13,
      leftMaxW,
      '420',
      barH * 0.145,
      primaryFont,
      'left',
      'middle'
    );
  }
}

let _watermarkTintScratchCanvas: HTMLCanvasElement | null = null;

/**
 * Draw 9-Grid Photographer Transparent Signature Watermark (PNG / SVG / Calligraphic Stamp)
 * over the active photo aperture (`photoX, photoY, photoW, photoH`), working identically
 * for borderless bare-photo exports (`!frame.enabled`) and inside all 34 gallery mounts.
 */
function drawSignatureWatermarkOverlay(
  outCanvas: HTMLCanvasElement,
  watermarkImg: HTMLImageElement | null | undefined,
  frame: FrameConfig
): void {
  if (!frame.watermarkEnabled || !watermarkImg || !watermarkImg.naturalWidth || !watermarkImg.naturalHeight) {
    return;
  }
  const outW = outCanvas.width;
  const outH = outCanvas.height;
  if (outW < 16 || outH < 16) return;

  const ctx = outCanvas.getContext('2d');
  if (!ctx) return;

  const rect = _lastRenderedPhotoRect;
  const photoX = rect.x * outW;
  const photoY = rect.y * outH;
  const photoW = Math.max(16, rect.w * outW);
  const photoH = Math.max(16, rect.h * outH);
  const shortSide = Math.min(photoW, photoH);

  const scaleMul = Math.max(0.2, Math.min(2.5, (frame.watermarkScale ?? 100) / 100));
  const aspect = watermarkImg.naturalWidth / Math.max(1, watermarkImg.naturalHeight);

  // Base height = 7.5% of photo short edge at 100% scale, capped so wide signatures never exceed 78% width
  let targetH = Math.max(14, shortSide * 0.075 * scaleMul);
  let targetW = targetH * aspect;
  const maxAllowedW = photoW * 0.78;
  if (targetW > maxAllowedW) {
    targetW = maxAllowedW;
    targetH = targetW / Math.max(0.05, aspect);
  }

  const marginX = (Math.max(0, Math.min(25, frame.watermarkMarginX ?? 4)) / 100) * photoW;
  const marginY = (Math.max(0, Math.min(25, frame.watermarkMarginY ?? 4)) / 100) * photoH;
  const pos: WatermarkGridPosition = frame.watermarkPosition || 'bottom-right';

  let wx = photoX + photoW - targetW - marginX;
  let wy = photoY + photoH - targetH - marginY;

  if (pos.endsWith('left')) {
    wx = photoX + marginX;
  } else if (pos === 'top-center' || pos === 'center' || pos === 'bottom-center') {
    wx = photoX + (photoW - targetW) * 0.5;
  } else {
    wx = photoX + photoW - targetW - marginX;
  }

  if (pos.startsWith('top-')) {
    wy = photoY + marginY;
  } else if (pos.startsWith('middle-') || pos === 'center') {
    wy = photoY + (photoH - targetH) * 0.5;
  } else {
    wy = photoY + photoH - targetH - marginY;
  }

  const tone = frame.watermarkTone || 'original';
  let drawSource: HTMLImageElement | HTMLCanvasElement = watermarkImg;

  if (tone !== 'original') {
    let inkColor = tone === 'black' ? '#141414' : '#F8F6F0';
    if (tone === 'auto-contrast') {
      try {
        const sampleX = Math.max(0, Math.min(outW - 1, Math.round(wx + targetW * 0.5)));
        const sampleY = Math.max(0, Math.min(outH - 1, Math.round(wy + targetH * 0.5)));
        const sw = Math.max(1, Math.min(24, outW - sampleX));
        const sh = Math.max(1, Math.min(24, outH - sampleY));
        const data = ctx.getImageData(
          Math.max(0, Math.round(wx + targetW * 0.5 - sw * 0.5)),
          Math.max(0, Math.round(wy + targetH * 0.5 - sh * 0.5)),
          sw,
          sh
        ).data;
        let lumSum = 0;
        const count = Math.max(1, data.length / 4);
        for (let i = 0; i < data.length; i += 4) {
          lumSum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
        const meanLum = lumSum / count;
        inkColor = meanLum > 148 ? '#151515' : '#F8F6F0';
      } catch {
        inkColor = '#F8F6F0';
      }
    }

    if (!_watermarkTintScratchCanvas) {
      _watermarkTintScratchCanvas = document.createElement('canvas');
    }
    const tw = Math.max(2, Math.round(targetW * 2));
    const th = Math.max(2, Math.round(targetH * 2));
    _watermarkTintScratchCanvas.width = tw;
    _watermarkTintScratchCanvas.height = th;
    const tCtx = _watermarkTintScratchCanvas.getContext('2d');
    if (tCtx) {
      tCtx.clearRect(0, 0, tw, th);
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.drawImage(watermarkImg, 0, 0, tw, th);
      tCtx.globalCompositeOperation = 'source-in';
      tCtx.fillStyle = inkColor;
      tCtx.fillRect(0, 0, tw, th);
      tCtx.globalCompositeOperation = 'source-over';
      drawSource = _watermarkTintScratchCanvas;
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0.08, Math.min(1, (frame.watermarkOpacity ?? 82) / 100));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawSource, wx, wy, targetW, targetH);
  ctx.restore();
}

/**
 * Render graded image + selected creative/literary/archival frame + optional 9-grid signature watermark onto `outCanvas`.
 */
export function renderFramedOutput(
  gradedCanvas: HTMLCanvasElement,
  outCanvas: HTMLCanvasElement,
  frame: FrameConfig,
  palette: PaletteSwatch[],
  extra?: FrameExtraAssets
): void {
  renderFramedOutputCore(gradedCanvas, outCanvas, frame, palette, extra);
  if (!extra?.suppressWatermark) {
    drawSignatureWatermarkOverlay(outCanvas, extra?.watermarkImg, frame);
  }
}

function renderFramedOutputCore(
  gradedCanvas: HTMLCanvasElement,
  outCanvas: HTMLCanvasElement,
  frame: FrameConfig,
  palette: PaletteSwatch[],
  extra?: FrameExtraAssets
): void {
  const imgW = gradedCanvas.width;
  const imgH = gradedCanvas.height;
  _lastRenderedPhotoRect = { x: 0, y: 0, w: 1, h: 1 };

  if (!frame.enabled) {
    if (outCanvas.width !== imgW || outCanvas.height !== imgH) {
      outCanvas.width = imgW;
      outCanvas.height = imgH;
    }
    const ctx = outCanvas.getContext('2d')!;
    ctx.drawImage(gradedCanvas, 0, 0);
    return;
  }

  const paper = resolvePaperPalette(frame.paperStock, palette);
  const primaryFont = resolveFontStack(frame.fontVoice);
  const scaleMul = frame.borderScale / 100;
  const logoMul = frame.logoScale / 100;
  const shortSide = Math.min(imgW, imgH);
  const specsLine = joinSpecs(frame, '  ');
  const specsDot = joinSpecs(frame, ' · ');

  // =========================================================================
  // PHILATELIC & SIGNATURE 1: PERFORATED POSTAGE STAMP (镂空齿孔集邮邮票)
  // =========================================================================
  if (frame.styleId === 'postage-stamp') {
    const albumPad = Math.round(shortSide * 0.062 * scaleMul);
    const stampSide = Math.round(shortSide * 0.072 * scaleMul);
    const stampTop = Math.round(shortSide * 0.088 * scaleMul);
    const stampBot = Math.round(shortSide * 0.148 * scaleMul);
    const stampW = imgW + stampSide * 2;
    const stampH = imgH + stampTop + stampBot;
    const outW = stampW + albumPad * 2;
    const outH = stampH + albumPad * 2;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    // Dark collector's stockbook mount (or warm archival slate) so perforated teeth pop in 3D relief
    const mountDark = frame.paperStock !== 'pure-white';
    ctx.fillStyle = mountDark ? '#161513' : '#DFD9CE';
    ctx.fillRect(0, 0, outW, outH);

    // Offscreen perforated stamp sheet with true `destination-out` semicircular teeth
    const stampCv = document.createElement('canvas');
    stampCv.width = stampW;
    stampCv.height = stampH;
    const sCtx = stampCv.getContext('2d')!;
    const isBlackPenny = frame.paperStock === 'obsidian-black' || frame.paperStock === 'darkroom-charcoal';
    const stampPaper = isBlackPenny ? '#1D1C1A' : '#F8F4EA';
    const stampInk = isBlackPenny ? '#EFEAE0' : '#22201D';
    const stampMuted = isBlackPenny ? 'rgba(239,234,224,0.62)' : 'rgba(34,32,29,0.58)';
    const engraveRule = isBlackPenny ? 'rgba(214,180,118,0.42)' : 'rgba(42,38,32,0.28)';

    sCtx.fillStyle = stampPaper;
    sCtx.fillRect(0, 0, stampW, stampH);

    // Punch authentic philatelic gauge-14 semicircular perforations around all 4 edges
    const perfStep = Math.max(18, Math.round(shortSide * 0.030));
    const perfR = Math.max(5.5, perfStep * 0.30);
    sCtx.globalCompositeOperation = 'destination-out';
    sCtx.fillStyle = '#000';
    const nx = Math.max(6, Math.round(stampW / perfStep));
    const ny = Math.max(6, Math.round(stampH / perfStep));
    for (let i = 0; i <= nx; i++) {
      const px = (i / nx) * stampW;
      sCtx.beginPath();
      sCtx.arc(px, 0, perfR, 0, Math.PI * 2);
      sCtx.arc(px, stampH, perfR, 0, Math.PI * 2);
      sCtx.fill();
    }
    for (let j = 1; j < ny; j++) {
      const py = (j / ny) * stampH;
      sCtx.beginPath();
      sCtx.arc(0, py, perfR, 0, Math.PI * 2);
      sCtx.arc(stampW, py, perfR, 0, Math.PI * 2);
      sCtx.fill();
    }
    sCtx.globalCompositeOperation = 'source-over';

    // Cast realistic gallery shadow under the perforated stamp
    ctx.save();
    ctx.shadowColor = mountDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(30, 26, 20, 0.24)';
    ctx.shadowBlur = Math.max(10, shortSide * 0.024);
    ctx.shadowOffsetY = Math.max(3, shortSide * 0.008);
    ctx.drawImage(stampCv, albumPad, albumPad);
    ctx.restore();

    const imgX = albumPad + stampSide;
    const imgY = albumPad + stampTop;

    // Intaglio double engraved frame around stamp margin
    const inset = Math.round(stampSide * 0.58);
    ctx.strokeStyle = engraveRule;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0018);
    ctx.strokeRect(albumPad + inset, albumPad + inset, stampW - inset * 2, stampH - inset * 2);
    ctx.lineWidth = Math.max(0.8, shortSide * 0.0009);
    ctx.strokeRect(
      albumPad + inset + shortSide * 0.005,
      albumPad + inset + shortSide * 0.005,
      stampW - (inset + shortSide * 0.005) * 2,
      stampH - (inset + shortSide * 0.005) * 2
    );

    // Top philatelic header: Series code on left + Engraved denomination "80" on right
    const topMidY = albumPad + inset + (stampTop - inset) * 0.54;
    ctx.fillStyle = stampMuted;
    drawFittedText(
      ctx,
      (frame.captionText || 'LUTFILMS POSTAGE  ·  COMMEMORATIVE').toUpperCase(),
      imgX,
      topMidY,
      imgW * 0.72,
      '520',
      shortSide * 0.0135,
      MONO_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = isBlackPenny ? '#DEC084' : '#8A2A22';
    drawFittedText(
      ctx,
      '80',
      imgX + imgW,
      topMidY,
      imgW * 0.22,
      '700',
      shortSide * 0.024,
      SERIF_STACK,
      'right',
      'middle'
    );

    ctx.drawImage(gradedCanvas, imgX, imgY, imgW, imgH);
    ctx.strokeStyle = engraveRule;
    ctx.lineWidth = Math.max(1, shortSide * 0.0013);
    ctx.strokeRect(imgX, imgY, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, imgX, imgY, imgW, imgH);

    // Bottom stamp typography
    const botCy = imgY + imgH + (stampBot - inset) * 0.48;
    let rightStop = imgX + imgW;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(
        ctx,
        frame.brandLogo,
        rightStop,
        botCy,
        stampBot * 0.22 * logoMul,
        stampInk,
        frame.logoColorMode,
        'right',
        imgW * 0.22
      );
      rightStop -= m.width + Math.max(14, shortSide * 0.025);
    }

    const leftMaxW = Math.max(60, rightStop - imgX);
    ctx.fillStyle = stampInk;
    drawFittedText(
      ctx,
      frame.cameraText || 'Archive Plate',
      imgX,
      botCy - stampBot * 0.09,
      leftMaxW,
      '600',
      shortSide * 0.018,
      SERIF_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = stampMuted;
    drawFittedText(
      ctx,
      [frame.lensText, specsDot].filter(Boolean).join('  ·  '),
      imgX,
      botCy + stampBot * 0.12,
      leftMaxW,
      '420',
      shortSide * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );

    // Authentic circular date postmark + 4 sinusoidal cancellation waves riding top-right corner
    const pmR = Math.round(shortSide * 0.056);
    const pmX = imgX + imgW - pmR * 1.15;
    const pmY = imgY + pmR * 0.52;
    ctx.save();
    ctx.translate(pmX, pmY);
    ctx.rotate(-0.14);
    const postInk = isBlackPenny ? 'rgba(224, 188, 118, 0.56)' : 'rgba(30, 52, 92, 0.48)';
    ctx.strokeStyle = postInk;
    ctx.fillStyle = postInk;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0018);
    ctx.beginPath();
    ctx.arc(0, 0, pmR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(0.9, shortSide * 0.0011);
    ctx.beginPath();
    ctx.arc(0, 0, pmR * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = `600 ${Math.max(8, Math.round(pmR * 0.22))}px ${MONO_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LUTFILMS', 0, -pmR * 0.34);
    ctx.fillText((frame.dateText || '2026.12').slice(0, 10), 0, 0);
    ctx.fillText('POST', 0, pmR * 0.34);

    // Sinusoidal cancellation waves extending across right stamp margin
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0016);
    for (let wIdx = -2; wIdx <= 2; wIdx++) {
      const wy0 = wIdx * pmR * 0.26;
      ctx.beginPath();
      for (let s = 0; s <= 32; s++) {
        const wx = pmR * 0.82 + (s / 32) * pmR * 1.65;
        const wy = wy0 + Math.sin((s / 32) * Math.PI * 3.5) * (pmR * 0.08);
        if (s === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
    ctx.restore();

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, imgX, imgY, imgW, imgH);
    return;
  }

  // =========================================================================
  // SIGNATURE 2: LUTFILMS 81-BAND SPECTRAL PRISM ARCHIVE (潜影 81λ 光谱棱镜)
  // =========================================================================
  if (frame.styleId === 'lutfilms-prism' || frame.styleId === 'actinor-prism') {
    const padX = Math.round(shortSide * 0.058 * scaleMul);
    const padTop = Math.round(shortSide * 0.068 * scaleMul);
    const padBot = Math.round(shortSide * 0.185 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isLight = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    const bgCol = isLight ? (frame.paperStock === 'museum-cream' ? '#F5F2EA' : '#FAFAFA') : '#0C0C0E';
    const inkMain = isLight ? '#161618' : '#F2EFE9';
    const inkSub = isLight ? '#5C5A55' : 'rgba(242,239,233,0.68)';
    const inkDim = isLight ? '#8E8B84' : 'rgba(242,239,233,0.42)';
    const brass = isLight ? '#997030' : '#D6AD65';

    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, outW, outH);

    // Top optical bench calibration header
    const headY = Math.round(padTop * 0.54);
    ctx.fillStyle = brass;
    drawFittedText(
      ctx,
      'LUTFILMS  //  380nm – 780nm SPECTRAL DISPERSION PLATE',
      padX,
      headY,
      imgW * 0.68,
      '540',
      shortSide * 0.0128,
      MONO_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = inkDim;
    drawFittedText(
      ctx,
      frame.dateText || 'Δλ = 5nm · 81 BANDS',
      padX + imgW,
      headY,
      imgW * 0.28,
      '450',
      shortSide * 0.0125,
      MONO_STACK,
      'right',
      'middle'
    );

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(1, shortSide * 0.0012);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // Continuous 380nm–780nm physical visible spectrum dispersion bar + wavelength ruler ticks
    const specY = padTop + imgH + Math.round(padBot * 0.22);
    const specH = Math.max(6, Math.round(shortSide * 0.009));
    const specGrad = ctx.createLinearGradient(padX, 0, padX + imgW, 0);
    specGrad.addColorStop(0.00, '#3B1868'); // 380nm Violet
    specGrad.addColorStop(0.15, '#2948C8'); // 440nm Royal Blue
    specGrad.addColorStop(0.28, '#189AB4'); // 490nm Cyan
    specGrad.addColorStop(0.42, '#2EB85C'); // 545nm Emerald Green
    specGrad.addColorStop(0.55, '#E4CF35'); // 585nm Sodium Yellow
    specGrad.addColorStop(0.70, '#EB6B26'); // 630nm Vermilion Orange
    specGrad.addColorStop(0.86, '#C82328'); // 700nm Deep Red
    specGrad.addColorStop(1.00, '#5E1118'); // 780nm Near-IR
    ctx.fillStyle = specGrad;
    ctx.fillRect(padX, specY, imgW, specH);

    const nmMarks = [400, 450, 500, 550, 600, 650, 700, 750];
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.32)';
    ctx.fillStyle = inkDim;
    ctx.lineWidth = Math.max(0.8, shortSide * 0.0009);
    ctx.font = `450 ${Math.max(8, Math.round(shortSide * 0.010))}px ${MONO_STACK}`;
    ctx.textAlign = 'center';
    for (const nm of nmMarks) {
      const frac = (nm - 380) / 400;
      const tx = padX + imgW * frac;
      ctx.beginPath();
      ctx.moveTo(tx, specY + specH);
      ctx.lineTo(tx, specY + specH + shortSide * 0.006);
      ctx.stroke();
      ctx.fillText(`${nm}`, tx, specY + specH + shortSide * 0.017);
    }

    // Balanced metadata bar in lower half of bottom band
    const metaCy = padTop + imgH + padBot * 0.72;
    renderBalancedBottomBar(
      ctx,
      frame,
      padX,
      padX + imgW,
      metaCy,
      padBot * 0.54,
      inkMain,
      inkSub,
      inkDim,
      isLight ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.16)',
      primaryFont,
      logoMul
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // SIGNATURE 3: CYANOTYPE HERBARIUM BRUSHED PLATE (古典蓝晒手刷标本笺)
  // =========================================================================
  if (frame.styleId === 'cyanotype-herbarium') {
    const padX = Math.round(shortSide * 0.105 * scaleMul);
    const padTop = Math.round(shortSide * 0.105 * scaleMul);
    const padBot = Math.round(shortSide * 0.185 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isDarkPaper = frame.paperStock === 'obsidian-black' || frame.paperStock === 'darkroom-charcoal';
    ctx.fillStyle = isDarkPaper ? '#0E1722' : '#F3EFE4';
    ctx.fillRect(0, 0, outW, outH);

    // Hand-coated Prussian Blue ferric-ferrocyanide sensitizer brushstrokes extending around image
    const coatBleed = Math.round(shortSide * 0.028 * scaleMul);
    const prussian = isDarkPaper ? '#1C4B78' : '#153E66';
    ctx.fillStyle = prussian;
    ctx.fillRect(padX - coatBleed * 0.65, padTop - coatBleed * 0.65, imgW + coatBleed * 1.3, imgH + coatBleed * 1.3);

    // Organic hake-brush bristle streaks along all 4 edges (deterministic procedural strokes)
    const strokeCount = 64;
    for (let i = 0; i < strokeCount; i++) {
      const t = i / (strokeCount - 1);
      const jitter = Math.sin(i * 12.9898) * 0.5 + 0.5;
      const ext = coatBleed * (0.45 + jitter * 0.85);
      const thick = Math.max(2, (imgW / strokeCount) * 1.35);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(21, 62, 102, 0.72)' : prussian;
      // Top & Bottom bristle tips
      ctx.fillRect(padX + t * (imgW - thick), padTop - ext, thick, ext);
      ctx.fillRect(padX + t * (imgW - thick), padTop + imgH, thick, ext * (0.6 + 0.4 * Math.cos(i * 7.3)));
      // Left & Right bristle tips
      const thickY = Math.max(2, (imgH / strokeCount) * 1.35);
      ctx.fillRect(padX - ext * (0.55 + 0.45 * Math.sin(i * 5.1)), padTop + t * (imgH - thickY), ext, thickY);
      ctx.fillRect(padX + imgW, padTop + t * (imgH - thickY), ext * (0.5 + 0.5 * jitter), thickY);
    }

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = 'rgba(243, 239, 228, 0.55)';
    ctx.lineWidth = Math.max(1, shortSide * 0.0014);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // Herbarium specimen archive label box
    const ink = isDarkPaper ? '#DCE8F5' : '#163A5F';
    const inkMuted = isDarkPaper ? 'rgba(220,232,245,0.60)' : 'rgba(22,58,95,0.62)';
    const rule = isDarkPaper ? 'rgba(220,232,245,0.22)' : 'rgba(22,58,95,0.24)';
    const labelTop = padTop + imgH + coatBleed * 1.15 + padBot * 0.12;
    ctx.strokeStyle = rule;
    ctx.lineWidth = Math.max(1, shortSide * 0.0012);
    ctx.beginPath();
    ctx.moveTo(padX, labelTop);
    ctx.lineTo(padX + imgW, labelTop);
    ctx.stroke();

    ctx.fillStyle = inkMuted;
    drawFittedText(
      ctx,
      'SPECIMEN ARCHIVE  //  FE³⁺ CYANOTYPE PROCESS (1842)',
      padX,
      labelTop - shortSide * 0.008,
      imgW * 0.72,
      '500',
      shortSide * 0.0115,
      MONO_STACK,
      'left',
      'bottom'
    );

    const barCy = labelTop + (outH - labelTop) * 0.48;
    renderBalancedBottomBar(
      ctx,
      frame,
      padX,
      padX + imgW,
      barCy,
      outH - labelTop,
      ink,
      inkMuted,
      inkMuted,
      rule,
      SERIF_STACK,
      logoMul
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // SIGNATURE 4: WABI-SABI KINTSUGI GOLD VEIN MATTE (侘寂金缮描金装池)
  // =========================================================================
  if (frame.styleId === 'kintsugi-wabi') {
    const padX = Math.round(shortSide * 0.115 * scaleMul);
    const padTop = Math.round(shortSide * 0.12 * scaleMul);
    const padBot = Math.round(shortSide * 0.19 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isDark = paper.isDark;
    ctx.fillStyle = isDark ? '#171614' : '#EDE8DD';
    ctx.fillRect(0, 0, outW, outH);

    // Subtle stoneware mineral speckle texture across the matte margin
    ctx.fillStyle = isDark ? 'rgba(255,248,232,0.03)' : 'rgba(62,54,42,0.045)';
    for (let i = 0; i < 220; i++) {
      const sx = ((Math.sin(i * 91.7) * 0.5 + 0.5) * outW) | 0;
      const sy = ((Math.cos(i * 47.3) * 0.5 + 0.5) * outH) | 0;
      const sr = 1 + (i % 2);
      ctx.fillRect(sx, sy, sr, sr);
    }

    // 24K Urushi Kintsugi lacquer gold veins meandering through top-left & bottom-right margins
    const drawKintsugiVein = (pts: Array<[number, number]>, baseW: number) => {
      ctx.save();
      const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[pts.length - 1][0], pts[pts.length - 1][1]);
      g.addColorStop(0, '#B6893E');
      g.addColorStop(0.5, '#F0D28A');
      g.addColorStop(1, '#C59648');
      ctx.strokeStyle = g;
      ctx.shadowColor = 'rgba(218, 174, 92, 0.35)';
      ctx.shadowBlur = baseW * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        const taper = 1 - Math.abs(i / (pts.length - 1) - 0.45) * 0.55;
        ctx.lineWidth = Math.max(1.1, baseW * taper);
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
        ctx.stroke();
      }
      ctx.restore();
    };

    const vw = Math.max(1.8, shortSide * 0.0028);
    drawKintsugiVein(
      [
        [0, padTop * 0.62],
        [padX * 0.34, padTop * 0.54],
        [padX * 0.62, padTop * 0.36],
        [padX * 0.92, padTop * 0.24],
        [padX * 1.32, 0],
      ],
      vw
    );
    drawKintsugiVein(
      [
        [padX * 0.62, padTop * 0.36],
        [padX * 0.78, padTop * 0.58],
        [padX * 0.94, padTop * 0.76],
      ],
      vw * 0.58
    );
    drawKintsugiVein(
      [
        [outW - padX * 1.45, outH],
        [outW - padX * 1.02, outH - padBot * 0.36],
        [outW - padX * 0.66, outH - padBot * 0.52],
        [outW - padX * 0.32, outH - padBot * 0.78],
        [outW, outH - padBot * 0.94],
      ],
      vw * 0.92
    );

    drawElevatedImage(
      ctx,
      gradedCanvas,
      padX,
      padTop,
      imgW,
      imgH,
      frame.shadowIntensity,
      true,
      'rgba(206, 166, 92, 0.45)'
    );
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    const inkMain = isDark ? '#EDE9E0' : '#24211D';
    const inkSub = isDark ? 'rgba(237,233,224,0.66)' : '#5E584F';
    const inkDim = isDark ? 'rgba(237,233,224,0.44)' : '#8C857A';
    renderBalancedBottomBar(
      ctx,
      frame,
      padX,
      padX + imgW,
      padTop + imgH + padBot * 0.52,
      padBot * 0.68,
      inkMain,
      inkSub,
      inkDim,
      'rgba(206, 166, 92, 0.32)',
      SERIF_STACK,
      logoMul
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // SIGNATURE 5: SONG DYNASTY SILK BROCADE SCROLL (宋锦宣纸立轴装池)
  // =========================================================================
  if (frame.styleId === 'song-brocade') {
    const sideSilk = Math.round(shortSide * 0.088 * scaleMul);
    const heavenTop = Math.round(shortSide * 0.165 * scaleMul); // 宣和装「天头」宽于「地脚」
    const earthBot = Math.round(shortSide * 0.145 * scaleMul);
    const geShui = Math.max(8, Math.round(shortSide * 0.018 * scaleMul)); // 内圈隔水绫边
    const outW = imgW + sideSilk * 2;
    const outH = imgH + heavenTop + earthBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isDark = paper.isDark;
    const scrollBg = isDark ? '#181715' : '#EFEAD9';
    const silkInlay = isDark ? '#24211C' : '#F8F5EC';
    const goldThread = isDark ? 'rgba(214, 176, 106, 0.52)' : 'rgba(166, 128, 66, 0.48)';

    ctx.fillStyle = scrollBg;
    ctx.fillRect(0, 0, outW, outH);

    // Subtle Xuan-paper horizontal fiber lines
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.018)' : 'rgba(110,92,62,0.035)';
    ctx.lineWidth = 1;
    const fStep = Math.max(7, Math.round(shortSide * 0.009));
    for (let y = 0; y < outH; y += fStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(outW, y);
      ctx.stroke();
    }

    // Inner Song-brocade silk mat ("隔水绫边")
    ctx.fillStyle = silkInlay;
    ctx.fillRect(sideSilk - geShui, heavenTop - geShui, imgW + geShui * 2, imgH + geShui * 2);
    ctx.strokeStyle = goldThread;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0016);
    ctx.strokeRect(sideSilk - geShui, heavenTop - geShui, imgW + geShui * 2, imgH + geShui * 2);

    ctx.drawImage(gradedCanvas, sideSilk, heavenTop, imgW, imgH);
    ctx.strokeStyle = goldThread;
    ctx.lineWidth = Math.max(1, shortSide * 0.0012);
    ctx.strokeRect(sideSilk, heavenTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, sideSilk, heavenTop, imgW, imgH);

    // Top Heaven-margin ("天头") understated classical inscription
    ctx.fillStyle = isDark ? 'rgba(236,230,216,0.72)' : '#5A5042';
    drawFittedText(
      ctx,
      frame.captionText || '浮 光 潜 影  ·  宣 和 珍 藏',
      outW / 2,
      (heavenTop - geShui) * 0.54,
      imgW * 0.82,
      '500',
      shortSide * 0.0175,
      SERIF_STACK,
      'center',
      'middle'
    );

    // Bottom Earth-margin ("地脚"): Cinnabar red seal ("朱砂闲章") on right + calligraphic specs on left
    const sealS = Math.round(Math.min(earthBot * 0.42, shortSide * 0.052));
    const sealX = sideSilk + imgW - sealS;
    const sealY = heavenTop + imgH + geShui + (earthBot - geShui - sealS) * 0.46;
    ctx.save();
    ctx.fillStyle = '#A8261E';
    ctx.beginPath();
    ctx.roundRect(sealX, sealY, sealS, sealS, Math.max(2, sealS * 0.08));
    ctx.fill();
    ctx.strokeStyle = '#F6EFE2';
    ctx.lineWidth = Math.max(1, sealS * 0.05);
    ctx.strokeRect(sealX + sealS * 0.11, sealY + sealS * 0.11, sealS * 0.78, sealS * 0.78);
    ctx.fillStyle = '#F6EFE2';
    ctx.font = `600 ${Math.round(sealS * 0.44)}px ${SERIF_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('潜影', sealX + sealS / 2, sealY + sealS / 2 + sealS * 0.02);
    ctx.restore();

    let rightStop = sealX - Math.max(14, shortSide * 0.024);
    const botMidY = sealY + sealS / 2;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(
        ctx,
        frame.brandLogo,
        rightStop,
        botMidY,
        sealS * 0.56 * logoMul,
        isDark ? '#ECE6D8' : '#2C261F',
        frame.logoColorMode,
        'right',
        imgW * 0.22
      );
      rightStop -= m.width + Math.max(14, shortSide * 0.024);
    }

    const leftMaxW = Math.max(60, rightStop - sideSilk);
    ctx.fillStyle = isDark ? '#ECE6D8' : '#2C261F';
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText].filter(Boolean).join('  ·  ') || 'Silver Halide Plate',
      sideSilk,
      botMidY - sealS * 0.20,
      leftMaxW,
      '600',
      shortSide * 0.017,
      SERIF_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = isDark ? 'rgba(236,230,216,0.56)' : '#786E5E';
    drawFittedText(
      ctx,
      [specsDot, frame.dateText, frame.photographer].filter(Boolean).join('  ·  '),
      sideSilk,
      botMidY + sealS * 0.24,
      leftMaxW,
      '420',
      shortSide * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, sideSilk, heavenTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // SIGNATURE 6: ARCHITECTURAL ORTHO-SURVEY BLUEPRINT (建筑测绘十字坐标框)
  // =========================================================================
  if (frame.styleId === 'architect-blueprint') {
    const padX = Math.round(shortSide * 0.075 * scaleMul);
    const padTop = Math.round(shortSide * 0.080 * scaleMul);
    const padBot = Math.round(shortSide * 0.165 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isBlueMode = frame.paperStock === 'obsidian-black' || frame.paperStock === 'darkroom-charcoal';
    const bg = isBlueMode ? '#0F2138' : paper.bg;
    const lineCol = isBlueMode ? 'rgba(218, 236, 255, 0.72)' : paper.inkPrimary;
    const subCol = isBlueMode ? 'rgba(218, 236, 255, 0.45)' : paper.inkMuted;
    const hairCol = isBlueMode ? 'rgba(218, 236, 255, 0.22)' : paper.rule;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, outW, outH);

    const outerM = Math.round(padX * 0.36);
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0015);
    ctx.strokeRect(outerM, outerM, outW - outerM * 2, outH - outerM * 2);

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = hairCol;
    ctx.lineWidth = Math.max(1, shortSide * 0.0011);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // 4 Corner Fiducial Crosshairs + Vernier Scale Ruler Ticks along top & left image borders
    const chLen = Math.round(shortSide * 0.018);
    const corners: Array<[number, number]> = [
      [padX, padTop],
      [padX + imgW, padTop],
      [padX, padTop + imgH],
      [padX + imgW, padTop + imgH],
    ];
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0014);
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx - chLen, cy);
      ctx.lineTo(cx + chLen, cy);
      ctx.moveTo(cx, cy - chLen);
      ctx.lineTo(cx, cy + chLen);
      ctx.stroke();
    }

    // Millimeter ruler ticks along top edge
    ctx.strokeStyle = subCol;
    ctx.lineWidth = Math.max(0.8, shortSide * 0.0009);
    const ticks = 40;
    for (let i = 1; i < ticks; i++) {
      const tx = padX + (i / ticks) * imgW;
      const th = i % 5 === 0 ? shortSide * 0.010 : shortSide * 0.005;
      ctx.beginPath();
      ctx.moveTo(tx, padTop - th - shortSide * 0.004);
      ctx.lineTo(tx, padTop - shortSide * 0.004);
      ctx.stroke();
    }

    ctx.fillStyle = subCol;
    drawFittedText(
      ctx,
      `ORTHOGRAPHIC SURVEY  //  DIM ${imgW}×${imgH} PX`,
      padX,
      outerM + (padTop - outerM) * 0.44,
      imgW * 0.70,
      '500',
      shortSide * 0.0118,
      MONO_STACK,
      'left',
      'middle'
    );

    // Architectural Engineering Title Block at bottom
    const tbY = padTop + imgH + Math.round(padBot * 0.16);
    const tbH = outH - outerM - tbY - Math.round(padBot * 0.08);
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0013);
    ctx.strokeRect(padX, tbY, imgW, tbH);

    const cols = [0, 0.34, 0.66, 0.86, 1.0];
    for (const c of cols.slice(1, -1)) {
      ctx.beginPath();
      ctx.moveTo(padX + imgW * c, tbY);
      ctx.lineTo(padX + imgW * c, tbY + tbH);
      ctx.stroke();
    }
    const cPad = Math.max(6, shortSide * 0.011);
    const putBox = (idx: number, k: string, v: string) => {
      const x = padX + imgW * cols[idx] + cPad;
      const mw = imgW * (cols[idx + 1] - cols[idx]) - cPad * 2;
      ctx.fillStyle = subCol;
      drawFittedText(ctx, k, x, tbY + tbH * 0.28, mw, '520', tbH * 0.16, MONO_STACK, 'left', 'middle');
      ctx.fillStyle = lineCol;
      drawFittedText(ctx, v || '—', x, tbY + tbH * 0.68, mw, '600', tbH * 0.22, primaryFont, 'left', 'middle');
    };
    putBox(0, 'INSTRUMENT / PLATE', frame.cameraText || frame.captionText || 'SURVEY CAMERA');
    putBox(1, 'OPTICAL ASSEMBLY', frame.lensText || specsDot || 'STANDARD');
    putBox(2, 'EXPOSURE', specsLine || frame.dateText || '1:1');

    const bCenter = padX + imgW * 0.93;
    if (frame.brandLogo !== 'none') {
      drawBrandEmblem(
        ctx,
        frame.brandLogo,
        bCenter,
        tbY + tbH * 0.52,
        Math.min(tbH * 0.36 * logoMul, imgW * 0.05),
        lineCol,
        frame.logoColorMode,
        'center',
        imgW * 0.11
      );
    } else {
      putBox(3, 'DATE', frame.dateText || '2026');
    }

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // FESTIVAL 1: LUNAR NEW YEAR GOLD-FLECKED CRIMSON SCROLL (岁朝泥金春帖 · 春节)
  // =========================================================================
  if (frame.styleId === 'festival-spring') {
    const padX = Math.round(shortSide * 0.092 * scaleMul);
    const padTop = Math.round(shortSide * 0.115 * scaleMul);
    const padBot = Math.round(shortSide * 0.175 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isCream = frame.paperStock === 'museum-cream' || frame.paperStock === 'pure-white';
    const bgRed = isCream ? '#F7F1E4' : '#78171A';
    const mudGold = isCream ? '#9A231E' : '#E5C37E';
    const subGold = isCream ? 'rgba(138, 42, 36, 0.72)' : 'rgba(229, 195, 126, 0.74)';

    ctx.fillStyle = bgRed;
    ctx.fillRect(0, 0, outW, outH);

    // Subtle hand-sprinkled gold leaf flecks ("洒金宣纸") in margins
    ctx.fillStyle = isCream ? 'rgba(198, 152, 72, 0.34)' : 'rgba(238, 204, 128, 0.24)';
    for (let i = 0; i < 110; i++) {
      const gx = ((Math.sin(i * 73.13) * 0.5 + 0.5) * outW) | 0;
      const gy = ((Math.cos(i * 39.71) * 0.5 + 0.5) * outH) | 0;
      if (gx > padX && gx < padX + imgW && gy > padTop && gy < padTop + imgH) continue;
      const gs = 1 + (i % 3);
      ctx.fillRect(gx, gy, gs, gs);
    }

    // Traditional Palace Octagonal Corner-Fretwork Border ("八角回纹锦框")
    const om = Math.round(padX * 0.42);
    const notch = Math.round(shortSide * 0.022);
    ctx.strokeStyle = mudGold;
    ctx.lineWidth = Math.max(1.4, shortSide * 0.0018);
    ctx.beginPath();
    ctx.moveTo(om + notch, om);
    ctx.lineTo(outW - om - notch, om);
    ctx.lineTo(outW - om, om + notch);
    ctx.lineTo(outW - om, outH - om - notch);
    ctx.lineTo(outW - om - notch, outH - om);
    ctx.lineTo(om + notch, outH - om);
    ctx.lineTo(om, outH - om - notch);
    ctx.lineTo(om, om + notch);
    ctx.closePath();
    ctx.stroke();

    // Top diamond "斗方春帖" medallion
    const dR = Math.round(shortSide * 0.025);
    const dCx = outW / 2;
    const dCy = om + (padTop - om) * 0.52;
    ctx.save();
    ctx.translate(dCx, dCy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = isCream ? '#9A231E' : '#E5C37E';
    ctx.fillRect(-dR, -dR, dR * 2, dR * 2);
    ctx.restore();
    ctx.fillStyle = isCream ? '#F7F1E4' : '#6D1316';
    ctx.font = `700 ${Math.round(dR * 1.15)}px ${SERIF_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('春', dCx, dCy + dR * 0.05);

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = mudGold;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0016);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // Bottom auspicious greeting + camera telemetry
    const greetY = padTop + imgH + (outH - om - (padTop + imgH)) * 0.34;
    ctx.fillStyle = mudGold;
    drawFittedText(
      ctx,
      frame.captionText || '岁 朝 清 供  ·  迎 春 纳 福',
      outW / 2,
      greetY,
      imgW * 0.86,
      '600',
      shortSide * 0.020,
      SERIF_STACK,
      'center',
      'middle'
    );

    const specY = padTop + imgH + (outH - om - (padTop + imgH)) * 0.72;
    ctx.fillStyle = subGold;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot, frame.dateText].filter(Boolean).join('  ·  '),
      outW / 2,
      specY,
      imgW * 0.88,
      '440',
      shortSide * 0.0135,
      MONO_STACK,
      'center',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // FESTIVAL 2: MID-AUTUMN LUNAR PHASE POETIC CARD (望舒月相诗笺 · 中秋)
  // =========================================================================
  if (frame.styleId === 'festival-midautumn') {
    const padX = Math.round(shortSide * 0.088 * scaleMul);
    const padTop = Math.round(shortSide * 0.125 * scaleMul);
    const padBot = Math.round(shortSide * 0.170 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isLight = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    const nightBg = isLight ? '#F5F1E6' : '#101826';
    const moonGold = isLight ? '#9E7432' : '#E5C787';
    const subInk = isLight ? 'rgba(64,56,42,0.68)' : 'rgba(229,199,135,0.68)';

    ctx.fillStyle = nightBg;
    ctx.fillRect(0, 0, outW, outH);

    // 7-Stage Lunar Phase Diagram across top sky margin (crescent -> quarter -> glowing full moon -> waning)
    const phases = [-0.72, -0.42, -0.15, 0.0, 0.15, 0.42, 0.72];
    const phaseCy = padTop * 0.50;
    const spanW = Math.min(imgW * 0.62, shortSide * 0.56);
    ctx.strokeStyle = isLight ? 'rgba(158,116,50,0.22)' : 'rgba(229,199,135,0.20)';
    ctx.lineWidth = Math.max(0.8, shortSide * 0.0009);
    ctx.beginPath();
    ctx.moveTo(outW / 2 - spanW * 0.62, phaseCy);
    ctx.lineTo(outW / 2 + spanW * 0.62, phaseCy);
    ctx.stroke();

    phases.forEach((ph, idx) => {
      const mx = outW / 2 + ((idx - 3) / 3) * (spanW / 2);
      const isFull = idx === 3;
      const mr = Math.round(shortSide * (isFull ? 0.019 : 0.0125));
      ctx.save();
      if (isFull) {
        ctx.shadowColor = 'rgba(235, 202, 130, 0.55)';
        ctx.shadowBlur = mr * 1.4;
      }
      ctx.fillStyle = moonGold;
      ctx.beginPath();
      ctx.arc(mx, phaseCy, mr, 0, Math.PI * 2);
      ctx.fill();

      if (!isFull) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = nightBg;
        ctx.beginPath();
        ctx.arc(mx + ph * mr * 1.45, phaseCy, mr * 0.94, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = moonGold;
        ctx.lineWidth = Math.max(0.9, shortSide * 0.001);
        ctx.beginPath();
        ctx.arc(mx, phaseCy, mr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = isLight ? 'rgba(158,116,50,0.42)' : 'rgba(229,199,135,0.42)';
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0014);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    const titleY = padTop + imgH + padBot * 0.36;
    ctx.fillStyle = moonGold;
    drawFittedText(
      ctx,
      frame.captionText || '月 满 清 辉  ·  望 舒 纪 事',
      outW / 2,
      titleY,
      imgW * 0.86,
      '560',
      shortSide * 0.0195,
      SERIF_STACK,
      'center',
      'middle'
    );

    ctx.fillStyle = subInk;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot, frame.dateText].filter(Boolean).join('  ·  '),
      outW / 2,
      padTop + imgH + padBot * 0.70,
      imgW * 0.88,
      '420',
      shortSide * 0.013,
      MONO_STACK,
      'center',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // FESTIVAL 3: DRAGON BOAT BAMBOO & FIVE-COLOR SILK THREADS (苍筤艾绿竹简 · 端午)
  // =========================================================================
  if (frame.styleId === 'festival-dragonboat') {
    const padX = Math.round(shortSide * 0.095 * scaleMul);
    const padTop = Math.round(shortSide * 0.095 * scaleMul);
    const padBot = Math.round(shortSide * 0.175 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isLight = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    const bambooBg = isLight ? '#EFF2EC' : '#1B2E25';
    const jadeInk = isLight ? '#213B2F' : '#DCE5DC';
    const mutedJade = isLight ? 'rgba(33,59,47,0.62)' : 'rgba(220,229,220,0.62)';

    ctx.fillStyle = bambooBg;
    ctx.fillRect(0, 0, outW, outH);

    // Traditional Five-Color Longevity Silk Threads ("五彩长命缕": 青·赤·黄·白·玄) running cleanly along top bar
    const threadColors = ['#3B7A75', '#B63B34', '#D4A84E', '#EAE6DC', '#2B3033'];
    const threadStartY = Math.round(padTop * 0.44);
    const threadGap = Math.max(2.2, shortSide * 0.0032);
    threadColors.forEach((col, i) => {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = Math.max(1, shortSide * 0.0013);
      ctx.beginPath();
      ctx.moveTo(padX, threadStartY + i * threadGap);
      ctx.lineTo(padX + imgW, threadStartY + i * threadGap);
      ctx.stroke();
    });
    ctx.globalAlpha = 1.0;

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = isLight ? 'rgba(33,59,47,0.26)' : 'rgba(212,168,78,0.38)';
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0014);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // Cinnabar "端阳" oval-cornered seal + balanced typography
    const sealH = Math.round(Math.min(padBot * 0.44, shortSide * 0.052));
    const sealW = Math.round(sealH * 0.72);
    const sealX = padX + imgW - sealW;
    const sealY = padTop + imgH + (padBot - sealH) * 0.48;
    ctx.fillStyle = '#A83228';
    ctx.beginPath();
    ctx.roundRect(sealX, sealY, sealW, sealH, sealW * 0.18);
    ctx.fill();
    ctx.fillStyle = '#F6F1E6';
    ctx.font = `600 ${Math.round(sealW * 0.52)}px ${SERIF_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('端', sealX + sealW / 2, sealY + sealH * 0.33);
    ctx.fillText('阳', sealX + sealW / 2, sealY + sealH * 0.70);

    const leftMaxW = Math.max(60, sealX - padX - shortSide * 0.03);
    const midY = sealY + sealH / 2;
    ctx.fillStyle = jadeInk;
    drawFittedText(
      ctx,
      frame.captionText || '仲 夏 端 阳  ·  竹 影 清 风',
      padX,
      midY - sealH * 0.20,
      leftMaxW,
      '600',
      shortSide * 0.0185,
      SERIF_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = mutedJade;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot, frame.dateText].filter(Boolean).join('  ·  '),
      padX,
      midY + sealH * 0.24,
      leftMaxW,
      '420',
      shortSide * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // FESTIVAL 4: NATIONAL DAY GILDED CRIMSON MONOGRAPH (山河丹青礼卷 · 国庆)
  // =========================================================================
  if (frame.styleId === 'festival-national') {
    const padX = Math.round(shortSide * 0.090 * scaleMul);
    const padTop = Math.round(shortSide * 0.105 * scaleMul);
    const padBot = Math.round(shortSide * 0.175 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isLight = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    const bg = isLight ? '#F8F4EC' : '#841619';
    const gold = isLight ? '#9E1E22' : '#ECCB82';
    const goldSub = isLight ? 'rgba(130, 32, 34, 0.72)' : 'rgba(236, 203, 130, 0.78)';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, outW, outH);

    // Double gilded ceremonial border with corner cloud-fret squares ("云雷回纹角花")
    const mOut = Math.round(padX * 0.40);
    const cBox = Math.round(shortSide * 0.016);
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(1.5, shortSide * 0.0020);
    ctx.strokeRect(mOut, mOut, outW - mOut * 2, outH - mOut * 2);
    ctx.lineWidth = Math.max(0.9, shortSide * 0.0010);
    ctx.strokeRect(mOut + cBox * 0.45, mOut + cBox * 0.45, outW - (mOut + cBox * 0.45) * 2, outH - (mOut + cBox * 0.45) * 2);

    for (const [cx, cy] of [
      [mOut, mOut],
      [outW - mOut - cBox, mOut],
      [mOut, outH - mOut - cBox],
      [outW - mOut - cBox, outH - mOut - cBox],
    ]) {
      ctx.strokeRect(cx, cy, cBox, cBox);
    }

    // Subtle 5-star geometric emblem above image
    const drawFiveStar = (sx: number, sy: number, rOuter: number) => {
      const rInner = rOuter * 0.382;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? rOuter : rInner;
        const px = sx + Math.cos(ang) * r;
        const py = sy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const starY = mOut + (padTop - mOut) * 0.54;
    const starR = Math.max(4, shortSide * 0.0085);
    ctx.fillStyle = gold;
    drawFiveStar(outW / 2, starY, starR * 1.25);
    drawFiveStar(outW / 2 - starR * 3.2, starY, starR * 0.78);
    drawFiveStar(outW / 2 + starR * 3.2, starY, starR * 0.78);

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0016);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    const botSpan = outH - mOut - (padTop + imgH);
    ctx.fillStyle = gold;
    drawFittedText(
      ctx,
      frame.captionText || '锦 绣 山 河  ·  盛 世 华 章',
      outW / 2,
      padTop + imgH + botSpan * 0.36,
      imgW * 0.86,
      '600',
      shortSide * 0.0205,
      SERIF_STACK,
      'center',
      'middle'
    );
    ctx.fillStyle = goldSub;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot, frame.dateText || '10.01'].filter(Boolean).join('  ·  '),
      outW / 2,
      padTop + imgH + botSpan * 0.72,
      imgW * 0.88,
      '440',
      shortSide * 0.0132,
      MONO_STACK,
      'center',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // FESTIVAL 5: WINTER NOEL PINE & WAX SEAL CARD (冬夜松金礼笺 · 圣诞)
  // =========================================================================
  if (frame.styleId === 'festival-christmas') {
    const padX = Math.round(shortSide * 0.092 * scaleMul);
    const padTop = Math.round(shortSide * 0.110 * scaleMul);
    const padBot = Math.round(shortSide * 0.185 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const isLight = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    const pineBg = isLight ? '#F6F2EA' : '#13261F';
    const champagne = isLight ? '#8E6B32' : '#E2C383';
    const subChamp = isLight ? 'rgba(62,74,66,0.68)' : 'rgba(226,195,131,0.70)';

    ctx.fillStyle = pineBg;
    ctx.fillRect(0, 0, outW, outH);

    // Subtle winter snow dust in margins + golden outer hairline frame
    ctx.fillStyle = isLight ? 'rgba(142,107,50,0.16)' : 'rgba(255,250,240,0.16)';
    for (let i = 0; i < 80; i++) {
      const sx = ((Math.sin(i * 61.7) * 0.5 + 0.5) * outW) | 0;
      const sy = ((Math.cos(i * 29.3) * 0.5 + 0.5) * outH) | 0;
      if (sx > padX && sx < padX + imgW && sy > padTop && sy < padTop + imgH) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 1 + (i % 2) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    const mOut = Math.round(padX * 0.42);
    ctx.strokeStyle = isLight ? 'rgba(142,107,50,0.38)' : 'rgba(226,195,131,0.36)';
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0014);
    ctx.strokeRect(mOut, mOut, outW - mOut * 2, outH - mOut * 2);

    // Geometric 8-pointed Star of Bethlehem ornament at top center
    const starCx = outW / 2;
    const starCy = mOut + (padTop - mOut) * 0.52;
    const sLong = Math.round(shortSide * 0.020);
    ctx.save();
    ctx.translate(starCx, starCy);
    ctx.fillStyle = champagne;
    for (let k = 0; k < 4; k++) {
      const r = k % 2 === 0 ? sLong : sLong * 0.52;
      const w = sLong * 0.16;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(w, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(Math.PI / 4);
    }
    ctx.restore();

    ctx.drawImage(gradedCanvas, padX, padTop, imgW, imgH);
    ctx.strokeStyle = champagne;
    ctx.lineWidth = Math.max(1.1, shortSide * 0.0014);
    ctx.strokeRect(padX, padTop, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padX, padTop, imgW, imgH);

    // Burgundy Wax Seal medallion + holiday serif caption
    const botTop = padTop + imgH;
    const botAvail = outH - mOut - botTop;
    const waxR = Math.round(Math.min(botAvail * 0.22, shortSide * 0.026));
    const waxX = padX + imgW - waxR * 1.1;
    const waxY = botTop + botAvail * 0.50;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.32)';
    ctx.shadowBlur = waxR * 0.45;
    ctx.fillStyle = '#7C1D24';
    ctx.beginPath();
    ctx.arc(waxX, waxY, waxR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#DFBC7C';
    ctx.lineWidth = Math.max(1, waxR * 0.08);
    ctx.beginPath();
    ctx.arc(waxX, waxY, waxR * 0.74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#F2DEC0';
    ctx.font = `italic 600 ${Math.round(waxR * 0.68)}px ${SERIF_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', waxX, waxY + waxR * 0.04);
    ctx.restore();

    const textMaxW = Math.max(80, waxX - waxR - padX - shortSide * 0.03);
    ctx.fillStyle = champagne;
    drawFittedText(
      ctx,
      frame.captionText || 'WINTER NOEL  ·  SILENT NIGHT',
      padX,
      waxY - waxR * 0.42,
      textMaxW,
      '600',
      shortSide * 0.019,
      SERIF_STACK,
      'left',
      'middle'
    );
    ctx.fillStyle = subChamp;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot, frame.dateText || 'DEC 25'].filter(Boolean).join('  ·  '),
      padX,
      waxY + waxR * 0.46,
      textMaxW,
      '420',
      shortSide * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW LITERARY 1: KINFOLK / CEREAL LINEN EDITORIAL PAGE (慢生活亚麻志页)
  // =========================================================================
  if (frame.styleId === 'kinfolk-linen') {
    const padX = Math.round(shortSide * 0.13 * scaleMul);
    const padTop = Math.round(shortSide * 0.14 * scaleMul);
    const padBot = Math.round(shortSide * 0.21 * scaleMul);
    let outW = imgW + padX * 2;
    let outH = imgH + padTop + padBot;

    if (frame.aspectRatio !== 'original') {
      const r = parseAspectRatio(frame.aspectRatio, outW, outH);
      if (outW / outH < r) outW = Math.round(outH * r);
      else outH = Math.round(outW / r);
    }

    const drawX = Math.round((outW - imgW) / 2);
    const drawY = Math.round(padTop + (outH - padTop - padBot - imgH) * 0.42);

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const bgLinen = paper.isDark ? paper.bg : '#F3EFE6';
    ctx.fillStyle = bgLinen;
    ctx.fillRect(0, 0, outW, outH);

    // Subtle woven linen horizontal & vertical paper grain
    ctx.strokeStyle = paper.isDark ? 'rgba(255,255,255,0.018)' : 'rgba(60,50,35,0.025)';
    ctx.lineWidth = 1;
    const step = Math.max(6, Math.round(shortSide * 0.008));
    for (let y = 0; y < outH; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(outW, y);
      ctx.stroke();
    }

    // Running magazine header rule above photo
    const headY = Math.round(drawY * 0.52);
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = Math.max(1, shortSide * 0.0011);
    ctx.beginPath();
    ctx.moveTo(drawX, headY + shortSide * 0.014);
    ctx.lineTo(drawX + imgW, headY + shortSide * 0.014);
    ctx.stroke();

    ctx.fillStyle = paper.inkMuted;
    drawFittedText(ctx, 'MONOGRAPH  //  ISSUE IV', drawX, headY, imgW * 0.55, '500', shortSide * 0.013, MONO_STACK, 'left');
    drawFittedText(ctx, frame.dateText || 'ARCHIVE EDITION', drawX + imgW, headY, imgW * 0.40, '400', shortSide * 0.013, MONO_STACK, 'right');

    drawElevatedImage(ctx, gradedCanvas, drawX, drawY, imgW, imgH, frame.shadowIntensity * 0.25, frame.innerHairline, paper.rule);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, drawX, drawY, imgW, imgH);

    const footTop = drawY + imgH;
    const footH = outH - footTop;
    const titleY = footTop + footH * 0.36;

    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      frame.captionText || frame.cameraText || 'Stillness & Light',
      outW / 2,
      titleY,
      imgW * 0.88,
      'italic 400',
      shortSide * 0.024,
      SERIF_STACK,
      'center',
      'middle'
    );

    const colophon = [frame.cameraText, frame.lensText, specsDot, frame.photographer ? `by ${frame.photographer}` : '']
      .filter(Boolean)
      .join('   ·   ');
    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      colophon,
      outW / 2,
      footTop + footH * 0.58,
      imgW * 0.90,
      '400',
      shortSide * 0.0135,
      MONO_STACK,
      'center',
      'middle'
    );

    if (frame.brandLogo !== 'none') {
      drawBrandEmblem(ctx, frame.brandLogo, outW / 2, footTop + footH * 0.80, shortSide * 0.026 * logoMul, paper.inkSecondary, 'monochrome', 'center', imgW * 0.42);
    }
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, drawX, drawY, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW LITERARY 2: LITERARY POSTCARD / HAIKU CARD (留白诗笺明信片)
  // =========================================================================
  if (frame.styleId === 'haiku-card') {
    const pad = Math.round(shortSide * 0.095 * scaleMul);
    const botSpace = Math.round(shortSide * 0.25 * scaleMul);
    const outW = imgW + pad * 2;
    const outH = imgH + pad + botSpace;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.isDark ? paper.bg : '#F8F5EE';
    ctx.fillRect(0, 0, outW, outH);

    drawElevatedImage(ctx, gradedCanvas, pad, pad, imgW, imgH, frame.shadowIntensity * 0.30, frame.innerHairline, paper.rule);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, pad, pad, imgW, imgH);

    const footTop = pad + imgH;
    const postBoxW = Math.round(shortSide * 0.088);
    const postBoxH = Math.round(shortSide * 0.108);
    const postX = outW - pad - postBoxW;
    const postY = footTop + (botSpace - postBoxH) * 0.46;

    // Vintage perforated postal stamp frame + postmark cancel waves
    ctx.save();
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = Math.max(1, shortSide * 0.0014);
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(postX, postY, postBoxW, postBoxH);
    ctx.setLineDash([]);

    ctx.fillStyle = paper.inkMuted;
    drawFittedText(ctx, frame.focalText || '35MM', postX + postBoxW / 2, postY + postBoxH * 0.40, postBoxW * 0.84, '580', shortSide * 0.014, MONO_STACK, 'center', 'middle');
    if (frame.brandLogo !== 'none') {
      drawBrandEmblem(ctx, frame.brandLogo, postX + postBoxW / 2, postY + postBoxH * 0.74, postBoxH * 0.22 * logoMul, paper.inkSecondary, 'monochrome', 'center', postBoxW * 0.82);
    }

    // Wavy postal cancellation lines to the left of stamp box
    const waveRight = postX - shortSide * 0.014;
    const waveLeft = waveRight - shortSide * 0.09;
    ctx.strokeStyle = paper.rule;
    for (let wi = -1; wi <= 1; wi++) {
      const wy = postY + postBoxH * 0.5 + wi * shortSide * 0.014;
      ctx.beginPath();
      ctx.moveTo(waveLeft, wy);
      ctx.bezierCurveTo(waveLeft + shortSide * 0.03, wy - 4, waveLeft + shortSide * 0.06, wy + 4, waveRight, wy);
      ctx.stroke();
    }
    ctx.restore();

    // Literary epigraph & camera note on the left
    const textMaxW = Math.max(80, waveLeft - pad - shortSide * 0.03);
    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      `「 ${frame.captionText || frame.cameraText || '光影手札 · 瞬息留驻'} 」`,
      pad,
      footTop + botSpace * 0.40,
      textMaxW,
      '400',
      shortSide * 0.022,
      SERIF_STACK,
      'left',
      'middle'
    );

    ctx.fillStyle = paper.inkSecondary;
    const subNote = [frame.cameraText, frame.lensText, specsDot, frame.dateText, frame.photographer]
      .filter(Boolean)
      .join('  ·  ');
    drawFittedText(
      ctx,
      subNote,
      pad,
      footTop + botSpace * 0.68,
      textMaxW,
      '400',
      shortSide * 0.014,
      MONO_STACK,
      'left',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW CREATIVE 3: ECM / BLUE NOTE VINYL RECORD SLEEVE (黑胶唱片封套)
  // =========================================================================
  if (frame.styleId === 'vinyl-ecm') {
    const sleeveSize = Math.round(Math.max(imgW, imgH) * (1.16 + (scaleMul - 1) * 0.25));
    const outW = sleeveSize;
    const outH = sleeveSize;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const bgCol = paper.isDark ? '#121316' : '#F2F0EA';
    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, outW, outH);

    // Subtle vinyl ring impression texture
    ctx.save();
    ctx.strokeStyle = paper.isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.028)';
    ctx.lineWidth = Math.max(1, sleeveSize * 0.0015);
    ctx.beginPath();
    ctx.arc(outW / 2, outH / 2, sleeveSize * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const pad = Math.round(sleeveSize * 0.085);
    const headerH = Math.round(sleeveSize * 0.13);
    const footerH = Math.round(sleeveSize * 0.12);
    const boxW = outW - pad * 2;
    const boxH = outH - pad - headerH - footerH;

    // Top ECM-style modernist header
    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      (frame.cameraText || 'OPTICAL SOUND & VISION').toUpperCase(),
      pad,
      pad + headerH * 0.24,
      boxW * 0.68,
      '700',
      sleeveSize * 0.024,
      primaryFont,
      'left',
      'middle'
    );
    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      'STEREO // 33⅓ RPM ARCHIVE',
      outW - pad,
      pad + headerH * 0.24,
      boxW * 0.28,
      '500',
      sleeveSize * 0.012,
      MONO_STACK,
      'right',
      'middle'
    );

    ctx.fillStyle = paper.inkSecondary;
    drawFittedText(
      ctx,
      [frame.lensText, frame.captionText].filter(Boolean).join('  —  '),
      pad,
      pad + headerH * 0.62,
      boxW * 0.85,
      'italic 400',
      sleeveSize * 0.016,
      SERIF_STACK,
      'left',
      'middle'
    );

    const imgY = pad + headerH;
    drawCoverImage(ctx, gradedCanvas, pad, imgY, boxW, boxH, 1.0, 0.5, 0.5);
    if (frame.innerHairline) {
      ctx.strokeStyle = paper.rule;
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, imgY, boxW, boxH);
    }

    const footCy = imgY + boxH + footerH * 0.52;
    let rightLimit = outW - pad;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, outW - pad, footCy, sleeveSize * 0.028 * logoMul, paper.inkPrimary, frame.logoColorMode, 'right', boxW * 0.24);
      rightLimit -= m.width + Math.max(14, sleeveSize * 0.026);
    }
    if (frame.showPalette && palette.length > 0) {
      const pw = drawPaletteSwatches(ctx, palette, rightLimit, footCy, Math.round(sleeveSize * 0.017), 4, paper.rule, 'right');
      rightLimit -= pw + Math.max(14, sleeveSize * 0.026);
    }

    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      [specsDot, frame.dateText, frame.photographer].filter(Boolean).join('   ·   '),
      pad,
      footCy,
      Math.max(80, rightLimit - pad),
      '400',
      sleeveSize * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, imgY, boxW, boxH);
    return;
  }

  // =========================================================================
  // NEW CREATIVE 4: MUSEUM EXHIBITION TICKET STUB (美术馆撕线纪念票根)
  // =========================================================================
  if (frame.styleId === 'gallery-ticket') {
    const pad = Math.round(shortSide * 0.068 * scaleMul);
    const stubH = Math.round(shortSide * 0.22 * scaleMul);
    const outW = imgW + pad * 2;
    const outH = imgH + pad * 2 + stubH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    const ticketBg = paper.isDark ? '#18191C' : '#F6F3EB';
    ctx.fillStyle = ticketBg;
    ctx.fillRect(0, 0, outW, outH);

    drawElevatedImage(ctx, gradedCanvas, pad, pad, imgW, imgH, frame.shadowIntensity * 0.25, frame.innerHairline, paper.rule);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, pad, pad, imgW, imgH);

    // Die-cut perforation tear line + semicircular edge notches
    const tearY = pad * 2 + imgH;
    const notchR = Math.max(10, Math.round(shortSide * 0.022));
    ctx.fillStyle = paper.isDark ? '#09090A' : '#DCD8CE';
    ctx.beginPath();
    ctx.arc(0, tearY, notchR, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(outW, tearY, notchR, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = Math.max(1.2, shortSide * 0.0018);
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(notchR + 6, tearY);
    ctx.lineTo(outW - notchR - 6, tearY);
    ctx.stroke();
    ctx.restore();

    // Stub barcode on far right
    const barRight = outW - pad;
    const barcodeW = Math.round(shortSide * 0.095);
    const barcodeH = Math.round(stubH * 0.56);
    const barcodeTop = tearY + (stubH - barcodeH) / 2;
    const barPattern = [2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 2, 1, 2, 1, 3];
    const unitB = barcodeW / 42;
    let bx = barRight - barcodeW;
    ctx.fillStyle = paper.inkPrimary;
    barPattern.forEach((bw, idx) => {
      if (idx % 2 === 0) {
        ctx.fillRect(bx, barcodeTop, Math.max(1, bw * unitB), barcodeH);
      }
      bx += (bw + 0.6) * unitB;
    });

    let rightStopX = barRight - barcodeW - shortSide * 0.035;
    const stubCy = tearY + stubH * 0.50;

    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, rightStopX, stubCy, stubH * 0.26 * logoMul, paper.inkPrimary, frame.logoColorMode, 'right', imgW * 0.22);
      rightStopX -= m.width + Math.max(14, shortSide * 0.032);
    }

    const stubMaxW = Math.max(80, rightStopX - pad);
    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      `EXHIBITION ADMISSION  //  NO. 00428  //  ${frame.dateText || '2026'}`,
      pad,
      tearY + stubH * 0.26,
      stubMaxW,
      '600',
      stubH * 0.11,
      MONO_STACK,
      'left',
      'middle'
    );

    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText].filter(Boolean).join('  —  ') || 'GALLERY VISUAL ARCHIVE',
      pad,
      tearY + stubH * 0.52,
      stubMaxW,
      '700',
      stubH * 0.165,
      primaryFont,
      'left',
      'middle'
    );

    ctx.fillStyle = paper.inkSecondary;
    drawFittedText(
      ctx,
      [specsDot, frame.photographer ? `Curated by ${frame.photographer}` : frame.captionText].filter(Boolean).join('   ·   '),
      pad,
      tearY + stubH * 0.77,
      stubMaxW,
      '400',
      stubH * 0.125,
      MONO_STACK,
      'left',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW HIGH-END 5: PLATINUM / PALLADIUM HAND-COATED PRINT (铂金手涂显影相纸)
  // =========================================================================
  if (frame.styleId === 'platinum-print') {
    const pad = Math.round(shortSide * 0.135 * scaleMul);
    const botPad = Math.round(shortSide * 0.185 * scaleMul);
    const outW = imgW + pad * 2;
    const outH = imgH + pad + botPad;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.isDark ? '#151413' : '#F1ECE1';
    ctx.fillRect(0, 0, outW, outH);

    // Blind-embossed copperplate deboss mark surrounding print
    const plateOut = Math.round(shortSide * 0.038);
    ctx.strokeStyle = paper.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(60,52,42,0.16)';
    ctx.lineWidth = Math.max(1, shortSide * 0.0014);
    ctx.strokeRect(pad - plateOut, pad - plateOut, imgW + plateOut * 2, imgH + plateOut * 2);

    // Organic hand-coated sensitizer brush strokes extending slightly above/below image edge
    const strokeCol = paper.isDark ? '#080808' : '#231F1C';
    ctx.fillStyle = strokeCol;
    const stripCount = 28;
    const stripW = imgW / stripCount;
    for (let i = 0; i < stripCount; i++) {
      const waveTop = Math.abs(Math.sin(i * 1.7 + 0.4)) * shortSide * 0.012 + shortSide * 0.004;
      const waveBot = Math.abs(Math.cos(i * 2.1 + 1.1)) * shortSide * 0.012 + shortSide * 0.004;
      ctx.fillRect(pad + i * stripW - 0.5, pad - waveTop, stripW + 1.2, waveTop + 2);
      ctx.fillRect(pad + i * stripW - 0.5, pad + imgH - 2, stripW + 1.2, waveBot + 2);
    }

    ctx.drawImage(gradedCanvas, pad, pad, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, pad, pad, imgW, imgH);

    // Collector pencil inscription just below plate mark
    const signY = pad + imgH + plateOut + (botPad - plateOut) * 0.44;
    const pencil = paper.isDark ? 'rgba(232,226,214,0.72)' : '#575148';
    ctx.fillStyle = pencil;

    drawFittedText(ctx, 'Pt/Pd  ·  Ed. 1/10', pad, signY, imgW * 0.24, 'italic 400', shortSide * 0.0155, SERIF_STACK, 'left', 'middle');
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsDot].filter(Boolean).join('  —  '),
      outW / 2,
      signY,
      imgW * 0.48,
      'italic 400',
      shortSide * 0.0155,
      SERIF_STACK,
      'center',
      'middle'
    );
    drawFittedText(
      ctx,
      frame.photographer || frame.dateText || 'Archival Atelier',
      outW - pad,
      signY,
      imgW * 0.24,
      'italic 400',
      shortSide * 0.0155,
      SERIF_STACK,
      'right',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW HIGH-END 6: FLOATING GALLERY SHADOW-BOX (立体悬浮装裱画匣)
  // =========================================================================
  if (frame.styleId === 'floating-shadowbox') {
    const moulding = Math.max(10, Math.round(shortSide * 0.022 * scaleMul));
    const matPad = Math.round(shortSide * 0.105 * scaleMul);
    const botExtra = Math.round(shortSide * 0.065 * scaleMul);
    const outW = imgW + (moulding + matPad) * 2;
    const outH = imgH + (moulding + matPad) * 2 + botExtra;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    // Outer architectural wood/anodized moulding bezel
    const bezelCol = paper.isDark ? '#0B0B0C' : '#262320';
    ctx.fillStyle = bezelCol;
    ctx.fillRect(0, 0, outW, outH);

    // Recessed shadow-box backing mat
    ctx.fillStyle = paper.bg;
    ctx.fillRect(moulding, moulding, outW - moulding * 2, outH - moulding * 2);

    // Inner shadow cast by outer moulding frame
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = Math.max(2, moulding * 0.22);
    ctx.strokeRect(moulding, moulding, outW - moulding * 2, outH - moulding * 2);

    // 45-degree mitered corner join lines on bezel
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (const [x0, y0, x1, y1] of [
      [0, 0, moulding, moulding],
      [outW, 0, outW - moulding, moulding],
      [0, outH, moulding, outH - moulding],
      [outW, outH, outW - moulding, outH - moulding],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    const drawX = moulding + matPad;
    const drawY = moulding + matPad;
    drawElevatedImage(
      ctx,
      gradedCanvas,
      drawX,
      drawY,
      imgW,
      imgH,
      Math.max(55, frame.shadowIntensity),
      false,
      paper.rule
    );
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, drawX, drawY, imgW, imgH);

    // Miniature brushed-brass / silver museum plaque centered underneath floating print
    const plaqueW = Math.min(imgW * 0.72, Math.max(shortSide * 0.42, 260));
    const plaqueH = Math.round(shortSide * 0.056);
    const plaqueX = (outW - plaqueW) / 2;
    const plaqueY = drawY + imgH + (outH - moulding - (drawY + imgH) - plaqueH) * 0.56;

    ctx.fillStyle = paper.isDark ? '#242320' : '#EAE5DA';
    ctx.fillRect(plaqueX, plaqueY, plaqueW, plaqueH);
    ctx.strokeStyle = paper.isDark ? 'rgba(201,150,76,0.45)' : 'rgba(120,100,70,0.35)';
    ctx.lineWidth = Math.max(1, shortSide * 0.0012);
    ctx.strokeRect(plaqueX, plaqueY, plaqueW, plaqueH);

    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText].filter(Boolean).join('  ·  ') || 'EXHIBITION PLATE',
      outW / 2,
      plaqueY + plaqueH * 0.38,
      plaqueW * 0.90,
      '600',
      plaqueH * 0.28,
      primaryFont,
      'center',
      'middle'
    );
    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      [specsDot, frame.photographer].filter(Boolean).join('   ·   '),
      outW / 2,
      plaqueY + plaqueH * 0.72,
      plaqueW * 0.90,
      '400',
      plaqueH * 0.22,
      MONO_STACK,
      'center',
      'middle'
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, drawX, drawY, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW AVANT-GARDE 7: EDITORIAL HALF-BLEED SPREAD (先锋画报半出血跨页)
  // =========================================================================
  if (frame.styleId === 'magazine-bleed') {
    const rightMargin = Math.round(shortSide * 0.22 * scaleMul);
    const botMargin = Math.round(shortSide * 0.15 * scaleMul);
    const outW = imgW + rightMargin;
    const outH = imgH + botMargin;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    // Photo bleeds flush to top-left (0, 0)
    ctx.drawImage(gradedCanvas, 0, 0, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, 0, 0, imgW, imgH);

    // Large architectural ghosted focal-length / index numerals in top-right margin
    const focalDigits = (frame.focalText.match(/\d+/) || ['01'])[0];
    ctx.save();
    ctx.fillStyle = paper.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.065)';
    ctx.font = `800 ${Math.round(rightMargin * 0.62)}px ${MONO_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(focalDigits, imgW + rightMargin * 0.5, shortSide * 0.04);
    ctx.restore();

    // Vertical metadata notes in right margin
    const rx = imgW + rightMargin * 0.5;
    if (frame.showPalette && palette.length > 0) {
      palette.slice(0, 5).forEach((sw, i) => {
        const s = Math.round(rightMargin * 0.14);
        ctx.fillStyle = sw.hex;
        ctx.fillRect(rx - s / 2, imgH - (5 - i) * (s + 6) - shortSide * 0.02, s, s);
      });
    }

    // Bottom editorial bar across full width
    const padX = Math.round(shortSide * 0.042);
    renderBalancedBottomBar(
      ctx,
      frame,
      padX,
      outW - padX,
      imgH + botMargin * 0.52,
      botMargin * 0.85,
      paper.inkPrimary,
      paper.inkSecondary,
      paper.inkMuted,
      paper.rule,
      primaryFont,
      logoMul
    );

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, 0, 0, imgW, imgH);
    return;
  }

  // =========================================================================
  // NEW CINEMA 8: 3-FRAME STORYBOARD TRIPTYCH (三联蒙太奇叙事长卷)
  // =========================================================================
  if (frame.styleId === 'triptych-cinema') {
    const pad = Math.round(shortSide * 0.072 * scaleMul);
    const gap = Math.round(shortSide * 0.022 * scaleMul);
    const romanH = Math.round(shortSide * 0.042);
    const footerH = Math.round(shortSide * 0.125 * scaleMul);

    const cellH = Math.round(shortSide * 0.86);
    const cellW = Math.round(cellH * 0.72);
    const outW = pad * 2 + cellW * 3 + gap * 2;
    const outH = pad + cellH + romanH + footerH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    const pool = (extra?.contactSources ?? []).filter((c) => !c.isHero);
    const romans = ['I', 'II', 'III'];

    for (let i = 0; i < 3; i++) {
      const cx = pad + i * (cellW + gap);
      const cy = pad;

      if (i === 1) {
        // Center panel: Hero graded frame
        drawCoverImage(ctx, gradedCanvas, cx, cy, cellW, cellH, 1.0, 0.5, 0.5);
      } else if (i === 0 && pool[0]) {
        drawCoverImage(ctx, pool[0].source, cx, cy, cellW, cellH, 1.0, 0.5, 0.5);
      } else if (i === 2 && pool[1]) {
        drawCoverImage(ctx, pool[1].source, cx, cy, cellW, cellH, 1.0, 0.5, 0.5);
      } else if (i === 0) {
        drawCoverImage(ctx, gradedCanvas, cx, cy, cellW, cellH, 1.95, 0.26, 0.45);
      } else {
        drawCoverImage(ctx, gradedCanvas, cx, cy, cellW, cellH, 2.15, 0.74, 0.56);
      }

      if (frame.innerHairline) {
        ctx.strokeStyle = paper.rule;
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, cy, cellW, cellH);
      }

      ctx.fillStyle = paper.inkMuted;
      drawFittedText(ctx, romans[i], cx + cellW / 2, cy + cellH + romanH * 0.62, cellW, '400', shortSide * 0.014, SERIF_STACK, 'center', 'middle');
    }

    renderBalancedBottomBar(
      ctx,
      frame,
      pad,
      outW - pad,
      pad + cellH + romanH + footerH * 0.48,
      footerH * 0.86,
      paper.inkPrimary,
      paper.inkSecondary,
      paper.inkMuted,
      paper.rule,
      primaryFont,
      logoMul
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, cellW * 3 + gap * 2, cellH);
    return;
  }

  // =========================================================================
  // HORIZONTAL DIPTYCH (双联并置叙事画框 — 防碰撞排版)
  // =========================================================================
  if (frame.styleId === 'diptych-side') {
    const pad = Math.round(shortSide * 0.075 * scaleMul);
    const gutter = Math.round(shortSide * 0.032 * scaleMul);
    const footerH = Math.round(shortSide * 0.14 * scaleMul);

    const cellH = imgH;
    const cellW = Math.round(imgH * 0.82);
    const outW = pad * 2 + cellW * 2 + gutter;
    const outH = pad + cellH + footerH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    drawCoverImage(ctx, gradedCanvas, pad, pad, cellW, cellH, 1.0, 0.45, 0.5);
    const rightX = pad + cellW + gutter;
    if (extra?.partnerSource) {
      drawCoverImage(ctx, extra.partnerSource, rightX, pad, cellW, cellH, 1.0, 0.5, 0.5);
    } else {
      drawCoverImage(ctx, gradedCanvas, rightX, pad, cellW, cellH, 2.05, 0.66, 0.48);
    }

    if (frame.innerHairline) {
      ctx.strokeStyle = paper.rule;
      ctx.lineWidth = Math.max(1, shortSide * 0.0012);
      ctx.strokeRect(pad, pad, cellW, cellH);
      ctx.strokeRect(rightX, pad, cellW, cellH);
    }

    renderBalancedBottomBar(
      ctx,
      frame,
      pad,
      outW - pad,
      pad + cellH + footerH * 0.50,
      footerH * 0.88,
      paper.inkPrimary,
      paper.inkSecondary,
      paper.inkMuted,
      paper.rule,
      primaryFont,
      logoMul
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, cellW * 2 + gutter, cellH);
    return;
  }

  // =========================================================================
  // VERTICAL CINEMA DIPTYCH (上下双帧电影蒙太奇 — 防碰撞排版)
  // =========================================================================
  if (frame.styleId === 'diptych-stack') {
    const pad = Math.round(shortSide * 0.075 * scaleMul);
    const gutter = Math.round(shortSide * 0.028 * scaleMul);
    const footerH = Math.round(shortSide * 0.135 * scaleMul);

    const cellW = imgW;
    const cellH = Math.round(imgW * 0.46);
    const outW = pad * 2 + cellW;
    const outH = pad + cellH * 2 + gutter + footerH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    drawCoverImage(ctx, gradedCanvas, pad, pad, cellW, cellH, 1.0, 0.5, 0.42);
    const botFrameY = pad + cellH + gutter;
    if (extra?.partnerSource) {
      drawCoverImage(ctx, extra.partnerSource, pad, botFrameY, cellW, cellH, 1.0, 0.5, 0.5);
    } else {
      drawCoverImage(ctx, gradedCanvas, pad, botFrameY, cellW, cellH, 1.85, 0.62, 0.60);
    }

    if (frame.innerHairline) {
      ctx.strokeStyle = paper.rule;
      ctx.lineWidth = Math.max(1, shortSide * 0.0012);
      ctx.strokeRect(pad, pad, cellW, cellH);
      ctx.strokeRect(pad, botFrameY, cellW, cellH);
    }

    renderBalancedBottomBar(
      ctx,
      frame,
      pad,
      outW - pad,
      botFrameY + cellH + footerH * 0.50,
      footerH * 0.88,
      paper.inkPrimary,
      paper.inkSecondary,
      paper.inkMuted,
      paper.rule,
      primaryFont,
      logoMul
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, cellW, cellH * 2 + gutter);
    return;
  }

  // =========================================================================
  // MAGNUM DARKROOM CONTACT SHEET (暗房接触印相小样表 — 防碰撞排版)
  // =========================================================================
  if (frame.styleId === 'contact-sheet') {
    const outW = Math.max(1400, imgW);
    const cols = 3;
    const rows = 2;
    const padX = Math.round(outW * 0.05);
    const headerH = Math.round(outW * 0.085);
    const footerH = Math.round(outW * 0.065);
    const gapX = Math.round(outW * 0.022);
    const gapY = Math.round(outW * 0.042);

    const cellW = Math.floor((outW - padX * 2 - gapX * (cols - 1)) / cols);
    const cellH = Math.round(cellW * (2 / 3));
    const outH = headerH + rows * cellH + (rows - 1) * gapY + footerH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = '#0A0A0B';
    ctx.fillRect(0, 0, outW, outH);

    const availW = outW - padX * 2;
    ctx.fillStyle = '#E8E5DD';
    drawFittedText(
      ctx,
      `CONTACT PROOF SHEET  //  ${(frame.captionText || frame.cameraText || 'ROLL #01').toUpperCase()}`,
      padX,
      headerH * 0.48,
      availW * 0.52,
      '700',
      outW * 0.017,
      MONO_STACK,
      'left',
      'middle'
    );

    ctx.fillStyle = 'rgba(232,229,221,0.55)';
    drawFittedText(
      ctx,
      [frame.lensText, specsLine, frame.dateText].filter(Boolean).join('  ·  '),
      outW - padX,
      headerH * 0.48,
      availW * 0.44,
      '400',
      outW * 0.0115,
      MONO_STACK,
      'right',
      'middle'
    );

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, headerH * 0.80);
    ctx.lineTo(outW - padX, headerH * 0.80);
    ctx.stroke();

    const nonHeroPool = (extra?.contactSources ?? []).filter((c) => !c.isHero);
    const cropPresets: Array<[number, number, number]> = [
      [1.0, 0.5, 0.5],
      [1.45, 0.32, 0.42],
      [1.75, 0.72, 0.52],
      [1.35, 0.52, 0.35],
      [2.15, 0.65, 0.58],
      [1.25, 0.40, 0.68],
    ];

    for (let idx = 0; idx < cols * rows; idx++) {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const cx = padX + c * (cellW + gapX);
      const cy = headerH + r * (cellH + gapY);

      if (idx === 0) {
        drawCoverImage(ctx, gradedCanvas, cx, cy, cellW, cellH, 1.0, 0.5, 0.5);
      } else if (nonHeroPool[idx - 1]) {
        drawCoverImage(ctx, nonHeroPool[idx - 1].source, cx, cy, cellW, cellH, 1.0, 0.5, 0.5);
      } else {
        const [zm, fx, fy] = cropPresets[idx % cropPresets.length];
        drawCoverImage(ctx, gradedCanvas, cx, cy, cellW, cellH, zm, fx, fy);
      }

      ctx.fillStyle = '#D9893B';
      drawFittedText(ctx, `► ${11 + idx}A`, cx, cy - outW * 0.009, cellW * 0.35, '700', outW * 0.010, MONO_STACK, 'left', 'middle');
      drawFittedText(ctx, 'ARCHIVAL SAFETY', cx + cellW, cy - outW * 0.009, cellW * 0.58, '700', outW * 0.010, MONO_STACK, 'right', 'middle');

      if (idx === 0) {
        const gPad = Math.round(outW * 0.006);
        ctx.save();
        ctx.strokeStyle = '#D93829';
        ctx.lineWidth = Math.max(2.5, outW * 0.0024);
        ctx.strokeRect(cx - gPad, cy - gPad, cellW + gPad * 2, cellH + gPad * 2);
        ctx.fillStyle = '#D93829';
        drawFittedText(ctx, 'SELECT ✓', cx, cy + cellH + outW * 0.015, cellW, '700', outW * 0.0105, MONO_STACK, 'left', 'middle');
        ctx.restore();
      }
    }

    const footCy = outH - footerH * 0.45;
    let rightStop = outW - padX;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, outW - padX, footCy, footerH * 0.42 * logoMul, '#E8E5DD', frame.logoColorMode, 'right', availW * 0.28);
      rightStop -= m.width + 20;
    }
    if (frame.photographer) {
      ctx.fillStyle = 'rgba(232,229,221,0.68)';
      drawFittedText(ctx, `PROOF ARCHIVE — ${frame.photographer}`, padX, footCy, rightStop - padX, '400', outW * 0.012, primaryFont, 'left', 'middle');
    }
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, headerH, outW - padX * 2, outH - headerH - footerH);
    return;
  }

  // =========================================================================
  // NON-EXPANDING OVERLAY FRAMES (rangefinder-hud & editorial-stamp)
  // =========================================================================
  if (frame.styleId === 'rangefinder-hud' || frame.styleId === 'editorial-stamp') {
    outCanvas.width = imgW;
    outCanvas.height = imgH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.drawImage(gradedCanvas, 0, 0);

    if (frame.showDateStamp) {
      drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, 0, 0, imgW, imgH);
    }

    if (frame.styleId === 'rangefinder-hud') {
      const insetX = imgW * 0.065;
      const insetY = imgH * 0.065;
      const fw = imgW - insetX * 2;
      const fh = imgH - insetY * 2;
      const arm = shortSide * 0.055;
      const lineW = Math.max(1.5, shortSide * 0.0022);

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 252, 242, 0.86)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = lineW * 2;
      ctx.lineWidth = lineW;

      const corners: Array<[number, number, number, number]> = [
        [insetX, insetY, 1, 1],
        [insetX + fw, insetY, -1, 1],
        [insetX, insetY + fh, 1, -1],
        [insetX + fw, insetY + fh, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * arm);
        ctx.stroke();
      }

      const pw = shortSide * 0.068;
      const ph = shortSide * 0.044;
      ctx.strokeStyle = 'rgba(255, 252, 242, 0.42)';
      ctx.lineWidth = Math.max(1, lineW * 0.68);
      ctx.strokeRect(imgW / 2 - pw / 2, imgH / 2 - ph / 2, pw, ph);

      const barH = shortSide * 0.058;
      const grad = ctx.createLinearGradient(0, imgH - barH * 1.8, 0, imgH);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, imgH - barH * 1.8, imgW, barH * 1.8);

      const hudY = imgH - insetY * 0.48;
      ctx.fillStyle = '#FF4538';
      ctx.beginPath();
      ctx.arc(insetX, hudY, shortSide * 0.0055, 0, Math.PI * 2);
      ctx.fill();

      let rightEdge = imgW - insetX;
      if (frame.brandLogo !== 'none') {
        const m = drawBrandEmblem(ctx, frame.brandLogo, rightEdge, hudY, shortSide * 0.030 * logoMul, '#FFFFFF', frame.logoColorMode, 'right', fw * 0.24);
        rightEdge -= m.width + Math.max(14, shortSide * 0.026);
      }

      const hudLeft = insetX + shortSide * 0.016;
      ctx.fillStyle = 'rgba(255,252,244,0.92)';
      const hudText = [frame.cameraText, frame.lensText, specsLine].filter(Boolean).join('   ');
      drawFittedText(ctx, hudText, hudLeft, hudY, rightEdge - hudLeft, '560', shortSide * 0.0165, MONO_STACK, 'left', 'middle');
      ctx.restore();
      drawCustomStampOverlay(ctx, extra?.customStampImg, frame, imgW, imgH, 0, 0, imgW, imgH);
      return;
    }

    ctx.save();
    const gradH = shortSide * 0.14;
    const grad = ctx.createLinearGradient(0, imgH - gradH, 0, imgH);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, imgH - gradH, imgW, gradH);

    const padX = shortSide * 0.038;
    const baseY = imgH - shortSide * 0.034;

    let rightStop = imgW - padX;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, rightStop, baseY - shortSide * 0.010, shortSide * 0.036 * logoMul, '#FFFFFF', frame.logoColorMode, 'right', imgW * 0.24);
      rightStop -= m.width + Math.max(14, shortSide * 0.032);
    }

    const maxLeft = Math.max(60, rightStop - padX);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    drawFittedText(ctx, frame.cameraText || frame.captionText, padX, baseY - shortSide * 0.020, maxLeft, '600', shortSide * 0.019, primaryFont, 'left', 'alphabetic');

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    const sub = [frame.lensText, specsDot, frame.photographer ? `© ${frame.photographer}` : '']
      .filter(Boolean)
      .join(' · ');
    drawFittedText(ctx, sub, padX, baseY + shortSide * 0.004, maxLeft, '400', shortSide * 0.0145, MONO_STACK, 'left', 'alphabetic');
    ctx.restore();
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, imgW, imgH, 0, 0, imgW, imgH);
    return;
  }

  // =========================================================================
  // CLASSIC SPEC BAR (经典铭牌底栏 — 100% 防碰撞)
  // =========================================================================
  if (frame.styleId === 'classic-bar') {
    const sidePad = Math.round(shortSide * 0.028 * (scaleMul > 1.05 ? scaleMul - 0.3 : 0));
    const barH = Math.round(shortSide * 0.138 * scaleMul);
    const outW = imgW + sidePad * 2;
    const outH = imgH + sidePad + barH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    drawElevatedImage(
      ctx,
      gradedCanvas,
      sidePad,
      sidePad,
      imgW,
      imgH,
      sidePad > 0 ? frame.shadowIntensity * 0.5 : 0,
      frame.innerHairline && sidePad > 0,
      paper.rule
    );
    if (frame.showDateStamp) {
      drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, sidePad, sidePad, imgW, imgH);
    }

    const padX = sidePad + Math.round(shortSide * 0.036);
    const barCy = sidePad + imgH + barH * 0.5;
    renderBalancedBottomBar(
      ctx,
      frame,
      padX,
      outW - padX,
      barCy,
      barH,
      paper.inkPrimary,
      paper.inkSecondary,
      paper.inkMuted,
      paper.rule,
      primaryFont,
      logoMul
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, sidePad, sidePad, imgW, imgH);
    return;
  }

  // =========================================================================
  // MUSEUM PASSEPARTOUT (美术馆典藏卡纸 — 纵向比例防拥挤优化)
  // =========================================================================
  if (frame.styleId === 'museum-matte') {
    const baseMargin = Math.round(shortSide * 0.115 * scaleMul);
    const bottomExtra = Math.round(shortSide * (frame.showPalette ? 0.125 : 0.095) * scaleMul);
    let outW = imgW + baseMargin * 2;
    let outH = imgH + baseMargin * 2 + bottomExtra;

    if (frame.aspectRatio !== 'original') {
      const targetRatio = parseAspectRatio(frame.aspectRatio, outW, outH);
      if (outW / outH < targetRatio) outW = Math.round(outH * targetRatio);
      else outH = Math.round(outW / targetRatio);
    }

    const drawX = Math.round((outW - imgW) / 2);
    const drawY = Math.round((outH - bottomExtra - imgH) / 2);

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    if (frame.innerHairline) {
      const bevelGap = Math.max(6, Math.round(shortSide * 0.012));
      ctx.strokeStyle = paper.rule;
      ctx.lineWidth = Math.max(1, shortSide * 0.0012);
      ctx.strokeRect(drawX - bevelGap, drawY - bevelGap, imgW + bevelGap * 2, imgH + bevelGap * 2);
    }

    drawElevatedImage(ctx, gradedCanvas, drawX, drawY, imgW, imgH, frame.shadowIntensity * 0.55, false, paper.rule);
    if (frame.showDateStamp) {
      drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, drawX, drawY, imgW, imgH);
    }

    const footerTop = drawY + imgH;
    const footerSpace = outH - footerTop;
    const maxLineW = outW * 0.84;

    // Distribute vertical slots strictly inside footerSpace
    const hasLogo = frame.brandLogo !== 'none';
    const hasPal = frame.showPalette && palette.length > 0;
    let curY = footerTop + footerSpace * 0.24;

    if (hasLogo) {
      drawBrandEmblem(ctx, frame.brandLogo, outW / 2, curY, Math.min(footerSpace * 0.19, shortSide * 0.030) * logoMul, paper.inkPrimary, frame.logoColorMode, 'center');
      curY += footerSpace * 0.23;
    } else {
      curY = footerTop + footerSpace * 0.36;
    }

    const titleLine = [frame.cameraText, frame.lensText].filter(Boolean).join('  —  ');
    if (titleLine) {
      ctx.fillStyle = paper.inkPrimary;
      drawFittedText(ctx, titleLine, outW / 2, curY, maxLineW, '600', shortSide * 0.016, primaryFont, 'center', 'middle');
      curY += footerSpace * 0.19;
    }

    const metaLine = [specsDot, frame.dateText, frame.photographer ? `© ${frame.photographer}` : '']
      .filter(Boolean)
      .join('  ·  ');
    if (metaLine) {
      ctx.fillStyle = paper.inkMuted;
      drawFittedText(ctx, metaLine, outW / 2, curY, maxLineW, '400', shortSide * 0.013, MONO_STACK, 'center', 'middle');
      curY += footerSpace * 0.20;
    }

    if (hasPal) {
      drawPaletteSwatches(
        ctx,
        palette,
        outW / 2,
        Math.min(outH - footerSpace * 0.12, curY),
        Math.round(Math.min(footerSpace * 0.11, shortSide * 0.015)),
        Math.round(shortSide * 0.006),
        paper.rule,
        'center'
      );
    }
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, drawX, drawY, imgW, imgH);
    return;
  }

  // =========================================================================
  // AMBIENT CHROMATIC PLATE (漫射光影色卡框 — 防碰撞排版)
  // =========================================================================
  if (frame.styleId === 'ambient-palette') {
    const padX = Math.round(shortSide * 0.095 * scaleMul);
    const padTop = Math.round(shortSide * 0.085 * scaleMul);
    const padBottom = Math.round(shortSide * 0.195 * scaleMul);
    let outW = imgW + padX * 2;
    let outH = imgH + padTop + padBottom;

    if (frame.aspectRatio !== 'original') {
      const targetRatio = parseAspectRatio(frame.aspectRatio, outW, outH);
      if (outW / outH < targetRatio) outW = Math.round(outH * targetRatio);
      else outH = Math.round(outW / targetRatio);
    }

    const drawX = Math.round((outW - imgW) / 2);
    const drawY = Math.round((outH - (padBottom - padTop) - imgH) / 2);

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = 96;
    blurCanvas.height = 96;
    const bCtx = blurCanvas.getContext('2d')!;
    bCtx.filter = 'blur(10px) saturate(118%)';
    bCtx.drawImage(gradedCanvas, -8, -8, 112, 112);

    ctx.drawImage(blurCanvas, 0, 0, outW, outH);
    const isLightOverlay = frame.paperStock === 'pure-white' || frame.paperStock === 'museum-cream';
    ctx.fillStyle = isLightOverlay ? 'rgba(246, 244, 239, 0.78)' : 'rgba(14, 15, 17, 0.62)';
    ctx.fillRect(0, 0, outW, outH);

    const inkMain = isLightOverlay ? '#161616' : '#F5F3EE';
    const inkSub = isLightOverlay ? 'rgba(22,22,22,0.68)' : 'rgba(245,243,238,0.72)';
    const ruleCol = isLightOverlay ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.22)';

    drawElevatedImage(
      ctx,
      gradedCanvas,
      drawX,
      drawY,
      imgW,
      imgH,
      Math.max(35, frame.shadowIntensity),
      frame.innerHairline,
      ruleCol
    );
    if (frame.showDateStamp) {
      drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, drawX, drawY, imgW, imgH);
    }

    const footerY = drawY + imgH + (outH - (drawY + imgH)) * 0.50;

    // Draw right-side Logo & Palette Swatches first, tracking exact pixel left boundary!
    let rightUsedX = drawX + imgW;
    const elemGap = Math.max(16, Math.round(shortSide * 0.032));

    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(
        ctx,
        frame.brandLogo,
        rightUsedX,
        footerY,
        Math.min(shortSide * 0.038 * logoMul, imgW * 0.072),
        inkMain,
        frame.logoColorMode,
        'right',
        imgW * 0.22
      );
      rightUsedX -= m.width + elemGap;
    }

    if (frame.showPalette && palette.length > 0) {
      const swSize = Math.max(10, Math.round(Math.min(shortSide * 0.024, imgW * 0.036)));
      const swGap = Math.max(4, Math.round(swSize * 0.28));
      const pw = drawPaletteSwatches(
        ctx,
        palette,
        rightUsedX,
        footerY,
        swSize,
        swGap,
        ruleCol,
        'right'
      );
      rightUsedX -= pw + Math.max(18, Math.round(shortSide * 0.034));
    }

    const leftMaxW = Math.max(70, rightUsedX - drawX);
    const subMeta = [frame.lensText, specsDot].filter(Boolean).join(' · ');

    ctx.fillStyle = inkMain;
    drawFittedText(
      ctx,
      frame.cameraText || 'LutFilms Edition',
      drawX,
      subMeta ? footerY - shortSide * 0.014 : footerY,
      leftMaxW,
      '620',
      shortSide * 0.020,
      primaryFont,
      'left',
      'middle'
    );

    if (subMeta) {
      ctx.fillStyle = inkSub;
      drawFittedText(
        ctx,
        subMeta,
        drawX,
        footerY + shortSide * 0.015,
        leftMaxW,
        '420',
        shortSide * 0.0145,
        MONO_STACK,
        'left',
        'middle'
      );
    }

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, drawX, drawY, imgW, imgH);
    return;
  }

  // =========================================================================
  // HASSELBLAD V-SYSTEM 6x6 REBATE (哈苏暗盒缺口片基 — 防碰撞)
  // =========================================================================
  if (frame.styleId === 'hasselblad-v') {
    const rebate = Math.round(shortSide * 0.068 * scaleMul);
    const bottomRebate = Math.round(shortSide * 0.092 * scaleMul);
    const outW = imgW + rebate * 2;
    const outH = imgH + rebate + bottomRebate;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    ctx.fillStyle = '#0A0A0B';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(gradedCanvas, rebate, rebate, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, rebate, rebate, imgW, imgH);

    const notchW = Math.max(5, Math.round(shortSide * 0.011));
    const notchH = Math.max(10, Math.round(shortSide * 0.022));
    ctx.fillStyle = '#0A0A0B';
    for (const ny of [rebate + imgH * 0.34, rebate + imgH * 0.44]) {
      ctx.beginPath();
      ctx.moveTo(rebate - 1, ny - notchH / 2);
      ctx.lineTo(rebate + notchW, ny);
      ctx.lineTo(rebate - 1, ny + notchH / 2);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rebate, rebate, imgW, imgH);

    const amber = '#D9893B';
    ctx.fillStyle = amber;
    const leftEdge = rebate + shortSide * 0.01;
    const rightEdge = outW - rebate - shortSide * 0.01;
    const availW = rightEdge - leftEdge;

    drawFittedText(
      ctx,
      `► 12   ${(frame.captionText || 'HASSELBLAD 120 FILM').toUpperCase()}`,
      leftEdge,
      rebate * 0.50,
      availW * 0.58,
      '700',
      rebate * 0.28,
      MONO_STACK,
      'left',
      'middle'
    );
    drawFittedText(ctx, '6×6 CM SAFETY FILM', rightEdge, rebate * 0.50, availW * 0.36, '700', rebate * 0.28, MONO_STACK, 'right', 'middle');

    const botCy = rebate + imgH + bottomRebate * 0.52;
    let botRightStop = outW - rebate;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, botRightStop, botCy, bottomRebate * 0.34 * logoMul, amber, 'monochrome', 'right', imgW * 0.24);
      botRightStop -= m.width + Math.max(14, shortSide * 0.026);
    }

    ctx.fillStyle = amber;
    drawFittedText(
      ctx,
      [frame.cameraText.toUpperCase(), frame.lensText.toUpperCase(), specsLine].filter(Boolean).join('   '),
      leftEdge,
      botCy,
      Math.max(60, botRightStop - leftEdge),
      '640',
      rebate * 0.28,
      MONO_STACK,
      'left',
      'middle'
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, rebate, rebate, imgW, imgH);
    return;
  }

  // =========================================================================
  // 35MM PERFORATED FILM STRIP (135 齿孔胶片暗房条 — 防碰撞)
  // =========================================================================
  if (frame.styleId === 'film-35mm') {
    const stripBand = Math.round(shortSide * 0.115 * scaleMul);
    const sideGate = Math.round(shortSide * 0.036 * scaleMul);
    const outW = imgW + sideGate * 2;
    const outH = imgH + stripBand * 2;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    ctx.fillStyle = '#0D0C0C';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(gradedCanvas, sideGate, stripBand, imgW, imgH);
    if (frame.showDateStamp) {
      drawQuartzDateStamp(ctx, frame.stampText || frame.dateText || "'26 12 01", sideGate, stripBand, imgW, imgH);
    }

    const holeW = Math.round(stripBand * 0.28);
    const holeH = Math.round(stripBand * 0.40);
    const holePitch = Math.round(holeW * 2.15);
    const holeRadius = Math.max(2, Math.round(holeW * 0.18));
    ctx.fillStyle = frame.paperStock === 'obsidian-black' ? '#1E1E20' : '#EAE6DC';

    const startHoleX = Math.round((outW % holePitch) / 2);
    for (let hx = startHoleX; hx + holeW < outW; hx += holePitch) {
      ctx.beginPath();
      ctx.roundRect(hx, Math.round(stripBand * 0.16), holeW, holeH, holeRadius);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(hx, Math.round(outH - stripBand * 0.16 - holeH), holeW, holeH, holeRadius);
      ctx.fill();
    }

    const amber = '#DF8B38';
    ctx.fillStyle = amber;
    const topCodeY = stripBand * 0.78;
    const botCodeY = outH - stripBand * 0.78;

    drawFittedText(
      ctx,
      `${(frame.captionText || frame.cameraText || 'KODAK 500T 5219').toUpperCase()}   ► 24A`,
      sideGate,
      topCodeY,
      imgW * 0.60,
      '640',
      stripBand * 0.17,
      MONO_STACK,
      'left',
      'middle'
    );
    drawFittedText(ctx, '▮▮▯▮▯▮▮ DX 135-36', outW - sideGate, topCodeY, imgW * 0.36, '640', stripBand * 0.17, MONO_STACK, 'right', 'middle');

    let botRightStop = outW - sideGate;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, botRightStop, botCodeY, stripBand * 0.22 * logoMul, amber, 'monochrome', 'right', imgW * 0.24);
      botRightStop -= m.width + Math.max(14, shortSide * 0.026);
    }
    ctx.fillStyle = amber;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, specsLine, frame.dateText].filter(Boolean).join('  ·  '),
      sideGate,
      botCodeY,
      Math.max(60, botRightStop - sideGate),
      '700',
      stripBand * 0.17,
      MONO_STACK,
      'left',
      'middle'
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, sideGate, stripBand, imgW, imgH);
    return;
  }

  // =========================================================================
  // DARKROOM NEGATIVE CARRIER (暗房手工锉口银盐相纸 — 防三栏碰撞)
  // =========================================================================
  if (frame.styleId === 'darkroom-carrier') {
    const pad = Math.round(shortSide * 0.105 * scaleMul);
    const botPad = Math.round(shortSide * 0.155 * scaleMul);
    const carrierBorder = Math.max(6, Math.round(shortSide * 0.014));
    const outW = imgW + pad * 2;
    const outH = imgH + pad + botPad;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;

    ctx.fillStyle = paper.isDark ? paper.bg : '#F4F0E6';
    ctx.fillRect(0, 0, outW, outH);

    ctx.fillStyle = '#0E0E0E';
    ctx.fillRect(pad - carrierBorder, pad - carrierBorder, imgW + carrierBorder * 2, imgH + carrierBorder * 2);
    ctx.strokeStyle = '#0E0E0E';
    ctx.lineWidth = Math.max(1.5, carrierBorder * 0.24);
    ctx.strokeRect(pad - carrierBorder * 1.08, pad - carrierBorder * 1.08, imgW + carrierBorder * 2.16, imgH + carrierBorder * 2.16);

    ctx.drawImage(gradedCanvas, pad, pad, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, pad, pad, imgW, imgH);

    const noteY = pad + imgH + carrierBorder + (botPad - carrierBorder) * 0.48;
    const graphite = paper.isDark ? 'rgba(235,232,224,0.72)' : '#524E48';
    ctx.fillStyle = graphite;

    drawFittedText(ctx, '1/15 · Silver Gelatin', pad, noteY, imgW * 0.25, 'italic 400', shortSide * 0.015, SERIF_STACK, 'left', 'middle');
    drawFittedText(
      ctx,
      [frame.cameraText, specsDot].filter(Boolean).join(' — '),
      outW / 2,
      noteY,
      imgW * 0.44,
      '400',
      shortSide * 0.014,
      MONO_STACK,
      'center',
      'middle'
    );

    if (frame.photographer) {
      drawFittedText(ctx, frame.photographer, outW - pad, noteY, imgW * 0.25, 'italic 400', shortSide * 0.0155, SERIF_STACK, 'right', 'middle');
    } else if (frame.brandLogo !== 'none') {
      drawBrandEmblem(ctx, frame.brandLogo, outW - pad, noteY, shortSide * 0.026 * logoMul, graphite, 'monochrome', 'right', imgW * 0.24);
    }
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, pad, pad, imgW, imgH);
    return;
  }

  // =========================================================================
  // JAPANESE SHASHIN PHOTOBOOK (日式写真集志面排版 — 竖排书脊防触底碰撞)
  // =========================================================================
  if (frame.styleId === 'shashin-editorial') {
    const padTop = Math.round(shortSide * 0.09 * scaleMul);
    const padLeft = Math.round(shortSide * 0.085 * scaleMul);
    const spineW = Math.round(shortSide * 0.24 * scaleMul);
    const padBot = Math.round(shortSide * 0.105 * scaleMul);

    const outW = imgW + padLeft + spineW;
    const outH = imgH + padTop + padBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.isDark ? paper.bg : '#F7F5F0';
    ctx.fillRect(0, 0, outW, outH);

    drawElevatedImage(ctx, gradedCanvas, padLeft, padTop, imgW, imgH, frame.shadowIntensity * 0.28, frame.innerHairline, paper.rule);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, padLeft, padTop, imgW, imgH);

    const colX = padLeft + imgW + spineW * 0.30;
    ctx.strokeStyle = paper.rule;
    ctx.lineWidth = Math.max(1, shortSide * 0.0012);
    ctx.beginPath();
    ctx.moveTo(colX - spineW * 0.12, padTop);
    ctx.lineTo(colX - spineW * 0.12, padTop + imgH);
    ctx.stroke();

    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(ctx, 'PLATE // 01', colX, padTop + shortSide * 0.012, spineW * 0.62, '640', shortSide * 0.019, MONO_STACK, 'left', 'middle');

    let bottomSpineReserved = shortSide * 0.06;
    if (frame.showPalette && palette.length > 0) {
      const dotSize = Math.round(shortSide * 0.016);
      palette.slice(0, 5).forEach((sw, idx) => {
        const sy = padTop + imgH - shortSide * 0.075 - idx * (dotSize + Math.round(shortSide * 0.006));
        ctx.fillStyle = sw.hex;
        ctx.fillRect(colX, sy, dotSize, dotSize);
      });
      bottomSpineReserved = shortSide * 0.20;
    }

    if (frame.brandLogo !== 'none') {
      drawBrandEmblem(ctx, frame.brandLogo, colX, padTop + imgH - shortSide * 0.018, shortSide * 0.026 * logoMul, paper.inkPrimary, frame.logoColorMode, 'left', spineW * 0.62);
    }

    const rotStartY = padTop + shortSide * 0.065;
    const maxRotLen = Math.max(80, imgH - shortSide * 0.065 - bottomSpineReserved);

    ctx.save();
    ctx.translate(colX + shortSide * 0.016, rotStartY);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = paper.inkSecondary;
    drawFittedText(
      ctx,
      [frame.cameraText, frame.lensText, frame.captionText].filter(Boolean).join('  —  '),
      0,
      0,
      maxRotLen,
      '500',
      shortSide * 0.0155,
      primaryFont,
      'left',
      'middle'
    );
    ctx.fillStyle = paper.inkMuted;
    drawFittedText(
      ctx,
      [specsLine, frame.dateText].filter(Boolean).join('    '),
      0,
      shortSide * 0.028,
      maxRotLen,
      '400',
      shortSide * 0.013,
      MONO_STACK,
      'left',
      'middle'
    );
    ctx.restore();

    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padLeft, padTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // SWISS ARCHITECTURAL EXHIBITION GRID (瑞士国际主义网格 — 严格单元格裁剪适配)
  // =========================================================================
  if (frame.styleId === 'swiss-grid') {
    const pad = Math.round(shortSide * 0.055 * scaleMul);
    const headerH = Math.round(shortSide * 0.085 * scaleMul);
    const footerH = Math.round(shortSide * 0.145 * scaleMul);
    const outW = imgW + pad * 2;
    const outH = imgH + pad * 2 + headerH + footerH;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, outW, outH);

    const gridW = imgW;
    const gx = pad;
    const ruleW = Math.max(1, shortSide * 0.0014);
    ctx.strokeStyle = paper.inkPrimary;
    ctx.lineWidth = ruleW;

    const headTop = pad;
    ctx.beginPath();
    ctx.moveTo(gx, headTop);
    ctx.lineTo(gx + gridW, headTop);
    ctx.moveTo(gx, headTop + headerH * 0.78);
    ctx.lineTo(gx + gridW, headTop + headerH * 0.78);
    ctx.stroke();

    ctx.fillStyle = paper.inkPrimary;
    drawFittedText(
      ctx,
      (frame.captionText || 'OPTICAL ARCHIVE EXHIBITION').toUpperCase(),
      gx,
      headTop + headerH * 0.39,
      gridW * 0.72,
      '700',
      headerH * 0.27,
      primaryFont,
      'left',
      'middle'
    );
    drawFittedText(
      ctx,
      frame.dateText || '2026',
      gx + gridW,
      headTop + headerH * 0.39,
      gridW * 0.24,
      '500',
      headerH * 0.22,
      MONO_STACK,
      'right',
      'middle'
    );

    const imgY = pad + headerH;
    ctx.drawImage(gradedCanvas, gx, imgY, imgW, imgH);
    if (frame.showDateStamp) drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, gx, imgY, imgW, imgH);

    const footTop = imgY + imgH + footerH * 0.16;
    const boxH = footerH * 0.78;
    ctx.strokeStyle = paper.inkPrimary;
    ctx.lineWidth = ruleW;
    ctx.strokeRect(gx, footTop, gridW, boxH);

    const stops = [0.0, 0.27, 0.56, 0.80, 1.0];
    for (const frac of stops.slice(1, -1)) {
      const cx = gx + gridW * frac;
      ctx.beginPath();
      ctx.moveTo(cx, footTop);
      ctx.lineTo(cx, footTop + boxH);
      ctx.stroke();
    }

    const cellPad = Math.max(6, shortSide * 0.012);
    const drawCell = (colIdx: number, label: string, val: string) => {
      const x0 = gx + gridW * stops[colIdx] + cellPad;
      const cellMaxW = gridW * (stops[colIdx + 1] - stops[colIdx]) - cellPad * 2;
      ctx.fillStyle = paper.inkMuted;
      drawFittedText(ctx, label, x0, footTop + boxH * 0.24, cellMaxW, '600', boxH * 0.145, MONO_STACK, 'left', 'middle');
      ctx.fillStyle = paper.inkPrimary;
      drawFittedText(ctx, val || '—', x0, footTop + boxH * 0.64, cellMaxW, '600', boxH * 0.205, primaryFont, 'left', 'middle');
    };

    drawCell(0, '01 / INSTRUMENT', frame.cameraText);
    drawCell(1, '02 / OPTICS', frame.lensText);
    drawCell(2, '03 / EXPOSURE', specsLine);

    const c4W = gridW * (stops[4] - stops[3]) - cellPad * 2;
    const c4Center = gx + gridW * 0.90;
    if (frame.brandLogo !== 'none') {
      drawBrandEmblem(
        ctx,
        frame.brandLogo,
        c4Center,
        footTop + boxH * (frame.showPalette && palette.length ? 0.36 : 0.52),
        Math.min(boxH * 0.30 * logoMul, c4W * 0.28),
        paper.inkPrimary,
        frame.logoColorMode,
        'center',
        c4W * 0.90
      );
    }
    if (frame.showPalette && palette.length > 0) {
      const swS = Math.min(Math.round(boxH * 0.15), Math.floor((c4W - 12) / 5));
      drawPaletteSwatches(ctx, palette, c4Center, footTop + boxH * 0.76, swS, 3, paper.rule, 'center');
    }
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, gx, imgY, imgW, imgH);
    return;
  }

  // =========================================================================
  // CINEMA DI COLORIST TRIM SHEET (电影院线宽银幕配光卡 — 防碰撞)
  // =========================================================================
  if (frame.styleId === 'cinema-scope') {
    const padX = Math.round(shortSide * 0.055 * scaleMul);
    const barTop = Math.round(shortSide * 0.095 * scaleMul);
    const barBot = Math.round(shortSide * 0.138 * scaleMul);
    const outW = imgW + padX * 2;
    const outH = imgH + barTop + barBot;

    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = '#090A0C';
    ctx.fillRect(0, 0, outW, outH);

    ctx.drawImage(gradedCanvas, padX, barTop, imgW, imgH);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, barTop, imgW, imgH);

    const stepW = Math.round(shortSide * 0.018);
    const stepH = Math.round(shortSide * 0.014);
    for (let s = 0; s < 7; s++) {
      const v = Math.round((s / 6) * 235 + 15);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(outW - padX - (7 - s) * stepW, barTop * 0.52 - stepH / 2, stepW - 1, stepH);
    }

    ctx.fillStyle = 'rgba(240,238,232,0.52)';
    drawFittedText(
      ctx,
      `DI MASTER TRIM  //  24.00 FPS  //  ${(frame.cameraText || 'ANAMORPHIC').toUpperCase()}`,
      padX,
      barTop * 0.52,
      imgW - 8 * stepW,
      '500',
      shortSide * 0.0135,
      MONO_STACK,
      'left',
      'middle'
    );

    if (frame.captionText) {
      ctx.fillStyle = '#F2EFE9';
      drawFittedText(
        ctx,
        frame.captionText,
        outW / 2,
        barTop + imgH + barBot * 0.32,
        imgW * 0.86,
        'italic 400',
        shortSide * 0.019,
        SERIF_STACK,
        'center',
        'middle'
      );
    }

    const rowY = barTop + imgH + barBot * 0.72;
    let rightStop = outW - padX;
    if (frame.brandLogo !== 'none') {
      const m = drawBrandEmblem(ctx, frame.brandLogo, rightStop, rowY, barBot * 0.28 * logoMul, '#F2EFE9', frame.logoColorMode, 'right', imgW * 0.22);
      rightStop -= m.width + Math.max(14, shortSide * 0.026);
    }
    if (frame.showPalette && palette.length > 0) {
      const pw = drawPaletteSwatches(ctx, palette, rightStop, rowY, Math.round(shortSide * 0.015), 4, 'rgba(255,255,255,0.2)', 'right');
      rightStop -= pw + Math.max(14, shortSide * 0.026);
    }

    ctx.fillStyle = 'rgba(240,238,232,0.68)';
    drawFittedText(
      ctx,
      [frame.lensText, specsLine, frame.dateText].filter(Boolean).join('  ·  '),
      padX,
      rowY,
      Math.max(60, rightStop - padX),
      '400',
      shortSide * 0.0135,
      MONO_STACK,
      'left',
      'middle'
    );
    drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, padX, barTop, imgW, imgH);
    return;
  }

  // =========================================================================
  // INTEGRAL INSTANT FILM (即时显影银盐相纸 — 防碰撞)
  // =========================================================================
  const sideBorder = Math.round(shortSide * 0.068 * scaleMul);
  const topBorder = Math.round(shortSide * 0.068 * scaleMul);
  const podBottom = Math.round(shortSide * 0.24 * scaleMul);
  const outW = imgW + sideBorder * 2;
  const outH = imgH + topBorder + podBottom;

  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d')!;
  ctx.fillStyle = paper.isDark ? paper.bg : '#F8F6F1';
  ctx.fillRect(0, 0, outW, outH);

  ctx.drawImage(gradedCanvas, sideBorder, topBorder, imgW, imgH);
  ctx.strokeStyle = paper.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
  ctx.lineWidth = Math.max(1.2, shortSide * 0.002);
  ctx.strokeRect(sideBorder, topBorder, imgW, imgH);

  if (frame.showDateStamp) {
    drawQuartzDateStamp(ctx, frame.stampText || frame.dateText, sideBorder, topBorder, imgW, imgH);
  }

  const podCy = topBorder + imgH + podBottom * 0.50;
  let rightStop = outW - sideBorder;
  if (frame.brandLogo !== 'none') {
    const m = drawBrandEmblem(ctx, frame.brandLogo, rightStop, podCy, podBottom * 0.20 * logoMul, paper.inkPrimary, frame.logoColorMode, 'right', imgW * 0.24);
    rightStop -= m.width + Math.max(14, shortSide * 0.032);
  }

  const leftMaxW = Math.max(60, rightStop - sideBorder);
  ctx.fillStyle = paper.inkPrimary;
  drawFittedText(
    ctx,
    frame.cameraText || frame.captionText,
    sideBorder,
    podCy - shortSide * 0.006,
    leftMaxW,
    '600',
    shortSide * 0.020,
    primaryFont,
    'left',
    'alphabetic'
  );

  ctx.fillStyle = paper.inkMuted;
  drawFittedText(
    ctx,
    [frame.lensText, specsDot, frame.dateText].filter(Boolean).join(' · '),
    sideBorder,
    podCy + shortSide * 0.024,
    leftMaxW,
    '400',
    shortSide * 0.0145,
    MONO_STACK,
    'left',
    'alphabetic'
  );
  drawCustomStampOverlay(ctx, extra?.customStampImg, frame, outW, outH, sideBorder, topBorder, imgW, imgH);
}
