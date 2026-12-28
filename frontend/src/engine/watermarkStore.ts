import type { FrameConfig, WatermarkGridPosition, WatermarkToneMode } from '../types';

const WATERMARK_PREF_KEY = 'lutfilms.signature_watermark.v1';

export interface SavedWatermarkPreference {
  autoApplyOnImport: boolean;
  watermarkEnabled: boolean;
  watermarkUrl: string;
  watermarkPosition: WatermarkGridPosition;
  watermarkScale: number;
  watermarkOpacity: number;
  watermarkMarginX: number;
  watermarkMarginY: number;
  watermarkTone: WatermarkToneMode;
}

const DEFAULT_WATERMARK_PREF: SavedWatermarkPreference = {
  autoApplyOnImport: false,
  watermarkEnabled: false,
  watermarkUrl: '',
  watermarkPosition: 'bottom-right',
  watermarkScale: 100,
  watermarkOpacity: 82,
  watermarkMarginX: 4,
  watermarkMarginY: 4,
  watermarkTone: 'original',
};

export const WATERMARK_GRID_OPTIONS: Array<{
  id: WatermarkGridPosition;
  label: string;
  shortLabel: string;
}> = [
  { id: 'top-left', label: '左上角', shortLabel: '左上' },
  { id: 'top-center', label: '顶部居中', shortLabel: '中上' },
  { id: 'top-right', label: '右上角', shortLabel: '右上' },
  { id: 'middle-left', label: '左侧居中', shortLabel: '左中' },
  { id: 'center', label: '画面正中', shortLabel: '正中' },
  { id: 'middle-right', label: '右侧居中', shortLabel: '右中' },
  { id: 'bottom-left', label: '左下角', shortLabel: '左下' },
  { id: 'bottom-center', label: '底部居中', shortLabel: '中下' },
  { id: 'bottom-right', label: '右下角', shortLabel: '右下' },
];

export function loadWatermarkPreference(): SavedWatermarkPreference {
  try {
    const raw = localStorage.getItem(WATERMARK_PREF_KEY);
    if (!raw) return { ...DEFAULT_WATERMARK_PREF };
    const parsed = JSON.parse(raw) as Partial<SavedWatermarkPreference>;
    const validPos = WATERMARK_GRID_OPTIONS.some((o) => o.id === parsed.watermarkPosition)
      ? parsed.watermarkPosition!
      : 'bottom-right';
    const validTone: WatermarkToneMode =
      parsed.watermarkTone === 'white' ||
      parsed.watermarkTone === 'black' ||
      parsed.watermarkTone === 'auto-contrast'
        ? parsed.watermarkTone
        : 'original';
    return {
      autoApplyOnImport: Boolean(parsed.autoApplyOnImport),
      watermarkEnabled: Boolean(parsed.watermarkEnabled),
      watermarkUrl: typeof parsed.watermarkUrl === 'string' ? parsed.watermarkUrl : '',
      watermarkPosition: validPos,
      watermarkScale: Number.isFinite(parsed.watermarkScale)
        ? Math.max(20, Math.min(240, parsed.watermarkScale!))
        : 100,
      watermarkOpacity: Number.isFinite(parsed.watermarkOpacity)
        ? Math.max(10, Math.min(100, parsed.watermarkOpacity!))
        : 82,
      watermarkMarginX: Number.isFinite(parsed.watermarkMarginX)
        ? Math.max(0, Math.min(25, parsed.watermarkMarginX!))
        : 4,
      watermarkMarginY: Number.isFinite(parsed.watermarkMarginY)
        ? Math.max(0, Math.min(25, parsed.watermarkMarginY!))
        : 4,
      watermarkTone: validTone,
    };
  } catch {
    return { ...DEFAULT_WATERMARK_PREF };
  }
}

export function saveWatermarkPreference(pref: SavedWatermarkPreference): void {
  try {
    localStorage.setItem(WATERMARK_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage quota overflow if user uploaded an oversized uncompressed bitmap
  }
}

export function extractWatermarkPatchFromFrame(
  frame: FrameConfig,
  autoApplyOnImport: boolean
): SavedWatermarkPreference {
  return {
    autoApplyOnImport,
    watermarkEnabled: Boolean(frame.watermarkEnabled),
    watermarkUrl: frame.watermarkUrl || '',
    watermarkPosition: frame.watermarkPosition || 'bottom-right',
    watermarkScale: frame.watermarkScale ?? 100,
    watermarkOpacity: frame.watermarkOpacity ?? 82,
    watermarkMarginX: frame.watermarkMarginX ?? 4,
    watermarkMarginY: frame.watermarkMarginY ?? 4,
    watermarkTone: frame.watermarkTone || 'original',
  };
}

/**
 * Synthesize a clean high-DPI calligraphic / architectural transparent PNG DataURL signature
 * when the photographer enters custom text (e.g., their name or studio mark) without an external PNG.
 */
export function synthesizeCalligraphicSignatureDataUrl(
  text: string,
  style: 'script' | 'architect' | 'seal' = 'script'
): string {
  const clean = text.trim();
  if (!clean) return '';

  const cv = document.createElement('canvas');
  if (style === 'seal') {
    cv.width = 240;
    cv.height = 240;
    const ctx = cv.getContext('2d');
    if (!ctx) return '';
    ctx.clearRect(0, 0, 240, 240);
    ctx.strokeStyle = '#C83B2B';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(18, 18, 204, 204, 16);
    ctx.stroke();

    ctx.fillStyle = '#C83B2B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = Array.from(clean).slice(0, 4);
    if (chars.length <= 2) {
      ctx.font = '700 76px "Source Han Serif SC", "Noto Serif SC", Georgia, serif';
      ctx.fillText(chars.join(''), 120, 124);
    } else {
      ctx.font = '700 66px "Source Han Serif SC", "Noto Serif SC", Georgia, serif';
      // Traditional right-to-left 2x2 seal order
      ctx.fillText(chars[0] || '', 162, 82);
      ctx.fillText(chars[1] || '', 162, 162);
      ctx.fillText(chars[2] || '', 78, 82);
      if (chars[3]) ctx.fillText(chars[3], 78, 162);
    }
    return cv.toDataURL('image/png');
  }

  cv.width = 760;
  cv.height = 200;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, cv.width, cv.height);

  if (style === 'architect') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '520 42px "MiSans VF", "MiSans", "Cascadia Code", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const spaced = clean.toUpperCase().split('').join(' ');
    ctx.fillText(spaced, cv.width / 2, 92);
    const w = Math.min(680, Math.max(120, ctx.measureText(spaced).width));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cv.width / 2 - w / 2, 134);
    ctx.lineTo(cv.width / 2 + w / 2, 134);
    ctx.stroke();
  } else {
    ctx.save();
    ctx.translate(cv.width / 2, 102);
    ctx.rotate(-0.045);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 500 72px Georgia, "Times New Roman", "Source Han Serif SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, 0, 0);
    const w = Math.min(660, Math.max(100, ctx.measureText(clean).width));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, 44);
    ctx.quadraticCurveTo(0, 32, w * 0.48, 40);
    ctx.stroke();
    ctx.restore();
  }

  // Auto-trim transparent margins so 9-grid edge alignment is razor-accurate
  const imgData = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let minX = cv.width;
  let minY = cv.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < cv.height; y++) {
    for (let x = 0; x < cv.width; x++) {
      if (imgData[(y * cv.width + x) * 4 + 3] > 6) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return cv.toDataURL('image/png');
  const pad = 10;
  const tx0 = Math.max(0, minX - pad);
  const ty0 = Math.max(0, minY - pad);
  const tw = Math.min(cv.width - tx0, maxX - minX + 1 + pad * 2);
  const th = Math.min(cv.height - ty0, maxY - minY + 1 + pad * 2);
  const trimmed = document.createElement('canvas');
  trimmed.width = tw;
  trimmed.height = th;
  trimmed.getContext('2d')!.drawImage(cv, tx0, ty0, tw, th, 0, 0, tw, th);
  return trimmed.toDataURL('image/png');
}

