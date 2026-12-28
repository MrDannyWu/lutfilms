import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  decimals?: number;
  showPlus?: boolean;
  variant?: 'standard' | 'vernier';
  trackStyle?: 'neutral' | 'kelvin' | 'tint' | 'hue' | 'ymc-y' | 'ymc-m' | 'ymc-c';
  onChange: (val: number) => void;
}

function quantizeStep(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, raw));
  if (step <= 0) return clamped;
  const inv = 1 / step;
  const snapped = Math.round(clamped * inv) / inv;
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(6));
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  unit = '',
  decimals = 0,
  showPlus = true,
  variant = 'standard',
  trackStyle = 'neutral',
  onChange,
}) => {
  const vernierCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    lastX: number;
    virtualVal: number;
  }>({ active: false, lastX: 0, virtualVal: value });
  const [isDragging, setIsDragging] = useState(false);

  const formatted = (() => {
    const fixed = value.toFixed(decimals);
    const prefix = showPlus && value > 0 && min < 0 ? '+' : '';
    return `${prefix}${fixed}${unit}`;
  })();

  const span = Math.max(1e-6, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  const zeroPct = min < 0 && max > 0 ? ((defaultValue - min) / span) * 100 : 0;

  let fillLeft = 0;
  let fillWidth = pct;
  if (min < 0 && max > 0) {
    fillLeft = Math.min(zeroPct, pct);
    fillWidth = Math.abs(pct - zeroPct);
  }

  const isModified = Math.abs(value - defaultValue) > step * 0.25;
  const isAtDetent = !isModified;

  const applyMagneticClamp = useCallback(
    (rawVal: number, disableDetent: boolean): number => {
      let next = Math.max(min, Math.min(max, rawVal));
      if (!disableDetent && Math.abs(next - defaultValue) <= span * 0.015) {
        next = defaultValue;
      }
      return quantizeStep(next, min, max, step);
    },
    [min, max, defaultValue, span, step]
  );

  // Alt+Wheel or Shift+Wheel micro-stepping (never traps normal vertical scrolling of the inspector!)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.altKey && !e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    const dir = e.deltaY < 0 ? 1 : -1;
    const mul = e.altKey ? 1 : 2;
    const next = quantizeStep(value + dir * step * mul, min, max, step);
    if (next !== value) {
      onChange(next);
    }
  };

  // Draw crisp HiDPI sliding Lens Vernier Scale when variant === 'vernier'
  const drawVernierScale = useCallback(() => {
    const cv = vernierCanvasRef.current;
    if (!cv || variant !== 'vernier') return;
    const rect = cv.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || 248));
    const cssH = Math.max(28, Math.round(rect.height || 32));
    const dpr = typeof window !== 'undefined' ? Math.min(2.5, window.devicePixelRatio || 1) : 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (cv.width !== targetW || cv.height !== targetH) {
      cv.width = targetW;
      cv.height = targetH;
    }

    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const cs = getComputedStyle(cv);
    const wellBg = cs.getPropertyValue('--vernier-well').trim() || '#141619';
    const tickMajor = cs.getPropertyValue('--vernier-tick-major').trim() || '#e4e7ec';
    const tickMinor = cs.getPropertyValue('--vernier-tick-minor').trim() || 'rgba(228, 231, 236, 0.28)';
    const indexCol = cs.getPropertyValue('--accent-vermilion').trim() || '#d84a38';
    const textMuted = cs.getPropertyValue('--text-muted').trim() || '#7c828d';

    ctx.fillStyle = wellBg;
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle color-coded bottom hairline for white-balance / dichroic YMC channels
    if (trackStyle !== 'neutral') {
      const grad = ctx.createLinearGradient(0, 0, cssW, 0);
      if (trackStyle === 'kelvin') {
        grad.addColorStop(0, 'rgba(67, 118, 178, 0.55)');
        grad.addColorStop(0.5, 'rgba(128, 128, 128, 0.12)');
        grad.addColorStop(1, 'rgba(208, 148, 62, 0.55)');
      } else if (trackStyle === 'tint') {
        grad.addColorStop(0, 'rgba(68, 148, 102, 0.55)');
        grad.addColorStop(0.5, 'rgba(128, 128, 128, 0.12)');
        grad.addColorStop(1, 'rgba(176, 82, 142, 0.55)');
      } else if (trackStyle === 'ymc-y') {
        grad.addColorStop(0, 'rgba(198, 156, 56, 0.55)');
        grad.addColorStop(0.5, 'rgba(128, 128, 128, 0.12)');
        grad.addColorStop(1, 'rgba(69, 108, 172, 0.55)');
      } else if (trackStyle === 'ymc-m') {
        grad.addColorStop(0, 'rgba(175, 76, 126, 0.55)');
        grad.addColorStop(0.5, 'rgba(128, 128, 128, 0.12)');
        grad.addColorStop(1, 'rgba(70, 143, 99, 0.55)');
      } else if (trackStyle === 'ymc-c') {
        grad.addColorStop(0, 'rgba(63, 143, 156, 0.55)');
        grad.addColorStop(0.5, 'rgba(128, 128, 128, 0.12)');
        grad.addColorStop(1, 'rgba(186, 82, 73, 0.55)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, cssH - 2.5, cssW, 2.5);
    }

    const cx = cssW * 0.5;
    // Choose a clean human-readable tick interval across the dial span (40 ticks full travel)
    const totalTicks = 40;
    const tickStep = span / totalTicks;
    const pxSpan = cssW * 1.45; // total virtual tape width in pixels
    const pxPerUnit = pxSpan / span;

    ctx.font = '500 9.5px "MiSans VF", "MiSans", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let i = 0; i <= totalTicks; i++) {
      const tickVal = min + i * tickStep;
      const x = cx + (tickVal - value) * pxPerUnit;
      if (x < -14 || x > cssW + 14) continue;

      const isZeroTick = Math.abs(tickVal - defaultValue) < tickStep * 0.25;
      const isMajor = i % 10 === 0 || isZeroTick;
      const isMid = i % 5 === 0;
      const tickH = isMajor ? 11.5 : isMid ? 7.5 : 4.5;

      ctx.strokeStyle = isZeroTick ? indexCol : isMajor ? tickMajor : tickMinor;
      ctx.lineWidth = isMajor ? 1.35 : 1;
      ctx.beginPath();
      ctx.moveTo(x, cssH - tickH - 1);
      ctx.lineTo(x, cssH - 1);
      ctx.stroke();

      if (isMajor) {
        ctx.fillStyle = isZeroTick ? tickMajor : textMuted;
        const disp =
          decimals >= 1
            ? tickVal.toFixed(1).replace(/\.0$/, '')
            : String(Math.round(tickVal));
        const sign = showPlus && tickVal > 0 && min < 0 ? '+' : '';
        ctx.fillText(`${sign}${disp}`, x, 3.5);
      }
    }

    // Fixed Leica Vermilion Center Index Needle + Top Prism Pointer
    ctx.strokeStyle = indexCol;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, cssH);
    ctx.stroke();

    ctx.fillStyle = indexCol;
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, 0);
    ctx.lineTo(cx + 3.6, 0);
    ctx.lineTo(cx, 5.2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [variant, value, min, span, defaultValue, decimals, showPlus, trackStyle]);

  useEffect(() => {
    if (variant !== 'vernier') return;
    drawVernierScale();
    const onResize = () => drawVernierScale();
    const observer = new MutationObserver(() => drawVernierScale());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-studio-theme'],
    });
    window.addEventListener('resize', onResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [variant, drawVernierScale]);

  const handleVernierPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      lastX: e.clientX,
      virtualVal: value,
    };
    setIsDragging(true);
  };

  const handleVernierPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const width = Math.max(120, e.currentTarget.getBoundingClientRect().width);
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    const gear = e.altKey ? 0.18 : 1.0;
    // Dragging tape right moves smaller numbers under center needle (or natural push right = increase if preferred?
    // Wait: let's make dragging RIGHT increase value naturally like every photographic slider while tape ticks glide!)
    const deltaVal = (dx / (width * 1.15)) * span * gear;
    dragRef.current.virtualVal = Math.max(min, Math.min(max, dragRef.current.virtualVal + deltaVal));
    const next = applyMagneticClamp(dragRef.current.virtualVal, e.altKey);
    if (next !== value) {
      onChange(next);
    }
  };

  const handleVernierPointerUp = () => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      setIsDragging(false);
    }
  };

  const handleVernierKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const mul = e.shiftKey ? 5 : 1;
      onChange(quantizeStep(value + step * mul, min, max, step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const mul = e.shiftKey ? 5 : 1;
      onChange(quantizeStep(value - step * mul, min, max, step));
    } else if (e.key === 'Home' || e.key === '0') {
      e.preventDefault();
      onChange(defaultValue);
    }
  };

  return (
    <div
      className={`cl-slider-row ${variant === 'vernier' ? 'is-vernier' : ''} ${isDragging ? 'is-dragging' : ''}`}
      onDoubleClick={() => onChange(defaultValue)}
      onWheel={handleWheel}
    >
      <div className="cl-slider-head">
        <span className={`cl-slider-label ${isModified ? 'is-modified' : ''}`}>
          {label}
          {variant === 'vernier' && isAtDetent && <em className="cl-detent-dot" aria-hidden="true" />}
        </span>
        <button
          type="button"
          className={`cl-slider-val-btn ${isModified ? 'is-modified' : ''}`}
          onClick={() => {
            if (isModified) onChange(defaultValue);
          }}
          data-tooltip={isModified ? '点击复位默认值 · Alt+滚轮微调' : undefined}
        >
          {formatted}
        </button>
      </div>

      {variant === 'vernier' ? (
        <div
          className="cl-vernier-drum"
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          onPointerDown={handleVernierPointerDown}
          onPointerMove={handleVernierPointerMove}
          onPointerUp={handleVernierPointerUp}
          onPointerCancel={handleVernierPointerUp}
          onLostPointerCapture={handleVernierPointerUp}
          onKeyDown={handleVernierKeyDown}
        >
          <canvas ref={vernierCanvasRef} className="cl-vernier-canvas" />
        </div>
      ) : (
        <div className={`cl-slider-track-wrap track-${trackStyle}`}>
          <div className="cl-slider-micro-ticks" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          {trackStyle === 'neutral' && (
            <div
              className="cl-slider-fill"
              style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
            />
          )}
          {min < 0 && max > 0 && (
            <div className="cl-slider-zero-tick" style={{ left: `${zeroPct}%` }} />
          )}
          <input
            type="range"
            className="cl-range-input"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const raw = parseFloat(e.target.value);
              const ev = window.event as MouseEvent | undefined;
              onChange(applyMagneticClamp(raw, Boolean(ev?.altKey)));
            }}
          />
        </div>
      )}
    </div>
  );
};
