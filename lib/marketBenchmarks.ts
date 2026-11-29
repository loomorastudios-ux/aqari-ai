// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.

export type BenchmarkConfidence = 'High' | 'Medium' | 'Low';
export type BenchmarkVerdict = 'Above' | 'Below' | 'In Range';

export const NO_BENCHMARK_MESSAGE =
  'No benchmark for this area yet. Analysis based on your inputs only.';

export interface MarketBenchmarkRecord {
  city: string;
  area: string;
  type: string;
  avgPricePerSqm: number;
  avgRentYield: number;
  source: string;
  lastUpdated: string;
  confidence: BenchmarkConfidence;
}

export type BenchmarkComparisonResult =
  | {
      available: true;
      isLivePrice: false;
      city: string;
      area: string;
      type: string;
      userPriceUSD: number;
      areaSqm: number | null;
      userPricePerSqm: number | null;
      benchmarkAvgPricePerSqm: number;
      differencePct: number | null;
      verdict: BenchmarkVerdict | null;
      userGrossYieldPct: number | null;
      benchmarkAvgRentYield: number;
      rentYieldDifferencePct: number | null;
      source: string;
      lastUpdated: string;
      confidence: BenchmarkConfidence;
      notice: string;
    }
  | {
      available: false;
      isLivePrice: false;
      city?: string;
      area?: string;
      type?: string;
      message: string;
    };

/**
 * Curated static area benchmarks (NO live pricing or live exchange claims).
 * Only entries explicitly provided from verified sources belong here;
 * additional areas are added/updated by Admins via action=adminUpdateBenchmark.
 */
export const CURATED_MARKET_BENCHMARKS: MarketBenchmarkRecord[] = [
  {
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    avgPricePerSqm: 1612,
    avgRentYield: 8.4,
    source: 'Dubizzle / Ministry of Housing / Property Finder',
    lastUpdated: '2026-11-01',
    confidence: 'Medium',
  },
];

export function normalizeBenchmarkText(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function benchmarkRecordKey(city: string, area: string, type: string): string {
  return `${normalizeBenchmarkText(city)}|${normalizeBenchmarkText(area)}|${normalizeBenchmarkText(type || 'Apartment')}`;
}

export function mergeMarketBenchmarks(
  base: MarketBenchmarkRecord[],
  overrides: MarketBenchmarkRecord[]
): MarketBenchmarkRecord[] {
  const byKey = new Map<string, MarketBenchmarkRecord>();
  for (const item of base) {
    if (!item?.city || !item?.area) continue;
    byKey.set(benchmarkRecordKey(item.city, item.area, item.type), { ...item });
  }
  for (const item of overrides) {
    if (!item?.city || !item?.area) continue;
    byKey.set(benchmarkRecordKey(item.city, item.area, item.type), { ...item });
  }
  return Array.from(byKey.values()).sort((a, b) =>
    `${a.city}|${a.area}|${a.type}`.localeCompare(`${b.city}|${b.area}|${b.type}`)
  );
}

/**
 * Strict lookup by city + area (and type when specified).
 * Never invents fallback prices for unmapped areas.
 */
export function findMarketBenchmark(
  benchmarks: MarketBenchmarkRecord[],
  query: { city?: string | null; area?: string | null; type?: string | null }
): MarketBenchmarkRecord | null {
  const normCity = normalizeBenchmarkText(query.city);
  const normArea = normalizeBenchmarkText(query.area);
  const normType = normalizeBenchmarkText(query.type);

  if (!normCity || !normArea) {
    return null;
  }

  const cityAreaMatches = benchmarks.filter(
    (b) =>
      normalizeBenchmarkText(b.city) === normCity &&
      normalizeBenchmarkText(b.area) === normArea
  );

  if (cityAreaMatches.length === 0) {
    return null;
  }

  if (normType && normType !== 'all') {
    const exactType = cityAreaMatches.find(
      (b) => normalizeBenchmarkText(b.type) === normType
    );
    return exactType || null;
  }

  const preferredApt = cityAreaMatches.find(
    (b) => normalizeBenchmarkText(b.type) === 'apartment'
  );
  return preferredApt || cityAreaMatches[0];
}

export function compareWithMarketBenchmark(params: {
  benchmark: MarketBenchmarkRecord | null;
  city?: string | null;
  area?: string | null;
  type?: string | null;
  priceUSD?: number | null;
  rentUSD?: number | null;
  grossYieldPct?: number | null;
  areaSqm?: number | null;
}): BenchmarkComparisonResult {
  const b = params.benchmark;
  if (!b) {
    return {
      available: false,
      isLivePrice: false,
      ...(params.city ? { city: String(params.city).trim() } : {}),
      ...(params.area ? { area: String(params.area).trim() } : {}),
      ...(params.type ? { type: String(params.type).trim() } : {}),
      message: NO_BENCHMARK_MESSAGE,
    };
  }

  const priceUSD = Number(params.priceUSD ?? 0);
  const areaSqmRaw = Number(params.areaSqm ?? 0);
  const hasValidArea = Number.isFinite(areaSqmRaw) && areaSqmRaw > 0;
  const hasValidPrice = Number.isFinite(priceUSD) && priceUSD > 0;

  const userPricePerSqm =
    hasValidArea && hasValidPrice ? Number((priceUSD / areaSqmRaw).toFixed(2)) : null;

  const differencePct =
    userPricePerSqm !== null && b.avgPricePerSqm > 0
      ? Number((((userPricePerSqm - b.avgPricePerSqm) / b.avgPricePerSqm) * 100).toFixed(1))
      : null;

  let verdict: BenchmarkVerdict | null = null;
  if (differencePct !== null) {
    if (differencePct > 5) verdict = 'Above';
    else if (differencePct < -5) verdict = 'Below';
    else verdict = 'In Range';
  }

  let userGrossYieldPct: number | null =
    typeof params.grossYieldPct === 'number' && Number.isFinite(params.grossYieldPct)
      ? Number(params.grossYieldPct.toFixed(2))
      : null;
  if (userGrossYieldPct === null && hasValidPrice && Number(params.rentUSD) > 0) {
    userGrossYieldPct = Number((((Number(params.rentUSD) * 12) / priceUSD) * 100).toFixed(2));
  }

  const rentYieldDifferencePct =
    userGrossYieldPct !== null && Number.isFinite(b.avgRentYield)
      ? Number((userGrossYieldPct - b.avgRentYield).toFixed(2))
      : null;

  const notice =
    userPricePerSqm !== null
      ? `Curated reference benchmark (not live market pricing). Source: ${b.source} | Date: ${b.lastUpdated}`
      : `Curated reference benchmark (not live market pricing). Enter property size (sqm) to compare your price/sqm against ${b.avgPricePerSqm.toLocaleString('en-US')}/sqm. Source: ${b.source} | Date: ${b.lastUpdated}`;

  return {
    available: true,
    isLivePrice: false,
    city: b.city,
    area: b.area,
    type: b.type,
    userPriceUSD: hasValidPrice ? priceUSD : 0,
    areaSqm: hasValidArea ? areaSqmRaw : null,
    userPricePerSqm,
    benchmarkAvgPricePerSqm: b.avgPricePerSqm,
    differencePct,
    verdict,
    userGrossYieldPct,
    benchmarkAvgRentYield: b.avgRentYield,
    rentYieldDifferencePct,
    source: b.source,
    lastUpdated: b.lastUpdated,
    confidence: b.confidence,
    notice,
  };
}
