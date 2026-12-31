import React, { useEffect, useState } from 'react';
import {
  ABOUT_INFO,
  LINK_TIPPING_CHANNELS,
  OPEN_SOURCE_TRIBUTES,
  QR_TIPPING_CHANNELS,
} from '../aboutConfig';
import {
  apiCheckSystemUpdate,
  apiCreateDesktopShortcut,
  apiExportDiagnosticReport,
  apiFetchDesktopFileAssociation,
  apiFetchSystemChangelog,
  apiOpenExternalUrl,
  apiSetDesktopFileAssociation,
  type DiagnosticLogRecord,
} from '../api';
import { UI_LANGUAGE_OPTIONS, getUiLanguageOption, tr } from '../i18n';
import { mergeDiagnosticLogs, type ClientLogEntry } from '../logger';
import type {
  AppSettings,
  CacheStats,
  CanvasBackdropId,
  ChangelogReleaseEntry,
  DesktopFileAssociationStatus,
  DesktopRuntimeInfo,
  OutputColorGamut,
  StudioThemeId,
  SystemUpdateCheckResponse,
  UiLanguageId,
} from '../types';

export type PreferencesTabId =
  | 'appearance'
  | 'storage'
  | 'performance'
  | 'export'
  | 'system'
  | 'about';

export type LutLibraryViewMode = 'list' | 'grid';

export interface PreferencesModalProps {
  open: boolean;
  initialTab?: PreferencesTabId;
  desktopInfo?: DesktopRuntimeInfo | null;
  settings: AppSettings;
  lutViewMode?: LutLibraryViewMode;
  onChangeLutViewMode?: (mode: LutLibraryViewMode) => void;
  cacheStats: CacheStats | null;
  serverLogFile: string;
  serverLogs: DiagnosticLogRecord[];
  clientLogs: ClientLogEntry[];
  showFloatingLogDrawer: boolean;
  onToggleFloatingLogDrawer: () => void;
  onRefreshLogs: () => void;
  onClearClientLogs: () => void;
  onClose: () => void;
  onSaveSettings: (
    patch: Partial<Omit<AppSettings, 'defaultCacheDir' | 'appDataDir' | 'recentFolders'>>
  ) => Promise<void>;
  onReplayOnboarding: () => void;
  onBrowseCacheDir: (currentDir: string) => void;
  onOpenDirInOs: (path?: string) => void;
  onRevealPathInOs?: (path: string) => void;
  onClearCache: (clearImports: boolean) => Promise<void>;
  onClearSavedSession: () => Promise<void>;
}

const CACHE_SIZE_PRESETS_MB: Array<{ label: string; mb: number }> = [
  { label: '2 GB', mb: 2048 },
  { label: '5 GB', mb: 5120 },
  { label: '10 GB', mb: 10240 },
  { label: '20 GB', mb: 20480 },
  { label: '50 GB', mb: 51200 },
  { label: '100 GB', mb: 102400 },
];

function formatStorageSize(mb: number): string {
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb % 1 === 0 ? gb.toFixed(0) : gb.toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

function probeWebgl2HardwareSummary(): { renderer: string; maxTextureSize: number } {
  if (typeof document === 'undefined') {
    return { renderer: 'WebGL2 Pipeline', maxTextureSize: 0 };
  }
  try {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl2');
    if (!gl) {
      return { renderer: 'WebGL2 Unavailable', maxTextureSize: 0 };
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'WebGL2 GPU')
      : String(gl.getParameter(gl.RENDERER) || 'WebGL2 GPU');
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { renderer, maxTextureSize: maxTex };
  } catch {
    return { renderer: 'WebGL2 GPU', maxTextureSize: 0 };
  }
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  initialTab = 'storage',
  desktopInfo = null,
  settings,
  lutViewMode = 'list',
  onChangeLutViewMode,
  cacheStats,
  serverLogFile,
  serverLogs,
  clientLogs,
  showFloatingLogDrawer,
  onToggleFloatingLogDrawer,
  onRefreshLogs,
  onClearClientLogs,
  onClose,
  onSaveSettings,
  onReplayOnboarding,
  onBrowseCacheDir,
  onOpenDirInOs,
  onRevealPathInOs,
  onClearCache,
  onClearSavedSession,
}) => {
  const [tab, setTab] = useState<PreferencesTabId>(initialTab);
  const [cacheDirDraft, setCacheDirDraft] = useState<string>(settings.cacheDir);
  const [suffixDraft, setSuffixDraft] = useState<string>(settings.exportFileSuffix);
  const [busyAction, setBusyAction] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string>('');
  const [errNote, setErrNote] = useState<string>('');
  const [activeTipQr, setActiveTipQr] = useState<'wechat' | 'alipay'>('wechat');
  const [qrLoadState, setQrLoadState] = useState<Record<string, 'unknown' | 'ok' | 'missing'>>({});
  const [gpuSummary, setGpuSummary] = useState<{ renderer: string; maxTextureSize: number }>({
    renderer: 'WebGL2 RGBA16F GPU',
    maxTextureSize: 0,
  });
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [updateResult, setUpdateResult] = useState<SystemUpdateCheckResponse | null>(null);
  const [showChangelog, setShowChangelog] = useState<boolean>(false);
  const [changelogEntries, setChangelogEntries] = useState<ChangelogReleaseEntry[]>([]);
  const [loadingChangelog, setLoadingChangelog] = useState<boolean>(false);
  const [fileAssoc, setFileAssoc] = useState<DesktopFileAssociationStatus | null>(null);
  const [logLevelFilter, setLogLevelFilter] = useState<'ALL' | 'WARNING' | 'ERROR'>('ALL');
  const uiLang: UiLanguageId = settings.uiLanguage || 'zh';
  const refreshLogsRef = React.useRef(onRefreshLogs);
  refreshLogsRef.current = onRefreshLogs;

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (open && tab === 'about') {
      setGpuSummary(probeWebgl2HardwareSummary());
    }
  }, [open, tab]);

  useEffect(() => {
    if (open && tab === 'system' && desktopInfo?.isLoopbackClient && desktopInfo?.platform === 'windows') {
      void apiFetchDesktopFileAssociation()
        .then((st) => setFileAssoc(st))
        .catch(() => {});
    }
  }, [open, tab, desktopInfo?.isLoopbackClient, desktopInfo?.platform]);

  useEffect(() => {
    setCacheDirDraft(settings.cacheDir);
    setSuffixDraft(settings.exportFileSuffix);
  }, [settings.cacheDir, settings.exportFileSuffix]);

  useEffect(() => {
    if (!open) return;
    setStatusNote('');
    setErrNote('');
    if (tab === 'system') {
      refreshLogsRef.current();
    }
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const applyPatch = async (
    patch: Partial<Omit<AppSettings, 'defaultCacheDir' | 'appDataDir' | 'recentFolders'>>,
    feedback = '已保存设置'
  ) => {
    setBusyAction('saving');
    setErrNote('');
    try {
      await onSaveSettings(patch);
      setStatusNote(feedback);
    } catch (err) {
      setErrNote(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setBusyAction('');
    }
  };

  const usedMB = cacheStats?.usedMB ?? 0;
  const maxMB = settings.maxCacheSizeMB || 10240;
  const usageRatio = Math.min(100, Math.max(0, (usedMB / maxMB) * 100));
  const useNativeUrlBridge = Boolean(desktopInfo?.isDesktopRuntime && desktopInfo?.isLoopbackClient);

  const openExternal = (url: string) => {
    void apiOpenExternalUrl(url, useNativeUrlBridge);
  };

  const copyTextWithFeedback = async (text: string, okMsg: string) => {
    setErrNote('');
    try {
      await navigator.clipboard.writeText(text);
      setStatusNote(okMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setStatusNote(okMsg);
    }
  };

  const handleCopyAboutDiagnostics = () => {
    const runtimeLabel = desktopInfo?.isDesktopRuntime
      ? `Standalone Desktop (${desktopInfo.windowShell || 'native'})`
      : 'Local Web Workstation';
    const platformLabel = desktopInfo?.platform
      ? `${desktopInfo.platform.toUpperCase()} (${desktopInfo.arch})`
      : navigator.platform || 'Unknown OS';
    const lines = [
      `${ABOUT_INFO.brandEn} · ${ABOUT_INFO.brandCn} v${__APP_VERSION__}`,
      `Author: ${ABOUT_INFO.author} <${ABOUT_INFO.email}>`,
      `Website: ${ABOUT_INFO.websiteUrl}`,
      `Runtime: ${runtimeLabel}`,
      `Platform: ${platformLabel}`,
      `WebGL2 GPU: ${gpuSummary.renderer}${gpuSummary.maxTextureSize ? ` (MaxTex ${gpuSummary.maxTextureSize}px)` : ''}`,
      `License: ${ABOUT_INFO.licenseName} Open Source`,
      `Log File: ${serverLogFile || 'RingBuffer'}`,
    ];
    void copyTextWithFeedback(lines.join('\n'), '已复制本机软件与显卡环境信息');
  };

  const handleCheckUpdateNow = async () => {
    setCheckingUpdate(true);
    setErrNote('');
    try {
      const res = await apiCheckSystemUpdate();
      setUpdateResult(res);
    } catch (err) {
      setErrNote(err instanceof Error ? err.message : '检查更新失败');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleToggleChangelog = async () => {
    const next = !showChangelog;
    setShowChangelog(next);
    if (next && changelogEntries.length === 0) {
      setLoadingChangelog(true);
      try {
        const res = await apiFetchSystemChangelog(20);
        setChangelogEntries(res.releases || []);
      } catch {
        // ignore
      } finally {
        setLoadingChangelog(false);
      }
    }
  };

  const handleToggleFileAssoc = async (register: boolean) => {
    setBusyAction('assoc');
    setErrNote('');
    try {
      const st = await apiSetDesktopFileAssociation(register);
      setFileAssoc(st);
      setStatusNote(
        register
          ? '已关联 .lutfilmsproj 工程文件双击打开'
          : '已解除 .lutfilmsproj 系统文件关联'
      );
    } catch (err) {
      setErrNote(err instanceof Error ? err.message : '设置文件关联失败');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateShortcut = async () => {
    setBusyAction('shortcut');
    setErrNote('');
    try {
      const res = await apiCreateDesktopShortcut();
      setStatusNote(`已在桌面创建快捷方式：${res.shortcutPath}`);
    } catch (err) {
      setErrNote(err instanceof Error ? err.message : '创建桌面快捷方式失败');
    } finally {
      setBusyAction('');
    }
  };

  const curQrChannel =
    QR_TIPPING_CHANNELS.find((c) => c.id === activeTipQr) ?? QR_TIPPING_CHANNELS[0];
  const curQrStatus = qrLoadState[curQrChannel.id] ?? 'unknown';

  return (
    <div
      className="cl-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cl-modal-card cl-prefs-modal" role="dialog" aria-modal="true">
        <div className="cl-modal-header">
          <div>
            <h3 className="cl-modal-title">
              {tab === 'about'
                ? tr(
                    uiLang,
                    `关于 ${ABOUT_INFO.brandEn} · ${ABOUT_INFO.brandCn}`,
                    `About ${ABOUT_INFO.brandEn} · ${ABOUT_INFO.brandCn}`
                  )
                : tr(uiLang, '首选项', 'Preferences')}
            </h3>
            <p className="cl-modal-sub">
              {tab === 'about'
                ? tr(
                    uiLang,
                    '版本更新、开源仓库、创作者赞赏通道、开源技术致敬与商标声明',
                    'Updates, Changelog, Open-Source Repository, Sponsorship & Trademark Notice'
                  )
                : tr(
                    uiLang,
                    '艺术材质主题、本地磁盘缓存、渲染精度、导出规范与系统诊断',
                    'Studio Themes, Local Disk Cache, Rendering Precision, Export Rules & Diagnostics'
                  )}
            </p>
          </div>
          <button type="button" className="cl-modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="cl-prefs-layout">
          <nav className="cl-prefs-nav">
            {(
              [
                ['appearance', tr(uiLang, '外观与主题', 'Appearance')],
                ['storage', tr(uiLang, '存储与缓存', 'Storage & Cache')],
                ['performance', tr(uiLang, '渲染与导入', 'Performance')],
                ['export', tr(uiLang, '导出设置', 'Export Rules')],
                ['system', tr(uiLang, '系统与诊断', 'System & Logs')],
              ] as Array<[PreferencesTabId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`cl-prefs-nav-btn ${tab === id ? 'is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
            <div className="cl-prefs-nav-sep" />
            <button
              type="button"
              className={`cl-prefs-nav-btn ${tab === 'about' ? 'is-active' : ''}`}
              onClick={() => setTab('about')}
            >
              {tr(uiLang, '关于与致谢', 'About & Updates')}
            </button>
          </nav>

          <div className="cl-prefs-body">
            {errNote && <div className="cl-modal-error">{errNote}</div>}
            {statusNote && !errNote && <div className="cl-prefs-ok">{statusNote}</div>}

            {tab === 'storage' && (
              <div className="cl-prefs-section-stack">
                {/* Cache Usage Meter */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">磁盘缓存占用</span>
                    <span className="cl-prefs-val">
                      {formatStorageSize(usedMB)} / {formatStorageSize(maxMB)}
                    </span>
                  </div>
                  <div className="cl-cache-meter">
                    <div className="cl-cache-meter-fill" style={{ width: `${usageRatio}%` }} />
                  </div>
                  <div className="cl-prefs-meta-row">
                    <span>
                      16F 纹理块：{cacheStats?.blockCount ?? 0} 组 · 缩略图：{cacheStats?.thumbCount ?? 0} 张 · 快修暂存：{cacheStats?.importCount ?? 0} 项
                    </span>
                    <button
                      type="button"
                      className="cl-btn"
                      disabled={busyAction !== ''}
                      onClick={async () => {
                        setBusyAction('clear');
                        setErrNote('');
                        try {
                          await onClearCache(false);
                          setStatusNote('已清理 16F 纹理与缩略图缓存');
                        } catch (err) {
                          setErrNote(err instanceof Error ? err.message : '清理缓存失败');
                        } finally {
                          setBusyAction('');
                        }
                      }}
                    >
                      清理缓存块
                    </button>
                  </div>
                </div>

                {/* Configurable Cache Directory */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">缓存块与临时工作区目录</span>
                    {settings.cacheDir !== settings.defaultCacheDir && (
                      <button
                        type="button"
                        className="cl-mini-link"
                        onClick={() => {
                          setCacheDirDraft(settings.defaultCacheDir);
                          void applyPatch({ cacheDir: settings.defaultCacheDir }, '已恢复默认缓存目录');
                        }}
                      >
                        恢复默认路径
                      </button>
                    )}
                  </div>
                  <div className="cl-prefs-input-row">
                    <input
                      type="text"
                      className="cl-input"
                      value={cacheDirDraft}
                      onChange={(e) => setCacheDirDraft(e.target.value)}
                      placeholder={settings.defaultCacheDir}
                    />
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={() => onBrowseCacheDir(cacheDirDraft || settings.cacheDir)}
                    >
                      浏览...
                    </button>
                    <button
                      type="button"
                      className="cl-btn cl-btn-primary"
                      disabled={busyAction !== '' || !cacheDirDraft.trim() || cacheDirDraft.trim() === settings.cacheDir}
                      onClick={() => void applyPatch({ cacheDir: cacheDirDraft.trim() }, '缓存目录已更新')}
                    >
                      应用
                    </button>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={() => onOpenDirInOs(settings.cacheDir)}
                      data-tooltip="在系统文件管理器中打开"
                    >
                      打开目录
                    </button>
                  </div>
                  <p className="cl-prefs-hint">
                    默认路径：{settings.defaultCacheDir}。若经常冲印百张高像素 RAW，建议指向高速 NVMe 固态盘。
                  </p>
                </div>

                {/* Cache Capacity Limit (LRU) */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">最大磁盘缓存容量（超限自动按 LRU 淘汰最旧块）</span>
                    <span className="cl-prefs-val">{formatStorageSize(settings.maxCacheSizeMB)}</span>
                  </div>
                  <div className="cl-pill-row">
                    {CACHE_SIZE_PRESETS_MB.map((preset) => (
                      <button
                        key={preset.mb}
                        type="button"
                        className={`cl-pill-btn ${settings.maxCacheSizeMB === preset.mb ? 'is-active' : ''}`}
                        onClick={() =>
                          void applyPatch({ maxCacheSizeMB: preset.mb }, `缓存上限已设为 ${preset.label}`)
                        }
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Auto Session Persistence */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-toggle-row">
                    <div>
                      <div className="cl-prefs-label">工程会话自动持久化</div>
                      <p className="cl-prefs-hint">
                        开启后自动记录当前文件夹工作区或胶片条、调色参数与蒙版，刷新或重启软件自动恢复现场。
                      </p>
                    </div>
                    <label className="cl-toggle-inline">
                      <input
                        type="checkbox"
                        checked={settings.autoSaveSession}
                        onChange={(e) =>
                          void applyPatch(
                            { autoSaveSession: e.target.checked },
                            e.target.checked ? '已开启工程自动存盘' : '已关闭工程自动存盘'
                          )
                        }
                      />
                      <span>{settings.autoSaveSession ? '已开启' : '已关闭'}</span>
                    </label>
                  </div>
                  <div className="cl-prefs-meta-row">
                    <span>应用配置目录：{settings.appDataDir}</span>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={async () => {
                        await onClearSavedSession();
                        setStatusNote('已清除上次保存的自动恢复记录');
                      }}
                    >
                      清除已存会话记录
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'performance' && (
              <div className="cl-prefs-section-stack">
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">视口 16-bit 宽色域实时预览精度</span>
                    <span className="cl-prefs-val">长边 {settings.previewMaxEdge} px</span>
                  </div>
                  <div className="cl-pill-row">
                    {(
                      [
                        [1920, '1920 px · 轻量流畅'],
                        [2560, '2560 px · 默认均衡'],
                        [3840, '3840 px · 4K 原画审片'],
                      ] as Array<[1920 | 2560 | 3840, string]>
                    ).map(([edge, label]) => (
                      <button
                        key={edge}
                        type="button"
                        className={`cl-pill-btn ${settings.previewMaxEdge === edge ? 'is-active' : ''}`}
                        onClick={() =>
                          void applyPatch({ previewMaxEdge: edge }, `视口预览精度已设为 ${edge}px`)
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="cl-prefs-hint">
                    仅影响新加载照片的实时交互纹理尺寸；导出母版时始终按原片全分辨率渲染。
                  </p>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-toggle-row">
                    <div>
                      <div className="cl-prefs-label">导入新照片时自动影调归一</div>
                      <p className="cl-prefs-hint">
                        导入或首次打开未编辑照片时，自动运行白平衡与明暗动态范围初始校准。
                      </p>
                    </div>
                    <label className="cl-toggle-inline">
                      <input
                        type="checkbox"
                        checked={settings.autoNormalizeOnImport}
                        onChange={(e) =>
                          void applyPatch({ autoNormalizeOnImport: e.target.checked })
                        }
                      />
                      <span>{settings.autoNormalizeOnImport ? '默认开启' : '默认关闭'}</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {tab === 'appearance' && (
              <div className="cl-prefs-section-stack">
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">工作站艺术材质主题</span>
                    <span className="cl-prefs-val">同步原生桌面标题栏与全界面器物色彩</span>
                  </div>
                  <div className="cl-theme-preview-grid">
                    {(
                      [
                        {
                          id: 'titanium' as StudioThemeId,
                          name: '银盐钛灰 · 徕卡朱砂',
                          tag: '默认',
                          desc: '阳极氧化冷钛石板与徕卡朱砂准星，中性无偏色',
                          chrome: '#14171b',
                          panel: '#21262e',
                          ink: '#eceff4',
                          accent: '#d84a38',
                        },
                        {
                          id: 'linen' as StudioThemeId,
                          name: '美术馆亚麻 · 白昼展陈',
                          tag: '白昼',
                          desc: '无酸纯棉画廊纸与松烟墨字，适合日光装裱审片',
                          chrome: '#e6e0d5',
                          panel: '#faf7f1',
                          ink: '#1d1c19',
                          accent: '#a83e30',
                        },
                        {
                          id: 'safelight' as StudioThemeId,
                          name: '透射灯箱 · 暗房红灯',
                          tag: '夜间',
                          desc: '传统胶片暗房安全红灯低眩光环境，护眼精细控光',
                          chrome: '#0d0909',
                          panel: '#1c1212',
                          ink: '#eedbd4',
                          accent: '#cf4b3a',
                        },
                        {
                          id: 'obsidian' as StudioThemeId,
                          name: '经典曜石 · 流金',
                          tag: '经典',
                          desc: '暖黑阳极氧化金属配香槟流金刻度，沉稳影调质感',
                          chrome: '#111110',
                          panel: '#1d1c1a',
                          ink: '#ece9e2',
                          accent: '#cca05a',
                        },
                      ]
                    ).map((th) => {
                      const isCur = (settings.studioTheme || 'titanium') === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          className={`cl-theme-card ${isCur ? 'is-active' : ''}`}
                          onClick={() =>
                            void applyPatch({ studioTheme: th.id }, `已切换至「${th.name}」主题`)
                          }
                        >
                          <div
                            className="cl-theme-card-swatch"
                            style={{ background: th.chrome }}
                            aria-hidden="true"
                          >
                            <div className="cl-theme-card-mini-top" style={{ background: th.panel }}>
                              <i style={{ background: th.accent }} />
                              <span style={{ background: th.ink, opacity: 0.68 }} />
                            </div>
                            <div className="cl-theme-card-mini-body">
                              <div style={{ background: th.panel }} />
                              <div style={{ background: th.panel, opacity: 0.85 }} />
                            </div>
                          </div>
                          <div className="cl-theme-card-meta">
                            <div className="cl-theme-card-title-row">
                              <strong>{th.name}</strong>
                              <span>{isCur ? '当前使用' : th.tag}</span>
                            </div>
                            <small>{th.desc}</small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-select-row">
                    <div>
                      <div className="cl-prefs-label">
                        {tr(uiLang, '界面显示语言 / UI Language', 'UI Language / 界面显示语言')}
                      </div>
                      <p className="cl-prefs-hint">
                        {tr(
                          uiLang,
                          '切换顶部指挥栏、侧栏工作台与首选项界面显示语种（实时生效并自动保存）。',
                          'Select display language for command bar, optical docks, and preferences.'
                        )}
                      </p>
                    </div>
                    <select
                      className="cl-select cl-prefs-lang-select"
                      aria-label="UI Language"
                      value={uiLang}
                      onChange={(e) => {
                        const nextLang = e.target.value as UiLanguageId;
                        const opt = getUiLanguageOption(nextLang);
                        void applyPatch({ uiLanguage: nextLang }, opt.switchedToast);
                      }}
                    >
                      {UI_LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {onChangeLutViewMode && (
                  <div className="cl-prefs-group">
                    <div className="cl-prefs-group-head">
                      <span className="cl-prefs-label">左侧潜影色典预览卡片布局</span>
                      <span className="cl-prefs-val">搜索框旁亦可一键切换</span>
                    </div>
                    <div className="cl-pill-row">
                      {(
                        [
                          ['list', '接触印相列表（3:2 高清预览 + 完整标题）'],
                          ['grid', '双列画廊宫格（大尺寸图像并排比色）'],
                        ] as Array<[LutLibraryViewMode, string]>
                      ).map(([vm, label]) => (
                        <button
                          key={vm}
                          type="button"
                          className={`cl-pill-btn ${lutViewMode === vm ? 'is-active' : ''}`}
                          onClick={() => {
                            onChangeLutViewMode(vm);
                            setStatusNote(vm === 'grid' ? '已切换为双列画廊宫格' : '已切换为接触印相列表');
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">默认暗房审片画布底色</span>
                  </div>
                  <div className="cl-pill-row">
                    {(
                      [
                        ['obsidian', '暖曜石暗灰（默认）', '#0e0d0c'],
                        ['pure-black', '纯黑暗房 (#000)', '#000000'],
                        ['gray-18', '18% 标准中性灰', '#737373'],
                      ] as Array<[CanvasBackdropId, string, string]>
                    ).map(([bgId, label, swatch]) => (
                      <button
                        key={bgId}
                        type="button"
                        className={`cl-pill-btn cl-swatch-pill ${settings.canvasBackdrop === bgId ? 'is-active' : ''}`}
                        onClick={() => void applyPatch({ canvasBackdrop: bgId }, '审片底色已切换')}
                      >
                        <span className="cl-backdrop-dot" style={{ background: swatch }} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="cl-prefs-hint">
                    18% 标准中性灰底色可消除暗背景对比错觉，适合精细校准高光印相密度与肤色冷暖。
                  </p>
                </div>
              </div>
            )}

            {tab === 'export' && (
              <div className="cl-prefs-section-stack">
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">新照片默认导出色彩空间</span>
                  </div>
                  <div className="cl-pill-row">
                    {(
                      [
                        ['srgb', 'sRGB IEC61966-2.1（通用社交/网页）'],
                        ['display-p3', 'Display P3（苹果广色域/专业印相）'],
                      ] as Array<[OutputColorGamut, string]>
                    ).map(([gamut, label]) => (
                      <button
                        key={gamut}
                        type="button"
                        className={`cl-pill-btn ${settings.defaultOutputGamut === gamut ? 'is-active' : ''}`}
                        onClick={() => void applyPatch({ defaultOutputGamut: gamut })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">JPEG 4:4:4 母版编码品质</span>
                    <span className="cl-prefs-val">{settings.jpegQuality}%</span>
                  </div>
                  <div className="cl-pill-row">
                    {[88, 92, 96, 100].map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={`cl-pill-btn ${settings.jpegQuality === q ? 'is-active' : ''}`}
                        onClick={() => void applyPatch({ jpegQuality: q })}
                      >
                        {q === 100 ? '100% 极高' : q === 96 ? '96% 推荐' : `${q}%`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">导出文件命名后缀</span>
                  </div>
                  <div className="cl-prefs-input-row">
                    <input
                      type="text"
                      className="cl-input"
                      value={suffixDraft}
                      onChange={(e) => setSuffixDraft(e.target.value)}
                      placeholder="_LutFilms"
                    />
                    <button
                      type="button"
                      className="cl-btn cl-btn-primary"
                      disabled={suffixDraft.trim() === settings.exportFileSuffix}
                      onClick={() => void applyPatch({ exportFileSuffix: suffixDraft.trim() })}
                    >
                      保存后缀
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'system' && (
              <div className="cl-prefs-section-stack">
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">客户端运行架构</span>
                    <span className="cl-prefs-val">
                      {desktopInfo?.isDesktopRuntime ? '独立桌面客户端' : '本地 Web 工作站'} · v{__APP_VERSION__}
                    </span>
                  </div>
                  <div className="cl-prefs-meta-row" style={{ marginTop: 4 }}>
                    <span>
                      宿主模式：
                      {desktopInfo?.isFrozenBundle
                        ? '原生独立打包二进制'
                        : desktopInfo?.isDesktopRuntime
                        ? `桌面宿主 (${desktopInfo.windowShell})`
                        : '浏览器直连'}
                      {desktopInfo?.platform ? ` · ${desktopInfo.platform.toUpperCase()} (${desktopInfo.arch})` : ''}
                      {desktopInfo?.allowNativeDialogs ? ' · 原生另存为已就绪' : ''}
                    </span>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={() => onOpenDirInOs(settings.appDataDir)}
                    >
                      打开配置目录
                    </button>
                  </div>
                </div>

                {desktopInfo?.isLoopbackClient && desktopInfo?.platform === 'windows' && (
                  <div className="cl-prefs-group">
                    <div className="cl-prefs-group-head">
                      <span className="cl-prefs-label">桌面快捷方式与工程文件关联</span>
                      <span className="cl-prefs-val">
                        {fileAssoc?.registered ? '.lutfilmsproj 已关联双击打开' : '用户态免管理员注册'}
                      </span>
                    </div>
                    <div className="cl-pill-row">
                      <button
                        type="button"
                        className={`cl-btn ${fileAssoc?.registered ? 'cl-btn-accent' : 'cl-btn-primary'}`}
                        disabled={busyAction !== ''}
                        onClick={() => void handleToggleFileAssoc(!fileAssoc?.registered)}
                      >
                        {fileAssoc?.registered ? '解除 .lutfilmsproj 文件关联' : '关联 .lutfilmsproj 双击打开'}
                      </button>
                      <button
                        type="button"
                        className="cl-btn"
                        disabled={busyAction !== ''}
                        onClick={() => void handleCreateShortcut()}
                      >
                        创建桌面快捷方式
                      </button>
                    </div>
                    <p className="cl-prefs-hint">
                      关联后在资源管理器双击 <code>.lutfilmsproj</code>（或拖放照片至桌面图标）可直接唤起潜影台载入工程。
                    </p>
                  </div>
                )}

                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">暗房效率快捷键</span>
                    <span className="cl-prefs-val">LUTFILMS v{__APP_VERSION__}</span>
                  </div>
                  <div className="cl-shortcut-grid">
                    <div><kbd>Tab</kbd> 隐藏/展开侧栏进入纯净观片台</div>
                    <div><kbd>Z</kbd> 按住开启 200%/400% 蔡司圆形放大镜</div>
                    <div><kbd>Ctrl + K</kbd> 瞬时光学指令与色典搜索面板</div>
                    <div><kbd>C</kbd> 开启/完成画布构图裁剪与拉直</div>
                    <div><kbd>Q</kbd> 开启/关闭 16F 污点祛斑修复画笔</div>
                    <div><kbd>H</kbd> 祛斑模式下显隐修复锚点圆环</div>
                    <div><kbd>G</kbd> 全屏接触印相灯箱挑片墙</div>
                    <div><kbd>X</kbd> 双图同屏焦点与影调联动比对</div>
                    <div><kbd>M</kbd> 局部蒙版面板 / 选区预览</div>
                    <div><kbd>[ / ]</kbd> 缩小/放大实时光圈画笔</div>
                    <div><kbd>Shift + [ / ]</kbd> 调节画笔双圈羽化柔度</div>
                    <div><kbd>\</kbd> 按住或切换原片对比</div>
                    <div><kbd>Space</kbd> 放大模式下拖拽平移</div>
                    <div><kbd>P</kbd> 标记/取消精选旗标</div>
                    <div><kbd>1–5 / 0</kbd> 星级挑片打分 / 清零</div>
                    <div><kbd>← / →</kbd> 切换上一张 / 下一张底片</div>
                    <div><kbd>Ctrl + Shift + S</kbd> 选择性参数模块批量同步</div>
                    <div><kbd>Ctrl + S / O</kbd> 保存 / 打开 .lutfilmsproj 工程</div>
                    <div><kbd>Ctrl + ,</kbd> 打开/关闭首选项</div>
                    <div><kbd>Ctrl + Z / Y</kbd> 撤销 / 重做参数</div>
                    <div><kbd>双击滑块</kbd> 单项参数快速归零</div>
                  </div>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-toggle-row">
                    <div>
                      <div className="cl-prefs-label">新手 30 秒聚光灯交互引导</div>
                      <p className="cl-prefs-hint">
                        快速重温原片工作区、74 款色典试色、81λ 光谱与在场蒙版以及隐写配方卡拖入流程。
                      </p>
                    </div>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={() => {
                        onClose();
                        onReplayOnboarding();
                      }}
                    >
                      重新播放交互引导
                    </button>
                  </div>
                </div>

                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">运行诊断日志</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(
                        [
                          ['ALL', '全部'],
                          ['WARNING', '警告+'],
                          ['ERROR', '仅错误'],
                        ] as const
                      ).map(([lvlId, label]) => (
                        <button
                          key={lvlId}
                          type="button"
                          className={`cl-btn ${logLevelFilter === lvlId ? 'cl-btn-accent' : ''}`}
                          onClick={() => setLogLevelFilter(lvlId)}
                        >
                          {label}
                        </button>
                      ))}
                      {serverLogFile && onRevealPathInOs && desktopInfo?.allowRevealInOs && (
                        <button
                          type="button"
                          className="cl-btn"
                          onClick={() => onRevealPathInOs(serverLogFile)}
                        >
                          定位日志
                        </button>
                      )}
                      <button
                        type="button"
                        className="cl-btn"
                        onClick={() => {
                          void apiExportDiagnosticReport(true)
                            .then((reportText) => {
                              const blob = new Blob([reportText], {
                                type: 'text/plain;charset=utf-8',
                              });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `lutfilms-diagnostics-v${__APP_VERSION__}.log`;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                              setStatusNote('已导出脱敏运行诊断日志包');
                            })
                            .catch((err) => {
                              setErrNote(
                                err instanceof Error ? err.message : '导出诊断日志包失败'
                              );
                            });
                        }}
                      >
                        导出诊断包
                      </button>
                      <button type="button" className="cl-btn" onClick={onRefreshLogs}>
                        刷新
                      </button>
                      <button type="button" className="cl-btn" onClick={onClearClientLogs}>
                        清空前端记录
                      </button>
                      <button type="button" className="cl-btn" onClick={onToggleFloatingLogDrawer}>
                        {showFloatingLogDrawer ? '关闭底部日志栏' : '停靠至底部栏'}
                      </button>
                    </div>
                  </div>
                  <p className="cl-prefs-hint">
                    日志文件：{serverLogFile || '本地环形缓冲区'}（已统一聚合前端 WebGL/UI 与后端管线事件）
                  </p>
                  {(() => {
                    const mergedLogs = mergeDiagnosticLogs(
                      clientLogs,
                      serverLogs,
                      logLevelFilter,
                      80
                    );
                    return (
                      <div className="cl-prefs-log-box">
                        {mergedLogs.length === 0 ? (
                          <div className="cl-log-empty">当前筛选条件下暂无运行日志</div>
                        ) : (
                          mergedLogs.map((entry, i) => (
                            <div
                              key={`plog-${entry.timestamp}-${i}`}
                              className={`cl-log-row lvl-${entry.level.toLowerCase()}`}
                            >
                              <span className="cl-log-ts">
                                {entry.timestamp.split(' ')[1] || entry.timestamp}
                              </span>
                              <span className="cl-log-lvl">{entry.level}</span>
                              <span className="cl-log-evt">
                                [{entry.source === 'client' ? 'UI' : 'SRV'}] {entry.event}
                              </span>
                              <span className="cl-log-msg">
                                {entry.message}
                                {entry.durationMs != null ? ` (${entry.durationMs}ms)` : ''}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {tab === 'about' && (
              <div className="cl-prefs-section-stack">
                {/* 1. Brand Optical Nameplate */}
                <div className="cl-prefs-group cl-about-hero">
                  <div className="cl-about-hero-main">
                    <div className="cl-about-iris-emblem" aria-hidden="true">
                      <svg width="54" height="54" viewBox="0 0 64 64" fill="none">
                        <rect
                          x="3"
                          y="3"
                          width="58"
                          height="58"
                          rx="14"
                          fill="#0E0C0B"
                          stroke="#4A3D2E"
                          strokeWidth="1.5"
                        />
                        <circle cx="32" cy="32" r="21.5" fill="#141210" stroke="#D6AA68" strokeWidth="1.7" />
                        <path
                          d="M17.5 23.5 A 17 17 0 0 1 31 15.2"
                          stroke="#E06C4E"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                        <path
                          d="M31 15.2 A 17 17 0 0 1 45.5 21.8"
                          stroke="#E4B66A"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                        <path
                          d="M46.2 40.5 A 17 17 0 0 1 33.5 48.8"
                          stroke="#58A8C4"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                        <polygon points="32,14 40,24 27,24" fill="#23201D" stroke="#D6AA68" strokeOpacity="0.45" strokeWidth="0.8" />
                        <polygon points="50,32 40,40 40,27" fill="#201D1A" stroke="#D6AA68" strokeOpacity="0.45" strokeWidth="0.8" />
                        <polygon points="32,50 24,40 37,40" fill="#23201D" stroke="#D6AA68" strokeOpacity="0.45" strokeWidth="0.8" />
                        <polygon points="14,32 24,24 24,37" fill="#201D1A" stroke="#D6AA68" strokeOpacity="0.45" strokeWidth="0.8" />
                        <circle cx="32" cy="32" r="8.2" fill="#090B0E" stroke="#E2B774" strokeWidth="1.6" />
                        <circle cx="29.4" cy="29.4" r="2.2" fill="#FFECC8" fillOpacity="0.65" />
                      </svg>
                    </div>
                    <div className="cl-about-hero-text">
                      <div className="cl-about-title-row">
                        <span className="cl-about-wordmark">{ABOUT_INFO.brandEn}</span>
                        <span className="cl-about-cn">· {ABOUT_INFO.brandCn}</span>
                        <span className="cl-version-pill">v{__APP_VERSION__}</span>
                        <span className="cl-oss-badge">{ABOUT_INFO.licenseName} · {ABOUT_INFO.assetLicenseName}</span>
                      </div>
                      <p className="cl-about-tagline">{ABOUT_INFO.tagline}</p>
                      <div className="cl-about-spec-pills">
                        <span>380–780nm 81λ 光谱引擎</span>
                        <span>RGBA16F Linear P3</span>
                        <span>74 款潜影色典 · 34 款画框</span>
                        <span>
                          {desktopInfo?.isDesktopRuntime ? '原生独立桌面端' : '本地 Web 工作站'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="cl-about-hero-actions">
                    <button
                      type="button"
                      className="cl-btn cl-btn-gold"
                      disabled={checkingUpdate}
                      onClick={() => void handleCheckUpdateNow()}
                      data-tooltip="连接官网与 GitHub 检查新版本"
                    >
                      {checkingUpdate ? '正在检查更新...' : '检查更新'}
                    </button>
                    <button
                      type="button"
                      className={`cl-btn ${showChangelog ? 'cl-btn-accent' : ''}`}
                      onClick={() => void handleToggleChangelog()}
                      data-tooltip="查看内置版本演进与更新说明"
                    >
                      {showChangelog ? '收起更新日志' : '版本更新日志'}
                    </button>
                    <button
                      type="button"
                      className="cl-btn cl-btn-primary"
                      onClick={() => openExternal(ABOUT_INFO.websiteUrl)}
                      data-tooltip="在默认浏览器访问官方网站"
                    >
                      官网 ({ABOUT_INFO.websiteLabel})
                    </button>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={() => openExternal(ABOUT_INFO.githubUrl)}
                      data-tooltip="访问 GitHub 开源仓库主页"
                    >
                      GitHub 仓库
                    </button>
                    <button
                      type="button"
                      className="cl-btn"
                      onClick={handleCopyAboutDiagnostics}
                      data-tooltip="复制版本与本机显卡环境摘要"
                    >
                      复制环境信息
                    </button>
                  </div>

                  {updateResult && (
                    <div className={`cl-update-banner is-${updateResult.status}`}>
                      <div className="cl-update-banner-head">
                        <strong>{updateResult.message}</strong>
                        <span className="cl-mono-xs">
                          {updateResult.publishedAt ? `发布日期 ${updateResult.publishedAt}` : updateResult.checkedAt}
                        </span>
                      </div>
                      {updateResult.hasUpdate && updateResult.notes && (
                        <p className="cl-update-notes">{updateResult.notes}</p>
                      )}
                      {updateResult.hasUpdate && (
                        <div className="cl-update-actions">
                          <button
                            type="button"
                            className="cl-btn cl-btn-gold"
                            onClick={() => openExternal(updateResult.downloadUrl || updateResult.releaseUrl)}
                          >
                            下载新版本 v{updateResult.latestVersion}
                          </button>
                          <button
                            type="button"
                            className="cl-btn"
                            onClick={() => openExternal(updateResult.releaseUrl)}
                          >
                            查看发行说明
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="cl-about-auto-update-row">
                    <span className="cl-mono-xs">启动时后台静默检测新版本提醒（每 24 小时最多一次）</span>
                    <label className="cl-toggle-inline">
                      <input
                        type="checkbox"
                        checked={settings.autoCheckUpdates !== false}
                        onChange={(e) =>
                          void applyPatch(
                            { autoCheckUpdates: e.target.checked },
                            e.target.checked ? '已开启启动静默更新检测' : '已关闭自动更新检测'
                          )
                        }
                      />
                      <span>{settings.autoCheckUpdates !== false ? '已开启' : '已关闭'}</span>
                    </label>
                  </div>

                  {showChangelog && (
                    <div className="cl-changelog-panel">
                      {loadingChangelog ? (
                        <div className="cl-log-empty">正在读取版本更新日志...</div>
                      ) : changelogEntries.length === 0 ? (
                        <div className="cl-log-empty">未读取到更新日志记录</div>
                      ) : (
                        changelogEntries.map((rel) => (
                          <div key={rel.version} className="cl-changelog-rel">
                            <div className="cl-changelog-rel-head">
                              <strong>v{rel.version}</strong>
                              {rel.date && <span>{rel.date}</span>}
                            </div>
                            {rel.sections.map((sec) => (
                              <div key={`${rel.version}-${sec.title}`} className="cl-changelog-sec">
                                <div className="cl-changelog-sec-title">{sec.title}</div>
                                <ul>
                                  {sec.items.map((item, idx) => (
                                    <li key={idx}>{item}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Author, Contact & Open-Source Roadmap */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">独立作者与开源联络</span>
                    <span className="cl-prefs-val">Designed &amp; Built by {ABOUT_INFO.author}</span>
                  </div>
                  <div className="cl-about-author-grid">
                    <div className="cl-about-kv-box">
                      <small>作者 Author</small>
                      <strong>{ABOUT_INFO.author}</strong>
                    </div>
                    <div className="cl-about-kv-box">
                      <small>官方网站 Website</small>
                      <button
                        type="button"
                        className="cl-about-inline-link"
                        onClick={() => openExternal(ABOUT_INFO.websiteUrl)}
                      >
                        {ABOUT_INFO.websiteLabel}
                      </button>
                    </div>
                    <div className="cl-about-kv-box">
                      <small>联系邮箱 Email</small>
                      <div className="cl-about-email-row">
                        <button
                          type="button"
                          className="cl-about-inline-link"
                          onClick={() => openExternal(`mailto:${ABOUT_INFO.email}`)}
                          data-tooltip="调用系统邮件客户端写信"
                        >
                          {ABOUT_INFO.email}
                        </button>
                        <button
                          type="button"
                          className="cl-about-mini-copy"
                          onClick={() =>
                            void copyTextWithFeedback(ABOUT_INFO.email, `已复制作者邮箱 ${ABOUT_INFO.email}`)
                          }
                        >
                          复制
                        </button>
                      </div>
                    </div>
                    <div className="cl-about-kv-box">
                      <small>GitHub 开源仓库 (AGPL-3.0)</small>
                      <button
                        type="button"
                        className="cl-about-inline-link"
                        onClick={() => openExternal(ABOUT_INFO.githubUrl)}
                      >
                        {ABOUT_INFO.githubLabel}
                      </button>
                    </div>
                  </div>
                  <p className="cl-prefs-hint" style={{ marginTop: 8 }}>
                    {uiLang === 'en' ? ABOUT_INFO.dualTrackLicenseNoticeEn : ABOUT_INFO.dualTrackLicenseNoticeCn}
                  </p>
                  <div className="cl-about-origin-guard">
                    <strong>
                      {tr(uiLang, '官方免费正版渠道与防倒卖声明', 'Official Free Source & Anti-Reselling Notice')}
                    </strong>
                    <p>
                      {uiLang === 'en' ? ABOUT_INFO.antiScalpingNoticeEn : ABOUT_INFO.antiScalpingNoticeCn}
                    </p>
                  </div>
                </div>

                {/* 3. Multi-Channel Tipping & Sponsorship Hub */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">赞赏与支持作者（Sponsorship &amp; Tipping）</span>
                    <span className="cl-mono-xs">自愿赞赏 · 助力光谱引擎与开源持续维护</span>
                  </div>

                  {(() => {
                    const activeLinks = LINK_TIPPING_CHANNELS.filter((ch) => ch.url.trim().length > 0);
                    return (
                      <div className={`cl-about-donate-layout ${activeLinks.length === 0 ? 'is-qr-only' : ''}`}>
                        <div className="cl-about-qr-card">
                          <div className="cl-about-qr-tabs">
                            {QR_TIPPING_CHANNELS.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                className={`cl-about-qr-tab ${activeTipQr === ch.id ? 'is-active' : ''}`}
                                onClick={() => setActiveTipQr(ch.id)}
                              >
                                <span
                                  className="cl-about-qr-dot"
                                  style={{ background: ch.accentColor }}
                                />
                                {ch.label}
                              </button>
                            ))}
                          </div>

                          <div className="cl-about-qr-stage">
                            {curQrStatus !== 'missing' && (
                              <img
                                key={curQrChannel.qrImagePath}
                                src={curQrChannel.qrImagePath}
                                alt={curQrChannel.label}
                                className={`cl-about-qr-img ${curQrStatus === 'ok' ? 'is-ready' : 'is-probing'}`}
                                onLoad={() =>
                                  setQrLoadState((prev) => ({ ...prev, [curQrChannel.id]: 'ok' }))
                                }
                                onError={() =>
                                  setQrLoadState((prev) => ({ ...prev, [curQrChannel.id]: 'missing' }))
                                }
                              />
                            )}
                            {curQrStatus !== 'ok' && (
                              <div className="cl-about-qr-placeholder">
                                <div className="cl-about-qr-reticle" />
                                <strong>{curQrChannel.badge}赞赏通道</strong>
                                <span>赞赏码准备中 · 欢迎通过 GitHub Star 或邮件反馈支持</span>
                              </div>
                            )}
                          </div>
                          <div className="cl-about-qr-caption">{curQrChannel.caption}</div>
                        </div>

                        {activeLinks.length > 0 ? (
                          <div className="cl-about-sponsor-grid">
                            {activeLinks.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                className="cl-about-sponsor-card"
                                onClick={() => openExternal(ch.url)}
                              >
                                <div className="cl-about-sponsor-top">
                                  <strong>{ch.label}</strong>
                                  <span className="cl-about-sponsor-badge">{ch.badge}</span>
                                </div>
                                <p>{ch.desc}</p>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="cl-about-sponsor-note">
                            <strong>创作者赞赏与开源共建</strong>
                            <p>
                              如果 {ABOUT_INFO.brandEn} · {ABOUT_INFO.brandCn} 对你的摄影创作或暗房工作流有所帮助，欢迎扫描左侧二维码请作者喝杯咖啡，或在 GitHub 为项目点亮 Star。
                            </p>
                            <div className="cl-about-hero-actions" style={{ marginTop: 8, paddingTop: 0, borderTop: 'none' }}>
                              <button
                                type="button"
                                className="cl-btn"
                                onClick={() => openExternal(ABOUT_INFO.githubUrl)}
                              >
                                前往 GitHub 点亮 Star
                              </button>
                              <button
                                type="button"
                                className="cl-btn"
                                onClick={() => openExternal(`mailto:${ABOUT_INFO.email}`)}
                              >
                                联系作者 ({ABOUT_INFO.author})
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* 4. Open-Source Tribute & Color-Science Standards */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">开源致敬与许可声明（Open-Source Tribute）</span>
                    <span className="cl-mono-xs">{OPEN_SOURCE_TRIBUTES.length} 项核心开源组件与公开标准</span>
                  </div>
                  <p className="cl-prefs-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                    {ABOUT_INFO.brandEn} · {ABOUT_INFO.brandCn} 的诞生离不开全球开源软件与色彩科学先驱的无私贡献，谨向以下开源项目及维护者致敬：
                  </p>
                  <div className="cl-about-oss-list">
                    {OPEN_SOURCE_TRIBUTES.map((item) => (
                      <div key={item.name} className="cl-about-oss-row">
                        <div className="cl-about-oss-main">
                          <div className="cl-about-oss-head">
                            <strong>{item.name}</strong>
                            <span className="cl-about-oss-lic">{item.license}</span>
                          </div>
                          <div className="cl-about-oss-role">{item.role}</div>
                        </div>
                        <button
                          type="button"
                          className="cl-btn cl-about-oss-btn"
                          onClick={() => openExternal(item.url)}
                        >
                          主页
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 5. Third-Party Trademark Non-Affiliation Disclaimer */}
                <div className="cl-prefs-group">
                  <div className="cl-prefs-group-head">
                    <span className="cl-prefs-label">
                      {tr(uiLang, '第三方商标与非官方关联声明', 'Third-Party Trademark Disclaimer')}
                    </span>
                    <span className="cl-mono-xs">Nominative Fair Use</span>
                  </div>
                  <p className="cl-prefs-hint" style={{ margin: 0, lineHeight: 1.65 }}>
                    {uiLang === 'en'
                      ? ABOUT_INFO.trademarkDisclaimerEn
                      : ABOUT_INFO.trademarkDisclaimerCn}
                  </p>
                </div>

                {/* 6. Hardware Telemetry & Copyright Colophon */}
                <div className="cl-about-colophon">
                  <div className="cl-mono-xs">
                    GPU: {gpuSummary.renderer}
                    {gpuSummary.maxTextureSize ? ` · Max Texture ${gpuSummary.maxTextureSize}px` : ''}
                  </div>
                  <div className="cl-mono-xs">{ABOUT_INFO.copyright}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

