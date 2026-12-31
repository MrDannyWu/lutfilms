import React, { useCallback, useEffect, useState } from 'react';

export interface OnboardingTourProps {
  open: boolean;
  onComplete: () => void;
  onPrepareStep?: (stepIndex: number) => void;
}

interface TourStepSpec {
  selector: string;
  tag: string;
  title: string;
  body: string;
  preferredSide: 'bottom' | 'right' | 'left';
}

const TOUR_STEPS: TourStepSpec[] = [
  {
    selector: '[data-tour="import-workspace"]',
    tag: '01 / 原片与工作区',
    title: '拖入原片或秒开本地文件夹',
    body: '支持单张/多张照片直接拖入画布；点击「打开文件夹」可原地秒读整组照片缩略图，配合 P 键精选与 1–5 星级快速挑片，进度自动落盘。',
    preferredSide: 'bottom',
  },
  {
    selector: '[data-tour="color-library"]',
    tag: '02 / 试色与母本',
    title: '74 款潜影色典与标准色卡试色',
    body: '左侧实时渲染当前照片在 74 款胶片与相机母本下的真实预览（点击应用，再次点击取消并保留精修参数）；顶栏可一键加载 24 色标准卡试色或样片吸色。',
    preferredSide: 'right',
  },
  {
    selector: '[data-tour="inspector-tabs"]',
    tag: '03 / 光谱台与在场蒙版',
    title: '81λ 光谱暗房与多层局部蒙版',
    body: '「光谱」可自由搭配 16 款胶卷、冲洗药水与放大机相纸；「蒙版」支持最多 8 层渐变、椭圆、明度/色相选区与 [ / ] 双圈光圈画笔直接在画面拖拽精修。',
    preferredSide: 'left',
  },
  {
    selector: '[data-tour="export-recipe"]',
    tag: '04 / 配方卡与母版导出',
    title: '隐写配方分享卡与宽色域母版',
    body: '「导出为」支持输出嵌入 ICC 的高清母版、300 DPI 画册 PDF 及隐写「配方卡 PNG」——将任意配方卡 PNG 直接拖回中央画布，即可一秒还原整套调色配方。',
    preferredSide: 'bottom',
  },
];

interface SpotlightBox {
  x: number;
  y: number;
  w: number;
  h: number;
  vw: number;
  vh: number;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  onComplete,
  onPrepareStep,
}) => {
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [box, setBox] = useState<SpotlightBox | null>(null);

  const measureTarget = useCallback((idx: number) => {
    if (typeof window === 'undefined') return;
    const spec = TOUR_STEPS[idx];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!spec) {
      setBox(null);
      return;
    }
    const el = document.querySelector(spec.selector);
    if (!el) {
      setBox({ x: vw / 2, y: vh / 2, w: 0, h: 0, vw, vh });
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) {
      setBox({ x: vw / 2, y: vh / 2, w: 0, h: 0, vw, vh });
      return;
    }
    const pad = 6;
    setBox({
      x: Math.max(4, r.left - pad),
      y: Math.max(4, r.top - pad),
      w: Math.min(vw - 8, r.width + pad * 2),
      h: Math.min(vh - 8, r.height + pad * 2),
      vw,
      vh,
    });
  }, []);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      return;
    }
    onPrepareStep?.(stepIdx);
    const t1 = window.setTimeout(() => measureTarget(stepIdx), 35);
    const t2 = window.setTimeout(() => measureTarget(stepIdx), 180);
    const onResize = () => measureTarget(stepIdx);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, stepIdx, measureTarget, onPrepareStep]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onComplete();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (stepIdx < TOUR_STEPS.length - 1) {
          setStepIdx((i) => i + 1);
        } else {
          onComplete();
        }
      } else if (e.key === 'ArrowLeft' && stepIdx > 0) {
        e.preventDefault();
        e.stopPropagation();
        setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, stepIdx, onComplete]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx];
  const vw = box?.vw ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const vh = box?.vh ?? (typeof window !== 'undefined' ? window.innerHeight : 800);
  const cardW = Math.min(352, vw - 24);
  const cardEstH = 206;

  let cardLeft = Math.round((vw - cardW) / 2);
  let cardTop = Math.round((vh - cardEstH) / 2);

  if (box && box.w > 0 && box.h > 0) {
    if (step.preferredSide === 'bottom' || vw <= 900) {
      cardLeft = Math.round(box.x + box.w / 2 - cardW / 2);
      cardTop = Math.round(box.y + box.h + 14);
      if (cardTop + cardEstH > vh - 14) {
        cardTop = Math.max(14, Math.round(box.y - cardEstH - 14));
      }
    } else if (step.preferredSide === 'right') {
      cardLeft = Math.round(box.x + box.w + 16);
      cardTop = Math.round(Math.max(58, box.y + 18));
      if (cardLeft + cardW > vw - 14) {
        cardLeft = Math.round((vw - cardW) / 2);
      }
    } else if (step.preferredSide === 'left') {
      cardLeft = Math.round(box.x - cardW - 16);
      cardTop = Math.round(Math.max(58, box.y));
      if (cardLeft < 14) {
        cardLeft = Math.round((vw - cardW) / 2);
      }
    }
    cardLeft = Math.max(12, Math.min(vw - cardW - 12, cardLeft));
    cardTop = Math.max(12, Math.min(vh - cardEstH - 12, cardTop));
  }

  return (
    <div className="cl-tour-root" role="dialog" aria-modal="true" aria-label="潜影台快速导览">
      <svg className="cl-tour-mask-svg" width={vw} height={vh} viewBox={`0 0 ${vw} ${vh}`}>
        <defs>
          <mask id="lutfilms-tour-cutout">
            <rect x="0" y="0" width={vw} height={vh} fill="#ffffff" />
            {box && box.w > 0 && (
              <rect
                x={box.x}
                y={box.y}
                width={box.w}
                height={box.h}
                rx="9"
                ry="9"
                fill="#000000"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={vw}
          height={vh}
          fill="rgba(7, 7, 6, 0.76)"
          mask="url(#lutfilms-tour-cutout)"
          onClick={onComplete}
        />
      </svg>

      {box && box.w > 0 && (
        <div
          className="cl-tour-spotlight-ring"
          style={{
            left: box.x,
            top: box.y,
            width: box.w,
            height: box.h,
          }}
        />
      )}

      <div
        className="cl-tour-card"
        style={{
          left: cardLeft,
          top: cardTop,
          width: cardW,
        }}
      >
        <div className="cl-tour-card-top">
          <span className="cl-tour-step-tag">{step.tag}</span>
          <button type="button" className="cl-tour-skip-btn" onClick={onComplete}>
            跳过引导
          </button>
        </div>

        <h4 className="cl-tour-title">{step.title}</h4>
        <p className="cl-tour-body">{step.body}</p>
        <div className="cl-tour-origin-note">
          官方免费开源 · 唯一发布源 github.com/MrDannyWu/lutfilms · 如为第三方付费购得请立即退款举报
        </div>

        <div className="cl-tour-footer">
          <div className="cl-tour-dots">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`cl-tour-dot ${idx === stepIdx ? 'is-active' : ''}`}
                onClick={() => setStepIdx(idx)}
                aria-label={`第 ${idx + 1} 步`}
              />
            ))}
          </div>

          <div className="cl-tour-nav-btns">
            {stepIdx > 0 && (
              <button
                type="button"
                className="cl-btn"
                onClick={() => setStepIdx((i) => i - 1)}
              >
                上一步
              </button>
            )}
            <button
              type="button"
              className="cl-btn cl-btn-gold"
              onClick={() => {
                if (stepIdx < TOUR_STEPS.length - 1) {
                  setStepIdx((i) => i + 1);
                } else {
                  onComplete();
                }
              }}
            >
              {stepIdx < TOUR_STEPS.length - 1 ? '下一步' : '开始冲印'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

