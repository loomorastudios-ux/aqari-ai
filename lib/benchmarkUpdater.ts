// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  computeBenchmarkFreshness,
  findCityBenchmark,
  normalizeBenchmarkText,
  validateAiBenchmarkCandidate,
  type AiBenchmarkResearchCandidateInput,
  type CityBenchmarkRecord,
} from './marketBenchmarks.js';
import {
  getAiResearchMetaFromDb,
  getAiResearchQueueFromDb,
  getLiveCityBenchmarksFromDb,
  getSearchedCityEstimateFromDb,
  saveAiResearchMetaToDb,
  saveAiResearchQueueToDb,
  saveLiveCityBenchmarkInDb,
  saveResearchedCityBenchmarkInDb,
  saveSearchedCityEstimateInDb,
  type AiResearchMetaRecord,
  type AiResearchQueueItem,
  type SearchedCityEstimateRecord,
} from './serverStore.js';
import { clearMarketDataCache } from './marketData.js';

export const AI_RESEARCH_MODEL = 'gemini-4-hydrogen';
export const AI_RESEARCH_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SEARCH_CITY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const BENCHMARK_UNAVAILABLE_MESSAGE =
  'AI Research unavailable - using last verified benchmarks';

type BenchmarkAiTestGeneratorFn = (params: {
  cities: CityBenchmarkRecord[];
  prompt: string;
}) => Promise<unknown>;

type CitySearchAiTestFn = (params: {
  city: string;
  country?: string;
  prompt: string;
}) => Promise<unknown>;

let benchmarkAiTestOverride: BenchmarkAiTestGeneratorFn | null = null;
let citySearchAiTestOverride: CitySearchAiTestFn | null = null;

const memorySearchedCityCache = new Map<string, { expiresAt: number; record: SearchedCityEstimateRecord }>();

function isTestOverrideAllowed(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1'
  );
}

export function setBenchmarkAiTestOverride(fn: BenchmarkAiTestGeneratorFn | null): void {
  if (isTestOverrideAllowed()) {
    benchmarkAiTestOverride = fn;
  }
}

export function setCitySearchAiTestOverride(fn: CitySearchAiTestFn | null): void {
  if (isTestOverrideAllowed()) {
    citySearchAiTestOverride = fn;
  }
}

export function clearSearchedCityMemoryCache(): void {
  if (isTestOverrideAllowed()) {
    memorySearchedCityCache.clear();
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function extractJsonArrayOrObject(raw: unknown): any {
  if (raw && typeof raw === 'object') return raw;
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const startArr = text.indexOf('[');
    const endArr = text.lastIndexOf(']');
    if (startArr !== -1 && endArr > startArr) {
      try {
        return JSON.parse(text.slice(startArr, endArr + 1));
      } catch {}
    }
    const startObj = text.indexOf('{');
    const endObj = text.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(text.slice(startObj, endObj + 1));
      } catch {}
    }
  }
  return null;
}

function sanitizeNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

function sanitizeNullableStr(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[<>]/g, '').trim();
  return s ? s : null;
}

export async function runAiBenchmarkResearch(options?: {
  force?: boolean;
  disableAi?: boolean;
}): Promise<{
  ok: boolean;
  success: true;
  unavailable: boolean;
  skipped?: boolean;
  message: string;
  queue: AiResearchQueueItem[];
  urgentLawAlerts: Array<{ city: string; summary: string; sourceUrl: string | null }>;
  meta: AiResearchMetaRecord;
  liveBenchmarks: CityBenchmarkRecord[];
}> {
  const force = Boolean(options?.force);
  const now = Date.now();
  const liveBenchmarks = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
  const existingQueue = await getAiResearchQueueFromDb().catch(() => []);
  const currentMeta = await getAiResearchMetaFromDb().catch(() => ({
    lastAttemptAt: 0,
    lastSuccessAt: 0,
    lastLawCheckAt: 0,
    unavailable: false,
    statusMessage: `Verified benchmarks as of ${BENCHMARK_SOURCE_DATE}`,
  }));

  if (
    !force &&
    currentMeta.lastSuccessAt > 0 &&
    now - currentMeta.lastSuccessAt < AI_RESEARCH_INTERVAL_MS
  ) {
    return {
      ok: true,
      success: true,
      unavailable: false,
      skipped: true,
      message: 'Recent AI benchmark research exists within 7-day cadence.',
      queue: existingQueue,
      urgentLawAlerts: existingQueue
        .filter((q) => q.lawChangeUrgent)
        .map((q) => ({
          city: q.city,
          summary: q.lawChangeSummary || 'Tax/Visa policy shift flagged for review',
          sourceUrl: q.newValues.sourceUrl,
        })),
      meta: currentMeta,
      liveBenchmarks,
    };
  }

  const cityListPrompt = liveBenchmarks
    .map(
      (c) =>
        `- ${c.city}, ${c.country}: current pricePerSqmUSD=${c.pricePerSqmUSD}, grossYield=${c.grossYield}, avgCapRate=${c.avgCapRate}, transferTax=${c.transferTax}, capitalGainsTax="${c.capitalGainsTax}", goldenVisa="${c.goldenVisa}" (official baseline source: ${c.source})`
    )
    .join('\n');

  const prompt = [
    `Date reference: ${todayIsoDate()}.`,
    `Research the latest official residential property market statistics and tax/residency laws for these ${liveBenchmarks.length} cities:`,
    cityListPrompt,
    'ONLY cite authoritative government land registries, tax authorities, and official central statistics (e.g., Oman MoHUP/NCSI, Dubai DLD/FTA, Abu Dhabi DMT, Saudi REGA/ZATCA, Qatar MOJ, UK HMRC/HM Land Registry, US IRS/FHFA/DOF, Singapore URA/IRAS).',
    'If a figure cannot be verified from official sources, set that field to null — NEVER guess or fabricate.',
    'Also check for any urgent changes to transfer taxes, capital gains tax, or golden visa property thresholds.',
    'Return JSON object with key "candidates": array of items { city, pricePerSqmUSD, grossYield, avgCapRate, transferTax, capitalGainsTax, goldenVisa, source, sourceUrl, sourceDate, lawChangeDetected, lawChangeSummary }.',
  ].join('\n\n');

  let rawOutput: unknown = null;
  const activeTestGen = isTestOverrideAllowed() ? benchmarkAiTestOverride : null;

  try {
    if (options?.disableAi) {
      throw new Error('AI research disabled for fallback');
    }
    if (activeTestGen) {
      rawOutput = await activeTestGen({ cities: liveBenchmarks, prompt });
    } else {
      const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY missing');
      }
      const { GoogleGenAI, Type } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      const response = await ai.models.generateContent({
        model: AI_RESEARCH_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a sovereign real estate regulatory researcher. Return verified figures from official land registries and tax authorities only. If unverified, return null. Never fabricate URLs or statistics. Return strict JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              candidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    city: { type: Type.STRING },
                    pricePerSqmUSD: { type: Type.NUMBER, nullable: true },
                    grossYield: { type: Type.NUMBER, nullable: true },
                    avgCapRate: { type: Type.NUMBER, nullable: true },
                    transferTax: { type: Type.NUMBER, nullable: true },
                    capitalGainsTax: { type: Type.STRING, nullable: true },
                    goldenVisa: { type: Type.STRING, nullable: true },
                    source: { type: Type.STRING, nullable: true },
                    sourceUrl: { type: Type.STRING, nullable: true },
                    sourceDate: { type: Type.STRING, nullable: true },
                    lawChangeDetected: { type: Type.BOOLEAN },
                    lawChangeSummary: { type: Type.STRING, nullable: true },
                  },
                  required: ['city'],
                },
              },
            },
            required: ['candidates'],
          },
        },
      });
      rawOutput = (response.text ?? '').trim();
    }
  } catch (err: any) {
    const meta = await saveAiResearchMetaToDb({
      lastAttemptAt: now,
      unavailable: true,
      statusMessage: BENCHMARK_UNAVAILABLE_MESSAGE,
    }).catch(() => ({
      ...currentMeta,
      lastAttemptAt: now,
      unavailable: true,
      statusMessage: BENCHMARK_UNAVAILABLE_MESSAGE,
    }));

    return {
      ok: false,
      success: true,
      unavailable: true,
      message: BENCHMARK_UNAVAILABLE_MESSAGE,
      queue: existingQueue,
      urgentLawAlerts: existingQueue
        .filter((q) => q.lawChangeUrgent)
        .map((q) => ({
          city: q.city,
          summary: q.lawChangeSummary || 'Tax/Visa policy shift flagged for review',
          sourceUrl: q.newValues.sourceUrl,
        })),
      meta,
      liveBenchmarks,
    };
  }

  const parsed = extractJsonArrayOrObject(rawOutput);
  const rawList: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.candidates)
    ? parsed.candidates
    : [];

  if (rawList.length === 0) {
    const meta = await saveAiResearchMetaToDb({
      lastAttemptAt: now,
      unavailable: true,
      statusMessage: BENCHMARK_UNAVAILABLE_MESSAGE,
    }).catch(() => ({
      ...currentMeta,
      lastAttemptAt: now,
      unavailable: true,
      statusMessage: BENCHMARK_UNAVAILABLE_MESSAGE,
    }));
    return {
      ok: false,
      success: true,
      unavailable: true,
      message: BENCHMARK_UNAVAILABLE_MESSAGE,
      queue: existingQueue,
      urgentLawAlerts: [],
      meta,
      liveBenchmarks,
    };
  }

  const queueMap = new Map<string, AiResearchQueueItem>();
  for (const item of existingQueue) {
    queueMap.set(normalizeBenchmarkText(item.city), item);
  }

  const createdIso = new Date(now).toISOString();
  const urgentLawAlerts: Array<{ city: string; summary: string; sourceUrl: string | null }> = [];

  for (const rawItem of rawList) {
    const currentCity = findCityBenchmark(rawItem?.city, undefined, liveBenchmarks);
    if (!currentCity) continue;

    const candidate: AiBenchmarkResearchCandidateInput = {
      city: currentCity.city,
      pricePerSqmUSD: sanitizeNullableNum(rawItem.pricePerSqmUSD),
      grossYield: sanitizeNullableNum(rawItem.grossYield),
      avgCapRate: sanitizeNullableNum(rawItem.avgCapRate),
      transferTax: sanitizeNullableNum(rawItem.transferTax),
      capitalGainsTax: sanitizeNullableStr(rawItem.capitalGainsTax),
      goldenVisa: sanitizeNullableStr(rawItem.goldenVisa),
      source: sanitizeNullableStr(rawItem.source),
      sourceUrl: sanitizeNullableStr(rawItem.sourceUrl),
      sourceDate: sanitizeNullableStr(rawItem.sourceDate) || todayIsoDate(),
      lawChangeDetected: Boolean(rawItem.lawChangeDetected),
      lawChangeSummary: sanitizeNullableStr(rawItem.lawChangeSummary),
    };

    const validation = validateAiBenchmarkCandidate(currentCity, candidate);
    const derivedAvgCap =
      candidate.avgCapRate !== null
        ? candidate.avgCapRate
        : candidate.grossYield !== null
        ? Number((candidate.grossYield * 0.85).toFixed(2))
        : null;

    const queueItem: AiResearchQueueItem = {
      id: `aiq_${currentCity.code.toLowerCase()}_${now}`,
      city: currentCity.city,
      country: currentCity.country,
      countryCode: currentCity.countryCode,
      oldValues: {
        pricePerSqmUSD: currentCity.pricePerSqmUSD,
        grossYield: currentCity.grossYield,
        avgCapRate: currentCity.avgCapRate,
        transferTax: currentCity.transferTax,
        capitalGainsTax: currentCity.capitalGainsTax,
        goldenVisa: currentCity.goldenVisa,
        source: currentCity.source,
        sourceUrl: currentCity.sourceUrl,
        lastUpdated: currentCity.lastUpdated,
      },
      newValues: {
        pricePerSqmUSD: candidate.pricePerSqmUSD,
        grossYield: candidate.grossYield,
        avgCapRate: derivedAvgCap ?? null,
        transferTax: candidate.transferTax,
        capitalGainsTax: candidate.capitalGainsTax,
        goldenVisa: candidate.goldenVisa,
        source: candidate.source,
        sourceUrl: candidate.sourceUrl,
        sourceDate: candidate.sourceDate || todayIsoDate(),
      },
      hasNullFields: validation.hasNullFields,
      missingSourceUrl: validation.missingSourceUrl,
      suspiciousChange: validation.suspiciousChange,
      maxChangePct: validation.maxChangePct,
      flaggedChanges: validation.flaggedChanges,
      lawChangeUrgent: validation.lawChangeUrgent,
      lawChangeSummary:
        candidate.lawChangeSummary ||
        (validation.lawChangeUrgent ? 'Tax or Golden Visa threshold change detected' : null),
      status: validation.recommendedStatus,
      createdAt: createdIso,
    };

    queueMap.set(normalizeBenchmarkText(currentCity.city), queueItem);

    if (queueItem.lawChangeUrgent) {
      urgentLawAlerts.push({
        city: queueItem.city,
        summary: queueItem.lawChangeSummary || 'Tax or Golden Visa rule change flagged',
        sourceUrl: queueItem.newValues.sourceUrl,
      });
    }
  }

  const savedQueue = await saveAiResearchQueueToDb(Array.from(queueMap.values()));
  const meta = await saveAiResearchMetaToDb({
    lastAttemptAt: now,
    lastSuccessAt: now,
    lastLawCheckAt: now,
    unavailable: false,
    statusMessage: `AI research queued ${savedQueue.length} cities for Admin review (${todayIsoDate()})`,
  });

  return {
    ok: true,
    success: true,
    unavailable: false,
    message: `AI research complete: ${savedQueue.length} item(s) queued for Admin review (live benchmarks unchanged until approved).`,
    queue: savedQueue,
    urgentLawAlerts,
    meta,
    liveBenchmarks,
  };
}

export async function reviewAiBenchmarkQueueItem(params: {
  action: 'approve' | 'reject' | 'approveAllVerified';
  city?: string;
  id?: string;
  adminEmail?: string;
}): Promise<{
  success: boolean;
  approvedCities: string[];
  rejectedCities: string[];
  skippedCities: string[];
  queue: AiResearchQueueItem[];
  cityBenchmarks: CityBenchmarkRecord[];
}> {
  const queue = await getAiResearchQueueFromDb();
  const approvedCities: string[] = [];
  const rejectedCities: string[] = [];
  const skippedCities: string[] = [];
  const todayISO = todayIsoDate();

  const applyQueueItemToLive = async (item: AiResearchQueueItem) => {
    const validIncomingPrice =
      typeof item.newValues.pricePerSqmUSD === 'number' &&
      Number.isFinite(item.newValues.pricePerSqmUSD) &&
      item.newValues.pricePerSqmUSD > 0;
    const patch: Partial<CityBenchmarkRecord> = {
      ...(validIncomingPrice
        ? { pricePerSqmUSD: Math.round(item.newValues.pricePerSqmUSD as number), stale: false }
        : { stale: true }),
      ...(typeof item.newValues.grossYield === 'number' && Number.isFinite(item.newValues.grossYield) && item.newValues.grossYield > 0
        ? {
            grossYield: item.newValues.grossYield,
            avgRentYield: item.newValues.grossYield,
          }
        : {}),
      ...(typeof item.newValues.avgCapRate === 'number' && Number.isFinite(item.newValues.avgCapRate) && item.newValues.avgCapRate > 0
        ? { avgCapRate: item.newValues.avgCapRate }
        : {}),
      ...(typeof item.newValues.transferTax === 'number' && Number.isFinite(item.newValues.transferTax) && item.newValues.transferTax >= 0
        ? { transferTax: item.newValues.transferTax }
        : {}),
      ...(item.newValues.capitalGainsTax
        ? { capitalGainsTax: item.newValues.capitalGainsTax }
        : {}),
      ...(item.newValues.goldenVisa ? { goldenVisa: item.newValues.goldenVisa } : {}),
      ...(item.newValues.source
        ? {
            source: item.newValues.source,
            sourceName: item.newValues.source,
          }
        : {}),
      ...(item.newValues.sourceUrl ? { sourceUrl: item.newValues.sourceUrl } : {}),
      lastUpdated: todayISO,
      sourceDate: todayISO,
      confidence: 'Verified',
      status: 'Live',
    };
    await saveLiveCityBenchmarkInDb(item.city, patch);
  };

  let remainingQueue: AiResearchQueueItem[] = [...queue];

  if (params.action === 'approveAllVerified') {
    const nextQueue: AiResearchQueueItem[] = [];
    for (const item of queue) {
      const isCleanVerified =
        !item.hasNullFields &&
        !item.missingSourceUrl &&
        !item.suspiciousChange &&
        item.status === 'Pending Review';
      if (isCleanVerified) {
        await applyQueueItemToLive(item);
        approvedCities.push(item.city);
      } else {
        skippedCities.push(item.city);
        nextQueue.push(item);
      }
    }
    remainingQueue = nextQueue;
  } else {
    const normTargetCity = normalizeBenchmarkText(params.city);
    const targetId = String(params.id || '').trim();
    const target = queue.find(
      (q) =>
        (targetId && q.id === targetId) ||
        (normTargetCity && normalizeBenchmarkText(q.city) === normTargetCity)
    );
    if (!target) {
      const currentBenchmarks = await getLiveCityBenchmarksFromDb();
      return {
        success: false,
        approvedCities: [],
        rejectedCities: [],
        skippedCities: [],
        queue,
        cityBenchmarks: currentBenchmarks,
      };
    }

    if (params.action === 'approve') {
      await applyQueueItemToLive(target);
      approvedCities.push(target.city);
      remainingQueue = queue.filter((q) => q.city !== target.city);
    } else {
      rejectedCities.push(target.city);
      remainingQueue = queue.filter((q) => q.city !== target.city);
    }
  }

  const savedQueue = await saveAiResearchQueueToDb(remainingQueue);
  const cityBenchmarks = await getLiveCityBenchmarksFromDb();
  if (approvedCities.length > 0) {
    await clearMarketDataCache().catch(() => {});
  }

  return {
    success: true,
    approvedCities,
    rejectedCities,
    skippedCities,
    queue: savedQueue,
    cityBenchmarks,
  };
}

export async function editLiveCityBenchmark(params: {
  city: string;
  patch: Partial<CityBenchmarkRecord>;
}): Promise<{
  updated: CityBenchmarkRecord;
  cityBenchmarks: CityBenchmarkRecord[];
  queue: AiResearchQueueItem[];
}> {
  const safePatch = { ...params.patch };
  if (safePatch.pricePerSqmUSD !== undefined) {
    const pNum = Number(safePatch.pricePerSqmUSD);
    if (!Number.isFinite(pNum) || pNum <= 0) {
      delete safePatch.pricePerSqmUSD;
      safePatch.stale = true;
    } else {
      safePatch.pricePerSqmUSD = Math.round(pNum);
      safePatch.stale = false;
    }
  }
  const { updated, benchmarks } = await saveLiveCityBenchmarkInDb(params.city, {
    ...safePatch,
    lastUpdated: todayIsoDate(),
    sourceDate: todayIsoDate(),
    confidence: 'Verified',
    status: 'Live',
  });
  const currentQueue = await getAiResearchQueueFromDb();
  const filteredQueue = currentQueue.filter(
    (q) => normalizeBenchmarkText(q.city) !== normalizeBenchmarkText(params.city)
  );
  const savedQueue =
    filteredQueue.length !== currentQueue.length
      ? await saveAiResearchQueueToDb(filteredQueue)
      : currentQueue;
  await clearMarketDataCache().catch(() => {});
  return {
    updated,
    cityBenchmarks: benchmarks,
    queue: savedQueue,
  };
}

export async function searchAnyCityBenchmark(params: {
  city: string;
  country?: string;
  disableAi?: boolean;
}): Promise<
  | {
      success: true;
      available: true;
      isVerified: true;
      confidence: 'Verified';
      confidencePct: number;
      label: string;
      freshness: ReturnType<typeof computeBenchmarkFreshness>;
      benchmark: CityBenchmarkRecord;
    }
  | {
      success: true;
      available: true;
      isVerified: false;
      confidence: 'Estimated';
      confidencePct: number;
      label: string;
      freshness: ReturnType<typeof computeBenchmarkFreshness>;
      estimate: SearchedCityEstimateRecord;
    }
  | {
      success: false;
      available: false;
      isVerified: false;
      message: string;
    }
> {
  const rawCity = String(params.city || '').replace(/[<>]/g, '').trim();
  const rawCountry = String(params.country || '').replace(/[<>]/g, '').trim();
  if (!rawCity || rawCity.length < 2) {
    return {
      success: false,
      available: false,
      isVerified: false,
      message: 'Please enter a valid city name (at least 2 characters).',
    };
  }

  const liveBenchmarks = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
  const verifiedMatch = findCityBenchmark(rawCity, rawCountry, liveBenchmarks);
  if (verifiedMatch) {
    return {
      success: true,
      available: true,
      isVerified: true,
      confidence: 'Verified',
      confidencePct: 95,
      label: `Verified Registry Benchmark - Updated: ${verifiedMatch.lastUpdated}`,
      freshness: computeBenchmarkFreshness(verifiedMatch.lastUpdated),
      benchmark: verifiedMatch,
    };
  }

  const cacheKey = normalizeBenchmarkText(`${rawCity}|${rawCountry}`);
  const now = Date.now();
  const memHit = memorySearchedCityCache.get(cacheKey);
  if (memHit && memHit.expiresAt > now) {
    const rec = { ...memHit.record, cached: true, confidence: 'Estimated' as const };
    return {
      success: true,
      available: true,
      isVerified: false,
      confidence: 'Estimated',
      confidencePct: rec.confidencePct,
      label: `Estimated - Public Sources + AI, Updated: ${rec.lastUpdated}`,
      freshness: computeBenchmarkFreshness(rec.lastUpdated),
      estimate: rec,
    };
  }

  const dbHit = await getSearchedCityEstimateFromDb(rawCity).catch(() => null);
  if (dbHit) {
    const enforced: SearchedCityEstimateRecord = {
      ...dbHit,
      confidence: 'Estimated',
      label: `Estimated - Public Sources + AI, Updated: ${dbHit.lastUpdated}`,
    };
    memorySearchedCityCache.set(cacheKey, {
      expiresAt: now + SEARCH_CITY_CACHE_TTL_MS,
      record: enforced,
    });
    return {
      success: true,
      available: true,
      isVerified: false,
      confidence: 'Estimated',
      confidencePct: enforced.confidencePct,
      label: enforced.label,
      freshness: computeBenchmarkFreshness(enforced.lastUpdated),
      estimate: enforced,
    };
  }

  const todayISO = todayIsoDate();
  const prompt = [
    `Provide a conservative estimated residential real estate market benchmark for: ${rawCity}${rawCountry ? `, ${rawCountry}` : ''}.`,
    'Base figures on Numbeo, Global Property Guide, World Bank, and public national statistics.',
    'If an exact field is uncertain, provide conservative indicative estimates and lower confidencePct (45-78). NEVER claim official verified registry status.',
    'Return JSON with keys: city, country, currency, pricePerSqmUSD, grossYield, avgCapRate, transferTax, capitalGainsTax, goldenVisa, rentalGrowthYoY, source, confidencePct.',
  ].join('\n');

  let parsedEst: any = null;
  const activeSearchTestFn = isTestOverrideAllowed() ? citySearchAiTestOverride : null;
  const runWithTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CITY_RESEARCH_TIMEOUT')), ms);
      promise.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  try {
    if (params.disableAi) {
      throw new Error('AI disabled');
    }
    if (activeSearchTestFn) {
      const testOut = await runWithTimeout(
        activeSearchTestFn({ city: rawCity, country: rawCountry, prompt }),
        28000
      );
      parsedEst = extractJsonArrayOrObject(testOut);
    } else {
      const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY missing');
      }
      const { GoogleGenAI, Type } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      const response = await runWithTimeout(
        ai.models.generateContent({
          model: AI_RESEARCH_MODEL,
          contents: prompt,
          config: {
            systemInstruction:
              'You estimate residential property market benchmarks from public statistics (Numbeo, Global Property Guide, World Bank). Return conservative estimates strictly in JSON. Never claim Verified or Official Registry status.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                city: { type: Type.STRING },
                country: { type: Type.STRING },
                currency: { type: Type.STRING },
                pricePerSqmUSD: { type: Type.NUMBER },
                grossYield: { type: Type.NUMBER },
                avgCapRate: { type: Type.NUMBER },
                transferTax: { type: Type.NUMBER },
                capitalGainsTax: { type: Type.STRING },
                goldenVisa: { type: Type.STRING },
                rentalGrowthYoY: { type: Type.NUMBER },
                source: { type: Type.STRING },
                confidencePct: { type: Type.NUMBER },
              },
              required: ['city', 'country', 'pricePerSqmUSD', 'grossYield', 'avgCapRate'],
            },
          },
        }),
        28000
      );
      parsedEst = extractJsonArrayOrObject((response.text ?? '').trim());
    }
  } catch {
    parsedEst = null;
  }

  if (!parsedEst || !Number.isFinite(Number(parsedEst.pricePerSqmUSD)) || Number(parsedEst.pricePerSqmUSD) <= 0) {
    return {
      success: false,
      available: false,
      isVerified: false,
      message: `Public + AI benchmark estimate temporarily unavailable for ${rawCity} (max 30s lookup). Enter your local price and rent manually or pick one of the 100 verified cities.`,
    };
  }

  const grossYield = Math.max(1, Math.min(20, Number(parsedEst.grossYield || 5.2)));
  const avgCapRate = Math.max(
    1,
    Math.min(18, Number(parsedEst.avgCapRate || Number((grossYield * 0.84).toFixed(2))))
  );
  const confidencePct = Math.max(
    35,
    Math.min(79, Math.round(Number(parsedEst.confidencePct || 62)))
  );

  const estimateRecord: SearchedCityEstimateRecord = {
    city: sanitizeNullableStr(parsedEst.city) || rawCity,
    country: sanitizeNullableStr(parsedEst.country) || rawCountry || 'Global',
    currency: sanitizeNullableStr(parsedEst.currency) || 'USD',
    pricePerSqmUSD: Math.max(250, Math.round(Number(parsedEst.pricePerSqmUSD))),
    grossYield: Number(grossYield.toFixed(2)),
    avgCapRate: Number(avgCapRate.toFixed(2)),
    transferTax: Math.max(0, Math.min(60, Number(parsedEst.transferTax ?? 3.0))),
    capitalGainsTax:
      sanitizeNullableStr(parsedEst.capitalGainsTax) || 'Verify with local tax counsel',
    goldenVisa: sanitizeNullableStr(parsedEst.goldenVisa) || 'Verify locally',
    rentalGrowthYoY: Number(Number(parsedEst.rentalGrowthYoY ?? 4.0).toFixed(2)),
    source:
      sanitizeNullableStr(parsedEst.source) ||
      'Numbeo / Global Property Guide + AI Estimate',
    lastUpdated: todayISO,
    updatedAt: now,
    confidence: 'Estimated',
    confidencePct,
    label: `Estimate • Public Sources + AI (Updated: ${todayISO})`,
    cached: false,
  };

  memorySearchedCityCache.set(cacheKey, {
    expiresAt: now + SEARCH_CITY_CACHE_TTL_MS,
    record: estimateRecord,
  });
  await Promise.all([
    saveSearchedCityEstimateInDb(rawCity, estimateRecord).catch(() => {}),
    saveResearchedCityBenchmarkInDb({
      city: estimateRecord.city,
      country: estimateRecord.country,
      currency: estimateRecord.currency,
      pricePerSqmUSD: estimateRecord.pricePerSqmUSD,
      grossYield: estimateRecord.grossYield,
      avgCapRate: estimateRecord.avgCapRate,
      transferTax: estimateRecord.transferTax,
      capitalGainsTax: estimateRecord.capitalGainsTax,
      goldenVisa: estimateRecord.goldenVisa,
      rentalGrowthYoY: estimateRecord.rentalGrowthYoY,
      source: estimateRecord.source,
      lastUpdated: estimateRecord.lastUpdated,
      confidence: 'Estimated',
    }).catch(() => {}),
  ]);

  return {
    success: true,
    available: true,
    isVerified: false,
    confidence: 'Estimated',
    confidencePct: estimateRecord.confidencePct,
    label: estimateRecord.label,
    freshness: computeBenchmarkFreshness(estimateRecord.lastUpdated),
    estimate: estimateRecord,
  };
}
