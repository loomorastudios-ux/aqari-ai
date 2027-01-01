// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.

export interface MarketNewsArticle {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  summary: string;
  city?: string;
  category?: 'Real Estate' | 'World Bank / FRED';
}

export const NEWS_CACHE_MS = 6 * 60 * 60 * 1000; // 6 hours
export const NEWS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const MAX_NEWS_ITEMS = 12;
let cachedArticles: MarketNewsArticle[] = [];
let cachedNewsAt = 0;

function decodeXmlEntities(str: string): string {
  return (str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

function stripHtmlTags(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(xmlBlock: string, tag: string): string {
  const match = xmlBlock.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXmlEntities(match[1]) : '';
}

const CITY_TAG_MATCHERS: Array<{ city: string; regex: RegExp }> = [
  { city: 'Muscat', regex: /\b(?:muscat|oman)\b/i },
  { city: 'Dubai', regex: /\bdubai\b/i },
  { city: 'Abu Dhabi', regex: /\babu dhabi\b/i },
  { city: 'Riyadh', regex: /\briyadh\b/i },
  { city: 'Jeddah', regex: /\bjeddah\b/i },
  { city: 'Doha', regex: /\b(?:doha|qatar)\b/i },
  { city: 'London', regex: /\blondon\b/i },
  { city: 'New York', regex: /\b(?:new york|manhattan|nyc)\b/i },
  { city: 'Miami', regex: /\bmiami\b/i },
  { city: 'Singapore', regex: /\bsingapore\b/i },
];

export function detectArticleCityTag(text: string): string | undefined {
  for (const item of CITY_TAG_MATCHERS) {
    if (item.regex.test(text)) return item.city;
  }
  return undefined;
}

export function isArticleWithinMaxAge(pubDate: string, nowMs = Date.now()): boolean {
  if (!pubDate) return true;
  const parsed = Date.parse(pubDate);
  if (!Number.isFinite(parsed)) return true;
  return nowMs - parsed <= NEWS_MAX_AGE_MS;
}

export function parseRssItemsXml(
  xml: string,
  defaultSource: string,
  category: 'Real Estate' | 'World Bank / FRED',
  maxCount: number,
  nowMs = Date.now()
): MarketNewsArticle[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const parsed: MarketNewsArticle[] = [];
  for (const item of items) {
    const title = stripHtmlTags(extractTag(item, 'title'));
    const link = extractTag(item, 'link');
    const pubDate = extractTag(item, 'pubDate');
    const source = stripHtmlTags(extractTag(item, 'source')) || defaultSource;
    const rawDesc = extractTag(item, 'description');
    const cleanDesc = stripHtmlTags(rawDesc);
    if (!title || !link) continue;
    if (!isArticleWithinMaxAge(pubDate, nowMs)) continue;
    const summary =
      cleanDesc && cleanDesc.toLowerCase() !== title.toLowerCase()
        ? cleanDesc
        : `${title} (${source}).`;
    const city = detectArticleCityTag(`${title} ${summary}`);
    parsed.push({
      title,
      link,
      pubDate,
      source,
      summary,
      ...(city ? { city } : {}),
      category,
    });
    if (parsed.length >= maxCount) break;
  }
  return parsed;
}

async function fetchRssFeed(
  url: string,
  defaultSource: string,
  category: 'Real Estate' | 'World Bank / FRED',
  maxCount: number
): Promise<MarketNewsArticle[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DARZONIQ-Terminal/1.0)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItemsXml(xml, defaultSource, category, maxCount);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGoogleMarketNews(forceRefresh = false): Promise<{
  success: boolean;
  articles: MarketNewsArticle[];
  lastSyncedIso: string;
  stale?: boolean;
}> {
  const now = Date.now();
  const freshCached = cachedArticles.filter((a) => isArticleWithinMaxAge(a.pubDate, now));
  if (!forceRefresh && freshCached.length > 0 && now - cachedNewsAt < NEWS_CACHE_MS) {
    return {
      success: true,
      articles: freshCached.slice(0, MAX_NEWS_ITEMS),
      lastSyncedIso: new Date(cachedNewsAt).toISOString(),
      stale: false,
    };
  }

  const [reNewsRes, macroNewsRes] = await Promise.allSettled([
    fetchRssFeed(
      'https://news.google.com/rss/search?q=real+estate+property+market+Dubai+London+Oman+when:7d&hl=en-US&gl=US&ceid=US:en',
      'Google News',
      'Real Estate',
      12
    ),
    fetchRssFeed(
      'https://news.google.com/rss/search?q=("World Bank"+OR+"FRED"+OR+"Federal+Reserve")+housing+OR+inflation+OR+interest+rates+when:7d&hl=en-US&gl=US&ceid=US:en',
      'World Bank / FRED Wire',
      'World Bank / FRED',
      4
    ),
  ]);

  const reList = reNewsRes.status === 'fulfilled' ? reNewsRes.value : [];
  const macroList = macroNewsRes.status === 'fulfilled' ? macroNewsRes.value : [];

  const seenTitles = new Set<string>();
  const combined: MarketNewsArticle[] = [];
  for (const item of [...reList, ...macroList]) {
    const key = item.title.toLowerCase().trim();
    if (!key || seenTitles.has(key)) continue;
    if (!isArticleWithinMaxAge(item.pubDate, now)) continue;
    seenTitles.add(key);
    combined.push(item);
    if (combined.length >= MAX_NEWS_ITEMS) break;
  }

  if (combined.length > 0) {
    cachedArticles = combined;
    cachedNewsAt = now;
    return {
      success: true,
      articles: combined,
      lastSyncedIso: new Date(now).toISOString(),
      stale: false,
    };
  }

  if (freshCached.length > 0) {
    return {
      success: true,
      articles: freshCached.slice(0, MAX_NEWS_ITEMS),
      lastSyncedIso: new Date(cachedNewsAt || now).toISOString(),
      stale: true,
    };
  }

  return {
    success: false,
    articles: [],
    lastSyncedIso: new Date(now).toISOString(),
    stale: true,
  };
}
