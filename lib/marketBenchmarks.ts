// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import { calculateUnderwriting } from './underwriting.js';

export type BenchmarkConfidence = 'High' | 'Medium' | 'Low';
export type BenchmarkDataConfidence = 'Verified' | 'Estimated';
export type BenchmarkStatus = 'Live' | 'Pending Review' | 'Needs Review';
export type BenchmarkVerdict = 'Above' | 'Below' | 'In Range';
export type BenchmarkFreshnessTier = 'fresh' | 'verify' | 'stale';

export const NO_BENCHMARK_MESSAGE =
  'No benchmark for this area yet. Analysis based on your inputs only.';

export const NO_CITY_BENCHMARK_MESSAGE =
  'No city benchmark available yet. Analysis based on your inputs only.';

export const VALUATION_DISCLAIMER =
  'Investment analysis from your inputs, not an official valuation.';

export const BENCHMARK_SOURCE_NAME =
  'Public market reports / Official Land Registries / Numbeo / Global Property Guide';
export const BENCHMARK_SOURCE_DATE = '2026-12-07';

export interface CityBenchmarkRecord {
  country: string;
  countryCode: string;
  countryIso3: string;
  city: string;
  flag: string;
  code: string;
  timezone: string;
  pricePerSqmUSD: number;
  grossYield: number;
  avgCapRate: number;
  avgRentYield: number;
  transferTax: number;
  capitalGainsTax: string;
  goldenVisa: string;
  goldenVisaUSD: number | null;
  rentalGrowthYoY: number;
  annualAppreciationPct: number;
  benchmarkInflationPct: number;
  foreignOwnership: string;
  taxSource: string;
  source: string;
  sourceUrl: string;
  sourceName: string;
  sourceDate: string;
  lastUpdated: string;
  confidence: BenchmarkDataConfidence;
  status: BenchmarkStatus;
  stale?: boolean;
  currency: string;
}

export const BENCHMARKS: CityBenchmarkRecord[] = [
  {
    country: 'Oman',
    countryCode: 'OM',
    countryIso3: 'OMN',
    city: 'Muscat',
    flag: '🇴🇲',
    code: 'MCT',
    timezone: 'Asia/Muscat',
    pricePerSqmUSD: 1612,
    grossYield: 8.4,
    avgCapRate: 7.4,
    avgRentYield: 8.4,
    transferTax: 3.0,
    capitalGainsTax: '0% (Tax-Free)',
    goldenVisa: '$650K',
    goldenVisaUSD: 650000,
    rentalGrowthYoY: 7.2,
    annualAppreciationPct: 3.5,
    benchmarkInflationPct: 1.1,
    foreignOwnership: '100% Freehold in ITC Zones',
    taxSource: 'Oman MoHUP / Royal Decree 29/2018 (ITC)',
    source: 'Oman MoHUP / NCSI / Global Property Guide',
    sourceUrl: 'https://www.mohup.gov.om/',
    sourceName: 'Oman MoHUP / NCSI / Global Property Guide',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'OMR',
  },
  {
    country: 'UAE',
    countryCode: 'AE',
    countryIso3: 'ARE',
    city: 'Dubai',
    flag: '🇦🇪',
    code: 'DXB',
    timezone: 'Asia/Dubai',
    pricePerSqmUSD: 4120,
    grossYield: 8.8,
    avgCapRate: 7.1,
    avgRentYield: 8.8,
    transferTax: 4.0,
    capitalGainsTax: '0% (Tax-Free)',
    goldenVisa: '$545K',
    goldenVisaUSD: 545000,
    rentalGrowthYoY: 11.5,
    annualAppreciationPct: 5.2,
    benchmarkInflationPct: 2.0,
    foreignOwnership: '100% Freehold Designated Areas',
    taxSource: 'Dubai Land Department (DLD) & UAE FTA',
    source: 'Dubai Land Department (DLD) / FTA / Property Monitor',
    sourceUrl: 'https://dubailand.gov.ae/',
    sourceName: 'Dubai Land Department (DLD) / FTA / Property Monitor',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'AED',
  },
  {
    country: 'UAE',
    countryCode: 'AE',
    countryIso3: 'ARE',
    city: 'Abu Dhabi',
    flag: '🇦🇪',
    code: 'AUH',
    timezone: 'Asia/Dubai',
    pricePerSqmUSD: 3450,
    grossYield: 7.6,
    avgCapRate: 6.5,
    avgRentYield: 7.6,
    transferTax: 2.0,
    capitalGainsTax: '0% (Tax-Free)',
    goldenVisa: '$545K',
    goldenVisaUSD: 545000,
    rentalGrowthYoY: 8.1,
    annualAppreciationPct: 3.8,
    benchmarkInflationPct: 2.0,
    foreignOwnership: '100% Freehold Investment Zones',
    taxSource: 'Abu Dhabi DMT & UAE FTA',
    source: 'Abu Dhabi DMT / DARI / UAE FTA',
    sourceUrl: 'https://www.dmt.gov.ae/',
    sourceName: 'Abu Dhabi DMT / DARI / UAE FTA',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'AED',
  },
  {
    country: 'Saudi Arabia',
    countryCode: 'SA',
    countryIso3: 'SAU',
    city: 'Riyadh',
    flag: '🇸🇦',
    code: 'RUH',
    timezone: 'Asia/Riyadh',
    pricePerSqmUSD: 2250,
    grossYield: 8.8,
    avgCapRate: 7.5,
    avgRentYield: 8.8,
    transferTax: 5.0,
    capitalGainsTax: '0% for Individuals',
    goldenVisa: '$1.06M',
    goldenVisaUSD: 1060000,
    rentalGrowthYoY: 14.8,
    annualAppreciationPct: 6.5,
    benchmarkInflationPct: 1.8,
    foreignOwnership: 'Foreign Freehold via REGA Approval',
    taxSource: 'Saudi REGA / ZATCA RETT',
    source: 'Saudi REGA / ZATCA / GASTAT',
    sourceUrl: 'https://rega.gov.sa/',
    sourceName: 'Saudi REGA / ZATCA / GASTAT',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'SAR',
  },
  {
    country: 'Saudi Arabia',
    countryCode: 'SA',
    countryIso3: 'SAU',
    city: 'Jeddah',
    flag: '🇸🇦',
    code: 'JED',
    timezone: 'Asia/Riyadh',
    pricePerSqmUSD: 1920,
    grossYield: 8.1,
    avgCapRate: 6.9,
    avgRentYield: 8.1,
    transferTax: 5.0,
    capitalGainsTax: '0% for Individuals',
    goldenVisa: '$1.06M',
    goldenVisaUSD: 1060000,
    rentalGrowthYoY: 9.2,
    annualAppreciationPct: 4.2,
    benchmarkInflationPct: 1.8,
    foreignOwnership: 'Foreign Freehold via REGA Approval',
    taxSource: 'Saudi REGA / ZATCA RETT',
    source: 'Saudi REGA / ZATCA / Knight Frank KSA',
    sourceUrl: 'https://rega.gov.sa/',
    sourceName: 'Saudi REGA / ZATCA / Knight Frank KSA',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'SAR',
  },
  {
    country: 'Qatar',
    countryCode: 'QA',
    countryIso3: 'QAT',
    city: 'Doha',
    flag: '🇶🇦',
    code: 'DOH',
    timezone: 'Asia/Qatar',
    pricePerSqmUSD: 3680,
    grossYield: 7.2,
    avgCapRate: 6.2,
    avgRentYield: 7.2,
    transferTax: 0.25,
    capitalGainsTax: '0% for Individuals',
    goldenVisa: '$1M',
    goldenVisaUSD: 1000000,
    rentalGrowthYoY: 5.4,
    annualAppreciationPct: 3.0,
    benchmarkInflationPct: 1.4,
    foreignOwnership: '100% Freehold Designated Zones',
    taxSource: 'Qatar Ministry of Justice Registry',
    source: 'Qatar MOJ Real Estate Registry / Cushman',
    sourceUrl: 'https://www.moj.gov.qa/',
    sourceName: 'Qatar MOJ Real Estate Registry / Cushman',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'QAR',
  },
  {
    country: 'United Kingdom',
    countryCode: 'GB',
    countryIso3: 'GBR',
    city: 'London',
    flag: '🇬🇧',
    code: 'LON',
    timezone: 'Europe/London',
    pricePerSqmUSD: 14200,
    grossYield: 4.8,
    avgCapRate: 4.1,
    avgRentYield: 4.8,
    transferTax: 7.5,
    capitalGainsTax: '18%-28% Non-Resident',
    goldenVisa: 'None',
    goldenVisaUSD: null,
    rentalGrowthYoY: 5.8,
    annualAppreciationPct: 3.2,
    benchmarkInflationPct: 2.5,
    foreignOwnership: 'Freehold & Leasehold Open',
    taxSource: 'UK HMRC SDLT & Non-Resident CGT',
    source: 'UK HMRC / HM Land Registry / ONS',
    sourceUrl: 'https://www.gov.uk/government/organisations/hm-land-registry',
    sourceName: 'UK HMRC / HM Land Registry / ONS',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'GBP',
  },
  {
    country: 'United States',
    countryCode: 'US',
    countryIso3: 'USA',
    city: 'New York',
    flag: '🇺🇸',
    code: 'NYC',
    timezone: 'America/New_York',
    pricePerSqmUSD: 16800,
    grossYield: 4.6,
    avgCapRate: 4.2,
    avgRentYield: 4.6,
    transferTax: 2.8,
    capitalGainsTax: '15%-20% Fed + NY State',
    goldenVisa: '$800K',
    goldenVisaUSD: 800000,
    rentalGrowthYoY: 4.9,
    annualAppreciationPct: 3.6,
    benchmarkInflationPct: 2.8,
    foreignOwnership: '100% Freehold / Condo / Co-op',
    taxSource: 'IRS / NYC DOF / NYS Tax',
    source: 'IRS / FHFA / NYC Dept. of Finance',
    sourceUrl: 'https://www.fhfa.gov/',
    sourceName: 'IRS / FHFA / NYC Dept. of Finance',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'USD',
  },
  {
    country: 'United States',
    countryCode: 'US',
    countryIso3: 'USA',
    city: 'Miami',
    flag: '🇺🇸',
    code: 'MIA',
    timezone: 'America/New_York',
    pricePerSqmUSD: 8400,
    grossYield: 6.7,
    avgCapRate: 5.4,
    avgRentYield: 6.7,
    transferTax: 1.5,
    capitalGainsTax: '15%-20% Fed / 0% FL State',
    goldenVisa: '$800K',
    goldenVisaUSD: 800000,
    rentalGrowthYoY: 6.4,
    annualAppreciationPct: 4.8,
    benchmarkInflationPct: 2.8,
    foreignOwnership: '100% Freehold Worldwide',
    taxSource: 'Florida DOR / IRS FIRPTA',
    source: 'IRS / FHFA / Florida Dept. of Revenue',
    sourceUrl: 'https://www.fhfa.gov/',
    sourceName: 'IRS / FHFA / Florida Dept. of Revenue',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'USD',
  },
  {
    country: 'Singapore',
    countryCode: 'SG',
    countryIso3: 'SGP',
    city: 'Singapore',
    flag: '🇸🇬',
    code: 'SIN',
    timezone: 'Asia/Singapore',
    pricePerSqmUSD: 18400,
    grossYield: 3.9,
    avgCapRate: 3.3,
    avgRentYield: 3.9,
    transferTax: 60.0,
    capitalGainsTax: '0% (Long-term >3Y SSD)',
    goldenVisa: '$1.85M',
    goldenVisaUSD: 1850000,
    rentalGrowthYoY: 4.2,
    annualAppreciationPct: 3.4,
    benchmarkInflationPct: 2.3,
    foreignOwnership: 'Non-Landed Condos (60% Foreign ABSD)',
    taxSource: 'IRAS ABSD Schedule & URA REALIS',
    source: 'Singapore IRAS / URA REALIS',
    sourceUrl: 'https://www.iras.gov.sg/',
    sourceName: 'Singapore IRAS / URA REALIS',
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency: 'SGD',
  },
];

export function parseBenchmarkCapitalGainsPct(capitalGainsTax?: string | null): number {
  const raw = String(capitalGainsTax || '').trim();
  if (!raw || /^0%/.test(raw) || /tax-free/i.test(raw)) return 0;
  const rangeMatch = /(\d+(?:\.\d+)?)\s*%?\s*[-–]\s*(\d+(?:\.\d+)?)\s*%/.exec(raw);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return Number(((low + high) / 2).toFixed(1));
    }
  }
  const singleMatch = /(\d+(?:\.\d+)?)\s*%/.exec(raw);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    if (Number.isFinite(val)) return val;
  }
  return 0;
}

export interface CityBenchmarkIrrDefaults {
  city: string;
  country: string;
  pricePerSqmUSD: number;
  grossYieldPct: number;
  transferTaxPct: number;
  capitalGainsTaxPct: number;
  capitalGainsTaxLabel: string;
  taxSource: string;
  rentGrowthPct: number;
  rentGrowthSource: string;
  annualAppreciationPct: number;
  appreciationSource: string;
  sourceName: string;
  sourceUrl: string;
  lastUpdated: string;
}

export function getCityBenchmarkIrrDefaults(
  cityBenchmark: CityBenchmarkRecord,
  liveInflationEntry?: { value: number; year?: string } | null
): CityBenchmarkIrrDefaults {
  const hasLiveInflation =
    Boolean(liveInflationEntry) &&
    typeof liveInflationEntry?.value === 'number' &&
    Number.isFinite(liveInflationEntry.value);
  const rentGrowthPct = hasLiveInflation
    ? Number(liveInflationEntry!.value.toFixed(2))
    : cityBenchmark.benchmarkInflationPct;
  const rentGrowthSource = hasLiveInflation
    ? `World Bank CPI ${liveInflationEntry?.year || ''} (${cityBenchmark.countryIso3})`
    : `World Bank / ${cityBenchmark.sourceName} CPI Benchmark`;

  return {
    city: cityBenchmark.city,
    country: cityBenchmark.country,
    pricePerSqmUSD: cityBenchmark.pricePerSqmUSD,
    grossYieldPct: cityBenchmark.grossYield,
    transferTaxPct: cityBenchmark.transferTax,
    capitalGainsTaxPct: parseBenchmarkCapitalGainsPct(cityBenchmark.capitalGainsTax),
    capitalGainsTaxLabel: cityBenchmark.capitalGainsTax,
    taxSource: cityBenchmark.taxSource,
    rentGrowthPct,
    rentGrowthSource,
    annualAppreciationPct: cityBenchmark.annualAppreciationPct,
    appreciationSource: `${cityBenchmark.sourceName} (${cityBenchmark.lastUpdated || BENCHMARK_SOURCE_DATE})`,
    sourceName: cityBenchmark.sourceName || cityBenchmark.source,
    sourceUrl: cityBenchmark.sourceUrl,
    lastUpdated: cityBenchmark.lastUpdated || cityBenchmark.sourceDate || BENCHMARK_SOURCE_DATE,
  };
}

export interface BenchmarkFreshnessResult {
  lastUpdated: string;
  ageDays: number;
  tier: BenchmarkFreshnessTier;
  color: 'green' | 'amber' | 'red';
  badgeLabel: string;
  blockBuy: boolean;
}

export function computeBenchmarkFreshness(
  lastUpdated?: string | null,
  nowMs = Date.now()
): BenchmarkFreshnessResult {
  const cleanDate = String(lastUpdated || BENCHMARK_SOURCE_DATE).trim().slice(0, 10);
  const parsedMs = /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
    ? Date.parse(`${cleanDate}T00:00:00Z`)
    : Date.parse(String(lastUpdated || ''));

  const ageDays = Number.isFinite(parsedMs)
    ? Math.max(0, Math.floor((nowMs - parsedMs) / (24 * 60 * 60 * 1000)))
    : 999;

  if (ageDays <= 7) {
    return {
      lastUpdated: cleanDate,
      ageDays,
      tier: 'fresh',
      color: 'green',
      badgeLabel: `Fresh - Updated ${cleanDate}`,
      blockBuy: false,
    };
  }
  if (ageDays <= 30) {
    return {
      lastUpdated: cleanDate,
      ageDays,
      tier: 'verify',
      color: 'amber',
      badgeLabel: `Benchmark ${ageDays} days old - verify rents locally before buying`,
      blockBuy: false,
    };
  }
  return {
    lastUpdated: cleanDate,
    ageDays,
    tier: 'stale',
    color: 'red',
    badgeLabel: 'Stale - Do not rely, verify with local agent',
    blockBuy: true,
  };
}

export interface SensitivityBufferResult {
  priceRange: {
    minus10USD: number;
    baseUSD: number;
    plus10USD: number;
    capRateAtMinus10Price: number | null;
    capRateAtPlus10Price: number | null;
    cashflowAtMinus10Price: number | null;
    cashflowAtPlus10Price: number | null;
  };
  yieldRange: {
    minus1Pct: number | null;
    basePct: number | null;
    plus1Pct: number | null;
  };
  capRateRange: {
    minus05Pct: number | null;
    basePct: number | null;
    plus05Pct: number | null;
  };
  decisionHolds: boolean;
  isMarginal: boolean;
  verdictLabel: string;
  flipsReasons: string[];
}

export function computeSensitivityBuffer(params: {
  priceUSD: number;
  rentUSD: number;
  downPaymentPct?: number;
  interestRatePct?: number;
  operatingExpensePct?: number;
  vacancyRatePct?: number;
  loanTermYears?: number;
}): SensitivityBufferResult {
  const price = Math.max(1, Number(params.priceUSD || 0));
  const rent = Math.max(0, Number(params.rentUSD || 0));
  const dp = Number.isFinite(params.downPaymentPct) ? Number(params.downPaymentPct) : 30;
  const rate = Number.isFinite(params.interestRatePct) ? Number(params.interestRatePct) : 5.5;
  const opex = Number.isFinite(params.operatingExpensePct) ? Number(params.operatingExpensePct) : 15;
  const vac = Number.isFinite(params.vacancyRatePct) ? Number(params.vacancyRatePct) : 0;
  const term = Number.isFinite(params.loanTermYears) ? Number(params.loanTermYears) : 25;

  const baseUw = calculateUnderwriting({
    priceUSD: price,
    rentUSD: rent,
    downPaymentPct: dp,
    interestRatePct: rate,
    operatingExpensePct: opex,
    vacancyRatePct: vac,
    loanTermYears: term,
  });

  const minus10USD = Math.round(price * 0.9);
  const plus10USD = Math.round(price * 1.1);

  const lowPriceUw = calculateUnderwriting({
    priceUSD: minus10USD,
    rentUSD: rent,
    downPaymentPct: dp,
    interestRatePct: rate,
    operatingExpensePct: opex,
    vacancyRatePct: vac,
    loanTermYears: term,
  });

  const highPriceUw = calculateUnderwriting({
    priceUSD: plus10USD,
    rentUSD: rent,
    downPaymentPct: dp,
    interestRatePct: rate,
    operatingExpensePct: opex,
    vacancyRatePct: vac,
    loanTermYears: term,
  });

  const baseCap = baseUw.capRate;
  const baseYield = baseUw.grossYieldPct;
  const baseCf = baseUw.monthlyCashflowUSD;
  const highPriceCf = highPriceUw.monthlyCashflowUSD;
  const lowPriceCf = lowPriceUw.monthlyCashflowUSD;

  const flipsReasons: string[] = [];
  if (baseCf !== null && highPriceCf !== null) {
    if ((baseCf >= 0 && highPriceCf < 0) || (baseCf < 0 && lowPriceCf !== null && lowPriceCf >= 0)) {
      flipsReasons.push('Monthly cashflow flips across +/- 10% price range');
    }
  }
  if (baseUw.dscrNumeric !== null && highPriceUw.dscrNumeric !== null) {
    if (baseUw.dscrNumeric >= 1.15 && highPriceUw.dscrNumeric < 1.0) {
      flipsReasons.push('DSCR falls below 1.0x at +10% price');
    }
  }
  if (baseCap !== null && highPriceUw.capRate !== null) {
    if (baseCap >= 5.0 && highPriceUw.capRate < 4.5) {
      flipsReasons.push('Cap Rate drops below 4.5% threshold at +10% price');
    }
  }

  const isMarginal = flipsReasons.length > 0;
  const decisionHolds = !isMarginal;

  return {
    priceRange: {
      minus10USD,
      baseUSD: Math.round(price),
      plus10USD,
      capRateAtMinus10Price: lowPriceUw.capRate,
      capRateAtPlus10Price: highPriceUw.capRate,
      cashflowAtMinus10Price: lowPriceCf,
      cashflowAtPlus10Price: highPriceCf,
    },
    yieldRange: {
      minus1Pct: baseYield !== null ? Number(Math.max(0, baseYield - 1).toFixed(2)) : null,
      basePct: baseYield !== null ? Number(baseYield.toFixed(2)) : null,
      plus1Pct: baseYield !== null ? Number((baseYield + 1).toFixed(2)) : null,
    },
    capRateRange: {
      minus05Pct: baseCap !== null ? Number(Math.max(0, baseCap - 0.5).toFixed(2)) : null,
      basePct: baseCap !== null ? Number(baseCap.toFixed(2)) : null,
      plus05Pct: baseCap !== null ? Number((baseCap + 0.5).toFixed(2)) : null,
    },
    decisionHolds,
    isMarginal,
    verdictLabel: decisionHolds
      ? 'Decision holds even if price moves 10%'
      : 'MARGINAL - High sensitivity, verify',
    flipsReasons,
  };
}

export interface AiBenchmarkResearchCandidateInput {
  city: string;
  pricePerSqmUSD: number | null;
  grossYield: number | null;
  avgCapRate?: number | null;
  transferTax: number | null;
  capitalGainsTax: string | null;
  goldenVisa: string | null;
  source: string | null;
  sourceUrl: string | null;
  sourceDate?: string | null;
  lawChangeDetected?: boolean;
  lawChangeSummary?: string | null;
}

export interface AiBenchmarkValidationOutcome {
  validForQueue: boolean;
  hasNullFields: boolean;
  missingSourceUrl: boolean;
  suspiciousChange: boolean;
  maxChangePct: number;
  flaggedChanges: string[];
  lawChangeUrgent: boolean;
  recommendedStatus: 'Pending Review' | 'Needs Review';
}

export function validateAiBenchmarkCandidate(
  current: CityBenchmarkRecord,
  candidate: AiBenchmarkResearchCandidateInput
): AiBenchmarkValidationOutcome {
  const hasValidNum = (v: unknown, min = 0) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min;

  const missingNums =
    !hasValidNum(candidate.pricePerSqmUSD, 1) ||
    !hasValidNum(candidate.grossYield, 0.1) ||
    !hasValidNum(candidate.transferTax, 0);

  const missingTexts =
    !candidate.capitalGainsTax ||
    !String(candidate.capitalGainsTax).trim() ||
    !candidate.goldenVisa ||
    !String(candidate.goldenVisa).trim() ||
    !candidate.source ||
    !String(candidate.source).trim();

  const hasNullFields = missingNums || missingTexts;
  const rawUrl = String(candidate.sourceUrl || '').trim();
  const missingSourceUrl = !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawUrl);

  const flaggedChanges: string[] = [];
  let maxChangePct = 0;

  const checkDelta = (label: string, oldVal: number, newVal: number | null) => {
    if (typeof newVal !== 'number' || !Number.isFinite(newVal) || oldVal <= 0) return;
    const pct = Math.abs((newVal - oldVal) / oldVal) * 100;
    if (pct > maxChangePct) maxChangePct = Number(pct.toFixed(1));
    if (pct > 30) {
      flaggedChanges.push(`${label} shifted ${pct.toFixed(1)}% (${oldVal} -> ${newVal})`);
    }
  };

  checkDelta('Price/m²', current.pricePerSqmUSD, candidate.pricePerSqmUSD);
  checkDelta('Gross Yield', current.grossYield, candidate.grossYield);
  if (current.transferTax > 0 && typeof candidate.transferTax === 'number') {
    checkDelta('Transfer Tax', current.transferTax, candidate.transferTax);
  }

  const suspiciousChange = flaggedChanges.length > 0;
  const taxChanged =
    Boolean(candidate.transferTax !== null && Math.abs(Number(candidate.transferTax) - current.transferTax) >= 0.5) ||
    Boolean(
      candidate.capitalGainsTax &&
        candidate.capitalGainsTax.trim().toLowerCase() !== current.capitalGainsTax.trim().toLowerCase()
    ) ||
    Boolean(
      candidate.goldenVisa &&
        candidate.goldenVisa.trim().toLowerCase() !== current.goldenVisa.trim().toLowerCase()
    );

  const lawChangeUrgent = Boolean(candidate.lawChangeDetected || taxChanged);
  const recommendedStatus: 'Pending Review' | 'Needs Review' =
    hasNullFields || missingSourceUrl ? 'Needs Review' : 'Pending Review';

  return {
    validForQueue: true,
    hasNullFields,
    missingSourceUrl,
    suspiciousChange,
    maxChangePct,
    flaggedChanges,
    lawChangeUrgent,
    recommendedStatus,
  };
}

export type CityBenchmarkComparisonResult =
  | {
      available: true;
      isLivePrice: false;
      country: string;
      city: string;
      currency: string;
      pricePerSqmUSD: number;
      avgCapRate: number;
      avgRentYield: number;
      userCapRate: number | null;
      userGrossYield: number | null;
      capRateDiffPct: number | null;
      direction: 'above' | 'below' | 'in line with' | null;
      sourceName: string;
      sourceDate: string;
      sourceUrl: string;
      lastUpdated: string;
      confidence: BenchmarkDataConfidence;
      freshness: BenchmarkFreshnessResult;
      comparisonText: string;
      disclaimer: string;
    }
  | {
      available: false;
      isLivePrice: false;
      country?: string;
      city?: string;
      message: string;
      disclaimer: string;
    };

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
 */
export const CURATED_MARKET_BENCHMARKS: MarketBenchmarkRecord[] = [
  {
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    avgPricePerSqm: 1612,
    avgRentYield: 8.4,
    source: 'Oman MoHUP / Property Finder',
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Medium',
  },
];

export function normalizeBenchmarkText(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function findCityBenchmark(
  city?: string | null,
  country?: string | null,
  sourceBenchmarks: CityBenchmarkRecord[] = BENCHMARKS
): CityBenchmarkRecord | null {
  const normCity = normalizeBenchmarkText(city);
  const normCountry = normalizeBenchmarkText(country);
  if (!normCity) return null;
  const list = Array.isArray(sourceBenchmarks) && sourceBenchmarks.length > 0 ? sourceBenchmarks : BENCHMARKS;
  const matches = list.filter(
    (b) => normalizeBenchmarkText(b.city) === normCity
  );
  if (matches.length === 0) return null;
  if (normCountry) {
    const exactCountry = matches.find(
      (b) => normalizeBenchmarkText(b.country) === normCountry
    );
    if (exactCountry) return exactCountry;
  }
  return matches[0];
}

export function compareWithCityBenchmark(params: {
  city?: string | null;
  country?: string | null;
  userCapRate?: number | null;
  userGrossYield?: number | null;
  sourceBenchmarks?: CityBenchmarkRecord[];
  benchmarkOverride?: CityBenchmarkRecord | null;
  nowMs?: number;
}): CityBenchmarkComparisonResult {
  const rec =
    params.benchmarkOverride !== undefined
      ? params.benchmarkOverride
      : findCityBenchmark(params.city, params.country, params.sourceBenchmarks);
  if (!rec) {
    return {
      available: false,
      isLivePrice: false,
      ...(params.country ? { country: String(params.country).trim() } : {}),
      ...(params.city ? { city: String(params.city).trim() } : {}),
      message: NO_CITY_BENCHMARK_MESSAGE,
      disclaimer: VALUATION_DISCLAIMER,
    };
  }

  const freshness = computeBenchmarkFreshness(rec.lastUpdated || rec.sourceDate, params.nowMs);
  const userCapRate =
    typeof params.userCapRate === 'number' && Number.isFinite(params.userCapRate)
      ? Number(params.userCapRate.toFixed(2))
      : null;
  const userGrossYield =
    typeof params.userGrossYield === 'number' && Number.isFinite(params.userGrossYield)
      ? Number(params.userGrossYield.toFixed(2))
      : null;

  if (userCapRate === null) {
    return {
      available: true,
      isLivePrice: false,
      country: rec.country,
      city: rec.city,
      currency: rec.currency,
      pricePerSqmUSD: rec.pricePerSqmUSD,
      avgCapRate: rec.avgCapRate,
      avgRentYield: rec.avgRentYield,
      userCapRate: null,
      userGrossYield,
      capRateDiffPct: null,
      direction: null,
      sourceName: rec.source || rec.sourceName,
      sourceDate: rec.lastUpdated || rec.sourceDate,
      sourceUrl: rec.sourceUrl,
      lastUpdated: rec.lastUpdated || rec.sourceDate,
      confidence: rec.confidence,
      freshness,
      comparisonText: `${rec.city} benchmark avg Cap Rate is ${rec.avgCapRate.toFixed(2)}% and avg Rent Yield is ${rec.avgRentYield.toFixed(2)}% (Source: ${rec.source || rec.sourceName}, Updated: ${rec.lastUpdated || rec.sourceDate})`,
      disclaimer: VALUATION_DISCLAIMER,
    };
  }

  const diff = Number((userCapRate - rec.avgCapRate).toFixed(2));
  const absDiff = Math.abs(diff).toFixed(2);
  const direction: 'above' | 'below' | 'in line with' =
    Math.abs(diff) < 0.01 ? 'in line with' : diff > 0 ? 'above' : 'below';

  const comparisonText =
    direction === 'in line with'
      ? `Your Cap Rate ${userCapRate.toFixed(2)}% vs ${rec.city} avg ${rec.avgCapRate.toFixed(2)}% - 0.00% in line with market benchmark (Source: ${rec.source || rec.sourceName}, Date: ${rec.lastUpdated || rec.sourceDate})`
      : `Your Cap Rate ${userCapRate.toFixed(2)}% vs ${rec.city} avg ${rec.avgCapRate.toFixed(2)}% - ${absDiff}% ${direction} market benchmark (Source: ${rec.source || rec.sourceName}, Date: ${rec.lastUpdated || rec.sourceDate})`;

  return {
    available: true,
    isLivePrice: false,
    country: rec.country,
    city: rec.city,
    currency: rec.currency,
    pricePerSqmUSD: rec.pricePerSqmUSD,
    avgCapRate: rec.avgCapRate,
    avgRentYield: rec.avgRentYield,
    userCapRate,
    userGrossYield,
    capRateDiffPct: diff,
    direction,
    sourceName: rec.source || rec.sourceName,
    sourceDate: rec.lastUpdated || rec.sourceDate,
    sourceUrl: rec.sourceUrl,
    lastUpdated: rec.lastUpdated || rec.sourceDate,
    confidence: rec.confidence,
    freshness,
    comparisonText,
    disclaimer: VALUATION_DISCLAIMER,
  };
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
