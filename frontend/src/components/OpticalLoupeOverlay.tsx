import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface OpticalLoupeOverlayProps {
  active: boolean;
  magnification: 2 | 4;
  viewportRef: React.RefObject<HTMLDivElement | null>;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  renderTick?: number;
  onToggleMagnification?: () => void;
}

const LOUPE_DIAMETER = 188;

export const OpticalLoupeOverlay: React.FC<OpticalLoupeOverlayProps> = ({
  active,
  magnification,
  viewportRef,
  sourceCanvasRef,
  renderTick = 0,
  onToggleMagnification,
}) => {
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Persist last normalized photo coordinate (defaults to center 0.5, 0.5 so clicking toolbar button immediately renders on photo)
  const focusNormRef = useRef<{ nx: number; ny: number }>({ nx: 0.5, ny: 0.5 });
  const pointerClientRef = useRef<{ x: number; y: number; hasMoved: boolean }>({
    x: 0,
    y: 0,
    hasMoved: false,
  });
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });
  const [lumaText, setLumaText] = useState<string>('');

  const renderLoupeAtNorm = useCallback(
    (nxRaw: number, nyRaw: number) => {
      const vp = viewportRef.current;
      const src = sourceCanvasRef.current;
      const dst = loupeCanvasRef.current;
      if (!vp || !src || !dst || src.width < 2 || src.height < 2) return;

      const vpRect = vp.getBoundingClientRect();
      const srcRect = src.getBoundingClientRect();
      if (vpRect.width < 8 || vpRect.height < 8 || srcRect.width < 4 || srcRect.height < 4) {
        return;
      }

      const nx = Math.max(0, Math.min(1, nxRaw));
      const ny = Math.max(0, Math.min(1, nyRaw));
      focusNormRef.current = { nx, ny };

      const dpr = typeof window !== 'undefined' ? Math.min(2.5, window.devicePixelRatio || 1) : 1;
      const pxSize = Math.round(LOUPE_DIAMETER * dpr);
      if (dst.width !== pxSize || dst.height !== pxSize) {
        dst.width = pxSize;
        dst.height = pxSize;
      }

      const ctx = dst.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, LOUPE_DIAMETER, LOUPE_DIAMETER);

      const radius = LOUPE_DIAMETER * 0.5;
      ctx.beginPath();
      ctx.arc(radius, radius, radius - 2, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#0e0f11';
      ctx.fillRect(0, 0, LOUPE_DIAMETER, LOUPE_DIAMETER);

      // Map screen CSS pixels to true native source canvas pixels and magnify by 2x or 4x
      const srcPxPerCssX = src.width / srcRect.width;
      const srcPxPerCssY = src.height / srcRect.height;
      const sampleW = (LOUPE_DIAMETER / magnification) * Math.max(1, srcPxPerCssX);
      const sampleH = (LOUPE_DIAMETER / magnification) * Math.max(1, srcPxPerCssY);
      const cxSrc = nx * src.width;
      const cySrc = ny * src.height;

      ctx.imageSmoothingEnabled = magnification <= 2;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        src,
        cxSrc - sampleW * 0.5,
        cySrc - sampleH * 0.5,
        sampleW,
        sampleH,
        0,
        0,
        LOUPE_DIAMETER,
        LOUPE_DIAMETER
      );

      // Sample center pixel luminance for precision densitometer readout
      try {
        const px = ctx.getImageData(Math.round(pxSize * 0.5), Math.round(pxSize * 0.5), 1, 1).data;
        const lum = Math.round(((0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255) * 100);
        setLumaText(`L ${lum}%`);
      } catch {
        // Ignore cross-origin tainted fallback if any
      }

      // Machined peripheral degree ticks around inner optical bezel
      ctx.lineWidth = 1;
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const isCardinal = deg % 90 === 0;
        const rOuter = radius - 3;
        const rInner = radius - (isCardinal ? 10 : 6);
        ctx.strokeStyle = isCardinal ? 'rgba(216, 74, 56, 0.85)' : 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.moveTo(radius + Math.cos(rad) * rInner, radius + Math.sin(rad) * rInner);
        ctx.lineTo(radius + Math.cos(rad) * rOuter, radius + Math.sin(rad) * rOuter);
        ctx.stroke();
      }

      // Subtle center optical crosshair with open 8px pupil
      ctx.strokeStyle = 'rgba(216, 74, 56, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(radius - 13, radius);
      ctx.lineTo(radius - 4, radius);
      ctx.moveTo(radius + 4, radius);
      ctx.lineTo(radius + 13, radius);
      ctx.moveTo(radius, radius - 13);
      ctx.lineTo(radius, radius - 4);
      ctx.moveTo(radius, radius + 4);
      ctx.lineTo(radius, radius + 13);
      ctx.stroke();

      // Subtle glass specular arc
      const sheen = ctx.createLinearGradient(0, 0, LOUPE_DIAMETER, LOUPE_DIAMETER);
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
      sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, LOUPE_DIAMETER, LOUPE_DIAMETER);

      ctx.restore();

      const clientX = srcRect.left + nx * srcRect.width;
      const clientY = srcRect.top + ny * srcRect.height;
      const rawLeft = clientX - vpRect.left - radius;
      const rawTop = clientY - vpRect.top - radius;
      const clampedLeft = Math.max(6, Math.min(vpRect.width - LOUPE_DIAMETER - 6, rawLeft));
      const clampedTop = Math.max(6, Math.min(vpRect.height - LOUPE_DIAMETER - 6, rawTop));
      setPos({ left: clampedLeft, top: clampedTop, ready: true });
    },
    [viewportRef, sourceCanvasRef, magnification]
  );

  const tryTrackClientPoint = useCallback(
    (clientX: number, clientY: number): boolean => {
      const vp = viewportRef.current;
      const src = sourceCanvasRef.current;
      if (!vp || !src) return false;
      const vpRect = vp.getBoundingClientRect();
      const srcRect = src.getBoundingClientRect();
      if (
        clientX < vpRect.left ||
        clientX > vpRect.right ||
        clientY < vpRect.top ||
        clientY > vpRect.bottom ||
        srcRect.width < 4 ||
        srcRect.height < 4
      ) {
        return false;
      }
      const nx = (clientX - srcRect.left) / srcRect.width;
      const ny = (clientY - srcRect.top) / srcRect.height;
      if (nx < -0.04 || nx > 1.04 || ny < -0.04 || ny > 1.04) {
        return false;
      }
      renderLoupeAtNorm(nx, ny);
      return true;
    },
    [viewportRef, sourceCanvasRef, renderLoupeAtNorm]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerClientRef.current = { x: e.clientX, y: e.clientY, hasMoved: true };
      if (active) {
        tryTrackClientPoint(e.clientX, e.clientY);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [active, tryTrackClientPoint]);

  useEffect(() => {
    if (!active) {
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const pt = pointerClientRef.current;
      if (pt.hasMoved && tryTrackClientPoint(pt.x, pt.y)) {
        return;
      }
      // Cursor is outside photo (e.g. user just clicked toolbar Loupe button or is dragging Right Dock sliders):
      // immediately render at parked/center photo coordinates so feedback is instant and live!
      renderLoupeAtNorm(focusNormRef.current.nx, focusNormRef.current.ny);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [active, magnification, renderTick, tryTrackClientPoint, renderLoupeAtNorm]);

  if (!active) return null;

  return (
    <div
      className="cl-optical-loupe"
      style={{
        width: LOUPE_DIAMETER,
        height: LOUPE_DIAMETER,
        opacity: pos.ready ? 1 : 0,
        transform: `translate3d(${Math.round(pos.left)}px, ${Math.round(pos.top)}px, 0)`,
      }}
    >
      <canvas ref={loupeCanvasRef} className="cl-optical-loupe-cv" />
      <button
        type="button"
        className="cl-optical-loupe-badge"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMagnification?.();
        }}
        data-tooltip="点击切换 200% / 400% 倍率"
      >
        {magnification * 100}%{lumaText ? ` · ${lumaText}` : ''}
      </button>
    </div>
  );
};
