export type BrandId =
  | 'fujifilm'
  | 'ricoh'
  | 'pentax'
  | 'kodak'
  | 'olympus'
  | 'minolta'
  | 'hasselblad'
  | 'leica'
  | 'sony'
  | 'nikon'
  | 'canon'
  | 'zeiss'
  | 'mamiya'
  | 'contax'
  | 'ilford'
  | 'cinestill'
  | 'polaroid'
  | 'apple'
  | 'minimal'
  | 'none';

export type ProfileBrandGroup =
  | 'all'
  | 'blackgold'
  | 'sony'
  | 'fujifilm'
  | 'olympus'
  | 'minolta'
  | 'ricoh'
  | 'kodak'
  | 'hasselblad'
  | 'leica'
  | 'zeiss'
  | 'canikon'
  | 'lab'
  | 'custom';

export type ProfileSceneTag =
  | '人像'
  | '街拍'
  | '风光'
  | '胶片'
  | '日常'
  | '电影'
  | '黑白'
  | '夜景';

export type MixerBandId =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export interface ColorMixerBand {
  hue: number;       // -45 .. +45 deg
  chroma: number;    // -100 .. +100
  lightness: number; // -100 .. +100
}

export interface GradingWheel {
  hue: number;  // 0 .. 360 deg
  sat: number;  // 0 .. 100
  luma: number; // -50 .. +50
}

export interface SelectiveTarget {
  id: string;
  label: string;
  hue: number;   // 0 .. 360 OKLCH hue angle
  range: number; // half-width in degrees (8 .. 75)
}

export type SpatialMaskMode = 'global' | 'paint' | 'radial';

export interface SelectiveColorConfig {
  enabled: boolean;
  targets: SelectiveTarget[];
  feather: number;          // 4 .. 60 deg smooth transition
  minChroma: number;        // 0.008 .. 0.15 chroma gate
  keptChromaBoost: number;  // -50 .. +80
  keptLightness: number;    // -40 .. +40
  excludeSkin: boolean;     // Prevent red/orange/yellow selection from leaking onto portrait skin
  bwRedWeight: number;      // 0 .. 1
  bwGreenWeight: number;    // 0 .. 1
  bwBlueWeight: number;     // 0 .. 1
  bwContrast: number;       // -30 .. +60
  bwToneHue: number;        // 0 .. 360
  bwToneStrength: number;   // 0 .. 40

  // Spatial intersection mask (anti-spill in background)
  spatialMode: SpatialMaskMode;
  radialCenter: [number, number]; // [0..1, 0..1]
  radialInner: number;            // 5 .. 80 %
  radialOuter: number;            // 15 .. 120 %
  radialInvert: boolean;
}

export type CurveChannelId = 'master' | 'red' | 'green' | 'blue';

export interface ToneCurvesConfig {
  master: Array<[number, number]>;
  red: Array<[number, number]>;
  green: Array<[number, number]>;
  blue: Array<[number, number]>;
}

export type GrainEmulsionMode = 'color-dye' | 'silver';
export type OutputColorGamut = 'srgb' | 'display-p3';
export type CanvasBackdropId = 'obsidian' | 'pure-black' | 'gray-18';
export type FilmstripFilterMode = 'all' | 'picked' | 'rated3' | 'edited' | 'raw';
export type TestStripMode = 'off' | 'exposure' | 'ymc-yellow' | 'ymc-magenta' | 'contrast';
export type LightLeakStyle = 'warm-amber' | 'cool-cyan' | 'dual-vintage';
export type AnamorphicTint = 'cyan' | 'amber';
export type ScopeViewMode = 'histogram' | 'parade' | 'vectorscope' | 'false-color';

export type CropAspectPresetId =
  | 'free'
  | 'original'
  | '3:2'
  | '4:5'
  | '1:1'
  | '16:9'
  | '4:3'
  | '65:24'
  | '6:7'
  | '2.39:1';

export interface CropGeometryConfig {
  rotate90: 0 | 1 | 2 | 3; // Clockwise 90-degree increments (0, 90, 180, 270)
  flipH: boolean;
  flipV: boolean;
  straighten: number;      // -45 .. +45 degrees fine horizon level
  aspectPreset: CropAspectPresetId;
  aspectPortrait: boolean; // Swaps W:H orientation of locked aspect ratios
  cropX: number;           // 0 .. 0.95 normalized left in upright inscribed frame
  cropY: number;           // 0 .. 0.95 normalized top in upright inscribed frame
  cropW: number;           // 0.05 .. 1.0 normalized width
  cropH: number;           // 0.05 .. 1.0 normalized height
}

export type LocalMaskType = 'linear' | 'radial' | 'brush' | 'luma-range' | 'color-range';

export type SpotHealMode = 'heal' | 'clone';

export interface SpotHealPatch {
  id: string;
  tx: number;      // 0..1 target blemish center X in source image UV
  ty: number;      // 0..1 target blemish center Y in source image UV
  sx: number;      // 0..1 clean sample source center X in source image UV
  sy: number;      // 0..1 clean sample source center Y in source image UV
  radius: number;  // 0.003 .. 0.14 normalized to min(srcW, srcH)
  feather: number; // 0 .. 100 % edge feather
  mode: SpotHealMode;
}

export interface LocalMaskAdjustments {
  exposure: number;    // -3.0 .. +3.0 EV
  temperature: number; // -100 .. +100
  tint: number;        // -100 .. +100
  contrast: number;    // -100 .. +100
  highlights: number;  // -100 .. +100
  shadows: number;     // -100 .. +100
  saturation: number;  // -100 .. +100
  clarity: number;     // -50 .. +100
  dehaze: number;      // -50 .. +100
  sharpen: number;     // 0 .. 120
}

export interface LocalMaskLayer {
  id: string;
  name: string;
  type: LocalMaskType;
  enabled: boolean;
  invert: boolean;
  opacity: number; // 0 .. 100 %

  // 1. Linear Gradient (100% at start -> 0% at end)
  linearStart: [number, number];
  linearEnd: [number, number];

  // 2. Rotatable Elliptical Radial Spotlight
  radialCenter: [number, number];
  radialRx: number;      // 0.04 .. 1.0
  radialRy: number;      // 0.04 .. 1.0
  radialAngle: number;   // -180 .. +180 deg
  radialFeather: number; // 0 .. 100 %

  // 3. Luminance Range (0..1 perceptual lightness)
  lumaMin: number;       // 0 .. 1
  lumaMax: number;       // 0 .. 1
  lumaFeather: number;   // 0.02 .. 0.45

  // 4. Color Range (OKLCH hue & chroma)
  colorHue: number;       // 0 .. 360 deg
  colorRange: number;     // 5 .. 90 deg half-width
  colorFeather: number;   // 4 .. 60 deg
  colorMinChroma: number; // 0.01 .. 0.20

  // True when user has painted on this layer's brush canvas (primary brush or range-erase refinement)
  hasBrushData?: boolean;

  adjustments: LocalMaskAdjustments;
}

export interface DodgeBurnConfig {
  enabled: boolean;
  // 1. Graduated ND Filter (光学灰渐变镜)
  gndEnabled: boolean;
  gndStops: number;     // -2.5 .. +2.5 EV
  gndPosition: number;  // 5 .. 95 %
  gndSoftness: number;  // 5 .. 90 %
  gndAngle: number;     // -180 .. +180 deg (0 = top-to-bottom sky darkener)
  gndWarmth: number;    // -60 .. +60 (sunset amber vs twilight cool)

  // 2. Radial Elliptical Spotlight / Edge Burn (径向局部追光 / 四周压暗)
  radialEnabled: boolean;
  radialStops: number;           // -2.5 .. +2.5 EV
  radialCenter: [number, number];
  radialInner: number;           // 5 .. 80 %
  radialOuter: number;           // 15 .. 120 %
  radialInvert: boolean;         // false = dodge/burn inside spotlight, true = outside

  // 3. Hand-painted 16-bit Linear Dodge & Burn Map (手绘遮挡提亮与加光压暗笔)
  brushEnabled: boolean;
}

export type FilmFormatId = 'half135' | '135' | '645' | '6x6' | '6x7' | '4x5';
export type SpectralProcessId = 'c41' | 'ecn2' | 'e6' | 'push1' | 'push2' | 'pull1';
export type SpectralPrintMediumId =
  | 'kodak_endura'
  | 'fuji_crystal'
  | 'kodak_2383'
  | 'frontier_sp3000'
  | 'noritsu_hs1800'
  | 'clean_scan';

export interface SpectralDarkroomConfig {
  enabled: boolean;
  filmStock: string;
  process: SpectralProcessId;
  bleachBypass: number;          // 0 .. 100 %
  printMedium: SpectralPrintMediumId;
  enlargerExp: number;           // -2.0 .. +2.0 EV
  filterYellow: number;          // -50 .. +50
  filterMagenta: number;         // -50 .. +50
  filterCyan: number;            // -50 .. +50
  preFlash: number;              // 0 .. 40
  dirCoupler: number;            // 0 .. 100 (GPU spatial inter-layer DIR edge inhibition & chroma purity)
  filmFormat: FilmFormatId;
}

export interface DevelopRecipe {
  profileId: string;
  profileStrength: number; // 0 .. 150
  outputGamut: OutputColorGamut;

  // 81-Band Physical Spectral Darkroom (when enabled, overrides static profile 3D LUT)
  spectral: SpectralDarkroomConfig;

  // Non-destructive 2D Geometry, Crop, Horizon Straighten & Mirror Flip
  geometry: CropGeometryConfig;

  // 16-Bit Scene-Linear Darkroom Dodging & Burning
  dodgeBurn: DodgeBurnConfig;

  // Multi-Layer Local Adjustment Masks (up to 8 layers: Linear, Radial, Brush, Luminance & Color Range)
  localMasks: LocalMaskLayer[];

  // Non-destructive Sensor Dust, Film Scan Fleck & Portrait Blemish Spot Healing
  spotHeals?: SpotHealPatch[];

  // Base Photometry
  exposure: number;    // -3.0 .. +3.0 EV
  temperature: number; // -100 .. +100
  tint: number;        // -100 .. +100
  contrast: number;    // -100 .. +100
  highlights: number;  // -100 .. +100
  shadows: number;     // -100 .. +100
  whites: number;      // -100 .. +100
  blacks: number;      // -100 .. +100

  // Sensitometric Curve + 4-Channel Interactive Spline Curve
  toe: number;         // 0 .. 100
  slope: number;       // -50 .. +50
  shoulder: number;    // 0 .. 100
  matteFade: number;   // 0 .. 40
  curves: ToneCurvesConfig;

  // Presence, Optical Sharpening, High-ISO NR, Dehaze & Portrait Protection
  clarity: number;         // -50 .. +100
  dehaze: number;          // -50 .. +100 (scene-linear dark-channel atmospheric transmission)
  sharpenAmount: number;   // 0 .. 150 (OKLab luminance edge-acutance unsharp mask)
  sharpenRadius: number;   // 0.5 .. 3.0 px
  sharpenMasking: number;  // 0 .. 100 (flat-area noise suppression gate)
  lumaDenoise: number;     // 0 .. 100 (edge-preserving bilateral luminance NR)
  chromaDenoise: number;   // 0 .. 100 (CMOS high-ISO shadow color-blotch suppression)
  vibrance: number;        // -100 .. +100
  saturation: number;      // -100 .. +100
  skinProtection: number;  // 0 .. 100 (protects natural skin phase against extreme LUT casts)

  // Camera Calibration 3-Primaries
  calRedHue: number;
  calRedSat: number;
  calGreenHue: number;
  calGreenSat: number;
  calBlueHue: number;
  calBlueSat: number;

  // 8-Channel OKLCH Mixer
  mixer: Record<MixerBandId, ColorMixerBand>;

  // 3-Way Split Toning
  shadowsWheel: GradingWheel;
  midtonesWheel: GradingWheel;
  highlightsWheel: GradingWheel;
  gradingBalance: number; // -50 .. +50

  // Selective Color
  selective: SelectiveColorConfig;

  // Film Emulsion & Optical Diffusion
  grainMode: GrainEmulsionMode;
  grainAmount: number;         // 0 .. 100
  grainSize: number;           // 10 .. 100
  grainRoughness: number;      // 0 .. 100
  grainColorAmount: number;    // 0 .. 100 (CMY 3-layer dye cloud micro-dispersion)

  halationAmount: number;      // 0 .. 100 (Red-orange film base anti-halation scatter)
  halationThreshold: number;   // 40 .. 95
  halationRadius: number;      // 10 .. 100

  bloomAmount: number;         // 0 .. 100 (Ricoh HDF / Black Pro-Mist soft highlight mist)
  bloomThreshold: number;      // 35 .. 95
  bloomRadius: number;         // 15 .. 100

  vignetteAmount: number;      // -100 .. +100
  vignetteMidpoint: number;    // 15 .. 85

  // Character Optics (传奇光学镜头性格)
  swirlBokeh: number;          // 0 .. 100 (Petzval / Helios / 8-Element tangential swirl)
  catsEyeVignette: number;     // 0 .. 100 (Noctilux mechanical optical barrel clipping)
  chromaticAberration: number; // 0 .. 100 (Vintage lateral R/B chromatic dispersion)
  anamorphicStreak: number;    // 0 .. 100 (2x Cinema Anamorphic horizontal flare)
  anamorphicTint: AnamorphicTint;
  tiltShiftAmount: number;     // 0 .. 100 (Scheimpflug miniature / view-camera focal plane)
  tiltShiftY: number;          // 5 .. 95 %
  tiltShiftWidth: number;      // 8 .. 65 %
  tiltShiftAngle: number;      // -45 .. +45 deg

  // Organic Film Artifacts (胶片漏光、片头烧灼与暗盒微痕)
  lightLeakAmount: number;     // 0 .. 100
  lightLeakStyle: LightLeakStyle;
  lightLeakSeed: number;       // 1 .. 8
  firstFrameBurn: number;      // 0 .. 100 (135 roll leader half-frame burn)
  filmDustAmount: number;      // 0 .. 100 (Archival silver dust & subtle transport hairlines)
}

export type FrameCategoryId =
  | 'all'
  | 'gallery'
  | 'film'
  | 'signature'
  | 'festival'
  | 'multi';

export type FrameStyleId =
  | 'classic-bar'
  | 'museum-matte'
  | 'ambient-palette'
  | 'kinfolk-linen'
  | 'haiku-card'
  | 'vinyl-ecm'
  | 'gallery-ticket'
  | 'platinum-print'
  | 'floating-shadowbox'
  | 'magazine-bleed'
  | 'diptych-side'
  | 'diptych-stack'
  | 'triptych-cinema'
  | 'contact-sheet'
  | 'hasselblad-v'
  | 'film-35mm'
  | 'darkroom-carrier'
  | 'shashin-editorial'
  | 'swiss-grid'
  | 'cinema-scope'
  | 'rangefinder-hud'
  | 'instant-integral'
  | 'editorial-stamp'
  | 'postage-stamp'
  | 'lutfilms-prism'
  | 'actinor-prism'
  | 'cyanotype-herbarium'
  | 'kintsugi-wabi'
  | 'song-brocade'
  | 'architect-blueprint'
  | 'festival-spring'
  | 'festival-midautumn'
  | 'festival-dragonboat'
  | 'festival-national'
  | 'festival-christmas';

export type PaperStockId =
  | 'pure-white'
  | 'museum-cream'
  | 'darkroom-charcoal'
  | 'obsidian-black'
  | 'auto-ambient';

export type FrameAspectRatio =
  | 'original'
  | '4:5'
  | '1:1'
  | '3:2'
  | '4:3'
  | '16:9'
  | '9:16';

export type FrameFontVoice = 'sans' | 'serif' | 'mono';

export type WatermarkGridPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type WatermarkToneMode = 'original' | 'white' | 'black' | 'auto-contrast';

export interface FrameConfig {
  enabled: boolean;
  styleId: FrameStyleId;
  brandLogo: BrandId;
  syncBrandWithProfile: boolean;
  logoColorMode: 'authentic' | 'monochrome';
  logoScale: number;        // 60 .. 150
  aspectRatio: FrameAspectRatio;
  paperStock: PaperStockId;
  fontVoice: FrameFontVoice;
  borderScale: number;      // 40 .. 180
  shadowIntensity: number;  // 0 .. 100
  innerHairline: boolean;
  showPalette: boolean;
  showDateStamp: boolean;

  // Multi-photo pairing (Diptych)
  partnerPhotoId: string;

  // Custom transparent signature / seal PNG/SVG (inside frame border)
  customStampUrl: string;
  stampScale: number;       // 40 .. 180 %
  stampOpacity: number;     // 20 .. 100 %
  stampPosition: 'bottom-right' | 'bottom-left' | 'bar-right';

  // Bare-Photo & Framed 9-Grid Photographer Transparent Signature Watermark
  watermarkEnabled?: boolean;
  watermarkUrl?: string;
  watermarkPosition?: WatermarkGridPosition;
  watermarkScale?: number;   // 20 .. 240 %
  watermarkOpacity?: number; // 10 .. 100 %
  watermarkMarginX?: number; // 0 .. 25 %
  watermarkMarginY?: number; // 0 .. 25 %
  watermarkTone?: WatermarkToneMode;

  // Editable Metadata (auto-prefilled from photo EXIF, manually editable)
  cameraText: string;
  lensText: string;
  focalText: string;
  apertureText: string;
  shutterText: string;
  isoText: string;
  photographer: string;
  captionText: string;
  dateText: string;
  stampText: string;
  manualOverrides: Record<string, boolean>;
}

export interface PaletteSwatch {
  hex: string;
  rgb: [number, number, number];
  lightness: number;
  chroma: number;
  hue: number;
  ratio: number;
}

export interface DetectedColorBand {
  id: string;
  label: string;
  defaultHue: number;
  optimalHue: number;
  hueRange: number;
  coverage: number;
  meanChroma: number;
  bwWeights: [number, number, number];
  bwContrast: number;
}

export interface SceneAnalysis {
  autoParams: Partial<DevelopRecipe>;
  monochromeOptimal: {
    bwWeights: [number, number, number];
    bwContrast: number;
  };
  colorBands: DetectedColorBand[];
  palette: PaletteSwatch[];
  photometry: {
    meanLightness: number;
    dynamicSpread: number;
    meanChroma: number;
  };
  histogram: {
    r: number[];
    g: number[];
    b: number[];
    l: number[];
  };
}

export interface PhotoMetadata {
  filename: string;
  brandKey: BrandId;
  make: string;
  model: string;
  cameraFull: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutterSpeed: string;
  iso: string;
  dateTime: string;
  dateStamp: string;
  gps: string;
  artist?: string;
  exifDetected?: boolean;
  detectedFields?: string[];
  workingGamut?: string;
  isRaw: boolean;
  bitDepth: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  megapixels: number;
  format: string;
}

export interface RecipeSnapshot {
  id: string;
  name: string;
  time: string;
  recipe: DevelopRecipe;
  frame: FrameConfig;
}

export interface PhotoAsset {
  id: string;
  sampleKind?: 'botanical' | 'chart';
  file?: File;
  filePath?: string;
  importId?: string;
  cacheKey?: string;
  isLazyStub?: boolean;
  rating?: number;
  picked?: boolean;
  imageUrl: string;
  imageElement: HTMLImageElement;
  linearP3Float16?: {
    width: number;
    height: number;
    data: Uint16Array;
  };
  spatialMaskCanvas?: HTMLCanvasElement;
  spatialMaskVersion: number;
  dodgeBurnCanvas?: HTMLCanvasElement;
  dodgeBurnVersion?: number;
  localMaskCanvases?: Record<string, HTMLCanvasElement>;
  localMaskVersion?: number;
  meta: PhotoMetadata;
  analysis: SceneAnalysis;
  recipe: DevelopRecipe;
  frame: FrameConfig;
  snapshots: RecipeSnapshot[];
}

export type StudioThemeId = 'titanium' | 'linen' | 'safelight' | 'obsidian';
export type UiLanguageId = 'zh' | 'en';

export interface AppSettings {
  cacheDir: string;
  defaultCacheDir: string;
  appDataDir: string;
  maxCacheSizeMB: number;
  previewMaxEdge: 1920 | 2560 | 3840;
  autoNormalizeOnImport: boolean;
  autoSaveSession: boolean;
  defaultOutputGamut: OutputColorGamut;
  jpegQuality: number;
  exportFileSuffix: string;
  canvasBackdrop: CanvasBackdropId;
  studioTheme?: StudioThemeId;
  uiLanguage?: UiLanguageId;
  autoCheckUpdates?: boolean;
  onboardingCompleted: boolean;
  lastExportDir?: string;
  recentFolders: string[];
}

export type DesktopSaveKind =
  | 'jpg'
  | 'png'
  | 'tiff'
  | 'recipe-card'
  | 'pdf'
  | 'cube'
  | 'zip'
  | 'project';

export interface DesktopRuntimeInfo {
  version: string;
  isDesktopRuntime: boolean;
  isFrozenBundle: boolean;
  isLoopbackClient: boolean;
  allowNativeDialogs: boolean;
  allowRevealInOs: boolean;
  hasPendingLaunch?: boolean;
  windowShell: string;
  platform: string;
  arch: string;
  appdataDir: string;
  logFile: string;
  lastExportDir: string;
}

export interface ChangelogReleaseSection {
  title: string;
  items: string[];
}

export interface ChangelogReleaseEntry {
  version: string;
  date: string;
  sections: ChangelogReleaseSection[];
}

export interface SystemChangelogResponse {
  currentVersion: string;
  available: boolean;
  releases: ChangelogReleaseEntry[];
}

export interface SystemUpdateCheckResponse {
  ok: boolean;
  status: 'update_available' | 'up_to_date' | 'offline';
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  publishedAt: string;
  downloadUrl: string;
  releaseUrl: string;
  notes: string;
  sha256: string;
  source: string;
  checkedAt: string;
  durationMs?: number;
  error?: string;
  message: string;
}

export interface DesktopFileAssociationStatus {
  supported: boolean;
  registered: boolean;
  platform: string;
  executable: string;
  command?: string;
  expectedCommand?: string;
}

export interface DesktopSaveFileResponse {
  saved: boolean;
  cancelled: boolean;
  filePath: string;
  filename?: string;
  directory?: string;
  sizeBytes?: number;
}

export interface CacheStats {
  cacheDir: string;
  defaultCacheDir: string;
  usedBytes: number;
  usedMB: number;
  maxCacheSizeMB: number;
  blockCount: number;
  thumbCount: number;
  importCount: number;
  freedMB?: number;
}

export interface DirectoryBrowserListing {
  currentPath: string;
  currentName: string;
  parentPath: string;
  photoCount: number;
  rawCount: number;
  subdirs: Array<{ name: string; path: string }>;
  subdirTotal: number;
  truncated: boolean;
  drives: Array<{ label: string; path: string; kind?: 'fixed' | 'removable' | 'network' | 'optical' | 'ram' }>;
  quickLinks: Array<{ label: string; path: string }>;
  recentFolders: string[];
}

export interface PersistedPhotoState {
  id: string;
  filename: string;
  sampleKind?: 'botanical' | 'chart';
  filePath?: string;
  importId?: string;
  rating?: number;
  picked?: boolean;
  recipe: DevelopRecipe;
  frame: FrameConfig;
  snapshots: RecipeSnapshot[];
  spatialMaskDataUrl?: string;
  dodgeBurnDataUrl?: string;
  localMaskDataUrls?: Record<string, string>;
}

export interface WorkspaceFolderItemDto {
  id: string;
  filename: string;
  filePath: string;
  thumbDataUrl: string;
  meta: PhotoMetadata;
  savedState: PersistedPhotoState | null;
}

export interface WorkspaceOpenFolderResponse {
  folderPath: string;
  folderName: string;
  totalFound: number;
  loadedCount: number;
  activePhotoFilename: string;
  filterMode: FilmstripFilterMode;
  items: WorkspaceFolderItemDto[];
}

export interface FilmProfileSpec {
  id: string;
  name: string;
  subtitle: string;
  brand: Exclude<ProfileBrandGroup, 'all' | 'custom'> | 'neutral' | 'custom';
  brandLogo: BrandId;
  filmCode: string;
  categoryLabel: string;
  sceneTags: ProfileSceneTag[];
  description: string;
  isMonochrome?: boolean;
  accentSwatch: [string, string, string];
  defaultOptics: {
    grainMode?: GrainEmulsionMode;
    grainColorAmount?: number;
    grainAmount: number;
    grainSize: number;
    grainRoughness: number;
    halationAmount: number;
    halationThreshold: number;
    halationRadius: number;
    bloomAmount?: number;
    vignetteAmount: number;
    toe: number;
    shoulder: number;
    matteFade: number;
    clarity: number;
  };
  lutSize: number;
  buildLut: () => Float32Array;
}

export interface CustomLutItem {
  id: string;
  name: string;
  subtitle: string;
  folder?: string;
  pinned?: boolean;
  sourceSize?: number;
  size: number;
  createdAt?: string;
  data: Float32Array;
}

export interface SavedUserPreset {
  id: string;
  name: string;
  createdAt: string;
  recipe: DevelopRecipe;
  customLut?: {
    size: number;
    data: number[];
  };
}

export interface LutFilmsPortablePackage {
  magic: 'LUTFILMS_RECIPE_V1' | 'ACTINOR_RECIPE_V1';
  name: string;
  createdAt: string;
  recipe: DevelopRecipe;
  frameStyle?: Partial<FrameConfig>;
  customLut?: {
    name: string;
    size: number;
    data: number[];
  };
}

export type ActinorPortablePackage = LutFilmsPortablePackage;
