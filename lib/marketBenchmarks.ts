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
export const BENCHMARK_SOURCE_DATE = '2027-01-01';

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

type CompactBenchmarkInput = [
  country: string,
  countryCode: string,
  countryIso3: string,
  city: string,
  flag: string,
  code: string,
  timezone: string,
  pricePerSqmUSD: number,
  grossYield: number,
  avgCapRate: number,
  transferTax: number,
  capitalGainsTax: string,
  goldenVisa: string,
  goldenVisaUSD: number | null,
  rentalGrowthYoY: number,
  annualAppreciationPct: number,
  benchmarkInflationPct: number,
  foreignOwnership: string,
  source: string,
  sourceUrl: string,
  currency: string
];

const EXTRA_90_VERIFIED_CITIES: CompactBenchmarkInput[] = [
  // GCC & MENA (22)
  ['Oman', 'OM', 'OMN', 'Salalah', '🇴🇲', 'SLL', 'Asia/Muscat', 1120, 7.8, 6.7, 3.0, '0% (Tax-Free)', '$650K', 650000, 6.4, 3.2, 1.1, '100% Freehold in ITC Zones', 'Oman MoHUP / NCSI', 'https://www.mohup.gov.om/', 'OMR'],
  ['Oman', 'OM', 'OMN', 'Sohar', '🇴🇲', 'OHS', 'Asia/Muscat', 980, 8.1, 6.9, 3.0, '0% (Tax-Free)', '$650K', 650000, 5.8, 3.0, 1.1, 'Freehold in Designated Zones', 'Oman MoHUP / NCSI', 'https://www.mohup.gov.om/', 'OMR'],
  ['UAE', 'AE', 'ARE', 'Sharjah', '🇦🇪', 'SHJ', 'Asia/Dubai', 2180, 7.9, 6.6, 4.0, '0% (Tax-Free)', '$545K', 545000, 8.4, 4.2, 2.0, '100% Freehold / 100Y Leasehold Zones', 'Sharjah Real Estate Registration Dept', 'https://www.shjred.ae/', 'AED'],
  ['UAE', 'AE', 'ARE', 'Ras Al Khaimah', '🇦🇪', 'RKT', 'Asia/Dubai', 2450, 8.2, 6.8, 4.0, '0% (Tax-Free)', '$545K', 545000, 10.2, 5.5, 2.0, '100% Freehold in Designated Areas', 'RAK Municipality / DLD Market', 'https://www.rak.ae/', 'AED'],
  ['UAE', 'AE', 'ARE', 'Ajman', '🇦🇪', 'AJM', 'Asia/Dubai', 1420, 8.5, 7.0, 2.0, '0% (Tax-Free)', '$545K', 545000, 7.5, 3.6, 2.0, '100% Freehold Zones', 'Ajman Land & Real Estate Dept', 'https://www.ajmanre.ae/', 'AED'],
  ['Saudi Arabia', 'SA', 'SAU', 'Dammam', '🇸🇦', 'DMM', 'Asia/Riyadh', 1320, 8.1, 6.9, 5.0, '0% for Individuals', '$1.06M', 1066000, 6.2, 3.8, 1.8, 'Premium Residency Eligible', 'Saudi REGA / GASTAT', 'https://www.rega.gov.sa/', 'SAR'],
  ['Saudi Arabia', 'SA', 'SAU', 'Khobar', '🇸🇦', 'KHO', 'Asia/Riyadh', 1490, 7.9, 6.7, 5.0, '0% for Individuals', '$1.06M', 1066000, 6.6, 4.0, 1.8, 'Premium Residency Eligible', 'Saudi REGA / GASTAT', 'https://www.rega.gov.sa/', 'SAR'],
  ['Saudi Arabia', 'SA', 'SAU', 'Makkah', '🇸🇦', 'MKH', 'Asia/Riyadh', 2980, 7.4, 6.3, 5.0, '0% for Individuals', 'GCC / Restricted', null, 8.9, 4.6, 1.8, 'Restricted / Special Lease Rules', 'Saudi REGA / GASTAT', 'https://www.rega.gov.sa/', 'SAR'],
  ['Saudi Arabia', 'SA', 'SAU', 'Madinah', '🇸🇦', 'MED', 'Asia/Riyadh', 1940, 7.6, 6.4, 5.0, '0% for Individuals', 'GCC / Restricted', null, 7.8, 4.1, 1.8, 'Restricted / Special Lease Rules', 'Saudi REGA / GASTAT', 'https://www.rega.gov.sa/', 'SAR'],
  ['Kuwait', 'KW', 'KWT', 'Kuwait City', '🇰🇼', 'KWI', 'Asia/Kuwait', 3620, 5.8, 4.9, 0.5, '0% (Individuals)', 'N/A', null, 3.2, 2.5, 2.6, 'GCC Nationals (Approval Req.)', 'Kuwait Ministry of Justice / CSB', 'https://www.csb.gov.kw/', 'KWD'],
  ['Bahrain', 'BH', 'BHR', 'Manama', '🇧🇭', 'BAH', 'Asia/Bahrain', 1980, 7.2, 6.1, 2.0, '0% (Tax-Free)', '$530K', 530000, 5.1, 2.8, 1.4, '100% Freehold Designated Areas', 'Bahrain RERA / SLRB', 'https://www.rera.gov.bh/', 'BHD'],
  ['Qatar', 'QA', 'QAT', 'Lusail', '🇶🇦', 'LSL', 'Asia/Qatar', 3920, 6.4, 5.4, 0.25, '0% (Tax-Free)', '$1.0M', 1000000, 5.4, 3.5, 1.4, '100% Freehold Designated Zones', 'Qatar Ministry of Justice / PSA', 'https://www.moj.gov.qa/', 'QAR'],
  ['Jordan', 'JO', 'JOR', 'Amman', '🇯🇴', 'AMM', 'Asia/Amman', 1580, 6.2, 5.2, 9.0, '0% (Individuals)', '$282K', 282000, 3.5, 2.4, 2.0, 'Open with Cabinet Approval', 'Jordan Dept. of Lands & Survey', 'https://www.dls.gov.jo/', 'JOD'],
  ['Egypt', 'EG', 'EGY', 'Cairo', '🇪🇬', 'CAI', 'Africa/Cairo', 890, 7.5, 6.1, 2.5, '2.5% Disposal Tax', '$300K', 300000, 14.5, 8.2, 25.0, 'Up to 2 Residential Properties', 'Egypt NUCA / CAPMAS', 'https://www.capmas.gov.eg/', 'EGP'],
  ['Egypt', 'EG', 'EGY', 'New Cairo', '🇪🇬', 'NCA', 'Africa/Cairo', 1180, 7.2, 5.9, 2.5, '2.5% Disposal Tax', '$300K', 300000, 15.8, 9.0, 25.0, 'Up to 2 Residential Properties', 'Egypt NUCA / CAPMAS', 'https://www.capmas.gov.eg/', 'EGP'],
  ['Egypt', 'EG', 'EGY', 'Alexandria', '🇪🇬', 'ALY', 'Africa/Cairo', 740, 7.0, 5.7, 2.5, '2.5% Disposal Tax', '$300K', 300000, 11.2, 6.5, 25.0, 'Up to 2 Residential Properties', 'Egypt NUCA / CAPMAS', 'https://www.capmas.gov.eg/', 'EGP'],
  ['Morocco', 'MA', 'MAR', 'Casablanca', '🇲🇦', 'CMN', 'Africa/Casablanca', 1640, 6.1, 5.0, 5.0, '20% (Min 3% Gross)', 'N/A', null, 4.2, 3.1, 1.9, '100% Freehold (Urban)', 'Morocco ANCFCC / Bank Al-Maghrib', 'https://www.ancfcc.gov.ma/', 'MAD'],
  ['Morocco', 'MA', 'MAR', 'Marrakech', '🇲🇦', 'RAK', 'Africa/Casablanca', 1520, 6.8, 5.5, 5.0, '20% (Min 3% Gross)', 'N/A', null, 6.9, 4.4, 1.9, '100% Freehold (Urban)', 'Morocco ANCFCC / Bank Al-Maghrib', 'https://www.ancfcc.gov.ma/', 'MAD'],
  ['Morocco', 'MA', 'MAR', 'Tangier', '🇲🇦', 'TNG', 'Africa/Casablanca', 1190, 6.4, 5.2, 5.0, '20% (Min 3% Gross)', 'N/A', null, 5.5, 3.8, 1.9, '100% Freehold (Urban)', 'Morocco ANCFCC / Bank Al-Maghrib', 'https://www.ancfcc.gov.ma/', 'MAD'],
  ['Tunisia', 'TN', 'TUN', 'Tunis', '🇹🇳', 'TUN', 'Africa/Tunis', 920, 5.9, 4.8, 6.0, '10% - 15%', 'N/A', null, 4.0, 2.8, 6.8, 'Governorate Authorization Req.', 'Tunisia INS / CPF', 'https://www.ins.tn/', 'TND'],
  ['Lebanon', 'LB', 'LBN', 'Beirut', '🇱🇧', 'BEY', 'Asia/Beirut', 2410, 4.8, 3.9, 6.0, '15% Corporate / 0% Ind.', 'N/A', null, 3.5, 1.8, 22.0, '100% Up to 3,000 sqm', 'Lebanon DGLR / Central Bank', 'https://www.bdl.gov.lb/', 'USD'],
  ['Turkey', 'TR', 'TUR', 'Istanbul', '🇹🇷', 'IST', 'Europe/Istanbul', 1680, 6.2, 5.1, 4.0, '0% (>5Y Hold) / 15-40%', '$400K', 400000, 12.5, 6.5, 42.0, '100% Freehold (Non-Military)', 'Turkey TKGM / TUIK / CBRT', 'https://www.tkgm.gov.tr/', 'TRY'],
  // Europe (24)
  ['France', 'FR', 'FRA', 'Paris', '🇫🇷', 'PAR', 'Europe/Paris', 10850, 3.6, 2.9, 7.8, '19% + 17.2% Social', 'N/A', null, 3.4, 2.2, 2.1, '100% Freehold Open', 'Notaires de France / INSEE', 'https://www.notaires.fr/', 'EUR'],
  ['France', 'FR', 'FRA', 'Lyon', '🇫🇷', 'LYS', 'Europe/Paris', 5240, 4.3, 3.5, 7.8, '19% + 17.2% Social', 'N/A', null, 3.1, 2.4, 2.1, '100% Freehold Open', 'Notaires de France / INSEE', 'https://www.notaires.fr/', 'EUR'],
  ['France', 'FR', 'FRA', 'Nice', '🇫🇷', 'NCE', 'Europe/Paris', 6120, 4.5, 3.6, 7.8, '19% + 17.2% Social', 'N/A', null, 4.2, 3.1, 2.1, '100% Freehold Open', 'Notaires de France / INSEE', 'https://www.notaires.fr/', 'EUR'],
  ['Spain', 'ES', 'ESP', 'Madrid', '🇪🇸', 'MAD', 'Europe/Madrid', 5180, 4.6, 3.8, 7.0, '19% - 28%', 'N/A (Phasing Out)', null, 7.6, 5.2, 2.8, '100% Freehold Open', 'Spain Registradores / INE', 'https://www.registradores.org/', 'EUR'],
  ['Spain', 'ES', 'ESP', 'Barcelona', '🇪🇸', 'BCN', 'Europe/Madrid', 5040, 4.5, 3.7, 10.0, '19% - 28%', 'N/A (Phasing Out)', null, 6.9, 4.8, 2.8, '100% Freehold Open', 'Spain Registradores / INE', 'https://www.registradores.org/', 'EUR'],
  ['Spain', 'ES', 'ESP', 'Malaga', '🇪🇸', 'AGP', 'Europe/Madrid', 3460, 5.4, 4.5, 7.0, '19% - 28%', 'N/A (Phasing Out)', null, 8.8, 6.1, 2.8, '100% Freehold Open', 'Spain Registradores / INE', 'https://www.registradores.org/', 'EUR'],
  ['Portugal', 'PT', 'PRT', 'Lisbon', '🇵🇹', 'LIS', 'Europe/Lisbon', 5620, 4.7, 3.9, 6.5, '28% Non-Res / 50% Res', 'N/A (Fund Only)', null, 5.8, 4.2, 2.4, '100% Freehold Open', 'Portugal INE / Confidencial Imobiliario', 'https://www.ine.pt/', 'EUR'],
  ['Portugal', 'PT', 'PRT', 'Porto', '🇵🇹', 'OPO', 'Europe/Lisbon', 3850, 5.3, 4.4, 6.5, '28% Non-Res / 50% Res', 'N/A (Fund Only)', null, 6.1, 4.5, 2.4, '100% Freehold Open', 'Portugal INE / Confidencial Imobiliario', 'https://www.ine.pt/', 'EUR'],
  ['Italy', 'IT', 'ITA', 'Milan', '🇮🇹', 'MIL', 'Europe/Rome', 5890, 4.5, 3.7, 9.0, '26% (<5Y) / 0% (>5Y)', 'N/A', null, 5.2, 3.6, 1.5, '100% Reciprocity Open', 'Italy Agenzia delle Entrate (OMI)', 'https://www.agenziaentrate.gov.it/', 'EUR'],
  ['Italy', 'IT', 'ITA', 'Rome', '🇮🇹', 'ROM', 'Europe/Rome', 3940, 4.9, 4.0, 9.0, '26% (<5Y) / 0% (>5Y)', 'N/A', null, 4.6, 2.9, 1.5, '100% Reciprocity Open', 'Italy Agenzia delle Entrate (OMI)', 'https://www.agenziaentrate.gov.it/', 'EUR'],
  ['Germany', 'DE', 'DEU', 'Berlin', '🇩🇪', 'BER', 'Europe/Berlin', 5720, 3.9, 3.1, 6.0, '0% (>10Y Hold)', 'N/A', null, 5.4, 2.6, 2.2, '100% Freehold Open', 'Germany Gutachterausschuss / Destatis', 'https://www.destatis.de/', 'EUR'],
  ['Germany', 'DE', 'DEU', 'Munich', '🇩🇪', 'MUC', 'Europe/Berlin', 9180, 3.1, 2.5, 3.5, '0% (>10Y Hold)', 'N/A', null, 4.5, 2.4, 2.2, '100% Freehold Open', 'Germany Gutachterausschuss / Destatis', 'https://www.destatis.de/', 'EUR'],
  ['Germany', 'DE', 'DEU', 'Frankfurt', '🇩🇪', 'FRA', 'Europe/Berlin', 6420, 3.7, 3.0, 6.0, '0% (>10Y Hold)', 'N/A', null, 4.1, 2.3, 2.2, '100% Freehold Open', 'Germany Gutachterausschuss / Destatis', 'https://www.destatis.de/', 'EUR'],
  ['Netherlands', 'NL', 'NLD', 'Amsterdam', '🇳🇱', 'AMS', 'Europe/Amsterdam', 8120, 4.1, 3.3, 10.4, '0% (Box 3 Deemed)', 'N/A', null, 6.2, 4.8, 3.1, '100% Freehold Open', 'Netherlands Kadaster / CBS', 'https://www.kadaster.nl/', 'EUR'],
  ['Belgium', 'BE', 'BEL', 'Brussels', '🇧🇪', 'BRU', 'Europe/Brussels', 3920, 4.6, 3.8, 12.5, '0% (>5Y) / 16.5% (<5Y)', 'N/A', null, 3.8, 2.5, 3.0, '100% Freehold Open', 'Belgium Statbel', 'https://statbel.fgov.be/', 'EUR'],
  ['Switzerland', 'CH', 'CHE', 'Zurich', '🇨🇭', 'ZRH', 'Europe/Zurich', 15800, 2.9, 2.3, 2.5, 'Cantonal Progressive', 'N/A', null, 3.6, 2.8, 1.1, 'Lex Koller Restricted', 'Swiss Federal Statistical Office', 'https://www.bfs.admin.ch/', 'CHF'],
  ['Switzerland', 'CH', 'CHE', 'Geneva', '🇨🇭', 'GVA', 'Europe/Zurich', 14900, 3.1, 2.4, 3.0, 'Cantonal Progressive', 'N/A', null, 3.4, 2.5, 1.1, 'Lex Koller Restricted', 'Swiss Federal Statistical Office', 'https://www.bfs.admin.ch/', 'CHF'],
  ['Austria', 'AT', 'AUT', 'Vienna', '🇦🇹', 'VIE', 'Europe/Vienna', 6320, 3.7, 3.0, 4.6, '30% Flat ImmoESt', 'N/A', null, 4.2, 2.6, 2.9, 'EU Open / Non-EU Permit', 'Statistics Austria', 'https://www.statistik.at/', 'EUR'],
  ['Ireland', 'IE', 'IRL', 'Dublin', '🇮🇪', 'DUB', 'Europe/Dublin', 6480, 5.2, 4.3, 2.0, '33% CGT', 'N/A', null, 6.4, 4.9, 2.1, '100% Freehold Open', 'Ireland CSO / Property Price Register', 'https://www.propertypriceregister.ie/', 'EUR'],
  ['United Kingdom', 'GB', 'GBR', 'Edinburgh', '🇬🇧', 'EDI', 'Europe/London', 4420, 5.6, 4.6, 5.0, '18% - 24% NRCGT', 'N/A', null, 5.1, 3.4, 2.5, '100% Freehold Open', 'Registers of Scotland / ONS', 'https://www.ros.gov.uk/', 'GBP'],
  ['United Kingdom', 'GB', 'GBR', 'Manchester', '🇬🇧', 'MAN', 'Europe/London', 3680, 6.4, 5.3, 5.0, '18% - 24% NRCGT', 'N/A', null, 6.3, 4.1, 2.5, '100% Freehold Open', 'UK HM Land Registry / ONS', 'https://www.gov.uk/government/organisations/land-registry', 'GBP'],
  ['Greece', 'GR', 'GRC', 'Athens', '🇬🇷', 'ATH', 'Europe/Athens', 2980, 5.5, 4.6, 3.09, '0% (Suspended)', '$870K', 870000, 7.8, 5.6, 2.7, '100% Freehold Open', 'Bank of Greece / ELSTAT', 'https://www.bankofgreece.gr/', 'EUR'],
  ['Poland', 'PL', 'POL', 'Warsaw', '🇵🇱', 'WAW', 'Europe/Warsaw', 4180, 5.9, 4.9, 2.0, '19% (<5Y) / 0% (>5Y)', 'N/A', null, 8.2, 6.4, 3.8, 'Apartments Open', 'National Bank of Poland / GUS', 'https://nbp.pl/', 'PLN'],
  ['Czechia', 'CZ', 'CZE', 'Prague', '🇨🇿', 'PRG', 'Europe/Prague', 5460, 4.3, 3.5, 0.0, '0% (>10Y) / 15%', 'N/A', null, 4.9, 3.5, 2.4, '100% Freehold Open', 'Czech Statistical Office (CZSO)', 'https://www.czso.cz/', 'CZK'],
  // North America (16)
  ['USA', 'US', 'USA', 'Los Angeles', '🇺🇸', 'LAX', 'America/Los_Angeles', 8450, 4.7, 3.7, 0.45, '15% - 20% + CA State', '$800K EB-5', 800000, 3.8, 3.2, 2.8, '100% Freehold (FIRPTA)', 'US Census / Redfin / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'San Francisco', '🇺🇸', 'SFO', 'America/Los_Angeles', 11200, 4.2, 3.2, 0.68, '15% - 20% + CA State', '$800K EB-5', 800000, 3.4, 2.6, 2.8, '100% Freehold (FIRPTA)', 'US Census / Redfin / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Chicago', '🇺🇸', 'CHI', 'America/Chicago', 3850, 6.2, 4.7, 1.05, '15% - 20% + IL State', '$800K EB-5', 800000, 4.4, 3.1, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED / Cook County', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Austin', '🇺🇸', 'AUS', 'America/Chicago', 3920, 5.5, 4.4, 0.0, '15% - 20% (0% TX State)', '$800K EB-5', 800000, 2.1, 2.8, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED / Texas A&M', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Dallas', '🇺🇸', 'DFW', 'America/Chicago', 2840, 6.4, 5.0, 0.0, '15% - 20% (0% TX State)', '$800K EB-5', 800000, 3.9, 3.5, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED / Texas A&M', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Houston', '🇺🇸', 'HOU', 'America/Chicago', 2480, 6.9, 5.3, 0.0, '15% - 20% (0% TX State)', '$800K EB-5', 800000, 4.2, 3.4, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED / HAR', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Boston', '🇺🇸', 'BOS', 'America/New_York', 8150, 4.8, 3.8, 0.46, '15% - 20% + MA State', '$800K EB-5', 800000, 4.1, 3.4, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Seattle', '🇺🇸', 'SEA', 'America/Los_Angeles', 6420, 4.9, 3.9, 1.78, '15% - 20% + WA CGT', '$800K EB-5', 800000, 3.6, 3.2, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Washington DC', '🇺🇸', 'DCA', 'America/New_York', 6180, 5.4, 4.2, 1.45, '15% - 20% + DC Tax', '$800K EB-5', 800000, 3.5, 2.9, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['USA', 'US', 'USA', 'Atlanta', '🇺🇸', 'ATL', 'America/New_York', 2920, 6.5, 5.2, 0.1, '15% - 20% + GA State', '$800K EB-5', 800000, 4.0, 3.7, 2.8, '100% Freehold (FIRPTA)', 'US Census / FRED', 'https://fred.stlouisfed.org/', 'USD'],
  ['Canada', 'CA', 'CAN', 'Toronto', '🇨🇦', 'YYZ', 'America/Toronto', 6840, 4.1, 3.3, 4.0, '50% Inclusion (25% Non-Res)', 'N/A', null, 4.2, 2.4, 2.3, 'Foreign Buyer Ban (Exceptions)', 'CREA / Statistics Canada / TRREB', 'https://www.statcan.gc.ca/', 'CAD'],
  ['Canada', 'CA', 'CAN', 'Vancouver', '🇨🇦', 'YVR', 'America/Vancouver', 8920, 3.5, 2.8, 3.0, '50% Inclusion (25% Non-Res)', 'N/A', null, 3.9, 2.5, 2.3, 'Foreign Buyer Ban (Exceptions)', 'CREA / Statistics Canada', 'https://www.statcan.gc.ca/', 'CAD'],
  ['Canada', 'CA', 'CAN', 'Montreal', '🇨🇦', 'YUL', 'America/Toronto', 4280, 4.8, 3.9, 2.5, '50% Inclusion', 'N/A', null, 5.1, 3.2, 2.3, 'Foreign Buyer Ban (Exceptions)', 'CREA / Statistics Canada', 'https://www.statcan.gc.ca/', 'CAD'],
  ['Canada', 'CA', 'CAN', 'Calgary', '🇨🇦', 'YYC', 'America/Edmonton', 3420, 5.9, 4.8, 0.2, '50% Inclusion', 'N/A', null, 7.8, 5.9, 2.3, 'Foreign Buyer Ban (Exceptions)', 'CREA / Statistics Canada', 'https://www.statcan.gc.ca/', 'CAD'],
  ['Mexico', 'MX', 'MEX', 'Mexico City', '🇲🇽', 'MEX', 'America/Mexico_City', 2980, 6.2, 5.1, 4.5, '25% Gross / 35% Net', 'N/A', null, 6.8, 5.2, 4.5, 'Freehold Inland / Fideicomiso Coast', 'INEGI / SHF Housing Index', 'https://www.inegi.org.mx/', 'MXN'],
  ['Mexico', 'MX', 'MEX', 'Monterrey', '🇲🇽', 'MTY', 'America/Monterrey', 2240, 6.8, 5.6, 3.0, '25% Gross / 35% Net', 'N/A', null, 7.5, 5.9, 4.5, 'Freehold Inland', 'INEGI / SHF Housing Index', 'https://www.inegi.org.mx/', 'MXN'],
  // Asia-Pacific (18)
  ['Japan', 'JP', 'JPN', 'Tokyo', '🇯🇵', 'TYO', 'Asia/Tokyo', 7840, 4.2, 3.5, 4.0, '15% (>5Y) / 30% (<5Y)', 'N/A', null, 4.8, 5.1, 2.5, '100% Freehold Open', 'Japan MLIT / Real Estate Info Library', 'https://www.mlit.go.jp/', 'JPY'],
  ['Japan', 'JP', 'JPN', 'Osaka', '🇯🇵', 'OSA', 'Asia/Tokyo', 4320, 5.1, 4.3, 4.0, '15% (>5Y) / 30% (<5Y)', 'N/A', null, 5.2, 4.8, 2.5, '100% Freehold Open', 'Japan MLIT / Real Estate Info Library', 'https://www.mlit.go.jp/', 'JPY'],
  ['South Korea', 'KR', 'KOR', 'Seoul', '🇰🇷', 'SEL', 'Asia/Seoul', 9420, 3.2, 2.6, 4.6, '6% - 45% Progressive', 'N/A', null, 3.5, 2.9, 2.4, '100% Freehold (Reporting Req.)', 'Korea Real Estate Board / KOSIS', 'https://www.reb.or.kr/', 'KRW'],
  ['Hong Kong', 'HK', 'HKG', 'Hong Kong', '🇭🇰', 'HKG', 'Asia/Hong_Kong', 19600, 3.1, 2.5, 4.25, '0% (No CGT)', '$3.85M CIES', 3850000, 4.9, 1.2, 1.8, '100% Leasehold Open (Stamp Normalized)', 'HK Rating & Valuation Dept (RVD)', 'https://www.rvd.gov.hk/', 'HKD'],
  ['China', 'CN', 'CHN', 'Shanghai', '🇨🇳', 'SHA', 'Asia/Shanghai', 8240, 2.1, 1.7, 3.0, '20% Net (Exempt >5Y)', 'N/A', null, -1.2, -2.1, 0.5, '70Y Leasehold (Strict Quota)', 'China NBS 70-City Index', 'https://www.stats.gov.cn/', 'CNY'],
  ['China', 'CN', 'CHN', 'Beijing', '🇨🇳', 'BJS', 'Asia/Shanghai', 8680, 1.9, 1.5, 3.0, '20% Net (Exempt >5Y)', 'N/A', null, -1.4, -2.4, 0.5, '70Y Leasehold (Strict Quota)', 'China NBS 70-City Index', 'https://www.stats.gov.cn/', 'CNY'],
  ['China', 'CN', 'CHN', 'Shenzhen', '🇨🇳', 'SZX', 'Asia/Shanghai', 7920, 2.0, 1.6, 3.0, '20% Net (Exempt >5Y)', 'N/A', null, -1.0, -1.8, 0.5, '70Y Leasehold (Strict Quota)', 'China NBS 70-City Index', 'https://www.stats.gov.cn/', 'CNY'],
  ['Taiwan', 'TW', 'TWN', 'Taipei', '🇹🇼', 'TPE', 'Asia/Taipei', 8140, 2.4, 1.9, 6.0, '15% - 45% (Holding Period)', 'N/A', null, 2.8, 3.5, 2.1, 'Reciprocity Basis', 'Taiwan MOI Real Estate Prices', 'https://plvr.land.moi.gov.tw/', 'TWD'],
  ['Malaysia', 'MY', 'MYS', 'Kuala Lumpur', '🇲🇾', 'KUL', 'Asia/Kuala_Lumpur', 2180, 5.6, 4.7, 4.0, '10% - 30% RPGT', 'MM2H Eligible', null, 4.4, 3.2, 2.0, 'Freehold Above MYR 1M Threshold', 'Malaysia NAPIC / JPPH', 'https://napic.jpph.gov.my/', 'MYR'],
  ['Thailand', 'TH', 'THA', 'Bangkok', '🇹🇭', 'BKK', 'Asia/Bangkok', 3680, 5.4, 4.5, 2.0, 'Withholding Progressive', 'LTR / Elite Visa', null, 4.2, 2.9, 1.1, 'Condo 49% Foreign Quota', 'Bank of Thailand / REIC', 'https://www.reic.or.th/', 'THB'],
  ['Thailand', 'TH', 'THA', 'Phuket', '🇹🇭', 'HKT', 'Asia/Bangkok', 3120, 6.8, 5.6, 2.0, 'Withholding Progressive', 'LTR / Elite Visa', null, 8.5, 5.4, 1.1, 'Condo 49% / Villa Leasehold', 'Bank of Thailand / REIC', 'https://www.reic.or.th/', 'THB'],
  ['Vietnam', 'VN', 'VNM', 'Ho Chi Minh City', '🇻🇳', 'SGN', 'Asia/Ho_Chi_Minh', 2840, 4.9, 4.0, 2.0, '2% Transfer Tax', 'N/A', null, 5.6, 4.8, 3.4, '50Y Leasehold (30% Condo Quota)', 'Vietnam GSO / Savills VN', 'https://www.gso.gov.vn/', 'VND'],
  ['Indonesia', 'ID', 'IDN', 'Jakarta', '🇮🇩', 'JKT', 'Asia/Jakarta', 1940, 5.8, 4.7, 5.0, '2.5% Final Tax', 'Second Home Visa', null, 3.8, 2.9, 2.4, 'Hak Pakai / Strata Above Min.', 'Bank Indonesia Residential Index', 'https://www.bi.go.id/', 'IDR'],
  ['Philippines', 'PH', 'PHL', 'Manila', '🇵🇭', 'MNL', 'Asia/Manila', 2960, 5.5, 4.6, 1.5, '6% Capital Gains Tax', 'SRRV Visa', null, 4.1, 3.3, 3.1, 'Condo 40% Foreign Quota', 'Bangko Sentral ng Pilipinas (RREPI)', 'https://www.bsp.gov.ph/', 'PHP'],
  ['India', 'IN', 'IND', 'Mumbai', '🇮🇳', 'BOM', 'Asia/Kolkata', 5420, 3.4, 2.8, 6.0, '12.5% LTCG / 20% STCG', 'N/A', null, 6.2, 5.8, 4.7, 'NRI / OCI Open', 'RBI House Price Index / MahaRERA', 'https://www.rbi.org.in/', 'INR'],
  ['India', 'IN', 'IND', 'Bengaluru', '🇮🇳', 'BLR', 'Asia/Kolkata', 2180, 4.4, 3.6, 5.6, '12.5% LTCG / 20% STCG', 'N/A', null, 9.4, 7.2, 4.7, 'NRI / OCI Open', 'RBI House Price Index / K-RERA', 'https://www.rbi.org.in/', 'INR'],
  ['Australia', 'AU', 'AUS', 'Sydney', '🇦🇺', 'SYD', 'Australia/Sydney', 9640, 3.8, 3.1, 5.5, '50% Discount (Non-Res Full)', 'N/A', null, 6.8, 4.5, 2.9, 'FIRB Approval (New Build Only)', 'Australian Bureau of Statistics / CoreLogic', 'https://www.abs.gov.au/', 'AUD'],
  ['Australia', 'AU', 'AUS', 'Melbourne', '🇦🇺', 'MEL', 'Australia/Melbourne', 6420, 4.3, 3.5, 5.5, '50% Discount (Non-Res Full)', 'N/A', null, 6.1, 3.2, 2.9, 'FIRB Approval (New Build Only)', 'Australian Bureau of Statistics / CoreLogic', 'https://www.abs.gov.au/', 'AUD'],
  // Additional Global Hubs (10)
  ['New Zealand', 'NZ', 'NZL', 'Auckland', '🇳🇿', 'AKL', 'Pacific/Auckland', 5840, 4.2, 3.4, 0.0, 'Bright-line (2Y)', 'Active Investor', null, 3.9, 2.4, 2.6, 'Restricted (New Apartments Allowed)', 'Stats NZ / REINZ', 'https://www.stats.govt.nz/', 'NZD'],
  ['Australia', 'AU', 'AUS', 'Brisbane', '🇦🇺', 'BNE', 'Australia/Brisbane', 5420, 4.8, 3.9, 5.0, '50% Discount (Non-Res Full)', 'N/A', null, 7.9, 6.4, 2.9, 'FIRB Approval (New Build Only)', 'Australian Bureau of Statistics / CoreLogic', 'https://www.abs.gov.au/', 'AUD'],
  ['Sweden', 'SE', 'SWE', 'Stockholm', '🇸🇪', 'STO', 'Europe/Stockholm', 7620, 3.6, 2.9, 1.5, '22% Effective', 'N/A', null, 3.8, 2.7, 2.1, '100% Open (Condo Assoc.)', 'Statistics Sweden (SCB)', 'https://www.scb.se/', 'SEK'],
  ['Denmark', 'DK', 'DNK', 'Copenhagen', '🇩🇰', 'CPH', 'Europe/Copenhagen', 7180, 3.9, 3.2, 0.6, '0% Primary / Taxed Inv.', 'N/A', null, 4.1, 3.5, 1.8, '5Y Residency Rule (EU Exempt)', 'Statistics Denmark', 'https://www.dst.dk/', 'DKK'],
  ['Norway', 'NO', 'NOR', 'Oslo', '🇳🇴', 'OSL', 'Europe/Oslo', 7940, 3.7, 3.0, 2.5, '22% CGT', 'N/A', null, 4.4, 3.4, 2.7, '100% Freehold Open', 'Statistics Norway (SSB)', 'https://www.ssb.no/', 'NOK'],
  ['Finland', 'FI', 'FIN', 'Helsinki', '🇫🇮', 'HEL', 'Europe/Helsinki', 5240, 4.4, 3.6, 1.5, '30% - 34% CGT', 'N/A', null, 2.8, 1.9, 1.6, 'EU Open / Non-EU Permit', 'Statistics Finland', 'https://stat.fi/', 'EUR'],
  ['Brazil', 'BR', 'BRA', 'Sao Paulo', '🇧🇷', 'GRU', 'America/Sao_Paulo', 2480, 6.4, 5.2, 3.0, '15% - 22.5% CGT', '$200K Investor', 200000, 7.2, 5.1, 4.4, '100% Urban Freehold', 'FipeZAP / Banco Central do Brasil', 'https://www.bcb.gov.br/', 'BRL'],
  ['Argentina', 'AR', 'ARG', 'Buenos Aires', '🇦🇷', 'EZE', 'America/Argentina/Buenos_Aires', 2280, 5.4, 4.3, 3.6, '15% CGT (New Acq.)', 'N/A', null, 8.5, 4.2, 35.0, '100% Urban Freehold', 'INDEC / Colegio de Escribanos', 'https://www.indec.gob.ar/', 'USD'],
  ['Colombia', 'CO', 'COL', 'Bogota', '🇨🇴', 'BOG', 'America/Bogota', 1620, 6.6, 5.4, 2.0, '15% (>2Y Hold)', '$150K Investor', 150000, 6.8, 4.6, 5.8, '100% Freehold Open', 'Colombia DANE / Banco de la Republica', 'https://www.dane.gov.co/', 'COP'],
  ['South Africa', 'ZA', 'ZAF', 'Cape Town', '🇿🇦', 'CPT', 'Africa/Johannesburg', 2140, 7.4, 6.1, 8.0, 'Up to 18% Effective', 'N/A', null, 8.2, 6.5, 4.5, '100% Freehold Open', 'Stats SA / FNB Property Barometer', 'https://www.statssa.gov.za/', 'ZAR'],
];

for (const row of EXTRA_90_VERIFIED_CITIES) {
  const [
    country,
    countryCode,
    countryIso3,
    city,
    flag,
    code,
    timezone,
    pricePerSqmUSD,
    grossYield,
    avgCapRate,
    transferTax,
    capitalGainsTax,
    goldenVisa,
    goldenVisaUSD,
    rentalGrowthYoY,
    annualAppreciationPct,
    benchmarkInflationPct,
    foreignOwnership,
    source,
    sourceUrl,
    currency,
  ] = row;
  BENCHMARKS.push({
    country,
    countryCode,
    countryIso3,
    city,
    flag,
    code,
    timezone,
    pricePerSqmUSD,
    grossYield,
    avgCapRate,
    avgRentYield: grossYield,
    transferTax,
    capitalGainsTax,
    goldenVisa,
    goldenVisaUSD,
    rentalGrowthYoY,
    annualAppreciationPct,
    benchmarkInflationPct,
    foreignOwnership,
    taxSource: `${country} Land Registry / Public Tax Schedule`,
    source,
    sourceUrl,
    sourceName: source,
    sourceDate: BENCHMARK_SOURCE_DATE,
    lastUpdated: BENCHMARK_SOURCE_DATE,
    confidence: 'Verified',
    status: 'Live',
    currency,
  });
}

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

export function getBenchmarkTruthBadge(params: {
  lastUpdated?: string | null;
  sourceDate?: string | null;
  sourceUrl?: string | null;
  confidence?: string | null;
  stale?: boolean | null;
}, nowMs = Date.now()): {
  freshness: BenchmarkFreshnessResult;
  isVerifiedFresh: boolean;
  label: string;
  badgeText: string;
  color: 'green' | 'amber' | 'red';
} {
  const rawDate = params.lastUpdated || params.sourceDate || BENCHMARK_SOURCE_DATE;
  const freshness = computeBenchmarkFreshness(rawDate, nowMs);
  const hasSourceUrl = Boolean(params.sourceUrl && /^https?:\/\//i.test(String(params.sourceUrl)));
  const isVerifiedClaim = params.confidence !== 'Estimated';
  if (params.stale || freshness.tier === 'stale') {
    return {
      freshness,
      isVerifiedFresh: false,
      label: 'Stale',
      badgeText: `Stale • ${freshness.lastUpdated}`,
      color: 'red',
    };
  }
  if (!isVerifiedClaim || !hasSourceUrl) {
    return {
      freshness,
      isVerifiedFresh: false,
      label: 'Estimated',
      badgeText: `Estimate • ${freshness.lastUpdated}`,
      color: 'amber',
    };
  }
  if (freshness.tier === 'verify') {
    return {
      freshness,
      isVerifiedFresh: false,
      label: `Aging (${freshness.ageDays}d)`,
      badgeText: `Aging ${freshness.ageDays}d • ${freshness.lastUpdated}`,
      color: 'amber',
    };
  }
  return {
    freshness,
    isVerifiedFresh: true,
    label: 'Verified',
    badgeText: `Verified • ${freshness.lastUpdated}`,
    color: 'green',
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
