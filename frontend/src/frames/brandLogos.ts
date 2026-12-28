import type { BrandId } from '../types';

export interface BrandOption {
  id: BrandId;
  label: string;
  defaultCamera: string;
  defaultLens: string;
}

export const BRAND_OPTIONS: BrandOption[] = [
  { id: 'fujifilm', label: 'Fujifilm 富士', defaultCamera: 'Fujifilm GFX100 II', defaultLens: 'GF 55mm F1.7 R WR' },
  { id: 'sony', label: 'Sony α 索尼', defaultCamera: 'Sony α7C II', defaultLens: 'FE 35mm F1.4 GM' },
  { id: 'olympus', label: 'OLYMPUS 奥林巴斯', defaultCamera: 'OLYMPUS PEN-F', defaultLens: 'M.ZUIKO DIGITAL ED 17mm F1.2 PRO' },
  { id: 'minolta', label: 'MINOLTA 美能达', defaultCamera: 'Minolta TC-1', defaultLens: 'M-ROKKOR 28mm f/3.5' },
  { id: 'ricoh', label: 'Ricoh GR 理光', defaultCamera: 'Ricoh GR IIIx', defaultLens: 'GR Lens 26.1mm F2.8' },
  { id: 'pentax', label: 'PENTAX 宾得', defaultCamera: 'PENTAX K-3 Mark III', defaultLens: 'HD PENTAX-FA 43mmF1.9 Limited' },
  { id: 'kodak', label: 'Kodak 柯达', defaultCamera: 'Kodak Portra 400', defaultLens: 'Planar 80mm f/2.8' },
  { id: 'hasselblad', label: 'Hasselblad 哈苏', defaultCamera: 'Hasselblad X2D 100C', defaultLens: 'XCD 2,5/55V' },
  { id: 'leica', label: 'Leica 徕卡', defaultCamera: 'Leica M11-P', defaultLens: 'APO-Summicron-M 1:2/35 ASPH.' },
  { id: 'nikon', label: 'Nikon 尼康', defaultCamera: 'Nikon Zf', defaultLens: 'NIKKOR Z 50mm f/1.2 S' },
  { id: 'canon', label: 'Canon 佳能', defaultCamera: 'Canon EOS R5 Mark II', defaultLens: 'RF 50mm F1.2L USM' },
  { id: 'zeiss', label: 'ZEISS 蔡司', defaultCamera: 'ZEISS Otus', defaultLens: 'Distagon T* 1.4/35' },
  { id: 'contax', label: 'CONTAX 康泰时', defaultCamera: 'CONTAX T3', defaultLens: 'Carl Zeiss Sonnar 2.8/35 T*' },
  { id: 'mamiya', label: 'Mamiya 玛米亚', defaultCamera: 'Mamiya 7 II', defaultLens: 'N 80mm f/4L' },
  { id: 'ilford', label: 'ILFORD 伊尔福', defaultCamera: 'ILFORD HP5 PLUS 400', defaultLens: 'Silver Gelatin Print' },
  { id: 'cinestill', label: 'CineStill 电影卷', defaultCamera: 'CineStill 800T', defaultLens: '35mm Motion Picture' },
  { id: 'polaroid', label: 'Polaroid 宝丽来', defaultCamera: 'Polaroid SX-70', defaultLens: '116mm f/8 Glass' },
  { id: 'apple', label: 'Apple iPhone', defaultCamera: 'iPhone 16 Pro', defaultLens: '24mm f/1.78 ProRAW' },
  { id: 'none', label: '无标志 (纯排版)', defaultCamera: '', defaultLens: '' },
];

export interface LogoMetrics {
  width: number;
  height: number;
}

const LOGO_SANS = '"MiSans VF", "MiSans", "Alibaba PuHuiTi 3.0", sans-serif';

function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]).width + (i < text.length - 1 ? tracking : 0);
  }
  return total;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number
): number {
  let curX = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, curX, y);
    curX += ctx.measureText(ch).width + (i < text.length - 1 ? tracking : 0);
  }
  return curX - x;
}

function resolveLeftX(anchorX: number, exactWidth: number, align: 'left' | 'center' | 'right'): number {
  if (align === 'right') return anchorX - exactWidth;
  if (align === 'center') return anchorX - exactWidth / 2;
  return anchorX;
}

/**
 * Measure exact pixel width of a brand emblem at height `h` BEFORE drawing,
 * so `leftX` and returned `{ width }` are 100.0% identical — zero overlap or clipping!
 */
function computeExactLogoWidth(ctx: CanvasRenderingContext2D, brand: BrandId, h: number): number {
  switch (brand) {
    case 'leica':
      return h * 1.0;
    case 'zeiss':
      return h * 0.88;
    case 'hasselblad': {
      const box = h * 0.68;
      ctx.font = `540 ${Math.round(h * 0.39)}px ${LOGO_SANS}`;
      const tw = measureTrackedText(ctx, 'HASSELBLAD', h * 0.12);
      return box + h * 0.26 + tw;
    }
    case 'fujifilm': {
      ctx.font = `660 ${Math.round(h * 0.52)}px ${LOGO_SANS}`;
      return measureTrackedText(ctx, 'FUJIFILM', h * 0.045);
    }
    case 'ricoh': {
      ctx.font = `620 ${Math.round(h * 0.45)}px ${LOGO_SANS}`;
      const rw = measureTrackedText(ctx, 'RICOH', h * 0.055);
      return rw + h * 0.22 + h * 1.0;
    }
    case 'kodak': {
      const box = h * 0.70;
      ctx.font = `660 ${Math.round(h * 0.50)}px ${LOGO_SANS}`;
      const kw = measureTrackedText(ctx, 'KODAK', h * 0.055);
      return box + h * 0.20 + kw;
    }
    case 'sony': {
      ctx.font = `700 ${Math.round(h * 0.50)}px Georgia, "Times New Roman", serif`;
      const sw = measureTrackedText(ctx, 'SONY', h * 0.065);
      ctx.font = `italic 700 ${Math.round(h * 0.60)}px Georgia, serif`;
      const aw = ctx.measureText('α').width;
      return sw + h * 0.18 + aw;
    }
    case 'nikon': {
      ctx.font = `italic 680 ${Math.round(h * 0.54)}px ${LOGO_SANS}`;
      return Math.max(h * 0.08 + ctx.measureText('Nikon').width, h * 2.35);
    }
    case 'canon': {
      ctx.font = `700 ${Math.round(h * 0.56)}px Georgia, "Times New Roman", serif`;
      return ctx.measureText('Canon').width;
    }
    case 'olympus': {
      ctx.font = `700 ${Math.round(h * 0.48)}px ${LOGO_SANS}`;
      return measureTrackedText(ctx, 'OLYMPUS', h * 0.065);
    }
    case 'minolta': {
      const disc = h * 0.66;
      ctx.font = `680 ${Math.round(h * 0.46)}px ${LOGO_SANS}`;
      const mw = measureTrackedText(ctx, 'MINOLTA', h * 0.065);
      return disc + h * 0.22 + mw;
    }
    case 'pentax': {
      ctx.font = `700 ${Math.round(h * 0.46)}px ${LOGO_SANS}`;
      return measureTrackedText(ctx, 'PENTAX', h * 0.075);
    }
    case 'polaroid': {
      const barW = h * 0.36;
      ctx.font = `600 ${Math.round(h * 0.48)}px ${LOGO_SANS}`;
      const pw = measureTrackedText(ctx, 'Polaroid', h * 0.025);
      return barW + h * 0.20 + pw;
    }
    case 'ilford': {
      ctx.font = `660 ${Math.round(h * 0.38)}px ${LOGO_SANS}`;
      const iw = measureTrackedText(ctx, 'ILFORD', h * 0.08);
      return iw + h * 0.56;
    }
    default: {
      const labelMap: Record<string, string> = {
        mamiya: 'MAMIYA',
        contax: 'CONTAX',
        cinestill: 'CINESTILL',
        apple: 'iPhone',
      };
      const text = labelMap[brand] ?? brand.toUpperCase();
      ctx.font =
        brand === 'apple'
          ? `520 ${Math.round(h * 0.48)}px ${LOGO_SANS}`
          : `620 ${Math.round(h * 0.45)}px ${LOGO_SANS}`;
      return measureTrackedText(ctx, text, brand === 'apple' ? h * 0.02 : h * 0.09);
    }
  }
}

/**
 * Draw crisp resolution-independent photographic brand emblems on Canvas2D.
 * Guarantees 100% exact pixel bounds `[leftX, leftX + width]` and auto-scales if `maxWidth` is provided.
 */
export function drawBrandEmblem(
  ctx: CanvasRenderingContext2D,
  brand: BrandId,
  x: number,
  cy: number,
  height: number,
  inkColor: string,
  colorMode: 'authentic' | 'monochrome' = 'authentic',
  align: 'left' | 'center' | 'right' = 'right',
  maxWidth?: number
): LogoMetrics {
  if (brand === 'none' || brand === 'minimal') {
    return { width: 0, height: 0 };
  }

  ctx.save();
  const mono = colorMode === 'monochrome';
  let h = Math.max(11, height);

  let exactW = computeExactLogoWidth(ctx, brand, h);
  if (maxWidth && maxWidth > 16 && exactW > maxWidth) {
    h = Math.max(10, h * (maxWidth / exactW));
    exactW = computeExactLogoWidth(ctx, brand, h);
  }

  const leftX = resolveLeftX(x, exactW, align);
  ctx.textBaseline = 'middle';

  if (brand === 'leica') {
    const r = h * 0.50;
    const cx = leftX + r;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = mono ? inkColor : '#D41E24';
    ctx.fill();

    const innerLight = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase().startsWith('#f');
    ctx.fillStyle = mono ? (innerLight ? '#111111' : '#ffffff') : '#ffffff';
    ctx.font = `italic 700 ${Math.round(h * 0.39)}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Leica', cx, cy + h * 0.02);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'hasselblad') {
    const box = h * 0.68;
    const bx = leftX;
    const by = cy - box / 2;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.2, h * 0.055);
    ctx.strokeRect(bx, by, box, box);

    const pad = box * 0.24;
    ctx.beginPath();
    ctx.moveTo(bx + pad, by + pad * 0.75);
    ctx.lineTo(bx + pad, by + box - pad * 0.75);
    ctx.moveTo(bx + box - pad, by + pad * 0.75);
    ctx.lineTo(bx + box - pad, by + box - pad * 0.75);
    ctx.moveTo(bx + pad, cy);
    ctx.lineTo(bx + box - pad, cy);
    ctx.stroke();

    ctx.fillStyle = inkColor;
    ctx.font = `540 ${Math.round(h * 0.39)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'HASSELBLAD', bx + box + h * 0.26, cy + h * 0.02, h * 0.12);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'fujifilm') {
    ctx.font = `660 ${Math.round(h * 0.52)}px ${LOGO_SANS}`;
    ctx.fillStyle = inkColor;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'FUJIFILM', leftX, cy + h * 0.02, h * 0.045);

    if (!mono) {
      // Measure exact 'FUJ' offset so red notch lands cleanly on the first 'I' stem
      const fujW = measureTrackedText(ctx, 'FUJ', h * 0.045) + h * 0.045;
      ctx.fillStyle = '#E01E26';
      const notchW = h * 0.12;
      const notchH = h * 0.15;
      ctx.beginPath();
      ctx.moveTo(leftX + fujW, cy - notchH * 0.2);
      ctx.lineTo(leftX + fujW + notchW, cy - notchH);
      ctx.lineTo(leftX + fujW + notchW, cy + notchH * 0.45);
      ctx.lineTo(leftX + fujW, cy + notchH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'ricoh') {
    ctx.font = `620 ${Math.round(h * 0.45)}px ${LOGO_SANS}`;
    ctx.fillStyle = inkColor;
    ctx.textAlign = 'left';
    const rw = drawTrackedText(ctx, 'RICOH', leftX, cy + h * 0.02, h * 0.055);

    const badgeX = leftX + rw + h * 0.22;
    const badgeW = h * 1.0;
    const badgeH = h * 0.62;
    ctx.strokeStyle = mono ? inkColor : '#C8372D';
    ctx.lineWidth = Math.max(1.3, h * 0.058);
    ctx.strokeRect(badgeX, cy - badgeH / 2, badgeW, badgeH);
    ctx.fillStyle = mono ? inkColor : '#C8372D';
    ctx.font = `660 ${Math.round(h * 0.38)}px ${LOGO_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('GR', badgeX + badgeW / 2, cy + h * 0.025);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'kodak') {
    const box = h * 0.70;
    const by = cy - box / 2;
    ctx.fillStyle = mono ? inkColor : '#F5B316';
    ctx.fillRect(leftX, by, box, box);

    const innerDark = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase().startsWith('#f');
    ctx.fillStyle = mono ? (innerDark ? '#111111' : '#ffffff') : '#D4232A';
    ctx.beginPath();
    ctx.moveTo(leftX + box * 0.22, by + box * 0.16);
    ctx.lineTo(leftX + box * 0.86, cy);
    ctx.lineTo(leftX + box * 0.22, by + box * 0.84);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = inkColor;
    ctx.font = `660 ${Math.round(h * 0.50)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'KODAK', leftX + box + h * 0.20, cy + h * 0.02, h * 0.055);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'zeiss') {
    const box = h * 0.88;
    const by = cy - box / 2;
    ctx.fillStyle = mono ? inkColor : '#1A459C';
    ctx.beginPath();
    ctx.moveTo(leftX, by);
    ctx.lineTo(leftX + box, by);
    ctx.lineTo(leftX + box, by + box * 0.86);
    ctx.quadraticCurveTo(leftX + box * 0.5, by + box * 0.72, leftX, by + box * 0.96);
    ctx.closePath();
    ctx.fill();

    const innerDark = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase().startsWith('#f');
    ctx.fillStyle = mono ? (innerDark ? '#111111' : '#ffffff') : '#ffffff';
    ctx.font = `680 ${Math.round(h * 0.25)}px ${LOGO_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('ZEISS', leftX + box / 2, cy - box * 0.04);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'sony') {
    ctx.fillStyle = inkColor;
    ctx.font = `700 ${Math.round(h * 0.50)}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'left';
    const sw = drawTrackedText(ctx, 'SONY', leftX, cy + h * 0.02, h * 0.065);

    ctx.fillStyle = mono ? inkColor : '#E35225';
    ctx.font = `italic 700 ${Math.round(h * 0.60)}px Georgia, serif`;
    ctx.textAlign = 'left';
    ctx.fillText('α', leftX + sw + h * 0.18, cy + h * 0.01);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'nikon') {
    if (!mono) {
      ctx.fillStyle = '#F6C616';
      ctx.beginPath();
      ctx.moveTo(leftX, cy + h * 0.34);
      ctx.lineTo(leftX + exactW * 0.95, cy + h * 0.34);
      ctx.lineTo(leftX + exactW, cy + h * 0.22);
      ctx.lineTo(leftX + h * 0.10, cy + h * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = inkColor;
    ctx.font = `italic 680 ${Math.round(h * 0.54)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('Nikon', leftX + h * 0.04, cy - h * 0.03);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'canon') {
    ctx.fillStyle = mono ? inkColor : '#C81922';
    ctx.font = `700 ${Math.round(h * 0.56)}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'left';
    ctx.fillText('Canon', leftX, cy + h * 0.02);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'olympus') {
    ctx.fillStyle = mono ? inkColor : '#1C4587';
    const isDarkBg = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase().startsWith('#f') || inkColor.toLowerCase().startsWith('rgba(24');
    if (!mono && isDarkBg) {
      ctx.fillStyle = inkColor;
    }
    ctx.font = `700 ${Math.round(h * 0.48)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'OLYMPUS', leftX, cy - h * 0.03, h * 0.065);

    ctx.fillStyle = mono ? inkColor : '#E0A526';
    ctx.fillRect(leftX, cy + h * 0.25, exactW, Math.max(1.4, h * 0.075));
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'minolta') {
    const disc = h * 0.66;
    const r = disc * 0.5;
    const dcx = leftX + r;
    ctx.beginPath();
    ctx.arc(dcx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = mono ? inkColor : '#0062B1';
    ctx.fill();

    // 3 iconic horizontal rising-sun light slits across the Minolta globe
    const innerDark = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase().startsWith('#f') || inkColor.toLowerCase().startsWith('rgba(24');
    const slitCol = mono ? (innerDark ? '#141312' : '#FFFFFF') : '#FFFFFF';
    ctx.fillStyle = slitCol;
    const slitH = Math.max(1.0, disc * 0.068);
    for (const dy of [-0.17, 0, 0.17]) {
      const sy = cy + disc * dy;
      const halfChord = Math.sqrt(Math.max(0, r * r - (disc * dy) * (disc * dy))) * 0.86;
      ctx.fillRect(dcx - halfChord, sy - slitH * 0.5, halfChord * 2, slitH);
    }

    ctx.fillStyle = inkColor;
    ctx.font = `680 ${Math.round(h * 0.46)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'MINOLTA', leftX + disc + h * 0.22, cy + h * 0.02, h * 0.065);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'pentax') {
    ctx.fillStyle = mono ? inkColor : '#C8232C';
    ctx.font = `700 ${Math.round(h * 0.46)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'PENTAX', leftX, cy + h * 0.02, h * 0.075);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'polaroid') {
    const barW = h * 0.36;
    const barH = h * 0.64;
    const topY = cy - barH * 0.5;
    const bands = ['#E03C31', '#F28C28', '#F6C616', '#3A9B4C', '#1D68B8'];
    const bandH = barH / bands.length;
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = mono ? inkColor : bands[i];
      ctx.fillRect(leftX, topY + i * bandH, barW, bandH - (mono ? 0.6 : 0));
    }
    ctx.fillStyle = inkColor;
    ctx.font = `600 ${Math.round(h * 0.48)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'Polaroid', leftX + barW + h * 0.20, cy + h * 0.02, h * 0.025);
    ctx.restore();
    return { width: exactW, height: h };
  }

  if (brand === 'ilford') {
    const bh = h * 0.66;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.3, h * 0.055);
    ctx.strokeRect(leftX, cy - bh / 2, exactW, bh);
    ctx.fillStyle = inkColor;
    ctx.font = `660 ${Math.round(h * 0.38)}px ${LOGO_SANS}`;
    ctx.textAlign = 'left';
    drawTrackedText(ctx, 'ILFORD', leftX + h * 0.28, cy + h * 0.02, h * 0.08);
    ctx.restore();
    return { width: exactW, height: h };
  }

  const labelMap: Record<string, string> = {
    mamiya: 'MAMIYA',
    contax: 'CONTAX',
    cinestill: 'CINESTILL',
    apple: 'iPhone',
  };
  const text = labelMap[brand] ?? brand.toUpperCase();
  ctx.fillStyle = brand === 'cinestill' && !mono ? '#D94B38' : inkColor;
  ctx.font =
    brand === 'apple'
      ? `520 ${Math.round(h * 0.48)}px ${LOGO_SANS}`
      : `620 ${Math.round(h * 0.45)}px ${LOGO_SANS}`;
  ctx.textAlign = 'left';
  drawTrackedText(ctx, text, leftX, cy + h * 0.02, brand === 'apple' ? h * 0.02 : h * 0.09);
  ctx.restore();
  return { width: exactW, height: h };
}
