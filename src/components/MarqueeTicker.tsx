// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import React from 'react';
import { CurrencyCode, User } from '../types';
import type { LiveMarketResponse } from '../utils/marketDataService';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_NAME,
  BENCHMARK_SOURCE_DATE,
} from '../../lib/marketBenchmarks';
import { Activity } from 'lucide-react';

interface MarqueeTickerProps {
  marketLive?: LiveMarketResponse | null;
}

export const MarqueeTicker: React.FC<MarqueeTickerProps> = ({ marketLive }) => {
  const us10y = marketLive?.macro?.us_10y_yield ?? 4.28;
  const fxOmr = marketLive?.metrics?.fx_usd_omr ?? 0.385;
  const fxGbp = marketLive?.metrics?.fx_usd_gbp ?? 0.79;

  const macroItems = [
    {
      label: 'US 10Y TREASURY (FRED)',
      value: `${us10y}%`,
      tag: 'Macro Reference',
      tooltip: 'US 10-Year Treasury constant maturity yield benchmark (FRED).',
    },
    {
      label: 'USD / OMR FX',
      value: `${fxOmr} OMR`,
      tag: 'Pegged FX',
      tooltip: 'Central Bank of Oman USD/OMR fixed exchange peg.',
    },
    {
      label: 'USD / GBP FX',
      value: `${fxGbp} GBP`,
      tag: 'FX Reference',
      tooltip: 'USD/GBP spot reference rate (ExchangeRate-API).',
    },
  ];

  const cityBenchmarkItems = BENCHMARKS.map((b) => ({
    label: `${b.city.toUpperCase()} (${b.country})`,
    value: `${b.avgCapRate.toFixed(1)}% Cap / ${b.avgRentYield.toFixed(1)}% Yield`,
    tag: `Benchmark - ${b.sourceDate}`,
    tooltip: `Source: ${b.sourceName} (${b.sourceDate})`,
  }));

  const items = [...cityBenchmarkItems, ...macroItems];

  return (
    <div className="w-full bg-black/75 border-y border-white/[0.08] backdrop-blur-md overflow-x-clip py-2 z-20 relative select-none">
      {/* MOBILE ONLY (<768px): Full Benchmark text wraps 2 lines, no cut-off, no horizontal scroll */}
      <div
        className="md:hidden px-3 py-1 text-center text-[11px] leading-snug font-mono uppercase tracking-wide text-[#D4AF37] break-words"
        title={`Source: ${BENCHMARK_SOURCE_NAME} (${BENCHMARK_SOURCE_DATE})`}
      >
        <div className="inline-flex items-center justify-center gap-1.5 font-bold">
          <Activity className="w-3 h-3 text-[#D4AF37] shrink-0" />
          <span>BENCHMARK - {BENCHMARK_SOURCE_DATE.toUpperCase()}</span>
          <span className="text-zinc-500">•</span>
        </div>{' '}
        <span className="text-[10px] text-zinc-300 font-normal">
          PUBLIC MARKET REPORTS / NUMBEO / GLOBAL PROPERTY GUIDE
        </span>
      </div>

      <div className="hidden md:flex items-center overflow-hidden">
        {/* Market Benchmark Badge */}
        <div
          className="flex items-center gap-2 px-3 py-1 bg-[#D4AF37]/10 border border-[#D4AF37]/30 rounded-full text-[10px] font-mono uppercase tracking-wider text-[#D4AF37] shrink-0 ml-4 mr-3"
          title={`Source: ${BENCHMARK_SOURCE_NAME} (${BENCHMARK_SOURCE_DATE})`}
        >
          <Activity className="w-3 h-3 text-[#D4AF37]" />
          <span>BENCHMARK - {BENCHMARK_SOURCE_DATE.toUpperCase()}</span>
          <span className="text-zinc-500">•</span>
          <span className="text-[9px] text-zinc-300 font-normal">
            PUBLIC MARKET REPORTS / NUMBEO / GLOBAL PROPERTY GUIDE
          </span>
        </div>

        {/* Infinite Scrolling tape */}
        <div className="overflow-hidden flex-1 flex">
          <div
            className="animate-marquee flex items-center gap-8 text-xs font-mono"
            style={{ animationDuration: `${Math.max(180, Math.round((items.length / 100) * 180))}s` }}
          >
            {[...items, ...items].map((item, idx) => (
              <div
                key={idx}
                title={item.tooltip}
                className="flex items-center gap-2.5 text-zinc-300 whitespace-nowrap"
              >
                <span className="text-zinc-500 font-semibold">{item.label}:</span>
                <span className="text-zinc-100 font-bold tracking-tight">{item.value}</span>
                <span className="flex items-center text-[11px] font-medium px-1.5 py-0.5 rounded text-amber-200 bg-amber-500/10 border border-amber-500/20">
                  {item.tag}
                </span>
                <span className="text-zinc-700 ml-3">•</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface TerminalSubTickerProps {
  user: User | null;
  currency: CurrencyCode;
}

export const TerminalSubTicker: React.FC<TerminalSubTickerProps> = ({ user, currency }) => {
  const planLabel = user?.plan ? user.plan.toUpperCase() : 'GUEST';
  const analysesCount =
    user?.analysesLeft ??
    user?.freeAnalysesLeft ??
    user?.freeAnalyses ??
    (user?.plan === 'enterprise' ? 300 : 3);

  const tickerItems = [
    `DARZONIQ TERMINAL`,
    `LICENSE: ${planLabel}`,
    `ANALYSES REMAINING: ${analysesCount}`,
    `ACTIVE BASE: ${currency}`,
    `FX FEED (USD/OMR/AED/GBP)`,
    `BENCHMARK - ${BENCHMARK_SOURCE_DATE.toUpperCase()}`,
    `PUBLIC MARKET REPORTS / NUMBEO / GLOBAL PROPERTY GUIDE`,
    `30-DAY ENCRYPTED LICENSING`,
  ];

  return (
    <div className="w-full bg-[#D4AF37]/[0.03] border-b border-white/[0.06] overflow-hidden py-1.5 z-20 relative select-none">
      <div className="overflow-hidden flex">
        <div className="animate-marquee flex items-center gap-10 text-[11px] font-mono text-zinc-400">
          {[...tickerItems, ...tickerItems, ...tickerItems].map((text, idx) => (
            <div key={idx} className="flex items-center gap-2 whitespace-nowrap">
              <span className="w-1 h-1 rounded-full bg-[#D4AF37]" />
              <span className="font-semibold text-zinc-300">{text}</span>
              <span className="text-zinc-700 ml-2">//</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
