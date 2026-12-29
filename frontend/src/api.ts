import type {
  AppSettings,
  CacheStats,
  DesktopFileAssociationStatus,
  DesktopRuntimeInfo,
  DesktopSaveFileResponse,
  DesktopSaveKind,
  DirectoryBrowserListing,
  FilmstripFilterMode,
  FrameConfig,
  OutputColorGamut,
  PaletteSwatch,
  PersistedPhotoState,
  PhotoMetadata,
  SceneAnalysis,
  SpectralDarkroomConfig,
  SystemChangelogResponse,
  SystemUpdateCheckResponse,
  WorkspaceOpenFolderResponse,
} from './types';

export interface DecodedPhotoResponse {
  imageDataUrl: string;
  meta: PhotoMetadata;
  analysis: SceneAnalysis;
}

export interface CachedDecodedPhotoResponse extends DecodedPhotoResponse {
  cacheKey: string;
  cacheHit: boolean;
  importId?: string;
  filePath?: string;
}

export interface Float16P3Buffer {
  width: number;
  height: number;
  data: Uint16Array;
}

export interface ReferenceLutResponse {
  lutSize: number;
  lutData: number[];
  cubeText: string;
  palette: PaletteSwatch[];
  referenceMeta: PhotoMetadata;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法加载解码后的图像纹理'));
    img.src = src;
  });
}

export async function apiLoadSample(kind: 'botanical' | 'chart'): Promise<DecodedPhotoResponse> {
  const res = await fetch(`/api/sample/${kind}`);
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`加载标准测试样张失败: ${detail}`);
  }
  return res.json() as Promise<DecodedPhotoResponse>;
}

export async function apiLoadSampleFloat16P3(kind: 'botanical' | 'chart'): Promise<Float16P3Buffer> {
  const res = await fetch(`/api/sample-16f/${kind}`);
  if (!res.ok) {
    throw new Error('加载 16-bit 宽色域标板缓冲失败');
  }
  const width = parseInt(res.headers.get('X-Width') || '0', 10);
  const height = parseInt(res.headers.get('X-Height') || '0', 10);
  const buf = await res.arrayBuffer();
  return { width, height, data: new Uint16Array(buf) };
}

export async function apiDecodePhoto(file: File, maxEdge = 4096): Promise<DecodedPhotoResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('max_edge', String(maxEdge));

  const res = await fetch('/api/decode', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '图像或 RAW 文件解码失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<DecodedPhotoResponse>;
}

export async function apiDecodeFloat16P3(file: File, maxEdge = 2560): Promise<Float16P3Buffer> {
  const form = new FormData();
  form.append('file', file);
  form.append('max_edge', String(maxEdge));

  const res = await fetch('/api/decode-16f', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '16-bit 宽色域纹理生成失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const width = parseInt(res.headers.get('X-Width') || '0', 10);
  const height = parseInt(res.headers.get('X-Height') || '0', 10);
  const buf = await res.arrayBuffer();
  return { width, height, data: new Uint16Array(buf) };
}

export async function apiMatchReference(
  referenceFile: File,
  sourceFile?: File,
  strength = 0.84,
  sourcePath = '',
  sourceImportId = ''
): Promise<ReferenceLutResponse> {
  const form = new FormData();
  form.append('reference', referenceFile);
  if (sourceFile) {
    form.append('source', sourceFile);
  }
  if (sourcePath) {
    form.append('source_path', sourcePath);
  }
  if (sourceImportId) {
    form.append('source_import_id', sourceImportId);
  }
  form.append('strength', String(strength));

  const res = await fetch('/api/match-reference', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '参考样片色彩提取失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<ReferenceLutResponse>;
}

export async function apiEncodeMasterWithMetadata(
  pngBlob: Blob,
  format: 'jpg' | 'png' | 'tiff',
  colorSpace: OutputColorGamut,
  meta: PhotoMetadata,
  frame: FrameConfig,
  quality = 96
): Promise<Blob> {
  const form = new FormData();
  form.append('image', pngBlob, 'master.png');
  form.append('format', format);
  form.append('color_space', colorSpace);
  form.append('quality', String(Math.max(75, Math.min(100, Math.round(quality)))));
  form.append(
    'metadata_json',
    JSON.stringify({
      make: meta.make,
      model: meta.model,
      cameraText: frame.cameraText || meta.cameraFull,
      lensText: frame.lensText || meta.lens,
      focalText: frame.focalText || meta.focalLength,
      apertureText: frame.apertureText || meta.aperture,
      shutterText: frame.shutterText || meta.shutterSpeed,
      isoText: frame.isoText || meta.iso,
      dateText: frame.dateText || meta.dateTime,
      photographer: frame.photographer || meta.artist || '',
      captionText: frame.captionText || '',
    })
  );

  const res = await fetch('/api/export-encode', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '母版 EXIF 与 ICC 配置文件封装失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.blob();
}

export interface DiagnosticLogRecord {
  seq?: number;
  timestamp: string;
  level: string;
  source?: string;
  logger?: string;
  event: string;
  durationMs?: number | null;
  message: string;
  context?: Record<string, unknown>;
}

export interface DiagnosticLogSummary {
  totalBuffered: number;
  capacity: number;
  infoCount: number;
  warningCount: number;
  errorCount: number;
  lastError?: { timestamp: string; event: string; message: string } | null;
}

export interface ServerLogsResponse {
  logFile: string;
  summary?: DiagnosticLogSummary;
  entries: DiagnosticLogRecord[];
}

export async function apiFetchServerLogs(limit = 120): Promise<ServerLogsResponse> {
  const res = await fetch(`/api/logs?limit=${limit}`);
  if (!res.ok) {
    throw new Error('读取服务端诊断日志失败');
  }
  return res.json() as Promise<ServerLogsResponse>;
}

export async function apiExportDiagnosticReport(redact = true): Promise<string> {
  const res = await fetch(`/api/logs/export?limit=300&redact=${redact ? 'true' : 'false'}`);
  if (!res.ok) {
    throw new Error('导出诊断日志报告失败');
  }
  return res.text();
}

export interface SpectralCatalogFilm {
  id: string;
  name: string;
  subtitle: string;
  brand: string;
  kind: 'negative' | 'slide' | 'bw';
  iso: number;
  defaultGrain: number;
  defaultHalation: number;
  defaultDir: number;
}

export interface SpectralCatalogResponse {
  wavelengthRangeNm: [number, number, number];
  bandCount: number;
  films: SpectralCatalogFilm[];
  processes: Array<{ id: string; name: string; desc: string }>;
  printMedia: Array<{ id: string; name: string; desc: string }>;
  formats: Array<{ id: string; name: string; gateWidthMm: number; scale: number }>;
}

export interface SpectralSolvedLutResponse {
  lutSize: number;
  data: Float32Array;
  formatScale: number;
  recommendedGrain: number;
  recommendedHalation: number;
  recommendedDir: number;
  elapsedMs: number;
}

export async function apiFetchSpectralCatalog(): Promise<SpectralCatalogResponse> {
  const res = await fetch('/api/spectral/catalog');
  if (!res.ok) {
    throw new Error('获取 81 波段光谱暗房档案目录失败');
  }
  return res.json() as Promise<SpectralCatalogResponse>;
}

export async function apiSolveSpectralLut(
  config: SpectralDarkroomConfig,
  signal?: AbortSignal
): Promise<SpectralSolvedLutResponse> {
  const t0 = performance.now();
  const res = await fetch('/api/spectral/solve-lut', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filmStock: config.filmStock,
      process: config.process,
      bleachBypass: config.bleachBypass,
      printMedium: config.printMedium,
      enlargerExp: config.enlargerExp,
      filterYellow: config.filterYellow,
      filterMagenta: config.filterMagenta,
      filterCyan: config.filterCyan,
      preFlash: config.preFlash,
      filmFormat: config.filmFormat,
    }),
    signal,
  });
  if (!res.ok) {
    let msg = '81 波段光谱化学流形解算失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const lutSize = parseInt(res.headers.get('X-Lut-Size') || '33', 10);
  const formatScale = parseFloat(res.headers.get('X-Format-Scale') || '1.0');
  const recommendedGrain = parseInt(res.headers.get('X-Rec-Grain') || '15', 10);
  const recommendedHalation = parseInt(res.headers.get('X-Rec-Halation') || '10', 10);
  const recommendedDir = parseInt(res.headers.get('X-Rec-Dir') || '38', 10);
  const serverMs = parseFloat(res.headers.get('X-Process-Time-Ms') || '0');
  const buf = await res.arrayBuffer();
  const elapsedMs = serverMs > 0 ? serverMs : Math.round((performance.now() - t0) * 10) / 10;

  return {
    lutSize,
    data: new Float32Array(buf),
    formatScale,
    recommendedGrain,
    recommendedHalation,
    recommendedDir,
    elapsedMs,
  };
}

export async function apiExportZinePdf(
  pageBlobs: Blob[],
  title = 'LUTFILMS Optical Monograph',
  author = ''
): Promise<Blob> {
  const form = new FormData();
  pageBlobs.forEach((blob, idx) => {
    form.append('pages', blob, `page_${String(idx + 1).padStart(2, '0')}.jpg`);
  });
  form.append('title', title);
  form.append('author', author);

  const res = await fetch('/api/export-zine-pdf', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '摄影集 PDF 多页合成失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.blob();
}

// ==================== Preferences, Disk Cache, Folder Workspace & Session APIs ====================

export interface SettingsBundleResponse {
  settings: AppSettings;
  cacheStats: CacheStats;
}

export async function apiFetchSettings(): Promise<SettingsBundleResponse> {
  const res = await fetch('/api/settings');
  if (!res.ok) {
    throw new Error('读取首选项失败');
  }
  return res.json() as Promise<SettingsBundleResponse>;
}

export async function apiUpdateSettings(
  patch: Partial<Omit<AppSettings, 'defaultCacheDir' | 'appDataDir' | 'recentFolders'>>
): Promise<SettingsBundleResponse> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    let msg = '保存首选项失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<SettingsBundleResponse>;
}

export async function apiFetchCacheStats(): Promise<CacheStats> {
  const res = await fetch('/api/cache/stats');
  if (!res.ok) {
    throw new Error('读取缓存统计失败');
  }
  return res.json() as Promise<CacheStats>;
}

export async function apiClearDiskCache(clearImports = false): Promise<CacheStats> {
  const res = await fetch('/api/cache/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clearImports }),
  });
  if (!res.ok) {
    throw new Error('清理磁盘缓存失败');
  }
  return res.json() as Promise<CacheStats>;
}

export async function apiListDirectoryBrowser(path?: string): Promise<DirectoryBrowserListing> {
  const qs = path ? `?path=${encodeURIComponent(path)}` : '';
  const res = await fetch(`/api/fs/list${qs}`);
  if (!res.ok) {
    let msg = '读取目录列表失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<DirectoryBrowserListing>;
}

export async function apiPickFolderNative(
  initialDir?: string,
  title?: string
): Promise<{ path: string; cancelled: boolean }> {
  const res = await fetch('/api/fs/pick-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initialDir: initialDir || null, title: title || null }),
  });
  if (!res.ok) {
    let msg = '无法打开系统文件夹窗口';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<{ path: string; cancelled: boolean }>;
}

export async function apiOpenFolderInOs(path?: string): Promise<void> {
  const res = await fetch('/api/fs/open-in-os', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: path ?? null }),
  });
  if (!res.ok) {
    throw new Error('在系统文件管理器中打开目录失败');
  }
}

export async function apiDecodePhotoCached(
  file: File,
  maxEdge?: number
): Promise<CachedDecodedPhotoResponse> {
  const form = new FormData();
  form.append('file', file);
  if (maxEdge) {
    form.append('max_edge', String(maxEdge));
  }
  const res = await fetch('/api/decode-cached', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '图像或 RAW 文件解码失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<CachedDecodedPhotoResponse>;
}

export async function apiRestoreImportPhoto(
  importId: string,
  filename: string,
  maxEdge?: number
): Promise<CachedDecodedPhotoResponse> {
  const res = await fetch('/api/workspace/restore-import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ importId, filename, maxEdge }),
  });
  if (!res.ok) {
    throw new Error('恢复缓存原片失败');
  }
  return res.json() as Promise<CachedDecodedPhotoResponse>;
}

export async function apiOpenFolderWorkspace(
  folderPath: string,
  limit = 500
): Promise<WorkspaceOpenFolderResponse> {
  const res = await fetch('/api/workspace/open-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath, limit }),
  });
  if (!res.ok) {
    let msg = '打开文件夹工作区失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<WorkspaceOpenFolderResponse>;
}

export async function apiLoadWorkspacePhoto(
  filePath: string,
  maxEdge?: number
): Promise<CachedDecodedPhotoResponse> {
  const res = await fetch('/api/workspace/load-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filePath, maxEdge }),
  });
  if (!res.ok) {
    let msg = '加载工作区原片失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<CachedDecodedPhotoResponse>;
}

export async function apiFetchCachedFloat16P3(cacheKey: string): Promise<Float16P3Buffer> {
  const res = await fetch(`/api/cache/16f/${encodeURIComponent(cacheKey)}`);
  if (!res.ok) {
    throw new Error('读取 16-bit 宽色域缓存块失败');
  }
  const width = parseInt(res.headers.get('X-Width') || '0', 10);
  const height = parseInt(res.headers.get('X-Height') || '0', 10);
  const buf = await res.arrayBuffer();
  return { width, height, data: new Uint16Array(buf) };
}

export interface PersistedCustomLutDto {
  id: string;
  name: string;
  subtitle: string;
  folder?: string;
  pinned?: boolean;
  sourceSize?: number;
  createdAt?: string;
  size: number;
  data: number[];
}

export interface PersistedSessionPayload {
  workspaceFolderPath: string;
  activePhotoId: string;
  activePhotoFilename: string;
  filterMode: FilmstripFilterMode;
  customLuts: PersistedCustomLutDto[];
  items: PersistedPhotoState[];
}

export interface LoadSessionResponse {
  hasSession: boolean;
  mode?: 'folder' | 'quick';
  session?: PersistedSessionPayload;
}

export async function apiLoadPersistedSession(): Promise<LoadSessionResponse> {
  const res = await fetch('/api/session');
  if (!res.ok) {
    return { hasSession: false };
  }
  return res.json() as Promise<LoadSessionResponse>;
}

export async function apiSavePersistedSession(
  payload: PersistedSessionPayload
): Promise<{ saved: boolean; updatedAt?: string }> {
  const res = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('自动保存工程会话失败');
  }
  return res.json() as Promise<{ saved: boolean; updatedAt?: string }>;
}

export async function apiClearPersistedSession(): Promise<void> {
  await fetch('/api/session', { method: 'DELETE' });
}

// ==================== v2.1 Desktop Native Bridge & .lutfilmsproj Project APIs ====================

export interface WorkstationBootstrapResponse {
  settings: AppSettings;
  cacheStats: CacheStats;
  desktopInfo?: DesktopRuntimeInfo;
  spectralCatalog?: SpectralCatalogResponse;
  session?: LoadSessionResponse;
}

export async function apiFetchBootstrap(): Promise<WorkstationBootstrapResponse> {
  const res = await fetch('/api/bootstrap');
  if (!res.ok) {
    throw new Error('读取工作台初始化数据失败');
  }
  return res.json() as Promise<WorkstationBootstrapResponse>;
}

export async function apiFetchDesktopInfo(): Promise<DesktopRuntimeInfo> {
  const res = await fetch('/api/desktop/info');
  if (!res.ok) {
    throw new Error('读取桌面运行时状态失败');
  }
  return res.json() as Promise<DesktopRuntimeInfo>;
}

export interface DesktopHeartbeatResponse {
  ok: boolean;
  activeClients?: number;
  closingRequested?: boolean;
  hasPendingLaunch?: boolean;
}

export async function apiSendDesktopHeartbeat(
  clientId: string,
  action: 'ping' | 'closing' = 'ping'
): Promise<DesktopHeartbeatResponse> {
  const res = await fetch('/api/desktop/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, action }),
    keepalive: action === 'closing',
  });
  if (!res.ok) {
    return { ok: false };
  }
  return (await res.json()) as DesktopHeartbeatResponse;
}

export async function apiDesktopSaveFile(
  blob: Blob,
  suggestedFilename: string,
  kind: DesktopSaveKind,
  initialDir = '',
  directDir = ''
): Promise<DesktopSaveFileResponse> {
  const form = new FormData();
  form.append('file', blob, suggestedFilename);
  form.append('suggested_filename', suggestedFilename);
  form.append('kind', kind);
  form.append('initial_dir', initialDir);
  form.append('direct_dir', directDir);

  const res = await fetch('/api/desktop/save-file', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '保存文件失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<DesktopSaveFileResponse>;
}

export async function apiDesktopRevealPath(path: string): Promise<{ revealed: string; isFile: boolean }> {
  const res = await fetch('/api/desktop/reveal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
  if (!res.ok) {
    let msg = '在文件管理器中定位失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<{ revealed: string; isFile: boolean }>;
}

export async function apiOpenExternalUrl(url: string, preferDesktopBridge = false): Promise<void> {
  if (preferDesktopBridge) {
    try {
      const res = await fetch('/api/desktop/open-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (res.ok) return;
    } catch {
      // Fall back to standard browser navigation below
    }
  }
  if (url.startsWith('mailto:')) {
    window.location.href = url;
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export interface ProjectArchiveImportResponse {
  imported: boolean;
  cancelled?: boolean;
  projectName?: string;
  projectFilePath?: string;
  schemaVersion?: string;
  mode?: 'folder' | 'quick';
  folderMissing?: boolean;
  itemCount?: number;
  session?: PersistedSessionPayload;
}

export async function apiExportProjectArchive(
  payload: PersistedSessionPayload,
  projectName = ''
): Promise<Blob> {
  const res = await fetch('/api/project/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, projectName }),
  });
  if (!res.ok) {
    let msg = '生成潜影工程归档失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.blob();
}

export async function apiImportProjectArchiveFile(file: File): Promise<ProjectArchiveImportResponse> {
  const form = new FormData();
  form.append('file', file, file.name);
  const res = await fetch('/api/project/import', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    let msg = '导入 .lutfilmsproj 工程文件失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<ProjectArchiveImportResponse>;
}

export async function apiDesktopOpenProjectDialog(
  initialDir = ''
): Promise<ProjectArchiveImportResponse> {
  const res = await fetch('/api/desktop/open-project-dialog', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initialDir }),
  });
  if (!res.ok) {
    let msg = '打开工程文件失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<ProjectArchiveImportResponse>;
}

export async function apiDesktopSyncWindowTheme(
  theme: string
): Promise<{ applied: boolean; theme: string }> {
  try {
    const res = await fetch('/api/desktop/window-theme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme }),
    });
    if (!res.ok) {
      return { applied: false, theme };
    }
    return (await res.json()) as { applied: boolean; theme: string };
  } catch {
    return { applied: false, theme };
  }
}

export async function apiFetchSystemChangelog(limit = 20): Promise<SystemChangelogResponse> {
  const res = await fetch(`/api/system/changelog?limit=${limit}`);
  if (!res.ok) {
    throw new Error('读取版本更新日志失败');
  }
  return (await res.json()) as SystemChangelogResponse;
}

export async function apiCheckSystemUpdate(): Promise<SystemUpdateCheckResponse> {
  const res = await fetch('/api/system/check-update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error('检查版本更新失败');
  }
  return (await res.json()) as SystemUpdateCheckResponse;
}

export interface DesktopLaunchHydratedItem {
  kind: 'project' | 'folder' | 'recipe-json' | 'cube' | 'photo' | 'error';
  path: string;
  filename: string;
  project?: ProjectArchiveImportResponse;
  text?: string;
  decoded?: CachedDecodedPhotoResponse;
  error?: string;
}

export async function apiConsumeDesktopLaunchPaths(): Promise<{ items: DesktopLaunchHydratedItem[] }> {
  const res = await fetch('/api/desktop/launch-paths');
  if (!res.ok) {
    return { items: [] };
  }
  return (await res.json()) as { items: DesktopLaunchHydratedItem[] };
}

export async function apiFetchDesktopFileAssociation(): Promise<DesktopFileAssociationStatus> {
  const res = await fetch('/api/desktop/file-association');
  if (!res.ok) {
    throw new Error('读取文件关联状态失败');
  }
  return (await res.json()) as DesktopFileAssociationStatus;
}

export async function apiSetDesktopFileAssociation(
  enabled: boolean
): Promise<DesktopFileAssociationStatus> {
  const res = await fetch('/api/desktop/file-association', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    let msg = '设置 .lutfilmsproj 文件关联失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as DesktopFileAssociationStatus;
}

export async function apiCreateDesktopShortcut(): Promise<{ created: boolean; shortcutPath: string }> {
  const res = await fetch('/api/desktop/shortcut', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    let msg = '创建桌面快捷方式失败';
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as { created: boolean; shortcutPath: string };
}
