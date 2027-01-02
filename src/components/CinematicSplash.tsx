import React, { useEffect, useState, useCallback, useRef } from 'react';

interface CinematicSplashProps {
  lang?: 'en' | 'ar';
  onComplete?: () => void;
}

const SPLASH_SESSION_KEY = 'darzoniq_splash_seen_v3';
const LETTERS = ['D', 'A', 'R', 'Z', 'O', 'N', 'I', 'Q'];

export const CinematicSplash: React.FC<CinematicSplashProps> = ({ lang = 'en', onComplete }) => {
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const fireComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current?.();
  }, []);

  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
        return false;
      }
      return sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [exiting, setExiting] = useState<boolean>(false);

  const dismiss = useCallback(() => {
    setExiting(true);
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {}
    window.setTimeout(() => {
      setVisible(false);
      fireComplete();
    }, 360);
  }, [fireComplete]);

  useEffect(() => {
    if (!visible) {
      fireComplete();
      return;
    }
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {}

    const exitTimer = window.setTimeout(() => {
      dismiss();
    }, 2500);

    const onKeyDown = () => {
      dismiss();
    };
    window.addEventListener('keydown', onKeyDown, { once: true });

    return () => {
      window.clearTimeout(exitTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, dismiss, fireComplete]);

  if (!visible) return null;

  return (
    <div
      id="darzoniqCinematicSplash"
      role="dialog"
      aria-label="DARZONIQ AI"
      onClick={dismiss}
      onTouchStart={dismiss}
      className={`fixed inset-0 z-[10050] flex flex-col items-center justify-center bg-[#00020f] select-none cursor-pointer transition-opacity duration-350 ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle radial gold aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(212,175,55,0.12)_0%,rgba(0,2,15,0)_55%)]"
      />

      <div className="relative flex flex-col items-center gap-6 px-6 text-center">
        {/* Animated Gold House + DZ Monogram Emblem */}
        <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full drop-shadow-[0_0_24px_rgba(212,175,55,0.35)]"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="dzGoldStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F5E1A4" />
                <stop offset="50%" stopColor="#D4AF37" />
                <stop offset="100%" stopColor="#9C7A26" />
              </linearGradient>
            </defs>

            {/* Roofline + Chimney */}
            <path
              pathLength={1}
              d="M28 84 L100 26 L134 53 L134 38 L149 38 L149 65 L172 84"
              stroke="url(#dzGoldStroke)"
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="dz-draw"
            />

            {/* Outer D Frame */}
            <path
              pathLength={1}
              d="M52 80 L108 80 C150 80 162 104 162 128 C162 156 146 174 108 174 L52 174 Z"
              stroke="url(#dzGoldStroke)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ animationDelay: '0.18s' }}
              className="dz-draw"
            />

            {/* Inner Z */}
            <path
              pathLength={1}
              d="M74 104 L134 104 L76 150 L136 150"
              stroke="url(#dzGoldStroke)"
              strokeWidth="7.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ animationDelay: '0.35s' }}
              className="dz-draw"
            />
            {/* Subtle inner gold glow outline after draw completes */}
            <path
              pathLength={1}
              d="M52 80 L108 80 C150 80 162 104 162 128 C162 156 146 174 108 174 L52 174 Z"
              fill="url(#dzGoldStroke)"
              className="dz-svg-tint"
              aria-hidden="true"
            />
          </svg>
        </div>

        {/* Staggered DARZONIQ letters fading up */}
        <div className="flex flex-col items-center gap-2">
          <div
            dir="ltr"
            className="flex items-center justify-center gap-1.5 sm:gap-2.5 text-2xl sm:text-4xl font-semibold tracking-[0.22em] text-[#E6C973]"
          >
            {LETTERS.map((ch, idx) => (
              <span
                key={ch + idx}
                className="dz-letter"
                style={{ animationDelay: `${0.72 + idx * 0.055}s` }}
              >
                {ch}
              </span>
            ))}
          </div>

          <div
            dir="ltr"
            className="dz-letter text-xs sm:text-sm font-medium tracking-[0.42em] text-[#D4AF37]"
            style={{ animationDelay: '1.18s' }}
          >
            AI
          </div>
        </div>

        {/* Tagline */}
        <div className="dz-tagline flex flex-col items-center gap-1.5">
          <div
            dir="ltr"
            className="text-[10px] sm:text-xs font-mono uppercase text-zinc-300 tracking-[0.26em]"
          >
            THE INTELLIGENT WORLD OF REAL ESTATE
          </div>
          {lang === 'ar' && (
            <div dir="rtl" className="text-xs sm:text-sm font-medium text-[#E6C973]/90 tracking-normal">
              دارزونيك • العالم الذكي للعقارات
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-8 text-[10px] font-mono uppercase tracking-[0.24em] text-zinc-600">
        {lang === 'ar' ? 'اضغط للتخطي' : 'Tap to skip'}
      </div>
    </div>
  );
};
