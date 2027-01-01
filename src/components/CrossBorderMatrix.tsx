import React, { useMemo, useState } from 'react';
import { CurrencyCode, MarketMatrixRow, User } from '../types';
import { FALLBACK_CROSS_BORDER_DATA } from '../constants';
import { formatPrice } from '../utils/formatters';
import { canUseFeature, isUserPlanExpiredLocked, normalizePlanKey } from '../../lib/plans';
import { BENCHMARKS, BENCHMARK_SOURCE_DATE, getBenchmarkTruthBadge } from '../../lib/marketBenchmarks';
import { searchGlobalCitiesAutocomplete, WorldCityAutocompleteEntry } from '../../data/cities';
import { Scale, Activity, Lock, Zap, Search, ExternalLink, X, MapPin, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './ui/table';
import { FadeInCard } from './ui/motion-primitives';
import { Button } from './ui/button';

interface CrossBorderMatrixProps {
  currentCurrency: CurrencyCode;
  matrixData?: MarketMatrixRow[];
  isLive?: boolean;
  lastSyncedDisplay?: string;
  user?: User | null;
  onOpenPricing?: () => void;
  lang?: 'en' | 'ar';
}

interface SearchCityResultState {
  available: boolean;
  isVerified: boolean;
  confidence: 'Verified' | 'Estimated';
  confidencePct: number;
  label: string;
  city: string;
  country: string;
  currency: string;
  pricePerSqmUSD: number;
  grossYield: number;
  avgCapRate: number;
  transferTax: number;
  capitalGainsTax: string;
  goldenVisa: string;
  source: string;
  sourceUrl?: string;
  lastUpdated: string;
}

export const CrossBorderMatrix: React.FC<CrossBorderMatrixProps> = ({
  currentCurrency,
  matrixData = FALLBACK_CROSS_BORDER_DATA,
  lastSyncedDisplay = `Updated ${BENCHMARK_SOURCE_DATE}`,
  user,
  onOpenPricing,
  lang = 'en',
}) => {
  const isAr = lang === 'ar';
  const planKey = user ? normalizePlanKey(user.plan) : 'free';
  const isExpiredLocked = isUserPlanExpiredLocked(user);
  const hasFullMatrixFeature = Boolean(
    user &&
      planKey !== 'free' &&
      !isExpiredLocked &&
      (Array.isArray(user.features) && user.features.length > 0
        ? user.features.includes('Cross-border Tax & Visa Matrix')
        : canUseFeature(user.plan, 'crossBorderMatrixFull'))
  );
  const isLockedFreeUser = !hasFullMatrixFeature;
  const [cityQuery, setCityQuery] = useState('');
  const [showAllCities, setShowAllCities] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [searchingCity, setSearchingCity] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedCity, setSearchedCity] = useState<SearchCityResultState | null>(null);

  const [cachedSearchedMap, setCachedSearchedMap] = useState<Map<string, SearchCityResultState>>(() => new Map());

  const effectiveMatrixPlan = isExpiredLocked ? 'free' : planKey;
  const planVisibleLimit =
    effectiveMatrixPlan === 'institutional'
      ? 10
      : effectiveMatrixPlan === 'enterprise'
      ? 8
      : effectiveMatrixPlan === 'pro'
      ? 6
      : effectiveMatrixPlan === 'starter'
      ? 4
      : 2;
  const hasUnlimitedSearch = effectiveMatrixPlan === 'institutional';
  const getRequiredPlanForIndex = (idx: number): 'Starter' | 'Professional' | 'Sovereign' | 'Custom' => {
    if (idx < 4) return 'Starter';
    if (idx < 6) return 'Professional';
    if (idx < 8) return 'Sovereign';
    return 'Custom';
  };
  const CORE_CITY_LIMIT = 10;
  const cityIndexLookup = useMemo(() => {
    const map = new Map<string, number>();
    matrixData.forEach((row, idx) => {
      map.set(row.city.trim().toLowerCase(), idx);
    });
    return map;
  }, [matrixData]);

  const trimmedTableQuery = cityQuery.trim().toLowerCase();
  const filteredMatrixEntries = useMemo(() => {
    const all = matrixData.map((row, idx) => ({ row, idx }));
    if (!trimmedTableQuery) return all;
    return all.filter(
      ({ row }) =>
        row.city.toLowerCase().includes(trimmedTableQuery) ||
        row.country.toLowerCase().includes(trimmedTableQuery)
    );
  }, [matrixData, trimmedTableQuery]);

  const visibleEntries = trimmedTableQuery
    ? filteredMatrixEntries.filter(({ idx }) => hasUnlimitedSearch || idx < planVisibleLimit)
    : hasUnlimitedSearch && showAllCities
    ? filteredMatrixEntries
    : filteredMatrixEntries.slice(0, planVisibleLimit);

  const lockedEntries = trimmedTableQuery
    ? hasUnlimitedSearch
      ? []
      : filteredMatrixEntries.filter(({ idx }) => idx >= planVisibleLimit).slice(0, 12)
    : hasUnlimitedSearch
    ? []
    : filteredMatrixEntries.slice(planVisibleLimit, CORE_CITY_LIMIT);

  const canToggleExpand =
    hasUnlimitedSearch && !trimmedTableQuery && matrixData.length > CORE_CITY_LIMIT;

  const baseCityCount = BENCHMARKS.length;
  const extraCachedCount = Math.max(0, matrixData.length - baseCityCount);

  const freshnessStats = useMemo(() => {
    let freshCount = 0;
    let latestDate = BENCHMARK_SOURCE_DATE;
    for (const r of matrixData) {
      const d = r.updatedDate || BENCHMARK_SOURCE_DATE;
      if (d > latestDate) latestDate = d;
      const t = getBenchmarkTruthBadge({
        lastUpdated: d,
        sourceDate: d,
        sourceUrl: r.sourceUrl,
        confidence: r.confidence,
        stale: r.verified === false && r.confidence === 'Estimated',
      });
      if (t.isVerifiedFresh) freshCount += 1;
    }
    return { freshCount, latestDate };
  }, [matrixData]);

  const verifiedCityLookup = useMemo(() => {
    const map = new Map<string, MarketMatrixRow>();
    for (const row of matrixData) {
      map.set(row.city.trim().toLowerCase(), row);
    }
    return map;
  }, [matrixData]);

  const suggestions: WorldCityAutocompleteEntry[] = useMemo(() => {
    const q = cityQuery.trim();
    if (q.length < 1) return [];
    return searchGlobalCitiesAutocomplete(q, 10);
  }, [cityQuery]);

  const lookupCity = async (rawCity: string) => {
    const clean = rawCity.trim();
    if (!clean) {
      setSearchError(
        isAr ? 'اختر مدينة أو اكتب اسم مدينة عالمية للبحث.' : 'Enter a city name to look up.'
      );
      return;
    }

    setShowSuggestions(false);
    setHighlightedIdx(-1);

    const key = clean.toLowerCase();
    const verifiedRow = verifiedCityLookup.get(key);
    if (verifiedRow) {
      const matchedIdx = cityIndexLookup.get(key) ?? 999;
      if (!hasUnlimitedSearch && matchedIdx >= planVisibleLimit) {
        const reqPlan = getRequiredPlanForIndex(matchedIdx);
        setSearchedCity(null);
        setSearchError(
          isAr
            ? `${verifiedRow.city} تتطلب باقة ${reqPlan}+ لعرض بياناتها. قم بالترقية لفتحها.`
            : `${verifiedRow.city} requires ${reqPlan}+ plan. Upgrade to unlock this market.`
        );
        return;
      }
      setSearchError(null);
      const truth = getBenchmarkTruthBadge({
        lastUpdated: verifiedRow.updatedDate || BENCHMARK_SOURCE_DATE,
        sourceDate: verifiedRow.updatedDate || BENCHMARK_SOURCE_DATE,
        sourceUrl: verifiedRow.sourceUrl,
        confidence: verifiedRow.confidence,
      });
      setSearchedCity({
        available: true,
        isVerified: truth.isVerifiedFresh,
        confidence: truth.isVerifiedFresh ? 'Verified' : 'Estimated',
        confidencePct: truth.isVerifiedFresh ? 95 : truth.color === 'amber' ? 68 : 40,
        label: truth.badgeText,
        city: verifiedRow.city,
        country: verifiedRow.country,
        currency: currentCurrency,
        pricePerSqmUSD: verifiedRow.basePriceSqMUSD,
        grossYield: verifiedRow.avgGrossYield,
        avgCapRate:
          typeof verifiedRow.avgCapRate === 'number' && verifiedRow.avgCapRate > 0
            ? verifiedRow.avgCapRate
            : Number((verifiedRow.avgGrossYield * 0.84).toFixed(2)),
        transferTax: verifiedRow.transferTaxPct,
        capitalGainsTax: verifiedRow.capitalGainsTax,
        goldenVisa: verifiedRow.goldenVisaUSD
          ? formatPrice(verifiedRow.goldenVisaUSD, currentCurrency, { compact: true })
          : 'N/A',
        source: verifiedRow.source || verifiedRow.taxSource || 'Official Land Registry',
        sourceUrl: verifiedRow.sourceUrl,
        lastUpdated: verifiedRow.updatedDate || BENCHMARK_SOURCE_DATE,
      });
      return;
    }

    const memHit = cachedSearchedMap.get(key);
    if (memHit) {
      setSearchError(null);
      setSearchedCity(memHit);
      return;
    }

    setSearchingCity(true);
    setSearchError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch('/api/app?action=searchCityBenchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ city: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.available) {
        let nextResult: SearchCityResultState | null = null;
        if (data.isVerified && data.benchmark) {
          const b = data.benchmark;
          nextResult = {
            available: true,
            isVerified: true,
            confidence: 'Verified',
            confidencePct: data.confidencePct ?? 95,
            label: data.label || `Verified • ${b.lastUpdated || BENCHMARK_SOURCE_DATE}`,
            city: b.city,
            country: b.country,
            currency: b.currency,
            pricePerSqmUSD: b.pricePerSqmUSD,
            grossYield: b.grossYield,
            avgCapRate: b.avgCapRate,
            transferTax: b.transferTax,
            capitalGainsTax: b.capitalGainsTax,
            goldenVisa: b.goldenVisa,
            source: b.source,
            sourceUrl: b.sourceUrl,
            lastUpdated: b.lastUpdated,
          };
        } else if (data.estimate) {
          const est = data.estimate;
          const updatedDate = est.lastUpdated || BENCHMARK_SOURCE_DATE;
          nextResult = {
            available: true,
            isVerified: false,
            confidence: 'Estimated',
            confidencePct: data.confidencePct ?? est.confidencePct ?? 60,
            label:
              data.label ||
              est.label ||
              `Estimate • Public Sources + AI (${updatedDate})`,
            city: est.city,
            country: est.country,
            currency: est.currency,
            pricePerSqmUSD: est.pricePerSqmUSD,
            grossYield: est.grossYield,
            avgCapRate: est.avgCapRate,
            transferTax: est.transferTax,
            capitalGainsTax: est.capitalGainsTax,
            goldenVisa: est.goldenVisa,
            source: est.source || 'Public Sources + AI Estimate',
            lastUpdated: updatedDate,
          };
        }
        if (nextResult) {
          setSearchedCity(nextResult);
          setCachedSearchedMap((prev) => {
            const copy = new Map(prev);
            copy.set(key, nextResult as SearchCityResultState);
            return copy;
          });
        }
      } else {
        setSearchedCity(null);
        setSearchError(
          data?.message ||
            data?.error ||
            (isAr
              ? 'تعذر جلب التقدير لهذه المدينة حالياً.'
              : 'Could not retrieve estimate for that city.')
        );
      }
    } catch (err: any) {
      setSearchError(
        err?.name === 'AbortError'
          ? isAr
            ? 'انتهى وقت البحث (30 ثانية). حاول مرة أخرى أو اختر مدينة من القائمة الموثّقة.'
            : 'City research timed out (30s max). Try again or pick a verified hub.'
          : isAr
          ? 'خطأ في الاتصال أثناء البحث عن المدينة.'
          : 'Network error querying city benchmark.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      setSearchingCity(false);
    }
  };

  const handleSearchAnyCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (highlightedIdx >= 0 && suggestions[highlightedIdx]) {
      const picked = suggestions[highlightedIdx];
      setCityQuery(picked.city);
      await lookupCity(picked.city);
      return;
    }
    await lookupCity(cityQuery);
  };

  const handleSelectSuggestion = (entry: WorldCityAutocompleteEntry) => {
    setCityQuery(entry.city);
    void lookupCity(entry.city);
  };

  return (
    <section id="matrix" className="py-16 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4AF37] mb-2">
            <Scale className="w-4 h-4 text-[#D4AF37]" />
            <span>{isAr ? 'رادار المراجحة السيادية' : 'Sovereign Arbitrage Radar'}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            {isAr ? 'مصفوفة رأس المال العابرة للحدود' : 'Cross-Border Capital Matrix'}
          </h2>
          <p className="text-zinc-400 text-sm mt-1 max-w-xl">
            {isAr
              ? `قارن أسعار المتر المربع، التضخم، ضرائب النقل، وبرامج الإقامة الذهبية عبر ${baseCityCount} سوقاً مرجعياً موثّقاً${extraCachedCount > 0 ? ` (+ ${extraCachedCount} مدينة مُضافة من البحث)` : ''} أو ابحث عن أي مدينة عالمية.`
              : `Compare acquisition valuations per square meter, World Bank CPI inflation, transfer tax penalties, and sovereign frameworks across ${baseCityCount} verified benchmark markets${extraCachedCount > 0 ? ` (+ ${extraCachedCount} cached searches)` : ''}.`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-2.5">
          <div
            dir="ltr"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-300"
          >
            <Activity className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>
              {lastSyncedDisplay} • Sources: Official Land Registries / World Bank / Tax Authorities
            </span>
          </div>

          <div
            dir="ltr"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            className={`text-xs font-mono px-3.5 py-1.5 rounded-xl border ${
              freshnessStats.freshCount > 0
                ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                : 'text-amber-300 bg-amber-500/10 border-amber-500/30'
            }`}
          >
            {planVisibleLimit}/{matrixData.length} Shown ({effectiveMatrixPlan.toUpperCase()}) •{' '}
            {freshnessStats.freshCount > 0
              ? `${freshnessStats.freshCount} Fresh`
              : `Data: ${freshnessStats.latestDate}`}{' '}
            • Base: <strong className="text-[#D4AF37]">{currentCurrency}</strong>
          </div>
        </div>
      </div>

      {/* Global City Autocomplete + Gemini Lookup Outside Verified 10 */}
      <div className="mb-6 glass-panel p-4 border border-white/10 space-y-3 relative z-20">
        <form onSubmit={handleSearchAnyCity} className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => {
                setCityQuery(e.target.value);
                setShowSuggestions(true);
                setHighlightedIdx(-1);
                if (searchError) setSearchError(null);
              }}
              onFocus={() => {
                if (cityQuery.trim().length >= 1) setShowSuggestions(true);
              }}
              onBlur={() => {
                window.setTimeout(() => setShowSuggestions(false), 120);
              }}
              onKeyDown={(e) => {
                if (!showSuggestions || suggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                } else if (e.key === 'Escape') {
                  setShowSuggestions(false);
                }
              }}
              aria-autocomplete="list"
              aria-expanded={showSuggestions && suggestions.length > 0}
              placeholder={
                isAr
                  ? 'ابحث عن أي مدينة عالمية من الحرف الأول (مثال: Dubai, Dallas, Tokyo, Paris)...'
                  : 'Type any global city from 1st letter (e.g. Dubai, Doha, Dallas, Tokyo, Paris)...'
              }
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/70 border border-white/15 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]"
            />

            {showSuggestions && cityQuery.trim().length >= 1 && (
              <ul
                role="listbox"
                aria-label="Global city suggestions"
                className="absolute left-0 right-0 top-full mt-1.5 z-50 max-h-72 overflow-y-auto rounded-xl bg-[#0A0A0A] border border-white/15 shadow-2xl divide-y divide-white/[0.06]"
              >
                {suggestions.length === 0 ? (
                  <li className="px-3.5 py-2.5 text-xs font-mono text-zinc-400">
                    {isAr
                      ? `لا توجد اقتراحات مطابقة لـ "${cityQuery.trim()}" — اضغط بحث للاستعلام بالذكاء الاصطناعي`
                      : `No preset city match for "${cityQuery.trim()}" — press Search for Gemini estimate`}
                  </li>
                ) : (
                  suggestions.map((entry, idx) => {
                    const entryKey = entry.city.toLowerCase();
                    const matchedRow = verifiedCityLookup.get(entryKey);
                    const matchedIdx = cityIndexLookup.get(entryKey);
                    const isPlanLocked = Boolean(
                      matchedRow &&
                        matchedIdx !== undefined &&
                        !hasUnlimitedSearch &&
                        matchedIdx >= planVisibleLimit
                    );
                    const rowTruth = matchedRow
                      ? getBenchmarkTruthBadge({
                          lastUpdated: matchedRow.updatedDate || BENCHMARK_SOURCE_DATE,
                          sourceDate: matchedRow.updatedDate || BENCHMARK_SOURCE_DATE,
                          sourceUrl: matchedRow.sourceUrl,
                          confidence: matchedRow.confidence,
                        })
                      : null;
                    const isActive = idx === highlightedIdx;
                    return (
                      <li
                        key={`${entry.city}-${entry.countryCode}-${idx}`}
                        role="option"
                        aria-selected={isActive}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectSuggestion(entry);
                        }}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer transition ${
                          isActive ? 'bg-[#D4AF37]/15 text-white' : 'hover:bg-white/[0.06] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                          <span className="font-semibold text-white truncate">{entry.city}</span>
                          <span className="text-zinc-400 truncate">{entry.country}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                            isPlanLocked
                              ? 'bg-[#D4AF37]/10 text-[#D4AF37] border-[#D4AF37]/40'
                              : rowTruth?.color === 'green'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : rowTruth?.color === 'amber'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : rowTruth?.color === 'red'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-white/[0.04] text-zinc-300 border-white/10'
                          }`}
                        >
                          {isPlanLocked && matchedIdx !== undefined
                            ? `${getRequiredPlanForIndex(matchedIdx)}+`
                            : rowTruth
                            ? rowTruth.label
                            : 'AI Estimate'}
                        </span>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>

          <Button
            type="submit"
            disabled={searchingCity}
            variant="solidGold"
            className="uppercase tracking-wider min-h-[44px] shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            <span>
              {searchingCity
                ? isAr
                  ? 'جاري البحث...'
                  : 'Researching...'
                : isAr
                ? 'تقدير المدينة'
                : 'Lookup City Estimate'}
            </span>
          </Button>
        </form>

        {searchingCity && (
          <div className="text-xs font-mono text-[#D4AF37] bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-3 py-2 rounded-xl flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse shrink-0" />
            <span>
              {isAr
                ? 'جارٍ البحث عن بيانات المدينة وحفظها في قاعدة البيانات (بحد أقصى 30 ثانية)...'
                : 'Researching city benchmark and saving to database (max 30s)...'}
            </span>
          </div>
        )}

        {searchError && (
          <div className="text-xs font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
            {searchError}
          </div>
        )}

        {searchedCity && (
          <div className="p-4 rounded-xl bg-black/75 border border-white/15 space-y-2.5 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-white">
                  {searchedCity.city}, {searchedCity.country}
                </span>
                <span
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    searchedCity.isVerified
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  [{searchedCity.label}]
                </span>
                <span
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className="text-[11px] text-zinc-400"
                >
                  Confidence: {searchedCity.confidence} ({searchedCity.confidencePct}%)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSearchedCity(null)}
                className="text-zinc-400 hover:text-white p-1 cursor-pointer"
                aria-label="Dismiss searched city"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              dir="ltr"
              style={{ fontVariantNumeric: 'tabular-nums' }}
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-[11px]"
            >
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'سعر المتر²' : 'Price / m²'}</div>
                <div className="text-white font-bold">{formatPrice(searchedCity.pricePerSqmUSD, currentCurrency)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'العائد الإجمالي' : 'Est. Gross Yield'}</div>
                <div className="text-[#D4AF37] font-bold">{searchedCity.grossYield}%</div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'معدل الرسملة' : 'Est. Cap Rate'}</div>
                <div className="text-white font-bold">{searchedCity.avgCapRate}%</div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'ضريبة النقل' : 'Transfer Tax'}</div>
                <div className="text-zinc-200">{searchedCity.transferTax}%</div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'الأرباح الرأسمالية' : 'Capital Gains'}</div>
                <div className="text-zinc-200 truncate" title={searchedCity.capitalGainsTax}>
                  {searchedCity.capitalGainsTax}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10">
                <div className="text-zinc-500 text-[10px]">{isAr ? 'الإقامة / التأشيرة' : 'Residency / Visa'}</div>
                <div className="text-cyan-300 truncate">{searchedCity.goldenVisa}</div>
              </div>
            </div>
            <div className="text-[10px] text-zinc-400 flex items-center justify-between flex-wrap gap-2">
              <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>
                Source: {searchedCity.source} • Updated: {searchedCity.lastUpdated}
              </span>
              {!searchedCity.isVerified && (
                <span className="text-amber-300">
                  {isAr
                    ? 'تقدير أولي من مصادر عامة + ذكاء اصطناعي — تحقق محلياً من الإيجارات والضرائب قبل الاستثمار.'
                    : 'Public + AI screening estimate only — verify rents & taxes with local sources before investing.'}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pinned 10 Verified Cities Table */}
      <FadeInCard className="glass-panel overflow-hidden border border-white/[0.08] relative">
        {/* Mobile Stacked Cards (<768px) */}
        <div className="md:hidden divide-y divide-white/[0.08]">
          {visibleEntries.map(({ row }) => {
            const convertedPriceSqM = formatPrice(row.basePriceSqMUSD, currentCurrency);
            const goldenVisaDisplay = row.goldenVisaUSD
              ? formatPrice(row.goldenVisaUSD, currentCurrency, { compact: true })
              : 'N/A';
            const isTaxHaven = row.capitalGainsTax.includes('0%');
            const updatedDate = row.updatedDate || BENCHMARK_SOURCE_DATE;
            const truth = getBenchmarkTruthBadge({
              lastUpdated: updatedDate,
              sourceDate: updatedDate,
              sourceUrl: row.sourceUrl,
              confidence: row.confidence,
            });
            return (
              <div key={row.city} className="p-4 space-y-3 font-mono text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl shrink-0">{row.flag}</span>
                    <div className="min-w-0">
                      <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{row.city}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] ${
                            truth.color === 'green'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : truth.color === 'amber'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          [{truth.label}]
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {row.country}
                        {row.inflationPct != null ? ` • CPI ${row.inflationPct}%` : ''}
                      </div>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className="px-2.5 py-1 rounded bg-[#D4AF37]/15 text-[#D4AF37] font-bold shrink-0"
                  >
                    {row.avgGrossYield}%
                  </span>
                </div>

                <div
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className="grid grid-cols-2 gap-2.5 text-[11px] bg-white/[0.02] rounded-xl p-3 border border-white/[0.06]"
                >
                  <div>
                    <div className="text-zinc-500 text-[10px]">Price / m²</div>
                    <div className="text-white font-bold">{convertedPriceSqM}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[10px]">Rental YoY</div>
                    <div className="text-emerald-400 font-bold">+{row.rentalGrowthYoY}%</div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[10px]">Transfer Tax</div>
                    <div className={row.transferTaxPct > 10 ? 'text-rose-400 font-bold' : 'text-zinc-200'}>
                      {isLockedFreeUser ? '🔒 Starter' : `${row.transferTaxPct}%`}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[10px]">Golden Visa</div>
                    <div className="text-cyan-400 font-medium">
                      {isLockedFreeUser ? '🔒 Starter+' : goldenVisaDisplay}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-zinc-500 text-[10px]">Capital Gains Tax</div>
                    <div>
                      {isLockedFreeUser ? (
                        <span className="text-zinc-500">🔒 Locked (FREE)</span>
                      ) : isTaxHaven ? (
                        <span className="text-emerald-400 font-bold">0% TAX HAVEN</span>
                      ) : (
                        <span className="text-zinc-300">{row.capitalGainsTax}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className="text-[10px] text-zinc-500 truncate flex items-center justify-between gap-2"
                >
                  <span>
                    {row.taxSource || row.source || 'Official Registry'} • Updated {updatedDate}
                  </span>
                  {row.sourceUrl && /^https?:\/\//i.test(row.sourceUrl) && (
                    <a
                      href={row.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#D4AF37] hover:underline shrink-0 inline-flex items-center gap-1"
                    >
                      Source <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}

          {lockedEntries.map(({ row, idx }) => {
            const reqPlan = getRequiredPlanForIndex(idx);
            return (
              <div
                key={row.city}
                className="p-4 flex items-center justify-between gap-2 text-xs font-mono bg-white/[0.01]"
              >
                <span className="blur-[3px] opacity-45 select-none pointer-events-none">
                  {row.flag} {row.city} • {row.country}
                </span>
                <span className="px-2 py-0.5 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37] text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" />
                  {reqPlan}+
                </span>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block">
          <Table>
            <TableHeader className="bg-white/[0.04] border-b border-white/[0.08]">
              <TableRow className="hover:bg-transparent">
                <TableHead className="py-4 px-5 text-[11px]">
                  {isAr ? 'المدينة والسوق' : 'City & Market'}
                </TableHead>
                <TableHead className="py-4 px-5 text-[11px]">
                  {isAr ? `سعر المتر² (${currentCurrency})` : `Price / m² (${currentCurrency})`}
                </TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'العائد' : 'Gross Yield'}</TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'ضريبة النقل' : 'Transfer Tax'}</TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'الأرباح الرأسمالية' : 'Capital Gains Tax'}</TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'الإقامة الذهبية' : 'Golden Visa Tier'}</TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'نمو الإيجار' : 'Rental YoY'}</TableHead>
                <TableHead className="py-4 px-5 text-[11px]">{isAr ? 'المصدر والتحديث' : 'Source & Last Updated'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-white/[0.05] text-zinc-300">
              {visibleEntries.map(({ row }) => {
                const convertedPriceSqM = formatPrice(row.basePriceSqMUSD, currentCurrency);
                const goldenVisaDisplay = row.goldenVisaUSD
                  ? formatPrice(row.goldenVisaUSD, currentCurrency, { compact: true })
                  : 'N/A';

                const isTaxHaven = row.capitalGainsTax.includes('0%');
                const updatedDate = row.updatedDate || BENCHMARK_SOURCE_DATE;
                const truth = getBenchmarkTruthBadge({
                  lastUpdated: updatedDate,
                  sourceDate: updatedDate,
                  sourceUrl: row.sourceUrl,
                  confidence: row.confidence,
                });
                const taxVerified = row.taxVerifiedDate || updatedDate;

                return (
                  <TableRow
                    key={row.city}
                    className="hover:bg-white/[0.03] transition-colors duration-150 group"
                  >
                    <TableCell className="py-4 px-5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span className="text-lg">{row.flag}</span>
                        <div>
                          <div className="font-bold text-white group-hover:text-[#D4AF37] transition flex items-center gap-1.5">
                            <span>{row.city}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                                truth.color === 'green'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : truth.color === 'amber'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              [{truth.label}]
                            </span>
                          </div>
                          <div
                            dir="ltr"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                            className="text-[10px] text-zinc-400"
                          >
                            {row.country}
                            {row.inflationPct != null ? ` • CPI ${row.inflationPct}%` : ''}
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 whitespace-nowrap font-bold text-white text-sm"
                    >
                      {convertedPriceSqM}
                    </TableCell>

                    <TableCell className="py-4 px-5 whitespace-nowrap">
                      <span
                        dir="ltr"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                        className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] font-bold"
                      >
                        {row.avgGrossYield}%
                      </span>
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 whitespace-nowrap"
                    >
                      <span className={row.transferTaxPct > 10 ? 'text-rose-400 font-bold' : 'text-zinc-300'}>
                        {isLockedFreeUser ? '🔒 Starter' : `${row.transferTaxPct}%`}
                      </span>
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 whitespace-nowrap"
                    >
                      {isLockedFreeUser ? (
                        <span className="text-zinc-500">🔒 Locked (FREE)</span>
                      ) : isTaxHaven ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20">
                          0% TAX HAVEN
                        </span>
                      ) : (
                        <span className="text-zinc-400">{row.capitalGainsTax}</span>
                      )}
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 whitespace-nowrap text-cyan-400 font-medium"
                    >
                      {isLockedFreeUser ? '🔒 Starter+' : goldenVisaDisplay}
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 whitespace-nowrap text-emerald-400 font-bold"
                    >
                      +{row.rentalGrowthYoY}%
                    </TableCell>

                    <TableCell
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="py-4 px-5 text-[10px] font-mono text-zinc-400 max-w-[240px]"
                    >
                      <div
                        className="truncate text-zinc-300 flex items-center gap-1.5"
                        title={row.source || row.taxSource}
                      >
                        {row.sourceUrl && /^https?:\/\//i.test(row.sourceUrl) ? (
                          <a
                            href={row.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-[#D4AF37] hover:underline truncate inline-flex items-center gap-1"
                          >
                            <span className="truncate">{row.source || row.taxSource || 'Official Registry'}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span>{row.source || row.taxSource || 'Official Registry'}</span>
                        )}
                      </div>
                      <div className="text-zinc-500">
                        Updated: {updatedDate} • Tax Ref: {taxVerified}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}

              {lockedEntries.map(({ row, idx }) => {
                const reqPlan = getRequiredPlanForIndex(idx);
                return (
                  <TableRow key={row.city} className="bg-white/[0.01]">
                    <TableCell className="py-4 px-5 whitespace-nowrap">
                      <span className="blur-[3px] opacity-45 select-none pointer-events-none">
                        {row.flag} {row.city}
                      </span>
                    </TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">$--</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">--%</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">--%</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">LOCKED</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">LOCKED</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap blur-[3px] opacity-35 select-none">--%</TableCell>
                    <TableCell className="py-4 px-5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37] text-[10px] font-mono font-bold inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        {reqPlan}+
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {canToggleExpand && (
          <div className="px-5 py-3.5 bg-white/[0.02] border-t border-white/[0.08] flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllCities((prev) => !prev)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-black/70 hover:bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-mono font-bold text-[#D4AF37] transition cursor-pointer min-h-[44px]"
            >
              {showAllCities ? (
                <>
                  <span>{isAr ? 'عرض الـ 10 مدن الأساسية' : 'Show core 10 cities'}</span>
                  <ChevronUp className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>
                    {isAr
                      ? extraCachedCount > 0
                        ? `عرض كل المدن ▼ ${baseCityCount} (+${extraCachedCount} بحث)`
                        : `عرض كل المدن ▼ ${baseCityCount}`
                      : extraCachedCount > 0
                      ? `Show all cities ▼ ${baseCityCount} (+${extraCachedCount} searched)`
                      : `Show all cities ▼ ${baseCityCount}`}
                  </span>
                  <ChevronDown className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}

        <div
          className={`px-5 py-3 border-t text-[11px] font-mono flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            freshnessStats.freshCount > 0
              ? 'bg-emerald-500/[0.06] border-emerald-500/20 text-emerald-200/90'
              : 'bg-amber-500/[0.06] border-amber-500/20 text-amber-200/90'
          }`}
        >
          <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>
            Benchmark Reference Sources: Oman MoHUP, Dubai DLD/FTA, Abu Dhabi DMT, Saudi REGA/ZATCA, Qatar MOJ, IRS/FHFA, UK HMRC, Singapore URA/IRAS (Last Data Date: {freshnessStats.latestDate}{freshnessStats.freshCount === 0 ? ' — Aging/Stale, verify locally' : ` • ${freshnessStats.freshCount}/${baseCityCount} Fresh`}).
          </span>
          <span className={`font-bold shrink-0 ${freshnessStats.freshCount > 0 ? 'text-zinc-300' : 'text-amber-300'}`}>
            {isAr
              ? 'ليست نصيحة قانونية أو ضريبية — تحقق مع مستشار محلي مرخص.'
              : 'Not legal/tax advice. Verify rates with licensed local counsel.'}
          </span>
        </div>

        {!hasUnlimitedSearch && (
          <div className="p-4 bg-gradient-to-r from-black/90 via-zinc-900/95 to-black/90 border-t border-[#D4AF37]/30 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-200">
              <Lock className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>
                {isExpiredLocked
                  ? isAr
                    ? 'انتهت الباقة - جدد للمتابعة'
                    : 'Plan expired - Renew to continue'
                  : isAr
                  ? `باقتك الحالية (${effectiveMatrixPlan.toUpperCase()}) تعرض ${planVisibleLimit} مدن فقط. الترقية تفتح المزيد (Free 2 • Starter 4 • Pro 6 • Sovereign 8 • Custom 10 + بحث ${baseCityCount} سوقاً مرجعياً).`
                  : `Your ${effectiveMatrixPlan.toUpperCase()} plan shows ${planVisibleLimit} cities. Limits: Free 2 • Starter 4 • Professional 6 • Sovereign 8 • Custom 10 (+ search ${baseCityCount} base markets).`}
              </span>
            </div>
            {onOpenPricing && (
              <Button
                type="button"
                variant="solidGold"
                onClick={onOpenPricing}
                className="uppercase tracking-wider shrink-0"
              >
                <Zap className="w-3.5 h-3.5 fill-black" />
                <span>
                  {isExpiredLocked
                    ? isAr
                      ? 'جدد للمتابعة'
                      : 'Renew to continue'
                    : isAr
                    ? 'ترقية لفتح المزيد من المدن'
                    : 'Upgrade to unlock more cities'}
                </span>
              </Button>
            )}
          </div>
        )}
      </FadeInCard>
    </section>
  );
};
