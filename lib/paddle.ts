// © 2026 Loomora Studios - AQARI TERMINAL - Server-Only Paddle Billing Engine
import crypto from 'crypto';
import {
  BillingPeriod,
  PlanKey,
  PLANS,
  PRICING_CONFIG,
  EXTRA_CREDIT_PACKS,
  ExtraCreditPack,
} from './plans.js';

const LEGACY_SANDBOX_PRICE_ID = 'pri_01m7qwqceh520nd4we9pg90f8m';
const WEBHOOK_TIMESTAMP_TOLERANCE_SEC = 300;

export type CheckoutPlanKey = Exclude<PlanKey, 'free'>;
export type CreditPackKey = 'pack_25' | 'pack_100' | 'pack_500';

export interface ServerPlanPriceConfig {
  planKey: CheckoutPlanKey;
  period: BillingPeriod;
  code: 'STARTER' | 'PRO' | 'SOVEREIGN' | 'ENTERPRISE';
  priceId: string;
  amount: number;
  originalAmount: number;
  credits: number;
  licensingDays: number;
}

export interface ServerCreditPackConfig {
  packId: CreditPackKey;
  priceId: string;
  amount: number;
  credits: number;
  label: string;
}

function getEnv(key: string): string {
  try {
    return typeof process !== 'undefined' && process?.env ? String(process.env[key] || '') : '';
  } catch {
    return '';
  }
}

export function cleanEnvStr(value?: string | null): string {
  return String(value || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/\\n|\\r|\\t/gi, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function cleanPaddleApiKey(value?: string | null): string {
  return cleanEnvStr(value)
    .replace(/^(?:bearer|token|basic)\s+/i, '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/[\r\n\t\s]+/g, '')
    .replace(/[^\x21-\x7E]/g, '')
    .trim();
}

export function getPaddleKeyPrefixType(key: string): string {
  const k = cleanPaddleApiKey(key);
  if (!k) return 'missing';
  if (k.startsWith('pdl_live_apikey_')) return 'pdl_live_apikey';
  if (k.startsWith('pdl_sandbox_apikey_')) return 'pdl_sandbox_apikey';
  if (k.startsWith('pdl_sdbx_apikey_')) return 'pdl_sdbx_apikey';
  if (k.startsWith('pdl_ntfset_')) return 'webhook_secret_not_api_key';
  if (k.startsWith('live_')) return 'client_token_not_api_key';
  if (k.startsWith('test_')) return 'sandbox_client_token_not_api_key';
  if (k.startsWith('pdl_live_')) return 'pdl_live';
  if (k.startsWith('pdl_sdbx_') || k.startsWith('pdl_sandbox_')) return 'pdl_sdbx';
  return 'invalid_prefix';
}

export function classifyPaddleApiKeyHealthType(
  rawKey?: string | null
): 'live' | 'sandbox' | 'client_token_wrong' | 'missing' {
  const k = cleanPaddleApiKey(rawKey);
  if (!k) return 'missing';
  if (k.startsWith('pdl_live_apikey_')) return 'live';
  if (k.startsWith('pdl_sandbox_apikey_') || k.startsWith('pdl_sdbx_apikey_')) return 'sandbox';
  return 'client_token_wrong';
}

export function isSandboxPriceIdValue(priceId?: string | null): boolean {
  const pid = cleanEnvStr(priceId);
  if (!pid) return false;
  return pid === LEGACY_SANDBOX_PRICE_ID || /sandbox|sdbx/i.test(pid);
}

export function isPlaceholderPriceId(priceId?: string | null): boolean {
  const pid = cleanEnvStr(priceId);
  if (!pid) return true;
  if (pid.includes('[') || pid.includes(']') || pid.includes('...')) return true;
  if (/[^\x21-\x7E]/.test(pid)) return true;
  return false;
}

export function isValidPaddlePriceId(priceId?: string | null): boolean {
  const pid = cleanEnvStr(priceId);
  if (!pid || isPlaceholderPriceId(pid)) return false;
  return pid.startsWith('pri_') && /^[\x21-\x7E]+$/.test(pid) && pid.length >= 6;
}

function pickPriceIdFromEnv(keys: string[], liveFallback = '', isSandbox = false): string {
  for (const k of keys) {
    const val = cleanEnvStr(getEnv(k));
    if (!val || val === 'undefined' || val === 'null') continue;
    if (!isSandbox && isSandboxPriceIdValue(val)) continue;
    if (isValidPaddlePriceId(val)) return val;
  }
  return isSandbox ? '' : liveFallback;
}

export function resolvePaddleEnv(): {
  configured: boolean;
  raw: string;
  normalized: 'live' | 'sandbox';
  baseUrl: string;
  isSandbox: boolean;
  invalidEnv?: string;
  mismatch?: boolean;
} {
  const serverRaw = cleanEnvStr(getEnv('PADDLE_ENVIRONMENT')).toLowerCase();
  const viteRaw = cleanEnvStr(getEnv('VITE_PADDLE_ENVIRONMENT')).toLowerCase();

  const parseMode = (v: string): { valid: boolean; mode?: 'live' | 'sandbox' } => {
    if (!v) return { valid: true };
    if (v === 'live' || v === 'production') return { valid: true, mode: 'live' };
    if (v === 'sandbox') return { valid: true, mode: 'sandbox' };
    return { valid: false };
  };

  const sParsed = parseMode(serverRaw);
  if (!sParsed.valid) {
    return {
      configured: false,
      raw: serverRaw,
      normalized: 'live',
      baseUrl: 'https://api.paddle.com',
      isSandbox: false,
      invalidEnv: serverRaw,
    };
  }
  const vParsed = parseMode(viteRaw);
  if (!vParsed.valid) {
    return {
      configured: false,
      raw: viteRaw,
      normalized: 'live',
      baseUrl: 'https://api.paddle.com',
      isSandbox: false,
      invalidEnv: viteRaw,
    };
  }

  if (sParsed.mode && vParsed.mode && sParsed.mode !== vParsed.mode) {
    return {
      configured: true,
      raw: serverRaw,
      normalized: sParsed.mode,
      baseUrl: sParsed.mode === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com',
      isSandbox: sParsed.mode === 'sandbox',
      mismatch: true,
    };
  }

  const effectiveMode = sParsed.mode || vParsed.mode;
  if (effectiveMode === 'sandbox') {
    return {
      configured: true,
      raw: 'sandbox',
      normalized: 'sandbox',
      baseUrl: 'https://sandbox-api.paddle.com',
      isSandbox: true,
    };
  }
  return {
    configured: Boolean(effectiveMode),
    raw: effectiveMode || 'live',
    normalized: 'live',
    baseUrl: 'https://api.paddle.com',
    isSandbox: false,
  };
}

export function getServerPrices(isSandboxOverride?: boolean): {
  plans: Record<CheckoutPlanKey, ServerPlanPriceConfig>;
  yearlyPlans: Record<'starter' | 'pro' | 'enterprise', ServerPlanPriceConfig>;
  packs: Record<CreditPackKey, ServerCreditPackConfig>;
  STARTER: ServerPlanPriceConfig;
  PRO: ServerPlanPriceConfig;
  SOVEREIGN: ServerPlanPriceConfig;
  ENTERPRISE: ServerPlanPriceConfig;
  STARTER_YEARLY: ServerPlanPriceConfig;
  PRO_YEARLY: ServerPlanPriceConfig;
  SOVEREIGN_YEARLY: ServerPlanPriceConfig;
} {
  const envInfo = resolvePaddleEnv();
  const isSandbox = typeof isSandboxOverride === 'boolean' ? isSandboxOverride : envInfo.isSandbox;

  const starterId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_STARTER_MONTHLY', 'PADDLE_PRICE_ID_STARTER'],
    PRICING_CONFIG.starter.priceId,
    isSandbox
  );
  const proId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_PRO_MONTHLY', 'PADDLE_PRICE_ID_PRO'],
    PRICING_CONFIG.professional.priceId,
    isSandbox
  );
  const sovereignId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_SOVEREIGN_MONTHLY', 'PADDLE_PRICE_ID_SOVEREIGN'],
    PRICING_CONFIG.sovereign.priceId,
    isSandbox
  );
  const enterpriseId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_ENTERPRISE'],
    PRICING_CONFIG.institutional.priceId,
    isSandbox
  );

  const starterYearlyId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_STARTER_YEARLY'],
    PRICING_CONFIG.starter.yearly.priceId,
    isSandbox
  );
  const proYearlyId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_PRO_YEARLY'],
    PRICING_CONFIG.professional.yearly.priceId,
    isSandbox
  );
  const sovereignYearlyId = pickPriceIdFromEnv(
    ['PADDLE_PRICE_ID_SOVEREIGN_YEARLY'],
    PRICING_CONFIG.sovereign.yearly.priceId,
    isSandbox
  );

  const starterCfg: ServerPlanPriceConfig = {
    planKey: 'starter',
    period: 'monthly',
    code: 'STARTER',
    priceId: starterId,
    amount: PLANS.starter.launchPrice,
    originalAmount: PLANS.starter.originalPrice,
    credits: PLANS.starter.analysesLimit,
    licensingDays: PLANS.starter.licensingDays,
  };
  const proCfg: ServerPlanPriceConfig = {
    planKey: 'pro',
    period: 'monthly',
    code: 'PRO',
    priceId: proId,
    amount: PLANS.pro.launchPrice,
    originalAmount: PLANS.pro.originalPrice,
    credits: PLANS.pro.analysesLimit,
    licensingDays: PLANS.pro.licensingDays,
  };
  const sovereignCfg: ServerPlanPriceConfig = {
    planKey: 'enterprise',
    period: 'monthly',
    code: 'SOVEREIGN',
    priceId: sovereignId,
    amount: PLANS.enterprise.launchPrice,
    originalAmount: PLANS.enterprise.originalPrice,
    credits: PLANS.enterprise.analysesLimit,
    licensingDays: PLANS.enterprise.licensingDays,
  };
  const enterpriseCfg: ServerPlanPriceConfig = {
    planKey: 'institutional',
    period: 'monthly',
    code: 'ENTERPRISE',
    priceId: enterpriseId,
    amount: PLANS.institutional.launchPrice,
    originalAmount: PLANS.institutional.originalPrice,
    credits: PLANS.institutional.analysesLimit,
    licensingDays: PLANS.institutional.licensingDays,
  };

  const starterYearlyCfg: ServerPlanPriceConfig = {
    planKey: 'starter',
    period: 'yearly',
    code: 'STARTER',
    priceId: starterYearlyId,
    amount: PLANS.starter.yearlyPrice ?? PRICING_CONFIG.starter.yearly.price,
    originalAmount: PLANS.starter.yearlyRegularPrice ?? PRICING_CONFIG.starter.yearly.regularPrice,
    credits: PLANS.starter.yearlyAnalysesLimit ?? PRICING_CONFIG.starter.yearly.analyses,
    licensingDays: PLANS.starter.yearlyLicensingDays ?? 360,
  };
  const proYearlyCfg: ServerPlanPriceConfig = {
    planKey: 'pro',
    period: 'yearly',
    code: 'PRO',
    priceId: proYearlyId,
    amount: PLANS.pro.yearlyPrice ?? PRICING_CONFIG.professional.yearly.price,
    originalAmount: PLANS.pro.yearlyRegularPrice ?? PRICING_CONFIG.professional.yearly.regularPrice,
    credits: PLANS.pro.yearlyAnalysesLimit ?? PRICING_CONFIG.professional.yearly.analyses,
    licensingDays: PLANS.pro.yearlyLicensingDays ?? 360,
  };
  const sovereignYearlyCfg: ServerPlanPriceConfig = {
    planKey: 'enterprise',
    period: 'yearly',
    code: 'SOVEREIGN',
    priceId: sovereignYearlyId,
    amount: PLANS.enterprise.yearlyPrice ?? PRICING_CONFIG.sovereign.yearly.price,
    originalAmount: PLANS.enterprise.yearlyRegularPrice ?? PRICING_CONFIG.sovereign.yearly.regularPrice,
    credits: PLANS.enterprise.yearlyAnalysesLimit ?? PRICING_CONFIG.sovereign.yearly.analyses,
    licensingDays: PLANS.enterprise.yearlyLicensingDays ?? 360,
  };

  const c25Id = pickPriceIdFromEnv(['PADDLE_PRICE_ID_CREDIT_25'], '', isSandbox);
  const c100Id = pickPriceIdFromEnv(['PADDLE_PRICE_ID_CREDIT_100'], '', isSandbox);
  const c500Id = pickPriceIdFromEnv(['PADDLE_PRICE_ID_CREDIT_500'], '', isSandbox);

  return {
    STARTER: starterCfg,
    PRO: proCfg,
    SOVEREIGN: sovereignCfg,
    ENTERPRISE: enterpriseCfg,
    STARTER_YEARLY: starterYearlyCfg,
    PRO_YEARLY: proYearlyCfg,
    SOVEREIGN_YEARLY: sovereignYearlyCfg,
    plans: {
      starter: starterCfg,
      pro: proCfg,
      enterprise: sovereignCfg,
      institutional: enterpriseCfg,
    },
    yearlyPlans: {
      starter: starterYearlyCfg,
      pro: proYearlyCfg,
      enterprise: sovereignYearlyCfg,
    },
    packs: {
      pack_25: {
        packId: 'pack_25',
        priceId: c25Id,
        amount: EXTRA_CREDIT_PACKS[0].priceUSD,
        credits: EXTRA_CREDIT_PACKS[0].credits,
        label: EXTRA_CREDIT_PACKS[0].label,
      },
      pack_100: {
        packId: 'pack_100',
        priceId: c100Id,
        amount: EXTRA_CREDIT_PACKS[1].priceUSD,
        credits: EXTRA_CREDIT_PACKS[1].credits,
        label: EXTRA_CREDIT_PACKS[1].label,
      },
      pack_500: {
        packId: 'pack_500',
        priceId: c500Id,
        amount: EXTRA_CREDIT_PACKS[2].priceUSD,
        credits: EXTRA_CREDIT_PACKS[2].credits,
        label: EXTRA_CREDIT_PACKS[2].label,
      },
    },
  };
}

/**
 * Dynamic server-only price catalog snapshot. Never import lib/paddle in src/.
 */
export const SERVER_PRICES = {
  get STARTER() {
    return getServerPrices().STARTER;
  },
  get PRO() {
    return getServerPrices().PRO;
  },
  get SOVEREIGN() {
    return getServerPrices().SOVEREIGN;
  },
  get ENTERPRISE() {
    return getServerPrices().ENTERPRISE;
  },
  get STARTER_YEARLY() {
    return getServerPrices().STARTER_YEARLY;
  },
  get PRO_YEARLY() {
    return getServerPrices().PRO_YEARLY;
  },
  get SOVEREIGN_YEARLY() {
    return getServerPrices().SOVEREIGN_YEARLY;
  },
  get PACK_25() {
    return getServerPrices().packs.pack_25;
  },
  get PACK_100() {
    return getServerPrices().packs.pack_100;
  },
  get PACK_500() {
    return getServerPrices().packs.pack_500;
  },
};

export function parseStrictBillingPeriod(rawPeriod: unknown): BillingPeriod | null {
  if (rawPeriod === undefined || rawPeriod === null || rawPeriod === '') {
    return 'monthly';
  }
  if (typeof rawPeriod !== 'string') return null;
  const clean = rawPeriod.trim().toLowerCase();
  if (!clean) return 'monthly';
  if (clean === 'monthly' || clean === 'month' || clean === '30' || clean === '30d') {
    return 'monthly';
  }
  if (clean === 'yearly' || clean === 'year' || clean === 'annual' || clean === 'annually' || clean === '360' || clean === '360d') {
    return 'yearly';
  }
  return null;
}

export function parseAllowlistedCheckoutPlan(rawPlan: unknown): CheckoutPlanKey | null {
  if (typeof rawPlan !== 'string') return null;
  const trimmed = rawPlan.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'starter' || lower === 'standard') return 'starter';
  if (lower === 'pro' || lower === 'professional') return 'pro';
  if (lower === 'sovereign' || lower === 'agency') return 'enterprise';
  if (trimmed === 'ENTERPRISE' || lower === 'institutional' || lower === 'enterprise_contract') {
    return 'institutional';
  }
  if (lower === 'enterprise') return 'enterprise';
  return null;
}

export function parseAllowlistedCreditPack(rawPackId: unknown): CreditPackKey | null {
  if (typeof rawPackId === 'number') {
    if (rawPackId === 25) return 'pack_25';
    if (rawPackId === 100) return 'pack_100';
    if (rawPackId === 500) return 'pack_500';
    return null;
  }
  if (typeof rawPackId !== 'string') return null;
  const clean = rawPackId.trim().toLowerCase();
  if (clean === '25' || clean === 'pack_25') return 'pack_25';
  if (clean === '100' || clean === 'pack_100') return 'pack_100';
  if (clean === '500' || clean === 'pack_500') return 'pack_500';
  return null;
}

export interface WebhookVerifyResult {
  valid: boolean;
  status: 200 | 401;
  error?: string;
}

export function verifyPaddleWebhookSignature(
  rawBody: string,
  sigHeader: string,
  secretOverride?: string
): WebhookVerifyResult {
  const webhookSecret = cleanEnvStr(secretOverride ?? getEnv('PADDLE_WEBHOOK_SECRET'));
  if (!webhookSecret) {
    return {
      valid: false,
      status: 401,
      error: 'Missing required server environment variable: PADDLE_WEBHOOK_SECRET.',
    };
  }
  const header = String(sigHeader || '').trim();
  if (!header) {
    return {
      valid: false,
      status: 401,
      error: 'Missing Paddle-Signature header.',
    };
  }

  let ts = '';
  const signatures: string[] = [];
  for (const seg of header.split(';')) {
    const eqIdx = seg.indexOf('=');
    if (eqIdx === -1) continue;
    const k = seg.slice(0, eqIdx).trim();
    const v = seg.slice(eqIdx + 1).trim();
    if (k === 'ts' && v) ts = v;
    if (k === 'h1' && v) signatures.push(v);
  }

  if (!ts || signatures.length === 0) {
    return {
      valid: false,
      status: 401,
      error: 'Malformed Paddle-Signature header.',
    };
  }

  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return {
      valid: false,
      status: 401,
      error: 'Invalid webhook signature timestamp.',
    };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > WEBHOOK_TIMESTAMP_TOLERANCE_SEC) {
    return {
      valid: false,
      status: 401,
      error: 'Webhook signature timestamp expired.',
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${ts}:${rawBody}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  let matched = false;
  for (const sig of signatures) {
    try {
      const providedBuf = Buffer.from(sig, 'hex');
      if (providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        matched = true;
        break;
      }
    } catch {
      // Ignore malformed hex candidate
    }
  }

  if (!matched) {
    return {
      valid: false,
      status: 401,
      error: 'Invalid HMAC signature mismatch.',
    };
  }

  return { valid: true, status: 200 };
}

export function validatePaddleServerCredentials():
  | {
      ok: true;
      isSandbox: boolean;
      environment: 'production' | 'sandbox';
      baseUrl: string;
      apiKey: string;
      clientToken?: string;
    }
  | {
      ok: false;
      status: 400;
      error: string;
      code:
        | 'MISSING_PADDLE_API_KEY'
        | 'WRONG_PADDLE_API_KEY_TYPE'
        | 'WRONG_CLIENT_TOKEN'
        | 'PADDLE_ENV_MISMATCH'
        | 'PADDLE_CONFIG_ERROR';
      fix?: string;
      missing?: string[];
    } {
  const apiKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
  if (!apiKey) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_PADDLE_API_KEY',
      error: 'MISSING_PADDLE_API_KEY',
      fix: 'Add PADDLE_API_KEY in Vercel Production',
      missing: ['PADDLE_API_KEY'],
    };
  }

  const isLiveApiKey = apiKey.startsWith('pdl_live_apikey_');
  const isSandboxApiKey =
    apiKey.startsWith('pdl_sandbox_apikey_') || apiKey.startsWith('pdl_sdbx_apikey_');
  if (!isLiveApiKey && !isSandboxApiKey) {
    return {
      ok: false,
      status: 400,
      code: 'WRONG_PADDLE_API_KEY_TYPE',
      error: 'WRONG_PADDLE_API_KEY_TYPE',
      fix: 'PADDLE_API_KEY in Vercel is a Client Token. Replace it with API Key from Paddle > Developer Tools > API keys, starting with pdl_live_apikey_',
      missing: ['PADDLE_API_KEY'],
    };
  }

  const viteClientToken = cleanEnvStr(getEnv('VITE_PADDLE_CLIENT_TOKEN'));
  const serverClientToken = cleanEnvStr(
    getEnv('PADDLE_CLIENT_SIDE_TOKEN') || getEnv('PADDLE_CLIENT_TOKEN')
  );
  const clientToken = viteClientToken || serverClientToken;
  if (
    (viteClientToken && viteClientToken.startsWith('pdl_')) ||
    (clientToken && clientToken.startsWith('pdl_'))
  ) {
    return {
      ok: false,
      status: 400,
      code: 'WRONG_CLIENT_TOKEN',
      error: 'WRONG_CLIENT_TOKEN',
      fix: 'VITE_PADDLE_CLIENT_TOKEN must be Client Token from Paddle > Client-side tokens, NOT API Key',
      missing: ['VITE_PADDLE_CLIENT_TOKEN'],
    };
  }

  const envInfo = resolvePaddleEnv();
  if (envInfo.invalidEnv) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['PADDLE_ENVIRONMENT'],
    };
  }
  if (envInfo.mismatch) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['PADDLE_ENVIRONMENT', 'VITE_PADDLE_ENVIRONMENT'],
    };
  }

  const isProdDeploy = cleanEnvStr(getEnv('VERCEL_ENV')).toLowerCase() === 'production';
  if (isProdDeploy && envInfo.isSandbox) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['PADDLE_ENVIRONMENT'],
    };
  }

  if (
    !envInfo.isSandbox &&
    (isSandboxApiKey || apiKey.startsWith('pdl_sdbx') || apiKey.startsWith('pdl_sandbox') || apiKey.toLowerCase().includes('sandbox'))
  ) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['PADDLE_API_KEY'],
    };
  }
  if (envInfo.isSandbox && (isLiveApiKey || apiKey.startsWith('pdl_live'))) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['PADDLE_API_KEY'],
    };
  }

  if (clientToken && !envInfo.isSandbox && clientToken.startsWith('test_')) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['VITE_PADDLE_CLIENT_TOKEN'],
    };
  }
  if (clientToken && envInfo.isSandbox && clientToken.startsWith('live_')) {
    return {
      ok: false,
      status: 400,
      code: 'PADDLE_ENV_MISMATCH',
      error: 'Paddle environment mismatch',
      missing: ['VITE_PADDLE_CLIENT_TOKEN'],
    };
  }

  return {
    ok: true,
    isSandbox: envInfo.isSandbox,
    environment: envInfo.isSandbox ? 'sandbox' : 'production',
    baseUrl: envInfo.baseUrl,
    apiKey,
  };
}

const lockedPriceIdsCache = new Set<string>();

export async function ensurePaddleCustomerId(
  email: string,
  baseUrl: string,
  apiKey: string
): Promise<string | null> {
  const normEmail = String(email || '').trim().toLowerCase();
  if (!normEmail || !normEmail.includes('@') || !apiKey) return null;
  try {
    const getRes = await fetch(`${baseUrl}/customers?email=${encodeURIComponent(normEmail)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(8000)
        : undefined,
    });
    if (getRes.ok) {
      const getJson: any = await getRes.json().catch(() => null);
      const foundId = getJson?.data?.[0]?.id;
      if (typeof foundId === 'string' && foundId.startsWith('ctm_')) return foundId;
    }
    const postRes = await fetch(`${baseUrl}/customers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(8000)
        : undefined,
      body: JSON.stringify({ email: normEmail }),
    });
    const postJson: any = await postRes.json().catch(() => null);
    const createdId = postJson?.data?.id;
    if (postRes.ok && typeof createdId === 'string' && createdId.startsWith('ctm_')) {
      return createdId;
    }
    // If Paddle says customer already exists, re-parse conflict message or fallback null
    const errDetail = String(postJson?.error?.detail || '');
    const match = errDetail.match(/ctm_[a-z0-9]+/i);
    if (match) return match[0];
  } catch {}
  return null;
}

export async function enforcePaddlePriceQuantityOne(
  priceId: string,
  baseUrl: string,
  apiKey: string
): Promise<boolean> {
  const pid = String(priceId || '').trim();
  if (!pid || !apiKey) return false;
  if (lockedPriceIdsCache.has(pid)) return true;
  try {
    const res = await fetch(`${baseUrl}/prices/${encodeURIComponent(pid)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(8000)
        : undefined,
      body: JSON.stringify({ quantity: { minimum: 1, maximum: 1 } }),
    });
    if (res.ok) {
      lockedPriceIdsCache.add(pid);
      return true;
    }
  } catch {}
  return false;
}

export async function createPaddleServerTransaction(params: {
  priceId: string;
  email: string;
  userId: string;
  customData: Record<string, any>;
  baseUrl: string;
  apiKey: string;
  isSandbox: boolean;
}): Promise<
  | { ok: true; transactionId: string; checkoutUrl: string }
  | { ok: false; status: number; code?: string | null; detail?: string; raw?: any }
> {
  // Enforce quantity minimum=1, maximum=1 on the Paddle price itself (not UI only)
  // and resolve/create Paddle customer_id so checkout prefills customer email.
  const [, customerId] = await Promise.all([
    enforcePaddlePriceQuantityOne(params.priceId, params.baseUrl, params.apiKey),
    ensurePaddleCustomerId(params.email, params.baseUrl, params.apiKey),
  ]);

  let paddleTxnRes: Response;
  let paddleRawText = '';
  try {
    paddleTxnRes = await fetch(`${params.baseUrl}/transactions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(15000)
        : undefined,
      body: JSON.stringify({
        // SECURITY: Quantity is hardcoded to 1 on server & locked 1..1 on Paddle price; customer_id prefills email
        items: [{ price_id: params.priceId, quantity: 1 }],
        ...(customerId ? { customer_id: customerId } : {}),
        custom_data: {
          ...params.customData,
          email: params.email,
          login_email: params.email,
          userId: params.userId,
          quantity: 1,
        },
      }),
    });
    paddleRawText = await paddleTxnRes.text();
  } catch (networkErr: any) {
    return {
      ok: false,
      status: 502,
      code: 'PADDLE_NETWORK_ERROR',
      detail: String(networkErr?.message || 'Unable to reach Paddle API'),
    };
  }

  let paddleTxnJson: any = null;
  try {
    paddleTxnJson = paddleRawText ? JSON.parse(paddleRawText) : null;
  } catch {}

  if (paddleTxnRes.status === 401) {
    return {
      ok: false,
      status: 401,
      code: paddleTxnJson?.error?.code || null,
      detail:
        paddleTxnJson?.error?.detail ||
        paddleTxnJson?.error?.message ||
        'Paddle auth failed - check API key in Vercel',
      raw: paddleTxnJson?.error || paddleTxnJson || paddleRawText || null,
    };
  }

  if (!paddleTxnRes.ok || !paddleTxnJson?.data?.id) {
    const paddleCode = String(paddleTxnJson?.error?.code || '').trim() || null;
    const paddleDetail =
      paddleTxnJson?.error?.detail ||
      paddleTxnJson?.error?.message ||
      paddleRawText ||
      `Paddle transactions API returned ${paddleTxnRes.status}`;
    return {
      ok: false,
      status: paddleTxnRes.status >= 400 && paddleTxnRes.status < 600 ? paddleTxnRes.status : 400,
      code: paddleCode,
      detail: paddleDetail,
      raw: paddleTxnJson?.error || paddleTxnJson || paddleRawText || null,
    };
  }

  const transactionId = String(paddleTxnJson.data.id);
  const apiCheckoutUrl = cleanEnvStr(paddleTxnJson?.data?.checkout?.url);
  const fallbackCheckoutUrl = `${
    params.isSandbox ? 'https://sandbox-buy.paddle.com' : 'https://buy.paddle.com'
  }/checkout?_ptxn=${encodeURIComponent(transactionId)}`;

  return {
    ok: true,
    transactionId,
    checkoutUrl: apiCheckoutUrl || fallbackCheckoutUrl,
  };
}

export function parsePaddleAmountUSD(rawTotal: unknown, fallbackUSD = 0): number {
  if (rawTotal === undefined || rawTotal === null || rawTotal === '') return fallbackUSD;
  const numericVal = Number(rawTotal);
  if (!Number.isFinite(numericVal) || numericVal <= 0) return fallbackUSD;
  if (typeof rawTotal === 'string' && rawTotal.trim() !== '' && !rawTotal.includes('.')) {
    return Number((numericVal / 100).toFixed(2));
  }
  return numericVal >= 1000 ? Number((numericVal / 100).toFixed(2)) : Number(numericVal.toFixed(2));
}

export function resolveServerItemFromPriceId(
  itemPriceId: string,
  isSandbox = false
):
  | { type: 'plan'; plan: CheckoutPlanKey; period: BillingPeriod }
  | { type: 'credit_pack'; pack: ExtraCreditPack }
  | null {
  const pid = String(itemPriceId || '').trim();
  if (!pid || !isValidPaddlePriceId(pid)) return null;
  const catalog = getServerPrices(isSandbox);

  if (catalog.packs.pack_25.priceId && pid === catalog.packs.pack_25.priceId) {
    return { type: 'credit_pack', pack: EXTRA_CREDIT_PACKS[0] };
  }
  if (catalog.packs.pack_100.priceId && pid === catalog.packs.pack_100.priceId) {
    return { type: 'credit_pack', pack: EXTRA_CREDIT_PACKS[1] };
  }
  if (catalog.packs.pack_500.priceId && pid === catalog.packs.pack_500.priceId) {
    return { type: 'credit_pack', pack: EXTRA_CREDIT_PACKS[2] };
  }

  if (catalog.yearlyPlans.starter.priceId && isValidPaddlePriceId(catalog.yearlyPlans.starter.priceId) && pid === catalog.yearlyPlans.starter.priceId) {
    return { type: 'plan', plan: 'starter', period: 'yearly' };
  }
  if (catalog.yearlyPlans.pro.priceId && isValidPaddlePriceId(catalog.yearlyPlans.pro.priceId) && pid === catalog.yearlyPlans.pro.priceId) {
    return { type: 'plan', plan: 'pro', period: 'yearly' };
  }
  if (catalog.yearlyPlans.enterprise.priceId && isValidPaddlePriceId(catalog.yearlyPlans.enterprise.priceId) && pid === catalog.yearlyPlans.enterprise.priceId) {
    return { type: 'plan', plan: 'enterprise', period: 'yearly' };
  }

  if (catalog.plans.starter.priceId && pid === catalog.plans.starter.priceId) {
    return { type: 'plan', plan: 'starter', period: 'monthly' };
  }
  if (catalog.plans.pro.priceId && pid === catalog.plans.pro.priceId) {
    return { type: 'plan', plan: 'pro', period: 'monthly' };
  }
  if (catalog.plans.enterprise.priceId && pid === catalog.plans.enterprise.priceId) {
    return { type: 'plan', plan: 'enterprise', period: 'monthly' };
  }
  if (catalog.plans.institutional.priceId && pid === catalog.plans.institutional.priceId) {
    return { type: 'plan', plan: 'institutional', period: 'monthly' };
  }

  return null;
}

export const REQUIRED_PADDLE_PRICE_ENVS = [
  'PADDLE_PRICE_ID_STARTER_MONTHLY',
  'PADDLE_PRICE_ID_STARTER_YEARLY',
  'PADDLE_PRICE_ID_PRO_MONTHLY',
  'PADDLE_PRICE_ID_PRO_YEARLY',
  'PADDLE_PRICE_ID_SOVEREIGN_MONTHLY',
  'PADDLE_PRICE_ID_SOVEREIGN_YEARLY',
  'PADDLE_PRICE_ID_CREDIT_25',
  'PADDLE_PRICE_ID_CREDIT_100',
  'PADDLE_PRICE_ID_CREDIT_500',
] as const;

export const PADDLE_QUANTITY_LOCK_MESSAGE =
  'Quantity is locked to 1. Multiple quantities will be refunded.';

export function getMissingServerEnvDiagnostics(): {
  missing: string[];
  configured: Record<string, boolean>;
  extraPiecesConfigured: boolean;
  missingExtraPieces: string[];
  paddlePricesConfigured: Record<string, boolean>;
  missingPaddlePrices: string[];
  allPaddlePricesConfigured: boolean;
  adminCodeConfigured: boolean;
  adminTokenConfigured: boolean;
  paddleApiKeyConfigured: boolean;
  paddleWebhookSecretConfigured: boolean;
  sessionSecretConfigured: boolean;
  resendApiKeyConfigured: boolean;
  cronSecretConfigured: boolean;
  vapidConfigured: boolean;
} {
  const coreKeys = [
    'ADMIN_TOKEN',
    'ADMIN_CODE',
    'SESSION_SECRET',
    'PADDLE_API_KEY',
    'PADDLE_WEBHOOK_SECRET',
    'RESEND_API_KEY',
    'GOOGLE_CLIENT_ID',
  ];
  const configured: Record<string, boolean> = {};
  const missing: string[] = [];
  for (const k of coreKeys) {
    const val = cleanEnvStr(getEnv(k));
    const present = Boolean(val);
    configured[k] = present;
    if (!present) missing.push(k);
  }

  const paddlePricesConfigured: Record<string, boolean> = {};
  const missingPaddlePrices: string[] = [];
  for (const k of REQUIRED_PADDLE_PRICE_ENVS) {
    const val = cleanEnvStr(getEnv(k));
    const present = Boolean(val && !isPlaceholderPriceId(val) && isValidPaddlePriceId(val));
    configured[k] = present;
    paddlePricesConfigured[k] = present;
    if (!present) {
      missing.push(k);
      missingPaddlePrices.push(k);
    }
  }

  const extraCreditKeys = [
    'PADDLE_PRICE_ID_CREDIT_25',
    'PADDLE_PRICE_ID_CREDIT_100',
    'PADDLE_PRICE_ID_CREDIT_500',
  ] as const;
  const missingExtraPieces = extraCreditKeys.filter((k) => !configured[k]);
  const extraPiecesConfigured = missingExtraPieces.length === 0;
  const allPaddlePricesConfigured = missingPaddlePrices.length === 0;
  const cronSecretConfigured = Boolean(cleanEnvStr(getEnv('CRON_SECRET')));
  const vapidConfigured = Boolean(
    cleanEnvStr(getEnv('VAPID_PUBLIC_KEY')) && cleanEnvStr(getEnv('VAPID_PRIVATE_KEY'))
  );

  return {
    missing,
    configured,
    extraPiecesConfigured,
    missingExtraPieces,
    paddlePricesConfigured,
    missingPaddlePrices,
    allPaddlePricesConfigured,
    adminCodeConfigured: Boolean(configured.ADMIN_CODE),
    adminTokenConfigured: Boolean(configured.ADMIN_TOKEN),
    paddleApiKeyConfigured: Boolean(configured.PADDLE_API_KEY),
    paddleWebhookSecretConfigured: Boolean(configured.PADDLE_WEBHOOK_SECRET),
    sessionSecretConfigured: Boolean(configured.SESSION_SECRET),
    resendApiKeyConfigured: Boolean(configured.RESEND_API_KEY),
    cronSecretConfigured,
    vapidConfigured,
  };
}

