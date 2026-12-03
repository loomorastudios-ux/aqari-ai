// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import type { UnderwritingInputs, UnderwritingResult } from './underwriting.js';
import type { MarketDataResult } from './marketData.js';
import { MARKET_CACHE_TTL_SECONDS, MARKET_CACHE_TTL_MS } from './marketData.js';
import {
  BENCHMARKS,
  VALUATION_DISCLAIMER,
  findCityBenchmark,
  type CityBenchmarkRecord,
} from './marketBenchmarks.js';
import { getRedisClient, isRedisConfigured } from './serverStore.js';

export const AI_MODEL = 'gemini-4-hydrogen';
export const AI_TEMPERATURE = 0.2;
export const AI_MAX_OUTPUT_TOKENS = 800;

export { VALUATION_DISCLAIMER };
export const AI_DISCLAIMER_EN =
  'This is an AI-assisted estimate, not financial advice. Verify prices, rents, laws with local sources before investing.';
export const AI_DISCLAIMER_AR =
  'هذا تقدير مدعوم بالذكاء الاصطناعي وليس نصيحة مالية. تحقق من الأسعار والإيجارات والقوانين من المصادر المحلية قبل الاستثمار.';

export const AI_SYSTEM_PROMPT =
  "You are a real estate analyst. NEVER invent prices, rents, cap rates, laws, or market trends. If you do not know, say 'Data not available'. Do NOT guess. Use ONLY the numbers provided in input. Do NOT change calculated metrics. If a cityBenchmark is provided, compare the property against that city benchmark explicitly using its exact benchmark averages and source. Always include 'Investment analysis from your inputs, not an official valuation.' in summary. If market data is missing, set confidence to LOW and add warning 'Market data unavailable'. Return strict JSON matching the schema.";

export type AiRecommendation = 'BUY' | 'HOLD' | 'AVOID' | 'NEEDS_REVIEW';
export type AiConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface AiAnalysisOutput {
  summary: string;
  strengths: string[];
  risks: string[];
  recommendation: AiRecommendation;
  confidence: AiConfidence;
  assumptions: string[];
  warnings: string[];
}

export interface AiValidationFailure {
  ok: false;
  error: 'AI validation failed';
  reason: string;
  fallback: AiAnalysisOutput;
}

export interface AiValidationSuccess {
  ok: true;
  analysis: AiAnalysisOutput;
}

export type AiValidationResult = AiValidationSuccess | AiValidationFailure;

export interface GenerateAiAnalysisResult {
  ok: boolean;
  error?: 'AI validation failed';
  reason?: string;
  cached: boolean;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  analysis: AiAnalysisOutput;
  fallback: AiAnalysisOutput;
  systemPrompt: string;
  userPrompt: string;
}

const VALID_RECOMMENDATIONS = new Set<AiRecommendation>(['BUY', 'HOLD', 'AVOID', 'NEEDS_REVIEW']);
const VALID_CONFIDENCE = new Set<AiConfidence>(['HIGH', 'MEDIUM', 'LOW']);
const memoryAiCache = new Map<string, { expiresAt: number; value: AiAnalysisOutput }>();

type AiGeneratorFn = (req: {
  model: string;
  systemInstruction: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
}) => Promise<unknown>;

let testGeneratorOverride: AiGeneratorFn | null = null;

export function setAiTestGenerator(fn: AiGeneratorFn | null): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1'
  ) {
    testGeneratorOverride = fn;
  }
}

export function clearAiTestCache(): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1'
  ) {
    memoryAiCache.clear();
  }
}

export function buildAiFallbackAnalysis(assumptions: string[] = [], reason?: string): AiAnalysisOutput {
  return {
    summary: 'Analysis unavailable, calculated metrics only',
    strengths: [],
    risks: ['Market data unavailable'],
    recommendation: 'NEEDS_REVIEW',
    confidence: 'LOW',
    assumptions: Array.isArray(assumptions) ? assumptions.map(String) : [],
    warnings: reason ? ['AI validation failed', reason] : ['AI validation failed'],
  };
}

export function buildAiUserPrompt(params: {
  propertyTitle: string;
  city: string;
  country: string;
  inputs: UnderwritingInputs;
  underwriting: UnderwritingResult;
  marketData: MarketDataResult;
  cityBenchmark?: CityBenchmarkRecord | null;
  timestamp: string;
}): string {
  const { propertyTitle, city, country, inputs, underwriting, marketData, timestamp } = params;
  const resolvedCityBenchmark =
    params.cityBenchmark !== undefined
      ? params.cityBenchmark
      : findCityBenchmark(city, country);
  const payload = {
    propertyTitle,
    city,
    country,
    timestamp,
    marketDataAvailable: Boolean(marketData.available),
    marketData: marketData.available
      ? {
          source: marketData.source,
          timestamp: marketData.timestamp,
          data: marketData.data,
        }
      : null,
    cityBenchmark: resolvedCityBenchmark
      ? {
          country: resolvedCityBenchmark.country,
          city: resolvedCityBenchmark.city,
          avgCapRate: resolvedCityBenchmark.avgCapRate,
          avgRentYield: resolvedCityBenchmark.avgRentYield,
          sourceName: resolvedCityBenchmark.sourceName,
          sourceDate: resolvedCityBenchmark.sourceDate,
          currency: resolvedCityBenchmark.currency,
        }
      : null,
    userInputs: {
      priceUSD: inputs.priceUSD,
      rentUSD: inputs.rentUSD,
      downPaymentPct: inputs.downPaymentPct ?? 30,
      interestRatePct: inputs.interestRatePct ?? 5.5,
      operatingExpensePct: inputs.operatingExpensePct ?? 15,
      vacancyRatePct: inputs.vacancyRatePct ?? 0,
      loanTermYears: inputs.loanTermYears ?? 25,
    },
    calculatedMetricsFromUnderwritingEngine: {
      netOperatingIncomeUSD: underwriting.netOperatingIncomeUSD,
      capRatePct: underwriting.capRate,
      cashOnCashPct: underwriting.cashOnCash,
      dscr: underwriting.dscrNumeric,
      irr5YrPct: underwriting.irr5Yr,
      monthlyCashflowUSD: underwriting.monthlyCashflowUSD,
      annualDebtServiceUSD: underwriting.annualDebtServiceUSD,
      totalEquityInvestedUSD: underwriting.totalEquityInvestedUSD,
      assumptions: underwriting.assumptions,
      warnings: underwriting.warnings,
    },
  };

  return [
    'Analyze this property using ONLY the verified inputs, calculated metrics from underwriting.ts, cityBenchmark, and market data JSON below.',
    'Do NOT recalculate, modify, round differently, or invent any financial metric, local property price, rent benchmark, or legal rule.',
    'If cityBenchmark is non-null, cite in summary: "Compared to <city> benchmark (avg <avgCapRate>% Cap Rate, Source: <sourceName>, Date: <sourceDate>)..."',
    `Always conclude summary with: "${VALUATION_DISCLAIMER}"`,
    'If marketDataAvailable is false, set confidence to "LOW" and include "Market data unavailable" in warnings.',
    JSON.stringify(payload, null, 2),
  ].join('\n\n');
}

function differsByMoreThanTolerance(claimed: number, expected: number, toleranceRatio = 0.001): boolean {
  if (!Number.isFinite(claimed) || !Number.isFinite(expected)) return true;
  if (expected === 0) {
    return Math.abs(claimed) > 1e-6;
  }
  return Math.abs(claimed - expected) / Math.abs(expected) > toleranceRatio;
}

function isVerifiedBenchmarkNumber(
  num: number,
  cityBenchmark?: CityBenchmarkRecord | null
): boolean {
  const candidates = cityBenchmark ? [cityBenchmark] : BENCHMARKS;
  for (const b of candidates) {
    if (Math.abs(num - b.avgCapRate) <= 0.05 || Math.abs(num - b.avgRentYield) <= 0.05) {
      return true;
    }
  }
  return false;
}

function stripVerifiedBenchmarkClauses(
  text: string,
  cityBenchmark?: CityBenchmarkRecord | null
): string {
  return String(text || '').replace(
    /(?:compared to [^.\n;]*?\bbenchmark\b[^.\n;]*|\b(?:market|city)\s+benchmark\b[^.\n;]*|\b[A-Za-z\s]+\s+avg(?:erage)?\s+(?:cap[\s_-]*rate|rent[\s_-]*yield)\s*(?:of|is|=|:)?\s*-?\d+(?:\.\d+)?\s*%)/gi,
    (clause) => {
      const nums: number[] = [];
      const pctRegex = /(-?\d+(?:\.\d+)?)\s*%/g;
      let match: RegExpExecArray | null;
      while ((match = pctRegex.exec(clause)) !== null) {
        const val = Number(match[1]);
        if (Number.isFinite(val)) nums.push(val);
      }
      if (nums.length === 0) return clause;
      const allValid = nums.every((n) => isVerifiedBenchmarkNumber(n, cityBenchmark));
      return allValid ? ' ' : clause;
    }
  );
}

function checkTextNumericClaims(
  text: string,
  underwriting: UnderwritingResult,
  cityBenchmark?: CityBenchmarkRecord | null
): string | null {
  const sanitizedText = stripVerifiedBenchmarkClauses(text, cityBenchmark);
  const checks: Array<{
    name: string;
    regex: RegExp;
    expected: number | null;
  }> = [
    {
      name: 'Cap Rate',
      regex: /(?:unlevered\s+)?cap[\s_-]*rate\s*(?:is|of|equals|=|:|at|around|approx\.?)?\s*(-?\d[\d,]*(?:\.\d+)?)\s*%/gi,
      expected: underwriting.capRate,
    },
    {
      name: 'Cash-on-Cash',
      regex: /(?:cash[\s_-]*on[\s_-]*cash|coc(?:\s+return)?)\s*(?:is|of|equals|=|:|at|around|approx\.?)?\s*(-?\d[\d,]*(?:\.\d+)?)\s*%/gi,
      expected: underwriting.cashOnCash,
    },
    {
      name: 'IRR',
      regex: /(?:5[\s-]*y(?:ear|r)?\s+(?:equity\s+)?)?\birr\b\s*(?:is|of|equals|=|:|at|around|approx\.?)?\s*(-?\d[\d,]*(?:\.\d+)?)\s*%/gi,
      expected: underwriting.irr5Yr,
    },
    {
      name: 'DSCR',
      regex: /\bdscr\b\s*(?:is|of|equals|=|:|at|around|approx\.?)?\s*(-?\d+(?:\.\d+)?)\s*x?\b/gi,
      expected: underwriting.dscrNumeric,
    },
    {
      name: 'NOI',
      regex: /(?:net\s+operating\s+income|\bnoi\b)\s*(?:is|of|equals|=|:|at)?\s*\$\s*(-?[\d,]+(?:\.\d+)?)/gi,
      expected: underwriting.netOperatingIncomeUSD,
    },
  ];

  for (const chk of checks) {
    let m: RegExpExecArray | null;
    chk.regex.lastIndex = 0;
    while ((m = chk.regex.exec(sanitizedText)) !== null) {
      const rawNum = Number(String(m[1]).replace(/,/g, ''));
      if (!Number.isFinite(rawNum)) continue;
      if (chk.expected === null) {
        return `${chk.name} cited as ${rawNum} when engine metric is unavailable`;
      }
      if (differsByMoreThanTolerance(rawNum, chk.expected)) {
        return `${chk.name} AI number (${rawNum}) differs from underwriting engine (${chk.expected}) by > 0.1%`;
      }
    }
  }
  return null;
}

export function validateAiAnalysisOutput(
  raw: unknown,
  underwriting: UnderwritingResult,
  marketDataAvailable: boolean,
  cityBenchmark?: CityBenchmarkRecord | null
): AiValidationResult {
  const fail = (reason: string): AiValidationFailure => ({
    ok: false,
    error: 'AI validation failed',
    reason,
    fallback: buildAiFallbackAnalysis(underwriting.assumptions, reason),
  });

  let parsed: any = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fail('Empty AI response');
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return fail('Invalid JSON returned by AI model');
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fail('AI output must be a JSON object');
  }

  if (typeof parsed.summary !== 'string' || !parsed.summary.trim()) {
    return fail('Missing required field: summary');
  }
  if (!Array.isArray(parsed.strengths) || parsed.strengths.some((s: any) => typeof s !== 'string')) {
    return fail('Missing or invalid field: strengths');
  }
  if (!Array.isArray(parsed.risks) || parsed.risks.some((s: any) => typeof s !== 'string')) {
    return fail('Missing or invalid field: risks');
  }
  const rec = String(parsed.recommendation || '').trim().toUpperCase() as AiRecommendation;
  if (!VALID_RECOMMENDATIONS.has(rec)) {
    return fail('Invalid recommendation enum value');
  }
  let conf = String(parsed.confidence || '').trim().toUpperCase() as AiConfidence;
  if (!VALID_CONFIDENCE.has(conf)) {
    return fail('Invalid confidence enum value');
  }
  if (!Array.isArray(parsed.assumptions) || parsed.assumptions.some((s: any) => typeof s !== 'string')) {
    return fail('Missing or invalid field: assumptions');
  }
  if (!Array.isArray(parsed.warnings) || parsed.warnings.some((s: any) => typeof s !== 'string')) {
    return fail('Missing or invalid field: warnings');
  }

  // Reject any direct numeric metric overrides embedded on AI JSON
  const directMetricChecks: Array<[string, any, number | null]> = [
    ['capRate', parsed.capRate ?? parsed.capRatePct, underwriting.capRate],
    ['cashOnCash', parsed.cashOnCash ?? parsed.cashOnCashPct, underwriting.cashOnCash],
    ['noi', parsed.noi ?? parsed.netOperatingIncomeUSD, underwriting.netOperatingIncomeUSD],
    ['dscr', parsed.dscr, underwriting.dscrNumeric],
    ['irr', parsed.irr ?? parsed.irr5Yr, underwriting.irr5Yr],
    ['monthlyCashflowUSD', parsed.monthlyCashflowUSD, underwriting.monthlyCashflowUSD],
  ];
  for (const [field, aiVal, expected] of directMetricChecks) {
    if (aiVal !== undefined && aiVal !== null) {
      const n = Number(aiVal);
      if (!Number.isFinite(n)) {
        return fail(`Invalid numeric metric field ${field}`);
      }
      if (expected === null || differsByMoreThanTolerance(n, expected)) {
        return fail(`Metric override rejected for ${field}: AI=${n}, engine=${expected}`);
      }
    }
  }

  // Scan text fields for numeric discrepancies against underwriting.ts
  const allStrings = [
    parsed.summary,
    ...parsed.strengths,
    ...parsed.risks,
    ...parsed.assumptions,
    ...parsed.warnings,
  ];
  for (const str of allStrings) {
    const textError = checkTextNumericClaims(str, underwriting, cityBenchmark);
    if (textError) {
      return fail(textError);
    }
  }

  const warnings = parsed.warnings.map((s: string) => s.trim()).filter(Boolean);
  if (!marketDataAvailable) {
    conf = 'LOW';
    if (!warnings.some((w: string) => /market data unavailable/i.test(w))) {
      warnings.unshift('Market data unavailable');
    }
  }

  let finalSummary = parsed.summary.trim();
  if (cityBenchmark) {
    const hasCityCitation = new RegExp(`compared to\\s+${cityBenchmark.city}\\s+benchmark`, 'i').test(finalSummary);
    if (!hasCityCitation) {
      const capDiffText =
        typeof underwriting.capRate === 'number' && Number.isFinite(underwriting.capRate)
          ? (() => {
              const diff = Number((underwriting.capRate - cityBenchmark.avgCapRate).toFixed(2));
              const absDiff = Math.abs(diff).toFixed(2);
              const dir = Math.abs(diff) < 0.01 ? 'in line with' : diff > 0 ? 'above' : 'below';
              return ` Compared to ${cityBenchmark.city} benchmark (avg ${cityBenchmark.avgCapRate.toFixed(2)}% Cap Rate / ${cityBenchmark.avgRentYield.toFixed(2)}% Rent Yield; ${absDiff} pp ${dir} market benchmark).`;
            })()
          : ` Compared to ${cityBenchmark.city} benchmark (avg ${cityBenchmark.avgCapRate.toFixed(2)}% Cap Rate / ${cityBenchmark.avgRentYield.toFixed(2)}% Rent Yield).`;
      finalSummary = `${finalSummary}${finalSummary.endsWith('.') ? '' : '.'}${capDiffText}`;
    }
  }
  const fullDisclaimer = cityBenchmark
    ? `${VALUATION_DISCLAIMER} Benchmark source: ${cityBenchmark.sourceName}, ${cityBenchmark.sourceDate}.`
    : VALUATION_DISCLAIMER;
  if (!finalSummary.toLowerCase().includes(VALUATION_DISCLAIMER.toLowerCase())) {
    finalSummary = `${finalSummary}${finalSummary.endsWith('.') ? '' : '.'} ${fullDisclaimer}`;
  } else if (cityBenchmark && !finalSummary.toLowerCase().includes('benchmark source:')) {
    finalSummary = `${finalSummary}${finalSummary.endsWith('.') ? '' : '.'} Benchmark source: ${cityBenchmark.sourceName}, ${cityBenchmark.sourceDate}.`;
  }

  return {
    ok: true,
    analysis: {
      summary: finalSummary,
      strengths: parsed.strengths.map((s: string) => s.trim()).filter(Boolean),
      risks: parsed.risks.map((s: string) => s.trim()).filter(Boolean),
      recommendation: rec,
      confidence: conf,
      assumptions: parsed.assumptions.map((s: string) => s.trim()).filter(Boolean),
      warnings,
    },
  };
}

function buildAiCacheKey(params: {
  city: string;
  country: string;
  inputs: UnderwritingInputs;
  marketDataAvailable: boolean;
  cityBenchmarkCap?: number | null;
}): string {
  const canonical = JSON.stringify({
    city: String(params.city || '').trim().toLowerCase(),
    country: String(params.country || '').trim().toLowerCase(),
    marketDataAvailable: params.marketDataAvailable,
    cityBenchmarkCap: params.cityBenchmarkCap ?? null,
    priceUSD: params.inputs.priceUSD,
    rentUSD: params.inputs.rentUSD,
    downPaymentPct: params.inputs.downPaymentPct ?? 30,
    interestRatePct: params.inputs.interestRatePct ?? 5.5,
    operatingExpensePct: params.inputs.operatingExpensePct ?? 15,
    vacancyRatePct: params.inputs.vacancyRatePct ?? 0,
    managementPct: params.inputs.managementPct ?? 0,
    propertyTaxUSD: params.inputs.propertyTaxUSD ?? 0,
    insuranceUSD: params.inputs.insuranceUSD ?? 0,
    maintenanceReserveUSD: params.inputs.maintenanceReserveUSD ?? 0,
    hoaUSD: params.inputs.hoaUSD ?? 0,
  });
  const digest = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 24);
  return `aqari:ai_cache:v2:${digest}`;
}

async function readAiCache(redisKey: string): Promise<AiAnalysisOutput | null> {
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      const raw = await redis.get<string>(redisKey);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed.summary === 'string') {
          return parsed as AiAnalysisOutput;
        }
      }
    } catch {
      // Ignore cache error
    }
  }
  const mem = memoryAiCache.get(redisKey);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.value;
  }
  return null;
}

async function writeAiCache(redisKey: string, value: AiAnalysisOutput): Promise<void> {
  memoryAiCache.set(redisKey, {
    expiresAt: Date.now() + MARKET_CACHE_TTL_MS,
    value,
  });
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.set(redisKey, JSON.stringify(value), { ex: MARKET_CACHE_TTL_SECONDS });
    } catch {
      // Non-fatal
    }
  }
}

export async function generateValidatedPropertyAnalysis(params: {
  propertyTitle: string;
  city: string;
  country: string;
  inputs: UnderwritingInputs;
  underwriting: UnderwritingResult;
  marketData: MarketDataResult;
  cityBenchmark?: CityBenchmarkRecord | null;
  timestamp: string;
  disableCache?: boolean;
  generateFn?: (req: {
    model: string;
    systemInstruction: string;
    userPrompt: string;
    temperature: number;
    maxOutputTokens: number;
  }) => Promise<unknown>;
}): Promise<GenerateAiAnalysisResult> {
  const resolvedCityBenchmark =
    params.cityBenchmark !== undefined
      ? params.cityBenchmark
      : findCityBenchmark(params.city, params.country);
  const systemPrompt = AI_SYSTEM_PROMPT;
  const userPrompt = buildAiUserPrompt({ ...params, cityBenchmark: resolvedCityBenchmark });
  const fallback = buildAiFallbackAnalysis(params.underwriting.assumptions);
  const cacheKey = buildAiCacheKey({
    city: params.city,
    country: params.country,
    inputs: params.inputs,
    marketDataAvailable: params.marketData.available,
    cityBenchmarkCap: resolvedCityBenchmark?.avgCapRate ?? null,
  });

  if (!params.disableCache) {
    const cached = await readAiCache(cacheKey);
    if (cached) {
      const revalidated = validateAiAnalysisOutput(
        cached,
        params.underwriting,
        params.marketData.available,
        resolvedCityBenchmark
      );
      if (revalidated.ok) {
        console.log(`[AI_ANALYSIS_CACHE_HIT] key=${cacheKey}`);
        return {
          ok: true,
          cached: true,
          model: AI_MODEL,
          temperature: AI_TEMPERATURE,
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
          analysis: revalidated.analysis,
          fallback,
          systemPrompt,
          userPrompt,
        };
      }
    }
  }

  let rawModelOutput: unknown = null;
  const activeGenerator =
    typeof params.generateFn === 'function' ? params.generateFn : testGeneratorOverride;

  if (typeof activeGenerator === 'function') {
    try {
      rawModelOutput = await activeGenerator({
        model: AI_MODEL,
        systemInstruction: systemPrompt,
        userPrompt,
        temperature: AI_TEMPERATURE,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
      });
    } catch (err: any) {
      const reason = String(err?.message || 'AI generator failed');
      return {
        ok: false,
        error: 'AI validation failed',
        reason,
        cached: false,
        model: AI_MODEL,
        temperature: AI_TEMPERATURE,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        analysis: buildAiFallbackAnalysis(params.underwriting.assumptions, reason),
        fallback: buildAiFallbackAnalysis(params.underwriting.assumptions, reason),
        systemPrompt,
        userPrompt,
      };
    }
  } else {
    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      const noKeyFallback = buildAiFallbackAnalysis(
        params.underwriting.assumptions,
        'AI engine not configured'
      );
      return {
        ok: false,
        error: 'AI validation failed',
        reason: 'GEMINI_API_KEY not configured',
        cached: false,
        model: AI_MODEL,
        temperature: AI_TEMPERATURE,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        analysis: noKeyFallback,
        fallback: noKeyFallback,
        systemPrompt,
        userPrompt,
      };
    }

    try {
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
        model: AI_MODEL,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature: AI_TEMPERATURE,
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              risks: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendation: { type: Type.STRING },
              confidence: { type: Type.STRING },
              assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
              warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'summary',
              'strengths',
              'risks',
              'recommendation',
              'confidence',
              'assumptions',
              'warnings',
            ],
          },
        },
      });
      rawModelOutput = (response.text ?? '').trim();
    } catch (err: any) {
      const reason = String(err?.message || 'Gemini API request failed');
      const errFallback = buildAiFallbackAnalysis(params.underwriting.assumptions, reason);
      return {
        ok: false,
        error: 'AI validation failed',
        reason,
        cached: false,
        model: AI_MODEL,
        temperature: AI_TEMPERATURE,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        analysis: errFallback,
        fallback: errFallback,
        systemPrompt,
        userPrompt,
      };
    }
  }

  const validation = validateAiAnalysisOutput(
    rawModelOutput,
    params.underwriting,
    params.marketData.available,
    resolvedCityBenchmark
  );
  if (!validation.ok) {
    return {
      ok: false,
      error: 'AI validation failed',
      reason: validation.reason,
      cached: false,
      model: AI_MODEL,
      temperature: AI_TEMPERATURE,
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
      analysis: validation.fallback,
      fallback: validation.fallback,
      systemPrompt,
      userPrompt,
    };
  }

  await writeAiCache(cacheKey, validation.analysis);
  return {
    ok: true,
    cached: false,
    model: AI_MODEL,
    temperature: AI_TEMPERATURE,
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    analysis: validation.analysis,
    fallback,
    systemPrompt,
    userPrompt,
  };
}
