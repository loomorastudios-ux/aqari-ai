// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import { getLiveCityBenchmarksFromDb, getRedisClient, isRedisConfigured } from './serverStore.js';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  BENCHMARK_SOURCE_NAME,
  type CityBenchmarkRecord,
} from './marketBenchmarks.js';

export interface LiveMarketCity {
  city: string;
  country: string;
  countryIso3: string;
  flag: string;
  code: string;
  timezone: string;
  price_per_m2: number;
  gross_yield: number;
  avg_cap_rate: number;
  transfer_tax: number;
  capital_gains_tax: string;
  golden_visa_tier: string;
  golden_visa_usd: number | null;
  foreign_ownership: string;
  rental_yoy: number;
  inflation_pct: number | null;
  benchmark_label: string;
  source: string;
  source_url: string;
  updated_date: string;
  confidence: 'Verified' | 'Estimated';
  data_type: 'Actual' | 'Estimated' | 'Demo';
  last_updated: number;
}

export interface LiveMacroData {
  us_10y_yield: number;
  us_2y_yield: number;
  yield_curve_bps: number;
  inflation_by_country: Record<string, { value: number; year: string }>;
  fx_rates: Record<string, number>;
}

export interface LiveMarketResponse {
  cities: LiveMarketCity[];
  macro: LiveMacroData;
  metrics: {
    markets_tracked: number;
    sovereign_spread_bps: number;
    muscat_vs_us10y_bps: number;
    tax_havens: string;
    prime_yield_spread: string;
    fx_usd_omr: number;
    fx_usd_aed: number;
    fx_usd_gbp: number;
    us_10y_yield: number;
    dubai_dld_index: number;
    dubai_dld_formula?: string;
    dubai_dld_source?: string;
    muscat_spread_formula?: string;
    muscat_spread_source?: string;
  };
  sources: string[];
  last_updated: number;
  last_synced_iso: string;
  last_synced_display: string;
  cache_ttl_hours: number;
  stale: boolean;
}

export interface MarketDataPayload {
  inflationPct: number | null;
  inflationYear: string | null;
  us10yYieldPct: number | null;
  us2yYieldPct: number | null;
  fxRateToUSD: number | null;
  currencyCode: string | null;
  liveMacroSources: string[];
  propertyFeedAvailable: false;
}

export interface MarketDataResult {
  available: boolean;
  source: string;
  timestamp: string | null;
  cached?: boolean;
  city: string;
  country: string;
  notice: string;
  data: MarketDataPayload | null;
}

export const MARKET_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24 hours
export const MARKET_CACHE_TTL_MS = MARKET_CACHE_TTL_SECONDS * 1000;
const CACHE_TTL_MS = MARKET_CACHE_TTL_MS;

let cachedMarketResponse: LiveMarketResponse | null = null;
let cachedAt = 0;

const memoryCityMarketCache = new Map<string, { expiresAt: number; value: MarketDataResult }>();

const TRACKED_MACRO_CITY_MAP: Record<
  string,
  { city: string; country: string; countryIso3: string; currencyCode: string }
> = Object.fromEntries(
  BENCHMARKS.map((b) => [
    b.city.toLowerCase(),
    {
      city: b.city,
      country: b.country,
      countryIso3: b.countryIso3,
      currencyCode: b.currency,
    },
  ])
);

async function fetchWorldBankInflation(): Promise<Record<string, { value: number; year: string }>> {
  const result: Record<string, { value: number; year: string }> = {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      'https://api.worldbank.org/v2/country/USA;ARE;GBR;SGP;SAU;OMN/indicator/FP.CPI.TOTL.ZG?format=json&mrnev=1',
      { signal: controller.signal }
    );
    if (!res.ok) return result;
    const json = await res.json();
    const rows = Array.isArray(json) && Array.isArray(json[1]) ? json[1] : [];
    for (const row of rows) {
      const iso3 = row?.countryiso3code;
      const val = row?.value;
      const yr = row?.date;
      if (iso3 && typeof val === 'number') {
        result[iso3] = { value: Number(val.toFixed(2)), year: String(yr || '') };
      }
    }
  } finally {
    clearTimeout(timer);
  }
  return result;
}

async function fetchFredSeriesLatest(seriesId: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.trim().split('\n');
    for (let i = lines.length - 1; i >= 1; i--) {
      const parts = lines[i].split(',');
      const num = parseFloat(parts[1]);
      if (Number.isFinite(num)) {
        return Number(num.toFixed(2));
      }
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchExchangeRates(): Promise<Record<string, number> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch('https://api.exchangerate-api.com/v4/latest/USD', {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    const r = json?.rates;
    if (!r) return null;
    return {
      USD: 1,
      OMR: Number((r.OMR || 0.385).toFixed(4)),
      AED: Number((r.AED || 3.6725).toFixed(4)),
      SAR: Number((r.SAR || 3.75).toFixed(4)),
      GBP: Number((r.GBP || 0.79).toFixed(4)),
      SGD: Number((r.SGD || 1.34).toFixed(4)),
    };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeMarketCacheKey(city: string, country?: string): string {
  const c1 = String(city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  const c2 = String(country || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  return `aqari:market_cache:v1:${c1 || 'unknown'}:${c2 || 'any'}`;
}

async function readMarketCityCache(redisKey: string): Promise<MarketDataResult | null> {
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      const raw = await redis.get<string>(redisKey);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object' && typeof parsed.available === 'boolean') {
          return { ...(parsed as MarketDataResult), cached: true };
        }
      }
    } catch {
      // Fall through to memory cache check cleanly
    }
  }
  const mem = memoryCityMarketCache.get(redisKey);
  if (mem && mem.expiresAt > Date.now()) {
    return { ...mem.value, cached: true };
  }
  return null;
}

async function writeMarketCityCache(redisKey: string, value: MarketDataResult): Promise<void> {
  const stored: MarketDataResult = { ...value, cached: false };
  memoryCityMarketCache.set(redisKey, {
    expiresAt: Date.now() + MARKET_CACHE_TTL_MS,
    value: stored,
  });
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.set(redisKey, JSON.stringify(stored), { ex: MARKET_CACHE_TTL_SECONDS });
    } catch {
      // Non-fatal cache write failure
    }
  }
}

/**
 * Honest city-level market data lookup with 24-hour Redis cache.
 * - Only returns real live macro/FX feeds from World Bank / FRED / ExchangeRate-API when available for tracked markets.
 * - NEVER returns hardcoded fake property prices/yields or invented city metrics.
 * - If unavailable, returns { available: false, source: 'none', timestamp: null, data: null }.
 */
export async function getMarketData(
  city: string,
  country?: string,
  options?: {
    forceRefresh?: boolean;
    disableLiveFetch?: boolean;
  }
): Promise<MarketDataResult> {
  const cleanCity = String(city || '').trim() || 'Unknown';
  const cleanCountry = String(country || '').trim() || 'Unknown';
  const cacheKey = normalizeMarketCacheKey(cleanCity, cleanCountry);

  if (!options?.forceRefresh) {
    const cached = await readMarketCityCache(cacheKey);
    if (cached) {
      console.log(`[MARKET_CACHE_HIT] key=${cacheKey} available=${cached.available}`);
      return cached;
    }
  }

  console.log(`[MARKET_CACHE_MISS] key=${cacheKey}`);

  const unavailableResult: MarketDataResult = {
    available: false,
    source: 'none',
    timestamp: null,
    cached: false,
    city: cleanCity,
    country: cleanCountry,
    notice: 'Market data not available for this city - analysis based on your inputs only',
    data: null,
  };

  const disableFetch =
    Boolean(options?.disableLiveFetch) ||
    process.env.AQARI_DISABLE_LIVE_MARKET_FETCH === 'true';

  const tracked = TRACKED_MACRO_CITY_MAP[cleanCity.toLowerCase()];
  if (!tracked || disableFetch) {
    await writeMarketCityCache(cacheKey, unavailableResult);
    return unavailableResult;
  }

  const [wbRes, dgs10Res, dgs2Res, fxRes] = await Promise.allSettled([
    fetchWorldBankInflation(),
    fetchFredSeriesLatest('DGS10'),
    fetchFredSeriesLatest('DGS2'),
    fetchExchangeRates(),
  ]);

  const inflationMap = wbRes.status === 'fulfilled' ? wbRes.value : {};
  const wbEntry = inflationMap[tracked.countryIso3];
  const dgs10 = dgs10Res.status === 'fulfilled' ? dgs10Res.value : null;
  const dgs2 = dgs2Res.status === 'fulfilled' ? dgs2Res.value : null;
  const fxRates = fxRes.status === 'fulfilled' ? fxRes.value : null;
  const fxVal =
    fxRates && typeof fxRates[tracked.currencyCode] === 'number'
      ? fxRates[tracked.currencyCode]
      : tracked.currencyCode === 'USD' && fxRates
      ? 1
      : null;

  const liveSources: string[] = [];
  if (wbEntry) liveSources.push(`World Bank CPI (${tracked.countryIso3})`);
  if (dgs10 !== null || dgs2 !== null) liveSources.push('FRED US Treasury');
  if (fxVal !== null) liveSources.push('ExchangeRate-API');

  if (liveSources.length === 0) {
    await writeMarketCityCache(cacheKey, unavailableResult);
    return unavailableResult;
  }

  const nowIso = new Date().toISOString();
  const sourceLabel = `${liveSources.join(' + ')} (Macro only; no live local property price/rent feed)`;

  const realResult: MarketDataResult = {
    available: true,
    source: sourceLabel,
    timestamp: nowIso,
    cached: false,
    city: tracked.city,
    country: cleanCountry !== 'Unknown' ? cleanCountry : tracked.country,
    notice: `Source: ${sourceLabel} | Updated: ${nowIso}`,
    data: {
      inflationPct: wbEntry ? wbEntry.value : null,
      inflationYear: wbEntry ? wbEntry.year : null,
      us10yYieldPct: dgs10,
      us2yYieldPct: dgs2,
      fxRateToUSD: fxVal,
      currencyCode: tracked.currencyCode,
      liveMacroSources: liveSources,
      propertyFeedAvailable: false,
    },
  };

  await writeMarketCityCache(cacheKey, realResult);
  return realResult;
}

function buildResponse(params: {
  now: number;
  inflation: Record<string, { value: number; year: string }>;
  dgs10: number;
  dgs2: number;
  fxRates: Record<string, number>;
  stale: boolean;
  benchmarks?: CityBenchmarkRecord[];
}): LiveMarketResponse {
  const sourceBenchmarks =
    Array.isArray(params.benchmarks) && params.benchmarks.length > 0 ? params.benchmarks : BENCHMARKS;
  const cities: LiveMarketCity[] = sourceBenchmarks.map((b) => ({
    city: b.city,
    country: b.country,
    countryIso3: b.countryIso3,
    flag: b.flag,
    code: b.code,
    timezone: b.timezone,
    price_per_m2: b.pricePerSqmUSD,
    gross_yield: b.grossYield,
    avg_cap_rate: b.avgCapRate,
    transfer_tax: b.transferTax,
    capital_gains_tax: b.capitalGainsTax,
    golden_visa_tier: b.goldenVisa,
    golden_visa_usd: b.goldenVisaUSD,
    foreign_ownership: b.foreignOwnership,
    rental_yoy: b.rentalGrowthYoY,
    inflation_pct: params.inflation[b.countryIso3]?.value ?? null,
    benchmark_label: `Cap Rate ${b.avgCapRate}% (Benchmark - ${b.lastUpdated})`,
    source: b.source,
    source_url: b.sourceUrl,
    updated_date: b.lastUpdated,
    confidence: b.confidence,
    data_type: b.confidence === 'Verified' ? 'Actual' : 'Estimated',
    last_updated: params.now,
  }));

  const muscatCity = cities.find((c) => c.city === 'Muscat');
  const dubaiCity = cities.find((c) => c.city === 'Dubai');
  const londonCity = cities.find((c) => c.city === 'London');
  const muscatYield = muscatCity?.gross_yield || 8.4;
  const londonYield = londonCity?.gross_yield || 4.8;
  const dubaiPriceSqm = dubaiCity?.price_per_m2 || 4120;
  const dubaiRentYoy = dubaiCity?.rental_yoy || 11.5;

  const spreadBps = Math.round((muscatYield - londonYield) * 100);
  const muscatVsUs10yBps = Math.round((muscatYield - params.dgs10) * 100);
  const yieldCurveBps = Math.round((params.dgs10 - params.dgs2) * 100);
  const computedDubaiIndex = Number(((dubaiPriceSqm / 25 + dubaiRentYoy)).toFixed(1));
  const iso = new Date(params.now).toISOString();
  const display = new Date(params.now).toUTCString().replace(' GMT', ' UTC');

  return {
    cities,
    macro: {
      us_10y_yield: params.dgs10,
      us_2y_yield: params.dgs2,
      yield_curve_bps: yieldCurveBps,
      inflation_by_country: params.inflation,
      fx_rates: params.fxRates,
    },
    metrics: {
      markets_tracked: cities.length,
      sovereign_spread_bps: spreadBps,
      muscat_vs_us10y_bps: muscatVsUs10yBps,
      tax_havens: 'Oman & UAE (0% CGT)',
      prime_yield_spread: `${muscatYield}% vs ${londonYield}%`,
      fx_usd_omr: params.fxRates.OMR || 0.385,
      fx_usd_aed: params.fxRates.AED || 3.6725,
      fx_usd_gbp: params.fxRates.GBP || 0.79,
      us_10y_yield: params.dgs10,
      dubai_dld_index: computedDubaiIndex,
      dubai_dld_formula: `(Dubai $/m² ${dubaiPriceSqm} / 25) + YoY ${dubaiRentYoy}%`,
      dubai_dld_source: dubaiCity?.source || BENCHMARK_SOURCE_NAME,
      muscat_spread_formula: `(Muscat Yield ${muscatYield}% - FRED US10Y ${params.dgs10}%) × 100`,
      muscat_spread_source: `FRED (DGS10) + ${muscatCity?.source || BENCHMARK_SOURCE_DATE}`,
    },
    sources: [
      'World Bank (Live Macro)',
      'FRED (Live Rates)',
      'ExchangeRate-API (Live FX)',
      `City Benchmarks: Verified Reports (${BENCHMARK_SOURCE_DATE})`,
    ],
    last_updated: params.now,
    last_synced_iso: iso,
    last_synced_display: display,
    cache_ttl_hours: 24,
    stale: params.stale,
  };
}

export function getDeterministicMarketData(
  now = Date.now(),
  benchmarks?: CityBenchmarkRecord[]
): LiveMarketResponse {
  if (cachedMarketResponse && !benchmarks) {
    return cachedMarketResponse;
  }
  return buildResponse({
    now,
    inflation: {
      OMN: { value: 1.1, year: '2025' },
      ARE: { value: 2.0, year: '2025' },
      SAU: { value: 1.8, year: '2025' },
      QAT: { value: 1.4, year: '2025' },
      USA: { value: 2.8, year: '2025' },
      GBR: { value: 2.5, year: '2025' },
      SGP: { value: 2.3, year: '2025' },
    },
    dgs10: 4.28,
    dgs2: 4.12,
    fxRates: {
      USD: 1,
      OMR: 0.385,
      AED: 3.6725,
      SAR: 3.75,
      QAR: 3.64,
      GBP: 0.79,
      SGD: 1.34,
    },
    stale: true,
    benchmarks,
  });
}

export async function getLiveMarketDataWithCache(forceRefresh = false): Promise<LiveMarketResponse> {
  const now = Date.now();
  const liveBenchmarks = await getLiveCityBenchmarksFromDb().catch(() => BENCHMARKS);
  if (!forceRefresh && cachedMarketResponse && now - cachedAt < CACHE_TTL_MS) {
    return {
      ...cachedMarketResponse,
      cities: buildResponse({
        now: cachedMarketResponse.last_updated || now,
        inflation: cachedMarketResponse.macro.inflation_by_country,
        dgs10: cachedMarketResponse.macro.us_10y_yield,
        dgs2: cachedMarketResponse.macro.us_2y_yield,
        fxRates: cachedMarketResponse.macro.fx_rates,
        stale: cachedMarketResponse.stale,
        benchmarks: liveBenchmarks,
      }).cities,
    };
  }

  const redisGlobalKey = 'aqari:market_cache:v1:global_live_response';
  if (!forceRefresh && isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      const raw = await redis.get<string>(redisGlobalKey);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && Array.isArray(parsed.cities) && parsed.cities.length > 0 && parsed.macro) {
          const rebuilt = buildResponse({
            now: Number(parsed.last_updated || now),
            inflation: parsed.macro.inflation_by_country || {},
            dgs10: Number(parsed.macro.us_10y_yield || 4.28),
            dgs2: Number(parsed.macro.us_2y_yield || 4.12),
            fxRates: parsed.macro.fx_rates || { USD: 1, OMR: 0.385, AED: 3.6725, GBP: 0.79 },
            stale: Boolean(parsed.stale),
            benchmarks: liveBenchmarks,
          });
          cachedMarketResponse = rebuilt;
          cachedAt = Number(parsed.last_updated || now);
          return cachedMarketResponse;
        }
      }
    } catch {
      // Ignore Redis cache error and fetch live macro
    }
  }

  const [wbRes, dgs10Res, dgs2Res, fxRes] = await Promise.allSettled([
    fetchWorldBankInflation(),
    fetchFredSeriesLatest('DGS10'),
    fetchFredSeriesLatest('DGS2'),
    fetchExchangeRates(),
  ]);

  const anySuccess =
    (wbRes.status === 'fulfilled' && Object.keys(wbRes.value).length > 0) ||
    (dgs10Res.status === 'fulfilled' && dgs10Res.value !== null) ||
    (fxRes.status === 'fulfilled' && fxRes.value !== null);

  if (!anySuccess && cachedMarketResponse) {
    return buildResponse({
      now: cachedMarketResponse.last_updated || now,
      inflation: cachedMarketResponse.macro.inflation_by_country,
      dgs10: cachedMarketResponse.macro.us_10y_yield,
      dgs2: cachedMarketResponse.macro.us_2y_yield,
      fxRates: cachedMarketResponse.macro.fx_rates,
      stale: true,
      benchmarks: liveBenchmarks,
    });
  }

  const fallback = getDeterministicMarketData(now, liveBenchmarks);
  const inflation =
    wbRes.status === 'fulfilled' && Object.keys(wbRes.value).length > 0
      ? { ...fallback.macro.inflation_by_country, ...wbRes.value }
      : cachedMarketResponse?.macro.inflation_by_country || fallback.macro.inflation_by_country;

  const dgs10 =
    dgs10Res.status === 'fulfilled' && dgs10Res.value !== null
      ? dgs10Res.value
      : cachedMarketResponse?.macro.us_10y_yield || fallback.macro.us_10y_yield;

  const dgs2 =
    dgs2Res.status === 'fulfilled' && dgs2Res.value !== null
      ? dgs2Res.value
      : cachedMarketResponse?.macro.us_2y_yield || fallback.macro.us_2y_yield;

  const fxRates =
    fxRes.status === 'fulfilled' && fxRes.value !== null
      ? fxRes.value
      : cachedMarketResponse?.macro.fx_rates || fallback.macro.fx_rates;

  const built = buildResponse({
    now,
    inflation,
    dgs10,
    dgs2,
    fxRates,
    stale: !anySuccess,
    benchmarks: liveBenchmarks,
  });

  cachedMarketResponse = built;
  cachedAt = now;

  if (anySuccess && isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.set(redisGlobalKey, JSON.stringify(built), { ex: MARKET_CACHE_TTL_SECONDS });
    } catch {
      // Ignore cache error
    }
  }

  return built;
}

export async function clearMarketDataCache(city?: string, country?: string): Promise<void> {
  cachedMarketResponse = null;
  cachedAt = 0;
  memoryCityMarketCache.clear();
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      const keysToDelete = ['aqari:market_cache:v1:global_live_response'];
      if (city) {
        keysToDelete.push(normalizeMarketCacheKey(city, country));
      }
      await Promise.all(keysToDelete.map((k) => redis.del(k).catch(() => 0)));
    } catch {
      // Ignore cache clear failure
    }
  }
}


