// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import { CurrencyCode, MarketMatrixRow } from '../types';
import {
  FALLBACK_CURRENCY_RATES,
  CURRENCY_RATES,
  EXCHANGE_RATE_API_URL,
} from '../constants';
import {
  getDeterministicMarketData,
  LiveMarketResponse,
  LiveMarketCity,
} from '../../lib/marketData';
import type { MarketNewsArticle } from '../../lib/marketNews';

const FX_CACHE_KEY = 'aqari_fx_rates_cache_v2';
const MARKET_CACHE_KEY = 'aqari_live_market_cache_v2';
const NEWS_CACHE_KEY = 'aqari_news_cache_v3';
const NEWS_CLIENT_CACHE_MS = 6 * 60 * 60 * 1000;

export type { LiveMarketResponse, LiveMarketCity, MarketNewsArticle };

export async function fetchLiveExchangeRates(): Promise<Record<CurrencyCode, number>> {
  try {
    const cached = localStorage.getItem(FX_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.timestamp < 3600000 && parsed.rates) {
        Object.assign(CURRENCY_RATES, parsed.rates);
        return parsed.rates;
      }
    }
  } catch {
    // Ignore cache error
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(EXCHANGE_RATE_API_URL, { signal: controller.signal });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      if (data && data.rates) {
        const liveRates: Record<CurrencyCode, number> = {
          USD: 1,
          OMR: data.rates.OMR || FALLBACK_CURRENCY_RATES.OMR,
          AED: data.rates.AED || FALLBACK_CURRENCY_RATES.AED,
          GBP: data.rates.GBP || FALLBACK_CURRENCY_RATES.GBP,
        };

        Object.assign(CURRENCY_RATES, liveRates);
        localStorage.setItem(
          FX_CACHE_KEY,
          JSON.stringify({
            rates: liveRates,
            timestamp: Date.now(),
          })
        );
        return liveRates;
      }
    }
  } catch (err) {
    console.warn('Live FX fetch failed, using last cached/pegged rates', err);
  }

  return FALLBACK_CURRENCY_RATES;
}

/**
 * Single source of truth for live market metrics across benchmark cities
 * GET /api/app?action=market-live (backed by World Bank, FRED, ExchangeRate API + city benchmarks)
 */
export async function fetchLiveMarketData(): Promise<LiveMarketResponse> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch('/api/app?action=market-live', { signal: controller.signal });
    clearTimeout(timeout);

    if (res.ok) {
      const data: LiveMarketResponse = await res.json();
      if (data && Array.isArray(data.cities) && data.cities.length > 0) {
        if (data.macro?.fx_rates) {
          CURRENCY_RATES.OMR = data.macro.fx_rates.OMR || CURRENCY_RATES.OMR;
          CURRENCY_RATES.AED = data.macro.fx_rates.AED || CURRENCY_RATES.AED;
          CURRENCY_RATES.GBP = data.macro.fx_rates.GBP || CURRENCY_RATES.GBP;
        }
        try {
          localStorage.setItem(
            MARKET_CACHE_KEY,
            JSON.stringify({
              data,
              timestamp: Date.now(),
            })
          );
        } catch {}
        return data;
      }
    }
  } catch (err) {
    console.warn('Could not reach /api/market/live, checking last cached snapshot', err);
  }

  try {
    const cached = localStorage.getItem(MARKET_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.data?.cities) {
        return { ...(parsed.data as LiveMarketResponse), stale: true };
      }
    }
  } catch {}

  return getDeterministicMarketData();
}

export async function fetchLiveNews(): Promise<{
  success: boolean;
  articles: MarketNewsArticle[];
  lastSyncedIso?: string;
  stale?: boolean;
}> {
  let cachedPayload: { articles: MarketNewsArticle[]; lastSyncedIso: string; timestamp: number } | null = null;
  try {
    const raw = localStorage.getItem(NEWS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.articles) && parsed.articles.length > 0) {
        cachedPayload = {
          articles: parsed.articles.slice(0, 12),
          lastSyncedIso: parsed.lastSyncedIso || new Date(parsed.timestamp || Date.now()).toISOString(),
          timestamp: Number(parsed.timestamp || 0),
        };
        if (Date.now() - cachedPayload.timestamp < NEWS_CLIENT_CACHE_MS) {
          return {
            success: true,
            articles: cachedPayload.articles,
            lastSyncedIso: cachedPayload.lastSyncedIso,
            stale: false,
          };
        }
      }
    }
  } catch {}

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/app?action=news', { signal: controller.signal });
    clearTimeout(timeout);
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.articles) && json.articles.length > 0) {
        const sliced = json.articles.slice(0, 12);
        const syncedIso = json.lastSyncedIso || new Date().toISOString();
        try {
          localStorage.setItem(
            NEWS_CACHE_KEY,
            JSON.stringify({
              articles: sliced,
              lastSyncedIso: syncedIso,
              timestamp: Date.now(),
            })
          );
        } catch {}
        return {
          success: true,
          articles: sliced,
          lastSyncedIso: syncedIso,
          stale: Boolean(json.stale),
        };
      }
    }
  } catch {}

  if (cachedPayload) {
    return {
      success: true,
      articles: cachedPayload.articles,
      lastSyncedIso: cachedPayload.lastSyncedIso,
      stale: true,
    };
  }
  return { success: false, articles: [], stale: true };
}

export function mapLiveCitiesToMatrix(live: LiveMarketResponse): MarketMatrixRow[] {
  const foreignOwnershipMap: Record<string, string> = {
    Muscat: '100% Freehold in ITC Zones',
    Dubai: '100% Freehold Designated Areas',
    'Abu Dhabi': '100% Freehold Investment Zones',
    Riyadh: 'Foreign Freehold via REGA Approval',
    Jeddah: 'Foreign Freehold via REGA Approval',
    Doha: '100% Freehold Designated Zones',
    'Kuwait City': 'GCC Citizens / Approved Structures',
    London: 'Freehold & Leasehold Open',
    'New York': '100% Freehold Worldwide',
  };

  const goldenVisaMap: Record<string, number | null> = {
    Muscat: 650000,
    Dubai: 545000,
    'Abu Dhabi': 545000,
    Riyadh: 1060000,
    Jeddah: 1060000,
    Doha: 1000000,
    'Kuwait City': null,
    London: null,
    'New York': 800000,
  };

  const taxSourceMap: Record<string, string> = {
    Muscat: 'Oman Ministry of Housing & Urban Planning / Royal Decree 29/2018 (ITC)',
    Dubai: 'Dubai Land Department (DLD) & UAE Federal Tax Authority',
    'Abu Dhabi': 'Abu Dhabi DMT & UAE Federal Tax Authority',
    Riyadh: 'Saudi REGA / ZATCA Real Estate Transaction Tax (RETT)',
    Jeddah: 'Saudi REGA / ZATCA Real Estate Transaction Tax (RETT)',
    Doha: 'Qatar Ministry of Justice / Real Estate Registry',
    'Kuwait City': 'Kuwait Ministry of Justice Registry',
    London: 'HM Revenue & Customs (HMRC) SDLT & Non-Resident CGT',
    'New York': 'NYC Dept. of Finance / NYS Dept. of Taxation & IRS',
  };

  return live.cities.map((c) => ({
    city: c.city,
    country: c.country,
    flag: c.flag,
    basePriceSqMUSD: c.price_per_m2,
    avgGrossYield: c.gross_yield,
    transferTaxPct: c.transfer_tax,
    foreignOwnership: foreignOwnershipMap[c.city] || '100% Freehold Open',
    capitalGainsTax: c.capital_gains_tax,
    goldenVisaUSD: goldenVisaMap[c.city] ?? null,
    rentalGrowthYoY: c.rental_yoy,
    inflationPct: c.inflation_pct,
    benchmarkLabel: c.benchmark_label,
    source: c.source || 'Public market reports / Numbeo / Global Property Guide - as of Nov 2026',
    updatedDate: (c as any).updated_date || live.last_synced_display || 'Nov 2026',
    dataType: ((c as any).data_type as 'Actual' | 'Estimated' | 'Demo') || 'Estimated',
    taxSource: taxSourceMap[c.city] || `${c.country} Tax & Land Registry`,
    taxVerifiedDate: 'Nov 2026',
  }));
}

export async function fetchMarketData(): Promise<MarketMatrixRow[]> {
  const live = await fetchLiveMarketData();
  return mapLiveCitiesToMatrix(live);
}
