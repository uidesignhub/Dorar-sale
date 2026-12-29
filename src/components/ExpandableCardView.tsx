import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Share2 } from 'lucide-react';

export interface CardOriginRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function captureOriginRect(el: HTMLElement | null): CardOriginRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

interface ExpandableCardViewProps {
  originRect: CardOriginRect | null;
  onClose: () => void;
  /** Back button / close aria label */
  closeLabel?: string;
  /** Top-right circular share handler (optional) */
  onShare?: () => void;
  shareLabel?: string;
  /** Top hero background gradient classes */
  heroClassName?: string;
  /** Content rendered inside the diagonal-cut colored hero */
  heroContent: React.ReactNode;
  /** Optional floating circular action sitting on the diagonal cut (bottom-right of hero) */
  heroFloatingAction?: React.ReactNode;
  /** Scrollable body content below the diagonal cut */
  children: React.ReactNode;
  /** Sticky full-width primary pill footer */
  footer?: React.ReactNode;
  /** Surface title for accessibility */
  ariaLabel?: string;
}

type AnimPhase = 'entering' | 'open' | 'closing';

function getTargetRect(): {
  top: number;
  left: number;
  width: number;
  height: number;
  borderRadius: number;
  isDesktop: boolean;
} {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isDesktop = vw >= 640;
  if (!isDesktop) {
    return { top: 0, left: 0, width: vw, height: vh, borderRadius: 0, isDesktop: false };
  }
  const width = Math.min(460, vw - 48);
  const height = Math.min(Math.round(vh * 0.9), 780);
  const left = Math.round((vw - width) / 2);
  const top = Math.round((vh - height) / 2);
  return { top, left, width, height, borderRadius: 28, isDesktop: true };
}

export const ExpandableCardView: React.FC<ExpandableCardViewProps> = ({
  originRect,
  onClose,
  closeLabel = 'Back',
  onShare,
  shareLabel = 'Share',
  heroClassName = 'bg-gradient-to-br from-[#113327] via-[#182721] to-[#0a0c0a]',
  heroContent,
  heroFloatingAction,
  children,
  footer,
  ariaLabel = 'Invoice details',
}) => {
  const [phase, setPhase] = useState<AnimPhase>('entering');
  const [target, setTarget] = useState(() => getTargetRect());
  const closingTimerRef = useRef<number | null>(null);
  const closeCalledRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const triggerClose = useCallback(() => {
    if (closeCalledRef.current) return;
    closeCalledRef.current = true;
    setDragOffsetY(0);
    if (reducedMotion || !originRect) {
      onClose();
      return;
    }
    setPhase('closing');
    closingTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 310);
  }, [onClose, originRect, reducedMotion]);

  // Keep target rect synced on viewport resize / orientation change
  useEffect(() => {
    const onResize = () => setTarget(getTargetRect());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Lock body scroll while expanded
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (closingTimerRef.current) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  // Start FLIP expansion right after first painted frame at originRect
  useLayoutEffect(() => {
    if (reducedMotion || !originRect) {
      setPhase('open');
      return;
    }
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase('open');
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [originRect, reducedMotion]);

  // Escape key closes smoothly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerClose]);

  const useOrigin = Boolean(originRect) && (phase === 'entering' || phase === 'closing');
  const boxStyle: React.CSSProperties = useOrigin && originRect
    ? {
        top: `${originRect.top}px`,
        left: `${originRect.left}px`,
        width: `${originRect.width}px`,
        height: `${originRect.height}px`,
        borderRadius: '20px',
        transform: 'translate3d(0, 0, 0)',
        transition:
          phase === 'closing'
            ? 'top 300ms cubic-bezier(0.4, 0, 0.2, 1), left 300ms cubic-bezier(0.4, 0, 0.2, 1), width 300ms cubic-bezier(0.4, 0, 0.2, 1), height 300ms cubic-bezier(0.4, 0, 0.2, 1), border-radius 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease 50ms'
            : 'none',
        opacity: phase === 'closing' ? 0.65 : 1,
      }
    : {
        top: `${target.top}px`,
        left: `${target.left}px`,
        width: `${target.width}px`,
        height: `${target.height}px`,
        borderRadius: `${target.borderRadius}px`,
        transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0) scale(${Math.max(0.94, 1 - dragOffsetY / 900)})` : 'translate3d(0, 0, 0)',
        transition:
          dragOffsetY > 0
            ? 'none'
            : reducedMotion
            ? 'opacity 180ms ease'
            : 'top 380ms cubic-bezier(0.22, 1, 0.36, 1), left 380ms cubic-bezier(0.22, 1, 0.36, 1), width 380ms cubic-bezier(0.22, 1, 0.36, 1), height 380ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 380ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
        opacity: 1,
      };

  const contentVisible = phase === 'open';

  const handleHeroTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleHeroTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const dy = e.touches[0].clientY - touchStartYRef.current;
    if (dy > 0) {
      setDragOffsetY(Math.min(dy, 220));
    }
  };

  const handleHeroTouchEnd = () => {
    if (touchStartYRef.current === null) return;
    touchStartYRef.current = null;
    if (dragOffsetY > 95) {
      triggerClose();
    } else {
      setDragOffsetY(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90]"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {/* Dimmed Backdrop (visible primarily on desktop & during expand/collapse) */}
      <div
        onClick={triggerClose}
        style={{
          opacity: phase === 'open' ? (dragOffsetY > 0 ? Math.max(0.2, 1 - dragOffsetY / 300) : 1) : 0,
          transition: 'opacity 300ms ease',
        }}
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
      />

      {/* Morphing Card -> Fullscreen Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={boxStyle}
        className="fixed overflow-hidden bg-white dark:bg-[#141A17] text-[#141A17] dark:text-white flex flex-col shadow-[0_24px_80px_-12px_rgba(0,0,0,0.45)] border border-transparent sm:border-[#dce6e0] sm:dark:border-[#24302a] will-change-[top,left,width,height,border-radius,transform]"
      >
        {/* Scrollable Area (Hero + Diagonal Cut + Body) */}
        <div className="flex-1 overflow-y-auto overscroll-contain flex flex-col">
          {/* Colored Top Hero with Diagonal Split */}
          <div
            onTouchStart={handleHeroTouchStart}
            onTouchMove={handleHeroTouchMove}
            onTouchEnd={handleHeroTouchEnd}
            className={`relative shrink-0 text-white ${heroClassName} pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-14 px-5 overflow-hidden select-none`}
          >
            {/* Ambient subtle glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-14 w-64 h-64 rounded-full bg-[#2de2c4]/22 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 -left-16 w-48 h-48 rounded-full bg-[#c8ff4d]/10 blur-3xl"
            />

            {/* Drag indicator pill on mobile */}
            <div className="sm:hidden flex justify-center -mt-1.5 mb-2.5">
              <span className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {/* Top Navigation Bar: Circular Back + Circular Share */}
            <div
              style={{
                opacity: contentVisible ? 1 : 0,
                transform: contentVisible ? 'translateY(0)' : 'translateY(-8px)',
                transition: 'opacity 260ms ease 80ms, transform 300ms cubic-bezier(0.22, 1, 0.36, 1) 60ms',
              }}
              className="relative z-10 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={triggerClose}
                aria-label={closeLabel}
                className="w-11 h-11 rounded-full bg-white text-[#141A17] hover:bg-[#eef4f1] active:scale-95 shadow-md inline-flex items-center justify-center shrink-0 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              {onShare ? (
                <button
                  type="button"
                  onClick={onShare}
                  aria-label={shareLabel}
                  title={shareLabel}
                  className="w-11 h-11 rounded-full bg-white text-[#141A17] hover:bg-[#eef4f1] active:scale-95 shadow-md inline-flex items-center justify-center shrink-0 transition-all cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              ) : (
                <span className="w-11 h-11 shrink-0" />
              )}
            </div>

            {/* Hero Main Visual / Amount Content */}
            <div
              style={{
                opacity: contentVisible ? 1 : 0.7,
                transform: contentVisible ? 'translateY(0) scale(1)' : 'translateY(8px) scale(0.96)',
                transition: 'opacity 280ms ease 40ms, transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="relative z-10 mt-6 sm:mt-7"
            >
              {heroContent}
            </div>

            {/* Crisp Diagonal Cut (matches the angled split in the reference card) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 22"
              preserveAspectRatio="none"
              className="pointer-events-none absolute -bottom-px left-0 right-0 w-full h-11 sm:h-12"
            >
              <polygon
                points="0,2 100,20 100,22 0,22"
                className="fill-white dark:fill-[#141A17]"
              />
            </svg>
          </div>

          {/* Floating Circular Badge anchored right over the diagonal edge */}
          {heroFloatingAction && (
            <div
              style={{
                opacity: contentVisible ? 1 : 0,
                transform: contentVisible ? 'scale(1)' : 'scale(0.6)',
                transition: 'opacity 260ms ease 140ms, transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1) 120ms',
              }}
              className="relative z-20 -mt-12 mr-6 flex justify-end pointer-events-none"
            >
              <div className="pointer-events-auto">{heroFloatingAction}</div>
            </div>
          )}

          {/* Body Section */}
          <div
            style={{
              opacity: contentVisible ? 1 : 0,
              transform: contentVisible ? 'translateY(0)' : 'translateY(22px)',
              transition:
                phase === 'closing'
                  ? 'opacity 140ms ease, transform 140ms ease'
                  : 'opacity 300ms ease 90ms, transform 360ms cubic-bezier(0.22, 1, 0.36, 1) 80ms',
            }}
            className={`flex-1 px-5 sm:px-6 ${heroFloatingAction ? 'pt-2' : 'pt-4'} ${
              footer ? 'pb-6' : 'pb-[calc(env(safe-area-inset-bottom,0px)+28px)]'
            } space-y-4`}
          >
            {children}
          </div>
        </div>

        {/* Sticky Full-Width Primary Footer Pill */}
        {footer && (
          <div
            style={{
              opacity: contentVisible ? 1 : 0,
              transform: contentVisible ? 'translateY(0)' : 'translateY(16px)',
              transition:
                phase === 'closing'
                  ? 'opacity 120ms ease'
                  : 'opacity 280ms ease 130ms, transform 320ms cubic-bezier(0.22, 1, 0.36, 1) 120ms',
            }}
            className="shrink-0 px-5 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] bg-white/95 dark:bg-[#141A17]/95 backdrop-blur-sm border-t border-[#eef4f1] dark:border-[#24302a]"
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
