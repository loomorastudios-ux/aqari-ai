import React, { useEffect, useMemo, useState } from 'react';
import { CurrencyCode, User } from '../types';
import {
  formatPrice,
  parseEnglishNumber,
  sanitizeEnglishDecimal,
} from '../utils/formatters';
import { isUserPlanExpiredLocked } from '../../lib/plans';
import type { RealPropertyIrrResult } from '../../lib/underwriting';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  computeBenchmarkFreshness,
  findCityBenchmark,
  getCityBenchmarkIrrDefaults,
  type SensitivityBufferResult,
} from '../../lib/marketBenchmarks';
import type { LiveMarketResponse } from '../../lib/marketData';
import {
  Calculator,
  Sliders,
  ShieldAlert,
  Sparkles,
  Lock,
  ArrowRight,
  MapPin,
  ExternalLink,
  RotateCcw,
  CalendarClock,
  TrendingUp,
  Loader2,
} from 'lucide-react';

interface YieldSimulatorProps {
  currentCurrency: CurrencyCode;
  user: User | null;
  onAnalyzeSimulation: () => void;
  onRequireAuth?: () => void;
  onOpenPricing?: () => void;
  lang?: 'en' | 'ar';
  marketLive?: LiveMarketResponse | null;
}

interface SimulatorScenario {
  deltaPct: number;
  rentUSD: number;
  capRate: string | null;
  cashflowUSD: number | null;
  coc: string | null;
}

interface SimulatorUwSnapshot {
  annGross: number | null;
  annOpex: number | null;
  noi: number | null;
  noiReason: string | null;
  cap: string | null;
  capReason: string | null;
  annDebt: number | null;
  annCf: number | null;
  cfReason: string | null;
  coc: string | null;
  cocReason: string | null;
  dscrVal: number | null;
  dscrReason: string | null;
  warnings: string[];
  rateShockCoC: string | null;
  rateShockReason: string | null;
  vacSurgeCap: string | null;
  vacSurgeReason: string | null;
  sensitivityScenarios: SimulatorScenario[];
}

interface SimulatorSnapshotInputs {
  city: string;
  purchasePriceUSD: number;
  annualRentUSD: number;
  holdingPeriodYears: number;
  serviceChargeAnnualUSD: number;
  maintenanceAnnualUSD: number;
  vacancyPct: number;
  annualPropertyTaxUSD: number;
  transferTaxPct: number;
  capitalGainsTaxPct: number;
  closingCostsPct: number;
  sellingCostsPct: number;
  annualRentGrowthPct: number;
  annualAppreciationPct: number;
  exitPriceOverrideUSD: number | null;
  activeExitPriceUSD: number;
  downPaymentPct: number;
  interestRatePct: number;
  operatingExpensePct: number;
  sourceName: string;
  sourceUrl: string;
  lastUpdated: string;
}

interface SimulatorSnapshot {
  computedAt: string;
  inputs: SimulatorSnapshotInputs;
  realIrrResult: RealPropertyIrrResult;
  sim: SimulatorUwSnapshot;
  sensitivityBuffer: SensitivityBufferResult | null;
}

const EN_INPUT_STYLE: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  unicodeBidi: 'embed',
  direction: 'ltr',
};

const HOLDING_PERIOD_OPTIONS = [1, 3, 5, 10] as const;
const MAX_HOMEPAGE_FREE_RUNS = 1;

const getNumberToneClass = (
  value: number | null | undefined,
  positiveClass = 'text-emerald-400',
  nullClass = 'text-rose-400'
): string => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return nullClass;
  if (value < 0) return 'text-rose-400';
  if (value > 0) return positiveClass;
  return 'text-zinc-200';
};

const getStringNumberToneClass = (
  value: string | null | undefined,
  positiveClass = 'text-emerald-400',
  nullClass = 'text-zinc-400'
): string => {
  if (value === null || value === undefined || value === '') return nullClass;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return nullClass;
  if (parsed < 0) return 'text-rose-400';
  if (parsed > 0) return positiveClass;
  return 'text-zinc-200';
};

export const YieldSimulator: React.FC<YieldSimulatorProps> = ({
  user,
  onAnalyzeSimulation,
  onRequireAuth,
  onOpenPricing,
  lang = 'en',
  marketLive = null,
}) => {
  const isAr = lang === 'ar';
  const isExpiredLocked = isUserPlanExpiredLocked(user);
  const userKey = (user?.id || user?.email || '').trim().toLowerCase();

  // Server-enforced 1 free run gate state (Redis keyed by uid + email)
  const [simLocked, setSimLocked] = useState<boolean>(false);
  const [simUsedAt, setSimUsedAt] = useState<string | null>(null);
  const [frozenSnapshot, setFrozenSnapshot] = useState<SimulatorSnapshot | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const [validationAlert, setValidationAlert] = useState<string | null>(null);

  // Hydrate server-side gate status on mount & whenever user changes
  useEffect(() => {
    let cancelled = false;
    setStatusError(null);
    setLockNotice(null);

    if (!userKey) {
      setSimLocked(false);
      setSimUsedAt(null);
      setFrozenSnapshot(null);
      setIsLoadingStatus(false);
      return;
    }

    setIsLoadingStatus(true);
    fetch(`/api/app?action=homepage-sim-status&t=${Date.now()}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setStatusError(
            data?.error ||
              (isAr
                ? 'تعذر التحقق من حالة المحاكي على الخادم.'
                : 'Could not verify simulator run status on server.')
          );
          return;
        }
        if (data?.authenticated && data?.used) {
          setSimLocked(true);
          setSimUsedAt(typeof data.usedAt === 'string' ? data.usedAt : null);
          setFrozenSnapshot(
            data.snapshot && typeof data.snapshot === 'object'
              ? (data.snapshot as SimulatorSnapshot)
              : null
          );
        } else {
          setSimLocked(false);
          setSimUsedAt(null);
          setFrozenSnapshot(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatusError(
            isAr
              ? 'تعذر الاتصال بالخادم للتحقق من حالة المحاكي.'
              : 'Network error while verifying simulator run status.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userKey, isAr]);

  const runsUsed = simLocked ? MAX_HOMEPAGE_FREE_RUNS : 0;

  // City Benchmark selection (drives verified defaults for Taxes, Rent Growth / Inflation & Appreciation)
  const [selectedCity, setSelectedCity] = useState<string>('Muscat');
  const cityBenchmark = findCityBenchmark(selectedCity) || BENCHMARKS[0];
  const liveInflationEntry =
    marketLive?.macro?.inflation_by_country?.[cityBenchmark.countryIso3] ?? null;
  const cityDefaults = useMemo(
    () => getCityBenchmarkIrrDefaults(cityBenchmark, liveInflationEntry),
    [cityBenchmark, liveInflationEntry]
  );
  const cityFreshness = computeBenchmarkFreshness(
    cityBenchmark.lastUpdated || BENCHMARK_SOURCE_DATE
  );

  // Draft user inputs — editing these NEVER recalculates or mutates frozenSnapshot!
  const [priceDraft, setPriceDraft] = useState<string>('');
  const [annualRentDraft, setAnnualRentDraft] = useState<string>('');
  const [areaSqmDraft, setAreaSqmDraft] = useState<string>('100');
  const [rentSourceNote, setRentSourceNote] = useState<string | null>(null);

  // Holding Period (1, 3, 5, 10 years — default 5)
  const [holdingYears, setHoldingYears] = useState<number>(5);

  // Costs & Taxes (derived from city benchmarks + Vacancy default 5%)
  const [serviceChargeDraft, setServiceChargeDraft] = useState<string>('0');
  const [maintenanceDraft, setMaintenanceDraft] = useState<string>('0');
  const [vacancyDraft, setVacancyDraft] = useState<string>('5');
  const [annualTaxDraft, setAnnualTaxDraft] = useState<string>('0');
  const [transferTaxDraft, setTransferTaxDraft] = useState<string>(
    String(cityDefaults.transferTaxPct)
  );
  const [cgtDraft, setCgtDraft] = useState<string>(
    String(cityDefaults.capitalGainsTaxPct)
  );
  const [closingCostsDraft, setClosingCostsDraft] = useState<string>('2');
  const [sellingCostsDraft, setSellingCostsDraft] = useState<string>('3');

  // Growth & Exit Price drafts
  const [rentGrowthDraft, setRentGrowthDraft] = useState<string>(
    String(cityDefaults.rentGrowthPct)
  );
  const [appreciationDraft, setAppreciationDraft] = useState<string>(
    String(cityDefaults.annualAppreciationPct)
  );
  const [exitPriceOverrideDraft, setExitPriceOverrideDraft] = useState<string>('');

  // Optional financing draft parameters for DSCR / Rate Shock underwriting view
  const [downPaymentPct, setDownPaymentPct] = useState<number>(30);
  const [downDraft, setDownDraft] = useState<string>('30');
  const [interestRatePct, setInterestRatePct] = useState<number>(5.5);
  const [rateDraft, setRateDraft] = useState<string>('5.5');
  const [operatingExpensePct, setOperatingExpensePct] = useState<number>(15);
  const [opexDraft, setOpexDraft] = useState<string>('15');

  const handleCityChange = (nextCity: string) => {
    setSelectedCity(nextCity);
    const nextBench = findCityBenchmark(nextCity) || BENCHMARKS[0];
    const nextInfl = marketLive?.macro?.inflation_by_country?.[nextBench.countryIso3] ?? null;
    const nextDefs = getCityBenchmarkIrrDefaults(nextBench, nextInfl);
    setTransferTaxDraft(String(nextDefs.transferTaxPct));
    setCgtDraft(String(nextDefs.capitalGainsTaxPct));
    setRentGrowthDraft(String(nextDefs.rentGrowthPct));
    setAppreciationDraft(String(nextDefs.annualAppreciationPct));
    setExitPriceOverrideDraft('');
  };

  // Parsed draft numeric values (used ONLY for input helper labels & POST payload on Run Analysis)
  const purchasePriceUSD =
    priceDraft.trim() !== '' ? Math.max(0, parseEnglishNumber(priceDraft, 0)) : 0;
  const annualRentUSD =
    annualRentDraft.trim() !== '' ? Math.max(0, parseEnglishNumber(annualRentDraft, 0)) : 0;
  const baseRentMonthlyUSD = annualRentUSD > 0 ? annualRentUSD / 12 : 0;
  const areaSqm = Math.max(0, parseEnglishNumber(areaSqmDraft, 0));

  const serviceChargeAnnualUSD = Math.max(0, parseEnglishNumber(serviceChargeDraft, 0));
  const maintenanceAnnualUSD = Math.max(0, parseEnglishNumber(maintenanceDraft, 0));
  const vacancyPct = Math.max(0, Math.min(95, parseEnglishNumber(vacancyDraft, 5)));
  const annualPropertyTaxUSD = Math.max(0, parseEnglishNumber(annualTaxDraft, 0));
  const transferTaxPct = Math.max(
    0,
    Math.min(100, parseEnglishNumber(transferTaxDraft, cityDefaults.transferTaxPct))
  );
  const capitalGainsTaxPct = Math.max(
    0,
    Math.min(60, parseEnglishNumber(cgtDraft, cityDefaults.capitalGainsTaxPct))
  );
  const closingCostsPct = Math.max(0, Math.min(25, parseEnglishNumber(closingCostsDraft, 2)));
  const sellingCostsPct = Math.max(0, Math.min(25, parseEnglishNumber(sellingCostsDraft, 3)));
  const annualRentGrowthPct = Math.max(
    -20,
    Math.min(30, parseEnglishNumber(rentGrowthDraft, cityDefaults.rentGrowthPct))
  );
  const annualAppreciationPct = Math.max(
    -50,
    Math.min(30, parseEnglishNumber(appreciationDraft, cityDefaults.annualAppreciationPct))
  );
  const exitPriceOverrideUSD =
    exitPriceOverrideDraft.trim() !== ''
      ? Math.max(0, parseEnglishNumber(exitPriceOverrideDraft, 0))
      : null;

  const hasValidPriceAndRent = purchasePriceUSD > 0 && annualRentUSD > 0;
  const formulaExitPriceUSD =
    purchasePriceUSD > 0
      ? Math.round(purchasePriceUSD * Math.pow(1 + annualAppreciationPct / 100, holdingYears))
      : 0;
  const downPaymentUSD = purchasePriceUSD * (downPaymentPct / 100);
  const loanAmountUSD = Math.max(0, purchasePriceUSD * (1 - downPaymentPct / 100));

  const handleEstimateRentFromBenchmark = () => {
    const effectiveSqm = areaSqm > 0 ? areaSqm : 100;
    if (areaSqm <= 0) setAreaSqmDraft('100');
    const estimatedAnnualRent = Math.round(
      effectiveSqm * cityBenchmark.pricePerSqmUSD * (cityBenchmark.grossYield / 100)
    );
    setAnnualRentDraft(String(estimatedAnnualRent));
    setRentSourceNote(
      `${cityBenchmark.city} Benchmark: $${cityBenchmark.pricePerSqmUSD.toLocaleString('en-US')}/m² × ${effectiveSqm}m² × ${cityBenchmark.grossYield}% Yield (${cityBenchmark.sourceName}, ${cityDefaults.lastUpdated})`
    );
    setValidationAlert(null);
  };

  const handleRunAnalysis = async () => {
    if (isSubmitting) return;

    if (isExpiredLocked) {
      setLockNotice(
        isAr
          ? 'انتهت صلاحية باقتك — جدّد الاشتراك للمتابعة.'
          : 'Plan expired — renew to continue.'
      );
      return;
    }

    // Second press after consuming the 1 free run: show lock immediately, NEVER recalculate
    if (simLocked) {
      setValidationAlert(null);
      setLockNotice(
        isAr
          ? 'لقد استهلكت التشغيل المجاني الوحيد لهذا الحساب (1 / 1). تابع في صفحة التحليل (كل تحليل يخصم 1 قطعة).'
          : 'Your 1 free homepage simulation has already been used (1 / 1). Continue in Analysis (each run deducts 1 piece).'
      );
      return;
    }

    if (!user) {
      setValidationAlert(
        isAr
          ? 'سجّل الدخول أولاً لتفعيل التشغيل المجاني الوحيد (1 لكل حساب).'
          : 'Please sign in first to use your 1 free homepage simulation.'
      );
      onRequireAuth?.();
      return;
    }

    if (!hasValidPriceAndRent) {
      setValidationAlert(
        isAr
          ? 'أدخل السعر والإيجار لحساب IRR الحقيقي'
          : 'Enter Purchase Price and Annual Rent to calculate Real IRR.'
      );
      return;
    }

    setValidationAlert(null);
    setStatusError(null);
    setLockNotice(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/app?action=homepage-sim-run', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: cityBenchmark.city,
          purchasePriceUSD,
          annualRentUSD,
          holdingPeriodYears: holdingYears,
          serviceChargeAnnualUSD,
          maintenanceAnnualUSD,
          vacancyPct,
          annualPropertyTaxUSD,
          transferTaxPct,
          capitalGainsTaxPct,
          closingCostsPct,
          sellingCostsPct,
          annualRentGrowthPct,
          annualAppreciationPct,
          exitPriceOverrideUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setValidationAlert(
          isAr
            ? 'انتهت الجلسة — سجّل الدخول لتشغيل المحاكي.'
            : 'Session expired — please sign in to run your 1 free simulation.'
        );
        onRequireAuth?.();
        return;
      }

      if (res.status === 403 && data?.code === 'HOMEPAGE_SIM_LOCKED') {
        setSimLocked(true);
        setSimUsedAt(typeof data.usedAt === 'string' ? data.usedAt : null);
        if (data.snapshot && typeof data.snapshot === 'object') {
          setFrozenSnapshot(data.snapshot as SimulatorSnapshot);
        }
        setLockNotice(
          isAr
            ? 'تم استخدام التشغيل المجاني الوحيد لهذا الحساب بالفعل. تابع في صفحة التحليل.'
            : 'Your 1 free homepage simulation has already been used. Continue in Analysis.'
        );
        return;
      }

      if (!res.ok || !data?.ok || !data?.snapshot) {
        setStatusError(
          data?.error ||
            (isAr
              ? 'فشل حفظ وتشغيل المحاكي على الخادم.'
              : 'Server failed to run and lock your homepage simulation.')
        );
        return;
      }

      setFrozenSnapshot(data.snapshot as SimulatorSnapshot);
      setSimLocked(true);
      setSimUsedAt(typeof data.usedAt === 'string' ? data.usedAt : new Date().toISOString());
      setLockNotice(
        isAr
          ? 'تم استهلاك التشغيل المجاني الوحيد (1 / 1). النتائج مقفلة — تابع في صفحة التحليل (كل تحليل يخصم 1 قطعة).'
          : '1 / 1 free run consumed. Detailed results are locked — Continue in Analysis (each run deducts 1 piece).'
      );
    } catch {
      setStatusError(
        isAr
          ? 'تعذر الاتصال بالخادم لتنفيذ الحساب.'
          : 'Network error while running homepage simulation.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // All displayed results come EXCLUSIVELY from the frozen server snapshot — NEVER live inputs
  const realIrrResult = frozenSnapshot?.realIrrResult || null;
  const sim = frozenSnapshot?.sim || null;
  const sensitivityBuffer = frozenSnapshot?.sensitivityBuffer || null;
  const snapInputs = frozenSnapshot?.inputs || null;
  const hasSnapshot = Boolean(frozenSnapshot && realIrrResult && sim && snapInputs);

  const handleContinueToAnalysis = () => {
    onAnalyzeSimulation();
  };

  return (
    <section id="yield-simulator" className="py-16 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
      {/* Header */}
      <div className="mb-10 text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-3">
          <Calculator className="w-3.5 h-3.5" />
          <span>INSTITUTIONAL UNDERWRITING &amp; REAL IRR ENGINE</span>
        </div>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          {isAr
            ? 'محاكي العائد ومعدل العائد الداخلي الحقيقي (Real IRR)'
            : 'Institutional Yield & Real IRR Simulator'}
        </h2>
        <p className="text-zinc-400 text-sm mt-2">
          {isAr
            ? 'تشغيل مجاني واحد (1) لكل حساب محفوظ على الخادم. النتائج لقطة ثابتة ولا تتغير عند تعديل الحقول إلا بالضغط على تحليل في صفحة التحليل.'
            : '1 free server-verified run per account. Results are a frozen snapshot — editing fields does not recalculate automatically.'}
        </p>
      </div>

      {/* Simulator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Draft Inputs & Benchmark Defaults */}
        <div className="lg:col-span-7 glass-panel p-5 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-base font-semibold text-white">
                {isAr ? 'مدخلات الحساب الحقيقي' : 'Real Cash Flow Inputs'}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border ${
                  simLocked
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300'
                }`}
              >
                {isAr ? 'التشغيل المجاني:' : 'Free Homepage Run:'}{' '}
                <strong className="text-white">
                  {runsUsed} / {MAX_HOMEPAGE_FREE_RUNS}
                </strong>
              </span>
              <span className="text-xs font-mono text-zinc-400">
                Currency: <strong className="text-white">USD ($)</strong>
              </span>
            </div>
          </div>

          {/* City Benchmark Selector */}
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
              <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <label htmlFor="sim-city-select" className="uppercase tracking-wider font-semibold">
                City Benchmark (Taxes, Inflation &amp; Growth)
              </label>
            </div>
            <select
              id="sim-city-select"
              value={cityBenchmark.city}
              onChange={(e) => handleCityChange(e.target.value)}
              className="px-3 py-2 rounded-xl bg-black/60 border border-[#D4AF37]/35 text-white text-xs font-mono outline-none focus:border-[#D4AF37]"
            >
              {BENCHMARKS.map((b) => (
                <option key={b.city} value={b.city} className="bg-zinc-950 text-white">
                  {b.flag} {b.city} ({b.country}) — Tax {b.transferTax}% / Yield{' '}
                  {b.grossYield.toFixed(1)}%
                </option>
              ))}
            </select>
          </div>

          {/* Primary Required Inputs: Purchase Price + Annual Rent */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="sim-price"
                className="text-xs font-mono text-zinc-200 font-semibold block"
              >
                {isAr ? 'سعر الشراء ($) *' : 'Purchase Price ($) *'}
              </label>
              <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                <span className="text-xs font-mono text-[#D4AF37] mr-2">$</span>
                <input
                  id="sim-price"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Enter Purchase Price (e.g. 450000)"
                  style={EN_INPUT_STYLE}
                  value={priceDraft}
                  onChange={(e) => {
                    const clean = sanitizeEnglishDecimal(e.target.value, false);
                    setPriceDraft(clean);
                    setValidationAlert(null);
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const clean = sanitizeEnglishDecimal(
                      e.clipboardData?.getData('text') || '',
                      false
                    );
                    setPriceDraft(clean);
                    setValidationAlert(null);
                  }}
                  className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none placeholder:text-zinc-600"
                />
              </div>
              <div className="text-[10px] font-mono text-zinc-500">
                {purchasePriceUSD > 0
                  ? formatPrice(purchasePriceUSD, 'USD')
                  : 'Required — from user input'}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sim-rent"
                  className="text-xs font-mono text-zinc-200 font-semibold block"
                >
                  {isAr ? 'الإيجار السنوي ($/سنة) *' : 'Annual Rent ($/yr) *'}
                </label>
                <button
                  type="button"
                  onClick={handleEstimateRentFromBenchmark}
                  className="text-[10px] font-mono text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Use {cityBenchmark.city} Price/m² × Yield
                </button>
              </div>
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
                  placeholder="Enter Annual Rent (e.g. 36000)"
                  style={EN_INPUT_STYLE}
                  value={annualRentDraft}
                  onChange={(e) => {
                    const clean = sanitizeEnglishDecimal(e.target.value, false);
                    setAnnualRentDraft(clean);
                    setRentSourceNote(null);
                    setValidationAlert(null);
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const clean = sanitizeEnglishDecimal(
                      e.clipboardData?.getData('text') || '',
                      false
                    );
                    setAnnualRentDraft(clean);
                    setRentSourceNote(null);
                    setValidationAlert(null);
                  }}
                  className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none placeholder:text-zinc-600"
                />
                <span className="text-xs font-mono text-zinc-400 ml-2">/yr</span>
              </div>
              <div className="text-[10px] font-mono text-zinc-500">
                {annualRentUSD > 0
                  ? `${formatPrice(annualRentUSD, 'USD')}/yr (${formatPrice(Math.round(baseRentMonthlyUSD), 'USD')}/mo)`
                  : 'Required — user input or city Price/m² × Yield'}
              </div>
              {rentSourceNote && (
                <div className="text-[10px] font-mono text-emerald-400 leading-snug">
                  {rentSourceNote}
                </div>
              )}
            </div>
          </div>

          {/* Benchmark Area Helper + Holding Period */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <label htmlFor="sim-area-sqm" className="text-xs font-mono text-zinc-300 block">
                Area (m²) for Benchmark Rent Estimate
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="sim-area-sqm"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={areaSqmDraft}
                  onChange={(e) => setAreaSqmDraft(sanitizeEnglishDecimal(e.target.value, false))}
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white font-mono text-xs outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={handleEstimateRentFromBenchmark}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] text-[11px] font-mono font-semibold cursor-pointer transition"
                >
                  Est.{' '}
                  {formatPrice(
                    Math.round(
                      (areaSqm > 0 ? areaSqm : 100) *
                        cityBenchmark.pricePerSqmUSD *
                        (cityBenchmark.grossYield / 100)
                    ),
                    'USD'
                  )}
                  /yr
                </button>
              </div>
              <div className="text-[10px] font-mono text-zinc-500">
                ${cityBenchmark.pricePerSqmUSD.toLocaleString('en-US')}/m² ×{' '}
                {cityBenchmark.grossYield}% ({cityDefaults.lastUpdated})
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Holding Period</span>
                </span>
                <span className="text-[#D4AF37] font-bold">{holdingYears} Years</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {HOLDING_PERIOD_OPTIONS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setHoldingYears(yr)}
                    className={`py-2 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                      holdingYears === yr
                        ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                        : 'bg-black/40 text-zinc-300 border-white/10 hover:border-[#D4AF37]/50'
                    }`}
                  >
                    {yr}Y
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Annual Costs & Benchmark Taxes */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[#D4AF37] font-bold uppercase tracking-wider">
                Annual Costs, Taxes &amp; Vacancy (Default 5%)
              </span>
              <span className="text-[10px] text-zinc-400">
                Taxes from {cityBenchmark.city} ({cityDefaults.taxSource})
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="space-y-1">
                <label htmlFor="sim-service" className="text-[11px] text-zinc-400 block">
                  Service Charge ($/yr)
                </label>
                <input
                  id="sim-service"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={serviceChargeDraft}
                  onChange={(e) =>
                    setServiceChargeDraft(sanitizeEnglishDecimal(e.target.value, false))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-maint" className="text-[11px] text-zinc-400 block">
                  Maintenance ($/yr)
                </label>
                <input
                  id="sim-maint"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={maintenanceDraft}
                  onChange={(e) =>
                    setMaintenanceDraft(sanitizeEnglishDecimal(e.target.value, false))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-vacancy" className="text-[11px] text-zinc-400 block">
                  Vacancy (%) [Default 5%]
                </label>
                <input
                  id="sim-vacancy"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={vacancyDraft}
                  onChange={(e) => setVacancyDraft(sanitizeEnglishDecimal(e.target.value, true))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-prop-tax" className="text-[11px] text-zinc-400 block">
                  Annual Property Tax ($)
                </label>
                <input
                  id="sim-prop-tax"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={annualTaxDraft}
                  onChange={(e) =>
                    setAnnualTaxDraft(sanitizeEnglishDecimal(e.target.value, false))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-transfer-tax" className="text-[11px] text-zinc-400 block">
                  Transfer Tax (%)
                </label>
                <input
                  id="sim-transfer-tax"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={transferTaxDraft}
                  onChange={(e) =>
                    setTransferTaxDraft(sanitizeEnglishDecimal(e.target.value, true))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-cgt-tax" className="text-[11px] text-zinc-400 block">
                  Capital Gains Tax (%)
                </label>
                <input
                  id="sim-cgt-tax"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={cgtDraft}
                  onChange={(e) => setCgtDraft(sanitizeEnglishDecimal(e.target.value, true))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </div>

          {/* Growth, Appreciation & Exit Price */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Rent Growth (Inflation) &amp; Exit Valuation</span>
              </span>
              <span className="text-[10px] text-zinc-400">
                Source: {cityDefaults.rentGrowthSource}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="space-y-1">
                <label htmlFor="sim-rent-growth" className="text-[11px] text-zinc-400 block">
                  Annual Rent Growth (%)
                </label>
                <input
                  id="sim-rent-growth"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={rentGrowthDraft}
                  onChange={(e) =>
                    setRentGrowthDraft(sanitizeEnglishDecimal(e.target.value, true))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-emerald-400"
                />
                <div className="text-[9px] text-zinc-500">
                  Default: CPI {cityDefaults.rentGrowthPct}%
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="sim-appreciation" className="text-[11px] text-zinc-400 block">
                  Appreciation (%/yr)
                </label>
                <input
                  id="sim-appreciation"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  style={EN_INPUT_STYLE}
                  value={appreciationDraft}
                  onChange={(e) =>
                    setAppreciationDraft(sanitizeEnglishDecimal(e.target.value, true))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-emerald-400"
                />
                <div className="text-[9px] text-zinc-500">
                  Benchmark: {cityDefaults.annualAppreciationPct}% ({cityDefaults.lastUpdated})
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label htmlFor="sim-exit-price" className="text-[11px] text-zinc-400 block">
                    Exit Price Override ($)
                  </label>
                  {exitPriceOverrideDraft !== '' && (
                    <button
                      type="button"
                      onClick={() => setExitPriceOverrideDraft('')}
                      className="text-[9px] text-[#D4AF37] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
                <input
                  id="sim-exit-price"
                  type="text"
                  data-numeric="true"
                  lang="en"
                  dir="ltr"
                  inputMode="decimal"
                  placeholder={
                    formulaExitPriceUSD > 0 ? String(formulaExitPriceUSD) : 'Auto from formula'
                  }
                  style={EN_INPUT_STYLE}
                  value={exitPriceOverrideDraft}
                  onChange={(e) =>
                    setExitPriceOverrideDraft(sanitizeEnglishDecimal(e.target.value, false))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37] placeholder:text-zinc-600"
                />
                <div className="text-[9px] text-zinc-500">
                  {formulaExitPriceUSD > 0
                    ? `Formula: ${formatPrice(formulaExitPriceUSD, 'USD')}`
                    : 'P × (1 + Apprec)^Hold'}
                </div>
              </div>
            </div>
          </div>

          {/* Financing & Closing/Selling Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs font-mono">
            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
              <label htmlFor="sim-closing" className="text-[11px] text-zinc-400 block">
                Closing Costs (%)
              </label>
              <input
                id="sim-closing"
                type="text"
                data-numeric="true"
                lang="en"
                dir="ltr"
                inputMode="decimal"
                style={EN_INPUT_STYLE}
                value={closingCostsDraft}
                onChange={(e) =>
                  setClosingCostsDraft(sanitizeEnglishDecimal(e.target.value, true))
                }
                className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
              <label htmlFor="sim-selling" className="text-[11px] text-zinc-400 block">
                Selling Costs (%)
              </label>
              <input
                id="sim-selling"
                type="text"
                data-numeric="true"
                lang="en"
                dir="ltr"
                inputMode="decimal"
                style={EN_INPUT_STYLE}
                value={sellingCostsDraft}
                onChange={(e) =>
                  setSellingCostsDraft(sanitizeEnglishDecimal(e.target.value, true))
                }
                className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
              <label htmlFor="sim-down" className="text-[11px] text-zinc-400 block">
                Equity Down (%)
              </label>
              <input
                id="sim-down"
                type="text"
                data-numeric="true"
                lang="en"
                dir="ltr"
                inputMode="decimal"
                style={EN_INPUT_STYLE}
                value={downDraft}
                onChange={(e) => {
                  const clean = sanitizeEnglishDecimal(e.target.value, true);
                  setDownDraft(clean);
                  setDownPaymentPct(Math.max(0, Math.min(100, parseEnglishNumber(clean, 0))));
                }}
                onBlur={() => setDownDraft(String(downPaymentPct))}
                className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
              />
              <div className="text-[9px] text-[#D4AF37]">
                {purchasePriceUSD > 0 ? formatPrice(downPaymentUSD, 'USD', { compact: true }) : '--'}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
              <label htmlFor="sim-rate" className="text-[11px] text-zinc-400 block">
                Mortgage Rate (%)
              </label>
              <input
                id="sim-rate"
                type="text"
                data-numeric="true"
                lang="en"
                dir="ltr"
                inputMode="decimal"
                style={EN_INPUT_STYLE}
                value={rateDraft}
                onChange={(e) => {
                  const clean = sanitizeEnglishDecimal(e.target.value, true);
                  setRateDraft(clean);
                  setInterestRatePct(Math.max(0, Math.min(30, parseEnglishNumber(clean, 0))));
                }}
                onBlur={() => setRateDraft(String(interestRatePct))}
                className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
              />
              <div className="text-[9px] text-zinc-500">
                {purchasePriceUSD > 0
                  ? `${formatPrice(loanAmountUSD, 'USD', { compact: true })} debt`
                  : 'DSCR stress'}
              </div>
            </div>

            <div className="col-span-2 sm:col-span-4 p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-3">
              <label htmlFor="sim-opex" className="text-[11px] text-zinc-400">
                Additional OPEX (% of EGI for Debt DSCR Model):
              </label>
              <input
                id="sim-opex"
                type="text"
                data-numeric="true"
                lang="en"
                dir="ltr"
                inputMode="decimal"
                style={EN_INPUT_STYLE}
                value={opexDraft}
                onChange={(e) => {
                  const clean = sanitizeEnglishDecimal(e.target.value, true);
                  setOpexDraft(clean);
                  setOperatingExpensePct(Math.max(0, Math.min(99, parseEnglishNumber(clean, 0))));
                }}
                onBlur={() => setOpexDraft(String(operatingExpensePct))}
                className="w-20 px-2 py-1 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          {validationAlert && (
            <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs font-mono text-center">
              {validationAlert}
            </div>
          )}

          {statusError && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-mono text-center">
              {statusError}
            </div>
          )}

          {lockNotice && (
            <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-500/50 text-amber-200 text-xs font-mono text-center flex flex-col sm:flex-row items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{lockNotice}</span>
              </span>
              <button
                type="button"
                onClick={handleContinueToAnalysis}
                className="px-3 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold text-[11px] uppercase tracking-wider shrink-0 cursor-pointer inline-flex items-center gap-1"
              >
                <span>{isAr ? 'تابع في صفحة التحليل' : 'Continue in Analysis'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Analyze Trigger — strictly consumes 1 free run on server; 2nd press shows lock */}
          <div className="pt-1 space-y-2.5">
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={isSubmitting || isLoadingStatus}
              aria-disabled={simLocked || isExpiredLocked}
              className={`w-full py-3.5 px-4 rounded-xl text-xs font-bold font-mono tracking-wider transition-all duration-300 flex items-center justify-center gap-2 shadow-lg cursor-pointer ${
                isExpiredLocked
                  ? 'bg-zinc-800 text-rose-300 border border-rose-500/40'
                  : simLocked
                  ? 'bg-zinc-800/90 text-amber-300 border border-amber-500/40 hover:border-amber-400'
                  : 'bg-gradient-to-r from-[#D4AF37] via-[#B8860B] to-[#996515] hover:brightness-110 text-black font-extrabold shadow-[0_0_25px_rgba(212,175,55,0.25)]'
              }`}
            >
              {isSubmitting || isLoadingStatus ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isLoadingStatus ? 'CHECKING RUN STATUS...' : 'ANALYZING...'}</span>
                </>
              ) : isExpiredLocked ? (
                <>
                  <Lock className="w-4 h-4 text-rose-400" />
                  <span>Plan expired - Renew to continue</span>
                </>
              ) : simLocked ? (
                <>
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>
                    {isAr
                      ? 'تم استهلاك التشغيل المجاني (1 / 1) — مقفل'
                      : '1 / 1 Free Run Used — Locked'}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-black" />
                  <span>{isAr ? 'تحليل (تشغيل مجاني 1 / 1)' : 'ANALYZE (1 FREE RUN)'}</span>
                </>
              )}
            </button>

            {(simLocked || isExpiredLocked) && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs font-mono">
                <span className="text-amber-200">
                  {isExpiredLocked
                    ? 'Plan expired — renew to continue.'
                    : isAr
                    ? 'تم استهلاك التشغيل المجاني الوحيد. كل تحليل إضافي يخصم 1 قطعة في صفحة التحليل.'
                    : 'Free run consumed. Continue in Analysis where each run deducts 1 piece.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (isExpiredLocked && onOpenPricing) {
                      onOpenPricing();
                    } else {
                      handleContinueToAnalysis();
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <span>
                    {isExpiredLocked
                      ? 'Upgrade / Renew'
                      : isAr
                      ? 'تابع في صفحة التحليل'
                      : 'Continue in Analysis'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <p className="text-[11px] text-center text-zinc-500 font-mono">
              {isAr
                ? 'تعديل أي حقل لا يعيد الحساب تلقائياً. الضغط على تحليل يستهلك التشغيل المجاني الوحيد لكل حساب.'
                : 'Changing fields does not recalculate. Pressing ANALYZE consumes your 1 free homepage run.'}
            </p>
          </div>
        </div>

        {/* Right Column: Frozen Snapshot Results & Lock Overlay */}
        <div className="lg:col-span-5 glass-panel p-5 sm:p-8 space-y-5 border border-[#D4AF37]/30 shadow-[0_0_40px_rgba(212,175,55,0.08)]">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  simLocked ? 'bg-amber-400' : 'bg-zinc-500'
                }`}
              />
              <h3 className="text-base font-semibold text-white">Real IRR &amp; Underwriting</h3>
            </div>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase ${
                simLocked
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-zinc-800/80 text-zinc-400 border-white/10'
              }`}
            >
              {simLocked
                ? hasSnapshot && snapInputs
                  ? `${snapInputs.holdingPeriodYears}Y FROZEN SNAPSHOT`
                  : 'LOCKED (1 / 1 USED)'
                : 'AWAITING ANALYZE'}
            </span>
          </div>

          {/* Empty / Pre-run State */}
          {!hasSnapshot && !simLocked && (
            <div className="p-5 rounded-2xl border border-dashed border-[#D4AF37]/40 bg-[#D4AF37]/[0.04] text-center space-y-2">
              <div className="text-sm font-mono font-bold text-[#D4AF37]">
                {hasValidPriceAndRent
                  ? isAr
                    ? 'اضغط على تحليل لحساب اللقطة الثابتة'
                    : 'Press ANALYZE to compute snapshot'
                  : isAr
                  ? 'أدخل السعر والإيجار لحساب IRR الحقيقي'
                  : 'Enter Price & Rent to calculate Real IRR'}
              </div>
              <div className="text-[11px] font-mono text-zinc-300">
                {isAr
                  ? 'النتائج تُحسب فقط عند الضغط على زر تحليل ولا تتغير تلقائياً عند تعديل المدخلات.'
                  : 'Results stay empty until you press ANALYZE — zero instant recalculation.'}
              </div>
            </div>
          )}

          {/* Headline Real IRR & NPV @ 8% (kept unblurred so negative red / positive green is always legible) */}
          {hasSnapshot && realIrrResult && snapInputs && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-[#D4AF37]/10 via-white/[0.03] to-black border border-[#D4AF37]/35 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                <span className="text-zinc-200 font-semibold">
                  Real IRR ({realIrrResult.holdingPeriodYears}-Year DCF)
                </span>
                <span
                  data-testid="sim-real-irr-value"
                  className={`text-xl font-black tabular-nums ${getNumberToneClass(
                    realIrrResult.irrPct,
                    'text-emerald-400',
                    'text-rose-400'
                  )}`}
                >
                  {realIrrResult.irrPct !== null
                    ? `${realIrrResult.irrPct.toFixed(2)}% p.a.`
                    : realIrrResult.irrError || 'IRR: لا يمكن حسابه - التدفقات سالبة'}
                </span>
              </div>

              {realIrrResult.irrPct === null && (
                <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-200 text-center">
                  {realIrrResult.irrError || 'IRR: لا يمكن حسابه - التدفقات سالبة'}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono pt-1">
                <div className="p-2.5 rounded-xl bg-black/50 border border-white/10">
                  <div className="text-[10px] text-zinc-400">NPV @ 8% Discount</div>
                  <div
                    data-testid="sim-npv-value"
                    className={`font-bold mt-0.5 tabular-nums ${getNumberToneClass(
                      realIrrResult.npvAt8PctUSD,
                      'text-emerald-400',
                      'text-zinc-400'
                    )}`}
                  >
                    {realIrrResult.npvAt8PctUSD !== null
                      ? formatPrice(realIrrResult.npvAt8PctUSD, 'USD')
                      : '--'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/50 border border-white/10">
                  <div className="text-[10px] text-zinc-400">Cash-on-Cash Year 1</div>
                  <div
                    className={`font-bold mt-0.5 tabular-nums ${getNumberToneClass(
                      realIrrResult.cashOnCashYear1Pct,
                      'text-emerald-400',
                      'text-zinc-400'
                    )}`}
                  >
                    {realIrrResult.cashOnCashYear1Pct !== null
                      ? `${realIrrResult.cashOnCashYear1Pct.toFixed(2)}%`
                      : '--'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/50 border border-white/10">
                  <div className="text-[10px] text-zinc-400">Total Net Profit</div>
                  <div
                    className={`font-bold mt-0.5 tabular-nums ${getNumberToneClass(
                      realIrrResult.totalProfitUSD,
                      'text-emerald-400',
                      'text-zinc-400'
                    )}`}
                  >
                    {realIrrResult.totalProfitUSD !== null
                      ? formatPrice(realIrrResult.totalProfitUSD, 'USD')
                      : '--'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/50 border border-white/10">
                  <div className="text-[10px] text-zinc-400">Break-even Year</div>
                  <div className="text-white font-bold mt-0.5 tabular-nums">
                    {realIrrResult.breakEvenLabel}
                  </div>
                </div>
              </div>

              <div className="text-[10px] font-mono text-zinc-400 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                <span>
                  Snapshot: {new Date(frozenSnapshot!.computedAt).toLocaleString('en-US')}
                </span>
                <span>Year 0: -{formatPrice(realIrrResult.year0OutflowUSD, 'USD')}</span>
              </div>
            </div>
          )}

          {/* Detailed Breakdown Container — blurred & locked once the 1 free run is used */}
          <div className="relative">
            {simLocked && (
              <div
                data-testid="sim-lock-overlay"
                className="absolute inset-0 z-20 flex flex-col items-center justify-center p-5 text-center rounded-2xl bg-black/55 backdrop-blur-[2px] border border-[#D4AF37]/40"
              >
                <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mb-3">
                  <Lock className="w-5 h-5 text-[#D4AF37]" />
                </div>
                <h4 className="text-sm font-mono font-bold text-white mb-1">
                  {isAr
                    ? 'تم قفل النتائج بعد التشغيل المجاني الوحيد'
                    : '1 / 1 Free Run Used — Results Locked'}
                </h4>
                <p className="text-xs font-mono text-zinc-300 max-w-xs mb-4 leading-relaxed">
                  {isAr
                    ? 'تابع في صفحة التحليل للحصول على التقرير الكامل والحسابات التفصيلية (كل تحليل يخصم 1 قطعة).'
                    : 'Continue in Analysis to unlock full breakdowns and run new analyses (each run deducts 1 piece).'}
                </p>
                {simUsedAt && (
                  <p className="text-[10px] font-mono text-zinc-500 mb-3">
                    {isAr ? 'تم الاستخدام في:' : 'Used at:'}{' '}
                    {new Date(simUsedAt).toLocaleString('en-US')}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleContinueToAnalysis}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#C59B27] to-[#996515] hover:brightness-110 text-black text-xs font-mono font-extrabold uppercase tracking-wider inline-flex items-center gap-2 shadow-[0_0_25px_rgba(212,175,55,0.3)] cursor-pointer"
                >
                  <span>{isAr ? 'تابع في صفحة التحليل' : 'Continue in Analysis'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <div
              className={`space-y-5 ${
                simLocked ? 'blur-[6px] select-none pointer-events-none opacity-60' : ''
              }`}
            >
              {/* Frozen Assumptions Snapshot (Read-Only) */}
              {hasSnapshot && realIrrResult && snapInputs && (
                <div
                  id="sim-assumptions-box"
                  className="p-4 rounded-2xl bg-black/60 border border-white/15 space-y-3 text-xs font-mono"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                    <span className="text-[#D4AF37] font-bold uppercase tracking-wider">
                      Assumptions Snapshot (Frozen)
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      Benchmark Date: {snapInputs.lastUpdated}
                    </span>
                  </div>

                  {/* Cash Flow Array Summary */}
                  <div className="text-[10px] font-mono text-zinc-400 space-y-1">
                    <div className="text-zinc-300 font-semibold">Cash Flow Array ($):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {realIrrResult.schedule.map((row) => (
                        <span
                          key={row.year}
                          className={`px-1.5 py-0.5 rounded border tabular-nums ${
                            row.cashFlowUSD >= 0
                              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                          }`}
                        >
                          Y{row.year}: {row.cashFlowUSD >= 0 ? '+' : ''}
                          {formatPrice(row.cashFlowUSD, 'USD', { compact: true })}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[10px] text-zinc-400 space-y-1">
                    <div>
                      Purchase {formatPrice(snapInputs.purchasePriceUSD, 'USD')} • Rent{' '}
                      {formatPrice(snapInputs.annualRentUSD, 'USD')}/yr • Yr1 Costs{' '}
                      {formatPrice(realIrrResult.year1TotalCostsUSD, 'USD')} • Exit{' '}
                      {formatPrice(snapInputs.activeExitPriceUSD, 'USD')} (
                      {snapInputs.holdingPeriodYears}Y) • Taxes {snapInputs.transferTaxPct}% transfer
                      / {snapInputs.capitalGainsTaxPct}% CGT
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <a
                        href={snapInputs.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline"
                      >
                        <span>City Source: {snapInputs.sourceName}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* Primary Yield Showcase (NOI / Cap Rate / CoC) */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
                  <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                    Unlevered Cap Rate
                  </div>
                  <div
                    className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${
                      !sim
                        ? 'text-zinc-500'
                        : getStringNumberToneClass(sim.cap, 'text-[#D4AF37]', 'text-zinc-400')
                    }`}
                  >
                    {!sim ? '--' : sim.cap !== null ? `${sim.cap}%` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono mt-1">
                    NOI / Purchase Price
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
                  <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                    Levered Cash-on-Cash
                  </div>
                  <div
                    className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${
                      !sim
                        ? 'text-zinc-500'
                        : getStringNumberToneClass(sim.coc, 'text-emerald-400', 'text-zinc-400')
                    }`}
                  >
                    {!sim ? '--' : sim.coc !== null ? `${sim.coc}%` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono mt-1">
                    Net Cash / Equity Invested
                  </div>
                </div>
              </div>

              {/* Detailed Waterfall Table */}
              <div className="space-y-2 text-xs font-mono">
                <div className="flex justify-between py-1 border-b border-white/[0.05]">
                  <span className="text-zinc-400">Gross Annual Revenue:</span>
                  <span className="text-white font-semibold">
                    {!sim
                      ? '--'
                      : sim.annGross !== null
                      ? formatPrice(sim.annGross, 'USD')
                      : 'Not available'}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/[0.05]">
                  <span className="text-zinc-300 font-bold">Net Operating Income (NOI):</span>
                  <span
                    className={`font-bold ${
                      !sim
                        ? 'text-zinc-500'
                        : getNumberToneClass(sim.noi, 'text-[#D4AF37]', 'text-zinc-400')
                    }`}
                  >
                    {!sim
                      ? '--'
                      : sim.noi !== null
                      ? formatPrice(sim.noi, 'USD')
                      : 'Not available'}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/[0.05]">
                  <span className="text-zinc-300 font-bold">
                    Net Annual Cashflow (After Debt):
                  </span>
                  <span
                    className={`font-bold ${
                      !sim
                        ? 'text-zinc-500'
                        : getNumberToneClass(sim.annCf, 'text-emerald-400', 'text-zinc-400')
                    }`}
                  >
                    {!sim
                      ? '--'
                      : sim.annCf !== null
                      ? formatPrice(sim.annCf, 'USD')
                      : 'Not available'}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-zinc-400">Debt Service Coverage (DSCR):</span>
                  <span className="text-cyan-400 font-bold">
                    {!sim ? '--' : sim.dscrVal !== null ? `${sim.dscrVal}x` : 'No debt'}
                  </span>
                </div>
              </div>

              {/* Rental Sensitivity Matrix */}
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-200 font-bold uppercase tracking-wider">
                    Rental Sensitivity Table
                  </span>
                  <span className="text-[#D4AF37] text-[10px] font-semibold">Frozen Snapshot</span>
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
                              {sc.deltaPct > 0
                                ? `+${sc.deltaPct}% Bull`
                                : sc.deltaPct < 0
                                ? `${sc.deltaPct}% Bear`
                                : 'Base (0%)'}
                            </span>
                            <span className="text-white">{formatPrice(sc.rentUSD, 'USD')}/mo</span>
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={getStringNumberToneClass(
                                sc.capRate,
                                'text-[#D4AF37]',
                                'text-zinc-400'
                              )}
                            >
                              Cap: {sc.capRate !== null ? `${sc.capRate}%` : 'Not available'}
                            </span>
                            <span
                              className={getStringNumberToneClass(
                                sc.coc,
                                'text-emerald-400',
                                'text-zinc-400'
                              )}
                            >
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
                            <tr
                              key={sc.deltaPct}
                              className={
                                sc.deltaPct === 0
                                  ? 'bg-[#D4AF37]/10 font-bold text-white'
                                  : 'text-zinc-300'
                              }
                            >
                              <td className="py-1.5">
                                {sc.deltaPct > 0
                                  ? `+${sc.deltaPct}% Bull`
                                  : sc.deltaPct < 0
                                  ? `${sc.deltaPct}% Bear`
                                  : 'Base (0%)'}
                              </td>
                              <td className="py-1.5">{formatPrice(sc.rentUSD, 'USD')}</td>
                              <td
                                className={`py-1.5 font-semibold ${getStringNumberToneClass(
                                  sc.capRate,
                                  'text-[#D4AF37]',
                                  'text-zinc-400'
                                )}`}
                              >
                                {sc.capRate !== null ? `${sc.capRate}%` : 'Not available'}
                              </td>
                              <td
                                className={`py-1.5 font-semibold ${getStringNumberToneClass(
                                  sc.coc,
                                  'text-emerald-400',
                                  'text-zinc-400'
                                )}`}
                              >
                                {sc.coc !== null ? `${sc.coc}%` : 'Not available'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] font-mono text-zinc-500 py-2">
                    Press ANALYZE to lock a frozen -10% / 0% / +10% sensitivity snapshot.
                  </div>
                )}
              </div>

              {/* Stress Test Snapshot */}
              <div className="p-4 rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#D4AF37]">
                  <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
                  <span>STRESS TEST SNAPSHOT</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono pt-1">
                  <div className="p-2 rounded bg-black/50 border border-white/5">
                    <span className="text-zinc-400 block">+200bps Rate Shock:</span>
                    <span
                      className={`font-bold ${
                        !sim
                          ? 'text-zinc-500'
                          : getStringNumberToneClass(
                              sim.rateShockCoC,
                              'text-emerald-400',
                              'text-zinc-400'
                            )
                      }`}
                    >
                      {!sim ? '--' : sim.rateShockCoC !== null ? `${sim.rateShockCoC}% CoC` : 'N/A'}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-black/50 border border-white/5">
                    <span className="text-zinc-400 block">15% Vacancy Surge:</span>
                    <span
                      className={`font-bold ${
                        !sim
                          ? 'text-zinc-500'
                          : getStringNumberToneClass(
                              sim.vacSurgeCap,
                              'text-emerald-400',
                              'text-zinc-400'
                            )
                      }`}
                    >
                      {!sim ? '--' : sim.vacSurgeCap !== null ? `${sim.vacSurgeCap}% Cap` : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sensitivity Buffer */}
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5 text-xs font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-zinc-200 font-bold uppercase tracking-wider">
                    Sensitivity Buffer (+/- 10% Price)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                      !sensitivityBuffer
                        ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                        : sensitivityBuffer.isMarginal
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    {sensitivityBuffer ? sensitivityBuffer.verdictLabel : 'Awaiting Analyze'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-[10px] text-zinc-400">Price Range (+/-10%)</div>
                    <div className="text-white font-bold mt-0.5 tabular-nums">
                      {sensitivityBuffer
                        ? `${formatPrice(sensitivityBuffer.priceRange.minus10USD, 'USD', { compact: true })} - ${formatPrice(sensitivityBuffer.priceRange.plus10USD, 'USD', { compact: true })}`
                        : '--'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-[10px] text-zinc-400">Yield Range (+/-1%)</div>
                    <div
                      className={`font-bold mt-0.5 tabular-nums ${
                        !sensitivityBuffer || sensitivityBuffer.yieldRange.minus1Pct === null
                          ? 'text-zinc-500'
                          : sensitivityBuffer.yieldRange.minus1Pct < 0
                          ? 'text-rose-400'
                          : 'text-[#D4AF37]'
                      }`}
                    >
                      {sensitivityBuffer && sensitivityBuffer.yieldRange.minus1Pct !== null
                        ? `${sensitivityBuffer.yieldRange.minus1Pct.toFixed(2)}% - ${sensitivityBuffer.yieldRange.plus1Pct?.toFixed(2)}%`
                        : '--'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-[10px] text-zinc-400">Cap Rate (+/-0.5%)</div>
                    <div
                      className={`font-bold mt-0.5 tabular-nums ${
                        !sensitivityBuffer || sensitivityBuffer.capRateRange.minus05Pct === null
                          ? 'text-zinc-500'
                          : sensitivityBuffer.capRateRange.minus05Pct < 0
                          ? 'text-rose-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {sensitivityBuffer && sensitivityBuffer.capRateRange.minus05Pct !== null
                        ? `${sensitivityBuffer.capRateRange.minus05Pct.toFixed(2)}% - ${sensitivityBuffer.capRateRange.plus05Pct?.toFixed(2)}%`
                        : '--'}
                    </div>
                  </div>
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
              {cityBenchmark.city} avg Cap Rate: {cityBenchmark.avgCapRate.toFixed(1)}% &bull; Avg
              Gross Yield: {cityBenchmark.grossYield.toFixed(1)}% &bull; Transfer Tax:{' '}
              {cityBenchmark.transferTax}% &bull; CGT: {cityBenchmark.capitalGainsTax}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
