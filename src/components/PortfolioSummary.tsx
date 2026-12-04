// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import React from 'react';
import { CurrencyCode } from '../types';
import type { LiveMarketResponse } from '../utils/marketDataService';
import { BENCHMARKS, BENCHMARK_SOURCE_DATE, BENCHMARK_SOURCE_NAME } from '../../lib/marketBenchmarks';
import { FALLBACK_CROSS_BORDER_DATA } from '../constants';
import { formatPrice } from '../utils/formatters';
import { Briefcase, TrendingUp, ArrowUpRight } from 'lucide-react';

interface PortfolioSummaryProps {
  currentCurrency: CurrencyCode;
  marketLive?: LiveMarketResponse | null;
  onExploreAssets: () => void;
}

const PORTFOLIO_BENCHMARK_MARKETS = [
  { city: 'Muscat', areaSqM: 180, label: 'Muscat ITC Benchmark (180 m²)', color: 'bg-[#D4AF37]' },
  { city: 'Dubai', areaSqM: 55, label: 'Dubai Market Benchmark (55 m²)', color: 'bg-emerald-400' },
  { city: 'London', areaSqM: 10, label: 'London Prime Benchmark (10 m²)', color: 'bg-purple-400' },
] as const;

export const PortfolioSummary: React.FC<PortfolioSummaryProps> = ({
  currentCurrency,
  marketLive,
  onExploreAssets,
}) => {
  const cities = marketLive?.cities || [];
  const primaryBenchmark = BENCHMARKS[0];
  const benchmarkLabel = `Benchmark - ${primaryBenchmark?.sourceName || BENCHMARK_SOURCE_NAME}, ${primaryBenchmark?.sourceDate || BENCHMARK_SOURCE_DATE}`;

  const rawItems = PORTFOLIO_BENCHMARK_MARKETS.map((spec) => {
    const bench = BENCHMARKS.find((b) => b.city.toLowerCase() === spec.city.toLowerCase());
    const live = cities.find((c) => c.city.toLowerCase() === spec.city.toLowerCase());
    const matrixRow = FALLBACK_CROSS_BORDER_DATA.find(
      (r) => r.city.toLowerCase() === spec.city.toLowerCase()
    );
    const priceSqM = live?.price_per_m2 ?? matrixRow?.basePriceSqMUSD ?? 0;
    const yieldPct = bench?.avgRentYield ?? live?.gross_yield ?? matrixRow?.avgGrossYield ?? 0;
    const capRatePct = bench?.avgCapRate ?? yieldPct;
    const baseUSD = Math.round(priceSqM * spec.areaSqM);
    return {
      ...spec,
      baseUSD,
      yieldPct,
      capRatePct,
      sourceName: bench?.sourceName || BENCHMARK_SOURCE_NAME,
      sourceDate: bench?.sourceDate || BENCHMARK_SOURCE_DATE,
    };
  });

  const totalBenchmarkUSD = rawItems.reduce((acc, item) => acc + item.baseUSD, 0);
  const annualBenchmarkYieldUSD = rawItems.reduce(
    (acc, item) => acc + item.baseUSD * (item.yieldPct / 100),
    0
  );
  const monthlyCashflowUSD = Math.round(annualBenchmarkYieldUSD / 12);
  const netWeightedYield =
    totalBenchmarkUSD > 0
      ? Number(((annualBenchmarkYieldUSD / totalBenchmarkUSD) * 100).toFixed(1))
      : 0;

  const allocations = rawItems.map((item, idx) => {
    const sharePct =
      totalBenchmarkUSD > 0
        ? idx === rawItems.length - 1
          ? Math.max(
              0,
              100 -
                rawItems
                  .slice(0, -1)
                  .reduce((s, r) => s + Math.round((r.baseUSD / totalBenchmarkUSD) * 100), 0)
            )
          : Math.round((item.baseUSD / totalBenchmarkUSD) * 100)
        : 0;
    return {
      name: item.label,
      city: item.city,
      sharePct,
      baseUSD: item.baseUSD,
      yieldPct: item.yieldPct,
      capRatePct: item.capRatePct,
      sourceName: item.sourceName,
      sourceDate: item.sourceDate,
      color: item.color,
    };
  });

  return (
    <section id="portfolio" className="py-16 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
      <div className="glass-panel p-6 sm:p-10 border border-white/[0.08] relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#D4AF37]/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-4 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37]">
              <Briefcase className="w-3.5 h-3.5" />
              <span>{benchmarkLabel}</span>
            </div>

            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Institutional Multi-Market Portfolio
            </h2>

            <p className="text-zinc-400 text-sm leading-relaxed">
              Cross-border reference allocation computed strictly from AQARI benchmark averages ({benchmarkLabel}) with FX conversion and yield indexing.
            </p>

            <div className="pt-2">
              <button
                onClick={onExploreAssets}
                className="px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 hover:border-[#D4AF37]/50 text-white font-medium text-xs transition flex items-center gap-2 cursor-pointer"
              >
                <span>Inspect Benchmark Assets</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#D4AF37]" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full lg:w-auto shrink-0">
            <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] min-w-[200px]">
              <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                Benchmark Model Capital
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
                {totalBenchmarkUSD > 0 ? formatPrice(totalBenchmarkUSD, currentCurrency) : '--'}
              </div>
              <div className="text-[10px] text-amber-300 font-mono mt-1 flex items-center gap-1">
                <TrendingUp className="w-3 h-3 shrink-0" />
                <span>{benchmarkLabel}</span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] min-w-[200px]">
              <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                Benchmark Monthly Yield
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#D4AF37] mt-1">
                {monthlyCashflowUSD > 0 ? `${formatPrice(monthlyCashflowUSD, currentCurrency)}/mo` : '--'}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-1">
                Weighted Benchmark Rent Yield: <strong className="text-white">{netWeightedYield}%</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 pt-8 border-t border-white/[0.06] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-400">
            <span>Jurisdiction Benchmark Allocation</span>
            <span>{benchmarkLabel}</span>
          </div>

          <div className="w-full h-3 bg-zinc-900 rounded-full overflow-hidden flex p-0.5 gap-1">
            {allocations.map((a) => (
              <div
                key={a.name}
                className={`${a.color} h-full rounded-full transition-all duration-500`}
                style={{ width: `${a.sharePct}%` }}
                title={`${a.name}: ${a.sharePct}%`}
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            {allocations.map((a) => (
              <div key={a.name} className="flex items-start gap-3 text-xs font-mono p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <span className={`w-3 h-3 rounded-full ${a.color} shrink-0 mt-1`} />
                <div className="min-w-0">
                  <div className="text-zinc-200 font-semibold truncate">
                    {a.city} ({a.sharePct}%)
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {formatPrice(a.baseUSD, currentCurrency)} • {a.yieldPct}% Rent Yield • {a.capRatePct}% Cap
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                    Benchmark - {a.sourceName}, {a.sourceDate}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
