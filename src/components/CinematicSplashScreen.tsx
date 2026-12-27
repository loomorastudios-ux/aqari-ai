import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { Volume2, VolumeX } from 'lucide-react';

const INTRO_SEEN_KEY = 'aqari_intro_seen';
const INTRO_MUTED_KEY = 'aqari_intro_muted';
const MAX_PARTICLES = 28;
const TOTAL_DURATION_MS = 2800;
const REDUCED_DURATION_MS = 800;

interface ParticleSpec {
  id: number;
  left: number;
  top: number;
  size: number;
  opacity: number;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
}

function buildParticles(): ParticleSpec[] {
  const list: ParticleSpec[] = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const seed = (i * 9301 + 49297) % 233280;
    const r1 = seed / 233280;
    const r2 = ((i * 3571 + 17231) % 233280) / 233280;
    const r3 = ((i * 7919 + 8191) % 233280) / 233280;
    list.push({
      id: i,
      left: Math.round(r1 * 1000) / 10,
      top: Math.round(r2 * 1000) / 10,
      size: 1.5 + r3 * 2.5,
      opacity: 0.2 + r1 * 0.45,
      duration: 2.0 + r2 * 1.4,
      delay: r3 * 0.45,
      driftX: (r1 - 0.5) * 28,
      driftY: -18 - r2 * 30,
    });
  }
  return list;
}

function playCinematicSound(ctx: AudioContext, type: 'shimmer' | 'whoosh') {
  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.12, now); // Strictly <= 0.15 max volume
    master.connect(ctx.destination);

    if (type === 'shimmer') {
      const freqs = [523.25, 659.25, 1046.5];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 2 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.015, now + 0.75);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.04 / (idx + 1), now + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.9);
      });
    } else {
      const bufferSize = Math.floor(ctx.sampleRate * 0.55);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.25);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.52);
      filter.Q.setValueAtTime(2.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start(now);
      noise.stop(now + 0.56);
    }
  } catch {
    // Silent fallback if WebAudio fails or autoplay is blocked
  }
}

export const CinematicSplashScreen: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(INTRO_SEEN_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(INTRO_MUTED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [logoFailed, setLogoFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const logoWrapRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef<boolean>(muted);
  const dismissedRef = useRef<boolean>(false);
  const hasUserGestureRef = useRef<boolean>(false);

  const particles = useMemo(() => buildParticles(), []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    try {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    } catch {
      // Silent fallback
    }
    setVisible(false);
  }, []);

  const ensureAudioAndPlay = useCallback((type: 'shimmer' | 'whoosh') => {
    if (!hasUserGestureRef.current || mutedRef.current || reducedMotion || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().then(() => playCinematicSound(ctx, type)).catch(() => {});
      } else {
        playCinematicSound(ctx, type);
      }
    } catch {
      // Silent fallback
    }
  }, [reducedMotion]);

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    hasUserGestureRef.current = true;
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    try {
      window.sessionStorage.setItem(INTRO_MUTED_KEY, next ? '1' : '0');
    } catch {
      // Ignore
    }
    if (!next) {
      ensureAudioAndPlay('shimmer');
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const markGesture = () => {
      hasUserGestureRef.current = true;
    };
    window.addEventListener('pointerdown', markGesture, { once: true, passive: true });
    window.addEventListener('touchstart', markGesture, { once: true, passive: true });
    window.addEventListener('keydown', markGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', markGesture);
      window.removeEventListener('touchstart', markGesture);
      window.removeEventListener('keydown', markGesture);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!visible) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const endTimer = window.setTimeout(
      () => dismiss(),
      reducedMotion ? REDUCED_DURATION_MS : TOTAL_DURATION_MS
    );

    if (reducedMotion) {
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.clearTimeout(endTimer);
      };
    }

    const shimmerTimer = window.setTimeout(() => ensureAudioAndPlay('shimmer'), 600);
    const whooshTimer = window.setTimeout(() => ensureAudioAndPlay('whoosh'), 1400);

    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      if (logoWrapRef.current) {
        tl.fromTo(
          logoWrapRef.current,
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1, duration: 0.8, ease: 'power3.out' },
          0.6
        );
      }
      if (beamRef.current) {
        tl.fromTo(
          beamRef.current,
          { xPercent: -160, opacity: 0 },
          { xPercent: 180, opacity: 0.95, duration: 0.6, ease: 'power2.inOut' },
          1.4
        ).to(beamRef.current, { opacity: 0, duration: 0.15 }, 1.95);
      }
      if (headlineRef.current) {
        tl.fromTo(
          headlineRef.current,
          { opacity: 0, letterSpacing: '0.65em', y: 8 },
          { opacity: 1, letterSpacing: '0.38em', y: 0, duration: 0.5, ease: 'power2.out' },
          2.0
        );
      }
      if (subRef.current) {
        tl.fromTo(
          subRef.current,
          { opacity: 0, letterSpacing: '0.42em', y: 6 },
          { opacity: 1, letterSpacing: '0.24em', y: 0, duration: 0.5, ease: 'power2.out' },
          2.05
        );
      }
      if (rootRef.current) {
        tl.to(
          rootRef.current,
          { opacity: 0, duration: 0.3, ease: 'power2.in' },
          2.5
        );
      }
    }, rootRef);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(endTimer);
      window.clearTimeout(shimmerTimer);
      window.clearTimeout(whooshTimer);
      ctx.revert();
    };
  }, [visible, reducedMotion, dismiss, ensureAudioAndPlay]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          ref={rootRef}
          id="aqariCinematicIntro"
          role="presentation"
          aria-label="AQARI Intro"
          onClick={dismiss}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: reducedMotion ? 0.25 : 0.3, ease: 'easeOut' } }}
          className="fixed inset-0 z-[200] bg-black flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer"
        >
          {/* Subtle Ambient Gold Light */}
          {!reducedMotion && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 0.55, scale: 1.05 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="pointer-events-none absolute w-[480px] h-[480px] sm:w-[680px] sm:h-[680px] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(212,175,55,0.22) 0%, rgba(184,134,11,0.08) 42%, rgba(0,0,0,0) 72%)',
              }}
            />
          )}

          {/* Lightweight CSS Particles (max 28) */}
          {!reducedMotion && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {particles.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{ opacity: 0, x: 0, y: 0 }}
                  animate={{ opacity: [0, p.opacity, 0], x: p.driftX, y: p.driftY }}
                  transition={{ duration: p.duration, delay: p.delay, ease: 'easeOut' }}
                  style={{
                    left: `${p.left}%`,
                    top: `${p.top}%`,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                  }}
                  className="absolute rounded-full bg-[#D4AF37] shadow-[0_0_8px_rgba(212,175,55,0.8)]"
                />
              ))}
            </div>
          )}

          {/* Center Logo + Beam Sweep */}
          <div className="relative flex flex-col items-center justify-center px-6">
            <div
              ref={logoWrapRef}
              className={`relative overflow-hidden flex items-center justify-center ${
                reducedMotion ? 'opacity-100' : 'opacity-0'
              }`}
              style={
                reducedMotion
                  ? { animation: 'fadeIn 0.8s ease forwards' }
                  : undefined
              }
            >
              {/* Gold Halo behind logo */}
              {!reducedMotion && (
                <div
                  className="pointer-events-none absolute inset-0 -m-8 rounded-full blur-2xl opacity-45"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(212,175,55,0.5) 0%, rgba(212,175,55,0) 68%)',
                  }}
                />
              )}

              {!logoFailed ? (
                <img
                  src="/logo-main.png"
                  alt="AQARI"
                  draggable={false}
                  onError={() => {
                    console.warn('[CinematicSplashScreen] Failed to load /logo-main.png, falling back to AQARI text.');
                    setLogoFailed(true);
                  }}
                  className="relative z-10 w-[200px] max-w-[220px] sm:w-[290px] sm:max-w-[320px] h-auto object-contain drop-shadow-[0_0_32px_rgba(212,175,55,0.35)]"
                />
              ) : (
                <div className="relative z-10 py-10 text-5xl sm:text-7xl font-black tracking-[0.28em] text-[#D4AF37] font-serif">
                  AQARI
                </div>
              )}

              {/* Thin Gold Beam Sweep (1.4s - 2.0s) */}
              {!reducedMotion && (
                <div
                  ref={beamRef}
                  className="pointer-events-none absolute inset-y-0 w-1/3 z-20 opacity-0 -skew-x-12"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(243,229,171,0.75) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              )}
            </div>

            {/* Brand Title + Subtitle (2.0s - 2.5s) */}
            <div className="mt-2 sm:mt-4 text-center space-y-2">
              <div
                ref={headlineRef}
                className={`text-xl sm:text-3xl font-bold text-[#F3E5AB] font-mono ${
                  reducedMotion ? 'opacity-100 tracking-[0.38em]' : 'opacity-0'
                }`}
              >
                AQARI
              </div>
              <div
                ref={subRef}
                className={`text-[10px] sm:text-xs font-mono text-[#D4AF37]/85 uppercase ${
                  reducedMotion ? 'opacity-100 tracking-[0.24em]' : 'opacity-0'
                }`}
              >
                GLOBAL REAL ESTATE INTELLIGENCE
              </div>
            </div>
          </div>

          {/* Discreet Sound ON/OFF Toggle (Bottom-Left) */}
          {!reducedMotion && (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute intro sound' : 'Mute intro sound'}
              className="fixed bottom-5 left-5 z-[210] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-[#D4AF37]/30 text-[11px] font-mono text-zinc-200 transition cursor-pointer"
            >
              {muted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Sound OFF</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Sound ON</span>
                </>
              )}
            </button>
          )}

          {/* Skip Button (Bottom-Right) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
            className="fixed bottom-5 right-5 z-[210] px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-[#D4AF37] border border-[#D4AF37]/40 text-[11px] font-mono font-semibold text-[#F3E5AB] hover:text-black uppercase tracking-wider transition cursor-pointer"
          >
            Skip
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
