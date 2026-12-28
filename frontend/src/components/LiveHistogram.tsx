import React, { useEffect, useRef } from 'react';
import { SCOPE_TAB_I18N, type UiLanguage } from '../i18n';
import type { ScopeViewMode, StudioThemeId } from '../types';

export interface ScopeTelemetryData {
  r: number[];
  g: number[];
  b: number[];
  l: number[];
  clipBlack?: number;
  clipWhite?: number;
  sampleWidth?: number;
  sampleHeight?: number;
  pixels?: Uint8ClampedArray;
}

interface LiveHistogramProps {
  data: ScopeTelemetryData;
  mode: ScopeViewMode;
  studioTheme?: StudioThemeId;
  uiLanguage?: UiLanguage;
  onModeChange: (next: ScopeViewMode) => void;
}

const ZONE_META: Array<{ zone: string; name: string; color: string; maxY: number }> = [
  { zone: '0', name: '纯黑死黑', color: '#521f84', maxY: 0.025 },
  { zone: 'I-II', name: '极暗纹理', color: '#2440ad', maxY: 0.090 },
  { zone: 'III', name: '暗部细节', color: '#248fbd', maxY: 0.220 },
  { zone: 'IV', name: '背光阴影', color: '#338a73', maxY: 0.380 },
  { zone: 'V', name: '18%中灰', color: '#38ad57', maxY: 0.530 },
  { zone: 'VI', name: '受光肤色', color: '#9ec942', maxY: 0.670 },
  { zone: 'VII', name: '明调肌理', color: '#ebd138', maxY: 0.800 },
  { zone: 'VIII', name: '高光质感', color: '#f28a2e', maxY: 0.915 },
  { zone: 'IX', name: '临近溢出', color: '#eb4799', maxY: 0.982 },
  { zone: 'X', name: '高光过曝', color: '#eb1f1f', maxY: 1.001 },
];

export const LiveHistogram: React.FC<LiveHistogramProps> = ({
  data,
  mode,
  studioTheme = 'titanium',
  uiLanguage = 'zh',
  onModeChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLight = studioTheme === 'linen';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // ==================== MODE 1: 64-BIN RGB + LUMA HISTOGRAM ====================
    if (mode === 'histogram') {
      ctx.strokeStyle = isLight ? 'rgba(34, 30, 24, 0.09)' : 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (const frac of [0.25, 0.5, 0.75]) {
        const gx = Math.round(w * frac) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }

      const bins = data.l.length || 64;
      let maxCount = 1;
      for (let i = 1; i < bins - 1; i++) {
        maxCount = Math.max(maxCount, data.r[i] || 0, data.g[i] || 0, data.b[i] || 0, data.l[i] || 0);
      }
      maxCount *= 1.12;

      const drawChannel = (arr: number[], fill: string, stroke: string) => {
        if (!arr.length) return;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < arr.length; i++) {
          const x = (i / (arr.length - 1)) * w;
          const norm = Math.min(1, arr[i] / maxCount);
          const y = h - Math.pow(norm, 0.78) * (h - 6);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < arr.length; i++) {
          const x = (i / (arr.length - 1)) * w;
          const norm = Math.min(1, arr[i] / maxCount);
          const y = h - Math.pow(norm, 0.78) * (h - 6);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      };

      if (isLight) {
        ctx.globalCompositeOperation = 'multiply';
        drawChannel(data.r, 'rgba(196, 60, 50, 0.16)', 'rgba(184, 48, 38, 0.80)');
        drawChannel(data.g, 'rgba(46, 146, 78, 0.15)', 'rgba(36, 128, 66, 0.80)');
        drawChannel(data.b, 'rgba(48, 102, 188, 0.16)', 'rgba(38, 88, 174, 0.82)');
        ctx.globalCompositeOperation = 'source-over';
        drawChannel(data.l, 'rgba(34, 30, 24, 0.08)', 'rgba(34, 30, 24, 0.76)');
      } else {
        ctx.globalCompositeOperation = 'screen';
        drawChannel(data.r, 'rgba(205, 68, 62, 0.24)', 'rgba(220, 88, 82, 0.75)');
        drawChannel(data.g, 'rgba(68, 175, 96, 0.22)', 'rgba(88, 195, 114, 0.75)');
        drawChannel(data.b, 'rgba(68, 122, 212, 0.24)', 'rgba(92, 145, 232, 0.78)');
        ctx.globalCompositeOperation = 'source-over';
        drawChannel(data.l, 'rgba(230, 228, 222, 0.12)', 'rgba(238, 236, 230, 0.82)');
      }
      return;
    }

    // ==================== MODE 2: 3-COLUMN BROADCAST RGB PARADE WAVEFORM ====================
    if (mode === 'parade') {
      const px = data.pixels;
      const sw = data.sampleWidth ?? 0;
      const sh = data.sampleHeight ?? 0;
      const img = ctx.createImageData(w, h);
      const buf = img.data;

      if (isLight) {
        for (let p = 0; p < buf.length; p += 4) {
          buf[p] = 231;
          buf[p + 1] = 225;
          buf[p + 2] = 213;
          buf[p + 3] = 255;
        }
      }

      if (px && sw > 2 && sh > 2) {
        const colW = Math.floor((w - 8) / 3);
        const offsets = [2, 4 + colW, 6 + colW * 2];

        for (let sy = 0; sy < sh; sy++) {
          for (let sx = 0; sx < sw; sx++) {
            const pIdx = (sy * sw + sx) * 4;
            const xRel = Math.min(colW - 1, Math.floor((sx / sw) * colW));

            const ry = Math.max(2, Math.min(h - 3, h - 3 - Math.round((px[pIdx] / 255) * (h - 6))));
            const rOut = (ry * w + (offsets[0] + xRel)) * 4;
            const gy = Math.max(2, Math.min(h - 3, h - 3 - Math.round((px[pIdx + 1] / 255) * (h - 6))));
            const gOut = (gy * w + (offsets[1] + xRel)) * 4;
            const by = Math.max(2, Math.min(h - 3, h - 3 - Math.round((px[pIdx + 2] / 255) * (h - 6))));
            const bOut = (by * w + (offsets[2] + xRel)) * 4;

            if (isLight) {
              buf[rOut] = Math.max(150, buf[rOut] - 10);
              buf[rOut + 1] = Math.max(36, buf[rOut + 1] - 42);
              buf[rOut + 2] = Math.max(34, buf[rOut + 2] - 42);

              buf[gOut] = Math.max(34, buf[gOut] - 42);
              buf[gOut + 1] = Math.max(122, buf[gOut + 1] - 14);
              buf[gOut + 2] = Math.max(58, buf[gOut + 2] - 38);

              buf[bOut] = Math.max(36, buf[bOut] - 42);
              buf[bOut + 1] = Math.max(76, buf[bOut + 1] - 32);
              buf[bOut + 2] = Math.max(162, buf[bOut + 2] - 10);
            } else {
              buf[rOut] = Math.min(255, buf[rOut] + 58);
              buf[rOut + 1] = Math.min(255, buf[rOut + 1] + 14);
              buf[rOut + 2] = Math.min(255, buf[rOut + 2] + 14);
              buf[rOut + 3] = 255;

              buf[gOut] = Math.min(255, buf[gOut] + 14);
              buf[gOut + 1] = Math.min(255, buf[gOut + 1] + 56);
              buf[gOut + 2] = Math.min(255, buf[gOut + 2] + 22);
              buf[gOut + 3] = 255;

              buf[bOut] = Math.min(255, buf[bOut] + 16);
              buf[bOut + 1] = Math.min(255, buf[bOut + 1] + 32);
              buf[bOut + 2] = Math.min(255, buf[bOut + 2] + 66);
              buf[bOut + 3] = 255;
            }
          }
        }
        ctx.putImageData(img, 0, 0);
      }

      // IRE Graticules (100, 75, 50, 25, 0) & Column Dividers
      ctx.strokeStyle = isLight ? 'rgba(34, 30, 24, 0.11)' : 'rgba(255, 248, 236, 0.08)';
      ctx.lineWidth = 1;
      for (const ire of [0.05, 0.275, 0.5, 0.725, 0.95]) {
        const y = Math.round(h * ire) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.fillStyle = isLight ? 'rgba(34, 30, 24, 0.52)' : 'rgba(255, 248, 236, 0.36)';
      ctx.font = '450 9px "MiSans VF", sans-serif';
      ctx.fillText('100', 3, 10);
      ctx.fillText('50', 3, h * 0.5 - 2);
      ctx.fillText('0', 3, h - 3);
      return;
    }

    // ==================== MODE 3: SMPTE VECTORSCOPE + SKIN-TONE I-LINE ====================
    if (mode === 'vectorscope') {
      const cx = Math.round(w * 0.5);
      const cy = Math.round(h * 0.5);
      const rad = Math.min(cx, cy) - 6;

      // Phosphor scatter cloud first
      const px = data.pixels;
      if (px && px.length >= 4) {
        const img = ctx.createImageData(w, h);
        const buf = img.data;
        if (isLight) {
          for (let p = 0; p < buf.length; p += 4) {
            buf[p] = 231;
            buf[p + 1] = 225;
            buf[p + 2] = 213;
            buf[p + 3] = 255;
          }
        }
        for (let i = 0; i < px.length; i += 4) {
          const rn = px[i] / 255;
          const gn = px[i + 1] / 255;
          const bn = px[i + 2] / 255;
          const cb = -0.1146 * rn - 0.3854 * gn + 0.5 * bn;
          const cr = 0.5 * rn - 0.4542 * gn - 0.0458 * bn;
          const vx = Math.round(cx + cb * rad * 1.92);
          const vy = Math.round(cy - cr * rad * 1.92);
          if (vx >= 1 && vx < w - 1 && vy >= 1 && vy < h - 1) {
            const idx = (vy * w + vx) * 4;
            if (isLight) {
              buf[idx] = Math.max(28, buf[idx] - Math.round(28 - rn * 16));
              buf[idx + 1] = Math.max(28, buf[idx + 1] - Math.round(28 - gn * 16));
              buf[idx + 2] = Math.max(28, buf[idx + 2] - Math.round(28 - bn * 16));
            } else {
              buf[idx] = Math.min(255, buf[idx] + Math.round(18 + rn * 38));
              buf[idx + 1] = Math.min(255, buf[idx + 1] + Math.round(18 + gn * 38));
              buf[idx + 2] = Math.min(255, buf[idx + 2] + Math.round(18 + bn * 38));
              buf[idx + 3] = 255;
            }
          }
        }
        ctx.putImageData(img, 0, 0);
      }

      // Circular Chroma Rings & Crosshair
      ctx.strokeStyle = isLight ? 'rgba(34, 30, 24, 0.16)' : 'rgba(255, 248, 236, 0.14)';
      ctx.lineWidth = 1;
      for (const rMul of [0.35, 0.70, 1.0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, rad * rMul, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx - rad, cy);
      ctx.lineTo(cx + rad, cy);
      ctx.moveTo(cx, cy - rad);
      ctx.lineTo(cx, cy + rad);
      ctx.stroke();

      // Portrait Skin-Tone Reference I-Line (~10:30 o'clock: atan2(-Cr, Cb) = -123 deg)
      const skinAngle = (-123 * Math.PI) / 180;
      ctx.save();
      ctx.strokeStyle = isLight ? 'rgba(168, 62, 48, 0.78)' : 'rgba(218, 172, 98, 0.78)';
      ctx.lineWidth = 1.35;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(skinAngle) * rad, cy + Math.sin(skinAngle) * rad);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isLight ? '#a83e30' : '#e3b874';
      ctx.font = '500 9px "MiSans VF", sans-serif';
      ctx.fillText('肤色轴', 8, 13);

      // 6 Primary Vector Targets (R, Yl, G, Cy, B, Mg at 75% saturation)
      const vectors: Array<[string, number, number, string]> = isLight
        ? [
            ['R', -0.1146, 0.5, '#b83c32'],
            ['Yl', -0.5, 0.0458, '#9e7a18'],
            ['G', -0.3854, -0.4542, '#287e42'],
            ['Cy', 0.1146, -0.5, '#1d768a'],
            ['B', 0.5, -0.0458, '#2d5ab0'],
            ['Mg', 0.3854, 0.4542, '#98358a'],
          ]
        : [
            ['R', -0.1146, 0.5, '#e0635a'],
            ['Yl', -0.5, 0.0458, '#dfd055'],
            ['G', -0.3854, -0.4542, '#5cc978'],
            ['Cy', 0.1146, -0.5, '#54bfd4'],
            ['B', 0.5, -0.0458, '#6594e8'],
            ['Mg', 0.3854, 0.4542, '#d46bc4'],
          ];
      ctx.font = '520 8.5px "MiSans VF", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [lbl, cb, cr, col] of vectors) {
        const tx = cx + cb * rad * 1.44;
        const ty = cy - cr * rad * 1.44;
        ctx.strokeStyle = col;
        ctx.strokeRect(tx - 3, ty - 3, 6, 6);
        ctx.fillStyle = col;
        ctx.fillText(lbl, cx + cb * rad * 1.76, cy - cr * rad * 1.76);
      }
      return;
    }

    // ==================== MODE 4: ANSEL ADAMS ZONE 0-X DISTRIBUTION ====================
    if (mode === 'false-color') {
      const px = data.pixels;
      const counts = new Array<number>(ZONE_META.length).fill(0);
      let total = 1;
      if (px && px.length >= 4) {
        total = px.length / 4;
        for (let i = 0; i < px.length; i += 4) {
          const y = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          const zIdx = ZONE_META.findIndex((z) => y < z.maxY);
          counts[zIdx >= 0 ? zIdx : ZONE_META.length - 1]++;
        }
      }

      const barW = (w - 12) / ZONE_META.length;
      const maxPct = Math.max(0.18, ...counts.map((c) => c / total));
      ctx.font = '520 8.5px "MiSans VF", sans-serif';
      ctx.textAlign = 'center';

      ZONE_META.forEach((zm, idx) => {
        const pct = counts[idx] / total;
        const bh = Math.max(4, Math.round((pct / maxPct) * (h - 28)));
        const bx = 6 + idx * barW;
        const by = h - 16 - bh;

        ctx.fillStyle = zm.color;
        ctx.beginPath();
        ctx.roundRect(bx + 2, by, Math.max(6, barW - 4), bh, 2);
        ctx.fill();

        ctx.fillStyle = isLight ? 'rgba(34, 30, 24, 0.78)' : 'rgba(238, 235, 228, 0.78)';
        ctx.fillText(zm.zone, bx + barW / 2, h - 5);
        if (pct >= 0.04) {
          ctx.fillStyle = isLight ? 'rgba(34, 30, 24, 0.58)' : 'rgba(238, 235, 228, 0.58)';
          ctx.fillText(`${Math.round(pct * 100)}%`, bx + barW / 2, Math.max(9, by - 4));
        }
      });
    }
  }, [data, mode, isLight]);

  const canvasHeight = mode === 'vectorscope' ? 124 : mode === 'parade' ? 96 : 84;

  return (
    <div className="cl-histogram-box">
      <div className="cl-histogram-meta">
        <div className="cl-scope-tabs">
          {(['histogram', 'parade', 'vectorscope', 'false-color'] as ScopeViewMode[]).map((id) => {
            const [zhLbl, enLbl, zhTip, enTip] = SCOPE_TAB_I18N[id];
            return (
              <button
                key={id}
                className={`cl-scope-tab ${mode === id ? 'is-active' : ''}`}
                onClick={() => onModeChange(id)}
                data-tooltip={uiLanguage === 'en' ? enTip : zhTip}
              >
                {uiLanguage === 'en' ? enLbl : zhLbl}
              </button>
            );
          })}
        </div>
        <span className="cl-histogram-clips">
          <span className={(data.clipBlack ?? 0) > 1.5 ? 'is-warn' : ''} data-tooltip="暗部溢出">
            BLK {(data.clipBlack ?? 0).toFixed(1)}%
          </span>
          <span className={(data.clipWhite ?? 0) > 1.0 ? 'is-warn' : ''} data-tooltip="高光溢出">
            WHT {(data.clipWhite ?? 0).toFixed(1)}%
          </span>
        </span>
      </div>
      <canvas ref={canvasRef} width={308} height={canvasHeight} className="cl-histogram-canvas" />
      {mode === 'false-color' && (
        <div className="cl-mono-xs" style={{ marginTop: 4, color: 'var(--accent-brass-hover)' }}>
          绿 V: 18%中灰 · 黄绿 VI: 肤色 · 红 X: 过曝（仅预览）
        </div>
      )}
    </div>
  );
};
