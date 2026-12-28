import React, { useRef, useState } from 'react';
import { resolveCropTargetAspect } from '../engine/colorMath';
import type { CropGeometryConfig } from '../types';

export type CropGuideStyle = 'thirds' | 'golden' | 'diagonal';

type DragHandleKind = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'ruler';

export interface CropStageOverlayProps {
  geometry: CropGeometryConfig;
  uprightAspect: number;
  displayScale: number;
  rulerActive: boolean;
  guideStyle: CropGuideStyle;
  isRotatingSlider?: boolean;
  onChangeGeometry: (updater: (prev: CropGeometryConfig) => CropGeometryConfig) => void;
  onFinishRuler: (appliedDeltaDeg: number) => void;
}

const MIN_CROP_SPAN = 0.06;

export const CropStageOverlay: React.FC<CropStageOverlayProps> = ({
  geometry,
  uprightAspect,
  displayScale,
  rulerActive,
  guideStyle,
  isRotatingSlider = false,
  onChangeGeometry,
  onFinishRuler,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeDrag, setActiveDrag] = useState<DragHandleKind | null>(null);
  const [rulerLine, setRulerLine] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const dragOriginRef = useRef<{
    kind: DragHandleKind;
    startNx: number;
    startNy: number;
    startCrop: { x: number; y: number; w: number; h: number };
    lockedRel: number | null; // required normalized (cropW / cropH) = targetAspect / uprightAspect
  } | null>(null);

  const safeScale = Math.max(0.12, displayScale || 1);
  const invScale = 1 / safeScale;

  const clientToNormalized = (clientX: number, clientY: number): [number, number] => {
    const el = rootRef.current;
    if (!el) return [0.5, 0.5];
    const rect = el.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    return [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))];
  };

  const beginDrag = (kind: DragHandleKind, e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    rootRef.current?.setPointerCapture(e.pointerId);
    const [nx, ny] = clientToNormalized(e.clientX, e.clientY);

    if (kind === 'ruler') {
      setActiveDrag('ruler');
      setRulerLine({ x1: nx, y1: ny, x2: nx, y2: ny });
      dragOriginRef.current = {
        kind: 'ruler',
        startNx: nx,
        startNy: ny,
        startCrop: { x: geometry.cropX, y: geometry.cropY, w: geometry.cropW, h: geometry.cropH },
        lockedRel: null,
      };
      return;
    }

    const targetAspect = resolveCropTargetAspect(
      geometry.aspectPreset,
      uprightAspect,
      geometry.aspectPortrait
    );
    const lockedRel = targetAspect ? targetAspect / Math.max(0.05, uprightAspect) : null;

    setActiveDrag(kind);
    dragOriginRef.current = {
      kind,
      startNx: nx,
      startNy: ny,
      startCrop: {
        x: geometry.cropX,
        y: geometry.cropY,
        w: geometry.cropW,
        h: geometry.cropH,
      },
      lockedRel,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const orig = dragOriginRef.current;
    if (!orig) return;
    e.stopPropagation();

    const [nx, ny] = clientToNormalized(e.clientX, e.clientY);

    if (orig.kind === 'ruler') {
      setRulerLine((prev) => (prev ? { ...prev, x2: nx, y2: ny } : null));
      return;
    }

    const dx = nx - orig.startNx;
    const dy = ny - orig.startNy;
    const sc = orig.startCrop;
    const rel = orig.lockedRel;

    if (orig.kind === 'move') {
      const nextX = Math.max(0, Math.min(1 - sc.w, sc.x + dx));
      const nextY = Math.max(0, Math.min(1 - sc.h, sc.y + dy));
      onChangeGeometry((g) => ({ ...g, cropX: nextX, cropY: nextY }));
      return;
    }

    let nextX = sc.x;
    let nextY = sc.y;
    let nextW = sc.w;
    let nextH = sc.h;

    if (!rel) {
      // Unconstrained free-form resize
      let left = sc.x;
      let right = sc.x + sc.w;
      let top = sc.y;
      let bottom = sc.y + sc.h;

      if (orig.kind.includes('w')) {
        left = Math.max(0, Math.min(right - MIN_CROP_SPAN, sc.x + dx));
      }
      if (orig.kind.includes('e')) {
        right = Math.min(1, Math.max(left + MIN_CROP_SPAN, sc.x + sc.w + dx));
      }
      if (orig.kind.includes('n')) {
        top = Math.max(0, Math.min(bottom - MIN_CROP_SPAN, sc.y + dy));
      }
      if (orig.kind.includes('s')) {
        bottom = Math.min(1, Math.max(top + MIN_CROP_SPAN, sc.y + sc.h + dy));
      }

      nextX = left;
      nextY = top;
      nextW = right - left;
      nextH = bottom - top;
    } else {
      // Exact aspect-ratio locked resize (cropW / cropH === rel)
      const minW = rel >= 1 ? MIN_CROP_SPAN * rel : MIN_CROP_SPAN;
      const isCorner = orig.kind.length === 2;

      if (isCorner) {
        const anchorRight = orig.kind.includes('w');
        const anchorBottom = orig.kind.includes('n');
        const ax = anchorRight ? sc.x + sc.w : sc.x;
        const ay = anchorBottom ? sc.y + sc.h : sc.y;

        const availW = anchorRight ? ax : 1 - ax;
        const availH = anchorBottom ? ay : 1 - ay;
        const maxW = Math.min(availW, availH * rel);

        const rawW = anchorRight ? ax - nx : nx - ax;
        const rawH = anchorBottom ? ay - ny : ny - ay;
        const projectedW = (rawW + rawH * rel) * 0.5;
        const clampedW = Math.max(Math.min(minW, maxW), Math.min(maxW, projectedW));
        const clampedH = clampedW / rel;

        nextW = clampedW;
        nextH = clampedH;
        nextX = anchorRight ? ax - clampedW : ax;
        nextY = anchorBottom ? ay - clampedH : ay;
      } else if (orig.kind === 'e' || orig.kind === 'w') {
        const anchorRight = orig.kind === 'w';
        const ax = anchorRight ? sc.x + sc.w : sc.x;
        const midY = sc.y + sc.h * 0.5;
        const availW = anchorRight ? ax : 1 - ax;
        const availHalfH = Math.min(midY, 1 - midY);
        const maxW = Math.min(availW, availHalfH * 2 * rel);
        const rawW = anchorRight ? ax - nx : nx - ax;
        const clampedW = Math.max(Math.min(minW, maxW), Math.min(maxW, rawW));
        const clampedH = clampedW / rel;

        nextW = clampedW;
        nextH = clampedH;
        nextX = anchorRight ? ax - clampedW : ax;
        nextY = Math.max(0, Math.min(1 - clampedH, midY - clampedH * 0.5));
      } else {
        const anchorBottom = orig.kind === 'n';
        const ay = anchorBottom ? sc.y + sc.h : sc.y;
        const midX = sc.x + sc.w * 0.5;
        const availH = anchorBottom ? ay : 1 - ay;
        const availHalfW = Math.min(midX, 1 - midX);
        const maxH = Math.min(availH, (availHalfW * 2) / rel);
        const rawH = anchorBottom ? ay - ny : ny - ay;
        const minH = minW / rel;
        const clampedH = Math.max(Math.min(minH, maxH), Math.min(maxH, rawH));
        const clampedW = clampedH * rel;

        nextW = clampedW;
        nextH = clampedH;
        nextX = Math.max(0, Math.min(1 - clampedW, midX - clampedW * 0.5));
        nextY = anchorBottom ? ay - clampedH : ay;
      }
    }

    onChangeGeometry((g) => ({
      ...g,
      cropX: nextX,
      cropY: nextY,
      cropW: nextW,
      cropH: nextH,
    }));
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const orig = dragOriginRef.current;
    if (!orig) return;
    e.stopPropagation();

    if (orig.kind === 'ruler' && rulerLine) {
      const dx = (rulerLine.x2 - rulerLine.x1) * uprightAspect;
      const dy = rulerLine.y2 - rulerLine.y1;
      const len = Math.hypot(dx, dy);
      setRulerLine(null);
      dragOriginRef.current = null;
      setActiveDrag(null);
      if (len >= 0.02) {
        let lineDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (lineDeg <= -90) lineDeg += 180;
        if (lineDeg > 90) lineDeg -= 180;
        const deltaDeg =
          Math.abs(lineDeg) <= 45
            ? -lineDeg
            : -(lineDeg > 0 ? lineDeg - 90 : lineDeg + 90);
        const roundedDelta = Math.round(deltaDeg * 100) / 100;
        onChangeGeometry((g) => ({
          ...g,
          straighten: Math.max(-45, Math.min(45, Math.round((g.straighten + roundedDelta) * 10) / 10)),
        }));
        onFinishRuler(roundedDelta);
      }
      return;
    }

    dragOriginRef.current = null;
    setActiveDrag(null);
  };

  // Compute live ruler preview angle label
  let rulerAngleLabel = '';
  if (rulerLine) {
    const dx = (rulerLine.x2 - rulerLine.x1) * uprightAspect;
    const dy = rulerLine.y2 - rulerLine.y1;
    if (Math.hypot(dx, dy) >= 0.015) {
      let lineDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (lineDeg <= -90) lineDeg += 180;
      if (lineDeg > 90) lineDeg -= 180;
      const deltaDeg =
        Math.abs(lineDeg) <= 45 ? -lineDeg : -(lineDeg > 0 ? lineDeg - 90 : lineDeg + 90);
      rulerAngleLabel = `${deltaDeg >= 0 ? '+' : ''}${deltaDeg.toFixed(1)}°`;
    }
  }

  const showDenseLevelGrid = isRotatingSlider || activeDrag === 'ruler';
  const borderPx = Math.max(1, 1.5 * invScale);
  const cornerLenPx = 16 * invScale;
  const cornerThickPx = 2.8 * invScale;
  const hitPadPx = 12 * invScale;

  const cxPct = geometry.cropX * 100;
  const cyPct = geometry.cropY * 100;
  const cwPct = geometry.cropW * 100;
  const chPct = geometry.cropH * 100;

  return (
    <div
      ref={rootRef}
      className={`cl-crop-stage-overlay ${rulerActive ? 'is-ruler' : ''}`}
      onPointerDown={rulerActive ? (e) => beginDrag('ruler', e) : undefined}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* 4 Exterior Darkened Matte Masks */}
      <div
        className="cl-crop-matte"
        style={{ left: 0, top: 0, width: '100%', height: `${cyPct}%` }}
      />
      <div
        className="cl-crop-matte"
        style={{
          left: 0,
          top: `${cyPct + chPct}%`,
          width: '100%',
          height: `${Math.max(0, 100 - (cyPct + chPct))}%`,
        }}
      />
      <div
        className="cl-crop-matte"
        style={{ left: 0, top: `${cyPct}%`, width: `${cxPct}%`, height: `${chPct}%` }}
      />
      <div
        className="cl-crop-matte"
        style={{
          left: `${cxPct + cwPct}%`,
          top: `${cyPct}%`,
          width: `${Math.max(0, 100 - (cxPct + cwPct))}%`,
          height: `${chPct}%`,
        }}
      />

      {/* Active Crop Frame */}
      <div
        className="cl-crop-box"
        style={{
          left: `${cxPct}%`,
          top: `${cyPct}%`,
          width: `${cwPct}%`,
          height: `${chPct}%`,
          boxShadow: `inset 0 0 0 ${borderPx}px rgba(224, 181, 109, 0.92)`,
          cursor: rulerActive ? 'crosshair' : activeDrag === 'move' ? 'grabbing' : 'grab',
        }}
        onPointerDown={!rulerActive ? (e) => beginDrag('move', e) : undefined}
      >
        {/* Composition Guides SVG inside Crop Frame */}
        <svg
          className="cl-crop-guides-svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {showDenseLevelGrid ? (
            <>
              {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((pos) => (
                <React.Fragment key={pos}>
                  <line
                    x1={pos}
                    y1={0}
                    x2={pos}
                    y2={100}
                    stroke={pos === 50 ? 'rgba(224, 181, 109, 0.62)' : 'rgba(255, 248, 236, 0.28)'}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={0}
                    y1={pos}
                    x2={100}
                    y2={pos}
                    stroke={pos === 50 ? 'rgba(224, 181, 109, 0.62)' : 'rgba(255, 248, 236, 0.28)'}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                </React.Fragment>
              ))}
            </>
          ) : guideStyle === 'golden' ? (
            <>
              {[38.2, 61.8].map((pos) => (
                <React.Fragment key={pos}>
                  <line
                    x1={pos}
                    y1={0}
                    x2={pos}
                    y2={100}
                    stroke="rgba(255, 248, 236, 0.36)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={0}
                    y1={pos}
                    x2={100}
                    y2={pos}
                    stroke="rgba(255, 248, 236, 0.36)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                </React.Fragment>
              ))}
            </>
          ) : guideStyle === 'diagonal' ? (
            <>
              <line
                x1={0}
                y1={0}
                x2={100}
                y2={100}
                stroke="rgba(255, 248, 236, 0.34)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={100}
                y1={0}
                x2={0}
                y2={100}
                stroke="rgba(255, 248, 236, 0.34)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </>
          ) : (
            <>
              {[33.333, 66.667].map((pos) => (
                <React.Fragment key={pos}>
                  <line
                    x1={pos}
                    y1={0}
                    x2={pos}
                    y2={100}
                    stroke="rgba(255, 248, 236, 0.38)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={0}
                    y1={pos}
                    x2={100}
                    y2={pos}
                    stroke="rgba(255, 248, 236, 0.38)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                </React.Fragment>
              ))}
            </>
          )}
        </svg>

        {/* 8 Precision Resize Handles (hidden while drawing 2-point horizon ruler) */}
        {!rulerActive && (
          <>
            {(
              [
                ['nw', { top: -hitPadPx * 0.5, left: -hitPadPx * 0.5, cursor: 'nwse-resize' }],
                ['ne', { top: -hitPadPx * 0.5, right: -hitPadPx * 0.5, cursor: 'nesw-resize' }],
                ['se', { bottom: -hitPadPx * 0.5, right: -hitPadPx * 0.5, cursor: 'nwse-resize' }],
                ['sw', { bottom: -hitPadPx * 0.5, left: -hitPadPx * 0.5, cursor: 'nesw-resize' }],
              ] as Array<[DragHandleKind, React.CSSProperties]>
            ).map(([hId, posStyle]) => (
              <div
                key={hId}
                className={`cl-crop-handle is-${hId}`}
                style={{
                  ...posStyle,
                  width: cornerLenPx + hitPadPx,
                  height: cornerLenPx + hitPadPx,
                }}
                onPointerDown={(e) => beginDrag(hId, e)}
              >
                <span
                  className="cl-crop-corner-bar"
                  style={{
                    width: cornerLenPx,
                    height: cornerLenPx,
                    borderColor: '#e8c17d',
                    borderStyle: 'solid',
                    borderTopWidth: hId.includes('n') ? cornerThickPx : 0,
                    borderBottomWidth: hId.includes('s') ? cornerThickPx : 0,
                    borderLeftWidth: hId.includes('w') ? cornerThickPx : 0,
                    borderRightWidth: hId.includes('e') ? cornerThickPx : 0,
                  }}
                />
              </div>
            ))}

            {(
              [
                [
                  'n',
                  {
                    top: -hitPadPx * 0.5,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: cornerLenPx * 1.6,
                    height: hitPadPx,
                    cursor: 'ns-resize',
                  },
                  { width: cornerLenPx * 1.2, height: cornerThickPx },
                ],
                [
                  's',
                  {
                    bottom: -hitPadPx * 0.5,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: cornerLenPx * 1.6,
                    height: hitPadPx,
                    cursor: 'ns-resize',
                  },
                  { width: cornerLenPx * 1.2, height: cornerThickPx },
                ],
                [
                  'w',
                  {
                    left: -hitPadPx * 0.5,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: hitPadPx,
                    height: cornerLenPx * 1.6,
                    cursor: 'ew-resize',
                  },
                  { width: cornerThickPx, height: cornerLenPx * 1.2 },
                ],
                [
                  'e',
                  {
                    right: -hitPadPx * 0.5,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: hitPadPx,
                    height: cornerLenPx * 1.6,
                    cursor: 'ew-resize',
                  },
                  { width: cornerThickPx, height: cornerLenPx * 1.2 },
                ],
              ] as Array<[DragHandleKind, React.CSSProperties, React.CSSProperties]>
            ).map(([hId, boxStyle, barStyle]) => (
              <div
                key={hId}
                className={`cl-crop-edge-handle is-${hId}`}
                style={boxStyle}
                onPointerDown={(e) => beginDrag(hId, e)}
              >
                <span className="cl-crop-edge-bar" style={barStyle} />
              </div>
            ))}
          </>
        )}
      </div>

      {/* Live 2-Point Horizon Leveling Ruler Line */}
      {rulerLine && (
        <>
          <svg
            className="cl-crop-ruler-svg"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              x1={rulerLine.x1 * 1000}
              y1={rulerLine.y1 * 1000}
              x2={rulerLine.x2 * 1000}
              y2={rulerLine.y2 * 1000}
              stroke="#e8c17d"
              strokeWidth={2}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {rulerAngleLabel && (
            <div
              className="cl-crop-ruler-badge"
              style={{
                left: `${((rulerLine.x1 + rulerLine.x2) * 50).toFixed(2)}%`,
                top: `${((rulerLine.y1 + rulerLine.y2) * 50).toFixed(2)}%`,
                transform: `translate(-50%, -140%) scale(${invScale})`,
              }}
            >
              校正 {rulerAngleLabel}
            </div>
          )}
        </>
      )}
    </div>
  );
};

