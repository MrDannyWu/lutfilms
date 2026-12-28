import React, { useMemo, useRef, useState } from 'react';
import type { CropGeometryConfig, SpotHealPatch, UiLanguageId } from '../types';
import { createDefaultGeometryConfig, getCroppedOutputDimensions } from '../engine/colorMath';
import { mapOutUvToSourceUvTS, mapSourceUvToOutUvTS } from '../engine/spotHealEngine';
import { tr } from '../i18n';

export interface SpotHealStageOverlayProps {
  active: boolean;
  showAnchors: boolean;
  spots: SpotHealPatch[];
  selectedSpotId: string;
  srcW: number;
  srcH: number;
  geometry?: CropGeometryConfig | null;
  displayScale: number;
  brushRadiusNorm: number;
  brushFeather: number;
  pointerX: number;
  pointerY: number;
  pointerVisible: boolean;
  uiLanguage?: UiLanguageId;
  onSelectSpot: (id: string) => void;
  onMoveSpot: (id: string, patch: Partial<Pick<SpotHealPatch, 'tx' | 'ty' | 'sx' | 'sy'>>) => void;
  onDeleteSpot: (id: string) => void;
}

export const SpotHealStageOverlay: React.FC<SpotHealStageOverlayProps> = ({
  active,
  showAnchors,
  spots,
  selectedSpotId,
  srcW,
  srcH,
  geometry,
  displayScale,
  brushRadiusNorm,
  brushFeather,
  pointerX,
  pointerY,
  pointerVisible,
  uiLanguage = 'zh',
  onSelectSpot,
  onMoveSpot,
  onDeleteSpot,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSpotId, setHoveredSpotId] = useState<string>('');
  const dragStateRef = useRef<{
    id: string;
    part: 'target' | 'source';
  } | null>(null);

  const geom = geometry ?? createDefaultGeometryConfig();
  const cropDims = useMemo(
    () => getCroppedOutputDimensions(srcW, srcH, geom, false),
    [srcW, srcH, geom]
  );

  // Convert source-minSide normalized radius to displayed canvas percentage radius
  const minSrcSide = Math.max(1, Math.min(srcW, srcH));
  const rxOutFrac = (rNorm: number) => (rNorm * minSrcSide) / Math.max(1, cropDims.width);
  const ryOutFrac = (rNorm: number) => (rNorm * minSrcSide) / Math.max(1, cropDims.height);

  if (!active) return null;

  const invScale = 1 / Math.max(0.15, displayScale);
  const strokeThin = Math.max(0.9, 1.35 * invScale);
  const strokeBold = Math.max(1.2, 1.85 * invScale);

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    spotId: string,
    part: 'target' | 'source'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button === 2) {
      onDeleteSpot(spotId);
      return;
    }
    onSelectSpot(spotId);
    dragStateRef.current = { id: spotId, part };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handleNodePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const drag = dragStateRef.current;
    const host = containerRef.current;
    if (!drag || !host) return;
    e.stopPropagation();
    const rect = host.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return;
    const outX = Math.max(0.002, Math.min(0.998, (e.clientX - rect.left) / rect.width));
    const outY = Math.max(0.002, Math.min(0.998, (e.clientY - rect.top) / rect.height));
    const [su, sv] = mapOutUvToSourceUvTS(outX, outY, srcW, srcH, geom, false);
    const clampedU = Math.max(0.003, Math.min(0.997, su));
    const clampedV = Math.max(0.003, Math.min(0.997, sv));

    if (drag.part === 'target') {
      onMoveSpot(drag.id, { tx: clampedU, ty: clampedV });
    } else {
      onMoveSpot(drag.id, { sx: clampedU, sy: clampedV });
    }
  };

  const handleNodePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (dragStateRef.current) {
      e.stopPropagation();
      dragStateRef.current = null;
    }
  };

  const curRxPct = rxOutFrac(brushRadiusNorm) * 100;
  const curRyPct = ryOutFrac(brushRadiusNorm) * 100;
  const innerCoreFrac = Math.max(0.08, 1 - (brushFeather / 100) * 0.88);

  return (
    <div
      ref={containerRef}
      className="cl-spot-heal-overlay"
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="cl-spot-heal-svg"
      >
        {showAnchors &&
          spots.map((sp) => {
            const tPos = mapSourceUvToOutUvTS(sp.tx, sp.ty, srcW, srcH, geom, false);
            if (!tPos.insideCrop) return null;
            const sPos = mapSourceUvToOutUvTS(sp.sx, sp.sy, srcW, srcH, geom, false);
            const isSel = sp.id === selectedSpotId;
            const isHov = sp.id === hoveredSpotId;
            const rx = Math.max(0.45, rxOutFrac(sp.radius) * 100);
            const ry = Math.max(0.45, ryOutFrac(sp.radius) * 100);
            const tx = tPos.x * 100;
            const ty = tPos.y * 100;
            const sx = sPos.x * 100;
            const sy = sPos.y * 100;

            return (
              <g key={sp.id}>
                {(isSel || isHov) && (
                  <>
                    <line
                      x1={tx}
                      y1={ty}
                      x2={sx}
                      y2={sy}
                      stroke="rgba(236, 200, 128, 0.82)"
                      strokeWidth={strokeThin * 0.22}
                      strokeDasharray={`${0.85 * invScale} ${0.65 * invScale}`}
                      pointerEvents="none"
                    />
                    <g
                      className="cl-spot-node is-source"
                      onPointerDown={(e) => handleNodePointerDown(e, sp.id, 'source')}
                      onPointerMove={handleNodePointerMove}
                      onPointerUp={handleNodePointerUp}
                      onPointerCancel={handleNodePointerUp}
                      onPointerEnter={() => setHoveredSpotId(sp.id)}
                      onPointerLeave={() => setHoveredSpotId((cur) => (cur === sp.id ? '' : cur))}
                    >
                      <ellipse
                        cx={sx}
                        cy={sy}
                        rx={rx}
                        ry={ry}
                        fill="rgba(96, 198, 162, 0.12)"
                        stroke="#64CFA8"
                        strokeWidth={strokeBold * 0.22}
                        strokeDasharray={`${0.8 * invScale} ${0.55 * invScale}`}
                      />
                      <circle
                        cx={sx}
                        cy={sy}
                        r={Math.max(0.32, 0.42 * invScale)}
                        fill="#64CFA8"
                      />
                    </g>
                  </>
                )}

                <g
                  className={`cl-spot-node is-target ${isSel ? 'is-selected' : ''}`}
                  onPointerDown={(e) => handleNodePointerDown(e, sp.id, 'target')}
                  onPointerMove={handleNodePointerMove}
                  onPointerUp={handleNodePointerUp}
                  onPointerCancel={handleNodePointerUp}
                  onPointerEnter={() => setHoveredSpotId(sp.id)}
                  onPointerLeave={() => setHoveredSpotId((cur) => (cur === sp.id ? '' : cur))}
                >
                  <ellipse
                    cx={tx}
                    cy={ty}
                    rx={rx}
                    ry={ry}
                    fill={isSel ? 'rgba(216, 74, 56, 0.14)' : 'rgba(255, 255, 255, 0.04)'}
                    stroke={isSel ? '#E85D48' : 'rgba(245, 240, 232, 0.78)'}
                    strokeWidth={(isSel ? strokeBold : strokeThin) * 0.23}
                  />
                </g>
              </g>
            );
          })}

        {pointerVisible && !dragStateRef.current && (
          <g pointerEvents="none">
            <ellipse
              cx={pointerX * 100}
              cy={pointerY * 100}
              rx={Math.max(0.35, curRxPct)}
              ry={Math.max(0.35, curRyPct)}
              fill="none"
              stroke="rgba(245, 242, 235, 0.88)"
              strokeWidth={strokeThin * 0.22}
            />
            <ellipse
              cx={pointerX * 100}
              cy={pointerY * 100}
              rx={Math.max(0.18, curRxPct * innerCoreFrac)}
              ry={Math.max(0.18, curRyPct * innerCoreFrac)}
              fill="none"
              stroke="rgba(232, 93, 72, 0.78)"
              strokeWidth={strokeThin * 0.18}
              strokeDasharray={`${0.6 * invScale} ${0.5 * invScale}`}
            />
          </g>
        )}
      </svg>

      {showAnchors &&
        selectedSpotId &&
        (() => {
          const sel = spots.find((s) => s.id === selectedSpotId);
          if (!sel) return null;
          const pos = mapSourceUvToOutUvTS(sel.tx, sel.ty, srcW, srcH, geom, false);
          if (!pos.insideCrop) return null;
          return (
            <button
              type="button"
              className="cl-spot-del-pill"
              style={{
                left: `${(pos.x * 100).toFixed(2)}%`,
                top: `${Math.max(2, pos.y * 100 - ryOutFrac(sel.radius) * 100 - 1.5).toFixed(2)}%`,
                transform: `translate(-50%, -100%) scale(${invScale.toFixed(3)})`,
              }}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteSpot(sel.id);
              }}
              data-tooltip={tr(uiLanguage, '删除此修复点 (Del)', 'Remove heal point (Del)')}
            >
              ×
            </button>
          );
        })()}
    </div>
  );
};

