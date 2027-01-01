// © 2026 Loomora Studios - DARZONIQ TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import { requireAdmin, applyAdminOnlyCors } from '../lib/auth.js';
import {
  StorageUnavailableError,
  getUserFromDb,
  saveUserToDb,
  getOrCreateUserInDb,
  updateServerUserInDb,
  getAllServerUsersFromDb,
  updatePlan,
  savePayment,
  getAllPaymentsFromDb,
  getPricingConfigFromDb,
  savePricingConfigToDb,
  getPricingLogsFromDb,
  getPricingPublicPayloadFromDb,
  getWebhookLogsFromDb,
  getFailedWebhooksFromDb,
  getEmailLogsFromDb,
  appendEmailLogToDb,
  getCancellationLogsFromDb,
  getAnalystThreadFromDb,
  saveAnalystThreadToDb,
  upsertThreadMessageInDb,
  resolveEmailByIdentifierFromDb,
  getAnalystThreadsMapFromDb,
  getWhiteGloveRequestsFromDb,
  saveWhiteGloveRequestsToDb,
  deleteServerUserFromDb,
  logAdminAction,
  getAuditLogsFromDb,
  normalizeEmail,
  hydratePricingConfig,
  getAppSettingsFromDb,
  saveAppSettingsToDb,
  createNotificationInDb,
} from '../lib/serverStore.js';
import { exportAllData } from '../lib/backup.js';
import { calculateUnderwriting, computePortfolioAggregation } from '../lib/underwriting.js';
import {
  PRICING_CONFIG,
  THREE_SIXTY_DAYS_MS,
  BillingPeriod,
  normalizeBillingPeriod,
  getBillingPlanTerms,
} from '../lib/plans.js';
import {
  parseStrictBillingPeriod,
  getMissingServerEnvDiagnostics,
} from '../lib/paddle.js';

async function sendWebPushToUser(params: {
  email: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  dedupeKey?: string;
}): Promise<{ configured: boolean; sent: number; removed: number; failed: number }> {
  try {
    if (!process?.env?.VAPID_PUBLIC_KEY || !process?.env?.VAPID_PRIVATE_KEY) {
      return { configured: false, sent: 0, removed: 0, failed: 0 };
    }
    const mod = await import('../lib/webPush.js');
    return typeof mod?.sendWebPushToUser === 'function'
      ? await mod.sendWebPushToUser(params)
      : { configured: false, sent: 0, removed: 0, failed: 0 };
  } catch (err: any) {
    console.warn('[WebPush] Isolated admin send error:', err?.message || err);
    return { configured: false, sent: 0, removed: 0, failed: 0 };
  }
}

// =========================================================================
// 1. INLINED PLANS, SECURITY & ENV HELPERS (Zero external ../lib imports)
// =========================================================================

type PlanKey = 'free' | 'starter' | 'pro' | 'enterprise' | 'institutional';

const PRODUCTION_URL = 'https://aqari-ai-rho.vercel.app';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_LAUNCH_BADGE = 'LAUNCH OFFER - First 30 institutional seats';
const DEFAULT_LAUNCH_END_DATE_MS = new Date('2026-11-28T23:59:59Z').getTime();
const SESSION_COOKIE_NAME = 'aqari_session';
const EMAIL_FROM = 'DARZONIQ Terminal <onboarding@resend.dev>';
const EMAIL_FROM_ADDRESS = 'onboarding@resend.dev';

const PLANS: Record<
  PlanKey,
  {
    key: PlanKey;
    displayName: 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
    originalPrice: number;
    launchPrice: number;
    analysesLimit: number;
    savedLimit: number;
    features: string[];
  }
> = {
  free: {
    key: 'free',
    displayName: 'FREE',
    originalPrice: PRICING_CONFIG.free.regularPrice,
    launchPrice: PRICING_CONFIG.free.price,
    analysesLimit: PRICING_CONFIG.free.analyses,
    savedLimit: 3,
    features: [
      '3 analyses total (Never expires)',
      'Full metrics: NOI, Cap Rate, Cash Flow, DSCR, 5-Year IRR',
      'Short AI summary + Benchmark comparison',
      'Save to My Analyses (up to 3)',
      'PDF: 1-page Free Preview ("DARZONIQ - Free Preview" watermark)',
      'Paid unlocks: higher quota, full PDF no watermark, Excel export, Sensitivity',
    ],
  },
  starter: {
    key: 'starter',
    displayName: 'STARTER',
    originalPrice: PRICING_CONFIG.starter.regularPrice,
    launchPrice: PRICING_CONFIG.starter.price,
    analysesLimit: PRICING_CONFIG.starter.analyses,
    savedLimit: 30,
    features: [
      '30 analyses / 30 days',
      'Full financial (Cap + NOI + DSCR + CoC + IRR)',
      '5 Image / PDF extractions / mo',
      '3 AI Listings / mo • 5 PDFs / mo',
      'Deal Finder + Forecast Basic',
      'Save 30 analyses',
    ],
  },
  pro: {
    key: 'pro',
    displayName: 'PROFESSIONAL',
    originalPrice: PRICING_CONFIG.professional.regularPrice,
    launchPrice: PRICING_CONFIG.professional.price,
    analysesLimit: PRICING_CONFIG.professional.analyses,
    savedLimit: 2000,
    features: [
      '100 analyses / 30 days',
      'Advanced financial + Equity Waterfall + MC 5,000',
      '30 Image / PDF extractions / mo • 20 AI Listings / mo',
      '30 PDFs + Memorandum PDF',
      'AI Due Diligence + Optimizer + Advisor',
      'REST API (100 req/day) • Save 2,000 (fair use)',
    ],
  },
  enterprise: {
    key: 'enterprise',
    displayName: 'SOVEREIGN',
    originalPrice: PRICING_CONFIG.sovereign.regularPrice,
    launchPrice: PRICING_CONFIG.sovereign.price,
    analysesLimit: PRICING_CONFIG.sovereign.analyses,
    savedLimit: 5000,
    features: [
      '300 analyses / 30 days',
      '100 Image / PDF / mo • 100 AI Listings / mo • 100 PDFs / mo',
      'White Label Reports + Custom logo & colors',
      'Monte Carlo 10,000 cycles',
      'Full REST API (2,000 req/day) • 10 users + RBAC',
      'Save 5,000 (fair use)',
    ],
  },
  institutional: {
    key: 'institutional',
    displayName: 'ENTERPRISE',
    originalPrice: PRICING_CONFIG.institutional.regularPrice,
    launchPrice: PRICING_CONFIG.institutional.price,
    analysesLimit: PRICING_CONFIG.institutional.analyses,
    savedLimit: 0,
    features: [
      'Custom analyses limit per contract',
      'Custom limits for Image/PDF analysis per contract',
      'Custom limits for AI Listings + Reports per contract',
      'All Sovereign features included',
      'Enterprise AI Due Diligence',
      'Enterprise AI Market Intelligence',
      'Institutional Portfolio Optimization',
      'Fully Custom Investment Reports',
      'Full White Label for Platform + Reports per contract scope',
      'Custom Investment Memorandum',
      'Custom Monte Carlo & Risk Models',
      'Custom API Integration',
      'REST API with independent keys/permissions',
      'Connect to company systems (ERP/CRM)',
      'Multi-team + multi-user management',
      'Advanced permissions + Audit Trail',
      'Custom org dashboards',
      'Custom data/markets per contract',
      'External data integrations support',
      'Custom Onboarding + training',
      'Direct institutional support',
      'SLA per contract',
      'Custom capacity/storage per contract',
    ],
  },
};

function normalizePlanKey(raw?: string | null): PlanKey {
  const val = (raw || '').toLowerCase().trim();
  if (val === 'starter' || val === 'standard') return 'starter';
  if (val === 'pro' || val === 'professional') return 'pro';
  if (val === 'enterprise' || val === 'sovereign' || val === 'agency') return 'enterprise';
  if (
    val === 'institutional' ||
    val === 'enterprise_contract' ||
    val === 'contract' ||
    val === 'custom_enterprise'
  ) {
    return 'institutional';
  }
  return 'free';
}

function findPlanPricing(payload: any, key: PlanKey) {
  if (!payload) return undefined;
  if (payload.plansMap?.[key]) return payload.plansMap[key];
  if (Array.isArray(payload.plans)) {
    return payload.plans.find((p: any) => p.key === key || p.id === key);
  }
  return payload.plans?.[key];
}

function getEnv(key: string): string {
  try {
    return typeof process !== 'undefined' && process?.env ? String(process.env[key] || '') : '';
  } catch {
    return '';
  }
}

function cleanEnvValue(value?: string | null): string {
  return (value || '').replace(/^["']|["']$/g, '').trim();
}

function getClientIp(req: any): string {
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || '127.0.0.1';
}

function isStrictValidEmail(email: any): boolean {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  if (!clean || clean.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

function parseStrictPlanKey(raw: any): PlanKey | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'free') return 'free';
  if (lower === 'starter' || lower === 'standard') return 'starter';
  if (lower === 'pro' || lower === 'professional') return 'pro';
  if (lower === 'sovereign') return 'enterprise';
  if (trimmed === 'ENTERPRISE' || lower === 'institutional' || lower === 'enterprise_contract' || lower === 'contract' || lower === 'custom_enterprise') {
    return 'institutional';
  }
  if (lower === 'enterprise') return 'enterprise';
  return null;
}

function parseStrictCreditsInt(raw: any, opts?: { allowZero?: boolean }): number | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean' || typeof raw === 'object') {
    return null;
  }
  const num = Number(raw);
  const min = opts?.allowZero ? 0 : 1;
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > 10000) {
    return null;
  }
  return num;
}

function parseStrictAmount(raw: any, opts?: { allowZero?: boolean }): number | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean' || typeof raw === 'object') {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  if (opts?.allowZero ? num < 0 : num <= 0) return null;
  return num;
}

// =========================================================================
// 2. SERVER LICENSE & PRICING HELPERS (Backed by Upstash Redis serverStore)
// =========================================================================

function parseOptionalPositiveInt(value: any): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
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

function computeServerLicenseStatus(user: any, pricing: any) {
  const rawPlanKey = normalizePlanKey(user.plan);
  const isFree = rawPlanKey === 'free';
  const now = Date.now();
  const contractEndMs = user.contract_end_date ? Date.parse(String(user.contract_end_date)) : NaN;
  const contractExpired =
    rawPlanKey === 'institutional' && Number.isFinite(contractEndMs) && now > contractEndMs;
  const hasPaidEnd = Boolean(!isFree && user.license_end);
  const isExpired = Boolean(!isFree && ((hasPaidEnd && user.license_end <= now) || contractExpired));
  const effectivePlanKey: PlanKey = rawPlanKey;
  const dynamicPlan = pricing?.plansMap?.[effectivePlanKey];
  const planCfg = PLANS[effectivePlanKey];
  let resolvedPeriod: BillingPeriod | null = null;
  if (!isFree) {
    if (user.billing_period) {
      resolvedPeriod = normalizeBillingPeriod(user.billing_period);
    } else if (
      typeof user.license_start === 'number' &&
      typeof user.license_end === 'number' &&
      user.license_end - user.license_start >= 180 * 24 * 60 * 60 * 1000
    ) {
      resolvedPeriod = 'yearly';
    } else {
      resolvedPeriod = 'monthly';
    }
  }
  const extraCredits = Math.max(0, Number(user.extra_credits || 0));
  const periodDaysTotal = isFree ? 0 : resolvedPeriod === 'yearly' ? 360 : 30;
  const baseAnalysesLimit =
    effectivePlanKey === 'institutional'
      ? Math.max(0, Number(user.custom_analyses_limit ?? 0))
      : resolvedPeriod === 'yearly'
      ? dynamicPlan?.yearlyAnalysesLimit ?? getBillingPlanTerms(effectivePlanKey, 'yearly').analyses
      : dynamicPlan?.analysesLimit || planCfg.analysesLimit;
  const analysesLimit = (isExpired ? 0 : baseAnalysesLimit) + extraCredits;
  const savedLimit = isExpired
    ? PLANS.free.savedLimit
    : effectivePlanKey === 'institutional'
    ? Math.max(0, Number(user.custom_portfolio_limit ?? 0))
    : dynamicPlan?.savedLimit === null
    ? Infinity
    : dynamicPlan?.savedLimit ?? planCfg.savedLimit;
  const isUnlimitedAnalyses = !Number.isFinite(analysesLimit);
  const analysesUsed = Math.max(0, Number(user.analyses_used || 0));
  const analysesLeft = isExpired
    ? extraCredits
    : isUnlimitedAnalyses
    ? Infinity
    : Math.max(0, analysesLimit - analysesUsed);
  const activeEndMs =
    isFree
      ? null
      : effectivePlanKey === 'institutional' && Number.isFinite(contractEndMs)
      ? contractEndMs
      : user.license_end;
  const daysLeft = isFree || isExpired
    ? 0
    : activeEndMs
    ? Math.max(0, Math.ceil((activeEndMs - now) / (1000 * 60 * 60 * 24)))
    : periodDaysTotal;
  const expiryDate =
    isFree || !activeEndMs || !Number.isFinite(activeEndMs)
      ? null
      : new Date(activeEndMs).toISOString();

  return {
    planKey: effectivePlanKey,
    period: resolvedPeriod,
    displayName: planCfg.displayName,
    isExpired,
    daysLeft,
    daysTotal: periodDaysTotal,
    expiryDate,
    analysesLimit,
    analysesUsed,
    analysesLeft,
    extraCredits,
    savedLimit,
    isUnlimitedAnalyses,
    isUnlimitedSaved: !Number.isFinite(savedLimit),
  };
}

function evaluateRefundEligibility(user: any) {
  const DAY_MS = 86_400_000;
  const now = Date.now();
  const latestPayment = user.payments?.[0];
  const purchaseTs = latestPayment
    ? new Date(latestPayment.timestamp).getTime()
    : user.license_start || now;
  const daysSincePurchase = Math.max(0, Math.floor((now - purchaseTs) / DAY_MS));
  const daysSinceExact = Math.max(0, (now - purchaseTs) / DAY_MS);
  const successfulAnalyses = Math.max(0, Number(user.successful_analyses || 0));
  const analysesCount = Math.max(user.analyses_used || 0, (user.analyses_log || []).length);
  const pdfDownloadsCount = (user.pdf_downloads || []).length;

  const hasReportedIssue = Boolean(user.has_reported_issue);
  const issueReportedAt = user.issue_reported_at ? Number(user.issue_reported_at) : null;
  const issueResolvedAt = user.issue_resolved_at ? Number(user.issue_resolved_at) : null;
  const resolvedWithin7Days = Boolean(
    hasReportedIssue && issueResolvedAt && issueReportedAt && issueResolvedAt - issueReportedAt <= 7 * DAY_MS
  );
  const unresolvedOver7Days = Boolean(
    hasReportedIssue && !issueResolvedAt && issueReportedAt && now - issueReportedAt >= 7 * DAY_MS
  );

  let eligible = false;
  let verdict = '';
  const reasons: string[] = [];

  if (successfulAnalyses >= 1) {
    eligible = false;
    reasons.push(`Rule A: ${successfulAnalyses} successful analysis completed`);
    verdict = `DENIED (Rule A): User completed ${successfulAnalyses} successful analysis`;
  } else if (daysSinceExact > 7 && !hasReportedIssue) {
    eligible = false;
    reasons.push(`Rule B: ${daysSincePurchase} days passed with no tool issue reported`);
    verdict = `DENIED (Rule B): ${daysSincePurchase} days passed and no tool issue reported`;
  } else if (hasReportedIssue && resolvedWithin7Days && daysSinceExact > 7) {
    eligible = false;
    reasons.push('Rule E: Issue resolved within 7 days and 7-day window passed');
    verdict = 'DENIED (Rule E): Tool issue resolved within 7 days and 7-day window passed';
  } else if (hasReportedIssue && unresolvedOver7Days && successfulAnalyses === 0) {
    eligible = true;
    verdict = 'ELIGIBLE (Rule D): Reported tool issue unresolved > 7 days and 0 successful analyses';
  } else if (daysSinceExact <= 7 && successfulAnalyses === 0) {
    eligible = true;
    verdict = 'ELIGIBLE (Rule C): Within 7 days and 0 successful analyses';
  } else if (hasReportedIssue && !issueResolvedAt && !unresolvedOver7Days) {
    eligible = false;
    reasons.push('Issue reported under 7-day resolution review');
    verdict = 'PENDING REVIEW: Issue reported - Under 7-day review';
  } else {
    eligible = false;
    verdict = 'DENIED: Outside eligibility criteria';
  }

  return {
    eligible,
    verdict,
    reasons,
    daysSincePurchase,
    analysesCount,
    successfulAnalyses,
    pdfDownloadsCount,
    hasReportedIssue,
    resolvedWithin7Days,
    unresolvedOver7Days,
  };
}

async function adminUpdateEnterpriseLimits(params: {
  email: string;
  body: any;
  reason: string;
  adminEmail: string;
}) {
  const user = await getOrCreateUserInDb(params.email);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const b = params.body || {};

  const nextAnalysesLimit =
    b.custom_analyses_limit !== undefined ? parseOptionalPositiveInt(b.custom_analyses_limit) : user.custom_analyses_limit ?? null;
  const nextImgPdfLimit =
    b.custom_image_pdf_limit !== undefined ? parseOptionalPositiveInt(b.custom_image_pdf_limit) : user.custom_image_pdf_limit ?? null;
  const nextListingsLimit =
    b.custom_listings_limit !== undefined ? parseOptionalPositiveInt(b.custom_listings_limit) : user.custom_listings_limit ?? null;
  const nextPortfolioLimit =
    b.custom_portfolio_limit !== undefined ? parseOptionalPositiveInt(b.custom_portfolio_limit) : user.custom_portfolio_limit ?? null;
  const nextSeats =
    b.custom_seats !== undefined ? parseOptionalPositiveInt(b.custom_seats) : user.custom_seats ?? null;
  const nextStorageGb =
    b.custom_storage_gb !== undefined ? parseOptionalPositiveInt(b.custom_storage_gb) : user.custom_storage_gb ?? null;
  const nextSlaLevel =
    b.sla_level !== undefined
      ? typeof b.sla_level === 'string' && b.sla_level.trim()
        ? b.sla_level.trim().slice(0, 120)
        : null
      : user.sla_level ?? null;
  const nextContractEndDate =
    b.contract_end_date !== undefined ? normalizeIsoDateOrNull(b.contract_end_date) : user.contract_end_date ?? null;
  const nextWhiteLabel =
    b.white_label_enabled !== undefined ? Boolean(b.white_label_enabled) : Boolean(user.white_label_enabled);
  const nextCustomApi =
    b.custom_api_enabled !== undefined ? Boolean(b.custom_api_enabled) : Boolean(user.custom_api_enabled);
  const nextExtraCredits =
    b.extra_credits !== undefined && Number.isFinite(Number(b.extra_credits))
      ? Math.max(0, Math.floor(Number(b.extra_credits)))
      : Math.max(0, Number(user.extra_credits || 0));

  const effectivePlan = normalizePlanKey(user.plan);
  const parsedEndMs = nextContractEndDate ? Date.parse(nextContractEndDate) : NaN;
  const nextLicenseEnd =
    effectivePlan === 'institutional' && Number.isFinite(parsedEndMs) && parsedEndMs > now
      ? parsedEndMs
      : user.license_end;
  const isPackageExpired =
    effectivePlan !== 'free' &&
    Boolean((nextLicenseEnd && now > nextLicenseEnd) || (effectivePlan === 'institutional' && Number.isFinite(parsedEndMs) && now > parsedEndMs));

  const baseLimit =
    effectivePlan === 'institutional'
      ? Math.max(0, Number(nextAnalysesLimit ?? 0))
      : PLANS[effectivePlan].analysesLimit;
  const analysesUsed = Math.max(0, Number(user.analyses_used || 0));
  const nextAnalysesTotal = baseLimit + nextExtraCredits;
  const nextAnalysesLeft = isPackageExpired
    ? nextExtraCredits
    : Math.max(0, nextAnalysesTotal - analysesUsed);

  const summaryBits = [
    `analyses=${nextAnalysesLimit ?? 'unset'}`,
    `imgPdf=${nextImgPdfLimit ?? 'unset'}`,
    `listings=${nextListingsLimit ?? 'unset'}`,
    `portfolio=${nextPortfolioLimit ?? 'unset'}`,
    `seats=${nextSeats ?? 'unset'}`,
    `storageGB=${nextStorageGb ?? 'unset'}`,
    `sla=${nextSlaLevel || 'unset'}`,
    `contractEnd=${nextContractEndDate || 'unset'}`,
    `whiteLabel=${nextWhiteLabel}`,
    `customApi=${nextCustomApi}`,
    `extraCredits=${nextExtraCredits}`,
  ].join(', ');

  const timelineEntry = {
    id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    type: 'admin_plan_change' as const,
    message: `Admin updated Enterprise Contract / Credit Overrides (${summaryBits}) - Reason: ${params.reason} - By: ${params.adminEmail}`,
    actor: params.adminEmail,
  };

  return updateServerUserInDb(user.email, {
    custom_analyses_limit: nextAnalysesLimit,
    custom_image_pdf_limit: nextImgPdfLimit,
    custom_listings_limit: nextListingsLimit,
    custom_portfolio_limit: nextPortfolioLimit,
    custom_seats: nextSeats,
    custom_storage_gb: nextStorageGb,
    sla_level: nextSlaLevel,
    contract_end_date: nextContractEndDate,
    white_label_enabled: nextWhiteLabel,
    custom_api_enabled: nextCustomApi,
    extra_credits: nextExtraCredits,
    analyses_total: nextAnalysesTotal,
    analyses_left: nextAnalysesLeft,
    max_saved: effectivePlan === 'institutional' ? (nextPortfolioLimit ?? 0) : user.max_saved,
    license_end: nextLicenseEnd,
    status: isPackageExpired ? 'expired' : nextAnalysesLeft <= 0 ? 'exhausted' : 'active',
    timeline: [timelineEntry, ...(user.timeline || [])].slice(0, 200),
  });
}

async function recordRefundDecision(params: {
  email: string;
  status: 'pending' | 'approved' | 'denied';
  notes: string;
  actorEmail: string;
  resetToFree?: boolean;
}) {
  const user = await getOrCreateUserInDb(params.email);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const evalResult = evaluateRefundEligibility(user);
  const timelineEntry = {
    id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    type: 'refund_request' as const,
    message: `Refund ${params.status.toUpperCase()} - ${params.notes || evalResult.verdict}`,
    actor: params.actorEmail,
  };
  return updateServerUserInDb(user.email, {
    refund_requested: true,
    refund_status: params.status,
    refund_notes: params.notes || evalResult.verdict,
    ...(params.resetToFree
      ? {
          plan: 'free',
          license_end: now,
        }
      : {}),
    timeline: [timelineEntry, ...user.timeline].slice(0, 200),
  });
}

async function updateServerPlanPricing(params: {
  planKey: PlanKey;
  originalPrice?: number;
  launchPrice?: number;
  analysesLimit?: number;
  features?: string[];
  adminEmail: string;
}) {
  const cfg = hydratePricingConfig(await getPricingConfigFromDb());
  const current = cfg.plans[params.planKey];
  const now = Date.now();
  const iso = new Date(now).toISOString();

  const prevPrice = cfg.launchDiscountActive ? current.launchPrice : current.originalPrice;
  const prevAnalyses = current.analysesLimit;

  const nextOriginal =
    typeof params.originalPrice === 'number' && Number.isFinite(params.originalPrice) && params.originalPrice >= 0
      ? Math.round(params.originalPrice)
      : current.originalPrice;
  const nextLaunch =
    typeof params.launchPrice === 'number' && Number.isFinite(params.launchPrice) && params.launchPrice >= 0
      ? Math.round(params.launchPrice)
      : current.launchPrice;
  const nextAnalyses =
    typeof params.analysesLimit === 'number' && Number.isFinite(params.analysesLimit) && params.analysesLimit > 0
      ? Math.round(params.analysesLimit)
      : current.analysesLimit;
  const nextFeatures =
    Array.isArray(params.features) && params.features.length > 0
      ? params.features.map((f) => f.trim()).filter(Boolean)
      : current.features;

  cfg.plans[params.planKey] = {
    ...current,
    originalPrice: nextOriginal,
    launchPrice: nextLaunch,
    analysesLimit: nextAnalyses,
    features: nextFeatures,
  };
  cfg.updatedAt = now;

  const nextPrice = cfg.launchDiscountActive ? nextLaunch : nextOriginal;
  const planTitle =
    current.displayName === 'ENTERPRISE'
      ? 'Enterprise'
      : current.displayName === 'PROFESSIONAL'
      ? 'Professional'
      : current.displayName === 'STARTER'
      ? 'Starter'
      : current.displayName === 'SOVEREIGN'
      ? 'Sovereign'
      : 'Free';

  const log = {
    id: `plog_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    adminEmail: params.adminEmail,
    planKey: params.planKey,
    message: `Admin changed ${planTitle} from ${prevPrice}$ / ${prevAnalyses} analyses to ${nextPrice}$ / ${nextAnalyses} analyses - At: ${iso}`,
  };

  await savePricingConfigToDb(cfg, log);
  const pricing = await getPricingPublicPayloadFromDb();
  const logs = await getPricingLogsFromDb(50);
  return { pricing, log, logs };
}

async function updateLaunchDiscountSettings(params: {
  launchDiscountActive?: boolean;
  launchBadgeText?: string;
  countdownDays?: number;
  adminEmail: string;
}) {
  const cfg = hydratePricingConfig(await getPricingConfigFromDb());
  const now = Date.now();
  const iso = new Date(now).toISOString();

  if (typeof params.launchDiscountActive === 'boolean') {
    cfg.launchDiscountActive = params.launchDiscountActive;
  }
  if (typeof params.launchBadgeText === 'string' && params.launchBadgeText.trim()) {
    cfg.launchBadgeText = params.launchBadgeText.trim();
  }
  if (typeof params.countdownDays === 'number' && Number.isFinite(params.countdownDays) && params.countdownDays >= 0) {
    cfg.launchEndsAt = now + Math.round(params.countdownDays) * 24 * 60 * 60 * 1000;
  }
  cfg.updatedAt = now;

  const log = {
    id: `plog_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    adminEmail: params.adminEmail,
    planKey: 'global' as const,
    message: `Admin toggled Launch Discount ${cfg.launchDiscountActive ? 'ON (checkout uses launchPrice)' : 'OFF (checkout uses originalPrice)'} - Badge: "${cfg.launchBadgeText}" - At: ${iso}`,
  };

  await savePricingConfigToDb(cfg, log);
  const pricing = await getPricingPublicPayloadFromDb();
  const logs = await getPricingLogsFromDb(50);
  return { pricing, log, logs };
}

// =========================================================================
// 3. INLINED PDF GENERATOR & DAY-29 TEST EMAILER
// =========================================================================

function escapePdfText(input: string): string {
  return (input || '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 88): string[] {
  const clean = (text || '').trim();
  if (!clean) return [''];
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) current = w;
    else if (current.length + 1 + w.length <= maxChars) current += ' ' + w;
    else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildPdfDocument(opts: {
  title: string;
  subtitle?: string;
  lines: string[];
  watermark: string;
  footer: string;
}): Uint8Array {
  const wrappedLines: string[] = [];
  for (const rawLine of opts.lines) {
    for (const seg of String(rawLine).split('\n')) {
      wrappedLines.push(...wrapLine(seg, 86));
    }
  }

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['']);

  const objects: string[] = [];
  const pageObjNums: number[] = [];
  let nextObjNum = 5;

  const pageStreams: string[] = pages.map((pageLines, pageIdx) => {
    const ops: string[] = [];
    ops.push('0.08 0.08 0.11 rg');
    ops.push('36 728 540 50 re f');
    ops.push('0.83 0.69 0.22 rg');
    ops.push('36 726 540 2 re f');
    ops.push('BT');
    ops.push('/F2 13 Tf');
    ops.push('0.83 0.69 0.22 rg');
    ops.push(`48 756 Td (${escapePdfText(opts.title)}) Tj`);
    ops.push('ET');
    if (opts.subtitle) {
      ops.push('BT');
      ops.push('/F1 9 Tf');
      ops.push('0.85 0.85 0.88 rg');
      ops.push(`48 740 Td (${escapePdfText(opts.subtitle)}) Tj`);
      ops.push('ET');
    }
    ops.push('BT');
    ops.push('/F1 8 Tf');
    ops.push('0.55 0.45 0.15 rg');
    ops.push(`36 710 Td (${escapePdfText(opts.watermark)}) Tj`);
    ops.push('ET');

    let y = 688;
    for (const line of pageLines) {
      const isHeading =
        line.startsWith('===') ||
        line.endsWith(':') ||
        line.startsWith('SECTION') ||
        line.startsWith('REFUND POLICY');
      ops.push('BT');
      ops.push(isHeading ? '/F2 10 Tf' : '/F1 9.5 Tf');
      ops.push(isHeading ? '0.08 0.08 0.12 rg' : '0.18 0.18 0.22 rg');
      ops.push(`40 ${y} Td (${escapePdfText(line)}) Tj`);
      ops.push('ET');
      y -= 14;
    }

    ops.push('0.82 0.82 0.85 RG');
    ops.push('36 44 m 576 44 l S');
    ops.push('BT');
    ops.push('/F1 8 Tf');
    ops.push('0.35 0.35 0.40 rg');
    ops.push(`36 30 Td (${escapePdfText(`${opts.footer} | Page ${pageIdx + 1} of ${pages.length}`)}) Tj`);
    ops.push('ET');

    return ops.join('\n');
  });

  for (let i = 0; i < pageStreams.length; i++) {
    const pageNum = nextObjNum++;
    const contentNum = nextObjNum++;
    pageObjNums.push(pageNum);
    objects[pageNum] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>`;
    const stream = pageStreams[i];
    objects[contentNum] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 1; i < nextObjNum; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${nextObjNum}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < nextObjNum; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextObjNum} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function buildDay29RenewalEmail(params: {
  name: string;
  plan: PlanKey;
  endDateFormatted: string;
  analysesLeft: number | string;
}) {
  const planName = PLANS[params.plan]?.displayName || 'STARTER';
  const subject = `Your DARZONIQ ${planName} ends tomorrow - Renew in 1 click`;
  const renewUrl = `${PRODUCTION_URL}/pricing`;
  const leftText =
    params.analysesLeft === Infinity || params.analysesLeft === 'Unlimited'
      ? 'Unlimited'
      : String(params.analysesLeft);

  const text = [
    `Hi ${params.name},`,
    '',
    `Your ${planName} ends tomorrow (${params.endDateFormatted}). You have ${leftText} analyses left.`,
    '',
    `Renew same plan: ${renewUrl}`,
    `Or Upgrade to Professional ($${PLANS.pro.launchPrice}) / Sovereign ($${PLANS.enterprise.launchPrice}): ${renewUrl}`,
    '',
    `If you don't renew, you will return to FREE (3 analyses).`,
    '',
    `DARZONIQ Global Terminal`,
    PRODUCTION_URL,
  ].join('\n');

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#070709;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"><div style="max-width:600px;margin:0 auto;padding:32px 24px;background:#0b0b0f;border:1px solid #26262e;border-radius:16px;"><div style="font-family:monospace;color:#D4AF37;font-size:12px;letter-spacing:1.5px;font-weight:bold;margin-bottom:12px;">DARZONIQ GLOBAL TERMINAL • 30-DAY LICENSING NOTICE</div><h1 style="font-size:22px;margin:0 0 16px;color:#ffffff;">Your DARZONIQ ${planName} ends tomorrow</h1><p style="font-size:15px;line-height:1.6;color:#d4d4d8;margin:0 0 16px;">Hi <strong>${params.name}</strong>, your <strong>${planName}</strong> ends tomorrow (<strong>${params.endDateFormatted}</strong>). You have <strong>${leftText}</strong> analyses left.</p><a href="${renewUrl}" style="display:inline-block;padding:12px 22px;background:#D4AF37;color:#000000;font-weight:800;font-family:monospace;text-decoration:none;border-radius:10px;font-size:13px;">Renew ${planName} in 1 Click &rarr;</a><p style="font-size:13px;line-height:1.6;color:#a1a1aa;margin:16px 0 0;border-top:1px solid #27272a;padding-top:16px;">If you don't renew, you will return to <strong>FREE (3 analyses)</strong>.</p></div></body></html>`;

  return { subject, text, html };
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  type: 'day29_renewal' | 'plan_expired' | 'test_day29' | 'analyst_reply' | 'whiteglove_ready' | 'admin_alert';
}) {
  const resendKey = cleanEnvValue(getEnv('RESEND_API_KEY'));
  const hasResendKey = Boolean(resendKey);

  if (!hasResendKey) {
    await appendEmailLogToDb({
      to: params.to,
      subject: params.subject,
      status: 'simulated',
      event_type: params.type,
      error: 'Email provider not configured (logged to email_logs)',
    });
    return {
      success: false,
      provider: 'resend',
      status: 'simulated',
      to: params.to,
      from: EMAIL_FROM_ADDRESS,
      error: 'Email provider not configured',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    let res: Response;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
    } finally {
      clearTimeout(timer);
    }
    const rawText = await res.text();
    let parsed: any = {};
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch {}
    await appendEmailLogToDb({
      to: params.to,
      subject: params.subject,
      status: res.ok ? 'sent' : 'failed',
      event_type: params.type,
      error: res.ok ? undefined : parsed?.message || rawText || res.statusText,
    });
    return {
      success: res.ok,
      provider: 'resend',
      status: res.ok ? 'sent' : 'failed',
      to: params.to,
      from: EMAIL_FROM,
      resend_status: res.status,
      resend_id: parsed?.id,
      error: res.ok ? undefined : parsed?.message || rawText || res.statusText,
    };
  } catch (err: any) {
    await appendEmailLogToDb({
      to: params.to,
      subject: params.subject,
      status: 'failed',
      event_type: params.type,
      error: err?.message || 'Email provider network error',
    });
    return {
      success: false,
      provider: 'resend',
      status: 'failed',
      to: params.to,
      from: EMAIL_FROM,
      error: err?.message || 'Email provider network error',
    };
  }
}

function getQueryParam(req: any, url: URL, key: string): string {
  const q = req?.query?.[key];
  if (typeof q === 'string') return q;
  if (Array.isArray(q) && q[0]) return String(q[0]);
  return url.searchParams.get(key) || '';
}

// =========================================================================
// 4. ADMIN API HANDLER
// =========================================================================

export default async function handler(req: any, res: any) {
  applyAdminOnlyCors(req, res);
  if (String(req?.method || '').toUpperCase() === 'OPTIONS') {
    if (typeof res?.status === 'function' && typeof res?.end === 'function') {
      return res.status(200).end();
    }
    if (typeof res?.status === 'function' && typeof res?.json === 'function') {
      return res.status(200).json({ ok: true });
    }
    if (res) {
      res.statusCode = 200;
      res.end?.();
    }
    return;
  }

  let action = 'users';
  try {
    let url: URL;
    try {
      url = new URL(req?.url || '/api/admin', `http://${req?.headers?.host || 'localhost:3000'}`);
    } catch {
      url = new URL('/api/admin', 'http://localhost:3000');
    }
    action = (
      getQueryParam(req, url, 'action') ||
      (req?.body && typeof req.body === 'object' ? req.body.action : '') ||
      'users'
    )
      .toString()
      .trim()
      .toLowerCase();

    // SERVER-SIDE ADMIN AUTHORIZATION GUARD (runs before EVERY action)
    const adminAuth = await requireAdmin(req);
    if (!adminAuth.ok) {
      return res.status(adminAuth.status).json({
        error: adminAuth.error,
        code: adminAuth.code,
      });
    }
    const sessionEmail = adminAuth.user.email;
    const clientIp = getClientIp(req);

    res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');

    switch (action) {
      case 'users':
      case 'getusers':
      case 'getallusers': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }

        const search = getQueryParam(req, url, 'q').trim().toLowerCase();
        const planFilter = getQueryParam(req, url, 'plan').trim().toLowerCase();
        const statusFilter = getQueryParam(req, url, 'status').trim().toLowerCase();
        const minAnalyses = Number(getQueryParam(req, url, 'minAnalyses') || 0);
        const refundOnly = getQueryParam(req, url, 'refundRequested') === 'true';
        const allUsers = await getAllServerUsersFromDb();
        const failedWebhooks = await getFailedWebhooksFromDb(50);
        const pricing = await getPricingPublicPayloadFromDb();

        const users = allUsers
          .map((u: any) => {
            const license = computeServerLicenseStatus(u, pricing);
            const refundEval = evaluateRefundEligibility(u);
            return {
              ...u,
              displayPlan: license.displayName,
              period: license.period,
              daysLeft: license.daysLeft,
              isExpired: license.isExpired,
              analysesLeft: license.isUnlimitedAnalyses ? 'Unlimited' : license.analysesLeft,
              expiryDate: license.expiryDate,
              planExpiresAt: license.expiryDate,
              analysesLimit: license.isUnlimitedAnalyses ? 'Unlimited' : license.analysesLimit,
              refundEvaluation: refundEval,
              birthYear: typeof u.birthYear === 'number' ? u.birthYear : null,
              age: typeof u.birthYear === 'number' ? Math.max(0, new Date().getUTCFullYear() - u.birthYear) : null,
              ageConfirmed: Boolean(typeof u.birthYear === 'number' && u.ageConfirmedAt && !u.underage_blocked),
              ageConfirmedAt: u.ageConfirmedAt || null,
              underage_blocked: Boolean(u.underage_blocked),
            };
          })
          .filter((u: any) => {
            if (search && !u.email.toLowerCase().includes(search)) return false;
            if (
              planFilter &&
              planFilter !== 'all' &&
              u.displayPlan.toLowerCase() !== planFilter &&
              u.plan !== planFilter
            ) {
              return false;
            }
            if (statusFilter === 'expired' && !u.isExpired) return false;
            if (statusFilter === 'active' && u.isExpired) return false;
            if (minAnalyses > 0 && u.analyses_used <= minAnalyses) return false;
            if (refundOnly && !u.refund_requested) return false;
            return true;
          })
          .sort((a: any, b: any) => (b.updated_at || 0) - (a.updated_at || 0));

        return res.status(200).json({
          success: true,
          admin: sessionEmail,
          totalUsers: users.length,
          failedWebhooks,
          users,
        });
      }

      case 'stats': {
        const allUsers = await getAllServerUsersFromDb();
        const webhookLogs = await getWebhookLogsFromDb(100);
        const failedWebhooks = await getFailedWebhooksFromDb(100);
        const emailLogs = await getEmailLogsFromDb(100);
        const pricingLogs = await getPricingLogsFromDb(200);
        const threadsMap = await getAnalystThreadsMapFromDb();
        const wgList = await getWhiteGloveRequestsFromDb();
        const pricing = await getPricingPublicPayloadFromDb();

        let paidUsers = 0;
        let starterCount = 0;
        let proCount = 0;
        let enterpriseCount = 0;
        let institutionalCount = 0;
        let freeCount = 0;
        let totalRevenueUSD = 0;
        let totalAnalysesUsed = 0;

        for (const u of allUsers) {
          const lic = computeServerLicenseStatus(u, pricing);
          totalAnalysesUsed += Number(u.analyses_used || 0);
          totalRevenueUSD += Number(u.total_paid_usd || 0);
          if (lic.planKey === 'starter') {
            paidUsers++;
            starterCount++;
          } else if (lic.planKey === 'pro') {
            paidUsers++;
            proCount++;
          } else if (lic.planKey === 'enterprise') {
            paidUsers++;
            enterpriseCount++;
          } else if (lic.planKey === 'institutional') {
            paidUsers++;
            institutionalCount++;
          } else {
            freeCount++;
          }
        }

        const starterPrice = findPlanPricing(pricing, 'starter')?.activePrice || 79;
        const proPrice = findPlanPricing(pricing, 'pro')?.activePrice || 199;
        const entPrice = findPlanPricing(pricing, 'enterprise')?.activePrice || 599;
        const instPrice = findPlanPricing(pricing, 'institutional')?.activePrice || 1499;
        const estimatedMrrUSD =
          starterCount * starterPrice +
          proCount * proPrice +
          enterpriseCount * entPrice +
          institutionalCount * instPrice;

        const analystOpenCount = Object.values(threadsMap).filter(
          (t: any) => t?.status !== 'Closed' && (t?.messages?.length || 0) > 0
        ).length;
        const whiteGlovePendingCount = wgList.filter((r: any) => r?.status === 'Pending').length;

        return res.status(200).json({
          success: true,
          admin: sessionEmail,
          stats: {
            totalUsers: allUsers.length,
            paidUsers,
            freeCount,
            planBreakdown: {
              free: freeCount,
              starter: starterCount,
              pro: proCount,
              enterprise: enterpriseCount,
              institutional: institutionalCount,
            },
            totalRevenueUSD,
            estimatedMrrUSD,
            totalAnalysesUsed,
            webhookLogsCount: webhookLogs.length,
            failedWebhooksCount: failedWebhooks.length,
            emailLogsCount: emailLogs.length,
            pricingChangesCount: pricingLogs.length,
            analystOpenCount,
            whiteGlovePendingCount,
          },
        });
      }

      case 'pricing':
      case 'pricing-get': {
        return res.status(200).json({
          success: true,
          pricing: await getPricingPublicPayloadFromDb(),
          logs: await getPricingLogsFromDb(50),
        });
      }

      case 'pricing-update':
      case 'update_plan':
      case 'changeprice': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const planKey = parseStrictPlanKey(body.planKey ?? body.plan);
        if (!planKey) {
          return res.status(400).json({
            error: 'Invalid plan. Allowed plans: FREE, STARTER, PRO, SOVEREIGN, ENTERPRISE',
          });
        }

        let validatedOriginalPrice: number | undefined;
        if (body.originalPrice !== undefined) {
          const parsed = parseStrictAmount(body.originalPrice, { allowZero: true });
          if (parsed === null) {
            return res.status(400).json({ error: 'originalPrice must be a valid non-negative number' });
          }
          validatedOriginalPrice = parsed;
        }

        let validatedLaunchPrice: number | undefined;
        if (body.launchPrice !== undefined || body.price !== undefined) {
          const parsed = parseStrictAmount(body.launchPrice ?? body.price, { allowZero: true });
          if (parsed === null) {
            return res.status(400).json({ error: 'launchPrice must be a valid non-negative number' });
          }
          validatedLaunchPrice = parsed;
        }

        let validatedAnalysesLimit: number | undefined;
        if (body.analysesLimit !== undefined) {
          const num = Number(body.analysesLimit);
          if (
            body.analysesLimit === '' ||
            typeof body.analysesLimit === 'boolean' ||
            !Number.isFinite(num) ||
            !Number.isInteger(num) ||
            num < 0 ||
            num > 1000000
          ) {
            return res.status(400).json({ error: 'analysesLimit must be a valid non-negative integer' });
          }
          validatedAnalysesLimit = num;
        }

        const prevPricing = findPlanPricing(await getPricingPublicPayloadFromDb(), planKey);
        const features = Array.isArray(body.features)
          ? body.features.map((s: any) => String(s))
          : typeof body.features === 'string'
          ? body.features
              .split('\n')
              .map((s: string) => s.trim())
              .filter(Boolean)
          : undefined;

        const result = await updateServerPlanPricing({
          planKey,
          originalPrice: validatedOriginalPrice,
          launchPrice: validatedLaunchPrice,
          analysesLimit: validatedAnalysesLimit,
          features,
          adminEmail: sessionEmail,
        });

        const nextPricing = findPlanPricing(result.pricing, planKey);
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: `plan:${planKey}`,
          action: action === 'changeprice' ? 'changePrice' : 'pricing-update',
          details: `Plan ${planKey}: original $${prevPricing?.originalPrice ?? 0} -> $${nextPricing?.originalPrice ?? 0}, launch $${prevPricing?.launchPrice ?? 0} -> $${nextPricing?.launchPrice ?? 0}, limit ${prevPricing?.analysesLimit ?? 0} -> ${nextPricing?.analysesLimit ?? 0}`,
          ip: clientIp,
        });

        return res.status(200).json({
          success: true,
          pricing: result.pricing,
          log: result.log,
          logs: result.logs,
        });
      }

      case 'toggle-discount':
      case 'toggle_launch_discount': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        let validatedCountdownDays: number | undefined;
        if (body.countdownDays !== undefined) {
          const num = parseStrictAmount(body.countdownDays, { allowZero: true });
          if (num === null || num > 3650) {
            return res.status(400).json({ error: 'countdownDays must be between 0 and 3650' });
          }
          validatedCountdownDays = num;
        }
        const prevDiscount = (await getPricingPublicPayloadFromDb()).launchDiscountActive;
        const result = await updateLaunchDiscountSettings({
          launchDiscountActive:
            typeof body.launchDiscountActive === 'boolean' ? body.launchDiscountActive : undefined,
          launchBadgeText: typeof body.launchBadgeText === 'string' ? body.launchBadgeText : undefined,
          countdownDays: validatedCountdownDays,
          adminEmail: sessionEmail,
        });

        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: 'system:pricing',
          action: 'toggle-discount',
          details: `launchDiscountActive: ${prevDiscount} -> ${result.pricing.launchDiscountActive}, badge="${result.pricing.launchBadgeText}"`,
          ip: clientIp,
        });

        return res.status(200).json({
          success: true,
          pricing: result.pricing,
          log: result.log,
          logs: result.logs,
        });
      }

      case 'user':
      case 'change-plan':
      case 'updateplan':
      case 'refund-decision':
      case 'refund': {
        const rawEmail = (
          getQueryParam(req, url, 'email') ||
          req.params?.email ||
          req.body?.email ||
          ''
        )
          .toString()
          .trim();
        let targetEmail = '';
        try {
          targetEmail = decodeURIComponent(rawEmail).toLowerCase();
        } catch {
          targetEmail = rawEmail.toLowerCase();
        }
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }

        if (req.method === 'GET' && action === 'user') {
          const user = await getOrCreateUserInDb(targetEmail);
          const pricing = await getPricingPublicPayloadFromDb();
          const license = computeServerLicenseStatus(user, pricing);
          const refundEvaluation = evaluateRefundEligibility(user);
          return res.status(200).json({
            success: true,
            user: {
              ...user,
              displayPlan: license.displayName,
              daysLeft: license.daysLeft,
              isExpired: license.isExpired,
              analysesLimit: license.isUnlimitedAnalyses ? 'Unlimited' : license.analysesLimit,
              refundEvaluation,
            },
          });
        }

        if (req.method === 'POST') {
          const body = req.body || {};
          const op = (
            action === 'change-plan' || action === 'updateplan'
              ? 'change_plan'
              : action === 'refund-decision' || action === 'refund'
              ? 'refund_decision'
              : body.operation || body.subAction || (body.newPlan || body.plan ? 'change_plan' : body.status ? 'refund_decision' : '')
          )
            .toString()
            .trim();

          if (op === 'change_plan') {
            const reason = (body.reason || (action === 'updateplan' ? 'Admin plan update' : '')).toString().trim();
            if (!reason) {
              return res.status(400).json({
                error: 'Mandatory audit reason is required to modify a user plan',
              });
            }
            const parsedPlan = parseStrictPlanKey(body.newPlan ?? body.plan);
            if (!parsedPlan) {
              return res.status(400).json({
                error: 'Invalid plan. Allowed plans: FREE, STARTER, PRO, SOVEREIGN, ENTERPRISE',
              });
            }
            const parsedPeriod = parseStrictBillingPeriod(body.period);
            if (parsedPeriod === null) {
              return res.status(400).json({
                error: 'Invalid billing period. Allowed periods: monthly, yearly',
              });
            }
            const { user: updated } = await updatePlan({
              emailOrUserId: targetEmail,
              newPlan: parsedPlan,
              period: parsedPeriod,
              reason,
              adminEmail: sessionEmail,
              ip: clientIp,
              actionName: 'updatePlan',
            });
            return res.status(200).json({ success: true, user: updated });
          }

          if (op === 'update_enterprise_limits') {
            const existingUser = await getOrCreateUserInDb(targetEmail);
            const reason = (body.reason || '').toString().trim();
            if (!reason) {
              return res.status(400).json({
                error: 'Mandatory audit reason is required to update Enterprise limits or extra credits',
              });
            }
            if (body.extra_credits !== undefined) {
              const validCredits = parseStrictCreditsInt(body.extra_credits, { allowZero: true });
              if (validCredits === null) {
                return res.status(400).json({
                  error: 'extra_credits must be an integer between 0 and 10000',
                });
              }
            }
            const prevCredits = Math.max(0, Number(existingUser.extra_credits || 0));
            const updated = await adminUpdateEnterpriseLimits({
              email: targetEmail,
              body,
              reason,
              adminEmail: sessionEmail,
            });
            await logAdminAction({
              adminEmail: sessionEmail,
              targetEmail,
              action: 'updateEnterpriseLimits',
              details: `extra_credits: ${prevCredits} -> ${updated.extra_credits ?? 0}, analyses_limit=${updated.custom_analyses_limit ?? 'unset'} (reason: ${reason})`,
              ip: clientIp,
            });
            const pricing = await getPricingPublicPayloadFromDb();
            const license = computeServerLicenseStatus(updated, pricing);
            return res.status(200).json({
              success: true,
              user: {
                ...updated,
                displayPlan: license.displayName,
                daysLeft: license.daysLeft,
                isExpired: license.isExpired,
                analysesLimit: license.isUnlimitedAnalyses ? 'Unlimited' : license.analysesLimit,
              },
            });
          }

          if (op === 'refund_decision') {
            const existingUser = await getOrCreateUserInDb(targetEmail);
            const rawStatus = body.status !== undefined ? String(body.status).trim().toLowerCase() : (action === 'refund' ? 'approved' : 'denied');
            if (!['pending', 'approved', 'denied'].includes(rawStatus)) {
              return res.status(400).json({ error: 'Invalid refund status. Allowed: pending, approved, denied' });
            }
            if (body.amount !== undefined || body.amountUSD !== undefined) {
              const amt = parseStrictAmount(body.amount ?? body.amountUSD);
              if (amt === null) {
                return res.status(400).json({ error: 'Refund amount must be a positive number > 0' });
              }
            }
            const status = rawStatus as 'pending' | 'approved' | 'denied';
            const prevStatus = existingUser.refund_status || 'none';
            const prevPlan = existingUser.plan;
            const updated = await recordRefundDecision({
              email: targetEmail,
              status,
              notes: (body.notes || body.reason || '').toString().trim(),
              actorEmail: sessionEmail,
              resetToFree: action === 'refund' && status === 'approved',
            });
            await logAdminAction({
              adminEmail: sessionEmail,
              targetEmail,
              action: 'refund',
              details: `refund_status: ${prevStatus} -> ${status}, plan: ${prevPlan} -> ${updated.plan}`,
              ip: clientIp,
            });
            return res.status(200).json({ success: true, user: updated });
          }

          return res.status(400).json({ error: 'Invalid admin user operation' });
        }

        return res.status(405).json({ error: 'Method not allowed' });
      }

      case 'extendplan': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const targetEmail = String(body.email || getQueryParam(req, url, 'email') || '').trim().toLowerCase();
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }
        const rawDays = Number(body.days);
        if (!Number.isFinite(rawDays) || !Number.isInteger(rawDays) || rawDays < 1 || rawDays > 3650) {
          return res.status(400).json({ error: 'days must be an integer between 1 and 3650' });
        }
        const existingUser = await getOrCreateUserInDb(targetEmail);
        const now = Date.now();
        const prevEnd = existingUser.license_end || now;
        const baseEnd = Math.max(now, prevEnd);
        const nextEnd = baseEnd + rawDays * 24 * 60 * 60 * 1000;
        const timelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date(now).toISOString(),
          type: 'admin_plan_change' as const,
          message: `Admin extended license by ${rawDays} days (${new Date(prevEnd).toISOString()} -> ${new Date(nextEnd).toISOString()}) - By: ${sessionEmail}`,
          actor: sessionEmail,
        };
        const updated = await updateServerUserInDb(targetEmail, {
          license_end: nextEnd,
          status: existingUser.locked ? 'locked' : 'active',
          day29_email_sent: false,
          expired_email_sent: false,
          timeline: [timelineEntry, ...(existingUser.timeline || [])].slice(0, 200),
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'extendPlan',
          details: `license_end: ${new Date(prevEnd).toISOString()} -> ${new Date(nextEnd).toISOString()} (+${rawDays} days)`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, user: updated });
      }

      case 'addcredits':
      case 'removecredits': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const targetEmail = String(body.email || getQueryParam(req, url, 'email') || '').trim().toLowerCase();
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }
        const delta = parseStrictCreditsInt(body.credits ?? body.amount, { allowZero: false });
        if (delta === null) {
          return res.status(400).json({ error: 'credits must be an integer between 1 and 10000' });
        }
        const existingUser = await getOrCreateUserInDb(targetEmail);
        const prevCredits = Math.max(0, Number(existingUser.extra_credits || 0));
        const nextCredits = action === 'addcredits' ? prevCredits + delta : Math.max(0, prevCredits - delta);
        const planKey = normalizePlanKey(existingUser.plan);
        const baseLimit =
          planKey === 'institutional'
            ? Math.max(0, Number(existingUser.custom_analyses_limit ?? 0))
            : PLANS[planKey].analysesLimit;
        const used = Math.max(0, Number(existingUser.analyses_used || 0));
        const nextTotal = baseLimit + nextCredits;
        const nextLeft = Math.max(0, nextTotal - used);
        const now = Date.now();
        const timelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date(now).toISOString(),
          type: 'admin_plan_change' as const,
          message: `Admin ${action === 'addcredits' ? 'added' : 'removed'} ${delta} extra credits (${prevCredits} -> ${nextCredits}) - By: ${sessionEmail}`,
          actor: sessionEmail,
        };
        const updated = await updateServerUserInDb(targetEmail, {
          extra_credits: nextCredits,
          analyses_total: nextTotal,
          analyses_left: nextLeft,
          timeline: [timelineEntry, ...(existingUser.timeline || [])].slice(0, 200),
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: action === 'addcredits' ? 'addCredits' : 'removeCredits',
          details: `extra_credits: ${prevCredits} -> ${nextCredits} (delta=${action === 'addcredits' ? '+' : '-'}${delta})`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, user: updated });
      }

      case 'lockuser':
      case 'unlockuser': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const targetEmail = String(body.email || getQueryParam(req, url, 'email') || '').trim().toLowerCase();
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }
        const locking = action === 'lockuser';
        if (locking && targetEmail === sessionEmail) {
          return res.status(400).json({ error: 'Admin cannot lock their own active admin account' });
        }
        const existingUser = await getOrCreateUserInDb(targetEmail);
        const prevLocked = Boolean(existingUser.locked);
        const now = Date.now();
        const reason = String(body.reason || (locking ? 'Locked by admin' : 'Unlocked by admin')).trim();
        const timelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date(now).toISOString(),
          type: 'admin_plan_change' as const,
          message: `Admin ${locking ? 'LOCKED' : 'UNLOCKED'} account - Reason: ${reason} - By: ${sessionEmail}`,
          actor: sessionEmail,
        };
        const updated = await updateServerUserInDb(targetEmail, {
          locked: locking,
          locked_reason: locking ? reason : null,
          locked_at: locking ? now : null,
          status: locking ? 'locked' : 'active',
          timeline: [timelineEntry, ...(existingUser.timeline || [])].slice(0, 200),
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: locking ? 'lockUser' : 'unlockUser',
          details: `locked: ${prevLocked} -> ${locking} (reason: ${reason})`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, user: updated });
      }

      case 'deleteuser': {
        if (req.method !== 'POST' && req.method !== 'DELETE') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const targetEmail = String(body.email || getQueryParam(req, url, 'email') || '').trim().toLowerCase();
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }
        if (targetEmail === sessionEmail) {
          return res.status(400).json({ error: 'Admin cannot delete their own account' });
        }
        const existingUser = await getUserFromDb(targetEmail);
        const prevPlan = existingUser?.plan || 'free';
        const deleted = await deleteServerUserFromDb(targetEmail);
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'deleteUser',
          details: `user deleted (previous plan: ${prevPlan}, existedInDb=${deleted})`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, email: targetEmail, deleted });
      }

      case 'verifyorder': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const targetEmail = String(body.email || '').trim().toLowerCase();
        const orderId = String(body.orderId || body.order_id || '').trim();
        const planKey = parseStrictPlanKey(body.plan ?? body.newPlan);
        const amountUSD = parseStrictAmount(body.amountUSD ?? body.amount);
        if (!isStrictValidEmail(targetEmail)) {
          return res.status(400).json({ error: 'Valid target user email is required' });
        }
        if (!orderId) {
          return res.status(400).json({ error: 'orderId is required' });
        }
        if (!planKey) {
          return res.status(400).json({ error: 'Invalid plan. Allowed plans: FREE, STARTER, PRO, SOVEREIGN, ENTERPRISE' });
        }
        if (amountUSD === null) {
          return res.status(400).json({ error: 'amountUSD must be a valid positive number > 0' });
        }

        const now = Date.now();
        const planCfg = PLANS[planKey];
        const paymentResult = await savePayment(orderId, {
          login_email: targetEmail,
          payment_email: targetEmail,
          plan: planKey,
          plan_display: planCfg.displayName,
          purchase_type: 'plan',
          analyses: planCfg.analysesLimit,
          amount: amountUSD,
          currency: 'USD',
          test_mode: false,
          used_at: now,
        });
        if (!paymentResult.ok) {
          return res.status(409).json({
            success: false,
            error: `Duplicate payment: order ${orderId} has already been processed`,
            code: 'DUPLICATE_PAYMENT',
            duplicate: true,
          });
        }

        const existingUser = await getOrCreateUserInDb(targetEmail);
        const prevPlan = existingUser.plan;
        const iso = new Date(now).toISOString();
        const paymentEntry = {
          id: `pay_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          order_id: orderId,
          plan: planKey,
          amount: amountUSD,
          currency: 'USD',
          test_mode: false,
          refund_policy_accepted_at: iso,
        };
        const timelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'purchase' as const,
          message: `Admin verified Order #${orderId} (${planCfg.displayName} $${amountUSD}) - By: ${sessionEmail}`,
          actor: sessionEmail,
        };
        const parsedPeriod = parseStrictBillingPeriod(body.period) ?? 'monthly';
        const periodTerms = getBillingPlanTerms(planKey, parsedPeriod);
        const periodDurationMs =
          parsedPeriod === 'yearly' && (planKey === 'starter' || planKey === 'pro' || planKey === 'enterprise')
            ? THREE_SIXTY_DAYS_MS
            : THIRTY_DAYS_MS;
        const updated = await updateServerUserInDb(targetEmail, {
          plan: planKey,
          billing_period: parsedPeriod,
          license_start: now,
          license_end: now + periodDurationMs,
          analyses_used: 0,
          analyses_total: periodTerms.analyses + Math.max(0, Number(existingUser.extra_credits || 0)),
          analyses_left: periodTerms.analyses + Math.max(0, Number(existingUser.extra_credits || 0)),
          total_paid_usd: Number(existingUser.total_paid_usd || 0) + amountUSD,
          payments: [paymentEntry, ...(existingUser.payments || [])],
          timeline: [timelineEntry, ...(existingUser.timeline || [])].slice(0, 200),
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'verifyOrder',
          details: `order=${orderId}, plan: ${prevPlan} -> ${planKey}, amount=$${amountUSD}`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, user: updated });
      }

      case 'getpayments': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const filterEmail = getQueryParam(req, url, 'email').trim().toLowerCase();
        const [allUsers, dbPayments] = await Promise.all([
          getAllServerUsersFromDb(),
          getAllPaymentsFromDb(),
        ]);
        const userMap = new Map<string, any>();
        for (const u of allUsers) {
          userMap.set(String(u.email || '').toLowerCase(), u);
        }

        const byOrderId = new Map<string, any>();
        for (const p of dbPayments) {
          const uEmail = String(p.login_email || '').toLowerCase();
          if (filterEmail && uEmail !== filterEmail) continue;
          const u = userMap.get(uEmail);
          const oid = String(p.order_id || p.transactionId || '');
          byOrderId.set(oid, {
            id: oid,
            order_id: oid,
            transactionId: p.transactionId || oid,
            transaction_id: p.transactionId || oid,
            userId: p.userId || u?.userId || '',
            userEmail: uEmail,
            userName: u?.name || uEmail.split('@')[0],
            plan: p.plan,
            plan_display: p.plan_display,
            purchase_type: p.purchase_type || 'plan',
            credits: p.credits,
            amount: p.amount,
            currency: p.currency || 'USD',
            status: p.status || 'completed',
            refundNeeded:
              p.status === 'duplicate_refund_needed' ||
              p.status === 'quantity_mismatch_refund_needed',
            label:
              p.status === 'duplicate_refund_needed'
                ? 'Duplicate - Refund needed'
                : p.status === 'quantity_mismatch_refund_needed'
                ? 'Quantity > 1 - Refund / Manual Review'
                : undefined,
            note: p.note,
            refunded_at: p.refunded_at,
            refund_reason: p.refund_reason,
            test_mode: Boolean(p.test_mode),
            timestamp: p.timestamp || (p.used_at ? new Date(p.used_at).toISOString() : ''),
          });
        }

        for (const u of allUsers) {
          const uEmail = String(u.email || '').toLowerCase();
          if (filterEmail && uEmail !== filterEmail) continue;
          for (const p of Array.isArray(u.payments) ? u.payments : []) {
            const oid = String(p.order_id || p.id || '');
            if (!oid || byOrderId.has(oid)) continue;
            const payStatus = String(p.status || 'completed');
            byOrderId.set(oid, {
              ...p,
              transactionId: oid,
              userId: u.userId || '',
              userEmail: uEmail,
              userName: u.name,
              status: payStatus,
              refundNeeded:
                payStatus === 'duplicate_refund_needed' ||
                payStatus === 'quantity_mismatch_refund_needed',
              label:
                payStatus === 'duplicate_refund_needed'
                  ? 'Duplicate - Refund needed'
                  : payStatus === 'quantity_mismatch_refund_needed'
                  ? 'Quantity > 1 - Refund / Manual Review'
                  : undefined,
            });
          }
        }

        const payments = Array.from(byOrderId.values()).sort(
          (a: any, b: any) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || '')
        );
        return res.status(200).json({
          success: true,
          total: payments.length,
          payments,
        });
      }

      case 'auditlog':
      case 'getauditlog': {
        if (req.method !== 'GET') {
          return res.status(405).json({
            error: 'Audit logs are strictly append-only and read-only (GET only)',
          });
        }
        const pageParam = getQueryParam(req, url, 'page');
        const limitParam = getQueryParam(req, url, 'limit');
        const page = pageParam ? Number(pageParam) : 1;
        const limit = limitParam ? Number(limitParam) : 50;
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
          return res.status(400).json({ error: 'Invalid pagination params (page >= 1, limit 1..100)' });
        }
        const auditResult = await getAuditLogsFromDb({ page, limit });
        return res.status(200).json({
          success: true,
          ...auditResult,
        });
      }

      case 'deleteauditlog':
      case 'editauditlog':
      case 'updateauditlog': {
        return res.status(403).json({
          error: 'Forbidden: Audit logs are strictly append-only and cannot be modified or deleted',
        });
      }

      case 'export': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }

        const rawEmail = (getQueryParam(req, url, 'email') || req.params?.email || '').toString().trim();
        const targetEmail = decodeURIComponent(rawEmail).toLowerCase();
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({ error: 'Valid target email is required' });
        }

        const user = await getOrCreateUserInDb(targetEmail);
        const pricing = await getPricingPublicPayloadFromDb();
        const license = computeServerLicenseStatus(user, pricing);
        const refundEval = evaluateRefundEligibility(user);
        const nowIso = new Date().toISOString();
        const latestPayment = user.payments?.[0];
        const purchaseDate = latestPayment
          ? latestPayment.timestamp
          : user.license_start
          ? new Date(user.license_start).toISOString()
          : 'N/A';

        const lines: string[] = [
          '=== ACCOUNT & SUBSCRIPTION RECORD ===',
          `Company: Loomora Studios (Owner: Hamed Al Shami, Oman) - DARZONIQ TERMINAL`,
          `Customer Email: ${user.email}`,
          `Customer Name: ${user.name}`,
          `Current Plan: ${license.displayName} (${license.daysLeft} days left)`,
          `Purchase Date: ${purchaseDate}`,
          `Order ID: ${latestPayment ? latestPayment.order_id : 'N/A'}`,
          `Total Paid: $${user.total_paid_usd} USD`,
          `Locked Launch Price: ${user.locked_launch_price ? `$${user.locked_launch_price}` : 'N/A'}`,
          `Checkout Policy Accepted At: ${user.refund_policy_accepted_at || 'Recorded at checkout'}`,
          `Last Login: ${user.last_login_at ? new Date(user.last_login_at).toISOString() : 'N/A'}`,
          `Total Analyses Executed: ${user.analyses_used} / ${license.isUnlimitedAnalyses ? 'Unlimited' : license.analysesLimit}`,
          `Total PDF Memoranda Downloaded: ${user.pdf_downloads.length}`,
          '',
          '=== OFFICIAL REFUND POLICY & ELIGIBILITY VERDICT ===',
          '7-Day No-Usage Refund Rule (Rules A-E): Eligible ONLY if 0 successful analyses within 7 days, OR unresolved tool issue >= 7 days.',
          `System Evaluation Verdict: ${refundEval.verdict}`,
          `Days Since Purchase: ${refundEval.daysSincePurchase} | Successful Analyses: ${refundEval.successfulAnalyses} | Total Runs: ${refundEval.analysesCount} | Issue Status: ${user.issue_status || 'none'}`,
          '',
          '=== FULL ANALYSES EXECUTION LOG (TIMESTAMPED) ===',
        ];

        if (user.analyses_log.length === 0) {
          lines.push('No underwriting analyses logged for this account.');
        } else {
          user.analyses_log.forEach((a: any, idx: number) => {
            lines.push(
              `#${idx + 1} | ${a.timestamp} | ${a.property} (${a.city}) | $${a.priceUSD} | ${a.resultSummary}`
            );
          });
        }

        lines.push('');
        lines.push('=== FULL PDF MEMORANDUM DOWNLOAD LOG ===');
        if (user.pdf_downloads.length === 0) {
          lines.push('No PDF Memorandum downloads logged for this account.');
        } else {
          user.pdf_downloads.forEach((p: any, idx: number) => {
            lines.push(`#${idx + 1} | ${p.timestamp} | ${p.property} | Format: ${p.format.toUpperCase()}`);
          });
        }

        lines.push('');
        lines.push('=== CHRONOLOGICAL AUDIT TIMELINE ===');
        if (user.timeline.length === 0) {
          lines.push('No timeline events recorded yet.');
        } else {
          user.timeline.forEach((t: any) => {
            lines.push(`${t.timestamp} - ${t.message}`);
          });
        }

        const pdfBytes = buildPdfDocument({
          title: 'Loomora Studios - DARZONIQ TERMINAL | Forensic Evidence Report',
          subtitle: `Official Payment & Usage Audit Dossier for Dispute / Court Review`,
          lines,
          watermark: `OFFICIAL DISPUTE EVIDENCE - Generated by Loomora Studios DARZONIQ TERMINAL DB`,
          footer: `Generated from DARZONIQ TERMINAL DB - ${nowIso} - This log is system-generated and cannot be edited by user.`,
        });

        const safeFile = targetEmail.replace(/[^a-z0-9._-]+/gi, '_');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="AQARI_Evidence_${safeFile}.pdf"`);
        res.end(Buffer.from(pdfBytes));
        return;
      }

      case 'test-email-day29': {
        const body = req.body || {};
        const email = (
          getQueryParam(req, url, 'email') ||
          body.email ||
          'loomorastudios@gmail.com'
        )
          .toString()
          .trim()
          .toLowerCase();

        const userRecord = await getOrCreateUserInDb(email);
        const planKey = normalizePlanKey(
          (
            getQueryParam(req, url, 'plan') ||
            body.plan ||
            (userRecord.plan !== 'free' ? userRecord.plan : 'starter')
          ).toString()
        );
        const planCfg = PLANS[planKey];
        const name = (
          getQueryParam(req, url, 'name') ||
          body.name ||
          userRecord.name ||
          email.split('@')[0]
        ).toString();

        const rawLeft = getQueryParam(req, url, 'analyses_left') || body.analyses_left;
        const analysesLeft =
          rawLeft !== '' && rawLeft !== undefined
            ? rawLeft
            : Math.max(0, planCfg.analysesLimit - (userRecord.analyses_used || 0));

        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const endDateFormatted = tomorrow.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });

        const mail = buildDay29RenewalEmail({
          name,
          plan: planKey,
          endDateFormatted,
          analysesLeft,
        });

        const delivery = await dispatchEmail({
          to: email,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          type: 'test_day29',
        });

        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: email,
          action: 'test-email-day29',
          details: `plan=${planKey}, deliveryStatus=${delivery.status}`,
          ip: clientIp,
        });

        return res.status(200).json({
          success: true,
          message: `Day-29 renewal email processed for ${email}`,
          delivery,
        });
      }

      case 'analyst-inbox': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const map = await getAnalystThreadsMapFromDb();
        const threads = Object.values(map)
          .filter((t: any) => t && t.email)
          .sort((a: any, b: any) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return res.status(200).json({
          success: true,
          threads,
        });
      }

      case 'analyst-thread': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const targetEmail = decodeURIComponent(getQueryParam(req, url, 'email')).trim().toLowerCase();
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({ error: 'Valid client email is required' });
        }
        const thread = await getAnalystThreadFromDb(targetEmail);
        if ((thread.unreadForAdmin || 0) > 0) {
          thread.unreadForAdmin = 0;
          await saveAnalystThreadToDb(thread);
        }
        const clientUser = await getOrCreateUserInDb(targetEmail);
        return res.status(200).json({
          success: true,
          thread,
          savedAnalyses: clientUser?.saved_analyses || [],
          clientName: clientUser?.name || targetEmail.split('@')[0],
        });
      }

      case 'analyst-reply': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const rawTarget = String(body.email || body.clientEmail || body.clientId || body.client_id || '').trim();
        const resolvedEmail = rawTarget ? await resolveEmailByIdentifierFromDb(rawTarget) : null;
        const targetEmail = (resolvedEmail || rawTarget).trim().toLowerCase();
        const text = String(body.message || body.text || '').trim().slice(0, 3000);
        if (!targetEmail || !targetEmail.includes('@') || !text) {
          return res.status(400).json({ success: false, error: 'Client email (or Client ID) and reply message are required' });
        }

        const now = Date.now();
        const rawPaymentLink = String(body.paymentLink || body.url || body.checkoutUrl || '').trim();
        const isPaymentLink = /^https?:\/\//i.test(rawPaymentLink);
        const explicitIdem = String(body.idempotencyKey || body.txn_id || body.txnId || '').trim() || undefined;
        const msg = {
          id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          source: 'messages' as const,
          sender: 'admin' as const,
          senderEmail: sessionEmail,
          to: targetEmail,
          text,
          type: isPaymentLink ? ('payment_link' as const) : ('text' as const),
          ...(isPaymentLink
            ? {
                paymentLink: rawPaymentLink,
                payment_data: {
                  url: rawPaymentLink,
                  ...(Number.isFinite(Number(body.price)) ? { price: Number(body.price) } : {}),
                  ...(Number.isFinite(Number(body.pieces)) ? { pieces: Number(body.pieces) } : {}),
                  ...(Number.isFinite(Number(body.days)) ? { days: Number(body.days) } : {}),
                  ...(body.org ? { org: String(body.org) } : {}),
                },
              }
            : {}),
          ...(explicitIdem ? { idempotencyKey: explicitIdem } : {}),
          timestamp: new Date(now).toISOString(),
          is_read: false,
          read_at: null,
          status: 'unread' as const,
          attachedAnalysisTitle: body.attachedAnalysisTitle || undefined,
          attachedAnalysisSummary: body.attachedAnalysisSummary || undefined,
          attachmentPdfNote: body.attachmentPdfNote || undefined,
        };
        const { thread, reused } = await upsertThreadMessageInDb(targetEmail, msg, {
          status: 'Replied',
          markAdminRead: true,
        });

        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'analyst-reply',
          details: `Replied to analyst thread (${text.length} chars${reused ? ', idempotent reuse' : ''})`,
          ip: clientIp,
        });

        const delivery = reused
          ? { success: true, status: 'reused', to: targetEmail }
          : await dispatchEmail({
              to: targetEmail,
              subject: 'DARZONIQ Analyst Desk: Analyst replied to your question',
              text: `Your DARZONIQ Sovereign Analyst replied:\n\n${text}\n\nOpen your DARZONIQ Terminal Analyst Desk to view the full thread: ${PRODUCTION_URL}/app`,
              html: `<div style="font-family:sans-serif;padding:20px;background:#0b0b0f;color:#fff;border:1px solid #D4AF37;border-radius:12px;"><h2 style="color:#D4AF37;margin-top:0;">Analyst Replied to Your Question</h2><p style="white-space:pre-wrap;line-height:1.6;">${text.replace(/</g, '&lt;')}</p><a href="${PRODUCTION_URL}/app" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#D4AF37;color:#000;font-weight:bold;text-decoration:none;border-radius:8px;">Open DARZONIQ Analyst Desk &rarr;</a></div>`,
              type: 'analyst_reply',
            });

        if (!reused) {
          await createNotificationInDb({
            user_email: targetEmail,
            type: isPaymentLink ? 'payment_link' : 'admin_message',
            title: isPaymentLink ? 'رابط دفع مخصص من دارزونيك' : 'رسالة جديدة من إدارة دارزونيك',
            body: text.slice(0, 180),
            link: '/app?tab=messages',
            important: isPaymentLink,
            dedupeKey: `analyst_reply:${explicitIdem || msg.id}`,
          }).catch(() => {});

          sendWebPushToUser({
            email: targetEmail,
            title: isPaymentLink ? 'رابط دفع مخصص من دارزونيك' : 'رسالة جديدة من إدارة دارزونيك',
            body: text.slice(0, 160),
            url: '/app?tab=messages',
            tag: isPaymentLink ? 'aqari-payment-link' : 'aqari-messages',
            dedupeKey: `push_analyst_reply:${msg.id}`,
          }).catch(() => {});
        }

        return res.status(200).json({
          success: true,
          thread,
          reused,
          delivery,
          message: reused ? 'Existing message updated (no duplicate)' : 'Reply sent to client',
        });
      }

      case 'analyst-close': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const targetEmail = String(req.body?.email || '').trim().toLowerCase();
        if (!isStrictValidEmail(targetEmail)) return res.status(400).json({ error: 'Valid client email required' });
        const thread = await getAnalystThreadFromDb(targetEmail);
        const prevStatus = thread.status || 'Open';
        thread.status = 'Closed';
        thread.unreadForAdmin = 0;
        thread.updatedAt = Date.now();
        await saveAnalystThreadToDb(thread);
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'analyst-close',
          details: `thread status: ${prevStatus} -> Closed`,
          ip: clientIp,
        });
        return res.status(200).json({ success: true, thread });
      }

      case 'whiteglove-requests': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const requests = await getWhiteGloveRequestsFromDb();
        return res.status(200).json({
          success: true,
          requests,
        });
      }

      case 'whiteglove-deliver': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = req.body || {};
        const requestId = String(body.requestId || '').trim();
        const rawProps = Array.isArray(body.properties) ? body.properties : [];
        if (!requestId || rawProps.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'Request ID and at least one property underwriting block are required',
          });
        }

        const all = await getWhiteGloveRequestsFromDb();
        const idx = all.findIndex((r: any) => r.id === requestId);
        if (idx === -1) {
          return res.status(404).json({ success: false, error: `Request ${requestId} not found` });
        }
        const reqItem = all[idx];

        let totalValuation = 0;
        let totalAnnualRent = 0;
        let totalAnnualNOI = 0;
        let totalAnnualDebt = 0;
        let totalEquity = 0;
        const aggItems: Array<{
          id: string;
          price: number;
          capRate: number | null;
          noi: number | null;
          irr: number | null;
          monthlyCashflow: number | null;
        }> = [];
        const normalizedProps = rawProps.map((p: any, pIdx: number) => {
          const val = Math.max(1, Number(p.valuation || 0));
          const rent = Math.max(0, Number(p.monthlyRent || 0));
          const eqPct = Math.min(100, Math.max(1, Number(p.equityPct ?? 30)));
          const ratePct = Math.max(0, Number(p.ratePct ?? 5.5));
          const opexPct = Math.min(95, Math.max(0, Number(p.opexPct ?? 15)));
          const vacPct = Math.min(95, Math.max(0, Number(p.vacancyPct ?? p.vacancyRatePct ?? 0)));
          const uw = calculateUnderwriting({
            priceUSD: val,
            rentUSD: rent,
            downPaymentPct: eqPct,
            interestRatePct: ratePct,
            operatingExpensePct: opexPct,
            vacancyRatePct: vacPct,
          });
          const annualRent = uw.annualGrossRentUSD ?? rent * 12;
          const annualNOI = uw.netOperatingIncomeUSD ?? 0;
          const annualDebt = uw.annualDebtServiceUSD ?? 0;

          totalValuation += val;
          totalAnnualRent += annualRent;
          totalAnnualNOI += annualNOI;
          totalAnnualDebt += annualDebt;
          totalEquity += uw.totalEquityInvestedUSD;

          aggItems.push({
            id: p.id || `wgp_${pIdx + 1}`,
            price: val,
            capRate: uw.capRate,
            noi: uw.netOperatingIncomeUSD,
            irr: uw.irr5Yr,
            monthlyCashflow: uw.monthlyCashflowUSD,
          });

          return {
            id: p.id || `wgp_${pIdx + 1}`,
            title: String(p.title || `Property #${pIdx + 1}`),
            city: String(p.city || reqItem.targetCity || 'Muscat'),
            currency: 'USD',
            valuation: val,
            monthlyRent: rent,
            equityPct: eqPct,
            ratePct,
            opexPct,
            vacancyPct: vacPct,
            capRate: uw.capRate,
            monthlyCashflowUSD: uw.monthlyCashflowUSD,
            irr5Yr: uw.irr5Yr,
            spvNote: String(p.spvNote || ''),
          };
        });

        const portfolioAgg = computePortfolioAggregation(aggItems);
        const weightedCapRate =
          portfolioAgg.weightedCapRateMetric.value ??
          (totalValuation > 0 ? Number(((totalAnnualNOI / totalValuation) * 100).toFixed(2)) : null);
        const annualCashflow = totalAnnualNOI - totalAnnualDebt;
        const blendedCoC =
          totalEquity > 0 ? Number(((annualCashflow / totalEquity) * 100).toFixed(2)) : null;
        const portfolioDscr =
          totalAnnualDebt > 0 ? Number((totalAnnualNOI / totalAnnualDebt).toFixed(2)) : null;
        const blendedIrr5Yr = portfolioAgg.weightedIRR;
        const now = Date.now();
        const currency = 'USD';

        const deliverable = {
          id: `WGD-${now.toString(36).toUpperCase()}`,
          title: String(body.title || `White-Glove Complex Dossier: ${reqItem.propertyTitle}`),
          currency,
          properties: normalizedProps,
          combined: {
            totalValuation: Math.round(totalValuation),
            totalMonthlyRent: Math.round(totalAnnualRent / 12),
            totalMonthlyCashflow: Math.round(annualCashflow / 12),
            weightedCapRate,
            blendedCoC,
            blendedIrr5Yr,
            portfolioDscr,
          },
          spvStructureNote: String(body.spvStructureNote || ''),
          riskNote: String(body.riskNote || ''),
          summaryRecommendation: String(body.summaryRecommendation || ''),
          preparedBy: sessionEmail || 'DARZONIQ Executive Desk',
          deliveredAt: new Date(now).toISOString(),
        };

        const updatedRequest = {
          ...reqItem,
          status: 'Done' as const,
          deliveredAt: deliverable.deliveredAt,
          deliverable,
        };
        all[idx] = updatedRequest;
        await saveWhiteGloveRequestsToDb(all);
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: reqItem.email || requestId,
          action: 'whiteglove-deliver',
          details: `request=${requestId}, status: ${reqItem.status || 'Pending'} -> Done (${normalizedProps.length} properties)`,
          ip: clientIp,
        });

        const deliveryEmail = await dispatchEmail({
          to: reqItem.email,
          subject: 'Your White-glove analysis is ready',
          text: `Hello ${reqItem.clientName || reqItem.email},\n\nYour White-glove Custom Underwriting analysis (${requestId}) is ready for download in your DARZONIQ Terminal.\n\nCombined Portfolio Summary:\n- Properties Modeled: ${normalizedProps.length}\n- Total Valuation: ${currency} ${deliverable.combined.totalValuation.toLocaleString('en-US')}\n- Weighted Cap Rate: ${weightedCapRate}%\n- Blended Cash-on-Cash: ${blendedCoC}%\n- 5-Yr Net IRR: ${blendedIrr5Yr}%\n\nDownload your Institutional PDF Report inside Terminal -> Sovereign Suite: ${PRODUCTION_URL}/app`,
          html: `<div style="font-family:sans-serif;padding:20px;background:#0b0b0f;color:#fff;border:1px solid #D4AF37;border-radius:12px;"><h2 style="color:#D4AF37;margin-top:0;">Your White-glove analysis is ready</h2><p>Your bespoke custom underwriting dossier for <strong>${reqItem.propertyTitle}</strong> (${normalizedProps.length} asset(s)) is now available in your DARZONIQ Sovereign Suite.</p><p><strong>Weighted Cap Rate:</strong> ${weightedCapRate}% | <strong>Blended CoC:</strong> ${blendedCoC}% | <strong>5-Yr IRR:</strong> ${blendedIrr5Yr}%</p><a href="${PRODUCTION_URL}/app" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#D4AF37;color:#000;font-weight:bold;text-decoration:none;border-radius:8px;">Download Custom PDF Report &rarr;</a></div>`,
          type: 'whiteglove_ready',
        });

        return res.status(200).json({
          success: true,
          request: updatedRequest,
          deliveryEmail,
          message: 'Sent',
        });
      }

      case 'email-logs': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const emailLogs = await getEmailLogsFromDb(100);
        const webhookLogs = await getWebhookLogsFromDb(100);
        const failedWebhooks = await getFailedWebhooksFromDb(100);
        const cancellationLogs = await getCancellationLogsFromDb(100);
        return res.status(200).json({
          success: true,
          emailLogs,
          webhookLogs,
          failedWebhooks,
          cancellationLogs,
        });
      }

      case 'issues': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const allUsers = await getAllServerUsersFromDb();
        const issues = allUsers
          .filter((u: any) => Boolean(u.has_reported_issue) || (u.issue_status && u.issue_status !== 'none'))
          .map((u: any) => ({
            email: u.email,
            name: u.name,
            plan: PLANS[normalizePlanKey(u.plan)].displayName,
            successful_analyses: Number(u.successful_analyses || 0),
            issue_description: u.issue_description || '',
            issue_status: u.issue_status || (u.issue_resolved_at ? 'resolved' : 'open'),
            issue_reported_at: u.issue_reported_at || null,
            issue_resolved_at: u.issue_resolved_at || null,
            cancel_status: u.cancel_status || 'none',
            refundEvaluation: evaluateRefundEligibility(u),
          }))
          .sort((a: any, b: any) => Number(b.issue_reported_at || 0) - Number(a.issue_reported_at || 0));

        const cancellationLogs = await getCancellationLogsFromDb(100);
        return res.status(200).json({
          success: true,
          issues,
          cancellationLogs,
        });
      }

      case 'resolve-issue': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const targetEmail = String(req.body?.email || '').trim().toLowerCase();
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({ success: false, error: 'Valid client email is required' });
        }
        const targetUser = await getOrCreateUserInDb(targetEmail);
        const now = Date.now();
        const iso = new Date(now).toISOString();
        const timelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'admin_plan_change' as const,
          message: `Tool issue marked RESOLVED by admin (${sessionEmail}) at ${iso}`,
          actor: sessionEmail,
        };
        const updated = await updateServerUserInDb(targetEmail, {
          issue_resolved_at: now,
          issue_status: 'resolved',
          timeline: [timelineEntry, ...(targetUser.timeline || [])].slice(0, 200),
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail,
          action: 'resolve-issue',
          details: `issue_status: ${targetUser.issue_status || 'open'} -> resolved`,
          ip: clientIp,
        });

        await dispatchEmail({
          to: targetEmail,
          subject: 'DARZONIQ Terminal: Your Reported Tool Issue Has Been Resolved',
          text: `Hello ${updated.name || targetEmail},\n\nOur engineering team has resolved the tool issue you reported:\n"${updated.issue_description || 'Reported Terminal Issue'}"\n\nPlease log back in to continue using your DARZONIQ Terminal: ${PRODUCTION_URL}/app`,
          html: `<div style="font-family:sans-serif;padding:20px;background:#0b0b0f;color:#fff;border:1px solid #D4AF37;border-radius:12px;"><h2 style="color:#D4AF37;margin-top:0;">Tool Issue Resolved</h2><p>Our engineering team has resolved the issue you reported.</p><a href="${PRODUCTION_URL}/app" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#D4AF37;color:#000;font-weight:bold;text-decoration:none;border-radius:8px;">Open DARZONIQ Terminal &rarr;</a></div>`,
          type: 'admin_alert',
        }).catch(() => {});

        return res.status(200).json({
          success: true,
          email: targetEmail,
          issue_resolved_at: now,
          issue_status: 'resolved',
          message: 'Issue marked Resolved',
        });
      }

      case 'cancellations': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const cancellationLogs = await getCancellationLogsFromDb(100);
        return res.status(200).json({
          success: true,
          cancellationLogs,
        });
      }

      case 'backup':
      case 'export-backup': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const snapshot = await exportAllData(adminAuth.user);
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: 'system:backup',
          action: 'exportBackup',
          details: `Exported backup snapshot (users=${snapshot.counts.users}, payments=${snapshot.counts.payments}, analyses=${snapshot.counts.analyses}, auditLogs=${snapshot.counts.auditLogs})`,
          ip: clientIp,
        });
        return res.status(200).json(snapshot);
      }

      case 'env-diagnostics': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const diag = getMissingServerEnvDiagnostics();
        return res.status(200).json({
          success: true,
          ...diag,
          diagnostics: diag,
        });
      }

      case 'maintenance': {
        if (req.method === 'GET') {
          const settings = await getAppSettingsFromDb();
          return res.status(200).json({
            success: true,
            ...settings,
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const nextMaint = Boolean(req?.body?.maintenance);
        const updated = await saveAppSettingsToDb({
          maintenance: nextMaint,
          updatedBy: sessionEmail,
        });
        await logAdminAction({
          adminEmail: sessionEmail,
          targetEmail: 'system:maintenance',
          action: 'maintenanceToggle',
          details: `Maintenance Mode -> ${nextMaint ? 'ON' : 'OFF'}`,
          ip: clientIp,
        });
        return res.status(200).json({
          success: true,
          ...updated,
        });
      }

      default:
        return res.status(400).json({
          error: `Unknown admin action '${action}'`,
          supportedActions: [
            'users',
            'getUsers',
            'getAllUsers',
            'stats',
            'pricing',
            'pricing-update',
            'changePrice',
            'toggle-discount',
            'user',
            'change-plan',
            'updatePlan',
            'extendPlan',
            'addCredits',
            'removeCredits',
            'lockUser',
            'unlockUser',
            'deleteUser',
            'verifyOrder',
            'refund-decision',
            'refund',
            'getPayments',
            'auditLog',
            'export',
            'backup',
            'test-email-day29',
            'analyst-inbox',
            'analyst-thread',
            'analyst-reply',
            'analyst-close',
            'whiteglove-requests',
            'whiteglove-deliver',
            'email-logs',
            'issues',
            'resolve-issue',
            'cancellations',
          ],
        });
    }
  } catch (err: any) {
    applyAdminOnlyCors(req, res);
    console.error(`/api/admin?action=${action} error:`, err?.message || 'Error');
    const payload =
      err instanceof StorageUnavailableError
        ? { success: false, error: 'storage unavailable' }
        : { success: false, error: 'Server error', code: 'INTERNAL' };
    try {
      if (typeof res?.status === 'function' && typeof res?.json === 'function') {
        return res.status(500).json(payload);
      }
      if (res) {
        res.statusCode = 500;
        res.setHeader?.('Content-Type', 'application/json');
        res.end?.(JSON.stringify(payload));
      }
    } catch {}
    return;
  }
}
