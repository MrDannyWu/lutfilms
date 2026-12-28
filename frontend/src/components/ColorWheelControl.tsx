import React, { useRef } from 'react';
import type { GradingWheel } from '../types';

interface ColorWheelControlProps {
  title: string;
  wheel: GradingWheel;
  onChange: (next: GradingWheel) => void;
}

export const ColorWheelControl: React.FC<ColorWheelControlProps> = ({ title, wheel, onChange }) => {
  const padRef = useRef<HTMLDivElement | null>(null);

  const handlePointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const r = rect.width / 2;
    const dx = clientX - (rect.left + r);
    const dy = clientY - (rect.top + r);
    const dist = Math.min(1, Math.hypot(dx, dy) / (r - 4));
    const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    onChange({
      ...wheel,
      hue: Math.round(deg),
      sat: Math.round(dist * 100),
    });
  };

  const rad = (wheel.hue * Math.PI) / 180;
  const normR = (wheel.sat / 100) * 42;
  const dotX = 50 + Math.cos(rad) * normR;
  const dotY = 50 + Math.sin(rad) * normR;

  return (
    <div className="cl-wheel-card">
      <div className="cl-wheel-title" onDoubleClick={() => onChange({ hue: 0, sat: 0, luma: 0 })}>
        <span>{title}</span>
        <span className="cl-mono-xs">{wheel.sat > 0 ? `${wheel.hue}°/${wheel.sat}` : '0'}</span>
      </div>
      <div
        ref={padRef}
        className="cl-wheel-disc"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          handlePointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) handlePointer(e.clientX, e.clientY);
        }}
        onDoubleClick={() => onChange({ ...wheel, sat: 0 })}
        data-tooltip="拖拽调色 · 双击归零"
      >
        <div className="cl-wheel-cross-h" />
        <div className="cl-wheel-cross-v" />
        <div
          className="cl-wheel-handle"
          style={{ left: `${dotX}%`, top: `${dotY}%` }}
        />
      </div>
      <input
        type="range"
        className="cl-wheel-luma"
        min={-50}
        max={50}
        step={1}
        value={wheel.luma}
        onChange={(e) => onChange({ ...wheel, luma: Number(e.target.value) })}
        onDoubleClick={() => onChange({ ...wheel, luma: 0 })}
        data-tooltip={`明度: ${wheel.luma}（双击归零）`}
      />
    </div>
  );
};

