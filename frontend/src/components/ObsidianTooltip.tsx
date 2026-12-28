import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface ActiveTip {
  text: string;
  anchorRect: DOMRect;
}

/**
 * Global Warm-Obsidian & Champagne Tooltip Portal.
 * Replaces ugly white OS-native browser `title` tooltips across the entire workstation,
 * never clips inside `overflow: hidden/auto` docks, and auto-flips at viewport edges.
 */
export const ObsidianTooltip: React.FC = () => {
  const [tip, setTip] = useState<ActiveTip | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; placement: 'top' | 'bottom'; arrowX: number }>({
    left: -9999,
    top: -9999,
    placement: 'bottom',
    arrowX: 50,
  });

  const tipRef = useRef<HTMLDivElement | null>(null);
  const currentAnchorRef = useRef<HTMLElement | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const warmUntilRef = useRef<number>(0);

  useEffect(() => {
    const clearTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const dismiss = () => {
      clearTimer();
      if (currentAnchorRef.current) {
        warmUntilRef.current = performance.now() + 350;
      }
      currentAnchorRef.current = null;
      setTip(null);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rawTarget = e.target as HTMLElement | null;
      if (!rawTarget || typeof rawTarget.closest !== 'function') return;

      // Safety net: transparently migrate any stray native `title` to `data-tooltip` before OS white box appears
      const titled = rawTarget.closest('[title]') as HTMLElement | null;
      if (titled) {
        const t = titled.getAttribute('title');
        if (t && !titled.hasAttribute('data-tooltip')) {
          titled.setAttribute('data-tooltip', t);
        }
        titled.removeAttribute('title');
      }

      const anchor = rawTarget.closest('[data-tooltip]') as HTMLElement | null;
      if (!anchor) {
        if (currentAnchorRef.current) dismiss();
        return;
      }

      const text = (anchor.getAttribute('data-tooltip') ?? '').trim();
      if (!text || (anchor as HTMLButtonElement).disabled) {
        if (currentAnchorRef.current) dismiss();
        return;
      }

      if (currentAnchorRef.current === anchor) {
        // Keep live dynamic tooltips (e.g. slider/luma readouts) updated
        setTip((prev) => (prev && prev.text === text ? prev : { text, anchorRect: anchor.getBoundingClientRect() }));
        return;
      }

      clearTimer();
      currentAnchorRef.current = anchor;
      const delay = performance.now() < warmUntilRef.current ? 45 : 210;
      showTimerRef.current = window.setTimeout(() => {
        if (!anchor.isConnected) return;
        const latestText = (anchor.getAttribute('data-tooltip') ?? '').trim();
        if (!latestText) return;
        setTip({
          text: latestText,
          anchorRect: anchor.getBoundingClientRect(),
        });
      }, delay);
    };

    const onPointerOut = (e: PointerEvent) => {
      const anchor = currentAnchorRef.current;
      if (!anchor) return;
      const related = e.relatedTarget as Node | null;
      if (related && anchor.contains(related)) return;
      dismiss();
    };

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('wheel', dismiss, { passive: true, capture: true });
    window.addEventListener('keydown', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);

    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('wheel', dismiss, true);
      window.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !tipRef.current) return;
    const el = tipRef.current;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const gap = 9;

    const anchorCx = tip.anchorRect.left + tip.anchorRect.width / 2;
    const left = Math.max(pad, Math.min(vw - tw - pad, Math.round(anchorCx - tw / 2)));

    let placement: 'top' | 'bottom' = 'bottom';
    let top = Math.round(tip.anchorRect.bottom + gap);
    if (top + th > vh - pad && tip.anchorRect.top - gap - th >= pad) {
      placement = 'top';
      top = Math.round(tip.anchorRect.top - gap - th);
    } else if (top + th > vh - pad) {
      top = Math.max(pad, vh - th - pad);
    }

    const arrowX = Math.max(12, Math.min(tw - 12, Math.round(anchorCx - left)));
    setCoords({ left, top, placement, arrowX });
  }, [tip]);

  if (!tip) return null;

  return (
    <div
      ref={tipRef}
      role="tooltip"
      className={`cl-obsidian-tooltip is-${coords.placement}`}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        ['--tip-arrow-x' as string]: `${coords.arrowX}px`,
      }}
    >
      <span className="cl-obsidian-tooltip-arrow" />
      <div className="cl-obsidian-tooltip-body">{tip.text}</div>
    </div>
  );
};

