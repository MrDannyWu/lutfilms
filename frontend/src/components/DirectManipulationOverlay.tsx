import React, { useRef, useState } from 'react';
import type { DodgeBurnConfig, LocalMaskLayer } from '../types';

export interface BrushReticleState {
  active: boolean;
  kind: 'add' | 'erase' | 'dodge' | 'burn';
  /** Outer radius expressed as fraction of min(photoW, photoH) */
  radiusMinSideNorm: number;
  /** Inner 100%-hardness core ratio in [0.05 .. 0.96] */
  innerCoreRatio: number;
  pointerX: number;
  pointerY: number;
  visible: boolean;
}

export interface DirectManipulationOverlayProps {
  /** Normalized sub-rectangle [0..1] of the graded photo inside displayCanvas (handles framed & unframed) */
  photoRect: { x: number; y: number; w: number; h: number };
  /** True aspect ratio (W / H) of the graded unframed photo */
  photoAspect: number;
  displayScale: number;

  // 1. Live Dual-Ring Feather Brush Cursor
  brushReticle: BrushReticleState;

  // 2. Active Multi-Layer Local Mask Handle (Linear Gradient or Rotatable Radial Ellipse)
  activeLocalMask: LocalMaskLayer | null;
  showLocalMaskHandles: boolean;
  onUpdateLocalMask: (updater: (prev: LocalMaskLayer) => LocalMaskLayer) => void;

  // 3. GND Graduated ND Filter On-Canvas Handle (01 显影)
  gndVisible: boolean;
  gndSliderActive: boolean;
  dodgeBurn: DodgeBurnConfig | null;
  onUpdateDodgeBurn: (updater: (prev: DodgeBurnConfig) => DodgeBurnConfig) => void;

  // 4. Scheimpflug Tilt-Shift Focal Plane Handle (04 质感)
  tiltVisible: boolean;
  tiltSliderActive: boolean;
  tiltShiftY: number;     // 5..95
  tiltShiftWidth: number; // 8..65
  tiltShiftAngle: number; // -45..45
  onUpdateTiltShift: (patch: {
    tiltShiftY?: number;
    tiltShiftWidth?: number;
    tiltShiftAngle?: number;
  }) => void;
}

type DragTarget =
  | 'lm-lin-start'
  | 'lm-lin-end'
  | 'lm-lin-mid'
  | 'lm-rad-center'
  | 'lm-rad-rx'
  | 'lm-rad-ry'
  | 'lm-rad-rot'
  | 'gnd-pos'
  | 'gnd-rot'
  | 'gnd-soft'
  | 'tilt-pos'
  | 'tilt-rot'
  | 'tilt-width';

export const DirectManipulationOverlay: React.FC<DirectManipulationOverlayProps> = ({
  photoRect,
  photoAspect,
  displayScale,
  brushReticle,
  activeLocalMask,
  showLocalMaskHandles,
  onUpdateLocalMask,
  gndVisible,
  gndSliderActive,
  dodgeBurn,
  onUpdateDodgeBurn,
  tiltVisible,
  tiltSliderActive,
  tiltShiftY,
  tiltShiftWidth,
  tiltShiftAngle,
  onUpdateTiltShift,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<DragTarget | null>(null);
  const [hoveringHandle, setHoveringHandle] = useState<boolean>(false);

  const dragStartRef = useRef<{
    target: DragTarget;
    startNx: number;
    startNy: number;
    linStart: [number, number];
    linEnd: [number, number];
    radCenter: [number, number];
    radAngle: number;
  } | null>(null);

  const safeAspect = Math.max(0.15, photoAspect || 1.5);
  const svgW = safeAspect * 1000;
  const svgH = 1000;
  const minSideSvg = Math.min(svgW, svgH);

  // Convert screen scale into SVG viewBox units so pins & strokes stay constant screen-pixel size!
  const getSvgUnitsPerScreenPx = (): number => {
    const el = boxRef.current;
    if (!el) return 1.5 / Math.max(0.15, displayScale);
    const rect = el.getBoundingClientRect();
    return svgH / Math.max(40, rect.height);
  };
  const uPx = getSvgUnitsPerScreenPx();

  const clientToPhotoNorm = (clientX: number, clientY: number): [number, number] => {
    const el = boxRef.current;
    if (!el) return [0.5, 0.5];
    const rect = el.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    return [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))];
  };

  const startHandleDrag = (target: DragTarget, e: React.PointerEvent<SVGElement>) => {
    e.stopPropagation();
    e.preventDefault();
    boxRef.current?.setPointerCapture(e.pointerId);
    const [nx, ny] = clientToPhotoNorm(e.clientX, e.clientY);
    setDragging(target);
    dragStartRef.current = {
      target,
      startNx: nx,
      startNy: ny,
      linStart: activeLocalMask?.linearStart ?? [0.5, 0.15],
      linEnd: activeLocalMask?.linearEnd ?? [0.5, 0.55],
      radCenter: activeLocalMask?.radialCenter ?? [0.5, 0.5],
      radAngle: activeLocalMask?.radialAngle ?? 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds) return;
    e.stopPropagation();
    const [nx, ny] = clientToPhotoNorm(e.clientX, e.clientY);
    const dx = nx - ds.startNx;
    const dy = ny - ds.startNy;

    switch (ds.target) {
      case 'lm-lin-start': {
        onUpdateLocalMask((m) => ({
          ...m,
          linearStart: [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))],
        }));
        break;
      }
      case 'lm-lin-end': {
        onUpdateLocalMask((m) => ({
          ...m,
          linearEnd: [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))],
        }));
        break;
      }
      case 'lm-lin-mid': {
        const nextSx = Math.max(0, Math.min(1, ds.linStart[0] + dx));
        const nextSy = Math.max(0, Math.min(1, ds.linStart[1] + dy));
        const nextEx = Math.max(0, Math.min(1, ds.linEnd[0] + dx));
        const nextEy = Math.max(0, Math.min(1, ds.linEnd[1] + dy));
        onUpdateLocalMask((m) => ({
          ...m,
          linearStart: [nextSx, nextSy],
          linearEnd: [nextEx, nextEy],
        }));
        break;
      }
      case 'lm-rad-center': {
        const cx = Math.max(0, Math.min(1, ds.radCenter[0] + dx));
        const cy = Math.max(0, Math.min(1, ds.radCenter[1] + dy));
        onUpdateLocalMask((m) => ({ ...m, radialCenter: [cx, cy] }));
        break;
      }
      case 'lm-rad-rx':
      case 'lm-rad-ry': {
        if (!activeLocalMask) break;
        const cx = activeLocalMask.radialCenter[0];
        const cy = activeLocalMask.radialCenter[1];
        const angRad = ((activeLocalMask.radialAngle ?? 0) * Math.PI) / 180;
        const dpX = (nx - cx) * safeAspect;
        const dpY = ny - cy;
        const ca = Math.cos(angRad);
        const sa = Math.sin(angRad);
        const localX = dpX * ca + dpY * sa;
        const localY = -dpX * sa + dpY * ca;
        if (ds.target === 'lm-rad-rx') {
          const rx = Math.max(0.03, Math.min(1.15, Math.abs(localX) / safeAspect));
          onUpdateLocalMask((m) => ({ ...m, radialRx: Math.round(rx * 1000) / 1000 }));
        } else {
          const ry = Math.max(0.03, Math.min(1.15, Math.abs(localY)));
          onUpdateLocalMask((m) => ({ ...m, radialRy: Math.round(ry * 1000) / 1000 }));
        }
        break;
      }
      case 'lm-rad-rot': {
        if (!activeLocalMask) break;
        const cx = activeLocalMask.radialCenter[0] * safeAspect;
        const cy = activeLocalMask.radialCenter[1];
        // Stem handle is at local North (0, -ry), so angle 0 corresponds to atan2(px - cx, -(py - cy))
        const px = nx * safeAspect;
        const deg = (Math.atan2(px - cx, -(ny - cy)) * 180) / Math.PI;
        onUpdateLocalMask((m) => ({ ...m, radialAngle: Math.round(deg * 10) / 10 }));
        break;
      }
      case 'gnd-pos': {
        const pos = Math.max(5, Math.min(95, Math.round(ny * 100)));
        onUpdateDodgeBurn((db) => ({ ...db, enabled: true, gndEnabled: true, gndPosition: pos }));
        break;
      }
      case 'gnd-rot': {
        if (!dodgeBurn) break;
        const cy = dodgeBurn.gndPosition / 100;
        const px = (nx - 0.5) * safeAspect;
        const py = ny - cy;
        // Horizon line vector at gndAngle is (cos(a), -sin(a)) in shader UV -> angle = atan2(-py, px)
        let deg = (Math.atan2(-py, px) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
        const clamped = Math.max(-90, Math.min(90, Math.round(deg)));
        onUpdateDodgeBurn((db) => ({ ...db, gndAngle: clamped }));
        break;
      }
      case 'gnd-soft': {
        if (!dodgeBurn) break;
        const cy = dodgeBurn.gndPosition / 100;
        const ang = (dodgeBurn.gndAngle * Math.PI) / 180;
        const dist = Math.abs((nx - 0.5) * Math.sin(ang) + (ny - cy) * Math.cos(ang));
        const soft = Math.max(4, Math.min(90, Math.round((dist / 0.45) * 100)));
        onUpdateDodgeBurn((db) => ({ ...db, gndSoftness: soft }));
        break;
      }
      case 'tilt-pos': {
        const ty = Math.max(5, Math.min(95, Math.round(ny * 100)));
        onUpdateTiltShift({ tiltShiftY: ty });
        break;
      }
      case 'tilt-rot': {
        const cy = tiltShiftY / 100;
        const px = (nx - 0.5) * safeAspect;
        const py = ny - cy;
        // Plane axis tangent in shader is (cos(a), sin(a))
        let deg = (Math.atan2(py, px) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
        const clamped = Math.max(-45, Math.min(45, Math.round(deg * 10) / 10));
        onUpdateTiltShift({ tiltShiftAngle: clamped });
        break;
      }
      case 'tilt-width': {
        const cy = tiltShiftY / 100;
        const ang = (tiltShiftAngle * Math.PI) / 180;
        const dPlane = Math.abs(-(nx - 0.5) * Math.sin(ang) + (ny - cy) * Math.cos(ang));
        const widthPct = Math.max(8, Math.min(65, Math.round((dPlane / 0.42) * 100)));
        onUpdateTiltShift({ tiltShiftWidth: widthPct });
        break;
      }
    }
  };

  const finishHandleDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    e.stopPropagation();
    dragStartRef.current = null;
    setDragging(null);
  };

  const hasLinearMaskHandle =
    showLocalMaskHandles &&
    activeLocalMask !== null &&
    activeLocalMask.enabled &&
    activeLocalMask.type === 'linear' &&
    !brushReticle.active;

  const hasRadialMaskHandle =
    showLocalMaskHandles &&
    activeLocalMask !== null &&
    activeLocalMask.enabled &&
    activeLocalMask.type === 'radial' &&
    !brushReticle.active;

  const showGnd = gndVisible && Boolean(dodgeBurn?.enabled && dodgeBurn?.gndEnabled) && !brushReticle.active;
  const showTilt = tiltVisible && !brushReticle.active;

  if (!brushReticle.active && !hasLinearMaskHandle && !hasRadialMaskHandle && !showGnd && !showTilt) {
    return null;
  }

  const gndOpaque = gndSliderActive || dragging?.startsWith('gnd-') || hoveringHandle;
  const tiltOpaque = tiltSliderActive || dragging?.startsWith('tilt-') || hoveringHandle;

  const pinR = 6.2 * uPx;
  const subPinR = 4.8 * uPx;
  const hitR = 13 * uPx;
  const strokeMain = 1.5 * uPx;
  const strokeSub = 1.1 * uPx;
  const dashMain = `${7 * uPx} ${5 * uPx}`;
  const dashSub = `${3.5 * uPx} ${4.5 * uPx}`;

  return (
    <div
      ref={boxRef}
      className="cl-dm-overlay-stage"
      style={{
        left: `${photoRect.x * 100}%`,
        top: `${photoRect.y * 100}%`,
        width: `${photoRect.w * 100}%`,
        height: `${photoRect.h * 100}%`,
        pointerEvents: dragging ? 'auto' : 'none',
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={finishHandleDrag}
      onPointerCancel={finishHandleDrag}
    >
      <svg
        className="cl-dm-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        preserveAspectRatio="none"
      >
        {/* ==================== 1. LOCAL MASK: LINEAR GRADIENT HANDLE ==================== */}
        {hasLinearMaskHandle && activeLocalMask && (() => {
          const sx = activeLocalMask.linearStart[0] * svgW;
          const sy = activeLocalMask.linearStart[1] * svgH;
          const ex = activeLocalMask.linearEnd[0] * svgW;
          const ey = activeLocalMask.linearEnd[1] * svgH;
          const mx = (sx + ex) * 0.5;
          const my = (sy + ey) * 0.5;
          const vx = ex - sx;
          const vy = ey - sy;
          const vLen = Math.max(1e-3, Math.hypot(vx, vy));
          const tx = (-vy / vLen) * 2400;
          const ty = (vx / vLen) * 2400;

          return (
            <g
              className="cl-dm-handle-group"
              onPointerEnter={() => setHoveringHandle(true)}
              onPointerLeave={() => setHoveringHandle(false)}
            >
              {/* Start 100% boundary line */}
              <line
                x1={sx - tx}
                y1={sy - ty}
                x2={sx + tx}
                y2={sy + ty}
                stroke="rgba(232, 193, 125, 0.52)"
                strokeWidth={strokeSub}
                strokeDasharray={dashSub}
              />
              {/* Center 50% horizon line */}
              <line
                x1={mx - tx}
                y1={my - ty}
                x2={mx + tx}
                y2={my + ty}
                stroke="rgba(232, 193, 125, 0.92)"
                strokeWidth={strokeMain}
                strokeDasharray={dashMain}
              />
              {/* End 0% boundary line */}
              <line
                x1={ex - tx}
                y1={ey - ty}
                x2={ex + tx}
                y2={ey + ty}
                stroke="rgba(232, 193, 125, 0.42)"
                strokeWidth={strokeSub}
                strokeDasharray={dashSub}
              />
              {/* Spine connecting Start -> Mid -> End */}
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke="rgba(232, 193, 125, 0.85)"
                strokeWidth={strokeSub}
              />

              {/* Start Pin (100% Full Strength) */}
              <g
                className="cl-dm-pin"
                style={{ pointerEvents: 'all', cursor: 'grab' }}
                onPointerDown={(e) => startHandleDrag('lm-lin-start', e)}
              >
                <circle cx={sx} cy={sy} r={hitR} fill="transparent" />
                <circle cx={sx} cy={sy} r={subPinR} fill="#e8c17d" stroke="#141311" strokeWidth={strokeSub} />
              </g>

              {/* Center Translate Pin */}
              <g
                className="cl-dm-pin"
                style={{ pointerEvents: 'all', cursor: 'move' }}
                onPointerDown={(e) => startHandleDrag('lm-lin-mid', e)}
              >
                <circle cx={mx} cy={my} r={hitR} fill="transparent" />
                <circle cx={mx} cy={my} r={pinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
                <circle cx={mx} cy={my} r={pinR * 0.42} fill="#e8c17d" />
              </g>

              {/* End Pin (0% Feather Fade-Out) */}
              <g
                className="cl-dm-pin"
                style={{ pointerEvents: 'all', cursor: 'grab' }}
                onPointerDown={(e) => startHandleDrag('lm-lin-end', e)}
              >
                <circle cx={ex} cy={ey} r={hitR} fill="transparent" />
                <circle cx={ex} cy={ey} r={subPinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
              </g>
            </g>
          );
        })()}

        {/* ==================== 2. LOCAL MASK: ROTATABLE RADIAL ELLIPSE HANDLE ==================== */}
        {hasRadialMaskHandle && activeLocalMask && (() => {
          const cx = activeLocalMask.radialCenter[0] * svgW;
          const cy = activeLocalMask.radialCenter[1] * svgH;
          const rx = Math.max(18, activeLocalMask.radialRx * svgW);
          const ry = Math.max(18, activeLocalMask.radialRy * svgH);
          const innerScale = Math.max(0.05, 1 - (activeLocalMask.radialFeather ?? 58) / 100);
          const rot = activeLocalMask.radialAngle ?? 0;
          const stemY = -ry - 22 * uPx;

          return (
            <g
              className="cl-dm-handle-group"
              transform={`translate(${cx}, ${cy}) rotate(${rot})`}
              onPointerEnter={() => setHoveringHandle(true)}
              onPointerLeave={() => setHoveringHandle(false)}
            >
              {/* Outer 0% Feather Boundary Ellipse */}
              <ellipse
                cx={0}
                cy={0}
                rx={rx}
                ry={ry}
                fill="none"
                stroke="rgba(232, 193, 125, 0.92)"
                strokeWidth={strokeMain}
                strokeDasharray={dashMain}
              />
              {/* Inner 100% Core Ellipse */}
              <ellipse
                cx={0}
                cy={0}
                rx={rx * innerScale}
                ry={ry * innerScale}
                fill="none"
                stroke="rgba(232, 193, 125, 0.44)"
                strokeWidth={strokeSub}
                strokeDasharray={dashSub}
              />
              {/* Rotation Stem */}
              <line
                x1={0}
                y1={-ry}
                x2={0}
                y2={stemY}
                stroke="rgba(232, 193, 125, 0.78)"
                strokeWidth={strokeSub}
              />

              {/* Center Move Pin */}
              <g
                style={{ pointerEvents: 'all', cursor: 'move' }}
                onPointerDown={(e) => startHandleDrag('lm-rad-center', e)}
              >
                <circle cx={0} cy={0} r={hitR} fill="transparent" />
                <circle cx={0} cy={0} r={pinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
                <circle cx={0} cy={0} r={pinR * 0.42} fill="#e8c17d" />
              </g>

              {/* East / West Rx Handles */}
              {[-rx, rx].map((px, i) => (
                <g
                  key={`rx-${i}`}
                  style={{ pointerEvents: 'all', cursor: 'ew-resize' }}
                  onPointerDown={(e) => startHandleDrag('lm-rad-rx', e)}
                >
                  <circle cx={px} cy={0} r={hitR} fill="transparent" />
                  <circle cx={px} cy={0} r={subPinR} fill="#e8c17d" stroke="#141311" strokeWidth={strokeSub} />
                </g>
              ))}

              {/* North / South Ry Handles */}
              {[-ry, ry].map((py, i) => (
                <g
                  key={`ry-${i}`}
                  style={{ pointerEvents: 'all', cursor: 'ns-resize' }}
                  onPointerDown={(e) => startHandleDrag('lm-rad-ry', e)}
                >
                  <circle cx={0} cy={py} r={hitR} fill="transparent" />
                  <circle cx={0} cy={py} r={subPinR} fill="#e8c17d" stroke="#141311" strokeWidth={strokeSub} />
                </g>
              ))}

              {/* Top Rotation Knob */}
              <g
                style={{ pointerEvents: 'all', cursor: 'grab' }}
                onPointerDown={(e) => startHandleDrag('lm-rad-rot', e)}
              >
                <circle cx={0} cy={stemY} r={hitR} fill="transparent" />
                <circle cx={0} cy={stemY} r={subPinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
              </g>
            </g>
          );
        })()}

        {/* ==================== 3. GND FILTER HORIZON HANDLE (AUTO-FADE) ==================== */}
        {showGnd && dodgeBurn && (() => {
          const cy = (dodgeBurn.gndPosition / 100) * svgH;
          const cx = 0.5 * svgW;
          const angRad = (dodgeBurn.gndAngle * Math.PI) / 180;
          const halfSoft = Math.max(0.02, (dodgeBurn.gndSoftness / 100) * 0.45) * svgH;
          // Tangent along horizon in SVG coords
          const tx = Math.cos(angRad);
          const ty = -Math.sin(angRad);
          const nx = Math.sin(angRad);
          const ny = Math.cos(angRad);
          const span = 2200;
          const rotGripDist = Math.min(svgW * 0.32, 340);

          return (
            <g
              className={`cl-dm-autofade ${gndOpaque ? 'is-visible' : 'is-subtle'}`}
              onPointerEnter={() => setHoveringHandle(true)}
              onPointerLeave={() => setHoveringHandle(false)}
            >
              <line
                x1={cx - tx * span}
                y1={cy - ty * span}
                x2={cx + tx * span}
                y2={cy + ty * span}
                stroke="rgba(232, 193, 125, 0.92)"
                strokeWidth={strokeMain}
                strokeDasharray={dashMain}
              />
              {[-halfSoft, halfSoft].map((off, idx) => (
                <line
                  key={`gnd-f-${idx}`}
                  x1={cx + nx * off - tx * span}
                  y1={cy + ny * off - ty * span}
                  x2={cx + nx * off + tx * span}
                  y2={cy + ny * off + ty * span}
                  stroke="rgba(232, 193, 125, 0.42)"
                  strokeWidth={strokeSub}
                  strokeDasharray={dashSub}
                />
              ))}

              {/* Center Horizon Position Pin */}
              <g
                style={{ pointerEvents: 'all', cursor: 'ns-resize' }}
                onPointerDown={(e) => startHandleDrag('gnd-pos', e)}
              >
                <circle cx={cx} cy={cy} r={hitR} fill="transparent" />
                <circle cx={cx} cy={cy} r={pinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
                <circle cx={cx} cy={cy} r={pinR * 0.4} fill="#e8c17d" />
              </g>

              {/* Right Horizon Rotation Knob */}
              <g
                style={{ pointerEvents: 'all', cursor: 'grab' }}
                onPointerDown={(e) => startHandleDrag('gnd-rot', e)}
              >
                <circle cx={cx + tx * rotGripDist} cy={cy + ty * rotGripDist} r={hitR} fill="transparent" />
                <circle
                  cx={cx + tx * rotGripDist}
                  cy={cy + ty * rotGripDist}
                  r={subPinR}
                  fill="#e8c17d"
                  stroke="#141311"
                  strokeWidth={strokeSub}
                />
              </g>

              {/* Feather Width Knob */}
              <g
                style={{ pointerEvents: 'all', cursor: 'ns-resize' }}
                onPointerDown={(e) => startHandleDrag('gnd-soft', e)}
              >
                <circle cx={cx + nx * halfSoft} cy={cy + ny * halfSoft} r={hitR} fill="transparent" />
                <circle
                  cx={cx + nx * halfSoft}
                  cy={cy + ny * halfSoft}
                  r={subPinR * 0.9}
                  fill="#161513"
                  stroke="#e8c17d"
                  strokeWidth={strokeMain}
                />
              </g>
            </g>
          );
        })()}

        {/* ==================== 4. SCHEIMPFLUG TILT-SHIFT FOCAL PLANE HANDLE (AUTO-FADE) ==================== */}
        {showTilt && (() => {
          const cy = (tiltShiftY / 100) * svgH;
          const cx = 0.5 * svgW;
          const angRad = (tiltShiftAngle * Math.PI) / 180;
          const halfBand = Math.max(0.03, (tiltShiftWidth / 100) * 0.42) * svgH;
          const tx = Math.cos(angRad);
          const ty = Math.sin(angRad);
          const nx = -Math.sin(angRad);
          const ny = Math.cos(angRad);
          const span = 2200;
          const rotGripDist = Math.min(svgW * 0.32, 340);

          return (
            <g
              className={`cl-dm-autofade ${tiltOpaque ? 'is-visible' : 'is-subtle'}`}
              onPointerEnter={() => setHoveringHandle(true)}
              onPointerLeave={() => setHoveringHandle(false)}
            >
              {/* Center Focal Axis */}
              <line
                x1={cx - tx * span}
                y1={cy - ty * span}
                x2={cx + tx * span}
                y2={cy + ty * span}
                stroke="rgba(232, 193, 125, 0.90)"
                strokeWidth={strokeMain}
                strokeDasharray={dashMain}
              />
              {/* In-Focus Corridor Boundaries */}
              {[-halfBand, halfBand].map((off, idx) => (
                <line
                  key={`ts-b-${idx}`}
                  x1={cx + nx * off - tx * span}
                  y1={cy + ny * off - ty * span}
                  x2={cx + nx * off + tx * span}
                  y2={cy + ny * off + ty * span}
                  stroke="rgba(232, 193, 125, 0.52)"
                  strokeWidth={strokeSub}
                />
              ))}

              {/* Center Plane Position Pin */}
              <g
                style={{ pointerEvents: 'all', cursor: 'ns-resize' }}
                onPointerDown={(e) => startHandleDrag('tilt-pos', e)}
              >
                <circle cx={cx} cy={cy} r={hitR} fill="transparent" />
                <circle cx={cx} cy={cy} r={pinR} fill="#161513" stroke="#e8c17d" strokeWidth={strokeMain} />
                <circle cx={cx} cy={cy} r={pinR * 0.4} fill="#e8c17d" />
              </g>

              {/* Tilt Rotation Pin */}
              <g
                style={{ pointerEvents: 'all', cursor: 'grab' }}
                onPointerDown={(e) => startHandleDrag('tilt-rot', e)}
              >
                <circle cx={cx + tx * rotGripDist} cy={cy + ty * rotGripDist} r={hitR} fill="transparent" />
                <circle
                  cx={cx + tx * rotGripDist}
                  cy={cy + ty * rotGripDist}
                  r={subPinR}
                  fill="#e8c17d"
                  stroke="#141311"
                  strokeWidth={strokeSub}
                />
              </g>

              {/* Corridor Width Pin */}
              <g
                style={{ pointerEvents: 'all', cursor: 'ns-resize' }}
                onPointerDown={(e) => startHandleDrag('tilt-width', e)}
              >
                <circle cx={cx + nx * halfBand} cy={cy + ny * halfBand} r={hitR} fill="transparent" />
                <circle
                  cx={cx + nx * halfBand}
                  cy={cy + ny * halfBand}
                  r={subPinR * 0.9}
                  fill="#161513"
                  stroke="#e8c17d"
                  strokeWidth={strokeMain}
                />
              </g>
            </g>
          );
        })()}

        {/* ==================== 5. DUAL-RING FEATHER BRUSH OPTICAL RETICLE ==================== */}
        {brushReticle.active && brushReticle.visible && (() => {
          const cx = brushReticle.pointerX * svgW;
          const cy = brushReticle.pointerY * svgH;
          const outerR = Math.max(4 * uPx, brushReticle.radiusMinSideNorm * minSideSvg);
          const innerR = Math.max(1.5 * uPx, outerR * brushReticle.innerCoreRatio);
          const isSubtract = brushReticle.kind === 'erase' || brushReticle.kind === 'burn';
          const ringColor = isSubtract ? 'rgba(238, 142, 126, 0.94)' : 'rgba(236, 202, 138, 0.94)';
          const innerColor = isSubtract ? 'rgba(238, 142, 126, 0.52)' : 'rgba(236, 202, 138, 0.52)';
          const crossHalf = 3.6 * uPx;

          return (
            <g style={{ pointerEvents: 'none' }}>
              <circle
                cx={cx}
                cy={cy}
                r={outerR}
                fill="none"
                stroke="rgba(10, 10, 9, 0.65)"
                strokeWidth={strokeMain + 1.2 * uPx}
              />
              <circle
                cx={cx}
                cy={cy}
                r={outerR}
                fill="none"
                stroke={ringColor}
                strokeWidth={strokeMain}
              />
              <circle
                cx={cx}
                cy={cy}
                r={innerR}
                fill="none"
                stroke={innerColor}
                strokeWidth={strokeSub}
                strokeDasharray={dashSub}
              />
              <line
                x1={cx - crossHalf}
                y1={cy}
                x2={cx + crossHalf}
                y2={cy}
                stroke={ringColor}
                strokeWidth={strokeSub}
              />
              {!isSubtract && (
                <line
                  x1={cx}
                  y1={cy - crossHalf}
                  x2={cx}
                  y2={cy + crossHalf}
                  stroke={ringColor}
                  strokeWidth={strokeSub}
                />
              )}
            </g>
          );
        })()}
      </svg>
    </div>
  );
};

