// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.

export interface MarketNewsArticle {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  category?: 'Real Estate' | 'World Bank / FRED';
}

export const NEWS_CACHE_MS = 6 * 60 * 60 * 1000; // 6 hours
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
    .trim();
}

function extractTag(xmlBlock: string, tag: string): string {
  const match = xmlBlock.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXmlEntities(match[1]) : '';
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
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AQARI-Terminal/1.0)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const parsed: MarketNewsArticle[] = [];
    for (const item of items.slice(0, maxCount)) {
      const title = extractTag(item, 'title');
      const link = extractTag(item, 'link');
      const pubDate = extractTag(item, 'pubDate');
      const source = extractTag(item, 'source') || defaultSource;
      if (title && link) {
        parsed.push({ title, link, pubDate, source, category });
      }
    }
    return parsed;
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
  if (!forceRefresh && cachedArticles.length > 0 && now - cachedNewsAt < NEWS_CACHE_MS) {
    return {
      success: true,
      articles: cachedArticles.slice(0, MAX_NEWS_ITEMS),
      lastSyncedIso: new Date(cachedNewsAt).toISOString(),
      stale: false,
    };
  }

  const [reNewsRes, macroNewsRes] = await Promise.allSettled([
    fetchRssFeed(
      'https://news.google.com/rss/search?q=real+estate+property+market+Dubai+London+Oman&hl=en-US&gl=US&ceid=US:en',
      'Google News',
      'Real Estate',
      10
    ),
    fetchRssFeed(
      'https://news.google.com/rss/search?q=("World Bank"+OR+"FRED"+OR+"Federal+Reserve")+housing+OR+inflation+OR+interest+rates&hl=en-US&gl=US&ceid=US:en',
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

  if (cachedArticles.length > 0) {
    return {
      success: true,
      articles: cachedArticles.slice(0, MAX_NEWS_ITEMS),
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

