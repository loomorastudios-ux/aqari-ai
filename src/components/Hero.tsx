// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import React, { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { motion } from 'framer-motion';
import { CurrencyCode, User } from '../types';
import type { LiveMarketResponse } from '../utils/marketDataService';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_NAME,
  BENCHMARK_SOURCE_DATE,
} from '../../lib/marketBenchmarks';
import { MagneticButton } from './MagneticButton';
import { PWAInstallButton } from './PWAInstallButton';
import { FadeInCard } from './ui/motion-primitives';
import {
  Building2,
  ArrowUpRight,
  ArrowRight,
  TrendingUp,
  Compass,
  ChevronRight,
  LogIn,
  LogOut,
} from 'lucide-react';

interface HeroProps {
  currentCurrency: CurrencyCode;
  selectedCity: string;
  user?: User | null;
  marketLive?: LiveMarketResponse | null;
  onSelectCity: (city: string) => void;
  onExploreProperties: () => void;
  onExploreSimulator: () => void;
  onOpenAuth: () => void;
  onSignOut?: () => void;
  onGoToTerminal?: () => void;
  lang?: 'en' | 'ar';
}

export const Hero: React.FC<HeroProps> = ({
  user,
  marketLive,
  onExploreProperties,
  onExploreSimulator,
  onOpenAuth,
  onSignOut,
  onGoToTerminal,
  lang = 'en',
}) => {
  const isAr = lang === 'ar';
  const heroContainerRef = useRef<HTMLDivElement | null>(null);
  const [times, setTimes] = useState<{ mct: string; dxb: string; lon: string; nyc: string; ruh: string; sgp: string }>({
    mct: '',
    dxb: '',
    lon: '',
    nyc: '',
    ruh: '',
    sgp: '',
  });

  useEffect(() => {
    const updateTimes = () => {
      const now = new Date();
      const format = (tz: string) =>
        new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(now);

      setTimes({
        mct: format('Asia/Muscat'),
        dxb: format('Asia/Dubai'),
        lon: format('Europe/London'),
        nyc: format('America/New_York'),
        ruh: format('Asia/Riyadh'),
        sgp: format('Asia/Singapore'),
      });
    };

    updateTimes();
    const interval = setInterval(updateTimes, 30000);
    return () => clearInterval(interval);
  }, []);

  // Bottom Ticker Animation with requestAnimationFrame
  useEffect(() => {
    const track = document.getElementById('bottomTickerTrack');
    if (!track) return;

    if (!track.getAttribute('data-running')) {
      track.setAttribute('data-running', 'true');
      track.innerHTML = track.innerHTML + track.innerHTML + track.innerHTML;

      let x = 0;
      let animId: number;
      function tick() {
        x -= 1.2;
        if (track && Math.abs(x) >= track.scrollWidth / 3) x = 0;
        if (track) track.style.transform = 'translateX(' + x + 'px)';
        animId = requestAnimationFrame(tick);
      }
      animId = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(animId);
      };
    }
  }, []);

  // Subtle GSAP fade-stagger entrance for Hero (respects prefers-reduced-motion)
  useEffect(() => {
    const el = heroContainerRef.current;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 18,
        opacity: 0,
        duration: 0.55,
        stagger: 0.09,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, el);
    return () => ctx.revert();
  }, []);

  const muscatBench = BENCHMARKS.find((b) => b.city === 'Muscat') || BENCHMARKS[0];
  const dubaiBench = BENCHMARKS.find((b) => b.city === 'Dubai') || BENCHMARKS[1];
  const us10y = marketLive?.macro?.us_10y_yield ?? 4.28;
  const us2y = marketLive?.macro?.us_2y_yield ?? 4.15;
  const fxOmr = marketLive?.metrics?.fx_usd_omr ?? 0.385;
  const fxAed = marketLive?.metrics?.fx_usd_aed ?? 3.6725;
  const syncedLabel = marketLive?.last_synced_display || 'Macro Reference';
  const isStale = Boolean(marketLive?.stale);

  const dubaiLiveCity = marketLive?.cities?.find((c) => c.city === 'Dubai');
  const computedFallbackDubaiIndex = Number(
    (((dubaiLiveCity?.price_per_m2 ?? 4120) / 25) + (dubaiLiveCity?.rental_yoy ?? 11.5)).toFixed(1)
  );
  const dubaiDldIndex = marketLive?.metrics?.dubai_dld_index ?? computedFallbackDubaiIndex;
  const dubaiDldFormula =
    marketLive?.metrics?.dubai_dld_formula || '(Dubai Price/m² ÷ 25) + Rental YoY%';

  const muscatSpreadBps =
    marketLive?.metrics?.muscat_vs_us10y_bps ??
    Math.round((muscatBench.avgRentYield - us10y) * 100);
  const muscatSpreadFormula =
    marketLive?.metrics?.muscat_spread_formula || '(Muscat Yield - FRED US10Y) × 100 bps';

  const cityFlags: Record<string, string> = {
    Muscat: '🇴🇲',
    Dubai: '🇦🇪',
    'Abu Dhabi': '🇦🇪',
    Riyadh: '🇸🇦',
    Jeddah: '🇸🇦',
    Doha: '🇶🇦',
    'Kuwait City': '🇰🇼',
    'New York': '🇺🇸',
    London: '🇬🇧',
  };

  return (
    <section
      ref={heroContainerRef}
      className="relative pt-12 pb-16 px-4 lg:px-8 max-w-7xl mx-auto z-10 overflow-x-clip"
    >
      {/* Dark gradient + subtle golden beam (no Three.js, GPU-composited) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-12 h-[420px] -z-10 overflow-hidden"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.16),rgba(11,18,32,0.45)_45%,transparent_75%)]" />
        <div className="hero-golden-beam absolute top-0 left-1/2 w-[560px] max-w-[92vw] h-[340px] bg-gradient-to-b from-[#D4AF37]/25 via-[#D4AF37]/8 to-transparent blur-3xl rounded-full" />
      </div>

      {/* Global Terminal World Clocks */}
      <div className="hero-stagger flex flex-wrap items-center justify-center gap-2 sm:gap-3 md:gap-6 mb-8 text-[11px] font-mono text-zinc-400">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">MCT</span>
          <span className="text-white font-semibold">{times.mct || '11:20:25'}</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">DXB</span>
          <span className="text-white font-semibold">{times.dxb || '11:20:25'}</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">RUH</span>
          <span className="text-white font-semibold">{times.ruh || '10:20:25'}</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">LON</span>
          <span className="text-white font-semibold">{times.lon || '07:20:25'}</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">NYC</span>
          <span className="text-white font-semibold">{times.nyc || '02:20:25'}</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
          <span className="text-zinc-500">SGP</span>
          <span className="text-white font-semibold">{times.sgp || '15:20:25'}</span>
        </div>
      </div>

      {/* Main Headline */}
      <div className="text-center max-w-4xl mx-auto space-y-6">

        <div className="hero-stagger inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#D4AF37]/15 via-white/[0.05] to-[#8B5CF6]/15 border border-[#D4AF37]/30 text-xs font-mono text-[#D4AF37] shadow-[0_0_20px_rgba(212,175,55,0.15)]">
          <Compass className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>
            {isAr
              ? 'محطة التقييم العقاري العابر للحدود'
              : 'CROSS-BORDER REAL ESTATE UNDERWRITING TERMINAL'}
          </span>
          <span className="text-white/40">•</span>
          <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }} className="text-zinc-300">
            {BENCHMARKS.length} {isAr ? 'سوقاً مرجعياً' : 'BENCHMARK MARKETS'}
          </span>
        </div>

        <h1 className="hero-stagger text-4xl sm:text-5xl lg:text-7xl font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
          {isAr ? 'تحكم في ' : 'Take Control Of Your '}
          <span className="bg-gradient-to-r from-[#D4AF37] via-[#F5D77F] to-[#E2C05E] bg-clip-text text-transparent">
            {isAr ? 'نموك المالي' : 'Financial Growth'}
          </span>
        </h1>

        <p className="text-base sm:text-xl text-zinc-400 font-normal max-w-2xl mx-auto leading-relaxed">
          {isAr ? (
            <>
              تقييم مؤسسي عبر{' '}
              <strong dir="ltr" className="text-zinc-200 font-semibold tabular-nums">
                {BENCHMARKS.length}
              </strong>{' '}
              سوقاً مرجعياً. العوائد ومعدلات الرسملة موثّقة بمصدر{' '}
              <span dir="ltr" className="text-amber-300 font-mono text-sm tabular-nums">
                Benchmark - {BENCHMARK_SOURCE_DATE}
              </span>{' '}
              ({BENCHMARK_SOURCE_NAME}).
            </>
          ) : (
            <>
              Institutional underwriting across{' '}
              <strong className="text-zinc-200 font-semibold">{BENCHMARKS.length} benchmark markets</strong>. Cap rates &amp; yields labeled{' '}
              <span className="text-amber-300 font-mono text-sm">Benchmark - {BENCHMARK_SOURCE_DATE}</span> ({BENCHMARK_SOURCE_NAME}).
            </>
          )}
        </p>

        {/* Row 1: Primary Product Action CTAs + Install App CTA (Always shown before & after login) */}
        <div className="hero-stagger flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3.5 sm:gap-4 pt-4">
          <MagneticButton
            onClick={onExploreProperties}
            className="w-full sm:w-auto justify-center group px-6 sm:px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#C99D28] to-[#A47614] text-black font-bold text-sm hover:scale-[1.03] hover:shadow-[0_0_32px_rgba(212,175,55,0.45)] transition-all duration-300 flex items-center gap-2 cursor-pointer min-h-[48px]"
          >
            <Building2 className="w-4 h-4 text-black shrink-0" />
            <span>{isAr ? 'استعراض الأصول العقارية' : 'Launch Asset Intelligence'}</span>
            <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
          </MagneticButton>

          <PWAInstallButton variant="hero" />

          <MagneticButton
            onClick={onExploreSimulator}
            className="w-full sm:w-auto justify-center px-6 sm:px-7 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] hover:scale-[1.03] border border-white/10 hover:border-[#D4AF37]/50 hover:shadow-[0_0_24px_rgba(212,175,55,0.2)] text-white font-semibold text-sm transition-all duration-300 flex items-center gap-2 backdrop-blur-xl cursor-pointer min-h-[48px]"
          >
            <TrendingUp className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>{isAr ? 'افتح محاكي العائد' : 'Open Yield Simulator'}</span>
            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </MagneticButton>
        </div>

        {/* Row 2: Centered Terminal Auth / App Entry Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
          {user ? (
            <>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.99 }}
                transition={{ duration: 0.15 }}
                onClick={onGoToTerminal}
                className="w-full sm:w-auto min-w-[210px] h-[48px] px-7 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C99D28] hover:brightness-110 text-black font-bold text-sm font-mono tracking-wide transition-all duration-200 flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_0_25px_rgba(212,175,55,0.35)]"
              >
                <span>{isAr ? 'دخول المحطة' : 'Enter App'}</span>
                <ArrowRight className="w-4 h-4 text-black shrink-0" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.99 }}
                transition={{ duration: 0.15 }}
                onClick={onSignOut}
                className="w-full sm:w-auto min-w-[180px] h-[48px] px-7 rounded-2xl bg-rose-950/60 hover:bg-rose-900/70 active:bg-rose-900 border border-rose-500/45 hover:border-rose-400 text-rose-200 font-semibold text-sm font-mono tracking-wide transition-all duration-200 flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_0_15px_rgba(244,63,94,0.15)]"
              >
                <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </motion.button>
            </>
          ) : (
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.99 }}
              transition={{ duration: 0.15 }}
              onClick={onOpenAuth}
              className="w-full sm:w-auto min-w-[230px] h-[48px] px-7 rounded-2xl bg-transparent hover:bg-white/[0.06] active:bg-white/[0.1] border border-[#D4AF37]/70 hover:border-[#D4AF37] text-white font-semibold text-sm font-mono tracking-wide transition-all duration-300 backdrop-blur-xl cursor-pointer flex items-center justify-center gap-2.5 shadow-[0_0_20px_rgba(212,175,55,0.2)]"
            >
              <LogIn className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>{isAr ? 'تسجيل الدخول للمحطة' : 'Sign In to Terminal'}</span>
            </motion.button>
          )}
        </div>

      </div>

      {/* Moving Bottom Benchmark Ticker Bar */}
      <div className="mt-12 -mx-4 lg:-mx-8 overflow-x-hidden">
        <div
          id="bottomTicker"
          style={{
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            background: '#000',
            borderTop: '1px solid rgba(212,175,55,0.3)',
            borderBottom: '1px solid rgba(212,175,55,0.3)',
            padding: '12px 0',
            position: 'relative',
            zIndex: 10,
          }}
        >
          <div
            id="bottomTickerTrack"
            style={{
              display: 'inline-flex',
              gap: '48px',
              willChange: 'transform',
              fontFamily: 'monospace',
            }}
          >
            {BENCHMARKS.map((b) => (
              <span
                key={b.city}
                title={`Source: ${b.sourceName} (${b.sourceDate})`}
              >
                {cityFlags[b.city] || '🌐'} {b.city}{' '}
                <b style={{ background: '#222', color: '#D4AF37', padding: '2px 8px', borderRadius: '6px' }}>
                  {b.avgCapRate.toFixed(1)}% Cap Rate &bull; Benchmark - {b.sourceDate}
                </b>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Macro & Benchmark Cards ([Actual] FRED & ER-API + [Estimated] Spread & Dubai Index) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-10">

        <FadeInCard delay={0} className="glass-panel p-5 relative overflow-hidden group">
          <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1 flex items-center justify-between gap-1">
            <span>US 10Y Treasury</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-bold">
              [Actual] FRED
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums">
            {us10y}%
          </div>
          <div className="text-[11px] text-emerald-400 font-mono mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3 shrink-0" />
            <span>
              US 2Y: {us2y}% • FRED • {isStale ? `Last synced: ${syncedLabel}` : syncedLabel}
            </span>
          </div>
        </FadeInCard>

        <FadeInCard delay={0.05} className="glass-panel p-5 relative overflow-hidden group">
          <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1 flex items-center justify-between gap-1">
            <span>FX Reference Feed</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-bold">
              [Actual] ER-API
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums">
            {fxOmr} OMR
          </div>
          <div className="text-[11px] text-purple-300 font-mono mt-1">
            1 USD = {fxAed} AED • ER-API • {isStale ? `Last synced: ${syncedLabel}` : syncedLabel}
          </div>
        </FadeInCard>

        <FadeInCard delay={0.1} className="glass-panel p-5 relative overflow-hidden group">
          <div
            className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1 flex items-center justify-between gap-1"
            title={`Formula: ${muscatSpreadFormula}`}
          >
            <span>Muscat vs US10Y Spread</span>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold">
              [Estimated]
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums">
            +{muscatSpreadBps} bps
          </div>
          <div className="text-[10px] text-[#D4AF37] font-mono mt-1 leading-snug">
            {muscatSpreadFormula} • Benchmark - {muscatBench.sourceDate}
          </div>
        </FadeInCard>

        <FadeInCard delay={0.15} className="glass-panel p-5 relative overflow-hidden group">
          <div
            className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1 flex items-center justify-between gap-1"
            title={`Formula: ${dubaiDldFormula} (${dubaiBench.sourceName})`}
          >
            <span>Dubai DLD Benchmark Index</span>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold">
              [Estimated]
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums">
            {dubaiDldIndex} pts
          </div>
          <div className="text-[10px] text-cyan-300 font-mono mt-1 leading-snug">
            {dubaiDldFormula} • Benchmark - {dubaiBench.sourceDate}
          </div>
        </FadeInCard>

      </div>

    </section>
  );
};
