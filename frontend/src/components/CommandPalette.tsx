import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface CommandPaletteItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  keywords: string;
  badge?: string;
  swatch?: [string, string, string];
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, items, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 28);
    const terms = q.split(/\s+/).filter(Boolean);
    const scored: Array<{ item: CommandPaletteItem; score: number }> = [];
    for (const item of items) {
      const hay = `${item.title} ${item.subtitle} ${item.category} ${item.keywords} ${item.badge ?? ''}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) continue;
      let score = 0;
      if (item.title.toLowerCase().startsWith(q)) score += 30;
      if ((item.badge ?? '').toLowerCase().includes(q)) score += 20;
      if (item.title.toLowerCase().includes(q)) score += 12;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 36).map((s) => s.item);
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const row = listRef.current.children[activeIdx] as HTMLElement | undefined;
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIdx((i) => (i + 1) % filtered.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIdx];
      if (target) {
        onClose();
        target.onSelect();
      }
    }
  };

  return (
    <div
      className="cl-cmd-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cl-cmd-dialog" role="dialog" aria-modal="true" onKeyDown={handleKeyDown}>
        <div className="cl-cmd-search-bar">
          <span className="cl-cmd-prompt-dot" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cl-cmd-input"
            placeholder="输入胶片名 / 画框 / 主题 / 暗房指令（如：RA、500T、邮票、亚麻、PDF）..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
          />
          <kbd className="cl-cmd-esc">ESC</kbd>
        </div>

        <div ref={listRef} className="cl-cmd-list">
          {filtered.length === 0 ? (
            <div className="cl-cmd-empty">未找到匹配的胶片色典、画框或暗房指令</div>
          ) : (
            filtered.map((it, idx) => (
              <button
                key={it.id}
                type="button"
                className={`cl-cmd-row ${idx === activeIdx ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onClose();
                  it.onSelect();
                }}
              >
                <div className="cl-cmd-row-left">
                  {it.swatch ? (
                    <span className="cl-cmd-swatch" aria-hidden="true">
                      <i style={{ background: it.swatch[0] }} />
                      <i style={{ background: it.swatch[1] }} />
                      <i style={{ background: it.swatch[2] }} />
                    </span>
                  ) : (
                    <span className="cl-cmd-cat-tag">{it.category}</span>
                  )}
                  <div className="cl-cmd-row-titles">
                    <span className="cl-cmd-row-title">{it.title}</span>
                    <span className="cl-cmd-row-sub">{it.subtitle}</span>
                  </div>
                </div>
                <div className="cl-cmd-row-right">
                  {it.swatch && <span className="cl-cmd-cat-tag">{it.category}</span>}
                  {it.badge && <span className="cl-cmd-badge">{it.badge}</span>}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="cl-cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 立即执行</span>
          <span><kbd>Tab</kbd> 纯净观片台</span>
          <span><kbd>Z</kbd> 蔡司观片放大镜</span>
        </div>
      </div>
    </div>
  );
};

