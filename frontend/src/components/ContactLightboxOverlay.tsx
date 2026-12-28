import React, { useEffect, useMemo, useState } from 'react';
import type { FilmstripFilterMode, PhotoAsset, UiLanguageId } from '../types';
import { isGeometryIdentity } from '../engine/colorMath';
import { tr } from '../i18n';

export type LightboxGridDensity = 'compact' | 'standard' | 'large';
export type LightboxSortMode = 'order' | 'rating-desc' | 'picked-first';

export interface ContactLightboxOverlayProps {
  open: boolean;
  photos: PhotoAsset[];
  activePhotoId: string;
  filterMode: FilmstripFilterMode;
  uiLanguage?: UiLanguageId;
  onChangeFilterMode: (mode: FilmstripFilterMode) => void;
  onSelectPhoto: (id: string, exitToDarkroom?: boolean) => void;
  onTogglePick: (id: string) => void;
  onSetRating: (stars: number, id: string) => void;
  onCompareWithActive: (candidateId: string) => void;
  onOpenSelectiveSync: () => void;
  onClose: () => void;
}

function isPhotoEdited(p: PhotoAsset): boolean {
  const r = p.recipe;
  return (
    (r.profileId !== 'none' && r.profileId !== 'optical-standard') ||
    Boolean(r.spectral?.enabled) ||
    !isGeometryIdentity(r.geometry) ||
    (r.spotHeals?.length ?? 0) > 0 ||
    (r.localMasks?.some((m) => m.enabled) ?? false) ||
    Math.abs(r.exposure) > 0.01 ||
    Math.abs(r.contrast) > 0.5 ||
    Math.abs(r.temperature) > 0.5 ||
    p.frame.enabled ||
    Boolean(p.frame.watermarkEnabled)
  );
}

export const ContactLightboxOverlay: React.FC<ContactLightboxOverlayProps> = ({
  open,
  photos,
  activePhotoId,
  filterMode,
  uiLanguage = 'zh',
  onChangeFilterMode,
  onSelectPhoto,
  onTogglePick,
  onSetRating,
  onCompareWithActive,
  onOpenSelectiveSync,
  onClose,
}) => {
  const [density, setDensity] = useState<LightboxGridDensity>('standard');
  const [sortMode, setSortMode] = useState<LightboxSortMode>('order');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const visiblePhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = photos.filter((p) => {
      if (filterMode === 'picked' && !p.picked) return false;
      if (filterMode === 'rated3' && (p.rating ?? 0) < 3) return false;
      if (filterMode === 'raw' && !p.meta.isRaw) return false;
      if (filterMode === 'edited' && !isPhotoEdited(p)) return false;
      if (q) {
        const hay = `${p.meta.filename} ${p.meta.cameraFull} ${p.meta.lens}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === 'rating-desc') {
      return [...filtered].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    }
    if (sortMode === 'picked-first') {
      return [...filtered].sort((a, b) => {
        if (Boolean(b.picked) !== Boolean(a.picked)) return b.picked ? 1 : -1;
        return (b.rating ?? 0) - (a.rating ?? 0);
      });
    }
    return filtered;
  }, [photos, filterMode, sortMode, searchQuery]);

  const pickedCount = useMemo(() => photos.filter((p) => p.picked).length, [photos]);
  const colCount = density === 'compact' ? 6 : density === 'large' ? 3 : 4;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      if (e.key === 'Escape' || (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'g')) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Enter' && activePhotoId) {
        e.preventDefault();
        e.stopPropagation();
        onSelectPhoto(activePhotoId, true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'p' && activePhotoId) {
        e.preventDefault();
        e.stopPropagation();
        onTogglePick(activePhotoId);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-5]$/.test(e.key) && activePhotoId) {
        e.preventDefault();
        e.stopPropagation();
        onSetRating(Number(e.key), activePhotoId);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'x' && visiblePhotos.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        const curIdx = Math.max(0, visiblePhotos.findIndex((p) => p.id === activePhotoId));
        const partner = visiblePhotos[(curIdx + 1) % visiblePhotos.length];
        if (partner && partner.id !== activePhotoId) {
          onCompareWithActive(partner.id);
        }
        return;
      }

      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        visiblePhotos.length > 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        const curIdx = Math.max(0, visiblePhotos.findIndex((p) => p.id === activePhotoId));
        let nextIdx = curIdx;
        if (e.key === 'ArrowLeft') nextIdx = Math.max(0, curIdx - 1);
        else if (e.key === 'ArrowRight') nextIdx = Math.min(visiblePhotos.length - 1, curIdx + 1);
        else if (e.key === 'ArrowUp') nextIdx = Math.max(0, curIdx - colCount);
        else if (e.key === 'ArrowDown') nextIdx = Math.min(visiblePhotos.length - 1, curIdx + colCount);
        if (visiblePhotos[nextIdx]) {
          onSelectPhoto(visiblePhotos[nextIdx].id, false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    open,
    activePhotoId,
    visiblePhotos,
    colCount,
    onClose,
    onSelectPhoto,
    onTogglePick,
    onSetRating,
    onCompareWithActive,
  ]);

  if (!open) return null;

  return (
    <div className="cl-lightbox-overlay" role="dialog" aria-modal="true">
      <header className="cl-lightbox-header">
        <div className="cl-lightbox-title-block">
          <span className="cl-lightbox-kicker">CONTACT SHEET LIGHTBOX</span>
          <h2 className="cl-lightbox-title">
            {tr(uiLanguage, '全屏接触印相灯箱', 'Contact Lightbox')}
          </h2>
          <span className="cl-lightbox-stats">
            {visiblePhotos.length}/{photos.length} {tr(uiLanguage, '张底片', 'frames')} ·{' '}
            {tr(uiLanguage, '已精选', 'Picked')} {pickedCount}
          </span>
        </div>

        <div className="cl-lightbox-toolbar">
          <input
            type="text"
            className="cl-text-input cl-lightbox-search"
            placeholder={tr(uiLanguage, '检索文件名 / 机身 / 镜头...', 'Filter filename or lens...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          <div className="cl-ws-filters">
            {(
              [
                ['all', tr(uiLanguage, '全部', 'All')],
                ['picked', tr(uiLanguage, '精选', 'Picked')],
                ['rated3', tr(uiLanguage, '3星+', '3+ Stars')],
                ['edited', tr(uiLanguage, '已修', 'Edited')],
                ['raw', 'RAW'],
              ] as Array<[FilmstripFilterMode, string]>
            ).map(([fid, label]) => (
              <button
                key={fid}
                type="button"
                className={`cl-ws-filter-pill ${filterMode === fid ? 'is-active' : ''}`}
                onClick={() => onChangeFilterMode(fid)}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            className="cl-select cl-lightbox-sort"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as LightboxSortMode)}
          >
            <option value="order">{tr(uiLanguage, '按原始顺序', 'Original Order')}</option>
            <option value="picked-first">{tr(uiLanguage, '精选旗标优先', 'Picked First')}</option>
            <option value="rating-desc">{tr(uiLanguage, '按星级降序', 'Highest Rated')}</option>
          </select>

          <div className="cl-ws-filters">
            {(
              [
                ['compact', tr(uiLanguage, '紧凑', '6-Col')],
                ['standard', tr(uiLanguage, '标准', '4-Col')],
                ['large', tr(uiLanguage, '大图', '3-Col')],
              ] as Array<[LightboxGridDensity, string]>
            ).map(([did, label]) => (
              <button
                key={did}
                type="button"
                className={`cl-ws-filter-pill ${density === did ? 'is-active' : ''}`}
                onClick={() => setDensity(did)}
              >
                {label}
              </button>
            ))}
          </div>

          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="cl-btn"
                onClick={onOpenSelectiveSync}
                data-tooltip={tr(uiLanguage, '选择性批量同步参数', 'Selective Recipe Sync')}
              >
                {tr(uiLanguage, '选择性同步', 'Sync...')}
              </button>
              <button
                type="button"
                className="cl-btn"
                onClick={() => {
                  const curIdx = Math.max(0, visiblePhotos.findIndex((p) => p.id === activePhotoId));
                  const partner = visiblePhotos[(curIdx + 1) % visiblePhotos.length] ?? photos.find((p) => p.id !== activePhotoId);
                  if (partner && partner.id !== activePhotoId) {
                    onCompareWithActive(partner.id);
                  }
                }}
                data-tooltip={tr(uiLanguage, '进入双图同屏比对 (X)', 'Dual-Photo Compare (X)')}
              >
                {tr(uiLanguage, '双图比对 (X)', 'Compare (X)')}
              </button>
            </>
          )}

          <button
            type="button"
            className="cl-btn cl-btn-accent"
            onClick={onClose}
            data-tooltip={tr(uiLanguage, '返回暗房主工作台 (G)', 'Return to Darkroom (G)')}
          >
            {tr(uiLanguage, '返回暗房 (G)', 'Darkroom (G)')}
          </button>
        </div>
      </header>

      <div className="cl-lightbox-hint-bar">
        <span>
          {tr(
            uiLanguage,
            '方向键移动选框 · P 键标记精选 · 数字 1-5 星级打分 (0 清零) · 双击或按 Enter 进入精修 · X 键双图焦点比对',
            'Arrow keys navigate · P Pick · 1-5 Stars · Double-click or Enter to grade · X Compare'
          )}
        </span>
      </div>

      <div className={`cl-lightbox-grid density-${density}`}>
        {visiblePhotos.length === 0 ? (
          <div className="cl-lightbox-empty">
            <p>{tr(uiLanguage, '当前筛选条件下暂无匹配底片', 'No frames match current filter')}</p>
            <button
              type="button"
              className="cl-btn"
              onClick={() => {
                onChangeFilterMode('all');
                setSearchQuery('');
              }}
            >
              {tr(uiLanguage, '显示全部底片', 'Show All Frames')}
            </button>
          </div>
        ) : (
          visiblePhotos.map((p, idx) => {
            const isActive = p.id === activePhotoId;
            const stars = p.rating ?? 0;
            return (
              <div
                key={p.id}
                className={`cl-lb-card ${isActive ? 'is-active' : ''} ${p.picked ? 'is-picked' : ''}`}
                onClick={() => onSelectPhoto(p.id, false)}
                onDoubleClick={() => onSelectPhoto(p.id, true)}
              >
                <div className="cl-lb-card-top">
                  <span className="cl-lb-frame-code">{String(idx + 1).padStart(2, '0')}A</span>
                  <div className="cl-lb-badges">
                    {p.meta.isRaw && <span className="cl-lb-chip is-raw">RAW</span>}
                    {p.recipe.spectral?.enabled && <span className="cl-lb-chip">81λ</span>}
                    {(p.recipe.spotHeals?.length ?? 0) > 0 && (
                      <span className="cl-lb-chip">{tr(uiLanguage, '祛斑', 'Heal')}</span>
                    )}
                    {!isGeometryIdentity(p.recipe.geometry) && (
                      <span className="cl-lb-chip">{tr(uiLanguage, '裁切', 'Crop')}</span>
                    )}
                    {(p.frame.enabled || p.frame.watermarkEnabled) && (
                      <span className="cl-lb-chip">{tr(uiLanguage, '装裱', 'Mount')}</span>
                    )}
                  </div>
                  {photos.length > 1 && !isActive && (
                    <button
                      type="button"
                      className="cl-lb-compare-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCompareWithActive(p.id);
                      }}
                      data-tooltip={tr(uiLanguage, '与当前主片双图比对', 'Compare against Select A')}
                    >
                      {tr(uiLanguage, '比对', 'Compare')}
                    </button>
                  )}
                </div>

                <div className="cl-lb-Well">
                  <img src={p.imageUrl} alt={p.meta.filename} loading="lazy" />
                </div>

                <div className="cl-lb-card-foot">
                  <div className="cl-lb-meta-row">
                    <span className="cl-lb-filename">{p.meta.filename}</span>
                    <span className="cl-lb-specs">
                      {[p.meta.focalLength, p.meta.aperture, p.meta.iso].filter(Boolean).join(' · ') ||
                        `${p.meta.originalWidth}×${p.meta.originalHeight}`}
                    </span>
                  </div>

                  <div className="cl-lb-cull-row" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`cl-lb-pick-btn ${p.picked ? 'is-on' : ''}`}
                      onClick={() => onTogglePick(p.id)}
                      data-tooltip={tr(uiLanguage, '精选旗标 (P)', 'Toggle Pick (P)')}
                    >
                      <svg
                        viewBox="0 0 14 14"
                        width="11"
                        height="11"
                        fill={p.picked ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        strokeWidth="1.4"
                      >
                        <path d="M3 1.8v10.4M3 2.2h7.6l-2.1 2.7 2.1 2.7H3" />
                      </svg>
                    </button>

                    <div className="cl-lb-stars">
                      {[1, 2, 3, 4, 5].map((st) => {
                        const on = stars >= st;
                        return (
                          <button
                            key={st}
                            type="button"
                            className={`cl-star-btn ${on ? 'is-on' : ''}`}
                            onClick={() => onSetRating(st, p.id)}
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

                    <button
                      type="button"
                      className="cl-lb-open-btn"
                      onClick={() => onSelectPhoto(p.id, true)}
                    >
                      {tr(uiLanguage, '精修', 'Grade')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

