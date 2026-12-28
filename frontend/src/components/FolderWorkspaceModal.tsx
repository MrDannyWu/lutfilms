import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiListDirectoryBrowser, apiPickFolderNative } from '../api';
import type { DirectoryBrowserListing } from '../types';

export interface FolderWorkspaceModalProps {
  open: boolean;
  mode: 'open-workspace' | 'pick-cache-dir';
  initialPath?: string;
  onClose: () => void;
  /** Resolve with an error message to keep the dialog open, or void on success. */
  onSelectFolder: (folderPath: string) => Promise<string | void>;
}

type DriveKind = 'fixed' | 'removable' | 'network' | 'optical' | 'ram';

const samePath = (a?: string, b?: string) =>
  Boolean(a && b) && a!.replace(/[\\/]+$/, '').toLowerCase() === b!.replace(/[\\/]+$/, '').toLowerCase();

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;

function buildCrumbs(p: string): Array<{ label: string; path: string }> {
  if (!p) return [];
  if (p.startsWith('\\\\')) return [{ label: p, path: p }];
  if (/^[A-Za-z]:/.test(p)) {
    const parts = p.split(/[\\/]+/).filter(Boolean);
    let acc = `${parts[0]}\\`;
    const crumbs = [{ label: parts[0], path: acc }];
    for (let i = 1; i < parts.length; i++) {
      acc = acc.endsWith('\\') ? acc + parts[i] : `${acc}\\${parts[i]}`;
      crumbs.push({ label: parts[i], path: acc });
    }
    return crumbs;
  }
  const parts = p.split('/').filter(Boolean);
  const crumbs = [{ label: '/', path: '/' }];
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

const FolderIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M1.8 4.2A1.2 1.2 0 0 1 3 3h3.2l1.4 1.5h5.4A1.2 1.2 0 0 1 14.2 5.7v6.1A1.2 1.2 0 0 1 13 13H3a1.2 1.2 0 0 1-1.2-1.2V4.2Z" />
  </svg>
);

const DriveIcon: React.FC<{ kind?: DriveKind }> = ({ kind }) =>
  kind === 'network' ? (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="2" y="2.5" width="12" height="6" rx="1.2" />
      <path d="M8 8.5v3M3 13.5h10M8 11.5v2" />
    </svg>
  ) : kind === 'removable' ? (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M5 1.8h6v4H5zM3.8 5.8h8.4v8.4H3.8z" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="1.8" y="4" width="12.4" height="8" rx="1.4" />
      <circle cx="11.4" cy="8" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );

export const FolderWorkspaceModal: React.FC<FolderWorkspaceModalProps> = ({
  open,
  mode,
  initialPath,
  onClose,
  onSelectFolder,
}) => {
  const [listing, setListing] = useState<DirectoryBrowserListing | null>(null);
  const [view, setView] = useState<'dir' | 'drives'>('dir');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [infoMsg, setInfoMsg] = useState<string>('');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [filter, setFilter] = useState<string>('');
  const [editingAddr, setEditingAddr] = useState<boolean>(false);
  const [addrDraft, setAddrDraft] = useState<string>('');
  const [picking, setPicking] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);

  const navSeqRef = useRef<number>(0);
  const pickSeqRef = useRef<number>(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const isWorkspaceMode = mode === 'open-workspace';

  const navigateTo = useCallback(async (targetPath?: string): Promise<DirectoryBrowserListing | null> => {
    const seq = ++navSeqRef.current;
    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const data = await apiListDirectoryBrowser(targetPath);
      if (seq !== navSeqRef.current) return null;
      setListing(data);
      setView('dir');
      setSelectedPath('');
      setFilter('');
      setEditingAddr(false);
      listRef.current?.scrollTo({ top: 0 });
      return data;
    } catch (err) {
      if (seq === navSeqRef.current) {
        setErrorMsg(err instanceof Error ? err.message : '无法读取该目录');
      }
      return null;
    } finally {
      if (seq === navSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPicking(false);
    setConfirming(false);
    void navigateTo(initialPath || undefined);
  }, [open, initialPath, navigateTo]);

  const filteredSubdirs = useMemo(() => {
    if (!listing) return [];
    const q = filter.trim().toLowerCase();
    return q ? listing.subdirs.filter((s) => s.name.toLowerCase().includes(q)) : listing.subdirs;
  }, [listing, filter]);

  const goUp = useCallback(() => {
    if (view === 'drives' || !listing) return;
    if (listing.parentPath) void navigateTo(listing.parentPath);
    else {
      setView('drives');
      setSelectedPath('');
    }
  }, [view, listing, navigateTo]);

  const confirmFolder = useCallback(
    async (path: string) => {
      if (!path || confirming) return;
      setConfirming(true);
      setErrorMsg('');
      try {
        const err = await onSelectFolder(path);
        if (err) setErrorMsg(err);
      } finally {
        setConfirming(false);
      }
    },
    [onSelectFolder, confirming]
  );

  const handleNativePick = async () => {
    const seq = ++pickSeqRef.current;
    setPicking(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const res = await apiPickFolderNative(
        listing?.currentPath,
        isWorkspaceMode ? '选择照片文件夹' : '选择缓存目录'
      );
      if (seq !== pickSeqRef.current || res.cancelled || !res.path) return;
      setPicking(false);
      if (!isWorkspaceMode) {
        await confirmFolder(res.path);
        return;
      }
      const data = await navigateTo(res.path);
      if (data && data.photoCount > 0) {
        await confirmFolder(data.currentPath);
      } else if (data) {
        setInfoMsg('该文件夹内没有直接包含照片，请进入子文件夹后再打开');
      }
    } catch (err) {
      if (seq === pickSeqRef.current) {
        setErrorMsg(err instanceof Error ? err.message : '无法打开系统文件夹窗口');
      }
    } finally {
      if (seq === pickSeqRef.current) setPicking(false);
    }
  };

  // Keyboard: Esc close / exit edit, Backspace parent, Enter open selected, Up/Down move selection
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (editingAddr) setEditingAddr(false);
        else if (picking) {
          pickSeqRef.current++;
          setPicking(false);
        } else onClose();
        return;
      }
      if (typing || picking) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        goUp();
      } else if (e.key === 'Enter' && selectedPath) {
        e.preventDefault();
        void navigateTo(selectedPath);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && view === 'dir' && filteredSubdirs.length) {
        e.preventDefault();
        const idx = filteredSubdirs.findIndex((s) => s.path === selectedPath);
        const next =
          idx < 0
            ? e.key === 'ArrowDown'
              ? 0
              : filteredSubdirs.length - 1
            : Math.max(0, Math.min(filteredSubdirs.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
        const target = filteredSubdirs[next];
        setSelectedPath(target.path);
        listRef.current
          ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(target.path)}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, editingAddr, picking, goUp, selectedPath, navigateTo, view, filteredSubdirs]);

  if (!open) return null;

  const crumbs = view === 'drives' ? [] : buildCrumbs(listing?.currentPath ?? '');
  const visibleCrumbs =
    crumbs.length > 5 ? [crumbs[0], { label: '…', path: '' }, ...crumbs.slice(-3)] : crumbs;

  const targetPath = view === 'drives' ? selectedPath : selectedPath || listing?.currentPath || '';
  const targetName = targetPath ? baseName(targetPath) : '';
  const currentHasNoPhotos = Boolean(listing && !selectedPath && listing.photoCount === 0);
  const confirmDisabled =
    !targetPath || confirming || loading || (isWorkspaceMode && view === 'dir' && currentHasNoPhotos);

  return (
    <div
      className="cl-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !picking) onClose();
      }}
    >
      <div className="cl-modal-card cl-folder-modal" role="dialog" aria-modal="true">
        <div className="cl-modal-header">
          <div>
            <h3 className="cl-modal-title">{isWorkspaceMode ? '打开文件夹' : '选择缓存目录'}</h3>
            <p className="cl-modal-sub">
              {isWorkspaceMode ? '原地读取照片与 RAW，不复制原文件' : '存放 16-bit 纹理缓存与临时文件'}
            </p>
          </div>
          <button type="button" className="cl-modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        {/* Navigation toolbar: Up / Breadcrumb address / System picker */}
        <div className="cl-folder-toolbar">
          <button
            type="button"
            className="cl-folder-tool-btn"
            onClick={goUp}
            disabled={loading || view === 'drives' || !listing}
            data-tooltip={listing?.parentPath ? '上一级 (Backspace)' : '此电脑'}
            aria-label="上一级"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M8 13V3.5M3.8 7.6 8 3.4l4.2 4.2" />
            </svg>
          </button>

          {editingAddr ? (
            <form
              className="cl-folder-addr-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (addrDraft.trim()) void navigateTo(addrDraft.trim());
              }}
            >
              <input
                autoFocus
                type="text"
                className="cl-input cl-folder-addr-input"
                value={addrDraft}
                onChange={(e) => setAddrDraft(e.target.value)}
                onBlur={() => window.setTimeout(() => setEditingAddr(false), 120)}
                placeholder="输入或粘贴路径，回车前往"
              />
            </form>
          ) : (
            <div
              className="cl-folder-crumbs"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setAddrDraft(listing?.currentPath ?? '');
                  setEditingAddr(true);
                }
              }}
              data-tooltip="点击空白处输入路径"
            >
              <button
                type="button"
                className={`cl-crumb ${view === 'drives' ? 'is-current' : ''}`}
                onClick={() => {
                  setView('drives');
                  setSelectedPath('');
                }}
              >
                此电脑
              </button>
              {visibleCrumbs.map((c, i) => (
                <React.Fragment key={`${c.path}-${i}`}>
                  <span className="cl-crumb-sep" aria-hidden="true">
                    ›
                  </span>
                  {c.path ? (
                    <button
                      type="button"
                      className={`cl-crumb ${i === visibleCrumbs.length - 1 ? 'is-current' : ''}`}
                      onClick={() => void navigateTo(c.path)}
                    >
                      {c.label}
                    </button>
                  ) : (
                    <span className="cl-crumb-ellipsis">…</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          <button
            type="button"
            className="cl-btn cl-folder-native-btn"
            onClick={() => void handleNativePick()}
            disabled={picking || confirming}
            data-tooltip="在本机弹出系统文件夹窗口"
          >
            系统窗口选择…
          </button>
        </div>

        {errorMsg && <div className="cl-modal-error">{errorMsg}</div>}
        {infoMsg && !errorMsg && <div className="cl-folder-info">{infoMsg}</div>}

        <div className="cl-folder-browser-grid">
          {/* Sidebar: drives first, then quick places, then recent workspaces */}
          <aside className="cl-folder-sidebar">
            {listing && listing.drives.length > 0 && (
              <div className="cl-folder-side-group">
                <div className="cl-folder-side-label">磁盘 ({listing.drives.length})</div>
                {listing.drives.map((drv) => (
                  <button
                    key={drv.path}
                    type="button"
                    className={`cl-folder-side-item ${
                      view === 'dir' && samePath(listing.currentPath, drv.path) ? 'is-active' : ''
                    }`}
                    onClick={() => void navigateTo(drv.path)}
                  >
                    <span className="cl-svg-ico" aria-hidden="true">
                      <DriveIcon kind={drv.kind} />
                    </span>
                    <span className="cl-trunc">{drv.label}</span>
                  </button>
                ))}
              </div>
            )}

            {listing && listing.quickLinks.length > 0 && (
              <div className="cl-folder-side-group">
                <div className="cl-folder-side-label">常用位置</div>
                {listing.quickLinks.map((ql) => (
                  <button
                    key={ql.path}
                    type="button"
                    className={`cl-folder-side-item ${
                      view === 'dir' && samePath(listing.currentPath, ql.path) ? 'is-active' : ''
                    }`}
                    onClick={() => void navigateTo(ql.path)}
                  >
                    <span className="cl-svg-ico" aria-hidden="true">
                      <FolderIcon size={13} />
                    </span>
                    <span className="cl-trunc">{ql.label}</span>
                  </button>
                ))}
              </div>
            )}

            {isWorkspaceMode && listing && listing.recentFolders.length > 0 && (
              <div className="cl-folder-side-group">
                <div className="cl-folder-side-label">最近打开</div>
                {listing.recentFolders.map((rf) => (
                  <button
                    key={rf}
                    type="button"
                    className={`cl-folder-side-item ${
                      view === 'dir' && samePath(listing.currentPath, rf) ? 'is-active' : ''
                    }`}
                    onClick={() => void navigateTo(rf)}
                    data-tooltip={rf}
                  >
                    <span className="cl-svg-ico" aria-hidden="true">
                      <FolderIcon size={13} />
                    </span>
                    <span className="cl-trunc">{baseName(rf)}</span>
                  </button>
                ))}
              </div>
            )}
          </aside>

          {/* Main pane */}
          <div className="cl-folder-main">
            {loading && <div className="cl-folder-progress" aria-hidden="true" />}

            {view === 'drives' ? (
              <>
                <div className="cl-folder-pane-head">
                  <span>此电脑 · {listing?.drives.length ?? 0} 个磁盘</span>
                </div>
                <div className="cl-folder-list-pane" ref={listRef}>
                  <div className="cl-folder-items">
                    {(listing?.drives ?? []).map((drv) => (
                      <button
                        key={drv.path}
                        type="button"
                        data-path={drv.path}
                        className={`cl-folder-row ${selectedPath === drv.path ? 'is-selected' : ''}`}
                        onClick={() => setSelectedPath(drv.path)}
                        onDoubleClick={() => void navigateTo(drv.path)}
                      >
                        <span className="cl-svg-ico cl-folder-ico" aria-hidden="true">
                          <DriveIcon kind={drv.kind} />
                        </span>
                        <span className="cl-trunc">{drv.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="cl-folder-pane-head">
                  <span>
                    {listing ? `${listing.subdirTotal} 个子文件夹` : '读取中'}
                    {listing && listing.photoCount > 0 && (
                      <em className="cl-folder-photo-tag">
                        {listing.photoCount} 张照片{listing.rawCount > 0 ? ` · ${listing.rawCount} RAW` : ''}
                      </em>
                    )}
                  </span>
                  {listing && listing.subdirTotal > 6 && (
                    <input
                      type="text"
                      className="cl-input cl-folder-filter"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setSelectedPath('');
                      }}
                      placeholder="筛选文件夹"
                    />
                  )}
                </div>
                <div className={`cl-folder-list-pane ${loading ? 'is-dim' : ''}`} ref={listRef}>
                  {listing && filteredSubdirs.length > 0 ? (
                    <div className="cl-folder-items">
                      {filteredSubdirs.map((sub) => (
                        <button
                          key={sub.path}
                          type="button"
                          data-path={sub.path}
                          className={`cl-folder-row ${selectedPath === sub.path ? 'is-selected' : ''}`}
                          onClick={() => setSelectedPath(sub.path === selectedPath ? '' : sub.path)}
                          onDoubleClick={() => void navigateTo(sub.path)}
                        >
                          <span className="cl-svg-ico cl-folder-ico" aria-hidden="true">
                            <FolderIcon />
                          </span>
                          <span className="cl-trunc cl-folder-row-name">{sub.name}</span>
                          <span
                            className="cl-folder-enter"
                            role="button"
                            aria-label="进入"
                            onClick={(e) => {
                              e.stopPropagation();
                              void navigateTo(sub.path);
                            }}
                          >
                            ›
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="cl-folder-empty">
                      {listing && filter ? '没有匹配的文件夹' : listing ? '没有子文件夹' : ''}
                    </div>
                  )}
                  {listing?.truncated && (
                    <div className="cl-folder-empty">仅显示前 {listing.subdirs.length} 个，请用筛选定位</div>
                  )}
                </div>
              </>
            )}

            {picking && (
              <div className="cl-folder-picking">
                <div className="cl-folder-picking-box">
                  <div className="cl-folder-picking-title">请在系统窗口中选择文件夹</div>
                  <div className="cl-folder-picking-sub">窗口未出现时，请查看任务栏</div>
                  <button
                    type="button"
                    className="cl-btn"
                    onClick={() => {
                      pickSeqRef.current++;
                      setPicking(false);
                    }}
                  >
                    取消等待
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="cl-modal-footer">
          <div className="cl-folder-summary">
            {selectedPath ? (
              <span>
                已选中 <strong>{targetName}</strong>，双击进入
              </span>
            ) : view === 'drives' ? (
              <span className="is-muted">选择一个磁盘</span>
            ) : listing && isWorkspaceMode ? (
              listing.photoCount > 0 ? (
                <span>
                  当前文件夹 <strong>{listing.photoCount}</strong> 张照片
                  {listing.rawCount > 0 ? `（${listing.rawCount} 张 RAW）` : ''}
                </span>
              ) : (
                <span className="is-muted">当前文件夹没有照片，请进入或选中子文件夹</span>
              )
            ) : listing ? (
              <span className="cl-trunc">{listing.currentPath}</span>
            ) : null}
          </div>

          <div className="cl-modal-actions">
            <button type="button" className="cl-btn" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="cl-btn cl-btn-gold cl-folder-confirm"
              disabled={confirmDisabled}
              onClick={() => void confirmFolder(targetPath)}
              data-tooltip={targetPath || undefined}
            >
              {confirming
                ? '正在打开…'
                : isWorkspaceMode
                ? targetName
                  ? `打开「${targetName}」`
                  : '打开'
                : '设为缓存目录'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
