import React, { useEffect, useMemo, useState } from 'react';
import type { PhotoAsset, UiLanguageId } from '../types';
import { isCurvesIdentity, isGeometryIdentity } from '../engine/colorMath';
import { tr } from '../i18n';

export type SyncTargetScope = 'filtered' | 'picked' | 'rated3' | 'all';

export interface SelectiveSyncModules {
  lutProfile: boolean;
  spectral: boolean;
  whiteBalance: boolean;
  basicTone: boolean;
  preserveAutoExposure: boolean;
  curves: boolean;
  detailAndDenoise: boolean;
  colorGrading: boolean;
  emulsionAndOptics: boolean;
  selectiveColor: boolean;
  localMasksAndDb: boolean;
  cropAndGeometry: boolean;
  spotHeals: boolean;
  frameAndWatermark: boolean;
}

export const DEFAULT_RECOMMENDED_SYNC_MODULES: SelectiveSyncModules = {
  lutProfile: true,
  spectral: true,
  whiteBalance: true,
  basicTone: true,
  preserveAutoExposure: false,
  curves: true,
  detailAndDenoise: true,
  colorGrading: true,
  emulsionAndOptics: true,
  selectiveColor: false,
  localMasksAndDb: false,
  cropAndGeometry: false,
  spotHeals: false,
  frameAndWatermark: true,
};

export interface SelectiveSyncModalProps {
  open: boolean;
  sourcePhoto: PhotoAsset | null;
  allPhotos: PhotoAsset[];
  filteredPhotos: PhotoAsset[];
  emulsionLabel: string;
  uiLanguage?: UiLanguageId;
  onConfirmSync: (scope: SyncTargetScope, modules: SelectiveSyncModules) => void;
  onClose: () => void;
}

export const SelectiveSyncModal: React.FC<SelectiveSyncModalProps> = ({
  open,
  sourcePhoto,
  allPhotos,
  filteredPhotos,
  emulsionLabel,
  uiLanguage = 'zh',
  onConfirmSync,
  onClose,
}) => {
  const [scope, setScope] = useState<SyncTargetScope>('filtered');
  const [modules, setModules] = useState<SelectiveSyncModules>(() => ({
    ...DEFAULT_RECOMMENDED_SYNC_MODULES,
  }));

  const counts = useMemo(() => {
    const srcId = sourcePhoto?.id ?? '';
    return {
      filtered: filteredPhotos.filter((p) => p.id !== srcId).length,
      picked: allPhotos.filter((p) => p.id !== srcId && p.picked).length,
      rated3: allPhotos.filter((p) => p.id !== srcId && (p.rating ?? 0) >= 3).length,
      all: allPhotos.filter((p) => p.id !== srcId).length,
    };
  }, [allPhotos, filteredPhotos, sourcePhoto?.id]);

  useEffect(() => {
    if (!open) return;
    if (counts.filtered > 0) {
      setScope('filtered');
    } else if (counts.picked > 0) {
      setScope('picked');
    } else {
      setScope('all');
    }
  }, [open, counts.filtered, counts.picked]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !sourcePhoto) return null;

  const r = sourcePhoto.recipe;
  const f = sourcePhoto.frame;
  const targetCount = counts[scope];

  const toggleMod = (key: keyof SelectiveSyncModules) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (kind: 'recommended' | 'film-only' | 'all' | 'none') => {
    if (kind === 'recommended') {
      setModules({ ...DEFAULT_RECOMMENDED_SYNC_MODULES });
    } else if (kind === 'film-only') {
      setModules({
        lutProfile: true,
        spectral: true,
        whiteBalance: true,
        basicTone: false,
        preserveAutoExposure: false,
        curves: false,
        detailAndDenoise: false,
        colorGrading: false,
        emulsionAndOptics: true,
        selectiveColor: false,
        localMasksAndDb: false,
        cropAndGeometry: false,
        spotHeals: false,
        frameAndWatermark: false,
      });
    } else if (kind === 'all') {
      setModules({
        lutProfile: true,
        spectral: true,
        whiteBalance: true,
        basicTone: true,
        preserveAutoExposure: modules.preserveAutoExposure,
        curves: true,
        detailAndDenoise: true,
        colorGrading: true,
        emulsionAndOptics: true,
        selectiveColor: true,
        localMasksAndDb: true,
        cropAndGeometry: true,
        spotHeals: true,
        frameAndWatermark: true,
      });
    } else {
      setModules({
        lutProfile: false,
        spectral: false,
        whiteBalance: false,
        basicTone: false,
        preserveAutoExposure: false,
        curves: false,
        detailAndDenoise: false,
        colorGrading: false,
        emulsionAndOptics: false,
        selectiveColor: false,
        localMasksAndDb: false,
        cropAndGeometry: false,
        spotHeals: false,
        frameAndWatermark: false,
      });
    }
  };

  const checkedCount = [
    modules.lutProfile,
    modules.spectral,
    modules.whiteBalance,
    modules.basicTone,
    modules.curves,
    modules.detailAndDenoise,
    modules.colorGrading,
    modules.emulsionAndOptics,
    modules.selectiveColor,
    modules.localMasksAndDb,
    modules.cropAndGeometry,
    modules.spotHeals,
    modules.frameAndWatermark,
  ].filter(Boolean).length;

  const items: Array<{
    key: keyof SelectiveSyncModules;
    title: string;
    detail: string;
    badge?: string;
    caution?: boolean;
  }> = [
    {
      key: 'lutProfile',
      title: tr(uiLanguage, '潜影色典 / 自建 3D LUT 与色域', '3D LUT Profile & Output Gamut'),
      detail: tr(uiLanguage, '同步 LUT 母本、浓度百分比与输出 ICC 色域', 'Profile ID, LUT strength & ICC gamut'),
      badge: emulsionLabel,
    },
    {
      key: 'spectral',
      title: tr(uiLanguage, '81λ 物理光谱暗房配方', '81-Band Spectral Darkroom'),
      detail: tr(uiLanguage, '胶卷乳剂、冲洗工艺、银盐相纸、YMC 滤色头与片幅', 'Film stock, process, print paper & YMC'),
      badge: r.spectral?.enabled ? tr(uiLanguage, '已启用', 'Active') : undefined,
    },
    {
      key: 'whiteBalance',
      title: tr(uiLanguage, '色温与色调 (White Balance)', 'White Balance'),
      detail: `Temp ${r.temperature >= 0 ? '+' : ''}${r.temperature} · Tint ${r.tint >= 0 ? '+' : ''}${r.tint}`,
    },
    {
      key: 'basicTone',
      title: tr(uiLanguage, '基础影调与曝光度', 'Exposure & Tonal Dynamic'),
      detail: tr(uiLanguage, '曝光、对比度、高光、阴影、白色阶与黑色阶', 'EV, contrast, highlights, shadows, whites & blacks'),
      badge: `${r.exposure >= 0 ? '+' : ''}${r.exposure.toFixed(2)} EV`,
    },
    {
      key: 'curves',
      title: tr(uiLanguage, '胶片特性曲线与四通道样条曲线', 'Sensitometric & RGB Curves'),
      detail: tr(uiLanguage, '趾部、反差斜率、高光肩部、暗部胶雾与 RGB 曲线', 'Toe, slope, shoulder, matte fade & spline'),
      badge: !isCurvesIdentity(r.curves) ? tr(uiLanguage, '自定义曲线', 'Custom') : undefined,
    },
    {
      key: 'detailAndDenoise',
      title: tr(uiLanguage, '光学锐化、高感降噪、去雾与自然饱和', 'Sharpen, Denoise, Dehaze & Vibrance'),
      detail: tr(uiLanguage, '清晰度、去雾、细节半径锐化、明度/彩噪抑制与肤色保护', 'Clarity, dehaze, USM, NR & skin shield'),
    },
    {
      key: 'colorGrading',
      title: tr(uiLanguage, '八通道混色器、三路色轮与相机三原色', '8-Band Mixer, 3-Way Wheels & Calibration'),
      detail: tr(uiLanguage, 'OKLCH 色相/纯度/明度混色、冷暖分级色轮与红绿蓝三原色', 'OKLCH mixer, split toning & RGB primaries'),
    },
    {
      key: 'emulsionAndOptics',
      title: tr(uiLanguage, '银盐颗粒、光晕、柔光与镜头性格', 'Film Grain, Halation, Bloom & Character Optics'),
      detail: tr(uiLanguage, '颗粒、反光晕、柔光镜、暗角、旋焦、变形宽银幕与胶片漏光', 'Grain, halation, bloom, vignette & vintage optics'),
    },
    {
      key: 'frameAndWatermark',
      title: tr(uiLanguage, '画框装裱与透明签名水印 (保留各图独立 EXIF)', 'Frame Mount & 9-Grid Watermark'),
      detail: tr(uiLanguage, '仅同步画框版式与九宫格签名水印，绝不串用当前照片 EXIF 参数', 'Syncs mount & signature while keeping each photo EXIF'),
      badge: f.enabled || f.watermarkEnabled ? tr(uiLanguage, '已配置', 'Configured') : undefined,
    },
    {
      key: 'selectiveColor',
      title: tr(uiLanguage, 'OKLCH 局部留色引擎', 'OKLCH Selective Color'),
      detail: tr(uiLanguage, '保留指定色相窗口并将背景转为黑白银盐', 'Isolate target hue ranges against monochrome'),
      badge: r.selective.enabled ? tr(uiLanguage, '已开启', 'On') : undefined,
      caution: true,
    },
    {
      key: 'localMasksAndDb',
      title: tr(uiLanguage, '局部蒙版与暗房遮挡烧灼', 'Local Masks & Dodge/Burn'),
      detail: tr(uiLanguage, '同步渐变/径向/画笔蒙版图层（仅建议同机位连拍勾选）', 'Recommended only for tripod/burst frames'),
      badge: r.localMasks.length > 0 ? `${r.localMasks.length} ${tr(uiLanguage, '层', 'layers')}` : undefined,
      caution: true,
    },
    {
      key: 'cropAndGeometry',
      title: tr(uiLanguage, '二次构图裁剪、旋转与移轴焦平面', 'Crop, Horizon Straighten & Tilt-Shift'),
      detail: tr(uiLanguage, '默认不勾选，防止横竖构图混排照片被错误裁切', 'Unchecked by default to protect mixed framing'),
      badge: !isGeometryIdentity(r.geometry) ? tr(uiLanguage, '已裁剪', 'Cropped') : undefined,
      caution: true,
    },
    {
      key: 'spotHeals',
      title: tr(uiLanguage, '污点与传感器灰尘修复点', 'Spot Healing Patches'),
      detail: tr(uiLanguage, '可一键批量清除同批次照片固定位置的 CMOS 灰尘斑', 'Ideal for fixed CMOS sensor dust across a roll'),
      badge: (r.spotHeals?.length ?? 0) > 0 ? `${r.spotHeals!.length} ${tr(uiLanguage, '处', 'spots')}` : undefined,
      caution: true,
    },
  ];

  return (
    <div className="cl-modal-backdrop" onClick={onClose}>
      <div
        className="cl-sync-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cl-sync-head">
          <div>
            <span className="cl-lightbox-kicker">SELECTIVE RECIPE SYNCHRONIZATION</span>
            <h3>{tr(uiLanguage, '选择性参数批量同步', 'Synchronize Develop Settings')}</h3>
            <p className="cl-sync-sub">
              {tr(uiLanguage, '源底片：', 'Source: ')}
              <strong>{sourcePhoto.meta.filename}</strong>
            </p>
          </div>
          <button type="button" className="cl-modal-close" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="cl-sync-scope-bar">
          <span className="cl-sync-scope-label">{tr(uiLanguage, '同步目标范围', 'Target Scope')}</span>
          <div className="cl-sync-scope-pills">
            {(
              [
                ['filtered', `${tr(uiLanguage, '当前筛选列表', 'Current Filter')} (${counts.filtered})`],
                ['picked', `${tr(uiLanguage, '仅精选旗标', 'Picked Only')} (${counts.picked})`],
                ['rated3', `${tr(uiLanguage, '3星及以上', '3+ Stars')} (${counts.rated3})`],
                ['all', `${tr(uiLanguage, '全部其他底片', 'All Other Frames')} (${counts.all})`],
              ] as Array<[SyncTargetScope, string]>
            ).map(([sid, label]) => (
              <button
                key={sid}
                type="button"
                className={`cl-ws-filter-pill ${scope === sid ? 'is-active' : ''}`}
                onClick={() => setScope(sid)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="cl-sync-preset-row">
          <span>{tr(uiLanguage, '快捷勾选模板：', 'Quick Presets:')}</span>
          <div className="cl-sync-preset-btns">
            <button type="button" className="cl-chip-btn" onClick={() => applyPreset('recommended')}>
              {tr(uiLanguage, '推荐冲印同步', 'Recommended')}
            </button>
            <button type="button" className="cl-chip-btn" onClick={() => applyPreset('film-only')}>
              {tr(uiLanguage, '仅胶卷与白平衡', 'Film & WB Only')}
            </button>
            <button type="button" className="cl-chip-btn" onClick={() => applyPreset('all')}>
              {tr(uiLanguage, '全选', 'Check All')}
            </button>
            <button type="button" className="cl-chip-btn" onClick={() => applyPreset('none')}>
              {tr(uiLanguage, '清空', 'Clear')}
            </button>
          </div>
        </div>

        <div className="cl-sync-grid">
          {items.map((item) => {
            const checked = Boolean(modules[item.key]);
            return (
              <label
                key={item.key}
                className={`cl-sync-item ${checked ? 'is-checked' : ''} ${item.caution ? 'is-local' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleMod(item.key)}
                />
                <div className="cl-sync-item-body">
                  <div className="cl-sync-item-top">
                    <span className="cl-sync-item-title">{item.title}</span>
                    {item.badge && <span className="cl-sync-item-badge">{item.badge}</span>}
                  </div>
                  <span className="cl-sync-item-desc">{item.detail}</span>
                </div>
              </label>
            );
          })}
        </div>

        {modules.basicTone && (
          <label className="cl-sync-auto-exp-row">
            <input
              type="checkbox"
              checked={modules.preserveAutoExposure}
              onChange={() => toggleMod('preserveAutoExposure')}
            />
            <span>
              {tr(
                uiLanguage,
                '按各目标底片自身测光动态微调基础曝光（适合明暗跨度较大的外景卷）',
                'Adapt base photometry to each target frame scene metering'
              )}
            </span>
          </label>
        )}

        <footer className="cl-sync-foot">
          <span className="cl-sync-summary">
            {tr(uiLanguage, '已选', 'Selected')} <strong>{checkedCount}</strong>{' '}
            {tr(uiLanguage, '项模块 -> 将应用至', 'modules -> applying to')}{' '}
            <strong>{targetCount}</strong> {tr(uiLanguage, '张底片（支持独立 Ctrl+Z 撤销）', 'frames (Undo supported)')}
          </span>
          <div className="cl-sync-foot-btns">
            <button type="button" className="cl-btn" onClick={onClose}>
              {tr(uiLanguage, '取消', 'Cancel')}
            </button>
            <button
              type="button"
              className="cl-btn cl-btn-accent"
              disabled={checkedCount === 0 || targetCount === 0}
              onClick={() => onConfirmSync(scope, modules)}
            >
              {tr(uiLanguage, '立即同步', 'Synchronize')} ({targetCount})
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

