import React, { useEffect, useState } from 'react';
import { CurrencyCode, User } from '../types';
import {
  formatPrice,
  formatUsdInputDisplay,
  parseEnglishNumber,
  sanitizeEnglishDecimal,
} from '../utils/formatters';
import { calculateUnderwriting } from '../../lib/underwriting';
import {
  SIMULATOR_OPEN_LIMITS,
  isUserPlanExpiredLocked,
  normalizePlanKey,
} from '../../lib/plans';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  computeBenchmarkFreshness,
  computeSensitivityBuffer,
  findCityBenchmark,
} from '../../lib/marketBenchmarks';
import { 
  Calculator, 
  TrendingUp, 
  Sliders, 
  ShieldAlert, 
  Sparkles, 
  Lock, 
  CheckCircle2, 
  Info,
  DollarSign,
  ArrowRight,
  MapPin,
} from 'lucide-react';

interface YieldSimulatorProps {
  currentCurrency: CurrencyCode;
  user: User | null;
  onAnalyzeSimulation: () => void;
  onOpenPricing?: () => void;
}

const EN_INPUT_STYLE: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  unicodeBidi: 'embed',
  direction: 'ltr',
};

export const YieldSimulator: React.FC<YieldSimulatorProps> = ({
  user,
  onAnalyzeSimulation,
  onOpenPricing,
}) => {
  const simPlanKey = normalizePlanKey(user?.plan || 'free');
  const maxSimRuns = SIMULATOR_OPEN_LIMITS[simPlanKey];
  const isExpiredLocked = isUserPlanExpiredLocked(user);
  const simStorageKey = `aqari_sim_runs_v1:${(user?.email || user?.id || 'guest').toLowerCase()}`;

  const [runsUsed, setRunsUsed] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const raw = window.localStorage.getItem(simStorageKey);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(simStorageKey);
      const parsed = raw ? parseInt(raw, 10) : 0;
      setRunsUsed(Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
    } catch {
      setRunsUsed(0);
    }
  }, [simStorageKey]);

  const isSimulatorLimitReached = runsUsed >= maxSimRuns;

  // Base USD values (editable English numeric inputs — never trigger live auto-calculation)
  const [selectedCity, setSelectedCity] = useState<string>('Muscat');
  const [basePriceUSD, setBasePriceUSD] = useState<number>(650000);
  const [downPaymentPct, setDownPaymentPct] = useState<number>(30);
  const [downDraft, setDownDraft] = useState<string>('30');
  const [interestRatePct, setInterestRatePct] = useState<number>(5.5);
  const [rateDraft, setRateDraft] = useState<string>('5.5');
  const [loanTermYears] = useState<number>(25);
  const [baseRentMonthlyUSD, setBaseRentMonthlyUSD] = useState<number>(4800);
  const [operatingExpensePct, setOperatingExpensePct] = useState<number>(15);
  const [opexDraft, setOpexDraft] = useState<string>('15');
  const [vacancyPct] = useState<number>(0);

  const [computedSnapshot, setComputedSnapshot] = useState<{
    basePriceUSD: number;
    downPaymentPct: number;
    interestRatePct: number;
    baseRentMonthlyUSD: number;
    operatingExpensePct: number;
  } | null>(null);

  const cityBenchmark = findCityBenchmark(selectedCity) || BENCHMARKS[0];
  const cityFreshness = computeBenchmarkFreshness(cityBenchmark.lastUpdated || BENCHMARK_SOURCE_DATE);
  const activeSnap = computedSnapshot || {
    basePriceUSD,
    downPaymentPct,
    interestRatePct,
    baseRentMonthlyUSD,
    operatingExpensePct,
  };
  const sensitivityBuffer = computeSensitivityBuffer({
    priceUSD: activeSnap.basePriceUSD,
    rentUSD: activeSnap.baseRentMonthlyUSD,
    downPaymentPct: activeSnap.downPaymentPct,
    interestRatePct: activeSnap.interestRatePct,
    operatingExpensePct: activeSnap.operatingExpensePct,
    vacancyRatePct: vacancyPct,
    loanTermYears,
  });

  const downPaymentUSD = basePriceUSD * (downPaymentPct / 100);
  const loanAmountUSD = Math.max(0, (computedSnapshot?.basePriceUSD ?? basePriceUSD) * (1 - (computedSnapshot?.downPaymentPct ?? downPaymentPct) / 100));

  const calc = (snap: NonNullable<typeof computedSnapshot>) => {
    const res = calculateUnderwriting({
      priceUSD: snap.basePriceUSD,
      rentUSD: snap.baseRentMonthlyUSD,
      downPaymentPct: snap.downPaymentPct,
      interestRatePct: snap.interestRatePct,
      operatingExpensePct: snap.operatingExpensePct,
      loanTermYears,
      amortizationYears: loanTermYears,
      vacancyRatePct: vacancyPct,
    });
    const rateShockRes = calculateUnderwriting({
      priceUSD: snap.basePriceUSD,
      rentUSD: snap.baseRentMonthlyUSD,
      downPaymentPct: snap.downPaymentPct,
      interestRatePct: snap.interestRatePct + 2.0,
      operatingExpensePct: snap.operatingExpensePct,
      loanTermYears,
      amortizationYears: loanTermYears,
      vacancyRatePct: vacancyPct,
    });
    const vacShockRes = calculateUnderwriting({
      priceUSD: snap.basePriceUSD,
      rentUSD: snap.baseRentMonthlyUSD,
      downPaymentPct: snap.downPaymentPct,
      interestRatePct: snap.interestRatePct,
      operatingExpensePct: snap.operatingExpensePct,
      loanTermYears,
      amortizationYears: loanTermYears,
      vacancyRatePct: 15,
    });
    const sensitivityScenarios = [-10, 0, 10].map((deltaPct) => {
      const adjustedRentUSD = snap.baseRentMonthlyUSD * (1 + deltaPct / 100);
      const scRes = calculateUnderwriting({
        priceUSD: snap.basePriceUSD,
        rentUSD: adjustedRentUSD,
        downPaymentPct: snap.downPaymentPct,
        interestRatePct: snap.interestRatePct,
        operatingExpensePct: snap.operatingExpensePct,
        loanTermYears,
        amortizationYears: loanTermYears,
        vacancyRatePct: vacancyPct,
      });
      return {
        deltaPct,
        rentUSD: adjustedRentUSD,
        capRate: scRes.capRate !== null ? scRes.capRate.toFixed(2) : null,
        cashflowUSD: scRes.annualCashflowUSD,
        coc: scRes.cashOnCash !== null ? scRes.cashOnCash.toFixed(2) : null,
      };
    });
    return {
      annGross: res.annualGrossRentUSD,
      annOpex: res.annualOPEXUSD,
      noi: res.netOperatingIncomeUSD,
      noiReason: res.noiReason,
      cap: res.capRate !== null ? res.capRate.toFixed(2) : null,
      capReason: res.capRateReason,
      annDebt: res.annualDebtServiceUSD,
      annCf: res.annualCashflowUSD,
      cfReason: res.monthlyCashflowReason,
      coc: res.cashOnCash !== null ? res.cashOnCash.toFixed(2) : null,
      cocReason: res.cashOnCashReason,
      dscrVal: res.dscr,
      dscrReason: res.dscrReason,
      irrVal: res.irr5Yr !== null ? res.irr5Yr.toFixed(1) : null,
      irrError: res.irrError,
      warnings: res.warnings,
      rateShockCoC: rateShockRes.cashOnCash !== null ? rateShockRes.cashOnCash.toFixed(2) : null,
      rateShockReason: rateShockRes.cashOnCashReason,
      vacSurgeCap: vacShockRes.capRate !== null ? vacShockRes.capRate.toFixed(2) : null,
      vacSurgeReason: vacShockRes.capRateReason,
      sensitivityScenarios,
    };
  };

  const sim = computedSnapshot ? calc(computedSnapshot) : null;

  const handleRunStressTest = () => {
    if (isExpiredLocked || isSimulatorLimitReached) {
      return;
    }
    if (basePriceUSD <= 0 || baseRentMonthlyUSD <= 0 || downPaymentPct <= 0 || interestRatePct <= 0 || operatingExpensePct < 0) {
      return;
    }
    const nextRuns = runsUsed + 1;
    setRunsUsed(nextRuns);
    try {
      window.localStorage.setItem(simStorageKey, String(nextRuns));
    } catch {
      // Ignore storage write errors
    }
    onAnalyzeSimulation();
    setComputedSnapshot({
      basePriceUSD,
      downPaymentPct,
      interestRatePct,
      baseRentMonthlyUSD,
      operatingExpensePct,
    });
  };

  const isRunDisabled = isExpiredLocked || isSimulatorLimitReached;

  return (
    <section id="yield-simulator" className="py-16 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
      
      {/* Header */}
      <div className="mb-10 text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-3">
          <Calculator className="w-3.5 h-3.5" />
          <span>INSTITUTIONAL UNDERWRITING ENGINE</span>
        </div>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Institutional Yield &amp; Sensitivity Engine
        </h2>
        <p className="text-zinc-400 text-sm mt-2">
          Enter exact acquisition parameters and run the underwriting model on demand.
        </p>
      </div>

      {/* Simulator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: Typed Parameter Controls (No Sliders / No Free Auto-Calc) */}
        <div className="lg:col-span-7 glass-panel p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-base font-semibold text-white">Acquisition Parameters</h3>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border ${
                isSimulatorLimitReached
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-white/[0.04] border-white/10 text-zinc-300'
              }`}>
                Simulator Runs: <strong className="text-white">{runsUsed} / {maxSimRuns}</strong> ({simPlanKey.toUpperCase()})
              </span>
              <span className="text-xs font-mono text-zinc-400">
                Currency: <strong className="text-white">USD ($)</strong>
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
              <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <label htmlFor="sim-city-select" className="uppercase tracking-wider font-semibold">
                Benchmark Market (10 Verified Cities)
              </label>
            </div>
            <select
              id="sim-city-select"
              value={cityBenchmark.city}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="px-3 py-2 rounded-xl bg-black/60 border border-[#D4AF37]/35 text-white text-xs font-mono outline-none focus:border-[#D4AF37]"
            >
              {BENCHMARKS.map((b) => (
                <option key={b.city} value={b.city} className="bg-zinc-950 text-white">
                  {b.flag} {b.city} ({b.country}) — Avg Cap {b.avgCapRate.toFixed(1)}%
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sim-price" className="text-xs font-mono text-zinc-300 block">
                Acquisition Valuation ($)
              </label>
              <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                <span className="text-xs font-mono text-zinc-400 mr-2">$</span>
                <input
                  id="sim-price"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  style={EN_INPUT_STYLE}
                  value={formatUsdInputDisplay(basePriceUSD)}
                  onChange={(e) => {
                    const num = Math.max(0, Math.round(parseEnglishNumber(e.target.value, 0)));
                    setBasePriceUSD(num);
                    setComputedSnapshot(null);
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const text = e.clipboardData?.getData('text') || '';
                    const num = Math.max(0, Math.round(parseEnglishNumber(text, 0)));
                    setBasePriceUSD(num);
                    setComputedSnapshot(null);
                  }}
                  className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none"
                />
              </div>
              <div className="text-[10px] font-mono text-zinc-500">
                USD Valuation: {formatPrice(basePriceUSD, 'USD')}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sim-rent" className="text-xs font-mono text-zinc-300 block">
                Gross Monthly Rent ($/mo)
              </label>
              <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-emerald-400 px-3">
                <span className="text-xs font-mono text-emerald-400 mr-2">$</span>
                <input
                  id="sim-rent"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  style={EN_INPUT_STYLE}
                  value={formatUsdInputDisplay(baseRentMonthlyUSD)}
                  onChange={(e) => {
                    const num = Math.max(0, Math.round(parseEnglishNumber(e.target.value, 0)));
                    setBaseRentMonthlyUSD(num);
                    setComputedSnapshot(null);
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const text = e.clipboardData?.getData('text') || '';
                    const num = Math.max(0, Math.round(parseEnglishNumber(text, 0)));
                    setBaseRentMonthlyUSD(num);
                    setComputedSnapshot(null);
                  }}
                  className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none"
                />
                <span className="text-xs font-mono text-zinc-400 ml-2">/mo</span>
              </div>
              <div className="text-[10px] font-mono text-zinc-500">
                Monthly Rent: {formatPrice(baseRentMonthlyUSD, 'USD')} / mo
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <label htmlFor="sim-down" className="text-xs font-mono text-zinc-300 block">
                Equity Down (%)
              </label>
              <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-2.5">
                <input
                  id="sim-down"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  style={EN_INPUT_STYLE}
                  value={downDraft}
                  onChange={(e) => {
                    const clean = sanitizeEnglishDecimal(e.target.value, true);
                    setDownDraft(clean);
                    setDownPaymentPct(Math.max(0, Math.min(100, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  onBlur={() => setDownDraft(String(downPaymentPct))}
                  onPaste={(e) => {
                    e.preventDefault();
                    const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                    setDownDraft(clean);
                    setDownPaymentPct(Math.max(0, Math.min(100, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                />
                <span className="text-xs font-mono text-zinc-400">%</span>
              </div>
              <div className="text-[10px] text-[#D4AF37] font-mono">
                {formatPrice(downPaymentUSD, 'USD', { compact: true })}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <label htmlFor="sim-rate" className="text-xs font-mono text-zinc-300 block">
                Mortgage Rate (%)
              </label>
              <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-2.5">
                <input
                  id="sim-rate"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  style={EN_INPUT_STYLE}
                  value={rateDraft}
                  onChange={(e) => {
                    const clean = sanitizeEnglishDecimal(e.target.value, true);
                    setRateDraft(clean);
                    setInterestRatePct(Math.max(0, Math.min(30, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  onBlur={() => setRateDraft(String(interestRatePct))}
                  onPaste={(e) => {
                    e.preventDefault();
                    const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                    setRateDraft(clean);
                    setInterestRatePct(Math.max(0, Math.min(30, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                />
                <span className="text-xs font-mono text-zinc-400">%</span>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono">
                {loanTermYears}yr Fixed • {formatPrice(loanAmountUSD, 'USD', { compact: true })} debt
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <label htmlFor="sim-opex" className="text-xs font-mono text-zinc-300 block">
                OPEX &amp; HOA (%)
              </label>
              <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-cyan-400 px-2.5">
                <input
                  id="sim-opex"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  style={EN_INPUT_STYLE}
                  value={opexDraft}
                  onChange={(e) => {
                    const clean = sanitizeEnglishDecimal(e.target.value, true);
                    setOpexDraft(clean);
                    setOperatingExpensePct(Math.max(0, Math.min(99, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  onBlur={() => setOpexDraft(String(operatingExpensePct))}
                  onPaste={(e) => {
                    e.preventDefault();
                    const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                    setOpexDraft(clean);
                    setOperatingExpensePct(Math.max(0, Math.min(99, parseEnglishNumber(clean, 0))));
                    setComputedSnapshot(null);
                  }}
                  className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                />
                <span className="text-xs font-mono text-zinc-400">%</span>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono">
                Maint., Service Charges, Insurance
              </div>
            </div>
          </div>

          {/* Institutional Stress Test Trigger */}
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handleRunStressTest}
              disabled={isRunDisabled}
              className={`w-full py-3.5 px-4 rounded-xl text-xs font-bold font-mono tracking-wider transition-all duration-300 flex items-center justify-center gap-2 shadow-lg ${
                isRunDisabled
                  ? 'bg-zinc-800 text-zinc-400 border border-zinc-700 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#D4AF37] via-[#B8860B] to-[#996515] hover:brightness-110 text-black font-extrabold shadow-[0_0_25px_rgba(212,175,55,0.25)] cursor-pointer'
              }`}
            >
              {isExpiredLocked ? (
                <>
                  <Lock className="w-4 h-4 text-rose-400" />
                  <span>Plan expired - Renew to continue</span>
                </>
              ) : isSimulatorLimitReached ? (
                <>
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Simulator limit reached for your plan - Upgrade or buy Extra Pieces</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-black" />
                  <span>RUN ANALYSIS</span>
                </>
              )}
            </button>

            {isRunDisabled && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs font-mono">
                <span className="text-amber-200">
                  {isExpiredLocked
                    ? 'Plan expired - Renew to continue'
                    : 'Simulator limit reached for your plan - Upgrade or buy Extra Pieces'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenPricing) {
                      onOpenPricing();
                    } else {
                      document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <span>{isExpiredLocked ? 'Upgrade / Renew' : 'Upgrade or Buy Extra Pieces'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <p className="text-[11px] text-center text-zinc-500 font-mono mt-1">
              Enter inputs and click RUN ANALYSIS to calculate yield, cashflow &amp; +200bps stress metrics.
            </p>
          </div>

        </div>

        {/* Right Column: Bloomberg Results Terminal */}
        <div className="lg:col-span-5 glass-panel p-6 sm:p-8 space-y-6 border border-[#D4AF37]/30 shadow-[0_0_40px_rgba(212,175,55,0.08)]">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${sim ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
              <h3 className="text-base font-semibold text-white">Underwriting Metrics</h3>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase ${
              sim
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
            }`}>
              {sim ? 'CALCULATED' : 'AWAITING RUN'}
            </span>
          </div>

          {!sim && (
            <div className="p-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] text-center space-y-1.5">
              <div className="text-xs font-mono font-bold text-white">
                Enter inputs and click RUN ANALYSIS
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                Metrics remain paused until you run the model.
              </div>
            </div>
          )}

          {/* Primary Yield Showcase */}
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
              <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                Unlevered Cap Rate
              </div>
              <div className="text-3xl font-black font-mono text-[#D4AF37] mt-1">
                {!sim ? '--' : sim.cap !== null ? `${sim.cap}%` : `Not available: ${sim.capReason || 'Unavailable'}`}
              </div>
              <div className="text-[10px] text-zinc-500 font-mono mt-1">
                NOI / Purchase Price
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
              <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                Cash-on-Cash Return
              </div>
              <div className={`text-3xl font-black font-mono mt-1 ${
                !sim || sim.coc === null ? 'text-zinc-500' : parseFloat(sim.coc) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}>
                {!sim ? '--' : sim.coc !== null ? `${sim.coc}%` : `Not available: ${sim.cocReason || 'Unavailable'}`}
              </div>
              <div className="text-[10px] text-zinc-500 font-mono mt-1">
                Net Cash / Equity Invested
              </div>
            </div>
          </div>

          {/* Detailed Waterfall Table */}
          <div className="space-y-2.5 text-xs font-mono">
            <div className="flex justify-between py-1.5 border-b border-white/[0.05]">
              <span className="text-zinc-400">Gross Annual Revenue:</span>
              <span className="text-white font-semibold">{!sim ? '--' : sim.annGross !== null ? formatPrice(sim.annGross, 'USD') : 'Not available'}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/[0.05]">
              <span className="text-zinc-400">Operating Expenses &amp; Vacancy:</span>
              <span className="text-rose-400 font-semibold">{!sim ? '--' : sim.annOpex !== null ? `-${formatPrice(sim.annOpex, 'USD')}` : 'Not available'}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/[0.05]">
              <span className="text-zinc-300 font-bold">Net Operating Income (NOI):</span>
              <span className="text-[#D4AF37] font-bold">{!sim ? '--' : sim.noi !== null ? formatPrice(sim.noi, 'USD') : `Not available: ${sim.noiReason || 'Unavailable'}`}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/[0.05]">
              <span className="text-zinc-400">Annual Debt Service (P&amp;I):</span>
              <span className="text-rose-400 font-semibold">{!sim ? '--' : sim.annDebt !== null ? `-${formatPrice(sim.annDebt, 'USD')}` : 'Not available'}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/[0.05]">
              <span className="text-zinc-300 font-bold">Net Annual Cashflow:</span>
              <span className={`font-bold ${!sim || sim.annCf === null ? 'text-zinc-500' : sim.annCf >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {!sim ? '--' : sim.annCf !== null ? formatPrice(sim.annCf, 'USD') : `Not available: ${sim.cfReason || 'Unavailable'}`}
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-zinc-400">Debt Service Coverage (DSCR):</span>
              <span className="text-cyan-400 font-bold">
                {!sim ? '--' : sim.dscrVal !== null ? `${sim.dscrVal}x` : `Not available: ${sim.dscrReason || 'No debt'}`}
              </span>
            </div>
          </div>

          {/* 5-Year Horizon Projection */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-white/[0.03] to-white/[0.01] border border-white/[0.08]">
            <div className="flex items-center justify-between text-xs font-mono mb-2">
              <span className="text-zinc-300 font-semibold">5-Year Equity IRR Projection</span>
              <span className={`font-bold ${!sim ? 'text-zinc-500' : sim.irrVal !== null ? 'text-emerald-400' : 'text-amber-300'}`}>
                {!sim ? '--' : sim.irrVal !== null ? `${sim.irrVal}% p.a.` : 'N/A'}
              </span>
            </div>
            <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#D4AF37] to-emerald-400 h-full rounded-full transition-all duration-500"
                style={{ width: `${sim && sim.irrVal !== null ? Math.min(100, Math.max(5, parseFloat(sim.irrVal) * 4)) : 0}%` }}
              />
            </div>
            {sim && sim.irrVal === null && sim.irrError && (
              <div className="text-[10px] text-amber-300 font-mono mt-2">
                {sim.irrError}
              </div>
            )}
            <div className="text-[10px] text-zinc-500 font-mono mt-2 flex items-center justify-between">
              <span>5-Year DCF Model (3% Appreciation)</span>
              <span>Selling Costs: 3%</span>
            </div>
          </div>

          {/* Rental Sensitivity Matrix: -10%, Base, +10% */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-200 font-bold uppercase tracking-wider">Rental Sensitivity Table</span>
              <span className="text-[#D4AF37] text-[10px] font-semibold">On-Demand Run</span>
            </div>
            {sim ? (
              <>
                <div className="md:hidden space-y-2">
                  {sim.sensitivityScenarios.map((sc) => (
                    <div
                      key={sc.deltaPct}
                      className={`p-3 rounded-xl border text-xs font-mono space-y-1.5 ${
                        sc.deltaPct === 0
                          ? 'bg-[#D4AF37]/10 border-[#D4AF37]/40 text-white font-bold'
                          : 'bg-black/40 border-white/10 text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>
                          {sc.deltaPct > 0 ? `+${sc.deltaPct}% Bull` : sc.deltaPct < 0 ? `${sc.deltaPct}% Bear` : 'Base (0%)'}
                        </span>
                        <span className="text-white">{formatPrice(sc.rentUSD, 'USD')}/mo</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#D4AF37]">
                          Cap: {sc.capRate !== null ? `${sc.capRate}%` : 'Not available'}
                        </span>
                        <span className="text-emerald-400">
                          CoC: {sc.coc !== null ? `${sc.coc}%` : 'Not available'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-zinc-500 text-[10px] uppercase">
                        <th className="py-1.5 font-normal">Variance</th>
                        <th className="py-1.5 font-normal">Monthly Rent</th>
                        <th className="py-1.5 font-normal">Cap Rate</th>
                        <th className="py-1.5 font-normal">Cash-on-Cash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.03]">
                      {sim.sensitivityScenarios.map((sc) => (
                        <tr key={sc.deltaPct} className={sc.deltaPct === 0 ? 'bg-[#D4AF37]/10 font-bold text-white' : 'text-zinc-300'}>
                          <td className="py-1.5">
                            {sc.deltaPct > 0 ? `+${sc.deltaPct}% Bull` : sc.deltaPct < 0 ? `${sc.deltaPct}% Bear` : 'Base (0%)'}
                          </td>
                          <td className="py-1.5">{formatPrice(sc.rentUSD, 'USD')}</td>
                          <td className="py-1.5 text-[#D4AF37] font-semibold">{sc.capRate !== null ? `${sc.capRate}%` : 'Not available'}</td>
                          <td className="py-1.5 text-emerald-400 font-semibold">{sc.coc !== null ? `${sc.coc}%` : 'Not available'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="text-[11px] font-mono text-zinc-500 py-2">
                Click RUN ANALYSIS to populate -10% / 0% / +10% sensitivity scenarios.
              </div>
            )}
          </div>

          {sim && (
            <div className="p-4 rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 space-y-2 animate-in fade-in duration-300">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#D4AF37]">
                <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
                <span>STRESS TEST SNAPSHOT</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono pt-1">
                <div className="p-2 rounded bg-black/50 border border-white/5">
                  <span className="text-zinc-400 block">+200bps Rate Shock:</span>
                  <span className="text-white font-bold">
                    {sim.rateShockCoC !== null ? `${sim.rateShockCoC}% CoC` : `Not available: ${sim.rateShockReason || 'Unavailable'}`}
                  </span>
                </div>
                <div className="p-2 rounded bg-black/50 border border-white/5">
                  <span className="text-zinc-400 block">15% Vacancy Surge:</span>
                  <span className="text-white font-bold">
                    {sim.vacSurgeCap !== null ? `${sim.vacSurgeCap}% Cap` : `Not available: ${sim.vacSurgeReason || 'Unavailable'}`}
                  </span>
                </div>
              </div>
              {sim.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-[10px] font-mono text-amber-200 space-y-1">
                  {sim.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Sensitivity Buffer (+/- 10% Price, +/- 1% Yield, +/- 0.5% Cap) */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5 text-xs font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-200 font-bold uppercase tracking-wider">
                Sensitivity Buffer (+/- 10% Price)
              </span>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                  sensitivityBuffer.isMarginal
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                }`}
              >
                {sensitivityBuffer.verdictLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                <div className="text-[10px] text-zinc-400">Price Range (+/-10%)</div>
                <div className="text-white font-bold mt-0.5 tabular-nums">
                  {formatPrice(sensitivityBuffer.priceRange.minus10USD, 'USD', { compact: true })} -{' '}
                  {formatPrice(sensitivityBuffer.priceRange.plus10USD, 'USD', { compact: true })}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                <div className="text-[10px] text-zinc-400">Yield Range (+/-1%)</div>
                <div className="text-[#D4AF37] font-bold mt-0.5 tabular-nums">
                  {sensitivityBuffer.yieldRange.minus1Pct !== null
                    ? `${sensitivityBuffer.yieldRange.minus1Pct.toFixed(2)}% - ${sensitivityBuffer.yieldRange.plus1Pct?.toFixed(2)}%`
                    : '--'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                <div className="text-[10px] text-zinc-400">Cap Rate (+/-0.5%)</div>
                <div className="text-emerald-400 font-bold mt-0.5 tabular-nums">
                  {sensitivityBuffer.capRateRange.minus05Pct !== null
                    ? `${sensitivityBuffer.capRateRange.minus05Pct.toFixed(2)}% - ${sensitivityBuffer.capRateRange.plus05Pct?.toFixed(2)}%`
                    : '--'}
                </div>
              </div>
            </div>
          </div>

          {/* Verified Benchmark Attribution & Freshness Badge */}
          <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08] space-y-2 text-[11px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-300">
                Benchmark: {cityBenchmark.city} - Source: {cityBenchmark.sourceName}, Updated:{' '}
                {cityBenchmark.lastUpdated}, Confidence: {cityBenchmark.confidence}
              </span>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                  cityFreshness.color === 'green'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : cityFreshness.color === 'amber'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                }`}
              >
                {cityFreshness.badgeLabel}
              </span>
            </div>
            <div className="text-[10px] text-zinc-400">
              {cityBenchmark.city} avg Cap Rate: {cityBenchmark.avgCapRate.toFixed(1)}% &bull; Avg Gross Yield:{' '}
              {cityBenchmark.grossYield.toFixed(1)}% &bull; Transfer Tax: {cityBenchmark.transferTax}%
            </div>
          </div>
        </div>

      </div>

    </section>
  );
};
