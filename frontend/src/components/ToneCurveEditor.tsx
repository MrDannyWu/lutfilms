import React, { useEffect, useRef, useState } from 'react';
import { createIdentityCurves, evaluateMonotoneSpline256 } from '../engine/colorMath';
import type { CurveChannelId, StudioThemeId, ToneCurvesConfig } from '../types';

interface ToneCurveEditorProps {
  curves: ToneCurvesConfig;
  histogram: { r: number[]; g: number[]; b: number[]; l: number[] };
  studioTheme?: StudioThemeId;
  onChange: (next: ToneCurvesConfig) => void;
}

const CHANNEL_META: Array<{ id: CurveChannelId; label: string; stroke: string }> = [
  { id: 'master', label: 'RGB 主曲线', stroke: '#e6e4de' },
  { id: 'red', label: '红 R', stroke: '#db5b54' },
  { id: 'green', label: '绿 G', stroke: '#55b874' },
  { id: 'blue', label: '蓝 B', stroke: '#5c94e8' },
];

export const ToneCurveEditor: React.FC<ToneCurveEditorProps> = ({
  curves,
  histogram,
  studioTheme = 'titanium',
  onChange,
}) => {
  const [channel, setChannel] = useState<CurveChannelId>('master');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [hoverReadout, setHoverReadout] = useState<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLight = studioTheme === 'linen';

  const activePoints = curves[channel];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Background histogram for active channel
    const histArr =
      channel === 'red'
        ? histogram.r
        : channel === 'green'
        ? histogram.g
        : channel === 'blue'
        ? histogram.b
        : histogram.l;

    if (histArr && histArr.length > 0) {
      let maxVal = 1;
      for (let i = 1; i < histArr.length - 1; i++) maxVal = Math.max(maxVal, histArr[i]);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < histArr.length; i++) {
        const hx = (i / (histArr.length - 1)) * w;
        const hy = h - Math.min(1, histArr[i] / (maxVal * 1.15)) * (h * 0.82);
        ctx.lineTo(hx, hy);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = isLight ? 'rgba(34, 30, 24, 0.08)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
    }

    // 2. 4x4 Quarter-Zone Grid + Neutral Diagonal Baseline
    ctx.strokeStyle = isLight ? 'rgba(34, 30, 24, 0.10)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const px = Math.round(w * frac) + 0.5;
      const py = Math.round(h * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    ctx.strokeStyle = isLight ? 'rgba(34, 30, 24, 0.22)' : 'rgba(255, 255, 255, 0.16)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Draw inactive ghost curves first, then active channel curve
    const getStrokeForChannel = (id: CurveChannelId, baseStroke: string) => {
      if (!isLight) return baseStroke;
      if (id === 'master') return '#221f1b';
      if (id === 'red') return '#be3f35';
      if (id === 'green') return '#288246';
      return '#2d62ba';
    };

    const drawSpline = (chId: CurveChannelId, stroke: string, alpha: number, width: number) => {
      const lut = evaluateMonotoneSpline256(curves[chId]);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * w;
        const y = (1 - lut[i]) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const meta of CHANNEL_META) {
      if (meta.id !== channel) {
        drawSpline(meta.id, getStrokeForChannel(meta.id, meta.stroke), 0.28, 1.1);
      }
    }

    const activeMeta = CHANNEL_META.find((m) => m.id === channel)!;
    const activeStroke = getStrokeForChannel(activeMeta.id, activeMeta.stroke);
    drawSpline(channel, activeStroke, 1.0, 1.8);

    // 4. Draw Control Knots
    activePoints.forEach(([px, py], idx) => {
      const cx = px * w;
      const cy = (1 - py) * h;
      ctx.beginPath();
      ctx.arc(cx, cy, idx === dragIdx ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = idx === dragIdx ? (isLight ? '#a83e30' : '#c9964c') : (isLight ? '#faf7f1' : '#141416');
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = activeStroke;
      ctx.stroke();
    });
  }, [curves, channel, histogram, activePoints, dragIdx, isLight]);

  const getNormCoords = (clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    return [x, y];
  };

  const findNearestPoint = (nx: number, ny: number): number => {
    let best = -1;
    let bestDist = 0.055;
    activePoints.forEach(([px, py], idx) => {
      const d = Math.hypot(px - nx, py - ny);
      if (d < bestDist) {
        bestDist = d;
        best = idx;
      }
    });
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    const [nx, ny] = getNormCoords(e.clientX, e.clientY);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    const hit = findNearestPoint(nx, ny);
    if (hit !== -1) {
      setDragIdx(hit);
      return;
    }

    // Insert new knot & sort by X
    if (activePoints.length >= 12) return;
    const knot: [number, number] = [nx, ny];
    const nextPts: Array<[number, number]> = [...activePoints, knot].sort((a, b) => a[0] - b[0]);
    const insertedIdx = nextPts.findIndex(([px, py]) => Math.abs(px - nx) < 1e-5 && Math.abs(py - ny) < 1e-5);
    onChange({ ...curves, [channel]: nextPts });
    setDragIdx(insertedIdx >= 0 ? insertedIdx : null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [nx, ny] = getNormCoords(e.clientX, e.clientY);
    setHoverReadout(`IN ${Math.round(nx * 255)} / OUT ${Math.round(ny * 255)}`);

    if (dragIdx === null || e.buttons !== 1) return;
    const pts = [...activePoints];
    if (!pts[dragIdx]) return;

    // Constrain X strictly between adjacent knots so curve stays single-valued
    const minX = dragIdx === 0 ? 0 : pts[dragIdx - 1][0] + 0.015;
    const maxX = dragIdx === pts.length - 1 ? 1 : pts[dragIdx + 1][0] - 0.015;
    const clampedX = dragIdx === 0 ? 0 : dragIdx === pts.length - 1 ? 1 : Math.max(minX, Math.min(maxX, nx));
    pts[dragIdx] = [clampedX, ny];
    onChange({ ...curves, [channel]: pts });
  };

  const handleDeleteKnot = (clientX: number, clientY: number) => {
    const [nx, ny] = getNormCoords(clientX, clientY);
    const hit = findNearestPoint(nx, ny);
    if (hit > 0 && hit < activePoints.length - 1) {
      const nextPts = activePoints.filter((_, i) => i !== hit);
      onChange({ ...curves, [channel]: nextPts });
      setDragIdx(null);
    }
  };

  return (
    <div className="cl-curve-box">
      <div className="cl-curve-tabs">
        {CHANNEL_META.map((m) => {
          const isEdited = curves[m.id].length > 2 ||
            Math.abs(curves[m.id][0][1]) > 0.005 ||
            Math.abs(curves[m.id][curves[m.id].length - 1][1] - 1) > 0.005;
          return (
            <button
              key={m.id}
              className={`cl-curve-tab ch-${m.id} ${channel === m.id ? 'is-active' : ''} ${isEdited ? 'is-dirty' : ''}`}
              onClick={() => setChannel(m.id)}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="cl-curve-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={268}
          height={220}
          className="cl-curve-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDragIdx(null)}
          onPointerCancel={() => setDragIdx(null)}
          onPointerLeave={() => {
            if (dragIdx === null) {
              setHoverReadout('');
            }
          }}
          onDoubleClick={(e) => handleDeleteKnot(e.clientX, e.clientY)}
          onContextMenu={(e) => {
            e.preventDefault();
            handleDeleteKnot(e.clientX, e.clientY);
          }}
        />
      </div>

      <div className="cl-curve-foot">
        <span className="cl-mono-xs">{hoverReadout || '单击加点 · 双击删点'}</span>
        <div className="cl-curve-links">
          <button
            className="cl-mini-link"
            onClick={() =>
              onChange({
                ...curves,
                [channel]: [[0, 0], [1, 1]] as Array<[number, number]>,
              })
            }
          >
            重置当前通道
          </button>
          <button className="cl-mini-link" onClick={() => onChange(createIdentityCurves())}>
            全部归零
          </button>
        </div>
      </div>
    </div>
  );
};
