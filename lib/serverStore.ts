// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import { Redis } from '@upstash/redis';
import {
  BillingPeriod,
  PlanKey,
  PLANS,
  THIRTY_DAYS_MS,
  THREE_SIXTY_DAYS_MS,
  DEFAULT_LAUNCH_BADGE,
  DynamicPlanPublic,
  PricingPublicPayload,
  ComputedLicenseStatus,
  computeLicenseStatus,
  normalizePlanKey,
  normalizeBillingPeriod,
  getBillingPlanTerms,
} from './plans.js';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  CityBenchmarkRecord,
  MarketBenchmarkRecord,
  CURATED_MARKET_BENCHMARKS,
  mergeMarketBenchmarks,
  benchmarkRecordKey,
  normalizeBenchmarkText,
} from './marketBenchmarks.js';

export class StorageUnavailableError extends Error {
  readonly statusCode = 500;
  constructor(message = 'storage unavailable') {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

export interface ForensicAnalysisEntry {
  id: string;
  timestamp: string;
  property: string;
  city: string;
  priceUSD: number;
  capRate: number;
  cashOnCash: number;
  resultSummary: string;
}

export interface ForensicPdfEntry {
  id: string;
  timestamp: string;
  property: string;
  format: string;
  watermark: string;
}

export interface ForensicPaymentEntry {
  id: string;
  timestamp: string;
  order_id: string;
  plan: string;
  amount: number;
  currency: string;
  test_mode: boolean;
  status?:
    | 'completed'
    | 'refunded'
    | 'chargeback'
    | 'canceled'
    | 'duplicate_refund_needed'
    | 'quantity_mismatch_refund_needed';
  refund_policy_accepted_at?: string;
}

export interface ForensicTimelineEntry {
  id: string;
  timestamp: string;
  type:
    | 'purchase'
    | 'analysis'
    | 'pdf_download'
    | 'login'
    | 'refund_request'
    | 'admin_plan_change'
    | 'expired'
    | 'issue_reported'
    | 'issue_resolved'
    | 'cancellation'
    | 'credits_purchase'
    | 'branding_update';
  message: string;
  actor?: string;
}

export interface CustomCityRecord {
  id: string;
  city: string;
  country: string;
  countryCode?: string;
  estimatedAvgPriceUSD: number;
  estimatedAvgRentUSD: number;
  grossYield: number;
  source: string;
  isEstimated: boolean;
  addedAt: number;
}

export interface PersistedLastResults {
  analysis?: any;
  deal_finder?: any;
  forecast?: any;
  due_diligence?: any;
  portfolio_optimizer?: any;
  advisor?: any;
  file_analysis?: any;
  property_studio?: any;
  due_diligence_docs?: any;
  scenario_comparison?: any;
}

export interface ServerUserRecord {
  userId?: string;
  client_id?: string;
  email: string;
  name: string;
  plan: PlanKey;
  previous_plan?: PlanKey | null;
  billing_period?: BillingPeriod;
  license_start: number | null;
  license_end: number | null;
  expiry_date?: string | null;
  analyses_used: number;
  free_analyses_used?: number;
  saved_analyses: any[];
  custom_cities: CustomCityRecord[];
  timezone: string;
  day29_email_sent: boolean;
  expired_email_sent: boolean;
  created_at?: number | string | null;
  updated_at: number;
  last_login_at: number | null;
  total_paid_usd: number;
  analyses_log: ForensicAnalysisEntry[];
  pdf_downloads: ForensicPdfEntry[];
  payments: ForensicPaymentEntry[];
  timeline: ForensicTimelineEntry[];
  refund_requested: boolean;
  refund_status: 'none' | 'pending' | 'approved' | 'denied';
  refund_notes: string;
  refund_policy_accepted_at: string | null;
  terms_accepted_at?: string | null;
  age_confirmed_18_plus?: boolean;
  birthYear?: number | null;
  ageConfirmedAt?: string | null;
  underage_blocked?: boolean;
  marketing_unsubscribed?: boolean;
  marketing_unsubscribed_at?: string | null;
  locked_launch_price: number | null;
  payment_customer_email: string | null;
  payment_provider?: string;
  payment_intent_id?: string | null;
  last_order_id?: string | null;
  extra_credits?: number;
  analyses_total?: number;
  analyses_left?: number;
  saved_count?: number;
  max_saved?: number;
  status?: 'active' | 'expired' | 'exhausted' | 'locked';
  locked?: boolean;
  locked_reason?: string | null;
  locked_at?: number | null;
  admin_locked?: boolean;
  admin_lock_reason?: string | null;
  custom_analyses_limit?: number | null;
  custom_image_pdf_limit?: number | null;
  custom_listings_limit?: number | null;
  custom_portfolio_limit?: number | null;
  custom_seats?: number | null;
  custom_storage_gb?: number | null;
  sla_level?: string | null;
  contract_end_date?: string | null;
  white_label_enabled?: boolean;
  custom_api_enabled?: boolean;
  custom_package_id?: string | null;
  custom_features?: string[] | null;
  successful_analyses?: number;
  has_reported_issue?: boolean;
  issue_description?: string | null;
  issue_status?: string;
  issue_reported_at?: number | null;
  issue_resolved_at?: number | null;
  cancel_status?: 'none' | 'refunded' | 'cancelled' | string;
  refunded_at?: number | null;
  refund_reason?: string | null;
  cancelled_at?: number | null;
  expired_from_plan?: PlanKey | null;
  api_key_token?: string | null;
  api_key_last4?: string | null;
  api_key_revoked_legacy?: boolean;
  portfolio_assets?: any[];
  last_results?: PersistedLastResults;
  image_pdf_used?: number;
  ai_listings_used?: number;
  pdfs_used?: number;
  api_calls_today?: number;
  api_calls_day?: string;
  last_extraction_id?: string | null;
  branding?: {
    firmName?: string;
    logoUrl?: string;
    accentColor?: string;
  } | null;
}

export interface ServerSessionRecord {
  sessionId: string;
  userId?: string;
  email: string;
  name?: string;
  picture?: string;
  verifiedViaGoogle: boolean;
  isAdminSession?: boolean;
  authMethod?: 'google' | 'email_link' | 'admin_code' | 'admin_token';
  createdAt: number;
  expiresAt: number;
}

export interface AdminAuditLogEntry {
  id: string;
  timestamp: string;
  adminEmail: string;
  targetEmail: string;
  action: string;
  details: string;
  ip: string;
}

export interface WebhookLogEntry {
  id: string;
  order_id: string;
  event?: string;
  event_name: string;
  plan: PlanKey;
  email: string;
  payment_email?: string;
  created_at?: string;
  amount: number;
  currency: string;
  test_mode: boolean;
  signature_valid?: boolean;
  error?: string;
  raw_error?: string;
  timestamp: string;
}

export interface FailedWebhookLog {
  id: string;
  timestamp: string;
  reason: string;
  ip?: string;
}

export interface EmailLogEntry {
  id: string;
  to: string;
  from?: string;
  subject: string;
  type?: 'day29_renewal' | 'plan_expired' | 'test_day29' | string;
  event_type?: string;
  status: 'sent' | 'failed' | 'simulated' | string;
  provider?: 'resend' | 'nodemailer' | 'log' | string;
  timestamp: string;
  error?: string;
  has_resend_key?: boolean;
  key_prefix?: string;
  resend_status?: number;
}

export interface UsedOrderRecord {
  order_id: string;
  transactionId?: string;
  userId?: string;
  login_email: string;
  payment_email: string;
  plan: PlanKey;
  plan_display: string;
  period?: BillingPeriod;
  purchase_type?: 'plan' | 'credit_pack';
  pack_id?: 'pack_25' | 'pack_100' | 'pack_500';
  credits?: number;
  switched_from_plan?: PlanKey | null;
  switched_message?: string | null;
  analyses: number;
  amount: number;
  currency?: string;
  status?:
    | 'completed'
    | 'refunded'
    | 'chargeback'
    | 'canceled'
    | 'duplicate_refund_needed'
    | 'quantity_mismatch_refund_needed';
  note?: string;
  refunded_at?: number;
  refund_reason?: string;
  timestamp?: string;
  test_mode: boolean;
  used_at: number;
}

export interface PricingChangeLogEntry {
  id: string;
  timestamp: string;
  adminEmail: string;
  planKey: PlanKey | 'global';
  message: string;
}

export interface StoredPlanConfig {
  key: PlanKey;
  displayName: 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
  originalPrice: number;
  launchPrice: number;
  analysesLimit: number;
  savedLimit: number | null;
  features: string[];
  tierTag?: string;
  isFairUseSaved?: boolean;
  imagePdfLimit?: number;
  aiListingLimit?: number;
  investmentPdfLimit?: number;
  portfolioAssetsLimit?: number;
  compareLimit?: number;
  teamUsersLimit?: number;
  apiDailyLimit?: number;
  monteCarloMaxCycles?: number;
  whiteLabelMode?: 'none' | 'reports' | 'full';
  isContractPricing?: boolean;
  licensingDays?: number;
  yearlyPrice?: number;
  yearlyRegularPrice?: number;
  yearlyAnalysesLimit?: number;
  yearlyLicensingDays?: number;
  noPublicPrice?: boolean;
  noCheckout?: boolean;
}

export interface StoredPricingConfig {
  schemaVersion?: number;
  launchDiscountActive: boolean;
  launchBadgeText: string;
  launchEndsAt: number;
  updatedAt: number;
  plans: Record<PlanKey, StoredPlanConfig>;
}

export interface PendingCheckoutEntry {
  email: string;
  plan: PlanKey;
  period?: BillingPeriod;
  amountUSD: number;
  isLaunchPrice: boolean;
  testMode: boolean;
  createdAt: number;
  checkoutId?: string;
}

export interface AnalystThreadRecord {
  email: string;
  source?: 'messages';
  clientName?: string;
  plan?: string;
  status: 'Open' | 'Replied' | 'Closed' | 'Archived';
  unreadForAdmin: number;
  unreadForClient: number;
  read_at?: string | null;
  archived_at?: string | null;
  updatedAt: number;
  createdAt?: number;
  deadline?: string | null;
  messages: Array<{
    id: string;
    source?: 'messages';
    sender: 'client' | 'admin';
    senderEmail?: string;
    to?: string;
    text: string;
    timestamp: number | string;
    is_read?: boolean;
    read_at?: string | null;
    status?: 'read' | 'unread';
    archived_at?: string | null;
    attachedAnalysis?: any;
    attachedAnalysisId?: string;
    attachedAnalysisTitle?: string;
    attachedAnalysisSummary?: string;
    replyByDate?: string;
    deadline?: string | null;
    pdfSummary?: string | null;
    paymentLink?: string | null;
    type?: 'text' | 'payment_link';
    idempotencyKey?: string | null;
    txn_id?: string | null;
    payment_data?: {
      price?: number;
      pieces?: number;
      days?: number;
      org?: string;
      url: string;
      currency?: string;
      expires?: string | null;
      txn_id?: string | null;
    } | null;
  }>;
}

export interface WhiteGloveRequestRecord {
  id: string;
  email: string;
  clientName?: string;
  targetCity?: string;
  propertyTitle?: string;
  brief: string;
  status: 'Pending' | 'In Progress' | 'Done';
  createdAt: number;
  updatedAt: number;
  deliveredAt?: string;
  deliverable?: any;
  [key: string]: any;
}

export interface StoredAnalysisRecord {
  id: string;
  userId: string;
  email: string;
  createdAt: string;
  payload: any;
}

export interface StoredReportRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  createdAt?: number;
  generatedAt?: string;
  format: 'pdf' | 'csv' | 'json' | 'white_label_pdf' | 'investment_memo_pdf' | string;
  docType?: string;
  fileName?: string;
  filename?: string;
  mimeType?: string;
  propertyTitle: string;
  city?: string;
  watermark?: string;
  isWatermarked?: boolean;
  branding?: any;
  contentBase64?: string;
  contentText?: string;
}

export interface DecrementCreditsResult {
  ok: boolean;
  remaining: number;
  error?: 'insufficient';
}

export interface SavePaymentResult {
  ok: boolean;
  record?: UsedOrderRecord;
  existing?: UsedOrderRecord | null;
  error?: 'duplicate';
}

export type FeedbackType =
  | 'Suggestion'
  | 'Issue'
  | 'Praise'
  | 'Question'
  | 'Bug'
  | 'Feature Request'
  | 'Wrong Calculation'
  | 'Other';

export interface FeedbackRecord {
  id: string;
  source: 'feedback';
  name?: string;
  email?: string;
  timestamp: string;
  created_at?: string;
  userEmail: string;
  type: FeedbackType;
  rating: number;
  message: string;
  analysisId: string | null;
  is_read?: boolean;
  read_at?: string | null;
  status?: 'read' | 'unread';
  archived_at?: string | null;
}

// =========================================================================
// 1. UPSTASH REDIS CONNECTION (NO MEMORY OR /tmp FALLBACKS)
// =========================================================================

function cleanEnvValue(value?: string | null): string {
  return String(value || '').replace(/^["']|["']$/g, '').trim();
}

export function getRedisCredentials(): { url: string; token: string } | null {
  const url = cleanEnvValue(
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  ).replace(/\/+$/, '');
  const token = cleanEnvValue(
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  );
  if (!url || !token || !/^https?:\/\//i.test(url)) {
    return null;
  }
  return { url, token };
}

export function isRedisConfigured(): boolean {
  return Boolean(getRedisCredentials());
}

let cachedClientPair: { signature: string; client: Redis } | null = null;

export function getRedisClient(): Redis {
  const creds = getRedisCredentials();
  if (!creds) {
    throw new StorageUnavailableError('storage unavailable');
  }
  const signature = `${creds.url}::${creds.token}`;
  if (!cachedClientPair || cachedClientPair.signature !== signature) {
    cachedClientPair = {
      signature,
      client: new Redis({
        url: creds.url,
        token: creds.token,
        automaticDeserialization: false,
        retry: { retries: 1, backoff: () => 25 },
      }),
    };
  }
  return cachedClientPair.client;
}

async function withRedis<T>(fn: (redis: Redis) => Promise<T>): Promise<T> {
  try {
    const redis = getRedisClient();
    return await fn(redis);
  } catch (err: any) {
    if (err instanceof StorageUnavailableError) {
      throw err;
    }
    console.error('[REDIS_ERROR]', err?.message || err);
    throw new StorageUnavailableError('storage unavailable');
  }
}

export async function healthCheckStorage(): Promise<
  { ok: true; latencyMs: number } | { ok: false; error: 'storage unavailable' }
> {
  const started = Date.now();
  try {
    const redis = getRedisClient();
    const pong = await redis.ping();
    if (!pong) {
      return { ok: false, error: 'storage unavailable' };
    }
    return { ok: true, latencyMs: Math.max(0, Date.now() - started) };
  } catch (err: any) {
    console.error('[REDIS_HEALTH_FAIL]', err?.message || err);
    return { ok: false, error: 'storage unavailable' };
  }
}

function safeParseJson<T = any>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return null;
}

// =========================================================================
// 2. KEY BUILDERS & RECORD HYDRATION
// =========================================================================

const USERS_INDEX_KEY = 'users:index';
const LEGACY_USERS_INDEX_KEY = 'aqari:users_index:v1';
const PAYMENTS_INDEX_KEY = 'payments:index';
const LEGACY_USED_ORDERS_MAP_KEY = 'aqari:used_orders_map:v1';
const AUDIT_LOG_LIST_KEY = 'aqari:audit_logs:v1';
const ADMIN_AUDIT_LOG_LIST_KEY = 'aqari:admin_audit_logs:v1';
const PRICING_CONFIG_KEY = 'aqari:pricing_config:v1';
const PRICING_LOGS_KEY = 'aqari:pricing_logs:v1';
const WEBHOOK_LOGS_KEY = 'aqari:webhook_logs:v1';
const FAILED_WEBHOOKS_KEY = 'aqari:failed_webhooks:v1';
const EMAIL_LOGS_KEY = 'aqari:email_logs:v1';
const CANCELLATION_LOGS_KEY = 'aqari:cancellation_logs:v1';
const ENTERPRISE_INQUIRIES_KEY = 'aqari:enterprise_inquiries:v1';
const ANALYST_THREADS_INDEX_KEY = 'aqari:analyst_threads:index';
const LEGACY_ANALYST_THREADS_MAP_KEY = 'aqari:analyst_threads:v1';
const WHITEGLOVE_REQUESTS_KEY = 'aqari:whiteglove_requests:v1';
const FEEDBACK_LIST_KEY = 'aqari:feedback:list:v1';
const MARKET_BENCHMARKS_KEY = 'aqari:market_benchmarks:v1';

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function normalizeOrderId(raw: string): string {
  return String(raw || '').replace(/^#/, '').trim();
}

export function getUserIdForEmail(rawEmail: string): string {
  const email = normalizeEmail(rawEmail);
  if (!email) return '';
  return 'usr_' + crypto.createHash('sha256').update(email).digest('hex').slice(0, 16);
}

export function getClientIdForEmail(rawEmail: string): string {
  const email = normalizeEmail(rawEmail);
  if (!email) return '';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const hash = crypto.createHash('sha256').update(`aqari-client:${email}`).digest();
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[hash[i] % alphabet.length];
  }
  return `AQ-${code}`;
}

export function isClientIdFormat(value: string): boolean {
  return /^AQ-[A-Z0-9]{6}$/i.test(String(value || '').trim());
}

function userKey(email: string): string {
  return `user:${normalizeEmail(email)}`;
}

function legacyUserKey(email: string): string {
  return `aqari:user:${normalizeEmail(email)}`;
}

function userIdLookupKey(userId: string): string {
  return `user:byId:${String(userId || '').trim()}`;
}

function clientIdLookupKey(clientId: string): string {
  return `user:byClientId:${String(clientId || '').trim().toUpperCase()}`;
}

function creditsKey(userId: string): string {
  return `credits:${String(userId || '').trim()}`;
}

function sessionKey(sessionId: string): string {
  return `session:${String(sessionId || '').trim()}`;
}

function legacySessionKey(sessionId: string): string {
  return `aqari:session:${String(sessionId || '').trim()}`;
}

function userSessionsSetKey(userId: string): string {
  return `user:sessions:${String(userId || '').trim()}`;
}

function analysisKey(userId: string, analysisId: string): string {
  return `analysis:${String(userId || '').trim()}:${String(analysisId || '').trim()}`;
}

function analysesListKey(userId: string): string {
  return `analyses:index:${String(userId || '').trim()}`;
}

function paymentKey(orderId: string): string {
  return `payment:${normalizeOrderId(orderId)}`;
}

function legacyPaymentKey(orderId: string): string {
  return `aqari:used_order:${normalizeOrderId(orderId)}`;
}

function auditEntryKey(timestamp: string, id: string): string {
  return `audit:${timestamp}:${id}`;
}

function parseOptionalPositiveInt(value: any): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function normalizeIsoDateOrNull(value: any): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toISOString();
  }
  const str = String(value).trim();
  if (!str) return null;
  const parsed = Date.parse(str);
  if (!Number.isFinite(parsed)) return null;
  return str;
}

export function createDefaultPricingConfig(): StoredPricingConfig {
  const now = Date.now();
  return {
    schemaVersion: 7,
    launchDiscountActive: true,
    launchBadgeText: DEFAULT_LAUNCH_BADGE,
    launchEndsAt: now + 7 * 24 * 60 * 60 * 1000,
    updatedAt: now,
    plans: {
      free: {
        key: 'free',
        displayName: 'FREE',
        originalPrice: PLANS.free.originalPrice,
        launchPrice: PLANS.free.launchPrice,
        analysesLimit: PLANS.free.analysesLimit,
        savedLimit: PLANS.free.savedLimit,
        licensingDays: PLANS.free.licensingDays,
        features: [...PLANS.free.features],
      },
      starter: {
        key: 'starter',
        displayName: 'STARTER',
        originalPrice: PLANS.starter.originalPrice,
        launchPrice: PLANS.starter.launchPrice,
        analysesLimit: PLANS.starter.analysesLimit,
        savedLimit: PLANS.starter.savedLimit,
        licensingDays: PLANS.starter.licensingDays,
        yearlyPrice: PLANS.starter.yearlyPrice,
        yearlyRegularPrice: PLANS.starter.yearlyRegularPrice,
        yearlyAnalysesLimit: PLANS.starter.yearlyAnalysesLimit,
        yearlyLicensingDays: PLANS.starter.yearlyLicensingDays,
        features: [...PLANS.starter.features],
      },
      pro: {
        key: 'pro',
        displayName: 'PROFESSIONAL',
        originalPrice: PLANS.pro.originalPrice,
        launchPrice: PLANS.pro.launchPrice,
        analysesLimit: PLANS.pro.analysesLimit,
        savedLimit: PLANS.pro.savedLimit,
        licensingDays: PLANS.pro.licensingDays,
        yearlyPrice: PLANS.pro.yearlyPrice,
        yearlyRegularPrice: PLANS.pro.yearlyRegularPrice,
        yearlyAnalysesLimit: PLANS.pro.yearlyAnalysesLimit,
        yearlyLicensingDays: PLANS.pro.yearlyLicensingDays,
        features: [...PLANS.pro.features],
      },
      enterprise: {
        key: 'enterprise',
        displayName: 'SOVEREIGN',
        originalPrice: PLANS.enterprise.originalPrice,
        launchPrice: PLANS.enterprise.launchPrice,
        analysesLimit: PLANS.enterprise.analysesLimit,
        savedLimit: PLANS.enterprise.savedLimit,
        licensingDays: PLANS.enterprise.licensingDays,
        yearlyPrice: PLANS.enterprise.yearlyPrice,
        yearlyRegularPrice: PLANS.enterprise.yearlyRegularPrice,
        yearlyAnalysesLimit: PLANS.enterprise.yearlyAnalysesLimit,
        yearlyLicensingDays: PLANS.enterprise.yearlyLicensingDays,
        features: [...PLANS.enterprise.features],
      },
      institutional: {
        key: 'institutional',
        displayName: 'ENTERPRISE',
        originalPrice: PLANS.institutional.originalPrice,
        launchPrice: PLANS.institutional.launchPrice,
        analysesLimit: PLANS.institutional.analysesLimit,
        savedLimit: PLANS.institutional.savedLimit,
        licensingDays: PLANS.institutional.licensingDays,
        features: [...PLANS.institutional.features],
        isContractPricing: true,
        noPublicPrice: true,
        noCheckout: true,
      },
    },
  };
}

export function hydratePricingConfig(raw: any): StoredPricingConfig {
  const def = createDefaultPricingConfig();
  if (!raw || typeof raw !== 'object' || Number(raw.schemaVersion || 0) < 7) return def;
  const plans = { ...def.plans };
  for (const k of ['free', 'starter', 'pro', 'enterprise', 'institutional'] as PlanKey[]) {
    const r = raw.plans?.[k];
    if (r && typeof r === 'object') {
      const analysesLimit =
        k === 'institutional'
          ? Number.isFinite(Number(r.analysesLimit)) && Number(r.analysesLimit) >= 0
            ? Number(r.analysesLimit)
            : 0
          : Number.isFinite(Number(r.analysesLimit)) && Number(r.analysesLimit) > 0
          ? Number(r.analysesLimit)
          : def.plans[k].analysesLimit;
      const rawFeatures: string[] =
        Array.isArray(r.features) && r.features.length > 0
          ? r.features.map(String)
          : def.plans[k].features;
      const rawLaunchPrice = Number.isFinite(Number(r.launchPrice))
        ? Number(r.launchPrice)
        : def.plans[k].launchPrice;
      const normalizedLaunchPrice =
        k === 'starter' && rawLaunchPrice === 75 ? PLANS.starter.launchPrice : rawLaunchPrice;
      plans[k] = {
        ...def.plans[k],
        originalPrice: Number.isFinite(Number(r.originalPrice))
          ? Number(r.originalPrice)
          : def.plans[k].originalPrice,
        launchPrice: normalizedLaunchPrice,
        analysesLimit,
        yearlyPrice: Number.isFinite(Number(r.yearlyPrice))
          ? Number(r.yearlyPrice)
          : def.plans[k].yearlyPrice,
        yearlyRegularPrice: Number.isFinite(Number(r.yearlyRegularPrice))
          ? Number(r.yearlyRegularPrice)
          : def.plans[k].yearlyRegularPrice,
        yearlyAnalysesLimit: Number.isFinite(Number(r.yearlyAnalysesLimit)) && Number(r.yearlyAnalysesLimit) > 0
          ? Number(r.yearlyAnalysesLimit)
          : def.plans[k].yearlyAnalysesLimit,
        yearlyLicensingDays: Number.isFinite(Number(r.yearlyLicensingDays)) && Number(r.yearlyLicensingDays) > 0
          ? Number(r.yearlyLicensingDays)
          : def.plans[k].yearlyLicensingDays,
        savedLimit:
          k === 'institutional'
            ? 0
            : Math.min(analysesLimit || def.plans[k].savedLimit || 0, def.plans[k].savedLimit ?? analysesLimit),
        features: rawFeatures.length > 0 ? rawFeatures : def.plans[k].features,
      };
    }
  }
  return {
    schemaVersion: 7,
    launchDiscountActive:
      typeof raw.launchDiscountActive === 'boolean' ? raw.launchDiscountActive : def.launchDiscountActive,
    launchBadgeText:
      typeof raw.launchBadgeText === 'string' && raw.launchBadgeText.trim()
        ? raw.launchBadgeText
        : def.launchBadgeText,
    launchEndsAt: Number.isFinite(Number(raw.launchEndsAt)) ? Number(raw.launchEndsAt) : def.launchEndsAt,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : def.updatedAt,
    plans,
  };
}

export function hydrateUserRecord(raw: any, rawEmail: string): ServerUserRecord {
  const email = normalizeEmail(rawEmail);
  const now = Date.now();
  const plan = normalizePlanKey(raw?.plan);
  const isFreePlan = plan === 'free';
  const planCfg = PLANS[plan];
  const extraCredits = Math.max(0, Number(raw?.extra_credits ?? 0));
  const customAnalysesLimit = parseOptionalPositiveInt(raw?.custom_analyses_limit);
  const customImagePdfLimit = parseOptionalPositiveInt(raw?.custom_image_pdf_limit);
  const customListingsLimit = parseOptionalPositiveInt(raw?.custom_listings_limit);
  const customPortfolioLimit = parseOptionalPositiveInt(raw?.custom_portfolio_limit);
  const customSeats = parseOptionalPositiveInt(raw?.custom_seats);
  const customStorageGb = parseOptionalPositiveInt(raw?.custom_storage_gb);
  const slaLevel =
    typeof raw?.sla_level === 'string' && raw.sla_level.trim()
      ? raw.sla_level.trim().slice(0, 120)
      : null;
  const contractEndDate = normalizeIsoDateOrNull(raw?.contract_end_date);
  const whiteLabelEnabled = Boolean(raw?.white_label_enabled);
  const customApiEnabled = Boolean(raw?.custom_api_enabled);

  const licenseStartVal =
    raw?.license_start === null
      ? null
      : typeof raw?.license_start === 'number' && Number.isFinite(raw.license_start)
      ? raw.license_start
      : now;

  let billingPeriod: BillingPeriod = 'monthly';
  if (!isFreePlan) {
    if (raw?.billing_period) {
      billingPeriod = normalizeBillingPeriod(raw.billing_period);
    } else if (
      typeof licenseStartVal === 'number' &&
      typeof raw?.license_end === 'number' &&
      Number.isFinite(raw.license_end) &&
      raw.license_end - licenseStartVal >= 180 * 24 * 60 * 60 * 1000
    ) {
      billingPeriod = 'yearly';
    }
  }

  const basePlanAnalyses =
    plan === 'institutional'
      ? customAnalysesLimit ?? 0
      : getBillingPlanTerms(plan, billingPeriod).analyses;
  const rawExplicitTotal =
    raw?.analyses_total !== undefined && raw?.analyses_total !== null
      ? Number(raw.analyses_total)
      : NaN;
  const analysesTotal =
    plan === 'institutional'
      ? Math.max(0, Number(raw?.analyses_total ?? basePlanAnalyses + extraCredits))
      : rawExplicitTotal === 0 && raw?.license_end === null
      ? 0
      : Math.max(1, Number(raw?.analyses_total ?? basePlanAnalyses + extraCredits));
  const rawUsedNum =
    raw?.analyses_used !== undefined && raw?.analyses_used !== null ? Number(raw.analyses_used) : NaN;
  const rawLeftNum =
    raw?.analyses_left !== undefined && raw?.analyses_left !== null ? Number(raw.analyses_left) : NaN;
  let analysesUsed = Number.isFinite(rawUsedNum) ? Math.max(0, rawUsedNum) : 0;
  const maxPossibleLeft = Math.max(analysesTotal, analysesTotal + extraCredits);
  const analysesLeft = Number.isFinite(rawLeftNum)
    ? Math.max(0, Math.min(maxPossibleLeft, rawLeftNum))
    : Math.max(0, analysesTotal - analysesUsed);
  if (!Number.isFinite(rawUsedNum) && Number.isFinite(rawLeftNum)) {
    analysesUsed = Math.max(0, analysesTotal - analysesLeft);
  }

  const savedList = Array.isArray(raw?.saved_analyses) ? raw.saved_analyses : [];
  const defaultSavedCap =
    plan === 'institutional' ? (customPortfolioLimit ?? 0) : planCfg.savedLimit;
  const maxSaved =
    plan === 'institutional'
      ? customPortfolioLimit ?? 0
      : Number.isFinite(Number(raw?.max_saved)) && Number(raw?.max_saved) > 0
      ? Math.max(Number(raw.max_saved), defaultSavedCap)
      : defaultSavedCap;
  const savedCount =
    savedList.length > 0 ? savedList.length : Math.max(0, Number(raw?.saved_count ?? 0));

  const licenseEndVal =
    raw?.license_end === null
      ? null
      : typeof raw?.license_end === 'number' && Number.isFinite(raw.license_end)
      ? raw.license_end
      : (licenseStartVal ?? now) +
        (billingPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS);

  const expiredFromPlanRaw = raw?.expired_from_plan
    ? normalizePlanKey(raw.expired_from_plan)
    : null;
  const expiredFromPlan: PlanKey | null =
    expiredFromPlanRaw && expiredFromPlanRaw !== 'free' && isFreePlan
      ? expiredFromPlanRaw
      : null;

  const contractEndParsed = contractEndDate ? Date.parse(contractEndDate) : NaN;
  const effectiveEnd =
    isFreePlan && !expiredFromPlan
      ? null
      : plan === 'institutional' && Number.isFinite(contractEndParsed)
      ? contractEndParsed
      : licenseEndVal;

  const packageExpired = Boolean(
    (!isFreePlan || Boolean(expiredFromPlan)) && effectiveEnd && now >= effectiveEnd
  );
  const adminLocked = Boolean(raw?.admin_locked || raw?.locked);
  const effectiveLeft = adminLocked
    ? 0
    : packageExpired
    ? extraCredits
    : analysesLeft;
  const hydratedStatus: 'active' | 'expired' | 'exhausted' =
    adminLocked || packageExpired
      ? 'expired'
      : effectiveLeft <= 0 && extraCredits <= 0
      ? 'exhausted'
      : 'active';

  const todayUtc = new Date(now).toISOString().slice(0, 10);
  const apiCallsDay = typeof raw?.api_calls_day === 'string' ? raw.api_calls_day : todayUtc;
  const apiCallsToday =
    apiCallsDay === todayUtc ? Math.max(0, Number(raw?.api_calls_today || 0)) : 0;

  const resolvedClientId =
    typeof raw?.client_id === 'string' && isClientIdFormat(raw.client_id)
      ? raw.client_id.trim().toUpperCase()
      : getClientIdForEmail(email);

  return {
    userId:
      typeof raw?.userId === 'string' && raw.userId.trim()
        ? raw.userId.trim()
        : getUserIdForEmail(email),
    client_id: resolvedClientId,
    email,
    name: raw?.name || email.split('@')[0],
    plan,
    billing_period: billingPeriod,
    expired_from_plan: expiredFromPlan,
    license_start: licenseStartVal,
    license_end: licenseEndVal,
    expiry_date:
      isFreePlan || !effectiveEnd || !Number.isFinite(effectiveEnd)
        ? null
        : new Date(effectiveEnd).toISOString(),
    analyses_used: analysesUsed,
    free_analyses_used: Math.min(
      PLANS.free.analysesLimit,
      Math.max(
        0,
        Number(
          raw?.free_analyses_used ??
            (plan === 'free' && extraCredits === 0 ? analysesUsed : 0)
        )
      )
    ),
    analyses_left: effectiveLeft,
    analyses_total: analysesTotal,
    saved_analyses: savedList,
    saved_count: savedCount,
    max_saved: maxSaved,
    custom_cities: Array.isArray(raw?.custom_cities) ? raw.custom_cities : [],
    timezone: raw?.timezone || 'Asia/Muscat',
    day29_email_sent: Boolean(raw?.day29_email_sent),
    expired_email_sent: Boolean(raw?.expired_email_sent),
    created_at: raw?.created_at ?? licenseStartVal ?? Number(raw?.updated_at || now),
    updated_at: Number(raw?.updated_at || now),
    last_login_at: raw?.last_login_at ?? null,
    total_paid_usd: Number(raw?.total_paid_usd || 0),
    analyses_log: Array.isArray(raw?.analyses_log) ? raw.analyses_log : [],
    pdf_downloads: Array.isArray(raw?.pdf_downloads) ? raw.pdf_downloads : [],
    payments: Array.isArray(raw?.payments) ? raw.payments : [],
    timeline: Array.isArray(raw?.timeline) ? raw.timeline : [],
    refund_requested: Boolean(raw?.refund_requested),
    refund_status: raw?.refund_status || 'none',
    refund_notes: raw?.refund_notes || '',
    refund_policy_accepted_at: raw?.refund_policy_accepted_at || null,
    terms_accepted_at: raw?.terms_accepted_at || null,
    age_confirmed_18_plus: Boolean(raw?.age_confirmed_18_plus),
    birthYear: typeof raw?.birthYear === 'number' && Number.isFinite(raw.birthYear) ? Math.floor(raw.birthYear) : null,
    ageConfirmedAt: raw?.ageConfirmedAt || null,
    underage_blocked: Boolean(raw?.underage_blocked),
    marketing_unsubscribed: Boolean(raw?.marketing_unsubscribed),
    marketing_unsubscribed_at: raw?.marketing_unsubscribed_at || null,
    locked_launch_price:
      typeof raw?.locked_launch_price === 'number' ? raw.locked_launch_price : null,
    payment_customer_email: raw?.payment_customer_email
      ? String(raw.payment_customer_email).toLowerCase()
      : null,
    payment_provider: String(raw?.payment_provider || 'paddle'),
    payment_intent_id: raw?.payment_intent_id ? String(raw.payment_intent_id) : null,
    last_order_id:
      typeof raw?.last_order_id === 'string' && raw.last_order_id.trim()
        ? raw.last_order_id.trim()
        : Array.isArray(raw?.payments) && raw.payments[0]?.order_id
        ? String(raw.payments[0].order_id)
        : null,
    extra_credits: extraCredits,
    status: hydratedStatus,
    locked: Boolean(raw?.locked),
    locked_reason: raw?.locked_reason ?? null,
    locked_at: typeof raw?.locked_at === 'number' ? raw.locked_at : null,
    admin_locked: Boolean(raw?.admin_locked),
    admin_lock_reason:
      typeof raw?.admin_lock_reason === 'string' && raw.admin_lock_reason.trim()
        ? raw.admin_lock_reason.trim()
        : null,
    custom_analyses_limit: customAnalysesLimit,
    custom_image_pdf_limit: customImagePdfLimit,
    custom_listings_limit: customListingsLimit,
    custom_portfolio_limit: customPortfolioLimit,
    custom_seats: customSeats,
    custom_storage_gb: customStorageGb,
    sla_level: slaLevel,
    contract_end_date: contractEndDate,
    white_label_enabled: whiteLabelEnabled,
    custom_api_enabled: customApiEnabled,
    custom_package_id:
      typeof raw?.custom_package_id === 'string' && raw.custom_package_id.trim()
        ? raw.custom_package_id.trim()
        : null,
    custom_features: Array.isArray(raw?.custom_features)
      ? raw.custom_features.map((f: any) => String(f).trim()).filter(Boolean)
      : null,
    successful_analyses: Math.max(0, Number(raw?.successful_analyses ?? 0)),
    has_reported_issue: Boolean(raw?.has_reported_issue),
    issue_description: typeof raw?.issue_description === 'string' ? raw.issue_description : null,
    issue_status:
      raw?.issue_status === 'open' || raw?.issue_status === 'resolved'
        ? raw.issue_status
        : raw?.has_reported_issue
        ? raw?.issue_resolved_at
          ? 'resolved'
          : 'open'
        : 'none',
    issue_reported_at: typeof raw?.issue_reported_at === 'number' ? raw.issue_reported_at : null,
    issue_resolved_at: typeof raw?.issue_resolved_at === 'number' ? raw.issue_resolved_at : null,
    cancel_status:
      raw?.cancel_status === 'refunded'
        ? 'refunded'
        : raw?.cancel_status === 'cancelled'
        ? 'cancelled'
        : 'none',
    api_key_token: typeof raw?.api_key_token === 'string' ? raw.api_key_token : null,
    api_key_last4: typeof raw?.api_key_last4 === 'string' ? raw.api_key_last4 : null,
    api_key_revoked_legacy: Boolean(raw?.api_key_revoked_legacy),
    portfolio_assets: Array.isArray(raw?.portfolio_assets) ? raw.portfolio_assets : [],
    last_results:
      raw?.last_results && typeof raw.last_results === 'object' ? raw.last_results : {},
    image_pdf_used: Math.max(0, Number(raw?.image_pdf_used || 0)),
    ai_listings_used: Math.max(0, Number(raw?.ai_listings_used || 0)),
    pdfs_used: Math.max(0, Number(raw?.pdfs_used || 0)),
    api_calls_today: apiCallsToday,
    api_calls_day: apiCallsDay,
    last_extraction_id: typeof raw?.last_extraction_id === 'string' ? raw.last_extraction_id : null,
    branding:
      raw?.branding && typeof raw.branding === 'object'
        ? {
            firmName:
              typeof raw.branding.firmName === 'string' ? raw.branding.firmName.slice(0, 80) : undefined,
            logoUrl:
              typeof raw.branding.logoUrl === 'string' ? raw.branding.logoUrl.slice(0, 500) : undefined,
            accentColor:
              typeof raw.branding.accentColor === 'string'
                ? raw.branding.accentColor.slice(0, 24)
                : undefined,
          }
        : null,
  };
}

// =========================================================================
// 3. CORE USER CRUD (user:{email}, user:byId:{userId}, credits:{userId})
// =========================================================================

export async function resolveEmailByIdentifierFromDb(input: string): Promise<string> {
  const clean = String(input || '').trim();
  if (!clean) return '';
  if (clean.includes('@')) return normalizeEmail(clean);
  if (isClientIdFormat(clean)) {
    const cid = clean.toUpperCase();
    const mapped = await withRedis((redis) => redis.get<string>(clientIdLookupKey(cid)));
    if (mapped && String(mapped).includes('@')) {
      return normalizeEmail(String(mapped));
    }
    // Backfill lookup for existing users created before client_id indexing
    const allUsers = await getAllServerUsersFromDb();
    const found = allUsers.find((u) => String(u.client_id || '').toUpperCase() === cid);
    if (found?.email) {
      await withRedis((redis) => redis.set(clientIdLookupKey(cid), normalizeEmail(found.email))).catch(() => {});
      return normalizeEmail(found.email);
    }
    return '';
  }
  const emailRaw = await withRedis((redis) => redis.get<string>(userIdLookupKey(clean)));
  return normalizeEmail(String(emailRaw || ''));
}

async function resolveEmailByUserId(userIdOrEmail: string): Promise<{ email: string; userId: string }> {
  const clean = String(userIdOrEmail || '').trim();
  if (!clean) return { email: '', userId: '' };
  if (clean.includes('@')) {
    const email = normalizeEmail(clean);
    return { email, userId: getUserIdForEmail(email) };
  }
  const email = await resolveEmailByIdentifierFromDb(clean);
  return { email, userId: email ? getUserIdForEmail(email) : clean };
}

export async function getUser(userIdOrEmail: string): Promise<ServerUserRecord | null> {
  const { email } = await resolveEmailByUserId(userIdOrEmail);
  if (!email) return null;

  return withRedis(async (redis) => {
    let raw = await redis.get<string>(userKey(email));
    if (!raw) {
      raw = await redis.get<string>(legacyUserKey(email));
    }
    const parsed = safeParseJson(raw);
    if (!parsed) return null;
    const hydrated = hydrateUserRecord(parsed, email);
    // Keep effective analyses_left synchronized if credits:{userId} counter exists
    const uid = hydrated.userId || getUserIdForEmail(email);
    const [credRaw, ageUidRaw, ageEmailRaw] = await Promise.all([
      redis.get<string>(creditsKey(uid)),
      redis.get<string>(`aqari:age:uid:${uid}`),
      redis.get<string>(`aqari:age:email:${email}`),
    ]);
    const ageRec = safeParseJson<{
      birthYear?: number;
      ageConfirmedAt?: string;
      underageBlocked?: boolean;
    }>(ageUidRaw || ageEmailRaw);
    if (ageRec && typeof ageRec.birthYear === 'number' && ageRec.ageConfirmedAt) {
      hydrated.birthYear = Math.floor(ageRec.birthYear);
      hydrated.ageConfirmedAt = String(ageRec.ageConfirmedAt);
      hydrated.age_confirmed_18_plus = !ageRec.underageBlocked;
      if (ageRec.underageBlocked) {
        hydrated.underage_blocked = true;
      }
    }
    if (credRaw !== null && credRaw !== undefined) {
      const credNum = Math.max(0, Number(credRaw));
      if (Number.isFinite(credNum)) {
        const isExpiredLocked = hydrated.status === 'expired' && Number(hydrated.extra_credits || 0) === 0;
        if (!hydrated.admin_locked && !isExpiredLocked && credNum !== hydrated.analyses_left) {
          hydrated.analyses_left = credNum;
        }
      }
    }
    return hydrated;
  });
}

export async function saveAgeConfirmationToDb(params: {
  email: string;
  userId?: string;
  birthYear: number;
  ageConfirmedAt: string;
  underageBlocked?: boolean;
}): Promise<{
  email: string;
  userId: string;
  birthYear: number;
  ageConfirmedAt: string;
  underageBlocked: boolean;
}> {
  const email = normalizeEmail(params.email);
  const uid = String(params.userId || getUserIdForEmail(email)).trim();
  const payload = {
    email,
    userId: uid,
    birthYear: Math.floor(params.birthYear),
    ageConfirmedAt: String(params.ageConfirmedAt),
    underageBlocked: Boolean(params.underageBlocked),
    updatedAt: new Date().toISOString(),
  };
  await withRedis(async (redis) => {
    const raw = JSON.stringify(payload);
    const tx = redis.multi();
    tx.set(`aqari:age:email:${email}`, raw);
    tx.set(`aqari:age:uid:${uid}`, raw);
    await tx.exec();
  });
  return payload;
}

export async function getAgeConfirmationFromDb(params: {
  email?: string;
  userId?: string;
}): Promise<{
  birthYear: number;
  ageConfirmedAt: string;
  underageBlocked: boolean;
} | null> {
  const email = normalizeEmail(params.email || '');
  const uid = String(params.userId || (email ? getUserIdForEmail(email) : '')).trim();
  if (!email && !uid) return null;
  return withRedis(async (redis) => {
    const [byUid, byEmail] = await Promise.all([
      uid ? redis.get<string>(`aqari:age:uid:${uid}`) : Promise.resolve(null),
      email ? redis.get<string>(`aqari:age:email:${email}`) : Promise.resolve(null),
    ]);
    const parsed = safeParseJson<{
      birthYear?: number;
      ageConfirmedAt?: string;
      underageBlocked?: boolean;
    }>(byUid || byEmail);
    if (!parsed || typeof parsed.birthYear !== 'number' || !parsed.ageConfirmedAt) return null;
    return {
      birthYear: Math.floor(parsed.birthYear),
      ageConfirmedAt: String(parsed.ageConfirmedAt),
      underageBlocked: Boolean(parsed.underageBlocked),
    };
  });
}

export interface HomepageSimRunRecord {
  email: string;
  userId: string;
  used: true;
  usedAt: string;
  snapshot: Record<string, any> | null;
}

const homepageSimEmailKey = (email: string) => `aqari:homepage_sim:email:${normalizeEmail(email)}`;
const homepageSimUidKey = (uid: string) => `aqari:homepage_sim:uid:${String(uid || '').trim()}`;

export async function getHomepageSimRunFromDb(params: {
  email?: string;
  userId?: string;
}): Promise<HomepageSimRunRecord | null> {
  const email = normalizeEmail(params.email || '');
  const uid = String(params.userId || (email ? getUserIdForEmail(email) : '')).trim();
  if (!email && !uid) return null;
  return withRedis(async (redis) => {
    const [byUid, byEmail] = await Promise.all([
      uid ? redis.get<string>(homepageSimUidKey(uid)) : Promise.resolve(null),
      email ? redis.get<string>(homepageSimEmailKey(email)) : Promise.resolve(null),
    ]);
    const parsed = safeParseJson<Partial<HomepageSimRunRecord>>(byUid || byEmail);
    if (!parsed || !parsed.usedAt) return null;
    return {
      email: normalizeEmail(parsed.email || email),
      userId: String(parsed.userId || uid),
      used: true,
      usedAt: String(parsed.usedAt),
      snapshot: parsed.snapshot && typeof parsed.snapshot === 'object' ? parsed.snapshot : null,
    };
  });
}

export async function claimAndSaveHomepageSimRunInDb(params: {
  email: string;
  userId?: string;
  usedAt: string;
  snapshot: Record<string, any>;
}): Promise<{
  claimed: boolean;
  record: HomepageSimRunRecord;
}> {
  const email = normalizeEmail(params.email);
  const uid = String(params.userId || getUserIdForEmail(email)).trim();
  if (!email || !uid) {
    throw new Error('Cannot claim homepage simulator run without email and userId');
  }
  const payload: HomepageSimRunRecord = {
    email,
    userId: uid,
    used: true,
    usedAt: String(params.usedAt),
    snapshot: params.snapshot,
  };
  const raw = JSON.stringify(payload);

  return withRedis(async (redis) => {
    const [existingUidRaw, existingEmailRaw] = await Promise.all([
      redis.get<string>(homepageSimUidKey(uid)),
      redis.get<string>(homepageSimEmailKey(email)),
    ]);
    const existingParsed = safeParseJson<Partial<HomepageSimRunRecord>>(
      existingUidRaw || existingEmailRaw
    );
    if (existingParsed && existingParsed.usedAt) {
      return {
        claimed: false,
        record: {
          email: normalizeEmail(existingParsed.email || email),
          userId: String(existingParsed.userId || uid),
          used: true,
          usedAt: String(existingParsed.usedAt),
          snapshot:
            existingParsed.snapshot && typeof existingParsed.snapshot === 'object'
              ? existingParsed.snapshot
              : null,
        },
      };
    }

    const uidClaimed = await redis.set(homepageSimUidKey(uid), raw, { nx: true });
    if (!uidClaimed) {
      const winnerRaw = await redis.get<string>(homepageSimUidKey(uid));
      const winner = safeParseJson<Partial<HomepageSimRunRecord>>(winnerRaw);
      return {
        claimed: false,
        record: {
          email: normalizeEmail(winner?.email || email),
          userId: String(winner?.userId || uid),
          used: true,
          usedAt: String(winner?.usedAt || payload.usedAt),
          snapshot:
            winner?.snapshot && typeof winner.snapshot === 'object' ? winner.snapshot : null,
        },
      };
    }

    const emailClaimed = await redis.set(homepageSimEmailKey(email), raw, { nx: true });
    if (!emailClaimed) {
      const winnerRaw = await redis.get<string>(homepageSimEmailKey(email));
      const winner = safeParseJson<Partial<HomepageSimRunRecord>>(winnerRaw);
      // Mirror the already-claimed record onto the uid key so both stay consistent
      if (winner && winner.usedAt) {
        await redis.set(homepageSimUidKey(uid), JSON.stringify(winner)).catch(() => {});
      }
      return {
        claimed: false,
        record: {
          email: normalizeEmail(winner?.email || email),
          userId: String(winner?.userId || uid),
          used: true,
          usedAt: String(winner?.usedAt || payload.usedAt),
          snapshot:
            winner?.snapshot && typeof winner.snapshot === 'object' ? winner.snapshot : null,
        },
      };
    }

    // Read-back verification so storage failures are never silent
    const [verifyUid, verifyEmail] = await Promise.all([
      redis.get<string>(homepageSimUidKey(uid)),
      redis.get<string>(homepageSimEmailKey(email)),
    ]);
    if (!verifyUid || !verifyEmail) {
      throw new Error('Homepage simulator flag read-back verification failed');
    }

    return { claimed: true, record: payload };
  });
}

export async function getUserFromDb(rawEmail: string): Promise<ServerUserRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  return getUser(email);
}

export async function saveUser(
  user: ServerUserRecord,
  options?: { syncCredits?: boolean }
): Promise<ServerUserRecord> {
  const email = normalizeEmail(user?.email);
  if (!email) {
    throw new Error('Cannot save user without email');
  }
  const hydrated = hydrateUserRecord({ ...user, updated_at: Date.now() }, email);
  const uid = hydrated.userId || getUserIdForEmail(email);
  const cid = hydrated.client_id && isClientIdFormat(hydrated.client_id)
    ? hydrated.client_id.toUpperCase()
    : getClientIdForEmail(email);
  hydrated.userId = uid;
  hydrated.client_id = cid;

  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(userKey(email), JSON.stringify(hydrated));
    tx.set(userIdLookupKey(uid), email);
    tx.set(clientIdLookupKey(cid), email);
    tx.sadd(USERS_INDEX_KEY, email);
    if (options?.syncCredits !== false) {
      tx.set(creditsKey(uid), String(Math.max(0, Number(hydrated.analyses_left ?? 0))));
    }
    await tx.exec();
  });

  return hydrated;
}

export async function saveUserToDb(
  user: ServerUserRecord,
  options?: { syncCredits?: boolean }
): Promise<ServerUserRecord> {
  return saveUser(user, options);
}

export async function getOrCreateUserInDb(
  rawEmail: string,
  hints?: { name?: string; timezone?: string }
): Promise<ServerUserRecord> {
  const email = normalizeEmail(rawEmail) || 'guest@aqari-ai-rho.vercel.app';
  const existing = await getUser(email);

  if (!existing) {
    const retained = await getRetainedEntitlementFromDb(email).catch(() => null);
    const now = Date.now();
    if (retained) {
      const uid = getUserIdForEmail(email);
      const restored = hydrateUserRecord(
        {
          userId: uid,
          email,
          name: hints?.name || email.split('@')[0],
          plan: retained.plan,
          billing_period: retained.billing_period,
          license_start: retained.license_start,
          license_end: retained.license_end,
          expiry_date: retained.expiry_date,
          contract_end_date: retained.contract_end_date,
          analyses_used: retained.analyses_used,
          free_analyses_used: retained.free_analyses_used,
          analyses_total: retained.analyses_total,
          analyses_left: retained.analyses_left,
          extra_credits: retained.extra_credits,
          successful_analyses: retained.successful_analyses,
          custom_analyses_limit: retained.custom_analyses_limit,
          custom_image_pdf_limit: retained.custom_image_pdf_limit,
          custom_listings_limit: retained.custom_listings_limit,
          custom_portfolio_limit: retained.custom_portfolio_limit,
          custom_seats: retained.custom_seats,
          custom_storage_gb: retained.custom_storage_gb,
          sla_level: retained.sla_level,
          white_label_enabled: retained.white_label_enabled,
          custom_api_enabled: retained.custom_api_enabled,
          custom_package_id: retained.custom_package_id,
          custom_features: retained.custom_features,
          image_pdf_used: retained.image_pdf_used,
          ai_listings_used: retained.ai_listings_used,
          pdfs_used: retained.pdfs_used,
          max_saved: retained.max_saved,
          cancel_status: retained.cancel_status,
          expired_from_plan: retained.expired_from_plan,
          birthYear: retained.birthYear ?? null,
          ageConfirmedAt: retained.ageConfirmedAt ?? null,
          age_confirmed_18_plus: retained.age_confirmed_18_plus ?? false,
          terms_accepted_at: retained.terms_accepted_at ?? null,
          underage_blocked: retained.underage_blocked ?? false,
          timezone: hints?.timezone || 'Asia/Muscat',
          last_login_at: now,
        },
        email
      );
      if (retained.homepage_sim_used) {
        await claimAndSaveHomepageSimRunInDb({
          email,
          userId: uid,
          usedAt: retained.homepage_sim_used_at || retained.deleted_at || new Date(now).toISOString(),
          snapshot: { restoredAfterDeletion: true },
        }).catch(() => {});
      }
      if (typeof retained.birthYear === 'number' && retained.ageConfirmedAt) {
        await saveAgeConfirmationToDb({
          email,
          userId: uid,
          birthYear: retained.birthYear,
          ageConfirmedAt: retained.ageConfirmedAt,
          underageBlocked: Boolean(retained.underage_blocked),
        }).catch(() => {});
      }
      return saveUser(restored);
    }

    const fresh = hydrateUserRecord(
      {
        userId: getUserIdForEmail(email),
        email,
        name: hints?.name || email.split('@')[0],
        plan: 'free',
        license_start: now,
        license_end: now + THIRTY_DAYS_MS,
        analyses_used: 0,
        free_analyses_used: 0,
        analyses_total: PLANS.free.analysesLimit,
        analyses_left: PLANS.free.analysesLimit,
        extra_credits: 0,
        timezone: hints?.timezone || 'Asia/Muscat',
        last_login_at: now,
      },
      email
    );
    return saveUser(fresh);
  }

  if (hints) {
    let changed = false;
    if (hints.timezone && hints.timezone !== existing.timezone) {
      existing.timezone = hints.timezone;
      changed = true;
    }
    if (hints.name && hints.name !== existing.name) {
      existing.name = hints.name;
      changed = true;
    }
    if (changed) {
      return saveUser(existing, { syncCredits: false });
    }
  }

  return existing;
}

export async function updateServerUserInDb(
  rawEmail: string,
  patch: Partial<ServerUserRecord>,
  options?: { syncCredits?: boolean }
): Promise<ServerUserRecord> {
  const norm = normalizeEmail(rawEmail);
  const existing = await getOrCreateUserInDb(norm);
  const updated: ServerUserRecord = {
    ...existing,
    ...patch,
    email: norm,
    userId: existing.userId || getUserIdForEmail(norm),
    updated_at: Date.now(),
  };
  return saveUser(updated, options);
}

export async function getAllServerUsersFromDb(): Promise<ServerUserRecord[]> {
  return withRedis(async (redis) => {
    const emailSet = new Set<string>();
    const idxMembers = await redis.smembers(USERS_INDEX_KEY);
    if (Array.isArray(idxMembers)) {
      for (const m of idxMembers) {
        const norm = normalizeEmail(String(m || ''));
        if (norm) emailSet.add(norm);
      }
    }
    const legacyIdxRaw = await redis.get<string>(LEGACY_USERS_INDEX_KEY);
    const legacyIdx = safeParseJson<string[]>(legacyIdxRaw);
    if (Array.isArray(legacyIdx)) {
      for (const m of legacyIdx) {
        const norm = normalizeEmail(String(m || ''));
        if (norm) emailSet.add(norm);
      }
    }

    const emails = Array.from(emailSet);
    if (emails.length === 0) return [];

    const keys = emails.map((e) => userKey(e));
    const raws = await redis.mget<string[]>(...keys);
    const users: ServerUserRecord[] = [];
    const missingEmails: string[] = [];

    for (let i = 0; i < emails.length; i++) {
      const parsed = safeParseJson(raws?.[i]);
      if (parsed) {
        users.push(hydrateUserRecord(parsed, emails[i]));
      } else {
        missingEmails.push(emails[i]);
      }
    }

    if (missingEmails.length > 0) {
      const legacyRaws = await redis.mget<string[]>(...missingEmails.map((e) => legacyUserKey(e)));
      for (let i = 0; i < missingEmails.length; i++) {
        const parsed = safeParseJson(legacyRaws?.[i]);
        if (parsed) {
          users.push(hydrateUserRecord(parsed, missingEmails[i]));
        }
      }
    }

    if (users.length > 0) {
      const ageEmailKeys = users.map((u) => `aqari:age:email:${normalizeEmail(u.email)}`);
      const ageUidKeys = users.map((u) => `aqari:age:uid:${u.userId || getUserIdForEmail(u.email)}`);
      const [ageByEmails, ageByUids] = await Promise.all([
        redis.mget<string[]>(...ageEmailKeys).catch(() => []),
        redis.mget<string[]>(...ageUidKeys).catch(() => []),
      ]);
      for (let i = 0; i < users.length; i++) {
        const ageRec = safeParseJson<{
          birthYear?: number;
          ageConfirmedAt?: string;
          underageBlocked?: boolean;
        }>(ageByUids?.[i] || ageByEmails?.[i]);
        if (ageRec && typeof ageRec.birthYear === 'number' && ageRec.ageConfirmedAt) {
          users[i].birthYear = Math.floor(ageRec.birthYear);
          users[i].ageConfirmedAt = String(ageRec.ageConfirmedAt);
          users[i].age_confirmed_18_plus = !ageRec.underageBlocked;
          if (ageRec.underageBlocked) {
            users[i].underage_blocked = true;
          }
        }
      }
    }

    return users.sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
  });
}

// =========================================================================
// 4. ATOMIC CREDITS (credits:{userId}, Lua decrementCredits)
// =========================================================================

const DECREMENT_CREDITS_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return {-1, 0}
end
local cur = tonumber(raw)
local amt = tonumber(ARGV[1])
if not amt or amt < 0 then
  return {-2, cur or 0}
end
if amt == 0 then
  return {1, cur or 0}
end
if not cur or cur < amt then
  return {0, cur or 0}
end
local nextVal = redis.call('DECRBY', KEYS[1], amt)
return {1, nextVal}
`;

export async function getCredits(userIdOrEmail: string): Promise<number> {
  const { email, userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) return 0;

  return withRedis(async (redis) => {
    const raw = await redis.get<string>(creditsKey(userId));
    if (raw !== null && raw !== undefined) {
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    }
    if (email) {
      const user = await getUser(email);
      if (user) {
        const val = Math.max(0, Number(user.analyses_left ?? 0));
        await redis.set(creditsKey(userId), String(val), { nx: true });
        return val;
      }
    }
    return 0;
  });
}

export async function updateCredits(
  userIdOrEmail: string,
  amount: number,
  mode: 'set' | 'add' = 'set'
): Promise<number> {
  const { email, userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) throw new Error('Valid userId or email required for updateCredits');
  const safeVal = Math.trunc(Number(amount || 0));

  const nextCredits = await withRedis(async (redis) => {
    if (mode === 'add') {
      const res = await redis.incrby(creditsKey(userId), safeVal);
      if (Number(res) < 0) {
        await redis.set(creditsKey(userId), '0');
        return 0;
      }
      return Number(res);
    }
    const clamped = Math.max(0, safeVal);
    await redis.set(creditsKey(userId), String(clamped));
    return clamped;
  });

  if (email) {
    const existing = await getUser(email);
    if (existing) {
      await saveUser(
        {
          ...existing,
          analyses_left: nextCredits,
          updated_at: Date.now(),
        },
        { syncCredits: false }
      );
    }
  }
  return nextCredits;
}

export async function syncCreditsKeyIfUnset(userIdOrEmail: string, initialValue: number): Promise<void> {
  const { userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) return;
  const clamped = Math.max(0, Math.floor(Number(initialValue || 0)));
  await withRedis(async (redis) => {
    await redis.set(creditsKey(userId), String(clamped), { nx: true });
  });
}

export async function setCreditsKey(userIdOrEmail: string, exactValue: number): Promise<void> {
  const { userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) return;
  const clamped = Math.max(0, Math.floor(Number(exactValue || 0)));
  await withRedis(async (redis) => {
    await redis.set(creditsKey(userId), String(clamped));
  });
}

export async function decrementCredits(
  userIdOrEmail: string,
  amount = 1
): Promise<DecrementCreditsResult> {
  const { email, userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) {
    return { ok: false, error: 'insufficient', remaining: 0 };
  }
  const safeCost = Math.max(0, Math.floor(Number(amount ?? 1)));

  return withRedis(async (redis) => {
    let rawRes = (await redis.eval(
      DECREMENT_CREDITS_LUA,
      [creditsKey(userId)],
      [String(safeCost)]
    )) as [number | string, number | string];

    let code = Number(Array.isArray(rawRes) ? rawRes[0] : -1);
    let remaining = Math.max(0, Number(Array.isArray(rawRes) ? rawRes[1] : 0));

    if (code === -1 && email) {
      const user = await getUser(email);
      const initialCredits = user ? Math.max(0, Number(user.analyses_left ?? 0)) : 0;
      await redis.set(creditsKey(userId), String(initialCredits), { nx: true });
      rawRes = (await redis.eval(
        DECREMENT_CREDITS_LUA,
        [creditsKey(userId)],
        [String(safeCost)]
      )) as [number | string, number | string];
      code = Number(Array.isArray(rawRes) ? rawRes[0] : 0);
      remaining = Math.max(0, Number(Array.isArray(rawRes) ? rawRes[1] : 0));
    }

    if (code === 1) {
      return { ok: true, remaining };
    }
    return { ok: false, error: 'insufficient', remaining: Math.max(0, remaining) };
  });
}

// =========================================================================
// 5. ANALYSES PERSISTENCE (analysis:{userId}:{analysisId})
// =========================================================================

export async function getAnalyses(userIdOrEmail: string): Promise<StoredAnalysisRecord[]> {
  const { userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) return [];

  return withRedis(async (redis) => {
    const ids = await redis.lrange(analysesListKey(userId), 0, 499);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const keys = ids.map((id) => analysisKey(userId, String(id)));
    const raws = await redis.mget<string[]>(...keys);
    return (Array.isArray(raws) ? raws : [])
      .map((r) => safeParseJson<StoredAnalysisRecord>(r))
      .filter((x): x is StoredAnalysisRecord => Boolean(x));
  });
}

export async function saveAnalysis(
  userIdOrEmail: string,
  analysis: any
): Promise<StoredAnalysisRecord> {
  const { email, userId } = await resolveEmailByUserId(userIdOrEmail);
  if (!userId) {
    throw new Error('Valid userId or email required to save analysis');
  }
  const analysisId = String(
    analysis?.id || `ana_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
  ).trim();
  const record: StoredAnalysisRecord = {
    id: analysisId,
    userId,
    email: email || String(analysis?.email || ''),
    createdAt: String(analysis?.timestamp || new Date().toISOString()),
    payload: { ...analysis, id: analysisId, userId },
  };

  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(analysisKey(userId, analysisId), JSON.stringify(record));
    tx.lpush(analysesListKey(userId), analysisId);
    tx.ltrim(analysesListKey(userId), 0, 499);
    await tx.exec();
  });

  return record;
}

// =========================================================================
// 6. ATOMIC IDEMPOTENT PAYMENTS (payment:{orderId} via SET NX / Lua)
// =========================================================================

const SAVE_PAYMENT_NX_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 or redis.call('EXISTS', KEYS[2]) == 1 then
  return 0
end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SADD', KEYS[3], ARGV[2])
return 1
`;

export async function getPayment(rawOrderId: string): Promise<UsedOrderRecord | null> {
  const orderKey = normalizeOrderId(rawOrderId);
  if (!orderKey) return null;

  return withRedis(async (redis) => {
    const rawPrimary = await redis.get<string>(paymentKey(orderKey));
    const parsedPrimary = safeParseJson<UsedOrderRecord>(rawPrimary);
    if (parsedPrimary?.order_id) return parsedPrimary;

    const rawLegacy = await redis.get<string>(legacyPaymentKey(orderKey));
    const parsedLegacy = safeParseJson<UsedOrderRecord>(rawLegacy);
    if (parsedLegacy?.order_id) return parsedLegacy;

    const rawMap = await redis.get<string>(LEGACY_USED_ORDERS_MAP_KEY);
    const map = safeParseJson<Record<string, UsedOrderRecord>>(rawMap);
    if (map && typeof map === 'object' && map[orderKey]) {
      return map[orderKey];
    }

    return null;
  });
}

export async function savePayment(
  rawOrderId: string,
  data: Omit<UsedOrderRecord, 'order_id'> & { order_id?: string }
): Promise<SavePaymentResult> {
  const orderKey = normalizeOrderId(rawOrderId || data.order_id || '');
  if (!orderKey) {
    throw new Error('orderId is required for savePayment');
  }

  const usedAt = Number(data.used_at || Date.now());
  const loginEmail = normalizeEmail(data.login_email);
  const normalizedRecord: UsedOrderRecord = {
    ...data,
    order_id: orderKey,
    transactionId: String(data.transactionId || orderKey),
    userId: String(data.userId || (loginEmail ? getUserIdForEmail(loginEmail) : '')),
    login_email: loginEmail,
    payment_email: normalizeEmail(data.payment_email || loginEmail),
    currency: String(data.currency || 'USD').toUpperCase(),
    status: data.status || 'completed',
    timestamp: data.timestamp || new Date(usedAt).toISOString(),
    used_at: usedAt,
  };

  const inserted = await withRedis(async (redis) => {
    const res = await redis.eval(
      SAVE_PAYMENT_NX_LUA,
      [paymentKey(orderKey), legacyPaymentKey(orderKey), PAYMENTS_INDEX_KEY],
      [JSON.stringify(normalizedRecord), orderKey]
    );
    return Number(res) === 1;
  });

  if (!inserted) {
    const existing = await getPayment(orderKey);
    return {
      ok: false,
      error: 'duplicate',
      existing,
    };
  }

  return {
    ok: true,
    record: normalizedRecord,
  };
}

export async function updatePaymentStatus(
  rawOrderId: string,
  patch: {
    status: 'completed' | 'refunded' | 'chargeback' | 'canceled';
    refunded_at?: number;
    refund_reason?: string;
  }
): Promise<UsedOrderRecord | null> {
  const orderKey = normalizeOrderId(rawOrderId);
  if (!orderKey) return null;

  return withRedis(async (redis) => {
    const existing = await getPayment(orderKey);
    if (!existing) return null;
    const updated: UsedOrderRecord = {
      ...existing,
      status: patch.status,
      refunded_at: patch.refunded_at ?? (patch.status === 'completed' ? existing.refunded_at : Date.now()),
      refund_reason: patch.refund_reason ?? existing.refund_reason,
    };
    const serialized = JSON.stringify(updated);
    const tx = redis.multi();
    tx.set(paymentKey(orderKey), serialized);
    tx.set(legacyPaymentKey(orderKey), serialized);
    tx.sadd(PAYMENTS_INDEX_KEY, orderKey);
    await tx.exec();
    return updated;
  });
}

export async function getUserPaymentsFromDb(userIdOrEmail: string): Promise<UsedOrderRecord[]> {
  const { email, userId } = await resolveEmailByUserId(userIdOrEmail);
  const normEmail = normalizeEmail(email);
  const all = await getAllPaymentsFromDb();
  return all.filter(
    (p) =>
      (normEmail && normalizeEmail(p.login_email) === normEmail) ||
      (userId && p.userId === userId)
  );
}

export async function getUsedOrderFromDb(rawOrderId: string): Promise<UsedOrderRecord | null> {
  return getPayment(rawOrderId);
}

export async function markOrderUsedInDb(record: UsedOrderRecord): Promise<UsedOrderRecord> {
  const res = await savePayment(record.order_id, record);
  if (res.ok && res.record) return res.record;
  return res.existing || record;
}

export async function getAllPaymentsFromDb(): Promise<UsedOrderRecord[]> {
  return withRedis(async (redis) => {
    const byId: Record<string, UsedOrderRecord> = {};
    const ids = await redis.smembers(PAYMENTS_INDEX_KEY);
    if (Array.isArray(ids) && ids.length > 0) {
      const raws = await redis.mget<string[]>(...ids.map((id) => paymentKey(String(id))));
      for (const r of Array.isArray(raws) ? raws : []) {
        const parsed = safeParseJson<UsedOrderRecord>(r);
        if (parsed?.order_id) {
          byId[normalizeOrderId(parsed.order_id)] = {
            ...parsed,
            transactionId: parsed.transactionId || parsed.order_id,
            status: parsed.status || 'completed',
            timestamp: parsed.timestamp || (parsed.used_at ? new Date(parsed.used_at).toISOString() : undefined),
          };
        }
      }
    }
    const rawMap = await redis.get<string>(LEGACY_USED_ORDERS_MAP_KEY);
    const map = safeParseJson<Record<string, UsedOrderRecord>>(rawMap);
    if (map && typeof map === 'object') {
      for (const [k, rec] of Object.entries(map)) {
        const oid = normalizeOrderId(rec?.order_id || k);
        if (oid && !byId[oid]) {
          byId[oid] = {
            ...rec,
            transactionId: rec.transactionId || oid,
            status: rec.status || 'completed',
          };
        }
      }
    }
    return Object.values(byId).sort((a, b) => Number(b.used_at || 0) - Number(a.used_at || 0));
  });
}

export async function findUsersByOrderId(orderId: string): Promise<string[]> {
  const normOrder = normalizeOrderId(orderId);
  const affected: string[] = [];
  if (!normOrder) return affected;

  const used = await getPayment(normOrder);
  if (used?.login_email) {
    affected.push(normalizeEmail(used.login_email));
  }

  const users = await getAllServerUsersFromDb();
  for (const user of users) {
    if (user?.payments?.some((p) => normalizeOrderId(p.order_id) === normOrder)) {
      affected.push(normalizeEmail(user.email));
    }
  }
  return Array.from(new Set(affected.filter(Boolean)));
}

// =========================================================================
// 7. TRANSACTIONAL PLAN UPDATE (updatePlan via MULTI / EXEC + Audit Log)
// =========================================================================

export async function updatePlan(params: {
  emailOrUserId: string;
  newPlan: PlanKey;
  period?: BillingPeriod;
  reason?: string;
  adminEmail: string;
  licenseStart?: number | null;
  licenseEnd?: number | null;
  analysesTotal?: number;
  analysesUsed?: number;
  analysesLeft?: number;
  patch?: Partial<ServerUserRecord>;
  ip?: string;
  actionName?: string;
}): Promise<{ user: ServerUserRecord; auditEntry: AdminAuditLogEntry }> {
  const existing = await getOrCreateUserInDb(params.emailOrUserId);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const prevPlan = normalizePlanKey(existing.plan);
  const nextPlan = normalizePlanKey(params.newPlan);
  const resolvedPeriod: BillingPeriod =
    nextPlan === 'free' || nextPlan === 'institutional'
      ? 'monthly'
      : normalizeBillingPeriod(params.period ?? params.patch?.billing_period ?? 'monthly');
  const prevPlanDisplay = PLANS[prevPlan].displayName;
  const nextPlanDisplay = PLANS[nextPlan].displayName;
  const uid = existing.userId || getUserIdForEmail(existing.email);

  const nextExtra =
    typeof params.patch?.extra_credits === 'number'
      ? Math.max(0, params.patch.extra_credits)
      : Math.max(0, Number(existing.extra_credits || 0));
  const baseLimit =
    nextPlan === 'institutional'
      ? Math.max(
          0,
          Number(
            params.patch?.custom_analyses_limit ?? existing.custom_analyses_limit ?? 0
          )
        )
      : getBillingPlanTerms(nextPlan, resolvedPeriod).analyses;
  const nextAnalysesTotal =
    typeof params.analysesTotal === 'number'
      ? Math.max(0, params.analysesTotal)
      : baseLimit + nextExtra;
  const nextAnalysesUsed =
    typeof params.analysesUsed === 'number' ? Math.max(0, params.analysesUsed) : 0;
  const nextAnalysesLeft =
    typeof params.analysesLeft === 'number'
      ? Math.max(0, params.analysesLeft)
      : Math.max(0, nextAnalysesTotal - nextAnalysesUsed);

  const defaultEndMs =
    nextPlan === 'free'
      ? null
      : now + (resolvedPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS);

  const timelineEntry: ForensicTimelineEntry = {
    id: `tl_${now}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: iso,
    type: 'admin_plan_change',
    message: `Plan changed from ${prevPlanDisplay} to ${nextPlanDisplay} (${resolvedPeriod})${params.reason ? ` - Reason: ${params.reason}` : ''} - By: ${params.adminEmail} - At: ${iso}`,
    actor: params.adminEmail,
  };

  const nextUser = hydrateUserRecord(
    {
      ...existing,
      ...(params.patch || {}),
      userId: uid,
      email: existing.email,
      plan: nextPlan,
      previous_plan:
        params.patch?.previous_plan !== undefined
          ? params.patch.previous_plan
          : nextPlan === 'institutional' && prevPlan !== 'institutional'
          ? prevPlan
          : existing.previous_plan ?? null,
      billing_period: resolvedPeriod,
      expired_from_plan: params.patch?.expired_from_plan ?? null,
      license_start: params.licenseStart !== undefined ? params.licenseStart : now,
      license_end: params.licenseEnd !== undefined ? params.licenseEnd : defaultEndMs,
      analyses_total: nextAnalysesTotal,
      analyses_used: nextAnalysesUsed,
      analyses_left: nextAnalysesLeft,
      extra_credits: nextExtra,
      updated_at: now,
      timeline: [timelineEntry, ...(existing.timeline || [])].slice(0, 200),
    },
    existing.email
  );

  const auditEntry: AdminAuditLogEntry = {
    id: `aud_${now}_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: iso,
    adminEmail: normalizeEmail(params.adminEmail) || 'unknown',
    targetEmail: existing.email,
    action: params.actionName || 'updatePlan',
    details: JSON.stringify({
      previousPlan: prevPlan,
      newPlan: nextPlan,
      period: resolvedPeriod,
      previousPlanDisplay: prevPlanDisplay,
      newPlanDisplay: nextPlanDisplay,
      reason: params.reason || 'Admin plan update',
      analyses_total: nextAnalysesTotal,
      analyses_left: nextAnalysesLeft,
      expiryDate: nextUser.expiry_date || null,
    }),
    ip: String(params.ip || '127.0.0.1').trim(),
  };

  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(userKey(existing.email), JSON.stringify(nextUser));
    tx.set(userIdLookupKey(uid), existing.email);
    tx.sadd(USERS_INDEX_KEY, existing.email);
    tx.set(creditsKey(uid), String(Math.max(0, Number(nextUser.analyses_left ?? 0))));
    tx.set(auditEntryKey(auditEntry.timestamp, auditEntry.id), JSON.stringify(auditEntry));
    tx.lpush(AUDIT_LOG_LIST_KEY, JSON.stringify(auditEntry));
    await tx.exec();
  });

  return { user: nextUser, auditEntry };
}

// =========================================================================
// 8. PERSISTENT SESSIONS (session:{sessionId}, EX TTL)
// =========================================================================

export async function saveSession(session: ServerSessionRecord): Promise<ServerSessionRecord> {
  const cleanId = String(session?.sessionId || '').trim();
  const email = normalizeEmail(session?.email || '');
  const uid = session.userId || getUserIdForEmail(email);
  const normalized: ServerSessionRecord = {
    ...session,
    sessionId: cleanId,
    email,
    userId: uid,
  };
  const ttlSec = Math.max(60, Math.ceil((normalized.expiresAt - Date.now()) / 1000));

  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(sessionKey(cleanId), JSON.stringify(normalized), { ex: ttlSec });
    if (uid) {
      tx.sadd(userSessionsSetKey(uid), cleanId);
      tx.expire(userSessionsSetKey(uid), Math.max(ttlSec, 7 * 24 * 60 * 60));
    }
    await tx.exec();
  });

  return normalized;
}

export async function saveSessionToDb(session: ServerSessionRecord): Promise<ServerSessionRecord> {
  return saveSession(session);
}

export async function getSession(sessionId: string): Promise<ServerSessionRecord | null> {
  if (!sessionId || typeof sessionId !== 'string') return null;
  const cleanId = sessionId.trim();
  if (!cleanId) return null;

  return withRedis(async (redis) => {
    let raw = await redis.get<string>(sessionKey(cleanId));
    if (!raw) {
      raw = await redis.get<string>(legacySessionKey(cleanId));
    }
    const parsed = safeParseJson<ServerSessionRecord>(raw);
    if (!parsed || parsed.sessionId !== cleanId) return null;
    if (parsed.expiresAt <= Date.now()) {
      await deleteSession(cleanId);
      return null;
    }
    return parsed;
  });
}

export async function getSessionFromDb(sessionId: string): Promise<ServerSessionRecord | null> {
  return getSession(sessionId);
}

export async function deleteSession(sessionId: string): Promise<void> {
  if (!sessionId || typeof sessionId !== 'string') return;
  const cleanId = sessionId.trim();
  if (!cleanId) return;

  await withRedis(async (redis) => {
    const raw = await redis.get<string>(sessionKey(cleanId));
    const parsed = safeParseJson<ServerSessionRecord>(raw);
    const uid = parsed?.userId || (parsed?.email ? getUserIdForEmail(parsed.email) : '');
    const tx = redis.multi();
    tx.del(sessionKey(cleanId));
    tx.del(legacySessionKey(cleanId));
    if (uid) {
      tx.srem(userSessionsSetKey(uid), cleanId);
    }
    await tx.exec();
  });
}

export async function deleteSessionFromDb(sessionId: string): Promise<void> {
  return deleteSession(sessionId);
}

// =========================================================================
// 9. APPEND-ONLY ADMIN AUDIT LOG (audit:{timestamp}:{id})
// =========================================================================

export async function logAdminAction(params: {
  adminEmail: string;
  targetEmail: string;
  action: string;
  details: string | Record<string, any>;
  ip: string;
  timestamp?: string;
}): Promise<AdminAuditLogEntry> {
  const entry: AdminAuditLogEntry = {
    id: `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: params.timestamp || new Date().toISOString(),
    adminEmail: normalizeEmail(params.adminEmail) || 'unknown',
    targetEmail: normalizeEmail(params.targetEmail) || 'system',
    action: String(params.action || 'unknown').trim(),
    details:
      typeof params.details === 'string' ? params.details : JSON.stringify(params.details ?? {}),
    ip: String(params.ip || '127.0.0.1').trim(),
  };

  await withRedis(async (redis) => {
    const serialized = JSON.stringify(entry);
    const tx = redis.multi();
    tx.set(auditEntryKey(entry.timestamp, entry.id), serialized);
    tx.lpush(AUDIT_LOG_LIST_KEY, serialized);
    await tx.exec();
  });

  return entry;
}

export async function getAuditLog(params?: {
  page?: number;
  limit?: number;
}): Promise<{
  logs: AdminAuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const page = Math.max(1, Math.floor(Number(params?.page || 1) || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(params?.limit || 50) || 50)));
  const start = (page - 1) * limit;
  const stop = start + limit - 1;

  return withRedis(async (redis) => {
    const total = Math.max(0, Number(await redis.llen(AUDIT_LOG_LIST_KEY)));
    if (total === 0) {
      return { logs: [], total: 0, page, limit, totalPages: 1 };
    }
    const rawItems = await redis.lrange(AUDIT_LOG_LIST_KEY, start, stop);
    const logs: AdminAuditLogEntry[] = (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<AdminAuditLogEntry>(item))
      .filter((x): x is AdminAuditLogEntry => Boolean(x))
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    return {
      logs,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  });
}

export async function getAuditLogsFromDb(params?: {
  page?: number;
  limit?: number;
}) {
  return getAuditLog(params);
}

export type AdminPaymentStatusLabel = 'PAID' | 'REFUNDED' | 'CHARGEBACK' | 'CANCELED';

export function normalizePaymentStatusLabel(rawStatus?: string | null): AdminPaymentStatusLabel {
  const s = String(rawStatus || 'completed').trim().toLowerCase();
  if (s === 'refunded') return 'REFUNDED';
  if (s === 'chargeback') return 'CHARGEBACK';
  if (s === 'canceled' || s === 'cancelled') return 'CANCELED';
  return 'PAID';
}

export function scrubAdminSensitiveText(input: unknown): string {
  return String(input ?? '')
    .replace(/aqari_live_[a-zA-Z0-9_-]+/g, '[REDACTED]')
    .replace(/\b(sk-[a-zA-Z0-9_-]{8,}|AIza[0-9A-Za-z_-]{16,})\b/g, '[REDACTED]')
    .replace(/(bearer|token|secret|api_key|apikey|password|authorization)\s*[:=]\s*[^\s,;"}]+/gi, '$1=[REDACTED]');
}

export type AdminUserFilter = 'all' | 'paid' | 'free' | 'expired' | 'active';

export interface AdminUserSummary {
  email: string;
  client_id: string;
  name: string;
  plan: string;
  planKey: PlanKey;
  period: BillingPeriod | null;
  planExpiresAt: string | null;
  expiryDate: string | null;
  analysesCount: number;
  totalAnalyses: number;
  analysesLeft: number;
  extraCredits: number;
  status: 'active' | 'expired' | 'exhausted' | 'locked';
  isExpired: boolean;
  cancelStatus: string;
  lastActive: string | null;
  createdAt: string | null;
  totalPaidUSD: number;
  birthYear: number | null;
  age: number | null;
  ageConfirmed: boolean;
  ageConfirmedAt: string | null;
  underage_blocked: boolean;
}

function projectAdminUserSummary(u: ServerUserRecord, now = Date.now()): AdminUserSummary {
  const pk = normalizePlanKey(u.plan);
  const isFree = pk === 'free';
  const expiredFromPlan = isFree && u.expired_from_plan && u.expired_from_plan !== 'free'
    ? normalizePlanKey(u.expired_from_plan)
    : null;
  const contractEndParsed = u.contract_end_date ? Date.parse(String(u.contract_end_date)) : NaN;
  const effectiveEnd = isFree && !expiredFromPlan
    ? null
    : pk === 'institutional' && Number.isFinite(contractEndParsed)
    ? contractEndParsed
    : u.license_end;
  const isExpired = Boolean(
    u.admin_locked ||
      u.locked ||
      ((!isFree || Boolean(expiredFromPlan)) && effectiveEnd && now >= effectiveEnd)
  );
  const derivedStatus: AdminUserSummary['status'] = u.admin_locked || u.locked
    ? 'locked'
    : isExpired
    ? 'expired'
    : Number(u.analyses_left || 0) <= 0 && Number(u.extra_credits || 0) <= 0
    ? 'exhausted'
    : 'active';

  let resolvedPeriod: BillingPeriod | null = null;
  if (!isFree) {
    if (u.billing_period) {
      resolvedPeriod = normalizeBillingPeriod(u.billing_period);
    } else if (
      typeof u.license_start === 'number' &&
      typeof u.license_end === 'number' &&
      u.license_end - u.license_start >= 180 * 24 * 60 * 60 * 1000
    ) {
      resolvedPeriod = 'yearly';
    } else {
      resolvedPeriod = 'monthly';
    }
  }

  const expiryIso =
    isFree || !effectiveEnd || !Number.isFinite(effectiveEnd)
      ? null
      : new Date(effectiveEnd).toISOString();

  const rawCreated = u.created_at ?? u.license_start ?? u.updated_at ?? null;
  const createdIso =
    typeof rawCreated === 'number' && Number.isFinite(rawCreated)
      ? new Date(rawCreated).toISOString()
      : typeof rawCreated === 'string' && rawCreated.trim()
      ? rawCreated
      : null;
  const lastActiveMs = u.last_login_at ?? u.updated_at ?? null;

  return {
    email: normalizeEmail(u.email),
    client_id:
      u.client_id && isClientIdFormat(u.client_id)
        ? u.client_id.toUpperCase()
        : getClientIdForEmail(u.email),
    name: String(u.name || normalizeEmail(u.email).split('@')[0]),
    plan: PLANS[pk].displayName,
    planKey: pk,
    period: resolvedPeriod,
    planExpiresAt: expiryIso,
    expiryDate: expiryIso,
    analysesCount: Math.max(0, Number(u.analyses_used || 0)),
    totalAnalyses: Math.max(0, Number(u.analyses_total || 0)),
    analysesLeft: Math.max(0, Number(u.analyses_left || 0)),
    extraCredits: Math.max(0, Number(u.extra_credits || 0)),
    status: u.status || derivedStatus,
    isExpired,
    cancelStatus: String(u.cancel_status || 'none'),
    lastActive:
      typeof lastActiveMs === 'number' && Number.isFinite(lastActiveMs)
        ? new Date(lastActiveMs).toISOString()
        : null,
    createdAt: createdIso,
    totalPaidUSD: Number(u.total_paid_usd || 0),
    birthYear: typeof u.birthYear === 'number' ? u.birthYear : null,
    age: typeof u.birthYear === 'number' ? Math.max(0, new Date().getUTCFullYear() - u.birthYear) : null,
    ageConfirmed: Boolean(typeof u.birthYear === 'number' && u.ageConfirmedAt && !u.underage_blocked),
    ageConfirmedAt: u.ageConfirmedAt || null,
    underage_blocked: Boolean(u.underage_blocked),
  };
}

export async function searchAdminUsers(params?: {
  query?: string;
  filter?: string;
  page?: number;
  limit?: number;
}): Promise<{
  users: AdminUserSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const rawQuery = String(params?.query || '').trim().toLowerCase();
  const rawFilter = String(params?.filter || 'all').trim().toLowerCase();
  const filter: AdminUserFilter =
    rawFilter === 'paid' ||
    rawFilter === 'free' ||
    rawFilter === 'expired' ||
    rawFilter === 'active'
      ? rawFilter
      : 'all';
  const page = Math.max(1, Math.floor(Number(params?.page || 1) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(params?.limit || 20) || 20)));

  const allUsers = await getAllServerUsersFromDb();
  const now = Date.now();
  const projected = allUsers.map((u) => projectAdminUserSummary(u, now));

  const filtered = projected.filter((u) => {
    if (rawQuery) {
      const matchEmail = u.email.toLowerCase().includes(rawQuery);
      const matchName = u.name.toLowerCase().includes(rawQuery);
      const matchClientId = String(u.client_id || '').toLowerCase().includes(rawQuery);
      if (!matchEmail && !matchName && !matchClientId) return false;
    }
    if (filter === 'paid') return u.planKey !== 'free';
    if (filter === 'free') return u.planKey === 'free';
    if (filter === 'expired') return u.isExpired;
    if (filter === 'active') return !u.isExpired && u.status === 'active';
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const users = filtered.slice(start, start + limit);

  return {
    users,
    total,
    page: safePage,
    limit,
    totalPages,
  };
}

export async function getAdminUserDetail(rawEmail: string): Promise<{
  user: AdminUserSummary;
  analyses: Array<{ analysisId: string; city: string; price: number; createdAt: string }>;
  payments: Array<{
    orderId: string;
    plan: string;
    amount: number;
    status: AdminPaymentStatusLabel;
    createdAt: string;
  }>;
} | null> {
  const email = normalizeEmail(rawEmail);
  if (!email || !email.includes('@')) return null;

  const user = await getUser(email);
  if (!user) return null;

  const summary = projectAdminUserSummary(user);
  const uid = user.userId || getUserIdForEmail(email);

  const [storedAnalyses, dbPayments] = await Promise.all([
    getAnalyses(uid),
    getUserPaymentsFromDb(email),
  ]);

  // Combine stored analyses + analyses_log, deduplicate by analysisId, newest first, cap at 10
  const analysisMap = new Map<
    string,
    { analysisId: string; city: string; price: number; createdAt: string; sortTs: number }
  >();

  for (const item of storedAnalyses) {
    const id = String(item?.id || '').trim();
    if (!id) continue;
    const p = item?.payload || {};
    const createdAt = String(item?.createdAt || p?.timestamp || new Date().toISOString());
    analysisMap.set(id, {
      analysisId: id,
      city: scrubAdminSensitiveText(p?.city || p?.propertyTitle || 'Unknown'),
      price: Number(p?.inputs?.priceUSD ?? p?.priceUSD ?? p?.price ?? 0) || 0,
      createdAt,
      sortTs: Date.parse(createdAt) || 0,
    });
  }

  for (const logItem of Array.isArray(user.analyses_log) ? user.analyses_log : []) {
    const id = String(logItem?.id || '').trim();
    if (!id || analysisMap.has(id)) continue;
    const createdAt = String(logItem?.timestamp || new Date().toISOString());
    analysisMap.set(id, {
      analysisId: id,
      city: scrubAdminSensitiveText(logItem?.city || logItem?.property || 'Unknown'),
      price: Number(logItem?.priceUSD || 0) || 0,
      createdAt,
      sortTs: Date.parse(createdAt) || 0,
    });
  }

  const analyses = Array.from(analysisMap.values())
    .sort((a, b) => b.sortTs - a.sortTs)
    .slice(0, 10)
    .map(({ sortTs: _ts, ...rest }) => rest);

  // Combine global payment records + user.payments, deduped by orderId, newest first, cap at 5
  const paymentMap = new Map<
    string,
    {
      orderId: string;
      plan: string;
      amount: number;
      status: AdminPaymentStatusLabel;
      createdAt: string;
      sortTs: number;
    }
  >();

  for (const p of dbPayments) {
    const oid = normalizeOrderId(p?.order_id || p?.transactionId || '');
    if (!oid) continue;
    const createdAt = String(
      p?.timestamp || (p?.used_at ? new Date(p.used_at).toISOString() : new Date().toISOString())
    );
    paymentMap.set(oid, {
      orderId: oid,
      plan: String(p?.plan_display || PLANS[normalizePlanKey(p?.plan)].displayName),
      amount: Number(p?.amount || 0),
      status: normalizePaymentStatusLabel(p?.status),
      createdAt,
      sortTs: Number(p?.used_at || Date.parse(createdAt) || 0),
    });
  }

  for (const up of Array.isArray(user.payments) ? user.payments : []) {
    const oid = normalizeOrderId(up?.order_id || up?.id || '');
    if (!oid) continue;
    const createdAt = String(up?.timestamp || new Date().toISOString());
    const existing = paymentMap.get(oid);
    if (!existing) {
      paymentMap.set(oid, {
        orderId: oid,
        plan: String(up?.plan || 'PRO').toUpperCase(),
        amount: Number(up?.amount || 0),
        status: normalizePaymentStatusLabel(up?.status),
        createdAt,
        sortTs: Date.parse(createdAt) || 0,
      });
    } else if (up?.status && normalizePaymentStatusLabel(up.status) !== 'PAID') {
      existing.status = normalizePaymentStatusLabel(up.status);
    }
  }

  const payments = Array.from(paymentMap.values())
    .sort((a, b) => b.sortTs - a.sortTs)
    .slice(0, 5)
    .map(({ sortTs: _ts, ...rest }) => rest);

  return {
    user: summary,
    analyses,
    payments,
  };
}

export async function getAdminAuditLogEntries(params?: {
  page?: number;
  limit?: number;
}): Promise<{
  logs: Array<{
    id: string;
    timestamp: string;
    adminEmail: string;
    action: string;
    targetEmail: string;
    reason: string;
  }>;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const page = Math.max(1, Math.floor(Number(params?.page || 1) || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(params?.limit || 100) || 100)));
  const rawResult = await getAuditLog({ page, limit });

  const logs = rawResult.logs.map((entry) => {
    let reason = '';
    const parsedDetails = safeParseJson<Record<string, any>>(entry.details);
    if (parsedDetails && typeof parsedDetails === 'object') {
      reason = String(
        parsedDetails.reason ||
          parsedDetails.refund_reason ||
          parsedDetails.status ||
          parsedDetails.error ||
          ''
      ).trim();
      if (!reason && parsedDetails.newPlanDisplay) {
        reason = `Plan set to ${parsedDetails.newPlanDisplay}`;
      } else if (!reason && parsedDetails.plan) {
        reason = `Plan: ${String(parsedDetails.plan).toUpperCase()}`;
      }
    } else if (typeof entry.details === 'string') {
      reason = entry.details.trim();
    }

    return {
      id: entry.id,
      timestamp: entry.timestamp,
      adminEmail: normalizeEmail(entry.adminEmail) || 'system',
      action: String(entry.action || ''),
      targetEmail: normalizeEmail(entry.targetEmail) || 'system',
      reason: scrubAdminSensitiveText(reason || entry.action),
    };
  });

  return {
    logs,
    total: Math.min(rawResult.total, 100),
    page: rawResult.page,
    limit: rawResult.limit,
    totalPages: Math.max(1, Math.ceil(Math.min(rawResult.total, 100) / limit)),
  };
}

export async function logErrorAudit(params: {
  timestamp?: string;
  action: string;
  userId?: string | null;
  error: string;
  ip?: string;
}): Promise<void> {
  const timestamp = params.timestamp || new Date().toISOString();
  const safeError = String(params.error || 'Unhandled server error')
    .replace(/(bearer|token|secret|key|password|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 240);
  try {
    await logAdminAction({
      adminEmail: 'system-error',
      targetEmail: params.userId ? String(params.userId) : 'anonymous',
      action: `error:${String(params.action || 'unknown').slice(0, 60)}`,
      details: {
        timestamp,
        action: String(params.action || 'unknown').slice(0, 60),
        userId: params.userId || null,
        error: safeError,
      },
      ip: String(params.ip || '127.0.0.1').trim(),
      timestamp,
    });
  } catch {
    // Best-effort audit logging only; never mask the original error response
  }
}

// =========================================================================
// 10. ACCOUNT DELETION (GDPR / Privacy - Retains Permanent Hashed Entitlement)
// =========================================================================

export interface DeletedEntitlementRecord {
  emailHash: string;
  plan: PlanKey;
  billing_period: BillingPeriod;
  license_start: number | null;
  license_end: number | null;
  expiry_date: string | null;
  contract_end_date: string | null;
  analyses_used: number;
  free_analyses_used: number;
  analyses_left: number;
  analyses_total: number;
  extra_credits: number;
  successful_analyses: number;
  custom_analyses_limit: number | null;
  custom_image_pdf_limit: number | null;
  custom_listings_limit: number | null;
  custom_portfolio_limit: number | null;
  custom_seats: number | null;
  custom_storage_gb: number | null;
  sla_level: string | null;
  white_label_enabled: boolean;
  custom_api_enabled: boolean;
  custom_package_id: string | null;
  custom_features: string[] | null;
  image_pdf_used: number;
  ai_listings_used: number;
  pdfs_used: number;
  max_saved: number;
  cancel_status: string;
  expired_from_plan: PlanKey | null;
  homepage_sim_used: boolean;
  homepage_sim_used_at: string | null;
  birthYear: number | null;
  ageConfirmedAt: string | null;
  age_confirmed_18_plus: boolean;
  terms_accepted_at: string | null;
  underage_blocked: boolean;
  deleted_at: string;
}

const DELETED_ENTITLEMENT_KEY = (hash: string) => `darzoniq:deleted_entitlement:${hash}`;

export function hashEmailForRetention(rawEmail: string): string {
  const email = normalizeEmail(rawEmail);
  const pepper =
    String(
      process.env.RETENTION_HASH_SECRET ||
        process.env.SESSION_SECRET ||
        process.env.AUTH_SECRET ||
        'darzoniq-entitlement-retention-v1'
    ).trim() || 'darzoniq-entitlement-retention-v1';
  return crypto.createHmac('sha256', pepper).update(email).digest('hex');
}

export async function getRetainedEntitlementFromDb(
  rawEmail: string
): Promise<DeletedEntitlementRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  const emailHash = hashEmailForRetention(email);
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(DELETED_ENTITLEMENT_KEY(emailHash));
    const parsed = safeParseJson<DeletedEntitlementRecord>(raw);
    return parsed && parsed.emailHash === emailHash ? parsed : null;
  });
}

export async function deleteServerUserFromDb(rawEmail: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!email) return false;
  const userId = getUserIdForEmail(email);
  const emailHash = hashEmailForRetention(email);

  return withRedis(async (redis) => {
    const [existing, simRec, ageRec] = await Promise.all([
      getUser(email),
      getHomepageSimRunFromDb({ email, userId }).catch(() => null),
      getAgeConfirmationFromDb({ email, userId }).catch(() => null),
    ]);
    const sessionIds = await redis.smembers(userSessionsSetKey(userId));
    const analysisIds = await redis.lrange(analysesListKey(userId), 0, -1);
    const reportIds = await redis.smembers(`aqari:reports:index:${email}`);
    const apiKeys = await redis.smembers(`aqari:apikeys:index:${email}`);

    // Retain non-resettable hashed entitlement record permanently (zero TTL) BEFORE purging PII & analyses
    if (existing || simRec || ageRec) {
      const priorRetained = await getRetainedEntitlementFromDb(email).catch(() => null);
      const freeUsed = existing
        ? Math.min(
            PLANS.free.analysesLimit,
            Math.max(
              0,
              Number(
                existing.free_analyses_used ??
                  (normalizePlanKey(existing.plan) === 'free' && Number(existing.extra_credits || 0) === 0
                    ? existing.analyses_used
                    : 0)
              )
            )
          )
        : priorRetained?.free_analyses_used ?? 0;

      const retainedPayload: DeletedEntitlementRecord = {
        emailHash,
        plan: existing ? normalizePlanKey(existing.plan) : priorRetained?.plan ?? 'free',
        billing_period: existing?.billing_period || priorRetained?.billing_period || 'monthly',
        license_start: existing?.license_start ?? priorRetained?.license_start ?? null,
        license_end: existing?.license_end ?? priorRetained?.license_end ?? null,
        expiry_date: existing?.expiry_date ?? priorRetained?.expiry_date ?? null,
        contract_end_date: existing?.contract_end_date ?? priorRetained?.contract_end_date ?? null,
        analyses_used: existing?.analyses_used ?? priorRetained?.analyses_used ?? 0,
        free_analyses_used: freeUsed,
        analyses_left: Math.max(0, Number(existing?.analyses_left ?? priorRetained?.analyses_left ?? PLANS.free.analysesLimit)),
        analyses_total: Math.max(0, Number(existing?.analyses_total ?? priorRetained?.analyses_total ?? PLANS.free.analysesLimit)),
        extra_credits: Math.max(0, Number(existing?.extra_credits ?? priorRetained?.extra_credits ?? 0)),
        successful_analyses: Math.max(0, Number(existing?.successful_analyses ?? priorRetained?.successful_analyses ?? 0)),
        custom_analyses_limit: existing?.custom_analyses_limit ?? priorRetained?.custom_analyses_limit ?? null,
        custom_image_pdf_limit: existing?.custom_image_pdf_limit ?? priorRetained?.custom_image_pdf_limit ?? null,
        custom_listings_limit: existing?.custom_listings_limit ?? priorRetained?.custom_listings_limit ?? null,
        custom_portfolio_limit: existing?.custom_portfolio_limit ?? priorRetained?.custom_portfolio_limit ?? null,
        custom_seats: existing?.custom_seats ?? priorRetained?.custom_seats ?? null,
        custom_storage_gb: existing?.custom_storage_gb ?? priorRetained?.custom_storage_gb ?? null,
        sla_level: existing?.sla_level ?? priorRetained?.sla_level ?? null,
        white_label_enabled: Boolean(existing?.white_label_enabled ?? priorRetained?.white_label_enabled),
        custom_api_enabled: Boolean(existing?.custom_api_enabled ?? priorRetained?.custom_api_enabled),
        custom_package_id: existing?.custom_package_id ?? priorRetained?.custom_package_id ?? null,
        custom_features: existing?.custom_features ?? priorRetained?.custom_features ?? null,
        image_pdf_used: Math.max(0, Number(existing?.image_pdf_used ?? priorRetained?.image_pdf_used ?? 0)),
        ai_listings_used: Math.max(0, Number(existing?.ai_listings_used ?? priorRetained?.ai_listings_used ?? 0)),
        pdfs_used: Math.max(0, Number(existing?.pdfs_used ?? priorRetained?.pdfs_used ?? 0)),
        max_saved: Math.max(0, Number(existing?.max_saved ?? priorRetained?.max_saved ?? PLANS.free.savedLimit)),
        cancel_status: String(existing?.cancel_status ?? priorRetained?.cancel_status ?? 'none'),
        expired_from_plan: existing?.expired_from_plan ?? priorRetained?.expired_from_plan ?? null,
        homepage_sim_used: Boolean(simRec || priorRetained?.homepage_sim_used),
        homepage_sim_used_at: simRec?.usedAt || priorRetained?.homepage_sim_used_at || null,
        birthYear: existing?.birthYear ?? ageRec?.birthYear ?? priorRetained?.birthYear ?? null,
        ageConfirmedAt: existing?.ageConfirmedAt ?? ageRec?.ageConfirmedAt ?? priorRetained?.ageConfirmedAt ?? null,
        age_confirmed_18_plus: Boolean(existing?.age_confirmed_18_plus ?? (ageRec ? !ageRec.underageBlocked : priorRetained?.age_confirmed_18_plus)),
        terms_accepted_at: existing?.terms_accepted_at ?? priorRetained?.terms_accepted_at ?? null,
        underage_blocked: Boolean(existing?.underage_blocked ?? ageRec?.underageBlocked ?? priorRetained?.underage_blocked),
        deleted_at: new Date().toISOString(),
      };
      // Zero TTL (permanent retention by one-way email HMAC hash)
      await redis.set(DELETED_ENTITLEMENT_KEY(emailHash), JSON.stringify(retainedPayload));
    }

    const tx = redis.multi();
    tx.del(userKey(email));
    tx.del(legacyUserKey(email));
    tx.del(userIdLookupKey(userId));
    tx.del(creditsKey(userId));
    tx.del(analysesListKey(userId));
    tx.del(userSessionsSetKey(userId));
    tx.del(`aqari:analyst_thread:${email}`);
    tx.del(`aqari:user_orgs:${email}`);
    tx.del(`aqari:reports:index:${email}`);
    tx.del(`aqari:apikeys:index:${email}`);
    tx.del(`aqari:pending_checkout:email:${email}`);
    tx.del(`aqari:push_subs:v1:${email}`);
    tx.del(`aqari:notifications:v1:${email}`);
    tx.del(`aqari:notifications_unread:v1:${email}`);
    tx.del(`aqari:feature_usage:${email}`);
    tx.del(`aqari:age:email:${email}`);
    tx.del(`aqari:age:uid:${userId}`);
    tx.del(homepageSimEmailKey(email));
    tx.del(homepageSimUidKey(userId));
    tx.srem(USERS_INDEX_KEY, email);
    tx.srem(ANALYST_THREADS_INDEX_KEY, email);

    for (const sid of Array.isArray(sessionIds) ? sessionIds : []) {
      const cleanSid = String(sid || '').trim();
      if (cleanSid) {
        tx.del(sessionKey(cleanSid));
        tx.del(legacySessionKey(cleanSid));
      }
    }
    for (const aid of Array.isArray(analysisIds) ? analysisIds : []) {
      const cleanAid = String(aid || '').trim();
      if (cleanAid) tx.del(analysisKey(userId, cleanAid));
    }
    for (const rid of Array.isArray(reportIds) ? reportIds : []) {
      const cleanRid = String(rid || '').trim();
      if (cleanRid) tx.del(`aqari:report:${cleanRid}`);
    }
    for (const tok of Array.isArray(apiKeys) ? apiKeys : []) {
      const cleanTok = String(tok || '').trim();
      if (cleanTok) tx.del(`aqari:apikey:${cleanTok}`);
    }
    if (existing?.api_key_token) {
      tx.del(`aqari:apikey:${existing.api_key_token}`);
    }
    await tx.exec();

    // Update legacy users index array if present
    const legacyIdxRaw = await redis.get<string>(LEGACY_USERS_INDEX_KEY);
    const legacyIdx = safeParseJson<string[]>(legacyIdxRaw);
    if (Array.isArray(legacyIdx)) {
      const nextIdx = legacyIdx.filter((em) => normalizeEmail(em) !== email);
      await redis.set(LEGACY_USERS_INDEX_KEY, JSON.stringify(nextIdx));
    }

    // Remove user's whiteglove requests if present
    const wgRaw = await redis.get<string>(WHITEGLOVE_REQUESTS_KEY);
    const wgList = safeParseJson<WhiteGloveRequestRecord[]>(wgRaw);
    if (Array.isArray(wgList)) {
      const filtered = wgList.filter((w) => normalizeEmail(w?.email || '') !== email);
      if (filtered.length !== wgList.length) {
        await redis.set(WHITEGLOVE_REQUESTS_KEY, JSON.stringify(filtered));
      }
    }

    return Boolean(existing);
  });
}

export async function markMarketingUnsubscribedInDb(rawEmail: string): Promise<string> {
  const email = normalizeEmail(rawEmail);
  const iso = new Date().toISOString();
  if (!email) return iso;
  await withRedis(async (redis) => {
    await redis.set(`aqari:mkt_unsub:v1:${email}`, iso);
    const existing = await getUser(email);
    if (existing) {
      await updateServerUserInDb(email, {
        marketing_unsubscribed: true,
        marketing_unsubscribed_at: iso,
      });
    }
  });
  return iso;
}

export async function isMarketingUnsubscribedInDb(rawEmail: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!email) return false;
  try {
    return await withRedis(async (redis) => {
      const flag = await redis.get<string>(`aqari:mkt_unsub:v1:${email}`);
      if (flag) return true;
      const existing = await getUser(email);
      return Boolean(existing?.marketing_unsubscribed);
    });
  } catch {
    return false;
  }
}

// =========================================================================
// 11. SHARED PRICING, LOGS, WORKSPACES, REPORTS, API KEYS, RATE LIMIT
// =========================================================================

export async function getPricingConfigFromDb(): Promise<StoredPricingConfig> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(PRICING_CONFIG_KEY);
    const parsed = safeParseJson(raw);
    return hydratePricingConfig(parsed);
  });
}

export async function savePricingConfigToDb(
  cfg: StoredPricingConfig,
  log?: PricingChangeLogEntry
): Promise<StoredPricingConfig> {
  const hydrated = hydratePricingConfig(cfg);
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(PRICING_CONFIG_KEY, JSON.stringify(hydrated));
    if (log) {
      tx.lpush(PRICING_LOGS_KEY, JSON.stringify(log));
      tx.ltrim(PRICING_LOGS_KEY, 0, 199);
    }
    await tx.exec();
  });
  return hydrated;
}

export async function getPricingLogsFromDb(limit = 50): Promise<PricingChangeLogEntry[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(PRICING_LOGS_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<PricingChangeLogEntry>(item))
      .filter((x): x is PricingChangeLogEntry => Boolean(x));
  });
}

export async function appendWebhookLogToDb(
  entry: Omit<WebhookLogEntry, 'id' | 'timestamp'>
): Promise<WebhookLogEntry> {
  const log: WebhookLogEntry = {
    id: `wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
    event: entry.event || entry.event_name,
    event_name: entry.event_name || entry.event || 'unknown',
    raw_error: entry.raw_error ?? entry.error,
    error: entry.error ?? entry.raw_error,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(WEBHOOK_LOGS_KEY, JSON.stringify(log));
    tx.ltrim(WEBHOOK_LOGS_KEY, 0, 199);
    await tx.exec();
  });
  return log;
}

export async function updateWebhookLogInDb(
  id: string,
  patch: Partial<WebhookLogEntry>
): Promise<WebhookLogEntry | null> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(WEBHOOK_LOGS_KEY, 0, 49);
    if (!Array.isArray(rawItems)) return null;
    for (let i = 0; i < rawItems.length; i++) {
      const parsed = safeParseJson<WebhookLogEntry>(rawItems[i]);
      if (parsed?.id === id) {
        const merged: WebhookLogEntry = { ...parsed, ...patch };
        if (patch.raw_error === undefined && 'raw_error' in patch) {
          delete merged.raw_error;
          delete merged.error;
        }
        await redis.lset(WEBHOOK_LOGS_KEY, i, JSON.stringify(merged));
        return merged;
      }
    }
    return null;
  });
}

export async function getWebhookLogsFromDb(limit = 50): Promise<WebhookLogEntry[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(WEBHOOK_LOGS_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<WebhookLogEntry>(item))
      .filter((x): x is WebhookLogEntry => Boolean(x));
  });
}

export async function recordFailedWebhookToDb(
  reason: string,
  ip?: string
): Promise<FailedWebhookLog> {
  const log: FailedWebhookLog = {
    id: `fwh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    reason,
    ip,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(FAILED_WEBHOOKS_KEY, JSON.stringify(log));
    tx.ltrim(FAILED_WEBHOOKS_KEY, 0, 199);
    await tx.exec();
  });
  return log;
}

export async function getFailedWebhooksFromDb(limit = 50): Promise<FailedWebhookLog[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(FAILED_WEBHOOKS_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<FailedWebhookLog>(item))
      .filter((x): x is FailedWebhookLog => Boolean(x));
  });
}

export async function appendEmailLogToDb(
  entry: Omit<EmailLogEntry, 'id' | 'timestamp'>
): Promise<EmailLogEntry> {
  const log: EmailLogEntry = {
    id: `mail_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(EMAIL_LOGS_KEY, JSON.stringify(log));
    tx.ltrim(EMAIL_LOGS_KEY, 0, 199);
    await tx.exec();
  });
  return log;
}

export async function getEmailLogsFromDb(limit = 50): Promise<EmailLogEntry[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(EMAIL_LOGS_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<EmailLogEntry>(item))
      .filter((x): x is EmailLogEntry => Boolean(x));
  });
}

export async function appendCancellationLogToDb(entry: any): Promise<any> {
  const log = {
    id: `can_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(CANCELLATION_LOGS_KEY, JSON.stringify(log));
    tx.ltrim(CANCELLATION_LOGS_KEY, 0, 199);
    await tx.exec();
  });
  return log;
}

export async function getCancellationLogsFromDb(limit = 100): Promise<any[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(CANCELLATION_LOGS_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson(item))
      .filter(Boolean);
  });
}

export async function recordPendingCheckoutToDb(entry: PendingCheckoutEntry): Promise<void> {
  const norm = normalizeEmail(entry.email);
  const payload = JSON.stringify({ ...entry, email: norm });
  await withRedis(async (redis) => {
    const tx = redis.multi();
    if (norm) {
      tx.set(`aqari:pending_checkout:email:${norm}`, payload, { ex: 7200 });
    }
    if (entry.checkoutId) {
      tx.set(`aqari:pending_checkout:chk:${entry.checkoutId}`, payload, { ex: 7200 });
    }
    await tx.exec();
  });
}

export async function consumePendingCheckoutFromDb(
  email?: string,
  checkoutId?: string
): Promise<PendingCheckoutEntry | null> {
  const norm = normalizeEmail(email || '');
  return withRedis(async (redis) => {
    const byIdRaw = checkoutId ? await redis.get<string>(`aqari:pending_checkout:chk:${checkoutId}`) : null;
    const byEmailRaw = norm ? await redis.get<string>(`aqari:pending_checkout:email:${norm}`) : null;
    const match = safeParseJson<PendingCheckoutEntry>(byIdRaw || byEmailRaw);
    if (match) {
      const keys: string[] = [];
      if (norm) keys.push(`aqari:pending_checkout:email:${norm}`);
      if (checkoutId) keys.push(`aqari:pending_checkout:chk:${checkoutId}`);
      if (match.checkoutId) keys.push(`aqari:pending_checkout:chk:${match.checkoutId}`);
      if (keys.length > 0) await redis.del(...Array.from(new Set(keys)));
    }
    return match;
  });
}

export async function getAnalystThreadFromDb(rawEmail: string): Promise<AnalystThreadRecord> {
  const email = normalizeEmail(rawEmail);
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:analyst_thread:${email}`);
    const parsed = safeParseJson<AnalystThreadRecord>(raw);
    if (parsed && typeof parsed === 'object') return parsed;
    return {
      email,
      plan: 'SOVEREIGN',
      status: 'Open',
      unreadForAdmin: 0,
      unreadForClient: 0,
      updatedAt: Date.now(),
      createdAt: Date.now(),
      messages: [],
    };
  });
}

export async function saveAnalystThreadToDb(
  thread: AnalystThreadRecord
): Promise<AnalystThreadRecord> {
  const email = normalizeEmail(thread?.email);
  if (!email) return thread;
  const clean: AnalystThreadRecord = {
    ...thread,
    email,
    source: 'messages',
    messages: Array.isArray(thread.messages)
      ? thread.messages.map((m) => ({ ...m, source: 'messages' as const }))
      : [],
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(`aqari:analyst_thread:${email}`, JSON.stringify(clean));
    tx.sadd(ANALYST_THREADS_INDEX_KEY, email);
    await tx.exec();
  });
  return clean;
}

export async function getAnalystThreadsMapFromDb(): Promise<Record<string, AnalystThreadRecord>> {
  return withRedis(async (redis) => {
    const out: Record<string, AnalystThreadRecord> = {};
    const legacyRaw = await redis.get<string>(LEGACY_ANALYST_THREADS_MAP_KEY);
    const legacyMap = safeParseJson<Record<string, AnalystThreadRecord>>(legacyRaw);
    if (legacyMap && typeof legacyMap === 'object') {
      Object.assign(out, legacyMap);
    }
    const members = await redis.smembers(ANALYST_THREADS_INDEX_KEY);
    if (Array.isArray(members) && members.length > 0) {
      const raws = await redis.mget<string[]>(
        ...members.map((e) => `aqari:analyst_thread:${normalizeEmail(String(e))}`)
      );
      for (const r of Array.isArray(raws) ? raws : []) {
        const parsed = safeParseJson<AnalystThreadRecord>(r);
        if (parsed?.email) {
          out[normalizeEmail(parsed.email)] = parsed;
        }
      }
    }
    return out;
  });
}

export async function getWhiteGloveRequestsFromDb(): Promise<WhiteGloveRequestRecord[]> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(WHITEGLOVE_REQUESTS_KEY);
    const parsed = safeParseJson<WhiteGloveRequestRecord[]>(raw);
    return Array.isArray(parsed) ? parsed : [];
  });
}

export async function saveWhiteGloveRequestsToDb(
  requests: WhiteGloveRequestRecord[]
): Promise<WhiteGloveRequestRecord[]> {
  const trimmed = requests.slice(0, 300);
  await withRedis(async (redis) => {
    await redis.set(WHITEGLOVE_REQUESTS_KEY, JSON.stringify(trimmed));
  });
  return trimmed;
}

export async function appendEnterpriseInquiryToDb(inquiry: any): Promise<any[]> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(ENTERPRISE_INQUIRIES_KEY);
    const parsed = safeParseJson<any[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    list.unshift(inquiry);
    const trimmed = list.slice(0, 200);
    await redis.set(ENTERPRISE_INQUIRIES_KEY, JSON.stringify(trimmed));
    return trimmed;
  });
}

export async function getEnterpriseInquiriesFromDb(): Promise<any[]> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(ENTERPRISE_INQUIRIES_KEY);
    const parsed = safeParseJson<any[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    return list.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  });
}

export async function saveEnterpriseInquiriesToDb(list: any[]): Promise<any[]> {
  const trimmed = (Array.isArray(list) ? list : []).slice(0, 500);
  await withRedis(async (redis) => {
    await redis.set(ENTERPRISE_INQUIRIES_KEY, JSON.stringify(trimmed));
  });
  return trimmed;
}

export async function updateEnterpriseInquiryStatusInDb(params: {
  requestId?: string;
  email?: string;
  status:
    | 'PENDING'
    | 'Pending'
    | 'pending'
    | 'LINK_SENT'
    | 'PAID'
    | 'ACTIVE'
    | 'Active'
    | 'active'
    | 'approved'
    | 'rejected'
    | 'resolved';
  actor?: string;
  note?: string;
  plan?: string;
  pieces?: number;
  days?: number;
  durationDays?: number;
  expiry?: string | null;
  expiryDate?: string | null;
  orderId?: string | null;
  paddleTxnId?: string | null;
  customPackageId?: string | null;
  paymentLink?: string | null;
  linkSentAt?: string | null;
  linkPrice?: number | null;
  linkPieces?: number | null;
  linkDays?: number | null;
  paidAt?: string | null;
  paymentVerifiedViaWebhook?: boolean;
}): Promise<{ updated: any | null; list: any[] }> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(ENTERPRISE_INQUIRIES_KEY);
    const parsed = safeParseJson<any[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const reqId = String(params.requestId || '').trim();
    const pkgId = String(params.customPackageId || '').trim();
    const txnId = String(params.paddleTxnId || params.orderId || '').trim();
    const targetEmail = normalizeEmail(params.email || '');
    const nowIso = new Date().toISOString();
    const statusUpper = String(params.status || '').toUpperCase();
    const isActivating =
      statusUpper === 'ACTIVE' || statusUpper === 'PAID' || statusUpper === 'APPROVED';
    const isLinkSent = statusUpper === 'LINK_SENT';
    const isPending = statusUpper === 'PENDING';
    const effDays = params.durationDays ?? params.days ?? 30;
    const effExpiry = params.expiry || params.expiryDate || null;
    let updated: any | null = null;
    const nextList = list.map((item) => {
      if (!item) return item;
      const itemId = String(item.id || item.requestId || '').trim();
      const itemPkgId = String(item.customPackageId || '').trim();
      const itemTxnId = String(item.paddleTxnId || item.orderId || '').trim();
      const itemEmail = normalizeEmail(item.corporateEmail || item.email || '');
      const itemStatus = String(item.status || 'PENDING').toLowerCase();

      const matchesById = Boolean(reqId && itemId && itemId === reqId);
      const matchesByPkg = Boolean(pkgId && itemPkgId && itemPkgId === pkgId);
      const matchesByTxn = Boolean(txnId && itemTxnId && itemTxnId === txnId);
      // Never loosely match by email when activating — activation must tie to an exact request/package/txn.
      const matchesByEmail = Boolean(
        !isActivating &&
          !reqId &&
          !pkgId &&
          !txnId &&
          targetEmail &&
          itemEmail &&
          itemEmail === targetEmail &&
          itemStatus !== 'rejected'
      );

      if ((matchesById || matchesByPkg || matchesByTxn || matchesByEmail) && !updated) {
        if (isPending) {
          const cleared: any = {
            ...item,
            status: 'PENDING',
            updatedAt: nowIso,
            paymentVerifiedViaWebhook: false,
            activatedAt: null,
            approvedAt: null,
            approvedBy: null,
            approvedPlan: null,
            approvedPieces: null,
            approvedDays: null,
            expiry: null,
            expiryDate: null,
            orderId: null,
            paidAt: null,
          };
          if (params.note) cleared.adminNote = params.note;
          updated = cleared;
          return updated;
        }

        updated = {
          ...item,
          status: params.status,
          updatedAt: nowIso,
          ...(isLinkSent
            ? {
                linkSentAt: params.linkSentAt || nowIso,
                linkSentBy: params.actor || 'admin',
                ...(params.paymentLink ? { paymentLink: params.paymentLink } : {}),
                ...(params.paddleTxnId ? { paddleTxnId: params.paddleTxnId } : {}),
                ...(params.customPackageId ? { customPackageId: params.customPackageId } : {}),
                ...(typeof params.linkPrice === 'number' ? { linkPrice: params.linkPrice } : {}),
                ...(typeof params.linkPieces === 'number' ? { linkPieces: params.linkPieces } : {}),
                ...(typeof params.linkDays === 'number' ? { linkDays: params.linkDays } : {}),
                paymentVerifiedViaWebhook: false,
              }
            : {}),
          ...(isActivating
            ? {
                activatedAt: nowIso,
                approvedAt: nowIso,
                paidAt: params.paidAt || nowIso,
                approvedBy: params.actor || 'paddle-webhook',
                approvedPlan: params.plan || 'Enterprise Custom',
                paymentVerifiedViaWebhook: Boolean(params.paymentVerifiedViaWebhook),
                ...(typeof params.pieces === 'number'
                  ? { pieces: params.pieces, approvedPieces: params.pieces }
                  : {}),
                durationDays: effDays,
                days: effDays,
                approvedDays: effDays,
                ...(effExpiry ? { expiry: effExpiry, expiryDate: effExpiry } : {}),
                ...(params.orderId ? { orderId: params.orderId } : {}),
                ...(params.paddleTxnId ? { paddleTxnId: params.paddleTxnId } : {}),
                ...(params.customPackageId ? { customPackageId: params.customPackageId } : {}),
              }
            : {}),
          ...(params.status === 'rejected'
            ? {
                rejectedAt: nowIso,
                rejectedBy: params.actor || 'admin',
                rejectReason: params.note || 'Rejected by Admin',
                paymentVerifiedViaWebhook: false,
              }
            : {}),
          ...(params.note ? { adminNote: params.note } : {}),
        };
        return updated;
      }
      return item;
    });
    if (updated) {
      await redis.set(ENTERPRISE_INQUIRIES_KEY, JSON.stringify(nextList));
    }
    return { updated, list: nextList };
  });
}

export async function deleteEnterpriseInquiryInDb(rawRequestId: string): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  deleted?: any;
  remainingCount?: number;
}> {
  const requestId = String(rawRequestId || '').trim();
  if (!requestId) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_REQUEST_ID',
      error: 'requestId is required.',
    };
  }
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(ENTERPRISE_INQUIRIES_KEY);
    const parsed = safeParseJson<any[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const idx = list.findIndex(
      (item: any) =>
        String(item?.id || '').trim() === requestId ||
        String(item?.requestId || '').trim() === requestId
    );
    if (idx === -1) {
      return {
        ok: false,
        status: 404,
        code: 'NOT_FOUND',
        error: `Enterprise request "${requestId}" not found.`,
      };
    }
    const target = list[idx];
    const rawStatus = String(target?.status || 'PENDING').toUpperCase();
    const hasVerifiedWebhook = Boolean(
      target?.paymentVerifiedViaWebhook === true && (target?.paddleTxnId || target?.orderId)
    );
    const isPaidOrActive =
      rawStatus === 'PAID' ||
      hasVerifiedWebhook ||
      Boolean(target?.paidAt) ||
      ((rawStatus === 'ACTIVE' || rawStatus === 'APPROVED') && hasVerifiedWebhook);
    if (isPaidOrActive) {
      return {
        ok: false,
        status: 409,
        code: 'CANNOT_DELETE_PAID',
        error: 'Cannot delete a PAID/verified enterprise request. Only PENDING, LINK_SENT, or REJECTED requests can be deleted.',
      };
    }
    const nextList = list.filter((_, i) => i !== idx);
    await redis.set(ENTERPRISE_INQUIRIES_KEY, JSON.stringify(nextList));
    return {
      ok: true,
      status: 200,
      deleted: target,
      remainingCount: nextList.length,
    };
  });
}

export function isTestEnterpriseRequestRecord(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.isTest === true || item.test_mode === true || item.test === true) return true;
  const email = normalizeEmail(item.corporateEmail || item.email || '');
  const company = String(item.companyName || item.org || item.organization || '').trim().toLowerCase();
  const id = String(item.id || item.requestId || '').trim().toLowerCase();
  const note = String(item.adminNote || item.note || '').trim().toLowerCase();

  if (id.includes('test_') || id.includes('_test') || id.startsWith('test')) return true;
  if (email.includes('@test.') || email.endsWith('.test') || email.endsWith('@example.com') || email.endsWith('@example.org')) return true;
  const local = email.split('@')[0] || '';
  if (
    local === 'test' ||
    local === 'demo' ||
    local === 'qa' ||
    local.startsWith('test+') ||
    local.includes('+test') ||
    local.startsWith('test_') ||
    local.endsWith('_test')
  ) {
    return true;
  }
  if (/^test(\b|\s|-|_)/.test(company) || company === 'test request' || company === 'test corp') return true;
  if (note.includes('[test]') || note.includes('test request')) return true;
  return false;
}

export interface EnterpriseAuditResult {
  totalChecked: number;
  downgradedCount: number;
  deletedTestCount: number;
  revokedUsersCount: number;
  fixed: number;
  keptInquiries: any[];
  usersToRevoke: {
    email: string;
    restoredPlan: PlanKey;
    reason: string;
  }[];
  details: string[];
}

export function runEnterpriseAuditLogic(params: {
  inquiries: any[];
  users: ServerUserRecord[];
  payments: UsedOrderRecord[];
  orders: UnifiedOrderRecord[];
  webhookLogs: WebhookLogEntry[];
  deleteTestRequests?: boolean;
}): EnterpriseAuditResult {
  const deleteTests = params.deleteTestRequests !== false;
  const verifiedTxnIds = new Set<string>();
  const verifiedEnterpriseEmails = new Map<string, Set<string>>();

  const addVerifiedTxn = (rawId: string | null | undefined, rawEmail?: string | null) => {
    const id = normalizeOrderId(String(rawId || '')).toLowerCase();
    if (!id) return;
    verifiedTxnIds.add(id);
    const em = normalizeEmail(rawEmail || '');
    if (em) {
      if (!verifiedEnterpriseEmails.has(em)) verifiedEnterpriseEmails.set(em, new Set());
      verifiedEnterpriseEmails.get(em)!.add(id);
    }
  };

  for (const wl of params.webhookLogs || []) {
    const ev = String(wl?.event_name || wl?.event || '').toLowerCase();
    const isCompletedEvent = ev === 'transaction.completed' || ev === 'transaction.paid';
    const isVerified = wl?.signature_valid !== false && !wl?.error && !wl?.raw_error;
    if (isCompletedEvent && isVerified) {
      addVerifiedTxn(wl.order_id, wl.email);
    }
  }

  for (const p of params.payments || []) {
    const status = String(p?.status || '').toLowerCase();
    const plan = normalizePlanKey(String(p?.plan || 'free'));
    if (status === 'completed' && plan === 'institutional') {
      addVerifiedTxn(p.order_id || p.transactionId, p.login_email || p.payment_email);
    }
  }

  for (const o of params.orders || []) {
    const status = String(o?.status || '').toLowerCase();
    const activatedBy = String(o?.activated_by || '').toLowerCase();
    const src = String(o?.source || '').toLowerCase();
    if (
      status === 'completed' &&
      (activatedBy === 'paddle-webhook' || src === 'paddle webhook' || (src === 'custom' && activatedBy === 'paddle-webhook'))
    ) {
      addVerifiedTxn(o.txn_id, o.email);
    }
  }

  const hasVerifiedPaymentForInquiry = (item: any): boolean => {
    const txnCandidates = [item?.paddleTxnId, item?.orderId]
      .map((x) => normalizeOrderId(String(x || '')).toLowerCase())
      .filter(Boolean);
    if (txnCandidates.some((t) => verifiedTxnIds.has(t))) {
      return true;
    }
    return false;
  };

  const nowIso = new Date().toISOString();
  const keptInquiries: any[] = [];
  const details: string[] = [];
  let deletedTestCount = 0;
  let downgradedCount = 0;
  const affectedEmails = new Set<string>();

  for (const item of params.inquiries || []) {
    if (!item) continue;
    const itemId = String(item.id || item.requestId || 'unknown');
    const itemEmail = normalizeEmail(item.corporateEmail || item.email || '');
    const statusUpper = String(item.status || 'PENDING').toUpperCase();
    const isActiveOrPaid =
      statusUpper === 'ACTIVE' || statusUpper === 'PAID' || statusUpper === 'APPROVED';

    if (deleteTests && isTestEnterpriseRequestRecord(item)) {
      deletedTestCount += 1;
      if (itemEmail) affectedEmails.add(itemEmail);
      details.push(`Deleted test request ${itemId} (${itemEmail || 'no-email'})`);
      continue;
    }

    if (isActiveOrPaid && !hasVerifiedPaymentForInquiry(item)) {
      downgradedCount += 1;
      if (itemEmail) affectedEmails.add(itemEmail);
      details.push(`Downgraded unverified ${statusUpper} request ${itemId} (${itemEmail || 'no-email'}) -> PENDING`);
      keptInquiries.push({
        ...item,
        status: 'PENDING',
        updatedAt: nowIso,
        auditDowngradedAt: nowIso,
        paymentVerifiedViaWebhook: false,
        activatedAt: null,
        approvedAt: null,
        approvedBy: null,
        approvedPlan: null,
        approvedPieces: null,
        approvedDays: null,
        expiry: null,
        expiryDate: null,
        orderId: null,
        paidAt: null,
        adminNote: 'Downgraded to PENDING by audit: no verified Paddle webhook payment for this exact request.',
      });
      continue;
    }

    keptInquiries.push(item);
  }

  const usersToRevoke: { email: string; restoredPlan: PlanKey; reason: string }[] = [];
  for (const u of params.users || []) {
    if (!u || !u.email) continue;
    const uEmail = normalizeEmail(u.email);
    const plan = normalizePlanKey(u.plan);
    const hasInstitutionalState =
      plan === 'institutional' || Boolean(u.custom_package_id);

    if (!hasInstitutionalState) continue;

    const lastOrder = normalizeOrderId(String(u.last_order_id || '')).toLowerCase();
    const hasPaymentInUserList = Array.isArray(u.payments) && u.payments.some((p: any) => {
      const pId = normalizeOrderId(String(p?.order_id || '')).toLowerCase();
      const pPlan = normalizePlanKey(String(p?.plan || 'free'));
      const pStatus = String(p?.status || 'completed').toLowerCase();
      return pPlan === 'institutional' && pStatus === 'completed' && pId && verifiedTxnIds.has(pId);
    });
    const emailVerifiedSet = verifiedEnterpriseEmails.get(uEmail);
    const hasVerifiedForUser =
      (lastOrder && verifiedTxnIds.has(lastOrder)) ||
      hasPaymentInUserList ||
      Boolean(emailVerifiedSet && emailVerifiedSet.size > 0);

    if (!hasVerifiedForUser || (affectedEmails.has(uEmail) && !hasVerifiedForUser)) {
      const prevRaw = String(u.previous_plan || '').toLowerCase();
      const restoredPlan: PlanKey =
        prevRaw && prevRaw !== 'institutional'
          ? normalizePlanKey(prevRaw)
          : 'free';
      usersToRevoke.push({
        email: uEmail,
        restoredPlan,
        reason: 'Revoked unverified custom/enterprise entitlement (no verified Paddle webhook payment)',
      });
      details.push(`Revoked unverified institutional entitlement for ${uEmail} -> ${restoredPlan}`);
    }
  }

  return {
    totalChecked: (params.inquiries || []).length,
    downgradedCount,
    deletedTestCount,
    revokedUsersCount: usersToRevoke.length,
    fixed: downgradedCount + deletedTestCount + usersToRevoke.length,
    keptInquiries,
    usersToRevoke,
    details,
  };
}

export async function auditAndCleanupEnterpriseRequestsInDb(opts?: {
  deleteTestRequests?: boolean;
}): Promise<Omit<EnterpriseAuditResult, 'keptInquiries' | 'usersToRevoke'>> {
  const [inquiries, users, payments, orders, webhookLogs] = await Promise.all([
    getEnterpriseInquiriesFromDb().catch(() => []),
    getAllServerUsersFromDb().catch(() => []),
    getAllPaymentsFromDb().catch(() => []),
    getOrdersListFromDb(1000).catch(() => []),
    getWebhookLogsFromDb(200).catch(() => []),
  ]);

  const result = runEnterpriseAuditLogic({
    inquiries,
    users,
    payments,
    orders,
    webhookLogs,
    deleteTestRequests: opts?.deleteTestRequests !== false,
  });

  if (result.downgradedCount > 0 || result.deletedTestCount > 0) {
    await saveEnterpriseInquiriesToDb(result.keptInquiries);
  }

  for (const rev of result.usersToRevoke) {
    const existing = users.find((u) => normalizeEmail(u.email) === rev.email);
    if (!existing) continue;
    const freeUsed = Math.max(0, Number(existing.free_analyses_used ?? 0));
    const extraCredits = Math.max(0, Number(existing.extra_credits || 0));
    const targetPlan = rev.restoredPlan;
    const freeRemaining = Math.max(0, 3 - freeUsed);
    const restoredPlanLimit =
      targetPlan === 'free'
        ? freeRemaining
        : getBillingPlanTerms(targetPlan, normalizeBillingPeriod(existing.billing_period)).analyses;

    await updatePlan({
      emailOrUserId: rev.email,
      newPlan: targetPlan,
      period: targetPlan === 'free' ? 'monthly' : normalizeBillingPeriod(existing.billing_period),
      reason: rev.reason,
      adminEmail: 'enterprise-audit',
      licenseStart: targetPlan === 'free' ? null : existing.license_start,
      licenseEnd: targetPlan === 'free' ? null : existing.license_end,
      analysesTotal: targetPlan === 'free' ? 3 + extraCredits : restoredPlanLimit + extraCredits,
      analysesUsed: targetPlan === 'free' ? freeUsed : Math.min(restoredPlanLimit, Math.max(0, Number(existing.analyses_used || 0))),
      analysesLeft:
        targetPlan === 'free'
          ? freeRemaining + extraCredits
          : Math.max(0, restoredPlanLimit - Math.max(0, Number(existing.analyses_used || 0))) + extraCredits,
      patch: {
        previous_plan: null,
        custom_analyses_limit: null,
        custom_package_id: null,
        custom_features: null,
        contract_end_date: null,
        white_label_enabled: targetPlan === 'enterprise',
        custom_api_enabled: false,
        status: 'active',
        expiry_date: targetPlan === 'free' ? null : existing.expiry_date ?? null,
      },
      actionName: 'enterprise-audit-revoke',
    }).catch(() => {});
  }

  return {
    totalChecked: result.totalChecked,
    downgradedCount: result.downgradedCount,
    deletedTestCount: result.deletedTestCount,
    revokedUsersCount: result.revokedUsersCount,
    fixed: result.fixed,
    details: result.details,
  };
}

export async function saveApiKeyToDb(token: string, rawEmail: string): Promise<void> {
  const cleanToken = String(token || '').trim();
  const email = normalizeEmail(rawEmail);
  if (!cleanToken || !email) return;
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(`aqari:apikey:${cleanToken}`, email);
    tx.sadd(`aqari:apikeys:index:${email}`, cleanToken);
    await tx.exec();
  });
}

export async function deleteApiKeyFromDb(rawToken: string): Promise<void> {
  const cleanToken = String(rawToken || '').trim();
  if (!cleanToken) return;
  await withRedis(async (redis) => {
    await redis.del(`aqari:apikey:${cleanToken}`);
  });
}

export async function resolveApiKeyOwnerFromDb(rawToken: string): Promise<string | null> {
  const cleanToken = String(rawToken || '').trim();
  if (!cleanToken) return null;
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:apikey:${cleanToken}`);
    const email = normalizeEmail(String(raw || ''));
    return email && email.includes('@') ? email : null;
  });
}

function formatReadableAuditDetails(details: any): string {
  if (!details) return '';
  if (typeof details === 'string') return details === '[object Object]' ? '' : details;
  if (typeof details !== 'object') return String(details);
  const parts: string[] = [];
  for (const [k, v] of Object.entries(details)) {
    if (v === undefined || v === null || v === '') continue;
    const valStr = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (valStr && valStr !== '[object Object]') {
      parts.push(`${k}: ${valStr}`);
    }
  }
  return parts.join(' | ').slice(0, 600);
}

export async function appendAdminAuditLogToDb(entry: {
  action: string;
  targetEmail?: string;
  details?: Record<string, any> | string;
  reason?: string;
  adminEmail?: string;
}): Promise<any> {
  const detailsObj =
    entry.details && typeof entry.details === 'object' && !Array.isArray(entry.details)
      ? entry.details
      : {};
  const detailsText = formatReadableAuditDetails(entry.details);
  const cleanReason =
    entry.reason && entry.reason !== '[object Object]' ? String(entry.reason).trim() : '';
  const summaryParts = [
    entry.action,
    entry.targetEmail ? `target=${normalizeEmail(entry.targetEmail)}` : '',
    cleanReason,
    !cleanReason && detailsText ? detailsText : '',
  ].filter(Boolean);
  const log = {
    id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    action: entry.action,
    admin: entry.adminEmail || 'admin-api',
    adminEmail: entry.adminEmail || 'admin-api',
    targetEmail: entry.targetEmail ? normalizeEmail(entry.targetEmail) : null,
    reason: cleanReason || detailsText || entry.action,
    summary: summaryParts.join(' — ').slice(0, 700),
    detailsText,
    details: detailsObj,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(ADMIN_AUDIT_LOG_LIST_KEY, JSON.stringify(log));
    tx.ltrim(ADMIN_AUDIT_LOG_LIST_KEY, 0, 999);
    await tx.exec();
  });
  return log;
}

export async function getAdminAuditLogsFromDb(limit = 200): Promise<any[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(ADMIN_AUDIT_LOG_LIST_KEY, 0, Math.max(0, limit - 1));
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson(item))
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || ''))
      .slice(0, limit);
  });
}

export async function appendFeedbackToDb(entry: {
  name?: string;
  userEmail: string;
  type: FeedbackType;
  rating?: number;
  message: string;
  analysisId?: string | null;
}): Promise<FeedbackRecord> {
  const email = normalizeEmail(entry.userEmail);
  const nowIso = new Date().toISOString();
  const parsedRating = Number(entry.rating);
  const rating =
    Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5
      ? Math.round(parsedRating)
      : 5;
  const cleanName = String(entry.name || '')
    .replace(/<[^>]*>/g, '')
    .trim()
    .slice(0, 100);
  const record: FeedbackRecord = {
    id: `fb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    source: 'feedback',
    name: cleanName || 'Guest',
    email,
    timestamp: nowIso,
    created_at: nowIso,
    userEmail: email,
    type: entry.type,
    rating,
    message: String(entry.message || '').slice(0, 500),
    analysisId: entry.analysisId ? String(entry.analysisId).trim().slice(0, 80) : null,
    is_read: false,
    read_at: null,
    archived_at: null,
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(FEEDBACK_LIST_KEY, JSON.stringify(record));
    tx.ltrim(FEEDBACK_LIST_KEY, 0, 499);
    await tx.exec();
  });
  return record;
}

function normalizeDedupeText(val: unknown): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function toDedupeDateKey(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : '';
}

function buildFeedbackDedupeKey(item: FeedbackRecord): string {
  const email = normalizeEmail(item.email || item.userEmail || '');
  const text = normalizeDedupeText(item.message);
  const dateKey = toDedupeDateKey(item.created_at || item.timestamp);
  return `${email}|${text}|${dateKey}`;
}

export function extractPaymentTxnId(rawUrl?: string | null, explicit?: string | null): string | null {
  const cleanExp = String(explicit || '').trim();
  if (cleanExp) return cleanExp;
  const urlStr = String(rawUrl || '').trim();
  if (!urlStr) return null;
  const m = urlStr.match(/(?:_ptxn=|\/txn_|transaction_id=)(txn_[a-zA-Z0-9]+)/i) || urlStr.match(/\b(txn_[a-zA-Z0-9]{10,})\b/i);
  return m ? m[1] : null;
}

export function isAdminOnlyAlertMessage(m: any): boolean {
  if (!m || typeof m !== 'object') return false;
  const typ = String(m.type || '').toLowerCase();
  if (
    typ === 'benchmark_overdue' ||
    typ === 'security' ||
    typ === 'security_audit' ||
    typ === 'system_alert' ||
    typ === 'admin_alert' ||
    typ === 'benchmark_update'
  ) {
    return true;
  }
  const text = String(m.text || m.message || '').toLowerCase();
  if (
    text.includes('benchmark update overdue') ||
    text.includes('market benchmarks overdue') ||
    text.includes('security audit report') ||
    text.includes('benchmarks overdue') ||
    text.includes('next update in 7 days on') ||
    (text.includes('benchmark') && text.includes('overdue') && text.includes('7 day'))
  ) {
    return true;
  }
  return false;
}

function buildThreadMsgDedupeKey(m: any): string {
  const idem = String(m?.idempotencyKey || '').trim().toLowerCase();
  if (idem) return `idem:${idem}`;
  const txnId = extractPaymentTxnId(m?.payment_data?.url || m?.paymentLink, m?.txn_id || m?.payment_data?.txn_id);
  if (txnId) return `txn:${txnId.toLowerCase()}`;
  const sender = String(m?.sender || '').toLowerCase();
  const payUrl = String(m?.payment_data?.url || m?.paymentLink || '').trim().toLowerCase();
  if (payUrl && (m?.type === 'payment_link' || sender === 'admin')) {
    return `pay:${sender}|${payUrl}`;
  }
  const text = normalizeDedupeText(m?.text);
  const dateKey = toDedupeDateKey(m?.timestamp);
  return `${sender}|${text}|${dateKey}`;
}

function dedupeFeedbackRecords(records: FeedbackRecord[]): FeedbackRecord[] {
  const map = new Map<string, FeedbackRecord>();
  for (const raw of records) {
    if (!raw || !raw.id || !raw.message || (raw as any).source === 'messages') continue;
    const normalized: FeedbackRecord = {
      ...raw,
      source: 'feedback' as const,
      read_at: raw.read_at || null,
      is_read: Boolean(raw.read_at),
      status: raw.read_at ? 'read' : 'unread',
      archived_at: raw.archived_at || null,
    };
    const key = buildFeedbackDedupeKey(normalized);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, normalized);
      continue;
    }
    const mergedReadAt = existing.read_at || normalized.read_at || null;
    const mergedArchivedAt = existing.archived_at || normalized.archived_at || null;
    const newer =
      (Date.parse(normalized.created_at || normalized.timestamp || '') || 0) >=
      (Date.parse(existing.created_at || existing.timestamp || '') || 0)
        ? normalized
        : existing;
    map.set(key, {
      ...newer,
      source: 'feedback' as const,
      read_at: mergedReadAt,
      is_read: Boolean(mergedReadAt),
      status: mergedReadAt ? 'read' : 'unread',
      archived_at: mergedArchivedAt,
    });
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      (Date.parse(b.created_at || b.timestamp || '') || 0) -
      (Date.parse(a.created_at || a.timestamp || '') || 0)
  );
}

export function dedupeThreadMessages(
  messages: AnalystThreadRecord['messages']
): AnalystThreadRecord['messages'] {
  const list = Array.isArray(messages) ? messages : [];
  const map = new Map<string, AnalystThreadRecord['messages'][number]>();
  for (const m of list) {
    if (!m || isAdminOnlyAlertMessage(m)) continue;
    const readAt = m.read_at || null;
    const resolvedTxn = extractPaymentTxnId(m.payment_data?.url || m.paymentLink, m.txn_id || m.payment_data?.txn_id);
    const normalized: AnalystThreadRecord['messages'][number] = {
      ...m,
      source: 'messages' as const,
      read_at: readAt,
      is_read: Boolean(readAt),
      status: readAt ? 'read' : 'unread',
      ...(resolvedTxn ? { txn_id: resolvedTxn } : {}),
    };
    const key = buildThreadMsgDedupeKey(normalized);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, normalized);
      continue;
    }
    const mergedReadAt = existing.read_at || normalized.read_at || null;
    map.set(key, {
      ...existing,
      ...normalized,
      id: existing.id || normalized.id,
      source: 'messages' as const,
      payment_data: normalized.payment_data || existing.payment_data || null,
      paymentLink: normalized.paymentLink || existing.paymentLink || null,
      idempotencyKey: normalized.idempotencyKey || existing.idempotencyKey || null,
      txn_id: normalized.txn_id || existing.txn_id || null,
      read_at: mergedReadAt,
      is_read: Boolean(mergedReadAt),
      status: mergedReadAt ? 'read' : 'unread',
    });
  }
  return Array.from(map.values()).sort((a, b) => {
    const ta = typeof a.timestamp === 'number' ? a.timestamp : Date.parse(String(a.timestamp || '')) || 0;
    const tb = typeof b.timestamp === 'number' ? b.timestamp : Date.parse(String(b.timestamp || '')) || 0;
    return ta - tb;
  });
}

export async function upsertThreadMessageInDb(
  rawEmail: string,
  msg: AnalystThreadRecord['messages'][number],
  opts?: {
    status?: AnalystThreadRecord['status'];
    markAdminRead?: boolean;
    incrementClientUnread?: boolean;
    incrementAdminUnread?: boolean;
  }
): Promise<{ thread: AnalystThreadRecord; message: AnalystThreadRecord['messages'][number]; reused: boolean }> {
  const email = normalizeEmail(rawEmail);
  const thread = await getAnalystThreadFromDb(email);
  const existingDeduped = dedupeThreadMessages(thread.messages || []);
  const incomingTxn = extractPaymentTxnId(
    msg.payment_data?.url || msg.paymentLink,
    msg.txn_id || msg.payment_data?.txn_id
  );
  const normalizedMsg: AnalystThreadRecord['messages'][number] = {
    ...msg,
    source: 'messages',
    ...(incomingTxn ? { txn_id: incomingTxn } : {}),
  };
  const key = buildThreadMsgDedupeKey(normalizedMsg);
  const matchIdx = existingDeduped.findIndex((m) => buildThreadMsgDedupeKey(m) === key);

  let reused = false;
  let savedMsg = normalizedMsg;
  let nextMessages: AnalystThreadRecord['messages'];
  if (matchIdx >= 0) {
    reused = true;
    const prev = existingDeduped[matchIdx];
    const preservedReadAt = prev.read_at || normalizedMsg.read_at || null;
    savedMsg = {
      ...prev,
      ...normalizedMsg,
      id: prev.id || normalizedMsg.id,
      source: 'messages',
      read_at: preservedReadAt,
      is_read: Boolean(preservedReadAt),
      status: preservedReadAt ? 'read' : 'unread',
      timestamp: normalizedMsg.timestamp || prev.timestamp,
      payment_data: normalizedMsg.payment_data || prev.payment_data || null,
      paymentLink: normalizedMsg.paymentLink || prev.paymentLink || null,
      idempotencyKey: normalizedMsg.idempotencyKey || prev.idempotencyKey || null,
      txn_id: normalizedMsg.txn_id || prev.txn_id || null,
    };
    nextMessages = existingDeduped.map((m, idx) => (idx === matchIdx ? savedMsg : m));
  } else {
    nextMessages = [...existingDeduped, savedMsg].slice(-200);
  }

  const now = Date.now();
  thread.email = email;
  thread.source = 'messages';
  thread.archived_at = null;
  thread.updatedAt = now;
  if (opts?.status) thread.status = opts.status;
  thread.messages = dedupeThreadMessages(nextMessages).slice(-200);
  thread.unreadForAdmin = opts?.markAdminRead
    ? 0
    : thread.messages.filter((m) => m.sender === 'client' && !m.read_at).length;
  thread.unreadForClient = thread.messages.filter((m) => m.sender === 'admin' && !m.read_at).length;

  await saveAnalystThreadToDb(thread);
  return { thread, message: savedMsg, reused };
}

export async function getFeedbackListFromDb(limit = 50): Promise<FeedbackRecord[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(FEEDBACK_LIST_KEY, 0, 499);
    const parsed = (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<FeedbackRecord>(item))
      .filter((x): x is FeedbackRecord => Boolean(x && x.id && x.message && (x as any).source !== 'messages'));
    return dedupeFeedbackRecords(parsed).slice(0, safeLimit);
  });
}

export async function updateFeedbackMetaInDb(
  id: string,
  patch: { read_at?: string | null; archived_at?: string | null; markAllRead?: boolean; email?: string }
): Promise<{ ok: boolean; updatedCount: number; unreadCount: number; unread_count: number }> {
  const targetId = String(id || '').trim();
  const targetEmail = normalizeEmail(patch.email || '');
  const nowIso = new Date().toISOString();
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(FEEDBACK_LIST_KEY, 0, 499);
    const items = (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => safeParseJson<FeedbackRecord>(item))
      .filter((x): x is FeedbackRecord => Boolean(x && x.id));

    // Collect dedupe keys for any matched id so ALL duplicate copies get updated together
    const matchedDedupeKeys = new Set<string>();
    if (targetId && targetId !== 'all') {
      for (const item of items) {
        if (item.id === targetId) {
          matchedDedupeKeys.add(buildFeedbackDedupeKey(item));
        }
      }
    }

    let updatedCount = 0;
    const next = items.map((item) => {
      const itemEmail = normalizeEmail(item.email || item.userEmail || '');
      const itemKey = buildFeedbackDedupeKey(item);
      const matchesIdOrDup =
        Boolean(targetId && targetId !== 'all') &&
        (item.id === targetId || matchedDedupeKeys.has(itemKey));
      const matchesEmail = Boolean(targetEmail && !targetId && itemEmail === targetEmail);

      if (patch.markAllRead) {
        if (!item.read_at) {
          updatedCount += 1;
          return {
            ...item,
            source: 'feedback' as const,
            is_read: true,
            read_at: patch.read_at || nowIso,
            status: 'read' as const,
          };
        }
        return {
          ...item,
          source: 'feedback' as const,
          is_read: true,
          status: 'read' as const,
        };
      }

      if (matchesIdOrDup || matchesEmail) {
        updatedCount += 1;
        const nextReadAt = patch.read_at !== undefined ? patch.read_at : item.read_at || null;
        const nextArchivedAt =
          patch.archived_at !== undefined ? patch.archived_at : item.archived_at || null;
        return {
          ...item,
          source: 'feedback' as const,
          is_read: Boolean(nextReadAt),
          read_at: nextReadAt,
          status: (nextReadAt ? 'read' : 'unread') as 'read' | 'unread',
          archived_at: nextArchivedAt,
        };
      }
      return item;
    });

    if (updatedCount > 0) {
      const tx = redis.multi();
      tx.del(FEEDBACK_LIST_KEY);
      for (let i = next.length - 1; i >= 0; i--) {
        tx.lpush(FEEDBACK_LIST_KEY, JSON.stringify(next[i]));
      }
      await tx.exec();
    }

    const dedupedAfter = dedupeFeedbackRecords(next);
    const unreadCount = dedupedAfter.filter((x) => !x.archived_at && !x.read_at).length;
    return { ok: true, updatedCount, unreadCount, unread_count: unreadCount };
  });
}

export async function findThreadEmailByMessageIdFromDb(messageId: string): Promise<string | null> {
  const needle = String(messageId || '').trim();
  if (!needle) return null;
  const map = await getAnalystThreadsMapFromDb();
  for (const [email, thread] of Object.entries(map || {})) {
    if (!thread) continue;
    const normEmail = normalizeEmail(thread.email || email);
    if (normEmail && normEmail === normalizeEmail(needle)) return normEmail;
    if (Array.isArray(thread.messages) && thread.messages.some((m) => m && m.id === needle)) {
      return normEmail;
    }
  }
  return null;
}

export async function updateThreadMetaInDb(
  rawEmail: string,
  patch: { read_at?: string | null; archived_at?: string | null; markRead?: boolean; archive?: boolean }
): Promise<AnalystThreadRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  const thread = await getAnalystThreadFromDb(email);
  const nowIso = new Date().toISOString();
  const nextReadAt = patch.markRead ? nowIso : patch.read_at !== undefined ? patch.read_at : thread.read_at ?? null;
  const nextArchivedAt = patch.archive
    ? nowIso
    : patch.archived_at !== undefined
    ? patch.archived_at
    : thread.archived_at ?? null;

  const dedupedMsgs = dedupeThreadMessages(thread.messages);
  const nextMessages = dedupedMsgs.map((m) => {
    if (patch.markRead) {
      const msgReadAt = m.read_at || nowIso;
      return {
        ...m,
        source: 'messages' as const,
        is_read: true,
        read_at: msgReadAt,
        status: 'read' as const,
      };
    }
    return { ...m, source: 'messages' as const };
  });

  const unreadForAdmin = patch.markRead
    ? 0
    : nextMessages.filter((m) => m.sender === 'client' && !m.read_at).length;

  const updated: AnalystThreadRecord = {
    ...thread,
    email,
    source: 'messages',
    read_at: nextReadAt,
    archived_at: nextArchivedAt,
    unreadForAdmin,
    status: nextArchivedAt
      ? 'Archived'
      : patch.markRead && thread.status === 'Open'
      ? 'Replied'
      : thread.status === 'Archived'
      ? 'Open'
      : thread.status,
    updatedAt: Date.now(),
    messages: nextMessages,
  };
  await saveAnalystThreadToDb(updated);
  return updated;
}

export async function markClientThreadReadInDb(
  rawEmail: string,
  messageId?: string
): Promise<AnalystThreadRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  const thread = await getAnalystThreadFromDb(email);
  const nowIso = new Date().toISOString();
  const targetMsgId = String(messageId || '').trim();
  const dedupedMsgs = dedupeThreadMessages(thread.messages);

  // If a specific messageId is provided, still mark ALL admin messages in this thread read
  // so thread unread count reliably persists at 0 across 60s polls and refreshes.
  const matchedKeys = new Set<string>();
  if (targetMsgId) {
    for (const m of dedupedMsgs) {
      if (m.id === targetMsgId) {
        matchedKeys.add(buildThreadMsgDedupeKey(m));
      }
    }
  }

  const nextMessages = dedupedMsgs.map((m) => {
    if (m.sender === 'admin' || (targetMsgId && (m.id === targetMsgId || matchedKeys.has(buildThreadMsgDedupeKey(m))))) {
      const msgReadAt = m.read_at || nowIso;
      return { ...m, source: 'messages' as const, is_read: true, read_at: msgReadAt, status: 'read' as const };
    }
    return m;
  });

  const remainingUnread = nextMessages.filter((m) => m.sender === 'admin' && !m.read_at).length;
  const updated: AnalystThreadRecord = {
    ...thread,
    email,
    source: 'messages',
    read_at: thread.read_at || nowIso,
    unreadForClient: remainingUnread,
    messages: nextMessages,
    updatedAt: Date.now(),
  };
  await saveAnalystThreadToDb(updated);
  return updated;
}

export async function getMarketBenchmarksFromDb(): Promise<MarketBenchmarkRecord[]> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(MARKET_BENCHMARKS_KEY);
    const parsed = safeParseJson<MarketBenchmarkRecord[]>(raw);
    const overrides = Array.isArray(parsed)
      ? parsed.filter(
          (x): x is MarketBenchmarkRecord =>
            Boolean(
              x &&
                typeof x.city === 'string' &&
                x.city.trim() &&
                typeof x.area === 'string' &&
                x.area.trim() &&
                typeof x.avgPricePerSqm === 'number' &&
                Number.isFinite(x.avgPricePerSqm) &&
                x.avgPricePerSqm > 0
            )
        )
      : [];
    return mergeMarketBenchmarks(CURATED_MARKET_BENCHMARKS, overrides);
  });
}

export async function upsertMarketBenchmarkInDb(record: MarketBenchmarkRecord): Promise<{
  updated: MarketBenchmarkRecord;
  benchmarks: MarketBenchmarkRecord[];
}> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(MARKET_BENCHMARKS_KEY);
    const parsed = safeParseJson<MarketBenchmarkRecord[]>(raw);
    const existingOverrides = Array.isArray(parsed) ? parsed : [];
    const targetKey = benchmarkRecordKey(record.city, record.area, record.type);
    const nextOverrides = existingOverrides.filter(
      (item) => benchmarkRecordKey(item?.city || '', item?.area || '', item?.type || '') !== targetKey
    );
    nextOverrides.push({ ...record });
    await redis.set(MARKET_BENCHMARKS_KEY, JSON.stringify(nextOverrides));
    return {
      updated: { ...record },
      benchmarks: mergeMarketBenchmarks(CURATED_MARKET_BENCHMARKS, nextOverrides),
    };
  });
}

export async function readEnterpriseOrgFromDb(orgId: string): Promise<any | null> {
  const cleanId = String(orgId || '').trim();
  if (!cleanId) return null;
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:org:${cleanId}`);
    return safeParseJson(raw);
  });
}

export async function saveEnterpriseOrgToDb(org: any): Promise<void> {
  if (!org?.id) return;
  await withRedis(async (redis) => {
    await redis.set(`aqari:org:${org.id}`, JSON.stringify(org));
  });
}

export async function addOrgToUserIndexDb(rawEmail: string, orgId: string): Promise<string[]> {
  const email = normalizeEmail(rawEmail);
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:user_orgs:${email}`);
    const parsed = safeParseJson<string[]>(raw);
    const ids = Array.isArray(parsed) ? parsed.map(String) : [];
    if (!ids.includes(orgId)) {
      ids.unshift(orgId);
      const trimmed = ids.slice(0, 50);
      await redis.set(`aqari:user_orgs:${email}`, JSON.stringify(trimmed));
      return trimmed;
    }
    return ids.slice(0, 50);
  });
}

export async function getUserOrgIdsDb(rawEmail: string): Promise<string[]> {
  const email = normalizeEmail(rawEmail);
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:user_orgs:${email}`);
    const parsed = safeParseJson<string[]>(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  });
}

export async function saveReportFileToDb(report: StoredReportRecord): Promise<void> {
  if (!report?.id) return;
  const email = normalizeEmail(report.ownerEmail || '');
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.set(`aqari:report:${report.id}`, JSON.stringify(report));
    if (email) {
      tx.sadd(`aqari:reports:index:${email}`, report.id);
    }
    await tx.exec();
  });
}

export async function readReportFileFromDb(reportId: string): Promise<StoredReportRecord | null> {
  const cleanId = String(reportId || '').trim();
  if (!cleanId) return null;
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:report:${cleanId}`);
    return safeParseJson<StoredReportRecord>(raw);
  });
}

// =========================================================================
// 12. ATOMIC PERSISTENT RATE LIMITER (Lua INCR + PEXPIRE)
// =========================================================================

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  resetAt: number;
}

const RATE_LIMIT_LUA = `
local count = redis.call('INCR', KEYS[1])
local pttl = redis.call('PTTL', KEYS[1])
local win = tonumber(ARGV[1])
if count == 1 or pttl <= 0 then
  redis.call('PEXPIRE', KEYS[1], win)
  pttl = win
end
return {count, pttl}
`;

export async function rateLimit(
  rawKey: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const key = String(rawKey || 'anonymous').trim().slice(0, 180);
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));
  const now = Date.now();
  const redisKey = `aqari:rl:${key}`;

  const [countRaw, pttlRaw] = await withRedis(async (redis) => {
    const res = await redis.eval(RATE_LIMIT_LUA, [redisKey], [String(safeWindowMs)]);
    return Array.isArray(res) ? res : [1, safeWindowMs];
  });

  const count = Math.max(1, Number(countRaw || 1));
  const ttlMs = Math.max(1000, Number(pttlRaw || safeWindowMs));
  const allowed = count <= safeLimit;

  return {
    allowed,
    remaining: Math.max(0, safeLimit - count),
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil(ttlMs / 1000)),
    resetAt: now + ttlMs,
  };
}

// =========================================================================
// 13. COMPATIBILITY EXPORTS FOR PRICING & LICENSE STATUS
// =========================================================================

export async function getPricingPublicPayloadFromDb(): Promise<PricingPublicPayload> {
  let cfg: StoredPricingConfig;
  try {
    cfg = await getPricingConfigFromDb();
  } catch (err: any) {
    console.warn('[pricing] Using default pricing config (storage unavailable):', err?.message || 'error');
    cfg = createDefaultPricingConfig();
  }
  const now = Date.now();
  const daysRemaining = Math.max(0, Math.ceil((cfg.launchEndsAt - now) / (24 * 60 * 60 * 1000)));
  const plansMap = {} as Record<PlanKey, DynamicPlanPublic>;
  const plansList: DynamicPlanPublic[] = [];

  for (const k of ['free', 'starter', 'pro', 'enterprise', 'institutional'] as PlanKey[]) {
    const p = cfg.plans[k];
    const basePlan = PLANS[k];
    const entry: DynamicPlanPublic = {
      id: k,
      key: k,
      displayName: p.displayName,
      originalPrice: p.originalPrice,
      launchPrice: p.launchPrice,
      activePrice: k === 'free' ? 0 : cfg.launchDiscountActive ? p.launchPrice : p.originalPrice,
      analyses: p.analysesLimit,
      analysesLimit: p.analysesLimit,
      licensingDays: p.licensingDays ?? basePlan.licensingDays,
      yearlyPrice: p.yearlyPrice ?? basePlan.yearlyPrice,
      yearlyRegularPrice: p.yearlyRegularPrice ?? basePlan.yearlyRegularPrice,
      yearlyAnalysesLimit: p.yearlyAnalysesLimit ?? basePlan.yearlyAnalysesLimit,
      yearlyLicensingDays: p.yearlyLicensingDays ?? basePlan.yearlyLicensingDays,
      isContractPricing: p.isContractPricing ?? basePlan.isContractPricing,
      noPublicPrice: p.noPublicPrice ?? basePlan.noPublicPrice,
      noCheckout: p.noCheckout ?? basePlan.noCheckout,
      saved: p.savedLimit,
      savedLimit: p.savedLimit,
      features: [...p.features],
      launchDiscountActive: cfg.launchDiscountActive,
    };
    plansMap[k] = entry;
    plansList.push(entry);
  }
  return {
    success: true,
    launchDiscountActive: cfg.launchDiscountActive,
    launchBadgeText: cfg.launchBadgeText,
    launchEndsAt: cfg.launchEndsAt,
    daysRemaining,
    updatedAt: cfg.updatedAt,
    plans: plansList,
    plansMap,
    institutionalCheckoutAvailable: false,
  };
}

export function createDefaultUserRecord(
  rawEmail: string,
  name?: string
): ServerUserRecord {
  const email = normalizeEmail(rawEmail);
  return hydrateUserRecord({ email, name: name || email.split('@')[0] }, email);
}

export async function updateUserPartial(
  rawEmail: string,
  patch: Partial<ServerUserRecord>,
  options?: { syncCredits?: boolean }
): Promise<ServerUserRecord> {
  const existing = await getOrCreateUserInDb(rawEmail);
  const merged = hydrateUserRecord(
    { ...existing, ...patch, email: existing.email, updated_at: Date.now() },
    existing.email
  );
  return saveUser(merged, options);
}

export const appendEmailLog = appendEmailLogToDb;
export const createSessionRecord = saveSession;
export const getSessionRecord = getSession;

export async function computeServerLicenseStatusFromDb(
  user: ServerUserRecord
): Promise<ComputedLicenseStatus> {
  const pricing = await getPricingPublicPayloadFromDb();
  const planKey = normalizePlanKey(user.plan);
  const dynamicPlan = pricing.plansMap?.[planKey];
  const resolvedPeriod: BillingPeriod =
    planKey === 'free'
      ? 'monthly'
      : user.billing_period
      ? normalizeBillingPeriod(user.billing_period)
      : user.license_start && user.license_end && user.license_end - user.license_start >= 180 * 24 * 60 * 60 * 1000
      ? 'yearly'
      : 'monthly';
  const periodAnalysesLimit =
    resolvedPeriod === 'yearly'
      ? dynamicPlan?.yearlyAnalysesLimit ?? PLANS[planKey].yearlyAnalysesLimit
      : dynamicPlan?.analysesLimit;

  return computeLicenseStatus({
    plan: user.plan,
    period: resolvedPeriod,
    licenseStart: user.license_start,
    licenseEnd: user.license_end,
    analysesUsed: user.analyses_used,
    analysesLimitOverride: periodAnalysesLimit,
    savedLimitOverride: dynamicPlan?.savedLimit === null ? Infinity : dynamicPlan?.savedLimit,
  });
}

const APP_SETTINGS_KEY = 'aqari:app_settings:v1';

export interface MaintenanceModeRecord {
  enabled: boolean;
  started_at: string | null;
  started_by: string | null;
  reason: string | null;
}

const MAINTENANCE_MODE_KEY = 'aqari:maintenance_mode';

export async function getMaintenanceModeFromDb(): Promise<MaintenanceModeRecord> {
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(MAINTENANCE_MODE_KEY);
      const parsed = safeParseJson<Partial<MaintenanceModeRecord>>(raw);
      if (parsed && typeof parsed.enabled === 'boolean') {
        return {
          enabled: Boolean(parsed.enabled),
          started_at: parsed.started_at ? String(parsed.started_at) : null,
          started_by: parsed.started_by ? String(parsed.started_by) : null,
          reason: parsed.reason ? String(parsed.reason) : null,
        };
      }
      const settingsRaw = await redis.get<string>(APP_SETTINGS_KEY);
      const settings = safeParseJson<Partial<AppSettingsRecord>>(settingsRaw);
      const enabled = Boolean(settings?.maintenance);
      return {
        enabled,
        started_at: enabled && settings?.updatedAt ? new Date(settings.updatedAt).toISOString() : null,
        started_by: settings?.updatedBy ? String(settings.updatedBy) : null,
        reason: null,
      };
    });
  } catch {
    return { enabled: false, started_at: null, started_by: null, reason: null };
  }
}

export async function setMaintenanceModeInDb(patch: {
  enabled: boolean;
  started_by?: string | null;
  reason?: string | null;
}): Promise<MaintenanceModeRecord> {
  const enabled = Boolean(patch.enabled);
  const record: MaintenanceModeRecord = {
    enabled,
    started_at: enabled ? new Date().toISOString() : null,
    started_by: patch.started_by ? String(patch.started_by) : null,
    reason: patch.reason ? String(patch.reason).trim().slice(0, 400) : null,
  };
  await withRedis(async (redis) => {
    await redis.set(MAINTENANCE_MODE_KEY, JSON.stringify(record));
    const settingsPayload: AppSettingsRecord = {
      maintenance: enabled,
      updatedAt: Date.now(),
      ...(record.started_by ? { updatedBy: record.started_by } : {}),
    };
    await redis.set(APP_SETTINGS_KEY, JSON.stringify(settingsPayload));
  });
  return record;
}

export interface AppSettingsRecord {
  maintenance: boolean;
  updatedAt: number;
  updatedBy?: string;
}

export async function getAppSettingsFromDb(): Promise<AppSettingsRecord> {
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(APP_SETTINGS_KEY);
      const parsed = safeParseJson<Partial<AppSettingsRecord>>(raw);
      return {
        maintenance: Boolean(parsed?.maintenance),
        updatedAt: Number(parsed?.updatedAt || 0),
        ...(parsed?.updatedBy ? { updatedBy: String(parsed.updatedBy) } : {}),
      };
    });
  } catch {
    return { maintenance: false, updatedAt: 0 };
  }
}

export async function saveAppSettingsToDb(
  patch: Partial<AppSettingsRecord>
): Promise<AppSettingsRecord> {
  const current: AppSettingsRecord = await getAppSettingsFromDb().catch(
    (): AppSettingsRecord => ({ maintenance: false, updatedAt: 0 })
  );
  const next: AppSettingsRecord = {
    maintenance: patch.maintenance !== undefined ? Boolean(patch.maintenance) : Boolean(current.maintenance),
    updatedAt: Date.now(),
    ...(patch.updatedBy
      ? { updatedBy: String(patch.updatedBy) }
      : current.updatedBy
      ? { updatedBy: current.updatedBy }
      : {}),
  };
  await withRedis(async (redis) => {
    await redis.set(APP_SETTINGS_KEY, JSON.stringify(next));
    const maint: MaintenanceModeRecord = {
      enabled: next.maintenance,
      started_at: next.maintenance ? new Date(next.updatedAt).toISOString() : null,
      started_by: next.updatedBy || null,
      reason: null,
    };
    await redis.set(MAINTENANCE_MODE_KEY, JSON.stringify(maint));
  });
  return next;
}

export async function isRateLimitExceeded(
  rawKey: string,
  limit: number
): Promise<{ locked: boolean; count: number }> {
  const key = String(rawKey || 'anonymous').trim().slice(0, 180);
  const safeLimit = Math.max(1, Math.floor(limit));
  try {
    const raw = await withRedis(async (redis) => redis.get<string>(`aqari:rl:${key}`));
    const count = Number(raw || 0);
    return {
      locked: Number.isFinite(count) && count >= safeLimit,
      count: Number.isFinite(count) ? count : 0,
    };
  } catch {
    return { locked: false, count: 0 };
  }
}

export async function clearRateLimitKey(rawKey: string): Promise<void> {
  const key = String(rawKey || 'anonymous').trim().slice(0, 180);
  try {
    await withRedis(async (redis) => {
      await redis.del(`aqari:rl:${key}`);
    });
  } catch {}
}

export async function claimOneTimeNonce(nonce: string, ttlSec = 900): Promise<boolean> {
  const clean = String(nonce || '').trim();
  if (!clean) return false;
  return withRedis(async (redis) => {
    const res = await redis.set(`aqari:used_nonce:${clean}`, '1', {
      nx: true,
      ex: Math.max(60, Math.floor(ttlSec)),
    });
    return res === 'OK';
  });
}

// =========================================================================
// 14. SINGLE-SOURCE LIVE CITY BENCHMARKS, AI RESEARCH QUEUE & 7D CITY SEARCH CACHE
// =========================================================================

const LIVE_CITY_BENCHMARKS_KEY = 'aqari:benchmarks:live:v1';
const BENCHMARKS_META_KEY = 'aqari:benchmarks:meta:v1';
const AI_RESEARCH_QUEUE_KEY = 'aqari:benchmarks:ai_queue:v1';
const AI_RESEARCH_META_KEY = 'aqari:benchmarks:last_research:v1';
const LAST_DAILY_AUDIT_RUN_KEY = 'aqari:audit:last_cron_run_at:v1';
const SECURITY_SEEN_IDS_KEY = 'aqari:security_seen_ids:v1';
const SECURITY_SEEN_BEFORE_KEY = 'aqari:security_seen_before:v1';
const BENCHMARK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export interface BenchmarksMetaRecord {
  last_updated_at: string;
  next_update_at: string;
  updated_by: string;
  stale?: boolean;
}

export interface AiResearchQueueItem {
  id: string;
  city: string;
  country: string;
  countryCode: string;
  oldValues: {
    pricePerSqmUSD: number;
    grossYield: number;
    avgCapRate: number;
    transferTax: number;
    capitalGainsTax: string;
    goldenVisa: string;
    source: string;
    sourceUrl: string;
    lastUpdated: string;
  };
  newValues: {
    pricePerSqmUSD: number | null;
    grossYield: number | null;
    avgCapRate: number | null;
    transferTax: number | null;
    capitalGainsTax: string | null;
    goldenVisa: string | null;
    source: string | null;
    sourceUrl: string | null;
    sourceDate: string | null;
  };
  hasNullFields: boolean;
  missingSourceUrl: boolean;
  suspiciousChange: boolean;
  maxChangePct: number;
  flaggedChanges: string[];
  lawChangeUrgent: boolean;
  lawChangeSummary?: string | null;
  status: 'Pending Review' | 'Needs Review';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface AiResearchMetaRecord {
  lastAttemptAt: number;
  lastSuccessAt: number;
  lastLawCheckAt: number;
  unavailable: boolean;
  statusMessage: string;
}

export interface SearchedCityEstimateRecord {
  city: string;
  country: string;
  currency: string;
  pricePerSqmUSD: number;
  grossYield: number;
  avgCapRate: number;
  transferTax: number;
  capitalGainsTax: string;
  goldenVisa: string;
  rentalGrowthYoY: number;
  source: string;
  lastUpdated: string;
  updatedAt: number;
  confidence: 'Estimated';
  confidencePct: number;
  label: string;
  cached?: boolean;
}

export function invalidateLiveCityBenchmarksCache(): void {
  // No-op: benchmarks are always read directly from DB/Redis so deploys/instances never serve stale memory copies.
}

function buildSeedBenchmarksMap(): Record<string, Partial<CityBenchmarkRecord>> {
  const seed: Record<string, Partial<CityBenchmarkRecord>> = {};
  for (const b of BENCHMARKS) {
    seed[normalizeBenchmarkText(b.city)] = {
      ...b,
      pricePerSqmUSD: Math.max(1, Math.round(Number(b.pricePerSqmUSD) || 0)),
      stale: false,
      status: 'Live',
    };
  }
  return seed;
}

export async function getBenchmarksMetaFromDb(): Promise<BenchmarksMetaRecord> {
  const fallbackLastIso = `${BENCHMARK_SOURCE_DATE}T00:00:00.000Z`;
  const fallbackLastMs = Date.parse(fallbackLastIso) || Date.now();
  const fallbackMeta: BenchmarksMetaRecord = {
    last_updated_at: new Date(fallbackLastMs).toISOString(),
    next_update_at: new Date(fallbackLastMs + BENCHMARK_INTERVAL_MS).toISOString(),
    updated_by: 'seed:default',
    stale: false,
  };
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(BENCHMARKS_META_KEY);
      const parsed = safeParseJson<Partial<BenchmarksMetaRecord>>(raw);
      if (parsed && typeof parsed.last_updated_at === 'string' && parsed.last_updated_at.trim()) {
        const lastMs = Date.parse(parsed.last_updated_at) || fallbackLastMs;
        const nextMs =
          parsed.next_update_at && Number.isFinite(Date.parse(parsed.next_update_at))
            ? Date.parse(parsed.next_update_at)
            : lastMs + BENCHMARK_INTERVAL_MS;
        return {
          last_updated_at: new Date(lastMs).toISOString(),
          next_update_at: new Date(nextMs).toISOString(),
          updated_by: String(parsed.updated_by || 'admin').trim() || 'admin',
          stale: Boolean(parsed.stale),
        };
      }
      // Seed meta ONLY if DB is empty (SET NX prevents overwriting newer data from concurrent requests)
      await redis.set(BENCHMARKS_META_KEY, JSON.stringify(fallbackMeta), { nx: true });
      const confirmRaw = await redis.get<string>(BENCHMARKS_META_KEY);
      const confirm = safeParseJson<BenchmarksMetaRecord>(confirmRaw);
      return confirm && confirm.last_updated_at ? confirm : fallbackMeta;
    });
  } catch {
    return fallbackMeta;
  }
}

export async function saveBenchmarksMetaToDb(patch: {
  last_updated_at?: string;
  next_update_at?: string;
  updated_by?: string;
  stale?: boolean;
}): Promise<BenchmarksMetaRecord> {
  const prev = await getBenchmarksMetaFromDb();
  const nowMs = Date.now();
  const lastIso =
    patch.last_updated_at && Number.isFinite(Date.parse(patch.last_updated_at))
      ? new Date(Date.parse(patch.last_updated_at)).toISOString()
      : new Date(nowMs).toISOString();
  const lastMs = Date.parse(lastIso);
  const nextIso =
    patch.next_update_at && Number.isFinite(Date.parse(patch.next_update_at))
      ? new Date(Date.parse(patch.next_update_at)).toISOString()
      : new Date(lastMs + BENCHMARK_INTERVAL_MS).toISOString();
  const next: BenchmarksMetaRecord = {
    last_updated_at: lastIso,
    next_update_at: nextIso,
    updated_by: String(patch.updated_by || prev.updated_by || 'admin').trim() || 'admin',
    stale: patch.stale !== undefined ? Boolean(patch.stale) : Boolean(prev.stale),
  };
  await withRedis(async (redis) => {
    await redis.set(BENCHMARKS_META_KEY, JSON.stringify(next));
  });
  return next;
}

export async function getLiveCityBenchmarksFromDb(): Promise<CityBenchmarkRecord[]> {
  let overrides: Record<string, Partial<CityBenchmarkRecord>> = {};
  try {
    overrides = await withRedis(async (redis) => {
      const raw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
      const parsed = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(raw);
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return parsed;
      }
      // Seed defaults ONLY when DB is completely empty (SET NX guarantees newer DB data is never overwritten)
      const seed = buildSeedBenchmarksMap();
      await redis.set(LIVE_CITY_BENCHMARKS_KEY, JSON.stringify(seed), { nx: true });
      const confirmRaw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
      const confirm = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(confirmRaw);
      return confirm && typeof confirm === 'object' && Object.keys(confirm).length > 0 ? confirm : seed;
    });
  } catch {
    overrides = {};
  }

  const nowMs = Date.now();
  const baseKeys = new Set<string>();
  const merged: CityBenchmarkRecord[] = BENCHMARKS.map((base) => {
    const key = normalizeBenchmarkText(base.city);
    baseKeys.add(key);
    const ov = overrides[key];
    if (!ov || typeof ov !== 'object') {
      const dateMs = Date.parse(`${base.lastUpdated || base.sourceDate}T00:00:00Z`);
      const isAgeStale = Number.isFinite(dateMs) ? nowMs - dateMs > BENCHMARK_INTERVAL_MS : true;
      return { ...base, stale: isAgeStale };
    }
    const rawPrice = Number(ov.pricePerSqmUSD);
    const hasValidDbPrice = Number.isFinite(rawPrice) && rawPrice > 0;
    const safePricePerSqmUSD = hasValidDbPrice ? Math.round(rawPrice) : base.pricePerSqmUSD;
    const effDate = String(ov.lastUpdated || ov.sourceDate || base.lastUpdated || base.sourceDate).slice(0, 10);
    const effDateMs = Date.parse(`${effDate}T00:00:00Z`);
    const isAgeStale = Number.isFinite(effDateMs) ? nowMs - effDateMs > BENCHMARK_INTERVAL_MS : true;
    const isStale = Boolean(ov.stale) || !hasValidDbPrice || isAgeStale;
    return {
      ...base,
      ...ov,
      city: base.city,
      country: base.country,
      countryCode: base.countryCode,
      countryIso3: base.countryIso3,
      pricePerSqmUSD: safePricePerSqmUSD,
      avgRentYield:
        typeof ov.grossYield === 'number' && Number.isFinite(ov.grossYield)
          ? ov.grossYield
          : typeof ov.avgRentYield === 'number' && Number.isFinite(ov.avgRentYield)
          ? ov.avgRentYield
          : base.avgRentYield,
      grossYield:
        typeof ov.grossYield === 'number' && Number.isFinite(ov.grossYield)
          ? ov.grossYield
          : base.grossYield,
      sourceName: ov.source || ov.sourceName || base.sourceName,
      source: ov.source || ov.sourceName || base.source,
      sourceDate: effDate,
      lastUpdated: effDate,
      confidence: ov.confidence === 'Estimated' ? 'Estimated' : 'Verified',
      stale: isStale,
      status:
        ov.status === 'Pending Review' || ov.status === 'Needs Review'
          ? ov.status
          : 'Live',
    };
  });

  // Also include any permanently cached researched cities stored in DB beyond the 100 static benchmarks
  for (const [key, ov] of Object.entries(overrides)) {
    if (baseKeys.has(key) || !ov || typeof ov !== 'object' || !ov.city) continue;
    const rawPrice = Number(ov.pricePerSqmUSD);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) continue;
    const grossY = Number(ov.grossYield ?? ov.avgRentYield ?? 5.5);
    const capR = Number(ov.avgCapRate ?? Number((grossY * 0.84).toFixed(2)));
    const safeDate = String(ov.lastUpdated || ov.sourceDate || BENCHMARK_SOURCE_DATE).slice(0, 10);
    merged.push({
      country: String(ov.country || 'Global'),
      countryCode: String(ov.countryCode || 'GL'),
      countryIso3: String(ov.countryIso3 || 'GLB'),
      city: String(ov.city),
      flag: String(ov.flag || '🌍'),
      code: String(ov.code || String(ov.city).slice(0, 3).toUpperCase()),
      timezone: String(ov.timezone || 'UTC'),
      pricePerSqmUSD: Math.round(rawPrice),
      grossYield: Number.isFinite(grossY) && grossY > 0 ? Number(grossY.toFixed(2)) : 5.5,
      avgCapRate: Number.isFinite(capR) && capR > 0 ? Number(capR.toFixed(2)) : 4.6,
      avgRentYield: Number.isFinite(grossY) && grossY > 0 ? Number(grossY.toFixed(2)) : 5.5,
      transferTax: Number.isFinite(Number(ov.transferTax)) ? Number(ov.transferTax) : 3.0,
      capitalGainsTax: String(ov.capitalGainsTax || 'Verify locally'),
      goldenVisa: String(ov.goldenVisa || 'Verify locally'),
      goldenVisaUSD: typeof ov.goldenVisaUSD === 'number' && Number.isFinite(ov.goldenVisaUSD) ? ov.goldenVisaUSD : null,
      rentalGrowthYoY: Number.isFinite(Number(ov.rentalGrowthYoY)) ? Number(ov.rentalGrowthYoY) : 3.5,
      annualAppreciationPct: Number.isFinite(Number(ov.annualAppreciationPct)) ? Number(ov.annualAppreciationPct) : 3.0,
      benchmarkInflationPct: Number.isFinite(Number(ov.benchmarkInflationPct)) ? Number(ov.benchmarkInflationPct) : 2.5,
      foreignOwnership: String(ov.foreignOwnership || 'Verify local ownership laws'),
      taxSource: String(ov.taxSource || ov.source || 'Public Sources'),
      source: String(ov.source || ov.sourceName || 'Public Sources'),
      sourceUrl: String(ov.sourceUrl || ''),
      sourceName: String(ov.sourceName || ov.source || 'Public Sources'),
      sourceDate: safeDate,
      lastUpdated: safeDate,
      confidence: ov.confidence === 'Verified' && /^https?:\/\//i.test(String(ov.sourceUrl || '')) ? 'Verified' : 'Estimated',
      status: 'Live',
      stale: Boolean(ov.stale),
      currency: String(ov.currency || 'USD'),
    });
  }
  return merged;
}

export async function saveResearchedCityBenchmarkInDb(record: {
  city: string;
  country: string;
  currency?: string;
  pricePerSqmUSD: number;
  grossYield: number;
  avgCapRate: number;
  transferTax?: number;
  capitalGainsTax?: string;
  goldenVisa?: string;
  goldenVisaUSD?: number | null;
  rentalGrowthYoY?: number;
  source?: string;
  sourceUrl?: string;
  lastUpdated?: string;
  confidence?: 'Verified' | 'Estimated';
}): Promise<CityBenchmarkRecord | null> {
  const key = normalizeBenchmarkText(record.city);
  const priceNum = Number(record.pricePerSqmUSD);
  if (!key || !Number.isFinite(priceNum) || priceNum <= 0) return null;
  const todayISO = new Date().toISOString().slice(0, 10);
  const safeDate =
    typeof record.lastUpdated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.lastUpdated.trim())
      ? record.lastUpdated.trim()
      : todayISO;
  const hasUrl = /^https?:\/\//i.test(String(record.sourceUrl || '').trim());
  const grossY = Math.max(0.5, Math.min(25, Number(record.grossYield) || 5.5));
  const capR = Math.max(0.5, Math.min(22, Number(record.avgCapRate) || Number((grossY * 0.84).toFixed(2))));

  const stored: Partial<CityBenchmarkRecord> = {
    city: record.city.trim(),
    country: (record.country || 'Global').trim(),
    countryCode: 'GL',
    countryIso3: 'GLB',
    flag: '🌍',
    code: record.city.trim().replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'CTY',
    timezone: 'UTC',
    currency: (record.currency || 'USD').trim().toUpperCase(),
    pricePerSqmUSD: Math.round(priceNum),
    grossYield: Number(grossY.toFixed(2)),
    avgCapRate: Number(capR.toFixed(2)),
    avgRentYield: Number(grossY.toFixed(2)),
    transferTax: Math.max(0, Math.min(60, Number(record.transferTax ?? 3.0))),
    capitalGainsTax: String(record.capitalGainsTax || 'Verify with local tax counsel'),
    goldenVisa: String(record.goldenVisa || 'Verify locally'),
    goldenVisaUSD: typeof record.goldenVisaUSD === 'number' && Number.isFinite(record.goldenVisaUSD) ? record.goldenVisaUSD : null,
    rentalGrowthYoY: Number(Number(record.rentalGrowthYoY ?? 3.5).toFixed(2)),
    annualAppreciationPct: 3.0,
    benchmarkInflationPct: 2.5,
    foreignOwnership: 'Verify local ownership laws',
    taxSource: String(record.source || 'Public Sources + AI Estimate'),
    source: String(record.source || 'Public Sources + AI Estimate'),
    sourceName: String(record.source || 'Public Sources + AI Estimate'),
    sourceUrl: hasUrl ? String(record.sourceUrl).trim() : '',
    sourceDate: safeDate,
    lastUpdated: safeDate,
    confidence: record.confidence === 'Verified' && hasUrl ? 'Verified' : 'Estimated',
    status: 'Live',
    stale: false,
  };

  await withRedis(async (redis) => {
    const raw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
    const parsed = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(raw);
    const map = parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0
      ? parsed
      : buildSeedBenchmarksMap();
    // Never overwrite a verified base benchmark city with an estimated search
    const existingBase = BENCHMARKS.find((b) => normalizeBenchmarkText(b.city) === key);
    if (existingBase) return;
    map[key] = { ...(map[key] || {}), ...stored };
    await redis.set(LIVE_CITY_BENCHMARKS_KEY, JSON.stringify(map));
  });

  const all = await getLiveCityBenchmarksFromDb();
  return all.find((c) => normalizeBenchmarkText(c.city) === key) || null;
}

export async function markBenchmarksStaleInDb(cityNames?: string[]): Promise<CityBenchmarkRecord[]> {
  let overrides: Record<string, Partial<CityBenchmarkRecord>> = {};
  await withRedis(async (redis) => {
    const raw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
    const parsed = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(raw);
    overrides = parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0
      ? parsed
      : buildSeedBenchmarksMap();
    const targetSet =
      Array.isArray(cityNames) && cityNames.length > 0
        ? new Set(cityNames.map((c) => normalizeBenchmarkText(c)))
        : null;
    for (const base of BENCHMARKS) {
      const key = normalizeBenchmarkText(base.city);
      if (targetSet && !targetSet.has(key)) continue;
      const prev = overrides[key] || {};
      const prevPrice = Number(prev.pricePerSqmUSD);
      const safePrice = Number.isFinite(prevPrice) && prevPrice > 0 ? Math.round(prevPrice) : base.pricePerSqmUSD;
      overrides[key] = {
        ...base,
        ...prev,
        pricePerSqmUSD: safePrice,
        source: prev.source || prev.sourceName || base.source,
        sourceName: prev.sourceName || prev.source || base.sourceName,
        stale: true,
      };
    }
    await redis.set(LIVE_CITY_BENCHMARKS_KEY, JSON.stringify(overrides));
  });
  return getLiveCityBenchmarksFromDb();
}

export async function saveLiveCityBenchmarkInDb(
  cityName: string,
  patch: Partial<CityBenchmarkRecord>
): Promise<{ updated: CityBenchmarkRecord; benchmarks: CityBenchmarkRecord[] }> {
  const todayISO = new Date().toISOString().slice(0, 10);
  const key = normalizeBenchmarkText(cityName);
  let overrides: Record<string, Partial<CityBenchmarkRecord>> = {};
  try {
    overrides = await withRedis(async (redis) => {
      const raw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
      const parsed = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(raw);
      return parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0
        ? parsed
        : buildSeedBenchmarksMap();
    });
  } catch {
    overrides = buildSeedBenchmarksMap();
  }

  const base = BENCHMARKS.find((b) => normalizeBenchmarkText(b.city) === key);
  if (!base) {
    throw new Error(`Unknown verified city benchmark: ${cityName}`);
  }
  const prev = overrides[key] || {};
  const prevPrice = Number(prev.pricePerSqmUSD);
  const safePrevPrice = Number.isFinite(prevPrice) && prevPrice > 0 ? Math.round(prevPrice) : base.pricePerSqmUSD;

  // Never allow $0, negative, or NaN pricePerSqmUSD — keep previous real value + mark stale
  const hasIncomingPrice = patch.pricePerSqmUSD !== undefined && patch.pricePerSqmUSD !== null;
  const incomingPriceNum = Number(patch.pricePerSqmUSD);
  const incomingPriceValid = hasIncomingPrice && Number.isFinite(incomingPriceNum) && incomingPriceNum > 0;
  const nextPricePerSqmUSD = incomingPriceValid ? Math.round(incomingPriceNum) : safePrevPrice;
  const nextStale = hasIncomingPrice && !incomingPriceValid ? true : Boolean(patch.stale ?? false);

  const nextDate =
    typeof patch.lastUpdated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.lastUpdated.trim())
      ? patch.lastUpdated.trim()
      : todayISO;

  const mergedCity: Partial<CityBenchmarkRecord> = {
    ...base,
    ...prev,
    ...patch,
    pricePerSqmUSD: nextPricePerSqmUSD,
    stale: nextStale,
    lastUpdated: nextDate,
    sourceDate: nextDate,
    ...(patch.source ? { sourceName: patch.source } : {}),
    ...(typeof patch.grossYield === 'number' ? { avgRentYield: patch.grossYield } : {}),
    status: patch.status || 'Live',
  };
  overrides[key] = mergedCity;

  await withRedis(async (redis) => {
    await redis.set(LIVE_CITY_BENCHMARKS_KEY, JSON.stringify(overrides));
  });

  const benchmarks = await getLiveCityBenchmarksFromDb();
  const updated = benchmarks.find((b) => normalizeBenchmarkText(b.city) === key) || {
    ...base,
    ...mergedCity,
  };
  return { updated, benchmarks };
}

export async function stampAllVerifiedBenchmarksDateInDb(dateIso?: string): Promise<{
  count: number;
  date: string;
  benchmarks: CityBenchmarkRecord[];
}> {
  const cleanDate =
    typeof dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim().slice(0, 10))
      ? dateIso.trim().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  let overrides: Record<string, Partial<CityBenchmarkRecord>> = {};
  try {
    overrides = await withRedis(async (redis) => {
      const raw = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
      const parsed = safeParseJson<Record<string, Partial<CityBenchmarkRecord>>>(raw);
      return parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0
        ? parsed
        : buildSeedBenchmarksMap();
    });
  } catch {
    overrides = buildSeedBenchmarksMap();
  }

  let updatedCount = 0;
  for (const base of BENCHMARKS) {
    const key = normalizeBenchmarkText(base.city);
    const prev = overrides[key] || {};
    const prevPrice = Number(prev.pricePerSqmUSD);
    const safePrice =
      Number.isFinite(prevPrice) && prevPrice > 0 ? Math.round(prevPrice) : base.pricePerSqmUSD;
    overrides[key] = {
      ...base,
      ...prev,
      city: base.city,
      country: base.country,
      countryCode: base.countryCode,
      countryIso3: base.countryIso3,
      pricePerSqmUSD: safePrice,
      source: prev.source || base.source,
      sourceName: prev.sourceName || prev.source || base.sourceName,
      sourceUrl: prev.sourceUrl || base.sourceUrl,
      lastUpdated: cleanDate,
      sourceDate: cleanDate,
      stale: false,
      status: 'Live',
      confidence: prev.confidence === 'Estimated' ? 'Estimated' : 'Verified',
    };
    updatedCount += 1;
  }

  await withRedis(async (redis) => {
    await redis.set(LIVE_CITY_BENCHMARKS_KEY, JSON.stringify(overrides));
    const verify = await redis.get<string>(LIVE_CITY_BENCHMARKS_KEY);
    if (!verify) {
      throw new Error('Failed to verify refreshed benchmarks in Redis');
    }
  });

  const benchmarks = await getLiveCityBenchmarksFromDb();
  return { count: updatedCount, date: cleanDate, benchmarks };
}

export async function getAiResearchQueueFromDb(): Promise<AiResearchQueueItem[]> {
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(AI_RESEARCH_QUEUE_KEY);
      const parsed = safeParseJson<AiResearchQueueItem[]>(raw);
      return Array.isArray(parsed) ? parsed : [];
    });
  } catch {
    return [];
  }
}

export async function saveAiResearchQueueToDb(items: AiResearchQueueItem[]): Promise<AiResearchQueueItem[]> {
  const safe = Array.isArray(items) ? items.slice(0, 30) : [];
  await withRedis(async (redis) => {
    await redis.set(AI_RESEARCH_QUEUE_KEY, JSON.stringify(safe));
  });
  return safe;
}

export async function getAiResearchMetaFromDb(): Promise<AiResearchMetaRecord> {
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(AI_RESEARCH_META_KEY);
      const parsed = safeParseJson<Partial<AiResearchMetaRecord>>(raw);
      return {
        lastAttemptAt: Number(parsed?.lastAttemptAt || 0),
        lastSuccessAt: Number(parsed?.lastSuccessAt || 0),
        lastLawCheckAt: Number(parsed?.lastLawCheckAt || 0),
        unavailable: Boolean(parsed?.unavailable),
        statusMessage:
          typeof parsed?.statusMessage === 'string' && parsed.statusMessage
            ? parsed.statusMessage
            : `Verified benchmarks as of ${BENCHMARK_SOURCE_DATE}`,
      };
    });
  } catch {
    return {
      lastAttemptAt: 0,
      lastSuccessAt: 0,
      lastLawCheckAt: 0,
      unavailable: false,
      statusMessage: `Verified benchmarks as of ${BENCHMARK_SOURCE_DATE}`,
    };
  }
}

export async function saveAiResearchMetaToDb(
  patch: Partial<AiResearchMetaRecord>
): Promise<AiResearchMetaRecord> {
  const prev = await getAiResearchMetaFromDb();
  const next: AiResearchMetaRecord = { ...prev, ...patch };
  await withRedis(async (redis) => {
    await redis.set(AI_RESEARCH_META_KEY, JSON.stringify(next));
  });
  return next;
}

export async function getSearchedCityEstimateFromDb(
  rawCity: string
): Promise<SearchedCityEstimateRecord | null> {
  const slug = normalizeBenchmarkText(rawCity).replace(/[^a-z0-9]+/g, '_');
  if (!slug) return null;
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(`aqari:city_estimates:v1:${slug}`);
      const parsed = safeParseJson<SearchedCityEstimateRecord>(raw);
      if (!parsed || !parsed.city) return null;
      return { ...parsed, cached: true };
    });
  } catch {
    return null;
  }
}

export async function saveSearchedCityEstimateInDb(
  rawCity: string,
  estimate: SearchedCityEstimateRecord
): Promise<SearchedCityEstimateRecord> {
  const slug = normalizeBenchmarkText(rawCity).replace(/[^a-z0-9]+/g, '_');
  if (slug) {
    await withRedis(async (redis) => {
      await redis.set(`aqari:city_estimates:v1:${slug}`, JSON.stringify(estimate), {
        ex: 7 * 24 * 60 * 60, // 7 days cache
      });
    }).catch(() => {});
  }
  return estimate;
}

export interface AppNotificationRecord {
  id: string;
  user_email: string;
  type: string;
  title: string;
  body: string;
  link: string;
  important?: boolean;
  is_read: boolean;
  created_at: string;
}

const NOTIFY_MAX_PER_BUCKET = 200;

function getNotifyBucketKey(rawEmail: string): string {
  const norm = normalizeEmail(rawEmail);
  if (!norm || norm === 'all' || norm === '*') {
    return 'aqari:notifications:v1:all';
  }
  return `aqari:notifications:v1:user:${norm}`;
}

const ADMIN_ONLY_NOTIFY_EMAIL = 'loomorastudios@gmail.com';
const ADMIN_ONLY_NOTIFY_TYPES = new Set([
  'benchmark_overdue',
  'benchmark_update',
  'security',
  'security_audit',
  'system_alert',
  'admin_alert',
]);

export function isAdminOnlyNotification(n: Partial<AppNotificationRecord> | null | undefined): boolean {
  if (!n) return false;
  const typ = String(n.type || '').trim().toLowerCase();
  if (ADMIN_ONLY_NOTIFY_TYPES.has(typ)) return true;
  const title = String(n.title || '').toLowerCase();
  const body = String(n.body || '').toLowerCase();
  if (
    title.includes('benchmark update overdue') ||
    title.includes('security audit') ||
    body.includes('benchmarks overdue') ||
    body.includes('next update in 7 days on')
  ) {
    return true;
  }
  return false;
}

export async function createNotificationInDb(input: {
  user_email: string;
  type?: string;
  title: string;
  body?: string;
  link?: string;
  important?: boolean;
  dedupeKey?: string;
}): Promise<AppNotificationRecord & { deduped?: boolean }> {
  const rawType = String(input.type || 'info').trim() || 'info';
  const rawTarget = String(input.user_email || '').trim().toLowerCase();
  const forceAdminOnly = isAdminOnlyNotification({
    type: rawType,
    title: input.title,
    body: input.body,
  });
  const targetEmail = forceAdminOnly
    ? ADMIN_ONLY_NOTIFY_EMAIL
    : !rawTarget || rawTarget === 'all' || rawTarget === '*'
    ? 'all'
    : normalizeEmail(rawTarget);
  const isImportant =
    input.important !== undefined
      ? Boolean(input.important)
      : rawType === 'payment_link' || rawType === 'enterprise_payment';
  const record: AppNotificationRecord = {
    id: `ntf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    user_email: targetEmail,
    type: rawType,
    title: String(input.title || '').trim(),
    body: String(input.body || '').trim(),
    link: String(input.link || '/').trim() || '/',
    important: isImportant,
    is_read: false,
    created_at: new Date().toISOString(),
  };

  const cleanDedupe = String(input.dedupeKey || '').trim();
  let wasDeduped = false;

  await withRedis(async (redis) => {
    if (cleanDedupe) {
      const dedupeRedisKey = `aqari:notifications:v1:dedupe:${cleanDedupe}`;
      const claimed = await redis.set(dedupeRedisKey, record.id, {
        nx: true,
        ex: 60 * 24 * 60 * 60,
      });
      if (!claimed) {
        wasDeduped = true;
        return;
      }
    }
    const bucketKey = getNotifyBucketKey(targetEmail);
    const raw = await redis.get<string>(bucketKey);
    const existing = safeParseJson<AppNotificationRecord[]>(raw);
    const list = Array.isArray(existing) ? existing : [];
    const next = [record, ...list].slice(0, NOTIFY_MAX_PER_BUCKET);
    await redis.set(bucketKey, JSON.stringify(next));
    await redis.set(`aqari:notifications:v1:id:${record.id}`, targetEmail, {
      ex: 90 * 24 * 60 * 60,
    });
  });

  return wasDeduped ? { ...record, deduped: true } : record;
}

export async function getNotificationsFromDb(params: {
  email: string;
  page?: number;
  limit?: number;
}): Promise<{
  notifications: AppNotificationRecord[];
  unreadCount: number;
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}> {
  const normEmail = normalizeEmail(params.email || '');
  const isAdminViewer = normEmail === ADMIN_ONLY_NOTIFY_EMAIL;
  const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 100);
  const page = Math.max(Number(params.page) || 1, 1);

  return withRedis(async (redis) => {
    const [rawUser, rawAll, rawReadAll] = await Promise.all([
      normEmail ? redis.get<string>(getNotifyBucketKey(normEmail)) : Promise.resolve(null),
      redis.get<string>(getNotifyBucketKey('all')),
      normEmail ? redis.get<string>(`aqari:notifications:v1:read_all:${normEmail}`) : Promise.resolve(null),
    ]);

    const userList = safeParseJson<AppNotificationRecord[]>(rawUser);
    const allList = safeParseJson<AppNotificationRecord[]>(rawAll);
    const readAllIds = new Set<string>(
      Array.isArray(safeParseJson<string[]>(rawReadAll))
        ? (safeParseJson<string[]>(rawReadAll) as string[])
        : []
    );

    const rawCombined: AppNotificationRecord[] = [
      ...(Array.isArray(userList) ? userList : []),
      ...(Array.isArray(allList)
        ? allList.map((item) => ({
            ...item,
            is_read: Boolean(item.is_read || readAllIds.has(item.id)),
          }))
        : []),
    ];

    // Never leak admin-only benchmark/security/system alerts to non-admin users
    const combined = isAdminViewer
      ? rawCombined
      : rawCombined.filter((n) => !isAdminOnlyNotification(n));

    combined.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const total = combined.length;
    const unreadCount = combined.filter((n) => !n.is_read).length;
    const start = (page - 1) * limit;
    const slice = combined.slice(start, start + limit);

    return {
      notifications: slice,
      unreadCount,
      total,
      page,
      limit,
      hasMore: start + slice.length < total,
    };
  });
}

export async function markNotificationReadInDb(params: {
  id: string;
  email?: string;
}): Promise<{ ok: boolean; notification: AppNotificationRecord | null }> {
  const id = String(params.id || '').trim();
  if (!id) return { ok: false, notification: null };

  return withRedis(async (redis) => {
    const ownerRaw = await redis.get<string>(`aqari:notifications:v1:id:${id}`);
    const owner = String(ownerRaw || params.email || '').trim().toLowerCase();

    // Check broadcast bucket first if owner is 'all'
    if (owner === 'all') {
      const userEmail = normalizeEmail(params.email || '');
      if (userEmail) {
        const readAllKey = `aqari:notifications:v1:read_all:${userEmail}`;
        const rawReadAll = await redis.get<string>(readAllKey);
        const ids = Array.isArray(safeParseJson<string[]>(rawReadAll))
          ? (safeParseJson<string[]>(rawReadAll) as string[])
          : [];
        if (!ids.includes(id)) {
          await redis.set(readAllKey, JSON.stringify([id, ...ids].slice(0, 500)));
        }
      }
      const rawAll = await redis.get<string>(getNotifyBucketKey('all'));
      const allList = Array.isArray(safeParseJson<AppNotificationRecord[]>(rawAll))
        ? (safeParseJson<AppNotificationRecord[]>(rawAll) as AppNotificationRecord[])
        : [];
      const found = allList.find((n) => n.id === id) || null;
      return { ok: Boolean(found), notification: found ? { ...found, is_read: true } : null };
    }

    const candidates = [owner, normalizeEmail(params.email || '')].filter(Boolean);
    for (const bucketEmail of Array.from(new Set(candidates))) {
      const bucketKey = getNotifyBucketKey(bucketEmail);
      const raw = await redis.get<string>(bucketKey);
      const list = safeParseJson<AppNotificationRecord[]>(raw);
      if (!Array.isArray(list)) continue;
      let updatedItem: AppNotificationRecord | null = null;
      const next = list.map((item) => {
        if (item.id === id) {
          updatedItem = { ...item, is_read: true };
          return updatedItem;
        }
        return item;
      });
      if (updatedItem) {
        await redis.set(bucketKey, JSON.stringify(next));
        return { ok: true, notification: updatedItem };
      }
    }

    return { ok: false, notification: null };
  });
}

export async function markAllNotificationsReadInDb(rawEmail: string): Promise<{
  ok: boolean;
  updatedCount: number;
}> {
  const normEmail = normalizeEmail(rawEmail || '');
  if (!normEmail) return { ok: false, updatedCount: 0 };

  return withRedis(async (redis) => {
    let updatedCount = 0;

    // 1. Mark user bucket
    const userKey = getNotifyBucketKey(normEmail);
    const rawUser = await redis.get<string>(userKey);
    const userList = safeParseJson<AppNotificationRecord[]>(rawUser);
    if (Array.isArray(userList) && userList.length > 0) {
      const next = userList.map((n) => {
        if (!n.is_read) updatedCount += 1;
        return { ...n, is_read: true };
      });
      await redis.set(userKey, JSON.stringify(next));
    }

    // 2. Mark broadcast IDs read for this user
    const rawAll = await redis.get<string>(getNotifyBucketKey('all'));
    const allList = safeParseJson<AppNotificationRecord[]>(rawAll);
    if (Array.isArray(allList) && allList.length > 0) {
      const readAllKey = `aqari:notifications:v1:read_all:${normEmail}`;
      const rawReadAll = await redis.get<string>(readAllKey);
      const existingIds = new Set<string>(
        Array.isArray(safeParseJson<string[]>(rawReadAll))
          ? (safeParseJson<string[]>(rawReadAll) as string[])
          : []
      );
      for (const item of allList) {
        if (!existingIds.has(item.id)) {
          existingIds.add(item.id);
          updatedCount += 1;
        }
      }
      await redis.set(readAllKey, JSON.stringify(Array.from(existingIds).slice(0, 500)));
    }

    return { ok: true, updatedCount };
  });
}

export interface StoredPushSubscription {
  email: string;
  client_id?: string | null;
  device?: string | null;
  subscription: any;
  updated_at: string;
}

export async function savePushSubscriptionInDb(
  rawEmail: string,
  subscription: any,
  meta?: { client_id?: string | null; device?: string | null }
): Promise<StoredPushSubscription> {
  const email = normalizeEmail(rawEmail || '');
  const record: StoredPushSubscription = {
    email,
    client_id: meta?.client_id ? String(meta.client_id).trim() : null,
    device: meta?.device ? String(meta.device).slice(0, 160) : null,
    subscription,
    updated_at: new Date().toISOString(),
  };
  await withRedis(async (redis) => {
    const key = `aqari:push_subs:v1:${email}`;
    const raw = await redis.get<string>(key);
    const parsed = safeParseJson<StoredPushSubscription[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const endpoint = String(subscription?.endpoint || '');
    const filtered = endpoint
      ? list.filter((s) => String(s?.subscription?.endpoint || '') !== endpoint)
      : list;
    await redis.set(key, JSON.stringify([record, ...filtered].slice(0, 12)), {
      ex: 180 * 24 * 60 * 60,
    });
  });
  return record;
}

export async function removePushSubscriptionFromDb(
  rawEmail: string,
  endpoint: string
): Promise<number> {
  const email = normalizeEmail(rawEmail || '');
  const targetEndpoint = String(endpoint || '').trim();
  if (!email || !targetEndpoint) return 0;
  try {
    return await withRedis(async (redis) => {
      const key = `aqari:push_subs:v1:${email}`;
      const raw = await redis.get<string>(key);
      const parsed = safeParseJson<StoredPushSubscription[]>(raw);
      const list = Array.isArray(parsed) ? parsed : [];
      const filtered = list.filter((s) => String(s?.subscription?.endpoint || '') !== targetEndpoint);
      const removed = list.length - filtered.length;
      if (removed > 0) {
        await redis.set(key, JSON.stringify(filtered), { ex: 180 * 24 * 60 * 60 });
      }
      return removed;
    });
  } catch {
    return 0;
  }
}

export async function claimPushEventDedupeKey(
  dedupeKey: string,
  ttlSeconds = 7 * 24 * 60 * 60
): Promise<boolean> {
  const cleanKey = String(dedupeKey || '').trim().slice(0, 240);
  if (!cleanKey) return true;
  try {
    return await withRedis(async (redis) => {
      const res = await redis.set(`aqari:push_dedupe:v1:${cleanKey}`, '1', {
        nx: true,
        ex: Math.max(60, ttlSeconds),
      });
      return res === 'OK';
    });
  } catch {
    // Allow push to proceed if dedupe check fails transiently
    return true;
  }
}

export async function getPushSubscriptionsFromDb(
  rawEmail: string
): Promise<StoredPushSubscription[]> {
  const email = normalizeEmail(rawEmail || '');
  if (!email) return [];
  try {
    return await withRedis(async (redis) => {
      const raw = await redis.get<string>(`aqari:push_subs:v1:${email}`);
      const parsed = safeParseJson<StoredPushSubscription[]>(raw);
      return Array.isArray(parsed) ? parsed : [];
    });
  } catch {
    return [];
  }
}

export interface LastPushResultRecord {
  ok: boolean;
  configured: boolean;
  targetEmail: string;
  title?: string;
  subscriptionCount: number;
  sent: number;
  removed: number;
  failed: number;
  statusCode?: number | null;
  error?: string | null;
  timestamp: string;
}

const LAST_PUSH_RESULT_KEY = 'aqari:last_push_result:v1';
let lastPushResultMemory: LastPushResultRecord | null = null;

export async function saveLastPushResultInDb(record: LastPushResultRecord): Promise<void> {
  lastPushResultMemory = record;
  try {
    await withRedis(async (redis) => {
      await redis.set(LAST_PUSH_RESULT_KEY, JSON.stringify(record), {
        ex: 90 * 24 * 60 * 60,
      });
    });
  } catch {
    // Keep memory copy if Redis is transiently unavailable
  }
}

export async function getLastPushResultFromDb(): Promise<LastPushResultRecord | null> {
  try {
    const stored = await withRedis(async (redis) => {
      const raw = await redis.get<string>(LAST_PUSH_RESULT_KEY);
      return safeParseJson<LastPushResultRecord>(raw);
    });
    if (stored && stored.timestamp) return stored;
  } catch {
    // Fall back to memory copy
  }
  return lastPushResultMemory;
}

export async function getPushSubscriptionSummaryFromDb(): Promise<{
  totalUsersWithSubscriptions: number;
  totalSubscriptionCount: number;
  byEmail: Array<{ email: string; count: number; latestDevice: string | null; updatedAt: string | null }>;
}> {
  try {
    return await withRedis(async (redis) => {
      const keys = (await (redis as any).keys?.('aqari:push_subs:v1:*')) || [];
      if (!Array.isArray(keys) || keys.length === 0) {
        return { totalUsersWithSubscriptions: 0, totalSubscriptionCount: 0, byEmail: [] };
      }
      const byEmail: Array<{ email: string; count: number; latestDevice: string | null; updatedAt: string | null }> = [];
      let totalSubscriptionCount = 0;
      for (const key of keys.slice(0, 200)) {
        const raw = await redis.get<string>(String(key));
        const parsed = safeParseJson<StoredPushSubscription[]>(raw);
        const list = Array.isArray(parsed) ? parsed : [];
        const valid = list.filter((record) => {
          const ep = String(record?.subscription?.endpoint || '').trim();
          return Boolean(ep && /^https:\/\//i.test(ep) && record?.subscription?.keys?.p256dh && record?.subscription?.keys?.auth);
        });
        if (valid.length > 0) {
          const email = String(key).replace(/^aqari:push_subs:v1:/, '');
          totalSubscriptionCount += valid.length;
          byEmail.push({
            email,
            count: valid.length,
            latestDevice: valid[0]?.device || null,
            updatedAt: valid[0]?.updated_at || null,
          });
        }
      }
      return {
        totalUsersWithSubscriptions: byEmail.length,
        totalSubscriptionCount,
        byEmail,
      };
    });
  } catch {
    return { totalUsersWithSubscriptions: 0, totalSubscriptionCount: 0, byEmail: [] };
  }
}

// =========================================================================
// UNIFIED ORDERS, DISCOUNTS, BENCHMARK CHANGELOG, AUDIT REPORTS, FEATURE USAGE
// =========================================================================

const ORDERS_LEDGER_KEY = 'aqari:orders_ledger:v1';
const DISCOUNTS_LIST_KEY = 'aqari:discounts:v1';
const BENCHMARK_CHANGELOG_KEY = 'aqari:benchmark_changelog:v1';
const AUDIT_REPORTS_LIST_KEY = 'aqari:audit_reports:v1';

export interface UnifiedOrderRecord {
  txn_id: string;
  email: string;
  name: string;
  plan: string;
  amount: number;
  currency?: string;
  pieces: number;
  date: string;
  source: 'Paddle Webhook' | 'Manual' | 'Custom';
  status: string;
  activated_by: string;
  discount_code?: string | null;
}

export async function hasOrderTxnInDb(rawTxnId: string): Promise<boolean> {
  const txnId = String(rawTxnId || '').trim().toLowerCase();
  if (!txnId) return false;
  const list = await getOrdersListFromDb(1000).catch(() => []);
  return list.some((o) => String(o.txn_id || '').trim().toLowerCase() === txnId);
}

export async function appendOrderRecordToDb(order: UnifiedOrderRecord): Promise<{ ok: boolean; duplicate?: boolean; order?: UnifiedOrderRecord }> {
  const txnId = String(order.txn_id || '').trim();
  if (!txnId) return { ok: false };
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(ORDERS_LEDGER_KEY, 0, 999);
    const parsed = (Array.isArray(rawItems) ? rawItems : [])
      .map((x) => safeParseJson<UnifiedOrderRecord>(x))
      .filter((x): x is UnifiedOrderRecord => Boolean(x && x.txn_id));
    if (parsed.some((x) => x.txn_id.toLowerCase() === txnId.toLowerCase())) {
      return { ok: false, duplicate: true };
    }
    const clean: UnifiedOrderRecord = {
      txn_id: txnId,
      email: normalizeEmail(order.email),
      name: String(order.name || order.email.split('@')[0] || 'Client').slice(0, 120),
      plan: String(order.plan || 'Starter'),
      amount: Math.round((Number(order.amount) || 0) * 100) / 100,
      currency: String(order.currency || 'USD').toUpperCase(),
      pieces: Math.max(0, Number(order.pieces) || 0),
      date: order.date || new Date().toISOString(),
      source: order.source,
      status: String(order.status || 'completed'),
      activated_by: String(order.activated_by || 'system'),
      discount_code: order.discount_code || null,
    };
    const tx = redis.multi();
    tx.lpush(ORDERS_LEDGER_KEY, JSON.stringify(clean));
    tx.ltrim(ORDERS_LEDGER_KEY, 0, 999);
    await tx.exec();
    return { ok: true, order: clean };
  });
}

export async function getOrdersListFromDb(limit = 300): Promise<UnifiedOrderRecord[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(Number(limit) || 300)));
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(ORDERS_LEDGER_KEY, 0, safeLimit - 1);
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((x) => safeParseJson<UnifiedOrderRecord>(x))
      .filter((x): x is UnifiedOrderRecord => Boolean(x && x.txn_id))
      .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''))
      .slice(0, safeLimit);
  });
}

export interface DiscountRecord {
  id: string;
  paddle_discount_id?: string | null;
  code: string;
  type: 'percent' | 'flat';
  amount: number;
  expires: string | null;
  max_uses: number | null;
  used_count: number;
  plan: string | null;
  active: boolean;
  created_at: string;
  created_by: string;
}

export async function getDiscountsListFromDb(): Promise<DiscountRecord[]> {
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(DISCOUNTS_LIST_KEY);
    const parsed = safeParseJson<DiscountRecord[]>(raw);
    return Array.isArray(parsed) ? parsed : [];
  });
}

export async function saveDiscountRecordToDb(record: DiscountRecord): Promise<DiscountRecord> {
  await withRedis(async (redis) => {
    const raw = await redis.get<string>(DISCOUNTS_LIST_KEY);
    const parsed = safeParseJson<DiscountRecord[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const filtered = list.filter((d) => d.id !== record.id && d.code.toUpperCase() !== record.code.toUpperCase());
    await redis.set(DISCOUNTS_LIST_KEY, JSON.stringify([record, ...filtered].slice(0, 200)));
  });
  return record;
}

export async function updateDiscountRecordInDb(
  codeOrId: string,
  patch: Partial<DiscountRecord>
): Promise<DiscountRecord | null> {
  const key = String(codeOrId || '').trim().toUpperCase();
  if (!key) return null;
  let updated: DiscountRecord | null = null;
  await withRedis(async (redis) => {
    const raw = await redis.get<string>(DISCOUNTS_LIST_KEY);
    const parsed = safeParseJson<DiscountRecord[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const next = list.map((d) => {
      if (d.id.toUpperCase() === key || d.code.toUpperCase() === key || String(d.paddle_discount_id || '').toUpperCase() === key) {
        updated = { ...d, ...patch };
        return updated;
      }
      return d;
    });
    if (updated) {
      await redis.set(DISCOUNTS_LIST_KEY, JSON.stringify(next));
    }
  });
  return updated;
}

export async function deleteDiscountRecordFromDb(codeOrId: string): Promise<DiscountRecord | null> {
  const key = String(codeOrId || '').trim().toUpperCase();
  if (!key) return null;
  let removed: DiscountRecord | null = null;
  await withRedis(async (redis) => {
    const raw = await redis.get<string>(DISCOUNTS_LIST_KEY);
    const parsed = safeParseJson<DiscountRecord[]>(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const next = list.filter((d) => {
      const match =
        d.id.toUpperCase() === key ||
        d.code.toUpperCase() === key ||
        String(d.paddle_discount_id || '').toUpperCase() === key;
      if (match && !removed) removed = d;
      return !match;
    });
    if (removed) {
      await redis.set(DISCOUNTS_LIST_KEY, JSON.stringify(next));
    }
  });
  return removed;
}

export interface BenchmarkChangeLogEntry {
  id: string;
  city: string;
  field: string;
  old: any;
  new: any;
  source: string;
  date: string;
}

export async function appendBenchmarkChangeLogToDb(entry: Omit<BenchmarkChangeLogEntry, 'id'>): Promise<BenchmarkChangeLogEntry> {
  const record: BenchmarkChangeLogEntry = {
    id: `bcl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    date: entry.date || new Date().toISOString(),
  };
  await withRedis(async (redis) => {
    const tx = redis.multi();
    tx.lpush(BENCHMARK_CHANGELOG_KEY, JSON.stringify(record));
    tx.ltrim(BENCHMARK_CHANGELOG_KEY, 0, 499);
    await tx.exec();
  });
  return record;
}

export async function getBenchmarkChangeLogFromDb(limit = 100): Promise<BenchmarkChangeLogEntry[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)));
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(BENCHMARK_CHANGELOG_KEY, 0, safeLimit - 1);
    return (Array.isArray(rawItems) ? rawItems : [])
      .map((x) => safeParseJson<BenchmarkChangeLogEntry>(x))
      .filter((x): x is BenchmarkChangeLogEntry => Boolean(x && x.id));
  });
}

export interface FullAuditReportRecord {
  id: string;
  created_at?: string;
  started_at: string;
  finished_at: string;
  summary: { total: number; pass: number; warn: number; fail: number };
  checks: Array<{ name: string; category: 'internal' | 'external'; status: 'pass' | 'fail' | 'warn'; details: string; ms: number }>;
  failed_checks?: string[];
  failed_details?: Array<{ name: string; details: string }>;
  warn_checks?: string[];
  triggered_by: string;
  seen_at?: string | null;
  hidden_from_security?: boolean;
}

export async function getLastDailyAuditRunAtFromDb(): Promise<string | null> {
  try {
    return await withRedis(async (redis) => {
      const val = await redis.get<string>(LAST_DAILY_AUDIT_RUN_KEY);
      return typeof val === 'string' && val.trim() ? val.trim() : null;
    });
  } catch {
    return null;
  }
}

export async function saveLastDailyAuditRunAtToDb(iso: string): Promise<void> {
  const safeIso = Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso)).toISOString() : new Date().toISOString();
  await withRedis(async (redis) => {
    await redis.set(LAST_DAILY_AUDIT_RUN_KEY, safeIso);
  });
}

export async function getSecuritySeenStateFromDb(): Promise<{ seenIds: Set<string>; seenBeforeMs: number }> {
  try {
    return await withRedis(async (redis) => {
      const [rawIds, rawBefore] = await Promise.all([
        redis.smembers(SECURITY_SEEN_IDS_KEY),
        redis.get<string>(SECURITY_SEEN_BEFORE_KEY),
      ]);
      const seenIds = new Set<string>(Array.isArray(rawIds) ? rawIds.map((x) => String(x)) : []);
      const seenBeforeMs = rawBefore && Number.isFinite(Date.parse(rawBefore)) ? Date.parse(rawBefore) : 0;
      return { seenIds, seenBeforeMs };
    });
  } catch {
    return { seenIds: new Set<string>(), seenBeforeMs: 0 };
  }
}

export async function saveAuditReportToDb(report: FullAuditReportRecord): Promise<FullAuditReportRecord> {
  const normalized: FullAuditReportRecord = {
    ...report,
    created_at: report.created_at || report.finished_at || new Date().toISOString(),
    seen_at: report.seen_at ?? null,
    hidden_from_security: Boolean(report.hidden_from_security),
  };
  await withRedis(async (redis) => {
    const serialized = JSON.stringify(normalized);
    const tx = redis.multi();
    tx.set(`aqari:audit_report:${normalized.id}`, serialized);
    tx.lpush(AUDIT_REPORTS_LIST_KEY, serialized);
    tx.ltrim(AUDIT_REPORTS_LIST_KEY, 0, 99);
    await tx.exec();
  });
  return normalized;
}

export async function getAuditReportsFromDb(limit = 50): Promise<FullAuditReportRecord[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
  return withRedis(async (redis) => {
    const [rawItems, seenMembersRaw] = await Promise.all([
      redis.lrange(AUDIT_REPORTS_LIST_KEY, 0, safeLimit - 1),
      redis.smembers(SECURITY_SEEN_IDS_KEY).catch(() => []),
    ]);
    const seenIds = new Set<string>(
      Array.isArray(seenMembersRaw) ? seenMembersRaw.map((x) => String(x || '').trim()).filter(Boolean) : []
    );
    const reports = (Array.isArray(rawItems) ? rawItems : [])
      .map((x) => safeParseJson<FullAuditReportRecord>(x))
      .filter((x): x is FullAuditReportRecord => Boolean(x && x.id));
    if (reports.length === 0) return [];
    const dismissedKeys = reports.map((r) => `aqari:audit_report_dismissed:${r.id}`);
    const dismissedVals = await redis.mget<string[]>(...dismissedKeys).catch(() => []);
    return reports.map((r, idx) => {
      const dismissedIso = dismissedVals?.[idx] ? String(dismissedVals[idx]) : null;
      const isSeen = Boolean(r.seen_at || r.hidden_from_security || seenIds.has(r.id) || dismissedIso);
      return {
        ...r,
        created_at: r.created_at || r.finished_at || r.started_at,
        seen_at: r.seen_at || dismissedIso || null,
        hidden_from_security: isSeen,
      };
    });
  });
}

export async function markAuditReportSeenInDb(
  reportId: string
): Promise<{ updated: boolean; alreadyDismissed: boolean; seen_at: string }> {
  const target = String(reportId || '').trim();
  const nowIso = new Date().toISOString();
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(AUDIT_REPORTS_LIST_KEY, 0, 99);
    const list = (Array.isArray(rawItems) ? rawItems : [])
      .map((x) => safeParseJson<FullAuditReportRecord>(x))
      .filter((x): x is FullAuditReportRecord => Boolean(x && x.id));
    let changed = false;
    let alreadyDismissed = false;

    if (target && target !== 'all') {
      const existingDismissed = await redis.get<string>(`aqari:audit_report_dismissed:${target}`).catch(() => null);
      if (existingDismissed) {
        alreadyDismissed = true;
      }
      const existingReportRaw = await redis.get<string>(`aqari:audit_report:${target}`).catch(() => null);
      const existingReport = safeParseJson<FullAuditReportRecord>(existingReportRaw);
      if (existingReport) {
        const seenVal = existingReport.seen_at || existingDismissed || nowIso;
        await redis.set(
          `aqari:audit_report:${target}`,
          JSON.stringify({ ...existingReport, seen_at: seenVal, hidden_from_security: true })
        );
      }
    }

    const next = list.map((r) => {
      if (!target || target === 'all' || r.id === target) {
        if (!r.seen_at || !r.hidden_from_security) {
          changed = true;
          return { ...r, seen_at: r.seen_at || nowIso, hidden_from_security: true };
        }
        alreadyDismissed = true;
      }
      return r;
    });
    if (changed) {
      const tx = redis.multi();
      tx.del(AUDIT_REPORTS_LIST_KEY);
      for (let i = next.length - 1; i >= 0; i--) {
        tx.lpush(AUDIT_REPORTS_LIST_KEY, JSON.stringify(next[i]));
      }
      await tx.exec();
    }
    // Permanently track dismissed IDs in Redis so dismiss is always idempotent (200, never 404)
    if (!target || target === 'all') {
      await redis.set(SECURITY_SEEN_BEFORE_KEY, nowIso);
      for (const r of list) {
        await redis.sadd(SECURITY_SEEN_IDS_KEY, r.id);
        await redis.set(`aqari:audit_report_dismissed:${r.id}`, r.seen_at || nowIso);
      }
      changed = true;
    } else {
      await redis.sadd(SECURITY_SEEN_IDS_KEY, target);
      if (!alreadyDismissed) {
        await redis.set(`aqari:audit_report_dismissed:${target}`, nowIso);
        changed = true;
      }
    }
    return { updated: changed, alreadyDismissed, seen_at: nowIso };
  });
}

export async function clearClientMaintenanceNotificationsInDb(): Promise<number> {
  return withRedis(async (redis) => {
    const key = 'aqari:notifications:v1:all';
    const rawItems = await redis.lrange(key, 0, 499);
    if (!Array.isArray(rawItems) || rawItems.length === 0) return 0;
    const kept: string[] = [];
    let removed = 0;
    for (const item of rawItems) {
      const parsed = safeParseJson<any>(item);
      if (parsed && String(parsed.type || '') === 'maintenance_update') {
        removed += 1;
      } else if (item) {
        kept.push(typeof item === 'string' ? item : JSON.stringify(item));
      }
    }
    if (removed > 0) {
      const tx = redis.multi();
      tx.del(key);
      for (let i = kept.length - 1; i >= 0; i--) {
        tx.lpush(key, kept[i]);
      }
      await tx.exec();
    }
    return removed;
  });
}

export const TRACKED_FEATURES = [
  'Dashboard',
  'Analyze',
  'Image/PDF',
  'Studio',
  'Deal Finder',
  'Market Forecast',
  'Due Diligence',
  'Portfolio Optimizer',
  'Institutional Advisor',
  'Scenario Comparator',
  'Enterprise Workspace',
  'Saved Analyses',
  'Portfolio',
] as const;

export type TrackedFeatureKey = (typeof TRACKED_FEATURES)[number];

export interface UserFeatureUsageMap {
  day: string;
  daily: Record<string, number>;
  total: Record<string, number>;
  dailySum: number;
  totalSum: number;
  updated_at: string;
}

function emptyFeatureCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of TRACKED_FEATURES) out[f] = 0;
  return out;
}

export async function getUserFeatureUsageFromDb(rawEmail: string): Promise<UserFeatureUsageMap> {
  const email = normalizeEmail(rawEmail);
  const today = new Date().toISOString().slice(0, 10);
  const fallback: UserFeatureUsageMap = {
    day: today,
    daily: emptyFeatureCounts(),
    total: emptyFeatureCounts(),
    dailySum: 0,
    totalSum: 0,
    updated_at: new Date().toISOString(),
  };
  if (!email) return fallback;
  return withRedis(async (redis) => {
    const raw = await redis.get<string>(`aqari:feature_usage:${email}`);
    const parsed = safeParseJson<UserFeatureUsageMap>(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const isToday = parsed.day === today;
    const total = { ...emptyFeatureCounts(), ...(parsed.total || {}) };
    const daily = isToday ? { ...emptyFeatureCounts(), ...(parsed.daily || {}) } : emptyFeatureCounts();
    return {
      day: today,
      daily,
      total,
      dailySum: Object.values(daily).reduce((a, b) => a + (Number(b) || 0), 0),
      totalSum: Object.values(total).reduce((a, b) => a + (Number(b) || 0), 0),
      updated_at: parsed.updated_at || new Date().toISOString(),
    };
  });
}

export async function incrementUserFeatureUsageInDb(
  rawEmail: string,
  feature: string
): Promise<UserFeatureUsageMap> {
  const email = normalizeEmail(rawEmail);
  const match = TRACKED_FEATURES.find((f) => f.toLowerCase() === String(feature || '').trim().toLowerCase());
  const keyName = match || String(feature || '').trim();
  const current = await getUserFeatureUsageFromDb(email);
  if (!email || !keyName) return current;
  current.total[keyName] = (Number(current.total[keyName]) || 0) + 1;
  current.daily[keyName] = (Number(current.daily[keyName]) || 0) + 1;
  current.dailySum = Object.values(current.daily).reduce((a, b) => a + (Number(b) || 0), 0);
  current.totalSum = Object.values(current.total).reduce((a, b) => a + (Number(b) || 0), 0);
  current.updated_at = new Date().toISOString();
  await withRedis(async (redis) => {
    await redis.set(`aqari:feature_usage:${email}`, JSON.stringify(current));
  });
  return current;
}

// =========================================================================
// 14. SERVER-SIDE ISSUE REPORTS PERSISTENCE (darzoniq:issue_reports:v1)
// =========================================================================

export interface IssueReportRecord {
  id: string;
  email: string;
  name: string;
  plan: string;
  description: string;
  status: 'open' | 'resolved';
  reportedAt: string;
  reportedAtMs: number;
  resolvedAt: string | null;
  resolvedAtMs: number | null;
  resolvedBy: string | null;
  successfulAnalyses: number;
}

const ISSUE_REPORTS_LIST_KEY = 'darzoniq:issue_reports:v1';

export async function saveIssueReportToDb(params: {
  email: string;
  name?: string;
  plan?: string;
  description: string;
  timestampMs?: number;
  successfulAnalyses?: number;
}): Promise<IssueReportRecord> {
  const email = normalizeEmail(params.email);
  const ts = typeof params.timestampMs === 'number' && Number.isFinite(params.timestampMs) ? params.timestampMs : Date.now();
  const record: IssueReportRecord = {
    id: `iss_${ts}_${Math.random().toString(36).slice(2, 7)}`,
    email,
    name: String(params.name || email.split('@')[0] || 'Client').trim(),
    plan: String(params.plan || 'Free').trim(),
    description: String(params.description || '').trim().slice(0, 2000),
    status: 'open',
    reportedAt: new Date(ts).toISOString(),
    reportedAtMs: ts,
    resolvedAt: null,
    resolvedAtMs: null,
    resolvedBy: null,
    successfulAnalyses: Math.max(0, Number(params.successfulAnalyses || 0)),
  };
  await withRedis(async (redis) => {
    await redis.lpush(ISSUE_REPORTS_LIST_KEY, JSON.stringify(record));
    await redis.ltrim(ISSUE_REPORTS_LIST_KEY, 0, 499);
  });
  return record;
}

export async function getIssueReportsFromDb(limit = 200): Promise<IssueReportRecord[]> {
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(ISSUE_REPORTS_LIST_KEY, 0, Math.max(0, limit - 1));
    if (!Array.isArray(rawItems)) return [];
    const out: IssueReportRecord[] = [];
    for (const item of rawItems) {
      const parsed = safeParseJson<IssueReportRecord>(item);
      if (parsed && parsed.email && parsed.description) {
        out.push(parsed);
      }
    }
    return out;
  });
}

export async function markIssueReportResolvedInDb(params: {
  email: string;
  id?: string;
  resolvedBy?: string;
}): Promise<number> {
  const email = normalizeEmail(params.email);
  const targetId = String(params.id || '').trim();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  return withRedis(async (redis) => {
    const rawItems = await redis.lrange(ISSUE_REPORTS_LIST_KEY, 0, 499);
    if (!Array.isArray(rawItems) || rawItems.length === 0) return 0;
    let updatedCount = 0;
    const nextList: string[] = [];
    for (const item of rawItems) {
      const parsed = safeParseJson<IssueReportRecord>(item);
      if (!parsed) continue;
      const matches = targetId ? parsed.id === targetId : normalizeEmail(parsed.email) === email && parsed.status !== 'resolved';
      if (matches) {
        updatedCount += 1;
        nextList.push(
          JSON.stringify({
            ...parsed,
            status: 'resolved',
            resolvedAt: nowIso,
            resolvedAtMs: now,
            resolvedBy: params.resolvedBy || null,
          })
        );
      } else {
        nextList.push(typeof item === 'string' ? item : JSON.stringify(item));
      }
    }
    if (updatedCount > 0) {
      const tx = redis.multi();
      tx.del(ISSUE_REPORTS_LIST_KEY);
      for (let i = nextList.length - 1; i >= 0; i--) {
        tx.lpush(ISSUE_REPORTS_LIST_KEY, nextList[i]);
      }
      await tx.exec();
    }
    return updatedCount;
  });
}



