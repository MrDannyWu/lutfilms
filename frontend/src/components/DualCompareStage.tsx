import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DevelopRecipe, PhotoAsset, UiLanguageId } from '../types';
import { ChromaWebGLEngine } from '../engine/webglRenderer';
import { applySpotHealsToCanvas2D, applySpotHealsToFloat16P3 } from '../engine/spotHealEngine';
import { tr } from '../i18n';

export interface DualCompareStageProps {
  open: boolean;
  photos: PhotoAsset[];
  selectPhoto: PhotoAsset | null;
  candidatePhoto: PhotoAsset | null;
  loupeActive: boolean;
  loupeMag: 2 | 4;
  uiLanguage?: UiLanguageId;
  resolveLutForRecipe: (rec: DevelopRecipe) => { id: string; size: number; data: Float32Array };
  onToggleLoupePinned: () => void;
  onToggleLoupeMag: () => void;
  onChangeCandidateId: (id: string) => void;
  onSwapSelectAndCandidate: () => void;
  onAdoptCandidateAsSelect: (candidateId: string) => void;
  onRequestUpgradePhoto?: (photo: PhotoAsset) => void;
  onTogglePick: (id: string) => void;
  onSetRating: (stars: number, id: string) => void;
  onClose: () => void;
}

const LOUPE_SIZE = 180;

function drawZeissLoupeCanvas(
  dst: HTMLCanvasElement | null,
  src: HTMLCanvasElement | null,
  normX: number,
  normY: number,
  magnification: 2 | 4
): string {
  if (!dst || !src || src.width < 4 || src.height < 4) return '';
  const dpr = typeof window !== 'undefined' ? Math.min(2.5, window.devicePixelRatio || 1) : 1;
  const pxSize = Math.round(LOUPE_SIZE * dpr);
  if (dst.width !== pxSize || dst.height !== pxSize) {
    dst.width = pxSize;
    dst.height = pxSize;
  }
  const ctx = dst.getContext('2d');
  if (!ctx) return '';

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

  const radius = LOUPE_SIZE * 0.5;
  ctx.beginPath();
  ctx.arc(radius, radius, radius - 2, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#0d0e10';
  ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

  const rect = src.getBoundingClientRect();
  const pxPerCssX = rect.width > 4 ? src.width / rect.width : 1;
  const pxPerCssY = rect.height > 4 ? src.height / rect.height : 1;
  const sampleW = (LOUPE_SIZE / magnification) * Math.max(1, pxPerCssX);
  const sampleH = (LOUPE_SIZE / magnification) * Math.max(1, pxPerCssY);
  const cxSrc = normX * src.width;
  const cySrc = normY * src.height;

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
    LOUPE_SIZE,
    LOUPE_SIZE
  );

  let lumaLabel = '';
  try {
    const px = ctx.getImageData(Math.round(pxSize * 0.5), Math.round(pxSize * 0.5), 1, 1).data;
    const lum = Math.round(((0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255) * 100);
    lumaLabel = `L ${lum}%`;
  } catch {
    lumaLabel = '';
  }

  ctx.lineWidth = 1;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const rOuter = radius - 3;
    const rInner = radius - (isCardinal ? 10 : 6);
    ctx.strokeStyle = isCardinal ? 'rgba(216, 74, 56, 0.82)' : 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(radius + Math.cos(rad) * rInner, radius + Math.sin(rad) * rInner);
    ctx.lineTo(radius + Math.cos(rad) * rOuter, radius + Math.sin(rad) * rOuter);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(216, 74, 56, 0.65)';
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

  ctx.restore();
  return lumaLabel;
}

function renderPhotoToDisplayCanvas(
  engine: ChromaWebGLEngine,
  photo: PhotoAsset,
  outCanvas: HTMLCanvasElement,
  resolveLutForRecipe: (rec: DevelopRecipe) => { id: string; size: number; data: Float32Array }
): void {
  const maxEdge = 2048;
  const spots = photo.recipe.spotHeals ?? [];

  if (photo.linearP3Float16 && Math.max(photo.linearP3Float16.width, photo.linearP3Float16.height) <= 3840) {
    const healed =
      spots.length > 0
        ? applySpotHealsToFloat16P3(
            photo.linearP3Float16.data,
            photo.linearP3Float16.width,
            photo.linearP3Float16.height,
            spots
          )
        : photo.linearP3Float16.data;
    engine.setImageFloat16P3(healed, photo.linearP3Float16.width, photo.linearP3Float16.height);
  } else {
    const iw = Math.max(1, photo.imageElement.naturalWidth);
    const ih = Math.max(1, photo.imageElement.naturalHeight);
    const scale = Math.min(1, maxEdge / Math.max(iw, ih));
    const pw = Math.max(1, Math.round(iw * scale));
    const ph = Math.max(1, Math.round(ih * scale));
    if (spots.length > 0) {
      const healedCv = applySpotHealsToCanvas2D(photo.imageElement, pw, ph, spots);
      engine.setImage(healedCv, pw, ph);
    } else if (scale < 0.999) {
      const tmp = document.createElement('canvas');
      tmp.width = pw;
      tmp.height = ph;
      tmp.getContext('2d')!.drawImage(photo.imageElement, 0, 0, pw, ph);
      engine.setImage(tmp, pw, ph);
    } else {
      engine.setImage(photo.imageElement, iw, ih);
    }
  }

  engine.uploadSpatialMask(photo.spatialMaskCanvas);
  engine.uploadDodgeBurnMask(photo.dodgeBurnCanvas);
  engine.uploadLocalBrushMasks(
    photo.recipe.localMasks,
    photo.localMaskCanvases,
    `${photo.id}:${photo.localMaskVersion ?? 0}`
  );
  const lut = resolveLutForRecipe(photo.recipe);
  engine.uploadLut3D(lut.id, lut.size, lut.data);
  engine.render(photo.recipe, undefined, undefined, -1, false);

  const glCv = engine.getCanvas();
  if (outCanvas.width !== glCv.width || outCanvas.height !== glCv.height) {
    outCanvas.width = glCv.width;
    outCanvas.height = glCv.height;
  }
  const ctx = outCanvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);
    ctx.drawImage(glCv, 0, 0);
  }
}

export const DualCompareStage: React.FC<DualCompareStageProps> = ({
  open,
  photos,
  selectPhoto,
  candidatePhoto,
  loupeActive,
  loupeMag,
  uiLanguage = 'zh',
  resolveLutForRecipe,
  onToggleLoupePinned,
  onToggleLoupeMag,
  onChangeCandidateId,
  onSwapSelectAndCandidate,
  onAdoptCandidateAsSelect,
  onRequestUpgradePhoto,
  onTogglePick,
  onSetRating,
  onClose,
}) => {
  const engineARef = useRef<ChromaWebGLEngine | null>(null);
  const engineBRef = useRef<ChromaWebGLEngine | null>(null);
  const paneARef = useRef<HTMLDivElement | null>(null);
  const paneBRef = useRef<HTMLDivElement | null>(null);
  const canvasARef = useRef<HTMLCanvasElement | null>(null);
  const canvasBRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasARef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasBRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [syncLock, setSyncLock] = useState<boolean>(true);
  const [panA, setPanA] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panB, setPanB] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const [loupeNorm, setLoupeNorm] = useState<{ nx: number; ny: number; visible: boolean }>({
    nx: 0.5,
    ny: 0.5,
    visible: false,
  });
  const [loupePosA, setLoupePosA] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [loupePosB, setLoupePosB] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [lumaA, setLumaA] = useState<string>('');
  const [lumaB, setLumaB] = useState<string>('');

  const dragRef = useRef<{
    pane: 'A' | 'B';
    startX: number;
    startY: number;
    origA: { x: number; y: number };
    origB: { x: number; y: number };
  } | null>(null);

  // Auto-upgrade folder workspace lazy 360px stubs to full 16-bit Linear P3 when inspected in Dual Compare
  useEffect(() => {
    if (!open || !onRequestUpgradePhoto) return;
    if (selectPhoto?.isLazyStub && selectPhoto.filePath) {
      onRequestUpgradePhoto(selectPhoto);
    }
    if (candidatePhoto?.isLazyStub && candidatePhoto.filePath) {
      onRequestUpgradePhoto(candidatePhoto);
    }
  }, [
    open,
    selectPhoto,
    candidatePhoto,
    onRequestUpgradePhoto,
  ]);

  // Render graded Photo A & Photo B via WebGL2
  useEffect(() => {
    if (!open || !selectPhoto || !canvasARef.current) return;
    try {
      if (!engineARef.current) {
        engineARef.current = new ChromaWebGLEngine();
      }
      renderPhotoToDisplayCanvas(engineARef.current, selectPhoto, canvasARef.current, resolveLutForRecipe);
    } catch {
      const cv = canvasARef.current;
      cv.width = selectPhoto.imageElement.naturalWidth || 1;
      cv.height = selectPhoto.imageElement.naturalHeight || 1;
      cv.getContext('2d')?.drawImage(selectPhoto.imageElement, 0, 0);
    }
  }, [open, selectPhoto, resolveLutForRecipe]);

  useEffect(() => {
    if (!open || !candidatePhoto || !canvasBRef.current) return;
    try {
      if (!engineBRef.current) {
        engineBRef.current = new ChromaWebGLEngine();
      }
      renderPhotoToDisplayCanvas(engineBRef.current, candidatePhoto, canvasBRef.current, resolveLutForRecipe);
    } catch {
      const cv = canvasBRef.current;
      cv.width = candidatePhoto.imageElement.naturalWidth || 1;
      cv.height = candidatePhoto.imageElement.naturalHeight || 1;
      cv.getContext('2d')?.drawImage(candidatePhoto.imageElement, 0, 0);
    }
  }, [open, candidatePhoto, resolveLutForRecipe]);

  useEffect(() => {
    return () => {
      engineARef.current?.dispose();
      engineARef.current = null;
      engineBRef.current?.dispose();
      engineBRef.current = null;
    };
  }, []);

  const syncDualLoupes = useCallback(
    (nx: number, ny: number) => {
      const pA = paneARef.current;
      const pB = paneBRef.current;
      const cA = canvasARef.current;
      const cB = canvasBRef.current;
      if (!pA || !pB || !cA || !cB) return;

      const rPaneA = pA.getBoundingClientRect();
      const rPaneB = pB.getBoundingClientRect();
      const rCvA = cA.getBoundingClientRect();
      const rCvB = cB.getBoundingClientRect();

      const rad = LOUPE_SIZE * 0.5;
      const ax = rCvA.left + nx * rCvA.width - rPaneA.left - rad;
      const ay = rCvA.top + ny * rCvA.height - rPaneA.top - rad;
      const bx = rCvB.left + nx * rCvB.width - rPaneB.left - rad;
      const by = rCvB.top + ny * rCvB.height - rPaneB.top - rad;

      setLoupePosA({
        left: Math.max(6, Math.min(rPaneA.width - LOUPE_SIZE - 6, ax)),
        top: Math.max(6, Math.min(rPaneA.height - LOUPE_SIZE - 6, ay)),
      });
      setLoupePosB({
        left: Math.max(6, Math.min(rPaneB.width - LOUPE_SIZE - 6, bx)),
        top: Math.max(6, Math.min(rPaneB.height - LOUPE_SIZE - 6, by)),
      });
      setLumaA(drawZeissLoupeCanvas(loupeCanvasARef.current, cA, nx, ny, loupeMag));
      setLumaB(drawZeissLoupeCanvas(loupeCanvasBRef.current, cB, nx, ny, loupeMag));
    },
    [loupeMag]
  );

  useEffect(() => {
    if (open && loupeActive && !loupeNorm.visible) {
      setLoupeNorm({ nx: 0.5, ny: 0.5, visible: true });
    }
  }, [open, loupeActive, loupeNorm.visible]);

  useEffect(() => {
    if (open && loupeActive && loupeNorm.visible) {
      syncDualLoupes(loupeNorm.nx, loupeNorm.ny);
    }
  }, [open, loupeActive, loupeMag, loupeNorm, zoom, panA, panB, syncDualLoupes]);

  // Keyboard navigation inside Dual Compare (X / Esc close, Left/Right step Candidate B)
  useEffect(() => {
    if (!open) return;
    const candidates = photos.filter((p) => p.id !== selectPhoto?.id);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape' || (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'x')) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && candidates.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        const idx = Math.max(0, candidates.findIndex((c) => c.id === candidatePhoto?.id));
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const next = candidates[(idx + delta + candidates.length) % candidates.length];
        if (next) onChangeCandidateId(next.id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, photos, selectPhoto?.id, candidatePhoto?.id, onChangeCandidateId, onClose]);

  if (!open || !selectPhoto || !candidatePhoto) return null;

  const candidates = photos.filter((p) => p.id !== selectPhoto.id);
  const candIdx = Math.max(0, candidates.findIndex((p) => p.id === candidatePhoto.id));

  const stepCandidate = (delta: 1 | -1) => {
    if (candidates.length <= 1) return;
    const next = candidates[(candIdx + delta + candidates.length) % candidates.length];
    if (next) onChangeCandidateId(next.id);
  };

  const applyPresetZoom = (nextZ: number) => {
    setZoom(nextZ);
    if (nextZ <= 1.01) {
      setPanA({ x: 0, y: 0 });
      setPanB({ x: 0, y: 0 });
    }
  };

  const handlePaneWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
    const nextZ = Math.max(0.5, Math.min(8, zoom * factor));
    setZoom(nextZ);
    if (nextZ <= 1.0) {
      setPanA({ x: 0, y: 0 });
      setPanB({ x: 0, y: 0 });
    }
  };

  const handlePanePointerDown = (e: React.PointerEvent<HTMLDivElement>, pane: 'A' | 'B') => {
    if (e.button !== 0 && e.button !== 1) return;
    dragRef.current = {
      pane,
      startX: e.clientX,
      startY: e.clientY,
      origA: { ...panA },
      origB: { ...panB },
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePanePointerMove = (e: React.PointerEvent<HTMLDivElement>, pane: 'A' | 'B') => {
    const srcCv = pane === 'A' ? canvasARef.current : canvasBRef.current;
    if (srcCv) {
      const r = srcCv.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        const nx = (e.clientX - r.left) / r.width;
        const ny = (e.clientY - r.top) / r.height;
        if (nx >= -0.02 && nx <= 1.02 && ny >= -0.02 && ny <= 1.02) {
          const clampedX = Math.max(0, Math.min(1, nx));
          const clampedY = Math.max(0, Math.min(1, ny));
          setLoupeNorm({ nx: clampedX, ny: clampedY, visible: true });
          if (loupeActive) {
            syncDualLoupes(clampedX, clampedY);
          }
        } else {
          setLoupeNorm((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        }
      }
    }

    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (syncLock) {
      setPanA({ x: d.origA.x + dx, y: d.origA.y + dy });
      setPanB({ x: d.origB.x + dx, y: d.origB.y + dy });
    } else if (d.pane === 'A') {
      setPanA({ x: d.origA.x + dx, y: d.origA.y + dy });
    } else {
      setPanB({ x: d.origB.x + dx, y: d.origB.y + dy });
    }
  };

  const handlePanePointerUp = () => {
    dragRef.current = null;
  };

  const renderPaneHeader = (photo: PhotoAsset, role: 'A' | 'B') => {
    const stars = photo.rating ?? 0;
    return (
      <div className="cl-cmp-pane-head">
        <div className="cl-cmp-role-group">
          <span className={`cl-cmp-role-badge ${role === 'A' ? 'is-select' : 'is-candidate'}`}>
            {role === 'A'
              ? tr(uiLanguage, 'A · 主选片 SELECT', 'A · SELECT')
              : tr(uiLanguage, 'B · 候选片 CANDIDATE', 'B · CANDIDATE')}
          </span>
          <span className="cl-cmp-filename">{photo.meta.filename}</span>
          {photo.isLazyStub && (
            <span className="cl-mono-xs" style={{ opacity: 0.72 }}>
              {tr(uiLanguage, '16F 解码中...', 'Decoding 16F...')}
            </span>
          )}
          <span className="cl-cmp-exif">
            {[photo.meta.focalLength, photo.meta.aperture, photo.meta.shutterSpeed, photo.meta.iso]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>

        <div className="cl-cmp-cull-tools">
          {role === 'B' && candidates.length > 1 && (
            <div className="cl-cmp-stepper">
              <button
                type="button"
                className="cl-chip-btn"
                onClick={() => stepCandidate(-1)}
                data-tooltip={tr(uiLanguage, '上一张候选 (←)', 'Prev candidate')}
              >
                ‹
              </button>
              <select
                className="cl-select cl-cmp-select"
                value={candidatePhoto.id}
                onChange={(e) => onChangeCandidateId(e.target.value)}
              >
                {candidates.map((c, idx) => (
                  <option key={c.id} value={c.id}>
                    {idx + 1}. {c.meta.filename}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="cl-chip-btn"
                onClick={() => stepCandidate(1)}
                data-tooltip={tr(uiLanguage, '下一张候选 (→)', 'Next candidate')}
              >
                ›
              </button>
            </div>
          )}

          <button
            type="button"
            className={`cl-cull-pick-btn ${photo.picked ? 'is-picked' : ''}`}
            onClick={() => onTogglePick(photo.id)}
            data-tooltip={tr(uiLanguage, '切换精选标记', 'Toggle Pick')}
          >
            <svg
              viewBox="0 0 14 14"
              width="11"
              height="11"
              fill={photo.picked ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.4"
            >
              <path d="M3 1.8v10.4M3 2.2h7.6l-2.1 2.7 2.1 2.7H3" />
            </svg>
          </button>

          <div className="cl-cull-stars">
            {[1, 2, 3, 4, 5].map((st) => {
              const on = stars >= st;
              return (
                <button
                  key={st}
                  type="button"
                  className={`cl-star-btn ${on ? 'is-on' : ''}`}
                  onClick={() => onSetRating(st, photo.id)}
                  aria-label={`${st} star`}
                >
                  <svg
                    viewBox="0 0 14 14"
                    width="11"
                    height="11"
                    fill={on ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="1.3"
                  >
                    <path d="M7 1.5l1.65 3.35 3.7.54-2.68 2.61.63 3.68L7 9.94l-3.3 1.74.63-3.68L1.65 5.39l3.7-.54L7 1.5Z" />
                  </svg>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="cl-compare-overlay" role="dialog" aria-modal="true">
      <header className="cl-compare-topbar">
        <div className="cl-compare-brand">
          <span className="cl-lightbox-kicker">SYNCHRONIZED DUAL-PLATE OPTICS</span>
          <strong>{tr(uiLanguage, '双图同屏焦点与影调比对', 'Dual-Photo Synchronized Compare')}</strong>
        </div>

        <div className="cl-compare-controls">
          <div className="cl-zoom-group">
            {[
              [1, tr(uiLanguage, '适应', 'Fit')],
              [2, '200%'],
              [4, '400%'],
            ].map(([val, label]) => (
              <button
                key={String(val)}
                type="button"
                className={`cl-zoom-preset ${Math.abs(zoom - Number(val)) < 0.08 ? 'is-on' : ''}`}
                onClick={() => applyPresetZoom(Number(val))}
              >
                {label}
              </button>
            ))}
            <span className="cl-zoom-readout">{Math.round(zoom * 100)}%</span>
          </div>

          <button
            type="button"
            className={`cl-chip-btn ${syncLock ? 'is-on' : ''}`}
            onClick={() => setSyncLock((v) => !v)}
            data-tooltip={tr(uiLanguage, '锁定或解锁双图同步拖拽', 'Lock or unlock synced pan')}
          >
            {syncLock
              ? tr(uiLanguage, '双图同步联动', 'Synced Pan')
              : tr(uiLanguage, '单图独立微调', 'Independent Offset')}
          </button>

          <button
            type="button"
            className={`cl-chip-btn ${loupeActive ? 'is-on' : ''}`}
            onClick={onToggleLoupePinned}
            data-tooltip={tr(uiLanguage, '双联蔡司放大镜 (按住 Z)', 'Dual Zeiss Loupe (Hold Z)')}
          >
            {tr(uiLanguage, '双联蔡司镜', 'Dual Loupe')} {loupeMag}×
          </button>

          {loupeActive && (
            <button
              type="button"
              className="cl-chip-btn"
              onClick={onToggleLoupeMag}
              data-tooltip={tr(uiLanguage, '切换 200% / 400% 倍率', 'Switch 200% / 400%')}
            >
              {loupeMag === 2 ? '400%' : '200%'}
            </button>
          )}

          <button
            type="button"
            className="cl-chip-btn"
            onClick={onSwapSelectAndCandidate}
            data-tooltip={tr(uiLanguage, '互换左右主副底片', 'Swap Select A and Candidate B')}
          >
            {tr(uiLanguage, '互换 A/B', 'Swap A/B')}
          </button>

          <button
            type="button"
            className="cl-btn"
            onClick={() => onAdoptCandidateAsSelect(candidatePhoto.id)}
            data-tooltip={tr(uiLanguage, '选定右侧候选片进入暗房精修', 'Promote Candidate B to Select')}
          >
            {tr(uiLanguage, '选定 B 并精修', 'Promote B & Edit')}
          </button>

          <button
            type="button"
            className="cl-btn cl-btn-accent"
            onClick={onClose}
            data-tooltip={tr(uiLanguage, '退出双图比对 (X / Esc)', 'Exit Compare (X / Esc)')}
          >
            {tr(uiLanguage, '退出比对 (X)', 'Close (X)')}
          </button>
        </div>
      </header>

      <div className="cl-compare-split-grid">
        {/* LEFT PANE: SELECT A */}
        <section className="cl-cmp-pane">
          {renderPaneHeader(selectPhoto, 'A')}
          <div
            ref={paneARef}
            className="cl-cmp-viewport"
            onWheel={handlePaneWheel}
            onDoubleClick={() => applyPresetZoom(zoom > 1.05 ? 1 : 2.5)}
            onPointerDown={(e) => handlePanePointerDown(e, 'A')}
            onPointerMove={(e) => handlePanePointerMove(e, 'A')}
            onPointerUp={handlePanePointerUp}
            onPointerCancel={handlePanePointerUp}
            onPointerLeave={() =>
              setLoupeNorm((prev) => (prev.visible ? { ...prev, visible: false } : prev))
            }
          >
            <div
              className="cl-cmp-canvas-wrap"
              style={{
                transform: `translate3d(${panA.x}px, ${panA.y}px, 0) scale(${zoom})`,
              }}
            >
              <canvas ref={canvasARef} className="cl-cmp-canvas" />
            </div>

            {loupeActive && (
              <div
                className="cl-optical-loupe"
                style={{
                  width: LOUPE_SIZE,
                  height: LOUPE_SIZE,
                  opacity: loupeNorm.visible ? 1 : 0,
                  transform: `translate3d(${Math.round(loupePosA.left)}px, ${Math.round(loupePosA.top)}px, 0)`,
                }}
              >
                <canvas ref={loupeCanvasARef} className="cl-optical-loupe-cv" />
                <button
                  type="button"
                  className="cl-optical-loupe-badge"
                  onClick={onToggleLoupeMag}
                  data-tooltip={tr(uiLanguage, '点击切换 200% / 400%', 'Click for 200% / 400%')}
                >
                  A · {loupeMag * 100}%{lumaA ? ` · ${lumaA}` : ''}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: CANDIDATE B */}
        <section className="cl-cmp-pane">
          {renderPaneHeader(candidatePhoto, 'B')}
          <div
            ref={paneBRef}
            className="cl-cmp-viewport"
            onWheel={handlePaneWheel}
            onDoubleClick={() => applyPresetZoom(zoom > 1.05 ? 1 : 2.5)}
            onPointerDown={(e) => handlePanePointerDown(e, 'B')}
            onPointerMove={(e) => handlePanePointerMove(e, 'B')}
            onPointerUp={handlePanePointerUp}
            onPointerCancel={handlePanePointerUp}
            onPointerLeave={() =>
              setLoupeNorm((prev) => (prev.visible ? { ...prev, visible: false } : prev))
            }
          >
            <div
              className="cl-cmp-canvas-wrap"
              style={{
                transform: `translate3d(${panB.x}px, ${panB.y}px, 0) scale(${zoom})`,
              }}
            >
              <canvas ref={canvasBRef} className="cl-cmp-canvas" />
            </div>

            {loupeActive && (
              <div
                className="cl-optical-loupe"
                style={{
                  width: LOUPE_SIZE,
                  height: LOUPE_SIZE,
                  opacity: loupeNorm.visible ? 1 : 0,
                  transform: `translate3d(${Math.round(loupePosB.left)}px, ${Math.round(loupePosB.top)}px, 0)`,
                }}
              >
                <canvas ref={loupeCanvasBRef} className="cl-optical-loupe-cv" />
                <button
                  type="button"
                  className="cl-optical-loupe-badge"
                  onClick={onToggleLoupeMag}
                  data-tooltip={tr(uiLanguage, '点击切换 200% / 400%', 'Click for 200% / 400%')}
                >
                  B · {loupeMag * 100}%{lumaB ? ` · ${lumaB}` : ''}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Quick Candidate Strip */}
      <footer className="cl-compare-strip">
        {photos.map((p, idx) => {
          const isA = p.id === selectPhoto.id;
          const isB = p.id === candidatePhoto.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`cl-cmp-strip-item ${isA ? 'is-a' : ''} ${isB ? 'is-b' : ''}`}
              onClick={() => {
                if (!isA) onChangeCandidateId(p.id);
              }}
              data-tooltip={
                isA
                  ? tr(uiLanguage, '当前主选片 A', 'Current Select A')
                  : tr(uiLanguage, '点击设为右侧候选片 B', 'Set as Candidate B')
              }
            >
              <img src={p.imageUrl} alt={p.meta.filename} loading="lazy" />
              <span className="cl-cmp-strip-tag">
                {isA ? 'A' : isB ? 'B' : `${String(idx + 1).padStart(2, '0')}`}
              </span>
            </button>
          );
        })}
      </footer>
    </div>
  );
};

