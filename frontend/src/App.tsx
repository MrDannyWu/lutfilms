import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  apiCheckSystemUpdate,
  apiClearDiskCache,
  apiClearPersistedSession,
  apiConsumeDesktopLaunchPaths,
  apiDecodeFloat16P3,
  apiDecodePhotoCached,
  apiDesktopOpenProjectDialog,
  apiDesktopRevealPath,
  apiDesktopSaveFile,
  apiDesktopSyncWindowTheme,
  apiEncodeMasterWithMetadata,
  apiExportProjectArchive,
  apiExportZinePdf,
  apiFetchBootstrap,
  apiFetchCachedFloat16P3,
  apiFetchCacheStats,
  apiFetchServerLogs,
  apiFetchSettings,
  apiImportProjectArchiveFile,
  apiLoadSample,
  apiLoadSampleFloat16P3,
  apiLoadWorkspacePhoto,
  apiMatchReference,
  apiOpenFolderInOs,
  apiOpenFolderWorkspace,
  apiRestoreImportPhoto,
  apiSavePersistedSession,
  apiSendDesktopHeartbeat,
  apiSolveSpectralLut,
  apiUpdateSettings,
  type DiagnosticLogRecord,
  type PersistedSessionPayload,
  type ProjectArchiveImportResponse,
  type SpectralCatalogResponse,
  loadImageElement,
} from './api';
import {
  clearClientLogs,
  getClientLogs,
  installGlobalClientErrorHandlers,
  mergeDiagnosticLogs,
  recordClientLog,
} from './logger';
import {
  BRAND_TAB_I18N,
  INSPECTOR_TAB_I18N,
  SCENE_TAG_I18N,
  THEME_SHORT_I18N,
  UI_LANGUAGE_OPTIONS,
  tr,
} from './i18n';
import { ColorWheelControl } from './components/ColorWheelControl';
import { CropStageOverlay, type CropGuideStyle } from './components/CropStageOverlay';
import { DirectManipulationOverlay, type BrushReticleState } from './components/DirectManipulationOverlay';
import { FolderWorkspaceModal } from './components/FolderWorkspaceModal';
import { LiveHistogram, type ScopeTelemetryData } from './components/LiveHistogram';
import { ObsidianTooltip } from './components/ObsidianTooltip';
import { OnboardingTour } from './components/OnboardingTour';
import { CommandPalette, type CommandPaletteItem } from './components/CommandPalette';
import { ContactLightboxOverlay } from './components/ContactLightboxOverlay';
import { DualCompareStage } from './components/DualCompareStage';
import { OpticalLoupeOverlay } from './components/OpticalLoupeOverlay';
import { PrecisionSlider } from './components/PrecisionSlider';
import { PreferencesModal, type PreferencesTabId } from './components/PreferencesModal';
import {
  SelectiveSyncModal,
  type SelectiveSyncModules,
  type SyncTargetScope,
} from './components/SelectiveSyncModal';
import { SpotHealStageOverlay } from './components/SpotHealStageOverlay';
import { ToneCurveEditor } from './components/ToneCurveEditor';
import {
  buildBradfordWhiteBalanceGains,
  computeAspectLockedCropRect,
  CROP_ASPECT_PRESETS,
  createDefaultDodgeBurnConfig,
  createDefaultFrame,
  createDefaultGeometryConfig,
  createDefaultLocalMaskAdjustments,
  createDefaultRecipe,
  createDefaultSpectralConfig,
  createEmptyMixer,
  createIdentityCurves,
  createLocalMaskLayer,
  FILM_FORMAT_SCALE_MAP,
  getCroppedOutputDimensions,
  getUprightDimensions,
  isCurvesIdentity,
  isGeometryIdentity,
  isLocalMaskAdjustmentsZero,
  linearSrgbToOklab,
  LOCAL_MASK_TYPE_LABELS,
  MAX_LOCAL_MASK_LAYERS,
  MAX_SPOT_HEAL_PATCHES,
  MIXER_BAND_META,
  MIXER_BAND_ORDER,
  normalizeDevelopRecipe,
  parseCubeLutFile,
  resampleLut3D,
  resolveCropTargetAspect,
  srgbPixelToOklch,
  srgbToLinear,
} from './engine/colorMath';
import {
  loadAllCustomLutsFromVault,
  removeCustomLutsFromVault,
  upsertCustomLutsInVault,
} from './engine/customLutStore';
import {
  applySpotHealsToCanvas2D,
  applySpotHealsToFloat16P3,
  buildSpotHealsSignature,
  createSpotHealPatch,
  findOptimalHealSourceUv,
  float16ToFloat32,
  mapOutUvToSourceUvTS,
} from './engine/spotHealEngine';
import {
  extractWatermarkPatchFromFrame,
  loadWatermarkPreference,
  saveWatermarkPreference,
  synthesizeCalligraphicSignatureDataUrl,
  WATERMARK_GRID_OPTIONS,
} from './engine/watermarkStore';
import {
  buildIdentityLut33,
  BUILTIN_FILM_PROFILES,
  exportRecipeAsCubeLut,
  getProfileById,
  isNoLutProfile,
  NO_LUT_PROFILE_ID,
} from './engine/filmProfiles';
import { generateCustomLutThumbnails, generateFilmThumbnails } from './engine/profileThumbnails';
import {
  extractRecipeFromPngBytes,
  parseLutFilmsRecipeFile,
  renderLutFilmsRecipeCardBlob,
  renderZineMonographPageBlobs,
} from './engine/recipeCardExporter';
import { ChromaWebGLEngine } from './engine/webglRenderer';
import { BRAND_OPTIONS } from './frames/brandLogos';
import {
  drawSplitCompareOverlay,
  drawTestStripOverlay,
  FRAME_STYLES,
  getLastFramedPhotoRect,
  renderFramedOutput,
} from './frames/frameRenderer';
import type {
  LutFilmsPortablePackage,
  AnamorphicTint,
  AppSettings,
  BrandId,
  CacheStats,
  CanvasBackdropId,
  CropAspectPresetId,
  CropGeometryConfig,
  CustomLutItem,
  DesktopRuntimeInfo,
  DesktopSaveKind,
  DetectedColorBand,
  DevelopRecipe,
  FilmFormatId,
  FilmstripFilterMode,
  FrameAspectRatio,
  FrameCategoryId,
  FrameConfig,
  FrameFontVoice,
  GrainEmulsionMode,
  LightLeakStyle,
  LocalMaskAdjustments,
  LocalMaskLayer,
  LocalMaskType,
  MixerBandId,
  OutputColorGamut,
  PaperStockId,
  PersistedPhotoState,
  PhotoAsset,
  PhotoMetadata,
  ProfileBrandGroup,
  ProfileSceneTag,
  RecipeSnapshot,
  SavedUserPreset,
  SceneAnalysis,
  ScopeViewMode,
  SpatialMaskMode,
  SpectralDarkroomConfig,
  SpectralPrintMediumId,
  SpectralProcessId,
  SpotHealMode,
  StudioThemeId,
  TestStripMode,
  WatermarkGridPosition,
  WatermarkToneMode,
} from './types';

type InspectorTab = 'develop' | 'spectral' | 'masking' | 'selective' | 'optics' | 'frame';
type SurroundTone = 'obsidian' | 'dark' | 'gray18' | 'gallery';

interface HistoryEntry {
  recipe: DevelopRecipe;
  frame: FrameConfig;
}

const USER_PRESETS_KEY = 'lutfilms.user_presets.v1';
const LEGACY_USER_PRESETS_KEY = 'actinor.user_presets.v1';
const ONBOARDING_STORAGE_KEY = 'lutfilms.onboarding.v1';
const LEGACY_ONBOARDING_STORAGE_KEY = 'actinor.onboarding.v1';

const RAW_FILE_EXT_SET = new Set([
  '.arw',
  '.raf',
  '.cr2',
  '.cr3',
  '.nef',
  '.nrw',
  '.dng',
  '.orf',
  '.rw2',
  '.pef',
  '.srw',
  '.3fr',
  '.fff',
  '.iiq',
]);

function isRawFilename(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && RAW_FILE_EXT_SET.has(name.slice(dot).toLowerCase());
}

const DEFAULT_SPECTRAL_CATALOG: SpectralCatalogResponse = {
  wavelengthRangeNm: [380, 780, 5],
  bandCount: 81,
  films: [
    { id: 'kodak_portra_400', name: 'Kodak Portra 400', subtitle: '经典专业人像彩色负片 · 柔顺肤色与宽广高光肩部', brand: 'kodak', kind: 'negative', iso: 400, defaultGrain: 17, defaultHalation: 9, defaultDir: 58 },
    { id: 'kodak_portra_160', name: 'Kodak Portra 160', subtitle: '超微粒商业棚拍负片 · 纯净中性肤色阶调', brand: 'kodak', kind: 'negative', iso: 160, defaultGrain: 10, defaultHalation: 7, defaultDir: 62 },
    { id: 'kodak_portra_800', name: 'Kodak Portra 800', subtitle: '高感光弱光负片 · 浓郁琥珀阴影与通透金调高光', brand: 'kodak', kind: 'negative', iso: 800, defaultGrain: 25, defaultHalation: 14, defaultDir: 52 },
    { id: 'kodak_ektar_100', name: 'Kodak Ektar 100', subtitle: '极细颗粒高饱和风光负片 · 高纯度红蓝表现', brand: 'kodak', kind: 'negative', iso: 100, defaultGrain: 8, defaultHalation: 8, defaultDir: 78 },
    { id: 'kodak_gold_200', name: 'Kodak Gold 200', subtitle: '经典暖金民用负片 · 浓郁午后阳光记忆色', brand: 'kodak', kind: 'negative', iso: 200, defaultGrain: 20, defaultHalation: 11, defaultDir: 46 },
    { id: 'kodak_ultramax_400', name: 'Kodak UltraMax 400', subtitle: '高反差街拍民用负片 · 明快红黄蓝分离', brand: 'kodak', kind: 'negative', iso: 400, defaultGrain: 24, defaultHalation: 13, defaultDir: 50 },
    { id: 'kodak_colorplus_200', name: 'Kodak ColorPlus 200', subtitle: '复古琥珀黄调胶卷 · 怀旧暖棕颗粒感', brand: 'kodak', kind: 'negative', iso: 200, defaultGrain: 22, defaultHalation: 12, defaultDir: 40 },
    { id: 'kodak_vision3_50d', name: 'Kodak Vision3 50D (5203)', subtitle: '日光型低感光电影负片 · 极致宽容度与纯净细节', brand: 'kodak', kind: 'negative', iso: 50, defaultGrain: 8, defaultHalation: 6, defaultDir: 66 },
    { id: 'kodak_vision3_250d', name: 'Kodak Vision3 250D (5207)', subtitle: '好莱坞主力日光电影负片 · 柔美自然电影层次', brand: 'kodak', kind: 'negative', iso: 250, defaultGrain: 14, defaultHalation: 8, defaultDir: 64 },
    { id: 'kodak_vision3_500t', name: 'Kodak Vision3 500T (5219)', subtitle: '钨丝灯夜景电影负片 · 经典冷青暗部与暖金灯光', brand: 'kodak', kind: 'negative', iso: 500, defaultGrain: 21, defaultHalation: 18, defaultDir: 60 },
    { id: 'fuji_pro_400h', name: 'Fujifilm Pro 400H', subtitle: '四层感光乳剂人像负片 · 清透薄荷青与白皙肤色', brand: 'fujifilm', kind: 'negative', iso: 400, defaultGrain: 15, defaultHalation: 8, defaultDir: 65 },
    { id: 'fuji_reala_ace', name: 'Fujifilm Reala Ace 100', subtitle: '第四感色层科学 · 精准消除荧光偏色与清脆翠绿', brand: 'fujifilm', kind: 'negative', iso: 100, defaultGrain: 11, defaultHalation: 7, defaultDir: 70 },
    { id: 'fuji_superia_400', name: 'Fujifilm Superia X-TRA 400', subtitle: '街头纪实负片 · 标志性青绿暗部与品红微偏', brand: 'fujifilm', kind: 'negative', iso: 400, defaultGrain: 22, defaultHalation: 11, defaultDir: 52 },
    { id: 'fuji_provia_100f', name: 'Fujifilm Provia 100F (RDP III)', subtitle: '标准专业反转正片 · 中性扎实阶调与丝滑反差', brand: 'fujifilm', kind: 'slide', iso: 100, defaultGrain: 9, defaultHalation: 5, defaultDir: 68 },
    { id: 'fuji_velvia_50', name: 'Fujifilm Velvia 50 (RVP 50)', subtitle: '传奇风光反转正片 · 浓烈光谱色纯度与深邃黑位', brand: 'fujifilm', kind: 'slide', iso: 50, defaultGrain: 8, defaultHalation: 6, defaultDir: 82 },
    { id: 'kodak_trix_400', name: 'Kodak Tri-X 400 (D-76)', subtitle: '全色黑白负片 · 浑厚银盐暗部与经典纪实颗粒', brand: 'kodak', kind: 'bw', iso: 400, defaultGrain: 30, defaultHalation: 10, defaultDir: 55 },
  ],
  processes: [
    { id: 'c41', name: 'C-41 标准显影', desc: '标准高温彩色负片显影，还原官方标定特性曲线' },
    { id: 'ecn2', name: 'ECN-2 电影原汤', desc: 'CD-3 低反差电影显影液，拓展约 1.5 档高光宽容度' },
    { id: 'e6', name: 'E-6 反转冲洗', desc: '首显+反转彩色正片工艺，若对负片使用将产生负片正冲高反差偏色' },
    { id: 'push1', name: 'Push +1 迫冲一档', desc: '延长显影时间 +1 EV，中暗部反差陡峭、颗粒与高光密度显著增强' },
    { id: 'push2', name: 'Push +2 迫冲两档', desc: '极限迫冲 +2 EV，强烈纪实反差、暗部微抬并伴随蓝黄交叉色偏' },
    { id: 'pull1', name: 'Pull -1 减感显影', desc: '缩短显影 -1 EV，柔和低反差，保护过曝高光层次' },
  ],
  printMedia: [
    { id: 'kodak_endura', name: 'Kodak Endura Premier 相纸', desc: '经典银盐彩色相纸 (RA-4)，暖调肤色圆润、黑位深沉厚重' },
    { id: 'fuji_crystal', name: 'Fujicolor Crystal Archive 相纸', desc: '富士晶彩银盐相纸，高光净白清透、青绿层次鲜明' },
    { id: 'kodak_2383', name: 'Kodak Vision3 2383 院线印片', desc: '院线电影正片印片胶片，标志性深邃蓝青暗部与黄金高光滚降' },
    { id: 'frontier_sp3000', name: 'Frontier SP-3000 光学冲扫', desc: '富士魔术手 CCD 光学扫描仪色度建模，明快通透带微青空气感' },
    { id: 'noritsu_hs1800', name: 'Noritsu HS-1800 诺日士冲扫', desc: '诺日士线性扫描色度建模，中性偏暖琥珀调，保留极宽阴影细节' },
    { id: 'clean_scan', name: '阿莱级无损平扫 (Flat Mastering)', desc: '仅移除片基橙色遮罩并做对数密度线性反转，保留最大后期空间' },
  ],
  formats: [
    { id: 'half135', name: '135 半格 (18×24mm)', gateWidthMm: 24.0, scale: 1.42 },
    { id: '135', name: '135 全画幅 (24×36mm)', gateWidthMm: 36.0, scale: 1.0 },
    { id: '645', name: '120 中画幅 645 (56×41.5mm)', gateWidthMm: 56.0, scale: 0.64 },
    { id: '6x6', name: '120 哈苏方画幅 6×6 (56×56mm)', gateWidthMm: 56.0, scale: 0.60 },
    { id: '6x7', name: '120 理想画幅 6×7 (56×70mm)', gateWidthMm: 70.0, scale: 0.51 },
    { id: '4x5', name: '4×5 大画幅页片 (102×127mm)', gateWidthMm: 127.0, scale: 0.28 },
  ],
};

function buildSpectralKey(s: SpectralDarkroomConfig): string {
  return [
    s.filmStock,
    s.process,
    Math.round(s.bleachBypass),
    s.printMedium,
    s.filterYellow.toFixed(1),
    s.filterMagenta.toFixed(1),
    s.filterCyan.toFixed(1),
    s.enlargerExp.toFixed(2),
    s.preFlash.toFixed(1),
  ].join('|');
}

const RAW_ACCEPT =
  'image/*,.arw,.raf,.cr2,.cr3,.nef,.nrw,.dng,.orf,.rw2,.pef,.srw,.3fr,.fff,.iiq,.tif,.tiff';

/**
 * Auto-populate frame metadata strictly from THIS photo's own recognized EXIF.
 * Never leaks camera/lens/exposure text from a previous photo or sample plate!
 */
function buildFrameFromPhotoExif(
  meta: PhotoMetadata,
  styleTemplate?: FrameConfig,
  activeProfileId?: string
): FrameConfig {
  const base = createDefaultFrame();
  const prof = activeProfileId && !isNoLutProfile(activeProfileId) ? getProfileById(activeProfileId) : null;

  // Inherit only layout/aesthetic preferences (styleId, paperStock, borderScale, photographer, stamp), NOT another photo's EXIF!
  const syncBrand = styleTemplate?.syncBrandWithProfile ?? false;
  let resolvedBrand: BrandId = 'none';
  if (syncBrand && prof && prof.brandLogo !== 'minimal') {
    resolvedBrand = prof.brandLogo;
  } else if (meta.brandKey && meta.brandKey !== 'minimal') {
    resolvedBrand = meta.brandKey;
  } else if (prof && prof.brandLogo !== 'minimal') {
    resolvedBrand = prof.brandLogo;
  }

  return {
    ...base,
    enabled: styleTemplate?.enabled ?? false,
    styleId: styleTemplate?.styleId ?? 'classic-bar',
    syncBrandWithProfile: syncBrand,
    brandLogo: resolvedBrand,
    logoColorMode: styleTemplate?.logoColorMode ?? 'authentic',
    logoScale: styleTemplate?.logoScale ?? 100,
    aspectRatio: styleTemplate?.aspectRatio ?? 'original',
    paperStock: styleTemplate?.paperStock ?? 'pure-white',
    fontVoice: styleTemplate?.fontVoice ?? 'sans',
    borderScale: styleTemplate?.borderScale ?? 100,
    shadowIntensity: styleTemplate?.shadowIntensity ?? 48,
    innerHairline: styleTemplate?.innerHairline ?? true,
    showPalette: styleTemplate?.showPalette ?? true,
    showDateStamp: styleTemplate?.showDateStamp ?? false,

    customStampUrl: styleTemplate?.customStampUrl ?? '',
    stampScale: styleTemplate?.stampScale ?? 100,
    stampOpacity: styleTemplate?.stampOpacity ?? 88,
    stampPosition: styleTemplate?.stampPosition ?? 'bar-right',

    ...((): Partial<FrameConfig> => {
      if (styleTemplate) {
        return {
          watermarkEnabled: Boolean(styleTemplate.watermarkEnabled),
          watermarkUrl: styleTemplate.watermarkUrl ?? '',
          watermarkPosition: styleTemplate.watermarkPosition ?? 'bottom-right',
          watermarkScale: styleTemplate.watermarkScale ?? 100,
          watermarkOpacity: styleTemplate.watermarkOpacity ?? 82,
          watermarkMarginX: styleTemplate.watermarkMarginX ?? 4,
          watermarkMarginY: styleTemplate.watermarkMarginY ?? 4,
          watermarkTone: styleTemplate.watermarkTone ?? 'original',
        };
      }
      const savedWm = loadWatermarkPreference();
      if (savedWm.autoApplyOnImport && savedWm.watermarkUrl) {
        return {
          watermarkEnabled: savedWm.watermarkEnabled,
          watermarkUrl: savedWm.watermarkUrl,
          watermarkPosition: savedWm.watermarkPosition,
          watermarkScale: savedWm.watermarkScale,
          watermarkOpacity: savedWm.watermarkOpacity,
          watermarkMarginX: savedWm.watermarkMarginX,
          watermarkMarginY: savedWm.watermarkMarginY,
          watermarkTone: savedWm.watermarkTone,
        };
      }
      return {};
    })(),

    // Auto-filled purely from this photo's recognized EXIF (empty string if absent so user can see/edit cleanly)
    cameraText: meta.cameraFull || '',
    lensText: meta.lens || '',
    focalText: meta.focalLength || '',
    apertureText: meta.aperture || '',
    shutterText: meta.shutterSpeed || '',
    isoText: meta.iso || '',
    photographer: meta.artist || styleTemplate?.photographer || '',
    captionText: prof ? prof.filmCode : '',
    dateText: meta.dateTime ? meta.dateTime.split(' ')[0] : '',
    stampText: meta.dateStamp || '',
    manualOverrides: {},
  };
}

function applyAutoPhotometryToRecipe(base: DevelopRecipe, analysis: SceneAnalysis): DevelopRecipe {
  const ap = analysis.autoParams;
  const wasDayToNight = base.profileId === 'bg-day-to-night';
  return {
    ...base,
    profileId: wasDayToNight ? 'fuji-classic-neg' : base.profileId,
    profileStrength: wasDayToNight ? 100 : base.profileStrength,
    exposure: ap.exposure ?? 0,
    contrast: ap.contrast ?? 0,
    highlights: ap.highlights ?? 0,
    shadows: ap.shadows ?? 0,
    whites: ap.whites ?? 0,
    blacks: ap.blacks ?? 0,
    temperature: ap.temperature ?? 0,
    tint: ap.tint ?? 0,
    clarity: ap.clarity ?? base.clarity,
    vibrance: ap.vibrance ?? 0,
    saturation: ap.saturation ?? 0,
    toe: ap.toe ?? base.toe,
    shoulder: ap.shoulder ?? base.shoulder,
    slope: 0,
    matteFade: 0,
    curves: createIdentityCurves(),
    selective: {
      ...base.selective,
      bwRedWeight: analysis.monochromeOptimal.bwWeights[0],
      bwGreenWeight: analysis.monochromeOptimal.bwWeights[1],
      bwBlueWeight: analysis.monochromeOptimal.bwWeights[2],
      bwContrast: analysis.monochromeOptimal.bwContrast,
    },
  };
}

function estimateHistogramPercentile(bins: number[], q: number): number {
  const total = bins.reduce((acc, v) => acc + v, 0);
  if (total <= 0) return 0.5;
  const target = total * q;
  let acc = 0;
  for (let i = 0; i < bins.length; i++) {
    acc += bins[i];
    if (acc >= target) {
      return (i + 0.5) / bins.length;
    }
  }
  return 1.0;
}

function createMaskCanvas(w = 512, h = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  return c;
}

function createDodgeBurnCanvas(w = 640, h = 640): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  // Exact 128/255 neutral gray encodes 0.000 EV shift in 16-bit scene-linear shader
  ctx.fillStyle = 'rgb(128, 128, 128)';
  ctx.fillRect(0, 0, w, h);
  return c;
}

function createLocalBrushCanvas(
  w = 512,
  h = 512,
  initialFill: '#000000' | '#FFFFFF' = '#000000'
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = initialFill;
  ctx.fillRect(0, 0, w, h);
  return c;
}

function buildLocalBrushVersionKey(p: PhotoAsset): string {
  const sig = (p.recipe.localMasks ?? [])
    .map((m) => `${m.id}:${m.hasBrushData ? 1 : 0}`)
    .join('|');
  return `${p.id}:${p.localMaskVersion ?? 0}:${sig}`;
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  cacheDir: '',
  defaultCacheDir: '',
  appDataDir: '',
  maxCacheSizeMB: 10240,
  previewMaxEdge: 2560,
  autoNormalizeOnImport: false,
  autoSaveSession: true,
  defaultOutputGamut: 'srgb',
  jpegQuality: 96,
  exportFileSuffix: '_LutFilms',
  canvasBackdrop: 'obsidian',
  studioTheme: 'titanium',
  uiLanguage: 'zh',
  autoCheckUpdates: true,
  onboardingCompleted: false,
  recentFolders: [],
};

function backdropToSurround(bg: CanvasBackdropId): SurroundTone {
  if (bg === 'pure-black') return 'obsidian';
  if (bg === 'gray-18') return 'gray18';
  return 'dark';
}

function createPlaceholderSceneAnalysis(): SceneAnalysis {
  return {
    autoParams: {},
    monochromeOptimal: { bwWeights: [0.34, 0.46, 0.2], bwContrast: 12 },
    colorBands: [],
    palette: [],
    photometry: { meanLightness: 0.5, dynamicSpread: 0.45, meanChroma: 0.08 },
    histogram: { r: [], g: [], b: [], l: [] },
  };
}

async function restoreMaskCanvasFromDataUrl(
  dataUrl: string | undefined,
  isDodgeBurn: boolean
): Promise<HTMLCanvasElement | undefined> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return undefined;
  try {
    const img = await loadImageElement(dataUrl);
    const cv = isDodgeBurn
      ? createDodgeBurnCanvas(img.naturalWidth || 640, img.naturalHeight || 640)
      : createMaskCanvas(img.naturalWidth || 512, img.naturalHeight || 512);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } catch {
    return undefined;
  }
}

async function restoreLocalMaskCanvasesFromDataUrls(
  dataMap: Record<string, string> | undefined
): Promise<Record<string, HTMLCanvasElement> | undefined> {
  if (!dataMap) return undefined;
  const entries = Object.entries(dataMap).filter(
    ([, url]) => typeof url === 'string' && url.startsWith('data:image/')
  );
  if (entries.length === 0) return undefined;
  const out: Record<string, HTMLCanvasElement> = {};
  await Promise.all(
    entries.map(async ([layerId, url]) => {
      try {
        const img = await loadImageElement(url);
        const cv = createLocalBrushCanvas(
          img.naturalWidth || 512,
          img.naturalHeight || 512,
          '#000000'
        );
        cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
        out[layerId] = cv;
      } catch {
        // ignore corrupted layer mask
      }
    })
  );
  return Object.keys(out).length > 0 ? out : undefined;
}

function hasPhotoBeenEdited(p: PhotoAsset): boolean {
  const r = p.recipe;
  if (!isNoLutProfile(r.profileId)) return true;
  if (!isGeometryIdentity(r.geometry)) return true;
  if ((r.localMasks?.length ?? 0) > 0 && r.localMasks.some((m) => m.enabled)) return true;
  if ((r.spotHeals?.length ?? 0) > 0) return true;
  if (r.spectral?.enabled || r.dodgeBurn?.enabled || r.selective.enabled) return true;
  if (p.frame.enabled || p.frame.watermarkEnabled) return true;
  if (
    Math.abs(r.exposure) > 0.001 ||
    r.temperature !== 0 ||
    r.tint !== 0 ||
    r.contrast !== 0 ||
    r.highlights !== 0 ||
    r.shadows !== 0 ||
    r.whites !== 0 ||
    r.blacks !== 0 ||
    r.clarity !== 0 ||
    (r.dehaze ?? 0) !== 0 ||
    (r.sharpenAmount ?? 0) > 0 ||
    (r.lumaDenoise ?? 0) > 0 ||
    (r.chromaDenoise ?? 0) > 0 ||
    r.vibrance !== 0 ||
    r.saturation !== 0
  ) {
    return true;
  }
  return false;
}

export const App: React.FC = () => {
  const [photos, setPhotos] = useState<PhotoAsset[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string>('');
  const [brandTab, setBrandTab] = useState<ProfileBrandGroup>('all');
  const [sceneTag, setSceneTag] = useState<'all' | ProfileSceneTag>('all');
  const [profileQuery, setProfileQuery] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('develop');
  const [frameCategory, setFrameCategory] = useState<FrameCategoryId>('all');
  const [activeMixerBand, setActiveMixerBand] = useState<MixerBandId>('green');

  const [autoNormalizeOnImport, setAutoNormalizeOnImport] = useState<boolean>(false);
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitAxis, setSplitAxis] = useState<'horizontal' | 'vertical'>('horizontal');
  const [splitPos, setSplitPos] = useState<number>(0.5);
  const [splitShowLabels, setSplitShowLabels] = useState<boolean>(true);
  const [holdOriginal, setHoldOriginal] = useState<boolean>(false);
  const isCanvasHoldingOrigRef = useRef<boolean>(false);
  const canvasHoldTimerRef = useRef<number | null>(null);
  const hasPannedSinceDownRef = useRef<boolean>(false);
  const [surround, setSurround] = useState<SurroundTone>('dark');

  // Responsive collapsible dock & mobile sheet state
  const [leftDockOpen, setLeftDockOpen] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth >= 1140
  );
  const [rightDockOpen, setRightDockOpen] = useState<boolean>(true);
  const [mobilePane, setMobilePane] = useState<'inspector' | 'library' | 'canvas'>('inspector');
  const splitCompositeRef = useRef<HTMLCanvasElement | null>(null);
  const framedPhotoRectRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  });
  const [framedPhotoRect, setFramedPhotoRect] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  });
  const isDraggingSplitRef = useRef<boolean>(false);

  // Viewport Zoom & Pan state
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [zoomScale, setZoomScale] = useState<number>(1.0); // 1.0 = 100% 1:1 pixel ratio
  const [fitScale, setFitScale] = useState<number>(0.5);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSpringZoom, setIsSpringZoom] = useState<boolean>(false);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [fontsReadyTick, setFontsReadyTick] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string>('');
  const [toastRevealPath, setToastRevealPath] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const panStartRef = useRef<{ cx: number; cy: number; px: number; py: number }>({
    cx: 0,
    cy: 0,
    px: 0,
    py: 0,
  });

  // Selective color & Spatial Mask Brush state
  const [eyedropperMode, setEyedropperMode] = useState<'off' | 'replace' | 'add'>('off');
  const [multiSelectColor, setMultiSelectColor] = useState<boolean>(false);
  const [maskBrushTool, setMaskBrushTool] = useState<'off' | 'erase' | 'keep' | 'radial-pick'>('off');
  const [brushSize, setBrushSize] = useState<number>(38);
  const [brushSoftness, setBrushSoftness] = useState<number>(65);
  const [showMaskOverlay, setShowMaskOverlay] = useState<boolean>(false);
  const isPaintingMaskRef = useRef<boolean>(false);

  // 16-bit Scene-Linear Darkroom Dodging & Burning Brush state
  const [dbTool, setDbTool] = useState<'off' | 'dodge' | 'burn' | 'radial-pick'>('off');
  const [dbBrushSize, setDbBrushSize] = useState<number>(42);
  const [dbBrushStrength, setDbBrushStrength] = useState<number>(35);
  const isPaintingDbRef = useRef<boolean>(false);

  // Multi-Layer Local Adjustment Masking & On-Canvas Direct Manipulation state
  const [activeLocalMaskId, setActiveLocalMaskId] = useState<string>('');
  const [localMaskBrushMode, setLocalMaskBrushMode] = useState<'off' | 'add' | 'erase'>('off');
  const [localBrushSize, setLocalBrushSize] = useState<number>(36);
  const [localBrushFeather, setLocalBrushFeather] = useState<number>(65);
  const [localBrushFlow, setLocalBrushFlow] = useState<number>(75);
  const [localMaskPickMode, setLocalMaskPickMode] = useState<'off' | 'luma' | 'color'>('off');
  const [showLocalMaskOverlay, setShowLocalMaskOverlay] = useState<boolean>(true);
  const [showOnCanvasHandles, setShowOnCanvasHandles] = useState<boolean>(true);
  const [isAdjustingLocalGrade, setIsAdjustingLocalGrade] = useState<boolean>(false);
  const localGradeIdleTimerRef = useRef<number | null>(null);
  const isPaintingLocalMaskRef = useRef<boolean>(false);
  const [brushPointer, setBrushPointer] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0.5,
    y: 0.5,
    visible: false,
  });
  const [gndSliderActive, setGndSliderActive] = useState<boolean>(false);
  const gndIdleTimerRef = useRef<number | null>(null);
  const [tiltSliderActive, setTiltSliderActive] = useState<boolean>(false);
  const tiltIdleTimerRef = useRef<number | null>(null);

  // Darkroom 5-Band Enlarger Test Strip state
  const [testStripMode, setTestStripMode] = useState<TestStripMode>('off');
  const [testStripEvStep, setTestStripEvStep] = useState<number>(0.35);
  const [testStripCcStep, setTestStripCcStep] = useState<number>(12);
  const [testStripConStep, setTestStripConStep] = useState<number>(16);
  const [testStripDiagonal, setTestStripDiagonal] = useState<boolean>(true);
  const testStripCompositeRef = useRef<HTMLCanvasElement | null>(null);

  // Non-destructive Interactive Crop & Horizon Straighten state
  const [cropModeOpen, setCropModeOpen] = useState<boolean>(false);
  const [cropRulerActive, setCropRulerActive] = useState<boolean>(false);
  const [cropGuideStyle, setCropGuideStyle] = useState<CropGuideStyle>('thirds');
  const [isAdjustingStraighten, setIsAdjustingStraighten] = useState<boolean>(false);
  const straightenIdleTimerRef = useRef<number | null>(null);

  // Broadcast Scopes & Ansel Adams Zone False Color mode
  const [scopeMode, setScopeMode] = useState<ScopeViewMode>('histogram');

  // Per-photo Undo/Redo stacks
  const historyMapRef = useRef<Record<string, { past: HistoryEntry[]; future: HistoryEntry[] }>>({});
  const historyTimerRef = useRef<number | null>(null);
  const gestureStartRef = useRef<HistoryEntry | null>(null);
  const [, bumpHistoryTick] = useState<number>(0);

  // Live 23-profile thumbnails for active photo
  const [profileThumbs, setProfileThumbs] = useState<Record<string, string>>({});

  // Custom Stamp & 9-Grid Signature Watermark Image caches
  const [customStampImg, setCustomStampImg] = useState<HTMLImageElement | null>(null);
  const [watermarkImg, setWatermarkImg] = useState<HTMLImageElement | null>(null);
  const [watermarkAutoApply, setWatermarkAutoApply] = useState<boolean>(
    () => loadWatermarkPreference().autoApplyOnImport
  );
  const [signatureGenText, setSignatureGenText] = useState<string>('');
  const [signatureGenStyle, setSignatureGenStyle] = useState<'script' | 'architect' | 'seal'>('script');

  // v2.5 Core Photography Workflow States: Spot Healing (Q), Contact Lightbox (G), Dual Compare (X), Selective Sync (Ctrl+Shift+S)
  const [spotHealActive, setSpotHealActive] = useState<boolean>(false);
  const [spotHealMode, setSpotHealMode] = useState<SpotHealMode>('heal');
  const [spotBrushSize, setSpotBrushSize] = useState<number>(22); // 6 .. 100 -> maps to 0.004 .. 0.095 radius
  const [spotBrushFeather, setSpotBrushFeather] = useState<number>(68);
  const [showSpotAnchors, setShowSpotAnchors] = useState<boolean>(true);
  const [selectedSpotId, setSelectedSpotId] = useState<string>('');
  const spotScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [dualCompareOpen, setDualCompareOpen] = useState<boolean>(false);
  const [compareCandidateId, setCompareCandidateId] = useState<string>('');
  const [selectiveSyncOpen, setSelectiveSyncOpen] = useState<boolean>(false);

  // Batch .cube LUT folder & search management state
  const [customLutSearch, setCustomLutSearch] = useState<string>('');
  const [customLutFolderFilter, setCustomLutFolderFilter] = useState<string>('all');
  const [renamingLutId, setRenamingLutId] = useState<string>('');
  const [renamingLutText, setRenamingLutText] = useState<string>('');

  const [busyMessage, setBusyMessage] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; right: number }>({ top: 46, right: 12 });
  const exportMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const [serverLogFile, setServerLogFile] = useState<string>('backend/logs/lutfilms.log');
  const [serverLogs, setServerLogs] = useState<DiagnosticLogRecord[]>([]);
  const [, bumpClientLogTick] = useState<number>(0);

  // Preferences, Onboarding, Disk Cache, Folder Workspace & Session Auto-Persistence state
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [desktopInfo, setDesktopInfo] = useState<DesktopRuntimeInfo | null>(null);
  const desktopClientIdRef = useRef<string>(`desk-${Math.random().toString(36).slice(2, 10)}`);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [prefsOpen, setPrefsOpen] = useState<boolean>(false);
  const [prefsInitialTab, setPrefsInitialTab] = useState<PreferencesTabId>('storage');
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(false);
  const [folderModalMode, setFolderModalMode] = useState<'off' | 'open-workspace' | 'pick-cache-dir'>('off');

  // v2.2 Atelier UI: Command Palette (Ctrl+K), Zeiss Optical Loupe (Z), Immersion Dock Memory & 165ms LUT Dissolve
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [lutViewMode, setLutViewMode] = useState<'list' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('lutfilms_lut_view_mode_v1');
      return saved === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });
  const handleChangeLutViewMode = useCallback((mode: 'list' | 'grid') => {
    setLutViewMode(mode);
    try {
      localStorage.setItem('lutfilms_lut_view_mode_v1', mode);
    } catch {
      // ignore
    }
  }, []);
  const [loupeKeyHeld, setLoupeKeyHeld] = useState<boolean>(false);
  const [loupePinned, setLoupePinned] = useState<boolean>(false);
  const [loupeMag, setLoupeMag] = useState<2 | 4>(2);
  const [canvasRenderTick, setCanvasRenderTick] = useState<number>(0);
  const prevDocksBeforeImmersionRef = useRef<{ left: boolean; right: boolean }>({
    left: true,
    right: true,
  });
  const committedLutRef = useRef<{
    photoId: string;
    id: string;
    size: number;
    data: Float32Array;
  } | null>(null);
  const lutDissolveRef = useRef<{
    photoId: string;
    fromData: Float32Array;
    toId: string;
    toSize: number;
    toData: Float32Array;
    startTs: number;
    buf: Float32Array;
  } | null>(null);
  const [lutDissolveTick, setLutDissolveTick] = useState<number>(0);

  const activeStudioTheme: StudioThemeId = appSettings.studioTheme || 'titanium';
  const activeUiLang = appSettings.uiLanguage || 'zh';

  useEffect(() => {
    document.documentElement.dataset.studioTheme = activeStudioTheme;
    document.documentElement.style.colorScheme = activeStudioTheme === 'linen' ? 'light' : 'dark';
    void apiDesktopSyncWindowTheme(activeStudioTheme);
  }, [activeStudioTheme]);

  useEffect(() => {
    document.documentElement.lang = activeUiLang === 'en' ? 'en' : 'zh-CN';
  }, [activeUiLang]);
  const [folderModalInitialPath, setFolderModalInitialPath] = useState<string>('');
  const [workspaceFolderPath, setWorkspaceFolderPath] = useState<string>('');
  const [workspaceFolderName, setWorkspaceFolderName] = useState<string>('');
  const [filmstripFilter, setFilmstripFilter] = useState<FilmstripFilterMode>('all');
  const [sessionSavedAt, setSessionSavedAt] = useState<string>('');
  const sessionBootstrappedRef = useRef<boolean>(false);
  const inflightLazyMapRef = useRef<Map<string, Promise<PhotoAsset | null>>>(new Map());
  const lastScopeReadTsRef = useRef<number>(0);
  const trailingScopeTimerRef = useRef<number | null>(null);

  // 81-Band Spectral Darkroom state & live LUT cache
  const [spectralCatalog, setSpectralCatalog] = useState<SpectralCatalogResponse>(DEFAULT_SPECTRAL_CATALOG);
  const [spectralLatencyMs, setSpectralLatencyMs] = useState<number | null>(null);
  const [isSolvingSpectral, setIsSolvingSpectral] = useState<boolean>(false);
  const [spectralTick, bumpSpectralTick] = useState<number>(0);
  const spectralCacheRef = useRef<Record<string, { id: string; size: number; data: Float32Array }>>({});
  const lastSpectralLutRef = useRef<{ id: string; size: number; data: Float32Array } | null>(null);

  const [customLuts, setCustomLuts] = useState<Record<string, CustomLutItem>>({});

  const [savedPresets, setSavedPresets] = useState<SavedUserPreset[]>(() => {
    try {
      let raw = localStorage.getItem(USER_PRESETS_KEY);
      if (!raw) {
        const legacy = localStorage.getItem(LEGACY_USER_PRESETS_KEY);
        if (legacy) {
          raw = legacy;
          localStorage.setItem(USER_PRESETS_KEY, legacy);
        }
      }
      if (!raw) return [];
      const parsed = JSON.parse(raw) as SavedUserPreset[];
      return parsed.map((sp) => ({ ...sp, recipe: normalizeDevelopRecipe(sp.recipe) }));
    } catch {
      return [];
    }
  });
  const [newPresetName, setNewPresetName] = useState<string>('');

  const [liveHist, setLiveHist] = useState<ScopeTelemetryData>({
    r: [],
    g: [],
    b: [],
    l: [],
    clipBlack: 0,
    clipWhite: 0,
  });

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glEngineRef = useRef<ChromaWebGLEngine | null>(null);
  const partnerEngineRef = useRef<ChromaWebGLEngine | null>(null);
  const uploadedTextureKeyRef = useRef<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const cubeFolderInputRef = useRef<HTMLInputElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
  const watermarkInputRef = useRef<HTMLInputElement | null>(null);
  const recipeImportInputRef = useRef<HTMLInputElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);

  const filteredFilmstripPhotos = useMemo(() => {
    if (filmstripFilter === 'all') return photos;
    return photos.filter((p) => {
      if (filmstripFilter === 'picked') return Boolean(p.picked);
      if (filmstripFilter === 'rated3') return (p.rating ?? 0) >= 3;
      if (filmstripFilter === 'edited') return hasPhotoBeenEdited(p);
      if (filmstripFilter === 'raw') return Boolean(p.meta.isRaw);
      return true;
    });
  }, [photos, filmstripFilter]);

  const targetBatchPhotos = useMemo(
    () => (filteredFilmstripPhotos.length > 0 ? filteredFilmstripPhotos : photos),
    [filteredFilmstripPhotos, photos]
  );

  const activePhoto = useMemo(
    () => photos.find((p) => p.id === activePhotoId) ?? filteredFilmstripPhotos[0] ?? photos[0] ?? null,
    [photos, activePhotoId, filteredFilmstripPhotos]
  );

  const activeLocalMask = useMemo<LocalMaskLayer | null>(() => {
    const list = activePhoto?.recipe.localMasks ?? [];
    if (list.length === 0) return null;
    return list.find((m) => m.id === activeLocalMaskId) ?? list[0];
  }, [activePhoto?.recipe.localMasks, activeLocalMaskId]);

  const pulseGndHandle = useCallback(() => {
    setGndSliderActive(true);
    if (gndIdleTimerRef.current !== null) {
      window.clearTimeout(gndIdleTimerRef.current);
    }
    gndIdleTimerRef.current = window.setTimeout(() => {
      setGndSliderActive(false);
      gndIdleTimerRef.current = null;
    }, 1100);
  }, []);

  const pulseTiltHandle = useCallback(() => {
    setTiltSliderActive(true);
    if (tiltIdleTimerRef.current !== null) {
      window.clearTimeout(tiltIdleTimerRef.current);
    }
    tiltIdleTimerRef.current = window.setTimeout(() => {
      setTiltSliderActive(false);
      tiltIdleTimerRef.current = null;
    }, 1100);
  }, []);

  // Persist user presets
  useEffect(() => {
    try {
      localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(savedPresets));
    } catch {
      // ignore
    }
  }, [savedPresets]);

  // Load custom stamp HTMLImageElement whenever customStampUrl changes
  useEffect(() => {
    const url = activePhoto?.frame.customStampUrl;
    if (!url) {
      setCustomStampImg(null);
      return;
    }
    let cancelled = false;
    loadImageElement(url)
      .then((img) => {
        if (!cancelled) setCustomStampImg(img);
      })
      .catch(() => {
        if (!cancelled) setCustomStampImg(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activePhoto?.frame.customStampUrl]);

  // Load 9-grid transparent photographer signature watermark HTMLImageElement & persist memory
  useEffect(() => {
    const url = activePhoto?.frame.watermarkUrl;
    if (!url) {
      setWatermarkImg(null);
      return;
    }
    let cancelled = false;
    loadImageElement(url)
      .then((img) => {
        if (!cancelled) setWatermarkImg(img);
      })
      .catch(() => {
        if (!cancelled) setWatermarkImg(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activePhoto?.frame.watermarkUrl]);

  useEffect(() => {
    if (!activePhoto?.frame) return;
    if (activePhoto.frame.watermarkUrl || watermarkAutoApply) {
      saveWatermarkPreference(extractWatermarkPatchFromFrame(activePhoto.frame, watermarkAutoApply));
    }
  }, [
    activePhoto?.frame.watermarkEnabled,
    activePhoto?.frame.watermarkUrl,
    activePhoto?.frame.watermarkPosition,
    activePhoto?.frame.watermarkScale,
    activePhoto?.frame.watermarkOpacity,
    activePhoto?.frame.watermarkMarginX,
    activePhoto?.frame.watermarkMarginY,
    activePhoto?.frame.watermarkTone,
    watermarkAutoApply,
  ]);

  // Recompute Fit scale when viewport or output canvas dimensions change
  const recomputeFitScale = useCallback(() => {
    const vp = viewportRef.current;
    const cv = displayCanvasRef.current;
    if (!vp || !cv || cv.width < 2 || cv.height < 2) return;
    const availW = Math.max(120, vp.clientWidth - 40);
    const availH = Math.max(120, vp.clientHeight - 40);
    const s = Math.min(availW / cv.width, availH / cv.height, 1.5);
    setFitScale(s);
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const ro = new ResizeObserver(() => recomputeFitScale());
    ro.observe(vp);
    return () => ro.disconnect();
  }, [recomputeFitScale]);

  const showToast = useCallback((msg: string, revealPath = '') => {
    setToastMessage(msg);
    setToastRevealPath(revealPath);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(
      () => {
        setToastMessage('');
        setToastRevealPath('');
      },
      revealPath ? 6500 : 3200
    );
  }, []);

  // Re-render Canvas2D frames once MiSans VF variable font slices finish loading
  useEffect(() => {
    let alive = true;
    if ('fonts' in document && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (alive) setFontsReadyTick((t) => t + 1);
      });
    }
    return () => {
      alive = false;
    };
  }, []);

  const toggleExportMenu = useCallback(() => {
    setExportMenuOpen((prev) => {
      if (!prev && exportMenuBtnRef.current) {
        const rect = exportMenuBtnRef.current.getBoundingClientRect();
        const rawRight = Math.round(window.innerWidth - rect.right);
        const clampedRight = Math.min(Math.max(8, rawRight), Math.max(8, window.innerWidth - 184));
        setExportMenuPos({ top: Math.round(rect.bottom + 6), right: clampedRight });
      }
      return !prev;
    });
  }, []);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (exportMenuBtnRef.current?.contains(target) || exportMenuPopoverRef.current?.contains(target))
      ) {
        return;
      }
      setExportMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    const onViewportChange = () => setExportMenuOpen(false);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [exportMenuOpen]);

  const refreshDiagnosticLogs = useCallback(async () => {
    try {
      const data = await apiFetchServerLogs(80);
      setServerLogFile(data.logFile);
      setServerLogs(data.entries);
    } catch {
      // Keep client-side logs visible even if offline
    }
  }, []);

  useEffect(() => {
    if (showLogDrawer) {
      void refreshDiagnosticLogs();
    }
  }, [showLogDrawer, refreshDiagnosticLogs]);

  const loadDefaultBotanicalSample = useCallback(async (defaultGamut: OutputColorGamut = 'srgb') => {
    const sample = await apiLoadSample('botanical');
    const imgEl = await loadImageElement(sample.imageDataUrl);
    const baseRecipe = createDefaultRecipe();
    const startProfileId = 'fuji-classic-neg';
    const initialProfile = getProfileById(startProfileId);
    const startRecipe: DevelopRecipe = {
      ...baseRecipe,
      outputGamut: defaultGamut,
      profileId: startProfileId,
      ...initialProfile.defaultOptics,
    };
    const initialFrame = buildFrameFromPhotoExif(sample.meta, undefined, startProfileId);
    const assetId = 'sample-botanical';
    const asset: PhotoAsset = {
      id: assetId,
      sampleKind: 'botanical',
      imageUrl: sample.imageDataUrl,
      imageElement: imgEl,
      spatialMaskVersion: 0,
      meta: sample.meta,
      analysis: sample.analysis,
      recipe: startRecipe,
      frame: initialFrame,
      snapshots: [],
    };
    historyMapRef.current = { [assetId]: { past: [], future: [] } };
    setWorkspaceFolderPath('');
    setWorkspaceFolderName('');
    setFilmstripFilter('all');
    setPhotos([asset]);
    setActivePhotoId(assetId);

    apiLoadSampleFloat16P3('botanical')
      .then((f16) => {
        setPhotos((prev) =>
          prev.map((p) => (p.id === assetId ? { ...p, linearP3Float16: f16 } : p))
        );
      })
      .catch(() => {});
  }, []);

  const openFolderWorkspaceInternal = useCallback(
    async (
      folderPath: string,
      settingsSnap: AppSettings,
      sessionOverride?: PersistedSessionPayload
    ): Promise<boolean> => {
      const ws = await apiOpenFolderWorkspace(folderPath, 500);
      if (!ws.items.length) {
        throw new Error('该文件夹内未找到支持的照片或 RAW 文件');
      }

      const sessionByName = new Map<string, PersistedPhotoState>();
      if (sessionOverride?.items) {
        for (const it of sessionOverride.items) {
          if (it.filename) sessionByName.set(it.filename, it);
        }
      }

      // Decode all thumbnails + restore masks in parallel (was sequential per-photo await)
      const built: PhotoAsset[] = await Promise.all(
        ws.items.map(async (item): Promise<PhotoAsset> => {
        const saved = item.savedState ?? sessionByName.get(item.filename) ?? null;
        const imgEl = await loadImageElement(item.thumbDataUrl);

        let recipe: DevelopRecipe;
        let frame: FrameConfig;
        let snapshots: RecipeSnapshot[] = [];
        let spatialCv: HTMLCanvasElement | undefined;
        let dbCv: HTMLCanvasElement | undefined;
        let lmCvs: Record<string, HTMLCanvasElement> | undefined;

        if (saved?.recipe) {
          recipe = normalizeDevelopRecipe(structuredClone(saved.recipe));
          frame = saved.frame
            ? { ...createDefaultFrame(), ...structuredClone(saved.frame) }
            : buildFrameFromPhotoExif(item.meta, undefined, recipe.profileId);
          snapshots = Array.isArray(saved.snapshots)
            ? saved.snapshots.map((sn) => ({
                ...sn,
                recipe: normalizeDevelopRecipe(sn.recipe),
              }))
            : [];
          [spatialCv, dbCv, lmCvs] = await Promise.all([
            restoreMaskCanvasFromDataUrl(saved.spatialMaskDataUrl, false),
            restoreMaskCanvasFromDataUrl(saved.dodgeBurnDataUrl, true),
            restoreLocalMaskCanvasesFromDataUrls(saved.localMaskDataUrls),
          ]);
        } else {
          recipe = {
            ...createDefaultRecipe(),
            outputGamut: settingsSnap.defaultOutputGamut,
            profileId: NO_LUT_PROFILE_ID,
          };
          frame = buildFrameFromPhotoExif(item.meta, undefined, NO_LUT_PROFILE_ID);
        }

        historyMapRef.current[item.id] = { past: [], future: [] };
        return {
          id: item.id,
          filePath: item.filePath,
          isLazyStub: true,
          rating: saved?.rating ?? 0,
          picked: Boolean(saved?.picked),
          imageUrl: item.thumbDataUrl,
          imageElement: imgEl,
          spatialMaskCanvas: spatialCv,
          spatialMaskVersion: spatialCv ? 1 : 0,
          dodgeBurnCanvas: dbCv,
          dodgeBurnVersion: dbCv ? 1 : 0,
          localMaskCanvases: lmCvs,
          localMaskVersion: lmCvs ? 1 : 0,
          meta: item.meta,
          analysis: createPlaceholderSceneAnalysis(),
          recipe,
          frame,
          snapshots,
        };
        })
      );

      const targetName = sessionOverride?.activePhotoFilename || ws.activePhotoFilename;
      const targetAsset =
        (targetName ? built.find((b) => b.meta.filename === targetName) : undefined) ?? built[0];

      setWorkspaceFolderPath(ws.folderPath);
      setWorkspaceFolderName(ws.folderName);
      setFilmstripFilter(sessionOverride?.filterMode ?? ws.filterMode ?? 'all');
      setPhotos(built);
      setActivePhotoId(targetAsset.id);
      setZoomMode('fit');
      setPan({ x: 0, y: 0 });
      uploadedTextureKeyRef.current = '';
      // Refresh recentFolders in settings state
      setAppSettings((prev) => ({
        ...prev,
        recentFolders: [ws.folderPath, ...prev.recentFolders.filter((p) => p !== ws.folderPath)].slice(0, 8),
      }));
      return true;
    },
    []
  );

  const upgradeLazyPhotoAsset = useCallback(
    async (
      photo: PhotoAsset,
      autoNormalizeFlag: boolean,
      maxEdge: number
    ): Promise<PhotoAsset | null> => {
      if (!photo.isLazyStub || !photo.filePath) return photo;
      const existing = inflightLazyMapRef.current.get(photo.id);
      if (existing) return existing;

      const task = (async (): Promise<PhotoAsset | null> => {
        try {
          const decoded = await apiLoadWorkspacePhoto(photo.filePath!, maxEdge);
          const [fullImg, f16] = await Promise.all([
            loadImageElement(decoded.imageDataUrl),
            apiFetchCachedFloat16P3(decoded.cacheKey),
          ]);

          let resolvedUpdated: PhotoAsset | null = null;
          setPhotos((prev) =>
            prev.map((item) => {
              if (item.id !== photo.id) return item;
              const shouldAutoNorm = autoNormalizeFlag && !hasPhotoBeenEdited(item);
              const nextRec = shouldAutoNorm
                ? applyAutoPhotometryToRecipe(item.recipe, decoded.analysis)
                : item.recipe;
              const nextFrame = buildFrameFromPhotoExif(decoded.meta, item.frame, nextRec.profileId);
              const upgraded: PhotoAsset = {
                ...item,
                cacheKey: decoded.cacheKey,
                isLazyStub: false,
                imageUrl: decoded.imageDataUrl,
                imageElement: fullImg,
                linearP3Float16: f16,
                meta: decoded.meta,
                analysis: decoded.analysis,
                recipe: nextRec,
                frame: nextFrame,
              };
              resolvedUpdated = upgraded;
              return upgraded;
            })
          );
          return resolvedUpdated;
        } catch (err) {
          recordClientLog(
            'WARNING',
            'workspace_lazy_decode_failed',
            err instanceof Error ? err.message : '懒加载工作区照片失败',
            { filename: photo.meta.filename }
          );
          return null;
        } finally {
          inflightLazyMapRef.current.delete(photo.id);
        }
      })();

      inflightLazyMapRef.current.set(photo.id, task);
      return task;
    },
    []
  );

  const hydratePersistedSession = useCallback(
    async (
      mode: 'folder' | 'quick' | undefined,
      sess: PersistedSessionPayload,
      settingsForLoad: AppSettings,
      isCancelled?: () => boolean
    ): Promise<boolean> => {
      const checkCancel = () => Boolean(isCancelled?.());
      if (Array.isArray(sess.customLuts) && sess.customLuts.length > 0) {
        const lutMap: Record<string, CustomLutItem> = {};
        for (const cl of sess.customLuts) {
          if (cl?.id && Array.isArray(cl.data)) {
            lutMap[cl.id] = {
              id: cl.id,
              name: cl.name,
              subtitle: cl.subtitle,
              folder: cl.folder || '',
              pinned: Boolean(cl.pinned),
              sourceSize: cl.sourceSize || cl.size,
              createdAt: cl.createdAt || '',
              size: cl.size,
              data: new Float32Array(cl.data),
            };
          }
        }
        if (!checkCancel()) {
          setCustomLuts((prev) => ({ ...prev, ...lutMap }));
          void upsertCustomLutsInVault(Object.values(lutMap));
        }
      }

      if (mode === 'folder' && sess.workspaceFolderPath) {
        try {
          const ok = await openFolderWorkspaceInternal(sess.workspaceFolderPath, settingsForLoad, sess);
          if (ok) return true;
        } catch {
          // fall through to quick items recovery if folder moved
        }
      }

      if (Array.isArray(sess.items) && sess.items.length > 0) {
        const quickAssets: PhotoAsset[] = [];
        for (const item of sess.items) {
          if (checkCancel()) return false;
          try {
            let imgUrl = '';
            let meta: PhotoMetadata;
            let analysis: SceneAnalysis;
            let f16Promise: Promise<{ width: number; height: number; data: Uint16Array }> | null = null;
            let cacheKey: string | undefined;

            if (item.sampleKind === 'botanical' || item.sampleKind === 'chart') {
              const s = await apiLoadSample(item.sampleKind);
              imgUrl = s.imageDataUrl;
              meta = s.meta;
              analysis = s.analysis;
              f16Promise = apiLoadSampleFloat16P3(item.sampleKind);
            } else if (item.filePath) {
              const d = await apiLoadWorkspacePhoto(item.filePath, settingsForLoad.previewMaxEdge);
              imgUrl = d.imageDataUrl;
              meta = d.meta;
              analysis = d.analysis;
              cacheKey = d.cacheKey;
              f16Promise = apiFetchCachedFloat16P3(d.cacheKey);
            } else if (item.importId) {
              const d = await apiRestoreImportPhoto(
                item.importId,
                item.filename,
                settingsForLoad.previewMaxEdge
              );
              imgUrl = d.imageDataUrl;
              meta = d.meta;
              analysis = d.analysis;
              cacheKey = d.cacheKey;
              f16Promise = apiFetchCachedFloat16P3(d.cacheKey);
            } else {
              continue;
            }

            const imgEl = await loadImageElement(imgUrl);
            const rec = normalizeDevelopRecipe(structuredClone(item.recipe));
            const frm = item.frame
              ? { ...createDefaultFrame(), ...structuredClone(item.frame) }
              : buildFrameFromPhotoExif(meta, undefined, rec.profileId);
            const [spCv, dbCv, lmCvs] = await Promise.all([
              restoreMaskCanvasFromDataUrl(item.spatialMaskDataUrl, false),
              restoreMaskCanvasFromDataUrl(item.dodgeBurnDataUrl, true),
              restoreLocalMaskCanvasesFromDataUrls(item.localMaskDataUrls),
            ]);
            const pid = item.id || `restored-${Date.now()}-${quickAssets.length}`;
            historyMapRef.current[pid] = { past: [], future: [] };

            quickAssets.push({
              id: pid,
              sampleKind: item.sampleKind,
              filePath: item.filePath,
              importId: item.importId,
              cacheKey,
              rating: item.rating ?? 0,
              picked: Boolean(item.picked),
              imageUrl: imgUrl,
              imageElement: imgEl,
              spatialMaskCanvas: spCv,
              spatialMaskVersion: spCv ? 1 : 0,
              dodgeBurnCanvas: dbCv,
              dodgeBurnVersion: dbCv ? 1 : 0,
              localMaskCanvases: lmCvs,
              localMaskVersion: lmCvs ? 1 : 0,
              meta,
              analysis,
              recipe: rec,
              frame: frm,
              snapshots: Array.isArray(item.snapshots)
                ? item.snapshots.map((sn) => ({
                    ...sn,
                    recipe: normalizeDevelopRecipe(sn.recipe),
                  }))
                : [],
            });

            if (f16Promise) {
              f16Promise
                .then((f16) => {
                  if (checkCancel()) return;
                  setPhotos((prev) =>
                    prev.map((p) => (p.id === pid ? { ...p, linearP3Float16: f16 } : p))
                  );
                })
                .catch(() => {});
            }
          } catch {
            // Skip missing cached item gracefully
          }
        }

        if (!checkCancel() && quickAssets.length > 0) {
          const chosen =
            quickAssets.find((p) => p.id === sess.activePhotoId) ??
            quickAssets.find((p) => p.meta.filename === sess.activePhotoFilename) ??
            quickAssets[0];
          setWorkspaceFolderPath('');
          setWorkspaceFolderName('');
          setFilmstripFilter(sess.filterMode ?? 'all');
          setPhotos(quickAssets);
          setActivePhotoId(chosen.id);
          return true;
        }
      }
      return false;
    },
    [openFolderWorkspaceInternal]
  );

  // Initialize WebGL2 engine + load preferences + desktop runtime info + restore persisted session
  useEffect(() => {
    installGlobalClientErrorHandlers();
    let glCanvas: HTMLCanvasElement | null = null;
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      recordClientLog('ERROR', 'webgl_context_lost', 'WebGL2 硬件加速上下文丢失，等待驱动恢复');
    };
    const onContextRestored = () => {
      recordClientLog('WARNING', 'webgl_context_restored', 'WebGL2 硬件加速上下文已由显卡驱动恢复');
    };

    try {
      const eng = new ChromaWebGLEngine();
      glEngineRef.current = eng;
      glCanvas = eng.getCanvas();
      glCanvas.addEventListener('webglcontextlost', onContextLost);
      glCanvas.addEventListener('webglcontextrestored', onContextRestored);
      recordClientLog('INFO', 'webgl_init', 'WebGL2 RGBA16F 线性宽色域引擎初始化完成');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebGL2 初始化失败';
      recordClientLog('ERROR', 'webgl_init_failed', msg);
      setErrorBanner(msg);
    }

    let cancelled = false;
    (async () => {
      let loadedSettings = DEFAULT_APP_SETTINGS;
      let bootSession: { hasSession: boolean; mode?: 'folder' | 'quick'; session?: PersistedSessionPayload } | null =
        null;
      const [bootOutcome, vaultOutcome] = await Promise.allSettled([
        apiFetchBootstrap(),
        loadAllCustomLutsFromVault(),
      ]);
      if (
        !cancelled &&
        vaultOutcome.status === 'fulfilled' &&
        Object.keys(vaultOutcome.value).length > 0
      ) {
        setCustomLuts((prev) => ({ ...vaultOutcome.value, ...prev }));
      }
      if (bootOutcome.status === 'fulfilled') {
        const boot = bootOutcome.value;
        if (!cancelled) {
          loadedSettings = boot.settings;
          if (boot.desktopInfo) {
            setDesktopInfo(boot.desktopInfo);
            if (boot.desktopInfo.logFile) {
              setServerLogFile(boot.desktopInfo.logFile);
            }
          }
          if (boot.spectralCatalog?.films?.length) {
            setSpectralCatalog(boot.spectralCatalog);
          }
          if (boot.session) {
            bootSession = boot.session;
          }
          setAppSettings(boot.settings);
          setCacheStats(boot.cacheStats);
          setAutoNormalizeOnImport(boot.settings.autoNormalizeOnImport);
          setSurround(backdropToSurround(boot.settings.canvasBackdrop));
        }
      } else {
        try {
          const bundle = await apiFetchSettings();
          if (!cancelled) {
            loadedSettings = bundle.settings;
            setAppSettings(bundle.settings);
            setCacheStats(bundle.cacheStats);
            setAutoNormalizeOnImport(bundle.settings.autoNormalizeOnImport);
            setSurround(backdropToSurround(bundle.settings.canvasBackdrop));
          }
        } catch {
          // Proceed with client defaults
        }
      }

      try {
        let openedFromCli = false;
        if (bootSession !== null || loadedSettings) {
          try {
            const launchBundle = await apiConsumeDesktopLaunchPaths();
            if (!cancelled && launchBundle.items && launchBundle.items.length > 0) {
              for (const item of launchBundle.items) {
                if (item.kind === 'project' && item.project?.session) {
                  setBusyMessage(`正在载入工程 ${item.project.projectName || item.filename}...`);
                  openedFromCli = await hydratePersistedSession(
                    item.project.mode,
                    item.project.session,
                    loadedSettings,
                    () => cancelled
                  );
                } else if (item.kind === 'folder' && item.path) {
                  setBusyMessage(`正在打开工作区 ${item.filename}...`);
                  openedFromCli = await openFolderWorkspaceInternal(item.path, loadedSettings);
                } else if (item.kind === 'photo' && item.decoded) {
                  const [imgEl, f16] = await Promise.all([
                    loadImageElement(item.decoded.imageDataUrl),
                    apiFetchCachedFloat16P3(item.decoded.cacheKey),
                  ]);
                  const rec: DevelopRecipe = {
                    ...createDefaultRecipe(),
                    outputGamut: loadedSettings.defaultOutputGamut,
                    profileId: NO_LUT_PROFILE_ID,
                  };
                  const assetId = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const asset: PhotoAsset = {
                    id: assetId,
                    filePath: item.path,
                    cacheKey: item.decoded.cacheKey,
                    imageUrl: item.decoded.imageDataUrl,
                    imageElement: imgEl,
                    linearP3Float16: f16,
                    spatialMaskVersion: 0,
                    meta: item.decoded.meta,
                    analysis: item.decoded.analysis,
                    recipe: loadedSettings.autoNormalizeOnImport
                      ? applyAutoPhotometryToRecipe(rec, item.decoded.analysis)
                      : rec,
                    frame: buildFrameFromPhotoExif(item.decoded.meta, undefined, NO_LUT_PROFILE_ID),
                    snapshots: [],
                  };
                  historyMapRef.current[assetId] = { past: [], future: [] };
                  setPhotos((prev) => [...prev, asset]);
                  setActivePhotoId(assetId);
                  openedFromCli = true;
                }
              }
            }
          } catch {
            // ignore launch queue errors during boot
          }
        }

        let restored = openedFromCli;
        if (!restored && loadedSettings.autoSaveSession && bootSession?.hasSession && bootSession.session) {
          setBusyMessage('正在恢复上次暗房工作现场...');
          restored = await hydratePersistedSession(
            bootSession.mode,
            bootSession.session,
            loadedSettings,
            () => cancelled
          );
        }

        if (!cancelled && !restored) {
          setBusyMessage('正在加载测试样张...');
          await loadDefaultBotanicalSample(loadedSettings.defaultOutputGamut);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorBanner(err instanceof Error ? err.message : '初始化工作台失败');
        }
      } finally {
        if (!cancelled) {
          sessionBootstrappedRef.current = true;
          setBusyMessage('');
          let localDone = false;
          try {
            localDone =
              localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'done' ||
              localStorage.getItem(LEGACY_ONBOARDING_STORAGE_KEY) === 'done';
            if (localDone) {
              localStorage.setItem(ONBOARDING_STORAGE_KEY, 'done');
            }
          } catch {
            localDone = false;
          }
          if (!loadedSettings.onboardingCompleted && !localDone) {
            setOnboardingOpen(true);
          }

          // Silent non-intrusive 24h background update check
          if (loadedSettings.autoCheckUpdates !== false) {
            window.setTimeout(() => {
              try {
                const lastTs = Number(localStorage.getItem('lutfilms_last_update_check_ts') || '0');
                if (Date.now() - lastTs < 24 * 3600 * 1000) return;
                localStorage.setItem('lutfilms_last_update_check_ts', String(Date.now()));
              } catch {
                // ignore
              }
              void apiCheckSystemUpdate()
                .then((up) => {
                  if (!cancelled && up.hasUpdate) {
                    showToast(`发现新版本 v${up.latestVersion}，可在「关于」页查看更新`);
                  }
                })
                .catch(() => {});
            }, 3200);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      if (glCanvas) {
        glCanvas.removeEventListener('webglcontextlost', onContextLost);
        glCanvas.removeEventListener('webglcontextrestored', onContextRestored);
      }
      glEngineRef.current?.dispose();
      glEngineRef.current = null;
      partnerEngineRef.current?.dispose();
      partnerEngineRef.current = null;
    };
  }, [loadDefaultBotanicalSample, hydratePersistedSession]);

  const consumeRuntimeDesktopLaunchRef = useRef<() => Promise<void>>(async () => {});

  // Desktop window lifecycle heartbeat (enables zero-zombie shutdown & single-instance file forwarding)
  useEffect(() => {
    if (!desktopInfo?.isDesktopRuntime || !desktopInfo.isLoopbackClient) return;
    const cid = desktopClientIdRef.current;
    const pingOnce = () => {
      void apiSendDesktopHeartbeat(cid, 'ping')
        .then((hb) => {
          if (hb?.hasPendingLaunch) {
            void consumeRuntimeDesktopLaunchRef.current();
          }
        })
        .catch(() => {});
    };
    pingOnce();
    const iv = window.setInterval(pingOnce, 3500);

    const notifyClose = () => {
      try {
        const url = `/api/desktop/heartbeat?action=closing&clientId=${encodeURIComponent(cid)}`;
        if (navigator.sendBeacon) {
          navigator.sendBeacon(url, JSON.stringify({ clientId: cid, action: 'closing' }));
        } else {
          void apiSendDesktopHeartbeat(cid, 'closing').catch(() => {});
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('pagehide', notifyClose);
    window.addEventListener('beforeunload', notifyClose);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('pagehide', notifyClose);
      window.removeEventListener('beforeunload', notifyClose);
    };
  }, [desktopInfo?.isDesktopRuntime, desktopInfo?.isLoopbackClient]);

  // On-demand lazy 16F decode for active folder workspace photo + background prefetch of adjacent frame
  useEffect(() => {
    if (!activePhoto) return;
    let alive = true;
    if (activePhoto.isLazyStub && activePhoto.filePath) {
      void upgradeLazyPhotoAsset(activePhoto, autoNormalizeOnImport, appSettings.previewMaxEdge);
    }
    const idx = filteredFilmstripPhotos.findIndex((p) => p.id === activePhoto.id);
    const nextNeighbor = idx >= 0 ? filteredFilmstripPhotos[idx + 1] : undefined;
    const prefetchTimer = window.setTimeout(() => {
      if (alive && nextNeighbor?.isLazyStub && nextNeighbor.filePath) {
        void upgradeLazyPhotoAsset(nextNeighbor, autoNormalizeOnImport, appSettings.previewMaxEdge);
      }
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(prefetchTimer);
    };
  }, [
    activePhoto,
    filteredFilmstripPhotos,
    autoNormalizeOnImport,
    appSettings.previewMaxEdge,
    upgradeLazyPhotoAsset,
  ]);

  const buildCurrentSessionPayload = useCallback((): PersistedSessionPayload => {
    // Keep session.json lean while ensuring every custom LUT actively referenced by any photo travels inside .lutfilmsproj
    const referencedLutIds = new Set(photos.map((p) => p.recipe.profileId));
    const allCustomArr = Object.values(customLuts);
    const customToSerialize =
      allCustomArr.length <= 10
        ? allCustomArr
        : allCustomArr.filter((cl) => referencedLutIds.has(cl.id));
    const customLutsArr = customToSerialize.map((cl) => ({
      id: cl.id,
      name: cl.name,
      subtitle: cl.subtitle,
      folder: cl.folder,
      pinned: cl.pinned,
      sourceSize: cl.sourceSize,
      createdAt: cl.createdAt,
      size: cl.size,
      data: Array.from(cl.data),
    }));
    const items: PersistedPhotoState[] = photos.map((p) => {
      let localMaskDataUrls: Record<string, string> | undefined;
      if (p.localMaskCanvases && (p.recipe.localMasks?.length ?? 0) > 0) {
        const validIds = new Set(p.recipe.localMasks.map((m) => m.id));
        const serialized: Record<string, string> = {};
        for (const [lid, cv] of Object.entries(p.localMaskCanvases)) {
          if (validIds.has(lid) && cv.width > 1) {
            serialized[lid] = cv.toDataURL('image/png');
          }
        }
        if (Object.keys(serialized).length > 0) {
          localMaskDataUrls = serialized;
        }
      }
      return {
        id: p.id,
        filename: p.meta.filename,
        sampleKind: p.sampleKind,
        filePath: p.filePath,
        importId: p.importId,
        rating: p.rating ?? 0,
        picked: Boolean(p.picked),
        recipe: p.recipe,
        frame: p.frame,
        snapshots: p.snapshots,
        spatialMaskDataUrl:
          p.spatialMaskCanvas && p.spatialMaskVersion > 0
            ? p.spatialMaskCanvas.toDataURL('image/png')
            : undefined,
        dodgeBurnDataUrl:
          p.dodgeBurnCanvas && (p.dodgeBurnVersion ?? 0) > 0
            ? p.dodgeBurnCanvas.toDataURL('image/png')
            : undefined,
        localMaskDataUrls,
      };
    });
    return {
      workspaceFolderPath,
      activePhotoId: activePhoto?.id ?? '',
      activePhotoFilename: activePhoto?.meta.filename ?? '',
      filterMode: filmstripFilter,
      customLuts: customLutsArr,
      items,
    };
  }, [
    customLuts,
    photos,
    workspaceFolderPath,
    activePhoto?.id,
    activePhoto?.meta.filename,
    filmstripFilter,
  ]);

  // Debounced automatic session persistence (folder sidecar + AppData session.json)
  useEffect(() => {
    if (!sessionBootstrappedRef.current || !appSettings.autoSaveSession || photos.length === 0) {
      return;
    }
    // Skip polluting disk session if only the untouched starter sample plate is open
    if (
      !workspaceFolderPath &&
      photos.length === 1 &&
      photos[0].id === 'sample-botanical' &&
      photos[0].recipe.profileId === 'fuji-classic-neg' &&
      photos[0].snapshots.length === 0 &&
      !photos[0].picked &&
      !(photos[0].rating ?? 0) &&
      photos[0].spatialMaskVersion === 0 &&
      (photos[0].dodgeBurnVersion ?? 0) === 0 &&
      (photos[0].localMaskVersion ?? 0) === 0 &&
      (photos[0].recipe.localMasks?.length ?? 0) === 0
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      apiSavePersistedSession(buildCurrentSessionPayload())
        .then((res) => {
          if (res.saved && res.updatedAt) {
            setSessionSavedAt(res.updatedAt);
          }
        })
        .catch(() => {});
    }, 650);

    return () => window.clearTimeout(timer);
  }, [buildCurrentSessionPayload, photos, workspaceFolderPath, appSettings.autoSaveSession]);

  // Generate live 74-profile real-photo miniature previews during browser idle time after hero frame paints
  useEffect(() => {
    if (!activePhoto) return;
    let cancelled = false;
    let idleHandle: number | null = null;
    const winAny = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const runThumbGen = () => {
      if (cancelled) return;
      const thumbs = generateFilmThumbnails(
        activePhoto.imageElement,
        activePhoto.recipe,
        Object.values(customLuts)
      );
      if (!cancelled) {
        setProfileThumbs(thumbs);
      }
    };

    const timer = window.setTimeout(() => {
      if (winAny.requestIdleCallback) {
        idleHandle = winAny.requestIdleCallback(runThumbGen, { timeout: 600 });
      } else {
        runThumbGen();
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleHandle !== null && winAny.cancelIdleCallback) {
        winAny.cancelIdleCallback(idleHandle);
      }
    };
    // Only re-run when active photo identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhoto?.id]);

  // Refresh 3:2 thumbnails incrementally whenever new external .cube LUTs are imported
  const customLutKeysSig = useMemo(() => Object.keys(customLuts).sort().join('|'), [customLuts]);
  useEffect(() => {
    if (!activePhoto || !customLutKeysSig) return;
    const missing = Object.values(customLuts).filter((cl) => !profileThumbs[cl.id]);
    if (missing.length === 0) return;
    const extraThumbs = generateCustomLutThumbnails(
      activePhoto.imageElement,
      activePhoto.recipe,
      missing
    );
    if (Object.keys(extraThumbs).length > 0) {
      setProfileThumbs((prev) => ({ ...prev, ...extraThumbs }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customLutKeysSig, activePhoto?.id]);

  const flushPendingHistory = useCallback((photoId: string) => {
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    if (gestureStartRef.current) {
      const stack = historyMapRef.current[photoId] ?? { past: [], future: [] };
      stack.past = [...stack.past, gestureStartRef.current].slice(-40);
      stack.future = [];
      historyMapRef.current[photoId] = stack;
      gestureStartRef.current = null;
    }
  }, []);

  // Reset pan to center when switching photos in Fit mode
  useEffect(() => {
    if (!activePhoto) return;
    if (zoomMode === 'fit') {
      setPan({ x: 0, y: 0 });
    }
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    gestureStartRef.current = null;
    if (!historyMapRef.current[activePhoto.id]) {
      historyMapRef.current[activePhoto.id] = { past: [], future: [] };
    }
    bumpHistoryTick((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhoto?.id]);

  // Undo / Redo helpers
  const performUndo = useCallback(() => {
    if (!activePhoto) return;
    flushPendingHistory(activePhoto.id);
    const stack = historyMapRef.current[activePhoto.id];
    if (!stack || stack.past.length === 0) return;

    const prevEntry = stack.past[stack.past.length - 1];
    stack.past = stack.past.slice(0, -1);
    stack.future = [
      { recipe: structuredClone(activePhoto.recipe), frame: structuredClone(activePhoto.frame) },
      ...stack.future,
    ].slice(0, 40);

    gestureStartRef.current = null;
    setPhotos((list) =>
      list.map((p) =>
        p.id === activePhoto.id
          ? { ...p, recipe: structuredClone(prevEntry.recipe), frame: structuredClone(prevEntry.frame) }
          : p
      )
    );
    bumpHistoryTick((n) => n + 1);
  }, [activePhoto, flushPendingHistory]);

  const performRedo = useCallback(() => {
    if (!activePhoto) return;
    flushPendingHistory(activePhoto.id);
    const stack = historyMapRef.current[activePhoto.id];
    if (!stack || stack.future.length === 0) return;

    const nextEntry = stack.future[0];
    stack.future = stack.future.slice(1);
    stack.past = [
      ...stack.past,
      { recipe: structuredClone(activePhoto.recipe), frame: structuredClone(activePhoto.frame) },
    ].slice(-40);

    gestureStartRef.current = null;
    setPhotos((list) =>
      list.map((p) =>
        p.id === activePhoto.id
          ? { ...p, recipe: structuredClone(nextEntry.recipe), frame: structuredClone(nextEntry.frame) }
          : p
      )
    );
    bumpHistoryTick((n) => n + 1);
  }, [activePhoto, flushPendingHistory]);

  const togglePhotoPick = useCallback(
    (targetId?: string) => {
      const id = targetId ?? activePhoto?.id;
      if (!id) return;
      let nextVal = false;
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          nextVal = !p.picked;
          return { ...p, picked: nextVal };
        })
      );
      showToast(nextVal ? '已标记为精选' : '已取消精选标记');
    },
    [activePhoto?.id, showToast]
  );

  const setPhotoRating = useCallback(
    (stars: number, targetId?: string) => {
      const id = targetId ?? activePhoto?.id;
      if (!id) return;
      const clamped = Math.max(0, Math.min(5, Math.round(stars)));
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const nextStars = clamped > 0 && p.rating === clamped ? 0 : clamped;
          return { ...p, rating: nextStars };
        })
      );
    },
    [activePhoto?.id]
  );

  // Keyboard shortcuts: '\' compare, Space pan, Z loupe, Tab immersion, Ctrl+K palette, P pick, 0-5 stars, Left/Right navigate, Ctrl+, prefs, Ctrl+Z/Y Undo/Redo
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) =>
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setPrefsOpen((prev) => !prev);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (photos.length > 1) {
          setSelectiveSyncOpen(true);
        }
        return;
      }

      if (
        isTypingTarget(e.target) ||
        prefsOpen ||
        commandPaletteOpen ||
        selectiveSyncOpen ||
        folderModalMode !== 'off'
      ) {
        return;
      }

      // Allow Z-key Zeiss Loupe inside both Main Stage AND Dual-Photo Compare View (Shift+Z toggles 2x / 4x)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'z' && !e.repeat) {
        e.preventDefault();
        if (e.shiftKey && (loupeKeyHeld || loupePinned)) {
          setLoupeMag((m) => (m === 2 ? 4 : 2));
        } else {
          setLoupeKeyHeld(true);
        }
        return;
      }

      if (lightboxOpen || dualCompareOpen) {
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'g' && !e.repeat) {
        e.preventDefault();
        setLightboxOpen((prev) => !prev);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'x' && !e.repeat) {
        if (photos.length > 1 && activePhoto) {
          e.preventDefault();
          const curIdx = Math.max(0, filteredFilmstripPhotos.findIndex((p) => p.id === activePhoto.id));
          const nextCand =
            filteredFilmstripPhotos[(curIdx + 1) % filteredFilmstripPhotos.length] ??
            photos.find((p) => p.id !== activePhoto.id);
          if (nextCand && nextCand.id !== activePhoto.id) {
            setCompareCandidateId(nextCand.id);
            setDualCompareOpen(true);
          }
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'q' && !e.repeat) {
        e.preventDefault();
        setSpotHealActive((prev) => {
          const next = !prev;
          if (next) {
            setCropModeOpen(false);
            setCropRulerActive(false);
            setEyedropperMode('off');
            setMaskBrushTool('off');
            setDbTool('off');
            setLocalMaskBrushMode('off');
            setLocalMaskPickMode('off');
            setTestStripMode('off');
          }
          return next;
        });
        return;
      }

      if (spotHealActive && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setSpotHealActive(false);
          return;
        }
        if (e.key.toLowerCase() === 'h') {
          e.preventDefault();
          setShowSpotAnchors((v) => !v);
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSpotId) {
          e.preventDefault();
          updateActiveRecipe((r) => ({
            ...r,
            spotHeals: (r.spotHeals ?? []).filter((s) => s.id !== selectedSpotId),
          }));
          setSelectedSpotId('');
          return;
        }
      }

      if (!spotHealActive && !cropModeOpen && loupePinned && e.key === 'Escape') {
        e.preventDefault();
        setLoupePinned(false);
        return;
      }

      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (leftDockOpen || rightDockOpen) {
          prevDocksBeforeImmersionRef.current = { left: leftDockOpen, right: rightDockOpen };
          setLeftDockOpen(false);
          setRightDockOpen(false);
        } else {
          const restore = prevDocksBeforeImmersionRef.current;
          setLeftDockOpen(restore.left || (!restore.left && !restore.right));
          setRightDockOpen(restore.right || (!restore.left && !restore.right));
        }
        window.setTimeout(() => recomputeFitScale(), 70);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'z' && !e.repeat) {
        e.preventDefault();
        setLoupeKeyHeld(true);
        return;
      }

      if (cropModeOpen && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        if (cropRulerActive && e.key === 'Escape') {
          setCropRulerActive(false);
        } else {
          setCropModeOpen(false);
          setCropRulerActive(false);
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCropModeOpen((prev) => {
          const next = !prev;
          if (next) {
            setEyedropperMode('off');
            setMaskBrushTool('off');
            setDbTool('off');
            setLocalMaskBrushMode('off');
            setLocalMaskPickMode('off');
            setTestStripMode('off');
            setInspectorTab('develop');
            setZoomMode('fit');
            setPan({ x: 0, y: 0 });
          } else {
            setCropRulerActive(false);
          }
          return next;
        });
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (inspectorTab !== 'masking') {
          setInspectorTab('masking');
        } else {
          setShowLocalMaskOverlay((prev) => !prev);
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
        const delta = e.code === 'BracketRight' ? 1 : -1;
        if (e.shiftKey) {
          if (spotHealActive) {
            e.preventDefault();
            setSpotBrushFeather((prev) => Math.max(0, Math.min(100, prev + delta * 8)));
          } else if (localMaskBrushMode !== 'off' || inspectorTab === 'masking') {
            e.preventDefault();
            setLocalBrushFeather((prev) => Math.max(0, Math.min(100, prev + delta * 8)));
          } else if (maskBrushTool === 'erase' || maskBrushTool === 'keep') {
            e.preventDefault();
            setBrushSoftness((prev) => Math.max(0, Math.min(100, prev + delta * 8)));
          }
        } else {
          if (spotHealActive) {
            e.preventDefault();
            setSpotBrushSize((prev) => Math.max(5, Math.min(100, prev + delta * 5)));
          } else if (localMaskBrushMode !== 'off' || inspectorTab === 'masking') {
            e.preventDefault();
            setLocalBrushSize((prev) => Math.max(6, Math.min(100, prev + delta * 5)));
          } else if (dbTool === 'dodge' || dbTool === 'burn') {
            e.preventDefault();
            setDbBrushSize((prev) => Math.max(6, Math.min(100, prev + delta * 5)));
          } else if (maskBrushTool === 'erase' || maskBrushTool === 'keep') {
            e.preventDefault();
            setBrushSize((prev) => Math.max(6, Math.min(100, prev + delta * 5)));
          }
        }
        return;
      }

      if (e.key === '\\' && !e.repeat) {
        setHoldOriginal(true);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('lutfilms:save-project'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('lutfilms:open-project'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) performRedo();
        else performUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        performRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setZoomMode('fit');
        setPan({ x: 0, y: 0 });
      } else if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        setZoomMode('custom');
        setZoomScale(1.0);
        setPan({ x: 0, y: 0 });
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePhotoPick();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-5]$/.test(e.key)) {
        e.preventDefault();
        setPhotoRating(Number(e.key));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (filteredFilmstripPhotos.length > 1 && activePhoto) {
          e.preventDefault();
          const curIdx = filteredFilmstripPhotos.findIndex((p) => p.id === activePhoto.id);
          if (curIdx >= 0) {
            const delta = e.key === 'ArrowRight' ? 1 : -1;
            const nextIdx = (curIdx + delta + filteredFilmstripPhotos.length) % filteredFilmstripPhotos.length;
            setActivePhotoId(filteredFilmstripPhotos[nextIdx].id);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') setHoldOriginal(false);
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key.toLowerCase() === 'z') setLoupeKeyHeld(false);
    };

    const onWindowBlur = () => {
      setHoldOriginal(false);
      setSpacePressed(false);
      setLoupeKeyHeld(false);
      isCanvasHoldingOrigRef.current = false;
      if (canvasHoldTimerRef.current !== null) {
        window.clearTimeout(canvasHoldTimerRef.current);
        canvasHoldTimerRef.current = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    performUndo,
    performRedo,
    prefsOpen,
    commandPaletteOpen,
    selectiveSyncOpen,
    lightboxOpen,
    dualCompareOpen,
    spotHealActive,
    selectedSpotId,
    loupeKeyHeld,
    loupePinned,
    photos,
    folderModalMode,
    leftDockOpen,
    rightDockOpen,
    recomputeFitScale,
    togglePhotoPick,
    setPhotoRating,
    filteredFilmstripPhotos,
    activePhoto,
    cropModeOpen,
    cropRulerActive,
    inspectorTab,
    localMaskBrushMode,
    maskBrushTool,
    dbTool,
  ]);

  // Debounced history recording capturing exact pre-gesture snapshot
  const recordGestureHistory = useCallback((photoId: string, currentBeforeEdit: HistoryEntry) => {
    if (gestureStartRef.current === null) {
      gestureStartRef.current = structuredClone(currentBeforeEdit);
    }
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
    }
    historyTimerRef.current = window.setTimeout(() => {
      if (gestureStartRef.current) {
        const stack = historyMapRef.current[photoId] ?? { past: [], future: [] };
        stack.past = [...stack.past, gestureStartRef.current].slice(-40);
        stack.future = [];
        historyMapRef.current[photoId] = stack;
        gestureStartRef.current = null;
      }
      historyTimerRef.current = null;
      bumpHistoryTick((n) => n + 1);
    }, 320);
  }, []);

  const updateActiveRecipe = useCallback(
    (updater: (prev: DevelopRecipe) => DevelopRecipe) => {
      setPhotos((prev) => {
        const resolvedId = prev.some((x) => x.id === activePhotoId) ? activePhotoId : prev[0]?.id;
        return prev.map((p) => {
          if (p.id !== resolvedId) return p;
          recordGestureHistory(p.id, { recipe: p.recipe, frame: p.frame });
          return { ...p, recipe: updater(p.recipe) };
        });
      });
    },
    [activePhotoId, recordGestureHistory]
  );

  const updateActiveFrame = useCallback(
    (updater: (prev: FrameConfig) => FrameConfig) => {
      setPhotos((prev) => {
        const resolvedId = prev.some((x) => x.id === activePhotoId) ? activePhotoId : prev[0]?.id;
        return prev.map((p) => {
          if (p.id !== resolvedId) return p;
          recordGestureHistory(p.id, { recipe: p.recipe, frame: p.frame });
          return { ...p, frame: updater(p.frame) };
        });
      });
    },
    [activePhotoId, recordGestureHistory]
  );

  const putSpectralCache = useCallback(
    (key: string, entry: { id: string; size: number; data: Float32Array }) => {
      const cache = spectralCacheRef.current;
      if (cache[key]) {
        delete cache[key];
      }
      cache[key] = entry;
      const keys = Object.keys(cache);
      while (keys.length > 64) {
        const oldest = keys.shift();
        if (oldest) delete cache[oldest];
      }
      lastSpectralLutRef.current = entry;
    },
    []
  );

  const resolveLutForProfile = useCallback(
    (profileId: string): { id: string; size: number; data: Float32Array } => {
      if (isNoLutProfile(profileId)) {
        return { id: NO_LUT_PROFILE_ID, size: 33, data: buildIdentityLut33(33) };
      }
      if (customLuts[profileId]) {
        const c = customLuts[profileId];
        return { id: c.id, size: c.size, data: c.data };
      }
      const builtin = getProfileById(profileId);
      return { id: builtin.id, size: builtin.lutSize, data: builtin.buildLut() };
    },
    [customLuts]
  );

  const resolveLutForRecipe = useCallback(
    (rec: DevelopRecipe): { id: string; size: number; data: Float32Array } => {
      if (rec.spectral?.enabled) {
        const key = buildSpectralKey(rec.spectral);
        const cached = spectralCacheRef.current[key];
        if (cached) return cached;
        if (lastSpectralLutRef.current) return lastSpectralLutRef.current;
      }
      return resolveLutForProfile(rec.profileId);
    },
    [resolveLutForProfile]
  );

  // Debounced live 81-band spectral photochemical 33^3 LUT solver
  const activeSpectral = activePhoto?.recipe.spectral;
  const activeSpectralKey = activeSpectral ? buildSpectralKey(activeSpectral) : '';
  useEffect(() => {
    if (!activeSpectral?.enabled) {
      setIsSolvingSpectral(false);
      return;
    }
    const existing = spectralCacheRef.current[activeSpectralKey];
    if (existing) {
      lastSpectralLutRef.current = existing;
      setIsSolvingSpectral(false);
      bumpSpectralTick((n) => n + 1);
      return;
    }

    const controller = new AbortController();
    setIsSolvingSpectral(true);
    const timer = window.setTimeout(() => {
      apiSolveSpectralLut(activeSpectral, controller.signal)
        .then((res) => {
          const entry = {
            id: `spectral:${activeSpectralKey}`,
            size: res.lutSize,
            data: res.data,
          };
          putSpectralCache(activeSpectralKey, entry);
          setSpectralLatencyMs(res.elapsedMs);
          setIsSolvingSpectral(false);
          bumpSpectralTick((n) => n + 1);
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return;
          setIsSolvingSpectral(false);
          recordClientLog('WARNING', 'spectral_solve_failed', err instanceof Error ? err.message : '光谱求解异常');
        });
    }, 32);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSpectral?.enabled, activeSpectralKey]);

  const effectiveTestStripStep =
    testStripMode === 'exposure'
      ? testStripEvStep
      : testStripMode === 'contrast'
      ? testStripConStep
      : testStripCcStep;

  // Real-time 60fps WebGL2 16-bit Wide-Gamut + Multi-Frame compositor render
  useEffect(() => {
    const engine = glEngineRef.current;
    const outCanvas = displayCanvasRef.current;
    if (!engine || !outCanvas || !activePhoto) return;

    const rafId = requestAnimationFrame(() => {
      const spotList = activePhoto.recipe.spotHeals ?? [];
      const spotSig = buildSpotHealsSignature(spotList);
      const texKey = `${activePhoto.id}:${
        activePhoto.linearP3Float16
          ? `16f-${activePhoto.linearP3Float16.width}`
          : `8u-${activePhoto.imageElement.naturalWidth}-${appSettings.previewMaxEdge || 2560}`
      }:${spotSig}`;
      if (uploadedTextureKeyRef.current !== texKey) {
        if (activePhoto.linearP3Float16) {
          const hasSpots = spotList.length > 0;
          const srcBuf = hasSpots
            ? applySpotHealsToFloat16P3(
                activePhoto.linearP3Float16.data,
                activePhoto.linearP3Float16.width,
                activePhoto.linearP3Float16.height,
                spotList
              )
            : activePhoto.linearP3Float16.data;
          engine.setImageFloat16P3(
            srcBuf,
            activePhoto.linearP3Float16.width,
            activePhoto.linearP3Float16.height,
            hasSpots ? activePhoto.linearP3Float16.data : null
          );
        } else {
          const maxPreviewEdge = appSettings.previewMaxEdge || 2560;
          const iw = activePhoto.imageElement.naturalWidth;
          const ih = activePhoto.imageElement.naturalHeight;
          const s = Math.min(1, maxPreviewEdge / Math.max(1, Math.max(iw, ih)));
          const pw = Math.max(1, Math.round(iw * s));
          const ph = Math.max(1, Math.round(ih * s));
          if (spotList.length > 0) {
            if (!spotScratchCanvasRef.current) {
              spotScratchCanvasRef.current = document.createElement('canvas');
            }
            let origSource: HTMLImageElement | HTMLCanvasElement = activePhoto.imageElement;
            if (s < 0.999) {
              const origTmp = document.createElement('canvas');
              origTmp.width = pw;
              origTmp.height = ph;
              origTmp.getContext('2d')!.drawImage(activePhoto.imageElement, 0, 0, pw, ph);
              origSource = origTmp;
            }
            const healedCv = applySpotHealsToCanvas2D(
              activePhoto.imageElement,
              pw,
              ph,
              spotList,
              spotScratchCanvasRef.current
            );
            engine.setImage(healedCv, pw, ph, origSource);
          } else if (s < 0.999) {
            const tmp = document.createElement('canvas');
            tmp.width = pw;
            tmp.height = ph;
            tmp.getContext('2d')!.drawImage(activePhoto.imageElement, 0, 0, pw, ph);
            engine.setImage(tmp, pw, ph);
          } else {
            engine.setImage(activePhoto.imageElement, iw, ih);
          }
        }
        uploadedTextureKeyRef.current = texKey;
      }

      engine.uploadSpatialMask(activePhoto.spatialMaskCanvas);
      engine.uploadDodgeBurnMask(activePhoto.dodgeBurnCanvas);
      engine.uploadLocalBrushMasks(
        activePhoto.recipe.localMasks,
        activePhoto.localMaskCanvases,
        buildLocalBrushVersionKey(activePhoto)
      );

      const lut = resolveLutForRecipe(activePhoto.recipe);
      const prevCommitted = committedLutRef.current;
      let activeDissolve = lutDissolveRef.current;
      const nowTs = performance.now();

      if (
        prevCommitted &&
        prevCommitted.photoId === activePhoto.id &&
        prevCommitted.id !== lut.id &&
        prevCommitted.size === lut.size &&
        prevCommitted.data.length === lut.data.length
      ) {
        const startFrom =
          activeDissolve &&
          activeDissolve.photoId === activePhoto.id &&
          activeDissolve.buf.length === lut.data.length
            ? new Float32Array(activeDissolve.buf)
            : prevCommitted.data;
        const buf =
          activeDissolve && activeDissolve.buf.length === lut.data.length
            ? activeDissolve.buf
            : new Float32Array(lut.data.length);
        activeDissolve = {
          photoId: activePhoto.id,
          fromData: startFrom,
          toId: lut.id,
          toSize: lut.size,
          toData: lut.data,
          startTs: nowTs,
          buf,
        };
        lutDissolveRef.current = activeDissolve;
        committedLutRef.current = {
          photoId: activePhoto.id,
          id: lut.id,
          size: lut.size,
          data: lut.data,
        };
      } else if (!prevCommitted || prevCommitted.photoId !== activePhoto.id || prevCommitted.size !== lut.size) {
        lutDissolveRef.current = null;
        activeDissolve = null;
        committedLutRef.current = {
          photoId: activePhoto.id,
          id: lut.id,
          size: lut.size,
          data: lut.data,
        };
      }

      if (activeDissolve && activeDissolve.photoId === activePhoto.id && activeDissolve.toId === lut.id) {
        const rawT = Math.min(1, Math.max(0, (nowTs - activeDissolve.startTs) / 165));
        if (rawT < 0.995) {
          const easeT = 1 - Math.pow(1 - rawT, 3);
          const srcA = activeDissolve.fromData;
          const srcB = activeDissolve.toData;
          const dst = activeDissolve.buf;
          for (let i = 0, n = dst.length; i < n; i++) {
            dst[i] = srcA[i] + (srcB[i] - srcA[i]) * easeT;
          }
          engine.uploadLut3D(`__dissolve_${Math.round(easeT * 1000)}`, activeDissolve.toSize, dst);
          window.requestAnimationFrame(() => setLutDissolveTick((n) => (n + 1) % 100000));
        } else {
          lutDissolveRef.current = null;
          engine.uploadLut3D(lut.id, lut.size, lut.data);
        }
      } else {
        engine.uploadLut3D(lut.id, lut.size, lut.data);
      }

      const isBrushingMask =
        maskBrushTool === 'erase' || maskBrushTool === 'keep' || maskBrushTool === 'radial-pick';
      const isBrushingDb = dbTool !== 'off';
      const isBrushingLocal = localMaskBrushMode !== 'off' || localMaskPickMode !== 'off';
      const isInteractiveTool =
        cropModeOpen ||
        spotHealActive ||
        isBrushingMask ||
        isBrushingDb ||
        isBrushingLocal ||
        eyedropperMode !== 'off';
      const suppressCompareOverlays =
        cropModeOpen ||
        isBrushingMask ||
        isBrushingDb ||
        isBrushingLocal ||
        eyedropperMode !== 'off';
      const isShowingSplit = splitCompare && !holdOriginal && !suppressCompareOverlays;
      const isShowingTestStrip = testStripMode !== 'off' && !holdOriginal && !isInteractiveTool;
      const wantFalseColor = scopeMode === 'false-color' && !holdOriginal && !isInteractiveTool;
      const effectiveSplit = holdOriginal ? 1.01 : isShowingSplit ? splitPos : -1;
      const activePreviewMaskId =
        !holdOriginal &&
        !isAdjustingLocalGrade &&
        inspectorTab === 'masking' &&
        showLocalMaskOverlay &&
        activeLocalMask?.enabled
          ? activeLocalMask.id
          : undefined;

      engine.render(
        activePhoto.recipe,
        undefined,
        undefined,
        effectiveSplit,
        showMaskOverlay || isBrushingMask,
        splitAxis,
        {
          falseColor: false,
          testStripMode: isShowingTestStrip ? testStripMode : 'off',
          testStripStep: effectiveTestStripStep,
          testStripDiagonal,
          bypassCrop: cropModeOpen,
          localMaskPreviewId: activePreviewMaskId,
        }
      );

      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const scopeElapsed = nowPerf - lastScopeReadTsRef.current;
      if (trailingScopeTimerRef.current !== null) {
        window.clearTimeout(trailingScopeTimerRef.current);
        trailingScopeTimerRef.current = null;
      }
      if (scopeElapsed >= 44) {
        lastScopeReadTsRef.current = nowPerf;
        setLiveHist(engine.computeLiveHistogram());
      } else if (!wantFalseColor) {
        trailingScopeTimerRef.current = window.setTimeout(() => {
          trailingScopeTimerRef.current = null;
          const eng = glEngineRef.current;
          if (eng) {
            lastScopeReadTsRef.current =
              typeof performance !== 'undefined' ? performance.now() : Date.now();
            setLiveHist(eng.computeLiveHistogram());
          }
        }, 52);
      } else if (scopeElapsed >= 24) {
        lastScopeReadTsRef.current = nowPerf;
        setLiveHist(engine.computeLiveHistogram());
      }

      if (wantFalseColor) {
        engine.render(
          activePhoto.recipe,
          undefined,
          undefined,
          effectiveSplit,
          showMaskOverlay || isBrushingMask,
          splitAxis,
          {
            falseColor: true,
            testStripMode: isShowingTestStrip ? testStripMode : 'off',
            testStripStep: effectiveTestStripStep,
            testStripDiagonal,
            bypassCrop: cropModeOpen,
            localMaskPreviewId: activePreviewMaskId,
          }
        );
      }

      let heroCanvasForFrame = engine.getCanvas();
      if (isShowingTestStrip) {
        if (!testStripCompositeRef.current) {
          testStripCompositeRef.current = document.createElement('canvas');
        }
        heroCanvasForFrame = drawTestStripOverlay(
          heroCanvasForFrame,
          testStripMode,
          effectiveTestStripStep,
          testStripDiagonal,
          testStripCompositeRef.current
        );
      }
      if (isShowingSplit) {
        if (!splitCompositeRef.current) {
          splitCompositeRef.current = document.createElement('canvas');
        }
        heroCanvasForFrame = drawSplitCompareOverlay(
          heroCanvasForFrame,
          splitPos,
          splitShowLabels,
          splitAxis,
          splitCompositeRef.current
        );
      }

      // Resolve & grade partner photo for Diptych, Triptych & Contact Sheet layouts
      const otherPhotos = photos.filter((p) => p.id !== activePhoto.id);
      const partnerAsset =
        photos.find((p) => p.id === activePhoto.frame.partnerPhotoId && p.id !== activePhoto.id) ??
        otherPhotos[0] ??
        null;

      // Temporarily render unframed while actively picking color or painting spatial/D&B mask so coordinates map 1:1!
      const effectiveFrame: FrameConfig = isInteractiveTool
        ? { ...activePhoto.frame, enabled: false }
        : activePhoto.frame;

      let partnerCanvas: HTMLCanvasElement | HTMLImageElement | null = partnerAsset?.imageElement ?? null;
      const gradedPeerMap = new Map<string, HTMLCanvasElement>();
      const needsMultiPhoto =
        effectiveFrame.enabled &&
        (effectiveFrame.styleId === 'diptych-side' ||
          effectiveFrame.styleId === 'diptych-stack' ||
          effectiveFrame.styleId === 'triptych-cinema' ||
          effectiveFrame.styleId === 'contact-sheet');

      if (needsMultiPhoto && otherPhotos.length > 0) {
        try {
          if (!partnerEngineRef.current) {
            partnerEngineRef.current = new ChromaWebGLEngine();
          }
          const pEng = partnerEngineRef.current;
          const isGridMulti =
            effectiveFrame.styleId === 'triptych-cinema' || effectiveFrame.styleId === 'contact-sheet';
          const targetsToGrade = isGridMulti
            ? otherPhotos.slice(0, 5)
            : partnerAsset
            ? [partnerAsset]
            : [];
          const pMax = isGridMulti ? 960 : 1280;

          for (const peer of targetsToGrade) {
            if (peer.isLazyStub && peer.filePath) {
              void upgradeLazyPhotoAsset(peer, autoNormalizeOnImport, appSettings.previewMaxEdge);
            }
            const piw = peer.imageElement.naturalWidth;
            const pih = peer.imageElement.naturalHeight;
            const ps = Math.min(1, pMax / Math.max(piw, pih));
            const pw = Math.max(1, Math.round(piw * ps));
            const ph = Math.max(1, Math.round(pih * ps));
            const peerSpots = peer.recipe.spotHeals ?? [];
            const peerSrc =
              peerSpots.length > 0
                ? applySpotHealsToCanvas2D(peer.imageElement, pw, ph, peerSpots)
                : peer.imageElement;
            pEng.setImage(peerSrc, pw, ph);
            pEng.uploadSpatialMask(peer.spatialMaskCanvas);
            pEng.uploadDodgeBurnMask(peer.dodgeBurnCanvas);
            pEng.uploadLocalBrushMasks(
              peer.recipe.localMasks,
              peer.localMaskCanvases,
              buildLocalBrushVersionKey(peer)
            );
            const pLut = resolveLutForRecipe(peer.recipe);
            pEng.uploadLut3D(pLut.id, pLut.size, pLut.data);
            pEng.render(peer.recipe, undefined, undefined, -1, false);
            const snapCv = document.createElement('canvas');
            snapCv.width = pEng.getCanvas().width;
            snapCv.height = pEng.getCanvas().height;
            snapCv.getContext('2d')!.drawImage(pEng.getCanvas(), 0, 0);
            gradedPeerMap.set(peer.id, snapCv);
          }
          if (partnerAsset && gradedPeerMap.has(partnerAsset.id)) {
            partnerCanvas = gradedPeerMap.get(partnerAsset.id)!;
          }
        } catch {
          partnerCanvas = partnerAsset?.imageElement ?? null;
        }
      }

      renderFramedOutput(heroCanvasForFrame, outCanvas, effectiveFrame, activePhoto.analysis.palette, {
        partnerSource: partnerCanvas,
        contactSources: photos.map((p) => ({
          source:
            p.id === activePhoto.id
              ? heroCanvasForFrame
              : gradedPeerMap.get(p.id) ?? p.imageElement,
          label: p.meta.filename,
          isHero: p.id === activePhoto.id,
        })),
        customStampImg,
        watermarkImg,
        suppressWatermark: isInteractiveTool,
      });
      const nextFramedRect = getLastFramedPhotoRect();
      framedPhotoRectRef.current = nextFramedRect;
      setFramedPhotoRect((prev) =>
        Math.abs(prev.x - nextFramedRect.x) > 1e-4 ||
        Math.abs(prev.y - nextFramedRect.y) > 1e-4 ||
        Math.abs(prev.w - nextFramedRect.w) > 1e-4 ||
        Math.abs(prev.h - nextFramedRect.h) > 1e-4
          ? nextFramedRect
          : prev
      );

      recomputeFitScale();
      setCanvasRenderTick((n) => (n + 1) % 100000);
    });

    return () => cancelAnimationFrame(rafId);
  }, [
    activePhoto,
    photos,
    resolveLutForRecipe,
    spectralTick,
    lutDissolveTick,
    splitCompare,
    splitAxis,
    splitPos,
    splitShowLabels,
    holdOriginal,
    eyedropperMode,
    maskBrushTool,
    dbTool,
    localMaskBrushMode,
    localMaskPickMode,
    inspectorTab,
    showLocalMaskOverlay,
    isAdjustingLocalGrade,
    activeLocalMask?.id,
    activeLocalMask?.enabled,
    showMaskOverlay,
    scopeMode,
    testStripMode,
    effectiveTestStripStep,
    testStripDiagonal,
    cropModeOpen,
    spotHealActive,
    appSettings.previewMaxEdge,
    customStampImg,
    watermarkImg,
    fontsReadyTick,
    recomputeFitScale,
  ]);

  // Select or toggle-deselect a built-in / custom film profile while preserving manual inspector edits
  const handleSelectProfile = (profileId: string) => {
    if (!activePhoto) return;
    const curRec = activePhoto.recipe;
    const isAlreadySelected = !curRec.spectral?.enabled && curRec.profileId === profileId;
    const neutralBase = createDefaultRecipe();

    // Clicking an already-selected LUT card toggles it OFF (profileId = 'none'),
    // keeping all user-modified inspector parameters while reverting untouched profile defaults to 0!
    if (isAlreadySelected) {
      const prevBuiltin = BUILTIN_FILM_PROFILES.find((b) => b.id === profileId);
      const prevFull = prevBuiltin ? getProfileById(profileId) : null;

      updateActiveRecipe((prev) => {
        const next: DevelopRecipe = {
          ...prev,
          profileId: NO_LUT_PROFILE_ID,
          spectral: {
            ...(prev.spectral ?? createDefaultSpectralConfig()),
            enabled: false,
          },
        };
        if (prevFull?.defaultOptics) {
          const defOpt = prevFull.defaultOptics;
          for (const key of Object.keys(defOpt) as Array<keyof typeof defOpt>) {
            if (prev[key] === defOpt[key]) {
              (next as unknown as Record<string, unknown>)[key] = neutralBase[key];
            }
          }
        }
        return next;
      });

      if (prevBuiltin) {
        updateActiveFrame((prev) => ({
          ...prev,
          captionText:
            !prev.manualOverrides.captionText && prev.captionText === prevBuiltin.filmCode
              ? ''
              : prev.captionText,
        }));
      }
      showToast('已取消 LUT');
      return;
    }

    const builtin = BUILTIN_FILM_PROFILES.find((b) => b.id === profileId);
    const fullProf = builtin ? getProfileById(profileId) : null;
    const oldBuiltin =
      !isNoLutProfile(curRec.profileId) && BUILTIN_FILM_PROFILES.some((b) => b.id === curRec.profileId)
        ? getProfileById(curRec.profileId)
        : null;

    updateActiveRecipe((prev) => {
      const nextOptics: Partial<DevelopRecipe> = {};
      if (fullProf?.defaultOptics) {
        const defOpt = fullProf.defaultOptics;
        const oldDefOpt = oldBuiltin?.defaultOptics;
        for (const key of Object.keys(defOpt) as Array<keyof typeof defOpt>) {
          const wasNeutral = prev[key] === neutralBase[key];
          const wasOldDefault = oldDefOpt !== undefined && prev[key] === oldDefOpt[key];
          if (wasNeutral || wasOldDefault) {
            (nextOptics as unknown as Record<string, unknown>)[key] = defOpt[key];
          }
        }
      }
      return {
        ...prev,
        ...nextOptics,
        profileId,
        spectral: {
          ...(prev.spectral ?? createDefaultSpectralConfig()),
          enabled: false,
        },
      };
    });

    if (builtin) {
      updateActiveFrame((prev) => ({
        ...prev,
        brandLogo:
          prev.syncBrandWithProfile && builtin.brandLogo !== 'minimal'
            ? builtin.brandLogo
            : prev.brandLogo,
        captionText: prev.manualOverrides.captionText ? prev.captionText : builtin.filmCode,
      }));
    }
  };

  const handleAutoPhotometry = () => {
    if (!activePhoto) return;
    let appliedSummary = '';

    updateActiveRecipe((prev) => {
      const baseNext = applyAutoPhotometryToRecipe(prev, activePhoto.analysis);
      const alreadyAtBase =
        prev.profileId === baseNext.profileId &&
        Math.abs(prev.exposure - baseNext.exposure) < 0.03 &&
        Math.abs(prev.contrast - baseNext.contrast) < 1.5 &&
        Math.abs(prev.highlights - baseNext.highlights) < 2.0 &&
        Math.abs(prev.shadows - baseNext.shadows) < 2.0 &&
        Math.abs(prev.blacks - baseNext.blacks) < 2.0 &&
        Math.abs(prev.whites - baseNext.whites) < 2.0;

      const finalNext = { ...baseNext };

      // Closed-loop live histogram refinement when user clicks again or has autoNormalizeOnImport active
      if (alreadyAtBase && liveHist.l.length === 64) {
        const p02 = estimateHistogramPercentile(liveHist.l, 0.02);
        const p50 = estimateHistogramPercentile(liveHist.l, 0.50);
        const p98 = estimateHistogramPercentile(liveHist.l, 0.98);
        const clipW = liveHist.clipWhite ?? 0;
        const clipB = liveHist.clipBlack ?? 0;

        const evNudge = Math.max(-0.35, Math.min(0.35, (0.50 - p50) * 1.15));
        finalNext.exposure = Math.round((finalNext.exposure + evNudge) * 100) / 100;

        if (clipW > 0.6 || p98 > 0.93) {
          finalNext.highlights = Math.max(-95, Math.round(finalNext.highlights - 16));
          finalNext.whites = Math.max(-55, Math.round(finalNext.whites - 10));
        } else if (p98 < 0.84) {
          finalNext.whites = Math.min(55, Math.round(finalNext.whites + 14));
        }

        if (clipB > 1.4) {
          finalNext.shadows = Math.min(85, Math.round(finalNext.shadows + 16));
          finalNext.blacks = Math.min(35, Math.round(finalNext.blacks + 8));
        } else if (p02 > 0.075) {
          finalNext.blacks = Math.max(-55, Math.round(finalNext.blacks - 14));
          finalNext.contrast = Math.min(60, Math.round(finalNext.contrast + 8));
        }
      }

      const fmt = (n: number, dec = 0) => `${n >= 0 ? '+' : ''}${n.toFixed(dec)}`;
      appliedSummary = `${alreadyAtBase ? '闭环精调影调' : '智能最佳影调'} · 曝光 ${fmt(finalNext.exposure, 2)} EV · 对比 ${fmt(finalNext.contrast)} · 高光 ${fmt(finalNext.highlights)} · 阴影 ${fmt(finalNext.shadows)} · 黑场 ${fmt(finalNext.blacks)}`;
      return finalNext;
    });

    setInspectorTab('develop');
    if (appliedSummary) {
      showToast(appliedSummary);
    }
  };

  /**
   * Scene-adaptive One-Click Black-Gold Night Transform:
   * Automatically detects whether the photo is already Night/Low-Key vs Daytime/Overcast,
   * and applies either Night Obsidian 24K or Universal Day-to-Night Black-Gold with calibrated exposure & bloom!
   */
  const handleAutoBlackGold = () => {
    if (!activePhoto) return;
    const meanL = activePhoto.analysis.photometry.meanLightness; // 0..100
    const isBrightDaytime = meanL >= 37;
    const targetId = isBrightDaytime ? 'bg-day-to-night' : 'bg-obsidian-24k';
    const prof = getProfileById(targetId);

    setBrandTab('blackgold');

    updateActiveRecipe((prev) => {
      if (isBrightDaytime) {
        // Daytime / Dusk / Overcast -> Nocturnal Black-Gold conversion
        const pullEv = -Math.min(1.45, Math.max(0.45, (meanL - 30) * 0.028));
        return {
          ...prev,
          ...prof.defaultOptics,
          profileId: targetId,
          profileStrength: 118,
          exposure: Math.round(pullEv * 20) / 20,
          temperature: -6,
          tint: 0,
          contrast: 26,
          highlights: -16,
          shadows: -22,
          whites: 24,
          blacks: -20,
          vibrance: 26,
          saturation: 8,
          selective: { ...prev.selective, enabled: false },
          spectral: { ...(prev.spectral ?? createDefaultSpectralConfig()), enabled: false },
        };
      }
      // Already a Night / Evening scene -> Pure 24K Gold & Velvet Obsidian purification
      return {
        ...prev,
        ...prof.defaultOptics,
        profileId: targetId,
        profileStrength: 108,
        exposure: 0.05,
        temperature: 6,
        tint: 0,
        contrast: 18,
        highlights: 10,
        shadows: -8,
        whites: 22,
        blacks: -18,
        vibrance: 22,
        saturation: 6,
        selective: { ...prev.selective, enabled: false },
        spectral: { ...(prev.spectral ?? createDefaultSpectralConfig()), enabled: false },
      };
    });
    showToast(isBrightDaytime ? '已应用昼转黑金夜景' : '已应用黑金夜景');
  };

  const handleResetRecipe = () => {
    if (!activePhoto) return;
    const keepGamut = activePhoto.recipe.outputGamut;
    const cleanRecipe: DevelopRecipe = {
      ...createDefaultRecipe(),
      profileId: NO_LUT_PROFILE_ID,
      outputGamut: keepGamut,
    };

    setEyedropperMode('off');
    setMaskBrushTool('off');
    setDbTool('off');
    setLocalMaskBrushMode('off');
    setLocalMaskPickMode('off');
    setIsAdjustingLocalGrade(false);
    setTestStripMode('off');
    setCropModeOpen(false);
    setCropRulerActive(false);
    setSplitCompare(false);
    if (scopeMode === 'false-color') {
      setScopeMode('histogram');
    }

    flushPendingHistory(activePhoto.id);
    const stack = historyMapRef.current[activePhoto.id] ?? { past: [], future: [] };
    stack.past = [
      ...stack.past,
      { recipe: structuredClone(activePhoto.recipe), frame: structuredClone(activePhoto.frame) },
    ].slice(-40);
    stack.future = [];
    historyMapRef.current[activePhoto.id] = stack;
    bumpHistoryTick((n) => n + 1);

    setPhotos((prev) =>
      prev.map((p) =>
        p.id === activePhoto.id
          ? {
              ...p,
              recipe: cleanRecipe,
              frame: { ...p.frame, enabled: false },
              spatialMaskCanvas: undefined,
              spatialMaskVersion: p.spatialMaskVersion + 1,
              dodgeBurnCanvas: undefined,
              dodgeBurnVersion: (p.dodgeBurnVersion ?? 0) + 1,
              localMaskCanvases: undefined,
              localMaskVersion: (p.localMaskVersion ?? 0) + 1,
            }
          : p
      )
    );
    showToast('已重置为原图');
  };

  // Create & switch Snapshots (A / B / C look comparison)
  const handleCreateSnapshot = () => {
    if (!activePhoto) return;
    const idx = activePhoto.snapshots.length + 1;
    const spec = activePhoto.recipe.spectral;
    let labelSuffix = isNoLutProfile(activePhoto.recipe.profileId)
      ? '无 LUT · 手动显影'
      : getProfileById(activePhoto.recipe.profileId).name;
    if (spec?.enabled) {
      const fMeta = spectralCatalog.films.find((f) => f.id === spec.filmStock);
      labelSuffix = `光谱 · ${fMeta?.name ?? spec.filmStock}`;
    } else if (customLuts[activePhoto.recipe.profileId]) {
      labelSuffix = customLuts[activePhoto.recipe.profileId].name;
    }
    const snap: RecipeSnapshot = {
      id: `snap-${Date.now()}`,
      name: `快照 ${idx} · ${labelSuffix}`,
      time: new Date().toTimeString().slice(0, 5),
      recipe: structuredClone(activePhoto.recipe),
      frame: structuredClone(activePhoto.frame),
    };
    setPhotos((prev) =>
      prev.map((p) => (p.id === activePhoto.id ? { ...p, snapshots: [...p.snapshots, snap] } : p))
    );
  };

  const handleApplySnapshot = (snap: RecipeSnapshot) => {
    if (!activePhoto) return;
    flushPendingHistory(activePhoto.id);
    const stack = historyMapRef.current[activePhoto.id] ?? { past: [], future: [] };
    stack.past = [
      ...stack.past,
      { recipe: structuredClone(activePhoto.recipe), frame: structuredClone(activePhoto.frame) },
    ].slice(-40);
    stack.future = [];
    historyMapRef.current[activePhoto.id] = stack;
    bumpHistoryTick((n) => n + 1);

    const restoredRecipe: DevelopRecipe = normalizeDevelopRecipe(structuredClone(snap.recipe));
    const restoredFrame = structuredClone(snap.frame);
    setPhotos((prev) =>
      prev.map((p) =>
        p.id === activePhoto.id ? { ...p, recipe: restoredRecipe, frame: restoredFrame } : p
      )
    );
  };

  // Import multiple standard or Camera RAW photos via single-pass disk-cached decoder
  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorBanner('');
    const files = Array.from(fileList);
    const added: PhotoAsset[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setBusyMessage(`正在解析并缓存图像 (${i + 1}/${files.length}): ${f.name}`);
        const decoded = await apiDecodePhotoCached(f, appSettings.previewMaxEdge);
        const imgEl = await loadImageElement(decoded.imageDataUrl);

        const curProfileId = activePhoto?.recipe.profileId ?? NO_LUT_PROFILE_ID;
        const hasBuiltin =
          !isNoLutProfile(curProfileId) && BUILTIN_FILM_PROFILES.some((b) => b.id === curProfileId);
        const prof = hasBuiltin ? getProfileById(curProfileId) : null;
        let recipe: DevelopRecipe = {
          ...createDefaultRecipe(),
          outputGamut: activePhoto?.recipe.outputGamut ?? appSettings.defaultOutputGamut,
          profileId: curProfileId,
          ...(prof ? prof.defaultOptics : {}),
        };
        if (autoNormalizeOnImport) {
          recipe = applyAutoPhotometryToRecipe(recipe, decoded.analysis);
        }

        // Strict per-photo EXIF auto-recognition pre-fill!
        const frame = buildFrameFromPhotoExif(decoded.meta, activePhoto?.frame, curProfileId);
        const id = `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        historyMapRef.current[id] = { past: [], future: [] };

        added.push({
          id,
          file: f,
          importId: decoded.importId,
          cacheKey: decoded.cacheKey,
          imageUrl: decoded.imageDataUrl,
          imageElement: imgEl,
          spatialMaskVersion: 0,
          meta: decoded.meta,
          analysis: decoded.analysis,
          recipe,
          frame,
          snapshots: [],
        });

        // Stream 16-bit Linear Display-P3 texture directly from single-pass cache block (zero second LibRaw decode)
        apiFetchCachedFloat16P3(decoded.cacheKey)
          .then((f16) => {
            setPhotos((prev) =>
              prev.map((item) => (item.id === id ? { ...item, linearP3Float16: f16 } : item))
            );
          })
          .catch(() => {});
      }

      if (added.length > 0) {
        recordClientLog('INFO', 'photo_import', `成功导入 ${added.length} 张图像并写入本地缓存`, {
          files: added.map((a) => a.meta.filename),
        });
        if (workspaceFolderPath) {
          setWorkspaceFolderPath('');
          setWorkspaceFolderName('');
        }
        setPhotos((prev) => [
          ...prev.filter((p) => !p.id.startsWith('sample-') && !p.filePath),
          ...added,
        ]);
        setActivePhotoId(added[0].id);
        setZoomMode('fit');
        setPan({ x: 0, y: 0 });
        uploadedTextureKeyRef.current = '';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入图像失败';
      recordClientLog('ERROR', 'photo_import_failed', msg);
      setErrorBanner(msg);
    } finally {
      setBusyMessage('');
    }
  };

  // Returns an error message to keep the folder dialog open on failure; closes it on success
  const handleOpenFolderSelected = async (selectedPath: string): Promise<string | void> => {
    if (folderModalMode === 'pick-cache-dir') {
      try {
        const bundle = await apiUpdateSettings({ cacheDir: selectedPath });
        setAppSettings(bundle.settings);
        setCacheStats(bundle.cacheStats);
        setFolderModalMode('off');
        showToast('缓存目录已更新');
      } catch (err) {
        return err instanceof Error ? err.message : '更新缓存目录失败';
      }
      return;
    }

    setErrorBanner('');
    try {
      setBusyMessage('正在读取文件夹...');
      await openFolderWorkspaceInternal(selectedPath, appSettings);
      setFolderModalMode('off');
      showToast('已打开文件夹');
    } catch (err) {
      return err instanceof Error ? err.message : '打开文件夹失败';
    } finally {
      setBusyMessage('');
    }
  };

  const handleCloseWorkspaceOrClear = async () => {
    setErrorBanner('');
    try {
      await apiClearPersistedSession();
      setSessionSavedAt('');
      await loadDefaultBotanicalSample(appSettings.defaultOutputGamut);
      showToast(workspaceFolderPath ? '已退出文件夹工作区' : '已重置胶片条');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '重置工作台失败');
    }
  };

  const handleSavePreferences = async (
    patch: Partial<Omit<AppSettings, 'defaultCacheDir' | 'appDataDir' | 'recentFolders'>>
  ) => {
    const bundle = await apiUpdateSettings(patch);
    setAppSettings(bundle.settings);
    setCacheStats(bundle.cacheStats);
    if (patch.autoNormalizeOnImport !== undefined) {
      setAutoNormalizeOnImport(bundle.settings.autoNormalizeOnImport);
    }
    if (patch.canvasBackdrop !== undefined) {
      setSurround(backdropToSurround(bundle.settings.canvasBackdrop));
    }
  };

  const handleOpenPreferences = (tab: PreferencesTabId = 'storage') => {
    setPrefsInitialTab(tab);
    setPrefsOpen(true);
    apiFetchCacheStats()
      .then((st) => setCacheStats(st))
      .catch(() => {});
  };

  const handleCompleteOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'done');
    } catch {
      // ignore
    }
    setAppSettings((prev) => ({ ...prev, onboardingCompleted: true }));
    void apiUpdateSettings({ onboardingCompleted: true }).catch(() => {});
  }, []);

  const handleLoadTestPlate = async (kind: 'botanical' | 'chart') => {
    setErrorBanner('');
    try {
      setBusyMessage('正在加载标准色卡...');
      const sample = await apiLoadSample(kind);
      const imgEl = await loadImageElement(sample.imageDataUrl);
      const curProfileId = activePhoto?.recipe.profileId ?? NO_LUT_PROFILE_ID;
      const hasBuiltin =
        !isNoLutProfile(curProfileId) && BUILTIN_FILM_PROFILES.some((b) => b.id === curProfileId);
      const prof = hasBuiltin ? getProfileById(curProfileId) : null;
      let recipe: DevelopRecipe = {
        ...createDefaultRecipe(),
        profileId: curProfileId,
        ...(prof ? prof.defaultOptics : {}),
      };
      if (autoNormalizeOnImport) {
        recipe = applyAutoPhotometryToRecipe(recipe, sample.analysis);
      }
      const frame = buildFrameFromPhotoExif(sample.meta, activePhoto?.frame, curProfileId);
      const id = `sample-${kind}-${Date.now()}`;
      historyMapRef.current[id] = { past: [], future: [] };

      const asset: PhotoAsset = {
        id,
        sampleKind: kind,
        imageUrl: sample.imageDataUrl,
        imageElement: imgEl,
        spatialMaskVersion: 0,
        meta: sample.meta,
        analysis: sample.analysis,
        recipe,
        frame,
        snapshots: [],
      };
      setPhotos((prev) => [...prev, asset]);
      setActivePhotoId(id);
      setZoomMode('fit');
      setPan({ x: 0, y: 0 });
      uploadedTextureKeyRef.current = '';

      apiLoadSampleFloat16P3(kind)
        .then((f16) => {
          setPhotos((prev) =>
            prev.map((item) => (item.id === id ? { ...item, linearP3Float16: f16 } : item))
          );
        })
        .catch(() => {});
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '加载标板失败');
    } finally {
      setBusyMessage('');
    }
  };

  const handleReferenceMatch = async (file: File | undefined) => {
    if (!file || !activePhoto) return;
    setErrorBanner('');
    try {
      setBusyMessage(`正在提取参考图色彩: ${file.name}`);
      const res = await apiMatchReference(
        file,
        activePhoto.file,
        0.85,
        activePhoto.filePath ?? '',
        activePhoto.importId ?? ''
      );
      const lutId = `ref-lut-${Date.now()}`;
      const lutFloat = new Float32Array(res.lutData);
      const cleanName = file.name.replace(/\.[^.]+$/, '');

      const entry: CustomLutItem = {
        id: lutId,
        name: `样片克隆 · ${cleanName}`,
        subtitle: 'OKLab 最优传输 33³ LUT',
        folder: '样片吸色',
        sourceSize: res.lutSize,
        size: res.lutSize,
        createdAt: new Date().toISOString().slice(0, 10),
        data: lutFloat,
      };
      setCustomLuts((prev) => ({
        ...prev,
        [lutId]: entry,
      }));
      void upsertCustomLutsInVault([entry]);
      setBrandTab('custom');
      updateActiveRecipe((prev) => ({
        ...prev,
        profileId: lutId,
        profileStrength: 100,
        spectral: { ...(prev.spectral ?? createDefaultSpectralConfig()), enabled: false },
      }));
      showToast(`已提取样片色彩：${cleanName}`);
      recordClientLog('INFO', 'reference_match', `成功从参考样片 ${file.name} 提取 33³ OKLab 最优传输 LUT`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '参考样片吸色失败';
      recordClientLog('ERROR', 'reference_match_failed', msg, { filename: file.name });
      setErrorBanner(msg);
    } finally {
      setBusyMessage('');
    }
  };

  const handleImportCubeFiles = async (fileList: FileList | File[] | null | undefined) => {
    if (!fileList) return;
    const allFiles = Array.from(fileList).filter((f) => /\.cube$/i.test(f.name));
    if (allFiles.length === 0) {
      setErrorBanner('所选文件或文件夹中未找到 .cube 3D LUT 文件');
      return;
    }
    setErrorBanner('');
    setBusyMessage(
      allFiles.length > 1 ? `正在批量解析与归一化 ${allFiles.length} 款外部 .cube 3D LUT...` : ''
    );
    try {
      const imported: CustomLutItem[] = [];
      const failedNames: string[] = [];
      const today = new Date().toISOString().slice(0, 10);

      for (let idx = 0; idx < allFiles.length; idx++) {
        const file = allFiles[idx];
        try {
          const text = await file.text();
          const parsed = parseCubeLutFile(text);
          const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
          const relParts = relPath.split(/[\\/]/).filter(Boolean);
          const folderLabel =
            relParts.length >= 2 ? relParts[relParts.length - 2] : '外部 .cube';
          const cleanTitle = file.name.replace(/\.cube$/i, '').trim() || parsed.title;
          const targetSize = 33;
          const normalizedData =
            parsed.size === targetSize
              ? parsed.data
              : resampleLut3D(parsed.data, parsed.size, targetSize);
          const lutId = `cube-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
          imported.push({
            id: lutId,
            name: cleanTitle,
            subtitle:
              parsed.size === targetSize
                ? `${folderLabel} · ${parsed.size}³ .cube`
                : `${folderLabel} · ${parsed.size}³→33³ .cube`,
            folder: folderLabel,
            pinned: false,
            sourceSize: parsed.size,
            size: targetSize,
            createdAt: today,
            data: normalizedData,
          });
        } catch {
          failedNames.push(file.name);
        }
      }

      if (imported.length === 0) {
        throw new Error(`解析 .cube 文件失败（共 ${failedNames.length} 个文件格式无效）`);
      }

      setCustomLuts((prev) => {
        const next = { ...prev };
        for (const item of imported) {
          next[item.id] = item;
        }
        return next;
      });
      await upsertCustomLutsInVault(imported);
      setBrandTab('custom');

      if (imported.length === 1) {
        const first = imported[0];
        updateActiveRecipe((prev) => ({
          ...prev,
          profileId: first.id,
          profileStrength: 100,
          spectral: { ...(prev.spectral ?? createDefaultSpectralConfig()), enabled: false },
        }));
        showToast(`已载入 LUT：${first.name}`);
      } else {
        showToast(
          failedNames.length > 0
            ? `已批量导入 ${imported.length} 款 LUT（跳过 ${failedNames.length} 个无效文件）`
            : `已批量导入 ${imported.length} 款 .cube LUT 至自建库`
        );
      }
      recordClientLog(
        'INFO',
        'cube_batch_import',
        `成功导入 ${imported.length} 款外部 .cube LUT`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '.cube 文件解析失败';
      recordClientLog('ERROR', 'cube_import_failed', msg);
      setErrorBanner(msg);
    } finally {
      setBusyMessage('');
    }
  };

  const handleImportWatermarkFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        updateActiveFrame((f) => ({
          ...f,
          watermarkEnabled: true,
          watermarkUrl: dataUrl,
        }));
        showToast('已载入透明签名水印');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateTextWatermark = () => {
    const clean =
      signatureGenText.trim() ||
      activePhoto?.frame.photographer?.trim() ||
      'Photography';
    const dataUrl = synthesizeCalligraphicSignatureDataUrl(clean, signatureGenStyle);
    if (!dataUrl) return;
    updateActiveFrame((f) => ({
      ...f,
      watermarkEnabled: true,
      watermarkUrl: dataUrl,
      watermarkTone: signatureGenStyle === 'seal' ? 'original' : f.watermarkTone || 'auto-contrast',
    }));
    showToast(`已生成透明签名水印：${clean}`);
  };

  const handleImportStampFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateActiveFrame((f) => ({
          ...f,
          enabled: true,
          customStampUrl: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const deliverExportBlob = useCallback(
    async (
      blob: Blob,
      suggestedFilename: string,
      kind: DesktopSaveKind,
      webToastLabel?: string
    ): Promise<{ saved: boolean; cancelled: boolean; filePath: string }> => {
      if (desktopInfo?.allowNativeDialogs) {
        const initDir = workspaceFolderPath || appSettings.lastExportDir || desktopInfo.lastExportDir || '';
        const res = await apiDesktopSaveFile(blob, suggestedFilename, kind, initDir);
        if (res.cancelled || !res.saved) {
          return { saved: false, cancelled: true, filePath: '' };
        }
        if (res.directory) {
          setAppSettings((prev) => ({ ...prev, lastExportDir: res.directory }));
        }
        showToast(`已保存 ${res.filename || suggestedFilename}`, res.filePath);
        return { saved: true, cancelled: false, filePath: res.filePath };
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggestedFilename;
      a.click();
      URL.revokeObjectURL(url);
      if (webToastLabel) {
        showToast(webToastLabel);
      }
      return { saved: true, cancelled: false, filePath: '' };
    },
    [desktopInfo, workspaceFolderPath, appSettings.lastExportDir, showToast]
  );

  const handleRevealPathInOs = useCallback(
    async (targetPath: string) => {
      if (!targetPath) return;
      try {
        await apiDesktopRevealPath(targetPath);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : '无法在文件管理器中定位');
      }
    },
    []
  );

  const handleExportCube = async () => {
    if (!activePhoto) return;
    const spec = activePhoto.recipe.spectral;
    const baseLut = resolveLutForRecipe(activePhoto.recipe);
    const title = spec?.enabled
      ? `LutFilms_Spectral_${spec.filmStock}_${spec.printMedium}`
      : isNoLutProfile(activePhoto.recipe.profileId)
      ? 'LutFilms_Custom_Grade'
      : `LutFilms_${activePhoto.recipe.profileId}`;
    const cubeStr = exportRecipeAsCubeLut(activePhoto.recipe, baseLut.data, baseLut.size, title);
    const blob = new Blob([cubeStr], { type: 'text/plain;charset=utf-8' });
    const outRes = await deliverExportBlob(blob, `${title}.cube`, 'cube', `已导出 ${title}.cube`);
    if (outRes.saved) {
      recordClientLog('INFO', 'cube_export', `已导出 33³ 色彩查找表 ${title}.cube`);
    }
  };

  const handleBakeSpectralToCustom = () => {
    if (!activePhoto) return;
    const spec = activePhoto.recipe.spectral ?? createDefaultSpectralConfig();
    const solved = resolveLutForRecipe({
      ...activePhoto.recipe,
      spectral: { ...spec, enabled: true },
    });
    const filmMeta = spectralCatalog.films.find((f) => f.id === spec.filmStock);
    const medMeta = spectralCatalog.printMedia.find((m) => m.id === spec.printMedium);
    const lutId = `spectral-baked-${Date.now()}`;
    const displayName = `${filmMeta?.name ?? spec.filmStock} · ${medMeta?.name.split(' ')[0] ?? spec.printMedium}`;
    const subLabel = `81λ 光谱冲印 (${spec.process.toUpperCase()} / Y${spec.filterYellow >= 0 ? '+' : ''}${spec.filterYellow} M${spec.filterMagenta >= 0 ? '+' : ''}${spec.filterMagenta} C${spec.filterCyan >= 0 ? '+' : ''}${spec.filterCyan})`;

    const bakedEntry: CustomLutItem = {
      id: lutId,
      name: displayName,
      subtitle: subLabel,
      folder: '81λ 光谱固化',
      sourceSize: solved.size,
      size: solved.size,
      createdAt: new Date().toISOString().slice(0, 10),
      data: new Float32Array(solved.data),
    };
    setCustomLuts((prev) => ({
      ...prev,
      [lutId]: bakedEntry,
    }));
    void upsertCustomLutsInVault([bakedEntry]);
    setBrandTab('custom');
    updateActiveRecipe((prev) => ({
      ...prev,
      profileId: lutId,
      profileStrength: 100,
      spectral: {
        ...(prev.spectral ?? createDefaultSpectralConfig()),
        enabled: false,
      },
    }));
    showToast(`已存入自建库：${displayName}`);
    recordClientLog('INFO', 'spectral_bake', `固化光谱 33³ LUT 至自建库: ${displayName}`);
  };

  const handleMatchFormatFrame = () => {
    if (!activePhoto) return;
    const fmt = activePhoto.recipe.spectral?.filmFormat ?? '135';
    const targetStyle =
      fmt === '6x6'
        ? 'hasselblad-v'
        : fmt === '135' || fmt === 'half135'
        ? 'film-35mm'
        : 'darkroom-carrier';
    updateActiveFrame((f) => ({
      ...f,
      enabled: true,
      styleId: targetStyle,
    }));
    showToast(`已匹配 ${fmt.toUpperCase()} 画框`);
  };

  const handleSaveUserPreset = () => {
    if (!activePhoto) return;
    const name = newPresetName.trim() || `自建配方 ${savedPresets.length + 1}`;
    const custom = customLuts[activePhoto.recipe.profileId];
    const entry: SavedUserPreset = {
      id: `preset-${Date.now()}`,
      name,
      createdAt: new Date().toISOString().slice(0, 10),
      recipe: structuredClone(activePhoto.recipe),
      customLut: custom ? { size: custom.size, data: Array.from(custom.data) } : undefined,
    };
    setSavedPresets((prev) => [entry, ...prev]);
    setNewPresetName('');
  };

  const handleApplySavedPreset = (preset: SavedUserPreset) => {
    if (preset.customLut && !customLuts[preset.recipe.profileId]) {
      setCustomLuts((prev) => ({
        ...prev,
        [preset.recipe.profileId]: {
          id: preset.recipe.profileId,
          name: preset.name,
          subtitle: '已保存自定义 3D LUT',
          size: preset.customLut!.size,
          data: new Float32Array(preset.customLut!.data),
        },
      }));
    }
    updateActiveRecipe(() => normalizeDevelopRecipe(structuredClone(preset.recipe)));
  };

  const handleSelectColorBand = (band: DetectedColorBand, forceAdditive = false) => {
    if (!activePhoto) return;
    const isAdd = forceAdditive || multiSelectColor;

    updateActiveRecipe((prev) => {
      let base = prev;
      const isUntouched =
        Math.abs(prev.exposure) < 0.01 &&
        Math.abs(prev.highlights) < 0.5 &&
        Math.abs(prev.shadows) < 0.5;
      if (isUntouched) {
        base = applyAutoPhotometryToRecipe(prev, activePhoto.analysis);
      }

      const exists = base.selective.targets.some((t) => t.id === band.id);
      let nextTargets = base.selective.targets;
      if (isAdd) {
        nextTargets = exists
          ? base.selective.targets.filter((t) => t.id !== band.id)
          : [
              ...base.selective.targets.slice(0, 5),
              { id: band.id, label: band.label, hue: band.optimalHue, range: band.hueRange },
            ];
      } else {
        nextTargets = [{ id: band.id, label: band.label, hue: band.optimalHue, range: band.hueRange }];
      }

      return {
        ...base,
        selective: {
          ...base.selective,
          enabled: nextTargets.length > 0,
          targets: nextTargets,
          bwRedWeight: band.bwWeights[0],
          bwGreenWeight: band.bwWeights[1],
          bwBlueWeight: band.bwWeights[2],
          bwContrast: band.bwContrast,
        },
      };
    });
  };

  const getActivePhotoSourceDims = useCallback(
    (photo: PhotoAsset | null): { srcW: number; srcH: number } => {
      if (!photo) return { srcW: 1, srcH: 1 };
      if (photo.linearP3Float16) {
        return { srcW: photo.linearP3Float16.width, srcH: photo.linearP3Float16.height };
      }
      return {
        srcW: Math.max(1, photo.imageElement.naturalWidth || photo.meta.originalWidth || 1),
        srcH: Math.max(1, photo.imageElement.naturalHeight || photo.meta.originalHeight || 1),
      };
    },
    []
  );

  const updateActiveGeometry = useCallback(
    (updater: (prev: CropGeometryConfig) => CropGeometryConfig) => {
      updateActiveRecipe((r) => {
        const cur = r.geometry ?? createDefaultGeometryConfig();
        return { ...r, geometry: updater(cur) };
      });
    },
    [updateActiveRecipe]
  );

  const handleToggleCropMode = useCallback(() => {
    setCropModeOpen((prev) => {
      const next = !prev;
      if (next) {
        setSpotHealActive(false);
        setEyedropperMode('off');
        setMaskBrushTool('off');
        setDbTool('off');
        setLocalMaskBrushMode('off');
        setLocalMaskPickMode('off');
        setTestStripMode('off');
        setZoomMode('fit');
        setPan({ x: 0, y: 0 });
      } else {
        setCropRulerActive(false);
      }
      return next;
    });
  }, []);

  const spotRadiusNorm = useMemo(
    () => 0.004 + ((spotBrushSize - 5) / 95) * 0.088,
    [spotBrushSize]
  );

  const sampleSourcePixelNormalized = useCallback(
    (photo: PhotoAsset, u: number, v: number): [number, number, number] => {
      if (photo.linearP3Float16) {
        const w = photo.linearP3Float16.width;
        const h = photo.linearP3Float16.height;
        const ix = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
        const iy = Math.max(0, Math.min(h - 1, Math.round(v * (h - 1))));
        const off = (iy * w + ix) * 4;
        return [
          float16ToFloat32(photo.linearP3Float16.data[off]),
          float16ToFloat32(photo.linearP3Float16.data[off + 1]),
          float16ToFloat32(photo.linearP3Float16.data[off + 2]),
        ];
      }
      const img = photo.imageElement;
      const w = Math.max(1, img.naturalWidth);
      const h = Math.max(1, img.naturalHeight);
      const ix = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
      const iy = Math.max(0, Math.min(h - 1, Math.round(v * (h - 1))));
      const cv = document.createElement('canvas');
      cv.width = 1;
      cv.height = 1;
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(img, ix, iy, 1, 1, 0, 0, 1, 1);
      const px = ctx.getImageData(0, 0, 1, 1).data;
      return [px[0] / 255, px[1] / 255, px[2] / 255];
    },
    []
  );

  const handleRotate90 = (delta: 1 | -1) => {
    if (!activePhoto) return;
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    updateActiveGeometry((prev) => {
      const nextRot = (((prev.rotate90 + delta) % 4 + 4) % 4) as 0 | 1 | 2 | 3;
      const nextUp = getUprightDimensions(srcW, srcH, nextRot);

      if (prev.aspectPreset !== 'free') {
        const targetAsp = resolveCropTargetAspect(
          prev.aspectPreset,
          nextUp.aspect,
          prev.aspectPortrait
        );
        if (targetAsp) {
          return {
            ...prev,
            rotate90: nextRot,
            ...computeAspectLockedCropRect(nextUp.aspect, targetAsp),
          };
        }
      }

      // Rotate free sub-crop box along with the image
      const isFull =
        prev.cropX <= 0.0005 && prev.cropY <= 0.0005 && prev.cropW >= 0.9995 && prev.cropH >= 0.9995;
      if (isFull) {
        return { ...prev, rotate90: nextRot };
      }
      const nx = delta === 1 ? 1 - (prev.cropY + prev.cropH) : prev.cropY;
      const ny = delta === 1 ? prev.cropX : 1 - (prev.cropX + prev.cropW);
      return {
        ...prev,
        rotate90: nextRot,
        cropX: Math.max(0, Math.min(0.95, nx)),
        cropY: Math.max(0, Math.min(0.95, ny)),
        cropW: prev.cropH,
        cropH: prev.cropW,
      };
    });
  };

  const handleSelectCropPreset = (preset: CropAspectPresetId) => {
    if (!activePhoto) return;
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    if (preset === 'free') {
      updateActiveGeometry((prev) => ({ ...prev, aspectPreset: 'free' }));
      if (!cropModeOpen) {
        handleToggleCropMode();
      }
      return;
    }

    updateActiveGeometry((prev) => {
      const up = getUprightDimensions(srcW, srcH, prev.rotate90);
      // Clicking the already-active non-square preset flips Landscape <-> Portrait orientation
      let nextPortrait = prev.aspectPortrait;
      if (prev.aspectPreset === preset && preset !== '1:1') {
        nextPortrait = !prev.aspectPortrait;
      } else if (preset !== '4:5' && preset !== '65:24' && preset !== '2.39:1' && preset !== 'original') {
        nextPortrait = up.aspect < 1;
      } else {
        nextPortrait = false;
      }

      const targetAsp = resolveCropTargetAspect(preset, up.aspect, nextPortrait);
      if (!targetAsp) {
        return { ...prev, aspectPreset: preset, aspectPortrait: nextPortrait };
      }
      const center: [number, number] = [
        prev.cropX + prev.cropW * 0.5,
        prev.cropY + prev.cropH * 0.5,
      ];
      return {
        ...prev,
        aspectPreset: preset,
        aspectPortrait: nextPortrait,
        ...computeAspectLockedCropRect(up.aspect, targetAsp, center),
      };
    });
  };

  const handleFlipCropOrientation = () => {
    if (!activePhoto) return;
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    updateActiveGeometry((prev) => {
      if (prev.aspectPreset === 'free' || prev.aspectPreset === '1:1') return prev;
      const nextPortrait = !prev.aspectPortrait;
      const up = getUprightDimensions(srcW, srcH, prev.rotate90);
      const targetAsp = resolveCropTargetAspect(prev.aspectPreset, up.aspect, nextPortrait);
      if (!targetAsp) return { ...prev, aspectPortrait: nextPortrait };
      const center: [number, number] = [
        prev.cropX + prev.cropW * 0.5,
        prev.cropY + prev.cropH * 0.5,
      ];
      return {
        ...prev,
        aspectPortrait: nextPortrait,
        ...computeAspectLockedCropRect(up.aspect, targetAsp, center),
      };
    });
  };

  const handleStraightenSliderChange = (deg: number) => {
    setIsAdjustingStraighten(true);
    if (straightenIdleTimerRef.current !== null) {
      window.clearTimeout(straightenIdleTimerRef.current);
    }
    straightenIdleTimerRef.current = window.setTimeout(() => {
      setIsAdjustingStraighten(false);
      straightenIdleTimerRef.current = null;
    }, 450);
    updateActiveGeometry((prev) => ({ ...prev, straighten: deg }));
  };

  // Paint stroke onto active photo's spatial mask canvas (stored in upright frame so crops stay registered)
  const paintSpatialMaskAt = (nx: number, ny: number, mode: 'erase' | 'keep') => {
    if (!activePhoto) return;
    const g = activePhoto.recipe.geometry ?? createDefaultGeometryConfig();
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    const up = getUprightDimensions(srcW, srcH, g.rotate90);
    let maskCv = activePhoto.spatialMaskCanvas;
    if (!maskCv) {
      maskCv = createMaskCanvas(640, Math.max(360, Math.round(640 / Math.max(0.2, up.aspect))));
    }
    const ctx = maskCv.getContext('2d')!;
    const upX = g.cropX + nx * g.cropW;
    const upY = g.cropY + ny * g.cropH;
    const cx = upX * maskCv.width;
    const cy = upY * maskCv.height;
    const rad = (brushSize / 100) * Math.min(maskCv.width, maskCv.height) * 0.22;
    const innerR = rad * (1 - (brushSoftness / 100) * 0.88);

    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, Math.max(innerR + 1, rad));
    const col = mode === 'erase' ? '0,0,0' : '255,255,255';
    grad.addColorStop(0, `rgba(${col}, 1)`);
    grad.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    setPhotos((prev) =>
      prev.map((p) =>
        p.id === activePhoto.id
          ? {
              ...p,
              spatialMaskCanvas: maskCv,
              spatialMaskVersion: p.spatialMaskVersion + 1,
              recipe:
                p.recipe.selective.spatialMode === 'paint'
                  ? p.recipe
                  : { ...p.recipe, selective: { ...p.recipe.selective, spatialMode: 'paint' } },
            }
          : p
      )
    );
  };

  // Paint soft scene-linear Dodge (+EV) or Burn (-EV) stroke onto active photo's dodgeBurnCanvas
  const paintDodgeBurnAt = (nx: number, ny: number, mode: 'dodge' | 'burn') => {
    if (!activePhoto) return;
    const g = activePhoto.recipe.geometry ?? createDefaultGeometryConfig();
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    const up = getUprightDimensions(srcW, srcH, g.rotate90);
    let dbCv = activePhoto.dodgeBurnCanvas;
    if (!dbCv) {
      dbCv = createDodgeBurnCanvas(640, Math.max(360, Math.round(640 / Math.max(0.2, up.aspect))));
    }
    const ctx = dbCv.getContext('2d')!;
    const upX = g.cropX + nx * g.cropW;
    const upY = g.cropY + ny * g.cropH;
    const cx = upX * dbCv.width;
    const cy = upY * dbCv.height;
    const rad = (dbBrushSize / 100) * Math.min(dbCv.width, dbCv.height) * 0.24;
    const innerR = rad * 0.14;
    const alpha = (dbBrushStrength / 100) * 0.14;

    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, Math.max(innerR + 1, rad));
    const col = mode === 'dodge' ? '255,255,255' : '0,0,0';
    grad.addColorStop(0, `rgba(${col}, ${alpha.toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(${col}, ${(alpha * 0.48).toFixed(4)})`);
    grad.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhoto.id) return p;
        const prevDb = p.recipe.dodgeBurn ?? createDefaultDodgeBurnConfig();
        return {
          ...p,
          dodgeBurnCanvas: dbCv,
          dodgeBurnVersion: (p.dodgeBurnVersion ?? 0) + 1,
          recipe: {
            ...p.recipe,
            dodgeBurn: {
              ...prevDb,
              enabled: true,
              brushEnabled: true,
            },
          },
        };
      })
    );
  };

  // Multi-Layer Local Adjustment Mask CRUD & Dual-Ring Feather Brush Painting
  const handleAddLocalMask = (type: LocalMaskType) => {
    if (!activePhoto) return;
    const curList = activePhoto.recipe.localMasks ?? [];
    if (curList.length >= MAX_LOCAL_MASK_LAYERS) {
      showToast(`最多可叠加 ${MAX_LOCAL_MASK_LAYERS} 层局部蒙版`);
      return;
    }
    const dominantHue = activePhoto.analysis.colorBands[0]?.optimalHue ?? 215;
    const nextLayer = createLocalMaskLayer(type, curList.length + 1, dominantHue);
    updateActiveRecipe((r) => ({
      ...r,
      localMasks: [...(r.localMasks ?? []), nextLayer],
    }));
    setActiveLocalMaskId(nextLayer.id);
    setEyedropperMode('off');
    setMaskBrushTool('off');
    setDbTool('off');
    setLocalMaskPickMode(type === 'color-range' ? 'color' : 'off');
    setLocalMaskBrushMode(type === 'brush' ? 'add' : 'off');
  };

  const updateLocalMaskById = useCallback(
    (maskId: string, updater: (prev: LocalMaskLayer) => LocalMaskLayer) => {
      updateActiveRecipe((r) => ({
        ...r,
        localMasks: (r.localMasks ?? []).map((m) => (m.id === maskId ? updater(m) : m)),
      }));
    },
    [updateActiveRecipe]
  );

  const updateActiveLocalMask = useCallback(
    (updater: (prev: LocalMaskLayer) => LocalMaskLayer) => {
      if (!activeLocalMask) return;
      updateLocalMaskById(activeLocalMask.id, updater);
    },
    [activeLocalMask, updateLocalMaskById]
  );

  const handleDeleteLocalMask = (maskId: string) => {
    if (!activePhoto) return;
    if (activeLocalMask?.id === maskId) {
      setLocalMaskBrushMode('off');
      setLocalMaskPickMode('off');
    }
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhoto.id) return p;
        recordGestureHistory(p.id, { recipe: p.recipe, frame: p.frame });
        const nextMasks = (p.recipe.localMasks ?? []).filter((m) => m.id !== maskId);
        let nextCvs = p.localMaskCanvases;
        if (nextCvs && nextCvs[maskId]) {
          nextCvs = { ...nextCvs };
          delete nextCvs[maskId];
        }
        return {
          ...p,
          localMaskCanvases: nextCvs,
          localMaskVersion: (p.localMaskVersion ?? 0) + 1,
          recipe: { ...p.recipe, localMasks: nextMasks },
        };
      })
    );
  };

  const handleClearLocalMaskBrush = (maskId: string) => {
    if (!activePhoto) return;
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhoto.id) return p;
        const nextCvs = p.localMaskCanvases ? { ...p.localMaskCanvases } : undefined;
        if (nextCvs) delete nextCvs[maskId];
        return {
          ...p,
          localMaskCanvases: nextCvs,
          localMaskVersion: (p.localMaskVersion ?? 0) + 1,
          recipe: {
            ...p.recipe,
            localMasks: (p.recipe.localMasks ?? []).map((m) =>
              m.id === maskId ? { ...m, hasBrushData: false } : m
            ),
          },
        };
      })
    );
    showToast('已清空该层画笔轨迹');
  };

  const paintLocalMaskBrushAt = (nx: number, ny: number, mode: 'add' | 'erase') => {
    if (!activePhoto || !activeLocalMask) return;
    const g = activePhoto.recipe.geometry ?? createDefaultGeometryConfig();
    const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
    const up = getUprightDimensions(srcW, srcH, g.rotate90);
    const maskId = activeLocalMask.id;

    let layerCv = activePhoto.localMaskCanvases?.[maskId];
    if (!layerCv) {
      // Pure brush layer starts at black (0.0); parametric/range refinement starts at white (1.0)
      const initFill = activeLocalMask.type === 'brush' ? '#000000' : '#FFFFFF';
      layerCv = createLocalBrushCanvas(
        640,
        Math.max(360, Math.round(640 / Math.max(0.2, up.aspect))),
        initFill
      );
    }

    const ctx = layerCv.getContext('2d')!;
    const upX = g.cropX + nx * g.cropW;
    const upY = g.cropY + ny * g.cropH;
    const cx = upX * layerCv.width;
    const cy = upY * layerCv.height;

    const cropMinPixels = Math.min(g.cropW * layerCv.width, g.cropH * layerCv.height);
    const outerR = Math.max(2, (localBrushSize / 100) * 0.24 * cropMinPixels);
    const innerR = outerR * Math.max(0.06, 1 - (localBrushFeather / 100) * 0.90);
    const alpha = Math.max(0.04, Math.min(1, (localBrushFlow / 100) * 0.42));

    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, Math.max(innerR + 0.8, outerR));
    const col = mode === 'add' ? '255,255,255' : '0,0,0';
    grad.addColorStop(0, `rgba(${col}, ${alpha.toFixed(4)})`);
    grad.addColorStop(0.6, `rgba(${col}, ${(alpha * 0.45).toFixed(4)})`);
    grad.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhoto.id) return p;
        return {
          ...p,
          localMaskCanvases: {
            ...(p.localMaskCanvases ?? {}),
            [maskId]: layerCv!,
          },
          localMaskVersion: (p.localMaskVersion ?? 0) + 1,
          recipe: {
            ...p.recipe,
            localMasks: (p.recipe.localMasks ?? []).map((m) =>
              m.id === maskId ? { ...m, enabled: true, hasBrushData: true } : m
            ),
          },
        };
      })
    );
  };

  const applyTestStripSelection = (stripIdx: number) => {
    if (!activePhoto || testStripMode === 'off') return;
    const stripNum = stripIdx + 3; // 1..5
    if (testStripMode === 'exposure') {
      const deltaEv = Math.round(stripIdx * testStripEvStep * 100) / 100;
      updateActiveRecipe((r) => ({
        ...r,
        exposure: Math.max(-3, Math.min(3, Math.round((r.exposure + deltaEv) * 100) / 100)),
      }));
      setTestStripMode('off');
      showToast(
        `已采纳第 ${stripNum} 格曝光试条（${deltaEv >= 0 ? '+' : ''}${deltaEv.toFixed(2)} EV）`
      );
    } else if (testStripMode === 'ymc-yellow') {
      const deltaCc = Math.round(stripIdx * testStripCcStep);
      updateActiveRecipe((r) => {
        if (r.spectral?.enabled) {
          return {
            ...r,
            spectral: {
              ...r.spectral,
              filterYellow: Math.max(-50, Math.min(50, Math.round(r.spectral.filterYellow + deltaCc))),
            },
          };
        }
        return {
          ...r,
          temperature: Math.max(-100, Math.min(100, Math.round(r.temperature - deltaCc * 1.1))),
        };
      });
      setTestStripMode('off');
      showToast(`已采纳第 ${stripNum} 格黄蓝滤光试条（${deltaCc >= 0 ? '+' : ''}${deltaCc}Y CC）`);
    } else if (testStripMode === 'ymc-magenta') {
      const deltaCc = Math.round(stripIdx * testStripCcStep);
      updateActiveRecipe((r) => {
        if (r.spectral?.enabled) {
          return {
            ...r,
            spectral: {
              ...r.spectral,
              filterMagenta: Math.max(-50, Math.min(50, Math.round(r.spectral.filterMagenta + deltaCc))),
            },
          };
        }
        return {
          ...r,
          tint: Math.max(-100, Math.min(100, Math.round(r.tint - deltaCc * 1.1))),
        };
      });
      setTestStripMode('off');
      showToast(`已采纳第 ${stripNum} 格品绿滤光试条（${deltaCc >= 0 ? '+' : ''}${deltaCc}M CC）`);
    } else if (testStripMode === 'contrast') {
      const deltaCon = Math.round(stripIdx * testStripConStep);
      updateActiveRecipe((r) => ({
        ...r,
        contrast: Math.max(-100, Math.min(100, Math.round(r.contrast + deltaCon))),
      }));
      setTestStripMode('off');
      showToast(`已采纳第 ${stripNum} 格相纸反差试条（对比度 ${deltaCon >= 0 ? '+' : ''}${deltaCon}）`);
    }
  };

  // ==================== VIEWPORT WHEEL ZOOM-TO-CURSOR & PAN ====================
  const activeScale = zoomMode === 'fit' ? fitScale : zoomScale;

  const applyZoomDelta = (
    nextScaleRaw: number,
    anchorClientX?: number,
    anchorClientY?: number,
    spring = true
  ) => {
    setIsSpringZoom(spring);
    const vp = viewportRef.current;
    const nextScale = Math.max(0.08, Math.min(8.0, nextScaleRaw));
    if (!vp || anchorClientX === undefined || anchorClientY === undefined) {
      setZoomMode('custom');
      setZoomScale(nextScale);
      return;
    }
    const rect = vp.getBoundingClientRect();
    const mx = anchorClientX - (rect.left + rect.width / 2);
    const my = anchorClientY - (rect.top + rect.height / 2);
    const curS = Math.max(0.02, activeScale);

    const nextPanX = mx - ((mx - pan.x) / curS) * nextScale;
    const nextPanY = my - ((my - pan.y) / curS) * nextScale;

    setZoomMode('custom');
    setZoomScale(nextScale);
    setPan({ x: nextPanX, y: nextPanY });
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    applyZoomDelta(activeScale * factor, e.clientX, e.clientY, false);
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (
      cropModeOpen ||
      spotHealActive ||
      eyedropperMode !== 'off' ||
      maskBrushTool !== 'off' ||
      dbTool !== 'off' ||
      localMaskBrushMode !== 'off' ||
      localMaskPickMode !== 'off' ||
      testStripMode !== 'off'
    ) {
      return;
    }
    if (zoomMode === 'fit') {
      applyZoomDelta(1.0, e.clientX, e.clientY, true);
    } else {
      setIsSpringZoom(true);
      setZoomMode('fit');
      setPan({ x: 0, y: 0 });
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (!canvas || !activePhoto) return;

    // Middle-click OR Spacebar+Drag -> always Pan
    if (e.button === 1 || spacePressed) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setIsPanning(true);
      panStartRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
      return;
    }

    if (e.button !== 0 || cropModeOpen) return;

    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    // 0. Spot Healing Brush (Q): Allow Split-Line drag if clicking right on divider, otherwise auto-heal blemish
    if (spotHealActive) {
      if (splitCompare && testStripMode === 'off') {
        const targetCoord = splitAxis === 'vertical' ? ny : nx;
        if (Math.abs(targetCoord - splitPos) < 0.038) {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          isDraggingSplitRef.current = true;
          setSplitPos(Math.max(0.02, Math.min(0.98, targetCoord)));
          return;
        }
      }

      const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
      const geom = activePhoto.recipe.geometry ?? createDefaultGeometryConfig();
      const [su, sv] = mapOutUvToSourceUvTS(nx, ny, srcW, srcH, geom, false);
      const clampedU = Math.max(0.003, Math.min(0.997, su));
      const clampedV = Math.max(0.003, Math.min(0.997, sv));
      const existing = activePhoto.recipe.spotHeals ?? [];

      if (e.altKey && selectedSpotId && existing.some((s) => s.id === selectedSpotId)) {
        updateActiveRecipe((r) => ({
          ...r,
          spotHeals: (r.spotHeals ?? []).map((s) =>
            s.id === selectedSpotId ? { ...s, sx: clampedU, sy: clampedV } : s
          ),
        }));
        showToast('已手动指定修复取样源');
        return;
      }

      if (existing.length >= MAX_SPOT_HEAL_PATCHES) {
        showToast(`单张底片最多支持 ${MAX_SPOT_HEAL_PATCHES} 处污点修复`);
        return;
      }

      const [autoSx, autoSy] = findOptimalHealSourceUv(
        clampedU,
        clampedV,
        spotRadiusNorm,
        existing,
        (u, v) => sampleSourcePixelNormalized(activePhoto, u, v),
        srcW,
        srcH
      );

      const nextPatch = createSpotHealPatch({
        tx: clampedU,
        ty: clampedV,
        sx: autoSx,
        sy: autoSy,
        radius: spotRadiusNorm,
        feather: spotBrushFeather,
        mode: spotHealMode,
      });

      updateActiveRecipe((r) => ({
        ...r,
        spotHeals: [...(r.spotHeals ?? []), nextPatch],
      }));
      setSelectedSpotId(nextPatch.id);
      setShowSpotAnchors(true);
      return;
    }

    // 1. Eyedropper color pick (maps post-crop/rotate canvas coordinate back to source image pixel)
    if (eyedropperMode !== 'off' || (localMaskPickMode !== 'off' && activeLocalMask)) {
      const srcImg = activePhoto.imageElement;
      const g = activePhoto.recipe.geometry ?? createDefaultGeometryConfig();
      let uUvX = g.cropX + nx * g.cropW;
      let uUvY = g.cropY + ny * g.cropH;
      if (g.flipH) uUvX = 1 - uUvX;
      if (g.flipV) uUvY = 1 - uUvY;
      let sUvX = uUvX;
      let sUvY = uUvY;
      if (g.rotate90 === 1) {
        sUvX = uUvY;
        sUvY = 1 - uUvX;
      } else if (g.rotate90 === 2) {
        sUvX = 1 - uUvX;
        sUvY = 1 - uUvY;
      } else if (g.rotate90 === 3) {
        sUvX = 1 - uUvY;
        sUvY = uUvX;
      }
      const sx = Math.min(srcImg.naturalWidth - 1, Math.max(0, Math.round(sUvX * srcImg.naturalWidth)));
      const sy = Math.min(srcImg.naturalHeight - 1, Math.max(0, Math.round(sUvY * srcImg.naturalHeight)));
      const pickCanvas = document.createElement('canvas');
      pickCanvas.width = 1;
      pickCanvas.height = 1;
      const pCtx = pickCanvas.getContext('2d')!;
      pCtx.drawImage(srcImg, sx, sy, 1, 1, 0, 0, 1, 1);
      const px = pCtx.getImageData(0, 0, 1, 1).data;

      if (localMaskPickMode !== 'off' && activeLocalMask) {
        const wb = buildBradfordWhiteBalanceGains(
          activePhoto.recipe.temperature,
          activePhoto.recipe.tint
        );
        const evGain = Math.pow(2, activePhoto.recipe.exposure);
        const lr = srgbToLinear(px[0] / 255) * wb[0] * evGain;
        const lg = srgbToLinear(px[1] / 255) * wb[1] * evGain;
        const lb = srgbToLinear(px[2] / 255) * wb[2] * evGain;
        const [L, a, b] = linearSrgbToOklab(Math.max(0, lr), Math.max(0, lg), Math.max(0, lb));
        const C = Math.hypot(a, b);
        const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

        if (localMaskPickMode === 'luma') {
          const clampedL = Math.max(0, Math.min(1, L));
          const nextMin = Math.max(0, Math.round((clampedL - 0.16) * 100) / 100);
          const nextMax = Math.min(1, Math.round((clampedL + 0.16) * 100) / 100);
          updateActiveLocalMask((m) => ({
            ...m,
            enabled: true,
            lumaMin: nextMin,
            lumaMax: Math.max(nextMin + 0.04, nextMax),
          }));
          showToast(`已拾取明度范围 ${Math.round(nextMin * 100)}%–${Math.round(nextMax * 100)}%`);
        } else {
          const pickedHue = Math.round(h * 10) / 10;
          const gate = Math.max(0.01, Math.min(0.12, Math.round(C * 0.45 * 1000) / 1000));
          updateActiveLocalMask((m) => ({
            ...m,
            enabled: true,
            colorHue: pickedHue,
            colorMinChroma: gate,
          }));
          showToast(`已拾取色相 ${Math.round(pickedHue)}°`);
        }
        setLocalMaskPickMode('off');
        return;
      }

      const oklch = srgbPixelToOklch(px[0], px[1], px[2]);

      const pickedTarget = {
        id: `pick-${Date.now()}`,
        label: `取色 ${Math.round(oklch.h)}°`,
        hue: Math.round(oklch.h * 10) / 10,
        range: 30,
      };

      updateActiveRecipe((prev) => ({
        ...prev,
        selective: {
          ...prev.selective,
          enabled: true,
          minChroma: Math.min(prev.selective.minChroma, Math.max(0.016, oklch.C * 0.45)),
          targets:
            eyedropperMode === 'add'
              ? [...prev.selective.targets.slice(0, 5), pickedTarget]
              : [pickedTarget],
          bwRedWeight: activePhoto.analysis.monochromeOptimal.bwWeights[0],
          bwGreenWeight: activePhoto.analysis.monochromeOptimal.bwWeights[1],
          bwBlueWeight: activePhoto.analysis.monochromeOptimal.bwWeights[2],
          bwContrast: activePhoto.analysis.monochromeOptimal.bwContrast,
        },
      }));
      setEyedropperMode('off');
      return;
    }

    // 1B. Multi-Layer Local Mask Dual-Ring Feather Brush Stroke
    if ((localMaskBrushMode === 'add' || localMaskBrushMode === 'erase') && activeLocalMask) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      isPaintingLocalMaskRef.current = true;
      paintLocalMaskBrushAt(nx, ny, localMaskBrushMode);
      return;
    }

    // 2. Selective Radial spotlight center pick
    if (maskBrushTool === 'radial-pick') {
      updateActiveRecipe((r) => ({
        ...r,
        selective: {
          ...r.selective,
          enabled: true,
          spatialMode: 'radial',
          radialCenter: [nx, ny],
        },
      }));
      setMaskBrushTool('off');
      return;
    }

    // 3. Spatial Mask Brush stroke
    if (maskBrushTool === 'erase' || maskBrushTool === 'keep') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      isPaintingMaskRef.current = true;
      paintSpatialMaskAt(nx, ny, maskBrushTool);
      return;
    }

    // 3B. 16F Scene-Linear Dodge & Burn Radial Center Pick or Brush Stroke
    if (dbTool === 'radial-pick') {
      updateActiveRecipe((r) => ({
        ...r,
        dodgeBurn: {
          ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
          enabled: true,
          radialEnabled: true,
          radialCenter: [nx, ny],
        },
      }));
      setDbTool('off');
      showToast('已设置径向中心');
      return;
    }

    if (dbTool === 'dodge' || dbTool === 'burn') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      isPaintingDbRef.current = true;
      paintDodgeBurnAt(nx, ny, dbTool);
      return;
    }

    // 4. Split Wipe drag (supports BOTH horizontal left/right AND vertical top/bottom inside all 23 frames!)
    if (splitCompare && testStripMode === 'off') {
      const pr = framedPhotoRectRef.current;
      const localNx = (nx - pr.x) / Math.max(0.05, pr.w);
      const localNy = (ny - pr.y) / Math.max(0.05, pr.h);
      const insidePhoto =
        localNx >= -0.04 && localNx <= 1.04 && localNy >= -0.04 && localNy <= 1.04;
      const targetCoord = splitAxis === 'vertical' ? localNy : localNx;
      const nearSplitLine = Math.abs(targetCoord - splitPos) < 0.08;
      if (insidePhoto && (zoomMode === 'fit' || nearSplitLine)) {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        isDraggingSplitRef.current = true;
        setSplitPos(Math.max(0.02, Math.min(0.98, targetCoord)));
        return;
      }
    }

    // 4B. Darkroom 5-Band Enlarger Test Strip Click-to-Adopt (works framed or unframed!)
    if (testStripMode !== 'off' && zoomMode === 'fit') {
      const pr = framedPhotoRectRef.current;
      const localNx = (nx - pr.x) / Math.max(0.05, pr.w);
      const localNy = (ny - pr.y) / Math.max(0.05, pr.h);
      if (localNx >= 0 && localNx <= 1 && localNy >= 0 && localNy <= 1) {
        const sCoord = testStripDiagonal
          ? Math.max(0, Math.min(0.9999, (localNx - 0.5) * 0.90 + (localNy - 0.5) * 0.20 + 0.5))
          : Math.max(0, Math.min(0.9999, localNx));
        const stripIdx = Math.floor(sCoord * 5) - 2;
        applyTestStripSelection(stripIdx);
        return;
      }
    }

    // 5. Press-and-hold on image to preview untouched Original (plus smooth drag-to-pan when zoomed in!)
    if (zoomMode === 'fit') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      isCanvasHoldingOrigRef.current = true;
      setHoldOriginal(true);
      return;
    }

    if (zoomMode === 'custom') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      hasPannedSinceDownRef.current = false;
      panStartRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
      if (canvasHoldTimerRef.current !== null) {
        window.clearTimeout(canvasHoldTimerRef.current);
      }
      // Stationary press-and-hold while zoomed in shows 1:1 Original; dragging > 4px pans without flash
      canvasHoldTimerRef.current = window.setTimeout(() => {
        canvasHoldTimerRef.current = null;
        if (!hasPannedSinceDownRef.current) {
          isCanvasHoldingOrigRef.current = true;
          setHoldOriginal(true);
        }
      }, 110);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (
      canvas &&
      (spotHealActive ||
        localMaskBrushMode === 'add' ||
        localMaskBrushMode === 'erase' ||
        dbTool === 'dodge' ||
        dbTool === 'burn' ||
        maskBrushTool === 'erase' ||
        maskBrushTool === 'keep')
    ) {
      const rect = canvas.getBoundingClientRect();
      const hx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const hy = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      setBrushPointer({ x: hx, y: hy, visible: true });
    }

    if (isPanning) {
      setIsSpringZoom(false);
      const dx = e.clientX - panStartRef.current.cx;
      const dy = e.clientY - panStartRef.current.cy;
      setPan({ x: panStartRef.current.px + dx, y: panStartRef.current.py + dy });
      return;
    }

    if (!canvas || e.buttons !== 1) return;

    // Transition zoomed-in pointer gesture from stationary hold-original into smooth drag-pan when moved > 4px
    if (
      zoomMode === 'custom' &&
      !spacePressed &&
      !spotHealActive &&
      eyedropperMode === 'off' &&
      maskBrushTool === 'off' &&
      dbTool === 'off' &&
      localMaskBrushMode === 'off' &&
      localMaskPickMode === 'off' &&
      !isDraggingSplitRef.current
    ) {
      const dx = e.clientX - panStartRef.current.cx;
      const dy = e.clientY - panStartRef.current.cy;
      if (Math.hypot(dx, dy) > 4) {
        hasPannedSinceDownRef.current = true;
        if (canvasHoldTimerRef.current !== null) {
          window.clearTimeout(canvasHoldTimerRef.current);
          canvasHoldTimerRef.current = null;
        }
        if (isCanvasHoldingOrigRef.current) {
          isCanvasHoldingOrigRef.current = false;
          setHoldOriginal(false);
        }
        setIsSpringZoom(false);
        setIsPanning(true);
        setPan({ x: panStartRef.current.px + dx, y: panStartRef.current.py + dy });
        return;
      }
    }

    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (
      isPaintingLocalMaskRef.current &&
      (localMaskBrushMode === 'add' || localMaskBrushMode === 'erase')
    ) {
      paintLocalMaskBrushAt(nx, ny, localMaskBrushMode);
      return;
    }

    if (isPaintingMaskRef.current && (maskBrushTool === 'erase' || maskBrushTool === 'keep')) {
      paintSpatialMaskAt(nx, ny, maskBrushTool);
      return;
    }

    if (isPaintingDbRef.current && (dbTool === 'dodge' || dbTool === 'burn')) {
      paintDodgeBurnAt(nx, ny, dbTool);
      return;
    }

    if (isDraggingSplitRef.current && splitCompare && eyedropperMode === 'off') {
      const pr = framedPhotoRectRef.current;
      const localCoord =
        splitAxis === 'vertical'
          ? (ny - pr.y) / Math.max(0.05, pr.h)
          : (nx - pr.x) / Math.max(0.05, pr.w);
      setSplitPos(Math.max(0.02, Math.min(0.98, localCoord)));
    }
  };

  const handleCanvasPointerUp = () => {
    if (canvasHoldTimerRef.current !== null) {
      window.clearTimeout(canvasHoldTimerRef.current);
      canvasHoldTimerRef.current = null;
    }
    if (isCanvasHoldingOrigRef.current) {
      isCanvasHoldingOrigRef.current = false;
      setHoldOriginal(false);
    }
    hasPannedSinceDownRef.current = false;
    setIsPanning(false);
    isPaintingMaskRef.current = false;
    isPaintingDbRef.current = false;
    isPaintingLocalMaskRef.current = false;
    isDraggingSplitRef.current = false;
  };

  // Open Selective Recipe Synchronization Modal (Ctrl+Shift+S) or execute modular batch sync
  const handleOpenSelectiveSyncModal = useCallback(() => {
    if (!activePhoto || photos.length <= 1) return;
    setSelectiveSyncOpen(true);
  }, [activePhoto, photos.length]);

  const handleExecuteSelectiveSync = useCallback(
    (scope: SyncTargetScope, mods: SelectiveSyncModules) => {
      if (!activePhoto || photos.length <= 1) return;
      const srcRec = activePhoto.recipe;
      const srcFrame = activePhoto.frame;

      const candidates =
        scope === 'filtered'
          ? targetBatchPhotos
          : scope === 'picked'
          ? photos.filter((p) => p.picked)
          : scope === 'rated3'
          ? photos.filter((p) => (p.rating ?? 0) >= 3)
          : photos;

      const targetIds = new Set(candidates.filter((p) => p.id !== activePhoto.id).map((p) => p.id));
      if (targetIds.size === 0) {
        setSelectiveSyncOpen(false);
        return;
      }

      setPhotos((prev) =>
        prev.map((p) => {
          if (!targetIds.has(p.id)) return p;

          // Record pre-sync state in target photo's undo history so Ctrl+Z cleanly reverts synced frame!
          const stack = historyMapRef.current[p.id] ?? { past: [], future: [] };
          stack.past = [
            ...stack.past,
            { recipe: structuredClone(p.recipe), frame: structuredClone(p.frame) },
          ].slice(-40);
          stack.future = [];
          historyMapRef.current[p.id] = stack;

          let nextRec: DevelopRecipe = structuredClone(p.recipe);

          if (mods.lutProfile) {
            nextRec.profileId = srcRec.profileId;
            nextRec.profileStrength = srcRec.profileStrength;
            nextRec.outputGamut = srcRec.outputGamut;
          }
          if (mods.spectral) {
            nextRec.spectral = structuredClone(srcRec.spectral);
          }
          if (mods.whiteBalance) {
            nextRec.temperature = srcRec.temperature;
            nextRec.tint = srcRec.tint;
          }
          if (mods.basicTone) {
            nextRec.exposure = srcRec.exposure;
            nextRec.contrast = srcRec.contrast;
            nextRec.highlights = srcRec.highlights;
            nextRec.shadows = srcRec.shadows;
            nextRec.whites = srcRec.whites;
            nextRec.blacks = srcRec.blacks;
            if (mods.preserveAutoExposure && !p.isLazyStub) {
              nextRec = applyAutoPhotometryToRecipe(nextRec, p.analysis);
            }
          }
          if (mods.curves) {
            nextRec.toe = srcRec.toe;
            nextRec.slope = srcRec.slope;
            nextRec.shoulder = srcRec.shoulder;
            nextRec.matteFade = srcRec.matteFade;
            nextRec.curves = structuredClone(srcRec.curves);
          }
          if (mods.detailAndDenoise) {
            nextRec.clarity = srcRec.clarity;
            nextRec.dehaze = srcRec.dehaze;
            nextRec.sharpenAmount = srcRec.sharpenAmount;
            nextRec.sharpenRadius = srcRec.sharpenRadius;
            nextRec.sharpenMasking = srcRec.sharpenMasking;
            nextRec.lumaDenoise = srcRec.lumaDenoise;
            nextRec.chromaDenoise = srcRec.chromaDenoise;
            nextRec.vibrance = srcRec.vibrance;
            nextRec.saturation = srcRec.saturation;
            nextRec.skinProtection = srcRec.skinProtection;
          }
          if (mods.colorGrading) {
            nextRec.calRedHue = srcRec.calRedHue;
            nextRec.calRedSat = srcRec.calRedSat;
            nextRec.calGreenHue = srcRec.calGreenHue;
            nextRec.calGreenSat = srcRec.calGreenSat;
            nextRec.calBlueHue = srcRec.calBlueHue;
            nextRec.calBlueSat = srcRec.calBlueSat;
            nextRec.mixer = structuredClone(srcRec.mixer);
            nextRec.shadowsWheel = structuredClone(srcRec.shadowsWheel);
            nextRec.midtonesWheel = structuredClone(srcRec.midtonesWheel);
            nextRec.highlightsWheel = structuredClone(srcRec.highlightsWheel);
            nextRec.gradingBalance = srcRec.gradingBalance;
          }
          if (mods.emulsionAndOptics) {
            nextRec.grainMode = srcRec.grainMode;
            nextRec.grainAmount = srcRec.grainAmount;
            nextRec.grainSize = srcRec.grainSize;
            nextRec.grainRoughness = srcRec.grainRoughness;
            nextRec.grainColorAmount = srcRec.grainColorAmount;
            nextRec.halationAmount = srcRec.halationAmount;
            nextRec.halationThreshold = srcRec.halationThreshold;
            nextRec.halationRadius = srcRec.halationRadius;
            nextRec.bloomAmount = srcRec.bloomAmount;
            nextRec.bloomThreshold = srcRec.bloomThreshold;
            nextRec.bloomRadius = srcRec.bloomRadius;
            nextRec.vignetteAmount = srcRec.vignetteAmount;
            nextRec.vignetteMidpoint = srcRec.vignetteMidpoint;
            nextRec.swirlBokeh = srcRec.swirlBokeh;
            nextRec.catsEyeVignette = srcRec.catsEyeVignette;
            nextRec.chromaticAberration = srcRec.chromaticAberration;
            nextRec.anamorphicStreak = srcRec.anamorphicStreak;
            nextRec.anamorphicTint = srcRec.anamorphicTint;
            nextRec.lightLeakAmount = srcRec.lightLeakAmount;
            nextRec.lightLeakStyle = srcRec.lightLeakStyle;
            nextRec.lightLeakSeed = srcRec.lightLeakSeed;
            nextRec.firstFrameBurn = srcRec.firstFrameBurn;
            nextRec.filmDustAmount = srcRec.filmDustAmount;
          }
          if (mods.selectiveColor) {
            nextRec.selective = structuredClone(srcRec.selective);
          }
          if (mods.localMasksAndDb) {
            nextRec.dodgeBurn = structuredClone(srcRec.dodgeBurn);
            nextRec.localMasks = structuredClone(srcRec.localMasks);
          }
          if (mods.cropAndGeometry) {
            nextRec.geometry = structuredClone(srcRec.geometry);
            nextRec.tiltShiftAmount = srcRec.tiltShiftAmount;
            nextRec.tiltShiftY = srcRec.tiltShiftY;
            nextRec.tiltShiftWidth = srcRec.tiltShiftWidth;
            nextRec.tiltShiftAngle = srcRec.tiltShiftAngle;
          }
          if (mods.spotHeals) {
            nextRec.spotHeals = structuredClone(srcRec.spotHeals ?? []);
          }

          let nextSpatialCanvas = p.spatialMaskCanvas;
          let nextSpatialVer = p.spatialMaskVersion;
          if (mods.selectiveColor && activePhoto.spatialMaskCanvas) {
            const c = document.createElement('canvas');
            c.width = activePhoto.spatialMaskCanvas.width;
            c.height = activePhoto.spatialMaskCanvas.height;
            c.getContext('2d')?.drawImage(activePhoto.spatialMaskCanvas, 0, 0);
            nextSpatialCanvas = c;
            nextSpatialVer = (p.spatialMaskVersion ?? 0) + 1;
          }

          let nextDbCanvas = p.dodgeBurnCanvas;
          let nextDbVer = p.dodgeBurnVersion;
          let nextLocalCanvases = p.localMaskCanvases;
          let nextLocalVer = p.localMaskVersion;
          if (mods.localMasksAndDb) {
            if (activePhoto.dodgeBurnCanvas) {
              const c = document.createElement('canvas');
              c.width = activePhoto.dodgeBurnCanvas.width;
              c.height = activePhoto.dodgeBurnCanvas.height;
              c.getContext('2d')?.drawImage(activePhoto.dodgeBurnCanvas, 0, 0);
              nextDbCanvas = c;
              nextDbVer = (p.dodgeBurnVersion ?? 0) + 1;
            }
            if (activePhoto.localMaskCanvases) {
              const clonedMap: Record<string, HTMLCanvasElement> = {};
              for (const [k, cv] of Object.entries(activePhoto.localMaskCanvases)) {
                const copy = document.createElement('canvas');
                copy.width = cv.width;
                copy.height = cv.height;
                copy.getContext('2d')?.drawImage(cv, 0, 0);
                clonedMap[k] = copy;
              }
              nextLocalCanvases = clonedMap;
              nextLocalVer = (p.localMaskVersion ?? 0) + 1;
            }
          }

          const nextFrame = mods.frameAndWatermark
            ? buildFrameFromPhotoExif(p.meta, srcFrame, nextRec.profileId)
            : p.frame;

          return {
            ...p,
            recipe: nextRec,
            frame: nextFrame,
            spatialMaskCanvas: nextSpatialCanvas,
            spatialMaskVersion: nextSpatialVer,
            dodgeBurnCanvas: nextDbCanvas,
            dodgeBurnVersion: nextDbVer,
            localMaskCanvases: nextLocalCanvases,
            localMaskVersion: nextLocalVer,
          };
        })
      );

      setSelectiveSyncOpen(false);
      showToast(`已选择性同步所选参数模块至 ${targetIds.size} 张底片`);
      recordClientLog('INFO', 'selective_sync', `已按模块同步至 ${targetIds.size} 张底片`, {
        scope,
      });
    },
    [activePhoto, photos, targetBatchPhotos, showToast]
  );

  const ensureRecipeLutForExport = async (
    rec: DevelopRecipe
  ): Promise<{ id: string; size: number; data: Float32Array }> => {
    if (rec.spectral?.enabled) {
      const key = buildSpectralKey(rec.spectral);
      if (spectralCacheRef.current[key]) {
        return spectralCacheRef.current[key];
      }
      const res = await apiSolveSpectralLut(rec.spectral);
      const entry = {
        id: `spectral:${key}`,
        size: res.lutSize,
        data: res.data,
      };
      putSpectralCache(key, entry);
      return entry;
    }
    return resolveLutForProfile(rec.profileId);
  };

  const describeRecipeEmulsion = (rec: DevelopRecipe): string => {
    if (rec.spectral?.enabled) {
      const f = spectralCatalog.films.find((x) => x.id === rec.spectral.filmStock);
      const m = spectralCatalog.printMedia.find((x) => x.id === rec.spectral.printMedium);
      return `${f?.name ?? rec.spectral.filmStock} · ${rec.spectral.process.toUpperCase()} · ${
        m?.name.split(' ')[0] ?? rec.spectral.printMedium
      }`;
    }
    if (customLuts[rec.profileId]) {
      return customLuts[rec.profileId].name;
    }
    if (isNoLutProfile(rec.profileId)) {
      return '无预设 · 纯手动显影 (No LUT)';
    }
    const prof = getProfileById(rec.profileId);
    return `${prof.name} (${prof.filmCode})`;
  };

  const renderSingleAssetCanvas = async (
    exportEngine: ChromaWebGLEngine,
    rawAsset: PhotoAsset,
    opts?: {
      maxEdge?: number;
      includeSplit?: boolean;
      includeTestStrip?: boolean;
      includeFrame?: boolean;
    }
  ): Promise<HTMLCanvasElement> => {
    let asset = rawAsset;
    if (asset.isLazyStub && asset.filePath) {
      const upgraded = await upgradeLazyPhotoAsset(
        asset,
        autoNormalizeOnImport,
        appSettings.previewMaxEdge
      );
      if (upgraded) asset = upgraded;
    }

    const maxGpu = Math.min(opts?.maxEdge ?? 6400, exportEngine.getMaxTextureSize());
    const useSplit = opts?.includeSplit ?? splitCompare;
    const useTestStrip = opts?.includeTestStrip ?? testStripMode !== 'off';
    const useFrame = opts?.includeFrame ?? true;

    const otherPhotos = targetBatchPhotos.filter((p) => p.id !== asset.id);
    const partnerAsset =
      photos.find((p) => p.id === asset.frame.partnerPhotoId && p.id !== asset.id) ??
      otherPhotos[0] ??
      null;

    let gradedPartnerCanvas: HTMLCanvasElement | null = null;
    const gradedPeerExportMap = new Map<string, HTMLCanvasElement>();
    const needsPartner =
      useFrame &&
      asset.frame.enabled &&
      otherPhotos.length > 0 &&
      (asset.frame.styleId === 'diptych-side' ||
        asset.frame.styleId === 'diptych-stack' ||
        asset.frame.styleId === 'triptych-cinema' ||
        asset.frame.styleId === 'contact-sheet');

    if (needsPartner) {
      const isGridMulti =
        asset.frame.styleId === 'triptych-cinema' || asset.frame.styleId === 'contact-sheet';
      const peersToGrade = isGridMulti
        ? otherPhotos.slice(0, 5)
        : partnerAsset
        ? [partnerAsset]
        : [];
      const peerCap = isGridMulti ? 1800 : maxGpu;

      for (const rawPeer of peersToGrade) {
        let peer = rawPeer;
        if (peer.isLazyStub && peer.filePath) {
          const up = await upgradeLazyPhotoAsset(
            peer,
            autoNormalizeOnImport,
            appSettings.previewMaxEdge
          );
          if (up) peer = up;
        }
        const piw = peer.imageElement.naturalWidth;
        const pih = peer.imageElement.naturalHeight;
        const ps = Math.min(1, peerCap / Math.max(piw, pih));
        const pw = Math.max(1, Math.round(piw * ps));
        const ph = Math.max(1, Math.round(pih * ps));
        const peerSpots = peer.recipe.spotHeals ?? [];
        if (
          peer.linearP3Float16 &&
          Math.max(peer.linearP3Float16.width, peer.linearP3Float16.height) <= peerCap
        ) {
          const pBuf =
            peerSpots.length > 0
              ? applySpotHealsToFloat16P3(
                  peer.linearP3Float16.data,
                  peer.linearP3Float16.width,
                  peer.linearP3Float16.height,
                  peerSpots
                )
              : peer.linearP3Float16.data;
          exportEngine.setImageFloat16P3(
            pBuf,
            peer.linearP3Float16.width,
            peer.linearP3Float16.height
          );
        } else {
          const peerSrc =
            peerSpots.length > 0
              ? applySpotHealsToCanvas2D(peer.imageElement, pw, ph, peerSpots)
              : peer.imageElement;
          exportEngine.setImage(peerSrc, pw, ph);
        }
        exportEngine.uploadSpatialMask(peer.spatialMaskCanvas);
        exportEngine.uploadDodgeBurnMask(peer.dodgeBurnCanvas);
        exportEngine.uploadLocalBrushMasks(
          peer.recipe.localMasks,
          peer.localMaskCanvases,
          buildLocalBrushVersionKey(peer)
        );
        const pLut = await ensureRecipeLutForExport(peer.recipe);
        exportEngine.uploadLut3D(pLut.id, pLut.size, pLut.data);
        exportEngine.render(peer.recipe, undefined, undefined, -1, false);
        const peerCv = document.createElement('canvas');
        peerCv.width = exportEngine.getCanvas().width;
        peerCv.height = exportEngine.getCanvas().height;
        peerCv.getContext('2d')!.drawImage(exportEngine.getCanvas(), 0, 0);
        gradedPeerExportMap.set(peer.id, peerCv);
      }
      if (partnerAsset && gradedPeerExportMap.has(partnerAsset.id)) {
        gradedPartnerCanvas = gradedPeerExportMap.get(partnerAsset.id)!;
      }
    }

    let renderW = asset.imageElement.naturalWidth;
    let renderH = asset.imageElement.naturalHeight;
    let uploadedHi16 = false;

    const exportSpots = asset.recipe.spotHeals ?? [];

    if (
      maxGpu >= 2600 &&
      (asset.file || asset.filePath || asset.importId)
    ) {
      try {
        if (asset.file) {
          const hi16 = await apiDecodeFloat16P3(asset.file, maxGpu);
          const hasSpots = exportSpots.length > 0;
          const buf = hasSpots
            ? applySpotHealsToFloat16P3(hi16.data, hi16.width, hi16.height, exportSpots)
            : hi16.data;
          exportEngine.setImageFloat16P3(buf, hi16.width, hi16.height, hasSpots ? hi16.data : null);
          renderW = hi16.width;
          renderH = hi16.height;
          uploadedHi16 = true;
        } else if (asset.filePath) {
          const hiDec = await apiLoadWorkspacePhoto(asset.filePath, maxGpu);
          const hi16 = await apiFetchCachedFloat16P3(hiDec.cacheKey);
          const hasSpots = exportSpots.length > 0;
          const buf = hasSpots
            ? applySpotHealsToFloat16P3(hi16.data, hi16.width, hi16.height, exportSpots)
            : hi16.data;
          exportEngine.setImageFloat16P3(buf, hi16.width, hi16.height, hasSpots ? hi16.data : null);
          renderW = hi16.width;
          renderH = hi16.height;
          uploadedHi16 = true;
        } else if (asset.importId) {
          const hiDec = await apiRestoreImportPhoto(asset.importId, asset.meta.filename, maxGpu);
          const hi16 = await apiFetchCachedFloat16P3(hiDec.cacheKey);
          const hasSpots = exportSpots.length > 0;
          const buf = hasSpots
            ? applySpotHealsToFloat16P3(hi16.data, hi16.width, hi16.height, exportSpots)
            : hi16.data;
          exportEngine.setImageFloat16P3(buf, hi16.width, hi16.height, hasSpots ? hi16.data : null);
          renderW = hi16.width;
          renderH = hi16.height;
          uploadedHi16 = true;
        }
      } catch {
        uploadedHi16 = false;
      }
    }

    if (!uploadedHi16) {
      if (asset.linearP3Float16 && Math.max(asset.linearP3Float16.width, asset.linearP3Float16.height) <= maxGpu) {
        const hasSpots = exportSpots.length > 0;
        const buf = hasSpots
          ? applySpotHealsToFloat16P3(
              asset.linearP3Float16.data,
              asset.linearP3Float16.width,
              asset.linearP3Float16.height,
              exportSpots
            )
          : asset.linearP3Float16.data;
        exportEngine.setImageFloat16P3(
          buf,
          asset.linearP3Float16.width,
          asset.linearP3Float16.height,
          hasSpots ? asset.linearP3Float16.data : null
        );
        renderW = asset.linearP3Float16.width;
        renderH = asset.linearP3Float16.height;
      } else {
        const s = Math.min(1, maxGpu / Math.max(renderW, renderH));
        renderW = Math.max(1, Math.round(renderW * s));
        renderH = Math.max(1, Math.round(renderH * s));
        if (exportSpots.length > 0) {
          const origCv = document.createElement('canvas');
          origCv.width = renderW;
          origCv.height = renderH;
          origCv.getContext('2d')!.drawImage(asset.imageElement, 0, 0, renderW, renderH);
          const healedCv = applySpotHealsToCanvas2D(asset.imageElement, renderW, renderH, exportSpots);
          exportEngine.setImage(healedCv, renderW, renderH, origCv);
        } else {
          exportEngine.setImage(asset.imageElement, renderW, renderH);
        }
      }
    }

    exportEngine.uploadSpatialMask(asset.spatialMaskCanvas);
    exportEngine.uploadDodgeBurnMask(asset.dodgeBurnCanvas);
    exportEngine.uploadLocalBrushMasks(
      asset.recipe.localMasks,
      asset.localMaskCanvases,
      buildLocalBrushVersionKey(asset)
    );
    const lut = await ensureRecipeLutForExport(asset.recipe);
    exportEngine.uploadLut3D(lut.id, lut.size, lut.data);
    const exportSplit = useSplit ? splitPos : -1;
    exportEngine.render(asset.recipe, undefined, undefined, exportSplit, false, splitAxis, {
      falseColor: false,
      testStripMode: useTestStrip ? testStripMode : 'off',
      testStripStep: effectiveTestStripStep,
      testStripDiagonal,
      bypassCrop: false,
    });

    let gradedHeroCanvas = exportEngine.getCanvas();
    if (useTestStrip && testStripMode !== 'off') {
      gradedHeroCanvas = drawTestStripOverlay(
        gradedHeroCanvas,
        testStripMode,
        effectiveTestStripStep,
        testStripDiagonal
      );
    }
    if (useSplit) {
      gradedHeroCanvas = drawSplitCompareOverlay(
        gradedHeroCanvas,
        splitPos,
        splitShowLabels,
        splitAxis
      );
    }

    if (!useFrame) {
      const copy = document.createElement('canvas');
      copy.width = gradedHeroCanvas.width;
      copy.height = gradedHeroCanvas.height;
      copy.getContext('2d')!.drawImage(gradedHeroCanvas, 0, 0);
      return copy;
    }

    let stampEl: HTMLImageElement | null = null;
    if (asset.frame.customStampUrl) {
      try {
        stampEl = await loadImageElement(asset.frame.customStampUrl);
      } catch {
        stampEl = null;
      }
    }
    let wmEl: HTMLImageElement | null = null;
    if (asset.frame.watermarkEnabled && asset.frame.watermarkUrl) {
      try {
        wmEl = await loadImageElement(asset.frame.watermarkUrl);
      } catch {
        wmEl = null;
      }
    }

    const finalCanvas = document.createElement('canvas');
    renderFramedOutput(gradedHeroCanvas, finalCanvas, asset.frame, asset.analysis.palette, {
      partnerSource: gradedPartnerCanvas ?? partnerAsset?.imageElement ?? null,
      contactSources: photos.map((p) => ({
        source:
          p.id === asset.id
            ? gradedHeroCanvas
            : gradedPeerExportMap.get(p.id) ?? p.imageElement,
        label: p.meta.filename,
        isHero: p.id === asset.id,
      })),
      customStampImg: stampEl,
      watermarkImg: wmEl,
    });
    return finalCanvas;
  };

  // Render full-resolution master PNG + pass through backend EXIF & ICC encoder
  const renderAssetMasterBlob = async (
    asset: PhotoAsset,
    ext: 'jpg' | 'png' | 'tiff'
  ): Promise<Blob> => {
    const exportEngine = new ChromaWebGLEngine();
    try {
      const finalCanvas = await renderSingleAssetCanvas(exportEngine, asset, {
        maxEdge: 6400,
        includeSplit: splitCompare,
        includeTestStrip: testStripMode !== 'off',
        includeFrame: true,
      });

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        finalCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('画布编码失败'))),
          'image/png'
        );
      });

      return await apiEncodeMasterWithMetadata(
        pngBlob,
        ext,
        asset.recipe.outputGamut,
        asset.meta,
        asset.frame,
        appSettings.jpegQuality
      );
    } finally {
      exportEngine.dispose();
    }
  };

  const handleExportCurrent = async (ext: 'jpg' | 'png' | 'tiff') => {
    if (!activePhoto) return;
    setErrorBanner('');
    try {
      const gamutLabel = activePhoto.recipe.outputGamut === 'display-p3' ? 'Display P3' : 'sRGB';
      setBusyMessage(`正在渲染宽色域母版并写入 EXIF 与 ${gamutLabel} ICC 配置文件...`);
      const blob = await renderAssetMasterBlob(activePhoto, ext);
      const baseName = activePhoto.meta.filename.replace(/\.[^.]+$/, '');
      const stripSuffix = testStripMode !== 'off' ? '_TestStrip' : '';
      const splitSuffix = splitCompare ? '_Split' : '';
      const userSuffix = appSettings.exportFileSuffix || '_LutFilms';
      const outFileName = `${baseName}${userSuffix}${stripSuffix}${splitSuffix}.${ext}`;
      setBusyMessage('');
      const outRes = await deliverExportBlob(blob, outFileName, ext, `已导出 ${outFileName}`);
      if (outRes.saved) {
        recordClientLog('INFO', 'export_master', `已导出母版文件 ${outFileName}`, {
          format: ext,
          gamut: activePhoto.recipe.outputGamut,
          splitCompare,
          testStripMode,
          sizeKB: Math.round(blob.size / 1024),
          savedPath: outRes.filePath || undefined,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导出失败';
      recordClientLog('ERROR', 'export_master_failed', msg, { format: ext });
      setErrorBanner(msg);
    } finally {
      setBusyMessage('');
    }
  };

  const buildPortablePackage = (nameOverride?: string): LutFilmsPortablePackage | null => {
    if (!activePhoto) return null;
    const rec = activePhoto.recipe;
    const custom = customLuts[rec.profileId];
    const autoName = newPresetName.trim() || describeRecipeEmulsion(rec);
    return {
      magic: 'LUTFILMS_RECIPE_V1',
      name: nameOverride || autoName,
      createdAt: new Date().toISOString().slice(0, 10),
      recipe: structuredClone(rec),
      frameStyle: {
        enabled: activePhoto.frame.enabled,
        styleId: activePhoto.frame.styleId,
        paperStock: activePhoto.frame.paperStock,
        aspectRatio: activePhoto.frame.aspectRatio,
        fontVoice: activePhoto.frame.fontVoice,
        borderScale: activePhoto.frame.borderScale,
        innerHairline: activePhoto.frame.innerHairline,
        showPalette: activePhoto.frame.showPalette,
        showDateStamp: activePhoto.frame.showDateStamp,
      },
      customLut: custom
        ? { name: custom.name, size: custom.size, data: Array.from(custom.data) }
        : undefined,
    };
  };

  const handleExportRecipeJson = () => {
    const pkg = buildPortablePackage();
    if (!pkg) return;
    const safeName = pkg.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 42) || 'LutFilms_Recipe';
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.lutfilms.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出 ${safeName}.lutfilms.json`);
    recordClientLog('INFO', 'recipe_json_export', `已导出潜影配方 ${safeName}.lutfilms.json`);
  };

  const handleExportRecipeCardPng = async () => {
    if (!activePhoto) return;
    const pkg = buildPortablePackage();
    if (!pkg) return;
    setErrorBanner('');
    const exportEngine = new ChromaWebGLEngine();
    try {
      setBusyMessage('正在生成配方分享卡...');
      const cleanPlate = await renderSingleAssetCanvas(exportEngine, activePhoto, {
        maxEdge: 1600,
        includeSplit: false,
        includeTestStrip: false,
        includeFrame: false,
      });
      const cardBlob = await renderLutFilmsRecipeCardBlob(
        cleanPlate,
        activePhoto.meta,
        activePhoto.analysis.palette,
        pkg,
        describeRecipeEmulsion(activePhoto.recipe)
      );
      const safeName = pkg.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 36) || 'LutFilms';
      setBusyMessage('');
      const outRes = await deliverExportBlob(
        cardBlob,
        `${safeName}_RecipeCard.png`,
        'recipe-card',
        '已导出配方分享卡 PNG'
      );
      if (outRes.saved) {
        recordClientLog('INFO', 'recipe_card_export', `已导出隐写配方分享卡 ${safeName}_RecipeCard.png`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '配方分享卡生成失败';
      setErrorBanner(msg);
    } finally {
      exportEngine.dispose();
      setBusyMessage('');
    }
  };

  const applyImportedPortablePackage = (pkg: LutFilmsPortablePackage) => {
    if (pkg.customLut && !customLuts[pkg.recipe.profileId]) {
      setCustomLuts((prev) => ({
        ...prev,
        [pkg.recipe.profileId]: {
          id: pkg.recipe.profileId,
          name: pkg.name,
          subtitle: '潜影配方卡附带 3D LUT',
          size: pkg.customLut!.size,
          data: new Float32Array(pkg.customLut!.data),
        },
      }));
    }
    const normRec = normalizeDevelopRecipe(structuredClone(pkg.recipe));
    updateActiveRecipe(() => normRec);
    if (pkg.frameStyle) {
      const fs = pkg.frameStyle;
      updateActiveFrame((f) => ({
        ...f,
        enabled: fs.enabled ?? f.enabled,
        styleId: fs.styleId ?? f.styleId,
        paperStock: fs.paperStock ?? f.paperStock,
        aspectRatio: fs.aspectRatio ?? f.aspectRatio,
        fontVoice: fs.fontVoice ?? f.fontVoice,
        borderScale: fs.borderScale ?? f.borderScale,
        innerHairline: fs.innerHairline ?? f.innerHairline,
        showPalette: fs.showPalette ?? f.showPalette,
        showDateStamp: fs.showDateStamp ?? f.showDateStamp,
      }));
    }
    showToast(`已载入配方：${pkg.name}`);
    recordClientLog('INFO', 'recipe_import', `成功载入潜影光学配方: ${pkg.name}`);
  };

  const handleImportRecipeFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorBanner('');
    try {
      const pkg = await parseLutFilmsRecipeFile(file);
      applyImportedPortablePackage(pkg);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '潜影配方解析失败');
    }
  };

  const applyImportedProjectResponse = useCallback(
    async (res: ProjectArchiveImportResponse) => {
      if (res.cancelled || !res.imported || !res.session) return;
      setBusyMessage(`正在载入工程 ${res.projectName || ''}...`);
      try {
        const ok = await hydratePersistedSession(res.mode, res.session, appSettings);
        if (ok) {
          showToast(
            res.folderMissing
              ? `已载入工程 ${res.projectName || ''}（原文件夹未找到，已恢复缓存项）`
              : `已打开工程：${res.projectName || 'LUTFILMS'}`
          );
          recordClientLog('INFO', 'project_import', `成功载入潜影工程 ${res.projectName || ''}`, {
            itemCount: res.itemCount,
            mode: res.mode,
          });
        } else {
          setErrorBanner('工程内的原片路径在当前电脑上不存在，请先打开对应照片文件夹后重试。');
        }
      } finally {
        setBusyMessage('');
      }
    },
    [hydratePersistedSession, appSettings, showToast]
  );

  const handleSaveProjectArchive = useCallback(async () => {
    if (!photos.length) return;
    setErrorBanner('');
    try {
      setBusyMessage('正在封装 .lutfilmsproj 潜影工程...');
      const payload = buildCurrentSessionPayload();
      const projTitle =
        workspaceFolderName ||
        activePhoto?.meta.filename.replace(/\.[^.]+$/, '') ||
        'LutFilms_Project';
      const safeBase = projTitle.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48) || 'LutFilms_Project';
      const blob = await apiExportProjectArchive(payload, projTitle);
      setBusyMessage('');
      const outRes = await deliverExportBlob(
        blob,
        `${safeBase}.lutfilmsproj`,
        'project',
        `已保存工程 ${safeBase}.lutfilmsproj`
      );
      if (outRes.saved) {
        recordClientLog('INFO', 'project_export', `已保存潜影工程 ${safeBase}.lutfilmsproj`, {
          count: photos.length,
          savedPath: outRes.filePath || undefined,
        });
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '保存工程文件失败');
    } finally {
      setBusyMessage('');
    }
  }, [photos.length, buildCurrentSessionPayload, workspaceFolderName, activePhoto, deliverExportBlob]);

  const handleImportProjectFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setErrorBanner('');
      try {
        const res = await apiImportProjectArchiveFile(file);
        await applyImportedProjectResponse(res);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : '导入 .lutfilmsproj 工程失败');
      }
    },
    [applyImportedProjectResponse]
  );

  const handleOpenProjectTrigger = useCallback(async () => {
    setErrorBanner('');
    if (desktopInfo?.allowNativeDialogs) {
      try {
        const initDir = workspaceFolderPath || appSettings.lastExportDir || '';
        const res = await apiDesktopOpenProjectDialog(initDir);
        await applyImportedProjectResponse(res);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : '打开工程文件失败');
      }
      return;
    }
    projectImportInputRef.current?.click();
  }, [desktopInfo, workspaceFolderPath, appSettings.lastExportDir, applyImportedProjectResponse]);

  consumeRuntimeDesktopLaunchRef.current = async () => {
    try {
      const bundle = await apiConsumeDesktopLaunchPaths();
      for (const item of bundle.items || []) {
        if (item.kind === 'project' && item.project) {
          await applyImportedProjectResponse(item.project);
        } else if (item.kind === 'folder' && item.path) {
          await handleOpenFolderSelected(item.path);
        } else if (item.kind === 'recipe-json' && item.text) {
          const f = new File([item.text], item.filename, { type: 'application/json' });
          await handleImportRecipeFile(f);
        } else if (item.kind === 'cube' && item.text) {
          const f = new File([item.text], item.filename, { type: 'text/plain' });
          await handleImportCubeFiles([f]);
        } else if (item.kind === 'photo' && item.decoded) {
          const [imgEl, f16] = await Promise.all([
            loadImageElement(item.decoded.imageDataUrl),
            apiFetchCachedFloat16P3(item.decoded.cacheKey),
          ]);
          const rec: DevelopRecipe = {
            ...createDefaultRecipe(),
            outputGamut: appSettings.defaultOutputGamut,
            profileId: NO_LUT_PROFILE_ID,
          };
          const assetId = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const asset: PhotoAsset = {
            id: assetId,
            filePath: item.path,
            cacheKey: item.decoded.cacheKey,
            imageUrl: item.decoded.imageDataUrl,
            imageElement: imgEl,
            linearP3Float16: f16,
            spatialMaskVersion: 0,
            meta: item.decoded.meta,
            analysis: item.decoded.analysis,
            recipe: autoNormalizeOnImport ? applyAutoPhotometryToRecipe(rec, item.decoded.analysis) : rec,
            frame: buildFrameFromPhotoExif(item.decoded.meta, undefined, NO_LUT_PROFILE_ID),
            snapshots: [],
          };
          historyMapRef.current[assetId] = { past: [], future: [] };
          setPhotos((prev) => [...prev, asset]);
          setActivePhotoId(assetId);
          showToast(`已载入照片：${item.filename}`);
        } else if (item.kind === 'error' && item.error) {
          setErrorBanner(item.error);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onSave = () => void handleSaveProjectArchive();
    const onOpen = () => void handleOpenProjectTrigger();
    window.addEventListener('lutfilms:save-project', onSave);
    window.addEventListener('lutfilms:open-project', onOpen);
    return () => {
      window.removeEventListener('lutfilms:save-project', onSave);
      window.removeEventListener('lutfilms:open-project', onOpen);
    };
  }, [handleSaveProjectArchive, handleOpenProjectTrigger]);

  const handleViewportDrop = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const droppedCubeFiles = Array.from(fileList).filter((f) => /\.cube$/i.test(f.name));
    if (droppedCubeFiles.length > 0 && droppedCubeFiles.length === fileList.length) {
      await handleImportCubeFiles(droppedCubeFiles);
      return;
    }
    if (fileList.length === 1) {
      const f = fileList[0];
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.lutfilmsproj') || lower.endsWith('.actinorproj')) {
        await handleImportProjectFile(f);
        return;
      }
      if (lower.endsWith('.json')) {
        await handleImportRecipeFile(f);
        return;
      }
      if (lower.endsWith('.png') || f.type === 'image/png') {
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const stegoPkg = extractRecipeFromPngBytes(bytes);
          if (stegoPkg) {
            applyImportedPortablePackage(stegoPkg);
            return;
          }
        } catch {
          // Normal PNG photo -> fall through to standard photo import
        }
      }
    }
    await handleImportFiles(fileList);
  };

  const handleExportZinePdf = async () => {
    if (!targetBatchPhotos.length) return;
    setErrorBanner('');
    const exportEngine = new ChromaWebGLEngine();
    try {
      const items: Array<{
        canvas: HTMLCanvasElement;
        meta: PhotoMetadata;
        emulsionLabel: string;
        caption?: string;
      }> = [];
      for (let i = 0; i < targetBatchPhotos.length; i++) {
        const p = targetBatchPhotos[i];
        setBusyMessage(`正在排版画册 (${i + 1}/${targetBatchPhotos.length}): ${p.meta.filename}`);
        const plateCv = await renderSingleAssetCanvas(exportEngine, p, {
          maxEdge: 2200,
          includeSplit: false,
          includeTestStrip: false,
          includeFrame: p.frame.enabled,
        });
        items.push({
          canvas: plateCv,
          meta: p.meta,
          emulsionLabel: describeRecipeEmulsion(p.recipe),
          caption: p.frame.captionText,
        });
      }
      const zineTitle =
        activePhoto?.frame.captionText?.trim() || workspaceFolderName || '光化学潜影与银盐摄影集';
      const authorName =
        activePhoto?.frame.photographer?.trim() || activePhoto?.meta.artist?.trim() || '';
      setBusyMessage('正在合成 PDF...');
      const pageBlobs = await renderZineMonographPageBlobs(items, zineTitle, authorName);
      const pdfBlob = await apiExportZinePdf(pageBlobs, zineTitle, authorName);
      const outName = `LutFilms_Monograph_${new Date().toISOString().slice(0, 10)}.pdf`;
      setBusyMessage('');
      const outRes = await deliverExportBlob(pdfBlob, outName, 'pdf', `已导出画册 ${outName}`);
      if (outRes.saved) {
        recordClientLog('INFO', 'zine_pdf_export', `成功导出 ${pageBlobs.length} 页摄影集 PDF (${targetBatchPhotos.length} 幅作品)`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '画册 PDF 导出失败';
      recordClientLog('ERROR', 'zine_pdf_failed', msg);
      setErrorBanner(msg);
    } finally {
      exportEngine.dispose();
      setBusyMessage('');
    }
  };

  const handleBatchExportZip = async () => {
    if (!targetBatchPhotos.length) return;
    setErrorBanner('');
    try {
      const zip = new JSZip();
      const userSuffix = appSettings.exportFileSuffix || '_LutFilms';
      for (let i = 0; i < targetBatchPhotos.length; i++) {
        const p = targetBatchPhotos[i];
        setBusyMessage(`正在批量冲印并封装 EXIF/ICC (${i + 1}/${targetBatchPhotos.length}): ${p.meta.filename}`);
        const blob = await renderAssetMasterBlob(p, 'jpg');
        const baseName = p.meta.filename.replace(/\.[^.]+$/, '');
        const splitSuffix = splitCompare ? '_Split' : '';
        zip.file(`${String(i + 1).padStart(2, '0')}_${baseName}${userSuffix}${splitSuffix}.jpg`, blob);
      }
      setBusyMessage('正在打包归档 ZIP...');
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const prefix = workspaceFolderName ? `LutFilms_${workspaceFolderName}` : 'LutFilms_Batch';
      const zipName = `${prefix}_${new Date().toISOString().slice(0, 10)}.zip`;
      setBusyMessage('');
      const outRes = await deliverExportBlob(
        zipBlob,
        zipName,
        'zip',
        `已批量导出 ${targetBatchPhotos.length} 张作品 ZIP`
      );
      if (outRes.saved) {
        recordClientLog('INFO', 'batch_export', `成功批量导出 ${targetBatchPhotos.length} 张母版 ZIP 归档`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '批量导出失败';
      recordClientLog('ERROR', 'batch_export_failed', msg);
      setErrorBanner(msg);
    } finally {
      setBusyMessage('');
    }
  };

  const filteredProfiles = useMemo(() => {
    if (brandTab === 'custom') return [];
    const q = profileQuery.trim().toLowerCase();
    return BUILTIN_FILM_PROFILES.filter((p) => {
      if (brandTab !== 'all' && p.brand !== brandTab) return false;
      if (sceneTag !== 'all' && !p.sceneTags.includes(sceneTag)) return false;
      if (q) {
        const hay = `${p.name} ${p.subtitle} ${p.filmCode} ${p.categoryLabel} ${p.description} ${p.sceneTags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [brandTab, sceneTag, profileQuery]);

  const recipe = activePhoto?.recipe;
  const frame = activePhoto?.frame;
  const curHistory = activePhoto ? historyMapRef.current[activePhoto.id] : undefined;
  const canUndo = Boolean(curHistory && curHistory.past.length > 0);
  const canRedo = Boolean(curHistory && curHistory.future.length > 0);

  const editFrameField = (field: keyof FrameConfig, val: string) => {
    updateActiveFrame((f) => ({
      ...f,
      [field]: val,
      manualOverrides: { ...f.manualOverrides, [field]: true },
    }));
  };

  const STUDIO_THEME_CYCLE: Array<{ id: StudioThemeId; short: string; name: string }> = [
    { id: 'titanium', short: '钛灰', name: '银盐钛灰 · 徕卡朱砂' },
    { id: 'linen', short: '亚麻', name: '美术馆亚麻 · 白昼展陈' },
    { id: 'safelight', short: '红灯', name: '透射灯箱 · 暗房红灯' },
    { id: 'obsidian', short: '曜石', name: '经典曜石 · 流金' },
  ];

  const applyStudioTheme = (nextTheme: StudioThemeId) => {
    const meta = STUDIO_THEME_CYCLE.find((t) => t.id === nextTheme) ?? STUDIO_THEME_CYCLE[0];
    setAppSettings((prev) => ({ ...prev, studioTheme: nextTheme }));
    void apiUpdateSettings({ studioTheme: nextTheme }).catch(() => {});
    showToast(`已切换材质主题：${meta.name}`);
  };

  const handleCycleStudioTheme = () => {
    const curIdx = STUDIO_THEME_CYCLE.findIndex((t) => t.id === activeStudioTheme);
    const next = STUDIO_THEME_CYCLE[(curIdx + 1) % STUDIO_THEME_CYCLE.length];
    applyStudioTheme(next.id);
  };

  const curThemeShort =
    THEME_SHORT_I18N[activeStudioTheme]?.[activeUiLang === 'en' ? 1 : 0] ?? '钛灰';

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const list: CommandPaletteItem[] = [
      {
        id: 'act-auto-tone',
        category: '暗房指令',
        title: '自动最佳影调',
        subtitle: 'OKLab 百分位测光与白平衡自动归一',
        keywords: 'auto exposure tone 自动 测光 影调',
        onSelect: () => handleAutoPhotometry(),
      },
      {
        id: 'act-black-gold',
        category: '暗房指令',
        title: '一键黑金夜景',
        subtitle: '昼夜通杀 24K 流金与曜石暗部映射',
        keywords: 'black gold night 黑金 夜景',
        onSelect: () => handleAutoBlackGold(),
      },
      {
        id: 'act-immersion',
        category: '画廊空间',
        title: leftDockOpen || rightDockOpen ? '进入纯净观片台模式' : '恢复左右光学侧栏',
        subtitle: '收起或展开全部侧边抽屉，专注审视作品',
        keywords: 'tab fullscreen immersion 纯净 全屏 观片 侧栏',
        badge: 'Tab',
        onSelect: () => {
          if (leftDockOpen || rightDockOpen) {
            prevDocksBeforeImmersionRef.current = { left: leftDockOpen, right: rightDockOpen };
            setLeftDockOpen(false);
            setRightDockOpen(false);
          } else {
            setLeftDockOpen(true);
            setRightDockOpen(true);
          }
          window.setTimeout(() => recomputeFitScale(), 70);
        },
      },
      {
        id: 'theme-titanium',
        category: '材质主题',
        title: '切换主题：银盐钛灰 · 徕卡朱砂',
        subtitle: '阳极氧化冷钛灰与徕卡朱砂红游标指针',
        keywords: 'theme titanium leica 主题 钛灰 朱砂 徕卡',
        badge: activeStudioTheme === 'titanium' ? '当前' : undefined,
        onSelect: () => applyStudioTheme('titanium'),
      },
      {
        id: 'theme-linen',
        category: '材质主题',
        title: '切换主题：美术馆亚麻 · 白昼展陈',
        subtitle: '无酸棉纸亚麻暖白与松烟墨字白昼画廊空间',
        keywords: 'theme linen light gallery 主题 亚麻 白天 亮色 美术馆 画廊',
        badge: activeStudioTheme === 'linen' ? '当前' : undefined,
        onSelect: () => applyStudioTheme('linen'),
      },
      {
        id: 'theme-safelight',
        category: '材质主题',
        title: '切换主题：透射灯箱 · 暗房红灯',
        subtitle: '夜间低蓝光传统银盐暗房安全红灯环境',
        keywords: 'theme safelight darkroom red 主题 红灯 暗房 夜间',
        badge: activeStudioTheme === 'safelight' ? '当前' : undefined,
        onSelect: () => applyStudioTheme('safelight'),
      },
      {
        id: 'theme-obsidian',
        category: '材质主题',
        title: '切换主题：经典曜石 · 流金',
        subtitle: '暖曜石黑底与香槟黄铜金经典配色',
        keywords: 'theme obsidian gold brass 主题 曜石 流金 经典',
        badge: activeStudioTheme === 'obsidian' ? '当前' : undefined,
        onSelect: () => applyStudioTheme('obsidian'),
      },
      {
        id: 'act-crop',
        category: '暗房指令',
        title: '开启 / 完成二次构图裁剪',
        subtitle: '比例锁裁剪（含 XPAN 65:24）与海平面拉直',
        keywords: 'crop straighten xpan 裁剪 旋转 拉直 构图',
        badge: 'C',
        onSelect: () => handleToggleCropMode(),
      },
      {
        id: 'act-recipe-card',
        category: '母版导出',
        title: '导出隐写配方分享卡 (PNG)',
        subtitle: '生成 1080×1520 内嵌无损参数块的分享卡',
        keywords: 'export recipe card png 导出 配方卡 隐写 分享',
        onSelect: () => void handleExportRecipeCardPng(),
      },
      {
        id: 'act-zine-pdf',
        category: '母版导出',
        title: '导出 300 DPI 多页摄影画册 PDF',
        subtitle: '自动合成封面、作品跨页与卷末光学冲印索引',
        keywords: 'export zine pdf monograph 导出 画册 摄影集',
        onSelect: () => void handleExportZinePdf(),
      },
      ...UI_LANGUAGE_OPTIONS.map((opt) => ({
        id: `act-lang-${opt.id}`,
        category: '外观与语言',
        title: `界面语言：${opt.label}`,
        subtitle: '切换工作站界面显示语言并自动保存',
        keywords: `language locale i18n 语言 多语言 ${opt.shortCode} ${opt.label}`,
        badge: activeUiLang === opt.id ? '当前' : opt.shortCode,
        onSelect: () => {
          setAppSettings((prev) => ({ ...prev, uiLanguage: opt.id }));
          void apiUpdateSettings({ uiLanguage: opt.id }).catch(() => {});
          showToast(opt.switchedToast);
        },
      })),
      {
        id: 'act-check-update',
        category: '系统中心',
        title: '检查版本更新与查看更新日志 (Changelog)',
        subtitle: '打开关于页面连接发布源检测新版或浏览演进记录',
        keywords: 'update changelog version 检查更新 更新日志 新版本 升级',
        onSelect: () => handleOpenPreferences('about'),
      },
      {
        id: 'act-about',
        category: '系统中心',
        title: '关于 LUTFILMS · 潜影台与开源致敬',
        subtitle: '版本铭牌、作者 DannyWu、打赏通道与开源声明',
        keywords: 'about github donate author 关于 开源 打赏 赞赏 作者',
        onSelect: () => handleOpenPreferences('about'),
      },
    ];

    for (const prof of BUILTIN_FILM_PROFILES) {
      list.push({
        id: `prof-${prof.id}`,
        category: '潜影色典',
        title: prof.name,
        subtitle: prof.subtitle,
        keywords: `${prof.filmCode} ${prof.categoryLabel} ${prof.brand} ${prof.sceneTags.join(' ')}`,
        badge: prof.filmCode,
        swatch: prof.accentSwatch,
        onSelect: () => handleSelectProfile(prof.id),
      });
    }

    for (const cl of Object.values(customLuts)) {
      list.push({
        id: `custom-lut-${cl.id}`,
        category: '自建 3D LUT',
        title: `自建 LUT · ${cl.name}`,
        subtitle: cl.subtitle,
        keywords: `custom cube lut 自建 ${cl.folder || ''} ${cl.name}`,
        badge: `${cl.sourceSize || cl.size}³`,
        onSelect: () => handleSelectProfile(cl.id),
      });
    }

    list.push(
      {
        id: 'tool-spot-heal',
        category: '专业工作流',
        title: '污点与传感器灰尘修复画笔',
        subtitle: '一键消除 CMOS 灰尘斑、胶片扫底白点与人像小瑕疵',
        keywords: 'spot heal dust blemish 污点 祛斑 灰尘 修复 q',
        badge: 'Q',
        onSelect: () => {
          setCropModeOpen(false);
          setSpotHealActive((v) => !v);
        },
      },
      {
        id: 'tool-contact-lightbox',
        category: '专业工作流',
        title: '全屏网格接触印相灯箱（挑片墙）',
        subtitle: '整屏铺开底片快速星标打分、旗标挑片与检索',
        keywords: 'grid lightbox contact cull 灯箱 挑片 网格 g',
        badge: 'G',
        onSelect: () => setLightboxOpen(true),
      },
      {
        id: 'tool-dual-compare',
        category: '专业工作流',
        title: '双图同屏焦点比对（联动双蔡司放大镜）',
        subtitle: '左右双图同步缩放拖拽，按住 Z 键双联放大比对焦点',
        keywords: 'compare dual focus 双图 比对 对焦 x',
        badge: 'X',
        onSelect: () => {
          if (photos.length > 1 && activePhoto) {
            const other = photos.find((p) => p.id !== activePhoto.id);
            if (other) {
              setCompareCandidateId(other.id);
              setDualCompareOpen(true);
            }
          } else {
            showToast('请先导入至少 2 张底片以启用双图比对');
          }
        },
      },
      {
        id: 'tool-selective-sync',
        category: '专业工作流',
        title: '选择性参数批量同步',
        subtitle: '自由勾选同步 81λ 胶卷、白平衡、曲线或固定灰尘修复点',
        keywords: 'sync batch 同步 批量 参数',
        badge: 'Ctrl+Shift+S',
        onSelect: () => {
          if (photos.length > 1) setSelectiveSyncOpen(true);
          else showToast('请先导入多张底片再执行批量同步');
        },
      },
      {
        id: 'tool-cube-batch',
        category: '专业工作流',
        title: '批量导入外部 .cube 3D LUT 文件夹',
        subtitle: '将本地第三方 .cube 目录导入自建库并生成 3:2 实时预览',
        keywords: 'cube lut folder import 批量 导入 文件夹',
        onSelect: () => cubeFolderInputRef.current?.click(),
      }
    );

    list.push({
      id: 'frame-off',
      category: '艺术画框',
      title: '关闭画框（纯净无边框原画）',
      subtitle: '取消装裱留白，直接输出原画幅画面',
      keywords: 'frame off none 无画框 关闭画框 原画',
      onSelect: () => updateActiveFrame((f) => ({ ...f, enabled: false })),
    });

    for (const fr of FRAME_STYLES) {
      list.push({
        id: `frame-${fr.id}`,
        category: '艺术画框',
        title: `画框 · ${fr.name}`,
        subtitle: fr.subtitle,
        keywords: `frame 画框 装裱 ${fr.tag} ${fr.category}`,
        badge: fr.tag,
        onSelect: () => {
          updateActiveFrame((f) => ({ ...f, enabled: true, styleId: fr.id }));
          setInspectorTab('frame');
        },
      });
    }

    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStudioTheme, leftDockOpen, rightDockOpen, activePhoto?.id, customLutKeysSig, photos.length]);

  return (
    <div className="cl-app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept={RAW_ACCEPT}
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportFiles(e.target.files);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={refInputRef}
        type="file"
        accept={RAW_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleReferenceMatch(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={cubeInputRef}
        type="file"
        accept=".cube,.CUBE"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportCubeFiles(e.target.files);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={cubeFolderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportCubeFiles(e.target.files);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={stampInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleImportStampFile(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={watermarkInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleImportWatermarkFile(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={recipeImportInputRef}
        type="file"
        accept=".json,.png,application/json,image/png"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportRecipeFile(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={projectImportInputRef}
        type="file"
        accept=".lutfilmsproj,.actinorproj,.json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportProjectFile(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />

      {/* Global Warm-Obsidian Floating Tooltip Layer (replaces white OS native browser titles) */}
      <ObsidianTooltip />

      <CommandPalette
        open={commandPaletteOpen}
        items={commandPaletteItems}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* ==================== TOP INDUSTRIAL COMMAND BAR ==================== */}
      <header
        className="cl-topbar"
        onScroll={() => {
          if (exportMenuOpen) setExportMenuOpen(false);
        }}
      >
        <div className="cl-brand-block">
          <button
            type="button"
            className="cl-brand-trigger"
            onClick={() => handleOpenPreferences('about')}
            data-tooltip="关于 LUTFILMS · 潜影台"
          >
            <span className="cl-brand-mark">LUTFILMS</span>
          </button>
          <button
            type="button"
            className="cl-version-pill"
            onClick={() => handleOpenPreferences('about')}
            data-tooltip={`当前版本号: ${__APP_VERSION__}`}
          >
            v{__APP_VERSION__}
          </button>
          <span className="cl-brand-sep">/</span>
          <span className="cl-brand-sub">
            潜影台<em className="cl-brand-sub-en"> · 81λ SPECTRAL</em>
          </span>
          <button
            type="button"
            className="cl-cmd-pill"
            onClick={() => setCommandPaletteOpen(true)}
            data-tooltip={tr(activeUiLang, '瞬时光学指令与色典搜索 (Ctrl+K)', 'Optical Command & LUT Search (Ctrl+K)')}
          >
            <span>{tr(activeUiLang, '搜索', 'Search')}</span>
            <kbd>Ctrl+K</kbd>
          </button>
        </div>

        <div className="cl-top-actions">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} data-tour="import-workspace">
            <button
              className="cl-btn cl-btn-primary"
              onClick={() => fileInputRef.current?.click()}
              data-tooltip={tr(activeUiLang, '导入图片或相机 RAW（支持多选）', 'Import Photos or Camera RAW')}
            >
              {activeUiLang === 'en' ? (
                <>
                  Import<span className="cl-compact-hide"> / RAW</span>
                </>
              ) : (
                <>
                  导入<span className="cl-compact-hide"> / RAW</span>
                </>
              )}
            </button>

            <button
              className={`cl-btn ${workspaceFolderPath ? 'cl-btn-accent' : ''}`}
              onClick={() => {
                setFolderModalInitialPath(workspaceFolderPath || appSettings.recentFolders[0] || '');
                setFolderModalMode('open-workspace');
              }}
              data-tooltip={
                workspaceFolderPath
                  ? `${tr(activeUiLang, '当前工作区', 'Workspace')}: ${workspaceFolderName}`
                  : tr(activeUiLang, '打开本地文件夹工作区', 'Open Local Folder Workspace')
              }
            >
              {activeUiLang === 'en' ? (
                <>
                  <span className="cl-compact-hide">Open </span>Folder
                </>
              ) : (
                <>
                  <span className="cl-compact-hide">打开</span>文件夹
                </>
              )}
            </button>
          </div>

          <button
            className="cl-btn"
            onClick={() => void handleLoadTestPlate('chart')}
            data-tooltip={tr(activeUiLang, '加载 24 色标准参照卡', 'Load 24-Patch ColorChecker')}
          >
            {activeUiLang === 'en' ? (
              'Chart'
            ) : (
              <>
                色卡<span className="cl-compact-hide">试色</span>
              </>
            )}
          </button>

          <button
            className="cl-btn"
            onClick={() => refInputRef.current?.click()}
            data-tooltip={tr(activeUiLang, '从参考图提取色彩风格', 'Extract 3D LUT from Reference Photo')}
          >
            {activeUiLang === 'en' ? (
              <>
                Match<span className="cl-compact-hide"> Ref</span>
              </>
            ) : (
              <>
                <span className="cl-compact-hide">样片</span>吸色
              </>
            )}
          </button>

          <div className="cl-v-divider" />

          <button className="cl-btn" onClick={performUndo} disabled={!canUndo} data-tooltip={tr(activeUiLang, '撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}>
            {tr(activeUiLang, '撤销', 'Undo')}
          </button>
          <button className="cl-btn" onClick={performRedo} disabled={!canRedo} data-tooltip={tr(activeUiLang, '重做 (Ctrl+Y)', 'Redo (Ctrl+Y)')}>
            {tr(activeUiLang, '重做', 'Redo')}
          </button>

          <div className="cl-v-divider" />

          <button
            className="cl-btn cl-btn-accent"
            onClick={handleAutoPhotometry}
            disabled={!activePhoto}
            data-tooltip={tr(activeUiLang, '自动优化曝光与明暗层次', 'Auto Photometry & Tone Balance')}
          >
            {activeUiLang === 'en' ? (
              <>
                Auto<span className="cl-compact-hide"> Tone</span>
              </>
            ) : (
              <>
                <span className="cl-compact-hide">最佳</span>影调
              </>
            )}
          </button>

          <button
            className="cl-btn cl-btn-nightgold"
            onClick={handleAutoBlackGold}
            disabled={!activePhoto}
            data-tooltip={tr(activeUiLang, '一键转换为黑金夜景影调', 'Convert to 24K Black-Gold Night Look')}
          >
            {activeUiLang === 'en' ? (
              <>
                Night<span className="cl-compact-hide"> Gold</span>
              </>
            ) : (
              <>
                黑金<span className="cl-compact-hide">夜景</span>
              </>
            )}
          </button>

          {photos.length > 1 && (
            <button
              className="cl-btn"
              onClick={handleOpenSelectiveSyncModal}
              data-tooltip={tr(activeUiLang, '选择性批量同步参数 (Ctrl+Shift+S)', 'Selective Recipe Sync (Ctrl+Shift+S)')}
            >
              {tr(activeUiLang, '同步', 'Sync')} ({Math.max(1, targetBatchPhotos.length - 1)})
            </button>
          )}
        </div>

        <div className="cl-export-actions" data-tour="export-recipe">
          {recipe && (
            <select
              className="cl-select cl-gamut-select"
              value={recipe.outputGamut}
              onChange={(e) =>
                updateActiveRecipe((r) => ({ ...r, outputGamut: e.target.value as OutputColorGamut }))
              }
              data-tooltip={tr(activeUiLang, '导出色彩空间', 'Output ICC Color Gamut')}
            >
              <option value="srgb">ICC: sRGB</option>
              <option value="display-p3">ICC: P3</option>
            </select>
          )}
          {targetBatchPhotos.length > 1 && (
            <button
              className="cl-btn cl-btn-primary"
              onClick={() => void handleBatchExportZip()}
              data-tooltip={tr(activeUiLang, '批量导出当前筛选照片 (ZIP)', 'Batch Export Filtered Roll (ZIP)')}
            >
              ZIP ({targetBatchPhotos.length})
            </button>
          )}
          <button
            ref={exportMenuBtnRef}
            type="button"
            className={`cl-btn cl-btn-gold cl-export-trigger ${exportMenuOpen ? 'is-open' : ''}`}
            onClick={toggleExportMenu}
            disabled={!activePhoto && photos.length === 0}
            aria-haspopup="menu"
            aria-expanded={exportMenuOpen}
            data-tooltip={tr(activeUiLang, '导出作品、配方卡或画册 PDF', 'Export Master, Recipe Card or Zine PDF')}
          >
            <span>{tr(activeUiLang, '导出为', 'Export')}</span>
            <span className="cl-export-caret" aria-hidden="true">▾</span>
          </button>
          <button
            type="button"
            className="cl-btn cl-theme-cycle-btn"
            onClick={handleCycleStudioTheme}
            onContextMenu={(e) => {
              e.preventDefault();
              handleOpenPreferences('appearance');
            }}
            data-tooltip={tr(activeUiLang, '点击切换艺术主题 · 右键打开外观设置', 'Click to cycle theme · Right-click Appearance')}
          >
            <span className="cl-theme-dot" aria-hidden="true" />
            <span>{curThemeShort}</span>
          </button>
          <button
            type="button"
            className={`cl-btn ${prefsOpen ? 'cl-btn-accent' : ''}`}
            onClick={() => handleOpenPreferences('storage')}
            data-tooltip={tr(activeUiLang, '首选项设置 (Ctrl+,)', 'Preferences (Ctrl+,)')}
          >
            {tr(activeUiLang, '首选项', 'Prefs')}
          </button>
        </div>
      </header>

      {exportMenuOpen && (
        <div
          ref={exportMenuPopoverRef}
          className="cl-export-menu"
          role="menu"
          style={{ top: exportMenuPos.top, right: exportMenuPos.right }}
        >
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            disabled={!activePhoto}
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportCurrent('jpg');
            }}
          >
            <span className="cl-export-item-main">JPG</span>
            <span className="cl-export-item-sub">高清母版</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            disabled={!activePhoto}
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportCurrent('png');
            }}
          >
            <span className="cl-export-item-main">PNG</span>
            <span className="cl-export-item-sub">无损图像</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            disabled={!activePhoto}
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportCurrent('tiff');
            }}
          >
            <span className="cl-export-item-main">TIFF</span>
            <span className="cl-export-item-sub">印刷归档</span>
          </button>
          <div className="cl-export-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            disabled={!activePhoto}
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportRecipeCardPng();
            }}
          >
            <span className="cl-export-item-main">配方卡</span>
            <span className="cl-export-item-sub">隐写 PNG</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item is-gold"
            disabled={!photos.length}
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportZinePdf();
            }}
          >
            <span className="cl-export-item-main">画册 PDF</span>
            <span className="cl-export-item-sub">300 DPI</span>
          </button>
          <div className="cl-export-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            disabled={!photos.length}
            onClick={() => {
              setExportMenuOpen(false);
              void handleSaveProjectArchive();
            }}
          >
            <span className="cl-export-item-main">保存工程</span>
            <span className="cl-export-item-sub">.lutfilmsproj</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cl-export-menu-item"
            onClick={() => {
              setExportMenuOpen(false);
              void handleOpenProjectTrigger();
            }}
          >
            <span className="cl-export-item-main">打开工程</span>
            <span className="cl-export-item-sub">Ctrl+O</span>
          </button>
        </div>
      )}

      {showLogDrawer && (
        <div className="cl-log-drawer">
          <div className="cl-log-drawer-head">
            <div>
              <span className="cl-log-title">管线运行诊断日志</span>
              <span className="cl-mono-xs" style={{ marginLeft: 10 }}>
                落盘路径: {serverLogFile}
              </span>
            </div>
            <div className="cl-log-actions">
              <button className="cl-btn" onClick={() => void refreshDiagnosticLogs()}>
                刷新日志
              </button>
              <button className="cl-btn" onClick={() => setShowLogDrawer(false)}>
                收起
              </button>
            </div>
          </div>
          <div className="cl-log-list">
            {mergeDiagnosticLogs(getClientLogs(), serverLogs, 'ALL', 100).map((item, idx) => (
              <div key={`${item.timestamp}-${idx}`} className={`cl-log-row lvl-${item.level.toLowerCase()}`}>
                <span className="cl-log-ts">{item.timestamp}</span>
                <span className="cl-log-lvl">{item.level}</span>
                <span className="cl-log-evt">
                  [{item.source === 'client' ? 'UI' : 'SRV'}] {item.event}
                </span>
                <span className="cl-log-msg">
                  {item.message}
                  {item.durationMs != null ? ` (${item.durationMs}ms)` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="cl-error-bar">
          <span>{errorBanner}</span>
          <button onClick={() => setErrorBanner('')}>关闭</button>
        </div>
      )}

      {/* ==================== MAIN 3-PANE RESPONSIVE WORKSTATION ==================== */}
      <div
        className={[
          'cl-workstation',
          !leftDockOpen ? 'is-left-closed' : 'is-left-open',
          !rightDockOpen ? 'is-right-closed' : 'is-right-open',
          `mobile-pane-${mobilePane}`,
        ].join(' ')}
      >
        {leftDockOpen && (
          <div
            className="cl-drawer-backdrop"
            onClick={() => setLeftDockOpen(false)}
          />
        )}

        {/* ---------- LEFT PANE: LIVE PREVIEW FILM LIBRARY ---------- */}
        <aside className="cl-left-dock" data-tour="color-library">
          <div className="cl-dock-header">
            <span>{tr(activeUiLang, '潜影色典与银盐母本库', 'Optical Film Profiles')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="cl-mono-xs">{BUILTIN_FILM_PROFILES.length} {tr(activeUiLang, '款', 'LUTs')} · 33³</span>
              <button
                className="cl-dock-close-mini"
                onClick={() => setLeftDockOpen(false)}
                data-tooltip={tr(activeUiLang, '收起左侧色典面板', 'Collapse Film Dock')}
              >
                ×
              </button>
            </div>
          </div>

          <div className="cl-brand-tabs">
            {(
              [
                'all',
                'fujifilm',
                'kodak',
                'sony',
                'olympus',
                'minolta',
                'ricoh',
                'leica',
                'hasselblad',
                'zeiss',
                'canikon',
                'blackgold',
                'lab',
                'custom',
              ] as ProfileBrandGroup[]
            ).map((id) => {
              const baseLabel = BRAND_TAB_I18N[id][activeUiLang === 'en' ? 1 : 0];
              const label = id === 'all' ? `${baseLabel} ${BUILTIN_FILM_PROFILES.length}` : baseLabel;
              return (
                <button
                  key={id}
                  className={`cl-brand-tab ${id === 'all' ? 'is-span2' : ''} ${brandTab === id ? 'is-active' : ''}`}
                  onClick={() => setBrandTab(id)}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {brandTab !== 'custom' && (
            <div className="cl-library-filter-box">
              <div className="cl-search-row">
                <div className="cl-search-wrap">
                  <input
                    type="text"
                    className="cl-search-input"
                    placeholder={tr(activeUiLang, '搜索 RA / 奥巴蓝 / 美能达 / FL2...', 'Search RA / Portra / 2383 / Leica...')}
                    value={profileQuery}
                    onChange={(e) => setProfileQuery(e.target.value)}
                  />
                  {profileQuery ? (
                    <button
                      className="cl-search-clear"
                      onClick={() => setProfileQuery('')}
                      data-tooltip="清空搜索条件"
                    >
                      ×
                    </button>
                  ) : (
                    <span className="cl-search-count">{filteredProfiles.length}</span>
                  )}
                </div>

                <div className="cl-lut-view-toggle" role="group" aria-label="色典预览布局">
                  <button
                    type="button"
                    className={`cl-lut-view-btn ${lutViewMode === 'list' ? 'is-active' : ''}`}
                    onClick={() => handleChangeLutViewMode('list')}
                    data-tooltip="接触印相列表视图"
                  >
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <rect x="1.5" y="2.2" width="4.2" height="3.4" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
                      <line x1="7.4" y1="3.2" x2="12.5" y2="3.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="7.4" y1="5.0" x2="10.8" y2="5.0" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" opacity="0.65" />
                      <rect x="1.5" y="8.4" width="4.2" height="3.4" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
                      <line x1="7.4" y1="9.4" x2="12.5" y2="9.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      <line x1="7.4" y1="11.2" x2="10.8" y2="11.2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" opacity="0.65" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`cl-lut-view-btn ${lutViewMode === 'grid' ? 'is-active' : ''}`}
                    onClick={() => handleChangeLutViewMode('grid')}
                    data-tooltip="双列画廊大图比色"
                  >
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <rect x="1.5" y="1.8" width="4.6" height="4.4" rx="0.9" stroke="currentColor" strokeWidth="1.2" />
                      <rect x="7.9" y="1.8" width="4.6" height="4.4" rx="0.9" stroke="currentColor" strokeWidth="1.2" />
                      <rect x="1.5" y="7.8" width="4.6" height="4.4" rx="0.9" stroke="currentColor" strokeWidth="1.2" />
                      <rect x="7.9" y="7.8" width="4.6" height="4.4" rx="0.9" stroke="currentColor" strokeWidth="1.2" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="cl-scene-pills">
                {(
                  ['all', '人像', '街拍', '风光', '胶片', '日常', '电影', '黑白', '夜景'] as Array<
                    'all' | ProfileSceneTag
                  >
                ).map((tag) => (
                  <button
                    key={tag}
                    className={`cl-scene-pill ${sceneTag === tag ? 'is-active' : ''}`}
                    onClick={() => setSceneTag(tag)}
                  >
                    {SCENE_TAG_I18N[tag][activeUiLang === 'en' ? 1 : 0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {recipe && (
            <div className="cl-lut-strength-bar">
              <PrecisionSlider
                label={tr(activeUiLang, '色彩矩阵 / LUT 浓度', 'Color Matrix / LUT Strength')}
                value={recipe.profileStrength}
                min={0}
                max={150}
                step={1}
                defaultValue={100}
                unit="%"
                showPlus={false}
                onChange={(v) => updateActiveRecipe((r) => ({ ...r, profileStrength: v }))}
              />
              {!recipe.spectral?.enabled && isNoLutProfile(recipe.profileId) && (
                <div className="cl-mono-xs" style={{ marginTop: 2 }}>
                  未启用 LUT（点击卡片应用，再次点击取消）
                </div>
              )}
            </div>
          )}

          <div className={`cl-profile-list ${brandTab !== 'custom' && lutViewMode === 'grid' ? 'is-grid' : ''}`}>
            {recipe?.spectral?.enabled && (
              <div className="cl-spectral-hero" style={{ margin: '0 0 8px' }}>
                <div className="cl-spectral-hero-top">
                  <span className="cl-spectral-badge">81λ 光谱暗房接管中</span>
                  <button
                    className="cl-mini-link"
                    onClick={() => setInspectorTab('spectral')}
                  >
                    进入 02 光谱台
                  </button>
                </div>
                <div className="cl-mono-xs" style={{ marginTop: 4 }}>
                  点击下方预设可退出光谱模式
                </div>
              </div>
            )}

            {brandTab !== 'custom' && filteredProfiles.length === 0 && (
              <div className="cl-empty-note">
                当前品牌与题材组合下暂无匹配色彩配方。
                <div style={{ marginTop: 8 }}>
                  <button
                    className="cl-btn cl-btn-full"
                    onClick={() => {
                      setBrandTab('all');
                      setSceneTag('all');
                      setProfileQuery('');
                    }}
                  >
                    重置筛选条件
                  </button>
                </div>
              </div>
            )}

            {brandTab !== 'custom' &&
              filteredProfiles.map((prof) => {
                const isSelected = !recipe?.spectral?.enabled && recipe?.profileId === prof.id;
                const liveThumb = profileThumbs[prof.id];
                const brandShort = prof.categoryLabel.split(' ')[0];
                const sceneBrief = prof.sceneTags.slice(0, 2).join(' · ');
                const fallbackBg = `linear-gradient(135deg, ${prof.accentSwatch[0]} 0%, ${prof.accentSwatch[1]} 52%, ${prof.accentSwatch[2]} 100%)`;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    className={`cl-profile-card ${lutViewMode === 'grid' ? 'is-grid-card' : ''} ${
                      isSelected ? 'is-selected' : ''
                    }`}
                    onClick={() => handleSelectProfile(prof.id)}
                  >
                    <div
                      className="cl-profile-live-thumb"
                      style={!liveThumb ? { background: fallbackBg } : undefined}
                    >
                      {liveThumb && <img src={liveThumb} alt={prof.name} loading="lazy" />}
                      <div className="cl-profile-dye-ribbon" aria-hidden="true">
                        <span style={{ background: prof.accentSwatch[0] }} />
                        <span style={{ background: prof.accentSwatch[1] }} />
                        <span style={{ background: prof.accentSwatch[2] }} />
                      </div>
                    </div>
                    <div className="cl-profile-body">
                      <div className="cl-profile-top">
                        <span className="cl-profile-name">{prof.name}</span>
                        {isSelected && <i className="cl-profile-active-dot" aria-hidden="true" />}
                      </div>
                      <div className="cl-profile-sub">{prof.subtitle}</div>
                      {lutViewMode === 'list' && (
                        <div className="cl-profile-meta-row">
                          <span className="cl-profile-brand-chip">{brandShort}</span>
                          {sceneBrief && <span className="cl-profile-scene-brief">{sceneBrief}</span>}
                        </div>
                      )}
                      {lutViewMode === 'list' && isSelected && (
                        <div className="cl-profile-expand">
                          <div className="cl-profile-desc">{prof.description}</div>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}

            {brandTab === 'custom' && (
              <div className="cl-custom-panel">
                <div className="cl-sub-group" style={{ marginBottom: 8 }}>
                  <div className="cl-group-label">配方分享与导入 (.lutfilms.json / PNG)</div>
                  <div className="cl-custom-actions">
                    <button
                      className="cl-btn cl-btn-gold cl-btn-full"
                      onClick={() => void handleExportRecipeCardPng()}
                      data-tooltip="生成含配方数据的分享卡 PNG，拖入窗口即可还原"
                    >
                      导出配方分享卡 (PNG)
                    </button>
                    <button
                      className="cl-btn cl-btn-full"
                      onClick={handleExportRecipeJson}
                      data-tooltip="导出 .lutfilms.json 配方文件"
                    >
                      导出配方文件 (.lutfilms.json)
                    </button>
                    <button
                      className="cl-btn cl-btn-accent cl-btn-full"
                      onClick={() => recipeImportInputRef.current?.click()}
                      data-tooltip="导入 .lutfilms.json 或配方分享卡 PNG"
                    >
                      导入配方卡 PNG / JSON
                    </button>
                  </div>
                </div>

                <div className="cl-sub-group" style={{ marginBottom: 8 }}>
                  <div className="cl-group-label">外部 .cube 3D LUT 批量导入与管理</div>
                  <div className="cl-inline-2col" style={{ marginBottom: 6 }}>
                    <button
                      type="button"
                      className="cl-btn cl-btn-accent cl-btn-full"
                      onClick={() => cubeInputRef.current?.click()}
                      data-tooltip="支持多选批量导入 .cube"
                    >
                      批量导入 .cube
                    </button>
                    <button
                      type="button"
                      className="cl-btn cl-btn-full"
                      onClick={() => cubeFolderInputRef.current?.click()}
                      data-tooltip="一键扫描整个 .cube 文件夹"
                    >
                      导入 LUT 文件夹
                    </button>
                  </div>
                  <button
                    type="button"
                    className="cl-btn cl-btn-full"
                    onClick={handleExportCube}
                    data-tooltip="将当前配方烘焙为 33³ .cube"
                  >
                    导出当前配方为 .cube
                  </button>
                </div>

                {(() => {
                  const allCustom = Object.values(customLuts).sort((a, b) => {
                    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
                    return a.name.localeCompare(b.name, 'zh-CN');
                  });
                  if (allCustom.length === 0) return null;

                  const folders = Array.from(
                    new Set(allCustom.map((c) => c.folder || '未分组'))
                  );
                  const q = customLutSearch.trim().toLowerCase();
                  const visibleCustom = allCustom.filter((c) => {
                    const fName = c.folder || '未分组';
                    if (customLutFolderFilter !== 'all' && fName !== customLutFolderFilter) {
                      return false;
                    }
                    if (q && !`${c.name} ${c.subtitle} ${fName}`.toLowerCase().includes(q)) {
                      return false;
                    }
                    return true;
                  });

                  return (
                    <div className="cl-sub-group">
                      <div
                        className="cl-group-label"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <span>自建 3D LUT 库 ({allCustom.length})</span>
                        {allCustom.length > 1 && (
                          <button
                            type="button"
                            className="cl-mini-link"
                            onClick={() => {
                              const unpinnedIds = allCustom
                                .filter((c) => !c.pinned)
                                .map((c) => c.id);
                              if (unpinnedIds.length === 0) {
                                showToast('当前全部 LUT 均已收藏锁定');
                                return;
                              }
                              setCustomLuts((prev) => {
                                const next = { ...prev };
                                for (const id of unpinnedIds) delete next[id];
                                return next;
                              });
                              void removeCustomLutsFromVault(unpinnedIds);
                              showToast(`已清理 ${unpinnedIds.length} 款未收藏 LUT`);
                            }}
                            data-tooltip="清理未收藏的外部 LUT"
                          >
                            清理未收藏
                          </button>
                        )}
                      </div>

                      {allCustom.length > 3 && (
                        <div className="cl-custom-lut-toolbar">
                          <input
                            type="text"
                            className="cl-text-input"
                            placeholder="搜索已导入 .cube 名称或目录..."
                            value={customLutSearch}
                            onChange={(e) => setCustomLutSearch(e.target.value)}
                          />
                          {folders.length > 1 && (
                            <div className="cl-scene-pills">
                              <button
                                type="button"
                                className={`cl-scene-pill ${customLutFolderFilter === 'all' ? 'is-active' : ''}`}
                                onClick={() => setCustomLutFolderFilter('all')}
                              >
                                全部 ({allCustom.length})
                              </button>
                              {folders.map((fd) => (
                                <button
                                  key={fd}
                                  type="button"
                                  className={`cl-scene-pill ${customLutFolderFilter === fd ? 'is-active' : ''}`}
                                  onClick={() => setCustomLutFolderFilter(fd)}
                                >
                                  {fd}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {visibleCustom.map((cl) => {
                        const isSelected =
                          !recipe?.spectral?.enabled && recipe?.profileId === cl.id;
                        const liveThumb = profileThumbs[cl.id];
                        return (
                          <div key={cl.id}>
                            <div className="cl-custom-lut-card-wrap">
                              <button
                                type="button"
                                className={`cl-profile-card ${isSelected ? 'is-selected' : ''}`}
                                onClick={() => handleSelectProfile(cl.id)}
                              >
                                <div
                                  className="cl-profile-live-thumb"
                                  style={
                                    !liveThumb
                                      ? {
                                          background:
                                            'linear-gradient(135deg, #2b323b 0%, #7d6346 52%, #c9a777 100%)',
                                        }
                                      : undefined
                                  }
                                >
                                  {liveThumb && (
                                    <img src={liveThumb} alt={cl.name} loading="lazy" />
                                  )}
                                  <div className="cl-profile-dye-ribbon" aria-hidden="true">
                                    <span style={{ background: '#c95c48' }} />
                                    <span style={{ background: '#d4a76a' }} />
                                    <span style={{ background: '#4a8594' }} />
                                  </div>
                                </div>
                                <div className="cl-profile-body">
                                  <div className="cl-profile-top">
                                    <span className="cl-profile-name">{cl.name}</span>
                                    {isSelected && (
                                      <i className="cl-profile-active-dot" aria-hidden="true" />
                                    )}
                                  </div>
                                  <div className="cl-profile-sub">{cl.subtitle}</div>
                                  <div className="cl-profile-meta-row">
                                    <span className="cl-profile-brand-chip">
                                      {cl.sourceSize || cl.size}³
                                    </span>
                                    {cl.folder && (
                                      <span className="cl-profile-scene-brief">{cl.folder}</span>
                                    )}
                                  </div>
                                </div>
                              </button>

                              <div className="cl-custom-lut-tools">
                                <button
                                  type="button"
                                  className={`cl-lut-icon-btn ${cl.pinned ? 'is-pinned' : ''}`}
                                  onClick={() => {
                                    const updated: CustomLutItem = { ...cl, pinned: !cl.pinned };
                                    setCustomLuts((prev) => ({ ...prev, [cl.id]: updated }));
                                    void upsertCustomLutsInVault([updated]);
                                  }}
                                  data-tooltip={cl.pinned ? '取消置顶收藏' : '收藏并锁定防误删'}
                                >
                                  ★
                                </button>
                                <button
                                  type="button"
                                  className="cl-lut-icon-btn"
                                  onClick={() => {
                                    if (renamingLutId === cl.id) {
                                      setRenamingLutId('');
                                    } else {
                                      setRenamingLutId(cl.id);
                                      setRenamingLutText(cl.name);
                                    }
                                  }}
                                  data-tooltip="重命名此 LUT"
                                >
                                  改
                                </button>
                                <button
                                  type="button"
                                  className="cl-lut-icon-btn is-danger"
                                  onClick={() => {
                                    setCustomLuts((prev) => {
                                      const next = { ...prev };
                                      delete next[cl.id];
                                      return next;
                                    });
                                    void removeCustomLutsFromVault([cl.id]);
                                    if (recipe?.profileId === cl.id) {
                                      updateActiveRecipe((r) => ({
                                        ...r,
                                        profileId: NO_LUT_PROFILE_ID,
                                      }));
                                    }
                                  }}
                                  data-tooltip="从自建库移除"
                                >
                                  ×
                                </button>
                              </div>
                            </div>

                            {renamingLutId === cl.id && (
                              <div className="cl-lut-rename-bar">
                                <input
                                  type="text"
                                  className="cl-text-input"
                                  value={renamingLutText}
                                  onChange={(e) => setRenamingLutText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && renamingLutText.trim()) {
                                      const updated: CustomLutItem = {
                                        ...cl,
                                        name: renamingLutText.trim(),
                                      };
                                      setCustomLuts((prev) => ({ ...prev, [cl.id]: updated }));
                                      void upsertCustomLutsInVault([updated]);
                                      setRenamingLutId('');
                                    }
                                  }}
                                />
                                <button
                                  type="button"
                                  className="cl-btn cl-btn-accent"
                                  onClick={() => {
                                    if (renamingLutText.trim()) {
                                      const updated: CustomLutItem = {
                                        ...cl,
                                        name: renamingLutText.trim(),
                                      };
                                      setCustomLuts((prev) => ({ ...prev, [cl.id]: updated }));
                                      void upsertCustomLutsInVault([updated]);
                                    }
                                    setRenamingLutId('');
                                  }}
                                >
                                  确定
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                <div className="cl-save-preset-box">
                  <input
                    type="text"
                    className="cl-text-input"
                    placeholder="输入配方名称（如：京都富士绿）"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                  />
                  <button className="cl-btn cl-btn-accent cl-btn-full" onClick={handleSaveUserPreset}>
                    保存当前参数为自建配方
                  </button>
                </div>

                <div className="cl-sub-group">
                  <div className="cl-group-label">已保存自建滤镜配方 ({savedPresets.length})</div>
                  {savedPresets.length === 0 && (
                    <div className="cl-empty-note">暂无保存的自建配方</div>
                  )}
                  {savedPresets.map((sp) => (
                    <div key={sp.id} className="cl-saved-preset-item">
                      <button className="cl-saved-preset-main" onClick={() => handleApplySavedPreset(sp)}>
                        <span className="cl-profile-name">{sp.name}</span>
                        <span className="cl-mono-xs">{sp.createdAt}</span>
                      </button>
                      <button
                        className="cl-saved-preset-del"
                        onClick={() => setSavedPresets((prev) => prev.filter((x) => x.id !== sp.id))}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ---------- CENTER PANE: ZOOMABLE CALIBRATED DARKROOM VIEWPORT ---------- */}
        <main className={`cl-center-stage surround-${surround}`}>
          <div className="cl-viewport-toolbar">
            <div className="cl-meta-readout">
              <button
                className={`cl-chip-btn cl-dock-toggle-btn ${leftDockOpen ? 'is-on' : ''}`}
                onClick={() => {
                  setLeftDockOpen((v) => !v);
                  window.setTimeout(() => recomputeFitScale(), 60);
                }}
                data-tooltip={tr(activeUiLang, '展开/收起左侧色典', 'Toggle Film Library Dock')}
              >
                {tr(activeUiLang, '色典', 'Films')}
              </button>
              {activePhoto && (
                <>
                  <span className="cl-badge-fmt">
                    {activePhoto.meta.format} ·{' '}
                    {activePhoto.linearP3Float16
                      ? '16F P3'
                      : `${activePhoto.meta.bitDepth}-BIT`}
                  </span>
                  <span className="cl-meta-exif-line">
                    {[
                      `${activePhoto.meta.originalWidth}×${activePhoto.meta.originalHeight}`,
                      activePhoto.meta.cameraFull,
                      [
                        activePhoto.meta.focalLength,
                        activePhoto.meta.aperture,
                        activePhoto.meta.shutterSpeed,
                        activePhoto.meta.iso,
                      ]
                        .filter(Boolean)
                        .join(' '),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              )}
            </div>

            <div className="cl-viewer-controls">
              {/* Zoom Controls */}
              <div className="cl-zoom-group" data-tooltip="滚轮缩放 · 双击切换 1:1 · 按住空格拖拽">
                <button
                  className="cl-zoom-btn"
                  onClick={() => applyZoomDelta(activeScale / 1.25)}
                  data-tooltip="缩小"
                >
                  −
                </button>
                <span className="cl-zoom-readout">{Math.round(activeScale * 100)}%</span>
                <button
                  className="cl-zoom-btn"
                  onClick={() => applyZoomDelta(activeScale * 1.25)}
                  data-tooltip="放大"
                >
                  +
                </button>
                <button
                  className={`cl-zoom-preset ${zoomMode === 'fit' ? 'is-on' : ''}`}
                  onClick={() => {
                    setIsSpringZoom(true);
                    setZoomMode('fit');
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  {tr(activeUiLang, '适应', 'Fit')}
                </button>
                <button
                  className={`cl-zoom-preset cl-zoom-extra-preset ${zoomMode === 'custom' && Math.abs(zoomScale - 1) < 0.03 ? 'is-on' : ''}`}
                  onClick={() => {
                    setIsSpringZoom(true);
                    setZoomMode('custom');
                    setZoomScale(1.0);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  1:1
                </button>
                <button
                  className={`cl-zoom-preset cl-zoom-extra-preset ${zoomMode === 'custom' && Math.abs(zoomScale - 2) < 0.05 ? 'is-on' : ''}`}
                  onClick={() => {
                    setIsSpringZoom(true);
                    setZoomMode('custom');
                    setZoomScale(2.0);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  200%
                </button>
              </div>

              <button
                className={`cl-chip-btn ${cropModeOpen ? 'is-on' : ''}`}
                onClick={handleToggleCropMode}
                disabled={!activePhoto}
                data-tooltip={tr(activeUiLang, '构图裁剪与水平校正 (快捷键 C)', 'Crop & Horizon Straighten (C)')}
              >
                {cropModeOpen ? tr(activeUiLang, '完成裁剪', 'Done') : tr(activeUiLang, '裁剪', 'Crop')}
              </button>

              <button
                className={`cl-chip-btn ${spotHealActive ? 'is-on' : ''}`}
                onClick={() => {
                  setSpotHealActive((prev) => {
                    const next = !prev;
                    if (next) {
                      setCropModeOpen(false);
                      setCropRulerActive(false);
                      setEyedropperMode('off');
                      setMaskBrushTool('off');
                      setDbTool('off');
                      setLocalMaskBrushMode('off');
                      setLocalMaskPickMode('off');
                      setTestStripMode('off');
                    }
                    return next;
                  });
                }}
                disabled={!activePhoto}
                data-tooltip={tr(activeUiLang, '污点与灰尘修复画笔 (快捷键 Q)', 'Spot Healing Brush (Q)')}
              >
                {tr(activeUiLang, '祛斑', 'Heal')}
                {(recipe?.spotHeals?.length ?? 0) > 0 ? ` ${recipe!.spotHeals!.length}` : ''}
              </button>

              <button
                className={`cl-chip-btn ${lightboxOpen ? 'is-on' : ''}`}
                onClick={() => setLightboxOpen(true)}
                disabled={photos.length === 0}
                data-tooltip={tr(activeUiLang, '全屏接触印相灯箱挑片墙 (快捷键 G)', 'Full-Screen Contact Lightbox (G)')}
              >
                {tr(activeUiLang, '灯箱', 'Grid')}
              </button>

              {photos.length > 1 && (
                <button
                  className={`cl-chip-btn ${dualCompareOpen ? 'is-on' : ''}`}
                  onClick={() => {
                    if (!activePhoto) return;
                    const curIdx = Math.max(
                      0,
                      filteredFilmstripPhotos.findIndex((p) => p.id === activePhoto.id)
                    );
                    const nextCand =
                      filteredFilmstripPhotos[(curIdx + 1) % filteredFilmstripPhotos.length] ??
                      photos.find((p) => p.id !== activePhoto.id);
                    if (nextCand && nextCand.id !== activePhoto.id) {
                      setCompareCandidateId(nextCand.id);
                      setDualCompareOpen(true);
                    }
                  }}
                  data-tooltip={tr(activeUiLang, '双图同屏焦点比对 (快捷键 X)', 'Dual-Photo Compare (X)')}
                >
                  {tr(activeUiLang, '双图', 'Compare')}
                </button>
              )}

              <button
                className={`cl-chip-btn ${splitCompare ? 'is-on' : ''}`}
                onClick={() => {
                  setSplitCompare((v) => {
                    const next = !v;
                    if (next) {
                      showToast('已开启分屏对比（导出将保留分屏）');
                    }
                    return next;
                  });
                }}
                data-tooltip={tr(activeUiLang, '分屏对比（导出时保留分屏样式）', 'Split Before/After Compare')}
              >
                {tr(activeUiLang, '分屏', 'Split')}
              </button>

              {splitCompare && (
                <>
                  <button
                    className="cl-chip-btn is-on"
                    onClick={() =>
                      setSplitAxis((ax) => (ax === 'horizontal' ? 'vertical' : 'horizontal'))
                    }
                    data-tooltip="切换横向/竖向分屏"
                  >
                    {splitAxis === 'horizontal' ? '左右' : '上下'}
                  </button>
                  <button
                    className={`cl-chip-btn ${splitShowLabels ? 'is-on' : ''}`}
                    onClick={() => setSplitShowLabels((v) => !v)}
                    data-tooltip="显示/隐藏分屏标签"
                  >
                    标贴
                  </button>
                </>
              )}

              <button
                className={`cl-chip-btn ${testStripMode !== 'off' ? 'is-on' : ''}`}
                onClick={() => {
                  setTestStripMode((m) => {
                    const next: TestStripMode = m === 'off' ? 'exposure' : 'off';
                    if (next !== 'off') {
                      setZoomMode('fit');
                      setPan({ x: 0, y: 0 });
                      showToast('已开启五格试条：点击画面采纳参数');
                    }
                    return next;
                  });
                }}
                data-tooltip={tr(activeUiLang, '五格印相试条（点击画面采纳，导出可保留试条）', '5-Band Darkroom Test Strip')}
              >
                {tr(activeUiLang, '试条', 'Strip')}
              </button>

              {testStripMode !== 'off' && (
                <>
                  <button
                    className="cl-chip-btn is-on"
                    onClick={() => {
                      const order: TestStripMode[] = ['exposure', 'ymc-yellow', 'ymc-magenta', 'contrast'];
                      const cur = order.indexOf(testStripMode);
                      setTestStripMode(order[(cur + 1) % order.length]);
                    }}
                    data-tooltip="切换试条测试维度"
                  >
                    {testStripMode === 'exposure'
                      ? '五格曝光'
                      : testStripMode === 'ymc-yellow'
                      ? '黄蓝滤光'
                      : testStripMode === 'ymc-magenta'
                      ? '品绿滤光'
                      : '反差号数'}
                  </button>
                  <button
                    className="cl-chip-btn is-on"
                    onClick={() => setTestStripDiagonal((v) => !v)}
                    data-tooltip="切换斜切/竖切样式"
                  >
                    {testStripDiagonal ? '斜切' : '竖切'}
                  </button>
                </>
              )}

              <button
                className={`cl-chip-btn ${loupeKeyHeld || loupePinned ? 'is-on' : ''}`}
                onClick={() => {
                  setLoupePinned((prev) => {
                    const next = !prev;
                    if (next) {
                      showToast('蔡司放大镜已开启：鼠标移至照片检视细节');
                    }
                    return next;
                  });
                }}
                disabled={!activePhoto}
                data-tooltip={tr(activeUiLang, '蔡司观片放大镜 (点击锁定或按住 Z 键)', 'Zeiss Optical Loupe (Click or Hold Z)')}
              >
                {tr(activeUiLang, '放大镜', 'Loupe')}
                {loupeKeyHeld || loupePinned ? ` ${loupeMag}×` : ''}
              </button>

              {(loupeKeyHeld || loupePinned) && (
                <button
                  type="button"
                  className="cl-chip-btn is-on"
                  onClick={() => setLoupeMag((m) => (m === 2 ? 4 : 2))}
                  data-tooltip={tr(activeUiLang, '切换放大镜倍率 200% / 400%', 'Switch Loupe 200% / 400%')}
                >
                  {loupeMag === 2 ? '400%' : '200%'}
                </button>
              )}

              <button
                className={`cl-chip-btn ${holdOriginal ? 'is-on' : ''}`}
                onPointerDown={() => setHoldOriginal(true)}
                onPointerUp={() => setHoldOriginal(false)}
                onPointerLeave={() => setHoldOriginal(false)}
                onPointerCancel={() => setHoldOriginal(false)}
                data-tooltip={tr(activeUiLang, '按住对比原图（亦可按住画面或 \\ 键）', 'Hold to view ungraded original (\\)')}
              >
                {tr(activeUiLang, '原片', 'Orig')}
              </button>

              <button
                className="cl-chip-btn"
                onClick={handleResetRecipe}
                data-tooltip={tr(activeUiLang, '重置为原图状态 (Ctrl+Z 撤销)', 'Reset all parameters to original')}
              >
                {tr(activeUiLang, '重置', 'Reset')}
              </button>
            </div>

            <div className="cl-vt-right-anchor">
              <div className="cl-surround-Group" data-tooltip={tr(activeUiLang, '切换背景灰阶', 'Canvas Surround Backdrop')}>
                {(
                  [
                    ['obsidian', tr(activeUiLang, '黑', 'Blk')],
                    ['dark', tr(activeUiLang, '深灰', 'Dark')],
                    ['gray18', '18%'],
                    ['gallery', tr(activeUiLang, '白', 'Wht')],
                  ] as Array<[SurroundTone, string]>
                ).map(([tone, label]) => (
                  <button
                    key={tone}
                    className={`cl-surround-btn ${surround === tone ? 'is-on' : ''}`}
                    onClick={() => setSurround(tone)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                className={`cl-chip-btn cl-dock-toggle-btn ${rightDockOpen ? 'is-on' : ''}`}
                onClick={() => {
                  setRightDockOpen((v) => !v);
                  window.setTimeout(() => recomputeFitScale(), 60);
                }}
                data-tooltip={tr(activeUiLang, '展开/收起右侧精修面板', 'Toggle Inspector Dock')}
              >
                {tr(activeUiLang, '精修', 'Inspect')}
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            className={[
              'cl-canvas-viewport',
              eyedropperMode !== 'off' ||
              localMaskPickMode !== 'off' ||
              maskBrushTool === 'radial-pick' ||
              dbTool === 'radial-pick'
                ? 'is-eyedropper'
                : '',
              spacePressed ||
              (zoomMode === 'custom' &&
                !splitCompare &&
                eyedropperMode === 'off' &&
                localMaskPickMode === 'off' &&
                localMaskBrushMode === 'off' &&
                maskBrushTool === 'off' &&
                dbTool === 'off')
                ? isPanning
                  ? 'is-grabbing'
                  : 'is-grab'
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onWheel={handleViewportWheel}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleViewportDrop(e.dataTransfer.files);
            }}
          >
            {cropModeOpen && (
              <div className="cl-floating-hint">
                <span>
                  {cropRulerActive
                    ? '拉直标尺：沿倾斜海平面或建筑垂线拖拽画线自动扶正'
                    : '拖拽边框或边角调整构图 · 按 Enter 或 C 确认'}
                </span>
                <button
                  type="button"
                  className={cropRulerActive ? 'is-active' : ''}
                  onClick={() => setCropRulerActive((v) => !v)}
                >
                  {cropRulerActive ? '退出标尺' : '拉直标尺'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const order: CropGuideStyle[] = ['thirds', 'golden', 'diagonal'];
                    setCropGuideStyle((cur) => order[(order.indexOf(cur) + 1) % order.length]);
                  }}
                >
                  {cropGuideStyle === 'thirds'
                    ? '九宫格'
                    : cropGuideStyle === 'golden'
                    ? '黄金分割'
                    : '对角线'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCropModeOpen(false);
                    setCropRulerActive(false);
                  }}
                >
                  完成
                </button>
              </div>
            )}

            {holdOriginal && (
              <div className="cl-floating-hint" style={{ pointerEvents: 'none' }}>
                原片对比
              </div>
            )}

            {eyedropperMode !== 'off' && (
              <div className="cl-floating-hint">
                点击画面拾取保留色彩
                <button onClick={() => setEyedropperMode('off')}>完成</button>
              </div>
            )}

            {localMaskPickMode !== 'off' && (
              <div className="cl-floating-hint">
                {localMaskPickMode === 'luma' ? '点击画面吸取目标明度区间' : '点击画面吸取目标色相'}
                <button onClick={() => setLocalMaskPickMode('off')}>取消</button>
              </div>
            )}

            {localMaskBrushMode !== 'off' && (
              <div className="cl-floating-hint">
                {localMaskBrushMode === 'add'
                  ? '蒙版相加画笔 · [ / ] 调半径 · Shift+[ / ] 调羽化'
                  : '蒙版擦除橡皮 · [ / ] 调半径 · Shift+[ / ] 调羽化'}
                <button onClick={() => setLocalMaskBrushMode('off')}>完成</button>
              </div>
            )}

            {maskBrushTool !== 'off' && (
              <div className="cl-floating-hint">
                {maskBrushTool === 'radial-pick'
                  ? '点击画面设置聚光中心'
                  : maskBrushTool === 'erase'
                  ? '擦除画笔：涂抹需转为黑白的区域'
                  : '保留画笔：涂抹需恢复色彩的区域'}
                <button onClick={() => setMaskBrushTool('off')}>退出</button>
              </div>
            )}

            {dbTool !== 'off' && (
              <div className="cl-floating-hint">
                {dbTool === 'radial-pick'
                  ? '点击画面设置径向中心'
                  : dbTool === 'dodge'
                  ? '遮挡提亮笔：涂抹提亮暗部'
                  : '加光压暗笔：涂抹压暗高光'}
                <button onClick={() => setDbTool('off')}>退出</button>
              </div>
            )}

            {spotHealActive && activePhoto && (
              <div className="cl-spot-floating-bar">
                <strong>{tr(activeUiLang, '污点修复 (Q)', 'Spot Heal (Q)')}</strong>
                <button
                  type="button"
                  className={`cl-chip-btn ${spotHealMode === 'heal' ? 'is-on' : ''}`}
                  onClick={() => setSpotHealMode('heal')}
                  data-tooltip="边缘梯度自适应光影融合"
                >
                  {tr(activeUiLang, '智能融合', 'Heal')}
                </button>
                <button
                  type="button"
                  className={`cl-chip-btn ${spotHealMode === 'clone' ? 'is-on' : ''}`}
                  onClick={() => setSpotHealMode('clone')}
                  data-tooltip="像素级原样纹理仿制"
                >
                  {tr(activeUiLang, '纹理仿制', 'Clone')}
                </button>
                <span className="cl-spot-stat">
                  {tr(activeUiLang, '大小', 'Size')} [ / ]: {spotBrushSize}
                </span>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={spotBrushSize}
                  onChange={(e) => setSpotBrushSize(Number(e.target.value))}
                  style={{ width: 68 }}
                />
                <button
                  type="button"
                  className={`cl-chip-btn ${showSpotAnchors ? 'is-on' : ''}`}
                  onClick={() => setShowSpotAnchors((v) => !v)}
                  data-tooltip="显示或隐藏修复圆环 (H)"
                >
                  {tr(activeUiLang, '锚点 (H)', 'Pins (H)')}
                </button>
                <button
                  type="button"
                  className={`cl-chip-btn ${holdOriginal ? 'is-on' : ''}`}
                  onPointerDown={() => setHoldOriginal(true)}
                  onPointerUp={() => setHoldOriginal(false)}
                  onPointerLeave={() => setHoldOriginal(false)}
                  onPointerCancel={() => setHoldOriginal(false)}
                  data-tooltip="按住对比修复前原图 (\)"
                >
                  {tr(activeUiLang, '按住对比', 'Hold Orig')}
                </button>
                {(activePhoto.recipe.spotHeals?.length ?? 0) > 0 && (
                  <>
                    <button
                      type="button"
                      className="cl-chip-btn"
                      onClick={() => {
                        updateActiveRecipe((r) => ({
                          ...r,
                          spotHeals: (r.spotHeals ?? []).slice(0, -1),
                        }));
                        setSelectedSpotId('');
                      }}
                    >
                      {tr(activeUiLang, '撤回上一处', 'Undo Last')}
                    </button>
                    <button
                      type="button"
                      className="cl-chip-btn"
                      onClick={() => {
                        updateActiveRecipe((r) => ({ ...r, spotHeals: [] }));
                        setSelectedSpotId('');
                      }}
                    >
                      {tr(activeUiLang, '清空', 'Clear')} ({activePhoto.recipe.spotHeals!.length})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="cl-chip-btn is-on"
                  onClick={() => setSpotHealActive(false)}
                >
                  {tr(activeUiLang, '完成', 'Done')}
                </button>
              </div>
            )}

            {testStripMode !== 'off' && eyedropperMode === 'off' && maskBrushTool === 'off' && dbTool === 'off' && (
              <div className="cl-floating-hint">
                点击任意一格采纳参数，或直接导出试条
                <button onClick={() => setTestStripMode('off')}>退出</button>
              </div>
            )}

            {toastMessage && (
              <div
                className={`cl-toast-pill ${toastRevealPath && desktopInfo?.allowRevealInOs ? 'has-action' : ''}`}
                role="status"
              >
                <span>{toastMessage}</span>
                {toastRevealPath && desktopInfo?.allowRevealInOs && (
                  <button
                    type="button"
                    className="cl-toast-action-btn"
                    onClick={() => void handleRevealPathInOs(toastRevealPath)}
                  >
                    定位文件
                  </button>
                )}
              </div>
            )}

            {busyMessage && (
              <div className="cl-busy-overlay">
                <div className="cl-busy-box">{busyMessage}</div>
              </div>
            )}

            <div
              className={`cl-canvas-transform-stage ${isSpringZoom && !isPanning ? 'is-spring' : ''}`}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${activeScale})`,
              }}
            >
              <canvas
                ref={displayCanvasRef}
                className="cl-main-canvas-zoomable"
                style={
                  !spacePressed &&
                  (spotHealActive ||
                    localMaskBrushMode === 'add' ||
                    localMaskBrushMode === 'erase' ||
                    dbTool === 'dodge' ||
                    dbTool === 'burn' ||
                    maskBrushTool === 'erase' ||
                    maskBrushTool === 'keep')
                    ? { cursor: 'none' }
                    : splitCompare &&
                      testStripMode === 'off' &&
                      zoomMode === 'fit' &&
                      eyedropperMode === 'off' &&
                      localMaskPickMode === 'off' &&
                      maskBrushTool === 'off' &&
                      dbTool === 'off' &&
                      !spacePressed
                    ? { cursor: splitAxis === 'vertical' ? 'ns-resize' : 'ew-resize' }
                    : testStripMode !== 'off' &&
                      zoomMode === 'fit' &&
                      eyedropperMode === 'off' &&
                      localMaskPickMode === 'off' &&
                      maskBrushTool === 'off' &&
                      dbTool === 'off' &&
                      !spacePressed
                    ? { cursor: 'pointer' }
                    : undefined
                }
                onDoubleClick={handleCanvasDoubleClick}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onLostPointerCapture={handleCanvasPointerUp}
                onPointerLeave={() =>
                  setBrushPointer((prev) => (prev.visible ? { ...prev, visible: false } : prev))
                }
              />
              {cropModeOpen && activePhoto && recipe && (() => {
                const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
                const geom = recipe.geometry ?? createDefaultGeometryConfig();
                const up = getUprightDimensions(srcW, srcH, geom.rotate90);
                return (
                  <CropStageOverlay
                    geometry={geom}
                    uprightAspect={up.aspect}
                    displayScale={activeScale}
                    rulerActive={cropRulerActive}
                    guideStyle={cropGuideStyle}
                    isRotatingSlider={isAdjustingStraighten}
                    onChangeGeometry={updateActiveGeometry}
                    onFinishRuler={(delta) => {
                      setCropRulerActive(false);
                      showToast(`已自动校正水平 (${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°)`);
                    }}
                  />
                );
              })()}
              {spotHealActive && !cropModeOpen && !holdOriginal && activePhoto && recipe && (() => {
                const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
                return (
                  <SpotHealStageOverlay
                    active={spotHealActive}
                    showAnchors={showSpotAnchors}
                    spots={recipe.spotHeals ?? []}
                    selectedSpotId={selectedSpotId}
                    srcW={srcW}
                    srcH={srcH}
                    geometry={recipe.geometry}
                    displayScale={activeScale}
                    brushRadiusNorm={spotRadiusNorm}
                    brushFeather={spotBrushFeather}
                    pointerX={brushPointer.x}
                    pointerY={brushPointer.y}
                    pointerVisible={brushPointer.visible && !spacePressed}
                    uiLanguage={activeUiLang}
                    onSelectSpot={setSelectedSpotId}
                    onMoveSpot={(id, patch) => {
                      updateActiveRecipe((r) => ({
                        ...r,
                        spotHeals: (r.spotHeals ?? []).map((s) =>
                          s.id === id ? { ...s, ...patch } : s
                        ),
                      }));
                    }}
                    onDeleteSpot={(id) => {
                      updateActiveRecipe((r) => ({
                        ...r,
                        spotHeals: (r.spotHeals ?? []).filter((s) => s.id !== id),
                      }));
                      if (selectedSpotId === id) setSelectedSpotId('');
                    }}
                  />
                );
              })()}
              {!cropModeOpen && !spotHealActive && !holdOriginal && activePhoto && recipe && (() => {
                const { srcW, srcH } = getActivePhotoSourceDims(activePhoto);
                const geom = recipe.geometry ?? createDefaultGeometryConfig();
                const cropDims = getCroppedOutputDimensions(srcW, srcH, geom, false);
                const photoAspect = cropDims.width / Math.max(1, cropDims.height);
                const cropZoomFactor = 1 / Math.max(0.15, Math.min(geom.cropW, geom.cropH));

                const isInteractiveUnframed =
                  eyedropperMode !== 'off' ||
                  localMaskPickMode !== 'off' ||
                  localMaskBrushMode !== 'off' ||
                  maskBrushTool !== 'off' ||
                  dbTool !== 'off';

                const overlayPhotoRect =
                  isInteractiveUnframed || !frame?.enabled
                    ? { x: 0, y: 0, w: 1, h: 1 }
                    : framedPhotoRect;

                let brushReticle: BrushReticleState = {
                  active: false,
                  kind: 'add',
                  radiusMinSideNorm: 0.08,
                  innerCoreRatio: 0.4,
                  pointerX: brushPointer.x,
                  pointerY: brushPointer.y,
                  visible: brushPointer.visible,
                };

                if (!spacePressed) {
                  if (localMaskBrushMode === 'add' || localMaskBrushMode === 'erase') {
                    brushReticle = {
                      active: true,
                      kind: localMaskBrushMode,
                      radiusMinSideNorm: (localBrushSize / 100) * 0.24,
                      innerCoreRatio: Math.max(0.06, 1 - (localBrushFeather / 100) * 0.90),
                      pointerX: brushPointer.x,
                      pointerY: brushPointer.y,
                      visible: brushPointer.visible,
                    };
                  } else if (dbTool === 'dodge' || dbTool === 'burn') {
                    brushReticle = {
                      active: true,
                      kind: dbTool,
                      radiusMinSideNorm: (dbBrushSize / 100) * 0.24 * cropZoomFactor,
                      innerCoreRatio: 0.22,
                      pointerX: brushPointer.x,
                      pointerY: brushPointer.y,
                      visible: brushPointer.visible,
                    };
                  } else if (maskBrushTool === 'erase' || maskBrushTool === 'keep') {
                    brushReticle = {
                      active: true,
                      kind: maskBrushTool === 'erase' ? 'erase' : 'add',
                      radiusMinSideNorm: (brushSize / 100) * 0.22 * cropZoomFactor,
                      innerCoreRatio: Math.max(0.08, 1 - (brushSoftness / 100) * 0.88),
                      pointerX: brushPointer.x,
                      pointerY: brushPointer.y,
                      visible: brushPointer.visible,
                    };
                  }
                }

                const handlesAllowed = showOnCanvasHandles && testStripMode === 'off' && !splitCompare;

                return (
                  <DirectManipulationOverlay
                    photoRect={overlayPhotoRect}
                    photoAspect={photoAspect}
                    displayScale={activeScale}
                    brushReticle={brushReticle}
                    activeLocalMask={inspectorTab === 'masking' ? activeLocalMask : null}
                    showLocalMaskHandles={handlesAllowed && inspectorTab === 'masking'}
                    onUpdateLocalMask={updateActiveLocalMask}
                    gndVisible={
                      handlesAllowed &&
                      inspectorTab === 'develop' &&
                      Boolean(recipe.dodgeBurn?.enabled && recipe.dodgeBurn?.gndEnabled)
                    }
                    gndSliderActive={gndSliderActive}
                    dodgeBurn={recipe.dodgeBurn ?? null}
                    onUpdateDodgeBurn={(updater) => {
                      pulseGndHandle();
                      updateActiveRecipe((r) => ({
                        ...r,
                        dodgeBurn: updater(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                      }));
                    }}
                    tiltVisible={
                      handlesAllowed &&
                      inspectorTab === 'optics' &&
                      (recipe.tiltShiftAmount ?? 0) > 0
                    }
                    tiltSliderActive={tiltSliderActive}
                    tiltShiftY={recipe.tiltShiftY ?? 50}
                    tiltShiftWidth={recipe.tiltShiftWidth ?? 26}
                    tiltShiftAngle={recipe.tiltShiftAngle ?? 0}
                    onUpdateTiltShift={(patch) => {
                      pulseTiltHandle();
                      updateActiveRecipe((r) => ({ ...r, ...patch }));
                    }}
                  />
                );
              })()}
            </div>

            <OpticalLoupeOverlay
              active={(loupeKeyHeld || loupePinned) && !cropModeOpen}
              magnification={loupeMag}
              viewportRef={viewportRef}
              sourceCanvasRef={displayCanvasRef}
              renderTick={canvasRenderTick}
              onToggleMagnification={() => setLoupeMag((m) => (m === 2 ? 4 : 2))}
            />
          </div>

          {/* Workspace Culling Header (shown when Folder Workspace is open or multiple photos loaded) */}
          {(Boolean(workspaceFolderPath) || photos.length > 1) && (
            <div className="cl-workspace-bar">
              <div className="cl-ws-info">
                <span className="cl-ws-badge">
                  {workspaceFolderPath ? `工作区: ${workspaceFolderName}` : '胶片条'}
                </span>
                <span className="cl-ws-count">
                  {filteredFilmstripPhotos.length}/{photos.length} 张
                </span>
                {sessionSavedAt && (
                  <span className="cl-ws-saved" data-tooltip="工程与调色记录已自动存盘">
                    已存盘 {sessionSavedAt}
                  </span>
                )}
                {workspaceFolderPath && (
                  <button
                    type="button"
                    className="cl-ws-link"
                    onClick={() => void apiOpenFolderInOs(workspaceFolderPath).catch(() => {})}
                    data-tooltip="在系统文件管理器中打开"
                  >
                    打开目录
                  </button>
                )}
                <button
                  type="button"
                  className="cl-ws-link"
                  onClick={() => setLightboxOpen(true)}
                  data-tooltip="打开全屏接触灯箱挑片墙 (G)"
                >
                  灯箱挑片 (G)
                </button>
                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="cl-ws-link"
                      onClick={() => {
                        if (!activePhoto) return;
                        const curIdx = Math.max(
                          0,
                          filteredFilmstripPhotos.findIndex((p) => p.id === activePhoto.id)
                        );
                        const nextCand =
                          filteredFilmstripPhotos[(curIdx + 1) % filteredFilmstripPhotos.length] ??
                          photos.find((p) => p.id !== activePhoto.id);
                        if (nextCand && nextCand.id !== activePhoto.id) {
                          setCompareCandidateId(nextCand.id);
                          setDualCompareOpen(true);
                        }
                      }}
                      data-tooltip="进入双图同屏焦点比对 (X)"
                    >
                      双图比对 (X)
                    </button>
                    <button
                      type="button"
                      className="cl-ws-link"
                      onClick={handleOpenSelectiveSyncModal}
                      data-tooltip="选择性参数批量同步 (Ctrl+Shift+S)"
                    >
                      批量同步
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="cl-ws-link"
                  onClick={() => void handleCloseWorkspaceOrClear()}
                  data-tooltip={workspaceFolderPath ? '退出当前文件夹工作区' : '清空当前胶片条'}
                >
                  {workspaceFolderPath ? '关闭工作区' : '清空'}
                </button>
              </div>

              <div className="cl-ws-controls">
                {activePhoto && (
                  <div className="cl-cull-active-group">
                    <button
                      type="button"
                      className={`cl-cull-pick-btn ${activePhoto.picked ? 'is-picked' : ''}`}
                      onClick={() => togglePhotoPick(activePhoto.id)}
                      data-tooltip="标记精选旗标 (快捷键 P)"
                    >
                      <svg viewBox="0 0 14 14" width="11" height="11" fill={activePhoto.picked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4">
                        <path d="M3 1.8v10.4M3 2.2h7.6l-2.1 2.7 2.1 2.7H3" />
                      </svg>
                      <span>精选</span>
                    </button>
                    <div className="cl-cull-stars" data-tooltip="星级挑片 (快捷键 1-5, 0 清零)">
                      {[1, 2, 3, 4, 5].map((st) => {
                        const filled = (activePhoto.rating ?? 0) >= st;
                        return (
                          <button
                            key={st}
                            type="button"
                            className={`cl-star-btn ${filled ? 'is-on' : ''}`}
                            onClick={() => setPhotoRating(st, activePhoto.id)}
                            aria-label={`${st}星`}
                          >
                            <svg viewBox="0 0 14 14" width="11" height="11" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3">
                              <path d="M7 1.5l1.65 3.35 3.7.54-2.68 2.61.63 3.68L7 9.94l-3.3 1.74.63-3.68L1.65 5.39l3.7-.54L7 1.5Z" />
                            </svg>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="cl-ws-filters">
                  {(
                    [
                      ['all', '全部'],
                      ['picked', '精选'],
                      ['rated3', '3星+'],
                      ['edited', '已精修'],
                      ['raw', 'RAW'],
                    ] as Array<[FilmstripFilterMode, string]>
                  ).map(([fid, label]) => (
                    <button
                      key={fid}
                      type="button"
                      className={`cl-ws-filter-pill ${filmstripFilter === fid ? 'is-active' : ''}`}
                      onClick={() => setFilmstripFilter(fid)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Filmstrip */}
          <div className="cl-filmstrip">
            <div className="cl-filmstrip-track">
              {filteredFilmstripPhotos.length === 0 && photos.length > 0 ? (
                <div className="cl-filmstrip-empty">
                  <span>当前筛选条件下无匹配底片</span>
                  <button type="button" className="cl-btn" onClick={() => setFilmstripFilter('all')}>
                    显示全部 ({photos.length})
                  </button>
                </div>
              ) : (
                filteredFilmstripPhotos.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`cl-thumb-card ${p.id === activePhoto?.id ? 'is-active' : ''} ${
                      p.picked ? 'is-picked' : ''
                    }`}
                    onClick={() => setActivePhotoId(p.id)}
                  >
                    <span className="cl-thumb-frame-no" aria-hidden="true">
                      {String(idx + 1).padStart(2, '0')}A
                    </span>
                    <img src={p.imageUrl} alt={p.meta.filename} loading="lazy" />
                    <button
                      type="button"
                      className={`cl-thumb-pick ${p.picked ? 'is-on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePhotoPick(p.id);
                      }}
                      data-tooltip="标记精选 (P)"
                    >
                      <svg viewBox="0 0 14 14" width="10" height="10" fill={p.picked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5">
                        <path d="M3 1.8v10.4M3 2.2h7.6l-2.1 2.7 2.1 2.7H3" />
                      </svg>
                    </button>
                    {(p.rating ?? 0) > 0 && (
                      <span className="cl-thumb-rating">{p.rating}</span>
                    )}
                    <div className="cl-thumb-meta">
                      <span className="cl-thumb-name">{p.meta.filename}</span>
                      <span className="cl-thumb-tags">
                        {p.meta.isRaw && <em>RAW</em>}
                        {!isGeometryIdentity(p.recipe.geometry) && <em>裁切</em>}
                        {(p.recipe.spotHeals?.length ?? 0) > 0 && <em>祛斑</em>}
                        {p.recipe.spectral?.enabled && <em>光谱</em>}
                        {p.recipe.localMasks?.some((m) => m.enabled) && <em>蒙版</em>}
                        {p.recipe.dodgeBurn?.enabled && <em>遮烧</em>}
                        {p.recipe.selective.enabled && <em>留色</em>}
                        {p.frame.enabled && <em>画框</em>}
                        {p.frame.watermarkEnabled && <em>水印</em>}
                      </span>
                    </div>
                    {!workspaceFolderPath && photos.length > 1 && (
                      <button
                        className="cl-thumb-remove"
                        onClick={(e) => {
                          e.stopPropagation();
                          delete historyMapRef.current[p.id];
                          setPhotos((prev) => {
                            const idx = prev.findIndex((item) => item.id === p.id);
                            const next = prev.filter((item) => item.id !== p.id);
                            if (p.id === activePhoto?.id && next.length > 0) {
                              const fallback = next[Math.min(Math.max(0, idx), next.length - 1)];
                              setActivePhotoId(fallback.id);
                              uploadedTextureKeyRef.current = '';
                            }
                            return next;
                          });
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))
              )}
              {!workspaceFolderPath && (
                <button className="cl-thumb-add" onClick={() => fileInputRef.current?.click()}>
                  + 添加底片
                </button>
              )}
            </div>
          </div>

          {/* Responsive Narrow/Mobile Bottom Mode Bar (visible <= 860px) */}
          <div className="cl-mobile-dock-bar">
            <button
              className={`cl-mobile-dock-btn ${mobilePane === 'library' ? 'is-active' : ''}`}
              onClick={() => {
                setMobilePane('library');
                window.setTimeout(() => recomputeFitScale(), 60);
              }}
            >
              潜影色典库
            </button>
            <button
              className={`cl-mobile-dock-btn ${mobilePane === 'inspector' ? 'is-active' : ''}`}
              onClick={() => {
                setMobilePane('inspector');
                window.setTimeout(() => recomputeFitScale(), 60);
              }}
            >
              六维精修台
            </button>
            <button
              className={`cl-mobile-dock-btn ${mobilePane === 'canvas' ? 'is-active' : ''}`}
              onClick={() => {
                setMobilePane('canvas');
                window.setTimeout(() => recomputeFitScale(), 60);
              }}
            >
              全屏看片
            </button>
          </div>
        </main>

        {/* ---------- RIGHT PANE: PRECISION COLORIST & FRAME INSPECTOR ---------- */}
        <aside className="cl-right-dock">
          <LiveHistogram
            data={liveHist}
            mode={scopeMode}
            studioTheme={activeStudioTheme}
            uiLanguage={activeUiLang}
            onModeChange={setScopeMode}
          />

          {/* Multi-Version Snapshots Strip */}
          {activePhoto && (
            <div className="cl-snapshots-bar">
              <div className="cl-snapshots-head">
                <span>
                  {tr(activeUiLang, '调色版本快照', 'Snapshots')} ({activePhoto.snapshots.length})
                </span>
                <button className="cl-mini-link" onClick={handleCreateSnapshot}>
                  {tr(activeUiLang, '+ 记录当前快照', '+ New Snapshot')}
                </button>
              </div>
              {activePhoto.snapshots.length > 0 && (
                <div className="cl-snapshots-list">
                  {activePhoto.snapshots.map((sn) => (
                    <div key={sn.id} className="cl-snap-pill">
                      <button onClick={() => handleApplySnapshot(sn)} data-tooltip={`切换至 ${sn.name} (${sn.time})`}>
                        {sn.name}
                      </button>
                      <span
                        onClick={() =>
                          setPhotos((prev) =>
                            prev.map((p) =>
                              p.id === activePhoto.id
                                ? { ...p, snapshots: p.snapshots.filter((s) => s.id !== sn.id) }
                                : p
                            )
                          )
                        }
                      >
                        ×
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="cl-inspector-tabs" data-tour="inspector-tabs">
            {(
              ['develop', 'spectral', 'masking', 'selective', 'optics', 'frame'] as InspectorTab[]
            ).map((id) => {
              const label = INSPECTOR_TAB_I18N[id][activeUiLang === 'en' ? 1 : 0];
              const hasDot =
                (id === 'spectral' && Boolean(recipe?.spectral?.enabled)) ||
                (id === 'masking' && Boolean(recipe?.localMasks?.some((m) => m.enabled))) ||
                (id === 'selective' && Boolean(recipe?.selective?.enabled));
              return (
                <button
                  key={id}
                  className={`cl-insp-tab ${inspectorTab === id ? 'is-active' : ''} ${
                    hasDot ? 'has-dot' : ''
                  }`}
                  onClick={() => {
                    if (id !== 'masking') {
                      setLocalMaskBrushMode('off');
                      setLocalMaskPickMode('off');
                    } else {
                      setEyedropperMode('off');
                      setMaskBrushTool('off');
                      setDbTool('off');
                    }
                    setInspectorTab(id);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {recipe && frame && activePhoto && (
            <div className="cl-inspector-scroll">
              {/* ==================== TAB 1: DEVELOP & CURVES ==================== */}
              {inspectorTab === 'develop' && (
                <>
                  {(() => {
                    const geom = recipe.geometry ?? createDefaultGeometryConfig();
                    const geomDirty = !isGeometryIdentity(geom);
                    const canFlipAspect =
                      geom.aspectPreset !== 'free' && geom.aspectPreset !== '1:1';
                    return (
                      <section className="cl-panel-section">
                        <div className="cl-section-title">
                          <span>二次构图与水平校正</span>
                          <div style={{ display: 'flex', gap: 10 }}>
                            {geomDirty && (
                              <button
                                type="button"
                                className="cl-mini-link"
                                onClick={() => {
                                  updateActiveGeometry(() => createDefaultGeometryConfig());
                                  setCropRulerActive(false);
                                }}
                              >
                                归零
                              </button>
                            )}
                            <button
                              type="button"
                              className="cl-mini-link"
                              onClick={handleToggleCropMode}
                            >
                              {cropModeOpen ? '完成裁剪 (Enter)' : '画布裁剪 (C)'}
                            </button>
                          </div>
                        </div>

                        <div className="cl-geom-action-bar">
                          <button
                            type="button"
                            className="cl-btn cl-geom-btn"
                            onClick={() => handleRotate90(-1)}
                            data-tooltip="逆时针旋转 90°"
                          >
                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.45">
                              <path d="M5.5 3.5H3v2.5M3.3 5.8a5.5 5.5 0 1 1-.3 3.2" />
                            </svg>
                            <span>左 90°</span>
                          </button>
                          <button
                            type="button"
                            className="cl-btn cl-geom-btn"
                            onClick={() => handleRotate90(1)}
                            data-tooltip="顺时针旋转 90°"
                          >
                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.45">
                              <path d="M10.5 3.5H13v2.5M12.7 5.8a5.5 5.5 0 1 0 .3 3.2" />
                            </svg>
                            <span>右 90°</span>
                          </button>
                          <button
                            type="button"
                            className={`cl-btn cl-geom-btn ${geom.flipH ? 'cl-btn-accent' : ''}`}
                            onClick={() => updateActiveGeometry((g) => ({ ...g, flipH: !g.flipH }))}
                            data-tooltip="水平镜像翻转"
                          >
                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4">
                              <path d="M8 2v12M2.5 5l3.5 3-3.5 3V5ZM13.5 5 10 8l3.5 3V5Z" />
                            </svg>
                            <span>水平</span>
                          </button>
                          <button
                            type="button"
                            className={`cl-btn cl-geom-btn ${geom.flipV ? 'cl-btn-accent' : ''}`}
                            onClick={() => updateActiveGeometry((g) => ({ ...g, flipV: !g.flipV }))}
                            data-tooltip="垂直镜像翻转"
                          >
                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4">
                              <path d="M2 8h12M5 2.5 8 6l3-3.5H5ZM5 13.5 8 10l3 3.5H5Z" />
                            </svg>
                            <span>垂直</span>
                          </button>
                        </div>

                        <div className="cl-geom-ruler-row">
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <PrecisionSlider
                              label="水平旋转校正 Angle"
                              value={geom.straighten}
                              min={-45}
                              max={45}
                              step={0.1}
                              decimals={1}
                              defaultValue={0}
                              unit="°"
                              variant="vernier"
                              onChange={handleStraightenSliderChange}
                            />
                          </div>
                          <button
                            type="button"
                            className={`cl-btn cl-ruler-trigger ${cropRulerActive ? 'cl-btn-gold' : ''}`}
                            onClick={() => {
                              if (!cropModeOpen) {
                                handleToggleCropMode();
                                setCropRulerActive(true);
                              } else {
                                setCropRulerActive((v) => !v);
                              }
                            }}
                            data-tooltip="在画面画线自动扶正海平面或垂线"
                          >
                            标尺拉直
                          </button>
                        </div>

                        <div className="cl-crop-aspect-head">
                          <span className="cl-group-label" style={{ margin: 0 }}>画幅比例</span>
                          {canFlipAspect && (
                            <button
                              type="button"
                              className="cl-mini-link"
                              onClick={handleFlipCropOrientation}
                              data-tooltip="切换横向/竖向裁切框"
                            >
                              {geom.aspectPortrait ? '当前：竖幅 (切为横幅)' : '当前：横幅 (切为竖幅)'}
                            </button>
                          )}
                        </div>
                        <div className="cl-crop-aspect-grid">
                          {CROP_ASPECT_PRESETS.map((pr) => (
                            <button
                              key={pr.id}
                              type="button"
                              className={`cl-crop-aspect-pill ${
                                geom.aspectPreset === pr.id ? 'is-active' : ''
                              }`}
                              onClick={() => handleSelectCropPreset(pr.id)}
                            >
                              {pr.label}
                            </button>
                          ))}
                        </div>
                      </section>
                    );
                  })()}

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>白平衡与曝光校准</span>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          className="cl-mini-link"
                          onClick={() =>
                            updateActiveRecipe((r) => ({ ...r, exposure: 0, temperature: 0, tint: 0 }))
                          }
                        >
                          归零
                        </button>
                        <button className="cl-mini-link" onClick={handleAutoPhotometry}>
                          自动测光归一
                        </button>
                      </div>
                    </div>
                    <PrecisionSlider
                      label="曝光补偿 Exposure"
                      value={recipe.exposure}
                      min={-3}
                      max={3}
                      step={0.05}
                      decimals={2}
                      unit=" EV"
                      variant="vernier"
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, exposure: v }))}
                    />
                    <PrecisionSlider
                      label="色温偏移 Temp"
                      value={recipe.temperature}
                      min={-100}
                      max={100}
                      variant="vernier"
                      trackStyle="kelvin"
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, temperature: v }))}
                    />
                    <PrecisionSlider
                      label="色调偏移 Tint"
                      value={recipe.tint}
                      min={-100}
                      max={100}
                      variant="vernier"
                      trackStyle="tint"
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, tint: v }))}
                    />
                  </section>

                  {/* 16-BIT SCENE-LINEAR DARKROOM DODGING & BURNING */}
                  {(() => {
                    const db = recipe.dodgeBurn ?? createDefaultDodgeBurnConfig();
                    return (
                      <section className="cl-panel-section">
                        <div className="cl-section-title">
                          <span>暗房局部遮挡与加光 (Dodge &amp; Burn)</span>
                          <label className="cl-switch-label" data-tooltip="线性空间局部提亮与压暗">
                            <input
                              type="checkbox"
                              checked={db.enabled}
                              onChange={(e) => {
                                if (!e.target.checked) setDbTool('off');
                                updateActiveRecipe((r) => ({
                                  ...r,
                                  dodgeBurn: {
                                    ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                    enabled: e.target.checked,
                                  },
                                }));
                              }}
                            />
                            <span>{db.enabled ? '已启用' : '开启遮烧'}</span>
                          </label>
                        </div>

                        {/* Layer 1: Soft Dodge & Burn Hand Brush */}
                        <div className="cl-db-subbox">
                          <div className="cl-db-subhead">
                            <span>柔边分区手绘遮烧笔</span>
                            <label className="cl-toggle-inline">
                              <input
                                type="checkbox"
                                checked={db.brushEnabled}
                                onChange={(e) =>
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      enabled: e.target.checked ? true : (r.dodgeBurn?.enabled ?? false),
                                      brushEnabled: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              <span>手绘层生效</span>
                            </label>
                          </div>
                          <div className="cl-selective-tools">
                            <button
                              className={`cl-btn cl-btn-full ${dbTool === 'dodge' ? 'cl-btn-accent' : ''}`}
                              onClick={() => {
                                setEyedropperMode('off');
                                setMaskBrushTool('off');
                                setLocalMaskBrushMode('off');
                                setLocalMaskPickMode('off');
                                setDbTool(dbTool === 'dodge' ? 'off' : 'dodge');
                              }}
                              data-tooltip="局部提亮暗部 ([ / ] 调半径)"
                            >
                              遮挡提亮 (Dodge)
                            </button>
                            <button
                              className={`cl-btn cl-btn-full ${dbTool === 'burn' ? 'cl-btn-accent' : ''}`}
                              onClick={() => {
                                setEyedropperMode('off');
                                setMaskBrushTool('off');
                                setLocalMaskBrushMode('off');
                                setLocalMaskPickMode('off');
                                setDbTool(dbTool === 'burn' ? 'off' : 'burn');
                              }}
                              data-tooltip="局部压暗高光 ([ / ] 调半径)"
                            >
                              加光压暗 (Burn)
                            </button>
                          </div>
                          <PrecisionSlider
                            label="画笔口径 Brush Size"
                            value={dbBrushSize}
                            min={6}
                            max={100}
                            defaultValue={42}
                            showPlus={false}
                            onChange={setDbBrushSize}
                          />
                          <PrecisionSlider
                            label="单次曝光剂量 Flow"
                            value={dbBrushStrength}
                            min={5}
                            max={100}
                            defaultValue={35}
                            unit="%"
                            showPlus={false}
                            onChange={setDbBrushStrength}
                          />
                          {activePhoto.dodgeBurnCanvas && (
                            <button
                              className="cl-btn cl-btn-full"
                              style={{ marginTop: 4 }}
                              onClick={() => {
                                setDbTool('off');
                                setPhotos((prev) =>
                                  prev.map((p) =>
                                    p.id === activePhoto.id
                                      ? {
                                          ...p,
                                          dodgeBurnCanvas: undefined,
                                          dodgeBurnVersion: (p.dodgeBurnVersion ?? 0) + 1,
                                        }
                                      : p
                                  )
                                );
                                showToast('已清空手绘遮烧');
                              }}
                            >
                              清空手绘遮烧涂层
                            </button>
                          )}
                        </div>

                        {/* Layer 2: Optical Linear GND Filter */}
                        <div className="cl-db-subbox">
                          <div className="cl-db-subhead">
                            <span>GND 光学中灰渐变镜 (天空压光)</span>
                            <label className="cl-toggle-inline">
                              <input
                                type="checkbox"
                                checked={db.gndEnabled}
                                onChange={(e) => {
                                  if (e.target.checked) pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      enabled: e.target.checked ? true : (r.dodgeBurn?.enabled ?? false),
                                      gndEnabled: e.target.checked,
                                    },
                                  }));
                                }}
                              />
                              <span>启用 GND</span>
                            </label>
                          </div>
                          {db.gndEnabled && (
                            <>
                              <PrecisionSlider
                                label="渐变压光档位 Stops"
                                value={db.gndStops}
                                min={-3.0}
                                max={2.0}
                                step={0.05}
                                decimals={2}
                                defaultValue={-1.0}
                                unit=" EV"
                                onChange={(v) => {
                                  pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      enabled: true,
                                      gndEnabled: true,
                                      gndStops: v,
                                    },
                                  }));
                                }}
                              />
                              <PrecisionSlider
                                label="地平线分界位置 Horizon"
                                value={db.gndPosition}
                                min={5}
                                max={95}
                                defaultValue={42}
                                unit="%"
                                showPlus={false}
                                onChange={(v) => {
                                  pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      gndPosition: v,
                                    },
                                  }));
                                }}
                              />
                              <PrecisionSlider
                                label="软边/硬边过渡 Feather"
                                value={db.gndSoftness}
                                min={2}
                                max={90}
                                defaultValue={45}
                                unit="%"
                                showPlus={false}
                                onChange={(v) => {
                                  pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      gndSoftness: v,
                                    },
                                  }));
                                }}
                              />
                              <PrecisionSlider
                                label="滤镜架旋转角 Angle"
                                value={db.gndAngle}
                                min={-90}
                                max={90}
                                defaultValue={0}
                                unit="°"
                                onChange={(v) => {
                                  pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      gndAngle: v,
                                    },
                                  }));
                                }}
                              />
                              <PrecisionSlider
                                label="落日琥珀/冷蓝染色 Tint"
                                value={db.gndWarmth}
                                min={-60}
                                max={60}
                                defaultValue={0}
                                trackStyle="kelvin"
                                onChange={(v) => {
                                  pulseGndHandle();
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      gndWarmth: v,
                                    },
                                  }));
                                }}
                              />
                            </>
                          )}
                        </div>

                        {/* Layer 3: Radial Spotlight / Edge Burn */}
                        <div className="cl-db-subbox">
                          <div className="cl-db-subhead">
                            <span>径向追光 / 四周加光压暗</span>
                            <label className="cl-toggle-inline">
                              <input
                                type="checkbox"
                                checked={db.radialEnabled}
                                onChange={(e) =>
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      enabled: e.target.checked ? true : (r.dodgeBurn?.enabled ?? false),
                                      radialEnabled: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              <span>启用径向</span>
                            </label>
                          </div>
                          {db.radialEnabled && (
                            <>
                              <button
                                className={`cl-btn cl-btn-full ${dbTool === 'radial-pick' ? 'cl-btn-accent' : ''}`}
                                style={{ marginBottom: 6 }}
                                onClick={() => {
                                  setEyedropperMode('off');
                                  setMaskBrushTool('off');
                                  setDbTool(dbTool === 'radial-pick' ? 'off' : 'radial-pick');
                                }}
                              >
                                点击画面定位径向光心
                              </button>
                              <PrecisionSlider
                                label="径向曝光补偿 Stops"
                                value={db.radialStops}
                                min={-2.5}
                                max={2.5}
                                step={0.05}
                                decimals={2}
                                defaultValue={0.65}
                                unit=" EV"
                                onChange={(v) =>
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      enabled: true,
                                      radialEnabled: true,
                                      radialStops: v,
                                    },
                                  }))
                                }
                              />
                              <PrecisionSlider
                                label="核心受光内径 Inner"
                                value={db.radialInner}
                                min={4}
                                max={85}
                                defaultValue={18}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      radialInner: v,
                                    },
                                  }))
                                }
                              />
                              <PrecisionSlider
                                label="柔化衰减外径 Outer"
                                value={db.radialOuter}
                                min={15}
                                max={125}
                                defaultValue={62}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveRecipe((r) => ({
                                    ...r,
                                    dodgeBurn: {
                                      ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                      radialOuter: v,
                                    },
                                  }))
                                }
                              />
                              <label className="cl-toggle-row">
                                <input
                                  type="checkbox"
                                  checked={db.radialInvert}
                                  onChange={(e) =>
                                    updateActiveRecipe((r) => ({
                                      ...r,
                                      dodgeBurn: {
                                        ...(r.dodgeBurn ?? createDefaultDodgeBurnConfig()),
                                        radialInvert: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                                <span>反向作用于四周</span>
                              </label>
                            </>
                          )}
                        </div>
                      </section>
                    );
                  })()}

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>交互式四通道自由样条曲线</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({ ...r, curves: createIdentityCurves() }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <ToneCurveEditor
                      curves={recipe.curves}
                      histogram={liveHist}
                      studioTheme={activeStudioTheme}
                      onChange={(nextCurves) =>
                        updateActiveRecipe((r) => ({ ...r, curves: nextCurves }))
                      }
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>分区动态范围 (16F OKLab Zone)</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            contrast: 0,
                            highlights: 0,
                            shadows: 0,
                            whites: 0,
                            blacks: 0,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="对比度 Contrast"
                      value={recipe.contrast}
                      min={-100}
                      max={100}
                      variant="vernier"
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, contrast: v }))}
                    />
                    <PrecisionSlider
                      label="高光滚降 Highlights"
                      value={recipe.highlights}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, highlights: v }))}
                    />
                    <PrecisionSlider
                      label="阴影恢复 Shadows"
                      value={recipe.shadows}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, shadows: v }))}
                    />
                    <PrecisionSlider
                      label="白场界限 Whites"
                      value={recipe.whites}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, whites: v }))}
                    />
                    <PrecisionSlider
                      label="黑场密度 Blacks"
                      value={recipe.blacks}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, blacks: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>胶片特征密度参数与人像肤色锁</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            skinProtection: 0,
                            toe: 0,
                            shoulder: 0,
                            matteFade: 0,
                            clarity: 0,
                            vibrance: 0,
                            saturation: 0,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="人像肤色相角保护 Skin Lock"
                      value={recipe.skinProtection}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, skinProtection: v }))}
                    />
                    <PrecisionSlider
                      label="暗部趾部压缩 Toe"
                      value={recipe.toe}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, toe: v }))}
                    />
                    <PrecisionSlider
                      label="高光肩部软化 Shoulder"
                      value={recipe.shoulder}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, shoulder: v }))}
                    />
                    <PrecisionSlider
                      label="相纸灰雾黑位 Matte"
                      value={recipe.matteFade}
                      min={0}
                      max={40}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, matteFade: v }))}
                    />
                    <PrecisionSlider
                      label="光学微反差 Clarity"
                      value={recipe.clarity}
                      min={-50}
                      max={100}
                      defaultValue={0}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, clarity: v }))}
                    />
                    <PrecisionSlider
                      label="自然饱和度 Vibrance"
                      value={recipe.vibrance}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, vibrance: v }))}
                    />
                    <PrecisionSlider
                      label="全局彩度 Saturation"
                      value={recipe.saturation}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, saturation: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>光学锐化、高感降噪与去雾</span>
                      <button
                        type="button"
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            dehaze: 0,
                            sharpenAmount: 0,
                            sharpenRadius: 1.0,
                            sharpenMasking: 25,
                            lumaDenoise: 0,
                            chromaDenoise: 0,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="大气去雾 Dehaze"
                      value={recipe.dehaze ?? 0}
                      min={-50}
                      max={100}
                      defaultValue={0}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, dehaze: v }))}
                    />
                    <PrecisionSlider
                      label="光学锐化 Sharpen"
                      value={recipe.sharpenAmount ?? 0}
                      min={0}
                      max={150}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, sharpenAmount: v }))}
                    />
                    {(recipe.sharpenAmount ?? 0) > 0 && (
                      <>
                        <PrecisionSlider
                          label="锐化半径 Radius"
                          value={recipe.sharpenRadius ?? 1.0}
                          min={0.5}
                          max={3.0}
                          step={0.1}
                          decimals={1}
                          defaultValue={1.0}
                          unit=" px"
                          showPlus={false}
                          onChange={(v) => updateActiveRecipe((r) => ({ ...r, sharpenRadius: v }))}
                        />
                        <PrecisionSlider
                          label="边缘抑噪蒙版 Masking"
                          value={recipe.sharpenMasking ?? 25}
                          min={0}
                          max={100}
                          defaultValue={25}
                          unit="%"
                          showPlus={false}
                          onChange={(v) => updateActiveRecipe((r) => ({ ...r, sharpenMasking: v }))}
                        />
                      </>
                    )}
                    <PrecisionSlider
                      label="明度降噪 Luma NR"
                      value={recipe.lumaDenoise ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, lumaDenoise: v }))}
                    />
                    <PrecisionSlider
                      label="高感彩噪抑制 Chroma NR"
                      value={recipe.chromaDenoise ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, chromaDenoise: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>OKLCH 八通道混色器</span>
                      <button
                        className="cl-mini-link"
                        onClick={() => updateActiveRecipe((r) => ({ ...r, mixer: createEmptyMixer() }))}
                      >
                        归零
                      </button>
                    </div>
                    <div className="cl-mixer-dots">
                      {MIXER_BAND_ORDER.map((bandId) => {
                        const meta = MIXER_BAND_META[bandId];
                        const bVal = recipe.mixer[bandId];
                        const dirty = Math.abs(bVal.hue) + Math.abs(bVal.chroma) + Math.abs(bVal.lightness) > 0;
                        return (
                          <button
                            key={bandId}
                            className={`cl-mixer-dot ${activeMixerBand === bandId ? 'is-active' : ''} ${dirty ? 'is-dirty' : ''}`}
                            onClick={() => setActiveMixerBand(bandId)}
                            data-tooltip={meta.label}
                          >
                            <span style={{ background: meta.color }} />
                          </button>
                        );
                      })}
                    </div>
                    <div className="cl-mixer-active-label">{MIXER_BAND_META[activeMixerBand].label}</div>
                    <PrecisionSlider
                      label="色相偏移 Hue"
                      value={recipe.mixer[activeMixerBand].hue}
                      min={-45}
                      max={45}
                      unit="°"
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          mixer: {
                            ...r.mixer,
                            [activeMixerBand]: { ...r.mixer[activeMixerBand], hue: v },
                          },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="彩度纯度 Chroma"
                      value={recipe.mixer[activeMixerBand].chroma}
                      min={-100}
                      max={100}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          mixer: {
                            ...r.mixer,
                            [activeMixerBand]: { ...r.mixer[activeMixerBand], chroma: v },
                          },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="感知明度 Lightness"
                      value={recipe.mixer[activeMixerBand].lightness}
                      min={-100}
                      max={100}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          mixer: {
                            ...r.mixer,
                            [activeMixerBand]: { ...r.mixer[activeMixerBand], lightness: v },
                          },
                        }))
                      }
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>三路分区染色色轮</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            shadowsWheel: { hue: 215, sat: 0, luma: 0 },
                            midtonesWheel: { hue: 45, sat: 0, luma: 0 },
                            highlightsWheel: { hue: 52, sat: 0, luma: 0 },
                            gradingBalance: 0,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <div className="cl-wheels-row">
                      <ColorWheelControl
                        title="暗部"
                        wheel={recipe.shadowsWheel}
                        onChange={(w) => updateActiveRecipe((r) => ({ ...r, shadowsWheel: w }))}
                      />
                      <ColorWheelControl
                        title="中间调"
                        wheel={recipe.midtonesWheel}
                        onChange={(w) => updateActiveRecipe((r) => ({ ...r, midtonesWheel: w }))}
                      />
                      <ColorWheelControl
                        title="高光"
                        wheel={recipe.highlightsWheel}
                        onChange={(w) => updateActiveRecipe((r) => ({ ...r, highlightsWheel: w }))}
                      />
                    </div>
                    <PrecisionSlider
                      label="高光 / 暗部平衡点"
                      value={recipe.gradingBalance}
                      min={-50}
                      max={50}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, gradingBalance: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>传感器三原色矩阵校准</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            calRedHue: 0,
                            calRedSat: 0,
                            calGreenHue: 0,
                            calGreenSat: 0,
                            calBlueHue: 0,
                            calBlueSat: 0,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="红原色相角 Red Hue"
                      value={recipe.calRedHue}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calRedHue: v }))}
                    />
                    <PrecisionSlider
                      label="红原色彩度 Red Purity"
                      value={recipe.calRedSat}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calRedSat: v }))}
                    />
                    <PrecisionSlider
                      label="绿原色相角 Green Hue"
                      value={recipe.calGreenHue}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calGreenHue: v }))}
                    />
                    <PrecisionSlider
                      label="绿原色彩度 Green Purity"
                      value={recipe.calGreenSat}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calGreenSat: v }))}
                    />
                    <PrecisionSlider
                      label="蓝原色相角 Blue Hue"
                      value={recipe.calBlueHue}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calBlueHue: v }))}
                    />
                    <PrecisionSlider
                      label="蓝原色彩度 Blue Purity"
                      value={recipe.calBlueSat}
                      min={-100}
                      max={100}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, calBlueSat: v }))}
                    />
                  </section>
                </>
              )}

              {/* ==================== TAB 2: 81-BAND SPECTRAL PHOTOCHEMICAL DARKROOM ==================== */}
              {inspectorTab === 'spectral' && (() => {
                const spec = recipe.spectral ?? createDefaultSpectralConfig();
                const curFilm = spectralCatalog.films.find((f) => f.id === spec.filmStock);
                const curProc = spectralCatalog.processes.find((p) => p.id === spec.process);
                const curMed = spectralCatalog.printMedia.find((m) => m.id === spec.printMedium);
                const getFilmGroupLabel = (f: typeof spectralCatalog.films[number]) =>
                  f.id.includes('vision3')
                    ? '电影负片 ECN-2'
                    : f.kind === 'slide'
                    ? '反转正片 E-6'
                    : f.kind === 'bw'
                    ? '黑白银盐 D-76'
                    : '彩色负片 C-41';
                const getDefaultProcForFilm = (f: typeof spectralCatalog.films[number]): SpectralProcessId =>
                  f.id.includes('vision3') ? 'ecn2' : f.kind === 'slide' ? 'e6' : 'c41';
                const filmCategories = Array.from(new Set(spectralCatalog.films.map(getFilmGroupLabel)));

                return (
                  <>
                    <section className="cl-panel-section">
                      <div className="cl-spectral-hero">
                        <div className="cl-spectral-hero-top">
                          <span className="cl-spectral-badge">
                            380–780nm · 81λ ·{' '}
                            {isSolvingSpectral
                              ? '积分求解中'
                              : spectralLatencyMs !== null
                              ? `${spectralLatencyMs.toFixed(1)} ms`
                              : '33³ 就绪'}
                          </span>
                          <label className="cl-switch-label">
                            <input
                              type="checkbox"
                              checked={spec.enabled}
                              onChange={(e) =>
                                updateActiveRecipe((r) => ({
                                  ...r,
                                  spectral: {
                                    ...(r.spectral ?? createDefaultSpectralConfig()),
                                    enabled: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span>{spec.enabled ? '光谱接管中' : '开启光谱暗房'}</span>
                          </label>
                        </div>
                        <div className="cl-mono-xs" style={{ marginTop: 6, lineHeight: 1.5 }}>
                          自由组合胶片乳剂、冲洗药水与放大机印相滤光参数。
                        </div>
                      </div>
                    </section>

                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>一阶 · 感光底片乳剂与显影药水</span>
                        <span className="cl-mono-xs">ISO {curFilm?.iso ?? 400}</span>
                      </div>

                      <div className="cl-field-group">
                        <label className="cl-field-label">摄影底片乳剂 Film Stock (16 款物理标定)</label>
                        <select
                          className="cl-select"
                          value={spec.filmStock}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const found = spectralCatalog.films.find((f) => f.id === nextId);
                            const defaultProc = found ? getDefaultProcForFilm(found) : 'c41';
                            updateActiveRecipe((r) => {
                              const prevSpec = r.spectral ?? createDefaultSpectralConfig();
                              return {
                                ...r,
                                grainAmount: found ? found.defaultGrain : r.grainAmount,
                                halationAmount: found ? found.defaultHalation : r.halationAmount,
                                spectral: {
                                  ...prevSpec,
                                  enabled: true,
                                  filmStock: nextId,
                                  process: defaultProc,
                                  dirCoupler: found ? found.defaultDir : prevSpec.dirCoupler,
                                },
                              };
                            });
                          }}
                        >
                          {filmCategories.map((cat) => (
                            <optgroup key={cat} label={cat}>
                              {spectralCatalog.films
                                .filter((f) => getFilmGroupLabel(f) === cat)
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                        {curFilm && <div className="cl-mono-xs" style={{ marginTop: 4 }}>{curFilm.subtitle}</div>}
                      </div>

                      <div className="cl-field-group" style={{ marginTop: 10 }}>
                        <label className="cl-field-label">化学冲洗工艺与迫冲 Chemical Bath</label>
                        <select
                          className="cl-select"
                          value={spec.process}
                          onChange={(e) => {
                            const nextProc = e.target.value as SpectralProcessId;
                            updateActiveRecipe((r) => ({
                              ...r,
                              spectral: {
                                ...(r.spectral ?? createDefaultSpectralConfig()),
                                enabled: true,
                                process: nextProc,
                              },
                            }));
                          }}
                        >
                          {spectralCatalog.processes.map((proc) => (
                            <option key={proc.id} value={proc.id}>
                              {proc.name}
                            </option>
                          ))}
                        </select>
                        {curProc && <div className="cl-mono-xs" style={{ marginTop: 4 }}>{curProc.desc}</div>}
                      </div>

                      <PrecisionSlider
                        label="跳漂留银 Bleach Bypass"
                        value={spec.bleachBypass}
                        min={0}
                        max={100}
                        defaultValue={0}
                        unit="%"
                        showPlus={false}
                        onChange={(v) => {
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              bleachBypass: v,
                            },
                          }));
                        }}
                      />
                    </section>

                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>二阶 · 放大机滤光头与印相介质</span>
                        <button
                          className="cl-mini-link"
                          onClick={() =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              spectral: {
                                ...(r.spectral ?? createDefaultSpectralConfig()),
                                filterYellow: 0,
                                filterMagenta: 0,
                                filterCyan: 0,
                                enlargerExp: 0,
                                preFlash: 0,
                              },
                            }))
                          }
                        >
                          滤光头归零
                        </button>
                      </div>

                      <div className="cl-field-group" style={{ marginBottom: 10 }}>
                        <label className="cl-field-label">银盐相纸 / 院线正片 / 光学冲扫仪</label>
                        <select
                          className="cl-select"
                          value={spec.printMedium}
                          onChange={(e) => {
                            const nextMed = e.target.value as SpectralPrintMediumId;
                            updateActiveRecipe((r) => ({
                              ...r,
                              spectral: {
                                ...(r.spectral ?? createDefaultSpectralConfig()),
                                enabled: true,
                                printMedium: nextMed,
                              },
                            }));
                          }}
                        >
                          {spectralCatalog.printMedia.map((med) => (
                            <option key={med.id} value={med.id}>
                              {med.name}
                            </option>
                          ))}
                        </select>
                        {curMed && <div className="cl-mono-xs" style={{ marginTop: 4 }}>{curMed.desc}</div>}
                      </div>

                      <PrecisionSlider
                        label="放大机曝光时间 Enlarger"
                        value={spec.enlargerExp}
                        min={-2}
                        max={2}
                        step={0.05}
                        decimals={2}
                        defaultValue={0}
                        unit=" EV"
                        variant="vernier"
                        onChange={(v) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              enlargerExp: v,
                            },
                          }))
                        }
                      />
                      <PrecisionSlider
                        label="黄滤光片 Yellow (+偏蓝冷)"
                        value={spec.filterYellow}
                        min={-50}
                        max={50}
                        step={1}
                        defaultValue={0}
                        unit=" CC"
                        variant="vernier"
                        trackStyle="ymc-y"
                        onChange={(v) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              filterYellow: v,
                            },
                          }))
                        }
                      />
                      <PrecisionSlider
                        label="品红滤片 Magenta (+偏青绿)"
                        value={spec.filterMagenta}
                        min={-50}
                        max={50}
                        step={1}
                        defaultValue={0}
                        unit=" CC"
                        variant="vernier"
                        trackStyle="ymc-m"
                        onChange={(v) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              filterMagenta: v,
                            },
                          }))
                        }
                      />
                      <PrecisionSlider
                        label="青滤光片 Cyan (+偏暖红)"
                        value={spec.filterCyan}
                        min={-50}
                        max={50}
                        step={1}
                        defaultValue={0}
                        unit=" CC"
                        variant="vernier"
                        trackStyle="ymc-c"
                        onChange={(v) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              filterCyan: v,
                            },
                          }))
                        }
                      />
                      <PrecisionSlider
                        label="相纸预闪灰雾 Pre-Flash"
                        value={spec.preFlash}
                        min={0}
                        max={40}
                        step={1}
                        defaultValue={0}
                        unit="%"
                        showPlus={false}
                        onChange={(v) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            spectral: {
                              ...(r.spectral ?? createDefaultSpectralConfig()),
                              enabled: true,
                              preFlash: v,
                            },
                          }))
                        }
                      />
                    </section>

                    {/* DARKROOM 5-BAND ENLARGER TEST STRIP */}
                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>暗房五格分步试条 (Enlarger Test Strip)</span>
                        {testStripMode !== 'off' && (
                          <button className="cl-mini-link" onClick={() => setTestStripMode('off')}>
                            关闭试条
                          </button>
                        )}
                      </div>
                      <label className="cl-field-row">
                        <span>试印维度</span>
                        <select
                          className="cl-select"
                          value={testStripMode}
                          onChange={(e) => {
                            const next = e.target.value as TestStripMode;
                            setTestStripMode(next);
                            if (next !== 'off') {
                              setZoomMode('fit');
                              setPan({ x: 0, y: 0 });
                            }
                          }}
                        >
                          <option value="off">关闭五格印相试条</option>
                          <option value="exposure">五格分步曝光试条 (±EV)</option>
                          <option value="ymc-yellow">五格黄蓝双色滤光试条 (±Y CC)</option>
                          <option value="ymc-magenta">五格品绿双色滤光试条 (±M CC)</option>
                          <option value="contrast">五格可变反差相纸号数 (Grade)</option>
                        </select>
                      </label>

                      {testStripMode !== 'off' && (
                        <>
                          {testStripMode === 'exposure' && (
                            <PrecisionSlider
                              label="每格曝光梯度 Step"
                              value={testStripEvStep}
                              min={0.10}
                              max={1.00}
                              step={0.05}
                              decimals={2}
                              defaultValue={0.35}
                              unit=" EV"
                              showPlus={false}
                              onChange={setTestStripEvStep}
                            />
                          )}
                          {(testStripMode === 'ymc-yellow' || testStripMode === 'ymc-magenta') && (
                            <PrecisionSlider
                              label="每格滤光片梯度 Step"
                              value={testStripCcStep}
                              min={4}
                              max={25}
                              step={1}
                              defaultValue={12}
                              unit=" CC"
                              showPlus={false}
                              onChange={setTestStripCcStep}
                            />
                          )}
                          {testStripMode === 'contrast' && (
                            <PrecisionSlider
                              label="每格反差梯度 Step"
                              value={testStripConStep}
                              min={6}
                              max={35}
                              step={1}
                              defaultValue={16}
                              showPlus={false}
                              onChange={setTestStripConStep}
                            />
                          )}

                          <label className="cl-toggle-row" style={{ marginBottom: 8 }}>
                            <input
                              type="checkbox"
                              checked={testStripDiagonal}
                              onChange={(e) => setTestStripDiagonal(e.target.checked)}
                            />
                            <span>14° 斜切试条样式</span>
                          </label>

                          <button
                            className="cl-btn cl-btn-gold cl-btn-full"
                            onClick={() => void handleExportCurrent('jpg')}
                            data-tooltip="将当前五格试条直接导出为 JPG"
                          >
                            导出五格试条 (JPG)
                          </button>
                          <div className="cl-mono-xs" style={{ marginTop: 6, lineHeight: 1.5 }}>
                            点击画面任意一格可直接采纳该档参数。
                          </div>
                        </>
                      )}
                    </section>

                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>三阶 · 物理片门画幅与空间 DIR 效应</span>
                        <button className="cl-mini-link" onClick={handleMatchFormatFrame}>
                          匹配片基画框
                        </button>
                      </div>

                      <div className="cl-format-grid">
                        {(
                          [
                            ['half135', '135 半格', '18×24mm · 1.42×'],
                            ['135', '135 全画幅', '24×36mm · 1.00×'],
                            ['645', '120 645', '56×41.5mm · 0.64×'],
                            ['6x6', '哈苏 6×6', '56×56mm · 0.60×'],
                            ['6x7', '理想 6×7', '56×70mm · 0.51×'],
                            ['4x5', '4×5 大画幅', '102×127mm · 0.28×'],
                          ] as Array<[FilmFormatId, string, string]>
                        ).map(([fmtId, fmtTitle, fmtSub]) => (
                          <button
                            key={fmtId}
                            className={`cl-format-pill ${spec.filmFormat === fmtId ? 'is-active' : ''}`}
                            onClick={() =>
                              updateActiveRecipe((r) => ({
                                ...r,
                                spectral: {
                                  ...(r.spectral ?? createDefaultSpectralConfig()),
                                  filmFormat: fmtId,
                                },
                              }))
                            }
                          >
                            <span>{fmtTitle}</span>
                            <small>{fmtSub}</small>
                          </button>
                        ))}
                      </div>

                      <div style={{ marginTop: 10 }}>
                        <PrecisionSlider
                          label="层间 DIR 抑制剂锐度与色纯"
                          value={spec.dirCoupler}
                          min={0}
                          max={100}
                          defaultValue={58}
                          unit="%"
                          showPlus={false}
                          onChange={(v) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              spectral: {
                                ...(r.spectral ?? createDefaultSpectralConfig()),
                                dirCoupler: v,
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="cl-mono-xs" style={{ marginTop: 2 }}>
                        片幅倍率：{(FILM_FORMAT_SCALE_MAP[spec.filmFormat] ?? 1.0).toFixed(2)}×
                      </div>
                    </section>

                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>光谱配方固化与达芬奇 .cube 互通</span>
                      </div>
                      <div className="cl-selective-tools">
                        <button className="cl-btn cl-btn-accent cl-btn-full" onClick={handleBakeSpectralToCustom}>
                          固化存入自建库
                        </button>
                        <button className="cl-btn cl-btn-full" onClick={handleExportCube}>
                          导出光谱 .cube
                        </button>
                      </div>
                    </section>
                  </>
                );
              })()}

              {/* ==================== TAB 3: MULTI-LAYER LOCAL ADJUSTMENT MASKING ==================== */}
              {inspectorTab === 'masking' && (() => {
                const layers = recipe.localMasks ?? [];
                const curMask = activeLocalMask;
                const updateCurAdj = (patch: Partial<LocalMaskAdjustments>) => {
                  setIsAdjustingLocalGrade(true);
                  if (localGradeIdleTimerRef.current !== null) {
                    window.clearTimeout(localGradeIdleTimerRef.current);
                  }
                  localGradeIdleTimerRef.current = window.setTimeout(() => {
                    setIsAdjustingLocalGrade(false);
                    localGradeIdleTimerRef.current = null;
                  }, 450);
                  updateActiveLocalMask((m) => ({
                    ...m,
                    adjustments: { ...m.adjustments, ...patch },
                  }));
                };

                return (
                  <>
                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>
                          污点与灰尘修复画笔 ({(recipe.spotHeals ?? []).length})
                        </span>
                        <button
                          type="button"
                          className={`cl-chip-btn ${spotHealActive ? 'is-on' : ''}`}
                          onClick={() => {
                            setCropModeOpen(false);
                            setSpotHealActive((v) => !v);
                          }}
                          data-tooltip="点除传感器灰尘与瑕疵 (Q)"
                        >
                          {spotHealActive ? '正在修复 (Q)' : '开启修复笔 (Q)'}
                        </button>
                      </div>

                      <div className="cl-inline-2col">
                        <button
                          type="button"
                          className={`cl-btn cl-btn-full ${spotHealMode === 'heal' ? 'cl-btn-accent' : ''}`}
                          onClick={() => {
                            setSpotHealMode('heal');
                            if (selectedSpotId) {
                              updateActiveRecipe((r) => ({
                                ...r,
                                spotHeals: (r.spotHeals ?? []).map((s) =>
                                  s.id === selectedSpotId ? { ...s, mode: 'heal' } : s
                                ),
                              }));
                            }
                          }}
                        >
                          智能光影融合 Heal
                        </button>
                        <button
                          type="button"
                          className={`cl-btn cl-btn-full ${spotHealMode === 'clone' ? 'cl-btn-accent' : ''}`}
                          onClick={() => {
                            setSpotHealMode('clone');
                            if (selectedSpotId) {
                              updateActiveRecipe((r) => ({
                                ...r,
                                spotHeals: (r.spotHeals ?? []).map((s) =>
                                  s.id === selectedSpotId ? { ...s, mode: 'clone' } : s
                                ),
                              }));
                            }
                          }}
                        >
                          原样纹理仿制 Clone
                        </button>
                      </div>

                      <PrecisionSlider
                        label="修复笔刷半径 [ / ]"
                        value={spotBrushSize}
                        min={5}
                        max={100}
                        defaultValue={22}
                        showPlus={false}
                        onChange={(v) => {
                          setSpotBrushSize(v);
                          if (selectedSpotId) {
                            const nextRad = 0.004 + ((v - 5) / 95) * 0.088;
                            updateActiveRecipe((r) => ({
                              ...r,
                              spotHeals: (r.spotHeals ?? []).map((s) =>
                                s.id === selectedSpotId ? { ...s, radius: nextRad } : s
                              ),
                            }));
                          }
                        }}
                      />

                      <PrecisionSlider
                        label="边缘羽化过渡 Feather"
                        value={spotBrushFeather}
                        min={0}
                        max={100}
                        defaultValue={68}
                        unit="%"
                        showPlus={false}
                        onChange={(v) => {
                          setSpotBrushFeather(v);
                          if (selectedSpotId) {
                            updateActiveRecipe((r) => ({
                              ...r,
                              spotHeals: (r.spotHeals ?? []).map((s) =>
                                s.id === selectedSpotId ? { ...s, feather: v } : s
                              ),
                            }));
                          }
                        }}
                      />

                      <div className="cl-mono-xs" style={{ lineHeight: 1.45 }}>
                        单击灰尘/瑕疵自动搜寻洁净采样源；拖拽绿圈可微调纹理源，Alt+单击手动指定取样点。
                      </div>

                      {(recipe.spotHeals?.length ?? 0) > 0 && (
                        <div className="cl-inline-2col" style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="cl-btn cl-btn-full"
                            onClick={() => {
                              updateActiveRecipe((r) => ({
                                ...r,
                                spotHeals: (r.spotHeals ?? []).slice(0, -1),
                              }));
                              setSelectedSpotId('');
                            }}
                          >
                            撤销上一处
                          </button>
                          <button
                            type="button"
                            className="cl-btn cl-btn-full"
                            onClick={() => {
                              updateActiveRecipe((r) => ({ ...r, spotHeals: [] }));
                              setSelectedSpotId('');
                            }}
                          >
                            清空全部 ({recipe.spotHeals!.length})
                          </button>
                        </div>
                      )}
                    </section>

                    <section className="cl-panel-section">
                      <div className="cl-section-title">
                        <span>
                          多层局部蒙版 ({layers.length}/{MAX_LOCAL_MASK_LAYERS})
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {layers.length > 0 && (
                            <button
                              type="button"
                              className="cl-mini-link"
                              onClick={() => {
                                setLocalMaskBrushMode('off');
                                setLocalMaskPickMode('off');
                                setPhotos((prev) =>
                                  prev.map((p) => {
                                    if (p.id !== activePhoto.id) return p;
                                    recordGestureHistory(p.id, { recipe: p.recipe, frame: p.frame });
                                    return {
                                      ...p,
                                      localMaskCanvases: undefined,
                                      localMaskVersion: (p.localMaskVersion ?? 0) + 1,
                                      recipe: { ...p.recipe, localMasks: [] },
                                    };
                                  })
                                );
                              }}
                            >
                              清空全部
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="cl-mask-add-grid">
                        {(
                          [
                            ['linear', '线性渐变'],
                            ['radial', '径向椭圆'],
                            ['brush', '自由画笔'],
                            ['luma-range', '明度范围'],
                            ['color-range', '色相范围'],
                          ] as Array<[LocalMaskType, string]>
                        ).map(([mType, label]) => (
                          <button
                            key={mType}
                            type="button"
                            className="cl-mask-add-btn"
                            disabled={layers.length >= MAX_LOCAL_MASK_LAYERS}
                            onClick={() => handleAddLocalMask(mType)}
                          >
                            <svg
                              viewBox="0 0 16 16"
                              width="13"
                              height="13"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.35"
                            >
                              {mType === 'linear' && (
                                <>
                                  <line x1="2" y1="4.5" x2="14" y2="4.5" />
                                  <line x1="2" y1="8" x2="14" y2="8" strokeDasharray="2 1.8" />
                                  <line x1="2" y1="11.5" x2="14" y2="11.5" strokeOpacity="0.45" />
                                </>
                              )}
                              {mType === 'radial' && (
                                <>
                                  <ellipse cx="8" cy="8" rx="5.5" ry="3.8" />
                                  <circle cx="8" cy="8" r="1.2" fill="currentColor" />
                                </>
                              )}
                              {mType === 'brush' && (
                                <path d="M11.8 2.4 13.6 4.2 6.8 11c-.6.6-1.4.9-2.2.9H2.4v-2.2c0-.8.3-1.6.9-2.2l8.5-5.1Z" />
                              )}
                              {mType === 'luma-range' && (
                                <>
                                  <circle cx="8" cy="8" r="5.5" />
                                  <path d="M8 2.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor" fillOpacity="0.45" />
                                </>
                              )}
                              {mType === 'color-range' && (
                                <>
                                  <circle cx="6.2" cy="6.6" r="3.4" />
                                  <circle cx="9.8" cy="6.6" r="3.4" />
                                  <circle cx="8" cy="9.8" r="3.4" />
                                </>
                              )}
                            </svg>
                            <span>+ {label}</span>
                          </button>
                        ))}
                      </div>

                      <div className="cl-mask-view-toggles">
                        <label className="cl-toggle-row" data-tooltip="叠加琥珀红选区权重预览 (快捷键 M)">
                          <input
                            type="checkbox"
                            checked={showLocalMaskOverlay}
                            onChange={(e) => setShowLocalMaskOverlay(e.target.checked)}
                          />
                          <span>显示选区蒙版 (M)</span>
                        </label>
                        <label className="cl-toggle-row" data-tooltip="显示画布渐变线与椭圆拖拽柄">
                          <input
                            type="checkbox"
                            checked={showOnCanvasHandles}
                            onChange={(e) => setShowOnCanvasHandles(e.target.checked)}
                          />
                          <span>显示画布控制柄</span>
                        </label>
                      </div>

                      {layers.length === 0 ? (
                        <div className="cl-empty-note">
                          点击上方工具新建局部蒙版，支持最多 8 层独立曝光、色温、去雾与锐化叠加。
                        </div>
                      ) : (
                        <div className="cl-mask-layer-list">
                          {layers.map((layer) => {
                            const isSel = curMask?.id === layer.id;
                            const adjDirty = !isLocalMaskAdjustmentsZero(layer.adjustments);
                            return (
                              <div
                                key={layer.id}
                                className={`cl-mask-layer-item ${isSel ? 'is-selected' : ''} ${
                                  !layer.enabled ? 'is-muted' : ''
                                }`}
                                onClick={() => {
                                  if (curMask?.id !== layer.id) {
                                    setActiveLocalMaskId(layer.id);
                                    setLocalMaskPickMode('off');
                                    if (layer.type !== 'brush') {
                                      setLocalMaskBrushMode('off');
                                    }
                                  }
                                }}
                              >
                                <button
                                  type="button"
                                  className={`cl-mask-eye-btn ${layer.enabled ? 'is-on' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateLocalMaskById(layer.id, (m) => ({
                                      ...m,
                                      enabled: !m.enabled,
                                    }));
                                  }}
                                  data-tooltip={layer.enabled ? '停用该蒙版层' : '启用该蒙版层'}
                                >
                                  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.35">
                                    {layer.enabled ? (
                                      <>
                                        <path d="M1.6 8s2.4-4.2 6.4-4.2S14.4 8 14.4 8 12 12.2 8 12.2 1.6 8 1.6 8Z" />
                                        <circle cx="8" cy="8" r="1.9" fill="currentColor" />
                                      </>
                                    ) : (
                                      <>
                                        <path d="M2.2 2.2l11.6 11.6M4.2 5.1C2.7 6.2 1.6 8 1.6 8s2.4 4.2 6.4 4.2c1.4 0 2.6-.4 3.6-1" />
                                      </>
                                    )}
                                  </svg>
                                </button>

                                <div className="cl-mask-layer-main">
                                  <span className="cl-mask-layer-name">{layer.name}</span>
                                  <span className="cl-mask-layer-meta">
                                    {LOCAL_MASK_TYPE_LABELS[layer.type]}
                                    {layer.invert ? ' · 反向' : ''}
                                    {layer.hasBrushData && layer.type !== 'brush' ? ' · 已擦修' : ''}
                                    {adjDirty ? ' · 已调色' : ''}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  className={`cl-mask-mini-chip ${layer.invert ? 'is-on' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateLocalMaskById(layer.id, (m) => ({
                                      ...m,
                                      invert: !m.invert,
                                    }));
                                  }}
                                  data-tooltip="反转选区范围"
                                >
                                  反相
                                </button>

                                <button
                                  type="button"
                                  className="cl-mask-del-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteLocalMask(layer.id);
                                  }}
                                  data-tooltip="删除该蒙版层"
                                >
                                  ×
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    {curMask && (
                      <>
                        <section className="cl-panel-section">
                          <div className="cl-section-title">
                            <span>{curMask.name} · 选区与羽化</span>
                            <span className="cl-mono-xs">{LOCAL_MASK_TYPE_LABELS[curMask.type]}</span>
                          </div>

                          <PrecisionSlider
                            label="蒙版不透明度 Opacity"
                            value={curMask.opacity}
                            min={0}
                            max={100}
                            defaultValue={100}
                            unit="%"
                            showPlus={false}
                            onChange={(v) => updateActiveLocalMask((m) => ({ ...m, opacity: v }))}
                          />

                          {curMask.type === 'linear' && (
                            <>
                              <div className="cl-mono-xs">
                                在画布拖拽起止控制点直接调整渐变方向与过渡宽度
                              </div>
                              <div className="cl-mask-preset-pills">
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      linearStart: [0.5, 0.12],
                                      linearEnd: [0.5, 0.54],
                                    }))
                                  }
                                >
                                  天空自上而下
                                </button>
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      linearStart: [0.5, 0.88],
                                      linearEnd: [0.5, 0.48],
                                    }))
                                  }
                                >
                                  地面自下而上
                                </button>
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      linearStart: [0.1, 0.25],
                                      linearEnd: [0.62, 0.65],
                                    }))
                                  }
                                >
                                  左上斜侧光
                                </button>
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      linearStart: [0.9, 0.25],
                                      linearEnd: [0.38, 0.65],
                                    }))
                                  }
                                >
                                  右上斜侧光
                                </button>
                              </div>
                            </>
                          )}

                          {curMask.type === 'radial' && (
                            <>
                              <div className="cl-mono-xs">
                                在画布拖拽椭圆中心、四轴控制点与顶部旋转柄
                              </div>
                              <PrecisionSlider
                                label="边缘羽化 Feather"
                                value={curMask.radialFeather}
                                min={2}
                                max={98}
                                defaultValue={58}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, radialFeather: v }))
                                }
                              />
                              <PrecisionSlider
                                label="椭圆旋转角 Angle"
                                value={curMask.radialAngle}
                                min={-180}
                                max={180}
                                step={1}
                                defaultValue={0}
                                unit="°"
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, radialAngle: v }))
                                }
                              />
                            </>
                          )}

                          {curMask.type === 'luma-range' && (
                            <>
                              <div className="cl-mask-preset-pills">
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      lumaMin: 0.64,
                                      lumaMax: 1.0,
                                      lumaFeather: 0.16,
                                    }))
                                  }
                                >
                                  高光区
                                </button>
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      lumaMin: 0.3,
                                      lumaMax: 0.7,
                                      lumaFeather: 0.18,
                                    }))
                                  }
                                >
                                  中间调
                                </button>
                                <button
                                  type="button"
                                  className="cl-crop-aspect-pill"
                                  onClick={() =>
                                    updateActiveLocalMask((m) => ({
                                      ...m,
                                      lumaMin: 0.0,
                                      lumaMax: 0.36,
                                      lumaFeather: 0.16,
                                    }))
                                  }
                                >
                                  暗部阴影
                                </button>
                                <button
                                  type="button"
                                  className={`cl-crop-aspect-pill ${
                                    localMaskPickMode === 'luma' ? 'is-active' : ''
                                  }`}
                                  onClick={() => {
                                    setLocalMaskBrushMode('off');
                                    setLocalMaskPickMode((p) => (p === 'luma' ? 'off' : 'luma'));
                                  }}
                                >
                                  吸管吸取
                                </button>
                              </div>
                              <PrecisionSlider
                                label="明度下限 Luma Min"
                                value={Math.round(curMask.lumaMin * 100)}
                                min={0}
                                max={96}
                                defaultValue={62}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({
                                    ...m,
                                    lumaMin: v / 100,
                                    lumaMax: Math.max(v / 100 + 0.04, m.lumaMax),
                                  }))
                                }
                              />
                              <PrecisionSlider
                                label="明度上限 Luma Max"
                                value={Math.round(curMask.lumaMax * 100)}
                                min={4}
                                max={100}
                                defaultValue={100}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({
                                    ...m,
                                    lumaMax: v / 100,
                                    lumaMin: Math.min(v / 100 - 0.04, m.lumaMin),
                                  }))
                                }
                              />
                              <PrecisionSlider
                                label="明度过渡羽化 Feather"
                                value={Math.round(curMask.lumaFeather * 100)}
                                min={2}
                                max={45}
                                defaultValue={16}
                                unit="%"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, lumaFeather: v / 100 }))
                                }
                              />
                            </>
                          )}

                          {curMask.type === 'color-range' && (
                            <>
                              <button
                                type="button"
                                className={`cl-btn cl-btn-full ${
                                  localMaskPickMode === 'color' ? 'cl-btn-accent' : ''
                                }`}
                                onClick={() => {
                                  setLocalMaskBrushMode('off');
                                  setLocalMaskPickMode((p) => (p === 'color' ? 'off' : 'color'));
                                }}
                              >
                                <span
                                  className="cl-mask-hue-dot"
                                  style={{ background: `oklch(0.68 0.16 ${curMask.colorHue})` }}
                                />
                                <span>
                                  {localMaskPickMode === 'color'
                                    ? '请点击画面拾取目标色彩...'
                                    : '吸管点选画面色彩'}
                                </span>
                              </button>
                              <PrecisionSlider
                                label="目标色相角 Hue"
                                value={curMask.colorHue}
                                min={0}
                                max={360}
                                step={1}
                                defaultValue={210}
                                unit="°"
                                showPlus={false}
                                trackStyle="hue"
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, colorHue: v }))
                                }
                              />
                              <PrecisionSlider
                                label="色相宽容半宽 Range"
                                value={curMask.colorRange}
                                min={5}
                                max={90}
                                defaultValue={28}
                                unit="°"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, colorRange: v }))
                                }
                              />
                              <PrecisionSlider
                                label="色相边缘羽化 Feather"
                                value={curMask.colorFeather}
                                min={4}
                                max={60}
                                defaultValue={20}
                                unit="°"
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, colorFeather: v }))
                                }
                              />
                              <PrecisionSlider
                                label="最低彩度门限 Chroma Gate"
                                value={Math.round(curMask.colorMinChroma * 1000)}
                                min={8}
                                max={160}
                                defaultValue={32}
                                showPlus={false}
                                onChange={(v) =>
                                  updateActiveLocalMask((m) => ({ ...m, colorMinChroma: v / 1000 }))
                                }
                              />
                            </>
                          )}

                          {/* Dual-Ring Feather Brush Controls (Primary for 'brush' OR Refinement Erase for gradient/range masks!) */}
                          <div className="cl-db-subbox">
                            <div className="cl-db-subhead">
                              <span>
                                {curMask.type === 'brush'
                                  ? '双圈羽化光圈画笔 ([ / ] 调大小)'
                                  : '画笔局部擦除 / 修整选区'}
                              </span>
                              {curMask.hasBrushData && (
                                <button
                                  type="button"
                                  className="cl-mini-link"
                                  onClick={() => handleClearLocalMaskBrush(curMask.id)}
                                >
                                  清空笔迹
                                </button>
                              )}
                            </div>
                            <div className="cl-selective-tools">
                              {curMask.type === 'brush' ? (
                                <>
                                  <button
                                    type="button"
                                    className={`cl-btn cl-btn-full ${
                                      localMaskBrushMode === 'add' ? 'cl-btn-accent' : ''
                                    }`}
                                    onClick={() => {
                                      setLocalMaskPickMode('off');
                                      setLocalMaskBrushMode((m) => (m === 'add' ? 'off' : 'add'));
                                    }}
                                  >
                                    相加涂抹 (+)
                                  </button>
                                  <button
                                    type="button"
                                    className={`cl-btn cl-btn-full ${
                                      localMaskBrushMode === 'erase' ? 'cl-btn-accent' : ''
                                    }`}
                                    onClick={() => {
                                      setLocalMaskPickMode('off');
                                      setLocalMaskBrushMode((m) =>
                                        m === 'erase' ? 'off' : 'erase'
                                      );
                                    }}
                                  >
                                    擦除橡皮 (−)
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className={`cl-btn cl-btn-full ${
                                      localMaskBrushMode === 'erase' ? 'cl-btn-accent' : ''
                                    }`}
                                    onClick={() => {
                                      setLocalMaskPickMode('off');
                                      setLocalMaskBrushMode((m) =>
                                        m === 'erase' ? 'off' : 'erase'
                                      );
                                    }}
                                    data-tooltip="擦除渐变或范围选区溢出的区域"
                                  >
                                    画笔擦除溢出
                                  </button>
                                  <button
                                    type="button"
                                    className={`cl-btn cl-btn-full ${
                                      localMaskBrushMode === 'add' ? 'cl-btn-accent' : ''
                                    }`}
                                    onClick={() => {
                                      setLocalMaskPickMode('off');
                                      setLocalMaskBrushMode((m) => (m === 'add' ? 'off' : 'add'));
                                    }}
                                    data-tooltip="恢复被擦除的选区部分"
                                  >
                                    恢复擦除区域
                                  </button>
                                </>
                              )}
                            </div>
                            {(curMask.type === 'brush' || localMaskBrushMode !== 'off') && (
                              <>
                                <PrecisionSlider
                                  label="光圈外径 Size ([ / ])"
                                  value={localBrushSize}
                                  min={6}
                                  max={100}
                                  defaultValue={36}
                                  showPlus={false}
                                  onChange={setLocalBrushSize}
                                />
                                <PrecisionSlider
                                  label="双圈羽化 Feather (Shift+[ / ])"
                                  value={localBrushFeather}
                                  min={0}
                                  max={100}
                                  defaultValue={65}
                                  unit="%"
                                  showPlus={false}
                                  onChange={setLocalBrushFeather}
                                />
                                <PrecisionSlider
                                  label="单笔流量 Flow"
                                  value={localBrushFlow}
                                  min={5}
                                  max={100}
                                  defaultValue={75}
                                  unit="%"
                                  showPlus={false}
                                  onChange={setLocalBrushFlow}
                                />
                              </>
                            )}
                          </div>
                        </section>

                        <section className="cl-panel-section">
                          <div className="cl-section-title">
                            <span>局部十维调色参数</span>
                            <button
                              type="button"
                              className="cl-mini-link"
                              onClick={() =>
                                updateActiveLocalMask((m) => ({
                                  ...m,
                                  adjustments: createDefaultLocalMaskAdjustments(),
                                }))
                              }
                            >
                              归零
                            </button>
                          </div>

                          <PrecisionSlider
                            label="局部曝光 Exposure"
                            value={curMask.adjustments.exposure}
                            min={-3}
                            max={3}
                            step={0.05}
                            decimals={2}
                            defaultValue={0}
                            unit=" EV"
                            onChange={(v) => updateCurAdj({ exposure: v })}
                          />
                          <PrecisionSlider
                            label="局部色温 Temp"
                            value={curMask.adjustments.temperature}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            trackStyle="kelvin"
                            onChange={(v) => updateCurAdj({ temperature: v })}
                          />
                          <PrecisionSlider
                            label="局部色调 Tint"
                            value={curMask.adjustments.tint}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            trackStyle="tint"
                            onChange={(v) => updateCurAdj({ tint: v })}
                          />
                          <PrecisionSlider
                            label="局部对比度 Contrast"
                            value={curMask.adjustments.contrast}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ contrast: v })}
                          />
                          <PrecisionSlider
                            label="局部高光 Highlights"
                            value={curMask.adjustments.highlights}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ highlights: v })}
                          />
                          <PrecisionSlider
                            label="局部阴影 Shadows"
                            value={curMask.adjustments.shadows}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ shadows: v })}
                          />
                          <PrecisionSlider
                            label="局部饱和度 Saturation"
                            value={curMask.adjustments.saturation}
                            min={-100}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ saturation: v })}
                          />
                          <PrecisionSlider
                            label="局部微反差 Clarity"
                            value={curMask.adjustments.clarity}
                            min={-50}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ clarity: v })}
                          />
                          <PrecisionSlider
                            label="局部去雾 Dehaze"
                            value={curMask.adjustments.dehaze}
                            min={-50}
                            max={100}
                            defaultValue={0}
                            onChange={(v) => updateCurAdj({ dehaze: v })}
                          />
                          <PrecisionSlider
                            label="局部锐化 Sharpen"
                            value={curMask.adjustments.sharpen}
                            min={0}
                            max={120}
                            defaultValue={0}
                            showPlus={false}
                            onChange={(v) => updateCurAdj({ sharpen: v })}
                          />
                        </section>
                      </>
                    )}
                  </>
                );
              })()}

              {/* ==================== TAB 3: OKLCH SELECTIVE COLOR & SPATIAL MASK ==================== */}
              {inspectorTab === 'selective' && (
                <>
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>OKLCH 感知局部留色引擎</span>
                      <label className="cl-switch-label">
                        <input
                          type="checkbox"
                          checked={recipe.selective.enabled}
                          onChange={(e) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              selective: { ...r.selective, enabled: e.target.checked },
                            }))
                          }
                        />
                        <span>{recipe.selective.enabled ? '已开启' : '未开启'}</span>
                      </label>
                    </div>

                    <div className="cl-selective-tools">
                      <button
                        className={`cl-btn cl-btn-full ${eyedropperMode === 'replace' ? 'cl-btn-accent' : ''}`}
                        onClick={() => {
                          setMaskBrushTool('off');
                          setDbTool('off');
                          setLocalMaskBrushMode('off');
                          setLocalMaskPickMode('off');
                          setEyedropperMode(eyedropperMode === 'replace' ? 'off' : 'replace');
                        }}
                      >
                        吸管单点取色
                      </button>
                      <button
                        className={`cl-btn cl-btn-full ${eyedropperMode === 'add' ? 'cl-btn-accent' : ''}`}
                        onClick={() => {
                          setMaskBrushTool('off');
                          setDbTool('off');
                          setLocalMaskBrushMode('off');
                          setLocalMaskPickMode('off');
                          setEyedropperMode(eyedropperMode === 'add' ? 'off' : 'add');
                        }}
                      >
                        + 吸管叠加多色
                      </button>
                    </div>

                    <div className="cl-check-grid">
                      <label className="cl-toggle-row">
                        <input
                          type="checkbox"
                          checked={multiSelectColor}
                          onChange={(e) => setMultiSelectColor(e.target.checked)}
                        />
                        <span>色段多选叠加</span>
                      </label>
                      <label className="cl-toggle-row" data-tooltip="避免人物肤色被连带去色">
                        <input
                          type="checkbox"
                          checked={recipe.selective.excludeSkin}
                          onChange={(e) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              selective: { ...r.selective, excludeSkin: e.target.checked },
                            }))
                          }
                        />
                        <span>排除人像肤色</span>
                      </label>
                    </div>

                    <div className="cl-band-grid">
                      {activePhoto.analysis.colorBands.map((band) => {
                        const isPicked =
                          recipe.selective.enabled &&
                          recipe.selective.targets.some((t) => t.id === band.id);
                        return (
                          <button
                            key={band.id}
                            className={`cl-band-chip ${isPicked ? 'is-picked' : ''}`}
                            onClick={() => handleSelectColorBand(band)}
                          >
                            <span
                              className="cl-band-swatch"
                              style={{ background: `oklch(0.65 0.16 ${band.optimalHue})` }}
                            />
                            <span className="cl-band-info">
                              <strong>{band.label}</strong>
                              <small>画面占比 {band.coverage}%</small>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {recipe.selective.targets.length > 0 && (
                      <div className="cl-target-list">
                        <div className="cl-group-label">当前锁定色相窗口</div>
                        {recipe.selective.targets.map((t, idx) => (
                          <div key={t.id} className="cl-target-editor">
                            <div className="cl-target-head">
                              <span>{t.label}</span>
                              {recipe.selective.targets.length > 1 && (
                                <button
                                  onClick={() =>
                                    updateActiveRecipe((r) => ({
                                      ...r,
                                      selective: {
                                        ...r.selective,
                                        targets: r.selective.targets.filter((_, i) => i !== idx),
                                      },
                                    }))
                                  }
                                >
                                  移除
                                </button>
                              )}
                            </div>
                            <PrecisionSlider
                              label="中心色相角 Hue"
                              value={t.hue}
                              min={0}
                              max={360}
                              step={1}
                              defaultValue={t.hue}
                              unit="°"
                              showPlus={false}
                              trackStyle="hue"
                              onChange={(v) =>
                                updateActiveRecipe((r) => ({
                                  ...r,
                                  selective: {
                                    ...r.selective,
                                    enabled: true,
                                    targets: r.selective.targets.map((item, i) =>
                                      i === idx ? { ...item, hue: v } : item
                                    ),
                                  },
                                }))
                              }
                            />
                            <PrecisionSlider
                              label="色相宽容半宽 Range"
                              value={t.range}
                              min={8}
                              max={75}
                              defaultValue={36}
                              unit="°"
                              showPlus={false}
                              onChange={(v) =>
                                updateActiveRecipe((r) => ({
                                  ...r,
                                  selective: {
                                    ...r.selective,
                                    enabled: true,
                                    targets: r.selective.targets.map((item, i) =>
                                      i === idx ? { ...item, range: v } : item
                                    ),
                                  },
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* NEW: Spatial Mask Intersection (Brush & Radial Spotlight) */}
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>空间选区遮罩（防背景同色穿帮）</span>
                    </div>

                    <label className="cl-field-row">
                      <span>空间范围</span>
                      <select
                        className="cl-select"
                        value={recipe.selective.spatialMode}
                        onChange={(e) => {
                          const mode = e.target.value as SpatialMaskMode;
                          setMaskBrushTool('off');
                          updateActiveRecipe((r) => ({
                            ...r,
                            selective: { ...r.selective, spatialMode: mode },
                          }));
                        }}
                      >
                        <option value="global">全画面生效</option>
                        <option value="paint">手绘擦除 / 保留画笔蒙版</option>
                        <option value="radial">径向聚光椭圆遮罩</option>
                      </select>
                    </label>

                    {recipe.selective.spatialMode === 'paint' && (
                      <>
                        <div className="cl-selective-tools">
                          <button
                            className={`cl-btn cl-btn-full ${maskBrushTool === 'erase' ? 'cl-btn-accent' : ''}`}
                            onClick={() => {
                              setDbTool('off');
                              setMaskBrushTool(maskBrushTool === 'erase' ? 'off' : 'erase');
                            }}
                          >
                            擦除杂色画笔
                          </button>
                          <button
                            className={`cl-btn cl-btn-full ${maskBrushTool === 'keep' ? 'cl-btn-accent' : ''}`}
                            onClick={() => {
                              setDbTool('off');
                              setMaskBrushTool(maskBrushTool === 'keep' ? 'off' : 'keep');
                            }}
                          >
                            恢复保留画笔
                          </button>
                        </div>
                        <PrecisionSlider
                          label="画笔半径 Brush Size"
                          value={brushSize}
                          min={5}
                          max={100}
                          defaultValue={38}
                          showPlus={false}
                          onChange={setBrushSize}
                        />
                        <PrecisionSlider
                          label="边缘柔化 Feather"
                          value={brushSoftness}
                          min={0}
                          max={100}
                          defaultValue={65}
                          unit="%"
                          showPlus={false}
                          onChange={setBrushSoftness}
                        />
                        <div className="cl-inline-2col">
                          <label className="cl-toggle-row">
                            <input
                              type="checkbox"
                              checked={showMaskOverlay}
                              onChange={(e) => setShowMaskOverlay(e.target.checked)}
                            />
                            <span>显示蒙版范围</span>
                          </label>
                          <button
                            className="cl-btn"
                            onClick={() => {
                              setPhotos((prev) =>
                                prev.map((p) =>
                                  p.id === activePhoto.id
                                    ? {
                                        ...p,
                                        spatialMaskCanvas: undefined,
                                        spatialMaskVersion: p.spatialMaskVersion + 1,
                                      }
                                    : p
                                )
                              );
                            }}
                          >
                            重置手绘蒙版
                          </button>
                        </div>
                      </>
                    )}

                    {recipe.selective.spatialMode === 'radial' && (
                      <>
                        <button
                          className={`cl-btn cl-btn-full ${maskBrushTool === 'radial-pick' ? 'cl-btn-accent' : ''}`}
                          onClick={() =>
                            setMaskBrushTool(maskBrushTool === 'radial-pick' ? 'off' : 'radial-pick')
                          }
                        >
                          点击画面指定聚光中心
                        </button>
                        <PrecisionSlider
                          label="核心保留半径 Inner"
                          value={recipe.selective.radialInner}
                          min={5}
                          max={90}
                          defaultValue={28}
                          unit="%"
                          showPlus={false}
                          onChange={(v) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              selective: { ...r.selective, radialInner: v },
                            }))
                          }
                        />
                        <PrecisionSlider
                          label="外圈过渡半径 Outer"
                          value={recipe.selective.radialOuter}
                          min={15}
                          max={120}
                          defaultValue={68}
                          unit="%"
                          showPlus={false}
                          onChange={(v) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              selective: { ...r.selective, radialOuter: v },
                            }))
                          }
                        />
                        <label className="cl-toggle-row">
                          <input
                            type="checkbox"
                            checked={recipe.selective.radialInvert}
                            onChange={(e) =>
                              updateActiveRecipe((r) => ({
                                ...r,
                                selective: { ...r.selective, radialInvert: e.target.checked },
                              }))
                            }
                          />
                          <span>反向遮罩（中心黑白，四周留色）</span>
                        </label>
                      </>
                    )}
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>边缘过渡与黑白光谱影调</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            selective: {
                              ...r.selective,
                              bwRedWeight: activePhoto.analysis.monochromeOptimal.bwWeights[0],
                              bwGreenWeight: activePhoto.analysis.monochromeOptimal.bwWeights[1],
                              bwBlueWeight: activePhoto.analysis.monochromeOptimal.bwWeights[2],
                              bwContrast: activePhoto.analysis.monochromeOptimal.bwContrast,
                            },
                          }))
                        }
                      >
                        恢复自动最优
                      </button>
                    </div>
                    <PrecisionSlider
                      label="相角柔和羽化 Feather"
                      value={recipe.selective.feather}
                      min={4}
                      max={60}
                      defaultValue={22}
                      unit="°"
                      showPlus={false}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, feather: v },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="最低彩度门限 Chroma Gate"
                      value={Math.round(recipe.selective.minChroma * 1000)}
                      min={8}
                      max={140}
                      defaultValue={36}
                      showPlus={false}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, minChroma: v / 1000 },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="保留色彩度增益 Boost"
                      value={recipe.selective.keptChromaBoost}
                      min={-50}
                      max={80}
                      defaultValue={12}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, keptChromaBoost: v },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="保留色明度微调 Luma"
                      value={recipe.selective.keptLightness}
                      min={-40}
                      max={40}
                      defaultValue={2}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, keptLightness: v },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="黑白银盐反差 Contrast"
                      value={recipe.selective.bwContrast}
                      min={-30}
                      max={60}
                      defaultValue={20}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, bwContrast: v },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="红光谱权重 Red Filter"
                      value={Math.round(recipe.selective.bwRedWeight * 100)}
                      min={0}
                      max={100}
                      defaultValue={36}
                      unit="%"
                      showPlus={false}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, bwRedWeight: v / 100 },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="绿光谱权重 Green Filter"
                      value={Math.round(recipe.selective.bwGreenWeight * 100)}
                      min={0}
                      max={100}
                      defaultValue={52}
                      unit="%"
                      showPlus={false}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, bwGreenWeight: v / 100 },
                        }))
                      }
                    />
                    <PrecisionSlider
                      label="蓝光谱权重 Blue Filter"
                      value={Math.round(recipe.selective.bwBlueWeight * 100)}
                      min={0}
                      max={100}
                      defaultValue={12}
                      unit="%"
                      showPlus={false}
                      onChange={(v) =>
                        updateActiveRecipe((r) => ({
                          ...r,
                          selective: { ...r.selective, bwBlueWeight: v / 100 },
                        }))
                      }
                    />
                  </section>
                </>
              )}

              {/* ==================== TAB 3: DYE-CLOUD GRAIN, HALATION & HDF BLOOM ==================== */}
              {inspectorTab === 'optics' && (
                <>
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>物理卤化银晶体与三层染料云颗粒</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            grainAmount: 0,
                            grainSize: 34,
                            grainRoughness: 46,
                            grainColorAmount: 48,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <label className="cl-field-row">
                      <span>乳剂模型</span>
                      <select
                        className="cl-select"
                        value={recipe.grainMode}
                        onChange={(e) =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            grainMode: e.target.value as GrainEmulsionMode,
                          }))
                        }
                      >
                        <option value="color-dye">彩色负片三层 CMY 染料云 (Noritsu/Frontier)</option>
                        <option value="silver">黑白纯银盐单色晶体颗粒</option>
                      </select>
                    </label>
                    <PrecisionSlider
                      label="颗粒总体密度 Amount"
                      value={recipe.grainAmount}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, grainAmount: v }))}
                    />
                    <PrecisionSlider
                      label="乳剂团簇粒径 Size"
                      value={recipe.grainSize}
                      min={10}
                      max={100}
                      defaultValue={34}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, grainSize: v }))}
                    />
                    <PrecisionSlider
                      label="结晶粗糙度 Roughness"
                      value={recipe.grainRoughness}
                      min={0}
                      max={100}
                      defaultValue={46}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, grainRoughness: v }))}
                    />
                    {recipe.grainMode === 'color-dye' && (
                      <PrecisionSlider
                        label="CMY 彩云微色散度 Dye Chroma"
                        value={recipe.grainColorAmount}
                        min={0}
                        max={100}
                        defaultValue={48}
                        unit="%"
                        showPlus={false}
                        onChange={(v) => updateActiveRecipe((r) => ({ ...r, grainColorAmount: v }))}
                      />
                    )}
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>理光 HDF / 黑柔镜高光漫射 (Optical Bloom)</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            bloomAmount: 0,
                            bloomThreshold: 72,
                            bloomRadius: 42,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="柔焦白雾强度 HDF / Pro-Mist"
                      value={recipe.bloomAmount}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, bloomAmount: v }))}
                    />
                    <PrecisionSlider
                      label="高光起雾阈值 Threshold"
                      value={recipe.bloomThreshold}
                      min={35}
                      max={95}
                      defaultValue={72}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, bloomThreshold: v }))}
                    />
                    <PrecisionSlider
                      label="光学漫射半径 Radius"
                      value={recipe.bloomRadius}
                      min={15}
                      max={100}
                      defaultValue={42}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, bloomRadius: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>胶片片基反射红橙光晕 (Halation)</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            halationAmount: 0,
                            halationThreshold: 76,
                            halationRadius: 34,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="红橙光晕强度 Amount"
                      value={recipe.halationAmount}
                      min={0}
                      max={100}
                      defaultValue={0}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, halationAmount: v }))}
                    />
                    <PrecisionSlider
                      label="高光触发阈值 Threshold"
                      value={recipe.halationThreshold}
                      min={40}
                      max={95}
                      defaultValue={76}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, halationThreshold: v }))}
                    />
                    <PrecisionSlider
                      label="乳剂漫射半径 Radius"
                      value={recipe.halationRadius}
                      min={10}
                      max={100}
                      defaultValue={34}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, halationRadius: v }))}
                    />
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>镜头边缘照度衰减 (cos⁴θ Vignette)</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            vignetteAmount: 0,
                            vignetteMidpoint: 52,
                          }))
                        }
                      >
                        归零
                      </button>
                    </div>
                    <PrecisionSlider
                      label="边缘暗角 / 提亮 Amount"
                      value={recipe.vignetteAmount}
                      min={-100}
                      max={100}
                      defaultValue={0}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, vignetteAmount: v }))}
                    />
                    <PrecisionSlider
                      label="光学中心半径 Midpoint"
                      value={recipe.vignetteMidpoint}
                      min={15}
                      max={85}
                      defaultValue={52}
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, vignetteMidpoint: v }))}
                    />
                  </section>

                  {/* CHARACTER OPTICS SIMULATOR */}
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>传奇光学镜头性格模拟 (Character Optics)</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            swirlBokeh: 0,
                            catsEyeVignette: 0,
                            chromaticAberration: 0,
                            anamorphicStreak: 0,
                            tiltShiftAmount: 0,
                          }))
                        }
                      >
                        归零像差
                      </button>
                    </div>

                    <div className="cl-optics-presets">
                      <button
                        className="cl-optics-chip"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            swirlBokeh: 56,
                            catsEyeVignette: 34,
                            chromaticAberration: 18,
                            anamorphicStreak: 0,
                            tiltShiftAmount: 0,
                          }))
                        }
                        data-tooltip="边缘旋焦与柔和色散"
                      >
                        Helios / 八枚玉旋焦
                      </button>
                      <button
                        className="cl-optics-chip"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            swirlBokeh: 24,
                            catsEyeVignette: 68,
                            chromaticAberration: 12,
                            bloomAmount: Math.max(r.bloomAmount, 22),
                          }))
                        }
                        data-tooltip="大光圈猫眼口径蚀"
                      >
                        Noctilux f/0.95 口蚀
                      </button>
                      <button
                        className="cl-optics-chip"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            anamorphicStreak: 62,
                            anamorphicTint: 'cyan',
                            catsEyeVignette: 26,
                            swirlBokeh: 14,
                          }))
                        }
                        data-tooltip="宽银幕水平拉丝眩光"
                      >
                        2x 变形宽银幕蓝光
                      </button>
                      <button
                        className="cl-optics-chip"
                        onClick={() => {
                          pulseTiltHandle();
                          updateActiveRecipe((r) => ({
                            ...r,
                            tiltShiftAmount: 65,
                            tiltShiftY: 52,
                            tiltShiftWidth: 22,
                            tiltShiftAngle: -8,
                          }));
                        }}
                        data-tooltip="倾斜焦平面微缩景深"
                      >
                        大画幅沙姆移轴
                      </button>
                    </div>

                    <PrecisionSlider
                      label="边缘微旋焦柔化 Swirl Bokeh"
                      value={recipe.swirlBokeh ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, swirlBokeh: v }))}
                    />
                    <PrecisionSlider
                      label="大光圈机械口径蚀 Cat's-Eye"
                      value={recipe.catsEyeVignette ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, catsEyeVignette: v }))}
                    />
                    <PrecisionSlider
                      label="老镜边缘横向色散 Lateral CA"
                      value={recipe.chromaticAberration ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, chromaticAberration: v }))}
                    />
                    <PrecisionSlider
                      label="2x 宽银幕水平拉丝眩光"
                      value={recipe.anamorphicStreak ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, anamorphicStreak: v }))}
                    />
                    {(recipe.anamorphicStreak ?? 0) > 0 && (
                      <label className="cl-field-row" style={{ marginBottom: 6 }}>
                        <span>柱面镜镀膜色泽</span>
                        <select
                          className="cl-select"
                          value={recipe.anamorphicTint ?? 'cyan'}
                          onChange={(e) =>
                            updateActiveRecipe((r) => ({
                              ...r,
                              anamorphicTint: e.target.value as AnamorphicTint,
                            }))
                          }
                        >
                          <option value="cyan">经典蓝青电光拉丝 (Sci-Fi Cyan)</option>
                          <option value="amber">复古琥珀金镀膜拉丝 (Vintage Amber)</option>
                        </select>
                      </label>
                    )}

                    <PrecisionSlider
                      label="大画幅沙姆移轴虚化 Tilt-Shift"
                      value={recipe.tiltShiftAmount ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => {
                        pulseTiltHandle();
                        updateActiveRecipe((r) => ({ ...r, tiltShiftAmount: v }));
                      }}
                    />
                    {(recipe.tiltShiftAmount ?? 0) > 0 && (
                      <>
                        <PrecisionSlider
                          label="沙姆合焦平面位置 Focus Y"
                          value={recipe.tiltShiftY ?? 50}
                          min={5}
                          max={95}
                          defaultValue={50}
                          unit="%"
                          showPlus={false}
                          onChange={(v) => {
                            pulseTiltHandle();
                            updateActiveRecipe((r) => ({ ...r, tiltShiftY: v }));
                          }}
                        />
                        <PrecisionSlider
                          label="清晰景深带宽度 Band"
                          value={recipe.tiltShiftWidth ?? 26}
                          min={8}
                          max={65}
                          defaultValue={26}
                          unit="%"
                          showPlus={false}
                          onChange={(v) => {
                            pulseTiltHandle();
                            updateActiveRecipe((r) => ({ ...r, tiltShiftWidth: v }));
                          }}
                        />
                        <PrecisionSlider
                          label="焦平面摆动倾角 Swing"
                          value={recipe.tiltShiftAngle ?? 0}
                          min={-45}
                          max={45}
                          defaultValue={0}
                          unit="°"
                          onChange={(v) => {
                            pulseTiltHandle();
                            updateActiveRecipe((r) => ({ ...r, tiltShiftAngle: v }));
                          }}
                        />
                      </>
                    )}
                  </section>

                  {/* ORGANIC FILM ARTIFACTS: LIGHT LEAKS, FIRST-FRAME BURN & SILVER DUST */}
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>胶片漏光、片头烧灼与暗盒微痕</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveRecipe((r) => ({
                            ...r,
                            lightLeakAmount: 0,
                            firstFrameBurn: 0,
                            filmDustAmount: 0,
                          }))
                        }
                      >
                        清空痕迹
                      </button>
                    </div>

                    <PrecisionSlider
                      label="海绵密封老化漏光 Light Leak"
                      value={recipe.lightLeakAmount ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, lightLeakAmount: v }))}
                    />
                    {(recipe.lightLeakAmount ?? 0) > 0 && (
                      <>
                        <label className="cl-field-row">
                          <span>漏光光谱路径</span>
                          <select
                            className="cl-select"
                            value={recipe.lightLeakStyle ?? 'warm-amber'}
                            onChange={(e) =>
                              updateActiveRecipe((r) => ({
                                ...r,
                                lightLeakStyle: e.target.value as LightLeakStyle,
                              }))
                            }
                          >
                            <option value="warm-amber">暖橙红片基背透漏光 (Back-Door Amber)</option>
                            <option value="cool-cyan">冷青蓝镜头卡口正漏 (Front-Mount Cyan)</option>
                            <option value="dual-vintage">暖橙 + 青蓝双侧交叉漏光</option>
                          </select>
                        </label>
                        <div className="cl-mono-xs" style={{ marginTop: 4 }}>
                          漏光随机几何形态 Seed
                        </div>
                        <div className="cl-seed-row">
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((sd) => (
                            <button
                              key={sd}
                              className={`cl-seed-pill ${(recipe.lightLeakSeed ?? 1) === sd ? 'is-active' : ''}`}
                              onClick={() => updateActiveRecipe((r) => ({ ...r, lightLeakSeed: sd }))}
                              data-tooltip={`漏光形态 #${sd}`}
                            >
                              #{sd}
                            </button>
                          ))}
                        </div>
                      </>
                    )}

                    <PrecisionSlider
                      label="135 片头第一帧半烧灼 Burn"
                      value={recipe.firstFrameBurn ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, firstFrameBurn: v }))}
                    />
                    <PrecisionSlider
                      label="银盐微尘与输片细痕 Dust"
                      value={recipe.filmDustAmount ?? 0}
                      min={0}
                      max={100}
                      defaultValue={0}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveRecipe((r) => ({ ...r, filmDustAmount: v }))}
                    />
                  </section>
                </>
              )}

              {/* ==================== TAB 4: FRAMES, DIPTYCH, 9-GRID SIGNATURE WATERMARK & AUTO-EXIF ==================== */}
              {inspectorTab === 'frame' && (
                <>
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>摄影师个人透明签名水印 (裸片直出 / 九宫格)</span>
                      <label className="cl-switch-label">
                        <input
                          type="checkbox"
                          checked={Boolean(frame.watermarkEnabled)}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({
                              ...f,
                              watermarkEnabled: e.target.checked,
                            }))
                          }
                        />
                        <span>{frame.watermarkEnabled ? '已启用水印' : '开启水印'}</span>
                      </label>
                    </div>

                    <div className="cl-wm-card">
                      <div className="cl-inline-2col">
                        <button
                          type="button"
                          className="cl-btn cl-btn-accent cl-btn-full"
                          onClick={() => watermarkInputRef.current?.click()}
                          data-tooltip="支持透明背景 PNG / SVG / WebP"
                        >
                          导入透明签名 (PNG/SVG)
                        </button>
                        {frame.watermarkUrl ? (
                          <button
                            type="button"
                            className="cl-btn cl-btn-full"
                            onClick={() =>
                              updateActiveFrame((f) => ({
                                ...f,
                                watermarkEnabled: false,
                                watermarkUrl: '',
                              }))
                            }
                          >
                            清除当前签名
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="cl-btn cl-btn-full"
                            onClick={handleGenerateTextWatermark}
                            data-tooltip="无现成 PNG 时快速生成透明手写签名"
                          >
                            一键生成文字签名
                          </button>
                        )}
                      </div>

                      <div className="cl-wm-gen-row">
                        <input
                          type="text"
                          className="cl-text-input"
                          placeholder={frame.photographer || '输入署名快速生成透明印记...'}
                          value={signatureGenText}
                          onChange={(e) => setSignatureGenText(e.target.value)}
                        />
                        <select
                          className="cl-select"
                          value={signatureGenStyle}
                          onChange={(e) =>
                            setSignatureGenStyle(
                              e.target.value as 'script' | 'architect' | 'seal'
                            )
                          }
                        >
                          <option value="script">手写体</option>
                          <option value="architect">极简字标</option>
                          <option value="seal">朱砂篆印</option>
                        </select>
                        <button
                          type="button"
                          className="cl-btn"
                          onClick={handleGenerateTextWatermark}
                        >
                          生成
                        </button>
                      </div>

                      {frame.watermarkUrl && (
                        <>
                          <div className="cl-wm-layout-row">
                            <div
                              className="cl-wm-9grid"
                              data-tooltip="点击九宫格锚点切换签名位置"
                            >
                              {WATERMARK_GRID_OPTIONS.map((opt) => {
                                const isPos =
                                  (frame.watermarkPosition || 'bottom-right') === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    className={`cl-wm-cell ${isPos ? 'is-active' : ''}`}
                                    onClick={() =>
                                      updateActiveFrame((f) => ({
                                        ...f,
                                        watermarkEnabled: true,
                                        watermarkPosition: opt.id as WatermarkGridPosition,
                                      }))
                                    }
                                    aria-label={opt.label}
                                    data-tooltip={opt.label}
                                  />
                                );
                              })}
                            </div>

                            <div className="cl-wm-preview-box">
                              <img src={frame.watermarkUrl} alt="Signature Watermark" />
                            </div>
                          </div>

                          <label className="cl-field-row">
                            <span>墨色与反白适配</span>
                            <select
                              className="cl-select"
                              value={frame.watermarkTone || 'original'}
                              onChange={(e) =>
                                updateActiveFrame((f) => ({
                                  ...f,
                                  watermarkTone: e.target.value as WatermarkToneMode,
                                }))
                              }
                            >
                              <option value="original">保持 PNG/SVG 原始色彩</option>
                              <option value="auto-contrast">智能明暗反色 (暗底反白/亮底纯黑)</option>
                              <option value="white">纯白银盐反白墨 (#F8F6F0)</option>
                              <option value="black">宣纸纯黑浓墨 (#141414)</option>
                            </select>
                          </label>

                          <PrecisionSlider
                            label="签名尺寸比例 Scale"
                            value={frame.watermarkScale ?? 100}
                            min={20}
                            max={240}
                            defaultValue={100}
                            unit="%"
                            showPlus={false}
                            onChange={(v) =>
                              updateActiveFrame((f) => ({ ...f, watermarkScale: v }))
                            }
                          />

                          <PrecisionSlider
                            label="签名不透明度 Opacity"
                            value={frame.watermarkOpacity ?? 82}
                            min={10}
                            max={100}
                            defaultValue={82}
                            unit="%"
                            showPlus={false}
                            onChange={(v) =>
                              updateActiveFrame((f) => ({ ...f, watermarkOpacity: v }))
                            }
                          />

                          <div className="cl-inline-2col">
                            <PrecisionSlider
                              label="横向边距 X"
                              value={frame.watermarkMarginX ?? 4}
                              min={0}
                              max={25}
                              step={0.5}
                              defaultValue={4}
                              unit="%"
                              showPlus={false}
                              onChange={(v) =>
                                updateActiveFrame((f) => ({ ...f, watermarkMarginX: v }))
                              }
                            />
                            <PrecisionSlider
                              label="纵向边距 Y"
                              value={frame.watermarkMarginY ?? 4}
                              min={0}
                              max={25}
                              step={0.5}
                              defaultValue={4}
                              unit="%"
                              showPlus={false}
                              onChange={(v) =>
                                updateActiveFrame((f) => ({ ...f, watermarkMarginY: v }))
                              }
                            />
                          </div>

                          <label className="cl-toggle-row">
                            <input
                              type="checkbox"
                              checked={watermarkAutoApply}
                              onChange={(e) => {
                                const nextAuto = e.target.checked;
                                setWatermarkAutoApply(nextAuto);
                                saveWatermarkPreference(
                                  extractWatermarkPatchFromFrame(frame, nextAuto)
                                );
                              }}
                            />
                            <span>记忆此签名与边距，新导入底片自动套用（无需开启画框）</span>
                          </label>
                        </>
                      )}
                    </div>
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>{FRAME_STYLES.length} 款艺术、佳节与暗房装裱系统</span>
                      <label className="cl-switch-label">
                        <input
                          type="checkbox"
                          checked={frame.enabled}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({ ...f, enabled: e.target.checked }))
                          }
                        />
                        <span>{frame.enabled ? '已启用画框' : '开启画框'}</span>
                      </label>
                    </div>

                    <div className="cl-scene-pills cl-frame-cat-bar">
                      {(
                        [
                          ['all', `全部 ${FRAME_STYLES.length}`],
                          ['signature', '独创/邮票'],
                          ['festival', '佳节限定'],
                          ['gallery', '经典画廊'],
                          ['film', '胶片暗房'],
                          ['multi', '多联印相'],
                        ] as Array<[FrameCategoryId, string]>
                      ).map(([catId, label]) => (
                        <button
                          key={catId}
                          type="button"
                          className={`cl-scene-pill ${frameCategory === catId ? 'is-active' : ''}`}
                          onClick={() => setFrameCategory(catId)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="cl-frame-grid">
                      {FRAME_STYLES.filter(
                        (st) => frameCategory === 'all' || st.category === frameCategory
                      ).map((st) => {
                        const active = frame.enabled && frame.styleId === st.id;
                        return (
                          <button
                            key={st.id}
                            className={`cl-frame-card ${active ? 'is-selected' : ''}`}
                            onClick={() =>
                              updateActiveFrame((f) => ({
                                ...f,
                                enabled: true,
                                styleId: st.id,
                              }))
                            }
                          >
                            <div className="cl-frame-card-top">
                              <strong>{st.name}</strong>
                              <span>{st.tag}</span>
                            </div>
                            <small>{st.subtitle}</small>
                          </button>
                        );
                      })}
                    </div>

                    {(frame.styleId === 'diptych-side' || frame.styleId === 'diptych-stack') && (
                      <label className="cl-field-col">
                        <span>双联副图来源</span>
                        <select
                          className="cl-select"
                          value={frame.partnerPhotoId}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({ ...f, partnerPhotoId: e.target.value }))
                          }
                        >
                          <option value="">
                            {photos.length > 1 ? '自动配对胶片条下一张照片' : '当前照片 2.0x 局部细节特写'}
                          </option>
                          {photos
                            .filter((p) => p.id !== activePhoto.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                配对：{p.meta.filename}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </section>

                  {/* AUTO-EXIF PREFILL & MANUAL EDIT SECTION */}
                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>拍摄参数自动识别与手动定制</span>
                      <button
                        className="cl-mini-link"
                        onClick={() =>
                          updateActiveFrame((f) =>
                            buildFrameFromPhotoExif(activePhoto.meta, f, recipe.profileId)
                          )
                        }
                      >
                        重新识别回填原片 EXIF
                      </button>
                    </div>

                    <div className={`cl-exif-status ${activePhoto.meta.exifDetected ? 'is-detected' : 'is-empty'}`}>
                      {activePhoto.meta.exifDetected
                        ? `已识别原片 ${activePhoto.meta.detectedFields?.length ?? 0} 项拍摄参数`
                        : '未检测到原片 EXIF，可手动填写'}
                    </div>

                    <div className="cl-form-stack">
                      <label className="cl-field-col">
                        <span>
                          机身型号 / 主标题{' '}
                          {frame.manualOverrides.cameraText && <em className="cl-edited-tag">已手动修改</em>}
                        </span>
                        <div className="cl-input-with-preset">
                          <input
                            className="cl-text-input"
                            value={frame.cameraText}
                            onChange={(e) => editFrameField('cameraText', e.target.value)}
                            placeholder="自动识别或手动输入，如 Leica M11-P"
                          />
                          <button
                            className="cl-mini-btn"
                            onClick={() => {
                              const opt = BRAND_OPTIONS.find((b) => b.id === frame.brandLogo);
                              if (opt && opt.defaultCamera) {
                                updateActiveFrame((f) => ({
                                  ...f,
                                  cameraText: opt.defaultCamera,
                                  lensText: opt.defaultLens,
                                  manualOverrides: {
                                    ...f.manualOverrides,
                                    cameraText: true,
                                    lensText: true,
                                  },
                                }));
                              }
                            }}
                          >
                            旗舰预设
                          </button>
                        </div>
                      </label>

                      <label className="cl-field-col">
                        <span>
                          光学镜头 / 副标题{' '}
                          {frame.manualOverrides.lensText && <em className="cl-edited-tag">已手动修改</em>}
                        </span>
                        <input
                          className="cl-text-input"
                          value={frame.lensText}
                          onChange={(e) => editFrameField('lensText', e.target.value)}
                          placeholder="自动识别或手动输入镜头规格"
                        />
                      </label>

                      <div className="cl-inline-4col">
                        <label className="cl-field-col">
                          <span>焦距</span>
                          <input
                            className="cl-text-input"
                            value={frame.focalText}
                            placeholder="35mm"
                            onChange={(e) => editFrameField('focalText', e.target.value)}
                          />
                        </label>
                        <label className="cl-field-col">
                          <span>光圈</span>
                          <input
                            className="cl-text-input"
                            value={frame.apertureText}
                            placeholder="f/2.0"
                            onChange={(e) => editFrameField('apertureText', e.target.value)}
                          />
                        </label>
                        <label className="cl-field-col">
                          <span>快门</span>
                          <input
                            className="cl-text-input"
                            value={frame.shutterText}
                            placeholder="1/500s"
                            onChange={(e) => editFrameField('shutterText', e.target.value)}
                          />
                        </label>
                        <label className="cl-field-col">
                          <span>感光度</span>
                          <input
                            className="cl-text-input"
                            value={frame.isoText}
                            placeholder="ISO 100"
                            onChange={(e) => editFrameField('isoText', e.target.value)}
                          />
                        </label>
                      </div>

                      <div className="cl-inline-2col">
                        <label className="cl-field-col">
                          <span>摄影师署名 (写入 Artist)</span>
                          <input
                            className="cl-text-input"
                            value={frame.photographer}
                            onChange={(e) => editFrameField('photographer', e.target.value)}
                            placeholder="Photographer / Studio"
                          />
                        </label>
                        <label className="cl-field-col">
                          <span>拍摄日期</span>
                          <input
                            className="cl-text-input"
                            value={frame.dateText}
                            onChange={(e) => editFrameField('dateText', e.target.value)}
                            placeholder="2026.12.02"
                          />
                        </label>
                      </div>

                      <label className="cl-field-col">
                        <span>胶片边码 / 展览题注</span>
                        <input
                          className="cl-text-input"
                          value={frame.captionText}
                          onChange={(e) => editFrameField('captionText', e.target.value)}
                          placeholder="如 KODAK PORTRA 400 / EXHIBITION ARCHIVE"
                        />
                      </label>
                    </div>
                  </section>

                  <section className="cl-panel-section">
                    <div className="cl-section-title">
                      <span>品牌徽标、字体气质与自定义签名印章</span>
                    </div>

                    <label className="cl-field-row">
                      <span>品牌标志</span>
                      <select
                        className="cl-select"
                        value={frame.brandLogo}
                        onChange={(e) => {
                          const nextBrand = e.target.value as BrandId;
                          updateActiveFrame((f) => ({
                            ...f,
                            enabled: true,
                            syncBrandWithProfile: false,
                            brandLogo: nextBrand,
                          }));
                        }}
                      >
                        {BRAND_OPTIONS.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="cl-toggle-row">
                      <input
                        type="checkbox"
                        checked={frame.syncBrandWithProfile}
                        onChange={(e) =>
                          updateActiveFrame((f) => ({ ...f, syncBrandWithProfile: e.target.checked }))
                        }
                      />
                      <span>品牌标志跟随色彩预设</span>
                    </label>

                    <div className="cl-inline-2col">
                      <label className="cl-field-col">
                        <span>排版字体风格</span>
                        <select
                          className="cl-select"
                          value={frame.fontVoice}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({
                              ...f,
                              fontVoice: e.target.value as FrameFontVoice,
                            }))
                          }
                        >
                          <option value="sans">小米 MiSans 温润体 (默认)</option>
                          <option value="serif">古典画册衬线体 (Serif)</option>
                          <option value="mono">暗房等宽技术体 (Mono)</option>
                        </select>
                      </label>

                      <label className="cl-field-col">
                        <span>外框画幅比例</span>
                        <select
                          className="cl-select"
                          value={frame.aspectRatio}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({
                              ...f,
                              aspectRatio: e.target.value as FrameAspectRatio,
                            }))
                          }
                        >
                          <option value="original">随原片比例</option>
                          <option value="4:5">4 : 5 展览竖幅</option>
                          <option value="1:1">1 : 1 中画幅方框</option>
                          <option value="3:2">3 : 2 经典 135</option>
                          <option value="4:3">4 : 3 经典 645</option>
                          <option value="16:9">16 : 9 宽画幅</option>
                          <option value="9:16">9 : 16 竖向满幅</option>
                        </select>
                      </label>
                    </div>

                    <div className="cl-inline-2col">
                      <label className="cl-field-col">
                        <span>标志配色</span>
                        <select
                          className="cl-select"
                          value={frame.logoColorMode}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({
                              ...f,
                              logoColorMode: e.target.value as 'authentic' | 'monochrome',
                            }))
                          }
                        >
                          <option value="authentic">原厂标准色</option>
                          <option value="monochrome">单色油墨</option>
                        </select>
                      </label>

                      <label className="cl-field-col">
                        <span>卡纸基材</span>
                        <select
                          className="cl-select"
                          value={frame.paperStock}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({
                              ...f,
                              paperStock: e.target.value as PaperStockId,
                            }))
                          }
                        >
                          <option value="pure-white">典藏纯白 (#FFFFFF)</option>
                          <option value="museum-cream">博物馆棉白 (#F5F2EB)</option>
                          <option value="darkroom-charcoal">暗房炭灰 (#1B1C1E)</option>
                          <option value="obsidian-black">片基纯黑 (#0B0B0C)</option>
                          <option value="auto-ambient">同源主色暗调</option>
                        </select>
                      </label>
                    </div>

                    {/* Custom PNG/SVG Stamp Upload */}
                    <div className="cl-stamp-box">
                      <div className="cl-inline-2col">
                        <button className="cl-btn cl-btn-full" onClick={() => stampInputRef.current?.click()}>
                          导入签名 / 印章 (PNG/SVG)
                        </button>
                        {frame.customStampUrl && (
                          <button
                            className="cl-btn cl-btn-full"
                            onClick={() => updateActiveFrame((f) => ({ ...f, customStampUrl: '' }))}
                          >
                            清除自定义印章
                          </button>
                        )}
                      </div>
                      {frame.customStampUrl && (
                        <>
                          <label className="cl-field-row">
                            <span>印章位置</span>
                            <select
                              className="cl-select"
                              value={frame.stampPosition}
                              onChange={(e) =>
                                updateActiveFrame((f) => ({
                                  ...f,
                                  stampPosition: e.target.value as FrameConfig['stampPosition'],
                                }))
                              }
                            >
                              <option value="bar-right">留白底栏右侧</option>
                              <option value="bottom-right">画面内右下角</option>
                              <option value="bottom-left">画面内左下角</option>
                            </select>
                          </label>
                          <PrecisionSlider
                            label="印章尺寸比例"
                            value={frame.stampScale}
                            min={40}
                            max={180}
                            defaultValue={100}
                            unit="%"
                            showPlus={false}
                            onChange={(v) => updateActiveFrame((f) => ({ ...f, stampScale: v }))}
                          />
                          <PrecisionSlider
                            label="印章油墨不透明度"
                            value={frame.stampOpacity}
                            min={20}
                            max={100}
                            defaultValue={88}
                            unit="%"
                            showPlus={false}
                            onChange={(v) => updateActiveFrame((f) => ({ ...f, stampOpacity: v }))}
                          />
                        </>
                      )}
                    </div>

                    <PrecisionSlider
                      label="留白边距比例 Border"
                      value={frame.borderScale}
                      min={50}
                      max={175}
                      defaultValue={100}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveFrame((f) => ({ ...f, borderScale: v }))}
                    />
                    <PrecisionSlider
                      label="品牌标志尺寸 Logo Scale"
                      value={frame.logoScale}
                      min={60}
                      max={150}
                      defaultValue={100}
                      unit="%"
                      showPlus={false}
                      onChange={(v) => updateActiveFrame((f) => ({ ...f, logoScale: v }))}
                    />
                    <PrecisionSlider
                      label="画幅悬浮投影 Shadow"
                      value={frame.shadowIntensity}
                      min={0}
                      max={100}
                      defaultValue={48}
                      showPlus={false}
                      onChange={(v) => updateActiveFrame((f) => ({ ...f, shadowIntensity: v }))}
                    />

                    <div className="cl-check-grid">
                      <label className="cl-toggle-row">
                        <input
                          type="checkbox"
                          checked={frame.innerHairline}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({ ...f, innerHairline: e.target.checked }))
                          }
                        />
                        <span>压凹细线内框</span>
                      </label>
                      <label className="cl-toggle-row">
                        <input
                          type="checkbox"
                          checked={frame.showPalette}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({ ...f, showPalette: e.target.checked }))
                          }
                        />
                        <span>显示五色卡条</span>
                      </label>
                      <label className="cl-toggle-row">
                        <input
                          type="checkbox"
                          checked={frame.showDateStamp}
                          onChange={(e) =>
                            updateActiveFrame((f) => ({ ...f, showDateStamp: e.target.checked }))
                          }
                        />
                        <span>石英胶片日期戳</span>
                      </label>
                    </div>
                  </section>
                </>
              )}
            </div>
          )}
        </aside>
      </div>

      <OnboardingTour
        open={onboardingOpen}
        onComplete={handleCompleteOnboarding}
        onPrepareStep={(idx) => {
          if (typeof window !== 'undefined' && window.innerWidth >= 1140) {
            if (idx === 1 && !leftDockOpen) setLeftDockOpen(true);
            if (idx === 2 && !rightDockOpen) setRightDockOpen(true);
          }
        }}
      />

      <PreferencesModal
        open={prefsOpen}
        initialTab={prefsInitialTab}
        desktopInfo={desktopInfo}
        settings={appSettings}
        lutViewMode={lutViewMode}
        onChangeLutViewMode={handleChangeLutViewMode}
        cacheStats={cacheStats}
        serverLogFile={serverLogFile}
        serverLogs={serverLogs}
        clientLogs={getClientLogs()}
        showFloatingLogDrawer={showLogDrawer}
        onToggleFloatingLogDrawer={() => setShowLogDrawer((v) => !v)}
        onRefreshLogs={refreshDiagnosticLogs}
        onClearClientLogs={() => {
          clearClientLogs();
          bumpClientLogTick((n) => n + 1);
        }}
        onClose={() => {
          setPrefsOpen(false);
        }}
        onSaveSettings={handleSavePreferences}
        onReplayOnboarding={() => setOnboardingOpen(true)}
        onBrowseCacheDir={(currentDir) => {
          setFolderModalInitialPath(currentDir);
          setFolderModalMode('pick-cache-dir');
        }}
        onOpenDirInOs={(path) => {
          void apiOpenFolderInOs(path).catch((err) =>
            setErrorBanner(err instanceof Error ? err.message : '无法在系统中打开目录')
          );
        }}
        onRevealPathInOs={(path) => {
          void handleRevealPathInOs(path);
        }}
        onClearCache={async (clearImports) => {
          const stats = await apiClearDiskCache(clearImports);
          setCacheStats(stats);
        }}
        onClearSavedSession={async () => {
          await apiClearPersistedSession();
          setSessionSavedAt('');
        }}
      />

      <ContactLightboxOverlay
        open={lightboxOpen}
        photos={photos}
        activePhotoId={activePhoto?.id ?? ''}
        filterMode={filmstripFilter}
        uiLanguage={activeUiLang}
        onChangeFilterMode={setFilmstripFilter}
        onSelectPhoto={(id, exitToDarkroom) => {
          setActivePhotoId(id);
          if (exitToDarkroom) {
            setLightboxOpen(false);
          }
        }}
        onTogglePick={(id) => togglePhotoPick(id)}
        onSetRating={(stars, id) => setPhotoRating(stars, id)}
        onCompareWithActive={(candId) => {
          setCompareCandidateId(candId);
          setLightboxOpen(false);
          setDualCompareOpen(true);
        }}
        onOpenSelectiveSync={() => setSelectiveSyncOpen(true)}
        onClose={() => setLightboxOpen(false)}
      />

      <DualCompareStage
        open={dualCompareOpen}
        photos={photos}
        selectPhoto={activePhoto}
        candidatePhoto={
          photos.find((p) => p.id === compareCandidateId && p.id !== activePhoto?.id) ??
          photos.find((p) => p.id !== activePhoto?.id) ??
          null
        }
        loupeActive={loupeKeyHeld || loupePinned}
        loupeMag={loupeMag}
        uiLanguage={activeUiLang}
        resolveLutForRecipe={resolveLutForRecipe}
        onToggleLoupePinned={() => setLoupePinned((v) => !v)}
        onToggleLoupeMag={() => setLoupeMag((m) => (m === 2 ? 4 : 2))}
        onChangeCandidateId={setCompareCandidateId}
        onSwapSelectAndCandidate={() => {
          const curA = activePhoto?.id;
          const curB =
            photos.find((p) => p.id === compareCandidateId && p.id !== curA)?.id ??
            photos.find((p) => p.id !== curA)?.id;
          if (curA && curB) {
            setActivePhotoId(curB);
            setCompareCandidateId(curA);
          }
        }}
        onAdoptCandidateAsSelect={(candId) => {
          setActivePhotoId(candId);
          setDualCompareOpen(false);
        }}
        onRequestUpgradePhoto={(photo) => {
          if (photo.isLazyStub && photo.filePath) {
            void upgradeLazyPhotoAsset(photo, autoNormalizeOnImport, appSettings.previewMaxEdge);
          }
        }}
        onTogglePick={(id) => togglePhotoPick(id)}
        onSetRating={(stars, id) => setPhotoRating(stars, id)}
        onClose={() => setDualCompareOpen(false)}
      />

      <SelectiveSyncModal
        open={selectiveSyncOpen}
        sourcePhoto={activePhoto}
        allPhotos={photos}
        filteredPhotos={targetBatchPhotos}
        emulsionLabel={activePhoto ? describeRecipeEmulsion(activePhoto.recipe) : '标准'}
        uiLanguage={activeUiLang}
        onConfirmSync={handleExecuteSelectiveSync}
        onClose={() => setSelectiveSyncOpen(false)}
      />

      <FolderWorkspaceModal
        open={folderModalMode !== 'off'}
        mode={folderModalMode === 'pick-cache-dir' ? 'pick-cache-dir' : 'open-workspace'}
        initialPath={folderModalInitialPath}
        onClose={() => setFolderModalMode('off')}
        onSelectFolder={handleOpenFolderSelected}
      />
    </div>
  );
};
