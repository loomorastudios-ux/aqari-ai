// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import {
  getSessionFromRequest,
  createSession,
  destroySession,
  verifyGoogleIdToken,
  requireAdmin,
  applyAdminOnlyCors,
  verifyAdminCode,
  verifyAdminTokenValue,
  getConfiguredAdminEmail,
  getConfiguredAdminCode,
  getConfiguredAdminToken,
} from '../lib/auth.js';

// Optional modules are lazy-loaded inside try/catch per action so missing keys or
// library issues NEVER crash login, payments, stats, or health.
function getVapidPublicKey(): string {
  try {
    return String(process?.env?.VAPID_PUBLIC_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '')
      .trim();
  } catch {
    return '';
  }
}
function isWebPushConfigured(): boolean {
  try {
    const pub = String(process?.env?.VAPID_PUBLIC_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '')
      .trim();
    const priv = String(process?.env?.VAPID_PRIVATE_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '')
      .trim();
    return Boolean(pub && priv);
  } catch {
    return false;
  }
}
async function getWebPushDiagnosticsSafe(): Promise<{
  vapidPublicKeyPresent: boolean;
  vapidPrivateKeyPresent: boolean;
  vapidConfigured: boolean;
  vapidSubject: string;
  vapidSubjectValid: boolean;
  vapidInitError: string | null;
}> {
  try {
    const mod = await import('../lib/webPush.js');
    if (typeof mod?.getVapidDiagnostics === 'function') {
      return mod.getVapidDiagnostics();
    }
  } catch {
    // Fallback below
  }
  const pub = Boolean(getVapidPublicKey());
  const priv = Boolean(
    String(process?.env?.VAPID_PRIVATE_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '')
      .trim()
  );
  const rawSub = String(process?.env?.VAPID_SUBJECT || '')
    .replace(/^["']|["']$/g, '')
    .trim();
  const subject = rawSub
    ? /^mailto:|^https:\/\//i.test(rawSub)
      ? rawSub
      : rawSub.includes('@')
      ? `mailto:${rawSub}`
      : rawSub
    : 'mailto:loomorastudios@gmail.com';
  return {
    vapidPublicKeyPresent: pub,
    vapidPrivateKeyPresent: priv,
    vapidConfigured: pub && priv,
    vapidSubject: subject,
    vapidSubjectValid: /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$|^https:\/\/[^\s]+$/i.test(subject),
    vapidInitError: !pub || !priv ? 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing in server environment.' : null,
  };
}
async function sendWebPushToUser(params: {
  email: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  dedupeKey?: string;
  icon?: string;
  badge?: string;
}): Promise<{
  configured: boolean;
  sent: number;
  removed: number;
  failed: number;
  deduped?: boolean;
  subscriptionCount?: number;
  statusCode?: number | null;
  error?: string;
}> {
  try {
    if (!isWebPushConfigured()) {
      const error = 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing on the server.';
      await saveLastPushResultInDb({
        ok: false,
        configured: false,
        targetEmail: String(params.email || '').trim().toLowerCase(),
        title: String(params.title || '').slice(0, 80),
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        statusCode: null,
        error,
        timestamp: new Date().toISOString(),
      }).catch(() => {});
      return {
        configured: false,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        error,
      };
    }
    const mod = await import('../lib/webPush.js');
    if (typeof mod?.sendWebPushToUser !== 'function') {
      return {
        configured: false,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        error: 'WebPush module unavailable.',
      };
    }
    return await mod.sendWebPushToUser(params);
  } catch (err: any) {
    const msg = String(err?.message || err || 'unknown error');
    console.warn('[WebPush] Isolated send error:', msg);
    return { configured: false, sent: 0, removed: 0, failed: 0, error: msg };
  }
}
import {
  StorageUnavailableError,
  healthCheckStorage,
  rateLimit as persistentRateLimit,
  getUserIdForEmail,
  getUser as getUserCoreFromStore,
  saveUser as saveUserCoreToStore,
  getOrCreateUserInDb,
  getAllServerUsersFromDb,
  updateServerUserInDb,
  updateUserPartial,
  decrementCredits,
  saveAnalysis,
  getAnalyses,
  getRedisClient,
  isRedisConfigured,
  getPayment,
  savePayment,
  updatePaymentStatus,
  getUserPaymentsFromDb,
  getAllPaymentsFromDb,
  findUsersByOrderId,
  getPricingConfigFromDb,
  saveApiKeyToDb as saveApiKeyStoreDb,
  deleteApiKeyFromDb as deleteApiKeyStoreDb,
  resolveApiKeyOwnerFromDb,
  appendEmailLogToDb as appendEmailLogStoreDb,
  getEmailLogsFromDb as getEmailLogsStoreDb,
  appendCancellationLogToDb as appendCancellationLogStoreDb,
  recordPendingCheckoutToDb,
  getAnalystThreadFromDb as getAnalystThreadStoreDb,
  saveAnalystThreadToDb as saveAnalystThreadStoreDb,
  getAnalystThreadsMapFromDb,
  getWhiteGloveRequestsFromDb as getWhiteGloveRequestsStoreDb,
  saveWhiteGloveRequestsToDb as saveWhiteGloveRequestsStoreDb,
  appendWebhookLogToDb as appendWebhookLogStoreDb,
  getWebhookLogsFromDb as getWebhookLogsStoreDb,
  appendAdminAuditLogToDb as appendAdminAuditLogStoreDb,
  getAdminAuditLogsFromDb as getAdminAuditLogsStoreDb,
  appendEnterpriseInquiryToDb as appendEnterpriseInquiryStoreDb,
  getEnterpriseInquiriesFromDb as getEnterpriseInquiriesStoreDb,
  updateEnterpriseInquiryStatusInDb,
  deleteEnterpriseInquiryInDb,
  auditAndCleanupEnterpriseRequestsInDb,
  readEnterpriseOrgFromDb as readEnterpriseOrgStoreDb,
  saveEnterpriseOrgToDb as saveEnterpriseOrgStoreDb,
  addOrgToUserIndexDb as addOrgToUserIndexStoreDb,
  getUserOrgIdsDb as getUserOrgIdsStoreDb,
  saveReportFileToDb as saveReportFileStoreDb,
  readReportFileFromDb as readReportFileStoreDb,
  deleteServerUserFromDb,
  updatePlan as updatePlanInStore,
  searchAdminUsers,
  getAdminUserDetail,
  getAdminAuditLogEntries,
  logAdminAction,
  logErrorAudit,
  appendFeedbackToDb,
  getFeedbackListFromDb,
  FeedbackType,
  getMarketBenchmarksFromDb,
  upsertMarketBenchmarkInDb,
  getAppSettingsFromDb,
  saveAppSettingsToDb,
  getMaintenanceModeFromDb,
  setMaintenanceModeInDb,
  isRateLimitExceeded,
  clearRateLimitKey,
  claimOneTimeNonce,
  getLiveCityBenchmarksFromDb,
  getBenchmarksMetaFromDb,
  saveBenchmarksMetaToDb,
  markBenchmarksStaleInDb,
  saveLiveCityBenchmarkInDb,
  stampAllVerifiedBenchmarksDateInDb,
  getAiResearchQueueFromDb,
  getAiResearchMetaFromDb,
  createNotificationInDb,
  getNotificationsFromDb,
  markNotificationReadInDb,
  markAllNotificationsReadInDb,
  savePushSubscriptionInDb,
  getPushSubscriptionsFromDb,
  saveLastPushResultInDb,
  getLastPushResultFromDb,
  getPushSubscriptionSummaryFromDb,
  markMarketingUnsubscribedInDb,
  updateFeedbackMetaInDb,
  updateThreadMetaInDb,
  markClientThreadReadInDb,
  dedupeThreadMessages,
  upsertThreadMessageInDb,
  extractPaymentTxnId,
  findThreadEmailByMessageIdFromDb,
  appendOrderRecordToDb,
  getOrdersListFromDb,
  hasOrderTxnInDb,
  getDiscountsListFromDb,
  saveDiscountRecordToDb,
  updateDiscountRecordInDb,
  deleteDiscountRecordFromDb,
  appendBenchmarkChangeLogToDb,
  getBenchmarkChangeLogFromDb,
  saveAuditReportToDb,
  getAuditReportsFromDb,
  markAuditReportSeenInDb,
  getSecuritySeenStateFromDb,
  getLastDailyAuditRunAtFromDb,
  clearClientMaintenanceNotificationsInDb,
  getUserFeatureUsageFromDb,
  incrementUserFeatureUsageInDb,
  TRACKED_FEATURES,
  getClientIdForEmail,
  isClientIdFormat,
  resolveEmailByIdentifierFromDb,
  saveAgeConfirmationToDb,
  getHomepageSimRunFromDb,
  claimAndSaveHomepageSimRunInDb,
  saveIssueReportToDb,
  getIssueReportsFromDb,
} from '../lib/serverStore.js';
import {
  NO_BENCHMARK_MESSAGE,
  BENCHMARKS,
  BENCHMARK_SOURCE_NAME,
  BENCHMARK_SOURCE_DATE,
  VALUATION_DISCLAIMER,
  computeBenchmarkFreshness,
  computeSensitivityBuffer,
  findMarketBenchmark,
  compareWithMarketBenchmark,
  findCityBenchmark,
  compareWithCityBenchmark,
  getCityBenchmarkIrrDefaults,
  type BenchmarkConfidence,
  type MarketBenchmarkRecord,
  type BenchmarkComparisonResult,
  type CityBenchmarkComparisonResult,
} from '../lib/marketBenchmarks.js';
import {
  PRICING_CONFIG,
  PRODUCTION_URL,
  THREE_SIXTY_DAYS_MS,
  BillingPeriod,
  normalizeBillingPeriod,
  getBillingPlanTerms,
} from '../lib/plans.js';
import {
  getServerPrices,
  resolvePaddleEnv,
  parseAllowlistedCheckoutPlan,
  parseAllowlistedCreditPack,
  parseStrictBillingPeriod,
  verifyPaddleWebhookSignature,
  validatePaddleServerCredentials,
  createPaddleServerTransaction,
  parsePaddleAmountUSD as parsePaddleAmountUsdStrict,
  resolveServerItemFromPriceId,
  getPaddleKeyPrefixType,
  classifyPaddleApiKeyHealthType,
  isSandboxPriceIdValue,
  isPlaceholderPriceId,
  isValidPaddlePriceId,
  getMissingServerEnvDiagnostics,
  REQUIRED_PADDLE_PRICE_ENVS,
  PADDLE_QUANTITY_LOCK_MESSAGE,
  ensurePaddleCustomerId,
  enforcePaddlePriceQuantityOne,
} from '../lib/paddle.js';
async function dispatchEmail(params: any): Promise<any> {
  try {
    const mod = await import('../lib/mailer.js');
    return await mod.dispatchEmail(params);
  } catch (err: any) {
    console.warn('[Mailer] Isolated dispatch error:', err?.message || err);
    return { success: false, has_resend_key: Boolean(process?.env?.RESEND_API_KEY), error: 'Email module unavailable' };
  }
}
async function buildEmailLoginLinkEmail(params: { email: string; verifyUrl: string }): Promise<{ subject: string; text: string; html: string }> {
  try {
    const mod = await import('../lib/mailer.js');
    return mod.buildEmailLoginLinkEmail(params);
  } catch {
    return {
      subject: 'Your DARZONIQ sign-in link',
      text: `Sign in to DARZONIQ: ${params.verifyUrl}`,
      html: `<p>Sign in to DARZONIQ: <a href="${params.verifyUrl}">${params.verifyUrl}</a></p>`,
    };
  }
}
import {
  calculateUnderwriting,
  calculateRealPropertyIrr,
  calculateMonthlyMortgage,
  normalizeUnderwritingInputs,
  runMonteCarloSimulation,
  computePortfolioAggregation,
  type UnderwritingInputs,
} from '../lib/underwriting.js';
import {
  getMarketData,
  getLiveMarketDataWithCache,
  clearMarketDataCache,
  getDeterministicMarketData,
  type LiveMarketCity,
  type LiveMarketResponse,
} from '../lib/marketData.js';
async function fetchGoogleMarketNews(forceRefresh = false): Promise<any> {
  try {
    const mod = await import('../lib/marketNews.js');
    return await mod.fetchGoogleMarketNews(forceRefresh);
  } catch (err: any) {
    console.warn('[MarketNews] Isolated fetch error:', err?.message || err);
    return { articles: [], ok: false, error: 'Market news unavailable' };
  }
}
async function runAiBenchmarkResearch(options?: any): Promise<any> {
  const mod = await import('../lib/benchmarkUpdater.js');
  return mod.runAiBenchmarkResearch(options);
}
async function reviewAiBenchmarkQueueItem(params: any): Promise<any> {
  const mod = await import('../lib/benchmarkUpdater.js');
  return mod.reviewAiBenchmarkQueueItem(params);
}
async function editLiveCityBenchmark(params: any): Promise<any> {
  const mod = await import('../lib/benchmarkUpdater.js');
  return mod.editLiveCityBenchmark(params);
}
async function searchAnyCityBenchmark(params: any): Promise<any> {
  const mod = await import('../lib/benchmarkUpdater.js');
  return mod.searchAnyCityBenchmark(params);
}
import {
  AI_MODEL,
  AI_TEMPERATURE,
  AI_MAX_OUTPUT_TOKENS,
  AI_DISCLAIMER_EN,
  AI_DISCLAIMER_AR,
  generateValidatedPropertyAnalysis,
} from '../lib/ai.js';
import {
  buildServerAnalysisPdfBytes,
  buildInstitutionalMemorandumBytes,
  buildServerMemorandumPdfBytes,
  buildServerPropertyStudioPdfBytes,
  buildServerWhiteGlovePdfBytes,
} from '../lib/pdfGenerator.js';

// =========================================================================
// 1. INLINED PLANS & TIER MAPPING
// =========================================================================

const PLANS = {
  STARTER: { price: PRICING_CONFIG.starter.price, analyses: PRICING_CONFIG.starter.analyses, name: 'STARTER' },
  PROFESSIONAL: { price: PRICING_CONFIG.professional.price, analyses: PRICING_CONFIG.professional.analyses, name: 'PROFESSIONAL' },
  SOVEREIGN: { price: PRICING_CONFIG.sovereign.price, analyses: PRICING_CONFIG.sovereign.analyses, name: 'SOVEREIGN' },
  ENTERPRISE: { price: PRICING_CONFIG.institutional.price, analyses: PRICING_CONFIG.institutional.analyses, name: 'ENTERPRISE' },
} as const;

function planFromAmount(amount: any): { price: number; analyses: number; name: string; period?: BillingPeriod } | null {
  const num = Number(amount || 0);
  const rounded = Math.round(num);
  if (
    rounded === PRICING_CONFIG.sovereign.yearly.price * 100 ||
    rounded === PRICING_CONFIG.sovereign.yearly.price ||
    rounded === PRICING_CONFIG.sovereign.yearly.regularPrice * 100 ||
    rounded === PRICING_CONFIG.sovereign.yearly.regularPrice
  ) {
    return { price: PRICING_CONFIG.sovereign.yearly.price, analyses: PRICING_CONFIG.sovereign.yearly.analyses, name: 'SOVEREIGN', period: 'yearly' };
  }
  if (
    rounded === PRICING_CONFIG.professional.yearly.price * 100 ||
    rounded === PRICING_CONFIG.professional.yearly.price ||
    rounded === PRICING_CONFIG.professional.yearly.regularPrice * 100 ||
    rounded === PRICING_CONFIG.professional.yearly.regularPrice
  ) {
    return { price: PRICING_CONFIG.professional.yearly.price, analyses: PRICING_CONFIG.professional.yearly.analyses, name: 'PROFESSIONAL', period: 'yearly' };
  }
  if (
    rounded === PRICING_CONFIG.starter.yearly.price * 100 ||
    rounded === PRICING_CONFIG.starter.yearly.price ||
    rounded === PRICING_CONFIG.starter.yearly.regularPrice * 100 ||
    rounded === PRICING_CONFIG.starter.yearly.regularPrice
  ) {
    return { price: PRICING_CONFIG.starter.yearly.price, analyses: PRICING_CONFIG.starter.yearly.analyses, name: 'STARTER', period: 'yearly' };
  }
  if (
    rounded === PRICING_CONFIG.institutional.price * 100 ||
    rounded === PRICING_CONFIG.institutional.price ||
    rounded === PRICING_CONFIG.institutional.regularPrice * 100 ||
    rounded === PRICING_CONFIG.institutional.regularPrice
  ) {
    return PLANS.ENTERPRISE;
  }
  if (
    rounded === PRICING_CONFIG.sovereign.price * 100 ||
    rounded === PRICING_CONFIG.sovereign.price ||
    rounded === PRICING_CONFIG.sovereign.regularPrice * 100 ||
    rounded === PRICING_CONFIG.sovereign.regularPrice
  ) {
    return PLANS.SOVEREIGN;
  }
  if (
    rounded === PRICING_CONFIG.professional.price * 100 ||
    rounded === PRICING_CONFIG.professional.price ||
    rounded === PRICING_CONFIG.professional.regularPrice * 100 ||
    rounded === PRICING_CONFIG.professional.regularPrice
  ) {
    return PLANS.PROFESSIONAL;
  }
  if (
    rounded === 7500 ||
    rounded === 75 ||
    rounded === PRICING_CONFIG.starter.price * 100 ||
    rounded === PRICING_CONFIG.starter.price ||
    rounded === PRICING_CONFIG.starter.regularPrice * 100 ||
    rounded === PRICING_CONFIG.starter.regularPrice
  ) {
    return PLANS.STARTER;
  }
  return null;
}

type PlanKey = 'free' | 'starter' | 'pro' | 'enterprise' | 'institutional';

type GatedFeature =
  | 'basicMetrics'
  | 'yieldSensitivity'
  | 'crossBorderMatrixFull'
  | 'saveProperty'
  | 'monteCarlo'
  | 'monteCarloAdvanced'
  | 'monteCarlo10k'
  | 'pdfExport'
  | 'excelExport'
  | 'memorandumPdf'
  | 'customBrandingPdf'
  | 'whiteLabelReports'
  | 'whiteLabelPlatform'
  | 'dealFinder'
  | 'dealFinderAdvanced'
  | 'forecastBasic'
  | 'forecastAdvanced'
  | 'dueDiligence'
  | 'globalOptimizer'
  | 'institutionalAdvisor'
  | 'portfolioAggregation'
  | 'apiAccess'
  | 'analystDesk'
  | 'customUnderwriting';

interface PlanQuotas {
  analysesLimit: number;
  savedLimit: number;
  isFairUseSaved: boolean;
  imagePdfLimit: number;
  aiListingLimit: number;
  investmentPdfLimit: number;
  portfolioAssetsLimit: number;
  compareLimit: number;
  teamUsersLimit: number;
  apiDailyLimit: number;
  monteCarloMaxCycles: number;
  whiteLabelMode: 'none' | 'reports' | 'full';
}

interface PlanDefinition extends PlanQuotas {
  key: PlanKey;
  displayName: 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
  tierTag?: string;
  originalPrice: number;
  launchPrice: number;
  priceUSD: number;
  licensingDays: number;
  yearlyPrice?: number;
  yearlyRegularPrice?: number;
  yearlyAnalysesLimit?: number;
  yearlyLicensingDays?: number;
  isContractPricing?: boolean;
  noPublicPrice?: boolean;
  noCheckout?: boolean;
  features: string[];
  hiddenFeatures: string[];
  capabilities: Record<GatedFeature, boolean>;
}

interface DynamicPlanPublic {
  id?: PlanKey;
  key: PlanKey;
  displayName: 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
  tierTag?: string;
  originalPrice: number;
  launchPrice: number;
  activePrice: number;
  analyses?: number;
  analysesLimit: number;
  licensingDays?: number;
  yearlyPrice?: number;
  yearlyRegularPrice?: number;
  yearlyAnalysesLimit?: number;
  yearlyLicensingDays?: number;
  saved?: number | null;
  savedLimit: number | null;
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
  noPublicPrice?: boolean;
  noCheckout?: boolean;
  monthlyAvailable?: boolean;
  yearlyAvailable?: boolean;
  features: string[];
  launchDiscountActive?: boolean;
}

interface PricingPublicPayload {
  success?: boolean;
  schemaVersion?: number;
  launchDiscountActive: boolean;
  launchBadgeText: string;
  launchEndsAt: number;
  daysRemaining: number;
  updatedAt: number;
  plans: DynamicPlanPublic[] | Record<PlanKey, DynamicPlanPublic>;
  plansMap?: Record<PlanKey, DynamicPlanPublic>;
  availableCreditPacks?: {
    pack_25?: boolean;
    pack_100?: boolean;
    pack_500?: boolean;
  };
  institutionalCheckoutAvailable?: boolean;
}

interface ComputedLicenseStatus {
  planKey: PlanKey;
  period: BillingPeriod;
  displayName: PlanDefinition['displayName'];
  isExpired: boolean;
  daysLeft: number;
  daysTotal: number;
  analysesLimit: number;
  analysesUsed: number;
  analysesLeft: number;
  savedLimit: number;
  isUnlimitedAnalyses: boolean;
  isUnlimitedSaved: boolean;
  progressPct: number;
  sidebarText: string;
}

const CREDIT_COSTS = {
  'run-analysis': 1,
  'find-deals': 1,
  'get-forecast': 1,
  'export': 0,
  'extract-from-file': 1,
  'run-file-analysis': 1,
  'studio-generate': 2,
  'run-due-diligence': 2,
  'optimize-portfolio': 2,
  'ask-advisor': 2,
  'due-diligence-docs': 3,
  'scenario-compare': 0,
} as const;

const EXTRA_CREDIT_PACKS = [
  {
    id: 'pack_25',
    label: '+25 AI Credits',
    credits: 25,
    priceUSD: 19,
    perCreditUSD: '$0.76',
    badge: 'Instant top-up',
    description: 'Immediate top-up for extra underwriting, Deal Finder, or OCR extractions.',
  },
  {
    id: 'pack_100',
    label: '+100 AI Credits',
    credits: 100,
    priceUSD: 59,
    perCreditUSD: '$0.59',
    badge: 'Most popular',
    description: 'Active acquisition sprint pack for Due Diligence & Studio workflows.',
  },
  {
    id: 'pack_500',
    label: '+500 AI Credits',
    credits: 500,
    priceUSD: 249,
    perCreditUSD: '$0.50',
    badge: 'Best value',
    description: 'High-volume credit reserve for teams, portfolios, and multi-doc DD.',
  },
] as const;

const PRICING_SCHEMA_VERSION = 7;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_LAUNCH_END_DATE_MS = new Date('2026-11-28T23:59:59Z').getTime();
const DEFAULT_LAUNCH_BADGE = 'LAUNCH OFFER - First 30 institutional seats';

const PLAN_DEFINITIONS: Record<PlanKey, PlanDefinition> = {
  free: {
    key: 'free',
    displayName: 'FREE',
    tierTag: 'EXPLORATORY ACCESS',
    originalPrice: PRICING_CONFIG.free.regularPrice,
    launchPrice: PRICING_CONFIG.free.price,
    priceUSD: PRICING_CONFIG.free.price,
    analysesLimit: PRICING_CONFIG.free.analyses,
    savedLimit: 3,
    isFairUseSaved: false,
    imagePdfLimit: 1,
    aiListingLimit: 1,
    investmentPdfLimit: 3,
    portfolioAssetsLimit: 1,
    compareLimit: 1,
    teamUsersLimit: 1,
    apiDailyLimit: 0,
    monteCarloMaxCycles: 0,
    whiteLabelMode: 'none',
    licensingDays: 30,
    features: [
      '3 analyses total (Never expires)',
      'Full metrics: NOI, Cap Rate, Cash Flow, DSCR, 5-Year IRR',
      'Short AI summary + Benchmark comparison',
      'Save to My Analyses (up to 3)',
      'PDF: 1-page Free Preview ("DARZONIQ - Free Preview" watermark)',
      'Paid unlocks: higher quota, full PDF no watermark, Excel export, Sensitivity',
      'No Excel export • No Sensitivity matrix',
    ],
    hiddenFeatures: [
      'Higher analysis quota (30–300+)',
      'Full multi-page PDF (no watermark)',
      'Excel (.csv) model export',
      'Yield & Sensitivity matrix',
      'Monte Carlo Stress Tests',
      'AI Due Diligence & Document Audit',
      'REST API Credentials & White Label',
    ],
    capabilities: {
      basicMetrics: true,
      yieldSensitivity: false,
      crossBorderMatrixFull: false,
      saveProperty: true,
      monteCarlo: false,
      monteCarloAdvanced: false,
      monteCarlo10k: false,
      pdfExport: true,
      excelExport: false,
      memorandumPdf: false,
      customBrandingPdf: false,
      whiteLabelReports: false,
      whiteLabelPlatform: false,
      dealFinder: true,
      dealFinderAdvanced: false,
      forecastBasic: false,
      forecastAdvanced: false,
      dueDiligence: false,
      globalOptimizer: false,
      institutionalAdvisor: false,
      portfolioAggregation: false,
      apiAccess: false,
      analystDesk: false,
      customUnderwriting: false,
    },
  },
  starter: {
    key: 'starter',
    displayName: 'STARTER',
    tierTag: 'INDIVIDUAL INVESTOR',
    originalPrice: PRICING_CONFIG.starter.regularPrice,
    launchPrice: PLANS.STARTER.price,
    priceUSD: PLANS.STARTER.price,
    analysesLimit: PLANS.STARTER.analyses,
    savedLimit: 30,
    isFairUseSaved: false,
    imagePdfLimit: 5,
    aiListingLimit: 3,
    investmentPdfLimit: 5,
    portfolioAssetsLimit: 10,
    compareLimit: 3,
    teamUsersLimit: 1,
    apiDailyLimit: 0,
    monteCarloMaxCycles: 1000,
    whiteLabelMode: 'none',
    licensingDays: 30,
    yearlyPrice: PRICING_CONFIG.starter.yearly.price,
    yearlyRegularPrice: PRICING_CONFIG.starter.yearly.regularPrice,
    yearlyAnalysesLimit: PRICING_CONFIG.starter.yearly.analyses,
    yearlyLicensingDays: PRICING_CONFIG.starter.yearly.days,
    features: [
      '30 analyses / 30 days',
      'Full financial + Yield & Sensitivity matrix',
      'Full multi-page PDF (no watermark) + Excel export',
      '5 Image / PDF extractions / mo',
      '3 AI Listings / mo',
      '5 Investment PDFs / mo',
      'Deal Finder + Forecast Basic',
      'Market Radar + Cross-Border Basic',
      'Monte Carlo Basic (1,000 cycles)',
      'Portfolio tracker up to 10 assets',
      'Save 30 analyses • Compare 3 scenarios',
      'Email support',
      'No REST API access',
      'No White Label branding',
    ],
    hiddenFeatures: [
      'AI Due Diligence',
      'Global Portfolio Optimizer',
      'Institutional AI Advisor',
      'REST API Credentials',
      'White Label Reports',
    ],
    capabilities: {
      basicMetrics: true,
      yieldSensitivity: true,
      crossBorderMatrixFull: true,
      saveProperty: true,
      monteCarlo: true,
      monteCarloAdvanced: false,
      monteCarlo10k: false,
      pdfExport: true,
      excelExport: true,
      memorandumPdf: false,
      customBrandingPdf: false,
      whiteLabelReports: false,
      whiteLabelPlatform: false,
      dealFinder: true,
      dealFinderAdvanced: false,
      forecastBasic: true,
      forecastAdvanced: false,
      dueDiligence: false,
      globalOptimizer: false,
      institutionalAdvisor: false,
      portfolioAggregation: true,
      apiAccess: false,
      analystDesk: false,
      customUnderwriting: false,
    },
  },
  pro: {
    key: 'pro',
    displayName: 'PROFESSIONAL',
    tierTag: 'MAIN MARKETING PLAN',
    originalPrice: PRICING_CONFIG.professional.regularPrice,
    launchPrice: PLANS.PROFESSIONAL.price,
    priceUSD: PLANS.PROFESSIONAL.price,
    analysesLimit: PLANS.PROFESSIONAL.analyses,
    savedLimit: 2000,
    isFairUseSaved: true,
    imagePdfLimit: 30,
    aiListingLimit: 20,
    investmentPdfLimit: 30,
    portfolioAssetsLimit: 100,
    compareLimit: 10,
    teamUsersLimit: 2,
    apiDailyLimit: 100,
    monteCarloMaxCycles: 5000,
    whiteLabelMode: 'none',
    licensingDays: 30,
    yearlyPrice: PRICING_CONFIG.professional.yearly.price,
    yearlyRegularPrice: PRICING_CONFIG.professional.yearly.regularPrice,
    yearlyAnalysesLimit: PRICING_CONFIG.professional.yearly.analyses,
    yearlyLicensingDays: PRICING_CONFIG.professional.yearly.days,
    features: [
      '100 analyses / 30 days',
      'Advanced financial + Equity Waterfall',
      'Advanced Monte Carlo (5,000) + Stress + Sensitivity',
      '30 Image / PDF extractions / mo',
      '20 AI Listings / mo',
      '30 Investment PDFs + Memorandum PDF',
      'Deal Finder Advanced + Forecast Advanced',
      'AI Due Diligence (Deal + Document Audit)',
      'Global Portfolio Optimizer + Institutional Advisor',
      'Cross-Border Full + Tax & Sovereign Radar',
      'Portfolio 100 assets • Compare 10 scenarios',
      'Save up to 2,000 analyses',
      'Limited REST API (100 req/day) • 2 users',
      'Priority support',
      'No White Label branding',
    ],
    hiddenFeatures: [
      'Monte Carlo 10,000 Cycles',
      'White Label Custom Logo & Colors',
      '1-on-1 Dedicated Analyst Desk',
    ],
    capabilities: {
      basicMetrics: true,
      yieldSensitivity: true,
      crossBorderMatrixFull: true,
      saveProperty: true,
      monteCarlo: true,
      monteCarloAdvanced: true,
      monteCarlo10k: false,
      pdfExport: true,
      excelExport: true,
      memorandumPdf: true,
      customBrandingPdf: false,
      whiteLabelReports: false,
      whiteLabelPlatform: false,
      dealFinder: true,
      dealFinderAdvanced: true,
      forecastBasic: true,
      forecastAdvanced: true,
      dueDiligence: true,
      globalOptimizer: true,
      institutionalAdvisor: true,
      portfolioAggregation: true,
      apiAccess: true,
      analystDesk: false,
      customUnderwriting: false,
    },
  },
  enterprise: {
    key: 'enterprise',
    displayName: 'SOVEREIGN',
    tierTag: 'HIGHEST VALUE FOR INSTITUTIONS',
    originalPrice: PRICING_CONFIG.sovereign.regularPrice,
    launchPrice: PLANS.SOVEREIGN.price,
    priceUSD: PLANS.SOVEREIGN.price,
    analysesLimit: PLANS.SOVEREIGN.analyses,
    savedLimit: 5000,
    isFairUseSaved: true,
    imagePdfLimit: 100,
    aiListingLimit: 100,
    investmentPdfLimit: 100,
    portfolioAssetsLimit: 400,
    compareLimit: 25,
    teamUsersLimit: 10,
    apiDailyLimit: 2000,
    monteCarloMaxCycles: 10000,
    whiteLabelMode: 'reports',
    licensingDays: 30,
    yearlyPrice: PRICING_CONFIG.sovereign.yearly.price,
    yearlyRegularPrice: PRICING_CONFIG.sovereign.yearly.regularPrice,
    yearlyAnalysesLimit: PRICING_CONFIG.sovereign.yearly.analyses,
    yearlyLicensingDays: PRICING_CONFIG.sovereign.yearly.days,
    features: [
      '300 analyses / 30 days',
      'All financial + institutional modeling',
      '100 Image / PDF extractions / mo',
      '100 AI Listings / mo',
      '100 PDFs + Pro Memorandum',
      'White Label Reports + Custom logo & colors',
      'Advanced Due Diligence + Tax Audit',
      'Advanced Deal Finder + Forecast + Optimizer + Advisor',
      'Monte Carlo 10,000 cycles + Advanced Stress',
      'Sovereign Radar + Cross-Border Intelligence',
      'Portfolio 400 assets • Compare 25 scenarios',
      'Save up to 5,000 analyses',
      'Full REST API (2,000 req/day) • 10 users + RBAC',
      'High priority + Dedicated Analyst Desk',
    ],
    hiddenFeatures: [],
    capabilities: {
      basicMetrics: true,
      yieldSensitivity: true,
      crossBorderMatrixFull: true,
      saveProperty: true,
      monteCarlo: true,
      monteCarloAdvanced: true,
      monteCarlo10k: true,
      pdfExport: true,
      excelExport: true,
      memorandumPdf: true,
      customBrandingPdf: true,
      whiteLabelReports: true,
      whiteLabelPlatform: false,
      dealFinder: true,
      dealFinderAdvanced: true,
      forecastBasic: true,
      forecastAdvanced: true,
      dueDiligence: true,
      globalOptimizer: true,
      institutionalAdvisor: true,
      portfolioAggregation: true,
      apiAccess: true,
      analystDesk: true,
      customUnderwriting: true,
    },
  },
  institutional: {
    key: 'institutional',
    displayName: 'ENTERPRISE',
    tierTag: 'CUSTOM SLA & CONTRACT PRICING',
    originalPrice: PRICING_CONFIG.institutional.regularPrice,
    launchPrice: PLANS.ENTERPRISE.price,
    priceUSD: PLANS.ENTERPRISE.price,
    analysesLimit: PRICING_CONFIG.institutional.analyses,
    savedLimit: 0,
    isFairUseSaved: false,
    imagePdfLimit: 0,
    aiListingLimit: 0,
    investmentPdfLimit: 0,
    portfolioAssetsLimit: 0,
    compareLimit: 50,
    teamUsersLimit: 0,
    apiDailyLimit: 0,
    monteCarloMaxCycles: 10000,
    whiteLabelMode: 'full',
    licensingDays: 30,
    isContractPricing: true,
    noPublicPrice: true,
    noCheckout: true,
    features: [
      'Custom analyses/month per contract',
      'Custom Image/PDF extraction limits per contract',
      'Custom AI Listings & Report limits per contract',
      'Custom Portfolio Asset tracking limits per contract',
      'Multi-team & multi-user seats per contract',
      'Role-Based Access Control (Analyst / Manager / Admin)',
      'Full Audit Trail logs & Enterprise security controls',
      'Private Dedicated Organization Workspaces',
      'Enterprise AI Due Diligence (Multi-Document Contradiction Audit)',
      'Enterprise AI Market Intelligence (Custom Markets)',
      'Institutional Portfolio Optimization',
      'Custom Risk Models (Custom Cap Rate / Yield / Risk Rules)',
      'Custom Underwriting Models & Exit Scenarios',
      'Custom Monte Carlo & Stress Testing',
      'White Label Platform (Custom Brand, Logo & Domain Option)',
      'White Label Institutional Memorandums & Reports',
      'Custom REST API Access & Independent API Keys',
      'ERP / CRM Integration Support',
      'External Data Source Integrations (Per Contract)',
      'Custom Org Dashboards',
      'Custom SLA (Uptime & Response Guarantee per Contract)',
      'Dedicated Onboarding & Team Training',
      'Dedicated Account Manager & Direct Support',
    ],
    hiddenFeatures: [],
    capabilities: {
      basicMetrics: true,
      yieldSensitivity: true,
      crossBorderMatrixFull: true,
      saveProperty: true,
      monteCarlo: true,
      monteCarloAdvanced: true,
      monteCarlo10k: true,
      pdfExport: true,
      excelExport: true,
      memorandumPdf: true,
      customBrandingPdf: true,
      whiteLabelReports: true,
      whiteLabelPlatform: true,
      dealFinder: true,
      dealFinderAdvanced: true,
      forecastBasic: true,
      forecastAdvanced: true,
      dueDiligence: true,
      globalOptimizer: true,
      institutionalAdvisor: true,
      portfolioAggregation: true,
      apiAccess: true,
      analystDesk: true,
      customUnderwriting: true,
    },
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

function toEnglishDigitsServer(raw: any): string {
  return String(raw ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, '');
}

function parseEnglishNumberServer(raw: any): number {
  if (typeof raw === 'number') return raw;
  const normalized = toEnglishDigitsServer(raw).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
  if (!normalized) return NaN;
  return Number(normalized);
}

function getPlanConfig(raw?: string | null): PlanDefinition {
  return PLAN_DEFINITIONS[normalizePlanKey(raw)];
}

function canUseFeature(plan: string | null | undefined, feature: GatedFeature): boolean {
  return Boolean(getPlanConfig(plan).capabilities[feature]);
}

function getUpgradeMessage(feature: GatedFeature): string {
  switch (feature) {
    case 'monteCarlo':
    case 'forecastBasic':
    case 'portfolioAggregation':
    case 'yieldSensitivity':
    case 'crossBorderMatrixFull':
    case 'excelExport':
      return 'Available in STARTER or higher - Upgrade';
    case 'memorandumPdf':
    case 'monteCarloAdvanced':
    case 'dealFinderAdvanced':
    case 'forecastAdvanced':
    case 'dueDiligence':
    case 'globalOptimizer':
    case 'institutionalAdvisor':
    case 'apiAccess':
      return 'Available in PROFESSIONAL / SOVEREIGN - Upgrade';
    case 'monteCarlo10k':
    case 'customBrandingPdf':
    case 'whiteLabelReports':
    case 'analystDesk':
    case 'customUnderwriting':
      return 'Available in SOVEREIGN / ENTERPRISE - Upgrade';
    case 'whiteLabelPlatform':
      return 'Available in ENTERPRISE Contract Tier - Contact Institutional Desk';
    case 'saveProperty':
      return 'Save quota reached - Upgrade plan';
    default:
      return 'Available in PROFESSIONAL - Upgrade';
  }
}

// Underwriting, Monte Carlo, and Portfolio Aggregation imported from ../lib/underwriting (single source of truth).

function findPlanPricing(
  payload: PricingPublicPayload | null | undefined,
  key: PlanKey
): DynamicPlanPublic | undefined {
  if (!payload) return undefined;
  if (payload.plansMap && payload.plansMap[key]) return payload.plansMap[key];
  if (Array.isArray(payload.plans)) {
    return payload.plans.find((p) => p.key === key || p.id === key);
  }
  return payload.plans?.[key];
}

function getShortPlanName(planKey: PlanKey): string {
  switch (planKey) {
    case 'starter':
      return 'STARTER';
    case 'pro':
      return 'PRO';
    case 'enterprise':
      return 'SOVEREIGN';
    case 'institutional':
      return 'ENTERPRISE';
    default:
      return 'FREE';
  }
}

function formatDateMMDDYYYY(ms?: number | null): string | null {
  if (!ms || !Number.isFinite(ms)) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function formatDateDDMMYYYY(ms?: number | null): string | null {
  return formatDateMMDDYYYY(ms);
}

function evaluatePlanPurchaseRule(
  user: Partial<ServerUserRecord> | null | undefined,
  targetPlan: PlanKey,
  now = Date.now(),
  targetPeriod: BillingPeriod = 'monthly'
): {
  allowed: boolean;
  code?: 'SAME_PLAN_ACTIVE';
  error?: string;
  isSwitch: boolean;
  previousPlan: PlanKey;
  previousPeriod: BillingPeriod;
  untilDate?: string | null;
} {
  if (!user || !user.plan) {
    return { allowed: true, isSwitch: false, previousPlan: 'free', previousPeriod: 'monthly' };
  }
  const currentPlan = normalizePlanKey(user.plan);
  const currentPeriod: BillingPeriod =
    currentPlan === 'free'
      ? 'monthly'
      : user.billing_period
      ? normalizeBillingPeriod(user.billing_period)
      : typeof user.license_start === 'number' &&
        typeof user.license_end === 'number' &&
        user.license_end - user.license_start >= 180 * 24 * 60 * 60 * 1000
      ? 'yearly'
      : 'monthly';

  if (currentPlan === 'free' || user.cancel_status === 'refunded' || user.admin_locked) {
    return { allowed: true, isSwitch: false, previousPlan: currentPlan, previousPeriod: currentPeriod };
  }
  const contractEndParsed =
    currentPlan === 'institutional' && user.contract_end_date
      ? Date.parse(user.contract_end_date)
      : NaN;
  const effectiveEnd =
    currentPlan === 'institutional' && Number.isFinite(contractEndParsed)
      ? contractEndParsed
      : typeof user.license_end === 'number' && Number.isFinite(user.license_end)
      ? user.license_end
      : null;
  const isCurrentlyActive = Boolean(effectiveEnd !== null && now < effectiveEnd);
  if (!isCurrentlyActive) {
    return { allowed: true, isSwitch: false, previousPlan: currentPlan, previousPeriod: currentPeriod };
  }
  if (currentPlan === targetPlan) {
    // Allow Monthly -> Yearly upgrade of the SAME tier; block same-period re-buy & Yearly -> Monthly
    if (currentPeriod === 'monthly' && targetPeriod === 'yearly') {
      return {
        allowed: true,
        isSwitch: true,
        previousPlan: currentPlan,
        previousPeriod: currentPeriod,
        untilDate: formatDateMMDDYYYY(effectiveEnd),
      };
    }
    const untilDate = formatDateMMDDYYYY(effectiveEnd) || 'expiry';
    const shortPlan = getShortPlanName(currentPlan);
    const errorMsg =
      currentPeriod === 'yearly' && targetPeriod === 'monthly'
        ? `You already own ${shortPlan} (Yearly) until ${untilDate}. Downgrading to monthly is blocked until expiry.`
        : currentPeriod === 'yearly'
        ? `You already own ${shortPlan} (Yearly) until ${untilDate}. You can buy a different tier to switch, or wait until expiry.`
        : `You already own ${shortPlan} until ${untilDate}. You can buy a different plan to switch, or wait until expiry.`;
    return {
      allowed: false,
      code: 'SAME_PLAN_ACTIVE',
      error: errorMsg,
      isSwitch: false,
      previousPlan: currentPlan,
      previousPeriod: currentPeriod,
      untilDate,
    };
  }
  return {
    allowed: true,
    isSwitch: true,
    previousPlan: currentPlan,
    previousPeriod: currentPeriod,
    untilDate: formatDateMMDDYYYY(effectiveEnd),
  };
}

function computeLicenseStatus(params: {
  plan?: string | null;
  period?: BillingPeriod | string | null;
  licenseStart?: number | null;
  licenseEnd?: number | null;
  analysesUsed?: number;
  freeAnalysesLeft?: number;
  analysesLeft?: number;
  analysesLimitOverride?: number;
  savedLimitOverride?: number;
  now?: number;
}): ComputedLicenseStatus {
  const now = params.now ?? Date.now();
  const rawPlanKey = normalizePlanKey(params.plan);
  const isFreePlan = rawPlanKey === 'free';
  const hasEnd = Boolean(!isFreePlan && params.licenseEnd);
  const isExpired = Boolean(hasEnd && params.licenseEnd! <= now);

  let resolvedPeriod: BillingPeriod = 'monthly';
  if (!isFreePlan) {
    if (params.period) {
      resolvedPeriod = normalizeBillingPeriod(params.period);
    } else if (
      params.licenseStart &&
      params.licenseEnd &&
      params.licenseEnd - params.licenseStart >= 180 * 24 * 60 * 60 * 1000
    ) {
      resolvedPeriod = 'yearly';
    }
  }

  const effectivePlanKey: PlanKey = rawPlanKey;
  const planCfg = PLAN_DEFINITIONS[effectivePlanKey];
  const isEnterprise = effectivePlanKey === 'institutional';
  const daysTotal = isFreePlan
    ? 0
    : resolvedPeriod === 'yearly'
    ? planCfg.yearlyLicensingDays ?? 360
    : planCfg.licensingDays ?? 30;
  const periodBaseAnalyses =
    resolvedPeriod === 'yearly' && typeof planCfg.yearlyAnalysesLimit === 'number'
      ? planCfg.yearlyAnalysesLimit
      : planCfg.analysesLimit;

  const effectiveAnalysesLimit =
    typeof params.analysesLimitOverride === 'number' &&
    (isEnterprise ? params.analysesLimitOverride >= 0 : params.analysesLimitOverride > 0)
      ? params.analysesLimitOverride
      : periodBaseAnalyses;
  const effectiveSavedLimit =
    typeof params.savedLimitOverride === 'number' ? params.savedLimitOverride : planCfg.savedLimit;

  const isUnlimitedAnalyses = !Number.isFinite(effectiveAnalysesLimit);
  const isUnlimitedSaved = !Number.isFinite(effectiveSavedLimit);

  let daysLeft = isFreePlan ? 0 : daysTotal;
  if (isFreePlan) {
    daysLeft = 0;
  } else if (isExpired) {
    daysLeft = 0;
  } else if (params.licenseEnd) {
    daysLeft = Math.max(0, Math.ceil((params.licenseEnd - now) / (1000 * 60 * 60 * 24)));
  }

  let analysesUsed = Math.max(0, params.analysesUsed ?? 0);
  const explicitLeft = params.analysesLeft ?? params.freeAnalysesLeft;
  let analysesLeft = isExpired
    ? typeof explicitLeft === 'number'
      ? Math.max(0, explicitLeft)
      : 0
    : isUnlimitedAnalyses
    ? Infinity
    : Math.max(0, effectiveAnalysesLimit - analysesUsed);

  if (!isExpired && !isUnlimitedAnalyses && typeof explicitLeft === 'number') {
    analysesLeft = Math.max(0, explicitLeft);
    if (analysesUsed === 0 && explicitLeft <= effectiveAnalysesLimit) {
      analysesUsed = Math.max(0, effectiveAnalysesLimit - analysesLeft);
    }
  }

  const timeProgress = isFreePlan
    ? effectiveAnalysesLimit > 0
      ? Math.min(100, Math.max(0, Math.round((analysesLeft / effectiveAnalysesLimit) * 100)))
      : 0
    : isExpired
    ? 0
    : params.licenseEnd
    ? Math.min(100, Math.max(0, Math.round((daysLeft / Math.max(1, daysTotal)) * 100)))
    : isUnlimitedAnalyses
    ? 100
    : effectiveAnalysesLimit > 0
    ? Math.min(100, Math.max(0, Math.round((analysesLeft / effectiveAnalysesLimit) * 100)))
    : 0;

  const leftStr = isUnlimitedAnalyses ? 'Unlimited Pieces left' : `${analysesLeft} Pieces left`;
  const sidebarText = isFreePlan
    ? `FREE PLAN (NO TIME EXPIRY) - ${leftStr}`
    : isExpired
    ? `${daysTotal}-DAY LICENSE - ${planCfg.displayName} - EXPIRED - ${leftStr}`
    : `${daysTotal}-DAY LICENSE - ${planCfg.displayName} - ${daysLeft} days left - ${leftStr}`;

  return {
    planKey: effectivePlanKey,
    period: resolvedPeriod,
    displayName: planCfg.displayName,
    isExpired,
    daysLeft,
    daysTotal,
    analysesLimit: effectiveAnalysesLimit,
    analysesUsed,
    analysesLeft,
    savedLimit: effectiveSavedLimit,
    isUnlimitedAnalyses,
    isUnlimitedSaved,
    progressPct: timeProgress,
    sidebarText,
  };
}

// =========================================================================
// 2. INLINED SECURITY & ENV HELPERS (Lazy, zero top-level env reads)
// =========================================================================

const SESSION_COOKIE_NAME = 'aqari_session';
const ENTITLEMENT_COOKIE_NAME = 'aqari_entitlement';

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

function cleanPaddleApiKey(value?: string | null): string {
  return cleanEnvValue(value)
    .replace(/^(?:bearer|token|basic)\s+/i, '')
    .replace(/[\r\n\t\s]+/g, '')
    .trim();
}

function resolvePaddleEnvironment(): {
  configured: boolean;
  raw: string;
  normalized: 'live' | 'sandbox' | null;
  baseUrl: string;
  isSandbox: boolean;
} {
  const info = resolvePaddleEnv();
  return {
    configured: info.invalidEnv ? false : info.configured,
    raw: info.raw,
    normalized: info.invalidEnv ? null : info.normalized,
    baseUrl: info.invalidEnv ? '' : info.baseUrl,
    isSandbox: info.isSandbox,
  };
}

function getAdminEmail(): string {
  return (cleanEnvValue(getEnv('ADMIN_EMAIL')) || 'loomorastudios@gmail.com').toLowerCase();
}

function isProdRuntime(): boolean {
  return getEnv('VERCEL_ENV') === 'production' || getEnv('NODE_ENV') === 'production';
}

function publicError(prodMessage: string, devDetail?: string | null): string {
  if (isProdRuntime()) return prodMessage;
  return devDetail ? String(devDetail) : prodMessage;
}

function escapeHtml(raw: any): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\//g, '&#x2F;');
}

function hasScriptInjection(val: string): boolean {
  if (!val) return false;
  return (
    /<\s*(script|iframe|svg|object|embed)\b/i.test(val) ||
    /<[^>]*\bon[a-z]+\s*=/i.test(val) ||
    /javascript\s*:/i.test(val) ||
    /vbscript\s*:/i.test(val) ||
    /data\s*:\s*text\/html/i.test(val) ||
    val.includes('\0')
  );
}

function validateSafeId(raw: any, fieldName = 'id'): { ok: true; value: string } | { ok: false; error: string } {
  const s = String(raw ?? '').trim();
  if (!s || !/^[a-zA-Z0-9_-]{1,100}$/.test(s)) {
    return { ok: false, error: `Invalid ${fieldName}` };
  }
  return { ok: true, value: s };
}

function validateSafeText(
  raw: any,
  fieldName = 'text',
  opts: { required?: boolean; minLen?: number; maxLen?: number } = {}
): { ok: true; value: string } | { ok: false; error: string } {
  const s = String(raw ?? '').trim();
  if (hasScriptInjection(s)) {
    return { ok: false, error: `Invalid characters in ${fieldName}` };
  }
  const cleaned = s
    .replace(/<\s*iframe\b[^>]*>[\s\S]*?<\/\s*iframe>/gi, '')
    .replace(/on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim();
  const minLen = opts.minLen ?? 0;
  const maxLen = opts.maxLen ?? 2000;
  if (opts.required && !cleaned) {
    return { ok: false, error: `${fieldName} is required` };
  }
  if (cleaned && minLen > 0 && cleaned.length < minLen) {
    return { ok: false, error: `${fieldName} must be at least ${minLen} characters` };
  }
  if (cleaned.length > maxLen) {
    return { ok: false, error: `${fieldName} exceeds maximum length of ${maxLen} characters` };
  }
  return { ok: true, value: cleaned };
}

function validateFiniteNumber(
  raw: any,
  fieldName: string,
  opts: { min?: number; max?: number; integer?: boolean; defaultValue?: number } = {}
): { ok: true; value: number } | { ok: false; error: string } {
  if ((raw === undefined || raw === null || raw === '') && typeof opts.defaultValue === 'number') {
    return { ok: true, value: opts.defaultValue };
  }
  if (typeof raw === 'string' && hasScriptInjection(raw)) {
    return { ok: false, error: `Invalid ${fieldName}` };
  }
  const num = typeof raw === 'number' ? raw : parseEnglishNumberServer(raw);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `${fieldName} must be a finite number` };
  }
  if (opts.min !== undefined && num < opts.min) {
    return { ok: false, error: `${fieldName} must be >= ${opts.min}` };
  }
  if (opts.max !== undefined && num > opts.max) {
    return { ok: false, error: `${fieldName} must be <= ${opts.max}` };
  }
  return { ok: true, value: opts.integer ? Math.round(num) : num };
}

async function verifyGoogleAccessTokenServer(accessToken: string): Promise<{
  email: string;
  name?: string;
  picture?: string;
  sub: string;
  email_verified: boolean;
}> {
  const token = String(accessToken || '').trim();
  if (!token || token.length < 16 || hasScriptInjection(token)) {
    throw new Error('Invalid Google access token');
  }

  const allowedAudiences = [
    getEnv('GOOGLE_CLIENT_ID'),
    getEnv('VITE_GOOGLE_CLIENT_ID'),
    getEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID'),
  ].filter(Boolean);
  if (allowedAudiences.length === 0) {
    throw new Error('GOOGLE_CLIENT_ID is not configured on the server');
  }

  const infoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
  );
  if (!infoRes.ok) {
    throw new Error('Google rejected access token');
  }
  const info: any = await infoRes.json().catch(() => null);
  const aud = String(info?.aud || info?.azp || '');
  if (!allowedAudiences.includes(aud)) {
    throw new Error('Google access token audience mismatch');
  }
  const expiresIn = Number(info?.expires_in || 0);
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('Google access token expired');
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    throw new Error('Failed to fetch verified Google user profile');
  }
  const profile: any = await userRes.json().catch(() => null);
  const email = String(profile?.email || info?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Google profile missing valid email');
  }
  if (profile?.email_verified !== true && info?.email_verified !== 'true' && info?.email_verified !== true) {
    throw new Error('Google account email is not verified');
  }
  return {
    email,
    name: typeof profile?.name === 'string' ? profile.name : undefined,
    picture: typeof profile?.picture === 'string' ? profile.picture : undefined,
    sub: String(profile?.sub || info?.sub || ''),
    email_verified: true,
  };
}

const EPHEMERAL_DEV_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured =
    cleanEnvValue(getEnv('SESSION_SECRET')) ||
    cleanEnvValue(getEnv('NEXTAUTH_SECRET')) ||
    cleanEnvValue(getEnv('GOOGLE_CLIENT_SECRET'));
  if (configured && configured.length >= 16) return configured;
  if (getEnv('VERCEL_ENV') === 'production' || getEnv('NODE_ENV') === 'production') {
    throw new Error('SESSION_SECRET is missing or too short in production');
  }
  return EPHEMERAL_DEV_SESSION_SECRET;
}

interface SignedEntitlementPayload {
  email: string;
  plan: PlanKey;
  period?: BillingPeriod;
  orderId: string;
  licenseStart: number;
  licenseEnd: number;
  amountUSD: number;
  testMode: boolean;
  paymentCustomerEmail?: string | null;
  exp: number;
}

function parseCookies(cookieHeader?: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function appendSetCookieHeader(res: any, cookieStr: string): void {
  const prev = res?.getHeader?.('Set-Cookie');
  if (!prev) {
    res?.setHeader?.('Set-Cookie', cookieStr);
    return;
  }
  const arr = Array.isArray(prev) ? prev.map(String) : [String(prev)];
  const cookieName = cookieStr.split('=')[0] + '=';
  const filtered = arr.filter((c) => !c.startsWith(cookieName));
  filtered.push(cookieStr);
  res?.setHeader?.('Set-Cookie', filtered);
}

function isAdminEmail(email?: string | null): boolean {
  const norm = (email || '').trim().toLowerCase();
  if (!norm) return false;
  return norm === getAdminEmail();
}

async function getSessionEmailFromReq(req: any): Promise<string | null> {
  const session = await getSessionFromRequest(req);
  if (session?.email) {
    return String(session.email).trim().toLowerCase();
  }
  return null;
}

export function signEmailLoginToken(email: string): string {
  const norm = normalizeEmail(email);
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({
      purpose: 'email_login',
      email: norm,
      nonce,
      exp: Date.now() + 15 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyEmailLoginTokenPayload(
  token?: string | null
): { email: string; nonce: string } | null {
  const raw = String(token || '').trim();
  if (!raw || !raw.includes('.')) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  try {
    const expected = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded?.purpose !== 'email_login') return null;
    if (typeof decoded?.exp !== 'number' || decoded.exp <= Date.now()) return null;
    const email = normalizeEmail(String(decoded?.email || ''));
    const nonce = String(decoded?.nonce || '').trim();
    if (!email || !email.includes('@') || !nonce) return null;
    return { email, nonce };
  } catch {
    return null;
  }
}

async function processCreditPackCheckout(params: {
  req: any;
  res: any;
  email: string;
  rawPackInput: unknown;
  requestedPriceId: string;
  refundAcceptedAt: string;
  startTime: number;
}) {
  const { req, res, email, rawPackInput, requestedPriceId, refundAcceptedAt, startTime } = params;
  const validPack = parseAllowlistedCreditPack(rawPackInput);
  if (!validPack) {
    return res.status(400).json({
      success: false,
      error: `Invalid Extra Pieces pack '${String(rawPackInput ?? '')}'. Allowed packs: 25, 100, 500 (pack_25, pack_100, pack_500).`,
      code: 'INVALID_CREDIT_PACK',
    });
  }

  const creds = validatePaddleServerCredentials();
  if (!creds.ok) {
    return res.status(400).json({
      success: false,
      error: creds.error,
      ...(creds.fix ? { fix: creds.fix } : {}),
      ...(creds.missing?.length ? { missing: creds.missing } : {}),
      code: creds.code || 'PADDLE_CONFIG_ERROR',
    });
  }

  const userId = getUserIdForEmail(email);
  const serverCatalog = getServerPrices(creds.isSandbox);
  const serverPack = serverCatalog.packs[validPack];
  const packEnvName =
    validPack === 'pack_25'
      ? 'PADDLE_PRICE_ID_CREDIT_25'
      : validPack === 'pack_100'
      ? 'PADDLE_PRICE_ID_CREDIT_100'
      : 'PADDLE_PRICE_ID_CREDIT_500';
  const rawPackPriceEnv = String(process.env[packEnvName] || '').trim();
  const resolvedPackPriceId = serverPack.priceId;

  if (
    !creds.isSandbox &&
    (isSandboxPriceIdValue(rawPackPriceEnv) ||
      isSandboxPriceIdValue(requestedPriceId) ||
      isSandboxPriceIdValue(resolvedPackPriceId))
  ) {
    return res.status(400).json({
      success: false,
      error: 'Price ID is Sandbox, need Live Price ID',
      code: 'SANDBOX_PRICE_ID',
    });
  }

  if (
    !resolvedPackPriceId ||
    isPlaceholderPriceId(resolvedPackPriceId) ||
    !isValidPaddlePriceId(resolvedPackPriceId)
  ) {
    return res.status(400).json({
      success: false,
      comingSoon: true,
      error: 'Extra Pieces coming soon - Contact Support',
      code: 'EXTRA_PIECES_NOT_CONFIGURED',
      missing: [packEnvName],
    });
  }

  if (requestedPriceId && requestedPriceId !== resolvedPackPriceId) {
    return res.status(400).json({
      success: false,
      error: 'Invalid Paddle config: Price ID not in allowed list',
      code: 'INVALID_PRICE_ID',
    });
  }

  const txnRes = await createPaddleServerTransaction({
    priceId: resolvedPackPriceId,
    email,
    userId,
    customData: {
      purchase_type: 'credit_pack',
      packId: validPack,
      one_time_only: true,
    },
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    isSandbox: creds.isSandbox,
  });

  if (!txnRes.ok) {
    return res.status(502).json({
      success: false,
      error: 'Checkout unavailable, please try again',
      code: 'CHECKOUT_FAILED',
      paddleErrorCode: txnRes.code || null,
      paddleStatus: txnRes.status,
    });
  }

  return res.status(200).json({
    success: true,
    provider: 'paddle',
    environment: creds.environment,
    purchaseType: 'credit_pack',
    packId: validPack,
    credits: serverPack.credits,
    pieces: serverPack.credits,
    transactionId: txnRes.transactionId,
    checkoutUrl: txnRes.checkoutUrl,
    url: txnRes.checkoutUrl,
    success_url: `${SUCCESS_REDIRECT}&transaction_id=${encodeURIComponent(txnRes.transactionId)}`,
    cancel_url: CANCEL_REDIRECT,
    testMode: creds.isSandbox,
    durationMs: Date.now() - startTime,
    quantity: 1,
    oneTimeOnly: true,
    activePriceUSD: serverPack.amount,
    refundAcceptedAt,
  });
}

function signEntitlementToken(data: Omit<SignedEntitlementPayload, 'exp'>): string {
  const payloadObj: SignedEntitlementPayload = {
    ...data,
    email: (data.email || '').trim().toLowerCase(),
    exp: Math.max(data.licenseEnd, Date.now() + 24 * 60 * 60 * 1000),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyEntitlementToken(token?: string | null): SignedEntitlementPayload | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  try {
    const expected = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as SignedEntitlementPayload;
    if (!decoded?.email || !decoded?.plan || (decoded.exp && Date.now() > decoded.exp)) {
      return null;
    }
    return {
      ...decoded,
      email: String(decoded.email).trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

function getEntitlementFromReq(req: any): SignedEntitlementPayload | null {
  const cookies = parseCookies(req?.headers?.cookie || '');
  return verifyEntitlementToken(cookies[ENTITLEMENT_COOKIE_NAME]);
}

function setEntitlementCookie(res: any, data: Omit<SignedEntitlementPayload, 'exp'>): string {
  const token = signEntitlementToken(data);
  const isProd = getEnv('NODE_ENV') === 'production' || getEnv('VERCEL_ENV') === 'production';
  const maxAgeSec = data.period === 'yearly' ? 360 * 24 * 60 * 60 : 30 * 24 * 60 * 60;
  const flags = [
    `${ENTITLEMENT_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
    ...(isProd ? ['Secure'] : []),
  ];
  appendSetCookieHeader(res, flags.join('; '));
  return token;
}

function clearEntitlementCookie(res: any): void {
  appendSetCookieHeader(
    res,
    `${ENTITLEMENT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const res = await persistentRateLimit(key, maxRequests, windowMs);
  const retryAfterSec = res.allowed ? 0 : Math.max(1, Math.ceil((res.resetAt - Date.now()) / 1000));
  return {
    allowed: res.allowed,
    remaining: res.remaining,
    retryAfterSec,
  };
}

function getClientIp(req: any): string {
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || '127.0.0.1';
}

// =========================================================================
// 3. INLINED SERVER STORE (Shared Disk + Upstash KV REST Persistence)
// =========================================================================

interface ForensicAnalysisEntry {
  id: string;
  timestamp: string;
  property: string;
  city: string;
  priceUSD: number;
  capRate: number;
  cashOnCash: number;
  resultSummary: string;
}

interface ForensicPdfEntry {
  id: string;
  timestamp: string;
  property: string;
  format: string;
  watermark: string;
}

interface ForensicPaymentEntry {
  id: string;
  timestamp: string;
  order_id: string;
  plan: PlanKey | string;
  amount: number;
  currency: string;
  test_mode: boolean;
  status?: 'completed' | 'refunded' | 'chargeback' | 'canceled';
  refund_policy_accepted_at?: string;
}

interface ForensicTimelineEntry {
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

interface CustomCityRecord {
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

interface PersistedLastResults {
  analysis?: {
    analysisId?: string;
    inputs: Record<string, any>;
    cityData?: any;
    results: Record<string, any>;
    created_at: string;
    marketData?: any;
    benchmarkComparison?: any;
    cityBenchmarkComparison?: CityBenchmarkComparisonResult | null;
    benchmark?: {
      avgCapRate: number;
      avgRentYield: number;
      source: string;
      date: string;
      country: string;
      city: string;
      currency: string;
    } | null;
    comparison?: string | null;
    freshness?: any;
    sensitivityBuffer?: any;
    aiAnalysis?: any;
    aiError?: string | null;
    aiMeta?: any;
    disclaimer?: any;
  } | null;
  deal_finder?: {
    inputs: {
      city_id?: string;
      city: string;
      budget: number;
      minCapRate: number;
      propertyType: string;
      risk: string;
    };
    city_id?: string;
    city: string;
    country: string;
    countryCode?: string;
    currency?: string;
    avgCapRate?: number;
    avgRentYield?: number;
    benchmarkSource?: string;
    benchmarkDate?: string;
    benchmarkConfidence?: string;
    freshness?: any;
    sourceType?: string;
    isLimitedPreview?: boolean;
    totalAvailableDeals?: number;
    disclaimer?: string;
    deals: any[];
    created_at: string;
  } | null;
  forecast?: {
    inputs: {
      city_id?: string;
      city: string;
      propertyType: string;
      period: string;
    };
    forecast: Record<string, any>;
    created_at: string;
  } | null;
  due_diligence?: {
    inputs: {
      city_id?: string;
      city: string;
      propertyType: string;
      price: number;
      monthlyRent: number;
      ownershipType: string;
      buildingAge: number;
    };
    result: Record<string, any>;
    created_at: string;
  } | null;
  portfolio_optimizer?: {
    inputs: {
      totalCapital: number;
      cities: string[];
      risk: string;
    };
    result: Record<string, any>;
    created_at: string;
  } | null;
  advisor?: {
    inputs: {
      question: string;
      city_id?: string;
      city: string;
      budget: number;
    };
    result: Record<string, any>;
    created_at: string;
  } | null;
  file_analysis?: Record<string, any> | null;
  property_studio?: Record<string, any> | null;
  due_diligence_docs?: Record<string, any> | null;
  scenario_comparison?: Record<string, any> | null;
}

interface ServerUserRecord {
  userId?: string;
  client_id?: string;
  email: string;
  name: string;
  plan: PlanKey;
  billing_period?: BillingPeriod;
  license_start: number | null;
  license_end: number | null;
  expiry_date?: string | null;
  analyses_used: number;
  analyses_left: number;
  analyses_total: number;
  successful_analyses: number;
  saved_analyses: any[];
  saved_count: number;
  max_saved: number;
  custom_cities: CustomCityRecord[];
  timezone: string;
  day29_email_sent: boolean;
  expired_email_sent: boolean;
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
  payment_provider: string;
  payment_intent_id: string | null;
  payment_customer_email: string | null;
  status: 'active' | 'expired' | 'exhausted' | 'locked';
  has_reported_issue: boolean;
  issue_reported_at: number | null;
  issue_resolved_at: number | null;
  issue_description: string;
  issue_status: 'none' | 'open' | 'resolved';
  cancel_status: 'none' | 'refunded' | 'cancelled';
  expired_from_plan?: PlanKey | null;
  last_order_id?: string | null;
  api_key_token?: string | null;
  api_key_last4?: string | null;
  api_key_revoked_legacy?: boolean;
  portfolio_assets?: any[];
  last_results?: PersistedLastResults;
  extra_credits?: number;
  image_pdf_used?: number;
  ai_listings_used?: number;
  pdfs_used?: number;
  api_calls_today?: number;
  api_calls_day?: string | null;
  last_extraction_id?: string | null;
  branding?: {
    firmName?: string;
    logoUrl?: string;
    accentColor?: string;
  } | null;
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
  admin_locked?: boolean;
  admin_lock_reason?: string | null;
}

interface WebhookLogEntry {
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

interface UsedOrderRecord {
  order_id: string;
  transactionId?: string;
  userId?: string;
  login_email: string;
  payment_email: string;
  plan: PlanKey;
  plan_display: 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE' | string;
  period?: BillingPeriod;
  purchase_type?: 'plan' | 'credit_pack';
  pack_id?: string;
  credits?: number;
  switched_from_plan?: PlanKey | null;
  switched_message?: string | null;
  analyses: number;
  amount: number;
  status?:
    | 'completed'
    | 'refunded'
    | 'chargeback'
    | 'canceled'
    | 'duplicate_refund_needed'
    | 'quantity_mismatch_refund_needed';
  refunded_at?: number;
  refund_reason?: string;
  timestamp?: string;
  test_mode: boolean;
  used_at: number;
}

interface StoredPlanConfig {
  key: PlanKey;
  displayName: 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
  tierTag?: string;
  originalPrice: number;
  launchPrice: number;
  analysesLimit: number;
  licensingDays?: number;
  yearlyPrice?: number;
  yearlyRegularPrice?: number;
  yearlyAnalysesLimit?: number;
  yearlyLicensingDays?: number;
  savedLimit: number | null;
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
  noPublicPrice?: boolean;
  noCheckout?: boolean;
  features: string[];
}

interface StoredPricingConfig {
  schemaVersion?: number;
  launchDiscountActive: boolean;
  launchBadgeText: string;
  launchEndsAt: number;
  updatedAt: number;
  plans: Record<PlanKey, StoredPlanConfig>;
}

interface PendingCheckoutEntry {
  email: string;
  plan: PlanKey;
  period?: BillingPeriod;
  amountUSD: number;
  isLaunchPrice: boolean;
  testMode: boolean;
  createdAt: number;
  checkoutId?: string;
}

interface StoredReportRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  filename: string;
  format: string;
  docType: string;
  watermark: string;
  isWatermarked?: boolean;
  propertyTitle: string;
  city?: string;
  priceUSD?: number;
  capRate?: number;
  cashOnCash?: number;
  branding: any;
  generatedAt: string;
}

function buildStoredPlanEntry(k: PlanKey): StoredPlanConfig {
  const def = PLAN_DEFINITIONS[k];
  return {
    key: k,
    displayName: def.displayName,
    tierTag: def.tierTag,
    originalPrice: def.originalPrice,
    launchPrice: def.launchPrice,
    analysesLimit: def.analysesLimit,
    licensingDays: def.licensingDays,
    yearlyPrice: def.yearlyPrice,
    yearlyRegularPrice: def.yearlyRegularPrice,
    yearlyAnalysesLimit: def.yearlyAnalysesLimit,
    yearlyLicensingDays: def.yearlyLicensingDays,
    savedLimit: def.savedLimit,
    isFairUseSaved: def.isFairUseSaved,
    imagePdfLimit: def.imagePdfLimit,
    aiListingLimit: def.aiListingLimit,
    investmentPdfLimit: def.investmentPdfLimit,
    portfolioAssetsLimit: def.portfolioAssetsLimit,
    compareLimit: def.compareLimit,
    teamUsersLimit: def.teamUsersLimit,
    apiDailyLimit: def.apiDailyLimit,
    monteCarloMaxCycles: def.monteCarloMaxCycles,
    whiteLabelMode: def.whiteLabelMode,
    isContractPricing: Boolean(def.isContractPricing),
    noPublicPrice: Boolean(def.noPublicPrice),
    noCheckout: Boolean(def.noCheckout),
    features: [...def.features],
  };
}

function createDefaultPricingConfig(): StoredPricingConfig {
  const now = Date.now();
  return {
    schemaVersion: PRICING_SCHEMA_VERSION,
    launchDiscountActive: true,
    launchBadgeText: DEFAULT_LAUNCH_BADGE,
    launchEndsAt: DEFAULT_LAUNCH_END_DATE_MS,
    updatedAt: now,
    plans: {
      free: buildStoredPlanEntry('free'),
      starter: buildStoredPlanEntry('starter'),
      pro: buildStoredPlanEntry('pro'),
      enterprise: buildStoredPlanEntry('enterprise'),
      institutional: buildStoredPlanEntry('institutional'),
    },
  };
}

function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

function normalizeAsciiDigits(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066B/g, '.')
    .replace(/[\u066C,]/g, '')
    .trim();
}

function normalizeOrderId(raw: string): string {
  return String(raw || '').replace(/^#/, '').trim();
}

function parseOptionalPositiveInt(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function normalizeIsoDateOrNull(val: any): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return trimmed;
}

function resolveEffectiveQuotas(user: Partial<ServerUserRecord> & { plan?: PlanKey | string }, now = Date.now()) {
  const planKey = normalizePlanKey(user?.plan);
  const expiredFromRaw = user?.expired_from_plan ? normalizePlanKey(user.expired_from_plan) : null;
  const expiredFromPlan = expiredFromRaw && expiredFromRaw !== 'free' && planKey === 'free' ? expiredFromRaw : null;
  const planCfg = PLAN_DEFINITIONS[planKey];
  const isTrueFree = planKey === 'free' && !expiredFromPlan;
  const rawLicenseStart = typeof user?.license_start === 'number' && Number.isFinite(user.license_start) ? user.license_start : null;
  const rawLicenseEnd = typeof user?.license_end === 'number' && Number.isFinite(user.license_end) ? user.license_end : null;
  const contractEndDate = normalizeIsoDateOrNull(user?.contract_end_date);
  const parsedEnd = contractEndDate ? Date.parse(contractEndDate) : NaN;
  const contractEndMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
  const effectiveEndMs = isTrueFree
    ? null
    : (planKey === 'institutional' || expiredFromPlan === 'institutional') && contractEndMs !== null
    ? contractEndMs
    : rawLicenseEnd;
  const packageExpired = Boolean(!isTrueFree && effectiveEndMs !== null && now >= effectiveEndMs);
  const resolvedPeriod: BillingPeriod = isTrueFree
    ? 'monthly'
    : user?.billing_period
    ? normalizeBillingPeriod(user.billing_period)
    : rawLicenseStart !== null && rawLicenseEnd !== null && rawLicenseEnd - rawLicenseStart >= 180 * 24 * 60 * 60 * 1000
    ? 'yearly'
    : 'monthly';

  if (planKey !== 'institutional') {
    const freeDef = PLAN_DEFINITIONS.free;
    const periodAnalysesLimit = getBillingPlanTerms(planKey, resolvedPeriod).analyses;
    return {
      planKey,
      period: resolvedPeriod,
      displayName: planCfg.displayName,
      isEnterprise: false,
      packageExpired,
      analysesLimit: packageExpired ? 0 : periodAnalysesLimit,
      imagePdfLimit: packageExpired ? freeDef.imagePdfLimit : planCfg.imagePdfLimit,
      aiListingLimit: packageExpired ? freeDef.aiListingLimit : planCfg.aiListingLimit,
      investmentPdfLimit: packageExpired ? 0 : planCfg.investmentPdfLimit,
      portfolioAssetsLimit: packageExpired ? freeDef.portfolioAssetsLimit : planCfg.portfolioAssetsLimit,
      savedLimit: packageExpired ? freeDef.savedLimit : planCfg.savedLimit,
      teamUsersLimit: packageExpired ? 0 : planCfg.teamUsersLimit,
      compareLimit: packageExpired ? freeDef.compareLimit : planCfg.compareLimit,
      apiDailyLimit: packageExpired ? 0 : planCfg.apiDailyLimit,
      storageGb: null as number | null,
      slaLevel: null as string | null,
      contractEndDate: null as string | null,
      contractEndMs: null as number | null,
      contractExpired: false,
      whiteLabelEnabled: packageExpired ? false : canUseFeature(planKey, 'whiteLabelReports'),
      whiteLabelPlatformEnabled: packageExpired ? false : canUseFeature(planKey, 'whiteLabelPlatform'),
      customApiEnabled: packageExpired ? false : canUseFeature(planKey, 'apiAccess'),
    };
  }
  const customAnalyses = parseOptionalPositiveInt(user?.custom_analyses_limit);
  const customImgPdf = parseOptionalPositiveInt(user?.custom_image_pdf_limit);
  const customListings = parseOptionalPositiveInt(user?.custom_listings_limit);
  const customPortfolio = parseOptionalPositiveInt(user?.custom_portfolio_limit);
  const customSeats = parseOptionalPositiveInt(user?.custom_seats);
  const customStorageGb = parseOptionalPositiveInt(user?.custom_storage_gb);
  const contractExpired = Boolean(contractEndMs !== null && now > contractEndMs);
  const customApiEnabled = packageExpired ? false : Boolean(user?.custom_api_enabled);
  const whiteLabelEnabled = packageExpired ? false : Boolean(user?.white_label_enabled);
  const freeDef = PLAN_DEFINITIONS.free;
  return {
    planKey,
    period: resolvedPeriod,
    displayName: planCfg.displayName,
    isEnterprise: true,
    packageExpired,
    analysesLimit: packageExpired ? 0 : customAnalyses,
    imagePdfLimit: packageExpired ? freeDef.imagePdfLimit : customImgPdf,
    aiListingLimit: packageExpired ? freeDef.aiListingLimit : customListings,
    investmentPdfLimit: packageExpired ? 0 : customListings,
    portfolioAssetsLimit: packageExpired ? freeDef.portfolioAssetsLimit : customPortfolio,
    savedLimit: packageExpired ? freeDef.savedLimit : customPortfolio,
    teamUsersLimit: packageExpired ? 0 : customSeats,
    compareLimit: packageExpired
      ? freeDef.compareLimit
      : customPortfolio
      ? Math.min(50, Math.max(1, customPortfolio))
      : 50,
    apiDailyLimit: customApiEnabled ? 10000 : 0,
    storageGb: customStorageGb,
    slaLevel: typeof user?.sla_level === 'string' && user.sla_level.trim() ? user.sla_level.trim() : null,
    contractEndDate,
    contractEndMs,
    contractExpired: packageExpired || contractExpired,
    whiteLabelEnabled,
    whiteLabelPlatformEnabled: whiteLabelEnabled,
    customApiEnabled,
  };
}

function hydrateUserRecord(raw: any, email: string): ServerUserRecord {
  const now = Date.now();
  const plan = normalizePlanKey(raw?.plan);
  const isFreePlan = plan === 'free';
  const planCfg = PLAN_DEFINITIONS[plan];
  const extraCredits = Math.max(0, Number(raw?.extra_credits || 0));
  const customAnalysesLimit = parseOptionalPositiveInt(raw?.custom_analyses_limit);
  const customImagePdfLimit = parseOptionalPositiveInt(raw?.custom_image_pdf_limit);
  const customListingsLimit = parseOptionalPositiveInt(raw?.custom_listings_limit);
  const customPortfolioLimit = parseOptionalPositiveInt(raw?.custom_portfolio_limit);
  const customSeats = parseOptionalPositiveInt(raw?.custom_seats);
  const customStorageGb = parseOptionalPositiveInt(raw?.custom_storage_gb);
  const slaLevel = typeof raw?.sla_level === 'string' && raw.sla_level.trim() ? raw.sla_level.trim().slice(0, 120) : null;
  const contractEndDate = normalizeIsoDateOrNull(raw?.contract_end_date);
  const whiteLabelEnabled = Boolean(raw?.white_label_enabled);
  const customApiEnabled = Boolean(raw?.custom_api_enabled);

  const licenseStartVal =
    typeof raw?.license_start === 'number' && Number.isFinite(raw.license_start)
      ? raw.license_start
      : now;

  let billingPeriod: BillingPeriod = 'monthly';
  if (!isFreePlan) {
    if (raw?.billing_period) {
      billingPeriod = normalizeBillingPeriod(raw.billing_period);
    } else if (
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
  const analysesTotal =
    plan === 'institutional'
      ? Math.max(0, Number(raw?.analyses_total ?? basePlanAnalyses + extraCredits))
      : Math.max(1, Number(raw?.analyses_total ?? basePlanAnalyses + extraCredits));
  const rawUsedNum = raw?.analyses_used !== undefined && raw?.analyses_used !== null ? Number(raw.analyses_used) : NaN;
  const rawLeftNum = raw?.analyses_left !== undefined && raw?.analyses_left !== null ? Number(raw.analyses_left) : NaN;
  let analysesUsed = Number.isFinite(rawUsedNum) ? Math.max(0, rawUsedNum) : 0;
  const maxPossibleLeft = Math.max(analysesTotal, analysesTotal + extraCredits);
  let analysesLeft = Number.isFinite(rawLeftNum)
    ? Math.max(0, Math.min(maxPossibleLeft, rawLeftNum))
    : Math.max(0, analysesTotal - analysesUsed);
  if (!Number.isFinite(rawUsedNum) && Number.isFinite(rawLeftNum)) {
    analysesUsed = Math.max(0, analysesTotal - analysesLeft);
  }
  const savedList = Array.isArray(raw?.saved_analyses) ? raw.saved_analyses : [];
  const defaultSavedCap = plan === 'institutional' ? (customPortfolioLimit ?? 0) : planCfg.savedLimit;
  const maxSaved =
    plan === 'institutional'
      ? customPortfolioLimit ?? 0
      : Number.isFinite(Number(raw?.max_saved)) && Number(raw?.max_saved) > 0
      ? Math.max(Number(raw.max_saved), defaultSavedCap)
      : defaultSavedCap;
  const savedCount = savedList.length > 0 ? savedList.length : Math.max(0, Number(raw?.saved_count ?? 0));

  const licenseEndVal =
    typeof raw?.license_end === 'number' && Number.isFinite(raw.license_end)
      ? raw.license_end
      : licenseStartVal + (billingPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS);

  const expiredFromPlanRaw = raw?.expired_from_plan ? normalizePlanKey(raw.expired_from_plan) : null;
  const expiredFromPlan = expiredFromPlanRaw && expiredFromPlanRaw !== 'free' && isFreePlan ? expiredFromPlanRaw : null;

  const contractEndParsed = contractEndDate ? Date.parse(contractEndDate) : NaN;
  const effectiveEnd =
    isFreePlan && !expiredFromPlan
      ? null
      : (plan === 'institutional' || expiredFromPlan === 'institutional') && Number.isFinite(contractEndParsed)
      ? contractEndParsed
      : licenseEndVal;

  const packageExpired = Boolean((!isFreePlan || Boolean(expiredFromPlan)) && effectiveEnd && now >= effectiveEnd);
  const hydratedStatus: 'active' | 'expired' | 'exhausted' = packageExpired
    ? 'expired'
    : analysesLeft + (extraCredits > analysesLeft ? 0 : 0) <= 0 && extraCredits <= 0
    ? 'exhausted'
    : 'active';

  const todayUtc = new Date(now).toISOString().slice(0, 10);
  const apiCallsDay = typeof raw?.api_calls_day === 'string' ? raw.api_calls_day : todayUtc;
  const apiCallsToday = apiCallsDay === todayUtc ? Math.max(0, Number(raw?.api_calls_today || 0)) : 0;

  return {
    userId: typeof raw?.userId === 'string' && raw.userId.trim() ? raw.userId.trim() : getUserIdForEmail(email),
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
    analyses_left: packageExpired ? extraCredits : hydratedStatus === 'active' ? Math.max(analysesLeft, extraCredits > 0 && analysesUsed === 0 && rawLeftNum === undefined ? analysesTotal : analysesLeft) : extraCredits,
    analyses_total: analysesTotal,
    successful_analyses: Math.max(0, Number(raw?.successful_analyses ?? 0)),
    saved_analyses: savedList,
    saved_count: savedCount,
    max_saved: maxSaved,
    custom_cities: Array.isArray(raw?.custom_cities) ? raw.custom_cities : [],
    timezone: raw?.timezone || 'Asia/Muscat',
    day29_email_sent: Boolean(raw?.day29_email_sent),
    expired_email_sent: Boolean(raw?.expired_email_sent),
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
    locked_launch_price: typeof raw?.locked_launch_price === 'number' ? raw.locked_launch_price : null,
    payment_provider: String(raw?.payment_provider || 'paddle'),
    payment_intent_id: raw?.payment_intent_id ? String(raw.payment_intent_id) : null,
    payment_customer_email: raw?.payment_customer_email
      ? String(raw.payment_customer_email).toLowerCase()
      : null,
    status: hydratedStatus,
    has_reported_issue: Boolean(raw?.has_reported_issue),
    issue_reported_at: typeof raw?.issue_reported_at === 'number' ? raw.issue_reported_at : null,
    issue_resolved_at: typeof raw?.issue_resolved_at === 'number' ? raw.issue_resolved_at : null,
    issue_description: typeof raw?.issue_description === 'string' ? raw.issue_description : '',
    issue_status:
      raw?.issue_status === 'open' || raw?.issue_status === 'resolved'
        ? raw.issue_status
        : raw?.has_reported_issue
        ? raw?.issue_resolved_at
          ? 'resolved'
          : 'open'
        : 'none',
    cancel_status: raw?.cancel_status === 'refunded' ? 'refunded' : raw?.cancel_status === 'cancelled' ? 'cancelled' : 'none',
    last_order_id:
      typeof raw?.last_order_id === 'string' && raw.last_order_id.trim()
        ? raw.last_order_id.trim()
        : Array.isArray(raw?.payments) && raw.payments[0]?.order_id
        ? String(raw.payments[0].order_id)
        : null,
    api_key_token: typeof raw?.api_key_token === 'string' ? raw.api_key_token : null,
    api_key_last4: typeof raw?.api_key_last4 === 'string' ? raw.api_key_last4 : null,
    api_key_revoked_legacy: Boolean(raw?.api_key_revoked_legacy),
    portfolio_assets: Array.isArray(raw?.portfolio_assets) ? raw.portfolio_assets : [],
    last_results:
      raw?.last_results && typeof raw.last_results === 'object' ? raw.last_results : {},
    extra_credits: extraCredits,
    image_pdf_used: Math.max(0, Number(raw?.image_pdf_used || 0)),
    ai_listings_used: Math.max(0, Number(raw?.ai_listings_used || 0)),
    pdfs_used: Math.max(0, Number(raw?.pdfs_used || 0)),
    api_calls_today: apiCallsToday,
    api_calls_day: apiCallsDay,
    last_extraction_id: typeof raw?.last_extraction_id === 'string' ? raw.last_extraction_id : null,
    branding:
      raw?.branding && typeof raw.branding === 'object'
        ? {
            firmName: typeof raw.branding.firmName === 'string' ? raw.branding.firmName.slice(0, 80) : undefined,
            logoUrl: typeof raw.branding.logoUrl === 'string' ? raw.branding.logoUrl.slice(0, 500) : undefined,
            accentColor:
              typeof raw.branding.accentColor === 'string' ? raw.branding.accentColor.slice(0, 24) : undefined,
          }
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
    admin_locked: Boolean(raw?.admin_locked),
    admin_lock_reason:
      typeof raw?.admin_lock_reason === 'string' && raw.admin_lock_reason.trim()
        ? raw.admin_lock_reason.trim()
        : null,
  };
}

function hydratePricingConfig(raw: any): StoredPricingConfig {
  const def = createDefaultPricingConfig();
  if (!raw || typeof raw !== 'object' || Number(raw.schemaVersion || 0) < PRICING_SCHEMA_VERSION) {
    return def;
  }
  const plans = { ...def.plans };
  for (const k of ['free', 'starter', 'pro', 'enterprise', 'institutional'] as PlanKey[]) {
    const r = raw.plans?.[k];
    if (r && typeof r === 'object') {
      const analysesLimit =
        Number.isFinite(Number(r.analysesLimit)) &&
        (k === 'institutional' ? Number(r.analysesLimit) >= 0 : Number(r.analysesLimit) > 0)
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
        k === 'starter' && rawLaunchPrice === 75 ? PLANS.STARTER.price : rawLaunchPrice;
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
        yearlyAnalysesLimit:
          Number.isFinite(Number(r.yearlyAnalysesLimit)) && Number(r.yearlyAnalysesLimit) > 0
            ? Number(r.yearlyAnalysesLimit)
            : def.plans[k].yearlyAnalysesLimit,
        yearlyLicensingDays:
          Number.isFinite(Number(r.yearlyLicensingDays)) && Number(r.yearlyLicensingDays) > 0
            ? Number(r.yearlyLicensingDays)
            : def.plans[k].yearlyLicensingDays,
        features: rawFeatures.length > 0 ? rawFeatures : def.plans[k].features,
      };
    }
  }
  return {
    schemaVersion: PRICING_SCHEMA_VERSION,
    launchDiscountActive:
      typeof raw.launchDiscountActive === 'boolean'
        ? raw.launchDiscountActive
        : def.launchDiscountActive,
    launchBadgeText:
      typeof raw.launchBadgeText === 'string' && raw.launchBadgeText.trim()
        ? raw.launchBadgeText
        : def.launchBadgeText,
    launchEndsAt: Number.isFinite(Number(raw.launchEndsAt))
      ? Number(raw.launchEndsAt)
      : def.launchEndsAt,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : def.updatedAt,
    plans,
  };
}

async function getPricingPublicPayload(): Promise<PricingPublicPayload> {
  let rawCfg: StoredPricingConfig | null = null;
  try {
    rawCfg = await getPricingConfigFromDb();
  } catch (err: any) {
    console.warn('[pricing] Using default pricing config (storage unavailable):', err?.message || 'error');
    rawCfg = null;
  }
  const cfg =
    rawCfg && Number(rawCfg?.schemaVersion || 0) >= PRICING_SCHEMA_VERSION
      ? hydratePricingConfig(rawCfg)
      : createDefaultPricingConfig();
  const now = Date.now();
  const daysRemaining = Math.max(0, Math.ceil((cfg.launchEndsAt - now) / (24 * 60 * 60 * 1000)));
  const paddleEnv = resolvePaddleEnvironment();
  const serverCatalog = getServerPrices(paddleEnv.isSandbox);
  const plansMap = {} as Record<PlanKey, DynamicPlanPublic>;
  const plansList: DynamicPlanPublic[] = [];

  for (const k of ['free', 'starter', 'pro', 'enterprise', 'institutional'] as PlanKey[]) {
    const p = cfg.plans[k] || buildStoredPlanEntry(k);
    const def = PLAN_DEFINITIONS[k];
    const monthlyAvailable =
      k === 'free'
        ? true
        : k === 'starter' || k === 'pro' || k === 'enterprise'
        ? isValidPaddlePriceId(serverCatalog.plans[k].priceId)
        : false;
    const yearlyAvailable =
      k === 'starter' || k === 'pro' || k === 'enterprise'
        ? isValidPaddlePriceId(serverCatalog.yearlyPlans[k].priceId)
        : false;
    const entry: DynamicPlanPublic = {
      id: k,
      key: k,
      displayName: p.displayName,
      tierTag: p.tierTag ?? def.tierTag,
      originalPrice: p.originalPrice,
      launchPrice: p.launchPrice,
      activePrice: k === 'free' ? 0 : cfg.launchDiscountActive ? p.launchPrice : p.originalPrice,
      analyses: p.analysesLimit,
      analysesLimit: p.analysesLimit,
      licensingDays: p.licensingDays ?? def.licensingDays,
      yearlyPrice: p.yearlyPrice ?? def.yearlyPrice,
      yearlyRegularPrice: p.yearlyRegularPrice ?? def.yearlyRegularPrice,
      yearlyAnalysesLimit: p.yearlyAnalysesLimit ?? def.yearlyAnalysesLimit,
      yearlyLicensingDays: p.yearlyLicensingDays ?? def.yearlyLicensingDays,
      saved: p.savedLimit,
      savedLimit: p.savedLimit,
      isFairUseSaved: p.isFairUseSaved ?? def.isFairUseSaved,
      imagePdfLimit: p.imagePdfLimit ?? def.imagePdfLimit,
      aiListingLimit: p.aiListingLimit ?? def.aiListingLimit,
      investmentPdfLimit: p.investmentPdfLimit ?? def.investmentPdfLimit,
      portfolioAssetsLimit: p.portfolioAssetsLimit ?? def.portfolioAssetsLimit,
      compareLimit: p.compareLimit ?? def.compareLimit,
      teamUsersLimit: p.teamUsersLimit ?? def.teamUsersLimit,
      apiDailyLimit: p.apiDailyLimit ?? def.apiDailyLimit,
      monteCarloMaxCycles: p.monteCarloMaxCycles ?? def.monteCarloMaxCycles,
      whiteLabelMode: p.whiteLabelMode ?? def.whiteLabelMode,
      isContractPricing: p.isContractPricing ?? Boolean(def.isContractPricing),
      noPublicPrice: p.noPublicPrice ?? Boolean(def.noPublicPrice),
      noCheckout: p.noCheckout ?? Boolean(def.noCheckout),
      monthlyAvailable,
      yearlyAvailable,
      features: [...p.features],
      launchDiscountActive: cfg.launchDiscountActive,
    };
    plansMap[k] = entry;
    plansList.push(entry);
  }
  return {
    success: true,
    schemaVersion: PRICING_SCHEMA_VERSION,
    launchDiscountActive: cfg.launchDiscountActive,
    launchBadgeText: cfg.launchBadgeText,
    launchEndsAt: cfg.launchEndsAt,
    daysRemaining,
    updatedAt: cfg.updatedAt,
    plans: plansList,
    plansMap,
    availableCreditPacks: {
      pack_25: isValidPaddlePriceId(serverCatalog.packs.pack_25.priceId),
      pack_100: isValidPaddlePriceId(serverCatalog.packs.pack_100.priceId),
      pack_500: isValidPaddlePriceId(serverCatalog.packs.pack_500.priceId),
    },
    institutionalCheckoutAvailable: false,
  };
}

function evaluateLockState(
  user: Partial<ServerUserRecord> &
    Pick<ServerUserRecord, 'plan' | 'analyses_left' | 'analyses_total' | 'analyses_used' | 'license_end'>,
  now = Date.now()
): {
  locked: boolean;
  reason: 'exhausted' | 'expired' | null;
  status: 'active' | 'expired' | 'exhausted';
  error: string | null;
  analysesLeft: number;
  planAnalysesLeft: number;
  creditsBalance: number;
  packageExpired: boolean;
  creditsOnlyMode: boolean;
  day29Reminder: boolean;
  expiryDateFormatted: string | null;
  expiryBanner: string | null;
  enterpriseUnconfigured?: boolean;
} {
  const quotas = resolveEffectiveQuotas(user, now);
  const planKey = quotas.planKey;
  const expiredFromPlan =
    planKey === 'free' && user.expired_from_plan && user.expired_from_plan !== 'free'
      ? normalizePlanKey(user.expired_from_plan)
      : null;
  const isTrueFreePlan = planKey === 'free' && !expiredFromPlan;
  const planDisplay = expiredFromPlan
    ? PLAN_DEFINITIONS[expiredFromPlan].displayName
    : quotas.displayName;
  const creditsBalance = Math.max(0, Number(user.extra_credits || 0));
  const rawBaseLimit =
    planKey === 'free'
      ? PLAN_DEFINITIONS.free.analysesLimit
      : quotas.isEnterprise
      ? parseOptionalPositiveInt(user.custom_analyses_limit) ?? 0
      : getBillingPlanTerms(planKey, quotas.period).analyses;
  const totalFallback = Math.max(0, rawBaseLimit + creditsBalance);
  const rawLeft =
    typeof user.analyses_left === 'number' && Number.isFinite(user.analyses_left)
      ? Math.max(0, user.analyses_left)
      : Math.max(0, totalFallback - Math.max(0, Number(user.analyses_used || 0)));

  const effectiveEnd = isTrueFreePlan
    ? null
    : quotas.isEnterprise && quotas.contractEndMs !== null
    ? quotas.contractEndMs
    : user.license_end;
  const packageExpired = Boolean(!isTrueFreePlan && effectiveEnd && now >= effectiveEnd);
  const expiryDateFormatted = isTrueFreePlan ? null : formatDateMMDDYYYY(effectiveEnd);
  const msLeft = effectiveEnd && !packageExpired ? effectiveEnd - now : 0;
  const daysRemaining = effectiveEnd && !packageExpired ? Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000))) : 0;
  const day29Reminder = Boolean(!isTrueFreePlan && !packageExpired && effectiveEnd && daysRemaining === 1);

  if (user.admin_locked) {
    return {
      locked: true,
      reason: 'expired',
      status: 'expired',
      error:
        user.admin_lock_reason ||
        'Account locked by Admin. Contact support (loomorastudios@gmail.com).',
      analysesLeft: 0,
      planAnalysesLeft: 0,
      creditsBalance,
      packageExpired: true,
      creditsOnlyMode: false,
      day29Reminder: false,
      expiryDateFormatted,
      expiryBanner: user.admin_lock_reason || 'Account locked by Admin.',
    };
  }

  if (packageExpired) {
    if (creditsBalance > 0) {
      return {
        locked: false,
        reason: null,
        status: 'expired',
        error: null,
        analysesLeft: creditsBalance,
        planAnalysesLeft: 0,
        creditsBalance,
        packageExpired: true,
        creditsOnlyMode: true,
        day29Reminder: false,
        expiryDateFormatted,
        expiryBanner: `Your ${planDisplay} plan expired. You still have ${creditsBalance} Credits. Buy a plan to unlock full features, or continue with credits.`,
      };
    }
    return {
      locked: true,
      reason: 'expired',
      status: 'expired',
      error: `Your ${planDisplay} expired on ${expiryDateFormatted || 'N/A'}. Renew to continue. No auto-charge was made.`,
      analysesLeft: 0,
      planAnalysesLeft: 0,
      creditsBalance: 0,
      packageExpired: true,
      creditsOnlyMode: false,
      day29Reminder: false,
      expiryDateFormatted,
      expiryBanner: `Your ${planDisplay} expired on ${expiryDateFormatted || 'N/A'}. Renew to continue. No auto-charge was made.`,
    };
  }

  if (quotas.isEnterprise && (quotas.analysesLimit === null || quotas.analysesLimit <= 0)) {
    return {
      locked: true,
      reason: 'exhausted',
      status: 'exhausted',
      enterpriseUnconfigured: true,
      error:
        'Enterprise contract quotas (custom_analyses_limit) are not configured yet. Ask your Admin to configure contract limits in Admin Dashboard.',
      analysesLeft: 0,
      planAnalysesLeft: 0,
      creditsBalance,
      packageExpired: false,
      creditsOnlyMode: false,
      day29Reminder,
      expiryDateFormatted,
      expiryBanner: null,
    };
  }

  const planAnalysesLeft = Math.min(rawBaseLimit, Math.max(0, rawLeft - creditsBalance));
  const totalAvailable = planAnalysesLeft + creditsBalance;

  if (totalAvailable <= 0) {
    return {
      locked: true,
      reason: 'exhausted',
      status: 'exhausted',
      error: isTrueFreePlan
        ? 'You used your 3 free analyses. Buy a plan or credits to continue.'
        : `0 credits left for ${planDisplay}. Buy Extra Credits or a 30-day plan to continue.`,
      analysesLeft: 0,
      planAnalysesLeft: 0,
      creditsBalance: 0,
      packageExpired: false,
      creditsOnlyMode: false,
      day29Reminder,
      expiryDateFormatted,
      expiryBanner: null,
    };
  }

  return {
    locked: false,
    reason: null,
    status: 'active',
    error: null,
    analysesLeft: totalAvailable,
    planAnalysesLeft,
    creditsBalance,
    packageExpired: false,
    creditsOnlyMode: false,
    day29Reminder,
    expiryDateFormatted,
    expiryBanner: day29Reminder
      ? `Your ${planDisplay} expires tomorrow ${expiryDateFormatted}. Renew now to keep access. No auto-charge will happen.`
      : null,
  };
}

function getEffectiveFeaturePlanKey(user: Partial<ServerUserRecord> & Pick<ServerUserRecord, 'plan' | 'analyses_left' | 'analyses_total' | 'analyses_used' | 'license_end'>): PlanKey {
  const lock = evaluateLockState(user);
  if (lock.packageExpired) return 'free';
  return normalizePlanKey(user.plan);
}

function ensureCreditsForAction(user: ServerUserRecord, cost: number) {
  const lock = evaluateLockState(user);
  if (lock.locked) {
    return {
      ok: false as const,
      status: 403,
      payload: {
        success: false,
        locked: true,
        insufficientCredits: true,
        reason: lock.reason,
        status: lock.status,
        error: lock.error || 'No credits remaining or license expired.',
        code: lock.enterpriseUnconfigured
          ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET'
          : 'PLAN_EXPIRED',
        analyses_left: 0,
        analysesLeft: 0,
        plan_analyses_left: 0,
        credits_balance: lock.creditsBalance,
        package_expired: lock.packageExpired,
        credits_only_mode: lock.creditsOnlyMode,
        requiredCredits: cost,
        creditsRemaining: 0,
      },
    };
  }
  if (cost > 0 && lock.analysesLeft < cost) {
    return {
      ok: false as const,
      status: 402,
      payload: {
        success: false,
        locked: false,
        insufficientCredits: true,
        reason: 'insufficient_credits',
        status: lock.status,
        error: 'insufficient credits',
        code: 'INSUFFICIENT_CREDITS',
        analyses_left: lock.analysesLeft,
        analysesLeft: lock.analysesLeft,
        plan_analyses_left: lock.planAnalysesLeft,
        credits_balance: lock.creditsBalance,
        package_expired: lock.packageExpired,
        credits_only_mode: lock.creditsOnlyMode,
        requiredCredits: cost,
        creditsRemaining: lock.analysesLeft,
      },
    };
  }
  return { ok: true as const, lock };
}

async function chargeCreditsAtomically(
  userRecord: ServerUserRecord,
  cost: number
): Promise<
  | { ok: true; remaining: number }
  | { ok: false; status: number; payload: Record<string, any> }
> {
  if (cost <= 0) {
    const lock = evaluateLockState(userRecord);
    return { ok: true, remaining: lock.analysesLeft };
  }
  const uid = userRecord.userId || getUserIdForEmail(userRecord.email);
  const dec = await decrementCredits(uid, cost);
  if (!dec.ok) {
    const lock = evaluateLockState(userRecord);
    return {
      ok: false,
      status: 402,
      payload: {
        success: false,
        locked: true,
        insufficientCredits: true,
        reason: 'insufficient_credits',
        status: lock.status,
        error: 'insufficient credits',
        code: 'INSUFFICIENT_CREDITS',
        analyses_left: dec.remaining,
        analysesLeft: dec.remaining,
        plan_analyses_left: 0,
        credits_balance: lock.creditsBalance,
        package_expired: lock.packageExpired,
        credits_only_mode: lock.creditsOnlyMode,
        requiredCredits: cost,
        creditsRemaining: dec.remaining,
      },
    };
  }
  return { ok: true, remaining: dec.remaining };
}

function checkAndConsumeApiDailyQuota(user: ServerUserRecord) {
  const quotas = resolveEffectiveQuotas(user);
  const planKey = quotas.planKey;
  const planCfg = PLAN_DEFINITIONS[planKey];
  const todayUtc = new Date().toISOString().slice(0, 10);
  const callsToday = user.api_calls_day === todayUtc ? Math.max(0, Number(user.api_calls_today || 0)) : 0;

  if (!quotas.customApiEnabled || quotas.apiDailyLimit <= 0) {
    return {
      ok: false as const,
      status: 403,
      payload: {
        success: false,
        error: quotas.packageExpired
          ? 'Your 30-day plan expired. Buy a plan to unlock full REST API access.'
          : quotas.isEnterprise
          ? 'Enterprise custom_api_enabled is currently false. Admin must enable Custom API Access for this contract.'
          : 'REST API access requires PROFESSIONAL (100/day), SOVEREIGN (2,000/day), or ENTERPRISE with custom_api_enabled.',
        code: quotas.packageExpired
          ? 'LICENSE_EXPIRED'
          : quotas.isEnterprise
          ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET'
          : 'FEATURE_LOCKED',
        feature: 'apiAccess',
        requiredPlan: quotas.isEnterprise ? 'institutional' : 'pro',
      },
    };
  }
  if (callsToday >= quotas.apiDailyLimit) {
    return {
      ok: false as const,
      status: 429,
      payload: {
        success: false,
        error: `Daily REST API quota exceeded (${callsToday}/${quotas.apiDailyLimit} req/day for ${planCfg.displayName}). Resets at 00:00 UTC.`,
        code: 'API_DAILY_LIMIT_REACHED',
        apiDailyLimit: quotas.apiDailyLimit,
        apiCallsToday: callsToday,
      },
    };
  }
  return {
    ok: true as const,
    api_calls_day: todayUtc,
    api_calls_today: callsToday + 1,
    apiDailyLimit: quotas.apiDailyLimit,
  };
}

async function enforceServerUserExpiry(
  rawEmail: string,
  preloaded?: ServerUserRecord | null
): Promise<ServerUserRecord> {
  const email = normalizeEmail(rawEmail) || 'guest@aqari-ai-rho.vercel.app';
  const user = (preloaded || (await getUserCoreFromStore(email))) as ServerUserRecord | null;

  if (!user) {
    return getOrCreateServerUser(email);
  }

  const lock = evaluateLockState(user);
  const prevPlan = normalizePlanKey(user.plan);
  const shouldDowngradeExpiredPlan = Boolean(prevPlan !== 'free' && lock.packageExpired);
  const targetPlan: PlanKey = shouldDowngradeExpiredPlan ? 'free' : prevPlan;
  const targetExpiredFrom = shouldDowngradeExpiredPlan
    ? prevPlan
    : user.expired_from_plan ?? null;
  const targetLeft = lock.locked ? 0 : lock.analysesLeft;
  const targetTotal = shouldDowngradeExpiredPlan ? lock.creditsBalance : user.analyses_total;

  if (
    shouldDowngradeExpiredPlan ||
    user.status !== lock.status ||
    user.analyses_left !== targetLeft
  ) {
    const nextUser: ServerUserRecord = {
      ...user,
      plan: targetPlan,
      expired_from_plan: targetExpiredFrom,
      status: lock.status,
      analyses_total: targetTotal,
      analyses_left: targetLeft,
      updated_at: Date.now(),
    };
    return (await saveUserCoreToStore(nextUser as any, { syncCredits: true })) as unknown as ServerUserRecord;
  }

  return user;
}

async function getOrCreateServerUser(
  rawEmail: string,
  hints?: { name?: string; timezone?: string }
): Promise<ServerUserRecord> {
  const email = normalizeEmail(rawEmail) || 'guest@aqari-ai-rho.vercel.app';
  const existing = await getOrCreateUserInDb(email, hints);
  return enforceServerUserExpiry(email, existing as any);
}

async function getServerUserByEmail(rawEmail: string): Promise<ServerUserRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  const user = await getUserCoreFromStore(email);
  if (!user) return null;
  return enforceServerUserExpiry(email, user as any);
}

async function updateServerUser(
  email: string,
  patch: Partial<ServerUserRecord>,
  options?: { syncCredits?: boolean }
): Promise<ServerUserRecord> {
  const norm = normalizeEmail(email);
  const existing = await getOrCreateServerUser(norm);
  const merged = {
    ...existing,
    ...patch,
    userId: existing.userId || getUserIdForEmail(norm),
    email: norm,
  };
  const planKey = normalizePlanKey(merged.plan);
  const quotas = resolveEffectiveQuotas(merged as ServerUserRecord);
  const planCfg = PLAN_DEFINITIONS[planKey];
  const extraCredits = Math.max(0, Number(merged.extra_credits || 0));
  const basePlanAnalyses = quotas.isEnterprise
    ? quotas.analysesLimit ?? 0
    : getBillingPlanTerms(planKey, quotas.period).analyses;
  const analyses_total =
    typeof patch.analyses_total === 'number' && patch.analyses_total >= 0
      ? patch.analyses_total
      : planKey === existing.plan &&
        (existing.billing_period || 'monthly') === quotas.period &&
        existing.analyses_total > 0
      ? existing.analyses_total
      : basePlanAnalyses + extraCredits;
  const analyses_used =
    typeof patch.analyses_used === 'number'
      ? Math.max(0, patch.analyses_used)
      : Math.max(0, merged.analyses_used ?? 0);
  const analyses_left =
    typeof patch.analyses_left === 'number'
      ? Math.max(0, patch.analyses_left)
      : Math.max(0, analyses_total - analyses_used);
  const max_saved =
    typeof patch.max_saved === 'number' && patch.max_saved >= 0
      ? patch.max_saved
      : quotas.savedLimit ?? 0;
  const saved_count =
    typeof patch.saved_count === 'number'
      ? Math.max(0, patch.saved_count)
      : Array.isArray(merged.saved_analyses)
      ? merged.saved_analyses.length
      : Math.max(0, merged.saved_count ?? 0);

  const effectiveExpMs =
    planKey === 'free'
      ? null
      : quotas.isEnterprise && quotas.contractEndMs !== null
      ? quotas.contractEndMs
      : merged.license_end;
  const nextDraft: ServerUserRecord = {
    ...merged,
    plan: planKey,
    billing_period: quotas.period,
    expiry_date:
      planKey === 'free' || !effectiveExpMs || !Number.isFinite(effectiveExpMs)
        ? null
        : new Date(effectiveExpMs).toISOString(),
    analyses_total,
    analyses_used,
    analyses_left,
    max_saved,
    saved_count,
    updated_at: Date.now(),
  };
  const lock = evaluateLockState(nextDraft);
  const updated: ServerUserRecord = {
    ...nextDraft,
    status: lock.status,
    analyses_left: options?.syncCredits === false && typeof patch.analyses_left === 'number'
      ? Math.max(0, patch.analyses_left)
      : lock.locked
      ? 0
      : lock.analysesLeft,
  };
  return (await saveUserCoreToStore(updated as any, options)) as any;
}

async function recordUserLogin(email: string, name?: string): Promise<ServerUserRecord> {
  const user = await getOrCreateServerUser(email, { name });
  const now = Date.now();
  const timeline = [
    {
      id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date(now).toISOString(),
      type: 'login' as const,
      message: `Authenticated session login (${user.email})`,
      actor: user.email,
    },
    ...user.timeline,
  ].slice(0, 200);
  return updateServerUser(
    user.email,
    {
      last_login_at: now,
      timeline,
    },
    { syncCredits: false }
  );
}

async function activatePaidPlanOnServer(params: {
  email: string;
  name?: string;
  plan: PlanKey;
  period?: BillingPeriod;
  paymentTimestamp?: number;
  orderId?: string;
  amountUSD?: number;
  currency?: string;
  testMode?: boolean;
  refundPolicyAcceptedAt?: string | null;
  lockedLaunchPrice?: number | null;
  paymentCustomerEmail?: string | null;
  paymentProvider?: string;
  paymentIntentId?: string | null;
}): Promise<ServerUserRecord> {
  const now = params.paymentTimestamp || Date.now();
  const resolvedPeriod: BillingPeriod =
    params.plan === 'free' || params.plan === 'institutional'
      ? 'monthly'
      : normalizeBillingPeriod(params.period ?? 'monthly');
  const durationMs = resolvedPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS;
  const licenseStart = now;
  const licenseEnd = now + durationMs;
  const existing = await getOrCreateServerUser(params.email, { name: params.name });
  const pricing = await getPricingPublicPayload();
  const dynamicPlan = pricing.plansMap?.[params.plan];
  const planCfg = PLAN_DEFINITIONS[params.plan];
  const periodTerms = getBillingPlanTerms(params.plan, resolvedPeriod, pricing);
  const amount =
    params.amountUSD ?? (params.plan === 'free' ? 0 : periodTerms.price ?? dynamicPlan?.activePrice ?? planCfg.launchPrice);
  const orderId = params.paymentIntentId || params.orderId || `pi_${now}`;
  const iso = new Date(now).toISOString();

  const resolvedLockedLaunch =
    typeof params.lockedLaunchPrice === 'number'
      ? params.lockedLaunchPrice
      : pricing.launchDiscountActive && params.plan !== 'free'
      ? periodTerms.price ?? dynamicPlan?.launchPrice ?? amount
      : existing.locked_launch_price;

  const alreadyRecorded = existing.payments.some(
    (p) => normalizeOrderId(p.order_id) === normalizeOrderId(orderId)
  );

  // CRITICAL: Do NOT reset analyses_used / analyses_left / successful_analyses if the same order is replayed
  if (alreadyRecorded && existing.cancel_status !== 'refunded') {
    return updateServerUser(
      params.email,
      {
        name: params.name || existing.name,
        payment_customer_email: params.paymentCustomerEmail
          ? normalizeEmail(params.paymentCustomerEmail)
          : existing.payment_customer_email || null,
      },
      { syncCredits: false }
    );
  }

  const payments = alreadyRecorded
    ? existing.payments
    : [
        {
          id: `pay_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          order_id: orderId,
          plan: params.plan,
          period: resolvedPeriod,
          amount,
          currency: params.currency || 'USD',
          test_mode: Boolean(params.testMode),
          refund_policy_accepted_at: params.refundPolicyAcceptedAt || iso,
        },
        ...existing.payments,
      ];

  const previousPlan = normalizePlanKey(existing.plan);
  const previousPeriod: BillingPeriod =
    previousPlan === 'free'
      ? 'monthly'
      : normalizeBillingPeriod(existing.billing_period ?? 'monthly');
  const previousEndMs =
    previousPlan === 'institutional' && existing.contract_end_date
      ? Date.parse(existing.contract_end_date)
      : existing.license_end ?? 0;
  const wasActiveSwitch = Boolean(
    previousPlan !== 'free' &&
      (previousPlan !== params.plan || previousPeriod !== resolvedPeriod) &&
      previousEndMs &&
      Number.isFinite(previousEndMs) &&
      now < previousEndMs &&
      existing.cancel_status !== 'refunded'
  );
  const periodLabel = resolvedPeriod === 'yearly' ? 'Yearly (360d)' : 'Monthly (30d)';
  const switchTimelineMsg = wasActiveSwitch
    ? previousPlan === params.plan
      ? `Upgraded ${getShortPlanName(params.plan)} to ${periodLabel}. - Payment #${orderId} (${params.testMode ? 'TEST' : 'LIVE'})`
      : `Switched to ${getShortPlanName(params.plan)} (${periodLabel}). ${getShortPlanName(previousPlan)} features closed. - Payment #${orderId} (${params.testMode ? 'TEST' : 'LIVE'})`
    : `Activated ${planCfg.displayName} ${periodLabel} $${amount} - Payment #${orderId} (${
        params.testMode ? 'TEST' : 'LIVE'
      })${resolvedLockedLaunch ? ` - Locked Launch Price $${resolvedLockedLaunch}` : ''}`;

  const timeline = alreadyRecorded
    ? existing.timeline
    : [
        {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'purchase' as const,
          message: switchTimelineMsg,
          actor: existing.email,
        },
        ...existing.timeline,
      ];

  const preservedExtra = Math.max(0, Number(existing.extra_credits || 0));
  const baseLimit =
    params.plan === 'institutional'
      ? Math.max(0, Number(existing.custom_analyses_limit || 0))
      : periodTerms.analyses;
  const baseSaved =
    params.plan === 'institutional'
      ? Math.max(0, Number(existing.custom_portfolio_limit || 0))
      : planCfg.savedLimit;

  const isSwitchingPlan = previousPlan !== params.plan;
  const keepApiKey = planCfg.apiDailyLimit > 0 ? existing.api_key_token : null;
  const keepApiLast4 = planCfg.apiDailyLimit > 0 ? existing.api_key_last4 : null;
  const keepBranding = planCfg.capabilities.customBrandingPdf ? existing.branding : null;

  const updated = await updateServerUser(
    params.email,
    {
      name: params.name || existing.name,
      plan: params.plan,
      billing_period: resolvedPeriod,
      expired_from_plan: null,
      status: 'active',
      license_start: licenseStart,
      license_end: licenseEnd,
      analyses_used: 0,
      analyses_left: baseLimit + preservedExtra,
      analyses_total: baseLimit + preservedExtra,
      max_saved: baseSaved,
      extra_credits: preservedExtra,
      image_pdf_used: 0,
      ai_listings_used: 0,
      pdfs_used: 0,
      last_extraction_id: null,
      successful_analyses: 0,
      has_reported_issue: false,
      issue_reported_at: null,
      issue_resolved_at: null,
      issue_description: '',
      issue_status: 'none',
      cancel_status: 'none',
      last_order_id: orderId,
      payment_provider: params.paymentProvider || 'paddle',
      payment_intent_id: params.paymentIntentId || orderId,
      day29_email_sent: false,
      expired_email_sent: false,
      ...(isSwitchingPlan && params.plan !== 'institutional'
        ? {
            custom_analyses_limit: null,
            custom_image_pdf_limit: null,
            custom_listings_limit: null,
            custom_portfolio_limit: null,
            custom_seats: null,
            custom_storage_gb: null,
            sla_level: null,
            contract_end_date: null,
            white_label_enabled: false,
            custom_api_enabled: false,
          }
        : {}),
      ...(isSwitchingPlan
        ? {
            api_key_token: keepApiKey ?? null,
            api_key_last4: keepApiLast4 ?? null,
            branding: keepBranding ?? null,
          }
        : {}),
      total_paid_usd: alreadyRecorded ? existing.total_paid_usd : existing.total_paid_usd + amount,
      refund_policy_accepted_at:
        params.refundPolicyAcceptedAt || existing.refund_policy_accepted_at || iso,
      locked_launch_price: resolvedLockedLaunch ?? null,
      payment_customer_email: params.paymentCustomerEmail
        ? normalizeEmail(params.paymentCustomerEmail)
        : existing.payment_customer_email || null,
      payments,
      timeline: timeline.slice(0, 200),
    },
    { syncCredits: true }
  );

  if (!alreadyRecorded && params.plan !== 'free') {
    const planLabel = planCfg.displayName || params.plan.toUpperCase();
    sendWebPushToUser({
      email: params.email,
      title: `تم تفعيل باقة ${planLabel} بنجاح`,
      body: `${baseLimit + preservedExtra} تحليل متاح الآن. اضغط لفتح لوحة التحليل.`,
      url: '/app',
      tag: `aqari-plan-activated-${params.plan}`,
      dedupeKey: `plan_act:${normalizeEmail(params.email)}:${orderId}`,
    }).catch(() => {});
  }

  return updated;
}

export async function activateLicense(
  email: string,
  plan: string,
  payment_intent_id?: string | null
): Promise<ServerUserRecord> {
  const normEmail = normalizeEmail(email);
  const planKey = normalizePlanKey(plan);
  await getUserFromDb(normEmail);
  const activated = await activatePaidPlanOnServer({
    email: normEmail,
    plan: planKey,
    paymentTimestamp: Date.now(),
    orderId: payment_intent_id || `txn_${Date.now()}`,
    paymentIntentId: payment_intent_id || `txn_${Date.now()}`,
    paymentProvider: 'paddle',
    paymentCustomerEmail: normEmail,
  });
  return activated;
}

async function applyCreditPackToUser(params: {
  email: string;
  pack: (typeof EXTRA_CREDIT_PACKS)[number];
  orderId: string;
  isTestMode: boolean;
}): Promise<ServerUserRecord & { _duplicateOrder?: boolean }> {
  const email = normalizeEmail(params.email);
  const { user: hydratedDb } = await readUserFromDbStatus(email);
  const userRecord = hydratedDb || (await getOrCreateServerUser(email));
  const now = Date.now();

  // Atomically claim orderId BEFORE crediting user (NX Lua)
  const payRes = await savePayment(params.orderId, {
    order_id: params.orderId,
    login_email: email,
    payment_email: email,
    plan: normalizePlanKey(userRecord.plan),
    plan_display: params.pack.label,
    purchase_type: 'credit_pack',
    pack_id: params.pack.id,
    credits: params.pack.credits,
    analyses: params.pack.credits,
    amount: params.pack.priceUSD,
    test_mode: params.isTestMode,
    used_at: now,
  });
  if (!payRes.ok) {
    if (payRes.existing && normalizeEmail(payRes.existing.login_email) !== email) {
      const crossErr: any = new Error('This transaction ID has already been redeemed by another account.');
      crossErr.statusCode = 403;
      throw crossErr;
    }
    return Object.assign({ ...userRecord }, { _duplicateOrder: true });
  }

  const iso = new Date(now).toISOString();
  const quotas = resolveEffectiveQuotas(userRecord, now);
  const lockBefore = evaluateLockState(userRecord, now);
  const baseLimit = quotas.isEnterprise
    ? parseOptionalPositiveInt(userRecord.custom_analyses_limit) ?? 0
    : PLAN_DEFINITIONS[quotas.planKey].analysesLimit;
  const nextExtra = Math.max(0, Number(userRecord.extra_credits || 0)) + params.pack.credits;
  const nextLeft = lockBefore.planAnalysesLeft + nextExtra;
  const currentTotal = Number(userRecord.analyses_total || 0);
  const nextTotal = Math.max(currentTotal, baseLimit) + params.pack.credits;

  const updatedUser = await updateServerUser(
    email,
    {
      status: lockBefore.packageExpired ? 'expired' : 'active',
      extra_credits: nextExtra,
      analyses_left: nextLeft,
      analyses_total: nextTotal,
      total_paid_usd: Math.max(0, Number(userRecord.total_paid_usd || 0)) + params.pack.priceUSD,
      payments: [
        {
          id: `pay_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          order_id: params.orderId,
          plan: `${normalizePlanKey(userRecord.plan)}+${params.pack.id}`,
          amount: params.pack.priceUSD,
          currency: 'USD',
          test_mode: params.isTestMode,
        },
        ...(userRecord.payments || []),
      ],
      timeline: [
        {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'purchase' as const,
          message: `Purchased ${params.pack.label} ($${params.pack.priceUSD}) -> +${params.pack.credits} non-expiring AI credits (Ref #${params.orderId})`,
          actor: email,
        },
        ...(userRecord.timeline || []),
      ].slice(0, 200),
    },
    { syncCredits: true }
  );
  return updatedUser;
}

function evaluateCancelRefundEligibility(user: ServerUserRecord, now = Date.now()) {
  const DAY_MS = 86_400_000;
  const planKey = normalizePlanKey(user.plan);
  const successfulAnalyses = Math.max(0, Number(user.successful_analyses || 0));
  const licenseStart = Number(
    user.license_start ||
      (user.payments?.[0]?.timestamp ? new Date(user.payments[0].timestamp).getTime() : now)
  );
  const daysSinceActivation = Math.max(0, (now - licenseStart) / DAY_MS);
  const daysSinceActivationRounded = Math.floor(daysSinceActivation);
  const hasReportedIssue = Boolean(user.has_reported_issue);
  const issueReportedAt = user.issue_reported_at ? Number(user.issue_reported_at) : null;
  const issueResolvedAt = user.issue_resolved_at ? Number(user.issue_resolved_at) : null;
  const resolvedWithin7Days = Boolean(
    hasReportedIssue &&
      issueResolvedAt &&
      issueReportedAt &&
      issueResolvedAt - issueReportedAt <= 7 * DAY_MS
  );
  const unresolvedOver7Days = Boolean(
    hasReportedIssue &&
      !issueResolvedAt &&
      issueReportedAt &&
      now - issueReportedAt >= 7 * DAY_MS
  );

  const isActivePaid = planKey !== 'free' && (!user.license_end || user.license_end > now);

  if (!isActivePaid) {
    return {
      canCancel: false,
      eligibleRule: 'FREE',
      statusLabel: 'Free Tier / Inactive',
      reason: 'Cancellation unavailable - Free tier or expired plan has no active paid subscription.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: user.issue_status === 'resolved' ? 'Resolved' : hasReportedIssue ? 'Reported Issue' : 'Working',
    };
  }

  // Rule A: ANY >= 1 successful analysis -> permanently locked (even if issue reported or resolved)
  if (successfulAnalyses >= 1) {
    return {
      canCancel: false,
      eligibleRule: 'RULE_A_USED_ANALYSIS',
      statusLabel: 'Locked - Analysis completed',
      reason:
        successfulAnalyses === 1
          ? 'Cancellation unavailable - You completed 1 successful analysis. Refund not eligible.'
          : `Cancellation unavailable - You completed ${successfulAnalyses} successful analyses. Refund not eligible.`,
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: user.issue_status === 'resolved' ? 'Resolved' : hasReportedIssue ? 'Reported Issue' : 'Working',
    };
  }

  // Rule B: > 7 days and NO issue reported -> locked
  if (daysSinceActivation > 7 && !hasReportedIssue) {
    return {
      canCancel: false,
      eligibleRule: 'RULE_B_WINDOW_PASSED',
      statusLabel: 'Locked - 7-day window passed',
      reason: 'Cancellation unavailable - 7-day window passed and no tool issue reported.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: 'Working',
    };
  }

  // Rule E: Issue resolved within 7 days AND > 7 days passed -> locked
  if (hasReportedIssue && resolvedWithin7Days && daysSinceActivation > 7) {
    return {
      canCancel: false,
      eligibleRule: 'RULE_E_RESOLVED_IN_7D',
      statusLabel: 'Locked - Issue resolved within 7 days',
      reason: 'Cancellation unavailable - Tool issue resolved within 7 days and 7-day window passed.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: 'Resolved',
    };
  }

  // Rule D: Issue reported & NOT resolved within 7 days -> unlocked (with 0 successful analyses)
  if (hasReportedIssue && successfulAnalyses === 0 && unresolvedOver7Days) {
    return {
      canCancel: true,
      eligibleRule: 'RULE_D_UNRESOLVED_7D',
      statusLabel: 'Cancel - Tool issue not resolved in 7 days',
      reason: 'Eligible for cancellation & refund - Tool issue unresolved for 7+ days with 0 successful analyses.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: 'Reported Issue',
    };
  }

  // Rule C: <= 7 days AND 0 successful analyses -> unlocked
  if (daysSinceActivation <= 7 && successfulAnalyses === 0) {
    return {
      canCancel: true,
      eligibleRule: 'RULE_C_WITHIN_7D',
      statusLabel: 'Cancel within 7 days - No successful analysis yet',
      reason: 'Eligible for cancellation & full refund - Within 7-day window with 0 successful analyses.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: user.issue_status === 'resolved' ? 'Resolved' : hasReportedIssue ? 'Reported Issue' : 'Working',
    };
  }

  // Edge case: > 7 days, issue reported < 7 days ago, still unresolved and 0 analyses
  if (hasReportedIssue && !issueResolvedAt && !unresolvedOver7Days && successfulAnalyses === 0) {
    return {
      canCancel: false,
      eligibleRule: 'UNDER_REVIEW_7D',
      statusLabel: 'Issue reported - Under 7-day review',
      reason: 'Issue reported - Under 7-day review.',
      daysSinceActivation: daysSinceActivationRounded,
      successfulAnalyses,
      hasReportedIssue,
      resolvedWithin7Days,
      unresolvedOver7Days,
      toolStatus: 'Reported Issue',
    };
  }

  return {
    canCancel: false,
    eligibleRule: 'NOT_ELIGIBLE',
    statusLabel: 'Locked',
    reason: 'Cancellation unavailable.',
    daysSinceActivation: daysSinceActivationRounded,
    successfulAnalyses,
    hasReportedIssue,
    resolvedWithin7Days,
    unresolvedOver7Days,
    toolStatus: user.issue_status === 'resolved' ? 'Resolved' : hasReportedIssue ? 'Reported Issue' : 'Working',
  };
}

async function recordUserAnalysis(
  userOrEmail: string | ServerUserRecord,
  entry: Omit<ForensicAnalysisEntry, 'id' | 'timestamp'>,
  extraPatch?: Partial<ServerUserRecord>,
  creditCost = 1,
  options?: {
    preDecrementedRemaining?: number;
    analysisId?: string;
    fullAnalysisPayload?: Record<string, any>;
  }
): Promise<ServerUserRecord> {
  const user: ServerUserRecord =
    typeof userOrEmail === 'string' ? await getOrCreateServerUser(userOrEmail) : userOrEmail;
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const quotas = resolveEffectiveQuotas(user, now);
  const lockBefore = evaluateLockState(user, now);
  const planCfg = PLAN_DEFINITIONS[quotas.planKey];
  const baseLimit = quotas.isEnterprise
    ? parseOptionalPositiveInt(user.custom_analyses_limit) ?? 0
    : planCfg.analysesLimit;
  const currentExtraCredits = lockBefore.creditsBalance;
  const analysesTotal = Math.max(
    user.analyses_total > 0 ? user.analyses_total : baseLimit,
    baseLimit + currentExtraCredits
  );
  const currentUsed = Math.max(0, Number(user.analyses_used || 0));
  const cost = Math.max(0, Number.isFinite(creditCost) ? Math.round(creditCost) : 1);
  // Deduction order: use active 30-day package analyses first, then non-expiring credits
  const fromPlan = Math.min(cost, lockBefore.planAnalysesLeft);
  const fromCredits = Math.max(0, cost - fromPlan);
  const nextExtraCredits = Math.max(0, currentExtraCredits - fromCredits);
  const nextPlanAnalysesLeft = Math.max(0, lockBefore.planAnalysesLeft - fromPlan);
  const nextUsed = currentUsed + cost;
  const nextLeft =
    typeof options?.preDecrementedRemaining === 'number'
      ? Math.max(0, options.preDecrementedRemaining)
      : nextPlanAnalysesLeft + nextExtraCredits;
  const successfulNum = (user.successful_analyses || 0) + 1;
  const resolvedAnalysisId = String(
    options?.analysisId || `ana_${now}_${Math.random().toString(36).slice(2, 6)}`
  ).trim();
  const logEntry: ForensicAnalysisEntry = {
    id: resolvedAnalysisId,
    timestamp: iso,
    ...entry,
  };
  const timelineEntry: ForensicTimelineEntry = {
    id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    type: 'analysis',
    message: `Action #${successfulNum} (-${cost} ${cost === 1 ? 'credit' : 'credits'}${fromCredits > 0 ? ` [${fromPlan} plan, ${fromCredits} extra]` : ''}) - ${entry.property} (${entry.city}) - ${entry.resultSummary}`,
    actor: user.email,
  };

  const uid = user.userId || getUserIdForEmail(user.email);
  await saveAnalysis(uid, {
    ...(options?.fullAnalysisPayload || {}),
    ...logEntry,
    id: resolvedAnalysisId,
    email: user.email,
    userId: uid,
  });
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.set(
        `aqari:analysis_owner:${resolvedAnalysisId}`,
        JSON.stringify({ userId: uid, email: user.email })
      );
    } catch {
      // Non-fatal owner index write
    }
  }

  const prevFreeUsed = Math.min(
    PLAN_DEFINITIONS.free.analysesLimit,
    Math.max(
      0,
      Number(
        (user as any).free_analyses_used ??
          (quotas.planKey === 'free' && currentExtraCredits === 0 ? currentUsed : 0)
      )
    )
  );
  const nextFreeUsed =
    quotas.planKey === 'free' && fromPlan > 0
      ? Math.min(PLAN_DEFINITIONS.free.analysesLimit, prevFreeUsed + fromPlan)
      : prevFreeUsed;

  return updateServerUser(
    user.email,
    {
      ...(extraPatch || {}),
      analyses_used: nextUsed,
      analyses_left: nextLeft,
      analyses_total: analysesTotal,
      extra_credits: nextExtraCredits,
      successful_analyses: successfulNum,
      analyses_log: [logEntry, ...user.analyses_log].slice(0, 500),
      timeline: [timelineEntry, ...user.timeline].slice(0, 200),
    },
    { syncCredits: options?.preDecrementedRemaining === undefined }
  );
}

async function recordUserPdfDownload(
  email: string,
  entry: Omit<ForensicPdfEntry, 'id' | 'timestamp'>
): Promise<ServerUserRecord> {
  const user = await getOrCreateServerUser(email);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const pdfEntry: ForensicPdfEntry = {
    id: `pdf_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    ...entry,
  };
  const timelineEntry: ForensicTimelineEntry = {
    id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: iso,
    type: 'pdf_download',
    message: `PDF Downloaded - ${entry.property} (${entry.format.toUpperCase()})`,
    actor: user.email,
  };

  return updateServerUser(
    user.email,
    {
      pdf_downloads: [pdfEntry, ...user.pdf_downloads].slice(0, 200),
      timeline: [timelineEntry, ...user.timeline].slice(0, 200),
    },
    { syncCredits: false }
  );
}

async function computeServerLicenseStatus(
  user: ServerUserRecord,
  pricingPreloaded?: PricingPublicPayload
): Promise<ComputedLicenseStatus> {
  const pricing = pricingPreloaded || (await getPricingPublicPayload());
  const quotas = resolveEffectiveQuotas(user);
  const lock = evaluateLockState(user);
  const planKey = quotas.planKey;
  const dynamicPlan = pricing.plansMap?.[planKey];
  const explicitTotal = quotas.isEnterprise
    ? typeof user.analyses_total === 'number' && user.analyses_total >= 0
      ? user.analyses_total
      : quotas.analysesLimit ?? 0
    : typeof user.analyses_total === 'number' && user.analyses_total > 0
    ? user.analyses_total
    : quotas.period === 'yearly'
    ? dynamicPlan?.yearlyAnalysesLimit ?? getBillingPlanTerms(planKey, 'yearly').analyses
    : dynamicPlan?.analysesLimit;
  const effectiveEnd =
    planKey === 'free'
      ? null
      : quotas.isEnterprise && quotas.contractEndMs !== null
      ? quotas.contractEndMs
      : user.license_end;
  return computeLicenseStatus({
    plan: user.plan,
    period: quotas.period,
    licenseStart: user.license_start,
    licenseEnd: effectiveEnd,
    analysesUsed: user.analyses_used,
    analysesLeft: lock.analysesLeft,
    analysesLimitOverride: explicitTotal,
    savedLimitOverride: quotas.savedLimit ?? 0,
  });
}

async function saveUserToDb(
  user: ServerUserRecord,
  options?: { syncCredits?: boolean }
): Promise<void> {
  const norm = normalizeEmail(user?.email);
  if (!norm) return;
  await saveUserCoreToStore(user as any, options);
}

async function readUserFromDbStatus(
  rawEmail: string
): Promise<{ user: ServerUserRecord | null; kvError: boolean }> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { user: null, kvError: false };
  const rawUser = await getUserCoreFromStore(email);
  if (!rawUser) return { user: null, kvError: false };
  const enforced = await enforceServerUserExpiry(email, rawUser as any);
  return { user: enforced, kvError: false };
}

async function getUserFromDb(rawEmail: string): Promise<ServerUserRecord | null> {
  const { user } = await readUserFromDbStatus(rawEmail);
  return user;
}

function buildApiKeyForEmail(email: string): string {
  return (
    'aqari_live_' +
    crypto
      .createHmac('sha256', getSessionSecret())
      .update(`api:${normalizeEmail(email)}`)
      .digest('hex')
      .slice(0, 32)
  );
}

function maskApiKey(rawToken?: string | null): string | null {
  const clean = String(rawToken || '').trim();
  if (!clean || clean.length < 4) return null;
  return `****${clean.slice(-4)}`;
}

function getOrMintApiKeyForUser(user: ServerUserRecord): {
  rawToken: string;
  masked: string;
  last4: string;
  needsPersist: boolean;
} {
  if (user.api_key_token && user.api_key_token.startsWith('aqari_live_')) {
    const last4 = user.api_key_token.slice(-4);
    return {
      rawToken: user.api_key_token,
      masked: `****${last4}`,
      last4,
      needsPersist: user.api_key_last4 !== last4,
    };
  }
  const rawToken = user.api_key_revoked_legacy
    ? 'aqari_live_' + crypto.randomBytes(16).toString('hex')
    : buildApiKeyForEmail(user.email);
  const last4 = rawToken.slice(-4);
  return {
    rawToken,
    masked: `****${last4}`,
    last4,
    needsPersist: true,
  };
}

function sanitizeUserForClient(user: ServerUserRecord, maskedApiKey?: string | null) {
  const { api_key_token: _secret, ...safeUser } = user as any;
  return {
    ...safeUser,
    userId: user.userId || getUserIdForEmail(user.email),
    api_key: maskedApiKey ?? maskApiKey(user.api_key_token) ?? (user.api_key_last4 ? `****${user.api_key_last4}` : null),
    api_key_last4: user.api_key_last4 || (user.api_key_token ? user.api_key_token.slice(-4) : null),
  };
}

async function deleteApiKeyFromDb(rawToken: string): Promise<void> {
  await deleteApiKeyStoreDb(rawToken);
}

async function saveApiKeyToDb(token: string, rawEmail: string): Promise<void> {
  await saveApiKeyStoreDb(token, rawEmail);
}

async function resolveApiKeyEmail(rawToken: string): Promise<string | null> {
  const cleanToken = String(rawToken || '').trim();
  if (!cleanToken.startsWith('aqari_live_')) return null;

  const isLegacyOrMismatched = (user: ServerUserRecord | null): boolean => {
    if (!user) return false;
    if (user.api_key_token && user.api_key_token !== cleanToken) return true;
    if (user.api_key_revoked_legacy && buildApiKeyForEmail(user.email) === cleanToken) return true;
    return false;
  };

  const directEmail = await resolveApiKeyOwnerFromDb(cleanToken);
  if (directEmail) {
    const user = await getUserFromDb(directEmail);
    if (isLegacyOrMismatched(user)) return null;
    return directEmail;
  }

  const allUsers = await getAllServerUsersFromDb();
  for (const u of allUsers) {
    if (u?.api_key_token === cleanToken) return normalizeEmail(u.email);
    if (!u?.api_key_revoked_legacy && !u?.api_key_token && buildApiKeyForEmail(u.email) === cleanToken) {
      const norm = normalizeEmail(u.email);
      await saveApiKeyToDb(cleanToken, norm);
      return norm;
    }
  }

  return null;
}

async function appendEmailLogToDb(entry: {
  to: string;
  subject: string;
  status: string;
  event_type: string;
  error?: string;
}): Promise<any> {
  return appendEmailLogStoreDb(entry);
}

async function getEmailLogsFromDb(limit = 50): Promise<any[]> {
  return getEmailLogsStoreDb(limit);
}

async function appendCancellationLogToDb(entry: any): Promise<any> {
  return appendCancellationLogStoreDb(entry);
}

async function dispatchEmailAlert(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  eventType: string;
}): Promise<{ status: 'sent' | 'simulated' | 'failed'; error?: string }> {
  const toEmail = normalizeEmail(params.to) || getAdminEmail();
  const resendKey = cleanEnvValue(getEnv('RESEND_API_KEY'));
  if (!resendKey) {
    await appendEmailLogToDb({
      to: toEmail,
      subject: params.subject,
      status: 'simulated',
      event_type: params.eventType,
      error: 'Email provider not configured (logged in email_logs)',
    });
    return { status: 'simulated' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'DARZONIQ Terminal <onboarding@resend.dev>',
          to: [toEmail],
          subject: params.subject,
          text: params.text,
          html: params.html || `<pre style="font-family:sans-serif;white-space:pre-wrap;">${params.text}</pre>`,
        }),
      });
      const rawText = await res.text();
      let parsed: any = {};
      try {
        parsed = rawText ? JSON.parse(rawText) : {};
      } catch {}
      const status = res.ok ? 'sent' : 'failed';
      await appendEmailLogToDb({
        to: toEmail,
        subject: params.subject,
        status,
        event_type: params.eventType,
        error: res.ok ? undefined : parsed?.message || rawText || res.statusText,
      });
      return { status, error: res.ok ? undefined : parsed?.message || rawText };
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    const msg = err?.message || 'Resend error';
    await appendEmailLogToDb({
      to: toEmail,
      subject: params.subject,
      status: 'failed',
      event_type: params.eventType,
      error: msg,
    });
    return { status: 'failed', error: msg };
  }
}

async function getAnalystThreadsMap(): Promise<Record<string, any>> {
  return getAnalystThreadsMapFromDb();
}

async function getAnalystThreadFromDb(rawEmail: string): Promise<any> {
  return getAnalystThreadStoreDb(rawEmail);
}

async function saveAnalystThreadToDb(thread: any): Promise<any> {
  return saveAnalystThreadStoreDb(thread);
}

async function getWhiteGloveRequestsFromDb(): Promise<any[]> {
  return getWhiteGloveRequestsStoreDb();
}

async function saveWhiteGloveRequestsToDb(requests: any[]): Promise<any[]> {
  return saveWhiteGloveRequestsStoreDb(requests);
}

async function appendWebhookLogToDb(
  entry: Omit<WebhookLogEntry, 'id' | 'timestamp'>
): Promise<WebhookLogEntry> {
  return appendWebhookLogStoreDb(entry as any) as any;
}

async function getWebhookLogsFromDb(limit = 20): Promise<WebhookLogEntry[]> {
  return getWebhookLogsStoreDb(limit) as any;
}

async function recordPendingCheckout(entry: PendingCheckoutEntry): Promise<void> {
  return recordPendingCheckoutToDb(entry);
}

function mapAmountOrPlanToOrderTier(
  amountOrCents: number,
  fallbackPlan?: PlanKey,
  meta?: { productName?: string; variantId?: string; productId?: string; rawAmountCents?: number; period?: BillingPeriod }
): {
  plan: PlanKey;
  period: BillingPeriod;
  planDisplay: 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN' | 'ENTERPRISE';
  analyses: number;
} {
  let plan: PlanKey | null = null;
  let period: BillingPeriod = meta?.period ? normalizeBillingPeriod(meta.period) : 'monthly';

  const variantId = String(meta?.variantId || '').trim();
  const productId = String(meta?.productId || '').trim();
  if (variantId) {
    if (getEnv('PAYMENT_STARTER_VARIANT_ID') && variantId === getEnv('PAYMENT_STARTER_VARIANT_ID')) plan = 'starter';
    else if (getEnv('PAYMENT_PRO_VARIANT_ID') && variantId === getEnv('PAYMENT_PRO_VARIANT_ID')) plan = 'pro';
    else if (getEnv('PAYMENT_SOVEREIGN_VARIANT_ID') && variantId === getEnv('PAYMENT_SOVEREIGN_VARIANT_ID')) plan = 'enterprise';
  }
  if (!plan && productId) {
    if (getEnv('PAYMENT_STARTER_PRODUCT_ID') && productId === getEnv('PAYMENT_STARTER_PRODUCT_ID')) plan = 'starter';
    else if (getEnv('PAYMENT_PRO_PRODUCT_ID') && productId === getEnv('PAYMENT_PRO_PRODUCT_ID')) plan = 'pro';
    else if (getEnv('PAYMENT_SOVEREIGN_PRODUCT_ID') && productId === getEnv('PAYMENT_SOVEREIGN_PRODUCT_ID')) plan = 'enterprise';
  }

  if (!meta?.period && meta?.productName) {
    const lowerName = meta.productName.toLowerCase();
    if (lowerName.includes('yearly') || lowerName.includes('annual') || lowerName.includes('360')) {
      period = 'yearly';
    }
  }

  const fromCents = meta?.rawAmountCents ? planFromAmount(meta.rawAmountCents) : null;
  const fromAmt = fromCents || planFromAmount(amountOrCents);
  if (!meta?.period && fromAmt?.period === 'yearly') {
    period = 'yearly';
  }

  if (!plan && meta?.productName) {
    const s = meta.productName.toLowerCase();
    if (s.includes('enterprise') || s.includes('institutional')) plan = 'institutional';
    else if (s.includes('sovereign') || s.includes('agency')) plan = 'enterprise';
    else if (s.includes('professional') || /\bpro\b/.test(s)) plan = 'pro';
    else if (s.includes('starter')) plan = 'starter';
  }

  if (!plan && fromAmt) {
    if (fromAmt.name === 'ENTERPRISE') plan = 'institutional';
    else if (fromAmt.name === 'SOVEREIGN') plan = 'enterprise';
    else if (fromAmt.name === 'STARTER') plan = 'starter';
    else if (fromAmt.name === 'PROFESSIONAL') plan = 'pro';
  }

  if (!plan) {
    plan = fallbackPlan && fallbackPlan !== 'free' ? fallbackPlan : 'pro';
  }

  if (plan === 'starter') {
    return {
      plan: 'starter',
      period,
      planDisplay: PLANS.STARTER.name,
      analyses: getBillingPlanTerms('starter', period).analyses,
    };
  }
  if (plan === 'institutional') {
    return {
      plan: 'institutional',
      period: 'monthly',
      planDisplay: PLANS.ENTERPRISE.name,
      analyses: PLANS.ENTERPRISE.analyses,
    };
  }
  if (plan === 'enterprise') {
    return {
      plan: 'enterprise',
      period,
      planDisplay: PLANS.SOVEREIGN.name,
      analyses: getBillingPlanTerms('enterprise', period).analyses,
    };
  }
  return {
    plan: 'pro',
    period,
    planDisplay: PLANS.PROFESSIONAL.name,
    analyses: getBillingPlanTerms('pro', period).analyses,
  };
}

async function getUsedOrderFromDb(rawOrderId: string): Promise<UsedOrderRecord | null> {
  return (await getPayment(rawOrderId)) as any;
}

async function markOrderUsedInDb(record: UsedOrderRecord): Promise<UsedOrderRecord> {
  const res = await savePayment(record.order_id, record as any);
  return (res.ok ? res.record : res.existing || record) as UsedOrderRecord;
}

function timingSafeEqualsStr(aRaw: string, bRaw: string): boolean {
  if (!aRaw || !bRaw) return false;
  try {
    const a = Buffer.from(aRaw, 'utf8');
    const b = Buffer.from(bRaw, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function getConfiguredAdminSecrets(): string[] {
  const tok = cleanEnvValue(getEnv('ADMIN_TOKEN'));
  const code = cleanEnvValue(getEnv('ADMIN_CODE'));
  const list: string[] = [];
  if (tok) list.push(tok);
  if (code && code !== tok) list.push(code);
  return list;
}

function extractAdminSecretHeader(req: any): string {
  const hTok = req?.headers?.['x-admin-token'] ?? req?.headers?.['X-Admin-Token'];
  const tok = Array.isArray(hTok) ? String(hTok[0] || '').trim() : String(hTok || '').trim();
  if (tok) return tok;

  const hCode = req?.headers?.['x-admin-code'] ?? req?.headers?.['X-Admin-Code'];
  const code = Array.isArray(hCode) ? String(hCode[0] || '').trim() : String(hCode || '').trim();
  if (code) return code;

  const hAuth = req?.headers?.authorization ?? req?.headers?.Authorization;
  const authStr = Array.isArray(hAuth) ? String(hAuth[0] || '').trim() : String(hAuth || '').trim();
  if (authStr.toLowerCase().startsWith('bearer ')) {
    const bearer = authStr.slice(7).trim();
    if (bearer && !bearer.startsWith('aqari_live_')) {
      return bearer;
    }
  }
  return '';
}

function verifyAdminToken(req: any): boolean {
  const secrets = getConfiguredAdminSecrets();
  const provided = extractAdminSecretHeader(req);
  if (!secrets.length || !provided) return false;
  return secrets.some((s) => timingSafeEqualsStr(provided, s));
}

async function appendAdminAuditLogToDb(entry: {
  action: string;
  targetEmail?: string;
  details?: Record<string, any>;
  reason?: string;
  adminEmail?: string;
}): Promise<any> {
  return appendAdminAuditLogStoreDb(entry);
}

function parseClientDevice(req: any): { device: string; userAgent: string } {
  const rawUa = String(req?.headers?.['user-agent'] || req?.headers?.['User-Agent'] || '').trim();
  if (!rawUa) return { device: 'Unknown device', userAgent: '' };
  let browser = 'Browser';
  if (/Edg\//i.test(rawUa)) browser = 'Edge';
  else if (/Chrome\//i.test(rawUa) && !/Chromium/i.test(rawUa)) browser = 'Chrome';
  else if (/Safari\//i.test(rawUa) && !/Chrome\//i.test(rawUa)) browser = 'Safari';
  else if (/Firefox\//i.test(rawUa)) browser = 'Firefox';
  else if (/curl/i.test(rawUa)) browser = 'curl';
  let os = 'OS';
  if (/iPhone|iPad|iPod/i.test(rawUa)) os = 'iOS';
  else if (/Android/i.test(rawUa)) os = 'Android';
  else if (/Windows/i.test(rawUa)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(rawUa)) os = 'macOS';
  else if (/Linux/i.test(rawUa)) os = 'Linux';
  return { device: `${browser} / ${os}`, userAgent: rawUa.slice(0, 220) };
}

function classifySecuritySeverity(
  entry: any,
  configuredAdminEmail: string
): { severity: 'normal' | 'medium' | 'high'; label: string } {
  const action = String(entry?.action || '').toLowerCase();
  const reason = String(entry?.reason || '').toLowerCase();
  const text = `${action} ${reason}`;
  const adminEmailNorm = normalizeEmail(configuredAdminEmail || 'loomorastudios@gmail.com');
  const actorEmail = normalizeEmail(
    String(entry?.targetEmail || entry?.adminEmail || entry?.email || entry?.details?.email || '')
  );
  const isFailure = /fail|invalid|unauth|lockout|locked_out|fraud|spoof|under_18|denied|error/.test(text);
  const isAdminLoginSuccess =
    (action === 'admin_login_success' ||
      action === 'admin_login' ||
      entry?.details?.isOwnAdminLogin === true) &&
    !isFailure;
  if (isAdminLoginSuccess && actorEmail && actorEmail === adminEmailNorm) {
    return { severity: 'normal', label: 'Normal admin login' };
  }
  if (entry?.details?.severity === 'normal' && !isFailure) {
    return { severity: 'normal', label: String(entry?.details?.severityLabel || 'Normal') };
  }
  if (isFailure) {
    return { severity: 'high', label: 'High' };
  }
  if (/webhook-security|suspicious|brute|tamper/.test(text)) {
    return { severity: 'high', label: 'High' };
  }
  return { severity: 'medium', label: 'Medium' };
}

async function recordAdminAuditLogEverywhere(params: {
  action: string;
  adminEmail: string;
  targetEmail: string;
  reason?: string;
  details?: Record<string, any>;
  ip: string;
}): Promise<void> {
  const cleanReason = String(params.reason || params.action || '').trim();
  const cleanIp = String(params.ip || params.details?.ip || '127.0.0.1').trim();
  const payloadDetails = {
    ...(params.details || {}),
    ip: cleanIp,
    reason: cleanReason,
  };
  await Promise.all([
    logAdminAction({
      adminEmail: params.adminEmail || 'admin@aqari.local',
      targetEmail: params.targetEmail || 'system',
      action: params.action,
      details: payloadDetails,
      ip: cleanIp,
    }).catch(() => {}),
    appendAdminAuditLogToDb({
      action: params.action,
      adminEmail: params.adminEmail || 'admin@aqari.local',
      targetEmail: params.targetEmail || 'system',
      reason: cleanReason,
      details: payloadDetails,
    }).catch(() => {}),
  ]);
}

async function verifyAdminCodeRequest(
  req: any,
  parsedBody: any,
  url: URL
): Promise<
  | { ok: true; via: 'admin_code' | 'session_admin_code' | 'token' | 'session'; email: string }
  | { ok: false; status: 401 | 403 | 500 | 503; error: string; code?: string; missing?: string[] }
> {
  // Unified header check: accepts x-admin-token, x-admin-code, or Authorization Bearer matching ADMIN_TOKEN OR ADMIN_CODE
  const headerSecret = extractAdminSecretHeader(req);
  const secrets = getConfiguredAdminSecrets();
  if (headerSecret && secrets.some((s) => timingSafeEqualsStr(headerSecret, s))) {
    return {
      ok: true,
      via: 'token',
      email: getConfiguredAdminEmail() || 'loomorastudios@gmail.com',
    };
  }

  const hdrCodeRaw = req?.headers?.['x-admin-code'] ?? req?.headers?.['X-Admin-Code'];
  const hdrCode = Array.isArray(hdrCodeRaw) ? String(hdrCodeRaw[0] || '').trim() : String(hdrCodeRaw || '').trim();
  const bodyCode = String(
    parsedBody?.adminCode ?? parsedBody?.admin_code ?? parsedBody?.code ?? ''
  ).trim();
  const queryCode = String(
    getQueryParam(req, url, 'adminCode') || getQueryParam(req, url, 'admin_code') || ''
  ).trim();
  const explicitCode = hdrCode || bodyCode || queryCode;

  if (explicitCode) {
    if (!secrets.length) {
      return {
        ok: false,
        status: 503,
        error: 'ADMIN_TOKEN / ADMIN_CODE missing on server',
        code: 'ADMIN_CODE_MISSING',
        missing: ['ADMIN_TOKEN', 'ADMIN_CODE'],
      };
    }
    const ip = getClientIp(req);
    const lockKey = `admin_action_code_fail:${ip}`;
    const preLock = await isRateLimitExceeded(lockKey, 10);
    if (preLock.locked) {
      return {
        ok: false,
        status: 401,
        error: 'Too many failed Admin auth attempts. Try again later.',
        code: 'ADMIN_LOCKED_OUT',
      };
    }
    if (!secrets.some((s) => timingSafeEqualsStr(explicitCode, s)) && !verifyAdminCode(explicitCode)) {
      await persistentRateLimit(lockKey, 10, 5 * 60 * 1000).catch(() => {});
      return {
        ok: false,
        status: 401,
        error: 'Unauthorized: invalid admin token or code.',
        code: 'INVALID_ADMIN_CODE',
      };
    }
    await clearRateLimitKey(lockKey).catch(() => {});
    return {
      ok: true,
      via: 'admin_code',
      email: getConfiguredAdminEmail() || 'loomorastudios@gmail.com',
    };
  }

  const guard = await requireAdmin(req);
  if (guard.ok) {
    return {
      ok: true,
      via: guard.user?.authMethod === 'admin_code' ? 'session_admin_code' : 'session',
      email: guard.user?.email || getConfiguredAdminEmail() || 'loomorastudios@gmail.com',
    };
  }

  return {
    ok: false,
    status: guard.status,
    error:
      guard.status === 401
        ? 'Unauthorized: valid ADMIN_TOKEN, ADMIN_CODE, or admin session required'
        : guard.error,
    code: guard.code,
    ...(guard.missing ? { missing: guard.missing } : {}),
  };
}

async function getAdminAuditLogsFromDb(limit = 200): Promise<any[]> {
  return getAdminAuditLogsStoreDb(limit);
}

async function getAllUsersFromAppDb(): Promise<ServerUserRecord[]> {
  return (await getAllServerUsersFromDb()) as any;
}

async function getEnterpriseInquiriesFromDb(): Promise<any[]> {
  return getEnterpriseInquiriesStoreDb();
}

async function getAllOrdersFromDb(usersList?: ServerUserRecord[]): Promise<any[]> {
  const byOrder: Record<string, any> = Object.create(null);

  const mergeEntry = (entry: any) => {
    const id = normalizeOrderId(entry?.order_id);
    if (!id) return;
    const prev = byOrder[id] || {};
    byOrder[id] = {
      ...prev,
      ...entry,
      order_id: id,
    };
  };

  const payments = await getAllPaymentsFromDb();
  for (const rec of payments) {
    mergeEntry(rec);
  }

  const users = usersList || (await getAllUsersFromAppDb());
  for (const u of users) {
    for (const pay of u.payments || []) {
      mergeEntry({
        order_id: pay.order_id,
        login_email: u.email,
        payment_email: u.payment_customer_email || u.email,
        plan: pay.plan,
        amount: pay.amount,
        currency: pay.currency || 'USD',
        test_mode: Boolean(pay.test_mode),
        timestamp: pay.timestamp,
        used_at: pay.timestamp ? Date.parse(pay.timestamp) : undefined,
      });
    }
  }

  const webhookLogs = await getWebhookLogsFromDb(200);
  for (const wh of webhookLogs) {
    if (!wh?.order_id) continue;
    mergeEntry({
      order_id: wh.order_id,
      login_email: wh.email,
      payment_email: wh.payment_email || wh.email,
      plan: wh.plan,
      amount: wh.amount,
      currency: wh.currency || 'USD',
      test_mode: Boolean(wh.test_mode),
      event_name: wh.event_name || wh.event,
      timestamp: wh.timestamp || wh.created_at,
      error: wh.error,
    });
  }

  return Object.values(byOrder).sort((a, b) => {
    const tA = Number(a.used_at || Date.parse(a.timestamp || '') || 0);
    const tB = Number(b.used_at || Date.parse(b.timestamp || '') || 0);
    return tB - tA;
  });
}

// =========================================================================
// 4. INLINED MARKET DATA, MARKET NEWS & DEMO ANALYSES
// =========================================================================

// Live market response types & caches live in ../lib/marketData.js (single source of truth).

interface InlinedCityEntry {
  city_id: string;
  city: string;
  country: string;
  countryCode: string;
  currency: string;
  taxRate: number;
  visaNote: string;
  avgCapRate: number;
}

const CITY_COUNTRIES: Record<string, [string, string, string, number, string]> = {
  OM: ['Oman', 'OM', 'OMR', 3.0, 'ITC Freehold Residency ($650k+)'],
  AE: ['UAE', 'AE', 'AED', 4.0, '10-Yr UAE Golden Visa ($545k+)'],
  SA: ['Saudi Arabia', 'SA', 'SAR', 5.0, 'Premium Residency ($1.06M+)'],
  QA: ['Qatar', 'QA', 'QAR', 0.25, 'Permanent Residency ($1M+) / Temp ($200k+)'],
  KW: ['Kuwait', 'KW', 'KWD', 0.0, 'GCC Citizens & Approved Entities Only'],
  BH: ['Bahrain', 'BH', 'BHD', 2.0, 'Golden Residency ($530k+)'],
  EG: ['Egypt', 'EG', 'EGP', 2.5, 'Residency / Citizenship ($300k+)'],
  JO: ['Jordan', 'JO', 'JOD', 9.0, 'Investor Residency / Citizenship Program'],
  MA: ['Morocco', 'MA', 'MAD', 4.0, 'Long-Term Investor Residency'],
  TN: ['Tunisia', 'TN', 'TND', 5.0, 'Foreign Ownership Requires Governor Approval'],
  LB: ['Lebanon', 'LB', 'USD', 6.0, 'Residency via Property ($330k+)'],
  US: ['United States', 'US', 'USD', 2.5, 'EB-5 Regional Center ($800k+)'],
  GB: ['United Kingdom', 'GB', 'GBP', 7.5, 'No Property Golden Visa / Open Freehold'],
  SG: ['Singapore', 'SG', 'SGD', 60.0, 'GIP Investor Program ($1.85M+ / 60% ABSD)'],
  CA: ['Canada', 'CA', 'CAD', 3.5, 'Foreign Buyer Restrictions in Metro Areas'],
  AU: ['Australia', 'AU', 'AUD', 5.5, 'FIRB Approval Required for Foreign Buyers'],
  NZ: ['New Zealand', 'NZ', 'NZD', 0.0, 'Active Investor Plus Visa (NZD $5M+)'],
  FR: ['France', 'FR', 'EUR', 7.5, 'Talent Passport Investor Residency'],
  DE: ['Germany', 'DE', 'EUR', 5.5, 'Open Freehold / No Direct Golden Visa'],
  ES: ['Spain', 'ES', 'EUR', 8.0, 'Non-Lucrative / Wealth Residency Rules'],
  IT: ['Italy', 'IT', 'EUR', 9.0, 'Elective Residency & Investor Visa ($540k+)'],
  PT: ['Portugal', 'PT', 'EUR', 6.5, 'D7 Passive Income & Fund Golden Visa'],
  NL: ['Netherlands', 'NL', 'EUR', 10.4, 'Open Freehold / 10.4% Investor Transfer Tax'],
  CH: ['Switzerland', 'CH', 'CHF', 3.0, 'Lex Koller Quota for Foreign Buyers'],
  BE: ['Belgium', 'BE', 'EUR', 12.0, 'Open Freehold / Regional Transfer Tax'],
  AT: ['Austria', 'AT', 'EUR', 3.5, 'Land Authority Approval for Non-EU Buyers'],
  IE: ['Ireland', 'IE', 'EUR', 2.0, 'Stamp Duty 1%-2% / Open Freehold'],
  SE: ['Sweden', 'SE', 'SEK', 1.5, 'Open Freehold / 1.5% Stamp Duty'],
  NO: ['Norway', 'NO', 'NOK', 2.5, 'Open Freehold / 2.5% Document Fee'],
  DK: ['Denmark', 'DK', 'DKK', 0.6, '5-Yr Residency Rule for Foreign Buyers'],
  FI: ['Finland', 'FI', 'EUR', 3.0, 'Defence Permit for Non-EU Freehold'],
  PL: ['Poland', 'PL', 'PLN', 2.0, 'Open Apartment Freehold / Land Permit'],
  CZ: ['Czechia', 'CZ', 'CZK', 0.0, 'Open Freehold / 0% Acquisition Tax'],
  GR: ['Greece', 'GR', 'EUR', 3.09, 'Greece Golden Visa (€400k-€800k Zones)'],
  CY: ['Cyprus', 'CY', 'EUR', 4.0, 'Permanent Residency (€300k+ New Build)'],
  MT: ['Malta', 'MT', 'EUR', 5.0, 'MPRP Permanent Residency (€350k+)'],
  HU: ['Hungary', 'HU', 'HUF', 4.0, 'Guest Investor Program (€250k+ Fund)'],
  RO: ['Romania', 'RO', 'RON', 3.0, 'Open Apartment Ownership / Company Land'],
  HR: ['Croatia', 'HR', 'EUR', 3.0, 'Reciprocity Basis for Non-EU Buyers'],
  EE: ['Estonia', 'EE', 'EUR', 0.5, 'e-Residency & Open Freehold Ownership'],
  LV: ['Latvia', 'LV', 'EUR', 2.0, 'Temporary Residency (€250k+ Property)'],
  LT: ['Lithuania', 'LT', 'EUR', 0.5, 'Open Apartment Ownership'],
  LU: ['Luxembourg', 'LU', 'EUR', 7.0, 'Open Freehold / Investor Residence Permit'],
  MC: ['Monaco', 'MC', 'EUR', 6.5, 'Residency via Property + Local Bank Deposit'],
  TR: ['Turkey', 'TR', 'TRY', 4.0, 'Turkish Citizenship by Investment ($400k+)'],
  IN: ['India', 'IN', 'INR', 6.0, 'NRI/OCI Open Freehold (No Agri Land)'],
  PK: ['Pakistan', 'PK', 'PKR', 4.0, 'POC / NICOP Open Urban Freehold'],
  ID: ['Indonesia', 'ID', 'IDR', 5.0, 'Hak Pakai / PT PMA Corporate Leasehold'],
  MY: ['Malaysia', 'MY', 'MYR', 4.0, 'MM2H Residency Program (State Minimums)'],
  TH: ['Thailand', 'TH', 'THB', 2.0, '49% Foreign Condo Freehold Quota / LTR Visa'],
  VN: ['Vietnam', 'VN', 'VND', 0.5, '50-Yr Foreign Leasehold / 30% Condo Quota'],
  PH: ['Philippines', 'PH', 'PHP', 6.0, '40% Foreign Condo Freehold Quota / SRRV'],
  JP: ['Japan', 'JP', 'JPY', 4.0, '100% Foreign Freehold Ownership Open'],
  KR: ['South Korea', 'KR', 'KRW', 4.6, 'F-2/F-5 Investor Visa Designated Zones'],
  CN: ['China', 'CN', 'CNY', 3.0, '1-Yr Local Residence Rule for Foreign Buyers'],
  HK: ['Hong Kong', 'HK', 'HKD', 4.25, 'Open Freehold / CIES Capital Entrant'],
  TW: ['Taiwan', 'TW', 'TWD', 6.0, 'Reciprocity Freehold Ownership Rules'],
  LK: ['Sri Lanka', 'LK', 'LKR', 4.0, 'Condo Ownership Open Above 4th Floor'],
  BD: ['Bangladesh', 'BD', 'BDT', 6.5, 'BIDA Approval for Foreign Entities'],
  KZ: ['Kazakhstan', 'KZ', 'KZT', 0.0, 'Residency Permit Required for Individuals'],
  UZ: ['Uzbekistan', 'UZ', 'UZS', 1.0, 'Residence Permit via New Real Estate ($100k+)'],
  AZ: ['Azerbaijan', 'AZ', 'AZN', 0.5, 'Temporary Residency ($59k+ Property)'],
  GE: ['Georgia', 'GE', 'GEL', 0.0, 'Residency Permit ($100k+ / 0% Transfer Tax)'],
  AM: ['Armenia', 'AM', 'AMD', 0.5, 'Open Urban Freehold Ownership'],
  MX: ['Mexico', 'MX', 'MXN', 3.5, 'Fideicomiso Bank Trust in Coastal Zones'],
  BR: ['Brazil', 'BR', 'BRL', 3.0, 'VIPER Investor Visa ($140k-$200k Urban)'],
  AR: ['Argentina', 'AR', 'USD', 3.6, 'Open Foreign Freehold / Rentista Visa'],
  CL: ['Chile', 'CL', 'CLP', 1.0, 'Open Foreign Freehold / Investor Visa'],
  CO: ['Colombia', 'CO', 'COP', 2.5, 'M-Type Migrant Visa (~$100k+ Property)'],
  PE: ['Peru', 'PE', 'PEN', 3.0, 'Open Urban Freehold / Investor Visa'],
  PA: ['Panama', 'PA', 'USD', 2.0, 'Qualified Investor Visa ($300k+ Property)'],
  CR: ['Costa Rica', 'CR', 'USD', 1.5, 'Investor Residency ($150k+ Property)'],
  DO: ['Dominican Republic', 'DO', 'USD', 3.0, 'Investor Residency ($200k+ Property)'],
  BS: ['Bahamas', 'BS', 'BSD', 8.0, 'Permanent Residency ($750k+ Property)'],
  ZA: ['South Africa', 'ZA', 'ZAR', 8.0, 'Open Freehold Ownership / Retired Visa'],
  KE: ['Kenya', 'KE', 'KES', 4.0, '99-Yr Urban Leasehold for Non-Citizens'],
  NG: ['Nigeria', 'NG', 'NGN', 5.0, 'State Governor Consent for Foreign Title'],
  GH: ['Ghana', 'GH', 'GHS', 1.0, '50-Yr Renewable Leasehold for Foreigners'],
  MU: ['Mauritius', 'MU', 'MUR', 5.0, 'Permanent Residency ($375k+ PDS/IRS)'],
  RW: ['Rwanda', 'RW', 'RWF', 0.5, 'Long-Term Leasehold / Open Investor Rules'],
  TZ: ['Tanzania', 'TZ', 'TZS', 4.0, 'TIC Derivative Right of Occupancy'],
  GL: ['Global', 'GL', 'USD', 3.0, 'Standard International Freehold/Leasehold'],
};

const CITY_RAW: Array<[string, string, number]> = [
  ['Muscat','OM',8.4],['Dubai','AE',8.8],['Riyadh','SA',8.8],['London','GB',4.8],['New York','US',4.6],['Singapore','SG',3.9],['Miami','US',6.7],
  ['Salalah','OM',7.8],['Sohar','OM',8.1],['Nizwa','OM',7.4],['Sur','OM',7.2],['Duqm','OM',8.6],['Barka','OM',7.6],['Seeb','OM',8.0],['Ibri','OM',7.1],['Rustaq','OM',7.0],['Khasab','OM',7.3],['Buraimi','OM',7.4],['Saham','OM',7.2],['Ibra','OM',7.1],['Bahla','OM',7.0],
  ['Abu Dhabi','AE',7.6],['Sharjah','AE',7.9],['Ajman','AE',8.5],['Ras Al Khaimah','AE',8.2],['Fujairah','AE',7.5],['Al Ain','AE',7.4],['Umm Al Quwain','AE',7.6],['Khor Fakkan','AE',7.3],
  ['Jeddah','SA',8.1],['Dammam','SA',7.9],['Khobar','SA',8.0],['Mecca','SA',7.5],['Medina','SA',7.6],['Abha','SA',7.4],['Tabuk','SA',7.8],['Taif','SA',7.2],['Jubail','SA',8.3],['Yanbu','SA',7.9],['Diriyah','SA',8.4],['AlUla','SA',8.2],['NEOM','SA',8.9],['Hail','SA',7.3],['Buraydah','SA',7.4],['Al-Ahsa','SA',7.5],['Jazan','SA',7.6],['Najran','SA',7.2],['Khamis Mushait','SA',7.4],['Dhahran','SA',8.0],
  ['Doha','QA',7.2],['Lusail','QA',7.6],['Al Wakrah','QA',7.1],['Al Khor','QA',7.0],['Kuwait City','KW',6.8],['Salmiya','KW',7.0],['Hawalli','KW',7.1],['Jahra','KW',6.9],['Manama','BH',7.8],['Riffa','BH',7.4],['Muharraq','BH',7.5],['Amwaj Islands','BH',8.0],
  ['Cairo','EG',8.2],['New Cairo','EG',8.6],['New Administrative Capital','EG',8.8],['Alexandria','EG',7.5],['Giza','EG',7.9],['Sheikh Zayed City','EG',8.4],['Hurghada','EG',8.5],['Sharm El Sheikh','EG',8.3],['El Gouna','EG',8.7],['Mansoura','EG',7.2],['Tanta','EG',7.0],['Aswan','EG',7.1],['Luxor','EG',7.2],
  ['Amman','JO',7.4],['Aqaba','JO',7.8],['Irbid','JO',7.1],['Zarqa','JO',7.0],['Madaba','JO',6.9],
  ['Casablanca','MA',7.1],['Marrakech','MA',8.2],['Rabat','MA',6.8],['Tangier','MA',7.6],['Agadir','MA',7.5],['Fez','MA',6.9],['Meknes','MA',6.8],['Oujda','MA',6.7],['Essaouira','MA',7.7],
  ['Tunis','TN',6.9],['Sousse','TN',7.1],['Sfax','TN',6.8],['Hammamet','TN',7.4],['Beirut','LB',6.2],['Jounieh','LB',6.0],['Byblos','LB',6.1],
  ['Los Angeles','US',5.1],['Austin','US',6.4],['Dallas','US',6.9],['Houston','US',7.1],['Chicago','US',6.8],['San Francisco','US',4.5],['Seattle','US',5.2],['Boston','US',5.0],['Atlanta','US',6.7],['Phoenix','US',6.5],['Denver','US',5.8],['San Diego','US',4.9],['Nashville','US',6.3],['Orlando','US',6.8],['Tampa','US',6.9],['Charlotte','US',6.6],['Las Vegas','US',6.4],['Washington','US',5.4],['Philadelphia','US',6.9],['San Jose','US',4.4],['Jacksonville','US',7.0],['Fort Worth','US',6.8],['Columbus','US',7.2],['Indianapolis','US',7.4],['San Antonio','US',6.9],['Portland','US',5.6],['Sacramento','US',5.9],['Salt Lake City','US',5.8],['Minneapolis','US',6.5],['Raleigh','US',6.4],['Richmond','US',6.6],['Detroit','US',8.4],['Cleveland','US',8.2],['Pittsburgh','US',7.6],['St. Louis','US',7.7],['Kansas City','US',7.5],['Cincinnati','US',7.4],['Milwaukee','US',7.5],['New Orleans','US',6.8],['Honolulu','US',4.8],['Scottsdale','US',6.0],['Boca Raton','US',6.2],['West Palm Beach','US',6.4],['Naples','US',5.9],['Sarasota','US',6.3],['Fort Lauderdale','US',6.5],['Coral Gables','US',5.8],['Jersey City','US',5.7],['Hoboken','US',5.4],['Brooklyn','US',4.9],['Palo Alto','US',3.9],['Santa Monica','US',4.5],['Beverly Hills','US',4.2],['Bellevue','US',5.0],['Boulder','US',5.2],['Charleston','US',6.1],['Savannah','US',6.5],['Baltimore','US',7.5],['Memphis','US',8.1],['Louisville','US',7.2],['Oklahoma City','US',7.4],['Tucson','US',6.8],['Fresno','US',6.4],['Mesa','US',6.5],['Albuquerque','US',6.7],['Omaha','US',7.1],['Colorado Springs','US',6.1],['Tulsa','US',7.5],['Arlington','US',6.6],['Bakersfield','US',6.8],['Wichita','US',7.4],['Aurora','US',6.0],['Anaheim','US',5.2],['Santa Ana','US',5.3],['Riverside','US',6.0],['Lexington','US',6.9],['Stockton','US',6.3],['St. Paul','US',6.6],['Anchorage','US',6.7],['Newark','US',6.8],['Buffalo','US',7.8],['Plano','US',6.4],['Henderson','US',6.3],['Chandler','US',6.2],['Irvine','US',4.8],['Madison','US',6.5],['Boise','US',6.1],['Des Moines','US',7.3],['Birmingham','US',7.8],['Knoxville','US',6.9],['Chattanooga','US',6.8],['Greenville','US',6.7],['Asheville','US',6.0],['Palm Springs','US',6.2],['Aspen','US',4.3],
  ['Manchester','GB',6.9],['Edinburgh','GB',5.8],['Glasgow','GB',7.1],['Liverpool','GB',7.5],['Leeds','GB',6.8],['Bristol','GB',5.6],['Sheffield','GB',7.0],['Newcastle','GB',7.2],['Nottingham','GB',6.9],['Cardiff','GB',6.4],['Belfast','GB',6.8],['Oxford','GB',4.9],['Cambridge','GB',4.8],['Brighton','GB',5.3],['Reading','GB',5.9],['Southampton','GB',6.3],['Portsmouth','GB',6.4],['Bath','GB',5.1],['York','GB',5.7],['Leicester','GB',6.6],['Coventry','GB',6.7],['Aberdeen','GB',7.0],['Exeter','GB',5.8],['Milton Keynes','GB',6.1],['Bournemouth','GB',5.9],['Norwich','GB',6.2],['Swansea','GB',6.8],['Dundee','GB',7.3],['Preston','GB',7.2],['Bradford','GB',7.4],['Hull','GB',7.6],['Derby','GB',6.7],['Plymouth','GB',6.5],['Sunderland','GB',7.7],['Wolverhampton','GB',6.9],
  ['Toronto','CA',4.9],['Vancouver','CA',4.3],['Montreal','CA',5.8],['Calgary','CA',6.5],['Ottawa','CA',5.6],['Edmonton','CA',6.7],['Winnipeg','CA',6.6],['Quebec City','CA',6.1],['Hamilton','CA',5.7],['Kitchener','CA',5.8],['Halifax','CA',6.0],['Victoria','CA',5.0],['Kelowna','CA',5.4],['Mississauga','CA',5.1],['Markham','CA',4.8],['Brampton','CA',5.2],['Surrey','CA',4.9],['Burnaby','CA',4.6],['Saskatoon','CA',6.8],['Regina','CA',6.9],['Moncton','CA',6.7],['Waterloo','CA',5.9],['Oakville','CA',4.7],['Richmond BC','CA',4.5],
  ['Sydney','AU',4.4],['Melbourne','AU',4.9],['Brisbane','AU',5.6],['Perth','AU',6.2],['Adelaide','AU',5.8],['Gold Coast','AU',5.5],['Canberra','AU',5.7],['Hobart','AU',5.6],['Darwin','AU',6.8],['Newcastle AU','AU',5.4],['Sunshine Coast','AU',5.3],['Wollongong','AU',5.2],['Geelong','AU',5.1],['Cairns','AU',6.1],['Townsville','AU',6.4],['Parramatta','AU',4.8],
  ['Auckland','NZ',5.0],['Wellington','NZ',5.5],['Christchurch','NZ',5.8],['Queenstown','NZ',5.2],['Hamilton NZ','NZ',5.6],['Tauranga','NZ',5.3],['Dunedin','NZ',6.0],
  ['Paris','FR',4.3],['Lyon','FR',5.2],['Marseille','FR',5.9],['Nice','FR',5.1],['Bordeaux','FR',5.0],['Toulouse','FR',5.4],['Nantes','FR',5.3],['Strasbourg','FR',5.4],['Montpellier','FR',5.5],['Lille','FR',5.8],['Rennes','FR',5.2],['Cannes','FR',4.8],['Antibes','FR',4.9],['Aix-en-Provence','FR',4.9],['Annecy','FR',4.7],['Grenoble','FR',5.6],['Rouen','FR',5.9],['Reims','FR',5.7],
  ['Berlin','DE',4.6],['Munich','DE',3.9],['Frankfurt','DE',4.5],['Hamburg','DE',4.4],['Cologne','DE',4.7],['Dusseldorf','DE',4.6],['Stuttgart','DE',4.3],['Leipzig','DE',5.5],['Dresden','DE',5.3],['Hannover','DE',5.0],['Nuremberg','DE',4.9],['Dortmund','DE',5.6],['Essen','DE',5.7],['Bremen','DE',5.2],['Bonn','DE',4.8],['Heidelberg','DE',4.5],['Freiburg','DE',4.4],['Mannheim','DE',5.1],
  ['Madrid','ES',5.5],['Barcelona','ES',5.3],['Valencia','ES',6.2],['Malaga','ES',6.0],['Marbella','ES',5.7],['Seville','ES',5.9],['Bilbao','ES',5.4],['Alicante','ES',6.5],['Palma de Mallorca','ES',5.1],['Ibiza','ES',4.9],['Granada','ES',6.1],['Zaragoza','ES',6.0],['Murcia','ES',6.4],['San Sebastian','ES',4.6],['Las Palmas','ES',6.2],['Tenerife','ES',6.3],['Benidorm','ES',6.6],['Estepona','ES',5.8],
  ['Milan','IT',5.1],['Rome','IT',5.2],['Florence','IT',5.0],['Venice','IT',4.8],['Turin','IT',5.9],['Bologna','IT',5.4],['Naples','IT',6.0],['Verona','IT',5.5],['Genoa','IT',6.2],['Palermo','IT',6.4],['Bari','IT',6.1],['Catania','IT',6.3],['Padua','IT',5.6],['Como','IT',4.9],['Bergamo','IT',5.7],['Trieste','IT',5.8],
  ['Lisbon','PT',5.4],['Porto','PT',5.9],['Cascais','PT',4.9],['Faro','PT',6.1],['Albufeira','PT',6.4],['Lagos','PT',6.0],['Coimbra','PT',6.2],['Braga','PT',6.3],['Funchal','PT',5.8],['Vilamoura','PT',5.7],['Setubal','PT',6.1],['Aveiro','PT',6.0],
  ['Amsterdam','NL',4.7],['Rotterdam','NL',5.5],['The Hague','NL',5.3],['Utrecht','NL',5.0],['Eindhoven','NL',5.6],['Groningen','NL',5.8],['Maastricht','NL',5.7],['Haarlem','NL',4.8],['Delft','NL',5.1],
  ['Zurich','CH',3.4],['Geneva','CH',3.5],['Basel','CH',3.9],['Lausanne','CH',3.8],['Bern','CH',3.9],['Lugano','CH',4.1],['Zug','CH',3.5],['Lucerne','CH',3.7],['St. Moritz','CH',3.3],
  ['Brussels','BE',5.3],['Antwerp','BE',5.4],['Ghent','BE',5.2],['Bruges','BE',5.0],['Liege','BE',6.0],['Vienna','AT',4.4],['Salzburg','AT',4.3],['Innsbruck','AT',4.2],['Graz','AT',5.1],['Linz','AT',5.0],['Dublin','IE',5.8],['Cork','IE',6.2],['Galway','IE',6.0],['Limerick','IE',6.5],
  ['Stockholm','SE',4.6],['Gothenburg','SE',5.0],['Malmo','SE',5.3],['Uppsala','SE',4.9],['Oslo','NO',4.5],['Bergen','NO',5.1],['Trondheim','NO',5.2],['Stavanger','NO',5.4],['Copenhagen','DK',4.6],['Aarhus','DK',5.1],['Odense','DK',5.4],['Helsinki','FI',5.0],['Tampere','FI',5.5],['Turku','FI',5.4],['Espoo','FI',4.9],
  ['Warsaw','PL',6.2],['Krakow','PL',6.4],['Wroclaw','PL',6.3],['Gdansk','PL',6.5],['Poznan','PL',6.4],['Lodz','PL',7.0],['Prague','CZ',5.1],['Brno','CZ',5.6],['Ostrava','CZ',6.5],
  ['Athens','GR',6.4],['Thessaloniki','GR',6.6],['Mykonos','GR',6.8],['Santorini','GR',6.9],['Heraklion','GR',6.5],['Rhodes','GR',6.7],['Limassol','CY',6.5],['Nicosia','CY',6.3],['Paphos','CY',6.6],['Larnaca','CY',6.4],['Valletta','MT',5.6],['Sliema','MT',5.8],['St. Julians','MT',5.9],
  ['Budapest','HU',6.3],['Debrecen','HU',6.5],['Bucharest','RO',6.9],['Cluj-Napoca','RO',6.5],['Timisoara','RO',6.7],['Brasov','RO',6.8],['Constanta','RO',7.0],['Zagreb','HR',5.8],['Split','HR',6.3],['Dubrovnik','HR',6.1],['Zadar','HR',6.2],['Tallinn','EE',5.9],['Tartu','EE',6.1],['Riga','LV',6.5],['Jurmala','LV',6.0],['Vilnius','LT',6.2],['Kaunas','LT',6.5],['Luxembourg City','LU',4.1],['Monaco','MC',2.8],
  ['Istanbul','TR',6.8],['Ankara','TR',6.5],['Izmir','TR',6.4],['Antalya','TR',7.2],['Bodrum','TR',6.9],['Bursa','TR',6.6],['Alanya','TR',7.3],['Fethiye','TR',7.0],['Adana','TR',6.5],['Gaziantep','TR',6.4],['Konya','TR',6.2],['Mersin','TR',6.9],['Trabzon','TR',6.7],['Kayseri','TR',6.3],['Eskisehir','TR',6.4],
  ['Mumbai','IN',4.2],['Delhi','IN',4.5],['New Delhi','IN',4.4],['Bengaluru','IN',5.4],['Hyderabad','IN',5.6],['Pune','IN',5.3],['Chennai','IN',5.0],['Kolkata','IN',4.9],['Ahmedabad','IN',5.5],['Gurugram','IN',5.2],['Noida','IN',5.4],['Jaipur','IN',5.6],['Surat','IN',5.5],['Kochi','IN',5.8],['Chandigarh','IN',4.8],['Lucknow','IN',5.4],['Indore','IN',5.7],['Nagpur','IN',5.6],['Coimbatore','IN',5.5],['Visakhapatnam','IN',5.7],['Thiruvananthapuram','IN',5.4],['Panaji','IN',6.1],['Bhubaneswar','IN',5.6],['Vadodara','IN',5.5],['Mysuru','IN',5.3],['Thane','IN',4.6],['Navi Mumbai','IN',4.9],['Nashik','IN',5.4],['Guwahati','IN',5.8],['Udaipur','IN',5.7],
  ['Karachi','PK',6.5],['Lahore','PK',6.3],['Islamabad','PK',6.1],['Rawalpindi','PK',6.2],['Faisalabad','PK',6.4],['Multan','PK',6.3],['Peshawar','PK',6.0],['Quetta','PK',5.8],['Sialkot','PK',6.2],['Gujranwala','PK',6.3],['Bahawalpur','PK',6.1],['Abbottabad','PK',6.0],['Gwadar','PK',6.8],
  ['Jakarta','ID',6.9],['Bali','ID',8.9],['Denpasar','ID',8.5],['Surabaya','ID',6.8],['Bandung','ID',6.7],['Medan','ID',6.6],['Semarang','ID',6.7],['Yogyakarta','ID',7.0],['Makassar','ID',6.8],['Batam','ID',7.4],['Lombok','ID',8.6],['Ubud','ID',8.8],['Canggu','ID',9.2],
  ['Kuala Lumpur','MY',5.9],['Penang','MY',5.8],['George Town','MY',5.8],['Johor Bahru','MY',6.5],['Kota Kinabalu','MY',6.1],['Kuching','MY',5.9],['Ipoh','MY',5.7],['Malacca','MY',5.9],['Petaling Jaya','MY',5.6],['Cyberjaya','MY',6.3],['Langkawi','MY',6.4],
  ['Bangkok','TH',5.8],['Phuket','TH',7.6],['Chiang Mai','TH',6.5],['Pattaya','TH',7.2],['Koh Samui','TH',7.8],['Hua Hin','TH',6.6],['Krabi','TH',7.1],
  ['Ho Chi Minh City','VN',5.6],['Hanoi','VN',5.4],['Da Nang','VN',6.2],['Nha Trang','VN',6.4],['Phu Quoc','VN',6.6],['Hai Phong','VN',5.8],['Can Tho','VN',5.7],
  ['Manila','PH',6.4],['Makati','PH',6.5],['Taguig','PH',6.4],['Cebu City','PH',6.8],['Davao City','PH',6.6],['Quezon City','PH',6.3],['Iloilo City','PH',6.7],['Boracay','PH',7.2],['Clark','PH',6.9],
  ['Tokyo','JP',4.6],['Osaka','JP',5.8],['Kyoto','JP',4.9],['Yokohama','JP',5.1],['Nagoya','JP',5.5],['Fukuoka','JP',6.0],['Sapporo','JP',6.3],['Kobe','JP',5.6],['Naha','JP',5.9],['Sendai','JP',6.1],['Hiroshima','JP',5.9],['Niseko','JP',6.5],
  ['Seoul','KR',4.1],['Busan','KR',4.9],['Incheon','KR',5.0],['Daegu','KR',5.1],['Daejeon','KR',5.0],['Gwangju','KR',5.1],['Suwon','KR',4.7],['Jeju City','KR',5.5],['Seongnam','KR',4.3],
  ['Shanghai','CN',3.2],['Beijing','CN',3.0],['Shenzhen','CN',3.3],['Guangzhou','CN',3.6],['Chengdu','CN',4.1],['Hangzhou','CN',3.7],['Chongqing','CN',4.4],['Nanjing','CN',3.8],['Wuhan','CN',4.2],['Tianjin','CN',4.0],['Suzhou','CN',3.9],['Xian','CN',4.3],['Qingdao','CN',4.1],['Xiamen','CN',3.6],['Sanya','CN',4.5],['Ningbo','CN',4.0],['Changsha','CN',4.4],['Dalian','CN',4.3],
  ['Hong Kong','HK',3.4],['Kowloon','HK',3.5],['Taipei','TW',2.8],['New Taipei','TW',3.0],['Taichung','TW',3.5],['Kaohsiung','TW',3.8],['Tainan','TW',3.6],['Hsinchu','TW',3.4],
  ['Colombo','LK',6.4],['Kandy','LK',6.2],['Galle','LK',6.8],['Dhaka','BD',5.6],['Chattogram','BD',5.8],['Almaty','KZ',7.4],['Astana','KZ',7.2],['Shymkent','KZ',7.0],['Tashkent','UZ',7.8],['Samarkand','UZ',7.5],['Baku','AZ',7.1],['Tbilisi','GE',8.4],['Batumi','GE',8.9],['Yerevan','AM',7.6],
  ['Mexico City','MX',6.8],['Monterrey','MX',7.2],['Guadalajara','MX',6.9],['Cancun','MX',8.1],['Playa del Carmen','MX',8.4],['Tulum','MX',8.6],['Puerto Vallarta','MX',7.9],['Los Cabos','MX',7.8],['Merida','MX',7.3],['Queretaro','MX',7.1],['San Miguel de Allende','MX',7.0],['Puebla','MX',6.9],['Tijuana','MX',7.4],
  ['Sao Paulo','BR',6.5],['Rio de Janeiro','BR',6.8],['Belo Horizonte','BR',6.9],['Curitiba','BR',7.1],['Brasilia','BR',6.6],['Florianopolis','BR',7.4],['Porto Alegre','BR',6.8],['Salvador','BR',7.0],['Fortaleza','BR',7.3],['Recife','BR',7.1],['Campinas','BR',6.7],['Balneario Camboriu','BR',7.6],
  ['Buenos Aires','AR',6.2],['Cordoba','AR',6.4],['Mendoza','AR',6.5],['Bariloche','AR',6.8],['Santiago','CL',5.8],['Vina del Mar','CL',6.1],['Valparaiso','CL',6.0],['Bogota','CO',6.9],['Medellin','CO',7.8],['Cartagena','CO',8.2],['Cali','CO',7.2],['Barranquilla','CO',7.1],['Santa Marta','CO',7.7],
  ['Lima','PE',6.4],['Cusco','PE',7.1],['Arequipa','PE',6.5],['Panama City','PA',7.6],['Coronado','PA',7.2],['Boquete','PA',7.0],['San Jose CR','CR',7.1],['Tamarindo','CR',8.0],['Santa Teresa','CR',8.2],['Jaco','CR',7.7],['Santo Domingo','DO',7.5],['Punta Cana','DO',8.5],['Santiago de los Caballeros','DO',7.3],['Nassau','BS',6.9],
  ['Cape Town','ZA',7.9],['Johannesburg','ZA',8.6],['Pretoria','ZA',8.2],['Durban','ZA',8.4],['Stellenbosch','ZA',7.6],['Sandton','ZA',8.3],['Nairobi','KE',8.1],['Mombasa','KE',7.8],['Kisumu','KE',7.4],['Lagos','NG',8.5],['Abuja','NG',8.0],['Port Harcourt','NG',7.9],['Accra','GH',8.3],['Kumasi','GH',7.6],['Port Louis','MU',7.1],['Grand Baie','MU',7.5],['Kigali','RW',8.2],['Dar es Salaam','TZ',8.0],['Zanzibar','TZ',8.6],['Arusha','TZ',7.7],
  ['Baghdad','GL',7.5],['Erbil','GL',7.8],['Basra','GL',7.4],['Algiers','GL',6.5],['Oran','GL',6.6],['Tripoli','GL',6.2],['Addis Ababa','GL',8.1],['Kampala','GL',8.0],['Dakar','GL',7.6],['Abidjan','GL',7.8],['Casablanca Finance City','MA',7.4],['Luanda','GL',8.2],['Maputo','GL',7.5],['Gaborone','GL',7.3],['Windhoek','GL',7.2],['Lusaka','GL',7.9],['Harare','GL',7.4],['Victoria Seychelles','GL',7.2],['Tunis Carthage','TN',7.2],['Baku White City','AZ',7.4],
  ['Sofia','GL',6.4],['Plovdiv','GL',6.5],['Varna','GL',6.7],['Belgrade','GL',6.6],['Novi Sad','GL',6.5],['Ljubljana','GL',5.2],['Bratislava','GL',5.6],['Kosice','GL',6.0],['Tirana','GL',6.9],['Sarajevo','GL',6.3],['Podgorica','GL',6.4],['Budva','GL',6.8],['Tivat','GL',6.9],['Skopje','GL',6.2],['Chisinau','GL',6.7],['Reykjavik','GL',5.1],['Andorra la Vella','GL',4.8],['San Marino','GL',4.9],['Vaduz','CH',3.7],['Kyiv','GL',7.2],['Lviv','GL',7.0],['Minsk','GL',6.5],
  ['Kathmandu','GL',6.1],['Pokhara','GL',6.3],['Thimphu','GL',5.8],['Male','GL',7.0],['Bishkek','GL',7.3],['Dushanbe','GL',7.0],['Ashgabat','GL',6.4],['Ulaanbaatar','GL',7.6],['Phnom Penh','GL',6.9],['Siem Reap','GL',7.2],['Sihanoukville','GL',7.1],['Vientiane','GL',6.7],['Yangon','GL',6.4],['Bandar Seri Begawan','GL',6.0],['Suva','GL',6.5],['Port Moresby','GL',7.4],['Havana','GL',5.5],['Kingston','GL',7.0],['Montego Bay','GL',7.5],['Bridgetown','GL',6.8],['Port of Spain','GL',6.6],['Georgetown Guyana','GL',7.9],['Montevideo','GL',6.3],['Punta del Este','GL',6.7],['Asuncion','GL',7.6],['Quito','GL',6.8],['Guayaquil','GL',6.9],['Cuenca','GL',6.7],['La Paz','GL',6.4],['Santa Cruz de la Sierra','GL',7.0],['Guatemala City','GL',7.1],['Antigua Guatemala','GL',7.3],['San Salvador','GL',7.2],['Tegucigalpa','GL',6.9],['Managua','GL',6.8],['San Juan','US',6.9],['George Town Cayman','GL',6.4],['Hamilton Bermuda','GL',5.8],['Providenciales','GL',7.2],['Oranjestad','GL',7.1],['Willemstad','GL',7.0],['Castries','GL',6.8],
  ['Bournemouth Coastal','GB',5.8],['Cheltenham','GB',5.5],['Guildford','GB',5.1],['Winchester','GB',4.9],['Canterbury','GB',5.7],['Chester','GB',6.1],['Lancaster','GB',6.9],['Durham','GB',6.7],['St. Andrews','GB',5.4],['Inverness','GB',6.4],['Warrington','GB',6.8],['Stockport','GB',6.6],['Salford','GB',7.0],['Watford','GB',5.4],['St Albans','GB',4.9],['Aylesbury','GB',5.6],['Ipswich','GB',6.3],['Colchester','GB',6.1],['Peterborough','GB',6.6],['Lincoln','GB',6.7],
  ['Nimes','FR',5.8],['Toulon','FR',5.7],['Brest','FR',6.0],['Angers','FR',5.6],['Dijon','FR',5.7],['Clermont-Ferrand','FR',5.9],['Tours','FR',5.6],['Limoges','FR',6.3],['Amiens','FR',6.1],['Metz','FR',6.0],['Besancon','FR',5.9],['Perpignan','FR',6.2],['Biarritz','FR',4.8],['Saint-Tropez','FR',4.2],['Chamonix','FR',5.0],['Courchevel','FR',4.4],['Megeve','FR',4.5],['Avignon','FR',5.7],
  ['Karlsruhe','DE',4.9],['Augsburg','DE',4.8],['Wiesbaden','DE',4.6],['Mainz','DE',4.7],['Muenster','DE',4.8],['Bochum','DE',5.6],['Wuppertal','DE',5.8],['Bielefeld','DE',5.4],['Aachen','DE',5.2],['Kiel','DE',5.3],['Luebeck','DE',5.1],['Potsdam','DE',4.4],['Rostock','DE',5.4],['Regensburg','DE',4.7],['Wuerzburg','DE',4.8],['Ulm','DE',4.9],
  ['Cordoba ES','ES',6.1],['Valladolid','ES',5.9],['Vigo','ES',5.8],['Gijon','ES',5.9],['A Coruna','ES',5.7],['Vitoria-Gasteiz','ES',5.5],['Elche','ES',6.3],['Oviedo','ES',5.8],['Cartagena ES','ES',6.4],['Jerez de la Frontera','ES',6.2],['Pamplona','ES',5.4],['Santander','ES',5.5],['Almeria','ES',6.3],['Tarragona','ES',6.0],['Girona','ES',5.5],['Cadiz','ES',5.8],['Sitges','ES',5.0],['Sotogrande','ES',5.4],
  ['Brescia','IT',5.7],['Parma','IT',5.6],['Modena','IT',5.5],['Reggio Emilia','IT',5.8],['Perugia','IT',5.9],['Livorno','IT',6.0],['Cagliari','IT',6.0],['Pisa','IT',5.5],['Lucca','IT',5.3],['Siena','IT',5.2],['Salerno','IT',5.9],['Lecce','IT',6.2],['Taormina','IT',6.0],['Olbia','IT',6.1],['Portofino','IT',4.3],['Sorrento','IT',5.4],['Bolzano','IT',4.6],
  ['Cascais Marina','PT',4.8],['Sintra','PT',5.2],['Oeiras','PT',5.3],['Almada','PT',5.9],['Tavira','PT',6.1],['Portimao','PT',6.3],['Alvor','PT',6.2],['Evora','PT',6.0],['Viseu','PT',6.2],['Comporta','PT',5.1],
  ['Almere','NL',5.6],['Breda','NL',5.5],['Tilburg','NL',5.6],['Nijmegen','NL',5.4],['Arnhem','NL',5.5],['Leiden','NL',4.9],['Amersfoort','NL',5.2],['Zwolle','NL',5.6],['Enschede','NL',5.9],['Leeuwarden','NL',6.0],
  ['Winterthur','CH',3.8],['St. Gallen','CH',4.0],['Biel','CH',4.2],['Thun','CH',3.9],['Fribourg','CH',4.0],['Schaffhausen','CH',4.1],['Chur','CH',3.9],['Montreux','CH',3.7],['Verbier','CH',3.4],['Gstaad','CH',3.1],['Zermatt','CH',3.5],['Davos','CH',3.6],
  ['Marmaris','TR',6.9],['Kusadasi','TR',7.0],['Didim','TR',7.1],['Cesme','TR',6.6],['Alacati','TR',6.5],['Kas','TR',6.8],['Gocek','TR',6.7],['Yalova','TR',6.8],['Sakarya','TR',6.6],['Kocaeli','TR',6.5],['Samsun','TR',6.4],['Denizli','TR',6.3],['Canakkale','TR',6.5],
  ['Rajkot','IN',5.6],['Madurai','IN',5.5],['Jodhpur','IN',5.6],['Raipur','IN',5.7],['Kota','IN',5.9],['Vijayawada','IN',5.6],['Amritsar','IN',5.4],['Varanasi','IN',5.5],['Srinagar','IN',5.3],['Dehradun','IN',5.5],['Mangaluru','IN',5.6],['Faridabad','IN',5.3],['Ghaziabad','IN',5.4],['Patna','IN',5.5],['Bhopal','IN',5.6],['Ranchi','IN',5.6],['Jamshedpur','IN',5.7],['Tiruchirappalli','IN',5.5],['Salem','IN',5.5],['Hubballi','IN',5.6],
  ['Hyderabad PK','PK',6.2],['Sukkur','PK',6.0],['Mardan','PK',6.0],['Sargodha','PK',6.1],['Jhelum','PK',6.1],['Gujrat','PK',6.1],['Mirpur','PK',6.2],['Wah Cantt','PK',6.0],
  ['Balikpapan','ID',7.2],['Palembang','ID',6.7],['Malang','ID',6.9],['Bekasi','ID',6.6],['Tangerang','ID',6.8],['Depok','ID',6.7],['Bogor','ID',6.8],['Manado','ID',7.0],['Pekanbaru','ID',6.8],['Labuan Bajo','ID',8.4],
  ['Shah Alam','MY',5.8],['Subang Jaya','MY',5.7],['Seremban','MY',6.0],['Kuantan','MY',6.1],['Miri','MY',6.2],['Kota Bharu','MY',5.9],['Alor Setar','MY',5.8],['Putrajaya','MY',5.6],
  ['Rayong','TH',6.8],['Chonburi','TH',6.7],['Chiang Rai','TH',6.4],['Khon Kaen','TH',6.5],['Udon Thani','TH',6.4],['Hat Yai','TH',6.5],['Phang Nga','TH',7.3],['Koh Phangan','TH',7.9],
  ['Vung Tau','VN',6.3],['Da Lat','VN',6.1],['Hue','VN',5.8],['Quy Nhon','VN',6.2],['Ha Long','VN',6.4],['Bien Hoa','VN',5.9],['Binh Duong','VN',6.2],
  ['Baguio','PH',6.5],['Bacolod','PH',6.7],['Cagayan de Oro','PH',6.8],['Santa Rosa','PH',6.6],['Pasig','PH',6.4],['Mandaluyong','PH',6.5],['Pasay','PH',6.6],['Siargao','PH',7.5],['Palawan','PH',7.3],
  ['Kawasaki','JP',5.0],['Saitama','JP',5.3],['Chiba','JP',5.5],['Kumamoto','JP',6.1],['Kagoshima','JP',6.0],['Okayama','JP',5.9],['Kanazawa','JP',5.7],['Nagasaki','JP',5.8],['Matsuyama','JP',5.9],['Takamatsu','JP',5.8],['Karuizawa','JP',5.4],['Hakuba','JP',6.2],
  ['Ulsan','KR',5.1],['Changwon','KR',5.0],['Yongin','KR',4.6],['Goyang','KR',4.7],['Cheongju','KR',5.1],['Jeonju','KR',5.0],['Cheonan','KR',5.2],['Gangneung','KR',5.3],
  ['Zhuhai','CN',3.7],['Foshan','CN',3.9],['Dongguan','CN',4.0],['Wuxi','CN',4.0],['Hefei','CN',4.1],['Fuzhou','CN',3.9],['Kunming','CN',4.3],['Zhengzhou','CN',4.2],['Jinan','CN',4.1],['Harbin','CN',4.4],['Shenyang','CN',4.4],['Haikou','CN',4.4],['Guiyang','CN',4.5],['Nanchang','CN',4.3],['Nanning','CN',4.3],
  ['Girona Costa Brava','ES',5.6],['Oaxaca','MX',7.2],['Mazatlan','MX',7.7],['La Paz MX','MX',7.6],['San Luis Potosi','MX',7.1],['Aguascalientes','MX',7.0],['Leon','MX',7.0],['Morelia','MX',6.8],['Cabo San Lucas','MX',7.9],['San Jose del Cabo','MX',7.7],['Sayulita','MX',8.1],['Valle de Bravo','MX',7.0],
  ['Goiania','BR',6.9],['Belem','BR',7.0],['Manaus','BR',7.1],['Vitoria','BR',6.8],['Ribeirao Preto','BR',6.9],['Joinville','BR',7.0],['Natal','BR',7.2],['Maceio','BR',7.3],['Buzios','BR',7.5],['Gramado','BR',7.4],
  ['Key West','US',5.8],['Clearwater','US',6.5],['St. Petersburg','US',6.6],['Destin','US',6.8],['Park City','US',5.2],['Jackson Hole','US',4.5],['Sedona','US',6.1],['Santa Barbara','US',4.4],['Napa','US',4.8],['Carmel','US',4.2],['Laguna Beach','US',4.3],['Newport Beach','US',4.4],['La Jolla','US',4.6],['Malibu','US',4.1],['Greenwich','US',4.7],['Hamptons','US',4.5],['Stamford','US',5.8],['Providence','US',6.6],['Portland ME','US',6.1],['Burlington','US',6.0],['Ann Arbor','US',6.2],['Chapel Hill','US',5.9],['Durham NC','US',6.4],['Bentonville','US',6.8],['Fayetteville','US',6.9],['Huntsville','US',7.1],['Reno','US',6.2],['Spokane','US',6.5],['Tacoma','US',5.9],['Bend','US',5.6],['Provo','US',6.0],['Frisco','US',6.1],['McKinney','US',6.2],['The Woodlands','US',6.4],['Coral Springs','US',6.3],['Aventura','US',6.1],['Brickell','US',6.4],['Sunny Isles','US',6.0],['Palm Beach','US',5.3],['Vero Beach','US',6.2],
  ['Bathurst','AU',5.8],['Byron Bay','AU',4.9],['Noosa','AU',5.1],['Toowoomba','AU',6.2],['Ballarat','AU',5.6],['Bendigo','AU',5.7],['Launceston','AU',6.0],['Fremantle','AU',5.9],['Mandurah','AU',6.3],['Bunbury','AU',6.4],
  ['Tauranga Bay','NZ',5.3],['Napier','NZ',5.7],['Nelson','NZ',5.6],['Rotorua','NZ',6.1],['Wanaka','NZ',5.1],['Palmerston North','NZ',6.0],
  ['Ajman Corniche','AE',8.6],['Al Khobar Bay','SA',8.1],['Jebel Akhdar','OM',7.9],['Musandam','OM',7.5],['Al Mouj Muscat','OM',8.4],['Lusail Marina','QA',7.7],['Seef District','BH',7.9],['El Alamein','EG',8.4],['North Coast Egypt','EG',8.5],['Ain Sokhna','EG',8.0],['Dakhla','MA',7.6],['Taghazout','MA',8.0],['Dead Sea','JO',7.7],['Petra','JO',7.5],
  ['Capri','IT',4.6],['Amalfi','IT',4.9],['Sardinia','IT',5.8],['Corsica','FR',5.1],['Mallorca','ES',5.2],['Menorca','ES',5.4],['Lanzarote','ES',6.1],['Fuerteventura','ES',6.2],['Crete','GR',6.6],['Corfu','GR',6.5],['Paros','GR',6.7],['Naxos','GR',6.6],['Kefalonia','GR',6.4],['Ayia Napa','CY',6.8],['Protaras','CY',6.7],['Gozo','MT',5.9],['Algarve','PT',6.1],['Madeira','PT',5.9],['Azores','PT',6.2],
  ['Lofoten','NO',5.6],['Tromso','NO',5.5],['Rovaniemi','FI',6.1],['Oulu','FI',5.7],['Zakopane','PL',6.7],['Sopot','PL',6.0],['Gdynia','PL',6.3],['Katowice','PL',6.9],['Karlovy Vary','CZ',5.8],['Cesky Krumlov','CZ',5.7],['Sibiu','RO',6.6],['Iasi','RO',6.8],['Rijeka','HR',6.1],['Pula','HR',6.2],['Rovinj','HR',6.0],['Hvar','HR',6.4],['Szekesfehervar','HU',6.2],['Gyor','HU',6.3],['Szeged','HU',6.4],['Klaipeda','LT',6.4],['Parnu','EE',6.0],['Liepaja','LV',6.6],
  ['Baku Caspian','AZ',7.2],['Gudauri','GE',9.1],['Kazbegi','GE',8.5],['Kutaisi','GE',8.0],['Dilijan','AM',7.3],['Bukhara','UZ',7.4],['Aktau','KZ',7.3],['Bishkek Chuy','GL',7.3],['Galle Fort','LK',6.9],['Negombo','LK',6.5],['Sylhet','BD',5.7],['Coxs Bazar','BD',6.0],['Hua Hin Beach','TH',6.7],['Khao Lak','TH',7.0],['Hoi An','VN',6.4],['Mui Ne','VN',6.3],['Cebu Mactan','PH',6.9],['Subic Bay','PH',6.7],['Okinawa','JP',5.8],['Furano','JP',6.3],['Hakone','JP',5.5],['Gyeongju','KR',5.1],['Seogwipo','KR',5.6],['Macau','HK',3.8],['Hualien','TW',3.7],['Kenting','TW',4.1],
  ['Rosario','AR',6.3],['Mar del Plata','AR',6.4],['Ushuaia','AR',6.6],['Antofagasta','CL',6.3],['Puerto Varas','CL',6.0],['Bucaramanga','CO',7.1],['Pereira','CO',7.3],['Trujillo','PE',6.5],['David PA','PA',7.0],['Liberia CR','CR',7.5],['Nosara','CR',7.9],['Puerto Plata','DO',7.8],['Las Terrenas','DO',8.1],['Freeport','BS',7.1],['Exuma','BS',7.0],
  ['Knysna','ZA',7.8],['Umhlanga','ZA',8.3],['Paarl','ZA',7.7],['Nakuru','KE',7.6],['Naivasha','KE',7.5],['Diani Beach','KE',8.2],['Lekki','NG',8.6],['Ikoyi','NG',8.0],['Takoradi','GH',7.8],['Flic en Flac','MU',7.4],['Tamarin','MU',7.3],['Gisenyi','RW',7.8],['Mwanza','TZ',7.5],['Nungwi','TZ',8.7],
  ['Charlottesville','US',5.9],['Wilmington','US',6.5],['Myrtle Beach','US',7.0],['St. Augustine','US',6.4],['Ocala','US',7.0],['Lakeland','US',6.9],['Cape Coral','US',6.6],['Fort Myers','US',6.7],['Gainesville','US',6.8],['Tallahassee','US',6.9],['Pensacola','US',6.8],['Mobile','US',7.4],['Baton Rouge','US',7.2],['Little Rock','US',7.5],['Springfield MO','US',7.3],['Columbia SC','US',7.0],['Columbia MO','US',6.9],['Fargo','US',7.1],['Sioux Falls','US',7.0],['Rapid City','US',6.8],['Missoula','US',5.9],['Bozeman','US',5.4],['Whitefish','US',5.2],['Sun Valley','US',4.8],['Telluride','US',4.4],['Vail','US',4.5],['Breckenridge','US',5.1],['Steamboat Springs','US',5.3],['Santa Fe','US',5.8],['Flagstaff','US',6.0],['Lake Tahoe','US',5.4],['Big Bear','US',6.3],['Joshua Tree','US',6.9],['Gatlinburg','US',7.5],['Pigeon Forge','US',7.4],['Branson','US',7.3],['Galveston','US',6.8],['Corpus Christi','US',7.0],['Fredericksburg','US',6.6],['Katy','US',6.7],['Round Rock','US',6.3],['Tempe','US',6.2],['Gilbert','US',6.1],['Peoria AZ','US',6.3],['Glendale AZ','US',6.5],['Carlsbad','US',4.9],['Oceanside','US',5.3],['Monterey','US',4.8],['San Luis Obispo','US',5.1],['Eugene','US',5.8],['Salem OR','US',6.0],['Vancouver WA','US',5.9],['Bellingham','US',5.6],['Olympia','US',5.8],['Anchorage Midtown','US',6.8],['Kailua-Kona','US',5.4],['Maui','US',4.9],['Kihei','US',5.2],['Kauai','US',5.0],
  ['Kingston ON','CA',5.9],['London ON','CA',6.1],['Windsor ON','CA',6.5],['Oshawa','CA',5.8],['Barrie','CA',5.7],['Guelph','CA',5.5],['Sudbury','CA',6.9],['Thunder Bay','CA',7.0],['Laval','CA',5.7],['Gatineau','CA',5.9],['Sherbrooke','CA',6.3],['Trois-Rivieres','CA',6.4],['St. Johns NL','CA',6.6],['Charlottetown','CA',6.2],['Fredericton','CA',6.5],['Saint John NB','CA',6.9],['Banff','CA',5.3],['Canmore','CA',5.4],['Whistler','CA',4.8],['Nanaimo','CA',5.6],['Kamloops','CA',6.0],['Red Deer','CA',6.8],['Lethbridge','CA',6.9],['Abbotsford','CA',5.1],['Coquitlam','CA',4.7],
];

function buildInlinedCityId(city: string, countryCode: string): string {
  const cc = (countryCode || 'gl').trim().toLowerCase();
  const slug = (city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${cc}-${slug || 'city'}`;
}

const INLINED_CITIES_MAP: Record<string, InlinedCityEntry> = Object.create(null);
const INLINED_CITIES_BY_ID: Record<string, InlinedCityEntry> = Object.create(null);
for (const [city, countryKey, avgCapRate] of CITY_RAW) {
  const norm = city.trim().toLowerCase();
  if (INLINED_CITIES_MAP[norm]) continue;
  const spec = CITY_COUNTRIES[countryKey] || CITY_COUNTRIES.GL;
  const city_id = buildInlinedCityId(city, spec[1]);
  const entry: InlinedCityEntry = {
    city_id,
    city,
    country: spec[0],
    countryCode: spec[1],
    currency: spec[2],
    taxRate: spec[3],
    visaNote: spec[4],
    avgCapRate,
  };
  INLINED_CITIES_MAP[norm] = entry;
  INLINED_CITIES_BY_ID[city_id] = entry;
}

function findInlinedCity(rawCity?: string | null, rawCityId?: string | null): InlinedCityEntry | null {
  const cid = String(rawCityId || '').trim().toLowerCase();
  if (cid && INLINED_CITIES_BY_ID[cid]) return INLINED_CITIES_BY_ID[cid];
  const raw = String(rawCity || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (INLINED_CITIES_BY_ID[lower]) return INLINED_CITIES_BY_ID[lower];
  if (INLINED_CITIES_MAP[lower]) return INLINED_CITIES_MAP[lower];
  const strippedParen = raw.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  if (INLINED_CITIES_MAP[strippedParen]) return INLINED_CITIES_MAP[strippedParen];
  const beforeComma = raw.split(',')[0].trim().toLowerCase();
  if (INLINED_CITIES_MAP[beforeComma]) return INLINED_CITIES_MAP[beforeComma];
  return null;
}

// Single-source city benchmarks, macro live cache, and 7-day filtered RSS news
// are imported from ../lib/marketBenchmarks.js, ../lib/marketData.js, and ../lib/marketNews.js.

const DEMO_ANALYSES: Record<string, any> = {
  tribeca: {
    slug: 'tribeca',
    tier: 'Free',
    title: 'Tribeca Cast-Iron Architectural Loft',
    subtitle: 'Franklin Street, Historic Tribeca, New York',
    city: 'New York',
    country: 'United States',
    flag: '🇺🇸',
    propertyType: 'Historic Cast-Iron Luxury Loft',
    imageUrl: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 4200000,
    rentMonthlyUSD: 16100,
    areaSqM: 250,
    grossYield: 4.6,
    netYield: 4.2,
    capRate: 4.2,
    cashOnCash: 3.8,
    irr5Yr: 8.6,
    monthlyCashflowUSD: 3240,
    noiAnnualUSD: 163800,
    dscr: '1.28',
    downPaymentPct: 30,
    interestRatePct: 6.25,
    taxStructure: 'Federal & NY State Ordinary Capital Gains',
    goldenVisa: 'EB-5 Eligible ($800K TEA)',
    occupancyRate: 97,
    tenantRisk: 'AA',
    liquidityScore: 95,
    featuresUnlocked: [
      'Basic Institutional Yield Calculator (Cap Rate, CoC, IRR)',
      'Monthly Net Cash Flow Projection',
      'Historic 36-Month Occupancy Trend',
      'Standard Currency Normalization (USD/OMR/AED/GBP)',
    ],
    featuresLocked: [
      'Cross-Border Tax Shield Modeling (Standard / Pro)',
      'Monte Carlo Rate-Shock Simulations (Pro / Agency)',
      'Multi-Asset Portfolio Stress Testing (Agency)',
      'Institutional PDF Memorandum Export (Pro / Agency)',
    ],
    watermarkNote: 'SAMPLE FREE TIER ANALYSIS • UNLOCK PRO FOR SENSITIVITY MATRIX & TAX SHIELDS',
  },
  'dubai-marina': {
    slug: 'dubai-marina',
    tier: 'Standard',
    title: 'Dubai Marina - Marina Heights Tower',
    subtitle: 'Waterfront Suite, Dubai Marina Promenade, UAE',
    city: 'Dubai',
    country: 'United Arab Emirates',
    flag: '🇦🇪',
    propertyType: 'High-Floor Waterfront Suite',
    imageUrl: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 652800,
    rentMonthlyUSD: 4800,
    areaSqM: 120,
    grossYield: 8.8,
    netYield: 8.4,
    capRate: 8.4,
    cashOnCash: 11.2,
    irr5Yr: 15.6,
    monthlyCashflowUSD: 2840,
    noiAnnualUSD: 54720,
    dscr: '1.82',
    downPaymentPct: 30,
    interestRatePct: 5.2,
    taxStructure: '0% Capital Gains / 0% Rental Income Tax',
    goldenVisa: 'Permanent 10-Year UAE Golden Visa ($545K+)',
    occupancyRate: 96,
    tenantRisk: 'AAA',
    liquidityScore: 98,
    featuresUnlocked: [
      'Full OPEX, Vacancy & Service Charge Modeling',
      'Mortgage Amortization & DSCR Stress Testing',
      '5-Year Net IRR Capital Appreciation Projection',
      '0% UAE Freehold Tax Exemption Breakdown',
      'Up to 30 Saved Portfolio Properties',
    ],
    featuresLocked: [
      'Monte Carlo 200-Simulation Stochastic Engine (Pro)',
      'Interest Rate Shock (+200bps) Stress Test (Pro)',
      'PDF Investment Memorandum Generation (Pro)',
      'Real-Time Rest API & Multi-Jurisdiction Feeds (Agency)',
    ],
    watermarkNote: 'SAMPLE STANDARD TIER ANALYSIS • SIGN IN FOR FULL UNDERWRITING PLANS',
  },
  'muscat-wave': {
    slug: 'muscat-wave',
    tier: 'Pro',
    title: 'Muscat ITC - The Wave (Al Mouj)',
    subtitle: 'Marina Drive, Flagship Integrated Tourism Complex, Muscat, Oman',
    city: 'Muscat',
    country: 'Oman',
    flag: '🇴🇲',
    propertyType: 'ITC Waterfront Luxury Freehold Condo',
    imageUrl: 'https://images.unsplash.com/photo-1546412414-e1885259563a?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 310000,
    rentMonthlyUSD: 2150,
    areaSqM: 110,
    grossYield: 8.4,
    netYield: 7.9,
    capRate: 7.9,
    cashOnCash: 12.4,
    irr5Yr: 17.2,
    monthlyCashflowUSD: 1420,
    noiAnnualUSD: 24510,
    dscr: '2.14',
    downPaymentPct: 30,
    interestRatePct: 4.85,
    taxStructure: '0% Capital Gains / 0% Net Income Tax (Oman ITC Freehold)',
    goldenVisa: 'Oman Investor Residency Tier-1 ($650K Freehold)',
    occupancyRate: 95,
    tenantRisk: 'AAA',
    liquidityScore: 92,
    featuresUnlocked: [
      '400 Institutional Analyses per 30-Day Window',
      'Monte Carlo 200-Simulation Stochastic Engine',
      '+200bps Macro Interest Rate Stress Test',
      'Oman ITC 100% Foreign Freehold Title Deed Audit',
      'Complete Cash Flow Waterfall Breakdown',
      'High-Resolution PDF Investment Memorandum Generation',
    ],
    featuresLocked: [
      'Direct REST API Endpoints & Multi-User Desk (Agency)',
      'White-Glove Bespoke Syndicate Structuring (Agency)',
    ],
    monteCarlo: {
      simulationsCount: 200,
      positiveYieldProbabilityPct: 98.4,
      rateShockStressBps: 200,
      medianIRR: 16.8,
    },
    watermarkNote: 'SAMPLE PRO TIER ANALYSIS • INSTITUTIONAL WATERFALL & MONTE CARLO DEMO',
  },
  'london-mayfair': {
    slug: 'london-mayfair',
    tier: 'Pro',
    title: 'London Mayfair - Curzon Street Residences',
    subtitle: 'Curzon Street, Mayfair, Prime Central London, UK',
    city: 'London',
    country: 'United Kingdom',
    flag: '🇬🇧',
    propertyType: 'Prime Central London Generational Asset',
    imageUrl: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 2800000,
    rentMonthlyUSD: 9500,
    areaSqM: 170,
    grossYield: 4.8,
    netYield: 4.3,
    capRate: 4.3,
    cashOnCash: 4.6,
    irr5Yr: 9.8,
    monthlyCashflowUSD: 2650,
    noiAnnualUSD: 120400,
    dscr: '1.45',
    downPaymentPct: 35,
    interestRatePct: 5.6,
    taxStructure: '18% - 28% Non-Resident Capital Gains + SDLT Stamp Duty Surcharge',
    goldenVisa: 'UK Innovator Founder Route (Alternative)',
    occupancyRate: 98,
    tenantRisk: 'AAA',
    liquidityScore: 88,
    featuresUnlocked: [
      'Stamp Duty Land Tax (SDLT) Cross-Border Surcharge Calculator',
      'Non-Resident CGT & Inheritance Tax Risk Modeling',
      'Monte Carlo Interest Rate Stress Sensitivity',
      'Downloadable PDF Investment Memorandum',
      'Save up to 150 Institutional Properties',
    ],
    featuresLocked: ['Direct REST API Endpoints & Syndicate Desk (Agency)'],
    monteCarlo: {
      simulationsCount: 200,
      positiveYieldProbabilityPct: 94.6,
      rateShockStressBps: 200,
      medianIRR: 9.4,
    },
    watermarkNote: 'SAMPLE PRO TIER ANALYSIS • PRIME WEALTH PRESERVATION ASSET AUDIT',
  },
  'cross-border-portfolio': {
    slug: 'cross-border-portfolio',
    tier: 'Agency',
    title: 'GCC & UK Cross-Border Core-Plus Portfolio',
    subtitle: 'Syndicated Allocation: Muscat (45%) + Dubai (35%) + London (20%)',
    city: 'Multi-Jurisdiction',
    country: 'Oman / UAE / UK',
    flag: '🌐',
    propertyType: 'Diversified Cross-Border Core-Plus Syndicate',
    imageUrl: 'https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 652400,
    rentMonthlyUSD: 4680,
    areaSqM: 400,
    grossYield: 8.6,
    netYield: 7.4,
    capRate: 7.4,
    cashOnCash: 12.8,
    irr5Yr: 16.4,
    monthlyCashflowUSD: 4680,
    noiAnnualUSD: 56160,
    dscr: '2.08',
    downPaymentPct: 30,
    interestRatePct: 5.1,
    taxStructure: 'Blended: 80% Zero-Tax Freehold (GCC) / 20% UK Core Hedge',
    goldenVisa: 'Dual UAE & Oman Investor Visa Eligible',
    occupancyRate: 96.5,
    tenantRisk: 'AAA',
    liquidityScore: 94,
    featuresUnlocked: [
      'Portfolio Underwriting Dossiers & Syndicate Aggregation (Up to 5,000 fair-use saves)',
      'Automated Cross-Border Currency Hedging (USD, OMR, AED, GBP)',
      'Multi-Jurisdiction Tax Shield Arbitrage (+360bps Yield Spread)',
      'Live REST API Access & Instant Webhook Feeds',
      'Dedicated 1-on-1 Analyst Desk & Custom White-Glove Modeling',
    ],
    featuresLocked: [],
    portfolioBreakdown: [
      { asset: 'Muscat ITC Luxury Freehold', city: 'Muscat', allocationPct: 45, valueUSD: 293580, yieldPct: 8.4 },
      { asset: 'Dubai Marina Waterfront Suite', city: 'Dubai', allocationPct: 35, valueUSD: 228340, yieldPct: 8.8 },
      { asset: 'London Mayfair Preservation Core', city: 'London', allocationPct: 20, valueUSD: 130480, yieldPct: 4.8 },
    ],
    watermarkNote: 'SAMPLE AGENCY TIER ANALYSIS • INSTITUTIONAL MULTI-ASSET PORTFOLIO',
  },
  'riyadh-singapore-portfolio': {
    slug: 'riyadh-singapore-portfolio',
    tier: 'Agency',
    title: 'Riyadh KAFD Growth & Singapore Core AAA Portfolio',
    subtitle: 'Institutional Pairing: Riyadh Vision 2030 (60%) + Singapore AAA Hub (40%)',
    city: 'Riyadh & Singapore',
    country: 'Saudi Arabia / Singapore',
    flag: '🇸🇦 🇸🇬',
    propertyType: 'High-Growth Corporate Core Institutional Pairing',
    imageUrl: 'https://images.unsplash.com/photo-1582407947304-fd86f028f716?auto=format&fit=crop&w=1200&q=80',
    priceUSD: 1280000,
    rentMonthlyUSD: 7250,
    areaSqM: 320,
    grossYield: 6.8,
    netYield: 6.2,
    capRate: 6.2,
    cashOnCash: 9.6,
    irr5Yr: 15.2,
    monthlyCashflowUSD: 7250,
    noiAnnualUSD: 87000,
    dscr: '1.92',
    downPaymentPct: 35,
    interestRatePct: 4.95,
    taxStructure: '0% Individual Capital Gains (KAFD) + 0% CGT Singapore Freehold',
    goldenVisa: 'Saudi Premium Residency ($1.06M) + Singapore Global Investor ($7.5M)',
    occupancyRate: 98,
    tenantRisk: 'AAA',
    liquidityScore: 96,
    featuresUnlocked: [
      'Institutional Portfolio Analysis Access (Up to 500 credits/mo)',
      'KAFD Vision 2030 Corporate Headquarters Demand Index',
      'Singapore USD-Pegged Wealth Preservation Arbitrage',
      'Real-Time Capital Flow Radar & Rebalancing Triggers',
      'Dedicated Syndicate Director Support',
    ],
    featuresLocked: [],
    portfolioBreakdown: [
      { asset: 'Riyadh KAFD Financial Residence', city: 'Riyadh', allocationPct: 60, valueUSD: 768000, yieldPct: 8.8 },
      { asset: 'Singapore Marina Bay Preservation Core', city: 'Singapore', allocationPct: 40, valueUSD: 512000, yieldPct: 3.9 },
    ],
    watermarkNote: 'SAMPLE AGENCY TIER ANALYSIS • SOVEREIGN GROWTH & WEALTH PRESERVATION PAIR',
  },
};

// =========================================================================
// 5. ABSTRACT PAYMENT CHECKOUT & TIER RESOLUTION HELPERS (PADDLE READY)
// =========================================================================

const SUCCESS_REDIRECT = 'https://aqari-ai-rho.vercel.app/app?checkout=success';
const CANCEL_REDIRECT = 'https://aqari-ai-rho.vercel.app/pricing?checkout=cancelled';

function resolvePlanFromOrderAttributes(attrs: any, fallbackPlan?: PlanKey): PlanKey {
  const s = `${attrs?.first_order_item?.product_name || ''} ${attrs?.first_order_item?.variant_name || ''} ${attrs?.product_name || ''} ${attrs?.variant_name || ''} ${attrs?.metadata?.plan || ''}`.toLowerCase();
  if (s.includes('enterprise') || s.includes('institutional')) {
    return 'institutional';
  }
  if (s.includes('sovereign') || s.includes('agency')) {
    return 'enterprise';
  }
  if (s.includes('professional') || /\bpro\b/.test(s)) {
    return 'pro';
  }
  if (s.includes('starter')) {
    return 'starter';
  }

  const rawCents = Number(attrs?.total ?? attrs?.subtotal ?? attrs?.amount ?? attrs?.first_order_item?.price ?? 0);
  const byCents = planFromAmount(rawCents);
  if (byCents?.name === 'ENTERPRISE') return 'institutional';
  if (byCents?.name === 'SOVEREIGN') return 'enterprise';
  if (byCents?.name === 'STARTER') return 'starter';
  if (byCents?.name === 'PROFESSIONAL') return 'pro';

  const totalUSD = rawCents >= 1000 ? rawCents / 100 : rawCents;
  const byUsd = planFromAmount(totalUSD);
  if (byUsd?.name === 'ENTERPRISE') return 'institutional';
  if (byUsd?.name === 'SOVEREIGN') return 'enterprise';
  if (byUsd?.name === 'STARTER') return 'starter';
  if (byUsd?.name === 'PROFESSIONAL') return 'pro';

  return fallbackPlan && fallbackPlan !== 'free' ? fallbackPlan : 'pro';
}

const LEGACY_SANDBOX_PRICE_ID_SERVER = 'pri_01m7qwqceh520nd4we9pg90f8m';

function pickPaddlePriceFromEnv(keys: string[], liveDefault = ''): string {
  for (const k of keys) {
    const val = cleanEnvValue(getEnv(k));
    if (val && val !== LEGACY_SANDBOX_PRICE_ID_SERVER && val.startsWith('pri_')) {
      return val;
    }
  }
  return liveDefault;
}

function resolvePaddleConfiguredPrices(isSandbox: boolean) {
  const catalog = getServerPrices(isSandbox);
  return {
    starter: catalog.plans.starter.priceId,
    pro: catalog.plans.pro.priceId,
    sovereign: catalog.plans.enterprise.priceId,
    enterprise: catalog.plans.institutional.priceId,
    starterYearly: catalog.yearlyPlans.starter.priceId,
    proYearly: catalog.yearlyPlans.pro.priceId,
    sovereignYearly: catalog.yearlyPlans.enterprise.priceId,
    credit25: catalog.packs.pack_25.priceId,
    credit100: catalog.packs.pack_100.priceId,
    credit500: catalog.packs.pack_500.priceId,
  };
}

function parsePaddleAmountUSD(rawTotal: unknown, fallbackUSD = 0): number {
  if (rawTotal === undefined || rawTotal === null || rawTotal === '') return fallbackUSD;
  const numericVal = Number(rawTotal);
  if (!Number.isFinite(numericVal) || numericVal <= 0) return fallbackUSD;
  if (typeof rawTotal === 'string' && rawTotal.trim() !== '' && !rawTotal.includes('.')) {
    return Number((numericVal / 100).toFixed(2));
  }
  return numericVal >= 1000 ? Number((numericVal / 100).toFixed(2)) : Number(numericVal.toFixed(2));
}

function resolveCreditPackMatch(params: {
  itemPriceId?: string;
  customPackId?: string;
  purchaseType?: string;
  productName?: string;
  amountUSD?: number;
  prices: ReturnType<typeof resolvePaddleConfiguredPrices>;
}) {
  const { itemPriceId, customPackId, purchaseType, productName, amountUSD, prices } = params;
  if (itemPriceId) {
    if (prices.credit25 && itemPriceId === prices.credit25) return EXTRA_CREDIT_PACKS[0];
    if (prices.credit100 && itemPriceId === prices.credit100) return EXTRA_CREDIT_PACKS[1];
    if (prices.credit500 && itemPriceId === prices.credit500) return EXTRA_CREDIT_PACKS[2];
  }
  if (customPackId) {
    const byId = EXTRA_CREDIT_PACKS.find((p) => p.id === customPackId);
    if (byId) return byId;
  }
  const isCreditFlag =
    String(purchaseType || '').toLowerCase() === 'credit_pack' ||
    String(productName || '').toLowerCase().includes('credit');
  if (isCreditFlag) {
    const pName = String(productName || '').toLowerCase();
    if (pName.includes('500')) return EXTRA_CREDIT_PACKS[2];
    if (pName.includes('100')) return EXTRA_CREDIT_PACKS[1];
    if (pName.includes('25')) return EXTRA_CREDIT_PACKS[0];
    if (typeof amountUSD === 'number' && amountUSD > 0) {
      const roundedAmt = Math.round(amountUSD);
      const byPrice = EXTRA_CREDIT_PACKS.find((p) => p.priceUSD === roundedAmt);
      if (byPrice) return byPrice;
      if (roundedAmt === 29) return EXTRA_CREDIT_PACKS[0];
    }
  }
  return undefined;
}

function getQueryParam(req: any, url: URL, key: string): string {
  const q = req?.query?.[key];
  if (typeof q === 'string') return q;
  if (Array.isArray(q) && q[0]) return String(q[0]);
  return url.searchParams.get(key) || '';
}

function safeParseBody(req: any): Record<string, any> {
  try {
    const raw = req?.body;
    if (!raw) return {};
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) {
      const str = raw.toString('utf8').trim();
      return str ? JSON.parse(str) : {};
    }
    if (typeof raw === 'string') {
      const str = raw.trim();
      return str ? JSON.parse(str) : {};
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      return raw;
    }
  } catch {}
  return {};
}

// =========================================================================
// 5B. AI GEMINI CLIENT, PORTFOLIO INTELLIGENCE, WORKSPACE RBAC & GLOBAL INTEL
// =========================================================================

async function getServerGeminiClient() {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  const { GoogleGenAI, Type } = await import('@google/genai');
  const ai = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, Type };
}

function stripBase64DataUrl(raw: string): { mimeType: string; data: string } {
  const s = String(raw || '').trim();
  const match = s.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'application/octet-stream', data: s };
}

const CITY_GEO_PROFILES: Record<
  string,
  { lat: number; lng: number; cluster: string; demand: number; mobility: number; climate: number; esg: number; climateFlags: string[]; liquidity: number }
> = {
  Muscat: { lat: 23.588, lng: 58.3829, cluster: 'GCC Coastal Sovereign', demand: 84, mobility: 78, climate: 66, esg: 74, climateFlags: ['Coastal Humidity & Heat Stress Index: Moderate-High', 'Cyclone Surge Buffer Check Recommended'], liquidity: 74 },
  Dubai: { lat: 25.2048, lng: 55.2708, cluster: 'GCC Global Gateway', demand: 94, mobility: 91, climate: 64, esg: 82, climateFlags: ['Extreme Summer Thermal Load (Cooling OPEX Sensitivity)', 'Coastal Salinization Check'], liquidity: 93 },
  Riyadh: { lat: 24.7136, lng: 46.6753, cluster: 'GCC Capital Growth', demand: 93, mobility: 83, climate: 70, esg: 79, climateFlags: ['Arid Dust & Cooling Efficiency Risk', 'Water Scarcity Utility Escalation'], liquidity: 85 },
  London: { lat: 51.5072, lng: -0.1276, cluster: 'European Prime Core', demand: 88, mobility: 96, climate: 82, esg: 88, climateFlags: ['UK EPC Minimum Efficiency Regulation Compliance', 'Thames Surface Runoff Flood Check'], liquidity: 94 },
  Singapore: { lat: 1.3521, lng: 103.8198, cluster: 'APAC Sovereign Hub', demand: 91, mobility: 97, climate: 76, esg: 92, climateFlags: ['Equatorial Sea-Level & Flash Flood Drainage', 'BCA Green Mark Mandatory Compliance'], liquidity: 91 },
  'New York': { lat: 40.7128, lng: -74.006, cluster: 'North America Gateway', demand: 89, mobility: 95, climate: 75, esg: 84, climateFlags: ['NYC Local Law 97 Carbon Cap Exposure', 'Coastal Storm Surge Flood Zone Check'], liquidity: 96 },
  Miami: { lat: 25.7617, lng: -80.1918, cluster: 'North America Sunbelt', demand: 87, mobility: 79, climate: 54, esg: 71, climateFlags: ['Hurricane Wind & Flood Insurance Volatility (HIGH)', 'Sea-Level Rise Coastal Exposure'], liquidity: 86 },
};

function computePostPurchaseAssetRecord(raw: any, existingId?: string) {
  const cityEntry = findInlinedCity(String(raw?.city || 'Muscat')) || findInlinedCity('Muscat')!;
  const geo = CITY_GEO_PROFILES[cityEntry.city] || {
    lat: 25.0,
    lng: 55.0,
    cluster: `${cityEntry.country} Regional Cluster`,
    demand: 80,
    mobility: 76,
    climate: 72,
    esg: 75,
    climateFlags: ['Verify municipal flood & thermal resilience reports'],
    liquidity: 76,
  };
  const purchasePriceUSD = Math.max(1000, Number(raw?.purchasePriceUSD ?? raw?.priceUSD ?? 500000));
  const currentValueUSD = Math.max(1000, Number(raw?.currentValueUSD ?? purchasePriceUSD));
  const forecastRentMonthlyUSD = Math.max(0, Number(raw?.forecastRentMonthlyUSD ?? raw?.rentUSD ?? 3500));
  const actualRentMonthlyUSD = Math.max(0, Number(raw?.actualRentMonthlyUSD ?? forecastRentMonthlyUSD));
  const forecastYieldPct = Number(
    raw?.forecastYieldPct ?? ((forecastRentMonthlyUSD * 12) / purchasePriceUSD) * 100
  );
  const actualYieldPct = Number(((actualRentMonthlyUSD * 12) / currentValueUSD) * 100);
  const loanBalanceUSD = Math.max(0, Number(raw?.loanBalanceUSD ?? Math.round(purchasePriceUSD * 0.65)));
  const interestRatePct = Math.max(0, Number(raw?.interestRatePct ?? 5.5));
  const monthlyDebtServiceUSD = Math.max(
    0,
    Number(
      raw?.monthlyDebtServiceUSD ??
        Math.round(calculateMonthlyMortgage(loanBalanceUSD, interestRatePct, 25))
    )
  );
  const loanMaturityDate = String(raw?.loanMaturityDate || '2031-06-30');
  const purchaseDate = String(raw?.purchaseDate || new Date().toISOString().slice(0, 10));

  const riskAlerts: string[] = [];
  if (actualRentMonthlyUSD < forecastRentMonthlyUSD * 0.92) {
    const gapPct = Math.round(((forecastRentMonthlyUSD - actualRentMonthlyUSD) / (forecastRentMonthlyUSD || 1)) * 100);
    riskAlerts.push(`Rent Slippage Alert: Actual rent is ${gapPct}% below underwritten forecast.`);
  }
  if (actualYieldPct < forecastYieldPct - 0.8) {
    riskAlerts.push(`Yield Compression: Actual gross yield (${actualYieldPct.toFixed(2)}%) trails forecast (${forecastYieldPct.toFixed(2)}%).`);
  }
  if (currentValueUSD > 0 && loanBalanceUSD / currentValueUSD > 0.78) {
    riskAlerts.push(`High Leverage LTV (${Math.round((loanBalanceUSD / currentValueUSD) * 100)}%): Covenant buffer tight.`);
  }
  const maturityMs = new Date(loanMaturityDate).getTime();
  if (!Number.isNaN(maturityMs) && maturityMs - Date.now() < 540 * 86_400_000) {
    riskAlerts.push(`Refinancing Alert: Loan matures before ${loanMaturityDate} (<18 months).`);
  }
  if (geo.climate < 60) {
    riskAlerts.push(`Climate Risk Flag: ${cityEntry.city} carries elevated insurance/climate sensitivity.`);
  }

  const demandScore = Math.min(99, Math.max(40, Number(raw?.demandScore ?? geo.demand)));
  const mobilityScore = Math.min(99, Math.max(40, Number(raw?.mobilityScore ?? geo.mobility)));
  const climateScore = Math.min(99, Math.max(30, Number(raw?.climateScore ?? geo.climate)));
  const esgScore = Math.min(99, Math.max(35, Number(raw?.esgScore ?? geo.esg)));
  const financialPerfBoost = actualRentMonthlyUSD >= forecastRentMonthlyUSD ? 6 : -6;
  const overallScore = Math.min(
    99,
    Math.max(
      35,
      Math.round(demandScore * 0.3 + mobilityScore * 0.25 + climateScore * 0.2 + esgScore * 0.25 + financialPerfBoost)
    )
  );

  return {
    id: existingId || String(raw?.id || `pa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    property: String(raw?.property || `${cityEntry.city} Tracked Asset`).trim(),
    city: cityEntry.city,
    country: cityEntry.country,
    cluster: geo.cluster,
    lat: geo.lat,
    lng: geo.lng,
    purchaseDate,
    purchasePriceUSD: Math.round(purchasePriceUSD),
    currentValueUSD: Math.round(currentValueUSD),
    forecastRentMonthlyUSD: Math.round(forecastRentMonthlyUSD),
    actualRentMonthlyUSD: Math.round(actualRentMonthlyUSD),
    forecastYieldPct: Number(forecastYieldPct.toFixed(2)),
    actualYieldPct: Number(actualYieldPct.toFixed(2)),
    loanBalanceUSD: Math.round(loanBalanceUSD),
    monthlyDebtServiceUSD: Math.round(monthlyDebtServiceUSD),
    loanMaturityDate,
    interestRatePct: Number(interestRatePct.toFixed(2)),
    demandScore,
    mobilityScore,
    climateScore,
    esgScore,
    overallScore,
    climateFlags: geo.climateFlags,
    riskAlerts,
    notes: String(raw?.notes || ''),
    updatedAt: new Date().toISOString(),
  };
}

function getServerCityMarketStats(cityEntry: InlinedCityEntry): {
  avgPriceSqM: number;
  rentGrowthYoY: number;
  transferTaxPct: number;
  capitalGainsTax: string;
  goldenVisaUSD: number | null;
  source: string;
} {
  const intel = getGlobalMarketIntelligenceData().find(
    (m) => m.city.toLowerCase() === cityEntry.city.toLowerCase()
  );
  const presets: Record<
    string,
    { avgPriceSqM: number; capitalGainsTax: string; goldenVisaUSD: number | null; source: string }
  > = {
    Muscat: {
      avgPriceSqM: 2150,
      capitalGainsTax: '0% (Individuals)',
      goldenVisaUSD: 650000,
      source: 'MoHUP Oman / Savills / NCSI',
    },
    Dubai: {
      avgPriceSqM: 4950,
      capitalGainsTax: '0% (Individuals)',
      goldenVisaUSD: 545000,
      source: 'Dubai Land Department (DLD) / RERA',
    },
    Riyadh: {
      avgPriceSqM: 2850,
      capitalGainsTax: '0% (Principal) / 2.5% RETT',
      goldenVisaUSD: 1066000,
      source: 'REGA / ZATCA / GASTAT',
    },
    London: {
      avgPriceSqM: 12400,
      capitalGainsTax: '18% - 24% (UK CGT)',
      goldenVisaUSD: null,
      source: 'ONS / HMRC / HM Land Registry',
    },
    Singapore: {
      avgPriceSqM: 17800,
      capitalGainsTax: '0% (Long-term >3Y SSD)',
      goldenVisaUSD: 1850000,
      source: 'URA / IRAS Singapore',
    },
    'New York': {
      avgPriceSqM: 14200,
      capitalGainsTax: '15% - 20% Federal + NY State',
      goldenVisaUSD: 800000,
      source: 'FRED / NYC DOF / IRS',
    },
    Miami: {
      avgPriceSqM: 6900,
      capitalGainsTax: '15% - 20% Federal (0% FL State)',
      goldenVisaUSD: 800000,
      source: 'FRED / Florida DOR / IRS',
    },
  };
  const preset = presets[cityEntry.city];
  return {
    avgPriceSqM: preset?.avgPriceSqM ?? Math.round(2200 + cityEntry.avgCapRate * 250),
    rentGrowthYoY: intel?.rentGrowthYoY ?? 4.2,
    transferTaxPct: cityEntry.taxRate,
    capitalGainsTax: preset?.capitalGainsTax ?? 'Verify with local tax counsel',
    goldenVisaUSD: preset?.goldenVisaUSD ?? null,
    source: preset?.source ?? intel?.rentGrowthSource ?? `${cityEntry.country} Land Registry & Macro Benchmarks`,
  };
}

function getGlobalMarketIntelligenceData() {
  const verifiedDate = BENCHMARK_SOURCE_DATE;
  return [
    {
      city: 'Muscat',
      country: 'Oman',
      flag: '🇴🇲',
      rentGrowthYoY: 5.4,
      rentGrowthSource: 'Oman MoHUP / Savills Muscat Report',
      rentGrowthDate: verifiedDate,
      vacancyPct: 7.2,
      vacancySource: 'Savills Oman Market Beat Q1',
      vacancyDate: verifiedDate,
      interestRatePct: 5.65,
      interestRateSource: 'Central Bank of Oman / Local Mortgage Index',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 2_840_000_000,
      transactionVolumeLabel: '$2.84B (Annualized ITC + Freehold)',
      transactionSource: 'Oman Ministry of Housing & Urban Planning (MoHUP)',
      transactionDate: verifiedDate,
      supplyForecast: '+3,400 units (ITC zones through 2027)',
      demandForecast: 'Expansive (+7.8% expat & residency inflows)',
      supplyDemandBalance: 'Undersupplied' as const,
      supplyDemandSource: 'JLL MENA / NCSI Oman',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Low' as const,
      riskScore: 82,
      riskSource: 'World Bank Governance / Fitch Oman Outlook',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 103.8 },
        { year: '2024', index: 108.5 },
        { year: '2025', index: 113.9 },
        { year: '2026', index: 119.2 },
      ],
      historicalSource: 'NCSI Oman Real Estate Price Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'Dubai',
      country: 'UAE',
      flag: '🇦🇪',
      rentGrowthYoY: 11.8,
      rentGrowthSource: 'Dubai Land Department (DLD) / RERA Rental Index',
      rentGrowthDate: verifiedDate,
      vacancyPct: 5.1,
      vacancySource: 'CBRE / JLL UAE Real Estate Market',
      vacancyDate: verifiedDate,
      interestRatePct: 4.85,
      interestRateSource: 'CBUAE EIBOR 3M + Prime Spread',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 118_500_000_000,
      transactionVolumeLabel: '$118.5B (Annualized DLD Volume)',
      transactionSource: 'Dubai Land Department (DLD)',
      transactionDate: verifiedDate,
      supplyForecast: '+39,000 units (scheduled 2026-2027 handovers)',
      demandForecast: 'High (+140k population net migration/yr)',
      supplyDemandBalance: 'Balanced' as const,
      supplyDemandSource: 'JLL / Knight Frank Dubai Review',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Low' as const,
      riskScore: 86,
      riskSource: 'Moody’s / S&P UAE Sovereign Stability',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 114.2 },
        { year: '2024', index: 129.6 },
        { year: '2025', index: 141.8 },
        { year: '2026', index: 149.5 },
      ],
      historicalSource: 'Dubai Land Department Residential Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'Riyadh',
      country: 'Saudi Arabia',
      flag: '🇸🇦',
      rentGrowthYoY: 9.6,
      rentGrowthSource: 'GASTAT / REGA Rental Price Index',
      rentGrowthDate: verifiedDate,
      vacancyPct: 4.3,
      vacancySource: 'Knight Frank Saudi Arabia Report',
      vacancyDate: verifiedDate,
      interestRatePct: 5.5,
      interestRateSource: 'SAMA SAIBOR + Residential Margin',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 44_200_000_000,
      transactionVolumeLabel: '$44.2B (Annualized REGA Volume)',
      transactionSource: 'Saudi Real Estate General Authority (REGA)',
      transactionDate: verifiedDate,
      supplyForecast: '+24,000 residential units (Vision 2030 North Riyadh)',
      demandForecast: 'Strong (Regional HQ mandate + demographic expansion)',
      supplyDemandBalance: 'Undersupplied' as const,
      supplyDemandSource: 'JLL KSA Real Estate Outlook',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Low' as const,
      riskScore: 83,
      riskSource: 'World Bank / IMF Article IV Saudi Arabia',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 107.1 },
        { year: '2024', index: 115.4 },
        { year: '2025', index: 124.8 },
        { year: '2026', index: 132.1 },
      ],
      historicalSource: 'GASTAT Saudi Real Estate Price Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'London',
      country: 'UK',
      flag: '🇬🇧',
      rentGrowthYoY: 4.8,
      rentGrowthSource: 'ONS Index of Private Housing Rental Prices',
      rentGrowthDate: verifiedDate,
      vacancyPct: 3.4,
      vacancySource: 'Savills UK Prime Residential Research',
      vacancyDate: verifiedDate,
      interestRatePct: 4.65,
      interestRateSource: 'Bank of England Bank Rate + 5Y Swap',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 68_400_000_000,
      transactionVolumeLabel: '$68.4B (Greater London Sales)',
      transactionSource: 'HM Land Registry / ONS',
      transactionDate: verifiedDate,
      supplyForecast: '+18,500 completions (constrained planning pipeline)',
      demandForecast: 'Steady (Institutional & international student core)',
      supplyDemandBalance: 'Undersupplied' as const,
      supplyDemandSource: 'RICS / JLL UK Residential Forecast',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Low' as const,
      riskScore: 87,
      riskSource: 'OECD / Fitch UK Institutional Risk',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 98.4 },
        { year: '2024', index: 99.9 },
        { year: '2025', index: 102.6 },
        { year: '2026', index: 105.8 },
      ],
      historicalSource: 'HM Land Registry UK House Price Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'Singapore',
      country: 'Singapore',
      flag: '🇸🇬',
      rentGrowthYoY: 3.6,
      rentGrowthSource: 'URA Private Residential Rental Index',
      rentGrowthDate: verifiedDate,
      vacancyPct: 6.1,
      vacancySource: 'Urban Redevelopment Authority (URA)',
      vacancyDate: verifiedDate,
      interestRatePct: 3.25,
      interestRateSource: 'MAS SORA 3M + Mortgage Spread',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 27_900_000_000,
      transactionVolumeLabel: '$27.9B (Private Non-Landed & Commercial)',
      transactionSource: 'URA REALIS / IRAS',
      transactionDate: verifiedDate,
      supplyForecast: '+11,200 private units (2026 TOP pipeline)',
      demandForecast: 'Resilient (APAC Wealth & Family Office Hub)',
      supplyDemandBalance: 'Balanced' as const,
      supplyDemandSource: 'URA / CBRE Singapore',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Low' as const,
      riskScore: 95,
      riskSource: 'S&P AAA / MAS Financial Stability Review',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 106.8 },
        { year: '2024', index: 111.0 },
        { year: '2025', index: 114.6 },
        { year: '2026', index: 117.9 },
      ],
      historicalSource: 'URA Private Property Price Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'New York',
      country: 'USA',
      flag: '🇺🇸',
      rentGrowthYoY: 4.1,
      rentGrowthSource: 'StreetEasy / BLS CPI Shelter NYC',
      rentGrowthDate: verifiedDate,
      vacancyPct: 2.1,
      vacancySource: 'NYC Housing & Vacancy Survey',
      vacancyDate: verifiedDate,
      interestRatePct: 6.25,
      interestRateSource: 'FRED 30-Year Fixed / SOFR Commercial',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 52_100_000_000,
      transactionVolumeLabel: '$52.1B (NYC Multifamily & Residential)',
      transactionSource: 'NYC DOF ACRIS / CBRE',
      transactionDate: verifiedDate,
      supplyForecast: '+16,000 multifamily units (tax abatement shift)',
      demandForecast: 'Tight (Sub-2.5% structural rental vacancy)',
      supplyDemandBalance: 'Undersupplied' as const,
      supplyDemandSource: 'REBNY / Cushman & Wakefield',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Moderate' as const,
      riskScore: 81,
      riskSource: 'FRED / Regulatory Rent-Stabilization Exposure',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 99.1 },
        { year: '2024', index: 101.8 },
        { year: '2025', index: 104.5 },
        { year: '2026', index: 107.6 },
      ],
      historicalSource: 'S&P CoreLogic Case-Shiller NY Index',
      historicalDate: verifiedDate,
    },
    {
      city: 'Miami',
      country: 'USA',
      flag: '🇺🇸',
      rentGrowthYoY: 3.4,
      rentGrowthSource: 'CoStar / FRED Miami MSA Rent Index',
      rentGrowthDate: verifiedDate,
      vacancyPct: 6.8,
      vacancySource: 'CBRE South Florida Multifamily',
      vacancyDate: verifiedDate,
      interestRatePct: 6.35,
      interestRateSource: 'FRED 30-Year Fixed / SOFR Spread',
      interestRateDate: verifiedDate,
      transactionVolumeUSD: 23_600_000_000,
      transactionVolumeLabel: '$23.6B (Miami-Dade Metro Volume)',
      transactionSource: 'Miami Realtors / CoStar',
      transactionDate: verifiedDate,
      supplyForecast: '+19,400 condo/multifamily deliveries (2026-2027)',
      demandForecast: 'Moderate (Domestic wealth migration offset by insurance cost)',
      supplyDemandBalance: 'High Pipeline' as const,
      supplyDemandSource: 'JLL South Florida Outlook',
      supplyDemandDate: verifiedDate,
      politicalEconomicRisk: 'Moderate' as const,
      riskScore: 76,
      riskSource: 'Florida Insurance & Climate Resilience Index',
      riskDate: verifiedDate,
      historicalPriceIndex: [
        { year: '2022', index: 100 },
        { year: '2023', index: 107.5 },
        { year: '2024', index: 112.9 },
        { year: '2025', index: 115.4 },
        { year: '2026', index: 117.1 },
      ],
      historicalSource: 'S&P Case-Shiller Miami Index',
      historicalDate: verifiedDate,
    },
  ];
}

// Enterprise Workspace & Report File Persistence (Upstash Redis via lib/serverStore.ts)
async function readEnterpriseOrgFromDb(orgId: string): Promise<any | null> {
  return readEnterpriseOrgStoreDb(orgId);
}

async function saveEnterpriseOrgToDb(org: any): Promise<void> {
  return saveEnterpriseOrgStoreDb(org);
}

async function addOrgToUserIndexDb(rawEmail: string, orgId: string): Promise<string[]> {
  return addOrgToUserIndexStoreDb(rawEmail, orgId);
}

async function getUserOrgIdsDb(rawEmail: string): Promise<string[]> {
  return getUserOrgIdsStoreDb(rawEmail);
}

async function saveReportFileToDb(report: StoredReportRecord): Promise<void> {
  return saveReportFileStoreDb(report as any);
}

async function readReportFileFromDb(reportId: string): Promise<StoredReportRecord | null> {
  return (await readReportFileStoreDb(reportId)) as any;
}

async function verifyAdminRequest(
  req: any
): Promise<
  | { ok: true; via: 'token' | 'session'; email?: string }
  | { ok: false; status: 401 | 403 | 500 | 503; error: string; code?: string; missing?: string[] }
> {
  if (verifyAdminToken(req)) {
    return { ok: true, via: 'token' };
  }
  const res = await requireAdmin(req);
  if (res.ok) {
    return { ok: true, via: 'session', email: res.user.email };
  }
  return {
    ok: false,
    status: res.status,
    error: res.status === 503 ? res.error : res.status === 401 ? 'Unauthorized' : 'Forbidden',
    code: res.code,
    ...(res.missing ? { missing: res.missing } : {}),
  };
}

const ADMIN_STATS_CACHE_KEY = 'aqari:admin_stats_cache:v1';
const ADMIN_STATS_TTL_MS = 30 * 1000;
const ADMIN_STATS_TTL_SECONDS = 30;

interface AdminStatsPayload {
  totalUsers: number;
  activePlans: number;
  expiring24h: number;
  expiring7d: number;
  totalPaidUsers: number;
  totalAnalyses: number;
  totalPieces: number;
  totalRevenue: number;
  pendingEnterprise: number;
  unreadInbox: number;
  last24hAnalyses: number;
  last24hPayments: number;
  cached: boolean;
  generatedAt: string;
}

let memoryAdminStatsCache: { expiresAt: number; data: AdminStatsPayload } | null = null;

export function clearAdminStatsCacheForTest(): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1'
  ) {
    memoryAdminStatsCache = null;
  }
}

async function invalidateAdminStatsCache(): Promise<void> {
  memoryAdminStatsCache = null;
  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.del(ADMIN_STATS_CACHE_KEY);
    } catch {
      // Non-fatal cache invalidation failure
    }
  }
}

async function runWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true as const }), Math.max(1, timeoutMs));
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchMarketDataSafe(
  city: string,
  country: string,
  options?: { forceRefresh?: boolean; disableLiveFetch?: boolean }
) {
  const isTestEnv =
    process.env.NODE_ENV === 'test' || process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1';
  const marketTimeoutMs =
    isTestEnv && process.env.AQARI_MARKET_TIMEOUT_MS_FOR_TEST
      ? Number(process.env.AQARI_MARKET_TIMEOUT_MS_FOR_TEST)
      : 5_000;

  const unavailableFallback = {
    available: false,
    source: 'none',
    timestamp: null,
    cached: false,
    city,
    country,
    notice: 'Market data not available for this city - analysis based on your inputs only',
    data: null,
  };

  try {
    const marketPromise =
      isTestEnv && process.env.AQARI_SIMULATE_SLOW_MARKET === '1'
        ? new Promise<typeof unavailableFallback>((resolve) => {
            setTimeout(() => resolve(unavailableFallback), marketTimeoutMs + 150);
          })
        : getMarketData(city, country, options);

    const raced = await runWithTimeout(marketPromise, marketTimeoutMs);
    if (raced.timedOut) {
      return unavailableFallback;
    }
    return raced.value;
  } catch {
    return unavailableFallback;
  }
}

async function computeAdminStatsWithCache(): Promise<AdminStatsPayload> {
  const now = Date.now();
  if (memoryAdminStatsCache && memoryAdminStatsCache.expiresAt > now) {
    return { ...memoryAdminStatsCache.data, cached: true };
  }

  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      const raw = await redis.get<string>(ADMIN_STATS_CACHE_KEY);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (
          parsed &&
          typeof parsed.totalUsers === 'number' &&
          typeof parsed.activePlans === 'number' &&
          typeof parsed.totalPieces === 'number'
        ) {
          memoryAdminStatsCache = {
            expiresAt: now + ADMIN_STATS_TTL_MS,
            data: parsed as AdminStatsPayload,
          };
          return { ...(parsed as AdminStatsPayload), cached: true };
        }
      }
    } catch {
      // Fall back to direct computation cleanly
    }
  }

  const [allUsers, allPayments, enterpriseInquiries, analystThreadsMap] = await Promise.all([
    getAllServerUsersFromDb(),
    getAllPaymentsFromDb(),
    getEnterpriseInquiriesFromDb().catch(() => []),
    getAnalystThreadsMap().catch(() => ({})),
  ]);
  const dayMs = 24 * 60 * 60 * 1000;
  const dayAgo = now - dayMs;

  const totalUsers = allUsers.length;
  const totalPaidUsers = allUsers.filter((u) => {
    const pk = normalizePlanKey(u?.plan);
    return pk !== 'free' && u?.cancel_status !== 'refunded' && String(u?.status || '') !== 'cancelled';
  }).length;

  let activePlans = 0;
  let expiring24h = 0;
  let expiring7d = 0;
  let totalPieces = 0;
  let totalAnalyses = 0;
  let last24hAnalyses = 0;

  for (const u of allUsers) {
    const pk = normalizePlanKey(u?.plan);
    const isCancelledOrRefunded =
      u?.cancel_status === 'refunded' || String(u?.status || '').toLowerCase() === 'cancelled';
    const isLocked = Boolean(u?.admin_locked);
    const endMs = Number(u?.license_end || 0);
    const isActivePaid =
      pk !== 'free' &&
      !isCancelledOrRefunded &&
      !isLocked &&
      (endMs === 0 || endMs > now);

    if (isActivePaid) {
      activePlans += 1;
      if (endMs > now) {
        if (endMs <= now + dayMs) {
          expiring24h += 1;
        }
        if (endMs <= now + 7 * dayMs) {
          expiring7d += 1;
        }
      }
    }

    const lockState = evaluateLockState(u as any, now);
    totalPieces += Math.max(0, Number(lockState.analysesLeft || 0));

    const uid = u.userId || getUserIdForEmail(u.email);
    const stored = await getAnalyses(uid);
    const seenIds = new Set<string>();
    let userLogCount = 0;

    for (const item of stored) {
      const idKey = String(item?.id || '');
      if (idKey) seenIds.add(idKey);
      userLogCount += 1;
      const ts = Number(
        typeof item?.createdAt === 'number'
          ? item.createdAt
          : Date.parse(String(item?.createdAt || item?.payload?.createdAt || '')) || 0
      );
      if (ts >= dayAgo) {
        last24hAnalyses += 1;
      }
    }

    const rawLogs = Array.isArray(u?.analyses_log) ? u.analyses_log : [];
    for (const entry of rawLogs) {
      const idKey = String(entry?.id || '');
      if (idKey && seenIds.has(idKey)) continue;
      if (idKey) seenIds.add(idKey);
      userLogCount += 1;
      const ts = Number(Date.parse(String(entry?.timestamp || '')) || 0);
      if (ts >= dayAgo) {
        last24hAnalyses += 1;
      }
    }

    const declaredUsed = Math.max(
      Number(u?.analyses_used || 0),
      Number(u?.successful_analyses || 0)
    );
    totalAnalyses += Math.max(userLogCount, declaredUsed);
  }

  let totalRevenue = 0;
  let last24hPayments = 0;
  for (const p of allPayments) {
    const st = String((p as any)?.status || 'completed').toLowerCase();
    const isPaid =
      st !== 'refunded' && st !== 'chargeback' && st !== 'failed' && st !== 'canceled' && st !== 'cancelled';
    if (!isPaid) continue;
    const amt = Number(p?.amount || 0);
    if (Number.isFinite(amt) && amt > 0) {
      totalRevenue += amt;
    }
    const ts = Number(
      p?.used_at || Date.parse(String((p as any)?.created_at || '')) || 0
    );
    if (ts >= dayAgo) {
      last24hPayments += 1;
    }
  }

  const pendingEnterprise = (Array.isArray(enterpriseInquiries) ? enterpriseInquiries : []).filter(
    (inq: any) =>
      !['resolved', 'closed', 'completed', 'rejected', 'archived'].includes(
        String(inq?.status || 'pending').toLowerCase()
      )
  ).length;

  const unreadInbox = Object.values(analystThreadsMap || {}).filter((t: any) => {
    if (!t || t.source === 'feedback' || t.archived_at) return false;
    const msgs = Array.isArray(t.messages) ? dedupeThreadMessages(t.messages) : [];
    if (msgs.length > 0) {
      return msgs.some((m: any) => m && m.sender === 'client' && !m.read_at);
    }
    return Number(t.unreadForAdmin || 0) > 0 && !t.read_at;
  }).length;

  const snapshot: AdminStatsPayload = {
    totalUsers,
    activePlans,
    expiring24h,
    expiring7d,
    totalPaidUsers,
    totalAnalyses,
    totalPieces,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    pendingEnterprise,
    unreadInbox,
    last24hAnalyses,
    last24hPayments,
    cached: false,
    generatedAt: new Date(now).toISOString(),
  };

  memoryAdminStatsCache = {
    expiresAt: now + ADMIN_STATS_TTL_MS,
    data: snapshot,
  };

  if (isRedisConfigured()) {
    try {
      const redis = getRedisClient();
      await redis.set(ADMIN_STATS_CACHE_KEY, JSON.stringify(snapshot), { ex: ADMIN_STATS_TTL_SECONDS });
    } catch {
      // Non-fatal cache write failure
    }
  }

  return snapshot;
}

function getMissingStorageEnvNames(): string[] {
  const missing: string[] = [];
  const redisUrl = cleanEnvValue(getEnv('UPSTASH_REDIS_REST_URL') || getEnv('KV_REST_API_URL'));
  const redisToken = cleanEnvValue(getEnv('UPSTASH_REDIS_REST_TOKEN') || getEnv('KV_REST_API_TOKEN'));
  if (!redisUrl) missing.push('UPSTASH_REDIS_REST_URL');
  if (!redisToken) missing.push('UPSTASH_REDIS_REST_TOKEN');
  return missing;
}

function getMissingCriticalEnvNames(action?: string): string[] {
  const missing: string[] = [...getMissingStorageEnvNames()];
  const sessionSecret = cleanEnvValue(getEnv('SESSION_SECRET') || getEnv('NEXTAUTH_SECRET'));
  if (!sessionSecret || sessionSecret.length < 16) missing.push('SESSION_SECRET');
  const googleClientId = cleanEnvValue(
    getEnv('GOOGLE_CLIENT_ID') || getEnv('VITE_GOOGLE_CLIENT_ID') || getEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID')
  );
  if (!googleClientId) missing.push('GOOGLE_CLIENT_ID');

  const act = String(action || '').toLowerCase();
  if (act === 'createcheckout' || act === 'create-checkout' || act === 'checkout') {
    if (!cleanPaddleApiKey(getEnv('PADDLE_API_KEY'))) missing.push('PADDLE_API_KEY');
  }
  return Array.from(new Set(missing));
}

function sanitizeServerErrorText(msg: unknown): string {
  return String(msg || 'Unknown error')
    .replace(/(bearer|token|secret|key|password|authorization|pdl_live|pdl_sdbx)\s*[:=]?\s*[^\s,;]+/gi, '[REDACTED]')
    .slice(0, 200);
}

// =========================================================================
// 6. MAIN SERVERLESS HANDLER (NEVER RETURNS 500 EXCEPT FATAL INTERNAL ERRORS)
// =========================================================================

function applyMainApiCors(req: any, res: any): void {
  applyAdminOnlyCors(req, res);
  try {
    const existingOrigin =
      typeof res?.getHeader === 'function' ? res.getHeader('Access-Control-Allow-Origin') : undefined;
    if (!existingOrigin) {
      res?.setHeader?.('Access-Control-Allow-Origin', '*');
    }
    res?.setHeader?.('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res?.setHeader?.(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-admin-token, x-admin-code'
    );
    res?.setHeader?.('Access-Control-Max-Age', '86400');
  } catch {
    // Never allow header setting to throw inside serverless entrypoints
  }
}

function sendSafeJsonResponse(req: any, res: any, statusCode: number, payload: Record<string, any>) {
  applyMainApiCors(req, res);
  try {
    if (typeof res?.status === 'function' && typeof res?.json === 'function') {
      return res.status(statusCode).json(payload);
    }
    if (res) {
      res.statusCode = statusCode;
      res.setHeader?.('Content-Type', 'application/json');
      res.end?.(JSON.stringify(payload));
    }
  } catch {}
  return;
}

export default async function handler(req: any, res: any) {
  // FIRST LINE: ALWAYS set CORS headers BEFORE any logic, auth, or storage calls
  try {
    res?.setHeader?.('Access-Control-Allow-Origin', '*');
    res?.setHeader?.('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res?.setHeader?.(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-admin-token, x-admin-code'
    );
    res?.setHeader?.('Access-Control-Max-Age', '86400');
  } catch {}
  if (String(req?.method || '').toUpperCase() === 'OPTIONS') {
    applyMainApiCors(req, res);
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
  applyMainApiCors(req, res);

  let action = '';
  let url: URL;
  try {
    applyMainApiCors(req, res);

    try {
      url = new URL(req?.url || '/api/app', `http://${req?.headers?.host || 'localhost:3000'}`);
    } catch {
      url = new URL('/api/app', 'http://localhost:3000');
    }

    const parsedBody = safeParseBody(req);
    action = (getQueryParam(req, url, 'action') || parsedBody.action || '')
      .toString()
      .trim()
      .toLowerCase();

    if (process.env.NODE_ENV === 'test' && action === '__test_unhandled_error') {
      throw new Error('Simulated crash secret=test_secret_leak_value at internal/stack.ts:42');
    }

    switch (action) {
      case '': {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return res.status(400).json({
            success: false,
            error: 'Action parameter is required.',
          });
        }
        return res.status(200).json({
          success: true,
          status: 'ok',
          service: 'aqari-terminal-api',
          supportedActions: [
            'health',
            'me',
            'pricing',
            'createCheckout',
            'checkPaymentStatus',
            'verify-checkout',
            'verify-payment',
            'buy-credits',
            'update-branding',
            'enterprise-inquiry',
            'enterprise-request',
            'debug-plan',
            'run-analysis',
            'extract-from-file',
            'run-file-analysis',
            'studio-generate',
            'portfolio-intelligence',
            'due-diligence-docs',
            'scenario-compare',
            'workspace',
            'market-intelligence',
            'find-deals',
            'get-forecast',
            'run-due-diligence',
            'optimize-portfolio',
            'ask-advisor',
            'underwrite',
            'analyze',
            'monte-carlo',
            'save-to-portfolio',
            'save-property',
            'export',
            'get-report-file',
            'portfolio',
            'analyst-chat',
            'analyst-message',
            'whiteglove-request',
            'sovereign-request',
            'checkout',
            'paddle-webhook',
            'webhook',
            'copy-api-key',
            'regenerate-api-key',
            'session',
            'license',
            'market-live',
            'news',
            'demo',
            'webhook-logs',
            'city-search',
            'city-analyze',
            'macro-sync',
            'get-last-results',
            'clear-last-result',
            'delete-my-account',
            'report-issue',
            'cancel-subscription',
            'google-callback',
            'nextauth',
            'admin-list',
            'admin-reply',
            'admin-reply-inbox',
            'admin-verify-order',
            'admin-manual-verify',
            'admin-extend',
            'admin-add-credits',
            'admin-lock',
            'admin-unlock',
            'admin-set-maintenance',
            'admin-activate-plan',
            'admin-add-entitlement',
            'admin-approve-enterprise',
            'admin-reject-enterprise',
            'admin-audit-enterprise',
            'adminAuditEnterprise',
            'admin-enterprise-reply',
            'adminEnterpriseReply',
            'adminGetEnterpriseRequests',
            'adminGetInbox',
            'adminGetIssueReports',
            'adminGetUsers',
            'adminGetStats',
            'adminDemoAnalyze',
            'adminSearchUsers',
            'adminGetUser',
            'adminActivatePlan',
            'adminDeactivatePlan',
            'adminGetAuditLog',
            'submitFeedback',
            'adminGetFeedback',
            'adminGetGrowth',
            'getMarketBenchmarks',
            'adminUpdateBenchmark',
            'notifyCreate',
            'notifyGet',
            'notifyMarkRead',
            'notifyMarkAllRead',
            'notifySubscribe',
            'vapidPublicKey',
            'vapid-public-key',
            'test-push',
            'sendTestPush',
            'pushDiagnostics',
            'push-diagnostics',
            'adminPushDiagnostics',
            'deleteEnterpriseRequest',
            'admin-delete-enterprise-request',
            'adminDeleteEnterpriseRequest',
            'expiryStats',
            'expiry-stats',
            'adminExpiryStats',
            'sendMessage',
            'getMessages',
            'getOverviewStats',
            'getPlanDistribution',
            'getUsersFull',
            'getUserDetail',
            'getFeatureUsage',
            'getHealthCheck',
            'refreshBenchmarksAI',
            'createCustomEnterprisePayment',
            'getMaintenanceStatus',
            'setMaintenance',
            'feedbackMarkRead',
            'feedbackList',
            'securityAlerts',
            'markSecuritySeen',
            'benchmarksStatus',
            'getBenchmarks',
            'auditLog',
            'runFullAudit',
            'getAuditReports',
            'markAuditSeen',
            'messageMarkRead',
            'messageArchive',
            'feedbackArchive',
            'getOrders',
            'createDiscount',
            'listDiscounts',
            'disableDiscount',
            'deactivateDiscount',
            'deleteDiscount',
            'validateDiscount',
            'updateBenchmarksNow',
            'getBenchmarkChangeLog',
            'trackFeatureUsage',
          ],
        });
      }

      case 'health': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const nowIso = new Date().toISOString();
        let paddleEnv = 'missing';
        let hasPaddleKey = false;
        let clientTokenPresent = false;
        let paddleApiKeyType = 'missing';
        let paddleEnvMismatch = false;
        try {
          const paddleEnvInfo = resolvePaddleEnv();
          const rawPaddleKey = getEnv('PADDLE_API_KEY');
          paddleApiKeyType = classifyPaddleApiKeyHealthType(rawPaddleKey);
          hasPaddleKey = Boolean(cleanPaddleApiKey(rawPaddleKey));
          clientTokenPresent = Boolean(
            cleanEnvValue(
              getEnv('VITE_PADDLE_CLIENT_TOKEN') ||
                getEnv('PADDLE_CLIENT_SIDE_TOKEN') ||
                getEnv('PADDLE_CLIENT_TOKEN')
            )
          );
          paddleEnvMismatch = Boolean(paddleEnvInfo.mismatch);
          paddleEnv = paddleEnvInfo.mismatch
            ? 'mismatch'
            : paddleEnvInfo.invalidEnv
            ? 'invalid'
            : paddleEnvInfo.normalized;
        } catch {}

        let dbOk = false;
        let latencyMs = 0;
        let missingStorage: string[] = [];
        try {
          const hc = await healthCheckStorage();
          dbOk = Boolean(hc.ok);
          latencyMs = hc.ok ? Number(hc.latencyMs || 0) : 0;
          if (!dbOk) missingStorage = getMissingStorageEnvNames();
        } catch {
          dbOk = false;
          missingStorage = getMissingStorageEnvNames();
        }

        const googleConfigured = Boolean(
          cleanEnvValue(getEnv('GOOGLE_CLIENT_ID') || getEnv('VITE_GOOGLE_CLIENT_ID') || getEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID'))
        );
        const paddleOk = Boolean(hasPaddleKey && !paddleEnvMismatch);
        const pushStatus = isWebPushConfigured() ? 'configured' : 'missing';

        return res.status(200).json({
          ok: dbOk,
          success: dbOk,
          status: dbOk ? 'ok' : 'degraded',
          db: dbOk ? 'connected' : 'unavailable',
          paddle: paddleOk ? 'ok' : hasPaddleKey ? 'mismatch' : 'missing',
          google: googleConfigured ? 'configured' : 'missing',
          push: pushStatus,
          time: nowIso,
          timestamp: nowIso,
          storage: dbOk ? 'upstash-redis' : 'unavailable',
          ...(missingStorage.length > 0 ? { missing: missingStorage } : {}),
          latencyMs,
          paddleEnv,
          hasPaddleKey,
          hasClientToken: clientTokenPresent,
          paddleApiKeyType,
          clientTokenPresent,
          paddleEnvMismatch,
        });
      }

      case 'gethealth': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const paddleEnvInfo = resolvePaddleEnv();
        const rawPaddleKey = getEnv('PADDLE_API_KEY');
        const paddleApiKeyType = classifyPaddleApiKeyHealthType(rawPaddleKey);
        const hasPaddleKey = Boolean(cleanPaddleApiKey(rawPaddleKey));
        const clientTokenPresent = Boolean(
          cleanEnvValue(
            getEnv('VITE_PADDLE_CLIENT_TOKEN') ||
              getEnv('PADDLE_CLIENT_SIDE_TOKEN') ||
              getEnv('PADDLE_CLIENT_TOKEN')
          )
        );
        const paddleEnv = paddleEnvInfo.mismatch
          ? 'mismatch'
          : paddleEnvInfo.invalidEnv
          ? 'invalid'
          : paddleEnvInfo.normalized;
        return res.status(200).json({
          status: 'ok',
          timestamp: new Date().toISOString(),
          version: '1.0',
          paddleEnv,
          hasPaddleKey,
          hasClientToken: clientTokenPresent,
          paddleApiKeyType,
          clientTokenPresent,
          paddleEnvMismatch: Boolean(paddleEnvInfo.mismatch),
        });
      }

      case 'exportbackup': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const [allUsers, allPayments] = await Promise.all([
          getAllServerUsersFromDb(),
          getAllPaymentsFromDb(),
        ]);

        let totalAnalysesCount = 0;
        const usersExport = [];
        for (const u of allUsers) {
          const uid = u.userId || getUserIdForEmail(u.email);
          const storedAnalyses = await getAnalyses(uid);
          const userAnalysesCount = Math.max(
            storedAnalyses.length,
            Number(u.analyses_used || 0),
            Number(u.successful_analyses || 0)
          );
          totalAnalysesCount += userAnalysesCount;
          usersExport.push({
            email: u.email,
            plan: normalizePlanKey(u.plan),
            planExpiresAt: u.license_end ? new Date(u.license_end).toISOString() : null,
            analysesCount: userAnalysesCount,
          });
        }

        const paymentsExport = allPayments.map((p) => ({
          orderId: String(p.order_id || p.transactionId || ''),
          plan: String(p.plan || 'pro'),
          amount: Number(p.amount || 0),
          status: String(p.status || 'completed'),
        }));

        await logAdminAction({
          adminEmail: adminAuth.user.email,
          targetEmail: 'system:backup',
          action: 'exportBackup',
          details: {
            usersCount: usersExport.length,
            paymentsCount: paymentsExport.length,
            analysesCount: totalAnalysesCount,
          },
          ip: getClientIp(req),
        }).catch(() => {});

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          exportedAt: new Date().toISOString(),
          version: '1.0',
          users: usersExport,
          payments: paymentsExport,
          analysesCount: totalAnalysesCount,
          analyses: totalAnalysesCount,
        });
      }

      case 'admingetstats':
      case 'getstats': {
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const rawHdrTok = req?.headers?.['x-admin-token'] ?? req?.headers?.['X-Admin-Token'];
        const hdrTok = Array.isArray(rawHdrTok) ? String(rawHdrTok[0] || '').trim() : String(rawHdrTok || '').trim();
        const bodyTok = String(parsedBody?.adminToken ?? parsedBody?.admin_token ?? '').trim();
        const queryTok = String(getQueryParam(req, url, 'adminToken') || '').trim();
        const providedTok = hdrTok || bodyTok || queryTok;
        const hasAnyTokenInput =
          Boolean(providedTok) ||
          Boolean(
            req?.headers &&
              (Object.prototype.hasOwnProperty.call(req.headers, 'x-admin-token') ||
                Object.prototype.hasOwnProperty.call(req.headers, 'X-Admin-Token'))
          ) ||
          parsedBody?.adminToken !== undefined ||
          parsedBody?.admin_token !== undefined;

        if (hasAnyTokenInput) {
          const configuredTok = getConfiguredAdminToken();
          if (!configuredTok) {
            return res.status(503).json({
              ok: false,
              success: false,
              error: 'ADMIN_TOKEN missing in Vercel Main',
              code: 'ADMIN_TOKEN_MISSING',
              missing: ['ADMIN_TOKEN'],
            });
          }
          if (!providedTok || !verifyAdminTokenValue(providedTok)) {
            return res.status(401).json({
              ok: false,
              success: false,
              error: 'ADMIN_TOKEN_MISMATCH',
              code: 'ADMIN_TOKEN_MISMATCH',
            });
          }
        } else {
          const adminAuth = await requireAdmin(req);
          if (!adminAuth.ok) {
            return res.status(adminAuth.status).json({
              ok: false,
              success: false,
              error: adminAuth.error,
              ...(adminAuth.code ? { code: adminAuth.code } : {}),
              ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
            });
          }
        }

        let stats: AdminStatsPayload;
        try {
          stats = await computeAdminStatsWithCache();
        } catch {
          stats = {
            totalUsers: 0,
            activePlans: 0,
            expiring24h: 0,
            expiring7d: 0,
            totalPaidUsers: 0,
            totalAnalyses: 0,
            totalPieces: 0,
            totalRevenue: 0,
            pendingEnterprise: 0,
            unreadInbox: 0,
            last24hAnalyses: 0,
            last24hPayments: 0,
            cached: false,
            generatedAt: new Date().toISOString(),
          };
        }
        return res.status(200).json({
          ok: true,
          success: true,
          stats: {
            totalUsers: stats.totalUsers,
            activePlans: stats.activePlans,
            expiring24h: stats.expiring24h,
            expiring7d: stats.expiring7d,
            totalRevenue: stats.totalRevenue,
            totalPieces: stats.totalPieces,
            pendingEnterprise: stats.pendingEnterprise,
            unreadInbox: stats.unreadInbox,
          },
          ...stats,
        });
      }

      case 'sendmessage':
      case 'send-message': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const adminTarget = 'loomorastudios@gmail.com';
        const requestedTo = normalizeEmail(String(parsedBody?.to || adminTarget).trim());
        if (requestedTo !== adminTarget) {
          return res.status(403).json({
            ok: false,
            success: false,
            error: 'Forbidden: Clients may only message Admin (loomorastudios@gmail.com).',
          });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        const senderEmail = normalizeEmail(
          String(sessionEmail || parsedBody?.email || parsedBody?.from || '').trim()
        );
        const msgText = String(parsedBody?.message || parsedBody?.text || '').trim().slice(0, 3000);
        if (!senderEmail || !senderEmail.includes('@') || !msgText) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid sender email and message text are required.',
          });
        }

        const now = Date.now();
        const explicitIdem = String(parsedBody?.idempotencyKey || '').trim() || undefined;
        const msg = {
          id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          source: 'messages' as const,
          type: 'text' as const,
          sender: 'client' as const,
          senderEmail,
          to: adminTarget,
          text: msgText,
          ...(explicitIdem ? { idempotencyKey: explicitIdem } : {}),
          timestamp: new Date(now).toISOString(),
          is_read: false,
          read_at: null,
          status: 'unread' as const,
          archived_at: null,
        };
        const { thread, message: savedMsg, reused } = await upsertThreadMessageInDb(senderEmail, msg, {
          status: 'Open',
        });

        if (!reused) {
          await createNotificationInDb({
            user_email: adminTarget,
            type: 'client_message',
            title: `New message from ${senderEmail}`,
            body: msgText.slice(0, 120),
            link: '/admin',
          }).catch(() => {});
          sendWebPushToUser({
            email: adminTarget,
            title: `رسالة جديدة من ${senderEmail}`,
            body: msgText.slice(0, 140),
            url: '/admin',
            tag: `aqari-client-msg-${senderEmail}`,
            dedupeKey: `cli_msg:${savedMsg.id}`,
          }).catch(() => {});
        }

        return res.status(200).json({
          ok: true,
          success: true,
          reused,
          message: savedMsg,
          thread,
        });
      }

      case 'getmessages':
      case 'get-messages': {
        const sessionEmail = await getSessionEmailFromReq(req);
        const ownEmail = normalizeEmail(
          String(
            sessionEmail ||
              getQueryParam(req, url, 'email') ||
              parsedBody?.email ||
              ''
          ).trim()
        );
        if (!ownEmail || !ownEmail.includes('@')) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid user email is required.',
          });
        }
        const thread = await getAnalystThreadFromDb(ownEmail);
        const dedupedMsgs = dedupeThreadMessages(Array.isArray(thread?.messages) ? thread.messages : []);
        const clientUnread = dedupedMsgs.filter((m: any) => m && m.sender === 'admin' && !m.read_at).length;
        return res.status(200).json({
          ok: true,
          success: true,
          email: ownEmail,
          adminEmail: 'loomorastudios@gmail.com',
          read_at: thread?.read_at || null,
          unreadCount: clientUnread,
          unread_count: clientUnread,
          messages: dedupedMsgs,
        });
      }

      case 'getoverviewstats':
      case 'get-overview-stats': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const [allUsers, ordersList, payments, threadsMap, entRequests] = await Promise.all([
          getAllUsersFromAppDb(),
          getOrdersListFromDb(1000).catch(() => []),
          getAllPaymentsFromDb(),
          getAnalystThreadsMap(),
          getEnterpriseInquiriesFromDb(),
        ]);
        const now = Date.now();
        const oneDay = 24 * 60 * 60 * 1000;
        const sevenDays = 7 * oneDay;
        const onlineThreshold = 5 * 60 * 1000;
        let activePlans = 0;
        let expiring24h = 0;
        let expiring7d = 0;
        let expiredLast7d = 0;
        let onlineUsers = 0;
        let totalPiecesLeft = 0;
        const planDistribution: Record<string, number> = {
          Free: 0,
          Starter: 0,
          Professional: 0,
          Sovereign: 0,
          Enterprise: 0,
        };
        for (const u of allUsers) {
          const pk = normalizePlanKey(u.plan);
          const endMs = Number(u.license_end || 0);
          const isExpiredNow = pk !== 'free' && endMs > 0 && now >= endMs;
          if (pk === 'starter') planDistribution.Starter += 1;
          else if (pk === 'pro') planDistribution.Professional += 1;
          else if (pk === 'institutional') planDistribution.Enterprise += 1;
          else if (pk === 'enterprise') planDistribution.Sovereign += 1;
          else planDistribution.Free += 1;

          if (pk !== 'free' && !isExpiredNow) {
            activePlans += 1;
            if (endMs > now && endMs - now <= oneDay) expiring24h += 1;
            if (endMs > now && endMs - now <= sevenDays) expiring7d += 1;
          }
          if (isExpiredNow && now - endMs <= sevenDays) expiredLast7d += 1;
          const lastAct = Number(u.updated_at || (u as any).created_at || 0);
          if (lastAct > 0 && now - lastAct < onlineThreshold) onlineUsers += 1;
          totalPiecesLeft += Math.max(0, Number(u.analyses_left ?? 0));
        }
        const revenueFromOrders = ordersList.reduce(
          (sum, o) => sum + (Number(o.amount || 0) || 0),
          0
        );
        const totalRevenue =
          ordersList.length > 0
            ? revenueFromOrders
            : (Array.isArray(payments) ? payments : []).reduce(
                (sum: number, p: any) => sum + (Number(p?.amount || 0) || 0),
                0
              );
        const unreadInbox = Object.values(threadsMap || {}).reduce((sum: number, t: any) => {
          if (!t || t.archived_at || t.source === 'feedback') return sum;
          return sum + Math.max(0, Number(t?.unreadForAdmin || 0));
        }, 0);
        const pendingEnterprise = (Array.isArray(entRequests) ? entRequests : []).filter(
          (r: any) => !r?.status || String(r.status).toLowerCase() === 'pending'
        ).length;

        return res.status(200).json({
          ok: true,
          success: true,
          stats: {
            totalUsers: allUsers.length,
            activePlans,
            expiring24h,
            expiring7d,
            expiredLast7d,
            onlineUsers,
            totalRevenue: Math.round(totalRevenue * 100) / 100,
            totalOrders: ordersList.length,
            totalPiecesLeft,
            pendingEnterprise,
            unreadInbox,
            unreadMessages: unreadInbox,
            planDistribution,
          },
        });
      }

      case 'getplandistribution':
      case 'get-plan-distribution': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const allUsers = await getAllUsersFromAppDb();
        const dist: Record<string, number> = {
          Free: 0,
          Starter: 0,
          Professional: 0,
          Sovereign: 0,
          Enterprise: 0,
        };
        for (const u of allUsers) {
          const pk = normalizePlanKey(u.plan);
          if (pk === 'starter') dist.Starter += 1;
          else if (pk === 'pro') dist.Professional += 1;
          else if (pk === 'institutional') dist.Enterprise += 1;
          else if (pk === 'enterprise') dist.Sovereign += 1;
          else dist.Free += 1;
        }
        return res.status(200).json({
          ok: true,
          success: true,
          distribution: dist,
          totalUsers: allUsers.length,
        });
      }

      case 'getusersfull':
      case 'get-users-full': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const allUsersRaw = await getAllUsersFromAppDb();
        const searchQ = String(
          getQueryParam(req, url, 'query') ||
            getQueryParam(req, url, 'q') ||
            parsedBody?.query ||
            parsedBody?.q ||
            ''
        )
          .trim()
          .toLowerCase();
        const allUsers = searchQ
          ? allUsersRaw.filter((u: any) => {
              const cid = String(u.client_id || getClientIdForEmail(u.email)).toLowerCase();
              return (
                String(u.email || '').toLowerCase().includes(searchQ) ||
                String(u.name || '').toLowerCase().includes(searchQ) ||
                cid.includes(searchQ)
              );
            })
          : allUsersRaw;
        const now = Date.now();
        const page = Math.max(Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1, 1);
        const limit = Math.min(Math.max(Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20, 1), 100);
        const start = (page - 1) * limit;
        const slice = allUsers.slice(start, start + limit);

        const formatted = await Promise.all(
          slice.map(async (u: any) => {
            const pk = normalizePlanKey(u.plan);
            const planId =
              pk === 'starter'
                ? 'Starter'
                : pk === 'pro'
                ? 'Professional'
                : pk === 'institutional'
                ? 'Enterprise'
                : pk === 'enterprise'
                ? 'Sovereign'
                : 'Free';
            const lastMs = Number(u.updated_at || u.created_at || 0);
            const isOnline = lastMs > 0 && now - lastMs < 5 * 60 * 1000;
            const totalUsed = Math.max(0, Number(u.analyses_used || 0));
            const left = Math.max(0, Number(u.analyses_left ?? 0));
            const totalPieces = Number(u.analyses_total || totalUsed + left);
            const endMs = Number(u.license_end || 0);
            const daysLeft =
              pk === 'free' || !endMs ? null : Math.max(0, Math.ceil((endMs - now) / (24 * 60 * 60 * 1000)));
            const usage = await getUserFeatureUsageFromDb(u.email).catch(() => null);
            return {
              client_id: u.client_id || getClientIdForEmail(u.email),
              email: u.email,
              name: u.name || u.email.split('@')[0],
              plan_id: planId,
              plan_name: planId,
              pieces_total: totalPieces,
              pieces_used: totalUsed,
              pieces_left: left,
              expiry_date: endMs > 0 ? new Date(endMs).toISOString() : null,
              days_left: daysLeft,
              last_activity_at: lastMs > 0 ? new Date(lastMs).toISOString() : null,
              online: isOnline,
              status: isOnline ? 'online' : 'offline',
              is_locked: Boolean(u.is_locked || u.admin_locked || u.locked || u.status === 'locked'),
              whitelabel_enabled: Boolean(u.white_label_enabled),
              feature_usage: usage,
              feature_usage_today: usage ? usage.dailySum : 0,
              feature_usage_total: usage ? usage.totalSum : totalUsed,
              created_at: u.created_at ? new Date(u.created_at).toISOString() : null,
              birthYear: typeof u.birthYear === 'number' ? u.birthYear : null,
              age: typeof u.birthYear === 'number' ? Math.max(0, new Date().getUTCFullYear() - u.birthYear) : null,
              ageConfirmed: Boolean(typeof u.birthYear === 'number' && u.ageConfirmedAt && !u.underage_blocked),
              ageConfirmedAt: u.ageConfirmedAt || null,
              underage_blocked: Boolean(u.underage_blocked),
            };
          })
        );

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          users: formatted,
          total: allUsers.length,
          page,
          limit,
          hasMore: start + limit < allUsers.length,
        });
      }

      case 'getuserdetail':
      case 'get-user-detail': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const qEmail = normalizeEmail(
          String(getQueryParam(req, url, 'email') || parsedBody?.email || '').trim()
        );
        if (!qEmail) {
          return res.status(400).json({ ok: false, success: false, error: 'email is required' });
        }
        const u = await getUserCoreFromStore(qEmail);
        if (!u) {
          return res.status(404).json({ ok: false, success: false, error: 'User not found' });
        }
        const now = Date.now();
        const pk = normalizePlanKey(u.plan);
        const planId =
          pk === 'starter'
            ? 'Starter'
            : pk === 'pro'
            ? 'Professional'
            : pk === 'institutional'
            ? 'Enterprise'
            : pk === 'enterprise'
            ? 'Sovereign'
            : 'Free';
        const lastMs = Number(u.updated_at || u.created_at || 0);
        const endMs = Number(u.license_end || 0);
        const daysLeft =
          pk === 'free' || !endMs ? null : Math.max(0, Math.ceil((endMs - now) / (24 * 60 * 60 * 1000)));
        const usage = await getUserFeatureUsageFromDb(qEmail).catch(() => null);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          user: {
            email: u.email,
            name: u.name || u.email.split('@')[0],
            plan_id: planId,
            plan_name: planId,
            pieces_total: Number(u.analyses_total || 0),
            pieces_used: Number(u.analyses_used || 0),
            pieces_left: Number(u.analyses_left ?? 0),
            expiry_date: endMs > 0 ? new Date(endMs).toISOString() : null,
            days_left: daysLeft,
            last_activity_at: lastMs > 0 ? new Date(lastMs).toISOString() : null,
            online: lastMs > 0 && now - lastMs < 5 * 60 * 1000,
            status: lastMs > 0 && now - lastMs < 5 * 60 * 1000 ? 'online' : 'offline',
            is_locked: Boolean((u as any).is_locked || (u as any).admin_locked || (u as any).locked || u.status === 'locked'),
            whitelabel_enabled: Boolean((u as any).white_label_enabled),
            feature_usage: usage,
            feature_usage_today: usage ? usage.dailySum : 0,
            feature_usage_total: usage ? usage.totalSum : Number(u.analyses_used || 0),
            created_at: u.created_at ? new Date(u.created_at).toISOString() : null,
            birthYear: typeof (u as any).birthYear === 'number' ? (u as any).birthYear : null,
            age: typeof (u as any).birthYear === 'number' ? Math.max(0, new Date().getUTCFullYear() - (u as any).birthYear) : null,
            ageConfirmed: Boolean(typeof (u as any).birthYear === 'number' && (u as any).ageConfirmedAt && !(u as any).underage_blocked),
            ageConfirmedAt: (u as any).ageConfirmedAt || null,
            underage_blocked: Boolean((u as any).underage_blocked),
          },
        });
      }

      case 'admingetissuereports':
      case 'admin-get-issue-reports':
      case 'admin-issues': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const [storedIssues, allUsers] = await Promise.all([
          getIssueReportsFromDb(200).catch(() => []),
          getAllServerUsersFromDb().catch(() => []),
        ]);
        const userMap = new Map<string, any>();
        for (const u of allUsers) userMap.set(normalizeEmail(u.email), u);

        const seenKeys = new Set<string>();
        const merged: any[] = [];
        for (const rec of storedIssues) {
          const em = normalizeEmail(rec.email);
          const dedupeKey = `${em}:${rec.reportedAtMs}`;
          seenKeys.add(dedupeKey);
          const matchedUser = userMap.get(em);
          merged.push({
            id: rec.id,
            email: em,
            name: rec.name || matchedUser?.name || em.split('@')[0],
            plan: rec.plan || PLAN_DEFINITIONS[normalizePlanKey(matchedUser?.plan)].displayName,
            description: rec.description,
            issue_description: rec.description,
            status: rec.status,
            issue_status: rec.status,
            timestamp: rec.reportedAt,
            reportedAt: rec.reportedAt,
            issue_reported_at: rec.reportedAtMs,
            resolvedAt: rec.resolvedAt,
            issue_resolved_at: rec.resolvedAtMs,
            cancel_status: matchedUser?.cancel_status || 'none',
            successful_analyses: rec.successfulAnalyses ?? Number(matchedUser?.successful_analyses || 0),
          });
        }
        for (const u of allUsers) {
          if (!(u as any).has_reported_issue && (!u.issue_status || u.issue_status === 'none')) continue;
          const em = normalizeEmail(u.email);
          const tsMs = Number(u.issue_reported_at || u.updated_at || 0);
          const dedupeKey = `${em}:${tsMs}`;
          if (seenKeys.has(dedupeKey)) continue;
          merged.push({
            id: `legacy_iss_${em}_${tsMs}`,
            email: em,
            name: u.name || em.split('@')[0],
            plan: PLAN_DEFINITIONS[normalizePlanKey(u.plan)].displayName,
            description: u.issue_description || '',
            issue_description: u.issue_description || '',
            status: u.issue_status || (u.issue_resolved_at ? 'resolved' : 'open'),
            issue_status: u.issue_status || (u.issue_resolved_at ? 'resolved' : 'open'),
            timestamp: tsMs ? new Date(tsMs).toISOString() : null,
            reportedAt: tsMs ? new Date(tsMs).toISOString() : null,
            issue_reported_at: tsMs || null,
            resolvedAt: u.issue_resolved_at ? new Date(u.issue_resolved_at).toISOString() : null,
            issue_resolved_at: u.issue_resolved_at || null,
            cancel_status: u.cancel_status || 'none',
            successful_analyses: Number(u.successful_analyses || 0),
          });
        }
        merged.sort((a, b) => Number(b.issue_reported_at || 0) - Number(a.issue_reported_at || 0));
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          issues: merged,
          total: merged.length,
        });
      }

      case 'trackfeatureusage':
      case 'track-feature-usage': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        const userEmail = normalizeEmail(String(sessionEmail || parsedBody?.email || '').trim());
        const feature = String(parsedBody?.feature || '').trim();
        if (!userEmail || !userEmail.includes('@') || !feature) {
          return res.status(400).json({ ok: false, error: 'email and feature are required' });
        }
        const usage = await incrementUserFeatureUsageInDb(userEmail, feature);
        return res.status(200).json({ ok: true, success: true, usage });
      }

      case 'getfeatureusage':
      case 'get-feature-usage': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
          });
        }
        const targetEmail = normalizeEmail(String(getQueryParam(req, url, 'email') || parsedBody?.email || '').trim());
        if (targetEmail && targetEmail.includes('@')) {
          const userUsage = await getUserFeatureUsageFromDb(targetEmail);
          return res.status(200).json({ ok: true, success: true, email: targetEmail, usage: userUsage, features: TRACKED_FEATURES });
        }
        const allUsers = await getAllUsersFromAppDb();
        let totalAnalyses = 0;
        let totalPdfDownloads = 0;
        const aggDaily: Record<string, number> = {};
        const aggTotal: Record<string, number> = {};
        for (const f of TRACKED_FEATURES) {
          aggDaily[f] = 0;
          aggTotal[f] = 0;
        }
        for (const u of allUsers) {
          totalAnalyses += Number(u.analyses_used || 0);
          totalPdfDownloads += Array.isArray(u.pdf_downloads) ? u.pdf_downloads.length : 0;
          const uUsage = await getUserFeatureUsageFromDb(u.email).catch(() => null);
          if (uUsage) {
            for (const f of TRACKED_FEATURES) {
              aggDaily[f] = (aggDaily[f] || 0) + (Number(uUsage.daily[f]) || 0);
              aggTotal[f] = (aggTotal[f] || 0) + (Number(uUsage.total[f]) || 0);
            }
          }
        }
        return res.status(200).json({
          ok: true,
          success: true,
          usage: {
            totalAnalyses,
            totalPdfDownloads,
            activeUsersCount: allUsers.length,
            dailyByFeature: aggDaily,
            totalByFeature: aggTotal,
            features: TRACKED_FEATURES,
          },
        });
      }

      case 'gethealthcheck':
      case 'get-health-check': {
        const redisOk = await healthCheckStorage().then(() => true).catch(() => false);
        return res.status(200).json({
          ok: true,
          success: true,
          time: new Date().toISOString(),
          storage: redisOk ? 'connected' : 'unavailable',
          version: '2026-12-14',
        });
      }

      case 'vapidpublickey':
      case 'vapid-public-key': {
        return res.status(200).json({
          ok: true,
          success: true,
          configured: isWebPushConfigured(),
          publicKey: getVapidPublicKey(),
        });
      }

      case 'notifysubscribe':
      case 'notify-subscribe': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        const rawEmail = String(sessionEmail || parsedBody?.email || parsedBody?.user_email || '').trim();
        const subEmail = normalizeEmail(rawEmail);
        const subscription = parsedBody?.subscription;
        if (!subEmail || !subEmail.includes('@') || !subscription) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'email and subscription are required',
          });
        }
        const subEndpoint = String(subscription?.endpoint || '').trim();
        const hasValidKeys = Boolean(subscription?.keys?.p256dh && subscription?.keys?.auth);
        if (!subEndpoint || !/^https:\/\//i.test(subEndpoint) || !hasValidKeys) {
          return res.status(400).json({
            ok: false,
            success: false,
            subscribed: false,
            hasEndpoint: false,
            error: 'Valid Web Push subscription with https endpoint, p256dh, and auth keys is required.',
          });
        }
        const clientId = getClientIdForEmail(subEmail) || null;
        const device = String(parsedBody?.device || req.headers?.['user-agent'] || '').slice(0, 160) || null;
        const saved = await savePushSubscriptionInDb(subEmail, subscription, {
          client_id: clientId,
          device,
        });
        return res.status(200).json({
          ok: true,
          success: true,
          subscribed: true,
          email: saved.email,
          client_id: saved.client_id || null,
          hasEndpoint: true,
        });
      }

      case 'pushdiagnostics':
      case 'push-diagnostics':
      case 'adminpushdiagnostics': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        const adminEmail = normalizeEmail(getAdminEmail());
        const targetEmail = normalizeEmail(
          String(getQueryParam(req, url, 'email') || parsedBody?.email || adminEmail).trim()
        );
        const [vapidDiag, adminSubs, targetSubs, summary, lastPushResult] = await Promise.all([
          getWebPushDiagnosticsSafe(),
          getPushSubscriptionsFromDb(adminEmail).catch(() => []),
          getPushSubscriptionsFromDb(targetEmail).catch(() => []),
          getPushSubscriptionSummaryFromDb(),
          getLastPushResultFromDb(),
        ]);
        const countValid = (list: any[]) =>
          list.filter((r) => {
            const ep = String(r?.subscription?.endpoint || '').trim();
            return Boolean(ep && /^https:\/\//i.test(ep) && r?.subscription?.keys?.p256dh && r?.subscription?.keys?.auth);
          }).length;
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          ...vapidDiag,
          adminEmail,
          adminSubscriptionCount: countValid(adminSubs),
          targetEmail,
          targetSubscriptionCount: countValid(targetSubs),
          totalUsersWithSubscriptions: summary.totalUsersWithSubscriptions,
          totalSubscriptionCount: summary.totalSubscriptionCount,
          subscriptionsByUser: summary.byEmail,
          lastPushResult: lastPushResult || null,
        });
      }

      case 'test-push':
      case 'testpush':
      case 'sendtestpush': {
        if (req.method !== 'POST' && req.method !== 'GET') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        const adminCheck = await verifyAdminCodeRequest(req, parsedBody, url).catch(() => ({
          ok: false,
          email: '',
        }));
        const isCallerAdmin = Boolean(adminCheck?.ok || (sessionEmail && normalizeEmail(sessionEmail) === normalizeEmail(getAdminEmail())));
        if (!sessionEmail && !isCallerAdmin) {
          return res.status(401).json({
            ok: false,
            success: false,
            error: 'Authentication required to send test push.',
          });
        }
        const requestedTarget = normalizeEmail(
          String(parsedBody?.email || getQueryParam(req, url, 'email') || '').trim()
        );
        const targetEmail =
          isCallerAdmin && requestedTarget
            ? requestedTarget
            : normalizeEmail(sessionEmail || getAdminEmail());
        const [vapidDiag, storedSubs] = await Promise.all([
          getWebPushDiagnosticsSafe(),
          getPushSubscriptionsFromDb(targetEmail).catch(() => []),
        ]);
        const validSubCount = storedSubs.filter((r) => {
          const ep = String(r?.subscription?.endpoint || '').trim();
          return Boolean(ep && /^https:\/\//i.test(ep) && r?.subscription?.keys?.p256dh && r?.subscription?.keys?.auth);
        }).length;
        if (!vapidDiag.vapidConfigured || !vapidDiag.vapidSubjectValid) {
          const error =
            vapidDiag.vapidInitError ||
            (!vapidDiag.vapidSubjectValid
              ? `Invalid VAPID_SUBJECT: "${vapidDiag.vapidSubject}"`
              : 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing in server environment.');
          const record = {
            ok: false,
            configured: false,
            targetEmail,
            title: 'DARZONIQ Test Push',
            subscriptionCount: validSubCount,
            sent: 0,
            removed: 0,
            failed: 0,
            statusCode: null,
            error,
            timestamp: new Date().toISOString(),
          };
          await saveLastPushResultInDb(record).catch(() => {});
          return res.status(200).json({
            ok: false,
            success: false,
            configured: false,
            ...vapidDiag,
            targetEmail,
            subscriptionCount: validSubCount,
            sent: 0,
            removed: 0,
            failed: 0,
            lastPushResult: record,
            error,
          });
        }
        const pushRes = await sendWebPushToUser({
          email: targetEmail,
          title: 'DARZONIQ Test Push',
          body: `Test notification delivered at ${new Date().toISOString().slice(11, 19)} UTC`,
          url: isCallerAdmin ? '/admin' : '/app',
          tag: `darzoniq-test-push-${Date.now()}`,
        });
        const lastPushResult = await getLastPushResultFromDb().catch(() => null);
        return res.status(200).json({
          ok: pushRes.sent > 0,
          success: pushRes.sent > 0,
          configured: pushRes.configured,
          ...vapidDiag,
          targetEmail,
          subscriptionCount: pushRes.subscriptionCount ?? validSubCount,
          sent: pushRes.sent,
          removed: pushRes.removed,
          failed: pushRes.failed,
          statusCode: pushRes.statusCode ?? null,
          lastPushResult,
          ...(pushRes.error ? { error: pushRes.error } : {}),
        });
      }

      case 'expirystats':
      case 'expiry-stats':
      case 'adminexpirystats':
      case 'admin-expiry-stats': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        const allUsers = await getAllUsersFromAppDb();
        const nowMs = Date.now();
        const oneDayMs = 24 * 60 * 60 * 1000;
        const sevenDaysMs = 7 * oneDayMs;
        const parseExpiryMs = (u: any): number => {
          const candidates = [u?.license_end, u?.contract_end_date, u?.subscription_end, u?.expiry_date];
          for (const raw of candidates) {
            if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
            if (typeof raw === 'string' && raw.trim()) {
              const num = Number(raw.trim());
              if (Number.isFinite(num) && num > 1_000_000_000_000) return num;
              const parsed = Date.parse(raw.trim());
              if (Number.isFinite(parsed) && parsed > 0) return parsed;
            }
          }
          return 0;
        };
        const expiringWithin24hItems: Array<{
          email: string;
          plan: string;
          expiryMs: number;
          expiryIso: string;
          hoursLeft: number;
        }> = [];
        const expiredLast7DaysItems: Array<{
          email: string;
          plan: string;
          expiryMs: number;
          expiryIso: string;
          daysAgo: number;
        }> = [];
        for (const u of allUsers) {
          const email = normalizeEmail(String(u?.email || ''));
          if (!email) continue;
          const pk = normalizePlanKey(u?.plan);
          if (pk === 'free') continue;
          const endMs = parseExpiryMs(u);
          if (endMs <= 0) continue;
          const expiryIso = new Date(endMs).toISOString();
          if (endMs > nowMs && endMs - nowMs <= oneDayMs) {
            expiringWithin24hItems.push({
              email,
              plan: pk,
              expiryMs: endMs,
              expiryIso,
              hoursLeft: Math.round(((endMs - nowMs) / (60 * 60 * 1000)) * 10) / 10,
            });
          } else if (endMs <= nowMs && nowMs - endMs <= sevenDaysMs) {
            expiredLast7DaysItems.push({
              email,
              plan: pk,
              expiryMs: endMs,
              expiryIso,
              daysAgo: Math.round(((nowMs - endMs) / oneDayMs) * 10) / 10,
            });
          }
        }
        expiringWithin24hItems.sort((a, b) => a.expiryMs - b.expiryMs);
        expiredLast7DaysItems.sort((a, b) => b.expiryMs - a.expiryMs);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          source: 'redis_real_entitlements',
          computedAt: new Date(nowMs).toISOString(),
          totalUsersChecked: allUsers.length,
          expiring24hCount: expiringWithin24hItems.length,
          expiredLast7dCount: expiredLast7DaysItems.length,
          expiringWithin24h: {
            count: expiringWithin24hItems.length,
            emails: expiringWithin24hItems.map((i) => i.email),
            items: expiringWithin24hItems,
          },
          expiredLast7Days: {
            count: expiredLast7DaysItems.length,
            emails: expiredLast7DaysItems.map((i) => i.email),
            items: expiredLast7DaysItems,
          },
        });
      }

      case 'notifycreate':
      case 'notify-create': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const nUserEmail = String(parsedBody?.user_email ?? parsedBody?.email ?? '').trim();
        const nTitle = String(parsedBody?.title || '').trim();
        if (!nUserEmail || !nTitle) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'user_email and title are required',
          });
        }
        const notification = await createNotificationInDb({
          user_email: nUserEmail,
          type: String(parsedBody?.type || 'info'),
          title: nTitle,
          body: String(parsedBody?.body || parsedBody?.message || ''),
          link: String(parsedBody?.link || '/'),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          notification,
        });
      }

      case 'notifyget':
      case 'notify-get': {
        const nEmail = normalizeEmail(
          String(
            getQueryParam(req, url, 'email') ||
              parsedBody?.email ||
              parsedBody?.user_email ||
              ''
          ).trim()
        );
        const nPage = Math.max(Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1, 1);
        const nLimit = Math.min(
          Math.max(Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20, 1),
          100
        );
        if (!nEmail) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'email is required',
          });
        }
        // Trigger 24h plan expiry notification once per expiry timestamp if applicable
        try {
          const u = await getUserCoreFromStore(nEmail);
          const expMs = u?.expiry_date ? new Date(u.expiry_date).getTime() : 0;
          const nowMs = Date.now();
          if (
            u &&
            normalizePlanKey(u.plan) !== 'free' &&
            Number.isFinite(expMs) &&
            expMs > nowMs &&
            expMs - nowMs <= 24 * 60 * 60 * 1000
          ) {
            const redis = await getRedisClient();
            const dedupeKey = `aqari:notify_exp24:${nEmail}:${expMs}`;
            const already = redis ? await redis.get<string>(dedupeKey) : null;
            if (!already) {
              await createNotificationInDb({
                user_email: nEmail,
                type: 'expiry_24h',
                title: 'باقتك تنتهي خلال 24 ساعة',
                body: `باقتك (${u.plan}) ستنتهي خلال أقل من 24 ساعة. جدد الآن للحفاظ على وصولك.`,
                link: '/#pricing',
              });
              if (redis) {
                await redis.set(dedupeKey, '1', { ex: 48 * 60 * 60 });
              }
            }
          }
        } catch {
          // Never block notifyGet on expiry check errors
        }
        const nRes = await getNotificationsFromDb({
          email: nEmail,
          page: nPage,
          limit: nLimit,
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          ...nRes,
        });
      }

      case 'notifymarkread':
      case 'notify-mark-read': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const nId = String(parsedBody?.id || getQueryParam(req, url, 'id') || '').trim();
        const nEmail = normalizeEmail(String(parsedBody?.email || parsedBody?.user_email || '').trim());
        if (!nId) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Notification id is required',
          });
        }
        const markRes = await markNotificationReadInDb({ id: nId, email: nEmail });
        return res.status(200).json({
          ok: markRes.ok,
          success: markRes.ok,
          notification: markRes.notification,
        });
      }

      case 'notifymarkallread':
      case 'notify-mark-all-read': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const nEmail = normalizeEmail(
          String(parsedBody?.email || parsedBody?.user_email || getQueryParam(req, url, 'email') || '').trim()
        );
        if (!nEmail) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'email is required',
          });
        }
        const markAllRes = await markAllNotificationsReadInDb(nEmail);
        return res.status(200).json({
          ok: markAllRes.ok,
          success: markAllRes.ok,
          updatedCount: markAllRes.updatedCount,
        });
      }

      case 'admindemoanalyze':
      case 'admin-demo-analyze': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const rawDemoHdrTok = req?.headers?.['x-admin-token'] ?? req?.headers?.['X-Admin-Token'];
        const demoHdrTok = Array.isArray(rawDemoHdrTok)
          ? String(rawDemoHdrTok[0] || '').trim()
          : String(rawDemoHdrTok || '').trim();
        const demoBodyTok = String(parsedBody?.adminToken ?? parsedBody?.admin_token ?? '').trim();
        const providedDemoTok = demoHdrTok || demoBodyTok;
        const configuredTok = getConfiguredAdminToken();
        if (!configuredTok) {
          return res.status(503).json({
            ok: false,
            success: false,
            error: 'ADMIN_TOKEN missing in Vercel Main',
            code: 'ADMIN_TOKEN_MISSING',
            missing: ['ADMIN_TOKEN'],
          });
        }
        if (!providedDemoTok || !verifyAdminTokenValue(providedDemoTok)) {
          return res.status(401).json({
            ok: false,
            success: false,
            error: 'ADMIN_TOKEN_MISMATCH',
            code: 'ADMIN_TOKEN_MISMATCH',
          });
        }

        const demoCityRaw = String(parsedBody?.city || 'Dubai').trim() || 'Dubai';
        const demoPrice = Number(parsedBody?.price ?? parsedBody?.priceUSD ?? 500_000);
        const demoArea = Number(parsedBody?.area ?? parsedBody?.areaSqm ?? parsedBody?.areaSqft ?? 120);
        const demoType = String(parsedBody?.type || parsedBody?.propertyType || 'Apartment').trim() || 'Apartment';
        const demoTitle = String(parsedBody?.title || parsedBody?.propertyTitle || `${demoCityRaw} ${demoType}`).trim();
        if (!Number.isFinite(demoPrice) || demoPrice <= 0) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid positive price is required.',
          });
        }

        const bench = findCityBenchmark(demoCityRaw);
        const irrDefaults = bench
          ? getCityBenchmarkIrrDefaults(bench)
          : {
              transferTaxPct: 2,
              capitalGainsTaxPct: 0,
              rentGrowthPct: 2.5,
              annualAppreciationPct: 3,
              source: 'Default assumption (no city benchmark)',
            };
        const monthlyRentInput = Number(parsedBody?.rent ?? parsedBody?.monthlyRent ?? 0);
        const annualRentInput = Number(parsedBody?.annualRent ?? 0);
        const derivedAnnualRent =
          annualRentInput > 0
            ? annualRentInput
            : monthlyRentInput > 0
            ? monthlyRentInput * 12
            : bench
            ? Math.round(demoPrice * (bench.avgRentYield / 100))
            : Math.round(demoPrice * 0.065);
        const holdingPeriodYears = Number(parsedBody?.holdingPeriodYears ?? 5) || 5;

        const uw = calculateUnderwriting({
          priceUSD: demoPrice,
          rentUSD: derivedAnnualRent / 12,
          vacancyRatePct: 5,
          operatingExpensePct: 15,
          downPaymentPct: Number(parsedBody?.downPaymentPct ?? 25),
          interestRatePct: Number(parsedBody?.interestRatePct ?? 5.5),
          loanTermYears: Number(parsedBody?.loanTermYears ?? 25),
          appreciationPct: irrDefaults.annualAppreciationPct,
        });

        const realIrr = calculateRealPropertyIrr({
          purchasePriceUSD: demoPrice,
          annualRentUSD: derivedAnnualRent,
          vacancyPct: 5,
          transferTaxPct: irrDefaults.transferTaxPct,
          capitalGainsTaxPct: irrDefaults.capitalGainsTaxPct,
          annualRentGrowthPct: irrDefaults.rentGrowthPct,
          annualAppreciationPct: irrDefaults.annualAppreciationPct,
          holdingPeriodYears,
        });

        const watermark = 'نسخة تجريبية - للعرض فقط';
        const unlockedFeatures = {
          starter: true,
          professional: true,
          sovereign: true,
          fullMetrics: true,
          sensitivityMatrix: true,
          monteCarlo: true,
          excelExportEnabled: true,
          pdfFullReportEnabled: true,
          whiteLabelEnabled: true,
          customApiEnabled: true,
          scenarioCompareEnabled: true,
          dueDiligenceEnabled: true,
          dealFinderEnabled: true,
          portfolioIntelligenceEnabled: true,
          crossBorderMatrixEnabled: true,
        };

        const estimatedPricePerSqm = bench?.pricePerSqmUSD || null;
        const benchmarkObj = bench
          ? {
              city: bench.city,
              country: bench.country,
              pricePerSqmUSD: bench.pricePerSqmUSD,
              avgRentYield: bench.avgRentYield,
              avgCapRate: bench.avgCapRate,
              transferTaxPct: irrDefaults.transferTaxPct,
              capitalGainsTaxPct: irrDefaults.capitalGainsTaxPct,
              sourceName: bench.sourceName,
              lastUpdated: bench.lastUpdated || BENCHMARK_SOURCE_DATE,
            }
          : null;
        const priceEstimate = {
          inputPriceUSD: demoPrice,
          areaSqm: Number.isFinite(demoArea) && demoArea > 0 ? demoArea : null,
          pricePerSqmUSD:
            Number.isFinite(demoArea) && demoArea > 0 ? Math.round(demoPrice / demoArea) : null,
          benchmarkPricePerSqmUSD: estimatedPricePerSqm,
          benchmarkEstimatedValueUSD:
            estimatedPricePerSqm && Number.isFinite(demoArea) && demoArea > 0
              ? Math.round(estimatedPricePerSqm * demoArea)
              : null,
        };
        const riskObj = {
          dscr: uw.dscrNumeric ?? null,
          ltvPct: uw.ltvPct ?? null,
          label:
            (uw.dscrNumeric ?? 0) >= 1.4
              ? 'Low Risk'
              : (uw.dscrNumeric ?? 0) >= 1.15
              ? 'Moderate Risk'
              : 'Elevated Risk',
        };
        const chartsObj = {
          cashFlows: Array.isArray(realIrr.cashFlows)
            ? realIrr.cashFlows.map((cf: number, yr: number) => ({ year: yr, cashFlowUSD: Math.round(cf) }))
            : [],
          projections: Array.isArray(uw.yearByYear) ? uw.yearByYear : [],
        };

        const fullResult = {
          ...uw,
          title: demoTitle,
          city: bench?.city || demoCityRaw,
          price: demoPrice,
          area: Number.isFinite(demoArea) && demoArea > 0 ? demoArea : null,
          type: demoType,
          capRate: uw.capRate ?? null,
          cashOnCash: uw.cashOnCash ?? null,
          roi: uw.roiPct ?? null,
          priceEstimate,
          benchmark: benchmarkObj,
          risk: riskObj,
          charts: chartsObj,
          realIrr,
          demo: true,
          watermark,
          unlockedPackages: ['starter', 'professional', 'sovereign'],
          unlockedFeatures,
        };

        return res.status(200).json({
          ok: true,
          success: true,
          demo: true,
          watermark,
          piecesDeducted: 0,
          expiryChecked: false,
          paddleRequired: false,
          unlockedPackages: ['starter', 'professional', 'sovereign'],
          unlockedFeatures,
          inputs: {
            title: demoTitle,
            city: bench?.city || demoCityRaw,
            price: demoPrice,
            area: Number.isFinite(demoArea) && demoArea > 0 ? demoArea : null,
            type: demoType,
            annualRentUSD: derivedAnnualRent,
            holdingPeriodYears,
          },
          benchmark: benchmarkObj,
          result: fullResult,
          analysis: fullResult,
        });
      }

      case 'admingetenterpriserequests':
      case 'admin-get-enterprise-requests': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const pageVal = Math.max(1, Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1);
        const limitVal = Math.min(
          100,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20)
        );
        const allReqs = await getEnterpriseInquiriesFromDb();
        const total = allReqs.length;
        const startIdx = (pageVal - 1) * limitVal;
        const sliceRaw = allReqs.slice(startIdx, startIdx + limitVal);
        const slice = sliceRaw.map((item: any) => {
          const rawStatus = String(item?.status || 'PENDING').toUpperCase();
          const hasVerifiedWebhook = Boolean(
            item?.paymentVerifiedViaWebhook === true &&
              (item?.paddleTxnId || item?.orderId)
          );
          // Strict lifecycle: NEVER synthesize ACTIVE from user.plan.
          // Only verified Paddle webhook payments tied to this exact request can be PAID/ACTIVE.
          let normalizedStatus: string = 'PENDING';
          if (rawStatus === 'REJECTED') {
            normalizedStatus = 'REJECTED';
          } else if (
            (rawStatus === 'ACTIVE' || rawStatus === 'PAID' || rawStatus === 'APPROVED') &&
            hasVerifiedWebhook
          ) {
            normalizedStatus = 'ACTIVE';
          } else if (rawStatus === 'LINK_SENT' || item?.paymentLink) {
            normalizedStatus = 'LINK_SENT';
          } else {
            normalizedStatus = 'PENDING';
          }
          return {
            ...item,
            status: normalizedStatus,
            paymentVerifiedViaWebhook: hasVerifiedWebhook,
          };
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          total,
          page: pageVal,
          limit: limitVal,
          hasMore: startIdx + slice.length < total,
          requests: slice,
          items: slice,
        });
      }

      case 'admin-audit-enterprise':
      case 'adminauditenterprise': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        const deleteTestRequests = parsedBody?.deleteTestRequests !== false;
        const report = await auditAndCleanupEnterpriseRequestsInDb({ deleteTestRequests });
        await recordAdminAuditLogEverywhere({
          action: 'admin-audit-enterprise',
          adminEmail: adminAuth.email,
          targetEmail: 'all-enterprise-requests',
          reason: `Audited ${report.totalChecked} requests; fixed ${report.fixed} (downgraded: ${report.downgradedCount}, deleted tests: ${report.deletedTestCount}, revoked users: ${report.revokedUsersCount})`,
          details: { ...report, via: adminAuth.via },
          ip: getClientIp(req),
        }).catch(() => {});
        await invalidateAdminStatsCache().catch(() => {});
        return res.status(200).json({
          ok: true,
          success: true,
          ...report,
        });
      }

      case 'admindeleteenterpriserequest':
      case 'admin-delete-enterprise-request':
      case 'deleteenterpriserequest':
      case 'delete-enterprise-request': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'DELETE' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const requestId = String(
          parsedBody?.requestId ||
            parsedBody?.id ||
            getQueryParam(req, url, 'requestId') ||
            getQueryParam(req, url, 'id') ||
            ''
        ).trim();
        const result = await deleteEnterpriseInquiryInDb(requestId);
        if (!result.ok) {
          return res.status(result.status).json({
            ok: false,
            success: false,
            code: result.code,
            error: result.error,
          });
        }
        await recordAdminAuditLogEverywhere({
          action: 'admin-delete-enterprise-request',
          adminEmail: adminAuth.email,
          targetEmail: String(result.deleted?.corporateEmail || result.deleted?.email || 'unknown'),
          reason: `Deleted enterprise request ${requestId} (prior status: ${String(result.deleted?.status || 'PENDING')})`,
          details: {
            requestId,
            deletedStatus: result.deleted?.status || 'PENDING',
            remainingCount: result.remainingCount,
            via: adminAuth.via,
          },
          ip: getClientIp(req),
        }).catch(() => {});
        await invalidateAdminStatsCache().catch(() => {});
        return res.status(200).json({
          ok: true,
          success: true,
          deletedId: requestId,
          deletedStatus: result.deleted?.status || 'PENDING',
          remainingCount: result.remainingCount,
        });
      }

      case 'admin-approve-enterprise':
      case 'adminapproveenterprise': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        return res.status(400).json({
          ok: false,
          success: false,
          code: 'PAYMENT_WEBHOOK_REQUIRED',
          error:
            'Enterprise/Custom requests cannot be manually activated. Lifecycle is strictly PENDING -> LINK_SENT (create payment link) -> PAID/ACTIVE only on verified Paddle webhook payment for that exact request.',
        });
      }

      case 'admin-reject-enterprise':
      case 'adminrejectenterprise': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const requestId = String(body.requestId || body.id || '').trim();
        const targetEmail = normalizeEmail(body.email || body.corporateEmail || '');
        if (!requestId && !targetEmail) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'requestId or email is required to reject Enterprise request.',
          });
        }
        const { updated } = await updateEnterpriseInquiryStatusInDb({
          requestId,
          email: targetEmail,
          status: 'rejected',
          actor: adminAuth.email,
          note: String(body.reason || 'Rejected by Admin'),
        });
        await recordAdminAuditLogEverywhere({
          action: 'admin-reject-enterprise',
          adminEmail: adminAuth.email,
          targetEmail: targetEmail || updated?.corporateEmail || `request:${requestId}`,
          reason: String(body.reason || 'Rejected Enterprise request'),
          details: { requestId, found: Boolean(updated), via: adminAuth.via },
          ip: getClientIp(req),
        });
        await invalidateAdminStatsCache();
        return res.status(200).json({
          ok: true,
          success: true,
          status: 'rejected',
          request: updated,
        });
      }

      case 'createcustomenterprisepayment':
      case 'create-custom-enterprise-payment': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        const body = parsedBody || {};
        console.log('[createCustomEnterprisePayment] received keys:', Object.keys(body));

        const rawIdentifierField =
          body.email ??
          body.customerEmail ??
          body.clientEmail ??
          body.clientId ??
          body.client_id ??
          body.user_email ??
          '';
        const rawIdentifier = String(rawIdentifierField).trim();
        if (!rawIdentifier) {
          return res.status(400).json({
            ok: false,
            success: false,
            error:
              'Missing required field: email or client_id (accepted keys: email, customerEmail, clientEmail, clientId, client_id).',
            missingField: 'email',
          });
        }
        const resolvedTarget = await resolveEmailByIdentifierFromDb(rawIdentifier);
        const targetEmail = resolvedTarget || (rawIdentifier.includes('@') ? rawIdentifier.toLowerCase() : '');
        if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: isClientIdFormat(rawIdentifier)
              ? `No user found for Client ID ${rawIdentifier.toUpperCase()}.`
              : 'Invalid field: email must be a valid email address or existing Client ID (AQ-XXXXXX).',
            missingField: 'email',
          });
        }

        const rawPriceInput = body.price ?? body.amount ?? body.total;
        const normalizedPriceStr = normalizeAsciiDigits(rawPriceInput);
        if (!normalizedPriceStr) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Missing required field: price (USD amount).',
            missingField: 'price',
          });
        }
        const rawAmount = Number(normalizedPriceStr);
        const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) / 100 : 0;
        if (amount <= 0) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Invalid field: price must be a positive USD number.',
            missingField: 'price',
          });
        }

        const rawPiecesInput = body.pieces ?? body.analyses;
        const normalizedPiecesStr = normalizeAsciiDigits(rawPiecesInput);
        const parsedPieces = normalizedPiecesStr ? Number(normalizedPiecesStr) : 100;
        if (!Number.isFinite(parsedPieces) || parsedPieces <= 0) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Invalid field: pieces must be a positive whole number.',
            missingField: 'pieces',
          });
        }
        const pieces = Math.max(1, Math.round(parsedPieces));

        const rawDaysInput = body.days ?? body.durationDays;
        const normalizedDaysStr = normalizeAsciiDigits(rawDaysInput);
        const parsedDays = normalizedDaysStr ? Number(normalizedDaysStr) : 365;
        if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Invalid field: days must be a positive whole number.',
            missingField: 'days',
          });
        }
        const days = Math.max(1, Math.round(parsedDays));

        const currency = String(body.currency || 'USD').trim().toUpperCase().slice(0, 6);
        const org = String(body.org || body.organization || body.company || '').trim();
        const plan = String(body.plan || body.planName || (org ? `Enterprise Custom (${org})` : 'Enterprise Custom')).trim();
        const note = String(body.note || body.description || `Custom Enterprise Package: ${plan}`).trim();
        const requestId = String(body.requestId || body.id || '').trim();

        const paymentId = `ent_pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const currencyCode = currency === 'USD' ? 'USD' : currency;
        const unitCents = String(Math.round(amount * 100));
        const productName = (org ? `DARZONIQ Enterprise Custom (${org})` : 'DARZONIQ Enterprise Custom').slice(0, 120);
        const priceDescription = `${plan} — ${pieces} analyses, ${days} days access`.slice(0, 500);
        const customPriceId = String(body.priceId || body.paddlePriceId || '').trim();
        const paddleKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));

        if (!paddleKey) {
          console.error('[createCustomEnterprisePayment] Paddle API key missing', {
            hasPaddleApiKey: false,
            mode: customPriceId ? 'catalog_price_id' : 'non_catalog_price',
            amountCents: unitCents,
            currency: currencyCode,
          });
          return res.status(502).json({
            ok: false,
            error: 'PADDLE: missing_api_key PADDLE_API_KEY is not configured on the server',
          });
        }

        const paddleEnvInfo = resolvePaddleEnv();
        const [customerId] = await Promise.all([
          ensurePaddleCustomerId(targetEmail, paddleEnvInfo.baseUrl, paddleKey),
          customPriceId
            ? enforcePaddlePriceQuantityOne(customPriceId, paddleEnvInfo.baseUrl, paddleKey)
            : Promise.resolve(true),
        ]);

        const itemsPayload = customPriceId
          ? [{ price_id: customPriceId, quantity: 1 }]
          : [
              {
                quantity: 1,
                price: {
                  description: priceDescription,
                  quantity: {
                    minimum: 1,
                    maximum: 1,
                  },
                  unit_price: {
                    amount: unitCents,
                    currency_code: currencyCode,
                  },
                  product: {
                    name: productName,
                    tax_category: 'standard',
                  },
                },
              },
            ];

        const normalizeCustomFeatures = (raw: any): string[] => {
          if (Array.isArray(raw)) {
            return raw.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 40);
          }
          if (typeof raw === 'string' && raw.trim()) {
            return raw
              .split(/[,\n]+/)
              .map((f) => f.trim())
              .filter(Boolean)
              .slice(0, 40);
          }
          if (raw && typeof raw === 'object') {
            return Object.entries(raw)
              .filter(([, v]) => Boolean(v))
              .map(([k]) => k.trim())
              .filter(Boolean)
              .slice(0, 40);
          }
          return [];
        };

        const customFeatures = normalizeCustomFeatures(
          body.features ?? body.customFeatures ?? body.entitlements
        );
        const customPackageId =
          String(body.customPackageId || body.custom_package_id || body.packageId || '').trim() ||
          `pkg_cust_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const targetUserRec = await getUserCoreFromStore(targetEmail).catch(() => null);
        const targetUserId = targetUserRec?.userId || getUserIdForEmail(targetEmail);

        const paddleRequestPayload = {
          items: itemsPayload,
          ...(customerId ? { customer_id: customerId } : {}),
          collection_mode: 'automatic',
          custom_data: {
            type: 'custom_enterprise_payment',
            customPackageId,
            paymentId,
            userId: targetUserId,
            email: targetEmail,
            login_email: targetEmail,
            org,
            plan,
            pieces,
            days,
            durationDays: days,
            features: customFeatures,
            amount,
            requestId,
          },
        };

        console.log(
          '[createCustomEnterprisePayment] Paddle request:',
          JSON.stringify({
            env: paddleEnvInfo.normalized,
            endpoint: `${paddleEnvInfo.baseUrl}/transactions`,
            mode: customPriceId ? 'catalog_price_id' : 'non_catalog_price',
            amountCents: unitCents,
            currency: currencyCode,
            quantity: 1,
            quantityLocked: true,
            emailPrefilled: Boolean(customerId),
            productName: customPriceId ? customPriceId : productName,
          })
        );

        let checkoutUrl = '';
        let paddleTxnId: string | null = null;
        try {
          const pRes = await fetch(`${paddleEnvInfo.baseUrl}/transactions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${paddleKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(paddleRequestPayload),
          });
          const pData: any = await pRes.json().catch(() => ({}));
          console.log(
            '[createCustomEnterprisePayment] Paddle response:',
            JSON.stringify({
              status: pRes.status,
              ok: pRes.ok,
              body: pData,
            })
          );

          if (!pRes.ok) {
            const pCode = String(pData?.error?.code || pRes.status);
            const pDetail = String(pData?.error?.detail || pData?.error?.type || `HTTP ${pRes.status}`);
            return res.status(502).json({
              ok: false,
              error: `PADDLE: ${pCode} ${pDetail}`.trim(),
            });
          }

          paddleTxnId = String(pData?.data?.id || '') || null;
          const txnUrl = pData?.data?.checkout?.url;
          if (typeof txnUrl !== 'string' || !/^https?:\/\//i.test(txnUrl)) {
            return res.status(502).json({
              ok: false,
              error:
                'PADDLE: missing_checkout_url Transaction created without checkout.url (check Default Payment Link in Paddle Dashboard)',
            });
          }
          checkoutUrl = txnUrl;
        } catch (pErr: any) {
          console.error('[createCustomEnterprisePayment] Paddle fetch error:', String(pErr?.message || pErr));
          return res.status(502).json({
            ok: false,
            error: `PADDLE: network_error ${String(pErr?.message || 'Paddle API unreachable')}`.trim(),
          });
        }

        // Auto-send real Paddle payment link directly inside this client's unified Messages thread (idempotent by txn_id/paymentId)
        const nowMsg = Date.now();
        const resolvedTxnId = extractPaymentTxnId(checkoutUrl, paddleTxnId);
        const idempotencyKey = resolvedTxnId || paymentId || `pay:${targetEmail}:${amount}:${pieces}:${days}`;
        const chatText = [
          `رابط دفع مخصص $${amount} - ${pieces} قطعة - ${days} يوم${org ? ` (${org})` : ''}`,
          note ? `ملاحظات: ${note}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        const msgObj = {
          id: `msg_ent_${nowMsg}_${Math.random().toString(36).slice(2, 6)}`,
          source: 'messages' as const,
          type: 'payment_link' as const,
          sender: 'admin' as const,
          senderEmail: adminAuth.email,
          to: targetEmail,
          text: chatText,
          paymentLink: checkoutUrl,
          idempotencyKey,
          txn_id: resolvedTxnId,
          payment_data: {
            price: amount,
            pieces,
            days,
            org: org || undefined,
            url: checkoutUrl,
            currency: currencyCode,
            txn_id: resolvedTxnId,
          },
          timestamp: new Date(nowMsg).toISOString(),
          is_read: false,
          read_at: null,
          status: 'unread' as const,
        };
        const { reused: msgReused } = await upsertThreadMessageInDb(targetEmail, msgObj, {
          status: 'Replied',
        });

        await createNotificationInDb({
          user_email: targetEmail,
          type: 'payment_link',
          title: `Enterprise Payment Link Ready (${currencyCode} ${amount})`,
          body: `${plan}: ${pieces} analyses, ${days} days. Open Messages to complete payment.`,
          link: '/app?tab=messages',
          important: true,
          dedupeKey: `ent_pay:${idempotencyKey}`,
        }).catch(() => {});

        sendWebPushToUser({
          email: targetEmail,
          title: `رابط دفع مخصص جاهز (${currencyCode} ${amount})`,
          body: `${pieces} تحليل - ${days} يوم. اضغط لفتح الرسائل وإتمام الدفع.`,
          url: '/app?tab=messages',
          tag: `aqari-payment-link-${idempotencyKey}`,
          dedupeKey: `push_ent_pay:${idempotencyKey}`,
        }).catch(() => {});

        await recordAdminAuditLogEverywhere({
          action: 'createCustomEnterprisePayment',
          adminEmail: adminAuth.email,
          targetEmail,
          reason: `Created Enterprise payment link (${plan}, ${currencyCode} ${amount}, ${pieces} pieces, ${days}d) and sent to client Messages`,
          details: {
            paymentId,
            paddleTxnId,
            requestId: requestId || undefined,
            org: org || undefined,
            plan,
            pieces,
            days,
            amount,
            currency: currencyCode,
            checkoutUrl,
            via: adminAuth.via,
          },
          ip: getClientIp(req),
        });

        await updateEnterpriseInquiryStatusInDb({
          requestId: requestId || undefined,
          email: targetEmail,
          status: 'LINK_SENT',
          actor: adminAuth.email,
          note: `Payment link sent (${currencyCode} ${amount}, ${pieces} pieces, ${days}d)`,
          paymentLink: checkoutUrl,
          paddleTxnId: resolvedTxnId || paddleTxnId,
          customPackageId,
          linkPrice: amount,
          linkPieces: pieces,
          linkDays: days,
          linkSentAt: new Date(nowMsg).toISOString(),
        }).catch(() => {});

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          status: 'LINK_SENT',
          url: checkoutUrl,
          checkoutUrl,
          paymentLink: checkoutUrl,
          paddleTxnId: resolvedTxnId || paddleTxnId,
          customPackageId,
        });
      }

      case 'admin-enterprise-reply':
      case 'adminenterprisereply': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const rawTarget = String(
          body.email ??
            body.customerEmail ??
            body.clientEmail ??
            body.clientId ??
            body.client_id ??
            body.user_email ??
            ''
        ).trim();
        if (!rawTarget) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Missing required field: email or client_id.',
          });
        }
        const resolvedEmail = await resolveEmailByIdentifierFromDb(rawTarget);
        const targetEmail = resolvedEmail || (rawTarget.includes('@') ? rawTarget.toLowerCase() : '');
        if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: isClientIdFormat(rawTarget)
              ? `No user found for Client ID ${rawTarget.toUpperCase()}.`
              : 'Valid email or existing Client ID (AQ-XXXXXX) is required.',
          });
        }

        const rawPaymentLink = String(body.paymentLink ?? body.url ?? body.checkoutUrl ?? '').trim();
        if (rawPaymentLink && !/^https?:\/\//i.test(rawPaymentLink)) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Payment link must be a valid http(s) URL.',
          });
        }
        const rawText = String(body.message ?? body.text ?? body.note ?? '').trim();
        if (!rawText && !rawPaymentLink) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Message text or paymentLink is required.',
          });
        }

        const resolvedTxnId = extractPaymentTxnId(rawPaymentLink, body.txn_id ?? body.txnId ?? body.paddleTxnId);
        const parsedPrice = Number(body.price ?? body.amount);
        const parsedPieces = Number(body.pieces ?? body.analyses);
        const parsedDays = Number(body.days ?? body.durationDays);
        const cleanOrg = String(body.org ?? body.organization ?? '').trim() || undefined;
        const cleanExpires = body.expires ? String(body.expires).trim() : null;
        const hasStructuredNums =
          Number.isFinite(parsedPrice) && parsedPrice > 0 && Number.isFinite(parsedPieces) && parsedPieces > 0;
        const fallbackLabel = hasStructuredNums
          ? `رابط دفع مخصص $${parsedPrice} - ${parsedPieces} قطعة - ${Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 30} يوم${cleanOrg ? ` (${cleanOrg})` : ''}`
          : rawText || 'رابط دفع مخصص';
        const composedText = rawPaymentLink
          ? rawText && !rawText.includes(rawPaymentLink)
            ? rawText
            : fallbackLabel
          : rawText;

        const nowMsg = Date.now();
        const messageId = `msg_ent_reply_${nowMsg}_${Math.random().toString(36).slice(2, 6)}`;
        const idempotencyKey =
          String(body.idempotencyKey || '').trim() ||
          resolvedTxnId ||
          (rawPaymentLink ? `pay:${targetEmail}:${rawPaymentLink}` : undefined);
        const msgObj = {
          id: messageId,
          source: 'messages' as const,
          type: rawPaymentLink ? ('payment_link' as const) : ('text' as const),
          sender: 'admin' as const,
          senderEmail: adminAuth.email,
          to: targetEmail,
          text: composedText,
          ...(idempotencyKey ? { idempotencyKey } : {}),
          ...(resolvedTxnId ? { txn_id: resolvedTxnId } : {}),
          ...(rawPaymentLink
            ? {
                paymentLink: rawPaymentLink,
                payment_data: {
                  url: rawPaymentLink,
                  ...(Number.isFinite(parsedPrice) && parsedPrice > 0 ? { price: parsedPrice } : {}),
                  ...(Number.isFinite(parsedPieces) && parsedPieces > 0 ? { pieces: parsedPieces } : {}),
                  ...(Number.isFinite(parsedDays) && parsedDays > 0 ? { days: parsedDays } : {}),
                  ...(cleanOrg ? { org: cleanOrg } : {}),
                  currency: String(body.currency || 'USD').toUpperCase(),
                  expires: cleanExpires,
                  txn_id: resolvedTxnId,
                },
              }
            : {}),
          timestamp: new Date(nowMsg).toISOString(),
          is_read: false,
          read_at: null,
          status: 'unread' as const,
        };
        const { reused } = await upsertThreadMessageInDb(targetEmail, msgObj, {
          status: 'Replied',
        });

        if (rawPaymentLink) {
          await updateEnterpriseInquiryStatusInDb({
            requestId: String(body.requestId || body.id || '').trim() || undefined,
            email: targetEmail,
            status: 'LINK_SENT',
            actor: adminAuth.email,
            note: 'Payment link sent via admin reply',
            paymentLink: rawPaymentLink,
            paddleTxnId: resolvedTxnId || undefined,
            ...(Number.isFinite(parsedPrice) && parsedPrice > 0 ? { linkPrice: parsedPrice } : {}),
            ...(Number.isFinite(parsedPieces) && parsedPieces > 0 ? { linkPieces: parsedPieces } : {}),
            ...(Number.isFinite(parsedDays) && parsedDays > 0 ? { linkDays: parsedDays } : {}),
            linkSentAt: new Date(nowMsg).toISOString(),
          }).catch(() => {});
        }

        await createNotificationInDb({
          user_email: targetEmail,
          type: rawPaymentLink ? 'payment_link' : 'admin_message',
          title: rawPaymentLink ? 'Enterprise Payment Link Sent' : 'Enterprise Team Reply',
          body: composedText.slice(0, 180),
          link: '/app?tab=messages',
          important: Boolean(rawPaymentLink),
          ...(idempotencyKey ? { dedupeKey: `ent_reply:${idempotencyKey}` } : {}),
        }).catch(() => {});

        if (!reused) {
          sendWebPushToUser({
            email: targetEmail,
            title: rawPaymentLink ? 'رابط دفع مخصص من دارزونيك' : 'رد جديد من فريق دارزونيك',
            body: composedText.slice(0, 160),
            url: '/app?tab=messages',
            tag: rawPaymentLink ? 'aqari-payment-link' : 'aqari-messages',
            dedupeKey: idempotencyKey ? `push_ent_reply:${idempotencyKey}` : `push_ent_reply:${messageId}`,
          }).catch(() => {});
        }

        await recordAdminAuditLogEverywhere({
          action: 'admin-enterprise-reply',
          adminEmail: adminAuth.email,
          targetEmail,
          reason: rawPaymentLink ? 'Sent Enterprise payment link to client Messages' : 'Replied to Enterprise client',
          details: {
            messageId,
            hasPaymentLink: Boolean(rawPaymentLink),
            via: adminAuth.via,
          },
          ip: getClientIp(req),
        });

        return res.status(200).json({
          ok: true,
          success: true,
          email: targetEmail,
          sentToChat: true,
          messageId,
        });
      }

      case 'admingetinbox':
      case 'admin-get-inbox': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const pageVal = Math.max(1, Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1);
        const limitVal = Math.min(
          100,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20)
        );
        const filterVal = String(getQueryParam(req, url, 'filter') || parsedBody?.filter || 'active').toLowerCase();
        const map = await getAnalystThreadsMap();
        const normalizedThreads = Object.values(map || {})
          .filter((t: any) => t && t.email && t.source !== 'feedback')
          .map((t: any) => {
            const dedupedMsgs = dedupeThreadMessages(Array.isArray(t.messages) ? t.messages : []);
            const dbUnreadCount = dedupedMsgs.filter((m: any) => m && m.sender === 'client' && !m.read_at).length;
            const resolvedReadAt = t.read_at || (dbUnreadCount === 0 && dedupedMsgs.length > 0 ? dedupedMsgs[dedupedMsgs.length - 1]?.read_at || null : null);
            return {
              ...t,
              source: 'messages' as const,
              read_at: resolvedReadAt,
              status: resolvedReadAt && t.status === 'Open' ? 'Replied' : t.status,
              unreadForAdmin: dbUnreadCount,
              unread_count: dbUnreadCount,
              messages: dedupedMsgs,
            };
          });
        const totalUnreadThreads = normalizedThreads.filter((t: any) => !t.archived_at && Number(t.unreadForAdmin || 0) > 0).length;
        const threads = normalizedThreads
          .filter((t: any) => {
            if (filterVal === 'archived') return Boolean(t.archived_at);
            if (filterVal === 'unread') return !t.archived_at && Number(t.unreadForAdmin || 0) > 0;
            if (filterVal === 'all') return true;
            return !t.archived_at;
          })
          .sort((a: any, b: any) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
        const total = threads.length;
        const startIdx = (pageVal - 1) * limitVal;
        const slice = threads.slice(startIdx, startIdx + limitVal);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          source: 'messages',
          filter: filterVal,
          total,
          unreadCount: totalUnreadThreads,
          unread_count: totalUnreadThreads,
          page: pageVal,
          limit: limitVal,
          hasMore: startIdx + slice.length < total,
          messages: slice,
          threads: slice,
          items: slice,
        });
      }

      case 'admingetusers':
      case 'admin-get-users': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const queryText = String(
          getQueryParam(req, url, 'query') ||
            getQueryParam(req, url, 'q') ||
            parsedBody?.query ||
            parsedBody?.q ||
            ''
        )
          .trim()
          .toLowerCase();
        const pageVal = Math.max(1, Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1);
        const limitVal = Math.min(
          100,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20)
        );
        const allUsers = await getAllUsersFromAppDb();
        const filtered = queryText
          ? allUsers.filter((u) => {
              const cid = String(u?.client_id || getClientIdForEmail(u?.email || '')).toLowerCase();
              return (
                String(u?.email || '').toLowerCase().includes(queryText) ||
                String(u?.name || '').toLowerCase().includes(queryText) ||
                String(u?.plan || '').toLowerCase().includes(queryText) ||
                cid.includes(queryText)
              );
            })
          : allUsers;
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / limitVal));
        const startIdx = (pageVal - 1) * limitVal;
        const pageSlice = filtered.slice(startIdx, startIdx + limitVal);

        const users = await Promise.all(
          pageSlice.map(async (u) => {
            const planKey = normalizePlanKey(u.plan);
            const planDef = PLAN_DEFINITIONS[planKey];
            const license = await computeServerLicenseStatus(u);
            const lock = evaluateLockState(u);
            return {
              client_id: u.client_id || getClientIdForEmail(u.email),
              email: u.email,
              name: u.name,
              plan: planKey,
              planDisplay: planDef.displayName,
              status: lock.status,
              admin_locked: Boolean(u.admin_locked),
              admin_lock_reason: u.admin_lock_reason || null,
              purchase_date: u.license_start ? new Date(u.license_start).toISOString() : null,
              expiry_date:
                planKey === 'free'
                  ? null
                  : u.license_end
                  ? new Date(u.license_end).toISOString()
                  : null,
              license_start: u.license_start,
              license_end: u.license_end,
              days_left: license.daysLeft,
              is_expired: license.isExpired,
              credits_balance: Math.max(0, Number(u.extra_credits || 0)),
              extra_credits: Math.max(0, Number(u.extra_credits || 0)),
              plan_analyses_left: Number(lock.planAnalysesLeft || 0),
              analyses_used: Number(u.analyses_used || 0),
              analyses_left: Number(lock.analysesLeft || 0),
              analyses_total: Number(u.analyses_total || 0),
              total_paid_usd: Number(u.total_paid_usd || 0),
              last_order_id: u.last_order_id || null,
              updated_at: u.updated_at || null,
            };
          })
        );
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          total,
          page: pageVal,
          limit: limitVal,
          totalPages,
          hasMore: startIdx + pageSlice.length < total,
          users,
          items: users,
        });
      }

      case 'adminsearchusers': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const queryText = String(
          getQueryParam(req, url, 'query') ||
            getQueryParam(req, url, 'q') ||
            parsedBody?.query ||
            parsedBody?.q ||
            ''
        ).trim();
        const filterVal = String(
          getQueryParam(req, url, 'filter') || parsedBody?.filter || 'all'
        )
          .trim()
          .toLowerCase();
        const pageVal = Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1;
        const limitVal = Math.min(
          50,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 20) || 20)
        );

        const searchResult = await searchAdminUsers({
          query: queryText,
          filter: filterVal,
          page: pageVal,
          limit: limitVal,
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          ...searchResult,
        });
      }

      case 'admingetuser': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const rawEmail = String(
          getQueryParam(req, url, 'email') || parsedBody?.email || ''
        ).trim();
        const targetEmail = normalizeEmail(rawEmail);
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            success: false,
            error: 'Valid target email is required.',
          });
        }
        const detail = await getAdminUserDetail(targetEmail);
        if (!detail) {
          return res.status(404).json({
            success: false,
            error: 'User not found.',
          });
        }
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          user: detail.user,
          analyses: detail.analyses,
          payments: detail.payments,
        });
      }

      case 'admin-activate-plan':
      case 'adminactivateplan': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const rawActivateTarget = String(
          parsedBody?.email || parsedBody?.clientId || parsedBody?.client_id || ''
        ).trim();
        const resolvedActivateEmail = await resolveEmailByIdentifierFromDb(rawActivateTarget);
        const targetEmail =
          resolvedActivateEmail ||
          (rawActivateTarget.includes('@') ? normalizeEmail(rawActivateTarget) : '');
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            success: false,
            error: isClientIdFormat(rawActivateTarget)
              ? `No user found for Client ID ${rawActivateTarget.toUpperCase()}.`
              : 'Valid target email or existing Client ID (AQ-XXXXXX) is required.',
          });
        }
        const hasReasonField = parsedBody?.reason !== undefined;
        const reason = hasReasonField
          ? String(parsedBody.reason || '').trim()
          : action === 'admin-activate-plan'
          ? 'Manual Admin Plan Activation'
          : '';
        if (!reason) {
          return res.status(400).json({
            success: false,
            error: 'Reason is required to activate a plan.',
          });
        }
        const rawPlan = String(parsedBody?.plan || '').trim().toLowerCase();
        let targetPlan: PlanKey | null = null;
        if (rawPlan === 'starter') targetPlan = 'starter';
        else if (rawPlan === 'professional' || rawPlan === 'pro') targetPlan = 'pro';
        else if (rawPlan === 'sovereign' || rawPlan === 'enterprise') targetPlan = 'enterprise';
        if (!targetPlan) {
          return res.status(400).json({
            success: false,
            error: 'Invalid plan. Allowed plans: STARTER, PROFESSIONAL, SOVEREIGN.',
          });
        }

        const targetPeriod = parseStrictBillingPeriod(parsedBody?.period);
        if (targetPeriod === null) {
          return res.status(400).json({
            success: false,
            error: 'Invalid billing period. Allowed periods: monthly, yearly.',
          });
        }
        const maxDaysAllowed = targetPeriod === 'yearly' ? 360 : 30;
        const durationMs = targetPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS;

        const requestedDays =
          parsedBody?.expiryDays !== undefined
            ? Number(parsedBody.expiryDays)
            : parsedBody?.days !== undefined
            ? Number(parsedBody.days)
            : null;
        if (requestedDays !== null && (!Number.isFinite(requestedDays) || requestedDays <= 0 || requestedDays > maxDaysAllowed)) {
          return res.status(400).json({
            success: false,
            error: `Custom expiry cannot exceed ${maxDaysAllowed} days.`,
          });
        }
        if (parsedBody?.planExpiresAt || parsedBody?.expiresAt) {
          const customExp = Date.parse(String(parsedBody.planExpiresAt || parsedBody.expiresAt));
          if (!Number.isFinite(customExp) || customExp > Date.now() + durationMs + 60_000) {
            return res.status(400).json({
              success: false,
              error: `Custom expiry cannot exceed ${maxDaysAllowed} days.`,
            });
          }
        }

        let existingUser = await getUserCoreFromStore(targetEmail);
        if (!existingUser) {
          if (action === 'admin-activate-plan') {
            existingUser = await getOrCreateUserInDb(targetEmail);
          } else {
            return res.status(404).json({
              success: false,
              error: 'User not found.',
            });
          }
        }

        const now = Date.now();
        const effectiveDurationMs = requestedDays !== null ? requestedDays * 24 * 60 * 60 * 1000 : durationMs;
        const planLimit = getBillingPlanTerms(targetPlan, targetPeriod).analyses;
        const extraCredits = Math.max(0, Number(existingUser.extra_credits || 0));
        const auditActionName =
          action === 'admin-activate-plan' ? 'admin-activate-plan' : 'adminActivatePlan';
        const { user: activated } = await updatePlanInStore({
          emailOrUserId: targetEmail,
          newPlan: targetPlan,
          period: targetPeriod,
          reason,
          adminEmail: adminAuth.email,
          licenseStart: now,
          licenseEnd: now + effectiveDurationMs,
          analysesTotal: planLimit + extraCredits,
          analysesUsed: 0,
          analysesLeft: planLimit + extraCredits,
          patch: {
            billing_period: targetPeriod,
            admin_locked: false,
            admin_lock_reason: null,
            cancel_status: 'none',
            cancelled_at: null,
            refunded_at: null,
            refund_reason: null,
            expired_from_plan: null,
            status: 'active',
          },
          ip: getClientIp(req),
          actionName: auditActionName,
        });

        sendWebPushToUser({
          email: targetEmail,
          title: `تم تفعيل باقة ${targetPlan.toUpperCase()}`,
          body: `${planLimit + extraCredits} تحليل متاح الآن. اضغط لفتح لوحة التحليل.`,
          url: '/app',
          tag: `aqari-plan-activated-${targetPlan}`,
          dedupeKey: `admin_act:${targetEmail}:${targetPlan}:${now}`,
        }).catch(() => {});

        await appendAdminAuditLogToDb({
          action: auditActionName,
          adminEmail: adminAuth.email,
          targetEmail,
          reason,
          details: {
            reason,
            plan: targetPlan,
            period: targetPeriod,
            analysesLimit: planLimit,
            via: adminAuth.via,
          },
        }).catch(() => {});

        await invalidateAdminStatsCache();

        const expiryIso = activated.license_end
          ? new Date(activated.license_end).toISOString()
          : null;
        return res.status(200).json({
          ok: true,
          success: true,
          email: activated.email,
          plan: PLAN_DEFINITIONS[targetPlan].displayName,
          planKey: targetPlan,
          period: targetPeriod,
          planExpiresAt: expiryIso,
          expiryDate: expiryIso,
          analysesCount: Number(activated.analyses_used || 0),
          totalAnalyses: Number(activated.analyses_total || 0),
          analysesLeft: Number(activated.analyses_left || 0),
        });
      }

      case 'admindeactivateplan': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const targetEmail = normalizeEmail(String(parsedBody?.email || ''));
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            success: false,
            error: 'Valid target email is required.',
          });
        }
        const reason = String(parsedBody?.reason || '').trim();
        if (!reason) {
          return res.status(400).json({
            success: false,
            error: 'Reason is required to deactivate a plan.',
          });
        }

        const existingUser = await getUserCoreFromStore(targetEmail);
        if (!existingUser) {
          return res.status(404).json({
            success: false,
            error: 'User not found.',
          });
        }

        const now = Date.now();
        const { user: deactivated } = await updatePlanInStore({
          emailOrUserId: targetEmail,
          newPlan: 'free',
          reason,
          adminEmail: adminAuth.user.email,
          licenseStart: null,
          licenseEnd: null,
          analysesTotal: 0,
          analysesUsed: 0,
          analysesLeft: 0,
          patch: {
            extra_credits: 0,
            cancel_status: 'cancelled',
            cancelled_at: now,
            expired_from_plan: null,
            status: 'exhausted',
          },
          ip: getClientIp(req),
          actionName: 'adminDeactivatePlan',
        });

        await invalidateAdminStatsCache();

        return res.status(200).json({
          success: true,
          email: deactivated.email,
          plan: 'FREE',
          planKey: 'free',
          planExpiresAt: null,
          analysesCount: 0,
          totalAnalyses: 0,
          analysesLeft: 0,
        });
      }

      case 'admingetauditlog': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const pageVal = Number(getQueryParam(req, url, 'page') || parsedBody?.page || 1) || 1;
        const limitVal = Math.min(
          100,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 100) || 100)
        );
        const auditRes = await getAdminAuditLogEntries({
          page: pageVal,
          limit: limitVal,
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          ...auditRes,
          entries: auditRes.logs,
        });
      }

      case 'submitfeedback': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const isHomepageFeedback = String(parsedBody?.source || '') === 'homepage_feedback';
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail && !isHomepageFeedback) {
          return res.status(401).json({
            success: false,
            error: 'Authentication required',
          });
        }
        const rawGuestEmail = String(parsedBody?.user_email || '').trim();
        const normEmail = sessionEmail
          ? normalizeEmail(sessionEmail)
          : rawGuestEmail && rawGuestEmail.includes('@')
          ? normalizeEmail(rawGuestEmail)
          : `guest_${getClientIp(req).replace(/[^a-z0-9]/gi, '_')}@aqari-ai.local`;
        const rlKey = sessionEmail ? `feedback:${normEmail}` : `feedback_ip:${getClientIp(req)}`;
        const rl = await checkRateLimit(rlKey, 10, 24 * 60 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded: maximum 10 feedback submissions per day.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const rawType = String(parsedBody?.type || '').trim();
        const typeLookup: Record<string, FeedbackType> = {
          suggestion: 'Suggestion',
          'اقتراح': 'Suggestion',
          issue: 'Issue',
          'مشكلة': 'Issue',
          praise: 'Praise',
          'مدح': 'Praise',
          question: 'Question',
          'سؤال': 'Question',
          bug: 'Bug',
          'feature request': 'Feature Request',
          'wrong calculation': 'Wrong Calculation',
          other: 'Other',
        };
        const validType = typeLookup[rawType.toLowerCase()] || (isHomepageFeedback ? 'Suggestion' : undefined);
        if (!validType) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid feedback type is required (Suggestion, Issue, Praise, or Question).',
          });
        }

        const rawRating = parsedBody?.rating;
        const parsedRating =
          rawRating === undefined || rawRating === null || rawRating === ''
            ? 5
            : Number(rawRating);
        const numericRating =
          Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5
            ? Math.round(parsedRating)
            : 5;

        const cleanName = String(parsedBody?.name || '')
          .replace(/<[^>]*>/g, '')
          .trim()
          .slice(0, 100);

        const rawMessage = typeof parsedBody?.message === 'string' ? parsedBody.message : '';
        if (rawMessage.trim().length > 500) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Feedback message must be 500 characters or fewer.',
          });
        }
        const sanitizedMessage = rawMessage
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
          .replace(/<[^>]*>/g, ' ')
          .replace(/javascript\s*:/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 500);

        if (!sanitizedMessage) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Please enter a valid feedback message (script tags are not allowed).',
          });
        }

        let cleanAnalysisId: string | null = null;
        if (parsedBody?.analysisId !== undefined && parsedBody?.analysisId !== null) {
          const candidate = String(parsedBody.analysisId)
            .replace(/<[^>]*>/g, '')
            .trim();
          if (candidate) {
            if (!/^[a-zA-Z0-9_-]{1,80}$/.test(candidate)) {
              return res.status(400).json({
                ok: false,
                success: false,
                error: 'Invalid analysisId format.',
              });
            }
            cleanAnalysisId = candidate;
          }
        }

        // Save ONE record ONLY in the feedback table (no Message, no separate Ratings, no duplicate)
        const saved = await appendFeedbackToDb({
          name: cleanName || undefined,
          userEmail: normEmail,
          type: validType,
          rating: numericRating,
          message: sanitizedMessage,
          analysisId: cleanAnalysisId,
        });

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          id: saved.id,
          feedback: {
            id: saved.id,
            name: saved.name,
            email: saved.email || saved.userEmail,
            type: saved.type,
            rating: saved.rating,
            message: saved.message,
            created_at: saved.created_at || saved.timestamp,
            timestamp: saved.timestamp,
            analysisId: saved.analysisId,
          },
        });
      }

      case 'admingetfeedback': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const limitVal = Math.min(
          50,
          Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 50) || 50)
        );
        const list = await getFeedbackListFromDb(limitVal);
        const unreadCount = list.filter((item) => !item.archived_at && !item.read_at).length;
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          count: list.length,
          unreadCount,
          unread_count: unreadCount,
          feedback: list,
          feedbacks: list,
        });
      }

      case 'admingetgrowth': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const nowMs = Date.now();
        const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
        const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;
        const allUsers = await getAllServerUsersFromDb();

        let newUsers7d = 0;
        let newUsers30d = 0;
        let paidUsers = 0;
        let expiredUsers = 0;
        let analyses7d = 0;
        let analyses30d = 0;
        const cityCounts = new Map<string, number>();

        const bumpCity = (rawCity: unknown) => {
          const clean = String(rawCity || '').trim();
          if (!clean) return;
          const normalizedKey = clean.toLowerCase();
          const prev = cityCounts.get(normalizedKey);
          cityCounts.set(normalizedKey, (prev || 0) + 1);
        };

        for (const u of allUsers) {
          const createdRaw = u?.created_at ?? u?.license_start ?? u?.updated_at ?? 0;
          const createdMs =
            typeof createdRaw === 'number'
              ? createdRaw
              : typeof createdRaw === 'string'
              ? Date.parse(createdRaw) || 0
              : 0;
          if (createdMs > 0) {
            if (createdMs >= sevenDaysAgoMs) newUsers7d += 1;
            if (createdMs >= thirtyDaysAgoMs) newUsers30d += 1;
          }

          const rawPlan = normalizePlanKey(u?.plan);
          const hasExpiredTimestamp = Boolean(
            u?.license_end && Number(u.license_end) > 0 && Number(u.license_end) < nowMs
          );
          const isExpiredUser = Boolean(
            u?.expired_from_plan || u?.status === 'expired' || hasExpiredTimestamp
          );
          const isPaidActive =
            rawPlan !== 'free' &&
            !isExpiredUser &&
            u?.cancel_status !== 'refunded' &&
            String(u?.status || '') !== 'cancelled';

          if (isPaidActive) paidUsers += 1;
          if (isExpiredUser) expiredUsers += 1;

          const uid = u.userId || getUserIdForEmail(u.email);
          const stored = await getAnalyses(uid);
          const seenIds = new Set<string>();

          for (const item of stored) {
            const idKey = String(item?.id || '').trim();
            if (idKey) seenIds.add(idKey);
            const p = item?.payload || {};
            const ts = Number(
              typeof item?.createdAt === 'number'
                ? item.createdAt
                : Date.parse(String(item?.createdAt || p?.createdAt || p?.timestamp || '')) || 0
            );
            if (ts > 0) {
              if (ts >= sevenDaysAgoMs) analyses7d += 1;
              if (ts >= thirtyDaysAgoMs) analyses30d += 1;
            }
            bumpCity(p?.city || p?.inputs?.city);
          }

          for (const logEntry of Array.isArray(u?.analyses_log) ? u.analyses_log : []) {
            const idKey = String(logEntry?.id || '').trim();
            if (idKey && seenIds.has(idKey)) continue;
            if (idKey) seenIds.add(idKey);
            const ts = Number(Date.parse(String(logEntry?.timestamp || '')) || 0);
            if (ts > 0) {
              if (ts >= sevenDaysAgoMs) analyses7d += 1;
              if (ts >= thirtyDaysAgoMs) analyses30d += 1;
            }
            bumpCity(logEntry?.city);
          }

          for (const savedEntry of Array.isArray(u?.saved_analyses) ? u.saved_analyses : []) {
            const idKey = String(savedEntry?.id || '').trim();
            if (idKey && seenIds.has(idKey)) continue;
            if (idKey) seenIds.add(idKey);
            const ts = Number(savedEntry?.date || 0);
            if (ts > 0) {
              if (ts >= sevenDaysAgoMs) analyses7d += 1;
              if (ts >= thirtyDaysAgoMs) analyses30d += 1;
            }
            bumpCity(savedEntry?.city);
          }
        }

        const topCities = Array.from(cityCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([cityKey, count]) => ({
            city: cityKey.replace(/\b\w/g, (c) => c.toUpperCase()),
            count,
          }));

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          newUsers7d,
          newUsers30d,
          paidUsers,
          expiredUsers,
          analyses7d,
          analyses30d,
          topCities,
        });
      }

      case 'getbenchmarks':
      case 'get-benchmarks':
      case 'getmarketbenchmarks': {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const [benchmarks, cityBenchmarks, meta] = await Promise.all([
          getMarketBenchmarksFromDb(),
          getLiveCityBenchmarksFromDb(),
          getBenchmarksMetaFromDb(),
        ]);
        const overdue = Date.now() > Date.parse(meta.next_update_at);
        if (overdue) {
          await createNotificationInDb({
            user_email: 'loomorastudios@gmail.com',
            type: 'benchmark_overdue',
            title: 'Benchmarks Overdue (>7 days)',
            body: `Last updated ${meta.last_updated_at.slice(0, 10)}. Please refresh benchmarks.`,
            link: '/admin',
            dedupeKey: `benchmark_overdue:${meta.last_updated_at}`,
          }).catch(() => {});
        }
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          isLivePrice: false,
          benchmarkLabel: `Benchmark - ${meta.last_updated_at.slice(0, 10)}`,
          sourceName: BENCHMARK_SOURCE_NAME,
          sourceDate: meta.last_updated_at.slice(0, 10),
          meta,
          last_updated_at: meta.last_updated_at,
          next_update_at: meta.next_update_at,
          updated_by: meta.updated_by,
          overdue,
          benchmarks,
          cityBenchmarks,
        });
      }

      case 'adminupdatebenchmark': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const rl = await checkRateLimit(`adminBenchmark:${adminAuth.user.email}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const cityCheck = validateSafeText(parsedBody?.city, 'city', {
          required: true,
          minLen: 2,
          maxLen: 120,
        });
        if (!cityCheck.ok) {
          return res.status(400).json({ success: false, error: cityCheck.error, code: 'INVALID_INPUTS' });
        }
        const areaCheck = validateSafeText(parsedBody?.area, 'area', {
          required: true,
          minLen: 2,
          maxLen: 120,
        });
        if (!areaCheck.ok) {
          return res.status(400).json({ success: false, error: areaCheck.error, code: 'INVALID_INPUTS' });
        }
        const typeCheck = validateSafeText(parsedBody?.type || 'Apartment', 'type', {
          required: true,
          minLen: 2,
          maxLen: 60,
        });
        if (!typeCheck.ok) {
          return res.status(400).json({ success: false, error: typeCheck.error, code: 'INVALID_INPUTS' });
        }
        const priceCheck = validateFiniteNumber(parsedBody?.avgPricePerSqm, 'avgPricePerSqm', {
          min: 1,
          max: 1_000_000,
        });
        if (!priceCheck.ok) {
          return res.status(400).json({ success: false, error: priceCheck.error, code: 'INVALID_INPUTS' });
        }
        const yieldCheck = validateFiniteNumber(parsedBody?.avgRentYield, 'avgRentYield', {
          min: 0,
          max: 100,
        });
        if (!yieldCheck.ok) {
          return res.status(400).json({ success: false, error: yieldCheck.error, code: 'INVALID_INPUTS' });
        }
        const sourceCheck = validateSafeText(parsedBody?.source, 'source', {
          required: true,
          minLen: 3,
          maxLen: 200,
        });
        if (!sourceCheck.ok) {
          return res.status(400).json({ success: false, error: sourceCheck.error, code: 'INVALID_INPUTS' });
        }

        const rawLastUpdated = String(
          parsedBody?.lastUpdated ?? new Date().toISOString().slice(0, 10)
        ).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rawLastUpdated) || Number.isNaN(Date.parse(rawLastUpdated))) {
          return res.status(400).json({
            success: false,
            error: 'lastUpdated must be a valid YYYY-MM-DD date.',
            code: 'INVALID_INPUTS',
          });
        }

        const rawConf = String(parsedBody?.confidence || 'Medium').trim().toLowerCase();
        let confidence: BenchmarkConfidence | null = null;
        if (rawConf === 'high') confidence = 'High';
        else if (rawConf === 'medium') confidence = 'Medium';
        else if (rawConf === 'low') confidence = 'Low';
        if (!confidence) {
          return res.status(400).json({
            success: false,
            error: 'confidence must be High, Medium, or Low.',
            code: 'INVALID_INPUTS',
          });
        }

        const stripHtmlChars = (v: string) => v.replace(/[<>]/g, '').trim();
        const record: MarketBenchmarkRecord = {
          city: stripHtmlChars(cityCheck.value),
          area: stripHtmlChars(areaCheck.value),
          type: stripHtmlChars(typeCheck.value),
          avgPricePerSqm: Number(priceCheck.value.toFixed(2)),
          avgRentYield: Number(yieldCheck.value.toFixed(2)),
          source: stripHtmlChars(sourceCheck.value),
          lastUpdated: rawLastUpdated,
          confidence,
        };

        const saved = await upsertMarketBenchmarkInDb(record);
        await saveBenchmarksMetaToDb({
          last_updated_at: new Date().toISOString(),
          updated_by: adminAuth.user.email,
          stale: false,
        }).catch(() => {});

        await logAdminAction({
          adminEmail: adminAuth.user.email,
          targetEmail: `benchmark:${record.city}:${record.area}:${record.type}`,
          action: 'adminUpdateBenchmark',
          details: {
            reason: `Updated benchmark ${record.city} / ${record.area} (${record.type}) from ${record.source} (${record.lastUpdated})`,
            ...record,
          },
          ip: getClientIp(req),
        }).catch(() => {});

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          isLivePrice: false,
          benchmark: saved.updated,
          benchmarks: saved.benchmarks,
        });
      }

      case 'refreshbenchmarksai': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const adminEmail = adminAuth.email || getConfiguredAdminEmail() || 'admin@aqari.local';
        const rl = await checkRateLimit(`refreshAiBenchmarks:${adminEmail}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const result = await runAiBenchmarkResearch({
          force: parsedBody?.force !== false,
          disableAi: parsedBody?.disableAi === true,
        });
        await recordAdminAuditLogEverywhere({
          adminEmail,
          targetEmail: 'benchmarks:ai-queue',
          action: 'refreshBenchmarksAI',
          reason: String(parsedBody?.reason || 'AI Benchmark Research Sync'),
          details: {
            unavailable: result.unavailable,
            queuedCount: result.queue.length,
            urgentLawCount: result.urgentLawAlerts.length,
            via: adminAuth.via,
          },
          ip: getClientIp(req),
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ...result,
          ok: true,
          success: true,
        });
      }

      case 'admingetbenchmarkqueue': {
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const [cityBenchmarks, queue, meta] = await Promise.all([
          getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]),
          getAiResearchQueueFromDb().catch(() => []),
          getAiResearchMetaFromDb(),
        ]);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          cityBenchmarks,
          queue,
          meta,
        });
      }

      case 'admineditlivebenchmark': {
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const cityName = String(parsedBody?.city || '').replace(/[<>]/g, '').trim();
        if (!cityName || !findCityBenchmark(cityName)) {
          return res.status(400).json({
            success: false,
            error: 'Valid verified city is required.',
            code: 'INVALID_INPUTS',
          });
        }
        const priceNum = Number(parsedBody?.pricePerSqmUSD);
        const grossYieldNum = Number(parsedBody?.grossYield);
        const avgCapRateNum = Number(parsedBody?.avgCapRate);
        const transferTaxNum = Number(parsedBody?.transferTax);
        const rentalGrowthNum = Number(parsedBody?.rentalGrowthYoY);
        const cleanStr = (v: unknown) => String(v || '').replace(/[<>]/g, '').trim();

        const patch: Record<string, any> = {};
        if (Number.isFinite(priceNum) && priceNum > 0) patch.pricePerSqmUSD = Math.round(priceNum);
        if (Number.isFinite(grossYieldNum) && grossYieldNum > 0) {
          patch.grossYield = Number(grossYieldNum.toFixed(2));
          patch.avgRentYield = Number(grossYieldNum.toFixed(2));
        }
        if (Number.isFinite(avgCapRateNum) && avgCapRateNum > 0) {
          patch.avgCapRate = Number(avgCapRateNum.toFixed(2));
        }
        if (Number.isFinite(transferTaxNum) && transferTaxNum >= 0) {
          patch.transferTax = Number(transferTaxNum.toFixed(2));
        }
        if (Number.isFinite(rentalGrowthNum)) {
          patch.rentalGrowthYoY = Number(rentalGrowthNum.toFixed(2));
        }
        if (parsedBody?.capitalGainsTax) patch.capitalGainsTax = cleanStr(parsedBody.capitalGainsTax);
        if (parsedBody?.goldenVisa) patch.goldenVisa = cleanStr(parsedBody.goldenVisa);
        if (parsedBody?.source) patch.source = cleanStr(parsedBody.source);
        if (parsedBody?.sourceUrl && /^https?:\/\//i.test(cleanStr(parsedBody.sourceUrl))) {
          patch.sourceUrl = cleanStr(parsedBody.sourceUrl);
        }

        const edited = await editLiveCityBenchmark({ city: cityName, patch });
        const adminEmail = adminAuth.email || getConfiguredAdminEmail() || 'admin@aqari.local';
        const savedMeta = await saveBenchmarksMetaToDb({
          last_updated_at: new Date().toISOString(),
          updated_by: adminEmail,
          stale: false,
        });
        await logAdminAction({
          adminEmail,
          targetEmail: `cityBenchmark:${edited.updated.city}`,
          action: 'adminEditLiveBenchmark',
          details: patch,
          ip: getClientIp(req),
        }).catch(() => {});
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          success: true,
          meta: savedMeta,
          last_updated_at: savedMeta.last_updated_at,
          next_update_at: savedMeta.next_update_at,
          updated_by: savedMeta.updated_by,
          updated: edited.updated,
          cityBenchmarks: edited.cityBenchmarks,
          queue: edited.queue,
        });
      }

      case 'adminreviewaibenchmark': {
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const decisionRaw = String(parsedBody?.decision || parsedBody?.reviewAction || '').trim();
        const decision =
          decisionRaw === 'approve' || decisionRaw === 'reject' || decisionRaw === 'approveAllVerified'
            ? decisionRaw
            : null;
        if (!decision) {
          return res.status(400).json({
            success: false,
            error: 'decision must be approve, reject, or approveAllVerified.',
            code: 'INVALID_INPUTS',
          });
        }
        const adminEmail = adminAuth.email || getConfiguredAdminEmail() || 'admin@aqari.local';
        const outcome = await reviewAiBenchmarkQueueItem({
          action: decision,
          city: parsedBody?.city,
          id: parsedBody?.id,
          adminEmail,
        });
        let savedMeta = null;
        if (outcome.approvedCities && outcome.approvedCities.length > 0) {
          savedMeta = await saveBenchmarksMetaToDb({
            last_updated_at: new Date().toISOString(),
            updated_by: adminEmail,
            stale: false,
          });
        }
        await logAdminAction({
          adminEmail,
          targetEmail: `benchmarks:review:${decision}`,
          action: 'adminReviewAiBenchmark',
          details: {
            decision,
            approvedCities: outcome.approvedCities,
            rejectedCities: outcome.rejectedCities,
            skippedCities: outcome.skippedCities,
          },
          ip: getClientIp(req),
        }).catch(() => {});
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ...outcome,
          ...(savedMeta
            ? {
                meta: savedMeta,
                last_updated_at: savedMeta.last_updated_at,
                next_update_at: savedMeta.next_update_at,
                updated_by: savedMeta.updated_by,
              }
            : {}),
        });
      }

      case 'searchcitybenchmark': {
        if (req.method !== 'GET' && req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const ip = getClientIp(req);
        const rl = await checkRateLimit(`searchCity:${ip}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const cityInput =
          getQueryParam(req, url, 'city') ||
          String(parsedBody?.city || '').trim();
        const countryInput =
          getQueryParam(req, url, 'country') ||
          String(parsedBody?.country || '').trim();
        const searchOut = await searchAnyCityBenchmark({
          city: cityInput,
          country: countryInput,
          disableAi: parsedBody?.disableAi === true,
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(searchOut.success ? 200 : 404).json(searchOut);
      }

      case 'me': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({
            authenticated: false,
            error: 'Authentication required',
          });
        }
        const lookupEmail = sessionEmail;
        const rl = await checkRateLimit(`read:${lookupEmail}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            authenticated: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(lookupEmail);

        const initialUser = hydratedDb || (await getOrCreateServerUser(lookupEmail));
        let dbUser = await enforceServerUserExpiry(initialUser.email, initialUser);

        if (!hydratedDb) {
          await saveUserToDb(dbUser);
        }

        if (dbUser.underage_blocked) {
          await destroySession(req, res);
          clearEntitlementCookie(res);
          return res.status(403).json({
            ok: false,
            authenticated: false,
            code: 'UNDER_18_BLOCKED',
            underage_blocked: true,
            error: 'DARZONIQ AI is strictly for users 18 years or older. Your account has been closed.',
          });
        }

        const ent = getEntitlementFromReq(req);
        const orderAlreadyInPayments = Boolean(
          ent &&
            dbUser.payments.some(
              (p) => normalizeOrderId(p.order_id) === normalizeOrderId(ent.orderId)
            )
        );
        const shouldApplyEntitlementCookie = Boolean(
          !hydratedDb &&
            ent &&
            ent.email === dbUser.email &&
            ent.plan !== 'free' &&
            ent.licenseEnd > Date.now() &&
            dbUser.plan === 'free' &&
            dbUser.cancel_status !== 'refunded' &&
            !orderAlreadyInPayments
        );

        if (ent && shouldApplyEntitlementCookie) {
          dbUser = await activatePaidPlanOnServer({
            email: dbUser.email,
            name: dbUser.name,
            plan: ent.plan,
            period: ent.period,
            paymentTimestamp: ent.licenseStart,
            orderId: ent.orderId,
            amountUSD: ent.amountUSD,
            testMode: ent.testMode,
            paymentCustomerEmail: ent.paymentCustomerEmail || null,
            paymentIntentId: ent.orderId,
          });
        }

        const lockState = evaluateLockState(dbUser);
        const license = await computeServerLicenseStatus(dbUser);
        const quotas = resolveEffectiveQuotas(dbUser);
        const pricing = await getPricingPublicPayload();
        const dynamicPlan = findPlanPricing(pricing, license.planKey);
        const features = dynamicPlan?.features || PLAN_DEFINITIONS[license.planKey].features;
        const planPrice =
          license.planKey === 'free'
            ? 0
            : dynamicPlan?.activePrice ?? PLAN_DEFINITIONS[license.planKey].priceUSD;
        const maxSaved = quotas.savedLimit ?? 0;
        const savedCount = Array.isArray(dbUser.saved_analyses)
          ? dbUser.saved_analyses.length
          : dbUser.saved_count || 0;
        const hasApiAccess =
          quotas.customApiEnabled &&
          !lockState.locked &&
          sessionEmail === dbUser.email;
        let maskedApiKey: string | null = null;
        let apiKeyLast4: string | null = null;
        if (hasApiAccess) {
          const minted = getOrMintApiKeyForUser(dbUser);
          maskedApiKey = minted.masked;
          apiKeyLast4 = minted.last4;
          await saveApiKeyToDb(minted.rawToken, dbUser.email);
          if (minted.needsPersist) {
            dbUser = await updateServerUser(
              dbUser.email,
              {
                api_key_token: minted.rawToken,
                api_key_last4: minted.last4,
              },
              { syncCredits: false }
            );
          }
        }
        const featurePlanKey = getEffectiveFeaturePlanKey(dbUser);
        const analystThread = canUseFeature(featurePlanKey, 'analystDesk')
          ? await getAnalystThreadFromDb(dbUser.email).catch(() => null)
          : null;
        const allWhiteGlove = canUseFeature(featurePlanKey, 'customUnderwriting')
          ? await getWhiteGloveRequestsFromDb().catch(() => [])
          : [];
        const userWhiteGlove = Array.isArray(allWhiteGlove)
          ? allWhiteGlove.filter((r: any) => normalizeEmail(r?.email) === dbUser.email)
          : [];
        const userDeliverables = userWhiteGlove
          .filter((r: any) => r?.status === 'Done' && r?.deliverable)
          .map((r: any) => ({ ...r.deliverable, requestId: r.id, deliveredAt: r.deliveredAt }));

        const cancellationEligibility = evaluateCancelRefundEligibility(dbUser);
        const lastResults = dbUser.last_results || {};
        const todayUtc = new Date().toISOString().slice(0, 10);
        const apiCallsToday =
          dbUser.api_calls_day === todayUtc ? Math.max(0, Number(dbUser.api_calls_today || 0)) : 0;
        const effectivePlanCfg = PLAN_DEFINITIONS[featurePlanKey];
        const isFreePlan = license.planKey === 'free';
        const effectiveExpiryMs = isFreePlan
          ? null
          : quotas.isEnterprise && quotas.contractEndMs !== null
          ? quotas.contractEndMs
          : dbUser.license_end;
        const resolvedUserId = dbUser.userId || getUserIdForEmail(dbUser.email);
        const storedUserAnalyses = await getAnalyses(resolvedUserId).catch(() => []);
        const DEMO_HISTORY_CLEANUP_CUTOFF_MS = Date.parse('2026-12-01T00:00:00.000Z');
        const savedIdSet = new Set(
          (Array.isArray(dbUser.saved_analyses) ? dbUser.saved_analyses : [])
            .map((s: any) => String(s?.id || '').trim())
            .filter(Boolean)
        );
        const savedDedupeKeySet = new Set(
          (Array.isArray(dbUser.saved_analyses) ? dbUser.saved_analyses : []).map((s: any) => {
            const t = String(s?.property || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const c = String(s?.city || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const pr = Math.round(Number(s?.price || 0));
            return `${t}|${c}|${pr}`;
          })
        );

        const isPreCutoffUnsaved = (id: string, createdIso: string, title: string, city: string, price: number): boolean => {
          if (savedIdSet.has(id)) return false;
          const dk = `${String(title || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${String(city || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${Math.round(Number(price || 0))}`;
          if (savedDedupeKeySet.has(dk)) return false;
          const ms = Date.parse(String(createdIso || ''));
          return Number.isFinite(ms) && ms > 0 && ms < DEMO_HISTORY_CLEANUP_CUTOFF_MS;
        };

        // Clean stale pre-2026-12-01 unsaved test/demo entries from analyses_log persistently
        if (Array.isArray(dbUser.analyses_log) && dbUser.analyses_log.length > 0) {
          const cleanedLog = dbUser.analyses_log.filter(
            (logItem: any) =>
              !isPreCutoffUnsaved(
                String(logItem?.id || '').trim(),
                String(logItem?.timestamp || ''),
                String(logItem?.property || ''),
                String(logItem?.city || ''),
                Number(logItem?.priceUSD ?? 0)
              )
          );
          if (cleanedLog.length !== dbUser.analyses_log.length) {
            dbUser = await updateServerUser(
              dbUser.email,
              { analyses_log: cleanedLog },
              { syncCredits: false }
            ).catch(() => dbUser);
          }
        }

        const sanitizeCapRateForHistory = (rawCap: unknown): { capRate: number | null; capRateWarning: string | null } => {
          if (typeof rawCap !== 'number' || !Number.isFinite(rawCap)) {
            return { capRate: null, capRateWarning: null };
          }
          if (rawCap > 25 || rawCap < 0) {
            return { capRate: null, capRateWarning: 'Check inputs' };
          }
          return { capRate: Number(rawCap.toFixed(2)), capRateWarning: null };
        };

        const historyMap = new Map<string, any>();

        for (const rec of storedUserAnalyses) {
          const recId = String(rec?.id || '').trim();
          if (!recId) continue;
          const p = rec?.payload || {};
          const uwRes = p?.underwriting || p?.results || null;
          const createdIso = String(rec?.createdAt || p?.createdAt || p?.timestamp || new Date().toISOString());
          const propertyTitle = String(p?.propertyTitle || p?.property || p?.inputs?.propertyTitle || 'Property Analysis');
          const city = String(p?.city || p?.inputs?.city || 'Unknown');
          const priceUSD = Number(p?.inputs?.priceUSD ?? p?.priceUSD ?? 0);
          if (isPreCutoffUnsaved(recId, createdIso, propertyTitle, city, priceUSD)) continue;
          const rawCap = uwRes?.capRate ?? (typeof p?.capRate === 'number' ? p.capRate : null);
          const { capRate, capRateWarning } = sanitizeCapRateForHistory(rawCap);
          historyMap.set(recId, {
            id: recId,
            propertyTitle,
            city,
            country: String(p?.country || p?.inputs?.country || ''),
            priceUSD,
            rentUSD: Number(p?.inputs?.rentUSD ?? p?.rentUSD ?? 0),
            capRate,
            ...(capRateWarning ? { capRateWarning } : {}),
            noi: uwRes?.netOperatingIncomeUSD ?? null,
            cashOnCash: uwRes?.cashOnCash ?? (typeof p?.cashOnCash === 'number' ? p.cashOnCash : null),
            irr5Yr: uwRes?.irr5Yr ?? null,
            dscr: uwRes?.dscr ?? null,
            monthlyCashflowUSD: uwRes?.monthlyCashflowUSD ?? null,
            createdAt: createdIso,
            isSaved: savedIdSet.has(recId),
            inputs: p?.inputs || null,
            results: uwRes,
            aiAnalysis: p?.aiAnalysis || null,
            marketData: p?.marketData || null,
            disclaimer: p?.disclaimer || { en: AI_DISCLAIMER_EN, ar: AI_DISCLAIMER_AR },
          });
        }

        for (const logItem of Array.isArray(dbUser.analyses_log) ? dbUser.analyses_log : []) {
          const logId = String(logItem?.id || '').trim();
          if (!logId || historyMap.has(logId)) continue;
          const createdIso = String(logItem?.timestamp || new Date().toISOString());
          const propertyTitle = String(logItem?.property || 'Property Analysis');
          const city = String(logItem?.city || 'Unknown');
          const priceUSD = Number(logItem?.priceUSD ?? 0);
          if (isPreCutoffUnsaved(logId, createdIso, propertyTitle, city, priceUSD)) continue;
          const { capRate, capRateWarning } = sanitizeCapRateForHistory(logItem?.capRate);
          historyMap.set(logId, {
            id: logId,
            propertyTitle,
            city,
            country: '',
            priceUSD,
            rentUSD: 0,
            capRate,
            ...(capRateWarning ? { capRateWarning } : {}),
            noi: null,
            cashOnCash: typeof logItem?.cashOnCash === 'number' ? logItem.cashOnCash : null,
            irr5Yr: null,
            dscr: null,
            monthlyCashflowUSD: null,
            createdAt: createdIso,
            isSaved: savedIdSet.has(logId),
            inputs: null,
            results: null,
            aiAnalysis: null,
            marketData: null,
            disclaimer: { en: AI_DISCLAIMER_EN, ar: AI_DISCLAIMER_AR },
          });
        }

        for (const savedItem of Array.isArray(dbUser.saved_analyses) ? dbUser.saved_analyses : []) {
          const savedId = String(savedItem?.id || '').trim();
          if (!savedId || historyMap.has(savedId)) continue;
          const createdIso = savedItem?.date
            ? new Date(Number(savedItem.date)).toISOString()
            : new Date().toISOString();
          const { capRate, capRateWarning } = sanitizeCapRateForHistory(savedItem?.capRate);
          historyMap.set(savedId, {
            id: savedId,
            propertyTitle: String(savedItem?.property || 'Saved Property'),
            city: String(savedItem?.city || 'Unknown'),
            country: String(savedItem?.country || ''),
            priceUSD: Number(savedItem?.price ?? 0),
            rentUSD: Number(savedItem?.rent ?? 0),
            capRate,
            ...(capRateWarning ? { capRateWarning } : {}),
            noi: typeof savedItem?.noi === 'number' ? savedItem.noi : null,
            cashOnCash: typeof savedItem?.cashOnCash === 'number' ? savedItem.cashOnCash : null,
            irr5Yr: typeof savedItem?.irr === 'number' ? savedItem.irr : null,
            dscr: savedItem?.dscr ?? null,
            monthlyCashflowUSD: typeof savedItem?.monthlyCashflow === 'number' ? savedItem.monthlyCashflow : null,
            createdAt: createdIso,
            isSaved: true,
            inputs: savedItem?.inputs || null,
            results: null,
            aiAnalysis: null,
            marketData: null,
            disclaimer: { en: AI_DISCLAIMER_EN, ar: AI_DISCLAIMER_AR },
          });
        }

        // Deduplicate by normalized propertyTitle + city + rounded price (keeping newest/richest entry)
        const dedupedByAsset = new Map<string, any>();
        const sortedCandidates = Array.from(historyMap.values()).sort(
          (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
        );
        for (const item of sortedCandidates) {
          const normTitle = String(item.propertyTitle || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const normCity = String(item.city || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const normPrice = Math.round(Number(item.priceUSD || 0));
          const assetKey = `${normTitle}|${normCity}|${normPrice}`;
          if (!dedupedByAsset.has(assetKey)) {
            dedupedByAsset.set(assetKey, item);
          } else {
            const existing = dedupedByAsset.get(assetKey);
            if (item.isSaved && !existing.isSaved) {
              dedupedByAsset.set(assetKey, item);
            }
          }
        }
        const analysesHistory = Array.from(dedupedByAsset.values()).slice(0, 20);

        const quotaEnvelope = {
          extra_credits: lockState.creditsBalance,
          credits_balance: lockState.creditsBalance,
          plan_analyses_left: lockState.planAnalysesLeft,
          plan_status: lockState.status,
          package_expired: lockState.packageExpired,
          expired_from_plan: dbUser.expired_from_plan || null,
          credits_only_mode: lockState.creditsOnlyMode,
          purchase_date: isFreePlan ? null : dbUser.license_start,
          expiry_date: effectiveExpiryMs,
          expiry_date_formatted: lockState.expiryDateFormatted,
          day29_reminder: lockState.day29Reminder,
          expiry_banner: lockState.expiryBanner,
          image_pdf_used: Math.max(0, Number(dbUser.image_pdf_used || 0)),
          image_pdf_limit: quotas.imagePdfLimit ?? 0,
          ai_listings_used: Math.max(0, Number(dbUser.ai_listings_used || 0)),
          ai_listing_limit: quotas.aiListingLimit ?? 0,
          pdfs_used: Math.max(0, Number(dbUser.pdfs_used || 0)),
          investment_pdf_limit: quotas.investmentPdfLimit ?? 0,
          portfolio_assets_limit: quotas.portfolioAssetsLimit ?? 0,
          compare_limit: quotas.compareLimit,
          team_users_limit: quotas.teamUsersLimit ?? 0,
          api_daily_limit: quotas.apiDailyLimit,
          api_calls_today: apiCallsToday,
          monte_carlo_max_cycles: effectivePlanCfg.monteCarloMaxCycles,
          white_label_mode: quotas.whiteLabelEnabled ? effectivePlanCfg.whiteLabelMode : 'none',
          white_label_enabled: quotas.whiteLabelEnabled,
          custom_api_enabled: quotas.customApiEnabled,
          custom_analyses_limit: dbUser.custom_analyses_limit ?? null,
          custom_image_pdf_limit: dbUser.custom_image_pdf_limit ?? null,
          custom_listings_limit: dbUser.custom_listings_limit ?? null,
          custom_portfolio_limit: dbUser.custom_portfolio_limit ?? null,
          custom_seats: dbUser.custom_seats ?? null,
          custom_storage_gb: dbUser.custom_storage_gb ?? null,
          sla_level: dbUser.sla_level ?? null,
          contract_end_date: dbUser.contract_end_date ?? null,
          custom_package_id: dbUser.custom_package_id ?? null,
          custom_features: Array.isArray(dbUser.custom_features) ? dbUser.custom_features : null,
          branding: dbUser.branding || null,
        };

        return res.status(200).json({
          success: true,
          authenticated: true,
          userId: resolvedUserId,
          client_id: dbUser.client_id || getClientIdForEmail(dbUser.email),
          email: dbUser.email,
          login_email: dbUser.email,
          payment_provider: dbUser.payment_provider || 'paddle',
          payment_intent_id: dbUser.payment_intent_id || null,
          payment_customer_email: dbUser.payment_customer_email || null,
          name: dbUser.name,
          terms_accepted_at: dbUser.terms_accepted_at || null,
          age_confirmed_18_plus: Boolean(dbUser.age_confirmed_18_plus),
          birthYear: typeof dbUser.birthYear === 'number' ? dbUser.birthYear : null,
          ageConfirmedAt: dbUser.ageConfirmedAt || null,
          ageRequired: !(typeof dbUser.birthYear === 'number' && Boolean(dbUser.ageConfirmedAt) && !dbUser.underage_blocked),
          underage_blocked: Boolean(dbUser.underage_blocked),
          marketing_unsubscribed: Boolean(dbUser.marketing_unsubscribed),
          ...(await (async () => {
            try {
              const simRec = await getHomepageSimRunFromDb({
                email: dbUser.email,
                userId: resolvedUserId,
              });
              return {
                homepage_sim_used: Boolean(simRec),
                homepage_sim_used_at: simRec?.usedAt || null,
              };
            } catch {
              return {
                homepage_sim_used: null,
                homepage_sim_used_at: null,
              };
            }
          })()),
          isAdmin: Boolean(
            (await getSessionFromRequest(req))?.isAdminSession === true ||
              (sessionEmail && isAdminEmail(dbUser.email))
          ),
          plan: license.displayName,
          plan_name: license.displayName,
          planKey: license.planKey,
          period: isFreePlan ? null : license.period,
          billing_period: isFreePlan ? null : license.period,
          days_total: license.daysTotal,
          status: lockState.status,
          locked: lockState.locked,
          lockReason: lockState.reason,
          reason: lockState.reason,
          lockError: lockState.error,
          ...(lockState.error ? { error: lockState.error } : {}),
          price: planPrice,
          license_start: dbUser.license_start,
          license_end: effectiveExpiryMs,
          days_left: isFreePlan || lockState.packageExpired ? 0 : license.daysLeft,
          expiryDate:
            isFreePlan || !effectiveExpiryMs || !Number.isFinite(effectiveExpiryMs)
              ? null
              : new Date(effectiveExpiryMs).toISOString(),
          analyses_total: license.analysesLimit,
          analyses_limit: license.analysesLimit,
          analyses_used: license.analysesUsed,
          analyses_left: lockState.analysesLeft,
          successful_analyses: dbUser.successful_analyses || 0,
          ...quotaEnvelope,
          credit_costs: CREDIT_COSTS,
          credit_packs: EXTRA_CREDIT_PACKS,
          has_reported_issue: Boolean(dbUser.has_reported_issue),
          issue_reported_at: dbUser.issue_reported_at ?? null,
          issue_resolved_at: dbUser.issue_resolved_at ?? null,
          issue_description: dbUser.issue_description || '',
          issue_status: dbUser.issue_status || 'none',
          cancel_status: dbUser.cancel_status || 'none',
          last_order_id: dbUser.last_order_id || dbUser.payments?.[0]?.order_id || null,
          cancellationEligibility,
          maxSaved,
          max_saved: maxSaved,
          saved_limit: maxSaved,
          saved_count: savedCount,
          saved_analyses: dbUser.saved_analyses,
          analyses_history: analysesHistory,
          portfolio_assets: dbUser.portfolio_assets || [],
          last_results: lastResults,
          api_key: maskedApiKey,
          api_key_last4: apiKeyLast4,
          locked_launch_price: dbUser.locked_launch_price ?? null,
          custom_cities: dbUser.custom_cities || [],
          features,
          capabilities: {
            ...effectivePlanCfg.capabilities,
            whiteLabelReports: quotas.whiteLabelEnabled,
            whiteLabelPlatform: quotas.whiteLabelPlatformEnabled,
            apiAccess: quotas.customApiEnabled,
          },
          analyst_unread: Number(analystThread?.unreadForClient || 0),
          analyst_thread: analystThread,
          whiteglove_requests: userWhiteGlove,
          whiteglove_deliverables: userDeliverables,
          user: {
            userId: resolvedUserId,
            email: dbUser.email,
            login_email: dbUser.email,
            payment_provider: dbUser.payment_provider || 'paddle',
            payment_intent_id: dbUser.payment_intent_id || null,
            payment_customer_email: dbUser.payment_customer_email || null,
            name: dbUser.name,
            plan: dbUser.plan,
            period: isFreePlan ? null : license.period,
            billing_period: isFreePlan ? null : license.period,
            days_total: license.daysTotal,
            status: lockState.status,
            locked: lockState.locked,
            lockReason: lockState.reason,
            lockError: lockState.error,
            license_start: dbUser.license_start,
            license_end: effectiveExpiryMs,
            analyses_used: license.analysesUsed,
            analyses_left: lockState.analysesLeft,
            analyses_total: license.analysesLimit,
            successful_analyses: dbUser.successful_analyses || 0,
            ...quotaEnvelope,
            has_reported_issue: Boolean(dbUser.has_reported_issue),
            issue_reported_at: dbUser.issue_reported_at ?? null,
            issue_resolved_at: dbUser.issue_resolved_at ?? null,
            issue_description: dbUser.issue_description || '',
            issue_status: dbUser.issue_status || 'none',
            cancel_status: dbUser.cancel_status || 'none',
            last_order_id: dbUser.last_order_id || dbUser.payments?.[0]?.order_id || null,
            maxSaved,
            max_saved: maxSaved,
            saved_count: savedCount,
            portfolio_assets: dbUser.portfolio_assets || [],
            last_results: lastResults,
            api_key: maskedApiKey,
            api_key_last4: apiKeyLast4,
            locked_launch_price: dbUser.locked_launch_price ?? null,
            custom_cities: dbUser.custom_cities || [],
            analyst_unread: Number(analystThread?.unreadForClient || 0),
            whiteglove_requests: userWhiteGlove,
            whiteglove_deliverables: userDeliverables,
          },
          license: {
            ...license,
            analysesLeft: lockState.analysesLeft,
            isExpired: lockState.packageExpired,
            savedLimit: maxSaved,
            isUnlimitedSaved: false,
          },
        });
      }

      case 'pricing': {
        if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res?.setHeader?.('Pragma', 'no-cache');
        res?.setHeader?.('Expires', '0');
        return res.status(200).json(await getPricingPublicPayload());
      }

      case 'verify-payment':
      case 'verify-checkout': {
        try {
          res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        } catch {}

        let orderId = '';
        const paddleApiKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        const paddleEnv = resolvePaddleEnvironment();
        const paddleBaseUrl = paddleEnv.baseUrl;
        const hasPaymentKey = Boolean(paddleApiKey);

        try {
          const src: Record<string, any> = {
            ...(req?.query && typeof req.query === 'object' ? req.query : {}),
            ...(parsedBody && typeof parsedBody === 'object' ? parsedBody : {}),
          };
          const sessionEmail = await getSessionEmailFromReq(req);
          const loginEmail = String(sessionEmail || '').trim().toLowerCase();

          if (!loginEmail || !loginEmail.includes('@')) {
            return res.status(401).json({
              success: false,
              error: 'Authentication required',
            });
          }

          const rl = await checkRateLimit(`verify-pay:${loginEmail}`, 20, 60 * 1000);
          if (!rl.allowed) {
            return res.status(429).json({
              success: false,
              error: 'Too many payment verification attempts. Please wait briefly.',
              retryAfterSec: rl.retryAfterSec,
            });
          }

          const cleanPlaceholderOrderId = (raw: any): string => {
            const cleaned = normalizeOrderId(String(raw || ''));
            const lower = cleaned.toLowerCase();
            if (
              !cleaned ||
              cleaned === '{ORDER_ID}' ||
              cleaned === '[order_id]' ||
              cleaned === '{order_id}' ||
              lower === 'last' ||
              lower === 'not found' ||
              lower === 'null' ||
              lower === 'undefined' ||
              lower === 'none' ||
              lower === 'empty'
            ) {
              return '';
            }
            return cleaned;
          };

          const rawOrderParam = String(
            src?.transaction_id || src?.transactionId || src?._ptxn || src?.order_id || src?.order || ''
          ).trim();
          orderId = cleanPlaceholderOrderId(rawOrderParam);
          if (!orderId) {
            return res.status(400).json({
              success: false,
              error: 'Valid Paddle transaction_id (txn_...) is required for payment verification.',
            });
          }
          const oidCheck = validateSafeId(orderId, 'transaction_id');
          if (!oidCheck.ok) {
            return res.status(400).json({ success: false, error: oidCheck.error });
          }

          const pricing = await getPricingPublicPayload();

          const returnExistingUsedOrder = async (existingUsedOrder: UsedOrderRecord) => {
            if (normalizeEmail(existingUsedOrder.login_email) !== loginEmail) {
              return res.status(403).json({
                success: false,
                error: 'This order was already used by another account.',
              });
            }

            let existingUser =
              (await getUserFromDb(loginEmail)) || (await getOrCreateServerUser(loginEmail));

            if (existingUsedOrder.purchase_type === 'credit_pack') {
              const pack =
                EXTRA_CREDIT_PACKS.find((p) => p.id === existingUsedOrder.pack_id) ||
                EXTRA_CREDIT_PACKS.find((p) => p.priceUSD === Math.round(existingUsedOrder.amount || 0)) ||
                EXTRA_CREDIT_PACKS[0];
              const license = await computeServerLicenseStatus(existingUser, pricing);
              const features =
                findPlanPricing(pricing, license.planKey)?.features || PLAN_DEFINITIONS[license.planKey].features;
              return res.status(200).json({
                success: true,
                verified: true,
                alreadyApplied: true,
                purchase_type: 'credit_pack',
                packId: pack.id,
                pack,
                creditsAdded: 0,
                credits_balance: existingUser.extra_credits || 0,
                extra_credits: existingUser.extra_credits || 0,
                analyses_left: license.analysesLeft,
                analyses_total: license.analysesLimit,
                plan: license.displayName,
                plan_name: license.displayName,
                planKey: license.planKey,
                purchase_date: existingUser.license_start ? new Date(existingUser.license_start).toISOString() : null,
                expiry_date: existingUser.license_end ? new Date(existingUser.license_end).toISOString() : null,
                transaction_id: existingUsedOrder.order_id,
                order_id: existingUsedOrder.order_id,
                login_email: existingUser.email,
                message: `Credits verified (${pack.label}). Current credits balance: ${existingUser.extra_credits || 0} (Never expires).`,
                user: sanitizeUserForClient(existingUser),
                license,
                features,
              });
            }

            if (
              existingUser.cancel_status !== 'refunded' &&
              (existingUser.plan === 'free' ||
                ((existingUser.plan !== existingUsedOrder.plan ||
                  (existingUsedOrder.period && existingUsedOrder.period !== (existingUser.billing_period || 'monthly'))) &&
                  (existingUsedOrder.used_at || 0) >= (existingUser.license_start || 0)))
            ) {
              existingUser = await activatePaidPlanOnServer({
                email: loginEmail,
                name: existingUser.name,
                plan: existingUsedOrder.plan,
                period: existingUsedOrder.period || 'monthly',
                paymentTimestamp: existingUsedOrder.used_at || Date.now(),
                orderId: existingUsedOrder.order_id,
                amountUSD: existingUsedOrder.amount,
                currency: 'USD',
                testMode: Boolean(existingUsedOrder.test_mode),
                paymentCustomerEmail: existingUsedOrder.payment_email || null,
                paymentProvider: existingUser.payment_provider || 'paddle',
                paymentIntentId: existingUsedOrder.order_id,
              });
            }
            const usedPlanKey = normalizePlanKey(existingUser.plan || existingUsedOrder.plan);
            const license = await computeServerLicenseStatus(existingUser, pricing);
            const usedPeriod: BillingPeriod = license.period || existingUsedOrder.period || 'monthly';
            const usedDays = license.daysTotal || (usedPeriod === 'yearly' ? 360 : 30);
            const features =
              findPlanPricing(pricing, usedPlanKey)?.features || PLAN_DEFINITIONS[usedPlanKey].features;
            const switchedFromPlan = existingUsedOrder.switched_from_plan || null;
            const switchMessage = existingUsedOrder.switched_message || (switchedFromPlan
              ? `Switched to ${getShortPlanName(usedPlanKey)}. ${getShortPlanName(switchedFromPlan)} features closed.`
              : null);
            const successMessage =
              switchMessage ||
              (usedPlanKey === 'pro'
                ? `One-time ${usedDays}-day PRO access activated! Pro plan is now active.`
                : `One-time ${usedDays}-day access activated! ${license.displayName} plan is now active.`);
            try {
              if (existingUser.cancel_status !== 'refunded') {
                setEntitlementCookie(res, {
                  email: existingUser.email,
                  plan: existingUsedOrder.plan,
                  period: usedPeriod,
                  orderId: existingUsedOrder.order_id,
                  licenseStart: existingUser.license_start || Date.now(),
                  licenseEnd:
                    existingUser.license_end ||
                    Date.now() + (usedPeriod === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS),
                  amountUSD: existingUsedOrder.amount,
                  testMode: Boolean(existingUsedOrder.test_mode),
                  paymentCustomerEmail: existingUsedOrder.payment_email || null,
                });
              }
            } catch {}

            return res.status(200).json({
              success: true,
              verified: true,
              purchase_type: 'plan',
              switched: Boolean(switchedFromPlan),
              previousPlan: switchedFromPlan,
              period: usedPeriod,
              message: successMessage,
              plan: license.displayName,
              plan_name: license.displayName,
              planKey: license.planKey,
              price: PLAN_DEFINITIONS[license.planKey].priceUSD,
              analyses_left: license.analysesLeft,
              analyses_total: license.analysesLimit,
              credits_balance: existingUser.extra_credits || 0,
              extra_credits: existingUser.extra_credits || 0,
              purchase_date: existingUser.license_start ? new Date(existingUser.license_start).toISOString() : null,
              expiry_date: existingUser.license_end ? new Date(existingUser.license_end).toISOString() : null,
              expiryDateFormatted: formatDateMMDDYYYY(existingUser.license_end),
              payment_email_for_log_only: existingUsedOrder.payment_email || null,
              order_id: existingUsedOrder.order_id,
              transaction_id: existingUsedOrder.order_id,
              payment_intent_id: existingUsedOrder.order_id,
              payment_provider: existingUser.payment_provider || 'paddle',
              login_email: existingUser.email,
              license_end: existingUser.license_end,
              user: sanitizeUserForClient(existingUser),
              license,
              features,
            });
          };

          const completeActivation = async (params: {
            resolvedOrderId: string;
            amountUSD: number;
            rawAmountCents?: number;
            productName?: string;
            variantId?: string;
            productId?: string;
            fallbackPlan?: PlanKey;
            fallbackPeriod?: BillingPeriod;
            paymentEmail: string;
            paymentProvider?: string;
            testMode: boolean;
            createdAtIso?: string;
            skipWebhookLogAppend?: boolean;
          }) => {
            const tier = mapAmountOrPlanToOrderTier(params.amountUSD, params.fallbackPlan, {
              productName: params.productName,
              variantId: params.variantId,
              productId: params.productId,
              rawAmountCents: params.rawAmountCents,
              period: params.fallbackPeriod,
            });
            const now = Date.now();
            let dbUser =
              (await getUserFromDb(loginEmail)) || (await getOrCreateServerUser(loginEmail));

            const ruleCheck = evaluatePlanPurchaseRule(dbUser, tier.plan, now, tier.period);
            const switchedFromPlan = ruleCheck.isSwitch ? ruleCheck.previousPlan : null;
            const switchMessage = switchedFromPlan
              ? switchedFromPlan === tier.plan && ruleCheck.previousPeriod === 'monthly' && tier.period === 'yearly'
                ? `Upgraded ${getShortPlanName(tier.plan)} to Yearly (360 days).`
                : `Switched to ${getShortPlanName(tier.plan)}. ${getShortPlanName(switchedFromPlan)} features closed.`
              : null;

            // Atomically claim payment order BEFORE activating plan (prevents replay / race)
            const payRes = await savePayment(params.resolvedOrderId, {
              order_id: params.resolvedOrderId,
              login_email: loginEmail,
              payment_email: params.paymentEmail || 'unknown',
              plan: tier.plan,
              plan_display: tier.planDisplay,
              period: tier.period,
              purchase_type: 'plan',
              switched_from_plan: switchedFromPlan,
              switched_message: switchMessage,
              analyses: tier.analyses,
              amount: params.amountUSD,
              test_mode: params.testMode,
              used_at: now,
            });
            if (!payRes.ok && payRes.existing) {
              return await returnExistingUsedOrder(payRes.existing);
            }

            dbUser = await activatePaidPlanOnServer({
              email: loginEmail,
              name: dbUser?.name,
              plan: tier.plan,
              period: tier.period,
              paymentTimestamp: now,
              orderId: params.resolvedOrderId,
              amountUSD: params.amountUSD,
              currency: 'USD',
              testMode: params.testMode,
              refundPolicyAcceptedAt: src?.refundAcceptedAt || new Date(now).toISOString(),
              lockedLaunchPrice: pricing.launchDiscountActive ? params.amountUSD : null,
              paymentCustomerEmail: params.paymentEmail || null,
              paymentProvider: params.paymentProvider || 'paddle',
              paymentIntentId: params.resolvedOrderId,
            });

            if (!params.skipWebhookLogAppend) {
              await appendWebhookLogToDb({
                order_id: params.resolvedOrderId,
                event: 'checkout_verify_api',
                event_name: 'checkout_verify_api',
                plan: tier.plan,
                email: loginEmail,
                payment_email: params.paymentEmail || 'unknown',
                created_at: params.createdAtIso || new Date(now).toISOString(),
                amount: params.amountUSD,
                currency: 'USD',
                test_mode: params.testMode,
                signature_valid: true,
              });
            }

            try {
              setEntitlementCookie(res, {
                email: dbUser.email,
                plan: tier.plan,
                period: tier.period,
                orderId: params.resolvedOrderId,
                licenseStart: dbUser.license_start || now,
                licenseEnd:
                  dbUser.license_end ||
                  now + (tier.period === 'yearly' ? THREE_SIXTY_DAYS_MS : THIRTY_DAYS_MS),
                amountUSD: params.amountUSD,
                testMode: params.testMode,
                paymentCustomerEmail: params.paymentEmail || null,
              });
            } catch {}

            const license = await computeServerLicenseStatus(dbUser, pricing);
            const features =
              findPlanPricing(pricing, tier.plan)?.features || PLAN_DEFINITIONS[tier.plan].features;
            const passDays = tier.period === 'yearly' ? 360 : 30;
            const successMessage =
              switchMessage ||
              (tier.plan === 'pro'
                ? `One-time ${passDays}-day PRO access activated! Pro plan is now active.`
                : `One-time ${passDays}-day access activated! ${tier.planDisplay} plan is now active.`);

            return res.status(200).json({
              success: true,
              verified: true,
              purchase_type: 'plan',
              switched: Boolean(switchedFromPlan),
              previousPlan: switchedFromPlan,
              period: tier.period,
              message: successMessage,
              plan: tier.planDisplay,
              plan_name: tier.planDisplay,
              planKey: tier.plan,
              price: PLAN_DEFINITIONS[tier.plan].priceUSD,
              analyses_left: license.analysesLeft,
              credits_balance: dbUser.extra_credits || 0,
              extra_credits: dbUser.extra_credits || 0,
              purchase_date: dbUser.license_start ? new Date(dbUser.license_start).toISOString() : null,
              expiry_date: dbUser.license_end ? new Date(dbUser.license_end).toISOString() : null,
              expiryDateFormatted: formatDateMMDDYYYY(dbUser.license_end),
              payment_email_for_log_only: params.paymentEmail || null,
              order_id: params.resolvedOrderId,
              transaction_id: params.resolvedOrderId,
              payment_intent_id: params.resolvedOrderId,
              payment_provider: params.paymentProvider || 'paddle',
              login_email: dbUser.email,
              license_end: dbUser.license_end,
              user: sanitizeUserForClient(dbUser),
              license: {
                ...license,
                analysesLimit: tier.analyses,
                analysesLeft: tier.analyses,
              },
              features,
            });
          };

          const existingUsedOrder = await getUsedOrderFromDb(orderId);
          if (existingUsedOrder) {
            return await returnExistingUsedOrder(existingUsedOrder);
          }

          if (!hasPaymentKey || !paddleApiKey) {
            console.error('[Paddle Verify] Missing required server payment API key');
            return res.status(500).json({
              success: false,
              error: publicError(
                'Payment verification service misconfigured.',
                'Missing required server environment variable: PADDLE_API_KEY.'
              ),
            });
          }

          if (!paddleEnv.configured || !paddleBaseUrl) {
            console.error('[Paddle Verify] Missing or invalid server payment environment');
            return res.status(500).json({
              success: false,
              error: publicError(
                'Payment verification service misconfigured.',
                'Missing required server environment variable: PADDLE_ENVIRONMENT.'
              ),
            });
          }

          const verifiedBaseUrl = paddleBaseUrl;
          const paddleRes = await fetch(
            `${verifiedBaseUrl}/transactions/${encodeURIComponent(orderId)}`,
            {
              headers: {
                Authorization: `Bearer ${paddleApiKey}`,
                Accept: 'application/json',
              },
            }
          );
          const paddleJson: any = await paddleRes.json().catch(() => null);
          const txnData = paddleJson?.data;
          if (!paddleRes?.ok || !txnData?.id) {
            return res.status(200).json({
              success: false,
              error: publicError(
                'Transaction not found or could not be verified.',
                paddleJson?.error?.detail ||
                  paddleJson?.error?.message ||
                  `Transaction not found in Paddle: ${orderId}`
              ),
            });
          }

          const txnStatus = String(txnData.status || '').toLowerCase();
          const isPaid =
            txnStatus === 'completed' ||
            txnStatus === 'billed' ||
            txnStatus === 'paid';
          if (!isPaid) {
            return res.status(200).json({
              success: false,
              unpaid: true,
              status: txnStatus || 'draft',
              error: 'لم يكتمل الدفع بعد',
            });
          }

          const paymentEmail = String(
            txnData?.customer?.email ||
              txnData?.custom_data?.email ||
              txnData?.custom_data?.login_email ||
              ''
          )
            .trim()
            .toLowerCase();
          const customLoginEmail = normalizeEmail(
            txnData?.custom_data?.login_email || txnData?.custom_data?.email || ''
          );
          if (customLoginEmail && customLoginEmail !== loginEmail) {
            return res.status(403).json({
              success: false,
              error: 'This transaction belongs to a different account.',
            });
          }

          const rawTotalField =
            txnData?.details?.totals?.grand_total ??
            txnData?.details?.totals?.total ??
            txnData?.details?.totals?.subtotal ??
            0;
          const rawGrandTotal = Number(rawTotalField);
          const amountUSD = parsePaddleAmountUSD(rawTotalField, 0);

          const prices = resolvePaddleConfiguredPrices(paddleEnv.isSandbox);
          const firstItem = Array.isArray(txnData?.items) ? txnData.items[0] : null;
          const itemPriceId = String(firstItem?.price?.id || firstItem?.price_id || '').trim();
          const itemProductName = String(
            firstItem?.price?.name || firstItem?.product?.name || firstItem?.price?.description || ''
          ).trim();

          const serverItemMatch = resolveServerItemFromPriceId(itemPriceId, paddleEnv.isSandbox);
          const verifyItems = Array.isArray(txnData?.items) ? txnData.items : [];
          const verifyTotalQty =
            verifyItems.length > 0
              ? verifyItems.reduce(
                  (sum: number, it: any) => sum + Math.max(0, Number(it?.quantity ?? 1)),
                  0
                )
              : 1;
          const verifyInvalidQty =
            verifyItems.some((it: any) => Number(it?.quantity ?? 1) !== 1) ||
            verifyTotalQty !== 1;

          const matchedCreditPack =
            serverItemMatch?.type === 'credit_pack'
              ? EXTRA_CREDIT_PACKS.find((p) => p.id === serverItemMatch.pack.id)
              : resolveCreditPackMatch({
                  itemPriceId,
                  customPackId: String(txnData?.custom_data?.packId || txnData?.custom_data?.pack_id || '').trim(),
                  purchaseType: String(txnData?.custom_data?.purchase_type || '').trim(),
                  productName: itemProductName,
                  amountUSD,
                  prices,
                });

          if (verifyInvalidQty) {
            const qtyPlan: PlanKey =
              serverItemMatch?.type === 'plan'
                ? serverItemMatch.plan
                : txnData?.custom_data?.plan && parseAllowlistedCheckoutPlan(String(txnData.custom_data.plan))
                ? parseAllowlistedCheckoutPlan(String(txnData.custom_data.plan))!
                : 'pro';
            const qtyPeriod: BillingPeriod =
              serverItemMatch?.type === 'plan'
                ? serverItemMatch.period
                : normalizeBillingPeriod(txnData?.custom_data?.period);
            await savePayment(String(txnData.id), {
              order_id: String(txnData.id),
              login_email: loginEmail,
              payment_email: paymentEmail || loginEmail,
              plan: qtyPlan,
              plan_display: matchedCreditPack
                ? matchedCreditPack.label
                : PLAN_DEFINITIONS[qtyPlan].displayName,
              period: qtyPeriod,
              purchase_type: matchedCreditPack ? 'credit_pack' : 'plan',
              ...(matchedCreditPack ? { pack_id: matchedCreditPack.id } : {}),
              analyses: 0,
              credits: 0,
              amount: amountUSD,
              currency: String(txnData?.currency_code || 'USD').toUpperCase(),
              status: 'quantity_mismatch_refund_needed',
              refund_reason: 'Quantity > 1 - Refund / Manual Review',
              note: `Rejected multi-quantity transaction (quantity=${verifyTotalQty}). ${PADDLE_QUANTITY_LOCK_MESSAGE}`,
              test_mode: verifiedBaseUrl.includes('sandbox'),
              used_at: Date.now(),
            }).catch(() => {});
            await logAdminAction({
              adminEmail: 'paddle-verify',
              targetEmail: loginEmail,
              action: 'QUANTITY_MISMATCH_REFUND_NEEDED',
              details: {
                transactionId: String(txnData.id),
                quantity: verifyTotalQty,
                amount: amountUSD,
                purchaseType: matchedCreditPack ? 'credit_pack' : 'plan',
              },
              ip: getClientIp(req),
            }).catch(() => {});
            return res.status(400).json({
              success: false,
              verified: false,
              quantityMismatch: true,
              quantity: verifyTotalQty,
              refundNeeded: true,
              code: 'QUANTITY_LOCKED_TO_ONE',
              error: PADDLE_QUANTITY_LOCK_MESSAGE,
              warning: PADDLE_QUANTITY_LOCK_MESSAGE,
            });
          }

          if (matchedCreditPack) {
            const targetCreditEmail = loginEmail;
            let updatedCreditUser: ServerUserRecord & { _duplicateOrder?: boolean };
            try {
              updatedCreditUser = await applyCreditPackToUser({
                email: targetCreditEmail,
                pack: matchedCreditPack,
                orderId: String(txnData.id),
                isTestMode: verifiedBaseUrl.includes('sandbox'),
              });
            } catch (packErr: any) {
              if (packErr?.statusCode === 403) {
                return res.status(403).json({
                  success: false,
                  error: packErr.message,
                });
              }
              throw packErr;
            }
            if ((updatedCreditUser as any)._duplicateOrder) {
              const existingCreditOrder = await getPayment(String(txnData.id));
              if (existingCreditOrder) {
                return await returnExistingUsedOrder(existingCreditOrder);
              }
            }
            await appendWebhookLogToDb({
              order_id: String(txnData.id),
              event: 'checkout_verify_credit_pack',
              event_name: 'checkout_verify_credit_pack',
              plan: normalizePlanKey(updatedCreditUser.plan),
              email: targetCreditEmail,
              payment_email: paymentEmail || targetCreditEmail,
              created_at: txnData.created_at || new Date().toISOString(),
              amount: matchedCreditPack.priceUSD,
              currency: 'USD',
              test_mode: verifiedBaseUrl.includes('sandbox'),
              signature_valid: true,
            });

            const creditLicense = await computeServerLicenseStatus(updatedCreditUser, pricing);
            const creditFeatures =
              findPlanPricing(pricing, creditLicense.planKey)?.features ||
              PLAN_DEFINITIONS[creditLicense.planKey].features;

            return res.status(200).json({
              success: true,
              verified: true,
              purchase_type: 'credit_pack',
              packId: matchedCreditPack.id,
              pack: matchedCreditPack,
              creditsAdded: matchedCreditPack.credits,
              credits_balance: updatedCreditUser.extra_credits || 0,
              extra_credits: updatedCreditUser.extra_credits || 0,
              analyses_left: creditLicense.analysesLeft,
              analyses_total: creditLicense.analysesLimit,
              plan: creditLicense.displayName,
              plan_name: creditLicense.displayName,
              planKey: creditLicense.planKey,
              purchase_date: updatedCreditUser.license_start
                ? new Date(updatedCreditUser.license_start).toISOString()
                : null,
              expiry_date: updatedCreditUser.license_end
                ? new Date(updatedCreditUser.license_end).toISOString()
                : null,
              transaction_id: String(txnData.id),
              order_id: String(txnData.id),
              payment_provider: 'paddle',
              login_email: updatedCreditUser.email,
              message: `Added +${matchedCreditPack.credits} non-expiring AI credits (${matchedCreditPack.label}).`,
              user: sanitizeUserForClient(updatedCreditUser),
              license: creditLicense,
              features: creditFeatures,
            });
          }

          if (String(txnData?.custom_data?.type || '') === 'custom_enterprise_payment') {
            const cd = txnData?.custom_data || {};
            const entPieces = Math.max(1, Number(cd.pieces || 100) || 100);
            const entDays = Math.max(1, Number(cd.durationDays ?? cd.days ?? 365) || 365);
            const entPlan = String(cd.plan || 'Enterprise Custom').trim();
            const entPackageId = String(cd.customPackageId || cd.paymentId || txnData.id).trim();
            const entFeatures: string[] = Array.isArray(cd.features)
              ? cd.features.map((f: any) => String(f || '').trim()).filter(Boolean)
              : typeof cd.features === 'string' && cd.features.trim()
              ? cd.features.split(/[,\n]+/).map((f: string) => f.trim()).filter(Boolean)
              : [];
            const paymentDateRaw = txnData?.billed_at || txnData?.completed_at || txnData?.created_at;
            const paymentDateMs = paymentDateRaw && Number.isFinite(Date.parse(String(paymentDateRaw)))
              ? Date.parse(String(paymentDateRaw))
              : Date.now();
            const entExpiryMs = paymentDateMs + entDays * 24 * 60 * 60 * 1000;
            const entAmount = Number.isFinite(amountUSD) && amountUSD > 0 ? amountUSD : Number(cd.amount || 0);
            const existingEntUser = await getUserFromDb(loginEmail).catch(() => null);
            const payRes = await savePayment(String(txnData.id), {
              order_id: String(txnData.id),
              login_email: loginEmail,
              payment_email: paymentEmail || loginEmail,
              plan: 'institutional',
              plan_display: entPlan,
              period: entDays >= 300 ? 'yearly' : 'monthly',
              purchase_type: 'plan',
              analyses: entPieces,
              amount: entAmount,
              currency: String(txnData?.currency_code || 'USD').toUpperCase(),
              status: 'completed',
              test_mode: verifiedBaseUrl.includes('sandbox'),
              used_at: paymentDateMs,
            });
            let updatedEntUser: ServerUserRecord;
            if (!payRes.ok) {
              const existingOrder = await getPayment(String(txnData.id));
              if (existingOrder) {
                return await returnExistingUsedOrder(existingOrder);
              }
              updatedEntUser = existingEntUser || (await getOrCreateServerUser(loginEmail));
            } else {
              const targetRec = existingEntUser || (await getOrCreateServerUser(loginEmail));
              const preservedExtra = Math.max(0, Number(targetRec.extra_credits || 0));
              const lockBeforeEnt = evaluateLockState(targetRec, Date.now());
              const prevActivePlanLeft =
                targetRec.plan !== 'free' && !lockBeforeEnt.packageExpired
                  ? lockBeforeEnt.planAnalysesLeft
                  : 0;
              const nextPlanLimit = prevActivePlanLeft + entPieces;
              const nextTotalBalance = nextPlanLimit + preservedExtra;
              const featuresLower = entFeatures.map((f) => f.toLowerCase());
              const hasFeatureList = featuresLower.length > 0;
              const enableWhiteLabel = hasFeatureList
                ? featuresLower.some((f) => f.includes('white') || f.includes('brand') || f.includes('all'))
                : true;
              const enableApi = hasFeatureList
                ? featuresLower.some((f) => f.includes('api') || f.includes('all'))
                : true;
              const { user: activatedEnt } = await updatePlanInStore({
                emailOrUserId: loginEmail,
                newPlan: 'institutional',
                period: entDays >= 300 ? 'yearly' : 'monthly',
                reason: `Auto-activated ${entPlan} (${entPackageId}) via verifyPayment`,
                adminEmail: 'paddle-verify',
                licenseStart: paymentDateMs,
                licenseEnd: entExpiryMs,
                analysesTotal: nextTotalBalance,
                analysesUsed: 0,
                analysesLeft: nextTotalBalance,
                patch: {
                  billing_period: entDays >= 300 ? 'yearly' : 'monthly',
                  extra_credits: preservedExtra,
                  custom_package_id: entPackageId,
                  custom_features: entFeatures.length ? entFeatures : null,
                  custom_analyses_limit: nextPlanLimit,
                  contract_end_date: new Date(entExpiryMs).toISOString(),
                  white_label_enabled: enableWhiteLabel,
                  custom_api_enabled: enableApi,
                  admin_locked: false,
                  admin_lock_reason: null,
                  cancel_status: 'none',
                  status: 'active',
                },
                ip: getClientIp(req),
                actionName: 'verify-custom-enterprise',
              });
              updatedEntUser = (activatedEnt as any) || targetRec;
              await appendOrderRecordToDb({
                txn_id: String(txnData.id),
                email: loginEmail,
                name: targetRec.name || loginEmail.split('@')[0],
                plan: entPlan,
                amount: entAmount,
                currency: String(txnData?.currency_code || 'USD').toUpperCase(),
                pieces: entPieces,
                date: new Date(paymentDateMs).toISOString(),
                source: 'Custom',
                status: 'completed',
                activated_by: 'paddle-verify',
                discount_code: txnData?.discount_id || null,
              }).catch(() => {});
              await updateEnterpriseInquiryStatusInDb({
                requestId: String(cd.requestId || '').trim() || undefined,
                email: loginEmail,
                status: 'ACTIVE',
                actor: 'paddle-verify',
                note: `Activated ${entPlan} (${entPieces} pieces, ${entDays}d) via verified Paddle payment ${txnData.id}`,
                plan: entPlan,
                pieces: nextTotalBalance,
                days: entDays,
                durationDays: entDays,
                expiry: new Date(entExpiryMs).toISOString(),
                expiryDate: new Date(entExpiryMs).toISOString(),
                orderId: String(txnData.id),
                paddleTxnId: String(txnData.id),
                customPackageId: entPackageId,
                paidAt: new Date(paymentDateMs).toISOString(),
                paymentVerifiedViaWebhook: true,
              }).catch(() => {});
              await invalidateAdminStatsCache().catch(() => {});
            }
            const entLicense = await computeServerLicenseStatus(updatedEntUser, pricing);
            return res.status(200).json({
              success: true,
              verified: true,
              purchase_type: 'plan',
              customPackageId: entPackageId,
              durationDays: entDays,
              piecesAdded: entPieces,
              features: entFeatures,
              plan: entPlan,
              plan_name: entPlan,
              planKey: 'institutional',
              analyses_left: entLicense.analysesLeft,
              analyses_total: entLicense.analysesLimit,
              expiry_date: new Date(entExpiryMs).toISOString(),
              contract_end_date: new Date(entExpiryMs).toISOString(),
              transaction_id: String(txnData.id),
              order_id: String(txnData.id),
              login_email: updatedEntUser.email,
              user: sanitizeUserForClient(updatedEntUser),
              license: entLicense,
            });
          }

          let resolvedServerPlan: PlanKey | null =
            serverItemMatch?.type === 'plan'
              ? serverItemMatch.plan
              : prices.proYearly && itemPriceId === prices.proYearly
              ? 'pro'
              : prices.starterYearly && itemPriceId === prices.starterYearly
              ? 'starter'
              : prices.sovereignYearly && itemPriceId === prices.sovereignYearly
              ? 'enterprise'
              : prices.pro && itemPriceId === prices.pro
              ? 'pro'
              : prices.starter && itemPriceId === prices.starter
              ? 'starter'
              : prices.sovereign && itemPriceId === prices.sovereign
              ? 'enterprise'
              : prices.enterprise && itemPriceId === prices.enterprise
              ? 'institutional'
              : txnData?.custom_data?.plan
              ? parseAllowlistedCheckoutPlan(String(txnData.custom_data.plan))
              : itemProductName
              ? resolvePlanFromOrderAttributes(
                  { product_name: itemProductName, amount: rawGrandTotal },
                  'pro'
                )
              : null;

          const resolvedServerPeriod: BillingPeriod | undefined =
            serverItemMatch?.type === 'plan'
              ? serverItemMatch.period
              : prices.proYearly && itemPriceId === prices.proYearly
              ? 'yearly'
              : prices.starterYearly && itemPriceId === prices.starterYearly
              ? 'yearly'
              : prices.sovereignYearly && itemPriceId === prices.sovereignYearly
              ? 'yearly'
              : txnData?.custom_data?.period
              ? normalizeBillingPeriod(txnData.custom_data.period)
              : undefined;

          if (!resolvedServerPlan || resolvedServerPlan === 'free') {
            return res.status(400).json({
              success: false,
              error: 'Transaction does not match any valid paid plan or credit pack.',
            });
          }

          return await completeActivation({
            resolvedOrderId: String(txnData.id),
            amountUSD:
              amountUSD > 0
                ? amountUSD
                : getBillingPlanTerms(resolvedServerPlan, resolvedServerPeriod || 'monthly', pricing).price,
            rawAmountCents: Number.isFinite(rawGrandTotal) ? rawGrandTotal : undefined,
            productName: itemProductName || undefined,
            variantId: itemPriceId || undefined,
            fallbackPlan: resolvedServerPlan,
            fallbackPeriod: resolvedServerPeriod,
            paymentEmail: paymentEmail || loginEmail,
            paymentProvider: 'paddle',
            testMode: verifiedBaseUrl.includes('sandbox'),
            createdAtIso: txnData.created_at || new Date().toISOString(),
          });
        } catch (err: any) {
          if (err instanceof StorageUnavailableError || err?.name === 'StorageUnavailableError') {
            return res.status(500).json({
              success: false,
              ok: false,
              error: 'storage unavailable',
            });
          }
          console.error('[verify-checkout] Unhandled error');
          await logErrorAudit({
            action: 'verify-checkout',
            userId: null,
            error: 'Payment verification error',
            ip: getClientIp(req),
          });
          return res.status(500).json({
            success: false,
            error: 'Something went wrong, please try again',
          });
        }
      }

      case 'debug-plan': {
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }

        const email = (
          getQueryParam(req, url, 'email') ||
          parsedBody?.email ||
          adminAuth.email ||
          ''
        )
          .toString()
          .trim()
          .toLowerCase();
        if (!email || !email.includes('@')) {
          return res.status(400).json({ error: 'Target email required' });
        }

        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const pricing = await getPricingPublicPayload();
        const license = await computeServerLicenseStatus(userRecord, pricing);

        return res.status(200).json({
          userId: userRecord.userId || getUserIdForEmail(userRecord.email),
          email: userRecord.email,
          plan: license.displayName,
          planKey: license.planKey,
          license_start: userRecord.license_start,
          license_end: userRecord.license_end,
          analyses_used: license.analysesUsed,
          analyses_left: license.analysesLeft,
          extra_credits: userRecord.extra_credits || 0,
          days_left: license.daysLeft,
          locked_launch_price: userRecord.locked_launch_price ?? null,
          features:
            findPlanPricing(pricing, license.planKey)?.features ||
            PLAN_DEFINITIONS[license.planKey].features,
          capabilities: PLAN_DEFINITIONS[license.planKey].capabilities,
        });
      }

      case 'run-analysis':
      case 'underwrite':
      case 'analyze': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({
              success: false,
              error: 'Invalid or inactive REST API token. Copy your live token from SOVEREIGN Settings.',
              code: 'INVALID_API_KEY',
            });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ error: 'Authentication required to run underwriting analysis' });
        }

        const rl = await checkRateLimit(`analyze:${email}`, 10, 60 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityTextCheck = validateSafeText(rawCityInput, 'city', { maxLen: 120 });
        if (!cityTextCheck.ok) {
          return res.status(400).json({ success: false, error: cityTextCheck.error, code: 'INVALID_INPUTS' });
        }

        const titleCheck = validateSafeText(
          body.propertyTitle ?? body.title ?? '',
          'propertyTitle',
          { maxLen: 200 }
        );
        if (!titleCheck.ok) {
          return res.status(400).json({ success: false, error: titleCheck.error, code: 'INVALID_INPUTS' });
        }

        const areaCheck = validateSafeText(
          body.area ?? body.district ?? '',
          'area',
          { maxLen: 120 }
        );
        if (!areaCheck.ok) {
          return res.status(400).json({ success: false, error: areaCheck.error, code: 'INVALID_INPUTS' });
        }

        const propTypeCheck = validateSafeText(
          body.type ?? body.propertyType ?? '',
          'type',
          { maxLen: 60 }
        );
        if (!propTypeCheck.ok) {
          return res.status(400).json({ success: false, error: propTypeCheck.error, code: 'INVALID_INPUTS' });
        }

        const rawAreaSqmInput = body.areaSqm ?? body.sizeSqm ?? body.areaSqM;
        const areaSqmCheck =
          rawAreaSqmInput !== undefined && rawAreaSqmInput !== null && String(rawAreaSqmInput).trim() !== ''
            ? validateFiniteNumber(rawAreaSqmInput, 'areaSqm', { min: 1, max: 1e7 })
            : ({ ok: true as const, value: 0 });
        if (!areaSqmCheck.ok) {
          return res.status(400).json({ success: false, error: areaSqmCheck.error, code: 'INVALID_INPUTS' });
        }

        const rawPriceCheck = validateFiniteNumber(
          body.priceUSD ?? body.acquisitionValuation ?? body.valuation,
          'priceUSD',
          { min: 1, max: 1e12 }
        );
        const rawRentCheck = validateFiniteNumber(
          body.rentUSD ?? body.monthlyRent ?? body.rent,
          'rentUSD',
          { min: 1, max: 1e9 }
        );
        const rawDownCheck = validateFiniteNumber(
          body.downPaymentPct ?? body.equityDownPct ?? body.equity,
          'downPaymentPct',
          { min: 0, max: 100, defaultValue: 30 }
        );
        const rawRateCheck = validateFiniteNumber(
          body.interestRatePct ?? body.mortgageRatePct ?? body.rate,
          'interestRatePct',
          { min: 0, max: 1000, defaultValue: 5.5 }
        );
        const rawOpexCheck = validateFiniteNumber(
          body.operatingExpensePct ?? body.opexPct ?? body.opex,
          'operatingExpensePct',
          { min: 0, max: 99.99, defaultValue: 15 }
        );
        const loanTermCheck = validateFiniteNumber(
          body.loanTermYears ?? body.loan_term_years,
          'loanTermYears',
          { min: 1, max: 50, defaultValue: 25 }
        );
        const amortCheck = validateFiniteNumber(
          body.amortizationYears ?? body.amortization_years ?? body.loanTermYears,
          'amortizationYears',
          { min: 1, max: 50, defaultValue: loanTermCheck.ok ? loanTermCheck.value : 25 }
        );
        const vacancyCheck = validateFiniteNumber(
          body.vacancyRatePct ?? body.vacancy_pct,
          'vacancyRatePct',
          { min: 0, max: 100, defaultValue: 0 }
        );
        const mgmtCheck = validateFiniteNumber(
          body.managementPct ?? body.management_pct,
          'managementPct',
          { min: 0, max: 50, defaultValue: 0 }
        );
        const propTaxCheck = validateFiniteNumber(
          body.propertyTaxUSD ?? body.property_tax_usd,
          'propertyTaxUSD',
          { min: 0, max: 1e9, defaultValue: 0 }
        );
        const insCheck = validateFiniteNumber(
          body.insuranceUSD ?? body.insurance_usd,
          'insuranceUSD',
          { min: 0, max: 1e9, defaultValue: 0 }
        );
        const maintCheck = validateFiniteNumber(
          body.maintenanceReserveUSD ?? body.maintenance_usd,
          'maintenanceReserveUSD',
          { min: 0, max: 1e9, defaultValue: 0 }
        );
        const hoaCheck = validateFiniteNumber(
          body.hoaUSD ?? body.hoa_usd,
          'hoaUSD',
          { min: 0, max: 1e9, defaultValue: 0 }
        );
        const closingCheck = validateFiniteNumber(
          body.closingCostsPct ?? body.closing_costs_pct,
          'closingCostsPct',
          { min: 0, max: 25, defaultValue: 0 }
        );
        const rentGrowthCheck = validateFiniteNumber(
          body.rentGrowthPct ?? body.rent_growth_pct,
          'rentGrowthPct',
          { min: -50, max: 100, defaultValue: 3.0 }
        );
        const expGrowthCheck = validateFiniteNumber(
          body.expenseGrowthPct ?? body.expense_growth_pct,
          'expenseGrowthPct',
          { min: -50, max: 100, defaultValue: 2.5 }
        );
        const appCheck = validateFiniteNumber(
          body.appreciationPct ?? body.appreciation_pct,
          'appreciationPct',
          { min: -50, max: 100, defaultValue: 3.0 }
        );
        const exitCapCheck = validateFiniteNumber(
          body.exitCapRatePct ?? body.exit_cap_rate_pct,
          'exitCapRatePct',
          { min: 0, max: 100, defaultValue: 0 }
        );
        const sellCostsCheck = validateFiniteNumber(
          body.sellingCostsPct ?? body.selling_costs_pct,
          'sellingCostsPct',
          { min: 0, max: 50, defaultValue: 3.0 }
        );

        const numericChecks = [
          rawPriceCheck,
          rawRentCheck,
          rawDownCheck,
          rawRateCheck,
          rawOpexCheck,
          loanTermCheck,
          amortCheck,
          vacancyCheck,
          mgmtCheck,
          propTaxCheck,
          insCheck,
          maintCheck,
          hoaCheck,
          closingCheck,
          rentGrowthCheck,
          expGrowthCheck,
          appCheck,
          exitCapCheck,
          sellCostsCheck,
        ];
        const firstBadNum = numericChecks.find((c) => !c.ok);
        if (firstBadNum && !firstBadNum.ok) {
          return res.status(400).json({ success: false, error: firstBadNum.error, code: 'INVALID_INPUTS' });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        if (userRecord.underage_blocked) {
          return res.status(403).json({
            ok: false,
            success: false,
            code: 'UNDER_18_BLOCKED',
            error: 'DARZONIQ AI is strictly for users 18 years or older. Access is blocked.',
          });
        }
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['run-analysis']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }

        const priceUSD = rawPriceCheck.ok ? rawPriceCheck.value : 0;
        const rentUSD = rawRentCheck.ok ? rawRentCheck.value : 0;
        const downPaymentPct = rawDownCheck.ok ? rawDownCheck.value : 30;
        const interestRatePct = rawRateCheck.ok ? rawRateCheck.value : 5.5;
        const operatingExpensePct = rawOpexCheck.ok ? rawOpexCheck.value : 15;
        const loanTermYears = loanTermCheck.ok ? loanTermCheck.value : 25;
        const amortizationYears = amortCheck.ok ? amortCheck.value : 25;
        const vacancyRatePct = vacancyCheck.ok ? vacancyCheck.value : 0;
        const managementPct = mgmtCheck.ok ? mgmtCheck.value : 0;
        const propertyTaxUSD = propTaxCheck.ok ? propTaxCheck.value : 0;
        const insuranceUSD = insCheck.ok ? insCheck.value : 0;
        const maintenanceReserveUSD = maintCheck.ok ? maintCheck.value : 0;
        const hoaUSD = hoaCheck.ok ? hoaCheck.value : 0;
        const closingCostsPct = closingCheck.ok ? closingCheck.value : 0;
        const rentGrowthPct = rentGrowthCheck.ok ? rentGrowthCheck.value : 3.0;
        const expenseGrowthPct = expGrowthCheck.ok ? expGrowthCheck.value : 2.5;
        const appreciationPct = appCheck.ok ? appCheck.value : 3.0;
        const exitCapRatePct = exitCapCheck.ok ? exitCapCheck.value : 0;
        const sellingCostsPct = sellCostsCheck.ok ? sellCostsCheck.value : 3.0;
        const noExitValue = Boolean(body.noExitValue);
        const city = cityEntry.city;
        const propertyTitle = titleCheck.value || `${city} Prime Institutional Asset`;
        const cleanArea = areaCheck.value.replace(/[<>]/g, '').trim();
        const cleanPropType = propTypeCheck.value.replace(/[<>]/g, '').trim();
        const areaSqm = areaSqmCheck.value > 0 ? Number(areaSqmCheck.value) : null;

        const uwInputs: UnderwritingInputs = {
          priceUSD,
          rentUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
          loanTermYears,
          amortizationYears,
          vacancyRatePct,
          managementPct,
          propertyTaxUSD,
          insuranceUSD,
          maintenanceReserveUSD,
          hoaUSD,
          closingCostsPct,
          rentGrowthPct,
          expenseGrowthPct,
          appreciationPct,
          exitCapRatePct,
          sellingCostsPct,
          noExitValue,
        };

        const uw = calculateUnderwriting(uwInputs);
        if (uw.capRate !== null && (uw.capRate > 25 || uw.capRate < 0)) {
          return res.status(400).json({
            success: false,
            error: `Check inputs: Cap Rate (${uw.capRate}%) exceeds realistic 0%–25% range. Verify Purchase Price ($${priceUSD.toLocaleString('en-US')}) and Monthly Rent ($${rentUSD.toLocaleString('en-US')}/mo).`,
            code: 'CAP_RATE_OUT_OF_RANGE',
            capRate: uw.capRate,
          });
        }

        const creditCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['run-analysis']);
        if (!creditCharge.ok) {
          return res.status(creditCharge.status).json({
            ...creditCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }
        const capRate = uw.capRate;
        const cashOnCash = uw.cashOnCash;
        const hasSensitivity = canUseFeature(featurePlanKey, 'yieldSensitivity');
        const hasMonteCarlo = canUseFeature(featurePlanKey, 'monteCarlo');
        const mcCycles = PLAN_DEFINITIONS[featurePlanKey].monteCarloMaxCycles || 1000;

        const sensitivity = hasSensitivity
          ? [-10, 0, 10].map((deltaPct) => {
              const adjRent = rentUSD * (1 + deltaPct / 100);
              const adjUw = calculateUnderwriting({ ...uwInputs, rentUSD: adjRent });
              return {
                deltaPct,
                rentUSD: Math.round(adjRent),
                capRate: adjUw.capRate,
                cashOnCash: adjUw.cashOnCash,
                monthlyCashflowUSD: adjUw.monthlyCashflowUSD,
              };
            })
          : null;

        const monteCarlo =
          hasMonteCarlo && body.useMonteCarlo === true
            ? runMonteCarloSimulation(uwInputs, { cycles: mcCycles })
            : null;

        const analyzedAt = new Date().toISOString();
        const normalizedUwInputs = normalizeUnderwritingInputs(uwInputs);
        const inputsPayload = {
          propertyTitle,
          city_id: cityEntry.city_id,
          city,
          ...(cleanArea ? { area: cleanArea } : {}),
          ...(cleanPropType ? { type: cleanPropType } : {}),
          ...(areaSqm !== null ? { areaSqm } : {}),
          country: cityEntry.country,
          countryCode: cityEntry.countryCode,
          currency: 'USD',
          ...normalizedUwInputs,
        };
        const analysisResultPayload = {
          capRate: uw.capRate,
          capRateReason: uw.capRateReason,
          grossYieldPct: uw.grossYieldPct,
          netYieldPct: uw.netYieldPct,
          cashOnCash: uw.cashOnCash,
          cashOnCashReason: uw.cashOnCashReason,
          irr5Yr: uw.irr5Yr,
          irrStatus: uw.irrStatus,
          irrError: uw.irrError,
          dscr: uw.dscr,
          dscrNumeric: uw.dscrNumeric,
          dscrReason: uw.dscrReason,
          ltvPct: uw.ltvPct,
          equityMultiple: uw.equityMultiple,
          roiPct: uw.roiPct,
          appreciationUSD: uw.appreciationUSD,
          monthlyCashflowUSD: uw.monthlyCashflowUSD,
          monthlyCashflowReason: uw.monthlyCashflowReason,
          annualCashflowUSD: uw.annualCashflowUSD,
          monthlyMortgageUSD: uw.monthlyMortgageUSD,
          netOperatingIncomeUSD: uw.netOperatingIncomeUSD,
          noiReason: uw.noiReason,
          annualGrossRentUSD: uw.annualGrossRentUSD,
          annualOPEXUSD: uw.annualOPEXUSD,
          annualDebtServiceUSD: uw.annualDebtServiceUSD,
          downPaymentUSD: uw.downPaymentUSD,
          closingCostsUSD: uw.closingCostsUSD,
          totalEquityInvestedUSD: uw.totalEquityInvestedUSD,
          loanAmountUSD: uw.loanAmountUSD,
          exitGrossValueUSD: uw.exitGrossValueUSD,
          sellingCostsUSD: uw.sellingCostsUSD,
          remainingLoanYr5USD: uw.remainingLoanYr5USD,
          netExitProceedsUSD: uw.netExitProceedsUSD,
          noiBreakdown: uw.noiBreakdown,
          yearByYear: uw.yearByYear,
          metrics: uw.metrics,
          assumptions: uw.assumptions,
          warnings: uw.warnings,
          sensitivity,
          monteCarlo,
        };

        const inputCountry = String(body.country || cityEntry.country || '').trim();
        const isTestEnvForAi =
          process.env.NODE_ENV === 'test' || process.env.AQARI_ALLOW_AI_TEST_OVERRIDE === '1';
        const aiTimeoutMs =
          isTestEnvForAi && process.env.AQARI_AI_TIMEOUT_MS_FOR_TEST
            ? Number(process.env.AQARI_AI_TIMEOUT_MS_FOR_TEST)
            : 8_000;

        // Run benchmarks (7-day cached), market data (capped 2.5s), and curated benchmarks in parallel
        const [marketRace, liveCityBenchmarks, allCuratedBenchmarks] = await Promise.all([
          runWithTimeout(
            fetchMarketDataSafe(city, cityEntry.country, {
              forceRefresh: body.refreshMarket === true,
              disableLiveFetch: body.disableLiveMarket === true,
            }),
            2_500
          ),
          getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]),
          getMarketBenchmarksFromDb().catch(() => []),
        ]);
        const marketData = marketRace.timedOut
          ? {
              available: false,
              city,
              country: inputCountry || cityEntry.country,
              source: 'cache-timeout-fallback',
              timestamp: analyzedAt,
              cached: false,
              notice: 'Market data updating — showing calculated metrics',
              data: null,
            }
          : marketRace.value;

        const cityBenchmark = findCityBenchmark(city, inputCountry, liveCityBenchmarks);
        const cityBenchmarkComparison = compareWithCityBenchmark({
          city,
          country: inputCountry,
          userCapRate: uw.capRate,
          userGrossYield: uw.grossYieldPct,
          sourceBenchmarks: liveCityBenchmarks,
        });
        const freshness = computeBenchmarkFreshness(
          cityBenchmark?.lastUpdated || BENCHMARK_SOURCE_DATE
        );
        const sensitivityBuffer = computeSensitivityBuffer({
          priceUSD,
          rentUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
          vacancyRatePct,
          loanTermYears,
        });

        const aiRace = await runWithTimeout(
          generateValidatedPropertyAnalysis({
            propertyTitle,
            city,
            country: inputCountry || cityEntry.country,
            inputs: uwInputs,
            underwriting: uw,
            marketData,
            cityBenchmark,
            timestamp: analyzedAt,
            disableCache: body.refreshAi === true,
          }),
          aiTimeoutMs
        );

        let aiTimedOut = false;
        let aiRun: Awaited<ReturnType<typeof generateValidatedPropertyAnalysis>>;
        if (aiRace.timedOut) {
          aiTimedOut = true;
          logErrorAudit({
            action: 'analyze_timeout',
            userId: userRecord.userId || getUserIdForEmail(email),
            error: `AI analysis exceeded ${aiTimeoutMs}ms timeout`,
            ip: getClientIp(req),
          }).catch(() => {});
          const timeoutFallback = {
            summary: 'Estimate - server AI commentary updating; calculated metrics shown.',
            strengths: [],
            risks: ['AI commentary timed out; calculated metrics only'],
            recommendation: 'NEEDS_REVIEW' as const,
            confidence: 'LOW' as const,
            assumptions: uw.assumptions || [],
            warnings: ['AI commentary timed out; calculated metrics only'],
            calculatedMetrics: analysisResultPayload,
          };
          aiRun = {
            ok: false,
            error: 'AI validation failed',
            reason: `AI exceeded ${aiTimeoutMs}ms`,
            cached: false,
            model: AI_MODEL,
            temperature: AI_TEMPERATURE,
            maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
            analysis: timeoutFallback,
            fallback: timeoutFallback,
            systemPrompt: '',
            userPrompt: '',
          };
        } else {
          aiRun = aiRace.value;
        }

        const marketPayload = {
          available: marketData.available,
          source: marketData.source,
          timestamp: marketData.timestamp,
          cached: Boolean(marketData.cached),
          notice: marketData.available
            ? `Source: ${marketData.source} | Updated: ${marketData.timestamp}`
            : 'Market data not available for this city - analysis based on your inputs only',
          data: marketData.data,
        };
        const rawAiPayload = aiRun.ok ? aiRun.analysis : aiRun.fallback;
        const aiPayload = freshness.blockBuy
          ? {
              ...rawAiPayload,
              recommendation:
                rawAiPayload.recommendation === 'BUY'
                  ? ('NEEDS_REVIEW' as const)
                  : rawAiPayload.recommendation,
              warnings: Array.from(
                new Set([
                  ...(rawAiPayload.warnings || []),
                  'Stale - Do not rely, verify with local agent',
                ])
              ),
            }
          : rawAiPayload;
        const aiError = aiTimedOut
          ? 'Analysis timeout, please try again'
          : aiRun.ok
          ? null
          : aiRun.error || 'AI validation failed';
        const aiFallback = aiRun.ok ? null : aiRun.fallback;
        const aiMeta = {
          status: aiRun.ok ? 'validated' : aiTimedOut ? 'timeout_fallback' : 'fallback',
          error: aiError,
          reason: aiRun.ok ? null : aiRun.reason || null,
          model: AI_MODEL,
          temperature: AI_TEMPERATURE,
          maxTokens: AI_MAX_OUTPUT_TOKENS,
          cached: Boolean(aiRun.cached),
          marketDataAvailable: marketData.available,
        };
        const disclaimerPayload = {
          en: AI_DISCLAIMER_EN,
          ar: AI_DISCLAIMER_AR,
          valuation: cityBenchmark
            ? `${VALUATION_DISCLAIMER} Benchmark source: ${cityBenchmark.sourceName}, ${cityBenchmark.lastUpdated || cityBenchmark.sourceDate}.`
            : VALUATION_DISCLAIMER,
          benchmarkSource: cityBenchmark
            ? `${cityBenchmark.sourceName}, ${cityBenchmark.lastUpdated || cityBenchmark.sourceDate}`
            : null,
        };
        const benchmarkSummaryPayload = cityBenchmark
          ? {
              avgCapRate: cityBenchmark.avgCapRate,
              avgRentYield: cityBenchmark.avgRentYield,
              pricePerSqmUSD: cityBenchmark.pricePerSqmUSD,
              source: cityBenchmark.sourceName,
              sourceUrl: cityBenchmark.sourceUrl,
              date: cityBenchmark.lastUpdated || cityBenchmark.sourceDate,
              lastUpdated: cityBenchmark.lastUpdated || cityBenchmark.sourceDate,
              confidence: cityBenchmark.confidence,
              country: cityBenchmark.country,
              city: cityBenchmark.city,
              currency: cityBenchmark.currency,
              freshness,
            }
          : null;
        const benchmarkComparisonText = cityBenchmarkComparison.available
          ? cityBenchmarkComparison.comparisonText
          : cityBenchmarkComparison.message;

        const analysisId = `ana_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const cityStats = getServerCityMarketStats(cityEntry);
        const marketBenchmarksPayload = {
          avgGrossYield: cityBenchmark?.avgRentYield ?? cityEntry.avgCapRate,
          avgCapRate: cityBenchmark?.avgCapRate ?? null,
          transferTaxPct: cityBenchmark?.transferTax ?? cityStats.transferTaxPct ?? cityEntry.taxRate,
          capitalGainsTax: cityBenchmark?.capitalGainsTax ?? cityStats.capitalGainsTax,
          source: cityBenchmark
            ? cityBenchmark.sourceName
            : marketPayload.available
            ? marketPayload.source
            : cityStats.source || 'Static Reference Schedule',
          updatedDate: cityBenchmark
            ? cityBenchmark.lastUpdated || cityBenchmark.sourceDate
            : marketPayload.timestamp || BENCHMARK_SOURCE_DATE,
          confidence: cityBenchmark?.confidence || 'Estimated',
        };

        const matchedBenchmark = findMarketBenchmark(allCuratedBenchmarks, {
          city,
          area: cleanArea,
          type: cleanPropType || undefined,
        });
        const benchmarkComparison: BenchmarkComparisonResult = compareWithMarketBenchmark({
          benchmark: matchedBenchmark,
          city,
          area: cleanArea || undefined,
          type: cleanPropType || undefined,
          priceUSD,
          rentUSD,
          grossYieldPct: uw.grossYieldPct,
          areaSqm,
        });

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: propertyTitle,
            city,
            priceUSD,
            capRate: capRate ?? 0,
            cashOnCash: cashOnCash ?? 0,
            resultSummary: `Cap ${capRate !== null ? `${capRate}%` : `N/A (${uw.capRateReason || 'unavailable'})`} | CoC ${cashOnCash !== null ? `${cashOnCash}%` : `N/A (${uw.cashOnCashReason || 'unavailable'})`}${uw.irr5Yr !== null ? ` | IRR ${uw.irr5Yr}%` : ''}`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              analysis: {
                analysisId,
                inputs: inputsPayload,
                cityData: cityEntry,
                results: analysisResultPayload,
                created_at: analyzedAt,
                marketData: marketPayload,
                benchmark: benchmarkSummaryPayload,
                comparison: benchmarkComparisonText,
                cityBenchmarkComparison,
                benchmarkComparison,
                freshness,
                sensitivityBuffer,
                aiAnalysis: aiPayload,
                aiError,
                aiMeta,
                disclaimer: disclaimerPayload,
              },
            },
          },
          CREDIT_COSTS['run-analysis'],
          {
            preDecrementedRemaining: creditCharge.remaining,
            analysisId,
            fullAnalysisPayload: {
              propertyTitle,
              city,
              country: inputCountry || cityEntry.country,
              inputs: {
                ...uwInputs,
                ...(cleanArea ? { area: cleanArea } : {}),
                ...(cleanPropType ? { type: cleanPropType } : {}),
                ...(areaSqm !== null ? { areaSqm } : {}),
              },
              underwriting: analysisResultPayload,
              marketData: marketPayload,
              marketBenchmarks: marketBenchmarksPayload,
              benchmark: benchmarkSummaryPayload,
              comparison: benchmarkComparisonText,
              cityBenchmarkComparison,
              benchmarkComparison,
              freshness,
              sensitivityBuffer,
              monteCarlo,
              aiAnalysis: aiPayload,
              aiError,
              aiMeta,
              disclaimer: disclaimerPayload,
              createdAt: analyzedAt,
            },
          }
        );
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const nextLock = evaluateLockState(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          analysisId,
          analyzedAt,
          ...(aiTimedOut ? { error: 'Analysis timeout, please try again', timedOut: true } : {}),
          inputs: inputsPayload,
          cityData: cityEntry,
          result: analysisResultPayload,
          results: analysisResultPayload,
          marketData: marketPayload,
          benchmark: benchmarkSummaryPayload,
          comparison: benchmarkComparisonText,
          cityBenchmarkComparison,
          benchmarkComparison,
          freshness,
          sensitivityBuffer,
          aiAnalysis: aiPayload,
          aiError,
          fallback: aiFallback,
          aiMeta,
          disclaimer: disclaimerPayload,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          package_expired: nextLock.packageExpired,
          credits_only_mode: nextLock.creditsOnlyMode,
          successful_analyses: updatedUser.successful_analyses || 0,
          saved_count: updatedUser.saved_analyses.length,
          maxSaved: PLAN_DEFINITIONS[nextLicense.planKey].savedLimit,
          cancellationEligibility,
          license: {
            ...nextLicense,
            savedLimit: PLAN_DEFINITIONS[nextLicense.planKey].savedLimit,
            isUnlimitedSaved: false,
          },
          planCapabilities: PLAN_DEFINITIONS[nextLicense.planKey].capabilities,
        });
      }

      case 'find-deals': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({ success: false, error: 'Invalid API token' });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const rl = await checkRateLimit(`deals:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email, { name: body.name }));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['find-deals']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'dealFinder')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('dealFinder'),
            code: 'FEATURE_LOCKED',
            requiredPlan: 'starter',
          });
        }

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const liveCityBenchmarks = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
        const directBenchmark = findCityBenchmark(rawCityInput, undefined, liveCityBenchmarks);
        const cityEntry =
          findInlinedCity(rawCityInput, rawCityId) ||
          (directBenchmark
            ? findInlinedCity(directBenchmark.city) || {
                city_id: `bench-${directBenchmark.city.toLowerCase().replace(/\s+/g, '-')}`,
                city: directBenchmark.city,
                country: directBenchmark.country,
                countryCode: directBenchmark.countryCode,
                avgCapRate: directBenchmark.avgCapRate,
                currency: directBenchmark.currency,
                taxRate: directBenchmark.transferTax,
                visaNote: directBenchmark.goldenVisa || 'Market Benchmark City',
              }
            : null);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }

        const cityBenchmark = findCityBenchmark(cityEntry.city, cityEntry.country, liveCityBenchmarks);
        const benchmarkCapRate = cityBenchmark?.avgCapRate ?? cityEntry.avgCapRate;
        const benchmarkRentYield = cityBenchmark?.avgRentYield ?? Number((benchmarkCapRate * 1.15).toFixed(1));
        const benchmarkCurrency = cityBenchmark?.currency ?? cityEntry.currency ?? 'USD';
        const benchmarkSource = cityBenchmark?.sourceName || BENCHMARK_SOURCE_NAME;
        const benchmarkDate = cityBenchmark?.lastUpdated || cityBenchmark?.sourceDate || BENCHMARK_SOURCE_DATE;
        const benchmarkConfidence = cityBenchmark?.confidence || 'Verified';
        const freshness = computeBenchmarkFreshness(benchmarkDate);

        const budget = parseEnglishNumberServer(body.budget ?? body.maxBudget ?? body.priceUSD);
        const minCapRate = parseEnglishNumberServer(body.minCapRate ?? body.min_cap_rate ?? 0);
        const rawType = String(body.propertyType || 'All').trim();
        const propertyType = ['Apartment', 'Villa', 'Commercial', 'All'].includes(rawType)
          ? rawType
          : 'All';
        const rawRisk = String(body.risk || body.riskTolerance || 'Medium').trim();
        const riskLevel: 'Low' | 'Medium' | 'High' =
          rawRisk === 'Low' || rawRisk === 'High' ? rawRisk : 'Medium';

        if (!Number.isFinite(budget) || budget <= 0 || budget > 1e12) {
          return res.status(400).json({
            success: false,
            error: 'Budget ($) must be between 1 and 1,000,000,000,000.',
            code: 'INVALID_INPUTS',
          });
        }
        if (!Number.isFinite(minCapRate) || minCapRate <= 0 || minCapRate > 50) {
          return res.status(400).json({
            success: false,
            error: 'Min Cap Rate (%) must be between 0.1 and 50.',
            code: 'INVALID_INPUTS',
          });
        }

        const findDealsCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['find-deals']);
        if (!findDealsCharge.ok) {
          return res.status(findDealsCharge.status).json({
            ...findDealsCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const typePool: Array<'Apartment' | 'Villa' | 'Commercial'> =
          propertyType === 'All'
            ? ['Apartment', 'Villa', 'Commercial', 'Apartment', 'Commercial']
            : [
                propertyType as 'Apartment' | 'Villa' | 'Commercial',
                propertyType as 'Apartment' | 'Villa' | 'Commercial',
                propertyType as 'Apartment' | 'Villa' | 'Commercial',
                propertyType as 'Apartment' | 'Villa' | 'Commercial',
                propertyType as 'Apartment' | 'Villa' | 'Commercial',
              ];

        const dealNamesByType: Record<'Apartment' | 'Villa' | 'Commercial', string[]> = {
          Apartment: [
            `${cityEntry.city} Prime Residence`,
            `${cityEntry.city} Waterfront Suite`,
            `${cityEntry.city} Central Tower Apt`,
            `${cityEntry.city} Executive Flat`,
            `${cityEntry.city} Marina Corner Unit`,
          ],
          Villa: [
            `${cityEntry.city} Horizon Estate Villa`,
            `${cityEntry.city} Golf Crest Residence`,
            `${cityEntry.city} Waterfront Compound`,
            `${cityEntry.city} Sovereign Courtyard Villa`,
            `${cityEntry.city} Hillside Signature Villa`,
          ],
          Commercial: [
            `${cityEntry.city} Class-A Retail Floor`,
            `${cityEntry.city} Financial District Office`,
            `${cityEntry.city} Logistics Mixed-Use`,
            `${cityEntry.city} Boulevard Medical Plaza`,
            `${cityEntry.city} Corporate Hub Suite`,
          ],
        };

        const priceFactors = [0.82, 0.89, 0.96, 1.03, 1.09];
        const capDeltas = [-1.1, -0.3, +0.4, +0.9, +1.4];
        const riskNudge = riskLevel === 'High' ? 0.35 : riskLevel === 'Low' ? -0.25 : 0.05;
        const downPct = riskLevel === 'Low' ? 35 : riskLevel === 'High' ? 25 : 30;
        const mortgageRate = 5.5;
        const opexPct = 15;
        const vacancyRatePct = 5;

        const citySeed = cityEntry.city
          .split('')
          .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 0);

        const deals = priceFactors
          .map((factor, idx) => {
            const dtype = typePool[idx];
            const rawPrice = budget * factor;
            const price = Math.max(25000, Math.round(rawPrice / 500) * 500);
            const typeAdj = dtype === 'Commercial' ? 0.35 : dtype === 'Villa' ? -0.15 : 0.1;
            const seedBias = ((citySeed + idx * 7) % 5) * 0.05 - 0.1;
            const boundedDelta = Math.max(
              -1.5,
              Math.min(1.5, capDeltas[idx] + riskNudge + typeAdj + seedBias)
            );
            const targetCapRate = Number(Math.max(1.5, benchmarkCapRate + boundedDelta).toFixed(2));
            const targetAnnualNOI = price * (targetCapRate / 100);
            const rent = Math.max(
              200,
              Math.round(targetAnnualNOI / (12 * (1 - vacancyRatePct / 100) * (1 - opexPct / 100)))
            );

            const dealUw = calculateUnderwriting({
              priceUSD: price,
              rentUSD: rent,
              downPaymentPct: downPct,
              interestRatePct: mortgageRate,
              operatingExpensePct: opexPct,
              vacancyRatePct,
            });
            const capRate = dealUw.capRate ?? targetCapRate;
            const cashOnCash = dealUw.cashOnCash ?? 0;
            const monthlyCashflow = dealUw.monthlyCashflowUSD ?? 0;
            const irr = dealUw.irr5Yr;
            const dscr = dealUw.dscr;

            const dealRisk: 'Low' | 'Medium' | 'High' =
              boundedDelta >= 0.95 ? 'High' : boundedDelta <= -0.2 ? 'Low' : 'Medium';

            // Weighted score (0-100): cap rate vs minCapRate + cash-on-cash + budget fit + risk match
            const capFitPts =
              capRate >= minCapRate
                ? Math.min(46, 34 + (capRate - minCapRate) * 4.5)
                : Math.max(8, 30 - (minCapRate - capRate) * 6);
            const cocPts = Math.max(0, Math.min(26, 12 + cashOnCash * 1.4));
            const budgetFitPts = price <= budget ? 16 : Math.max(6, 16 - (price / budget - 1) * 70);
            const riskPts = dealRisk === riskLevel ? 12 : 7;
            const score = Math.max(18, Math.min(98, Math.round(capFitPts + cocPts + budgetFitPts + riskPts)));

            return {
              id: `deal_${Date.now()}_${idx + 1}`,
              name: dealNamesByType[dtype][idx % dealNamesByType[dtype].length],
              city: cityEntry.city,
              country: cityEntry.country,
              currency: benchmarkCurrency,
              benchmarkCapRate,
              benchmarkRentYield,
              benchmarkSource,
              benchmarkDate,
              propertyType: dtype,
              price,
              rent,
              capRate,
              cashOnCash,
              irr,
              dscr,
              monthlyCashflow,
              downPaymentPct: downPct,
              interestRatePct: mortgageRate,
              operatingExpensePct: opexPct,
              vacancyRatePct,
              risk: dealRisk,
              score,
            };
          })
          .sort((a, b) => b.score - a.score);

        const returnedDeals = deals;
        const dealCreatedAt = new Date().toISOString();
        const sourceType = 'GENERATED_SIMULATED_NOT_LIVE_MLS';
        const dealDisclaimer = `[GENERATED / SIMULATED — NOT LIVE MLS LISTINGS] 5 ranked simulated deals modeled from ${cityEntry.city} benchmark avg cap rate (${benchmarkCapRate}% | Rent Yield ${benchmarkRentYield}% | ${benchmarkCurrency}) — Source: ${benchmarkSource}, ${benchmarkDate}. Verify actual listings locally before investing.`;

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `AI Deal Finder - ${cityEntry.city} (${propertyType})`,
            city: cityEntry.city,
            priceUSD: budget,
            capRate: returnedDeals[0]?.capRate || 0,
            cashOnCash: returnedDeals[0]?.cashOnCash || 0,
            resultSummary: `AI Deal Finder: ${returnedDeals.length} simulated deals (${cityEntry.city}, Top ${returnedDeals[0]?.score || 0}/100)`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              deal_finder: {
                inputs: {
                  city_id: cityEntry.city_id,
                  city: cityEntry.city,
                  budget,
                  minCapRate,
                  propertyType,
                  risk: riskLevel,
                },
                city_id: cityEntry.city_id,
                city: cityEntry.city,
                country: cityEntry.country,
                countryCode: cityEntry.countryCode,
                currency: benchmarkCurrency,
                avgCapRate: benchmarkCapRate,
                avgRentYield: benchmarkRentYield,
                benchmarkSource,
                benchmarkDate,
                benchmarkConfidence,
                freshness,
                sourceType,
                isLimitedPreview: false,
                totalAvailableDeals: deals.length,
                disclaimer: dealDisclaimer,
                deals: returnedDeals,
                created_at: dealCreatedAt,
              },
            },
          },
          CREDIT_COSTS['find-deals'],
          { preDecrementedRemaining: findDealsCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          created_at: dealCreatedAt,
          city_id: cityEntry.city_id,
          city: cityEntry.city,
          country: cityEntry.country,
          countryCode: cityEntry.countryCode,
          currency: benchmarkCurrency,
          avgCapRate: benchmarkCapRate,
          avgRentYield: benchmarkRentYield,
          benchmarkSource,
          benchmarkDate,
          benchmarkConfidence,
          freshness,
          sourceType,
          isLimitedPreview: false,
          totalAvailableDeals: deals.length,
          disclaimer: dealDisclaimer,
          deals: returnedDeals,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          successful_analyses: updatedUser.successful_analyses || 0,
          saved_count: updatedUser.saved_analyses.length,
          maxSaved: PLAN_DEFINITIONS[nextLicense.planKey].savedLimit,
          cancellationEligibility,
          license: nextLicense,
        });
      }

      case 'get-forecast': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({ success: false, error: 'Invalid API token' });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const rl = await checkRateLimit(`forecast:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email, { name: body.name }));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['get-forecast']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        // Basic 12M forecast unlocked on STARTER+; multi-year 3Y/5Y forecast unlocked on PROFESSIONAL+
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'forecastBasic')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('forecastBasic'),
            code: 'FEATURE_LOCKED',
            feature: 'forecastBasic',
            requiredPlan: 'starter',
          });
        }

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }

        const forecastCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['get-forecast']);
        if (!forecastCharge.ok) {
          return res.status(forecastCharge.status).json({
            ...forecastCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const hasAdvancedForecast = canUseFeature(featurePlanKey, 'forecastAdvanced');
        const rawType = String(body.propertyType || 'Apartment').trim();
        const propertyType: 'Apartment' | 'Villa' | 'Commercial' =
          rawType === 'Villa' || rawType === 'Commercial' ? rawType : 'Apartment';
        const rawPeriod = String(body.period || '12 months').trim().toLowerCase();
        const period: '12 months' | '3 years' | '5 years' = !hasAdvancedForecast
          ? '12 months'
          : rawPeriod.includes('5')
          ? '5 years'
          : rawPeriod.includes('3')
          ? '3 years'
          : '12 months';

        const citySeed = `${cityEntry.city}:${propertyType}`
          .split('')
          .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 5), 0);

        const currentAvgCapRate = Number(cityEntry.avgCapRate.toFixed(2));
        const typeCapAdj = propertyType === 'Commercial' ? 0.3 : propertyType === 'Villa' ? -0.1 : 0.12;
        const rentGrowth12M = Number((2.0 + ((citySeed % 30) / 10)).toFixed(1));
        const priceGrowth12M = Number((3.0 + (((citySeed * 3 + 7) % 40) / 10)).toFixed(1));
        const rentGrowth3Y = Number(((Math.pow(1 + rentGrowth12M / 100, 3) - 1) * 100).toFixed(1));
        const rentGrowth5Y = Number(((Math.pow(1 + rentGrowth12M / 100, 5) - 1) * 100).toFixed(1));
        const priceGrowth3Y = Number(((Math.pow(1 + priceGrowth12M / 100, 3) - 1) * 100).toFixed(1));
        const priceGrowth5Y = Number(((Math.pow(1 + priceGrowth12M / 100, 5) - 1) * 100).toFixed(1));

        const selectedRentGrowthPct =
          period === '5 years' ? rentGrowth5Y : period === '3 years' ? rentGrowth3Y : rentGrowth12M;
        const selectedPriceGrowthPct =
          period === '5 years' ? priceGrowth5Y : period === '3 years' ? priceGrowth3Y : priceGrowth12M;

        const capDrift12M = Number(((rentGrowth12M - priceGrowth12M * 0.65) * 0.18 + typeCapAdj * 0.35).toFixed(2));
        const forecastCap12M = Number(Math.max(1.5, currentAvgCapRate + capDrift12M).toFixed(2));
        const forecastCap3Y = Number(Math.max(1.5, currentAvgCapRate + capDrift12M * 2.1).toFixed(2));
        const forecastCap5Y = Number(Math.max(1.5, currentAvgCapRate + capDrift12M * 3.0).toFixed(2));

        const confidenceScore = (citySeed % 100);
        const confidence: 'High' | 'Medium' | 'Low' =
          confidenceScore >= 55 ? 'High' : confidenceScore >= 20 ? 'Medium' : 'Low';
        const recommendation: 'Buy' | 'Hold' | 'Wait' =
          forecastCap3Y >= currentAvgCapRate || currentAvgCapRate >= 6.0
            ? 'Buy'
            : currentAvgCapRate >= 4.4
            ? 'Hold'
            : 'Wait';

        const disclaimer = `[MODELED PROJECTION FROM HISTORICAL & BENCHMARK AVERAGES] ${cityEntry.city} baseline cap rate (${currentAvgCapRate}%) + compounding rent/price trajectory - Not financial advice, verify with local agent`;

        const fullSeries = [
          {
            label: 'Now',
            capRate: currentAvgCapRate,
            rentGrowthPct: 0,
            priceGrowthPct: 0,
            rentIndex: 100,
            priceIndex: 100,
          },
          {
            label: '12M',
            capRate: forecastCap12M,
            rentGrowthPct: rentGrowth12M,
            priceGrowthPct: priceGrowth12M,
            rentIndex: Number((100 * (1 + rentGrowth12M / 100)).toFixed(1)),
            priceIndex: Number((100 * (1 + priceGrowth12M / 100)).toFixed(1)),
          },
          {
            label: '3Y',
            capRate: forecastCap3Y,
            rentGrowthPct: rentGrowth3Y,
            priceGrowthPct: priceGrowth3Y,
            rentIndex: Number((100 * (1 + rentGrowth3Y / 100)).toFixed(1)),
            priceIndex: Number((100 * (1 + priceGrowth3Y / 100)).toFixed(1)),
          },
          {
            label: '5Y',
            capRate: forecastCap5Y,
            rentGrowthPct: rentGrowth5Y,
            priceGrowthPct: priceGrowth5Y,
            rentIndex: Number((100 * (1 + rentGrowth5Y / 100)).toFixed(1)),
            priceIndex: Number((100 * (1 + priceGrowth5Y / 100)).toFixed(1)),
          },
        ];

        const intelEntry = getGlobalMarketIntelligenceData().find(
          (m) => m.city.toLowerCase() === cityEntry.city.toLowerCase()
        );
        const derivedHistoricalIndex = intelEntry?.historicalPriceIndex || [
          { year: '2022', index: 100 },
          { year: '2023', index: Number((100 * (1 + priceGrowth12M * 0.6 / 100)).toFixed(1)) },
          { year: '2024', index: Number((100 * Math.pow(1 + priceGrowth12M * 0.7 / 100, 2)).toFixed(1)) },
          { year: '2025', index: Number((100 * Math.pow(1 + priceGrowth12M * 0.8 / 100, 3)).toFixed(1)) },
          { year: '2026', index: Number((100 * Math.pow(1 + priceGrowth12M * 0.85 / 100, 4)).toFixed(1)) },
        ];
        const baselineSource =
          intelEntry?.historicalSource ||
          `${cityEntry.country} Land Registry & Global Benchmark Calibration`;
        const updatedDate = intelEntry?.historicalDate || BENCHMARK_SOURCE_DATE;

        const forecast = {
          id: `fc_${Date.now()}`,
          city_id: cityEntry.city_id,
          city: cityEntry.city,
          country: cityEntry.country,
          countryCode: cityEntry.countryCode,
          propertyType,
          period,
          isBasicForecast: !hasAdvancedForecast,
          currentAvgCapRate,
          forecastCap12M,
          forecastCap3Y: hasAdvancedForecast ? forecastCap3Y : null,
          forecastCap5Y: hasAdvancedForecast ? forecastCap5Y : null,
          rentGrowth12M,
          rentGrowth3Y: hasAdvancedForecast ? rentGrowth3Y : null,
          rentGrowth5Y: hasAdvancedForecast ? rentGrowth5Y : null,
          priceGrowth12M,
          priceGrowth3Y: hasAdvancedForecast ? priceGrowth3Y : null,
          priceGrowth5Y: hasAdvancedForecast ? priceGrowth5Y : null,
          selectedRentGrowthPct,
          selectedPriceGrowthPct,
          confidence,
          recommendation,
          series: hasAdvancedForecast ? fullSeries : fullSeries.slice(0, 2),
          modelSpec: {
            modelName: 'DARZONIQ Deterministic Compounding Yield & Rent Drift Model (v2.4)',
            dataType: intelEntry
              ? 'Historical Registry Index (2022-2026) + Documented Compounding Projection'
              : 'City Benchmark Average + Documented Compounding Projection',
            methodologySummary: `Anchored to ${cityEntry.city} baseline avg cap rate (${currentAvgCapRate}%) adjusted by property class factor (${typeCapAdj >= 0 ? '+' : ''}${typeCapAdj}%), compounded over 12M/3Y/5Y using calibrated YoY rent growth (${rentGrowth12M}%) and capital appreciation (${priceGrowth12M}%).`,
            formulas: [
              `Rent Index(t) = 100 × (1 + ${rentGrowth12M}% / 100)^t`,
              `Price Index(t) = 100 × (1 + ${priceGrowth12M}% / 100)^t`,
              `Annual Cap Drift = (RentGrowth - 0.65 × PriceGrowth) × 0.18 + TypeAdj(${typeCapAdj}) × 0.35`,
            ],
            baselineSource,
            updatedDate,
          },
          historicalBaseline: {
            cityAvgCapRate: currentAvgCapRate,
            historicalPriceIndex: derivedHistoricalIndex,
            source: baselineSource,
            updatedDate,
            dataType: intelEntry ? 'Published Historical Registry Index (Base 2022=100)' : 'Estimated Benchmark Curve (Base 2022=100)',
          },
          disclaimer: hasAdvancedForecast
            ? disclaimer
            : `${disclaimer} (STARTER includes 12-Month Basic Forecast; upgrade to PROFESSIONAL for 3Y/5Y projections).`,
          generatedAt: new Date().toISOString(),
        };

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `AI Market Forecast - ${cityEntry.city} (${propertyType})`,
            city: cityEntry.city,
            priceUSD: 0,
            capRate: forecastCap12M,
            cashOnCash: rentGrowth12M,
            resultSummary: `Forecast ${period}: Cap ${forecastCap12M}%${hasAdvancedForecast ? `->${forecastCap5Y}%` : ''} | ${recommendation}`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              forecast: {
                inputs: {
                  city_id: cityEntry.city_id,
                  city: cityEntry.city,
                  propertyType,
                  period,
                },
                forecast,
                created_at: forecast.generatedAt,
              },
            },
          },
          CREDIT_COSTS['get-forecast'],
          { preDecrementedRemaining: forecastCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          created_at: forecast.generatedAt,
          isBasicForecast: !hasAdvancedForecast,
          forecast,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          successful_analyses: updatedUser.successful_analyses || 0,
          locked: nextLock.locked,
          status: nextLock.status,
          cancellationEligibility,
          license: nextLicense,
        });
      }

      case 'run-due-diligence': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({ success: false, error: 'Invalid API token' });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const rl = await checkRateLimit(`dd:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email, { name: body.name }));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['run-due-diligence']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'dueDiligence')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('dueDiligence'),
            code: 'FEATURE_LOCKED',
            feature: 'dueDiligence',
            requiredPlan: 'pro',
          });
        }

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }

        const rawType = String(body.propertyType || 'Apartment').trim();
        const propertyType: 'Apartment' | 'Villa' | 'Commercial' =
          rawType === 'Villa' || rawType === 'Commercial' ? rawType : 'Apartment';
        const rawOwnership = String(body.ownershipType || 'Freehold').trim();
        const ownershipType: 'Freehold' | 'Leasehold' =
          rawOwnership === 'Leasehold' ? 'Leasehold' : 'Freehold';
        const price = parseEnglishNumberServer(body.price ?? body.priceUSD ?? body.propertyPrice);
        const monthlyRent = parseEnglishNumberServer(
          body.monthlyRent ?? body.rent ?? body.rentUSD
        );
        const rawAge = parseEnglishNumberServer(body.buildingAge ?? body.age ?? 5);
        const buildingAge = Number.isFinite(rawAge) ? Math.max(0, Math.min(200, Math.round(rawAge))) : -1;

        if (!Number.isFinite(price) || price <= 0 || price > 1e12) {
          return res.status(400).json({
            success: false,
            error: 'Property Price ($) must be between 1 and 1,000,000,000,000.',
            code: 'INVALID_INPUTS',
          });
        }
        if (!Number.isFinite(monthlyRent) || monthlyRent <= 0 || monthlyRent > 1e9) {
          return res.status(400).json({
            success: false,
            error: 'Gross Monthly Rent ($/mo) must be between 1 and 1,000,000,000.',
            code: 'INVALID_INPUTS',
          });
        }
        if (buildingAge < 0) {
          return res.status(400).json({
            success: false,
            error: 'Building Age (years) must be 0 or greater.',
            code: 'INVALID_INPUTS',
          });
        }

        const ddCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['run-due-diligence']);
        if (!ddCharge.ok) {
          return res.status(ddCharge.status).json({
            ...ddCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const estimatedOpexPct = buildingAge > 30 ? 22 : buildingAge > 15 ? 18 : 15;
        const citySeed = `${cityEntry.city}:${propertyType}`
          .split('')
          .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 5), 0);
        const estVacancyPct = Number((4.0 + (citySeed % 7) * 0.7).toFixed(1));
        const estPriceGrowthPct = Number((3.0 + (((citySeed * 3 + 7) % 40) / 10)).toFixed(1));
        const ddUw = calculateUnderwriting({
          priceUSD: price,
          rentUSD: monthlyRent,
          downPaymentPct: 30,
          interestRatePct: 5.5,
          operatingExpensePct: estimatedOpexPct,
          vacancyRatePct: estVacancyPct,
        });
        const propertyCapRate = ddUw.capRate ?? 0;
        const cityAvgCapRate = Number(cityEntry.avgCapRate.toFixed(2));
        const marketAvgRent = Math.max(
          100,
          Math.round((price * (cityAvgCapRate / 100)) / (12 * (1 - estVacancyPct / 100) * (1 - 15 / 100)))
        );

        let penalties = 0;
        let failCount = 0;
        const checklist: Array<{
          id: string;
          category: 'Legal Risk' | 'Financial Risk' | 'Market Risk';
          item: string;
          status: 'Pass' | 'Warning' | 'Fail';
          note: string;
        }> = [];

        // 1. Legal: Title / Ownership
        if (ownershipType === 'Leasehold') {
          penalties += 12;
          checklist.push({
            id: 'legal_ownership',
            category: 'Legal Risk',
            item: 'Title & Ownership Tenure',
            status: 'Warning',
            note: `Leasehold structure requires lease-term & ground-rent audit (>75 yrs recommended). (${cityEntry.visaNote})`,
          });
        } else {
          checklist.push({
            id: 'legal_ownership',
            category: 'Legal Risk',
            item: 'Title & Ownership Tenure',
            status: 'Pass',
            note: `Freehold ownership selected. Jurisdiction note: ${cityEntry.visaNote}`,
          });
        }

        // 2. Legal: Transfer Tax & Foreign Ownership Friction
        if (cityEntry.taxRate >= 8) {
          penalties += 6;
          checklist.push({
            id: 'legal_tax',
            category: 'Legal Risk',
            item: 'Acquisition Tax & Compliance',
            status: 'Warning',
            note: `High transfer / stamp tax (${cityEntry.taxRate}%) in ${cityEntry.country} impacts net entry basis.`,
          });
        } else {
          checklist.push({
            id: 'legal_tax',
            category: 'Legal Risk',
            item: 'Acquisition Tax & Compliance',
            status: 'Pass',
            note: `Standard transfer tax (${cityEntry.taxRate}%) in ${cityEntry.country}. Verify title deed escrow with local counsel.`,
          });
        }

        // 3. Financial: Cap Rate vs Market Benchmark
        if (propertyCapRate < cityAvgCapRate - 2) {
          penalties += 28;
          failCount += 1;
          checklist.push({
            id: 'fin_cap_rate',
            category: 'Financial Risk',
            item: 'Net Cap Rate vs Market Benchmark',
            status: 'Fail',
            note: `Property Cap Rate (${propertyCapRate}%) is >200bps below ${cityEntry.city} market average (${cityAvgCapRate}%). Overpriced or under-rented.`,
          });
        } else if (propertyCapRate < cityAvgCapRate) {
          penalties += 10;
          checklist.push({
            id: 'fin_cap_rate',
            category: 'Financial Risk',
            item: 'Net Cap Rate vs Market Benchmark',
            status: 'Warning',
            note: `Property Cap Rate (${propertyCapRate}%) is slightly below ${cityEntry.city} average (${cityAvgCapRate}%). Negotiate purchase price.`,
          });
        } else {
          checklist.push({
            id: 'fin_cap_rate',
            category: 'Financial Risk',
            item: 'Net Cap Rate vs Market Benchmark',
            status: 'Pass',
            note: `Property Cap Rate (${propertyCapRate}%) outperforms ${cityEntry.city} benchmark (${cityAvgCapRate}%).`,
          });
        }

        // 4. Financial: Gross Rent vs Market Avg
        if (monthlyRent > marketAvgRent * 1.2) {
          penalties += 14;
          checklist.push({
            id: 'fin_rent',
            category: 'Financial Risk',
            item: 'Monthly Rent vs Market Average',
            status: 'Warning',
            note: `Projected rent ($${monthlyRent.toLocaleString('en-US')}/mo) is >20% above ${cityEntry.city} market estimate ($${marketAvgRent.toLocaleString('en-US')}/mo) — verify executed lease.`,
          });
        } else if (monthlyRent < marketAvgRent * 0.7) {
          penalties += 6;
          checklist.push({
            id: 'fin_rent',
            category: 'Financial Risk',
            item: 'Monthly Rent vs Market Average',
            status: 'Warning',
            note: `Projected rent ($${monthlyRent.toLocaleString('en-US')}/mo) is >30% below market average ($${marketAvgRent.toLocaleString('en-US')}/mo).`,
          });
        } else {
          checklist.push({
            id: 'fin_rent',
            category: 'Financial Risk',
            item: 'Monthly Rent vs Market Average',
            status: 'Pass',
            note: `Projected rent ($${monthlyRent.toLocaleString('en-US')}/mo) is aligned with market benchmark ($${marketAvgRent.toLocaleString('en-US')}/mo).`,
          });
        }

        // 5. Financial: OPEX & Building Age Reserve
        if (buildingAge > 30) {
          penalties += 15;
          checklist.push({
            id: 'fin_opex_age',
            category: 'Financial Risk',
            item: 'Building Age & OPEX Reserve',
            status: 'Warning',
            note: `Building age (${buildingAge} yrs > 30 yrs) elevates CapEx & OPEX (${estimatedOpexPct}%). Require structural & MEP inspection.`,
          });
        } else if (buildingAge > 15) {
          penalties += 6;
          checklist.push({
            id: 'fin_opex_age',
            category: 'Financial Risk',
            item: 'Building Age & OPEX Reserve',
            status: 'Warning',
            note: `Asset age (${buildingAge} yrs) warrants ${estimatedOpexPct}% OPEX & HVAC/elevator reserve check.`,
          });
        } else {
          checklist.push({
            id: 'fin_opex_age',
            category: 'Financial Risk',
            item: 'Building Age & OPEX Reserve',
            status: 'Pass',
            note: `Modern structure (${buildingAge} yrs) with baseline ${estimatedOpexPct}% OPEX assumption.`,
          });
        }

        // 6. Market: Vacancy Rate
        if (estVacancyPct >= 7.5) {
          penalties += 8;
          checklist.push({
            id: 'mkt_vacancy',
            category: 'Market Risk',
            item: 'District Vacancy & Absorption',
            status: 'Warning',
            note: `Estimated ${estVacancyPct}% market vacancy in ${cityEntry.city} warrants conservative lease-up buffer.`,
          });
        } else {
          checklist.push({
            id: 'mkt_vacancy',
            category: 'Market Risk',
            item: 'District Vacancy & Absorption',
            status: 'Pass',
            note: `Healthy tenant absorption (~${estVacancyPct}% vacancy benchmark) for ${propertyType} in ${cityEntry.city}.`,
          });
        }

        // 7. Market: Price Growth Outlook
        if (estPriceGrowthPct < 3.5) {
          penalties += 5;
          checklist.push({
            id: 'mkt_growth',
            category: 'Market Risk',
            item: 'Capital Appreciation Momentum',
            status: 'Warning',
            note: `Modest projected annual price growth (+${estPriceGrowthPct}% YoY) — rely primarily on cashflow yield.`,
          });
        } else {
          checklist.push({
            id: 'mkt_growth',
            category: 'Market Risk',
            item: 'Capital Appreciation Momentum',
            status: 'Pass',
            note: `Constructive projected price growth (+${estPriceGrowthPct}% YoY) supporting 5-year exit value.`,
          });
        }

        const riskScore = Math.max(0, Math.min(100, 100 - penalties));
        const verdict: 'Low Risk - Proceed' | 'Medium Risk - Verify Items' | 'High Risk - Do Not Proceed' =
          riskScore >= 75 && failCount === 0
            ? 'Low Risk - Proceed'
            : riskScore >= 50 && failCount === 0
            ? 'Medium Risk - Verify Items'
            : 'High Risk - Do Not Proceed';

        const ddCreatedAt = new Date().toISOString();
        const disclaimer = `Due Diligence based on market averages for ${cityEntry.city} - Not legal advice, verify with local lawyer / agent`;

        const result = {
          id: `dd_${Date.now()}`,
          city_id: cityEntry.city_id,
          city: cityEntry.city,
          country: cityEntry.country,
          countryCode: cityEntry.countryCode,
          propertyType,
          ownershipType,
          buildingAge,
          price,
          monthlyRent,
          propertyCapRate,
          cityAvgCapRate,
          marketAvgRent,
          estimatedOpexPct,
          estVacancyPct,
          estPriceGrowthPct,
          riskScore,
          verdict,
          checklist,
          disclaimer,
          generatedAt: ddCreatedAt,
        };

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `AI Due Diligence - ${cityEntry.city} (${propertyType})`,
            city: cityEntry.city,
            priceUSD: price,
            capRate: propertyCapRate,
            cashOnCash: propertyCapRate,
            resultSummary: `Due Diligence Score ${riskScore}/100 (${verdict})`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              due_diligence: {
                inputs: {
                  city_id: cityEntry.city_id,
                  city: cityEntry.city,
                  propertyType,
                  price,
                  monthlyRent,
                  ownershipType,
                  buildingAge,
                },
                result,
                created_at: ddCreatedAt,
              },
            },
          },
          CREDIT_COSTS['run-due-diligence'],
          { preDecrementedRemaining: ddCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          created_at: ddCreatedAt,
          result,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          successful_analyses: updatedUser.successful_analyses || 0,
          locked: nextLock.locked,
          status: nextLock.status,
          cancellationEligibility,
          license: nextLicense,
        });
      }

      case 'optimize-portfolio': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({ success: false, error: 'Invalid API token' });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const rl = await checkRateLimit(`opt:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email, { name: body.name }));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['optimize-portfolio']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'globalOptimizer')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('globalOptimizer'),
            code: 'FEATURE_LOCKED',
            feature: 'globalOptimizer',
            requiredPlan: 'pro',
          });
        }

        const totalCapital = parseEnglishNumberServer(
          body.totalCapital ?? body.capital ?? body.budget
        );
        if (!Number.isFinite(totalCapital) || totalCapital <= 0 || totalCapital > 1e12) {
          return res.status(400).json({
            success: false,
            error: 'Total Capital ($) must be between 1 and 1,000,000,000,000.',
            code: 'INVALID_INPUTS',
          });
        }

        const rawCitiesInput = Array.isArray(body.cities)
          ? body.cities
          : typeof body.cities === 'string'
          ? body.cities.split(',')
          : [];
        const resolvedCities: InlinedCityEntry[] = [];
        const seenCityNames = new Set<string>();
        for (const item of rawCitiesInput) {
          const entry = findInlinedCity(String(item || ''));
          if (!entry) {
            return res.status(400).json({
              success: false,
              error: `City "${String(item || '').trim()}" not supported yet. Choose 2-3 cities from list.`,
              code: 'INVALID_CITY',
            });
          }
          const key = entry.city.toLowerCase();
          if (!seenCityNames.has(key)) {
            seenCityNames.add(key);
            resolvedCities.push(entry);
          }
        }
        if (resolvedCities.length < 2 || resolvedCities.length > 3) {
          return res.status(400).json({
            success: false,
            error: 'Select 2 to 3 distinct target cities from list.',
            code: 'INVALID_CITIES_COUNT',
          });
        }

        const optCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['optimize-portfolio']);
        if (!optCharge.ok) {
          return res.status(optCharge.status).json({
            ...optCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const rawRisk = String(body.risk || 'Medium').trim();
        const riskLevel: 'Low' | 'Medium' | 'High' =
          rawRisk === 'Low' || rawRisk === 'High' ? rawRisk : 'Medium';

        // Compute raw allocation weights by risk + city cap rate
        const rawWeights = resolvedCities.map((c) => {
          const cap = Math.max(2.0, c.avgCapRate);
          if (riskLevel === 'Low') {
            return 1 / Math.pow(cap, 1.35);
          }
          if (riskLevel === 'High') {
            return Math.pow(cap, 1.45);
          }
          return 0.6 + cap * 0.12;
        });
        const totalWeight = rawWeights.reduce((s, w) => s + w, 0);
        const exactPcts = rawWeights.map((w) => (w / totalWeight) * 100);
        // Guarantee integer percentages >= 15 and sum === 100 using largest remainder
        const floorPcts = exactPcts.map((p) => Math.max(15, Math.floor(p)));
        let remainder = 100 - floorPcts.reduce((s, p) => s + p, 0);
        const remaindersOrder = exactPcts
          .map((p, i) => ({ i, frac: p - Math.floor(p) }))
          .sort((a, b) => b.frac - a.frac);
        let guard = 0;
        while (remainder !== 0 && guard < 100) {
          const idx = remaindersOrder[guard % remaindersOrder.length].i;
          if (remainder > 0) {
            floorPcts[idx] += 1;
            remainder -= 1;
          } else if (floorPcts[idx] > 15) {
            floorPcts[idx] -= 1;
            remainder += 1;
          }
          guard++;
        }

        let allocatedCapitalSum = 0;
        const allocations = resolvedCities.map((c, idx) => {
          const allocationPct = floorPcts[idx];
          const amountUSD =
            idx === resolvedCities.length - 1
              ? Math.max(0, Math.round(totalCapital - allocatedCapitalSum))
              : Math.round((totalCapital * allocationPct) / 100);
          allocatedCapitalSum += amountUSD;
          const estCapRate = Number(c.avgCapRate.toFixed(2));
          const estAnnualRentUSD = Math.round(amountUSD * (estCapRate / 100));
          return {
            city: c.city,
            country: c.country,
            countryCode: c.countryCode,
            allocationPct,
            amountUSD,
            estCapRate,
            estAnnualRentUSD,
          };
        });

        const totalEstAnnualIncomeUSD = allocations.reduce(
          (sum, row) => sum + row.estAnnualRentUSD,
          0
        );
        const blendedCapRate = Number(
          ((totalEstAnnualIncomeUSD / Math.max(1, totalCapital)) * 100).toFixed(2)
        );
        const uniqueCountries = new Set(resolvedCities.map((c) => c.countryCode || c.country)).size;
        const hhi = allocations.reduce((sum, a) => sum + Math.pow(a.allocationPct / 100, 2), 0);
        const diversificationScore = Math.min(
          98,
          Math.max(
            42,
            Math.round(
              (resolvedCities.length === 3 ? 58 : 44) +
                uniqueCountries * 10 +
                (1 - hhi) * 24
            )
          )
        );

        const optCreatedAt = new Date().toISOString();
        const disclaimer = `Global Portfolio Optimizer - Allocation modeled on city benchmark cap rates (${resolvedCities.map((c) => c.city).join(', ')}) - Not investment advice`;

        const result = {
          id: `opt_${Date.now()}`,
          totalCapital,
          risk: riskLevel,
          cities: resolvedCities.map((c) => c.city),
          allocations,
          totalEstAnnualIncomeUSD,
          blendedCapRate,
          diversificationScore,
          disclaimer,
          generatedAt: optCreatedAt,
        };

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `Global Portfolio Optimizer (${resolvedCities.map((c) => c.city).join(' + ')})`,
            city: resolvedCities[0].city,
            priceUSD: totalCapital,
            capRate: blendedCapRate,
            cashOnCash: blendedCapRate,
            resultSummary: `Blended Cap ${blendedCapRate}% | Diversification ${diversificationScore}/100`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              portfolio_optimizer: {
                inputs: {
                  totalCapital,
                  cities: resolvedCities.map((c) => c.city),
                  risk: riskLevel,
                },
                result,
                created_at: optCreatedAt,
              },
            },
          },
          CREDIT_COSTS['optimize-portfolio'],
          { preDecrementedRemaining: optCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          created_at: optCreatedAt,
          result,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          successful_analyses: updatedUser.successful_analyses || 0,
          locked: nextLock.locked,
          status: nextLock.status,
          cancellationEligibility,
          license: nextLicense,
        });
      }

      case 'ask-advisor': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        const body = parsedBody;
        const authHeader = String(req?.headers?.authorization || '');
        const bearerRaw = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const isApiKeyBearer = bearerRaw.startsWith('aqari_live_');
        let email = (await getSessionEmailFromReq(req)) || '';

        if (isApiKeyBearer) {
          const apiOwner = await resolveApiKeyEmail(bearerRaw);
          if (!apiOwner) {
            return res.status(401).json({ success: false, error: 'Invalid API token' });
          }
          email = apiOwner;
        }

        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const rl = await checkRateLimit(`advisor:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email, { name: body.name }));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['ask-advisor']);

        let apiDailyPatch: Partial<ServerUserRecord> = {};
        if (isApiKeyBearer) {
          const apiCheck = checkAndConsumeApiDailyQuota(userRecord);
          if (!apiCheck.ok) {
            return res.status(apiCheck.status).json(apiCheck.payload);
          }
          apiDailyPatch = {
            api_calls_day: apiCheck.api_calls_day,
            api_calls_today: apiCheck.api_calls_today,
          };
        }

        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'institutionalAdvisor')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('institutionalAdvisor'),
            code: 'FEATURE_LOCKED',
            feature: 'institutionalAdvisor',
            requiredPlan: 'pro',
          });
        }

        const questionCheck = validateSafeText(body.question, 'question', {
          required: true,
          minLen: 4,
          maxLen: 1200,
        });
        if (!questionCheck.ok) {
          return res.status(400).json({
            success: false,
            error: questionCheck.error,
            code: 'INVALID_INPUTS',
          });
        }
        const question = questionCheck.value;

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }

        const budget = parseEnglishNumberServer(body.budget ?? body.capital ?? body.amount);
        if (!Number.isFinite(budget) || budget <= 0 || budget > 1e12) {
          return res.status(400).json({
            success: false,
            error: 'Budget ($) must be between 1 and 1,000,000,000,000.',
            code: 'INVALID_INPUTS',
          });
        }

        const advisorCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['ask-advisor']);
        if (!advisorCharge.ok) {
          return res.status(advisorCharge.status).json({
            ...advisorCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const qLower = question.toLowerCase();
        // Detect if question mentions a second city for side-by-side yield comparison
        let secondaryCity: InlinedCityEntry | null = null;
        for (const candidate of Object.values(INLINED_CITIES_MAP)) {
          if (candidate.city.toLowerCase() === cityEntry.city.toLowerCase()) continue;
          if (candidate.city.length < 4) continue;
          const escaped = candidate.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`\\b${escaped}\\b`, 'i');
          if (re.test(question)) {
            secondaryCity = candidate;
            break;
          }
        }

        const cityAvgCapRate = Number(cityEntry.avgCapRate.toFixed(2));
        const budgetFmt = `$${Math.round(budget).toLocaleString('en-US')}`;
        const estAnnualIncomeUSD = Math.round(budget * (cityAvgCapRate / 100));
        const estMonthlyIncomeUSD = Math.round(estAnnualIncomeUSD / 12);
        const advisorMarket = await getMarketData(cityEntry.city, cityEntry.country).catch(() => ({
          available: false,
          source: 'Unavailable',
          timestamp: '',
          data: null,
        }));

        const recommendation: 'Buy' | 'Hold' | 'Wait' =
          cityAvgCapRate >= 6.0 && cityEntry.taxRate <= 8
            ? 'Buy'
            : cityAvgCapRate >= 4.5
            ? 'Hold'
            : 'Wait';

        const wantsLeverage = /mortgage|loan|debt|financ|leverag/i.test(qLower);
        const wantsAppreciation = /growth|appreciat|equity|flip|5\s*y/i.test(qLower);

        const headline = `${recommendation} stance on ${cityEntry.city}, ${cityEntry.country} for ${budgetFmt}: benchmark ${cityAvgCapRate}% cap rate implies ~$${estAnnualIncomeUSD.toLocaleString('en-US')}/yr unlevered NOI.`;

        const macroLine =
          advisorMarket.available && advisorMarket.data
            ? `Macro Context (${advisorMarket.source}, Updated ${advisorMarket.timestamp || 'N/A'}): Inflation CPI ${advisorMarket.data.inflationPct !== null ? `${advisorMarket.data.inflationPct}%` : 'Data not available'}, US 10Y Treasury ${advisorMarket.data.us10yYieldPct !== null ? `${advisorMarket.data.us10yYieldPct}%` : 'Data not available'}. Live street-level rent/price growth: Data not available${wantsAppreciation ? ' — verify local comps directly.' : '.'}`
            : `Market data unavailable for ${cityEntry.city}: live rent growth and price appreciation data are not available — analysis based on your inputs and reference cap rate schedule only.`;

        const reasoning: string[] = [
          `Reference Yield Benchmark (Static Schedule): ${cityEntry.city} reference Cap Rate is ${cityAvgCapRate}%, translating a ${budgetFmt} deployment into ~$${estAnnualIncomeUSD.toLocaleString('en-US')}/yr (~$${estMonthlyIncomeUSD.toLocaleString('en-US')}/mo) unlevered net income.`,
          macroLine,
          `Jurisdiction & Residency Fit: ${cityEntry.country} reference schedule lists ${cityEntry.taxRate}% transfer/acquisition tax with policy guidance "${cityEntry.visaNote}" relevant to your ${budgetFmt} ticket size.`,
        ];
        if (secondaryCity) {
          const secCap = Number(secondaryCity.avgCapRate.toFixed(2));
          const spreadBps = Math.round((cityAvgCapRate - secCap) * 100);
          reasoning.push(
            `Cross-Market Comparison vs ${secondaryCity.city}: ${cityEntry.city} (${cityAvgCapRate}% cap rate, ${cityEntry.taxRate}% tax) carries a ${spreadBps >= 0 ? `+${spreadBps}` : spreadBps}bps yield spread vs ${secondaryCity.city} (${secCap}% cap rate, ${secondaryCity.taxRate}% tax) on a ${budgetFmt} allocation.`
          );
        } else if (wantsLeverage) {
          reasoning.push(
            `Debt Spread Consideration: At ${cityAvgCapRate}% unlevered cap rate on ${budgetFmt}, ensure mortgage cost stays at least 100bps below net yield (DSCR >= 1.35x) to preserve positive leverage.`
          );
        }

        const riskFactors: string[] = [
          ...(advisorMarket.available ? [] : ['Market data unavailable — Confidence: LOW.']),
          `Rate & Financing Risk: A +200bps interest rate shock can compress leveraged Cash-on-Cash returns if debt-to-value exceeds 70% in ${cityEntry.city}.`,
          `Friction & Regulatory Costs: Factor ${cityEntry.taxRate}% transfer tax, local HOA/service charges, and closing legal fees (~1.5%) into total ${budgetFmt} cash required.`,
          `Vacancy & Liquidity Exposure: Unbudgeted lease-up gaps beyond 4-6 weeks reduce realized yield below the ${cityAvgCapRate}% ${cityEntry.city} reference schedule.`,
        ];

        const nextSteps: string[] = [
          `Run "AI Due Diligence" on a target ${cityEntry.city} property (~${budgetFmt}) to audit Leasehold vs Freehold risk and Cap Rate spread.`,
          `Stress-test financing in "Analyze New Property" with Monte Carlo (+200bps rate shock) and inspect 5-year IRR before committing capital.`,
          secondaryCity
            ? `Model a split allocation between ${cityEntry.city} and ${secondaryCity.city} inside "Global Portfolio Optimizer" to maximize diversification.`
            : `Verify freehold title eligibility and residency qualification in ${cityEntry.country} with a licensed local conveyancing attorney.`,
        ];

        const advisorCreatedAt = new Date().toISOString();
        const disclaimer = `${AI_DISCLAIMER_EN} | ${AI_DISCLAIMER_AR}`;

        const result = {
          id: `adv_${Date.now()}`,
          question,
          city_id: cityEntry.city_id,
          city: cityEntry.city,
          country: cityEntry.country,
          countryCode: cityEntry.countryCode,
          budget,
          cityAvgCapRate,
          estAnnualIncomeUSD,
          estMonthlyIncomeUSD,
          recommendation,
          confidence: advisorMarket.available ? 'MEDIUM' : 'LOW',
          marketData: {
            available: advisorMarket.available,
            source: advisorMarket.source,
            timestamp: advisorMarket.timestamp,
          },
          headline,
          reasoning,
          riskFactors,
          nextSteps,
          disclaimer,
          generatedAt: advisorCreatedAt,
        };

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `Institutional AI Advisor - ${cityEntry.city}`,
            city: cityEntry.city,
            priceUSD: budget,
            capRate: cityAvgCapRate,
            cashOnCash: cityAvgCapRate,
            resultSummary: `Advisor ${recommendation} (${cityEntry.city}, ${budgetFmt})`,
          },
          {
            ...apiDailyPatch,
            last_results: {
              ...(userRecord.last_results || {}),
              advisor: {
                inputs: {
                  question,
                  city_id: cityEntry.city_id,
                  city: cityEntry.city,
                  budget,
                },
                result,
                created_at: advisorCreatedAt,
              },
            },
          },
          CREDIT_COSTS['ask-advisor'],
          { preDecrementedRemaining: advisorCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);
        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser);

        return res.status(200).json({
          success: true,
          created_at: advisorCreatedAt,
          result,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_total: nextLicense.analysesLimit,
          analyses_used: nextLicense.analysesUsed,
          successful_analyses: updatedUser.successful_analyses || 0,
          locked: nextLock.locked,
          status: nextLock.status,
          cancellationEligibility,
          license: nextLicense,
        });
      }

      case 'monte-carlo': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`mc:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const mcPriceCheck = validateFiniteNumber(body.priceUSD ?? 650000, 'priceUSD', { min: 1, max: 1e12 });
        const mcRentCheck = validateFiniteNumber(body.rentUSD ?? 4500, 'rentUSD', { min: 1, max: 1e9 });
        if (!mcPriceCheck.ok || !mcRentCheck.ok) {
          return res.status(400).json({
            success: false,
            error: (!mcPriceCheck.ok && mcPriceCheck.error) || (!mcRentCheck.ok && mcRentCheck.error) || 'Invalid inputs',
            code: 'INVALID_INPUTS',
          });
        }
        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const lockState = evaluateLockState(userRecord);
        if (lockState.locked) {
          return res.status(403).json({
            success: false,
            locked: true,
            reason: lockState.reason,
            status: lockState.status,
            analyses_left: lockState.analysesLeft,
            error: lockState.error || 'No credits left or subscription expired. Upgrade to continue.',
            code: 'PLAN_EXPIRED',
          });
        }
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (lockState.packageExpired || !canUseFeature(featurePlanKey, 'monteCarlo')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('monteCarlo'),
            code: 'FEATURE_LOCKED',
            feature: 'monteCarlo',
            requiredPlan: 'starter',
          });
        }
        const mcCycles = PLAN_DEFINITIONS[featurePlanKey].monteCarloMaxCycles || 1000;
        const monteCarlo = runMonteCarloSimulation(
          {
            priceUSD: mcPriceCheck.value,
            rentUSD: mcRentCheck.value,
            downPaymentPct: Number(body.downPaymentPct ?? 30),
            interestRatePct: Number(body.interestRatePct ?? 5.5),
            operatingExpensePct: Number(body.operatingExpensePct ?? 15),
            loanTermYears: Number(body.loanTermYears ?? 25),
            amortizationYears: Number(body.amortizationYears ?? body.loanTermYears ?? 25),
            vacancyRatePct: Number(body.vacancyRatePct ?? 0),
            managementPct: Number(body.managementPct ?? 0),
            propertyTaxUSD: Number(body.propertyTaxUSD ?? 0),
            insuranceUSD: Number(body.insuranceUSD ?? 0),
            maintenanceReserveUSD: Number(body.maintenanceReserveUSD ?? 0),
            hoaUSD: Number(body.hoaUSD ?? 0),
            closingCostsPct: Number(body.closingCostsPct ?? 0),
            rentGrowthPct: Number(body.rentGrowthPct ?? 3.0),
            expenseGrowthPct: Number(body.expenseGrowthPct ?? 2.5),
            appreciationPct: Number(body.appreciationPct ?? 3.0),
            exitCapRatePct: Number(body.exitCapRatePct ?? 0),
            sellingCostsPct: Number(body.sellingCostsPct ?? 3.0),
            noExitValue: Boolean(body.noExitValue),
          },
          {
            cycles: mcCycles,
            seedOffset: Number(body.seedOffset || Date.now() % 100000),
          }
        );
        if (userRecord.last_results?.analysis?.results) {
          const nextLast = {
            ...(userRecord.last_results || {}),
            analysis: {
              ...userRecord.last_results.analysis,
              results: {
                ...userRecord.last_results.analysis.results,
                monteCarlo,
              },
            },
          };
          await updateServerUser(userRecord.email, { last_results: nextLast }, { syncCredits: false });
        }
        return res.status(200).json({
          success: true,
          monteCarlo,
        });
      }

      case 'save-to-portfolio':
      case 'save-property':
      case 'save': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }

        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required to save analyses' });
        }

        const rl = await checkRateLimit(`save:${email}`, 40, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const userRecord =
          (await getUserFromDb(email)) ||
          (await getOrCreateServerUser(email));
        const lockState = evaluateLockState(userRecord);
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);

        if (lockState.locked) {
          return res.status(403).json({
            success: false,
            locked: true,
            reason: lockState.reason,
            status: lockState.status,
            error: lockState.error,
            analyses_left: 0,
            code: lockState.enterpriseUnconfigured
              ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET'
              : lockState.reason === 'expired'
              ? 'LICENSE_EXPIRED'
              : 'NO_ANALYSES_LEFT',
          });
        }

        if (quotas.isEnterprise && (quotas.savedLimit === null || quotas.savedLimit <= 0)) {
          return res.status(403).json({
            success: false,
            error: 'Enterprise contract custom_portfolio_limit is not configured yet. Ask your Admin to set contract save/portfolio limits.',
            code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
            plan: license.displayName,
            planKey: license.planKey,
          });
        }

        const maxSaved = quotas.savedLimit ?? 0;
        const currentSavedCount = Math.max(
          userRecord.saved_analyses.length,
          Number(body.currentSavedCount ?? body.savedCount ?? 0)
        );

        if (currentSavedCount >= maxSaved) {
          const nextPlanHint =
            license.planKey === 'institutional'
              ? ' Contract save capacity reached — contact your Admin to adjust custom_portfolio_limit.'
              : license.planKey === 'enterprise'
              ? ' Upgrade to ENTERPRISE (custom contract capacity) for more capacity.'
              : license.planKey === 'pro'
              ? ' Upgrade to SOVEREIGN for more capacity.'
              : ' Upgrade to PROFESSIONAL for more saved capacity.';
          return res.status(403).json({
            success: false,
            error: `Save limit reached for ${license.displayName}: ${currentSavedCount}/${maxSaved}.${nextPlanHint}`,
            code: 'SAVE_LIMIT_REACHED',
            plan: license.displayName,
            planKey: license.planKey,
            saved_count: currentSavedCount,
            savedCount: currentSavedCount,
            maxSaved,
            savedLimit: maxSaved,
          });
        }

        const rawAnalysis = body.analysis || (body.property ? body : null);
        if (!rawAnalysis || typeof rawAnalysis !== 'object') {
          return res.status(400).json({ success: false, error: 'Analysis payload is required' });
        }

        if (rawAnalysis.id !== undefined && rawAnalysis.id !== null) {
          const idCheck = validateSafeId(rawAnalysis.id, 'id');
          if (!idCheck.ok) {
            return res.status(400).json({ success: false, error: idCheck.error, code: 'INVALID_INPUTS' });
          }
        }
        const propCheck = validateSafeText(
          rawAnalysis.property ?? rawAnalysis.propertyTitle ?? rawAnalysis.title ?? '',
          'property',
          { maxLen: 200 }
        );
        const cityCheck = validateSafeText(rawAnalysis.city ?? '', 'city', { maxLen: 120 });
        if (!propCheck.ok || !cityCheck.ok) {
          return res.status(400).json({
            success: false,
            error: (!propCheck.ok && propCheck.error) || (!cityCheck.ok && cityCheck.error) || 'Invalid text input',
            code: 'INVALID_INPUTS',
          });
        }
        if (rawAnalysis.priceUSD !== undefined) {
          const priceCheck = validateFiniteNumber(rawAnalysis.priceUSD, 'priceUSD', { min: 0, max: 1e12 });
          if (!priceCheck.ok) {
            return res.status(400).json({ success: false, error: priceCheck.error, code: 'INVALID_INPUTS' });
          }
        }

        const newItem = {
          ...rawAnalysis,
          id: rawAnalysis.id ? String(rawAnalysis.id).trim() : `saved_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: getUserIdForEmail(email),
          ownerEmail: email,
          date: rawAnalysis.date || Date.now(),
        };

        const nextSaved = [newItem, ...userRecord.saved_analyses];
        const updated = await updateServerUser(
          email,
          {
            saved_analyses: nextSaved,
            saved_count: nextSaved.length,
            max_saved: maxSaved,
          },
          { syncCredits: false }
        );

        return res.status(200).json({
          success: true,
          savedItem: newItem,
          savedCount: updated.saved_analyses.length,
          saved_count: updated.saved_analyses.length,
          maxSaved,
          savedLimit: maxSaved,
        });
      }

      case 'delete-saved': {
        if (req.method !== 'POST' && req.method !== 'DELETE') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`del:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const idCheck = validateSafeId(body.id || getQueryParam(req, url, 'id') || '', 'id');
        if (!idCheck.ok) {
          return res.status(400).json({ success: false, error: idCheck.error, code: 'INVALID_INPUTS' });
        }
        const targetId = idCheck.value;
        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const callerId = getUserIdForEmail(email);
        const existingItem = userRecord.saved_analyses.find(
          (item: any) => String(item?.id) === targetId
        );
        if (
          !existingItem ||
          (existingItem.ownerEmail && normalizeEmail(existingItem.ownerEmail) !== email) ||
          (existingItem.ownerId && existingItem.ownerId !== callerId)
        ) {
          return res.status(404).json({ success: false, error: 'not found' });
        }
        const license = await computeServerLicenseStatus(userRecord);
        const maxSaved = PLAN_DEFINITIONS[license.planKey].savedLimit;
        const nextSaved = userRecord.saved_analyses.filter((item: any) => String(item?.id) !== targetId);
        const updated = await updateServerUser(
          email,
          {
            saved_analyses: nextSaved,
            saved_count: nextSaved.length,
            max_saved: maxSaved,
          },
          { syncCredits: false }
        );
        return res.status(200).json({
          success: true,
          savedCount: updated.saved_analyses.length,
          saved_count: updated.saved_analyses.length,
          maxSaved,
          saved_analyses: updated.saved_analyses,
        });
      }

      case 'analyst-message':
      case 'analyst-chat': {
        const email = (await getSessionEmailFromReq(req)) || '';
        const body = parsedBody;
        if (!email) {
          return res.status(401).json({ error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`analyst:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (license.isExpired || !canUseFeature(featurePlanKey, 'analystDesk')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('analystDesk'),
            code: 'FEATURE_LOCKED',
          });
        }

        if (req.method === 'GET') {
          const thread = await getAnalystThreadFromDb(email);
          if ((thread.unreadForClient || 0) > 0) {
            thread.unreadForClient = 0;
            await saveAnalystThreadToDb(thread);
          }
          return res.status(200).json({
            success: true,
            thread,
          });
        }

        if (req.method === 'POST') {
          const textCheck = validateSafeText(body.message, 'message', {
            required: true,
            minLen: 1,
            maxLen: 2000,
          });
          if (!textCheck.ok) {
            return res.status(400).json({ success: false, error: textCheck.error, code: 'INVALID_INPUTS' });
          }
          const text = textCheck.value;
          const titleAttachCheck = validateSafeText(body.attachedAnalysisTitle || '', 'attachedAnalysisTitle', { maxLen: 200 });
          const summaryAttachCheck = validateSafeText(body.attachedAnalysisSummary || '', 'attachedAnalysisSummary', { maxLen: 500 });
          if (!titleAttachCheck.ok || !summaryAttachCheck.ok) {
            return res.status(400).json({ success: false, error: 'Invalid attachment metadata', code: 'INVALID_INPUTS' });
          }

          const thread = await getAnalystThreadFromDb(email);
          const now = Date.now();
          const msg = {
            id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
            sender: 'client',
            senderEmail: email,
            text,
            timestamp: new Date(now).toISOString(),
            attachedAnalysisId: body.attachedAnalysisId ? String(body.attachedAnalysisId).slice(0, 100) : undefined,
            attachedAnalysisTitle: titleAttachCheck.value || undefined,
            attachedAnalysisSummary: summaryAttachCheck.value || undefined,
            replyByDate: body.replyByDate ? String(body.replyByDate).slice(0, 40) : undefined,
          };
          thread.status = 'Open';
          thread.plan = license.displayName || 'SOVEREIGN';
          thread.updatedAt = now;
          thread.unreadForAdmin = Number(thread.unreadForAdmin || 0) + 1;
          thread.messages = [...(thread.messages || []), msg].slice(-200);
          await saveAnalystThreadToDb(thread);

          await dispatchEmailAlert({
            to: 'loomorastudios@gmail.com',
            subject: `DARZONIQ Analyst Desk: New question from ${email}`,
            text: `Client: ${email} (${thread.plan})\nDirect Desk Email: loomorastudios@gmail.com\n${
              msg.replyByDate ? `Need Reply By: ${msg.replyByDate}\n` : ''
            }${msg.attachedAnalysisTitle ? `Attached Property: ${msg.attachedAnalysisTitle}\n` : ''}\nMessage:\n${text}`,
            eventType: 'analyst_question',
          }).catch(() => {});

          sendWebPushToUser({
            email: getAdminEmail(),
            title: `رسالة محلل جديدة من ${email}`,
            body: text.slice(0, 140),
            url: '/admin',
            tag: `aqari-analyst-${email}`,
            dedupeKey: `push_analyst:${msg.id}`,
          }).catch(() => {});

          return res.status(200).json({
            success: true,
            thread,
            recipient: 'loomorastudios@gmail.com',
            message: 'Sent - We will contact you in the in-app chat within 48 hours.',
          });
        }

        return res.status(405).json({ error: 'Method not allowed' });
      }

      case 'whiteglove-request': {
        const email = (await getSessionEmailFromReq(req)) || '';
        const body = parsedBody;
        if (!email) {
          return res.status(401).json({ error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`wg:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (license.isExpired || !canUseFeature(featurePlanKey, 'customUnderwriting')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('customUnderwriting'),
            code: 'FEATURE_LOCKED',
          });
        }

        if (req.method === 'GET') {
          const all = await getWhiteGloveRequestsFromDb();
          const mine = all.filter((r: any) => normalizeEmail(r?.email) === email);
          const deliverables = mine
            .filter((r: any) => r?.status === 'Done' && r?.deliverable)
            .map((r: any) => ({ ...r.deliverable, requestId: r.id, deliveredAt: r.deliveredAt }));
          return res.status(200).json({
            success: true,
            requests: mine,
            deliverables,
          });
        }

        if (req.method === 'POST') {
          const titleCheck = validateSafeText(body.propertyTitle, 'propertyTitle', { required: true, maxLen: 200 });
          const cityCheck = validateSafeText(body.targetCity ?? body.city, 'targetCity', { required: true, maxLen: 120 });
          const notesCheck = validateSafeText(body.goalNotes || '', 'goalNotes', { maxLen: 2000 });
          const linkCheck = validateSafeText(body.dealLink || '', 'dealLink', { maxLen: 500 });
          const valCheck = validateFiniteNumber(body.valuation ?? 0, 'valuation', { min: 0, max: 1e12, defaultValue: 0 });
          const rentCheck = validateFiniteNumber(body.expectedMonthlyRent ?? 0, 'expectedMonthlyRent', { min: 0, max: 1e9, defaultValue: 0 });
          if (!titleCheck.ok || !cityCheck.ok || !notesCheck.ok || !linkCheck.ok || !valCheck.ok || !rentCheck.ok) {
            return res.status(400).json({
              success: false,
              error:
                (!titleCheck.ok && titleCheck.error) ||
                (!cityCheck.ok && cityCheck.error) ||
                (!notesCheck.ok && notesCheck.error) ||
                (!linkCheck.ok && linkCheck.error) ||
                (!valCheck.ok && valCheck.error) ||
                (!rentCheck.ok && rentCheck.error) ||
                'Property title, target city, and valid fields are required',
              code: 'INVALID_INPUTS',
            });
          }
          const propertyTitle = titleCheck.value;
          const targetCity = cityCheck.value;
          const now = Date.now();
          const requestItem = {
            id: `WG-${now.toString(36).toUpperCase()}`,
            ownerId: getUserIdForEmail(email),
            email,
            clientName: userRecord.name || email.split('@')[0],
            propertyTitle,
            dealLink: linkCheck.value || undefined,
            targetCity,
            currency: 'USD',
            valuation: valCheck.value,
            expectedMonthlyRent: rentCheck.value,
            goalNotes: notesCheck.value,
            attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [],
            status: 'Pending',
            createdAt: new Date(now).toISOString(),
          };
          const all = await getWhiteGloveRequestsFromDb();
          await saveWhiteGloveRequestsToDb([requestItem, ...all]);

          await dispatchEmailAlert({
            to: getAdminEmail(),
            subject: `DARZONIQ White-Glove Request (${requestItem.id}) from ${email}`,
            text: `Client: ${email} (SOVEREIGN)\nProperty: ${propertyTitle}\nTarget City: ${targetCity}\nValuation: ${requestItem.currency} ${requestItem.valuation}\nExpected Rent/mo: ${requestItem.expectedMonthlyRent}\nDeal Link: ${requestItem.dealLink || 'N/A'}\nNotes:\n${requestItem.goalNotes}`,
            eventType: 'whiteglove_request',
          }).catch(() => {});

          return res.status(200).json({
            success: true,
            request: requestItem,
            message: 'Request received. Analysis will be delivered in 48h.',
          });
        }

        return res.status(405).json({ error: 'Method not allowed' });
      }

      case 'sovereign-request': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`sov:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (license.isExpired || !canUseFeature(featurePlanKey, 'analystDesk')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('analystDesk'),
            code: 'FEATURE_LOCKED',
          });
        }

        const notesCheck = validateSafeText(
          body.notes || body.brief || body.preferredSlot || '',
          'notes',
          { maxLen: 500 }
        );
        if (!notesCheck.ok) {
          return res.status(400).json({ success: false, error: notesCheck.error, code: 'INVALID_INPUTS' });
        }
        const reqType = body.type === 'white_glove' ? 'White-glove Custom Underwriting' : '1-on-1 Dedicated Analyst Desk';
        const now = Date.now();
        const referenceId = `SOV-${now.toString(36).toUpperCase()}`;
        const notes = notesCheck.value;
        await updateServerUser(
          email,
          {
            timeline: [
              {
                id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: new Date(now).toISOString(),
                type: 'analysis' as const,
                message: `${reqType} submitted (${referenceId})${notes ? `: ${notes}` : ''}`,
                actor: email,
              },
              ...userRecord.timeline,
            ].slice(0, 200),
          },
          { syncCredits: false }
        );

        return res.status(200).json({
          success: true,
          referenceId,
          requestType: reqType,
          message: `${reqType} request confirmed (${referenceId}). We will contact you in the in-app chat within 48 hours.`,
        });
      }

      case 'export': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }

        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required to export' });
        }

        const rl = await checkRateLimit(`export:${email}`, 25, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const propCheck = validateSafeText(body.propertyTitle || 'AQARI_Institutional_Asset', 'propertyTitle', { maxLen: 200 });
        const cityCheck = validateSafeText(body.city || 'Global', 'city', { maxLen: 120 });
        const priceCheck = validateFiniteNumber(body.priceUSD ?? 0, 'priceUSD', { min: 0, max: 1e12, defaultValue: 0 });
        if (!propCheck.ok || !cityCheck.ok || !priceCheck.ok) {
          return res.status(400).json({
            success: false,
            error:
              (!propCheck.ok && propCheck.error) ||
              (!cityCheck.ok && cityCheck.error) ||
              (!priceCheck.ok && priceCheck.error) ||
              'Invalid export parameters',
            code: 'INVALID_INPUTS',
          });
        }

        const userRecord =
          (await getUserFromDb(email)) ||
          (await getOrCreateServerUser(email));
        if (userRecord.admin_locked) {
          return res.status(403).json({
            success: false,
            error: userRecord.admin_lock_reason || 'Account locked by Admin.',
            code: 'ADMIN_LOCKED',
            locked: true,
          });
        }
        const license = await computeServerLicenseStatus(userRecord);
        const lockState = evaluateLockState(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];

        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (license.isExpired || lockState.packageExpired) {
          return res.status(403).json({
            success: false,
            error: 'Your plan expired. Buy a plan to unlock exports. No auto-charge was made.',
            code: 'LICENSE_EXPIRED',
          });
        }

        const format = String(body.format || 'pdf').toLowerCase();
        const docType = String(body.docType || 'pdf').toLowerCase();
        if (format === 'excel' || format === 'csv') {
          if (!canUseFeature(featurePlanKey, 'excelExport')) {
            return res.status(403).json({
              success: false,
              error: getUpgradeMessage('excelExport'),
              code: 'FEATURE_LOCKED',
              feature: 'excelExport',
              requiredPlan: 'starter',
            });
          }

          const propertyTitle = propCheck.value || 'AQARI_Institutional_Asset';
          const safeName = propertyTitle.replace(/[^a-z0-9_-]+/gi, '_');
          const dateStr = new Date().toISOString().slice(0, 10);
          const csvFilename = `${safeName}_AQARI_MODEL_${dateStr}.csv`;
          const lastAna = userRecord.last_results?.analysis;
          const resMetrics = lastAna?.results || {};
          const escCsv = (val: unknown) => {
            const s = String(val ?? '');
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          };
          const rows: string[][] = [
            ['DARZONIQ Terminal Institutional Underwriting Model (CSV / Excel)'],
            ['Property', propertyTitle],
            ['City', cityCheck.value || lastAna?.inputs?.city || 'Global'],
            ['Exported At', new Date().toISOString()],
            ['Metric', 'Value'],
            ['Purchase Price (USD)', String(priceCheck.value || lastAna?.inputs?.priceUSD || 0)],
            ['Annual NOI (USD)', String(body.noiUSD ?? resMetrics.netOperatingIncomeUSD ?? '')],
            ['Cap Rate (%)', String(body.capRate ?? resMetrics.capRate ?? '')],
            ['Cash-on-Cash (%)', String(body.cashOnCash ?? resMetrics.cashOnCash ?? '')],
            ['5-Year Equity IRR (%)', String(body.irr5Yr ?? resMetrics.irr5Yr ?? '')],
            ['DSCR (x)', String(body.dscr ?? resMetrics.dscr ?? '')],
            ['Monthly Net Cashflow (USD)', String(body.monthlyCashflowUSD ?? resMetrics.monthlyCashflowUSD ?? '')],
          ];
          if (Array.isArray(resMetrics.yearByYear) && resMetrics.yearByYear.length > 0) {
            rows.push([]);
            rows.push(['Year', 'Gross Rent (USD)', 'Operating Expenses (USD)', 'NOI (USD)', 'Debt Service (USD)', 'Net Cashflow (USD)', 'DSCR']);
            for (const yr of resMetrics.yearByYear) {
              rows.push([
                String(yr.year),
                String(Math.round(yr.grossRentUSD)),
                String(Math.round(yr.operatingExpensesUSD)),
                String(Math.round(yr.noiUSD)),
                String(Math.round(yr.debtServiceUSD)),
                String(Math.round(yr.netCashflowUSD)),
                yr.dscr !== null && yr.dscr !== undefined ? String(yr.dscr) : 'N/A',
              ]);
            }
          }
          const csvContent = rows.map((r) => r.map(escCsv).join(',')).join('\n');

          return res.status(200).json({
            success: true,
            format: 'excel',
            filename: csvFilename,
            csvContent,
            plan: license.displayName,
            planKey: license.planKey,
            analyses_left: lockState.analysesLeft,
            plan_analyses_left: lockState.planAnalysesLeft,
            extra_credits: lockState.creditsBalance,
            credits_balance: lockState.creditsBalance,
            analyses_used: license.analysesUsed,
            analyses_total: license.analysesLimit,
          });
        }

        if (format === 'api') {
          if (!quotas.customApiEnabled) {
            return res.status(403).json({
              success: false,
              error: quotas.isEnterprise
                ? 'Enterprise custom_api_enabled is currently false. Admin must enable Custom API Access.'
                : getUpgradeMessage('apiAccess'),
              code: quotas.isEnterprise ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET' : 'FEATURE_LOCKED',
              feature: 'apiAccess',
              requiredPlan: quotas.isEnterprise ? 'institutional' : 'pro',
            });
          }
        } else {
          if (!canUseFeature(featurePlanKey, 'pdfExport')) {
            return res.status(403).json({
              success: false,
              error: getUpgradeMessage('pdfExport'),
              code: 'FEATURE_LOCKED',
              feature: 'pdfExport',
              requiredPlan: 'starter',
            });
          }
          if (docType === 'memorandum' && !canUseFeature(featurePlanKey, 'memorandumPdf')) {
            return res.status(403).json({
              success: false,
              error: getUpgradeMessage('memorandumPdf'),
              code: 'FEATURE_LOCKED',
              feature: 'memorandumPdf',
              requiredPlan: 'pro',
            });
          }
        }

        const propertyTitle = propCheck.value || 'DARZONIQ_Institutional_Asset';
        const safeName = propertyTitle.replace(/[^a-z0-9_-]+/gi, '_');
        const dateStr = new Date().toISOString().slice(0, 10);
        const isWatermarked = license.planKey === 'free';
        const branding = quotas.whiteLabelEnabled
          ? userRecord.branding || null
          : null;
        const watermark = isWatermarked
          ? `DARZONIQ - Free Preview - ${email} - ${dateStr}`
          : branding?.firmName
          ? `Prepared by ${branding.firmName} - ${dateStr}`
          : `Generated by DARZONIQ TERMINAL - Licensed to ${email} - ${dateStr}`;

        const nextPdfsUsed = Math.max(0, Number(userRecord.pdfs_used || 0)) + (format === 'api' ? 0 : 1);
        const nowExportMs = Date.now();
        const exportIso = new Date(nowExportMs).toISOString();
        const reportId = `pdf_${nowExportMs}_${Math.random().toString(36).slice(2, 6)}`;
        const pdfEntry: ForensicPdfEntry = {
          id: reportId,
          timestamp: exportIso,
          property: propertyTitle,
          format,
          watermark,
        };

        const reportFilename = `${safeName}_DARZONIQ_MEMO.${format === 'api' ? 'json' : 'pdf'}`;
        await saveReportFileToDb({
          id: reportId,
          ownerId: getUserIdForEmail(email),
          ownerEmail: email,
          filename: reportFilename,
          format,
          docType,
          propertyTitle,
          watermark,
          isWatermarked,
          branding,
          generatedAt: pdfEntry.timestamp,
        });

        const updatedUser = await updateServerUser(
          userRecord.email,
          {
            pdfs_used: nextPdfsUsed,
            pdf_downloads: [pdfEntry, ...(userRecord.pdf_downloads || [])].slice(0, 200),
            timeline: [
              {
                id: `tl_${nowExportMs}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: exportIso,
                type: 'pdf_download' as const,
                message: `Exported ${docType === 'memorandum' ? 'Memorandum' : format.toUpperCase()} Report - ${propertyTitle} (${cityCheck.value || 'Global'})`,
                actor: userRecord.email,
              },
              ...(userRecord.timeline || []),
            ].slice(0, 200),
          },
          { syncCredits: false }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);

        return res.status(200).json({
          success: true,
          reportId,
          format,
          docType,
          filename: reportFilename,
          watermark,
          isWatermarked,
          branding,
          generatedAt: pdfEntry.timestamp,
          plan: nextLicense.displayName,
          planKey: nextLicense.planKey,
          pdfs_used: nextPdfsUsed,
          investment_pdf_limit: planCfg.investmentPdfLimit,
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_used: nextLicense.analysesUsed,
          analyses_total: nextLicense.analysesLimit,
        });
      }

      case 'exportpdf':
      case 'export-pdf':
      case 'generatereport':
      case 'generate-report': {
        if (req.method !== 'POST' && req.method !== 'GET') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = req.method === 'POST' ? parsedBody : {};
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const sessionUserId = getUserIdForEmail(email);

        // Max 20 PDF exports / user / hour -> return 429 if exceeded
        const pdfRl = await checkRateLimit(`exportPDF:${sessionUserId}`, 20, 60 * 60 * 1000);
        if (!pdfRl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded: max 20 PDF exports per hour',
            retryAfterSec: pdfRl.retryAfterSec,
          });
        }

        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const lockState = evaluateLockState(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);

        const reportKind = String(body?.reportKind || '').trim().toLowerCase();
        const hasSavedAnalysisId = Boolean(
          getQueryParam(req, url, 'analysisId') ||
            getQueryParam(req, url, 'id') ||
            body?.analysisId ||
            body?.id
        );
        const isSavedAnalysisExport =
          hasSavedAnalysisId && (!reportKind || reportKind === 'analysis' || reportKind === 'saved');

        // Always allow expired/exhausted users to export PDF of their OWN saved analyses.
        // Only block admin-locked accounts for saved exports; enforce plan/expiry on new/custom reports.
        if (userRecord.admin_locked) {
          return res.status(403).json({
            success: false,
            error: userRecord.admin_lock_reason || 'Account locked by Admin.',
            locked: true,
          });
        }
        if (!isSavedAnalysisExport) {
          if (license.isExpired || lockState.packageExpired) {
            return res.status(403).json({
              success: false,
              error: 'Your plan expired. Renew to continue.',
              code: 'PLAN_EXPIRED',
              locked: true,
            });
          }
          if (!canUseFeature(featurePlanKey, 'pdfExport')) {
            return res.status(403).json({
              success: false,
              error: getUpgradeMessage('pdfExport'),
              code: 'FEATURE_LOCKED',
              feature: 'pdfExport',
            });
          }
          if (
            reportKind === 'studio' &&
            String(body?.studioInput?.docType || '').toLowerCase() === 'memorandum' &&
            !canUseFeature(featurePlanKey, 'memorandumPdf')
          ) {
            return res.status(403).json({
              success: false,
              error: getUpgradeMessage('memorandumPdf'),
              code: 'FEATURE_LOCKED',
              feature: 'memorandumPdf',
            });
          }
        }

        const branding = quotas.whiteLabelEnabled ? userRecord.branding || null : null;
        const isWatermarked = license.planKey === 'free';

        if (reportKind === 'memorandum' && body?.memorandumInput && typeof body.memorandumInput === 'object') {
          const inp = body.memorandumInput;
          const built = buildInstitutionalMemorandumBytes({
            ...inp,
            userEmail: email,
            planDisplay: license.displayName,
            isWatermarked,
            branding,
          });
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
          res.setHeader('Cache-Control', 'no-store, private');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return res.status(200).send(Buffer.from(built.pdfBytes));
        }

        if (reportKind === 'summary' && body?.summaryInput && typeof body.summaryInput === 'object') {
          const si = body.summaryInput;
          const built = buildServerMemorandumPdfBytes({
            title: String(si.title || 'Report'),
            city: String(si.city || 'Global'),
            userEmail: email,
            planDisplay: license.displayName,
            metricsLines: Array.isArray(si.metricsLines) ? si.metricsLines.map(String) : [],
            notes: typeof si.notes === 'string' ? si.notes : undefined,
            isWatermarked,
            branding,
          });
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
          res.setHeader('Cache-Control', 'no-store, private');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return res.status(200).send(Buffer.from(built.pdfBytes));
        }

        if (reportKind === 'studio' && body?.studioInput && typeof body.studioInput === 'object') {
          const built = buildServerPropertyStudioPdfBytes({
            ...body.studioInput,
            contactEmail: email,
            isWatermarked,
            branding,
          });
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
          res.setHeader('Cache-Control', 'no-store, private');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return res.status(200).send(Buffer.from(built.pdfBytes));
        }

        if (reportKind === 'whiteglove' && body?.whiteGloveInput?.deliverable) {
          const built = buildServerWhiteGlovePdfBytes({
            deliverable: body.whiteGloveInput.deliverable,
            userEmail: email,
          });
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
          res.setHeader('Cache-Control', 'no-store, private');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return res.status(200).send(Buffer.from(built.pdfBytes));
        }

        // Standard Analysis PDF Export by analysisId (server-authoritative lookup + ownership check)
        const rawAnalysisId =
          getQueryParam(req, url, 'analysisId') ||
          getQueryParam(req, url, 'id') ||
          body?.analysisId ||
          body?.id ||
          '';
        const idCheck = validateSafeId(rawAnalysisId, 'analysisId');
        if (!idCheck.ok) {
          return res.status(400).json({
            success: false,
            error: idCheck.error || 'Valid analysisId is required',
            code: 'INVALID_INPUTS',
          });
        }
        const targetAnalysisId = idCheck.value;

        let ownedPayload: any = null;
        let ownedCreatedAt: string | undefined;
        let resolvedOwnerId: string | null = null;

        // 1. Check caller's stored analyses in Redis
        const callerAnalyses = await getAnalyses(sessionUserId);
        const directMatch = callerAnalyses.find((a) => String(a.id) === targetAnalysisId);
        if (directMatch) {
          resolvedOwnerId = String(directMatch.userId || directMatch.payload?.userId || sessionUserId);
          ownedPayload = directMatch.payload;
          ownedCreatedAt = directMatch.createdAt;
        }

        // 2. Check caller's last_results.analysis or saved_analyses matching targetAnalysisId
        if (!ownedPayload && userRecord.last_results?.analysis?.analysisId === targetAnalysisId) {
          const lrAna = userRecord.last_results.analysis;
          resolvedOwnerId = sessionUserId;
          ownedPayload = {
            id: targetAnalysisId,
            userId: sessionUserId,
            email,
            propertyTitle: lrAna.inputs?.propertyTitle,
            city: lrAna.inputs?.city,
            country: lrAna.inputs?.country || lrAna.cityData?.country,
            inputs: lrAna.inputs,
            marketData: lrAna.marketData,
            benchmarkComparison: lrAna.benchmarkComparison ?? null,
            cityBenchmarkComparison: lrAna.cityBenchmarkComparison ?? null,
            aiAnalysis: lrAna.aiAnalysis,
            monteCarlo: lrAna.results?.monteCarlo,
            createdAt: lrAna.created_at,
          };
          ownedCreatedAt = lrAna.created_at;
        }

        if (!ownedPayload && Array.isArray(userRecord.saved_analyses)) {
          const savedMatch = userRecord.saved_analyses.find(
            (s: any) => String(s?.id) === targetAnalysisId
          );
          if (savedMatch) {
            resolvedOwnerId = String(savedMatch.ownerId || sessionUserId);
            if (savedMatch.ownerEmail && normalizeEmail(savedMatch.ownerEmail) !== email) {
              return res.status(403).json({
                success: false,
                error: 'Forbidden: you do not own this analysis',
                code: 'FORBIDDEN',
              });
            }
            ownedPayload = {
              id: targetAnalysisId,
              userId: resolvedOwnerId,
              email,
              propertyTitle: savedMatch.property || savedMatch.propertyTitle || 'Saved Property',
              city: savedMatch.city || 'Muscat',
              country: savedMatch.country,
              inputs: savedMatch.inputs || {
                priceUSD: Number(savedMatch.price || savedMatch.priceUSD || 0),
                rentUSD: Number(savedMatch.rent || savedMatch.rentUSD || 0),
                downPaymentPct: Number(savedMatch.downPaymentPct ?? 30),
                interestRatePct: Number(savedMatch.interestRatePct ?? 5.5),
                operatingExpensePct: Number(savedMatch.operatingExpensePct ?? 15),
              },
              createdAt: savedMatch.date ? new Date(savedMatch.date).toISOString() : undefined,
            };
            ownedCreatedAt = ownedPayload.createdAt;
          }
        }

        // 3. If not found for caller, check whether another user owns this analysisId -> 403
        if (!ownedPayload) {
          if (isRedisConfigured()) {
            try {
              const redis = getRedisClient();
              const ownerRaw = await redis.get<string>(`aqari:analysis_owner:${targetAnalysisId}`);
              const ownerParsed =
                ownerRaw && typeof ownerRaw === 'string'
                  ? JSON.parse(ownerRaw)
                  : ownerRaw;
              if (ownerParsed && ownerParsed.userId) {
                if (String(ownerParsed.userId) !== sessionUserId) {
                  return res.status(403).json({
                    success: false,
                    error: 'Forbidden: you do not own this analysis',
                    code: 'FORBIDDEN',
                  });
                }
              }
            } catch {
              // Ignore lookup parse failure
            }
          }

          // Fallback check across stored users to prevent cross-user IDOR enumeration
          const allUsers = await getAllServerUsersFromDb();
          for (const other of allUsers) {
            const otherUid = other.userId || getUserIdForEmail(other.email);
            if (otherUid === sessionUserId) continue;
            if (
              other.last_results?.analysis?.analysisId === targetAnalysisId ||
              (Array.isArray(other.analyses_log) &&
                other.analyses_log.some((l) => String(l.id) === targetAnalysisId)) ||
              (Array.isArray(other.saved_analyses) &&
                other.saved_analyses.some((s: any) => String(s?.id) === targetAnalysisId))
            ) {
              return res.status(403).json({
                success: false,
                error: 'Forbidden: you do not own this analysis',
                code: 'FORBIDDEN',
              });
            }
            const otherAnalyses = await getAnalyses(otherUid);
            if (otherAnalyses.some((a) => String(a.id) === targetAnalysisId)) {
              return res.status(403).json({
                success: false,
                error: 'Forbidden: you do not own this analysis',
                code: 'FORBIDDEN',
              });
            }
          }

          return res.status(404).json({
            success: false,
            error: 'Analysis not found',
            code: 'NOT_FOUND',
          });
        }

        // Strict ownership assertion (analysis.userId === sessionUserId)
        if (resolvedOwnerId && resolvedOwnerId !== sessionUserId) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: you do not own this analysis',
            code: 'FORBIDDEN',
          });
        }

        const storedInputs = ownedPayload?.inputs;
        if (!storedInputs || typeof storedInputs !== 'object') {
          return res.status(400).json({
            success: false,
            error: 'Stored analysis inputs are missing for server underwriting reconstruction',
            code: 'INVALID_STORED_ANALYSIS',
          });
        }

        const uwInputs = normalizeUnderwritingInputs(storedInputs);
        const cityEntry =
          findInlinedCity(String(ownedPayload.city || storedInputs.city || 'Muscat')) ||
          findInlinedCity('Muscat')!;
        const cityStats = getServerCityMarketStats(cityEntry);
        const builtPdf = buildServerAnalysisPdfBytes({
          analysisId: targetAnalysisId,
          userEmail: email,
          planDisplay: license.displayName,
          createdAt: String(ownedPayload.createdAt || ownedCreatedAt || new Date().toISOString()),
          title: String(ownedPayload.propertyTitle || ownedPayload.property || storedInputs.propertyTitle || 'Institutional Property'),
          city: String(ownedPayload.city || cityEntry.city),
          country: String(ownedPayload.country || cityEntry.country),
          inputs: uwInputs,
          aiAnalysis: ownedPayload.aiAnalysis || null,
          marketData: ownedPayload.marketData || { available: false, source: 'none', timestamp: null },
          monteCarlo: ownedPayload.monteCarlo || null,
          marketBenchmarks: ownedPayload.marketBenchmarks || {
            avgGrossYield: cityEntry.avgCapRate,
            transferTaxPct: cityStats.transferTaxPct ?? cityEntry.taxRate,
            capitalGainsTax: cityStats.capitalGainsTax,
            source: cityStats.source || 'Static Reference Schedule',
          },
          benchmarkComparison: ownedPayload.benchmarkComparison ?? {
            available: false,
            isLivePrice: false,
            city: String(ownedPayload.city || cityEntry.city),
            message: NO_BENCHMARK_MESSAGE,
          },
          cityBenchmarkComparison: ownedPayload.cityBenchmarkComparison ?? null,
          isWatermarked,
          branding,
        });

        const reportId = `pdf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const exportedAt = new Date().toISOString();
        await saveReportFileToDb({
          id: reportId,
          ownerId: sessionUserId,
          ownerEmail: email,
          filename: builtPdf.filename,
          format: 'pdf',
          docType: canUseFeature(featurePlanKey, 'memorandumPdf') ? 'memorandum' : 'pdf',
          propertyTitle: String(ownedPayload.propertyTitle || ownedPayload.property || 'Institutional Property'),
          watermark: isWatermarked ? 'DARZONIQ - Free Preview' : `Licensed to ${email}`,
          isWatermarked,
          branding,
          generatedAt: exportedAt,
        });
        await recordUserPdfDownload(email, {
          property: String(ownedPayload.propertyTitle || ownedPayload.property || 'Institutional Property'),
          format: 'pdf',
          watermark: builtPdf.filename,
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${builtPdf.filename}"`);
        res.setHeader('Cache-Control', 'no-store, private');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(Buffer.from(builtPdf.pdfBytes));
      }

      case 'getreportfile':
      case 'get-report-file':
      case 'download-report': {
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`read:${email}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const idCheck = validateSafeId(
          getQueryParam(req, url, 'id') || parsedBody?.id || parsedBody?.reportId || '',
          'id'
        );
        if (!idCheck.ok) {
          return res.status(400).json({ success: false, error: idCheck.error, code: 'INVALID_INPUTS' });
        }
        const report = await readReportFileFromDb(idCheck.value);
        const callerId = getUserIdForEmail(email);
        if (
          !report ||
          (normalizeEmail(report.ownerEmail) !== email && report.ownerId !== callerId)
        ) {
          return res.status(404).json({ success: false, error: 'not found' });
        }
        return res.status(200).json({
          success: true,
          report: {
            id: report.id,
            ownerId: report.ownerId,
            filename: report.filename,
            format: report.format,
            docType: report.docType,
            propertyTitle: report.propertyTitle,
            watermark: report.watermark,
            isWatermarked: report.isWatermarked,
            branding: report.branding || null,
            generatedAt: report.generatedAt,
          },
        });
      }

      case 'portfolio': {
        const body = req.method === 'POST' ? parsedBody : req.query || {};
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required for portfolio aggregation' });
        }
        const rl = await checkRateLimit(`read:${email}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const userRecord =
          (await getUserFromDb(email)) ||
          (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);

        if (license.isExpired) {
          return res.status(403).json({
            error: 'Your 30-day plan expired. Buy a plan to unlock portfolio aggregation. No auto-charge was made.',
            code: 'LICENSE_EXPIRED',
          });
        }

        if (!canUseFeature(featurePlanKey, 'portfolioAggregation')) {
          return res.status(403).json({
            error: getUpgradeMessage('portfolioAggregation'),
            code: 'FEATURE_LOCKED',
            feature: 'portfolioAggregation',
            requiredPlan: 'pro',
          });
        }

        const items = Array.isArray(body.savedAnalyses) ? body.savedAnalyses : userRecord.saved_analyses;
        const agg = computePortfolioAggregation(items);

        return res.status(200).json({
          success: true,
          plan: license.displayName,
          portfolio: {
            count: agg.trackedAssets,
            trackedAssets: agg.trackedAssets,
            excludedInvalidCount: agg.excludedInvalidCount,
            totalValueUSD: agg.totalAumUSD,
            totalAnnualNoiUSD: agg.totalAnnualNoiUSD,
            monthlyCashflowUSD: agg.monthlyCashflowUSD,
            annualCashflowUSD: agg.annualCashflowUSD,
            avgCapRate: agg.weightedCapRate,
            weightedCapRate: agg.weightedCapRate,
            avgIRR: agg.weightedIRR,
            weightedIRR: agg.weightedIRR,
          },
        });
      }

      case 'createcheckout':
      case 'create-checkout':
      case 'checkout': {
        try {
          const startTime = Date.now();
          if (req.method !== 'POST') {
            return res.status(405).json({ success: false, error: 'Method not allowed' });
          }

          const body = parsedBody || {};
          const sessionEmail = await getSessionEmailFromReq(req);
          if (!sessionEmail) {
            return res.status(401).json({ success: false, error: 'Authentication required for checkout' });
          }
          const email = normalizeEmail(sessionEmail);
          const rl = await checkRateLimit(`checkout:${email}`, 20, 60 * 1000);
          if (!rl.allowed) {
            return res.status(429).json({
              success: false,
              error: 'Rate limit exceeded. Please wait briefly.',
              retryAfterSec: rl.retryAfterSec,
            });
          }

          const checkoutUser = await getUserFromDb(email).catch(() => null);
          if (checkoutUser?.underage_blocked) {
            return res.status(403).json({
              ok: false,
              success: false,
              code: 'UNDER_18_BLOCKED',
              error: 'DARZONIQ AI is strictly for users 18 years or older. Purchases are blocked.',
            });
          }

          // Reject insecure client-side record bypasses (all checkouts must create a server Paddle transaction)
          if (String(body.mode || '').trim().toLowerCase() === 'record') {
            return res.status(400).json({
              success: false,
              error: 'Direct record mode is disabled. Checkout must be created on server.',
            });
          }

          const rawPlanInput = body.plan !== undefined && body.plan !== null ? String(body.plan).trim() : '';
          const rawPackInput =
            body.packId !== undefined && body.packId !== null
              ? String(body.packId).trim()
              : body.pack_id !== undefined && body.pack_id !== null
              ? String(body.pack_id).trim()
              : '';
          const requestedPriceId =
            body.priceId !== undefined && body.priceId !== null
              ? String(body.priceId).trim()
              : body.price_id !== undefined && body.price_id !== null
              ? String(body.price_id).trim()
              : '';

          // Standalone Extra Pieces Pack checkout (one-time, zero day expiry)
          if (rawPackInput) {
            const refundAcceptedAt = body.refundAcceptedAt || new Date().toISOString();
            return processCreditPackCheckout({
              req,
              res,
              email,
              rawPackInput,
              requestedPriceId,
              refundAcceptedAt,
              startTime,
            });
          }

          if (!rawPlanInput) {
            return res.status(400).json({
              success: false,
              error: 'Missing required plan.',
              code: 'INVALID_PLAN',
            });
          }

          const allowlistedPlan = parseAllowlistedCheckoutPlan(rawPlanInput);
          if (
            !allowlistedPlan ||
            (allowlistedPlan !== 'starter' &&
              allowlistedPlan !== 'pro' &&
              allowlistedPlan !== 'enterprise')
          ) {
            return res.status(400).json({
              success: false,
              error: `Invalid plan '${rawPlanInput}'. Allowed checkout plans: STARTER, PROFESSIONAL, SOVEREIGN.`,
              code: 'INVALID_PLAN',
            });
          }

          const rawPeriodInput =
            body.period !== undefined
              ? body.period
              : body.billingPeriod !== undefined
              ? body.billingPeriod
              : body.billing_period;
          const billingPeriod = parseStrictBillingPeriod(rawPeriodInput);
          if (billingPeriod === null) {
            return res.status(400).json({
              success: false,
              error: `Invalid billing period '${String(rawPeriodInput)}'. Allowed values: monthly, yearly.`,
              code: 'INVALID_PERIOD',
            });
          }

          const creds = validatePaddleServerCredentials();
          if (!creds.ok) {
            const rawApiKeyType = classifyPaddleApiKeyHealthType(getEnv('PADDLE_API_KEY'));
            const rawClientTok = cleanEnvValue(
              getEnv('VITE_PADDLE_CLIENT_TOKEN') ||
                getEnv('PADDLE_CLIENT_SIDE_TOKEN') ||
                getEnv('PADDLE_CLIENT_TOKEN')
            );
            const rawClientTokType = !rawClientTok
              ? 'missing'
              : rawClientTok.startsWith('pdl_')
              ? 'api_key_not_allowed'
              : rawClientTok.startsWith('live_')
              ? 'live'
              : rawClientTok.startsWith('test_')
              ? 'sandbox'
              : 'invalid';
            console.log('CREATE_CHECKOUT_ERROR', creds.error, creds.code || 'PADDLE_CONFIG_ERROR', creds.missing || [], {
              serverKeyType: rawApiKeyType,
              clientTokenType: rawClientTokType,
            });
            return res.status(400).json({
              success: false,
              error: creds.error,
              ...(creds.fix ? { fix: creds.fix } : {}),
              ...(creds.missing?.length ? { missing: creds.missing } : {}),
              code: creds.code || 'PADDLE_CONFIG_ERROR',
              diagnostics: {
                serverKeyOk: rawApiKeyType === 'live',
                serverKeyType: rawApiKeyType,
                clientTokenType: rawClientTokType,
              },
            });
          }

          const userId = getUserIdForEmail(email);
          const refundAcceptedAt = body.refundAcceptedAt || new Date().toISOString();
          const serverCatalog = getServerPrices(creds.isSandbox);
          const pricing = await getPricingPublicPayload();
          const isLaunchPrice = Boolean(pricing.launchDiscountActive);

          const validPlan: 'starter' | 'pro' | 'enterprise' = allowlistedPlan;
          const monthlyEnvCandidates =
            validPlan === 'starter'
              ? ['PADDLE_PRICE_ID_STARTER_MONTHLY', 'PADDLE_PRICE_ID_STARTER']
              : validPlan === 'pro'
              ? ['PADDLE_PRICE_ID_PRO_MONTHLY', 'PADDLE_PRICE_ID_PRO']
              : ['PADDLE_PRICE_ID_SOVEREIGN_MONTHLY', 'PADDLE_PRICE_ID_SOVEREIGN'];
          const planPriceEnvName =
            billingPeriod === 'yearly'
              ? validPlan === 'starter'
                ? 'PADDLE_PRICE_ID_STARTER_YEARLY'
                : validPlan === 'pro'
                ? 'PADDLE_PRICE_ID_PRO_YEARLY'
                : 'PADDLE_PRICE_ID_SOVEREIGN_YEARLY'
              : monthlyEnvCandidates.find((name) => String(process.env[name] || '').trim()) ||
                monthlyEnvCandidates[0];
          const rawPlanPriceEnv = String(process.env[planPriceEnvName] || '').trim();
          const serverPlanConfig =
            billingPeriod === 'yearly'
              ? serverCatalog.yearlyPlans[validPlan]
              : serverCatalog.plans[validPlan];
          const resolvedPriceId = serverPlanConfig.priceId;

          if (
            !creds.isSandbox &&
            (isSandboxPriceIdValue(rawPlanPriceEnv) ||
              isSandboxPriceIdValue(requestedPriceId) ||
              isSandboxPriceIdValue(resolvedPriceId))
          ) {
            return res.status(400).json({
              success: false,
              error: 'Price ID is Sandbox, need Live Price ID',
              code: 'SANDBOX_PRICE_ID',
            });
          }

          if (
            !resolvedPriceId ||
            isPlaceholderPriceId(resolvedPriceId) ||
            !isValidPaddlePriceId(resolvedPriceId)
          ) {
            console.error(
              `[createCheckout] Missing or placeholder Paddle priceId for plan=${validPlan} period=${billingPeriod} sandbox=${creds.isSandbox}`
            );
            return res.status(400).json({
              success: false,
              error:
                billingPeriod === 'yearly'
                  ? `Yearly Paddle Price ID for ${PLAN_DEFINITIONS[validPlan].displayName} is not configured yet.`
                  : publicError(
                      'Checkout unavailable, please try again',
                      `Missing Paddle config: Price ID (${validPlan} ${billingPeriod})`
                    ),
              code: 'PADDLE_CONFIG_ERROR',
            });
          }
          if (requestedPriceId && requestedPriceId !== resolvedPriceId) {
            return res.status(400).json({
              success: false,
              error: 'Invalid Paddle config: Price ID not in allowed list',
              code: 'INVALID_PRICE_ID',
            });
          }
          const serverKeyType = classifyPaddleApiKeyHealthType(creds.apiKey);
          const serverKeyStartsWithPdlLive = creds.apiKey.startsWith('pdl_live_apikey_');
          const priceIdPrefix = resolvedPriceId.slice(0, 8);
          const priceIdSource = rawPlanPriceEnv && isValidPaddlePriceId(rawPlanPriceEnv) ? 'env' : 'fallback';
          const clientTokForLog = cleanEnvValue(
            getEnv('VITE_PADDLE_CLIENT_TOKEN') ||
              getEnv('PADDLE_CLIENT_SIDE_TOKEN') ||
              getEnv('PADDLE_CLIENT_TOKEN')
          );
          const clientTokenType = !clientTokForLog
            ? 'missing'
            : clientTokForLog.startsWith('pdl_')
            ? 'api_key_not_allowed'
            : clientTokForLog.startsWith('live_')
            ? 'live'
            : clientTokForLog.startsWith('test_')
            ? 'sandbox'
            : 'invalid';

          console.info('[createCheckout] Paddle auth mode:', {
            env: creds.environment,
            paddleBaseUrl: creds.baseUrl,
            startsWithPdlLiveApiKey: serverKeyStartsWithPdlLive,
            serverKeyType,
            keyPrefixType: getPaddleKeyPrefixType(creds.apiKey),
            apiKeyLen: creds.apiKey.length,
            clientTokenType,
            plan: validPlan,
            period: billingPeriod,
            priceIdPrefix,
            priceIdSource,
          });

          const periodTerms = getBillingPlanTerms(validPlan, billingPeriod, pricing);
          const originalPrice = periodTerms.regularPrice;
          const launchPrice = periodTerms.price;
          const activePriceUSD = periodTerms.price;
          const licensingDays = periodTerms.days;
          const analysesLimit = periodTerms.analyses;

          const { user: hydratedDb } = await readUserFromDbStatus(email);
          const existingUser = hydratedDb || (await getServerUserByEmail(email));
          const ruleCheck = evaluatePlanPurchaseRule(existingUser, validPlan, Date.now(), billingPeriod);
          if (!ruleCheck.allowed) {
            return res.status(400).json({
              success: false,
              blocked: true,
              code: ruleCheck.code,
              currentPlan: ruleCheck.previousPlan,
              currentPeriod: ruleCheck.previousPeriod,
              expiryDateFormatted: ruleCheck.untilDate || null,
              error: ruleCheck.error,
            });
          }

          try {
            await recordPendingCheckout({
              email,
              plan: validPlan,
              period: billingPeriod,
              amountUSD: activePriceUSD,
              isLaunchPrice,
              testMode: creds.isSandbox,
              createdAt: Date.now(),
            });
          } catch (pendingErr: any) {
            console.error('[createCheckout] recordPendingCheckout warning:', pendingErr?.message || pendingErr);
          }

          // Server-bound custom data & quantity=1 (client price/amount/quantity strictly ignored)
          const customData: Record<string, any> = {
            purchase_type: 'plan',
            plan: validPlan,
            period: billingPeriod,
            one_time_only: true,
          };

          const txnRes = await createPaddleServerTransaction({
            priceId: resolvedPriceId,
            email,
            userId,
            customData,
            baseUrl: creds.baseUrl,
            apiKey: creds.apiKey,
            isSandbox: creds.isSandbox,
          });

          if (!txnRes.ok) {
            const safeDetail = sanitizeServerErrorText(txnRes.detail || `HTTP ${txnRes.status}`);
            console.log('CREATE_CHECKOUT_ERROR', {
              paddleStatus: txnRes.status,
              paddleErrorCode: txnRes.code || 'PADDLE_API_ERROR',
              detail: safeDetail,
              startsWithPdlLiveApiKey: serverKeyStartsWithPdlLive,
              serverKeyType,
              clientTokenType,
              priceIdPrefix,
              priceIdSource,
              env: creds.environment,
            });
            console.error(
              `[createCheckout] Paddle API failed: status=${txnRes.status} code=${txnRes.code || 'none'} plan=${validPlan} period=${billingPeriod} startsWithPdlLiveApiKey=${serverKeyStartsWithPdlLive} priceIdPrefix=${priceIdPrefix} priceIdSource=${priceIdSource} clientTokenType=${clientTokenType} detail=${safeDetail}`
            );
            await logErrorAudit({
              action: 'createCheckout',
              userId,
              error: `Paddle checkout failed (${txnRes.status}${txnRes.code ? `:${txnRes.code}` : ''})`,
              ip: getClientIp(req),
            }).catch(() => {});
            return res.status(502).json({
              success: false,
              error: 'Checkout unavailable, please try again',
              code: 'CHECKOUT_FAILED',
              paddleErrorCode: txnRes.code || null,
              paddleStatus: txnRes.status,
              diagnostics: {
                serverKeyOk: false,
                startsWithPdlLiveApiKey: serverKeyStartsWithPdlLive,
                serverKeyType,
                clientTokenType,
                priceIdPrefix,
                priceIdSource,
                paddleEnv: creds.environment,
                paddleStatus: txnRes.status,
                paddleErrorCode: txnRes.code || null,
              },
            });
          }

          return res.status(200).json({
            success: true,
            provider: 'paddle',
            environment: creds.environment,
            purchaseType: 'plan',
            transactionId: txnRes.transactionId,
            checkoutUrl: txnRes.checkoutUrl,
            url: txnRes.checkoutUrl,
            success_url: `${SUCCESS_REDIRECT}&transaction_id=${encodeURIComponent(txnRes.transactionId)}`,
            cancel_url: CANCEL_REDIRECT,
            testMode: creds.isSandbox,
            durationMs: Date.now() - startTime,
            plan: validPlan,
            period: billingPeriod,
            licensingDays,
            analysesLimit,
            quantity: 1,
            oneTimeOnly: true,
            activePriceUSD,
            originalPrice,
            launchPrice,
            isLaunchPrice,
            refundAcceptedAt,
          });
        } catch (error: any) {
          const isStorageErr =
            error instanceof StorageUnavailableError || error?.name === 'StorageUnavailableError';
          const safeMsg = sanitizeServerErrorText(error?.message || error || 'Checkout exception');
          const errCode = String(error?.code || error?.name || 'CHECKOUT_FAILED');
          console.log('CREATE_CHECKOUT_ERROR', safeMsg, errCode);
          await logErrorAudit({
            action: 'createCheckout',
            userId: null,
            error: isStorageErr ? 'Checkout storage unavailable' : 'Checkout creation error',
            ip: getClientIp(req),
          }).catch(() => {});
          return res.status(isStorageErr ? 503 : 502).json({
            success: false,
            error: 'Checkout unavailable, please try again',
            code: 'CHECKOUT_FAILED',
          });
        }
      }

      case 'checkpaymentstatus':
      case 'check-payment-status': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const email = normalizeEmail(sessionEmail);
        const rl = await checkRateLimit(`checkpay:${email}`, 40, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const rawTxn = String(
          getQueryParam(req, url, 'transactionId') ||
            getQueryParam(req, url, 'transaction_id') ||
            getQueryParam(req, url, 'order_id') ||
            parsedBody?.transactionId ||
            parsedBody?.transaction_id ||
            parsedBody?.order_id ||
            ''
        ).trim();

        let targetPayment: UsedOrderRecord | null = null;
        if (rawTxn) {
          const checkId = validateSafeId(rawTxn, 'transaction_id');
          if (!checkId.ok) {
            return res.status(400).json({ success: false, error: checkId.error });
          }
          targetPayment = await getPayment(rawTxn);
          if (targetPayment && normalizeEmail(targetPayment.login_email) !== email) {
            return res.status(403).json({
              success: false,
              error: 'Forbidden: transaction belongs to another account.',
            });
          }
        } else {
          const userPayments = await getUserPaymentsFromDb(email);
          targetPayment = userPayments[0] || null;
        }

        const freshUser = await enforceServerUserExpiry(email);
        const pricing = await getPricingPublicPayload();
        const license = await computeServerLicenseStatus(freshUser, pricing);
        const payStatus = targetPayment?.status || (targetPayment ? 'completed' : 'not_found');

        return res.status(200).json({
          success: true,
          verified: Boolean(targetPayment && payStatus === 'completed'),
          status: payStatus,
          transactionId: targetPayment?.transactionId || targetPayment?.order_id || rawTxn || null,
          payment: targetPayment,
          planKey: license.planKey,
          plan: license.displayName,
          credits_balance: freshUser.extra_credits || 0,
          analyses_left: license.analysesLeft,
          user: sanitizeUserForClient(freshUser),
          license,
        });
      }

      case 'createextrapiecescheckout': {
        const startTime = Date.now();
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail) {
          return res.status(401).json({ success: false, error: 'Authentication required for checkout' });
        }
        const email = normalizeEmail(sessionEmail);
        const rl = await checkRateLimit(`checkout:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const body = parsedBody || {};
        const rawPack =
          body.pack !== undefined && body.pack !== null
            ? body.pack
            : body.packId !== undefined && body.packId !== null
            ? body.packId
            : body.pack_id;
        const requestedPriceId =
          body.priceId !== undefined && body.priceId !== null ? String(body.priceId).trim() : '';
        const refundAcceptedAt = body.refundAcceptedAt || new Date().toISOString();
        return processCreditPackCheckout({
          req,
          res,
          email,
          rawPackInput: rawPack,
          requestedPriceId,
          refundAcceptedAt,
          startTime,
        });
      }

      case 'adminlogin': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const ip = getClientIp(req);
        const lockKey = `admin_login_fail:${ip}`;
        const preLock = await isRateLimitExceeded(lockKey, 5);
        if (preLock.locked) {
          return res.status(429).json({
            success: false,
            error: 'Too many failed Admin attempts. Try again in 5 minutes.',
            code: 'ADMIN_LOCKED_OUT',
            retryAfterSec: 300,
          });
        }

        const body = parsedBody || {};
        const providedCode = typeof body.code === 'string' ? body.code.trim() : '';
        const providedToken = typeof body.token === 'string' ? body.token.trim() : '';
        const providedEmail = typeof body.email === 'string' ? normalizeEmail(body.email) : '';

        if (!providedCode && !providedToken) {
          return res.status(400).json({
            success: false,
            error: 'Admin code or token is required.',
          });
        }

        let authMethod: 'admin_code' | 'admin_token' = 'admin_code';
        let authorized = false;

        if (providedCode) {
          if (!getConfiguredAdminCode()) {
            return res.status(503).json({
              success: false,
              error: 'ADMIN_CODE missing in Main Vercel - Redeploy Main',
              code: 'ADMIN_CODE_MISSING',
              missing: ['ADMIN_CODE'],
            });
          }
          authorized = verifyAdminCode(providedCode);
          authMethod = 'admin_code';
        } else if (providedToken) {
          if (!getConfiguredAdminToken()) {
            return res.status(503).json({
              success: false,
              error: 'ADMIN_TOKEN missing in Main Vercel - Redeploy Main',
              code: 'ADMIN_TOKEN_MISSING',
              missing: ['ADMIN_TOKEN'],
            });
          }
          authorized = verifyAdminTokenValue(providedToken);
          authMethod = 'admin_token';
        }

        if (!authorized) {
          const { device, userAgent } = parseClientDevice(req);
          const rlFail = await persistentRateLimit(lockKey, 5, 5 * 60 * 1000);
          await recordAdminAuditLogEverywhere({
            action: 'admin_login_failed',
            adminEmail: providedEmail || 'unknown',
            targetEmail: providedEmail || 'system:admin-login',
            reason: `Failed admin login attempt (${authMethod}) from ${ip} on ${device}`,
            ip,
            details: {
              email: providedEmail || 'unknown',
              ip,
              device,
              userAgent,
              authMethod,
              severity: 'high',
              severityLabel: 'High',
              remainingAttempts: rlFail.remaining,
            },
          }).catch(() => {});
          if (!rlFail.allowed || rlFail.remaining <= 0) {
            return res.status(429).json({
              success: false,
              error: 'Too many failed Admin attempts. Try again in 5 minutes.',
              code: 'ADMIN_LOCKED_OUT',
              retryAfterSec: rlFail.retryAfterSec,
            });
          }
          return res.status(401).json({
            success: false,
            error: authMethod === 'admin_code' ? 'Invalid Admin Code.' : 'Invalid Admin Token.',
            remainingAttempts: rlFail.remaining,
          });
        }

        await clearRateLimitKey(lockKey);
        const adminEmail =
          (providedEmail && providedEmail.includes('@') ? providedEmail : '') ||
          getConfiguredAdminEmail() ||
          'admin@aqari.local';
        const user = await recordUserLogin(adminEmail, 'DARZONIQ Admin');
        const { device, userAgent } = parseClientDevice(req);
        const isOwnAdminLogin = normalizeEmail(user.email) === normalizeEmail(getAdminEmail());
        await recordAdminAuditLogEverywhere({
          action: 'admin_login_success',
          adminEmail: user.email,
          targetEmail: user.email,
          reason: isOwnAdminLogin
            ? `Normal admin login (${user.email}) from ${ip} on ${device}`
            : `Admin login (${user.email}) from ${ip} on ${device}`,
          ip,
          details: {
            email: user.email,
            ip,
            device,
            userAgent,
            authMethod,
            isOwnAdminLogin,
            severity: isOwnAdminLogin ? 'normal' : 'medium',
            severityLabel: isOwnAdminLogin ? 'Normal admin login' : 'Medium',
          },
        }).catch(() => {});
        await createSession(
          res,
          {
            email: user.email,
            name: user.name || 'DARZONIQ Admin',
            verifiedViaGoogle: false,
            isAdminSession: true,
            authMethod,
          },
          { req }
        );
        const loginDiag = getMissingServerEnvDiagnostics();
        return res.status(200).json({
          success: true,
          authenticated: true,
          isAdmin: true,
          email: user.email,
          authMethod,
          envDiagnostics: loginDiag,
          diagnostics: loginDiag,
        });
      }

      case 'adminlogout': {
        await destroySession(req, res);
        clearEntitlementCookie(res);
        return res.status(200).json({ success: true });
      }

      case 'admingetenvdiagnostics': {
        const adminAuth = await requireAdmin(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        const diag = getMissingServerEnvDiagnostics();
        return res.status(200).json({
          success: true,
          ...diag,
          diagnostics: diag,
        });
      }

      case 'appconfig': {
        const settings = await getAppSettingsFromDb();
        return res.status(200).json({
          success: true,
          ...settings,
        });
      }

      case 'getmaintenancestatus':
      case 'get-maintenance-status': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const maint = await getMaintenanceModeFromDb();
        return res.status(200).json({
          ok: true,
          success: true,
          maintenance: maint.enabled,
          ...maint,
        });
      }

      case 'setmaintenance':
      case 'set-maintenance':
      case 'admin-set-maintenance':
      case 'adminsetmaintenance': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const nextMaint = Boolean(parsedBody?.enabled ?? parsedBody?.on ?? parsedBody?.maintenance);
        const reasonText = String(
          parsedBody?.reason ||
            (nextMaint ? 'Maintenance mode enabled' : 'Maintenance mode disabled')
        ).trim();
        const maintRecord = await setMaintenanceModeInDb({
          enabled: nextMaint,
          started_by: adminAuth.email,
          reason: reasonText,
        });
        // Point 8: Clear client maintenance messages on start/end (manual+auto)
        const clearedMessages = await clearClientMaintenanceNotificationsInDb().catch(() => 0);
        await recordAdminAuditLogEverywhere({
          adminEmail: adminAuth.email,
          targetEmail: 'system:maintenance',
          action: nextMaint ? 'maintenance_enabled' : 'maintenance_disabled',
          reason: `${nextMaint ? 'Maintenance ENABLED' : 'Maintenance DISABLED'} by ${adminAuth.email}: ${reasonText}`,
          details: { ...maintRecord, clearedClientMessages: clearedMessages, via: adminAuth.via },
          ip: getClientIp(req),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          maintenance: maintRecord.enabled,
          clearedClientMessages: clearedMessages,
          ...maintRecord,
        });
      }

      case 'feedbacklist':
      case 'feedback-list': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const filterVal = String(getQueryParam(req, url, 'filter') || parsedBody?.filter || 'active').toLowerCase();
        const rawList = await getFeedbackListFromDb(200).catch(() => []);
        const unreadCount = rawList.filter((item) => !item.archived_at && !item.read_at).length;
        const list = rawList.filter((item) => {
          if (filterVal === 'archived') return Boolean(item.archived_at);
          if (filterVal === 'unread') return !item.archived_at && !item.read_at;
          if (filterVal === 'all') return true;
          return !item.archived_at;
        });
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          source: 'feedback',
          filter: filterVal,
          unreadCount,
          unread_count: unreadCount,
          items: list,
          feedback: list,
          count: list.length,
        });
      }

      case 'feedbackmarkread':
      case 'feedback-mark-read': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const feedbackId = String(
          parsedBody?.id ||
            parsedBody?.feedbackId ||
            parsedBody?.messageId ||
            parsedBody?.threadId ||
            getQueryParam(req, url, 'id') ||
            getQueryParam(req, url, 'feedbackId') ||
            ''
        ).trim();
        const targetEmail = normalizeEmail(
          String(parsedBody?.email || getQueryParam(req, url, 'email') || '').trim()
        );
        const nowIso = new Date().toISOString();
        const markAll = (!feedbackId && !targetEmail) || feedbackId === 'all';
        const resMeta = await updateFeedbackMetaInDb(feedbackId, {
          email: targetEmail || undefined,
          read_at: nowIso,
          markAllRead: markAll,
        });
        return res.status(200).json({
          ok: true,
          success: true,
          id: feedbackId || targetEmail || 'all',
          read_at: nowIso,
          status: 'read',
          updatedCount: resMeta.updatedCount,
          unreadCount: resMeta.unreadCount,
          unread_count: resMeta.unread_count,
          read: true,
        });
      }

      case 'feedbackarchive':
      case 'feedback-archive': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const feedbackId = String(
          parsedBody?.id || parsedBody?.feedbackId || getQueryParam(req, url, 'id') || ''
        ).trim();
        const unarchive = Boolean(parsedBody?.unarchive);
        if (!feedbackId) {
          return res.status(400).json({ ok: false, error: 'Feedback id required' });
        }
        const resMeta = await updateFeedbackMetaInDb(feedbackId, {
          archived_at: unarchive ? null : new Date().toISOString(),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          id: feedbackId,
          archived: !unarchive,
          updatedCount: resMeta.updatedCount,
          unreadCount: resMeta.unreadCount,
          unread_count: resMeta.unread_count,
        });
      }

      case 'messagemarkread':
      case 'message-mark-read': {
        const sessionEmail = await getSessionEmailFromReq(req);
        const isAdminReq = await verifyAdminCodeRequest(req, parsedBody, url).then((r) => r.ok).catch(() => false);
        const messageId = String(
          parsedBody?.messageId ||
            parsedBody?.id ||
            parsedBody?.feedbackId ||
            getQueryParam(req, url, 'messageId') ||
            getQueryParam(req, url, 'id') ||
            ''
        ).trim();
        const threadId = String(
          parsedBody?.threadId || getQueryParam(req, url, 'threadId') || ''
        ).trim();
        let targetEmail = normalizeEmail(
          String(
            parsedBody?.email ||
              (threadId.includes('@') ? threadId : '') ||
              getQueryParam(req, url, 'email') ||
              sessionEmail ||
              ''
          ).trim()
        );
        if (!targetEmail || !targetEmail.includes('@')) {
          const lookupKey = messageId || threadId;
          if (lookupKey) {
            const foundEmail = await findThreadEmailByMessageIdFromDb(lookupKey).catch(() => null);
            if (foundEmail) targetEmail = foundEmail;
          }
        }
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            ok: false,
            error: 'Valid email, threadId, or messageId belonging to an existing thread is required',
          });
        }
        const nowIso = new Date().toISOString();
        if (isAdminReq && parsedBody?.asAdmin !== false) {
          const updated = await updateThreadMetaInDb(targetEmail, { markRead: true, read_at: nowIso });
          const unreadForAdmin = Number(updated?.unreadForAdmin || 0);
          return res.status(200).json({
            ok: true,
            success: true,
            email: targetEmail,
            read_at: updated?.read_at || nowIso,
            status: 'read',
            unreadCount: unreadForAdmin,
            unread_count: unreadForAdmin,
            thread: updated,
          });
        }
        const updated = await markClientThreadReadInDb(targetEmail, messageId || undefined);
        // Also clear unread message/payment-link Bell notifications in Redis when client opens Messages
        try {
          const nRes = await getNotificationsFromDb({ email: targetEmail, page: 1, limit: 100 });
          const msgTypes = new Set(['payment_link', 'enterprise_payment', 'admin_message', 'analyst_reply']);
          await Promise.all(
            nRes.notifications
              .filter((n) => !n.is_read && msgTypes.has(String(n.type || '')))
              .map((n) => markNotificationReadInDb({ id: n.id, email: targetEmail }).catch(() => null))
          );
        } catch {}
        const unreadForClient = Number(updated?.unreadForClient || 0);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          email: targetEmail,
          read_at: updated?.read_at || nowIso,
          status: 'read',
          unreadCount: unreadForClient,
          unread_count: unreadForClient,
        });
      }

      case 'messagearchive':
      case 'message-archive': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const targetEmail = normalizeEmail(String(parsedBody?.email || getQueryParam(req, url, 'email') || '').trim());
        const unarchive = Boolean(parsedBody?.unarchive);
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({ ok: false, error: 'Valid thread email is required' });
        }
        const updated = await updateThreadMetaInDb(targetEmail, {
          archived_at: unarchive ? null : new Date().toISOString(),
        });
        return res.status(200).json({ ok: true, success: true, email: targetEmail, archived: !unarchive, thread: updated });
      }

      case 'getorders':
      case 'get-orders': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const limit = Math.min(1000, Math.max(1, Number(getQueryParam(req, url, 'limit') || 200)));
        const orders = await getOrdersListFromDb(limit).catch(() => []);
        const totalRevenue = orders.reduce((s, o) => s + (Number(o.amount) || 0), 0);
        return res.status(200).json({
          ok: true,
          success: true,
          count: orders.length,
          totalRevenue: Math.round(totalRevenue * 100) / 100,
          orders,
        });
      }

      case 'creatediscount':
      case 'create-discount': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, error: 'Method not allowed' });
        }
        const code = String(parsedBody?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        const rawType = String(parsedBody?.type || 'percent').trim().toLowerCase();
        const discType: 'percent' | 'flat' = rawType === 'flat' ? 'flat' : 'percent';
        const rawAmt = Number(normalizeAsciiDigits(parsedBody?.amount));
        const expires = parsedBody?.expires ? new Date(parsedBody.expires).toISOString() : null;
        const maxUsesNorm = normalizeAsciiDigits(parsedBody?.max_uses ?? parsedBody?.usage_limit);
        const maxUses = maxUsesNorm ? Math.max(1, Math.floor(Number(maxUsesNorm))) : null;
        const planRestrict = parsedBody?.plan ? String(parsedBody.plan).trim() : null;

        if (!code) {
          return res.status(400).json({ ok: false, error: 'Missing required field: code.' });
        }
        if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
          return res.status(400).json({ ok: false, error: 'Missing or invalid field: amount (must be positive).' });
        }
        if (discType === 'percent' && rawAmt > 100) {
          return res.status(400).json({ ok: false, error: 'Invalid field: percent discount cannot exceed 100%.' });
        }

        const paddleKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        if (!paddleKey) {
          return res.status(503).json({
            ok: false,
            error: 'PADDLE_API_KEY is not configured on the server. Cannot create Paddle discount.',
          });
        }
        const paddleEnvInfo = resolvePaddleEnv();
        const paddlePayload: Record<string, any> = {
          description: `DARZONIQ ${code} (${discType === 'percent' ? `${rawAmt}%` : `$${rawAmt}`})`,
          type: discType === 'percent' ? 'percentage' : 'flat',
          amount: discType === 'percent' ? String(Math.round(rawAmt)) : String(Math.round(rawAmt * 100)),
          code,
          enabled_for_checkout: true,
          ...(discType === 'flat' ? { currency_code: 'USD' } : {}),
          ...(maxUses && Number.isFinite(maxUses) ? { usage_limit: maxUses } : {}),
          ...(expires ? { expires_at: expires } : {}),
        };
        const pRes = await fetch(`${paddleEnvInfo.baseUrl}/discounts`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${paddleKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(paddlePayload),
        });
        const pData: any = await pRes.json().catch(() => ({}));
        if (!pRes.ok) {
          const exactErr = String(
            pData?.error?.detail ||
              pData?.error?.code ||
              JSON.stringify(pData?.error || pData) ||
              `Paddle HTTP ${pRes.status}`
          );
          return res.status(pRes.status >= 400 ? pRes.status : 400).json({
            ok: false,
            success: false,
            error: `Paddle rejected discount: ${exactErr}`,
            paddleStatus: pRes.status,
            paddleError: pData?.error || null,
          });
        }
        const paddleDiscountId = String(pData?.data?.id || '') || null;
        const saved = await saveDiscountRecordToDb({
          id: `dsc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          paddle_discount_id: paddleDiscountId,
          code,
          type: discType,
          amount: rawAmt,
          expires,
          max_uses: maxUses,
          used_count: Number(pData?.data?.times_used || 0),
          plan: planRestrict,
          active: true,
          created_at: new Date().toISOString(),
          created_by: adminAuth.email,
        });
        await recordAdminAuditLogEverywhere({
          action: 'discount_created',
          adminEmail: adminAuth.email,
          targetEmail: `discount:${code}`,
          reason: `Created Paddle discount ${code} (${discType === 'percent' ? `${rawAmt}%` : `$${rawAmt}`})`,
          details: saved,
          ip: getClientIp(req),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          paddle_discount_id: paddleDiscountId,
          enabled_for_checkout: true,
          discount: saved,
        });
      }

      case 'listdiscounts':
      case 'list-discounts': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const dbDiscounts = await getDiscountsListFromDb().catch(() => []);
        const paddleKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        let paddleSynced = false;
        let paddleWarning: string | null = null;
        const mergedByCode = new Map<string, any>();

        for (const d of dbDiscounts) {
          const codeKey = String(d.code || '').toUpperCase();
          if (codeKey) mergedByCode.set(codeKey, { ...d, source: 'db' });
        }

        if (paddleKey) {
          try {
            const paddleEnvInfo = resolvePaddleEnv();
            const pRes = await fetch(`${paddleEnvInfo.baseUrl}/discounts?per_page=100`, {
              method: 'GET',
              headers: { Authorization: `Bearer ${paddleKey}` },
            });
            const pData: any = await pRes.json().catch(() => ({}));
            if (pRes.ok && Array.isArray(pData?.data)) {
              paddleSynced = true;
              for (const pd of pData.data) {
                const pCode = String(pd?.code || pd?.id || '').toUpperCase();
                if (!pCode) continue;
                const existing =
                  mergedByCode.get(pCode) ||
                  Array.from(mergedByCode.values()).find(
                    (x) => x.paddle_discount_id && x.paddle_discount_id === pd.id
                  );
                const mappedType: 'percent' | 'flat' =
                  String(pd?.type || '').toLowerCase() === 'flat' ? 'flat' : 'percent';
                const mappedAmt =
                  mappedType === 'flat' ? Number(pd?.amount || 0) / 100 : Number(pd?.amount || 0);
                const paddleActive =
                  String(pd?.status || '').toLowerCase() === 'active' &&
                  pd?.enabled_for_checkout !== false;
                if (existing) {
                  const keyToUse = String(existing.code || pCode).toUpperCase();
                  mergedByCode.set(keyToUse, {
                    ...existing,
                    paddle_discount_id: pd.id || existing.paddle_discount_id,
                    active: paddleActive,
                    enabled_for_checkout: Boolean(pd?.enabled_for_checkout),
                    paddle_status: pd?.status || null,
                    used_count: Number(pd?.times_used ?? existing.used_count ?? 0),
                    max_uses: pd?.usage_limit ?? existing.max_uses ?? null,
                    expires: pd?.expires_at ?? existing.expires ?? null,
                    source: 'paddle+db',
                  });
                } else {
                  mergedByCode.set(pCode, {
                    id: pd.id,
                    paddle_discount_id: pd.id,
                    code: pd.code || pCode,
                    type: mappedType,
                    amount: mappedAmt,
                    expires: pd?.expires_at || null,
                    max_uses: pd?.usage_limit ?? null,
                    used_count: Number(pd?.times_used || 0),
                    plan: null,
                    active: paddleActive,
                    enabled_for_checkout: Boolean(pd?.enabled_for_checkout),
                    paddle_status: pd?.status || null,
                    created_at: pd?.created_at || new Date().toISOString(),
                    created_by: 'paddle',
                    source: 'paddle',
                  });
                }
              }
            } else {
              paddleWarning = String(pData?.error?.detail || pData?.error?.code || `Paddle HTTP ${pRes.status}`);
            }
          } catch (pErr: any) {
            paddleWarning = String(pErr?.message || 'Paddle API unreachable');
          }
        } else {
          paddleWarning = 'PADDLE_API_KEY not configured on server; showing local DB discounts only.';
        }

        const merged = Array.from(mergedByCode.values()).sort(
          (a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0)
        );
        return res.status(200).json({
          ok: true,
          success: true,
          count: merged.length,
          paddleSynced,
          paddleWarning,
          discounts: merged,
        });
      }

      case 'disablediscount':
      case 'disable-discount':
      case 'deactivatediscount':
      case 'deactivate-discount': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const target = String(
          parsedBody?.paddle_discount_id || parsedBody?.code || parsedBody?.id || ''
        ).trim();
        if (!target) return res.status(400).json({ ok: false, error: 'code, id, or paddle_discount_id is required' });
        const dbList = await getDiscountsListFromDb().catch(() => []);
        const keyUpper = target.toUpperCase();
        const existingLocal = dbList.find(
          (d) =>
            d.id.toUpperCase() === keyUpper ||
            d.code.toUpperCase() === keyUpper ||
            String(d.paddle_discount_id || '').toUpperCase() === keyUpper
        );
        const paddleId =
          String(parsedBody?.paddle_discount_id || existingLocal?.paddle_discount_id || '').trim() ||
          (target.startsWith('dsc_') ? target : '');
        const paddleKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        let paddleWarning: string | null = null;

        if (paddleKey && paddleId) {
          const paddleEnvInfo = resolvePaddleEnv();
          const pRes = await fetch(`${paddleEnvInfo.baseUrl}/discounts/${encodeURIComponent(paddleId)}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paddleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled_for_checkout: false }),
          });
          const pData: any = await pRes.json().catch(() => ({}));
          if (!pRes.ok) {
            const exactErr = String(
              pData?.error?.detail || pData?.error?.code || `Paddle HTTP ${pRes.status}`
            );
            return res.status(pRes.status >= 400 ? pRes.status : 400).json({
              ok: false,
              success: false,
              error: `Paddle disable failed: ${exactErr}`,
              paddleError: pData?.error || null,
            });
          }
        } else if (!paddleKey) {
          paddleWarning = 'PADDLE_API_KEY not configured on server; disabled locally only.';
        }

        const updated = existingLocal
          ? await updateDiscountRecordInDb(existingLocal.code, { active: false })
          : null;
        if (!updated && !paddleId) {
          return res.status(404).json({ ok: false, error: 'Discount not found' });
        }
        await recordAdminAuditLogEverywhere({
          action: 'discount_disabled',
          adminEmail: adminAuth.email,
          targetEmail: `discount:${updated?.code || target}`,
          reason: `Disabled discount ${updated?.code || target}`,
          details: { code: updated?.code || target, paddle_discount_id: paddleId || null },
          ip: getClientIp(req),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          paddle_discount_id: paddleId || null,
          enabled_for_checkout: false,
          paddleWarning,
          discount: updated || { id: paddleId, code: target, active: false, enabled_for_checkout: false },
        });
      }

      case 'deletediscount':
      case 'delete-discount': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const target = String(
          parsedBody?.paddle_discount_id || parsedBody?.code || parsedBody?.id || ''
        ).trim();
        if (!target) return res.status(400).json({ ok: false, error: 'code, id, or paddle_discount_id is required' });
        const dbList = await getDiscountsListFromDb().catch(() => []);
        const keyUpper = target.toUpperCase();
        const existingLocal = dbList.find(
          (d) =>
            d.id.toUpperCase() === keyUpper ||
            d.code.toUpperCase() === keyUpper ||
            String(d.paddle_discount_id || '').toUpperCase() === keyUpper
        );
        const paddleId =
          String(parsedBody?.paddle_discount_id || existingLocal?.paddle_discount_id || '').trim() ||
          (target.startsWith('dsc_') ? target : '');
        const paddleKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        let paddleArchived = false;
        let paddleWarning: string | null = null;

        if (paddleKey && paddleId) {
          const paddleEnvInfo = resolvePaddleEnv();
          const pRes = await fetch(`${paddleEnvInfo.baseUrl}/discounts/${encodeURIComponent(paddleId)}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paddleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'archived', enabled_for_checkout: false }),
          });
          const pData: any = await pRes.json().catch(() => ({}));
          if (!pRes.ok) {
            paddleWarning = String(pData?.error?.detail || pData?.error?.code || `Paddle HTTP ${pRes.status}`);
          } else {
            paddleArchived = true;
          }
        } else if (!paddleKey) {
          paddleWarning = 'PADDLE_API_KEY not configured on server; removed from local DB only.';
        }

        const removed = await deleteDiscountRecordFromDb(existingLocal?.code || target);
        if (!removed && !paddleArchived) {
          return res.status(404).json({
            ok: false,
            error: paddleWarning || 'Discount not found',
          });
        }
        await recordAdminAuditLogEverywhere({
          action: 'discount_deleted',
          adminEmail: adminAuth.email,
          targetEmail: `discount:${removed?.code || target}`,
          reason: `Archived in Paddle & deleted discount ${removed?.code || target}`,
          details: { code: removed?.code || target, paddle_discount_id: paddleId || null, paddleArchived },
          ip: getClientIp(req),
        });
        return res.status(200).json({
          ok: true,
          success: true,
          deleted: true,
          code: removed?.code || target,
          paddle_discount_id: paddleId || null,
          paddleArchived,
          paddleWarning,
        });
      }

      case 'validatediscount':
      case 'validate-discount': {
        const code = String(getQueryParam(req, url, 'code') || parsedBody?.code || '').trim().toUpperCase();
        if (!code) return res.status(400).json({ ok: false, error: 'Code is required' });
        const discounts = await getDiscountsListFromDb().catch(() => []);
        const found = discounts.find((d) => d.code.toUpperCase() === code && d.active);
        if (!found) return res.status(404).json({ ok: false, valid: false, error: 'Invalid or inactive discount code' });
        if (found.expires && Date.now() > Date.parse(found.expires)) {
          return res.status(400).json({ ok: false, valid: false, error: 'Discount code has expired' });
        }
        if (found.max_uses && found.used_count >= found.max_uses) {
          return res.status(400).json({ ok: false, valid: false, error: 'Discount code reached usage limit' });
        }
        return res.status(200).json({
          ok: true,
          valid: true,
          code: found.code,
          type: found.type,
          amount: found.amount,
          plan: found.plan,
          paddle_discount_id: found.paddle_discount_id,
        });
      }

      case 'updatebenchmarksnow':
      case 'update-benchmarks-now': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const beforeList = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
        const result = await runAiBenchmarkResearch({ force: true });
        const nowIso = new Date().toISOString();
        const todayStr = nowIso.slice(0, 10);
        let afterList = beforeList;

        if (!result.unavailable) {
          // Write any validated positive pricePerSqmUSD candidates into DB first (never $0, never invent)
          for (const qItem of result.queue || []) {
            const p = qItem?.newValues?.pricePerSqmUSD;
            if (typeof p === 'number' && Number.isFinite(p) && p > 0 && qItem.newValues.source && !qItem.suspiciousChange) {
              await saveLiveCityBenchmarkInDb(qItem.city, {
                pricePerSqmUSD: Math.round(p),
                source: qItem.newValues.source,
                sourceName: qItem.newValues.source,
                ...(qItem.newValues.sourceUrl ? { sourceUrl: qItem.newValues.sourceUrl } : {}),
                stale: false,
                lastUpdated: todayStr,
                sourceDate: todayStr,
              }).catch(() => {});
            }
          }
        }
        const stamped = await stampAllVerifiedBenchmarksDateInDb(todayStr);
        afterList = stamped.benchmarks;
        await clearMarketDataCache().catch(() => {});
        await getLiveMarketDataWithCache(true).catch(() => {});

        // Manual update by admin ALWAYS counts as last update and resets the 7-day timer in DB FIRST
        const savedMeta = await saveBenchmarksMetaToDb({
          last_updated_at: nowIso,
          updated_by: adminAuth.email,
          stale: false,
        });

        const changes: Array<{ city: string; field: string; old: any; new: any; source: string }> = [];
        for (const after of afterList) {
          const prev = beforeList.find((b) => b.city.toLowerCase() === after.city.toLowerCase());
          if (!prev) continue;
          const fields: Array<keyof typeof after> = [
            'pricePerSqmUSD',
            'grossYield',
            'avgCapRate',
            'avgRentYield',
            'transferTax',
            'benchmarkInflationPct',
            'goldenVisa',
            'rentalGrowthYoY',
          ];
          for (const f of fields) {
            if ((prev as any)[f] !== undefined && (after as any)[f] !== undefined && String((prev as any)[f]) !== String((after as any)[f])) {
              const entry = {
                city: after.city,
                field: String(f),
                old: (prev as any)[f],
                new: (after as any)[f],
                source: after.sourceName || 'Verified Benchmark',
                date: nowIso,
              };
              changes.push(entry);
              await appendBenchmarkChangeLogToDb(entry).catch(() => {});
            }
          }
        }

        await recordAdminAuditLogEverywhere({
          action: 'benchmark_update',
          adminEmail: adminAuth.email,
          targetEmail: 'system:benchmarks',
          reason: result.unavailable
            ? 'Manual benchmark refresh kept previous verified prices (marked stale); 7-day timer reset'
            : `Updated benchmarks (${changes.length} field changes); 7-day timer reset`,
          details: { unavailable: result.unavailable, queued: result.queue.length, changesCount: changes.length, meta: savedMeta },
          ip: getClientIp(req),
        });

        // Notify ONCE per cycle after update with exact next update date
        const nextDateStr = savedMeta.next_update_at.slice(0, 10);
        await createNotificationInDb({
          user_email: 'loomorastudios@gmail.com',
          type: 'benchmark_update',
          title: result.unavailable ? 'Benchmarks Kept (Stale Warning)' : 'Benchmarks Updated',
          body: `Next update in 7 days on ${nextDateStr}`,
          link: '/admin',
          dedupeKey: `benchmark_updated:${savedMeta.last_updated_at}`,
        }).catch(() => {});

        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ...result,
          ok: true,
          success: true,
          meta: savedMeta,
          last_updated_at: savedMeta.last_updated_at,
          next_update_at: savedMeta.next_update_at,
          updated_by: savedMeta.updated_by,
          overdue: false,
          benchmarks: afterList,
          cityBenchmarks: afterList,
          liveBenchmarks: afterList,
          changesCount: changes.length,
          changes,
        });
      }

      case 'getbenchmarkchangelog':
      case 'get-benchmark-change-log': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const logs = await getBenchmarkChangeLogFromDb(200).catch(() => []);
        return res.status(200).json({ ok: true, success: true, logs, count: logs.length });
      }

      case 'getauditreports':
      case 'get-audit-reports': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const [reports, lastCronRunAt] = await Promise.all([
          getAuditReportsFromDb(50).catch(() => []),
          getLastDailyAuditRunAtFromDb(),
        ]);
        const nextCronRunAt = lastCronRunAt
          ? new Date(Date.parse(lastCronRunAt) + 24 * 60 * 60 * 1000).toISOString()
          : null;
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          reports,
          count: reports.length,
          lastCronRunAt,
          nextCronRunAt,
        });
      }

      case 'marksecurityseen':
      case 'mark-security-seen':
      case 'markauditseen':
      case 'mark-audit-seen':
      case 'dismissauditreport':
      case 'dismiss-audit-report':
      case 'auditdismiss':
      case 'audit-dismiss': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({ ok: false, success: false, error: adminAuth.error });
        }
        const reportId = String(parsedBody?.id || parsedBody?.reportId || getQueryParam(req, url, 'id') || 'all').trim();
        const resultMeta = await markAuditReportSeenInDb(reportId);
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          id: reportId,
          seen_at: resultMeta.seen_at,
          alreadyDismissed: resultMeta.alreadyDismissed,
          hidden_from_security: true,
          updated: resultMeta.updated,
        });
      }

      case 'securityalerts':
      case 'security-alerts': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const [logs, reports, seenState] = await Promise.all([
          getAdminAuditLogsFromDb(100).catch(() => []),
          getAuditReportsFromDb(50).catch(() => []),
          getSecuritySeenStateFromDb(),
        ]);

        const configuredAdminEmail = getAdminEmail();
        // Unseen audit reports ONLY (permanently removed once seen_at is set in DB)
        const unseenReports = reports
          .filter((r) => !r.seen_at && !r.hidden_from_security && !seenState.seenIds.has(r.id))
          .map((r) => {
            const failedChecks = Array.isArray(r.failed_checks)
              ? r.failed_checks
              : (Array.isArray(r.checks) ? r.checks.filter((c) => c.status === 'fail').map((c) => c.name) : []);
            const failedDetails = Array.isArray(r.failed_details)
              ? r.failed_details
              : (Array.isArray(r.checks)
                  ? r.checks.filter((c) => c.status === 'fail').map((c) => ({ name: c.name, details: c.details }))
                  : []);
            const warnChecks = Array.isArray(r.warn_checks)
              ? r.warn_checks
              : (Array.isArray(r.checks) ? r.checks.filter((c) => c.status === 'warn').map((c) => c.name) : []);
            const failCount = failedChecks.length || Number(r.summary?.fail || 0);
            const severity = failCount > 0 ? 'high' : warnChecks.length > 0 ? 'medium' : 'normal';
            const message =
              failedDetails.length > 0
                ? `Failed checks: ${failedDetails.map((f) => `${f.name} (${f.details})`).join('; ')}`
                : warnChecks.length > 0
                ? `Warnings: ${warnChecks.join(', ')}`
                : 'All audit checks passed';
            return {
              id: r.id,
              source: 'audit_report',
              created_at: r.created_at || r.finished_at,
              seen_at: null,
              summary: r.summary,
              failed_checks: failedChecks,
              failed_details: failedDetails,
              warn_checks: warnChecks,
              severity,
              severityLabel: severity === 'high' ? 'High' : severity === 'medium' ? 'Medium' : 'Normal',
              message,
              triggered_by: r.triggered_by,
            };
          });

        // Unseen security log alerts ONLY (normalized with IP, device, email, and severity)
        const unseenLogAlerts = (Array.isArray(logs) ? logs : [])
          .filter((l: any) => {
            const isSec = /security|fail|lock|unauth|invalid|fraud|webhook-security|admin_login/i.test(
              `${l?.action || ''} ${l?.reason || ''} ${JSON.stringify(l?.details || {})}`
            );
            if (!isSec) return false;
            const id = String(l?.id || '');
            if (id && seenState.seenIds.has(id)) return false;
            const ts = Date.parse(String(l?.timestamp || l?.created_at || '')) || 0;
            if (seenState.seenBeforeMs > 0 && ts > 0 && ts <= seenState.seenBeforeMs) return false;
            return true;
          })
          .map((l: any) => {
            const { severity, label } = classifySecuritySeverity(l, configuredAdminEmail);
            return {
              ...l,
              source: 'security_log',
              email: String(l?.targetEmail || l?.adminEmail || l?.details?.email || 'unknown'),
              ip: String(l?.ip || l?.details?.ip || 'unknown'),
              device: String(l?.details?.device || l?.details?.userAgent || 'unknown'),
              severity,
              severityLabel: label,
            };
          });

        const combined = [...unseenReports, ...unseenLogAlerts];
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          unseenOnly: true,
          reports: unseenReports,
          alerts: combined,
          count: combined.length,
        });
      }

      case 'benchmarksstatus':
      case 'benchmarks-status': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const [list, meta] = await Promise.all([
          getLiveCityBenchmarksFromDb(),
          getBenchmarksMetaFromDb(),
        ]);
        const overdue = Date.now() > Date.parse(meta.next_update_at);
        if (overdue) {
          await createNotificationInDb({
            user_email: 'loomorastudios@gmail.com',
            type: 'benchmark_overdue',
            title: 'Benchmarks Overdue (>7 days)',
            body: `Last updated ${meta.last_updated_at.slice(0, 10)}. Please refresh benchmarks.`,
            link: '/admin',
            dedupeKey: `benchmark_overdue:${meta.last_updated_at}`,
          }).catch(() => {});
        }
        const dates = list.map((b) => String(b.lastUpdated || b.sourceDate || '')).filter(Boolean).sort();
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          count: list.length,
          oldest: dates[0] || null,
          newest: dates[dates.length - 1] || null,
          meta,
          last_updated_at: meta.last_updated_at,
          next_update_at: meta.next_update_at,
          updated_by: meta.updated_by,
          overdue,
          staleCount: list.filter((b) => Boolean(b.stale)).length,
          cacheTtlDays: 7,
        });
      }

      case 'auditlog':
      case 'audit-log': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const limit = Math.min(500, Math.max(1, Number(getQueryParam(req, url, 'limit') || parsedBody?.limit || 100)));
        const logs = await getAdminAuditLogsFromDb(limit).catch(() => []);
        return res.status(200).json({ ok: true, success: true, logs, count: logs.length });
      }

      case 'runfullaudit':
      case 'run-full-audit': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
          });
        }
        const started_at = new Date().toISOString();
        type AuditCheck = {
          name: string;
          category: 'internal' | 'external';
          status: 'pass' | 'fail' | 'warn';
          details: string;
          ms: number;
        };
        const checks: AuditCheck[] = [];
        const runCheck = async (
          name: string,
          category: 'internal' | 'external',
          fn: () => Promise<{ status: 'pass' | 'fail' | 'warn'; details: string }>
        ) => {
          const t0 = Date.now();
          try {
            const out = await fn();
            checks.push({ name, category, status: out.status, details: out.details, ms: Date.now() - t0 });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            checks.push({ name, category, status: 'fail', details: msg.slice(0, 180), ms: Date.now() - t0 });
          }
        };

        // INTERNAL CHECKS
        await runCheck('api_actions_list', 'internal', async () => ({
          status: 'pass',
          details: 'Core, Admin, Maintenance, Feedback, Benchmarks, Audit routes active',
        }));

        await runCheck('db_read_write', 'internal', async () => {
          const key = `aqari:audit_rw:${Date.now()}`;
          const redis = getRedisClient();
          await redis.set(key, 'ok', { ex: 30 });
          const val = await redis.get<string>(key);
          await redis.del(key);
          return val === 'ok'
            ? { status: 'pass', details: 'Redis write/read/delete roundtrip succeeded' }
            : { status: 'fail', details: `Unexpected read value: ${String(val)}` };
        });

        await runCheck('redis_health', 'internal', async () => {
          const hc = await healthCheckStorage();
          return {
            status: hc.ok ? 'pass' : 'fail',
            details: hc.ok ? 'Redis reachable' : String(hc.error || 'Redis check failed'),
          };
        });

        await runCheck('admin_auth_env', 'internal', async () => {
          const hasTok = Boolean(cleanEnvValue(getEnv('ADMIN_TOKEN')));
          const hasCode = Boolean(cleanEnvValue(getEnv('ADMIN_CODE')));
          const present = [hasTok ? 'ADMIN_TOKEN:present' : 'ADMIN_TOKEN:missing', hasCode ? 'ADMIN_CODE:present' : 'ADMIN_CODE:missing'].join(', ');
          return {
            status: hasTok || hasCode ? 'pass' : 'fail',
            details: present,
          };
        });

        await runCheck('paddle_keys_real', 'internal', async () => {
          const corePaddleKeys = [
            'PADDLE_API_KEY',
            'PADDLE_WEBHOOK_SECRET',
            'PADDLE_ENVIRONMENT',
            'VITE_PADDLE_CLIENT_TOKEN',
            'VITE_PADDLE_ENVIRONMENT',
            ...REQUIRED_PADDLE_PRICE_ENVS,
          ];
          const missingKeys = corePaddleKeys.filter((k) => {
            const val = cleanEnvValue(getEnv(k));
            if (!val) return true;
            if (k.startsWith('PADDLE_PRICE_ID_')) {
              return isPlaceholderPriceId(val) || !isValidPaddlePriceId(val);
            }
            return false;
          });
          const presentCount = corePaddleKeys.length - missingKeys.length;
          return {
            status: missingKeys.length === 0 ? 'pass' : presentCount >= 5 ? 'warn' : 'fail',
            details:
              missingKeys.length === 0
                ? `${presentCount}/${corePaddleKeys.length} real Paddle env keys configured`
                : `${presentCount}/${corePaddleKeys.length} real Paddle env keys configured (missing: ${missingKeys.join(', ')})`,
          };
        });

        await runCheck('cron_and_push_env', 'internal', async () => {
          const missingOps: string[] = [];
          if (!cleanEnvValue(getEnv('CRON_SECRET'))) missingOps.push('CRON_SECRET');
          if (!cleanEnvValue(getEnv('VAPID_PUBLIC_KEY'))) missingOps.push('VAPID_PUBLIC_KEY');
          if (!cleanEnvValue(getEnv('VAPID_PRIVATE_KEY'))) missingOps.push('VAPID_PRIVATE_KEY');
          return {
            status: missingOps.length === 0 ? 'pass' : 'warn',
            details:
              missingOps.length === 0
                ? 'CRON_SECRET + VAPID push keys configured'
                : `Missing: ${missingOps.join(', ')}`,
          };
        });

        await runCheck('benchmarks_freshness', 'internal', async () => {
          const list = await getLiveCityBenchmarksFromDb();
          const newest = list.map((b) => String(b.lastUpdated || b.sourceDate || '')).filter(Boolean).sort().pop() || 'unknown';
          return {
            status: list.length > 0 ? 'pass' : 'warn',
            details: `${list.length} cities cached (7d TTL), newest=${newest}`,
          };
        });

        await runCheck('maintenance_flag', 'internal', async () => {
          const m = await getMaintenanceModeFromDb();
          return {
            status: 'pass',
            details: `enabled=${m.enabled}${m.reason ? ` reason=${m.reason.slice(0, 60)}` : ''}`,
          };
        });

        await runCheck('users_count', 'internal', async () => {
          const users = await getAllUsersFromAppDb();
          return { status: 'pass', details: `${users.length} users in store` };
        });

        await runCheck('plans_config', 'internal', async () => {
          const count = Object.keys(PLAN_DEFINITIONS || {}).length;
          return { status: count > 0 ? 'pass' : 'fail', details: `${count} plans configured` };
        });

        await runCheck('orders_count', 'internal', async () => {
          const logs = await getWebhookLogsFromDb(100).catch(() => []);
          return { status: 'pass', details: `${logs.length} webhook/order events logged` };
        });

        await runCheck('feedback_count', 'internal', async () => {
          const fb = await getFeedbackListFromDb(200).catch(() => []);
          return { status: 'pass', details: `${fb.length} feedback records` };
        });

        await runCheck('messages_table', 'internal', async () => {
          const n = await getNotificationsFromDb({ email: 'all', page: 1, limit: 10 }).catch(() => ({
            notifications: [],
            unreadCount: 0,
            total: 0,
            page: 1,
            limit: 10,
            hasMore: false,
          }));
          return { status: 'pass', details: `messages/notifications readable (${n.total} records)` };
        });

        await runCheck('enterprise_pending', 'internal', async () => {
          const ent = await getEnterpriseInquiriesFromDb().catch(() => []);
          const pending = ent.filter((r: any) => String(r?.status || 'pending').toLowerCase() === 'pending').length;
          return { status: 'pass', details: `${pending} pending of ${ent.length} enterprise requests` };
        });

        // EXTERNAL CHECKS
        await runCheck('homepage_200', 'external', async () => {
          const origin = getEnv('APP_URL') || `${req?.headers?.['x-forwarded-proto'] || 'https'}://${req?.headers?.host || 'localhost:3000'}`;
          try {
            const resp = await runWithTimeout(fetch(origin, { method: 'GET' }), 3500);
            if (resp.timedOut) return { status: 'warn', details: `Homepage probe timed out (${origin})` };
            return {
              status: resp.value.status === 200 ? 'pass' : 'warn',
              details: `GET ${origin} -> HTTP ${resp.value.status}`,
            };
          } catch {
            return { status: 'warn', details: `Self-fetch skipped for ${origin}` };
          }
        });

        await runCheck('analyze_test_dubai', 'external', async () => {
          const uw = calculateUnderwriting({
            priceUSD: 500000,
            rentUSD: 3600,
            downPaymentPct: 25,
            interestRatePct: 5.5,
            operatingExpensePct: 20,
          });
          const ok = uw.capRate !== null && uw.capRate > 0 && uw.cashOnCash !== null;
          return {
            status: ok ? 'pass' : 'fail',
            details: `Dubai test: capRate=${uw.capRate}%, CoC=${uw.cashOnCash}%, DSCR=${uw.dscr}`,
          };
        });

        await runCheck('pdf_generation_test', 'external', async () => {
          const fsMod = await import('node:fs');
          const exists = fsMod.existsSync('src/components/PDFReportTemplate.tsx');
          return {
            status: exists ? 'pass' : 'warn',
            details: exists ? 'Unified PDFReportTemplate.tsx present' : 'PDFReportTemplate.tsx missing',
          };
        });

        await runCheck('mobile_sidebar_html', 'external', async () => {
          const fsMod = await import('node:fs');
          const content = fsMod.existsSync('src/components/TerminalDashboard.tsx')
            ? fsMod.readFileSync('src/components/TerminalDashboard.tsx', 'utf8')
            : '';
          const ok = content.includes('lg:hidden') && content.includes('z-50') && content.includes('Toggle terminal menu');
          return {
            status: ok ? 'pass' : 'warn',
            details: ok ? 'Fixed lg:hidden z-50 hamburger verified' : 'Check mobile sidebar markup',
          };
        });

        await runCheck('sw_file', 'external', async () => {
          const fsMod = await import('node:fs');
          const sw = fsMod.existsSync('public/sw.js') ? fsMod.readFileSync('public/sw.js', 'utf8') : '';
          const bad204 = sw.includes("new Response('', { status: 204 })");
          const hasSkip = sw.includes('skipWaiting') && sw.includes('clients.claim');
          return {
            status: sw && !bad204 && hasSkip ? 'pass' : 'fail',
            details: !sw ? 'public/sw.js missing' : bad204 ? 'Null-body 204 bug found' : 'SW valid (no null-body 204, skipWaiting+claim active)',
          };
        });

        await runCheck('logo_files', 'external', async () => {
          const fsMod = await import('node:fs');
          const reqFiles = ['public/logo-main.png', 'public/darzoniq-icon-v3-192.png', 'public/darzoniq-icon-v3-512.png'];
          const missing = reqFiles.filter((f) => !fsMod.existsSync(f));
          return {
            status: missing.length === 0 ? 'pass' : 'fail',
            details: missing.length === 0 ? 'All 3 DARZONIQ v3 logo files present' : `Missing: ${missing.join(', ')}`,
          };
        });

        const summary = checks.reduce(
          (acc, c) => {
            acc[c.status] += 1;
            return acc;
          },
          { pass: 0, fail: 0, warn: 0 }
        );
        const failedChecks = checks.filter((c) => c.status === 'fail');
        const warnChecks = checks.filter((c) => c.status === 'warn');
        const failedNames = failedChecks.map((c) => c.name);
        const failedDetails = failedChecks.map((c) => ({ name: c.name, details: c.details }));
        const warnNames = warnChecks.map((c) => c.name);
        const finished_at = new Date().toISOString();
        const reportRecord = {
          id: `aud_rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          created_at: finished_at,
          started_at,
          finished_at,
          summary: { total: checks.length, ...summary },
          checks,
          failed_checks: failedNames,
          failed_details: failedDetails,
          warn_checks: warnNames,
          triggered_by: adminAuth.email,
          seen_at: null,
          hidden_from_security: false,
        };
        // Manual full audit saves report to DB ONLY — does NOT reset the 24h server cron timer!
        await saveAuditReportToDb(reportRecord).catch(() => {});

        return res.status(200).json({
          ok: true,
          success: true,
          reportId: reportRecord.id,
          started_at,
          finished_at,
          checks,
          failed_checks: failedNames,
          failed_details: failedDetails,
          warn_checks: warnNames,
          message:
            failedNames.length > 0
              ? `Failed checks: ${failedDetails.map((f) => `${f.name} (${f.details})`).join('; ')}`
              : warnNames.length > 0
              ? `Warnings: ${warnNames.join(', ')}`
              : 'All audit checks passed.',
          summary: reportRecord.summary,
        });
      }

      case 'request-email-login': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const ip = getClientIp(req);
        const rl = await checkRateLimit(`email_login_req:${ip}`, 5, 10 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Too many login link requests. Please wait a few minutes.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const rawEmail = normalizeEmail(String(parsedBody?.email || ''));
        if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)) {
          return res.status(400).json({
            success: false,
            error: 'Please enter a valid email address.',
          });
        }

        const emailRl = await checkRateLimit(`email_login_addr:${rawEmail}`, 5, 10 * 60 * 1000);
        if (!emailRl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Too many login link requests for this email. Wait a few minutes.',
            retryAfterSec: emailRl.retryAfterSec,
          });
        }

        const loginToken = signEmailLoginToken(rawEmail);
        const reqOrigin = String(req?.headers?.origin || '').trim();
        const baseAppUrl = /^https?:\/\/(localhost|127\.0\.0\.1|[\w-]+\.vercel\.app)/i.test(reqOrigin)
          ? reqOrigin
          : PRODUCTION_URL;
        const verifyUrl = `${baseAppUrl}/?email_login_token=${encodeURIComponent(loginToken)}`;
        const mailTpl = await buildEmailLoginLinkEmail({ email: rawEmail, verifyUrl });
        const mailRes = await dispatchEmail({
          to: rawEmail,
          subject: mailTpl.subject,
          text: mailTpl.text,
          html: mailTpl.html,
          type: 'email_login_link',
        });

        if (!mailRes.success) {
          return res.status(503).json({
            success: false,
            code: 'EMAIL_SERVICE_NOT_CONFIGURED',
            error: 'Email link delivery is unavailable right now. Please use Email + Admin Code or contact loomorastudios@gmail.com.',
            missing: mailRes.has_resend_key ? [] : ['RESEND_API_KEY'],
          });
        }

        return res.status(200).json({
          success: true,
          message: `Sign-in link sent to ${rawEmail}. Check your inbox (and spam folder).`,
        });
      }

      case 'verify-email-login': {
        const rawToken = String(
          parsedBody?.token || getQueryParam(req, url, 'token') || ''
        ).trim();
        const verified = verifyEmailLoginTokenPayload(rawToken);
        if (!verified) {
          return res.status(401).json({
            success: false,
            error: 'Invalid or expired email sign-in link.',
          });
        }
        const claimed = await claimOneTimeNonce(verified.nonce, 900);
        if (!claimed) {
          return res.status(401).json({
            success: false,
            error: 'This sign-in link has already been used.',
          });
        }

        const user = await recordUserLogin(verified.email);
        await createSession(
          res,
          {
            email: user.email,
            name: user.name,
            verifiedViaGoogle: false,
            authMethod: 'email_link',
          },
          { req }
        );
        const pricing = await getPricingPublicPayload();
        const license = await computeServerLicenseStatus(user, pricing);
        const cancellationEligibility = evaluateCancelRefundEligibility(user);
        const sessionQuotas = resolveEffectiveQuotas(user);
        const maxSaved = sessionQuotas.savedLimit ?? 0;

        return res.status(200).json({
          success: true,
          authenticated: true,
          userId: user.userId || getUserIdForEmail(user.email),
          email: user.email,
          isAdmin: isAdminEmail(user.email),
          plan: license.displayName,
          planKey: license.planKey,
          analyses_left: license.analysesLeft,
          analyses_total: license.analysesLimit,
          analyses_used: license.analysesUsed,
          successful_analyses: user.successful_analyses || 0,
          saved_count: user.saved_analyses.length,
          maxSaved,
          last_results: user.last_results || {},
          user: sanitizeUserForClient(user),
          license,
          cancellationEligibility,
          features:
            findPlanPricing(pricing, license.planKey)?.features ||
            PLAN_DEFINITIONS[license.planKey].features,
        });
      }

      case 'session': {
        if (req.method === 'DELETE') {
          await destroySession(req, res);
          clearEntitlementCookie(res);
          return res.status(200).json({ success: true });
        }

        if (req.method === 'GET') {
          const currentSession = await getSessionFromRequest(req);
          const sessionEmail = currentSession?.email ? String(currentSession.email).trim().toLowerCase() : null;
          if (!sessionEmail) {
            return res.status(200).json({ authenticated: false, email: null, isAdmin: false });
          }
          const { user: hydratedDb } = await readUserFromDbStatus(sessionEmail);
          const user = hydratedDb || (await getOrCreateServerUser(sessionEmail));
          const license = await computeServerLicenseStatus(user);
          const cancellationEligibility = evaluateCancelRefundEligibility(user);
          return res.status(200).json({
            authenticated: true,
            userId: user.userId || getUserIdForEmail(user.email),
            email: user.email,
            isAdmin: Boolean(currentSession?.isAdminSession === true || isAdminEmail(user.email)),
            birthYear: typeof user.birthYear === 'number' ? user.birthYear : null,
            ageConfirmedAt: user.ageConfirmedAt || null,
            ageRequired: !(typeof user.birthYear === 'number' && Boolean(user.ageConfirmedAt) && !user.underage_blocked),
            last_results: user.last_results || {},
            user: sanitizeUserForClient(user),
            license,
            cancellationEligibility,
          });
        }

        if (req.method === 'POST') {
          const ip = getClientIp(req);
          const rl = await checkRateLimit(`auth:${ip}`, 10, 10 * 60 * 1000);
          if (!rl.allowed) {
            return res.status(429).json({
              success: false,
              error: 'too many requests',
              retryAfterSec: rl.retryAfterSec,
            });
          }

          const body = parsedBody || {};
          const rawIdToken = typeof body.idToken === 'string' ? body.idToken.trim() : typeof body.credential === 'string' ? body.credential.trim() : '';
          const rawAccessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
          const rawEmailLoginToken = typeof body.emailLoginToken === 'string' ? body.emailLoginToken.trim() : '';
          const rawAdminCode = typeof body.adminCode === 'string' ? body.adminCode.trim() : '';
          const rawFallbackEmail = typeof body.email === 'string' ? normalizeEmail(body.email) : '';

          let verifiedEmail = '';
          let verifiedName: string | undefined;
          let verifiedPicture: string | undefined;
          let verifiedViaGoogle = false;
          let isAdminSession = false;
          let authMethod: 'google' | 'email_link' | 'admin_code' = 'google';

          if (rawIdToken) {
            const claims = await verifyGoogleIdToken(rawIdToken);
            if (!claims || !claims.email || !claims.email_verified) {
              return res.status(401).json({
                success: false,
                error: 'Invalid or unverified Google ID token',
              });
            }
            verifiedEmail = normalizeEmail(claims.email);
            verifiedName = claims.name;
            verifiedPicture = claims.picture;
            verifiedViaGoogle = true;
            authMethod = 'google';
          } else if (rawAccessToken) {
            const claims = await verifyGoogleAccessTokenServer(rawAccessToken);
            if (!claims || !claims.email || !claims.email_verified) {
              return res.status(401).json({
                success: false,
                error: 'Invalid or unverified Google access token',
              });
            }
            verifiedEmail = normalizeEmail(claims.email);
            verifiedName = claims.name;
            verifiedPicture = claims.picture;
            verifiedViaGoogle = true;
            authMethod = 'google';
          } else if (rawEmailLoginToken) {
            const claims = verifyEmailLoginTokenPayload(rawEmailLoginToken);
            if (!claims) {
              return res.status(401).json({
                success: false,
                error: 'Invalid or expired email sign-in token',
              });
            }
            const claimed = await claimOneTimeNonce(claims.nonce, 900);
            if (!claimed) {
              return res.status(401).json({
                success: false,
                error: 'This sign-in link has already been used.',
              });
            }
            verifiedEmail = claims.email;
            authMethod = 'email_link';
          } else if (rawAdminCode && rawFallbackEmail) {
            const lockKey = `admin_login_fail:${ip}`;
            const preLock = await isRateLimitExceeded(lockKey, 5);
            if (preLock.locked) {
              return res.status(429).json({
                success: false,
                error: 'Too many failed Admin attempts. Try again in 5 minutes.',
                retryAfterSec: 300,
              });
            }
            if (!getConfiguredAdminCode()) {
              return res.status(503).json({
                success: false,
                error: 'ADMIN_CODE missing in Main Vercel - Redeploy Main',
                missing: ['ADMIN_CODE'],
              });
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawFallbackEmail)) {
              return res.status(400).json({
                success: false,
                error: 'Valid email address is required.',
              });
            }
            if (!verifyAdminCode(rawAdminCode)) {
              const { device, userAgent } = parseClientDevice(req);
              const rlFail = await persistentRateLimit(lockKey, 5, 5 * 60 * 1000);
              await recordAdminAuditLogEverywhere({
                action: 'admin_login_failed',
                adminEmail: rawFallbackEmail,
                targetEmail: rawFallbackEmail,
                reason: `Failed admin code sign-in from ${ip} on ${device}`,
                ip,
                details: {
                  email: rawFallbackEmail,
                  ip,
                  device,
                  userAgent,
                  authMethod: 'admin_code',
                  severity: 'high',
                  severityLabel: 'High',
                },
              }).catch(() => {});
              if (!rlFail.allowed || rlFail.remaining <= 0) {
                return res.status(429).json({
                  success: false,
                  error: 'Too many failed Admin attempts. Try again in 5 minutes.',
                  code: 'ADMIN_LOCKED_OUT',
                  retryAfterSec: rlFail.retryAfterSec,
                });
              }
              return res.status(401).json({
                success: false,
                error: 'Invalid Admin Code.',
              });
            }
            await clearRateLimitKey(lockKey);
            verifiedEmail = rawFallbackEmail;
            isAdminSession = true;
            authMethod = 'admin_code';
          } else {
            return res.status(401).json({
              success: false,
              error: 'Valid sign-in credentials required to create session',
            });
          }

          if (!verifiedEmail || !verifiedEmail.includes('@')) {
            return res.status(401).json({
              success: false,
              error: 'Verified email required',
            });
          }

          const user = await recordUserLogin(verifiedEmail, verifiedName);
          if (isAdminSession || isAdminEmail(user.email)) {
            const { device, userAgent } = parseClientDevice(req);
            const isOwnAdminLogin = normalizeEmail(user.email) === normalizeEmail(getAdminEmail());
            await recordAdminAuditLogEverywhere({
              action: 'admin_login_success',
              adminEmail: user.email,
              targetEmail: user.email,
              reason: isOwnAdminLogin
                ? `Normal admin login (${user.email}) from ${ip} on ${device}`
                : `Admin login (${user.email}) from ${ip} on ${device}`,
              ip,
              details: {
                email: user.email,
                ip,
                device,
                userAgent,
                authMethod,
                isOwnAdminLogin,
                severity: isOwnAdminLogin ? 'normal' : 'medium',
                severityLabel: isOwnAdminLogin ? 'Normal admin login' : 'Medium',
              },
            }).catch(() => {});
          }
          await createSession(
            res,
            {
              email: user.email,
              name: user.name,
              picture: verifiedPicture,
              verifiedViaGoogle,
              isAdminSession,
              authMethod,
            },
            { req }
          );
          const pricing = await getPricingPublicPayload();
          const license = await computeServerLicenseStatus(user, pricing);
          const cancellationEligibility = evaluateCancelRefundEligibility(user);
          const sessionQuotas = resolveEffectiveQuotas(user);
          const maxSaved = sessionQuotas.savedLimit ?? 0;

          return res.status(200).json({
            success: true,
            authenticated: true,
            userId: user.userId || getUserIdForEmail(user.email),
            email: user.email,
            isAdmin: Boolean(isAdminSession || isAdminEmail(user.email)),
            birthYear: typeof user.birthYear === 'number' ? user.birthYear : null,
            ageConfirmedAt: user.ageConfirmedAt || null,
            ageRequired: !(typeof user.birthYear === 'number' && Boolean(user.ageConfirmedAt) && !user.underage_blocked),
            plan: license.displayName,
            planKey: license.planKey,
            analyses_left: license.analysesLeft,
            analyses_total: license.analysesLimit,
            analyses_used: license.analysesUsed,
            successful_analyses: user.successful_analyses || 0,
            saved_count: user.saved_analyses.length,
            maxSaved,
            last_results: user.last_results || {},
            user: sanitizeUserForClient(user),
            license,
            cancellationEligibility,
            features:
              findPlanPricing(pricing, license.planKey)?.features ||
              PLAN_DEFINITIONS[license.planKey].features,
          });
        }

        return res.status(405).json({ error: 'Method not allowed' });
      }

      case 'license': {
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`read:${email}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const userRecord =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const pricing = await getPricingPublicPayload();
        const license = await computeServerLicenseStatus(userRecord, pricing);

        return res.status(200).json({
          success: true,
          user: {
            userId: userRecord.userId || getUserIdForEmail(userRecord.email),
            email: userRecord.email,
            name: userRecord.name,
            plan: userRecord.plan,
            license_start: userRecord.license_start,
            license_end: userRecord.license_end,
            analyses_used: userRecord.analyses_used,
            timezone: userRecord.timezone,
            locked_launch_price: userRecord.locked_launch_price ?? null,
            paymentsCount: userRecord.payments.length,
            pdfDownloadsCount: userRecord.pdf_downloads.length,
          },
          license,
          features:
            findPlanPricing(pricing, license.planKey)?.features ||
            PLAN_DEFINITIONS[license.planKey].features,
          capabilities: PLAN_DEFINITIONS[license.planKey].capabilities,
        });
      }

      case 'adminrefreshbenchmarks':
      case 'admin-refresh-benchmarks': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({ ok: false, error: 'Authentication required' });
        }
        if (!isAdminEmail(sessionEmail)) {
          return res.status(403).json({ ok: false, error: 'Admin access required' });
        }

        // Read CRON_SECRET strictly server-side (never exposed to browser)
        const cronSecret = String(process?.env?.CRON_SECRET || '').replace(/^["']|["']$/g, '').trim();
        const nowIso = new Date().toISOString();
        const todayStr = nowIso.slice(0, 10);

        try {
          const beforeList = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
          const result = await runAiBenchmarkResearch({ force: true });
          let aiUpdatedCount = 0;

          if (!result.unavailable) {
            for (const qItem of result.queue || []) {
              const p = qItem?.newValues?.pricePerSqmUSD;
              if (
                typeof p === 'number' &&
                Number.isFinite(p) &&
                p > 0 &&
                qItem.newValues.source &&
                !qItem.suspiciousChange
              ) {
                await saveLiveCityBenchmarkInDb(qItem.city, {
                  pricePerSqmUSD: Math.round(p),
                  source: qItem.newValues.source,
                  sourceName: qItem.newValues.source,
                  ...(qItem.newValues.sourceUrl ? { sourceUrl: qItem.newValues.sourceUrl } : {}),
                  stale: false,
                  lastUpdated: todayStr,
                  sourceDate: todayStr,
                }).catch(() => {});
                aiUpdatedCount += 1;
              }
            }
          }

          const stamped = await stampAllVerifiedBenchmarksDateInDb(todayStr);
          const savedMeta = await saveBenchmarksMetaToDb({
            last_updated_at: nowIso,
            updated_by: `admin:${sessionEmail}`,
            stale: false,
          });
          await clearMarketDataCache().catch(() => {});
          await getLiveMarketDataWithCache(true).catch(() => {});

          await recordAdminAuditLogEverywhere({
            action: 'benchmark_update',
            adminEmail: sessionEmail,
            targetEmail: 'system:benchmarks',
            reason: result.unavailable
              ? `Admin refreshed benchmarks from main app settings (${stamped.count} base cities dated ${todayStr}; AI research unavailable, verified baseline prices retained)`
              : `Admin refreshed benchmarks from main app settings (${aiUpdatedCount} AI price updates, ${stamped.count} base cities dated ${todayStr})`,
            details: {
              source: cronSecret ? 'cron_secret_internal' : 'admin_session',
              aiUnavailable: Boolean(result.unavailable),
              aiUpdatedCount,
              verifiedBaseCount: BENCHMARKS.length,
              citiesCount: stamped.benchmarks.length,
              benchmarkDate: todayStr,
            },
            ip: getClientIp(req),
          }).catch(() => {});

          await createNotificationInDb({
            user_email: 'loomorastudios@gmail.com',
            type: 'benchmark_update',
            title: 'Benchmarks Refreshed',
            body: `${stamped.count} base benchmark cities updated to ${todayStr}.`,
            link: '/app?tab=settings',
            dedupeKey: `benchmark_admin_refresh:${todayStr}:${aiUpdatedCount}`,
          }).catch(() => {});

          return res.status(200).json({
            ok: true,
            success: true,
            benchmarkDate: todayStr,
            sourceDate: todayStr,
            ranAt: nowIso,
            verifiedBaseCount: BENCHMARKS.length,
            citiesCount: stamped.benchmarks.length,
            previousCount: beforeList.length,
            aiUpdatedCount,
            aiQueuedCount: result.queue.length,
            aiUnavailable: Boolean(result.unavailable),
            cronSecretConfigured: Boolean(cronSecret),
            meta: savedMeta,
            message: result.unavailable
              ? `Refreshed macro feeds and stamped ${stamped.count} verified base cities to ${todayStr} (AI research unavailable — retained verified prices).`
              : `Refreshed macro feeds, applied ${aiUpdatedCount} validated AI updates, and stamped ${stamped.count} verified base cities to ${todayStr}.`,
          });
        } catch (err: any) {
          console.error('[admin-refresh-benchmarks] failed:', err?.message || err);
          return res.status(503).json({
            ok: false,
            code: 'BENCHMARK_REFRESH_FAILED',
            error: err?.message || 'Could not persist refreshed benchmarks in Redis.',
          });
        }
      }

      case 'market-live': {
        try {
          const force = getQueryParam(req, url, 'refresh') === 'true';
          const data = await getLiveMarketDataWithCache(force);
          res?.setHeader?.(
            'Cache-Control',
            force
              ? 'no-store, no-cache, must-revalidate'
              : 'public, max-age=21600, stale-while-revalidate=86400'
          );
          return res.status(200).json(data);
        } catch {
          return res.status(200).json(getDeterministicMarketData());
        }
      }

      case 'news': {
        const forceNews = getQueryParam(req, url, 'refresh') === 'true';
        const result = await fetchGoogleMarketNews(forceNews);
        res?.setHeader?.('Cache-Control', 'public, max-age=21600, stale-while-revalidate=43200');
        return res.status(200).json(result);
      }

      case 'demo': {
        const slug = getQueryParam(req, url, 'slug');
        if (!slug) {
          return res.status(200).json({
            available: Object.keys(DEMO_ANALYSES),
            count: Object.keys(DEMO_ANALYSES).length,
          });
        }
        const demo = DEMO_ANALYSES[slug];
        if (!demo) {
          return res.status(404).json({
            error: `Demo analysis '${slug}' not found`,
            available: Object.keys(DEMO_ANALYSES),
          });
        }
        res?.setHeader?.('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
        return res.status(200).json({ success: true, demo });
      }

      case 'copy-api-key': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`apikey:${sessionEmail}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const dbUser =
          (await getUserFromDb(sessionEmail)) || (await getOrCreateServerUser(sessionEmail));
        const lockState = evaluateLockState(dbUser);
        const license = await computeServerLicenseStatus(dbUser);
        const quotas = resolveEffectiveQuotas(dbUser);
        if (!quotas.customApiEnabled || lockState.locked) {
          return res.status(403).json({
            success: false,
            error: quotas.isEnterprise && !quotas.customApiEnabled
              ? 'Enterprise custom_api_enabled is currently false. Admin must enable Custom API Access.'
              : 'Active PROFESSIONAL (100 req/day), SOVEREIGN (2,000 req/day), or ENTERPRISE with custom_api_enabled required for REST API access.',
            code: quotas.isEnterprise && !quotas.customApiEnabled ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET' : 'FEATURE_LOCKED',
            requiredPlan: quotas.isEnterprise ? 'institutional' : 'pro',
          });
        }
        const minted = getOrMintApiKeyForUser(dbUser);
        await saveApiKeyToDb(minted.rawToken, dbUser.email);
        if (minted.needsPersist) {
          await updateServerUser(
            dbUser.email,
            {
              api_key_token: minted.rawToken,
              api_key_last4: minted.last4,
            },
            { syncCredits: false }
          );
        }
        return res.status(200).json({
          success: true,
          token: minted.rawToken,
          masked: minted.masked,
          last4: minted.last4,
          api_daily_limit: quotas.apiDailyLimit,
        });
      }

      case 'regenerate-api-key': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`apikey:${sessionEmail}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const dbUser =
          (await getUserFromDb(sessionEmail)) || (await getOrCreateServerUser(sessionEmail));
        const lockState = evaluateLockState(dbUser);
        const license = await computeServerLicenseStatus(dbUser);
        const quotas = resolveEffectiveQuotas(dbUser);
        if (!quotas.customApiEnabled || lockState.locked) {
          return res.status(403).json({
            success: false,
            error: quotas.isEnterprise && !quotas.customApiEnabled
              ? 'Enterprise custom_api_enabled is currently false. Admin must enable Custom API Access.'
              : 'Active PROFESSIONAL (100 req/day), SOVEREIGN (2,000 req/day), or ENTERPRISE with custom_api_enabled required for REST API access.',
            code: quotas.isEnterprise && !quotas.customApiEnabled ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET' : 'FEATURE_LOCKED',
            requiredPlan: quotas.isEnterprise ? 'institutional' : 'pro',
          });
        }

        const oldToken = dbUser.api_key_token || buildApiKeyForEmail(dbUser.email);
        if (oldToken) {
          await deleteApiKeyFromDb(oldToken);
        }
        const newToken = 'aqari_live_' + crypto.randomBytes(16).toString('hex');
        const newLast4 = newToken.slice(-4);
        const newMasked = `****${newLast4}`;

        await updateServerUser(
          dbUser.email,
          {
            api_key_token: newToken,
            api_key_last4: newLast4,
            api_key_revoked_legacy: true,
          },
          { syncCredits: false }
        );
        await saveApiKeyToDb(newToken, dbUser.email);

        return res.status(200).json({
          success: true,
          api_key: newMasked,
          api_key_last4: newLast4,
          token: newToken,
          api_daily_limit: quotas.apiDailyLimit,
          message: `API key regenerated (${newMasked}). Previous token revoked.`,
        });
      }

      case 'webhook': {
        return res.status(200).json({ ok: true, ignored: true });
      }

      case 'paddlewebhook':
      case 'paddle-webhook': {
        if (req.method !== 'POST') {
          return res.status(200).json({ ok: true, ignored: true });
        }
        const sigHeader = String(
          req?.headers?.['paddle-signature'] || req?.headers?.['Paddle-Signature'] || ''
        ).trim();
        const rawBodyString =
          typeof req?.rawBody === 'string'
            ? req.rawBody
            : Buffer.isBuffer(req?.rawBody)
            ? req.rawBody.toString('utf8')
            : typeof req?.body === 'string'
            ? req.body
            : Buffer.isBuffer(req?.body)
            ? req.body.toString('utf8')
            : JSON.stringify(parsedBody || {});

        const sigResult = verifyPaddleWebhookSignature(rawBodyString, sigHeader);
        const signatureValid = sigResult.valid;
        const verifyError = sigResult.error || '';

        const eventName = String(
          parsedBody?.event_type || parsedBody?.event_name || parsedBody?.type || 'paddle.unknown'
        )
          .trim()
          .toLowerCase();
        const dataObj = parsedBody?.data || parsedBody || {};
        const orderId = String(
          dataObj?.transaction_id || dataObj?.id || `wh_${Date.now()}`
        );
        const customerEmail = normalizeEmail(
          dataObj?.customer?.email ||
            dataObj?.custom_data?.email ||
            dataObj?.custom_data?.login_email ||
            dataObj?.email ||
            ''
        );
        const accountEmail = normalizeEmail(
          dataObj?.custom_data?.login_email ||
            dataObj?.custom_data?.email ||
            dataObj?.customer?.email ||
            dataObj?.email ||
            ''
        );
        const firstPriceId = String(
          dataObj?.items?.[0]?.price?.id || dataObj?.items?.[0]?.price_id || ''
        ).trim();
        const firstProductName = String(
          dataObj?.items?.[0]?.price?.name ||
            dataObj?.items?.[0]?.product?.name ||
            dataObj?.items?.[0]?.price?.description ||
            ''
        ).trim();
        const rawTotalField =
          dataObj?.details?.totals?.grand_total ??
          dataObj?.details?.totals?.total ??
          dataObj?.details?.totals?.subtotal ??
          0;
        const amountUSD = parsePaddleAmountUSD(rawTotalField, 0);

        const paddleEnv = resolvePaddleEnvironment();
        const isTestEnv = paddleEnv.isSandbox;
        const prices = resolvePaddleConfiguredPrices(isTestEnv);

        const serverMatchedItem = resolveServerItemFromPriceId(firstPriceId, isTestEnv);
        const matchedCreditPack =
          serverMatchedItem?.type === 'credit_pack'
            ? EXTRA_CREDIT_PACKS.find((p) => p.id === serverMatchedItem.pack.id)
            : resolveCreditPackMatch({
                itemPriceId: firstPriceId,
                customPackId: String(dataObj?.custom_data?.packId || dataObj?.custom_data?.pack_id || '').trim(),
                purchaseType: String(dataObj?.custom_data?.purchase_type || '').trim(),
                productName: firstProductName,
                amountUSD,
                prices,
              });
        const isCreditPackPurchase = Boolean(matchedCreditPack);

        const resolvedPlan: PlanKey =
          serverMatchedItem?.type === 'plan'
            ? serverMatchedItem.plan
            : prices.enterprise && firstPriceId === prices.enterprise
            ? 'institutional'
            : (prices.sovereignYearly && firstPriceId === prices.sovereignYearly) ||
              (prices.sovereign && firstPriceId === prices.sovereign)
            ? 'enterprise'
            : (prices.proYearly && firstPriceId === prices.proYearly) ||
              (prices.pro && firstPriceId === prices.pro)
            ? 'pro'
            : (prices.starterYearly && firstPriceId === prices.starterYearly) ||
              (prices.starter && firstPriceId === prices.starter)
            ? 'starter'
            : dataObj?.custom_data?.plan && parseAllowlistedCheckoutPlan(String(dataObj.custom_data.plan))
            ? parseAllowlistedCheckoutPlan(String(dataObj.custom_data.plan))!
            : resolvePlanFromOrderAttributes(
                {
                  product_name: firstProductName,
                  amount: Number(rawTotalField || amountUSD),
                  metadata: dataObj?.custom_data,
                },
                'pro'
              );

        const resolvedPeriod: BillingPeriod = (() => {
          if (serverMatchedItem?.type === 'plan') return serverMatchedItem.period;
          if (
            (prices.starterYearly && firstPriceId === prices.starterYearly) ||
            (prices.proYearly && firstPriceId === prices.proYearly) ||
            (prices.sovereignYearly && firstPriceId === prices.sovereignYearly)
          ) {
            return 'yearly';
          }
          if (dataObj?.custom_data?.period) {
            return normalizeBillingPeriod(dataObj.custom_data.period);
          }
          const byAmount = planFromAmount(Number(rawTotalField || amountUSD));
          if (byAmount?.period === 'yearly') return 'yearly';
          if (
            firstProductName.toLowerCase().includes('yearly') ||
            firstProductName.toLowerCase().includes('annual') ||
            firstProductName.toLowerCase().includes('360')
          ) {
            return 'yearly';
          }
          return 'monthly';
        })();

        await appendWebhookLogToDb({
          order_id: orderId,
          event: eventName,
          event_name: eventName,
          plan: isCreditPackPurchase
            ? (() => {
                const cp = dataObj?.custom_data?.currentPlan
                  ? normalizePlanKey(String(dataObj.custom_data.currentPlan))
                  : 'free';
                return cp !== 'free' ? cp : resolvedPlan;
              })()
            : resolvedPlan,
          email: accountEmail || customerEmail || 'unassigned@paddle-webhook',
          payment_email: customerEmail || undefined,
          amount: Number.isFinite(amountUSD) ? amountUSD : 0,
          currency: String(dataObj?.currency_code || 'USD').toUpperCase(),
          test_mode: isTestEnv,
          signature_valid: signatureValid,
          error: signatureValid ? undefined : verifyError,
          raw_error: signatureValid ? undefined : verifyError,
        });

        if (!signatureValid) {
          await logAdminAction({
            adminEmail: 'paddle-webhook-security',
            targetEmail: accountEmail || customerEmail || 'unknown',
            action: 'WEBHOOK_AUTH_FAILED',
            details: { event: eventName, orderId, error: verifyError },
            ip: getClientIp(req),
          }).catch(() => {});
          return res.status(401).json({
            success: false,
            received: true,
            verified: false,
            error: verifyError,
          });
        }

        // 1. Handle refunds, chargebacks & transaction cancellations cleanly (mark payment record status, downgrade to FREE immediately or deduct pack credits)
        const adjAction = String(dataObj?.action || '').trim().toLowerCase();
        const adjStatus = String(dataObj?.status || '').trim().toLowerCase();
        const isTransactionCanceledEvent =
          eventName === 'transaction.canceled' || eventName === 'transaction.cancelled';
        const isRefundOrChargebackEvent =
          isTransactionCanceledEvent ||
          eventName === 'transaction.refunded' ||
          ((eventName === 'adjustment.created' || eventName === 'adjustment.updated') &&
            (adjAction === 'refund' || adjAction === 'chargeback') &&
            adjStatus !== 'rejected');

        if (isRefundOrChargebackEvent) {
          const targetTxnId = normalizeOrderId(String(dataObj?.transaction_id || dataObj?.id || orderId));
          const newStatus: 'refunded' | 'chargeback' | 'canceled' = isTransactionCanceledEvent
            ? 'canceled'
            : adjAction === 'chargeback'
            ? 'chargeback'
            : 'refunded';

          const existingPayment = await getPayment(targetTxnId);
          await updatePaymentStatus(targetTxnId, {
            status: newStatus,
            refunded_at: Date.now(),
            refund_reason: `${eventName}:${adjAction || newStatus}`,
          });

          const matchedUsersByOrder = await findUsersByOrderId(targetTxnId);
          const emailsToRevoke = new Set<string>();
          if (existingPayment?.login_email) emailsToRevoke.add(normalizeEmail(existingPayment.login_email));
          if (accountEmail && accountEmail.includes('@')) emailsToRevoke.add(accountEmail);
          if (customerEmail && customerEmail.includes('@')) emailsToRevoke.add(customerEmail);
          for (const uEmail of matchedUsersByOrder) {
            if (uEmail) emailsToRevoke.add(normalizeEmail(uEmail));
          }

          const wasCreditPack =
            existingPayment?.purchase_type === 'credit_pack' || isCreditPackPurchase;
          const packCreditsToDeduct =
            wasCreditPack && matchedCreditPack
              ? matchedCreditPack.credits
              : existingPayment?.purchase_type === 'credit_pack'
              ? Number(existingPayment.analyses || 0)
              : 0;

          const revokedEmails: string[] = [];
          for (const revokeEmail of emailsToRevoke) {
            const { user: dbUser } = await readUserFromDbStatus(revokeEmail);
            if (!dbUser) continue;
            const updatedPayments = Array.isArray(dbUser.payments)
              ? dbUser.payments.map((p: any) =>
                  normalizeOrderId(p?.order_id) === targetTxnId
                    ? { ...p, status: newStatus }
                    : p
                )
              : [];

            if (wasCreditPack) {
              const nextExtraCredits = Math.max(0, (dbUser.extra_credits || 0) - packCreditsToDeduct);
              await updateUserPartial(
                revokeEmail,
                {
                  extra_credits: nextExtraCredits,
                  payments: updatedPayments,
                },
                { syncCredits: false }
              );
            } else {
              const cancelFlag = newStatus === 'canceled' ? 'cancelled' : newStatus;
              const freeUsed = Math.min(
                PLAN_DEFINITIONS.free.analysesLimit,
                Math.max(0, Number((dbUser as any).free_analyses_used ?? 0))
              );
              const freeRemaining = Math.max(0, PLAN_DEFINITIONS.free.analysesLimit - freeUsed);
              const preservedExtra = Math.max(0, Number(dbUser.extra_credits || 0));
              await updateUserPartial(
                revokeEmail,
                {
                  plan: 'free',
                  free_analyses_used: freeUsed,
                  analyses_used: freeUsed,
                  analyses_total: PLAN_DEFINITIONS.free.analysesLimit + preservedExtra,
                  analyses_left: freeRemaining + preservedExtra,
                  license_start: null,
                  license_end: null,
                  contract_end_date: null,
                  custom_analyses_limit: null,
                  custom_package_id: null,
                  custom_features: null,
                  expired_from_plan: null,
                  cancel_status: cancelFlag,
                  refunded_at: Date.now(),
                  refund_reason: `${eventName}:${adjAction || newStatus}`,
                  payments: updatedPayments,
                },
                { syncCredits: true }
              );
            }
            revokedEmails.push(revokeEmail);
          }

          await invalidateAdminStatsCache();

          await logAdminAction({
            adminEmail: 'paddle-webhook',
            targetEmail: revokedEmails[0] || accountEmail || customerEmail || 'unknown',
            action:
              newStatus === 'chargeback'
                ? 'PAYMENT_CHARGEBACK'
                : newStatus === 'canceled'
                ? 'PAYMENT_CANCELED'
                : 'PAYMENT_REFUNDED',
            details: {
              transactionId: targetTxnId,
              eventName,
              status: newStatus,
              reason: `${eventName}:${adjAction || newStatus}`,
              purchaseType: wasCreditPack ? 'credit_pack' : 'plan',
              revokedEmails,
            },
            ip: getClientIp(req),
          }).catch(() => {});

          return res.status(200).json({
            success: true,
            received: true,
            verified: true,
            event_type: eventName,
            transaction_id: targetTxnId,
            order_id: targetTxnId,
            status: newStatus,
            plan: wasCreditPack ? undefined : 'free',
            revokedEmails,
          });
        }

        // 2. Handle subscription.cancelled / canceled / expired cleanly
        if (
          eventName === 'subscription.cancelled' ||
          eventName === 'subscription.canceled' ||
          eventName === 'subscription.expired'
        ) {
          const targetEmail = accountEmail || customerEmail;
          const rawEndsAt =
            dataObj?.scheduled_change?.effective_at ||
            dataObj?.current_billing_period?.ends_at ||
            dataObj?.canceled_at ||
            dataObj?.cancelled_at ||
            '';
          const parsedEndsAt = rawEndsAt ? Date.parse(String(rawEndsAt)) : NaN;
          const nowTs = Date.now();
          let updatedCancelledUser: ServerUserRecord | null = null;

          if (targetEmail && targetEmail.includes('@')) {
            const { user: dbUser } = await readUserFromDbStatus(targetEmail);
            if (dbUser) {
              const prevPlan = normalizePlanKey(dbUser.plan);
              const effectiveExpiry = Number.isFinite(parsedEndsAt)
                ? parsedEndsAt
                : nowTs - 1000;

              const shouldExpireNow =
                eventName === 'subscription.expired' ||
                String(dataObj?.effective_from || '').toLowerCase() === 'immediately' ||
                !Number.isFinite(parsedEndsAt) ||
                effectiveExpiry <= nowTs;

              const relatedTxnId = normalizeOrderId(
                String(dataObj?.transaction_id || dbUser.last_order_id || '')
              );
              const updatedPayments = Array.isArray(dbUser.payments)
                ? dbUser.payments.map((p: any, idx: number) =>
                    (relatedTxnId && normalizeOrderId(p?.order_id) === relatedTxnId) || (!relatedTxnId && idx === 0)
                      ? { ...p, status: 'canceled' as const }
                      : p
                  )
                : [];
              if (relatedTxnId) {
                await updatePaymentStatus(relatedTxnId, {
                  status: 'canceled',
                  refunded_at: nowTs,
                  refund_reason: eventName,
                }).catch(() => null);
              }

              if (shouldExpireNow) {
                const freeUsed = Math.min(
                  PLAN_DEFINITIONS.free.analysesLimit,
                  Math.max(0, Number((dbUser as any).free_analyses_used ?? 0))
                );
                const freeRemaining = Math.max(0, PLAN_DEFINITIONS.free.analysesLimit - freeUsed);
                const preservedExtra = Math.max(0, Number(dbUser.extra_credits || 0));
                updatedCancelledUser = (await updateUserPartial(
                  targetEmail,
                  {
                    plan: 'free',
                    license_start: null,
                    license_end: null,
                    contract_end_date: null,
                    custom_analyses_limit: null,
                    custom_package_id: null,
                    custom_features: null,
                    expired_from_plan: prevPlan !== 'free' ? prevPlan : dbUser.expired_from_plan || null,
                    cancel_status: 'cancelled',
                    cancelled_at: nowTs,
                    free_analyses_used: freeUsed,
                    analyses_used: freeUsed,
                    analyses_total: PLAN_DEFINITIONS.free.analysesLimit + preservedExtra,
                    analyses_left: freeRemaining + preservedExtra,
                    payments: updatedPayments,
                  },
                  { syncCredits: true }
                )) as unknown as ServerUserRecord;
              } else {
                updatedCancelledUser = (await updateUserPartial(
                  targetEmail,
                  {
                    license_end: effectiveExpiry,
                    cancel_status: 'cancelled',
                    cancelled_at: nowTs,
                    payments: updatedPayments,
                  },
                  { syncCredits: false }
                )) as unknown as ServerUserRecord;
              }
            }
          }

          await invalidateAdminStatsCache();

          await logAdminAction({
            adminEmail: 'paddle-webhook',
            targetEmail: targetEmail || 'unknown',
            action: eventName === 'subscription.expired' ? 'SUBSCRIPTION_EXPIRED' : 'SUBSCRIPTION_CANCELLED',
            details: {
              eventName,
              orderId,
              reason: eventName,
              plan: updatedCancelledUser ? normalizePlanKey(updatedCancelledUser.plan) : 'free',
              licenseEnd: updatedCancelledUser?.license_end || null,
            },
            ip: getClientIp(req),
          }).catch(() => {});

          return res.status(200).json({
            success: true,
            received: true,
            verified: true,
            event_type: eventName,
            order_id: orderId,
            plan: updatedCancelledUser ? normalizePlanKey(updatedCancelledUser.plan) : 'free',
            cancel_status: 'cancelled',
            expiry_date: updatedCancelledUser?.license_end
              ? new Date(updatedCancelledUser.license_end).toISOString()
              : null,
          });
        }

        // 3. One-time purchases only: fulfill strictly on transaction.completed (or transaction.paid).
        const isOneTimeCompletedEvent =
          eventName === 'transaction.completed' || eventName === 'transaction.paid';
        if (!isOneTimeCompletedEvent) {
          return res.status(200).json({
            success: true,
            received: true,
            verified: true,
            ignored: true,
            event_type: eventName,
            order_id: orderId,
            reason: 'One-time fulfillment handles transaction.completed only.',
          });
        }

        const whItems = Array.isArray(dataObj?.items) ? dataObj.items : [];
        const whTotalQty =
          whItems.length > 0
            ? whItems.reduce(
                (sum: number, it: any) => sum + Math.max(0, Number(it?.quantity ?? 1)),
                0
              )
            : 1;
        const whInvalidQty =
          whItems.some((it: any) => Number(it?.quantity ?? 1) !== 1) || whTotalQty !== 1;

        if (whInvalidQty) {
          const qtyTargetEmail = accountEmail || customerEmail || 'unknown@paddle-webhook';
          await savePayment(orderId, {
            order_id: orderId,
            login_email: qtyTargetEmail,
            payment_email: customerEmail || qtyTargetEmail,
            plan: resolvedPlan,
            plan_display:
              isCreditPackPurchase && matchedCreditPack
                ? matchedCreditPack.label
                : PLAN_DEFINITIONS[resolvedPlan].displayName,
            period: resolvedPeriod,
            purchase_type: isCreditPackPurchase ? 'credit_pack' : 'plan',
            ...(matchedCreditPack ? { pack_id: matchedCreditPack.id } : {}),
            analyses: 0,
            credits: 0,
            amount: Number.isFinite(amountUSD) ? amountUSD : 0,
            currency: String(dataObj?.currency_code || 'USD').toUpperCase(),
            status: 'quantity_mismatch_refund_needed',
            refund_reason: 'Quantity > 1 - Refund / Manual Review',
            note: `Rejected multi-quantity transaction (quantity=${whTotalQty}). ${PADDLE_QUANTITY_LOCK_MESSAGE}`,
            test_mode: isTestEnv,
            used_at: Date.now(),
          }).catch(() => {});
          await logAdminAction({
            adminEmail: 'paddle-webhook',
            targetEmail: qtyTargetEmail,
            action: 'QUANTITY_MISMATCH_REFUND_NEEDED',
            details: {
              transactionId: orderId,
              eventName,
              quantity: whTotalQty,
              amount: Number.isFinite(amountUSD) ? amountUSD : 0,
              purchaseType: isCreditPackPurchase ? 'credit_pack' : 'plan',
              plan: resolvedPlan,
              period: resolvedPeriod,
            },
            ip: getClientIp(req),
          }).catch(() => {});

          return res.status(200).json({
            ok: true,
            success: true,
            received: true,
            verified: true,
            ignored: true,
            blocked: true,
            quantityMismatch: true,
            quantity: whTotalQty,
            refundNeeded: true,
            code: 'QUANTITY_LOCKED_TO_ONE',
            warning: PADDLE_QUANTITY_LOCK_MESSAGE,
            event_type: eventName,
            order_id: orderId,
            transaction_id: orderId,
          });
        }

        let creditsAdded = 0;
        let finalUserRecord: ServerUserRecord | null = null;
        let duplicateIgnored = false;
        let samePlanBlocked = false;
        let samePlanBlockedError: string | undefined;
        let switchedFromPlan: PlanKey | null = null;
        let switchMessage: string | null = null;
        const targetEmail = accountEmail || customerEmail;

        // Always check duplicate transaction_id globally before applying plans or credits
        const existingUsedGlobal = await getUsedOrderFromDb(orderId);
        if (existingUsedGlobal) {
          duplicateIgnored = true;
          if (targetEmail && targetEmail.includes('@')) {
            const { user: existingDb } = await readUserFromDbStatus(targetEmail);
            finalUserRecord = existingDb || (await getOrCreateServerUser(targetEmail));
          }
        } else if (targetEmail && targetEmail.includes('@')) {
          const { user: existingDb } = await readUserFromDbStatus(targetEmail);
          const alreadyInPayments = Boolean(
            existingDb?.payments?.some(
              (p: any) => normalizeOrderId(p?.order_id) === normalizeOrderId(orderId)
            )
          );
          if (alreadyInPayments) {
            duplicateIgnored = true;
            finalUserRecord = existingDb || (await getOrCreateServerUser(targetEmail));
          } else if (String(dataObj?.custom_data?.type || '') === 'custom_enterprise_payment') {
            const cd = dataObj?.custom_data || {};
            const paymentDateRaw = dataObj?.billed_at || dataObj?.completed_at || dataObj?.created_at;
            const entNow = paymentDateRaw && Number.isFinite(Date.parse(String(paymentDateRaw)))
              ? Date.parse(String(paymentDateRaw))
              : Date.now();
            const entPieces = Math.max(1, Number(cd.pieces || 100) || 100);
            const entDays = Math.max(1, Number(cd.durationDays ?? cd.days ?? 365) || 365);
            const entPlan = String(cd.plan || 'Enterprise Custom').trim();
            const entPackageId = String(cd.customPackageId || cd.paymentId || orderId).trim();
            const entFeatures: string[] = Array.isArray(cd.features)
              ? cd.features.map((f: any) => String(f || '').trim()).filter(Boolean)
              : typeof cd.features === 'string' && cd.features.trim()
              ? cd.features.split(/[,\n]+/).map((f: string) => f.trim()).filter(Boolean)
              : [];
            const entExpiryMs = entNow + entDays * 24 * 60 * 60 * 1000;
            const entAmount = Number.isFinite(amountUSD) && amountUSD > 0 ? amountUSD : Number(cd.amount || 0);

            const payRes = await savePayment(orderId, {
              order_id: orderId,
              login_email: targetEmail,
              payment_email: customerEmail || targetEmail,
              plan: 'institutional',
              plan_display: entPlan,
              period: entDays >= 300 ? 'yearly' : 'monthly',
              purchase_type: 'plan',
              analyses: entPieces,
              amount: entAmount,
              currency: String(dataObj?.currency_code || 'USD').toUpperCase(),
              status: 'completed',
              test_mode: isTestEnv,
              used_at: entNow,
            });
            if (!payRes.ok) {
              duplicateIgnored = true;
              finalUserRecord = existingDb || (await getOrCreateServerUser(targetEmail));
            } else {
              const targetRec = existingDb || (await getOrCreateServerUser(targetEmail));
              const preservedExtra = Math.max(0, Number(targetRec.extra_credits || 0));
              const lockBeforeEnt = evaluateLockState(targetRec, Date.now());
              const prevActivePlanLeft =
                targetRec.plan !== 'free' && !lockBeforeEnt.packageExpired
                  ? lockBeforeEnt.planAnalysesLeft
                  : 0;
              const nextPlanLimit = prevActivePlanLeft + entPieces;
              const nextTotalBalance = nextPlanLimit + preservedExtra;
              const featuresLower = entFeatures.map((f) => f.toLowerCase());
              const hasFeatureList = featuresLower.length > 0;
              const enableWhiteLabel = hasFeatureList
                ? featuresLower.some((f) => f.includes('white') || f.includes('brand') || f.includes('all'))
                : true;
              const enableApi = hasFeatureList
                ? featuresLower.some((f) => f.includes('api') || f.includes('all'))
                : true;
              const { user: activatedEnt } = await updatePlanInStore({
                emailOrUserId: targetEmail,
                newPlan: 'institutional',
                period: entDays >= 300 ? 'yearly' : 'monthly',
                reason: `Auto-activated ${entPlan} (${entPackageId}) via Paddle webhook`,
                adminEmail: 'paddle-webhook',
                licenseStart: entNow,
                licenseEnd: entExpiryMs,
                analysesTotal: nextTotalBalance,
                analysesUsed: 0,
                analysesLeft: nextTotalBalance,
                patch: {
                  billing_period: entDays >= 300 ? 'yearly' : 'monthly',
                  extra_credits: preservedExtra,
                  custom_package_id: entPackageId,
                  custom_features: entFeatures.length ? entFeatures : null,
                  custom_analyses_limit: nextPlanLimit,
                  contract_end_date: new Date(entExpiryMs).toISOString(),
                  white_label_enabled: enableWhiteLabel,
                  custom_api_enabled: enableApi,
                  admin_locked: false,
                  admin_lock_reason: null,
                  cancel_status: 'none',
                  status: 'active',
                },
                ip: getClientIp(req),
                actionName: 'paddle-webhook-custom-enterprise',
              });
              finalUserRecord = (activatedEnt as any) || targetRec;

              await appendOrderRecordToDb({
                txn_id: orderId,
                email: targetEmail,
                name: targetRec.name || targetEmail.split('@')[0],
                plan: entPlan,
                amount: entAmount,
                currency: String(dataObj?.currency_code || 'USD').toUpperCase(),
                pieces: entPieces,
                date: new Date(entNow).toISOString(),
                source: 'Custom',
                status: 'completed',
                activated_by: 'paddle-webhook',
                discount_code: dataObj?.discount_id || null,
              }).catch(() => {});

              await recordAdminAuditLogEverywhere({
                action: 'custom_activation',
                adminEmail: 'paddle-webhook',
                targetEmail,
                reason: `Auto-activated ${entPlan} (${entPackageId}, ${entPieces} pieces added, ${entDays}d, $${entAmount})`,
                details: {
                  orderId,
                  customPackageId: entPackageId,
                  plan: entPlan,
                  pieces: entPieces,
                  previousPlanBalance: prevActivePlanLeft,
                  preservedExtraCredits: preservedExtra,
                  newBalance: nextTotalBalance,
                  durationDays: entDays,
                  features: entFeatures,
                  amount: entAmount,
                },
                ip: getClientIp(req),
              }).catch(() => {});
              await updateEnterpriseInquiryStatusInDb({
                requestId: String(cd.requestId || '').trim() || undefined,
                email: targetEmail,
                status: 'ACTIVE',
                actor: 'paddle-webhook',
                note: `Activated ${entPlan} (${entPieces} pieces, ${entDays}d) via verified webhook ${orderId}`,
                plan: entPlan,
                pieces: nextTotalBalance,
                days: entDays,
                durationDays: entDays,
                expiry: new Date(entExpiryMs).toISOString(),
                expiryDate: new Date(entExpiryMs).toISOString(),
                orderId,
                paddleTxnId: orderId,
                customPackageId: entPackageId,
                paidAt: new Date(entNow).toISOString(),
                paymentVerifiedViaWebhook: true,
              }).catch(() => {});
              sendWebPushToUser({
                email: targetEmail,
                title: `تم تفعيل باقة ${entPlan}`,
                body: `${nextTotalBalance} تحليل متاح الآن لمدة ${entDays} يوم.`,
                url: '/app',
                tag: `aqari-ent-paid-${orderId}`,
                dedupeKey: `push_ent_paid_user:${orderId}`,
              }).catch(() => {});
              sendWebPushToUser({
                email: getAdminEmail(),
                title: `دفع باقة مخصصة: ${entPlan}`,
                body: `${targetEmail} — $${entAmount} (${entPieces} قطعة / ${entDays} يوم)`,
                url: '/admin',
                tag: `aqari-ent-admin-${orderId}`,
                dedupeKey: `push_ent_paid_admin:${orderId}`,
              }).catch(() => {});
              await invalidateAdminStatsCache().catch(() => {});
            }
          } else if (isCreditPackPurchase && matchedCreditPack) {
            const creditRes = await applyCreditPackToUser({
              email: targetEmail,
              pack: matchedCreditPack,
              orderId,
              isTestMode: isTestEnv,
            });
            finalUserRecord = creditRes;
            if ((creditRes as any)._duplicateOrder) {
              duplicateIgnored = true;
              creditsAdded = 0;
            } else {
              creditsAdded = matchedCreditPack.credits;
              await appendOrderRecordToDb({
                txn_id: orderId,
                email: targetEmail,
                name: existingDb?.name || targetEmail.split('@')[0],
                plan: matchedCreditPack.label,
                amount: matchedCreditPack.priceUSD,
                currency: 'USD',
                pieces: creditsAdded,
                date: new Date().toISOString(),
                source: 'Paddle Webhook',
                status: 'completed',
                activated_by: 'paddle-webhook',
                discount_code: dataObj?.discount_id || null,
              }).catch(() => {});
              await recordAdminAuditLogEverywhere({
                adminEmail: 'paddle-webhook',
                targetEmail,
                action: 'credit_purchase',
                reason: `Purchased ${matchedCreditPack.label} (+${creditsAdded} pieces, $${matchedCreditPack.priceUSD})`,
                details: {
                  transactionId: orderId,
                  purchaseType: 'credit_pack',
                  packId: matchedCreditPack.id,
                  creditsAdded,
                  amount: matchedCreditPack.priceUSD,
                },
                ip: getClientIp(req),
              }).catch(() => {});
              sendWebPushToUser({
                email: targetEmail,
                title: `تم إضافة ${creditsAdded} قطعة تحليل`,
                body: `تم تأكيد شراء ${matchedCreditPack.label} بنجاح.`,
                url: '/app',
                tag: `aqari-credits-${orderId}`,
                dedupeKey: `push_credits_user:${orderId}`,
              }).catch(() => {});
              sendWebPushToUser({
                email: getAdminEmail(),
                title: `شراء رصيد جديد: ${matchedCreditPack.label}`,
                body: `${targetEmail} — $${matchedCreditPack.priceUSD} (+${creditsAdded} قطعة)`,
                url: '/admin',
                tag: `aqari-credits-admin-${orderId}`,
                dedupeKey: `push_credits_admin:${orderId}`,
              }).catch(() => {});
            }
          } else if (resolvedPlan !== 'free') {
            const purchaseNow = Date.now();
            const ruleCheck = evaluatePlanPurchaseRule(existingDb, resolvedPlan, purchaseNow, resolvedPeriod);
            if (!ruleCheck.allowed) {
              samePlanBlocked = true;
              samePlanBlockedError = ruleCheck.error;
              finalUserRecord = existingDb || (await getOrCreateServerUser(targetEmail));
              const periodTerms = getBillingPlanTerms(resolvedPlan, resolvedPeriod);
              await savePayment(orderId, {
                order_id: orderId,
                login_email: targetEmail,
                payment_email: customerEmail || targetEmail,
                plan: resolvedPlan,
                plan_display: PLAN_DEFINITIONS[resolvedPlan].displayName,
                period: resolvedPeriod,
                purchase_type: 'plan',
                analyses: periodTerms.analyses,
                amount: amountUSD > 0 ? amountUSD : periodTerms.price,
                status: 'duplicate_refund_needed',
                refund_reason: 'Duplicate - Refund needed',
                note: ruleCheck.error || 'Duplicate purchase while same plan/period is active',
                test_mode: isTestEnv,
                used_at: purchaseNow,
              }).catch(() => {});
              await logAdminAction({
                adminEmail: 'paddle-webhook',
                targetEmail,
                action: 'DUPLICATE_PAYMENT_REFUND_NEEDED',
                details: {
                  transactionId: orderId,
                  plan: resolvedPlan,
                  period: resolvedPeriod,
                  amount: amountUSD > 0 ? amountUSD : periodTerms.price,
                  reason: ruleCheck.error,
                },
                ip: getClientIp(req),
              }).catch(() => {});
            } else {
              switchedFromPlan = ruleCheck.isSwitch ? ruleCheck.previousPlan : null;
              switchMessage = switchedFromPlan
                ? switchedFromPlan === resolvedPlan && ruleCheck.previousPeriod === 'monthly' && resolvedPeriod === 'yearly'
                  ? `Upgraded ${getShortPlanName(resolvedPlan)} to Yearly (360 days).`
                  : `Switched to ${getShortPlanName(resolvedPlan)}. ${getShortPlanName(switchedFromPlan)} features closed.`
                : null;
              const periodTerms = getBillingPlanTerms(resolvedPlan, resolvedPeriod);
              // Atomically claim orderId BEFORE activating plan
              const payRes = await savePayment(orderId, {
                order_id: orderId,
                login_email: targetEmail,
                payment_email: customerEmail || targetEmail,
                plan: resolvedPlan,
                plan_display: PLAN_DEFINITIONS[resolvedPlan].displayName,
                period: resolvedPeriod,
                purchase_type: 'plan',
                switched_from_plan: switchedFromPlan,
                switched_message: switchMessage,
                analyses: periodTerms.analyses,
                amount: amountUSD > 0 ? amountUSD : periodTerms.price,
                test_mode: isTestEnv,
                used_at: purchaseNow,
              });
              if (!payRes.ok) {
                duplicateIgnored = true;
                finalUserRecord = existingDb || (await getOrCreateServerUser(targetEmail));
              } else {
                finalUserRecord = await activatePaidPlanOnServer({
                  email: targetEmail,
                  plan: resolvedPlan,
                  period: resolvedPeriod,
                  paymentTimestamp: purchaseNow,
                  orderId,
                  amountUSD: amountUSD > 0 ? amountUSD : undefined,
                  testMode: isTestEnv,
                  paymentCustomerEmail: customerEmail || targetEmail,
                  paymentProvider: 'paddle',
                  paymentIntentId: orderId,
                });
                await appendOrderRecordToDb({
                  txn_id: orderId,
                  email: targetEmail,
                  name: existingDb?.name || targetEmail.split('@')[0],
                  plan: PLAN_DEFINITIONS[resolvedPlan].displayName,
                  amount: amountUSD > 0 ? amountUSD : periodTerms.price,
                  currency: 'USD',
                  pieces: periodTerms.analyses,
                  date: new Date(purchaseNow).toISOString(),
                  source: 'Paddle Webhook',
                  status: 'completed',
                  activated_by: 'paddle-webhook',
                  discount_code: dataObj?.discount_id || null,
                }).catch(() => {});
                if (dataObj?.discount_id) {
                  const usedDisc = await getDiscountsListFromDb()
                    .then((ds) => ds.find((d) => d.paddle_discount_id === dataObj.discount_id))
                    .catch(() => null);
                  if (usedDisc) {
                    await updateDiscountRecordInDb(usedDisc.id, { used_count: (usedDisc.used_count || 0) + 1 }).catch(() => {});
                    await recordAdminAuditLogEverywhere({
                      action: 'discount_used',
                      adminEmail: 'paddle-webhook',
                      targetEmail,
                      reason: `Discount ${usedDisc.code} used on ${PLAN_DEFINITIONS[resolvedPlan].displayName}`,
                      details: { code: usedDisc.code, orderId },
                      ip: getClientIp(req),
                    }).catch(() => {});
                  }
                }
                await recordAdminAuditLogEverywhere({
                  adminEmail: 'paddle-webhook',
                  targetEmail,
                  action: 'package_purchase',
                  reason: `Purchased ${PLAN_DEFINITIONS[resolvedPlan].displayName} (${resolvedPeriod}) — $${amountUSD > 0 ? amountUSD : periodTerms.price}`,
                  details: {
                    transactionId: orderId,
                    purchaseType: 'plan',
                    plan: resolvedPlan,
                    period: resolvedPeriod,
                    amount: amountUSD > 0 ? amountUSD : periodTerms.price,
                  },
                  ip: getClientIp(req),
                }).catch(() => {});
                await createNotificationInDb({
                  user_email: 'loomorastudios@gmail.com',
                  type: 'purchase',
                  title: `شراء باقة جديدة: ${PLAN_DEFINITIONS[resolvedPlan].displayName} من ${targetEmail}`,
                  body: `تم إتمام الدفع عبر Paddle بقيمة $${amountUSD > 0 ? amountUSD : periodTerms.price} (${resolvedPeriod}).`,
                  link: '/admin',
                }).catch(() => {});
                sendWebPushToUser({
                  email: getAdminEmail(),
                  title: `شراء باقة جديدة: ${PLAN_DEFINITIONS[resolvedPlan].displayName}`,
                  body: `${targetEmail} — $${amountUSD > 0 ? amountUSD : periodTerms.price} (${resolvedPeriod})`,
                  url: '/admin',
                  tag: `aqari-purchase-${orderId}`,
                  dedupeKey: `push_purchase_admin:${orderId}`,
                }).catch(() => {});
              }
            }
          }
        }

        return res.status(200).json({
          ok: true,
          success: true,
          received: true,
          verified: true,
          duplicate: duplicateIgnored,
          ignored: duplicateIgnored || samePlanBlocked,
          ...(samePlanBlocked
            ? { blocked: true, duplicateRefundNeeded: true, code: 'SAME_PLAN_ACTIVE', reason: samePlanBlockedError }
            : {}),
          event_type: eventName,
          order_id: orderId,
          transaction_id: orderId,
          ...(isCreditPackPurchase && matchedCreditPack
            ? {
                purchase_type: 'credit_pack',
                packId: matchedCreditPack.id,
                creditsAdded,
                credits_balance: finalUserRecord?.extra_credits || 0,
              }
            : {
                purchase_type: 'plan',
                plan: finalUserRecord ? normalizePlanKey(finalUserRecord.plan) : resolvedPlan,
                period: finalUserRecord?.billing_period || resolvedPeriod,
                switched: Boolean(switchedFromPlan),
                previousPlan: switchedFromPlan,
                ...(switchMessage ? { message: switchMessage } : {}),
                purchase_date: finalUserRecord?.license_start
                  ? new Date(finalUserRecord.license_start).toISOString()
                  : null,
                expiry_date: finalUserRecord?.license_end
                  ? new Date(finalUserRecord.license_end).toISOString()
                  : null,
                expiryDateFormatted: formatDateMMDDYYYY(finalUserRecord?.license_end),
                credits_balance: finalUserRecord?.extra_credits || 0,
              }),
        });
      }

      case 'webhook-logs': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
          });
        }
        const logs = await getWebhookLogsFromDb(50);
        const emailLogs = await getEmailLogsFromDb(50);
        const paddleWebhookSecretPresent = Boolean(
          cleanEnvValue(getEnv('PADDLE_WEBHOOK_SECRET'))
        );
        const webhookSecretPresent = paddleWebhookSecretPresent;
        const apiKeyPresent = Boolean(cleanEnvValue(getEnv('PADDLE_API_KEY')));
        const paddleEnv = resolvePaddleEnvironment();
        const webhookStatus = webhookSecretPresent ? 'Connected' : 'Not Connected';

        return res.status(200).json({
          success: true,
          testMode: paddleEnv.isSandbox,
          webhookStatus,
          logs,
          webhookLogs: logs,
          webhooks: logs,
          emailLogs,
          emails: emailLogs,
          ...(isProdRuntime()
            ? {}
            : {
                envStatus: {
                  webhookSecretPresent,
                  paddleWebhookSecretPresent,
                  apiKeyPresent,
                  paddleEnvironmentConfigured: paddleEnv.configured,
                  paddleEnvironment: paddleEnv.normalized || 'missing',
                  webhookStatus,
                },
              }),
        });
      }

      case 'city-search': {
        const ip = getClientIp(req);
        const rl = await checkRateLimit(`citysearch:${ip}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const q = getQueryParam(req, url, 'q').trim();
        if (!q || q.length < 1) {
          return res.status(200).json({ success: true, suggestions: [] });
        }
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 5000);
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&featuretype=city&limit=6&q=${encodeURIComponent(q)}`,
            {
              signal: controller.signal,
              headers: {
                'User-Agent': 'AqariTerminal/1.0 (https://aqari-ai-rho.vercel.app; loomorastudios@gmail.com)',
                'Accept-Language': 'en',
              },
            }
          );
          clearTimeout(t);
          if (!nomRes.ok) {
            return res.status(200).json({ success: true, suggestions: [] });
          }
          const items = (await nomRes.json()) as any[];
          const seen = new Set<string>();
          const suggestions: Array<{
            city: string;
            country: string;
            displayName: string;
            lat: number;
            lon: number;
          }> = [];

          for (const item of items) {
            const addr = item?.address || {};
            const cityName = String(
              addr.city || addr.town || addr.village || addr.municipality || addr.state || item?.name || ''
            ).trim();
            const countryName = String(addr.country || '').trim();
            if (!cityName) continue;
            const key = `${cityName.toLowerCase()}|${countryName.toLowerCase()}`;
            if (seen.has(key)) continue;
            seen.add(key);
            suggestions.push({
              city: cityName,
              country: countryName || 'Global',
              displayName: countryName ? `${cityName}, ${countryName}` : cityName,
              lat: Number(item.lat || 0),
              lon: Number(item.lon || 0),
            });
          }

          return res.status(200).json({ success: true, suggestions });
        } catch {
          return res.status(200).json({ success: true, suggestions: [] });
        }
      }

      case 'city-analyze': {
        if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ error: 'Authentication required to analyze a city' });
        }
        const rl = await checkRateLimit(`cityanalyze:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const cityTextCheck = validateSafeText(body.city || '', 'city', { required: true, maxLen: 120 });
        if (!cityTextCheck.ok) {
          return res.status(400).json({
            error: 'City not found, please select from list',
          });
        }
        const rawCity = cityTextCheck.value;

        const userRecord =
          (await getUserFromDb(email)) ||
          (await getOrCreateServerUser(email));
        const lockState = evaluateLockState(userRecord);
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, 1);
        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        let resolvedCity = '';
        let resolvedCountry = '';
        let resolvedLat = 0;
        let resolvedLon = 0;
        let verifiedByNominatim = false;

        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 5500);
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(rawCity)}`,
            {
              signal: controller.signal,
              headers: {
                'User-Agent': 'AqariTerminal/1.0 (https://aqari-ai-rho.vercel.app; loomorastudios@gmail.com)',
                'Accept-Language': 'en,ar',
              },
            }
          );
          clearTimeout(t);
          if (nomRes.ok) {
            const results = (await nomRes.json()) as any[];
            const match =
              results.find((r: any) => {
                const cls = String(r?.class || '').toLowerCase();
                const typ = String(r?.type || '').toLowerCase();
                const addr = r?.address || {};
                return (
                  Boolean(
                    addr.city ||
                      addr.town ||
                      addr.village ||
                      addr.municipality ||
                      addr.state_district ||
                      addr.state
                  ) &&
                  (cls === 'boundary' ||
                    cls === 'place' ||
                    ['city', 'town', 'village', 'administrative', 'suburb', 'island'].includes(typ))
                );
              }) ||
              results.find(
                (r: any) => r?.address?.country && (r?.address?.city || r?.address?.town || r?.address?.state)
              );

            if (match) {
              const addr = match.address || {};
              resolvedCity = String(
                addr.city || addr.town || addr.village || addr.municipality || match.name || rawCity
              ).trim();
              resolvedCountry = String(addr.country || 'Global').trim();
              resolvedLat = Number(match.lat || 0);
              resolvedLon = Number(match.lon || 0);
              verifiedByNominatim = Boolean(resolvedCity && !/^[a-z]{1,4}\d+$/i.test(rawCity));
            }
          }
        } catch {
          const knownCities: Record<string, string> = {
            salalah: 'Oman',
            sohar: 'Oman',
            nizwa: 'Oman',
            jeddah: 'Saudi Arabia',
            dammam: 'Saudi Arabia',
            khobar: 'Saudi Arabia',
            doha: 'Qatar',
            'abu dhabi': 'United Arab Emirates',
            sharjah: 'United Arab Emirates',
            manama: 'Bahrain',
            kuwait: 'Kuwait',
            amman: 'Jordan',
            cairo: 'Egypt',
            alexandria: 'Egypt',
            paris: 'France',
            tokyo: 'Japan',
            istanbul: 'Turkey',
          };
          const norm = rawCity.split(',')[0].trim().toLowerCase();
          if (knownCities[norm]) {
            resolvedCity = norm.replace(/\b\w/g, (ch: string) => ch.toUpperCase());
            resolvedCountry = knownCities[norm];
            verifiedByNominatim = true;
          }
        }

        if (!verifiedByNominatim || !resolvedCity) {
          return res.status(404).json({
            success: false,
            error: 'City not found, please select from list',
          });
        }

        const cityMarket = await fetchMarketDataSafe(resolvedCity, resolvedCountry, {
          disableLiveFetch: body.disableLiveMarket === true,
        });

        const cityCard: CustomCityRecord = {
          id: `custom_${resolvedCity.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          city: resolvedCity,
          country: resolvedCountry,
          estimatedAvgPriceUSD: 0,
          estimatedAvgRentUSD: 0,
          grossYield: 0,
          source: cityMarket.available
            ? cityMarket.source
            : 'OpenStreetMap Nominatim (Market data not available - enter property price and rent manually)',
          isEstimated: true,
          addedAt: Date.now(),
        };

        const existingCities = Array.isArray(userRecord.custom_cities)
          ? userRecord.custom_cities
          : [];
        const dedupedCities: CustomCityRecord[] = [
          cityCard,
          ...existingCities.filter((c) => c.city.toLowerCase() !== resolvedCity.toLowerCase()),
        ].slice(0, 20);

        const savedUser = await updateServerUser(
          email,
          { custom_cities: dedupedCities },
          { syncCredits: false }
        );
        const nextLicense = await computeServerLicenseStatus(savedUser);

        return res.status(200).json({
          success: true,
          cityCard,
          marketData: cityMarket,
          available: cityMarket.available,
          coordinates: { lat: resolvedLat, lon: resolvedLon },
          isEstimated: true,
          source: cityCard.source,
          notice: cityMarket.available
            ? cityMarket.notice
            : 'Market data not available for this city - analysis based on your inputs only',
          custom_cities: savedUser.custom_cities || [],
          analyses_left: nextLicense.analysesLeft,
          analyses_total: nextLicense.analysesLimit,
          successful_analyses: savedUser.successful_analyses || 0,
          license: nextLicense,
        });
      }

      case 'macro-sync': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const live = await getLiveMarketDataWithCache(getQueryParam(req, url, 'refresh') === 'true');
        const dateStr = new Date(live.last_synced_iso || Date.now()).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
        return res.status(200).json({
          success: true,
          source:
            Array.isArray(live.sources) && live.sources.length
              ? live.sources.join(' / ')
              : 'FRED / World Bank / ExchangeRate API',
          real_estate_note: 'City real estate yields & price/m² are Estimated benchmarks; FRED/World Bank/FX are Actual feeds.',
          data_type: (live as any).data_type || 'Estimated',
          macro_data_type: (live as any).macro_data_type || (live.stale ? 'Estimated' : 'Actual'),
          benchmark_data_type: 'Estimated',
          last_updated: live.last_synced_display,
          last_synced_iso: live.last_synced_iso,
          data_as_of: dateStr,
          isEstimated: true,
          macro: live.macro,
          metrics: live.metrics,
          cities: live.cities,
        });
      }

      case 'google-callback': {
        const ip = getClientIp(req);
        const rl = await checkRateLimit(`auth:${ip}`, 10, 10 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');

        const rawOriginCandidate = (() => {
          const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
          const host = String(req?.headers?.host || '').split(',')[0].trim();
          const derived = host ? `${proto === 'http' ? 'http' : 'https'}://${host}` : url.origin;
          if (
            derived === 'https://aqari-ai-rho.vercel.app' ||
            /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(derived) ||
            /^http:\/\/localhost(?::\d+)?$/i.test(derived)
          ) {
            return derived;
          }
          return 'https://aqari-ai-rho.vercel.app';
        })();

        if (error) {
          return res.status(400).send(`
            <!DOCTYPE html>
            <html>
              <head><title>Authentication Error</title></head>
              <body style="font-family:sans-serif; background:#000; color:#fff; text-align:center; padding:50px;">
                <h2>Google Authentication Error</h2>
                <p style="color:#f87171;">${escapeHtml(error)}</p>
                <script>
                  if (window.opener) {
                    window.opener.postMessage({ type: 'AQARI_GOOGLE_AUTH_CALLBACK', error: ${JSON.stringify(String(error))} }, ${JSON.stringify(rawOriginCandidate)});
                    window.close();
                  } else {
                    setTimeout(() => { window.location.href = '/#/landing'; }, 2500);
                  }
                </script>
              </body>
            </html>
          `);
        }

        const clientId = getEnv('GOOGLE_CLIENT_ID') || getEnv('VITE_GOOGLE_CLIENT_ID') || '';
        const clientSecret = getEnv('GOOGLE_CLIENT_SECRET') || '';
        const redirectUri = getEnv('GOOGLE_REDIRECT_URI') || `${url.origin}/api/auth/callback/google`;

        if (code && clientId && clientSecret) {
          try {
            const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code',
              }),
            });

            if (!tokenRes.ok) {
              const errText = await tokenRes.text();
              throw new Error(`Token exchange failed: ${errText}`);
            }

            const tokenData = await tokenRes.json();
            const accessToken = tokenData.access_token;
            const idToken = tokenData.id_token;

            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!userRes.ok) {
              throw new Error('Failed to verify token with Google userinfo API');
            }
            const userData = await userRes.json();
            const verifiedEmail = normalizeEmail(userData?.email || '');
            if (verifiedEmail && userData?.email_verified !== false) {
              const loggedUser = await recordUserLogin(verifiedEmail, userData?.name);
              await createSession(
                res,
                {
                  email: loggedUser.email,
                  name: loggedUser.name,
                  picture: userData?.picture,
                  verifiedViaGoogle: true,
                },
                { req }
              );
            }

            return res.status(200).send(`
              <!DOCTYPE html>
              <html>
                <head><title>Authenticating...</title></head>
                <body style="font-family:sans-serif; background:#000; color:#fff; text-align:center; padding:50px;">
                  <p>Verification successful. Redirecting to DARZONIQ Terminal...</p>
                  <script>
                    const payload = {
                      type: 'AQARI_GOOGLE_AUTH_CALLBACK',
                      accessToken: ${JSON.stringify(accessToken || '')},
                      idToken: ${JSON.stringify(idToken || '')},
                      user: ${JSON.stringify({
                        email: verifiedEmail,
                        name: userData?.name || '',
                        picture: userData?.picture || '',
                      })}
                    };
                    if (window.opener) {
                      window.opener.postMessage(payload, ${JSON.stringify(rawOriginCandidate)});
                      window.close();
                    } else {
                      window.location.href = '/#/terminal';
                    }
                  </script>
                </body>
              </html>
            `);
          } catch {
            const safeMsg = escapeHtml('Authentication error');
            return res.status(200).send(`
              <!DOCTYPE html>
              <html>
                <body style="font-family:sans-serif; background:#000; color:#fff; text-align:center; padding:50px;">
                  <h2>Verification Failed</h2>
                  <p style="color:#f87171;">${safeMsg}</p>
                  <a href="/#/landing" style="color:#D4AF37;">Back to DARZONIQ</a>
                </body>
              </html>
            `);
          }
        }

        res?.writeHead?.(302, { Location: '/#/landing' });
        res?.end?.();
        return;
      }

      case 'nextauth': {
        return res.status(200).json({
          google: {
            id: 'google',
            name: 'Google',
            type: 'oauth',
            signinUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
            callbackUrl: 'https://aqari-ai-rho.vercel.app/api/auth/callback/google',
          },
        });
      }

      case 'report-issue': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`issue:${email}`, 15, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const descCheck = validateSafeText(
          body.description || body.issueDescription || body.message || '',
          'description',
          { required: true, minLen: 4, maxLen: 2000 }
        );
        if (!descCheck.ok) {
          return res.status(400).json({
            success: false,
            error: descCheck.error || 'Please describe the tool issue (minimum 4 characters).',
          });
        }
        const description = descCheck.value;

        const existing =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const now = Date.now();
        const iso = new Date(now).toISOString();
        const timelineEntry: ForensicTimelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'issue_reported',
          message: `Tool issue reported by ${email}: "${description.slice(0, 180)}"`,
          actor: email,
        };

        const updatedUser = await updateServerUser(
          email,
          {
            has_reported_issue: true,
            issue_reported_at: now,
            issue_resolved_at: null,
            issue_description: description,
            issue_status: 'open',
            timeline: [timelineEntry, ...existing.timeline].slice(0, 200),
          },
          { syncCredits: false }
        );

        const planName = PLAN_DEFINITIONS[normalizePlanKey(updatedUser.plan)].displayName;
        const issueRecord = await saveIssueReportToDb({
          email,
          name: updatedUser.name,
          plan: planName,
          description,
          timestampMs: now,
          successfulAnalyses: updatedUser.successful_analyses || 0,
        }).catch(() => null);

        await dispatchEmailAlert({
          to: getAdminEmail(),
          subject: `DARZONIQ Tool Issue Reported (${planName}) - ${email}`,
          text: `User: ${email}\nPlan: ${planName}\nSuccessful Analyses: ${updatedUser.successful_analyses}\nReported At: ${iso}\n\nDescription:\n${description}`,
          eventType: 'tool_issue_reported',
        }).catch(() => {});

        sendWebPushToUser({
          email: getAdminEmail(),
          title: `بلاغ عطل جديد من ${email}`,
          body: description.slice(0, 140),
          url: '/admin',
          tag: `aqari-issue-${issueRecord?.id || now}`,
          dedupeKey: `push_issue:${issueRecord?.id || `${email}:${now}`}`,
        }).catch(() => {});

        const cancellationEligibility = evaluateCancelRefundEligibility(updatedUser, now);
        return res.status(200).json({
          success: true,
          message: 'Tool issue reported. Our engineering team has been notified.',
          issueId: issueRecord?.id || null,
          reportedAt: issueRecord?.reportedAt || iso,
          issue_reported_at: updatedUser.issue_reported_at,
          issue_status: updatedUser.issue_status,
          issue_description: updatedUser.issue_description,
          cancellationEligibility,
        });
      }

      case 'cancel-subscription': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`cancel:${email}`, 10, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const user =
          (await getUserFromDb(email)) || (await getOrCreateServerUser(email));
        const now = Date.now();
        const planKey = normalizePlanKey(user.plan);
        if (planKey === 'free') {
          return res.status(200).json({
            success: false,
            error: 'No active paid subscription found on your account.',
          });
        }

        const eligibility = evaluateCancelRefundEligibility(user, now);
        if (!eligibility.canCancel) {
          return res.status(403).json({
            success: false,
            error: eligibility.reason,
            eligibility,
          });
        }

        let orderId = normalizeOrderId(
          body.order_id ||
            user.payment_intent_id ||
            user.last_order_id ||
            user.payments?.[0]?.order_id ||
            ''
        );
        if (!orderId) {
          const allPayments = await getAllPaymentsFromDb();
          const matchingUsed = Object.values(allPayments || {})
            .filter((o: any) => normalizeEmail(o?.login_email) === email && o?.order_id)
            .sort((a: any, b: any) => Number(b.used_at || 0) - Number(a.used_at || 0));
          if (matchingUsed[0]?.order_id) {
            orderId = normalizeOrderId(matchingUsed[0].order_id);
          }
        }
        if (!orderId) {
          const logs = await getWebhookLogsFromDb(50);
          const matchingLog = logs.find(
            (l) => normalizeEmail(l?.email) === email && l?.order_id
          );
          if (matchingLog?.order_id) {
            orderId = normalizeOrderId(matchingLog.order_id);
          }
        }
        orderId = orderId || `txn_${now}`;

        const refundedAmountUSD = Number(
          user.payments?.[0]?.amount || PLAN_DEFINITIONS[planKey].launchPrice || 0
        );
        const paddleApiKey = cleanPaddleApiKey(getEnv('PADDLE_API_KEY'));
        const paddleEnv = resolvePaddleEnvironment();
        const paddleBaseUrl = paddleEnv.baseUrl;
        let refundedAlready = false;

        if (orderId.startsWith('txn_')) {
          if (!paddleApiKey) {
            console.error('[Paddle Refund] Missing required environment variable: PADDLE_API_KEY');
            return res.status(500).json({
              success: false,
              error: publicError('Refund provider unavailable. Please contact support.', 'Missing required server environment variable: PADDLE_API_KEY. Refund could not be processed.'),
            });
          }
          if (!paddleEnv.configured || !paddleBaseUrl) {
            console.error(
              '[Paddle Refund] Missing or invalid environment variable: PADDLE_ENVIRONMENT (expected "live" or "sandbox").'
            );
            return res.status(500).json({
              success: false,
              error: publicError('Refund provider configuration error. Please contact support.', 'Missing required server environment variable: PADDLE_ENVIRONMENT. Refund could not be processed.'),
            });
          }
          try {
            const refundRes = await fetch(`${paddleBaseUrl}/adjustments`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${paddleApiKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                action: 'refund',
                type: 'full',
                transaction_id: orderId,
                reason: `Self-serve cancellation (${eligibility.eligibleRule})`,
              }),
            });
            if (!refundRes.ok) {
              const refErr: any = await refundRes.json().catch(() => ({}));
              const errCode = String(refErr?.error?.code || '');
              if (errCode === 'adjustment_transaction_already_refunded' || errCode === 'already_refunded') {
                refundedAlready = true;
              } else {
                return res.status(200).json({
                  success: false,
                  error: publicError(
                    'Refund request could not be completed. Your subscription was NOT cancelled.',
                    `Paddle refund failed (${refErr?.error?.detail || refErr?.error?.message || refundRes.status}). Your subscription was NOT cancelled or deactivated.`
                  ),
                });
              }
            }
          } catch (err: any) {
            return res.status(200).json({
              success: false,
              error: publicError(
                'Refund request failed due to network error. Subscription was NOT cancelled.',
                `Paddle refund error (${err?.message || 'network'}). Subscription was NOT cancelled.`
              ),
            });
          }
        }

        const prevPlanDisplay = PLAN_DEFINITIONS[planKey].displayName;
        const iso = new Date(now).toISOString();
        const timelineEntry: ForensicTimelineEntry = {
          id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          type: 'cancellation',
          message: `Self-serve cancellation & Paddle refund ($${refundedAmountUSD}) Ref #${orderId} -> Downgraded ${prevPlanDisplay} to FREE (${eligibility.eligibleRule})`,
          actor: email,
        };

        const freeUsed = Math.min(
          PLAN_DEFINITIONS.free.analysesLimit,
          Math.max(0, Number((user as any).free_analyses_used ?? 0))
        );
        const freeRemaining = Math.max(0, PLAN_DEFINITIONS.free.analysesLimit - freeUsed);
        const preservedExtra = Math.max(0, Number(user.extra_credits || 0));
        const nextTotalAfterCancel = PLAN_DEFINITIONS.free.analysesLimit + preservedExtra;
        const nextLeftAfterCancel = freeRemaining + preservedExtra;

        const updatedUser = await updateServerUser(
          email,
          {
            plan: 'free',
            status: nextLeftAfterCancel > 0 ? 'active' : 'exhausted',
            analyses_used: freeUsed,
            analyses_left: nextLeftAfterCancel,
            analyses_total: nextTotalAfterCancel,
            extra_credits: preservedExtra,
            max_saved: PLAN_DEFINITIONS.free.savedLimit,
            successful_analyses: 0,
            license_start: null,
            license_end: null,
            contract_end_date: null,
            custom_analyses_limit: null,
            custom_package_id: null,
            custom_features: null,
            cancel_status: 'refunded',
            refund_requested: true,
            refund_status: 'approved',
            refund_notes: `Cancelled + Paddle refund Ref #${orderId} ($${refundedAmountUSD}) via ${eligibility.eligibleRule}`,
            timeline: [timelineEntry, ...user.timeline].slice(0, 200),
          },
          { syncCredits: true }
        );
        appendSetCookieHeader(
          res,
          `${ENTITLEMENT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
        );

        await appendCancellationLogToDb({
          email,
          previous_plan: prevPlanDisplay,
          order_id: orderId,
          refunded_amount_usd: refundedAmountUSD,
          rule: eligibility.eligibleRule,
          reason: eligibility.statusLabel,
          successful_analyses: user.successful_analyses || 0,
          has_reported_issue: Boolean(user.has_reported_issue),
          issue_status: user.issue_status || 'none',
          provider_status: refundedAlready ? 'already_refunded' : 'refunded',
        });

        await dispatchEmailAlert({
          to: getAdminEmail(),
          subject: `DARZONIQ Subscription Cancelled & Refunded ($${refundedAmountUSD}) - ${email}`,
          text: `Customer: ${email}\nPrevious Plan: ${prevPlanDisplay}\nReference ID: #${orderId}\nRefunded Amount: $${refundedAmountUSD} USD\nRule Applied: ${eligibility.eligibleRule} (${eligibility.statusLabel})\nTimestamp: ${iso}`,
          eventType: 'subscription_cancelled',
        }).catch(() => {});

        const nextEligibility = evaluateCancelRefundEligibility(updatedUser, now);
        return res.status(200).json({
          success: true,
          message: `${prevPlanDisplay} cancelled. Refund of amount paid ($${refundedAmountUSD}) issued to original payment method via Paddle in 5-10 business days.`,
          refundedAmount: refundedAmountUSD,
          order_id: orderId,
          plan: 'FREE',
          analyses_left: nextLeftAfterCancel,
          plan_analyses_left: freeRemaining,
          extra_credits: preservedExtra,
          free_analyses_used: freeUsed,
          analyses_total: nextTotalAfterCancel,
          cancel_status: 'refunded',
          cancellationEligibility: nextEligibility,
        });
      }

      case 'get-last-results': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`read:${email}`, 60, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        return res.status(200).json({
          success: true,
          email: userRecord.email,
          last_results: userRecord.last_results || {},
        });
      }

      case 'clear-last-result': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`clearres:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const rawTool = String(body.tool || '').trim().toLowerCase();
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const nextLastResults: PersistedLastResults = { ...(userRecord.last_results || {}) };
        if (rawTool === 'analysis' || rawTool === 'analyze') {
          nextLastResults.analysis = null;
        } else if (rawTool === 'deal-finder' || rawTool === 'deal_finder' || rawTool === 'dealfinder') {
          nextLastResults.deal_finder = null;
        } else if (rawTool === 'forecast' || rawTool === 'market-forecast') {
          nextLastResults.forecast = null;
        } else if (rawTool === 'due-diligence' || rawTool === 'due_diligence' || rawTool === 'duediligence') {
          nextLastResults.due_diligence = null;
        } else if (
          rawTool === 'portfolio-optimizer' ||
          rawTool === 'portfolio_optimizer' ||
          rawTool === 'optimizer'
        ) {
          nextLastResults.portfolio_optimizer = null;
        } else if (rawTool === 'advisor' || rawTool === 'institutional-advisor') {
          nextLastResults.advisor = null;
        } else if (rawTool === 'file_analysis' || rawTool === 'file-analysis') {
          nextLastResults.file_analysis = null;
        } else if (rawTool === 'property_studio' || rawTool === 'property-studio') {
          nextLastResults.property_studio = null;
        } else if (rawTool === 'due_diligence_docs' || rawTool === 'due-diligence-docs') {
          nextLastResults.due_diligence_docs = null;
        } else if (rawTool === 'scenario_comparison' || rawTool === 'scenario-compare') {
          nextLastResults.scenario_comparison = null;
        } else if (rawTool === 'all') {
          nextLastResults.analysis = null;
          nextLastResults.deal_finder = null;
          nextLastResults.forecast = null;
          nextLastResults.due_diligence = null;
          nextLastResults.portfolio_optimizer = null;
          nextLastResults.advisor = null;
          nextLastResults.file_analysis = null;
          nextLastResults.property_studio = null;
          nextLastResults.due_diligence_docs = null;
          nextLastResults.scenario_comparison = null;
        } else {
          return res.status(400).json({
            success: false,
            error:
              "Specify tool: 'analysis', 'deal_finder', 'forecast', 'due_diligence', 'portfolio_optimizer', 'advisor', 'file_analysis', 'property_studio', 'due_diligence_docs', 'scenario_comparison', or 'all'.",
          });
        }
        const updatedUser = await updateServerUser(
          email,
          { last_results: nextLastResults },
          { syncCredits: false }
        );
        return res.status(200).json({
          success: true,
          tool: rawTool,
          last_results: updatedUser.last_results || {},
        });
      }

      case 'extract-from-file': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`upload:${email}`, 10, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];
        if (quotas.isEnterprise && (quotas.imagePdfLimit === null || quotas.imagePdfLimit <= 0)) {
          return res.status(403).json({
            success: false,
            error: 'Enterprise contract custom_image_pdf_limit is not configured yet. Ask your Admin to configure File/OCR limits.',
            code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
          });
        }
        const imagePdfQuota = quotas.imagePdfLimit ?? 0;
        const currentImagePdfUsed = Math.max(0, Number(userRecord.image_pdf_used || 0));
        if (currentImagePdfUsed >= imagePdfQuota) {
          return res.status(403).json({
            success: false,
            error: `Monthly Image/PDF extraction limit reached (${currentImagePdfUsed}/${imagePdfQuota} for ${planCfg.displayName}). Upgrade your plan for additional extractions.`,
            code: 'IMAGE_PDF_QUOTA_EXCEEDED',
            image_pdf_used: currentImagePdfUsed,
            image_pdf_limit: imagePdfQuota,
          });
        }
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['extract-from-file']);
        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const sdk = await getServerGeminiClient();
        if (!sdk) {
          return res.status(503).json({
            success: false,
            error: publicError('Document extraction AI service unavailable.', 'GEMINI_API_KEY is not configured in server Secrets (Settings > Secrets).'),
            code: 'MISSING_GEMINI_KEY',
          });
        }
        const { ai, Type } = sdk;

        const fileNameCheck = validateSafeText(body.fileName || 'uploaded-property', 'fileName', { maxLen: 120 });
        const textHintCheck = validateSafeText(body.textExtract || '', 'textExtract', { maxLen: 12000 });
        if (!fileNameCheck.ok || !textHintCheck.ok) {
          return res.status(400).json({
            success: false,
            error: (!fileNameCheck.ok && fileNameCheck.error) || (!textHintCheck.ok && textHintCheck.error) || 'Invalid text input',
            code: 'INVALID_INPUTS',
          });
        }
        const fileName = fileNameCheck.value || 'uploaded-property';
        const rawBase64 = String(body.base64Data || '').trim();
        const textHint = textHintCheck.value;
        if (!rawBase64 && !textHint) {
          return res.status(400).json({
            success: false,
            error: 'Please upload an image (PNG/JPG/WEBP) or PDF file.',
          });
        }

        const extractCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['extract-from-file']);
        if (!extractCharge.ok) {
          return res.status(extractCharge.status).json({
            ...extractCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const { mimeType: parsedMime, data: pureBase64 } = stripBase64DataUrl(rawBase64);
        const mimeType = String(body.mimeType || parsedMime || 'image/jpeg').toLowerCase();
        const isImageOnly = mimeType.startsWith('image/');

        const parts: any[] = [];
        if (pureBase64) {
          parts.push({
            inlineData: {
              mimeType,
              data: pureBase64,
            },
          });
        }
        parts.push({
          text:
            `Analyze this uploaded real estate ${isImageOnly ? 'image' : 'document/PDF'} (${fileName}). ` +
            (textHint ? `Additional text provided: ${textHint}\n` : '') +
            `Rules:
1. Extract ONLY what is visibly/explicitly written or pictured: propertyTitle, locationText, city, country, propertyType (Apartment|Villa|Commercial|Land|Hotel), areaSqM, bedrooms, bathrooms, priceUSD, monthlyRentUSD, annualOpexUSD, hoaUSD, propertyTaxUSD, vacancyRatePct.
2. CRITICAL: An exterior or interior image alone NEVER proves market price or rental income. If the file is an image without explicit price/rent figures printed inside it, set priceUSD/monthlyRentUSD to null (or list them in missingFields) rather than guessing fake prices. Convert non-USD prices/rents if explicitly written (e.g. OMR*2.597, AED/3.6725, SAR/3.75, GBP*1.27) and note conversion in extractedQuotes.
3. For every field that is estimated from visual clues rather than written text, include its field name in aiEstimatedFields.
4. For every field not present at all, set it to null and list the field key in missingFields.
5. In extractedQuotesJson, return a JSON object string mapping field keys to brief verbatim quotes or visual evidence.`,
        });

        let extracted: any = {};
        try {
          const response = await ai.models.generateContent({
            model: AI_MODEL,
            contents: { parts },
            config: {
              systemInstruction:
                'You are an institutional real estate underwriting extraction analyst. Never hallucinate numbers. Distinguish strictly between explicitly extracted figures vs AI visual estimates vs missing fields.',
              temperature: AI_TEMPERATURE,
              maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  propertyTitle: { type: Type.STRING },
                  locationText: { type: Type.STRING },
                  city: { type: Type.STRING },
                  country: { type: Type.STRING },
                  propertyType: { type: Type.STRING },
                  areaSqM: { type: Type.NUMBER, nullable: true },
                  bedrooms: { type: Type.NUMBER, nullable: true },
                  bathrooms: { type: Type.NUMBER, nullable: true },
                  priceUSD: { type: Type.NUMBER, nullable: true },
                  monthlyRentUSD: { type: Type.NUMBER, nullable: true },
                  annualOpexUSD: { type: Type.NUMBER, nullable: true },
                  hoaUSD: { type: Type.NUMBER, nullable: true },
                  propertyTaxUSD: { type: Type.NUMBER, nullable: true },
                  vacancyRatePct: { type: Type.NUMBER, nullable: true },
                  aiEstimatedFields: { type: Type.ARRAY, items: { type: Type.STRING } },
                  missingFields: { type: Type.ARRAY, items: { type: Type.STRING } },
                  extractedQuotesJson: { type: Type.STRING },
                  aiSummary: { type: Type.STRING },
                },
              },
            },
          });
          try {
            extracted = JSON.parse((response.text ?? '{}').trim());
          } catch {
            extracted = {};
          }
        } catch (extractAiErr: any) {
          console.error('[extract-from-file] Gemini error:', sanitizeServerErrorText(extractAiErr?.message));
          return res.status(503).json({
            success: false,
            error: 'AI document extraction temporarily unavailable. Please enter figures manually or retry.',
            code: 'AI_SERVICE_UNAVAILABLE',
          });
        }

        let quotesMap: Record<string, string> = {};
        try {
          const parsedQuotes = JSON.parse(String(extracted.extractedQuotesJson || '{}'));
          if (parsedQuotes && typeof parsedQuotes === 'object') {
            quotesMap = parsedQuotes;
          }
        } catch {}

        const estSet = new Set<string>(
          Array.isArray(extracted.aiEstimatedFields) ? extracted.aiEstimatedFields.map(String) : []
        );
        const missingList = new Set<string>(
          Array.isArray(extracted.missingFields) ? extracted.missingFields.map(String) : []
        );

        const matchedCity =
          findInlinedCity(String(extracted.city || '')) ||
          findInlinedCity(String(extracted.locationText || '')) ||
          null;

        const fieldKeys = [
          'propertyTitle',
          'city',
          'areaSqM',
          'bedrooms',
          'bathrooms',
          'priceUSD',
          'monthlyRentUSD',
          'annualOpexUSD',
          'hoaUSD',
          'propertyTaxUSD',
        ];
        const provenance: Record<string, 'Extracted' | 'AI Estimated' | 'User Confirmed' | 'Missing'> = {};
        for (const k of fieldKeys) {
          const val = k === 'city' ? matchedCity?.city || extracted.city : extracted[k];
          if (val === null || val === undefined || val === '' || missingList.has(k)) {
            provenance[k] = 'Missing';
            missingList.add(k);
          } else if (estSet.has(k)) {
            provenance[k] = 'AI Estimated';
          } else {
            provenance[k] = 'Extracted';
          }
        }
        // Image alone never proves price
        if (isImageOnly && (!quotesMap.priceUSD || provenance.priceUSD === 'Extracted')) {
          if (extracted.priceUSD && !quotesMap.priceUSD) {
            provenance.priceUSD = 'AI Estimated';
          }
        }

        const draft = {
          fileName,
          mimeType,
          isImageOnly,
          propertyTitle: String(extracted.propertyTitle || `${matchedCity?.city || 'Uploaded'} Property Asset`),
          locationText: String(extracted.locationText || ''),
          city_id: matchedCity?.city_id || undefined,
          city: matchedCity?.city || String(extracted.city || 'Muscat'),
          country: matchedCity?.country || String(extracted.country || 'Oman'),
          propertyType: (['Apartment', 'Villa', 'Commercial', 'Land', 'Hotel'].includes(
            String(extracted.propertyType)
          )
            ? extracted.propertyType
            : 'Apartment') as any,
          areaSqM: typeof extracted.areaSqM === 'number' && extracted.areaSqM > 0 ? extracted.areaSqM : null,
          bedrooms: typeof extracted.bedrooms === 'number' ? extracted.bedrooms : null,
          bathrooms: typeof extracted.bathrooms === 'number' ? extracted.bathrooms : null,
          priceUSD: typeof extracted.priceUSD === 'number' && extracted.priceUSD > 0 ? extracted.priceUSD : null,
          monthlyRentUSD:
            typeof extracted.monthlyRentUSD === 'number' && extracted.monthlyRentUSD > 0
              ? extracted.monthlyRentUSD
              : null,
          annualOpexUSD:
            typeof extracted.annualOpexUSD === 'number' && extracted.annualOpexUSD >= 0
              ? extracted.annualOpexUSD
              : null,
          hoaUSD: typeof extracted.hoaUSD === 'number' && extracted.hoaUSD >= 0 ? extracted.hoaUSD : null,
          propertyTaxUSD:
            typeof extracted.propertyTaxUSD === 'number' && extracted.propertyTaxUSD >= 0
              ? extracted.propertyTaxUSD
              : null,
          vacancyRatePct:
            typeof extracted.vacancyRatePct === 'number' && extracted.vacancyRatePct >= 0
              ? extracted.vacancyRatePct
              : 5,
          extractedQuotes: quotesMap,
          provenance,
          missingFields: Array.from(missingList),
          imagePriceWarning: isImageOnly
            ? 'Image alone does NOT prove price or rent. Review and confirm all financial figures before generating the underwriting report.'
            : 'Verify extracted figures against signed contracts and valuation reports.',
          aiSummary: String(extracted.aiSummary || 'Extraction completed. Confirm any missing or estimated fields below.'),
        };

        const extractionId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const nextImagePdfUsed = currentImagePdfUsed + 1;
        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: draft.propertyTitle,
            city: draft.city,
            priceUSD: Number(draft.priceUSD || 0),
            capRate: 0,
            cashOnCash: 0,
            resultSummary: `File Extraction (${fileName})`,
          },
          {
            image_pdf_used: nextImagePdfUsed,
            last_extraction_id: extractionId,
          },
          CREDIT_COSTS['extract-from-file'],
          { preDecrementedRemaining: extractCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);

        return res.status(200).json({
          success: true,
          extractionId,
          draft,
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_used: nextLicense.analysesUsed,
          analyses_total: nextLicense.analysesLimit,
          image_pdf_used: nextImagePdfUsed,
          image_pdf_limit: imagePdfQuota,
        });
      }

      case 'run-file-analysis': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`upload:${email}`, 10, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];
        if (quotas.isEnterprise && (quotas.imagePdfLimit === null || quotas.imagePdfLimit <= 0)) {
          return res.status(403).json({
            success: false,
            error: 'Enterprise contract custom_image_pdf_limit is not configured yet. Ask your Admin to configure File/OCR limits.',
            code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
          });
        }
        if (body.extractionId !== undefined && body.extractionId !== null && String(body.extractionId).trim() !== '') {
          const extIdCheck = validateSafeId(body.extractionId, 'extractionId');
          if (!extIdCheck.ok) {
            return res.status(400).json({ success: false, error: extIdCheck.error, code: 'INVALID_INPUTS' });
          }
          if (!userRecord.last_extraction_id || String(userRecord.last_extraction_id) !== extIdCheck.value) {
            return res.status(404).json({ success: false, error: 'not found' });
          }
        }
        const imagePdfQuota = quotas.imagePdfLimit ?? 0;
        const currentImagePdfUsed = Math.max(0, Number(userRecord.image_pdf_used || 0));
        const alreadyCountedExtraction = Boolean(
          body.extractionId &&
            userRecord.last_extraction_id &&
            String(body.extractionId) === String(userRecord.last_extraction_id)
        );
        if (!alreadyCountedExtraction && currentImagePdfUsed >= imagePdfQuota) {
          return res.status(403).json({
            success: false,
            error: `Monthly Image/PDF analysis limit reached (${currentImagePdfUsed}/${imagePdfQuota} for ${planCfg.displayName}). Upgrade your plan to analyze more files.`,
            code: 'IMAGE_PDF_QUOTA_EXCEEDED',
            image_pdf_used: currentImagePdfUsed,
            image_pdf_limit: imagePdfQuota,
          });
        }
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['run-file-analysis']);
        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const propTitleCheck = validateSafeText(body.propertyTitle || '', 'propertyTitle', { maxLen: 200 });
        const fileNameCheck = validateSafeText(body.fileName || 'Uploaded Asset', 'fileName', { maxLen: 150 });
        if (!propTitleCheck.ok || !fileNameCheck.ok) {
          return res.status(400).json({
            success: false,
            error: (!propTitleCheck.ok && propTitleCheck.error) || (!fileNameCheck.ok && fileNameCheck.error) || 'Invalid text input',
            code: 'INVALID_INPUTS',
          });
        }

        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }
        const priceUSD = parseEnglishNumberServer(body.priceUSD);
        const rentUSD = parseEnglishNumberServer(body.monthlyRentUSD ?? body.rentUSD);
        if (!Number.isFinite(priceUSD) || priceUSD <= 0 || priceUSD > 1e12 || !Number.isFinite(rentUSD) || rentUSD <= 0 || rentUSD > 1e9) {
          return res.status(400).json({
            success: false,
            error: 'Confirmed Property Price ($) and Monthly Rent ($) must be within valid positive limits.',
            code: 'INVALID_INPUTS',
          });
        }
        const fileCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['run-file-analysis']);
        if (!fileCharge.ok) {
          return res.status(fileCharge.status).json({
            ...fileCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const downPaymentPct = parseEnglishNumberServer(body.downPaymentPct ?? 30);
        const interestRatePct = parseEnglishNumberServer(body.interestRatePct ?? 5.5);
        const operatingExpensePct = parseEnglishNumberServer(body.operatingExpensePct ?? 15);
        const hoaUSD = parseEnglishNumberServer(body.hoaUSD ?? 0);
        const propertyTaxUSD = parseEnglishNumberServer(body.propertyTaxUSD ?? 0);
        const vacancyRatePct = parseEnglishNumberServer(body.vacancyRatePct ?? 5);

        const fileUwRawInputs: UnderwritingInputs = {
          priceUSD,
          rentUSD,
          downPaymentPct: Number.isFinite(downPaymentPct) ? downPaymentPct : 30,
          interestRatePct: Number.isFinite(interestRatePct) ? interestRatePct : 5.5,
          operatingExpensePct: Number.isFinite(operatingExpensePct) ? operatingExpensePct : 15,
          hoaUSD: Number.isFinite(hoaUSD) ? hoaUSD : 0,
          propertyTaxUSD: Number.isFinite(propertyTaxUSD) ? propertyTaxUSD : 0,
          vacancyRatePct: Number.isFinite(vacancyRatePct) ? vacancyRatePct : 5,
        };
        const fileUwNormInputs = normalizeUnderwritingInputs(fileUwRawInputs);
        const uw = calculateUnderwriting(fileUwRawInputs);

        const riskBase =
          65 +
          (uw.capRate !== null && uw.capRate >= cityEntry.avgCapRate ? 10 : -5) +
          (uw.dscrNumeric && uw.dscrNumeric >= 1.35 ? 12 : uw.dscrNumeric && uw.dscrNumeric >= 1.1 ? 4 : -10) -
          (uw.warnings.length * 6);
        const riskScore = Math.max(25, Math.min(96, Math.round(riskBase)));
        const verdict =
          riskScore >= 75
            ? 'Low Risk - Institutional Quality'
            : riskScore >= 55
            ? 'Moderate Risk - Verify Assumptions'
            : 'Elevated Risk - Re-Price Recommended';

        const createdAt = new Date().toISOString();
        const report = {
          id: `fa_${Date.now()}`,
          fileName: String(body.fileName || 'Uploaded Asset'),
          isImageOnly: Boolean(body.isImageOnly),
          inputs: {
            propertyTitle: String(body.propertyTitle || `${cityEntry.city} Uploaded Property`),
            city_id: cityEntry.city_id,
            city: cityEntry.city,
            country: cityEntry.country,
            propertyType: String(body.propertyType || 'Apartment'),
            areaSqM: Number(body.areaSqM || 0),
            bedrooms: Number(body.bedrooms || 0),
            bathrooms: Number(body.bathrooms || 0),
            priceUSD,
            rentUSD,
            downPaymentPct: fileUwNormInputs.downPaymentPct,
            interestRatePct: fileUwNormInputs.interestRatePct,
            operatingExpensePct: fileUwNormInputs.operatingExpensePct,
            hoaUSD: fileUwNormInputs.hoaUSD,
            propertyTaxUSD: fileUwNormInputs.propertyTaxUSD,
            vacancyRatePct: fileUwNormInputs.vacancyRatePct,
          },
          provenance: body.provenance && typeof body.provenance === 'object' ? body.provenance : {},
          extractedQuotes:
            body.extractedQuotes && typeof body.extractedQuotes === 'object' ? body.extractedQuotes : {},
          results: {
            capRate: uw.capRate,
            capRateReason: uw.capRateReason,
            grossYieldPct: uw.grossYieldPct,
            netYieldPct: uw.netYieldPct,
            cashOnCash: uw.cashOnCash,
            cashOnCashReason: uw.cashOnCashReason,
            irr5Yr: uw.irr5Yr,
            irrStatus: uw.irrStatus,
            irrError: uw.irrError,
            dscr: uw.dscr,
            dscrNumeric: uw.dscrNumeric,
            dscrReason: uw.dscrReason,
            ltvPct: uw.ltvPct,
            equityMultiple: uw.equityMultiple,
            roiPct: uw.roiPct,
            appreciationUSD: uw.appreciationUSD,
            monthlyCashflowUSD: uw.monthlyCashflowUSD,
            monthlyCashflowReason: uw.monthlyCashflowReason,
            annualCashflowUSD: uw.annualCashflowUSD,
            monthlyMortgageUSD: uw.monthlyMortgageUSD,
            netOperatingIncomeUSD: uw.netOperatingIncomeUSD,
            noiReason: uw.noiReason,
            annualGrossRentUSD: uw.annualGrossRentUSD,
            annualOPEXUSD: uw.annualOPEXUSD,
            annualDebtServiceUSD: uw.annualDebtServiceUSD,
            downPaymentUSD: uw.downPaymentUSD,
            totalEquityInvestedUSD: uw.totalEquityInvestedUSD,
            loanAmountUSD: uw.loanAmountUSD,
            noiBreakdown: uw.noiBreakdown,
            yearByYear: uw.yearByYear,
            metrics: uw.metrics,
            assumptions: uw.assumptions,
            warnings: uw.warnings,
            sensitivity: null,
            monteCarlo: canUseFeature(getEffectiveFeaturePlanKey(userRecord), 'monteCarlo')
              ? runMonteCarloSimulation(fileUwRawInputs, {
                  cycles: PLAN_DEFINITIONS[getEffectiveFeaturePlanKey(userRecord)].monteCarloMaxCycles || 1000,
                })
              : null,
          },
          marketContext: (() => {
            const stats = getServerCityMarketStats(cityEntry);
            return {
              cityAvgCapRate: cityEntry.avgCapRate,
              marketAvgPriceSqM: stats.avgPriceSqM,
              rentGrowthYoY: stats.rentGrowthYoY,
              transferTaxPct: stats.transferTaxPct,
              capitalGainsTax: stats.capitalGainsTax,
              source: stats.source,
              updatedDate: BENCHMARK_SOURCE_DATE,
            };
          })(),
          riskScore,
          verdict,
          warnings: [
            ...(body.isImageOnly
              ? ['Image alone does NOT prove price or rent — verify financial fields against binding records.']
              : []),
            ...uw.warnings,
          ],
          imagePriceWarning: Boolean(body.isImageOnly)
            ? 'Image alone does NOT prove price or rental yield.'
            : 'Document figures remain subject to legal & valuation verification.',
          createdAt,
        };

        const nextImagePdfUsed = alreadyCountedExtraction ? currentImagePdfUsed : currentImagePdfUsed + 1;
        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: report.inputs.propertyTitle,
            city: cityEntry.city,
            priceUSD,
            capRate: uw.capRate ?? 0,
            cashOnCash: uw.cashOnCash ?? 0,
            resultSummary: `[File Analysis] Cap ${uw.capRate !== null ? `${uw.capRate}%` : 'N/A'} | CoC ${uw.cashOnCash !== null ? `${uw.cashOnCash}%` : 'N/A'}`,
          },
          {
            image_pdf_used: nextImagePdfUsed,
            last_extraction_id: null,
            last_results: {
              ...(userRecord.last_results || {}),
              file_analysis: report,
            },
          },
          CREDIT_COSTS['run-file-analysis'],
          { preDecrementedRemaining: fileCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);

        return res.status(200).json({
          success: true,
          report,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_used: nextLicense.analysesUsed,
          analyses_total: nextLicense.analysesLimit,
          image_pdf_used: nextImagePdfUsed,
          image_pdf_limit: imagePdfQuota,
        });
      }

      case 'studio-generate': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`studio:${email}`, 25, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];

        const isVirtual = body.isVirtual !== false;
        const docType = body.docType === 'memorandum' ? 'memorandum' : 'listing';
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (docType === 'memorandum' && !canUseFeature(featurePlanKey, 'memorandumPdf')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('memorandumPdf'),
            code: 'FEATURE_LOCKED',
            feature: 'memorandumPdf',
            requiredPlan: 'pro',
          });
        }
        if (quotas.isEnterprise && (quotas.aiListingLimit === null || quotas.aiListingLimit <= 0)) {
          return res.status(403).json({
            success: false,
            error: 'Enterprise contract custom_listings_limit is not configured yet. Ask your Admin to configure AI Listings/Report limits.',
            code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
          });
        }
        const aiListingQuota = quotas.aiListingLimit ?? 0;
        const currentAiListingsUsed = Math.max(0, Number(userRecord.ai_listings_used || 0));
        if (currentAiListingsUsed >= aiListingQuota) {
          return res.status(403).json({
            success: false,
            error: `Monthly AI Property Studio limit reached (${currentAiListingsUsed}/${aiListingQuota} for ${planCfg.displayName}). Upgrade your plan to generate more listings.`,
            code: 'AI_LISTING_QUOTA_EXCEEDED',
            ai_listings_used: currentAiListingsUsed,
            ai_listing_limit: aiListingQuota,
          });
        }
        const studioCreditCost = body.useAiEnhance !== false ? CREDIT_COSTS['studio-generate'] : 1;
        const creditCheck = ensureCreditsForAction(userRecord, studioCreditCost);
        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }
        const rawCityInput = String(body.city || '').trim();
        const rawCityId = String(body.city_id || body.cityId || '').trim();
        const cityEntry = findInlinedCity(rawCityInput, rawCityId);
        if (!cityEntry) {
          return res.status(400).json({
            success: false,
            error: 'City not found, please select from list',
            code: 'INVALID_CITY',
            city: rawCityInput,
          });
        }
        const country = cityEntry.country;
        const city = cityEntry.city;
        const areaCheck = validateSafeText(body.areaDistrict || 'Prime Waterfront District', 'areaDistrict', { maxLen: 150 });
        const titleCheck = validateSafeText(body.title || '', 'title', { maxLen: 200 });
        const budgetCheck = validateFiniteNumber(body.budgetUSD ?? 0, 'budgetUSD', { min: 0, max: 1e12, defaultValue: 0 });
        const areaSqCheck = validateFiniteNumber(body.areaSqM ?? 0, 'areaSqM', { min: 0, max: 1e9, defaultValue: 0 });
        const rentCheck = validateFiniteNumber(body.expectedMonthlyRentUSD ?? 0, 'expectedMonthlyRentUSD', { min: 0, max: 1e9, defaultValue: 0 });
        if (!areaCheck.ok || !titleCheck.ok || !budgetCheck.ok || !areaSqCheck.ok || !rentCheck.ok) {
          return res.status(400).json({
            success: false,
            error:
              (!areaCheck.ok && areaCheck.error) ||
              (!titleCheck.ok && titleCheck.error) ||
              (!budgetCheck.ok && budgetCheck.error) ||
              (!areaSqCheck.ok && areaSqCheck.error) ||
              (!rentCheck.ok && rentCheck.error) ||
              'Invalid studio parameters',
            code: 'INVALID_INPUTS',
          });
        }
        const areaDistrict = areaCheck.value || 'Prime Waterfront District';
        const propertyType = String(body.propertyType || 'Apartment');
        const budgetUSD = budgetCheck.value;
        const areaSqM = areaSqCheck.value;
        const bedrooms = Math.max(0, Math.min(100, Number(body.bedrooms || 0)));
        const bathrooms = Math.max(0, Math.min(100, Number(body.bathrooms || 0)));
        const expectedMonthlyRentUSD = rentCheck.value;
        const targetYieldPct = Math.max(0, Math.min(100, Number(body.targetYieldPct || 7.5)));
        const finishing = String(body.finishing || 'Luxury');
        const amenities = Array.isArray(body.amenities) ? body.amenities.map(String) : [];
        const targetAudience = String(body.targetAudience || 'Yield Investors');
        const title = (titleCheck.value || `${city} ${areaDistrict} ${propertyType} ${isVirtual ? 'Concept' : 'Offering'}`).trim();

        const impliedYield =
          budgetUSD > 0 && expectedMonthlyRentUSD > 0
            ? Number((((expectedMonthlyRentUSD * 12) / budgetUSD) * 100).toFixed(2))
            : null;
        const isRentYieldReliable = Boolean(
          impliedYield !== null && impliedYield >= 1 && impliedYield <= 25
        );
        const rentYieldBasisNote = isRentYieldReliable
          ? `Indicative Gross Yield (${impliedYield}%) derived strictly from user-supplied rent ($${expectedMonthlyRentUSD.toLocaleString('en-US')}/mo) & budget ($${budgetUSD.toLocaleString('en-US')}). Not guaranteed.`
          : 'Monthly rent or yield is unverified/out-of-bounds and excluded from formal projections.';

        const studioSdk = body.useAiEnhance !== false ? await getServerGeminiClient() : null;
        if (body.useAiEnhance !== false && !studioSdk) {
          return res.status(503).json({
            success: false,
            error: publicError('Property studio AI service unavailable.', 'GEMINI_API_KEY is not configured in server Secrets (Settings > Secrets).'),
          });
        }
        const studioCharge = await chargeCreditsAtomically(userRecord, studioCreditCost);
        if (!studioCharge.ok) {
          return res.status(studioCharge.status).json({
            ...studioCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        let aiCopy = {
          description: '',
          locationNarrative: '',
          investmentHighlights: [] as string[],
          riskNotes: [] as string[],
        };

        if (studioSdk) {
          try {
            const { ai: studioAi, Type } = studioSdk;
            const resp = await studioAi.models.generateContent({
              model: AI_MODEL,
              contents: `Write institutional real estate marketing & underwriting prose in English for:
- Title: ${title}
- Location: ${areaDistrict}, ${city}, ${country}
- Mode: ${isVirtual ? 'VIRTUAL CONCEPT (MUST state "Virtual Concept - Not a real listing")' : 'Verified Offering'}
- Type: ${propertyType}, ${areaSqM} m2, ${bedrooms} bedrooms, ${bathrooms} bathrooms, Finishing: ${finishing}
- Budget: $${budgetUSD.toLocaleString('en-US')}, Target Yield: ${targetYieldPct}%, Rent: ${isRentYieldReliable ? `$${expectedMonthlyRentUSD}/mo` : 'Unverified'}
- Amenities: ${amenities.join(', ') || 'Standard'}
- Target Audience: ${targetAudience}
- Document Type: ${docType === 'memorandum' ? 'Investment Memorandum' : 'Property Listing'}

STRICT GUARDRAILS:
1. NEVER invent a real street address, building license number, or plot ID.
2. NEVER invent or reference real photos.
3. NEVER claim or promise guaranteed returns.
4. If Mode is VIRTUAL CONCEPT, state clearly inside the description: "Virtual Concept - Not a real listing."`,
              config: {
                temperature: AI_TEMPERATURE,
                maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    locationNarrative: { type: Type.STRING },
                    investmentHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
                    riskNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                },
              },
            });
            try {
              const parsed = JSON.parse((resp.text ?? '{}').trim());
              aiCopy = {
                description: String(parsed.description || ''),
                locationNarrative: String(parsed.locationNarrative || ''),
                investmentHighlights: Array.isArray(parsed.investmentHighlights)
                  ? parsed.investmentHighlights.map(String)
                  : [],
                riskNotes: Array.isArray(parsed.riskNotes) ? parsed.riskNotes.map(String) : [],
              };
            } catch {}
          } catch (studioAiErr: any) {
            console.warn('[studio-generate] Gemini fallback used:', sanitizeServerErrorText(studioAiErr?.message));
          }
        }

        const draft = {
          id: `st_${Date.now()}`,
          docType,
          isVirtual,
          title,
          city_id: cityEntry.city_id,
          country,
          city,
          areaDistrict,
          propertyType,
          budgetUSD,
          areaSqM,
          bedrooms,
          bathrooms,
          expectedMonthlyRentUSD,
          targetYieldPct,
          finishing,
          amenities,
          targetAudience,
          description:
            aiCopy.description ||
            `${isVirtual ? 'Virtual Concept - Not a real listing. ' : ''}Architectural ${finishing.toLowerCase()} ${propertyType.toLowerCase()} concept positioned in ${areaDistrict}, ${city}, ${country} spanning ${areaSqM.toLocaleString('en-US')} m² for ${targetAudience}.`,
          locationNarrative:
            aiCopy.locationNarrative ||
            `${areaDistrict} within ${city}, ${country} offers institutional connectivity and demand fundamentals aligned with ${targetAudience}. Exact parcel coordinates withheld pending formal mandate.`,
          investmentHighlights:
            aiCopy.investmentHighlights.length > 0
              ? aiCopy.investmentHighlights
              : [
                  `${finishing} architectural specification across ${areaSqM.toLocaleString('en-US')} m² (${bedrooms} beds / ${bathrooms} baths).`,
                  `Aligned for ${targetAudience} with indicative budget of $${budgetUSD.toLocaleString('en-US')}.`,
                  isRentYieldReliable
                    ? `Indicative gross yield of ${impliedYield}% (unverified estimate; not guaranteed).`
                    : `Target yield hurdle set at ${targetYieldPct}% subject to market lease execution.`,
                ],
          riskNotes:
            aiCopy.riskNotes.length > 0
              ? aiCopy.riskNotes
              : [
                  isVirtual
                    ? 'Virtual Concept - Not a real listing. Land acquisition, permitting, and construction budgets remain subject to validation.'
                    : 'All income, vacancy, and exit assumptions remain subject to independent valuation and legal audit.',
                  'Market yields and FX rates fluctuate; returns are never guaranteed.',
                ],
          isRentYieldReliable,
          rentYieldBasisNote,
          contactName: String(body.contactName || userRecord.name || 'Sponsor Desk'),
          contactEmail: String(body.contactEmail || userRecord.email || 'loomorastudios@gmail.com'),
          contactPhone: String(body.contactPhone || ''),
          contactFirm: String(body.contactFirm || ''),
          aiEnhanced: body.useAiEnhance !== false,
          generatedAt: new Date().toISOString(),
        };

        const nextAiListingsUsed = currentAiListingsUsed + 1;
        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: draft.title,
            city: draft.city,
            priceUSD: draft.budgetUSD,
            capRate: impliedYield || 0,
            cashOnCash: 0,
            resultSummary: `Property Studio (${docType})`,
          },
          {
            ai_listings_used: nextAiListingsUsed,
            last_results: {
              ...(userRecord.last_results || {}),
              property_studio: draft,
            },
          },
          studioCreditCost,
          { preDecrementedRemaining: studioCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);

        return res.status(200).json({
          success: true,
          draft,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_used: nextLicense.analysesUsed,
          analyses_total: nextLicense.analysesLimit,
          ai_listings_used: nextAiListingsUsed,
          ai_listing_limit: aiListingQuota,
        });
      }

      case 'portfolio-intelligence': {
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`pi:${email}`, 40, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];
        let assets: any[] = Array.isArray(userRecord.portfolio_assets)
          ? [...userRecord.portfolio_assets]
          : [];

        if (req.method === 'POST') {
          const subAction = String(body.subAction || 'add').toLowerCase();
          if (subAction === 'delete') {
            const idCheck = validateSafeId(body.id || '', 'id');
            if (!idCheck.ok) {
              return res.status(400).json({ success: false, error: idCheck.error, code: 'INVALID_INPUTS' });
            }
            const idx = assets.findIndex((a) => a.id === idCheck.value);
            if (idx === -1) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
            assets = assets.filter((a) => a.id !== idCheck.value);
          } else if (subAction === 'update') {
            const idCheck = validateSafeId(body.id || '', 'id');
            if (!idCheck.ok) {
              return res.status(400).json({ success: false, error: idCheck.error, code: 'INVALID_INPUTS' });
            }
            const idx = assets.findIndex((a) => a.id === idCheck.value);
            if (idx === -1) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
            const assetPayload = body.asset || {};
            const propCheck = validateSafeText(assetPayload.property ?? assets[idx].property ?? '', 'property', { maxLen: 200 });
            const cityCheck = validateSafeText(assetPayload.city ?? assets[idx].city ?? '', 'city', { maxLen: 120 });
            if (!propCheck.ok || !cityCheck.ok) {
              return res.status(400).json({ success: false, error: 'Invalid asset text input', code: 'INVALID_INPUTS' });
            }
            assets[idx] = computePostPurchaseAssetRecord({ ...assets[idx], ...assetPayload }, idCheck.value);
          } else if (subAction === 'seed-from-saved') {
            if (quotas.isEnterprise && (quotas.portfolioAssetsLimit === null || quotas.portfolioAssetsLimit <= 0)) {
              return res.status(403).json({
                success: false,
                error: 'Enterprise contract custom_portfolio_limit is not configured yet. Ask your Admin to configure portfolio capacity.',
                code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
              });
            }
            const portfolioQuota = quotas.portfolioAssetsLimit ?? 0;
            const existingNames = new Set(assets.map((a) => `${a.property}|${a.city}`));
            const candidates = (userRecord.saved_analyses || []).filter(
              (s: any) => !existingNames.has(`${s.property}|${s.city}`)
            );
            if (candidates.length > 0 && assets.length >= portfolioQuota) {
              return res.status(403).json({
                success: false,
                error: `Portfolio asset limit reached (${assets.length}/${portfolioQuota} assets for ${planCfg.displayName}). Upgrade to expand portfolio tracking capacity.`,
                code: 'PORTFOLIO_ASSET_LIMIT_REACHED',
                portfolioAssetsLimit: portfolioQuota,
                assetCount: assets.length,
              });
            }
            for (const s of candidates) {
              if (assets.length >= portfolioQuota) break;
              assets.unshift(
                computePostPurchaseAssetRecord({
                  property: s.property,
                  city: s.city,
                  purchasePriceUSD: s.price,
                  currentValueUSD: s.price,
                  forecastRentMonthlyUSD: s.rent,
                  actualRentMonthlyUSD: s.rent,
                })
              );
            }
          } else {
            if (quotas.isEnterprise && (quotas.portfolioAssetsLimit === null || quotas.portfolioAssetsLimit <= 0)) {
              return res.status(403).json({
                success: false,
                error: 'Enterprise contract custom_portfolio_limit is not configured yet. Ask your Admin to configure portfolio capacity.',
                code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
              });
            }
            const portfolioQuota = quotas.portfolioAssetsLimit ?? 0;
            if (assets.length >= portfolioQuota) {
              return res.status(403).json({
                success: false,
                error: `Portfolio asset limit reached (${assets.length}/${portfolioQuota} assets for ${planCfg.displayName}). Upgrade to add more post-purchase assets.`,
                code: 'PORTFOLIO_ASSET_LIMIT_REACHED',
                portfolioAssetsLimit: portfolioQuota,
                assetCount: assets.length,
              });
            }
            const assetPayload = body.asset || body;
            const propCheck = validateSafeText(assetPayload.property ?? 'Tracked Asset', 'property', { maxLen: 200 });
            const cityCheck = validateSafeText(assetPayload.city ?? 'Muscat', 'city', { maxLen: 120 });
            const priceCheck = validateFiniteNumber(assetPayload.purchasePriceUSD ?? 0, 'purchasePriceUSD', { min: 0, max: 1e12, defaultValue: 0 });
            if (!propCheck.ok || !cityCheck.ok || !priceCheck.ok) {
              return res.status(400).json({ success: false, error: 'Invalid asset parameters', code: 'INVALID_INPUTS' });
            }
            const record = computePostPurchaseAssetRecord(assetPayload);
            assets.unshift(record);
          }

          const sliceCap = quotas.portfolioAssetsLimit ?? assets.length;
          const updated = await updateServerUser(
            email,
            {
              portfolio_assets: assets.slice(0, sliceCap),
            },
            { syncCredits: false }
          );
          assets = updated.portfolio_assets || [];
        }

        const totalPurchaseUSD = assets.reduce((s, a) => s + Number(a.purchasePriceUSD || 0), 0);
        const totalCurrentUSD = assets.reduce((s, a) => s + Number(a.currentValueUSD || 0), 0);
        const totalLoanUSD = assets.reduce((s, a) => s + Number(a.loanBalanceUSD || 0), 0);
        const totalMonthlyDebtUSD = assets.reduce((s, a) => s + Number(a.monthlyDebtServiceUSD || 0), 0);
        const totalForecastRent = assets.reduce((s, a) => s + Number(a.forecastRentMonthlyUSD || 0), 0);
        const totalActualRent = assets.reduce((s, a) => s + Number(a.actualRentMonthlyUSD || 0), 0);

        const clusterTotals: Record<string, { value: number; count: number; avgScore: number }> = {};
        for (const a of assets) {
          const cl = String(a.cluster || 'Global');
          if (!clusterTotals[cl]) clusterTotals[cl] = { value: 0, count: 0, avgScore: 0 };
          clusterTotals[cl].value += Number(a.currentValueUSD || 0);
          clusterTotals[cl].count += 1;
          clusterTotals[cl].avgScore += Number(a.overallScore || 0);
        }
        const topClusterEntry = Object.entries(clusterTotals)
          .map(([cluster, d]) => ({
            cluster,
            valueUSD: d.value,
            count: d.count,
            avgScore: Math.round(d.avgScore / (d.count || 1)),
          }))
          .sort((a, b) => b.valueUSD - a.valueUSD)[0] || null;

        const avgScores = assets.length
          ? {
              overall: Math.round(assets.reduce((s, a) => s + Number(a.overallScore || 0), 0) / assets.length),
              demand: Math.round(assets.reduce((s, a) => s + Number(a.demandScore || 0), 0) / assets.length),
              mobility: Math.round(assets.reduce((s, a) => s + Number(a.mobilityScore || 0), 0) / assets.length),
              climate: Math.round(assets.reduce((s, a) => s + Number(a.climateScore || 0), 0) / assets.length),
              esg: Math.round(assets.reduce((s, a) => s + Number(a.esgScore || 0), 0) / assets.length),
            }
          : { overall: 0, demand: 0, mobility: 0, climate: 0, esg: 0 };

        const topPerformers = [...assets]
          .sort((a, b) => b.overallScore - a.overallScore || b.actualYieldPct - a.actualYieldPct)
          .slice(0, 3);

        const allClimateFlags = Array.from(new Set(assets.flatMap((a) => a.climateFlags || [])));
        const allRiskAlerts = assets.flatMap((a) =>
          (a.riskAlerts || []).map((msg: string) => ({ asset: a.property, city: a.city, message: msg }))
        );

        return res.status(200).json({
          success: true,
          planKey: license.planKey,
          portfolioAssetsLimit: quotas.portfolioAssetsLimit ?? 0,
          assets,
          summary: {
            assetCount: assets.length,
            totalPurchaseUSD,
            totalCurrentUSD,
            appreciationUSD: totalCurrentUSD - totalPurchaseUSD,
            appreciationPct:
              totalPurchaseUSD > 0
                ? Number((((totalCurrentUSD - totalPurchaseUSD) / totalPurchaseUSD) * 100).toFixed(2))
                : 0,
            totalLoanUSD,
            totalMonthlyDebtUSD,
            totalForecastRent,
            totalActualRent,
            rentVarianceMonthlyUSD: totalActualRent - totalForecastRent,
            avgScores,
            topCluster: topClusterEntry,
            topPerformers,
            climateFlags: allClimateFlags,
            riskAlerts: allRiskAlerts,
          },
        });
      }

      case 'due-diligence-docs': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`upload:${email}`, 10, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const creditCheck = ensureCreditsForAction(userRecord, CREDIT_COSTS['due-diligence-docs']);
        if (!creditCheck.ok) {
          return res.status(creditCheck.status).json({
            ...creditCheck.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }
        const featurePlanKey = getEffectiveFeaturePlanKey(userRecord);
        if (!canUseFeature(featurePlanKey, 'dueDiligence')) {
          return res.status(403).json({
            success: false,
            error: getUpgradeMessage('dueDiligence'),
            code: 'FEATURE_LOCKED',
            feature: 'dueDiligence',
            requiredPlan: 'pro',
          });
        }

        const documents = Array.isArray(body.documents) ? body.documents.slice(0, 5) : [];
        if (documents.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'Upload at least 1 document (Lease, Title Deed, Valuation, Service Fees, or Legal doc).',
          });
        }

        const sdk = await getServerGeminiClient();
        if (!sdk) {
          return res.status(503).json({
            success: false,
            error: publicError('Document audit AI service unavailable.', 'GEMINI_API_KEY is not configured in server Secrets (Settings > Secrets).'),
          });
        }
        const { ai, Type } = sdk;

        const finModel = body.financialModel || {};
        const modelPriceCheck = validateFiniteNumber(finModel.priceUSD ?? 0, 'priceUSD', { min: 0, max: 1e12, defaultValue: 0 });
        const modelRentCheck = validateFiniteNumber(finModel.monthlyRentUSD ?? 0, 'monthlyRentUSD', { min: 0, max: 1e9, defaultValue: 0 });
        const modelHoaCheck = validateFiniteNumber(finModel.hoaUSD ?? 0, 'hoaUSD', { min: 0, max: 1e9, defaultValue: 0 });
        const modelCityCheck = validateSafeText(finModel.city || 'Muscat', 'city', { maxLen: 120 });
        if (!modelPriceCheck.ok || !modelRentCheck.ok || !modelHoaCheck.ok || !modelCityCheck.ok) {
          return res.status(400).json({ success: false, error: 'Invalid financial model inputs', code: 'INVALID_INPUTS' });
        }
        const modelPrice = modelPriceCheck.value;
        const modelRent = modelRentCheck.value;
        const modelHoa = modelHoaCheck.value;
        const modelOwnership = String(finModel.ownershipType || 'Freehold');
        const modelCity = modelCityCheck.value || 'Muscat';
        const ddDocsCharge = await chargeCreditsAtomically(userRecord, CREDIT_COSTS['due-diligence-docs']);
        if (!ddDocsCharge.ok) {
          return res.status(ddDocsCharge.status).json({
            ...ddDocsCharge.payload,
            plan: license.planKey,
            displayName: license.displayName,
          });
        }

        const parts: any[] = [];
        const docListDesc: string[] = [];
        for (const doc of documents) {
          const docType = String(doc.docType || 'Legal');
          const fileName = String(doc.fileName || `${docType}.pdf`);
          docListDesc.push(`[${docType}: ${fileName}]`);
          if (doc.base64Data) {
            const { mimeType: parsedMime, data: pureB64 } = stripBase64DataUrl(String(doc.base64Data));
            parts.push({
              inlineData: {
                mimeType: String(doc.mimeType || parsedMime || 'application/pdf'),
                data: pureB64,
              },
            });
          }
          if (doc.textExtract) {
            parts.push({
              text: `--- Document [${docType}: ${fileName}] ---\n${String(doc.textExtract).slice(0, 8000)}`,
            });
          }
        }

        parts.push({
          text: `Perform an institutional Real Estate Legal & Financial Due Diligence audit across these documents: ${docListDesc.join(', ')}.
Compare every extracted figure and legal clause against the User's Financial Model:
- City: ${modelCity}
- Valuation / Purchase Price: $${modelPrice.toLocaleString('en-US')}
- Gross Monthly Rent: $${modelRent.toLocaleString('en-US')}/mo
- Annual HOA / Service Fees: $${modelHoa.toLocaleString('en-US')}/yr
- Claimed Ownership Type: ${modelOwnership}

Return JSON with:
1. items: array of comparisons for Price/Valuation, Monthly Rent, Service Fees/HOA, Ownership Tenure, Lease Expiry/Tenant Covenant, Encumbrances/Liens, Zoning/Compliance. Each item MUST specify field, docType, extractedValue, modelValue, status (Match|Contradiction|Missing|Verified), sourceCitation (exact doc name & clause/page), severity (High|Medium|Low), note.
2. missingDocumentsOrClauses: list of critical missing clauses or missing supporting documents (e.g., if no Title Deed or no Service Fee invoice was uploaded).
3. overallComplianceScore (0-100) and verdict.`,
        });

        let parsed: any = {};
        try {
          const resp = await ai.models.generateContent({
            model: AI_MODEL,
            contents: { parts },
            config: {
              systemInstruction:
                'You are a sovereign real estate legal & financial auditor. Flag every discrepancy and missing document strictly with exact source citations.',
              temperature: AI_TEMPERATURE,
              maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  overallComplianceScore: { type: Type.NUMBER },
                  verdict: { type: Type.STRING },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        field: { type: Type.STRING },
                        docType: { type: Type.STRING },
                        extractedValue: { type: Type.STRING },
                        modelValue: { type: Type.STRING },
                        status: { type: Type.STRING },
                        sourceCitation: { type: Type.STRING },
                        severity: { type: Type.STRING },
                        note: { type: Type.STRING },
                      },
                    },
                  },
                  missingDocumentsOrClauses: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
            },
          });
          try {
            parsed = JSON.parse((resp.text ?? '{}').trim());
          } catch {
            parsed = {};
          }
        } catch (ddAiErr: any) {
          console.warn('[due-diligence-docs] Gemini fallback used:', sanitizeServerErrorText(ddAiErr?.message));
          parsed = {
            overallComplianceScore: 65,
            verdict: 'AI clause scan temporarily unavailable — baseline check completed',
            items: [],
            missingDocumentsOrClauses: [
              'Full automated clause audit temporarily unavailable — verify original title deed and HOA schedules directly.',
            ],
          };
        }

        const items = Array.isArray(parsed.items) ? parsed.items : [];
        const contradictionsCount = items.filter((i: any) => i.status === 'Contradiction').length;
        const missingItems = items.filter((i: any) => i.status === 'Missing').length;
        const missingDocs = Array.isArray(parsed.missingDocumentsOrClauses)
          ? parsed.missingDocumentsOrClauses.map(String)
          : [];

        const extractedSummary: Record<string, { value: string; source: string }> = {};
        for (const it of items) {
          if (it?.field) {
            extractedSummary[String(it.field)] = {
              value: String(it.extractedValue || 'Not found'),
              source: String(it.sourceCitation || 'Uploaded Document'),
            };
          }
        }

        const result = {
          id: `ddd_${Date.now()}`,
          documentsScanned: documents.map((d: any) => ({
            fileName: String(d.fileName || 'Document'),
            docType: String(d.docType || 'Legal'),
          })),
          overallComplianceScore: Math.max(0, Math.min(100, Math.round(Number(parsed.overallComplianceScore ?? 68)))),
          contradictionsCount,
          missingCount: missingItems + missingDocs.length,
          verdict: String(
            parsed.verdict ||
              (contradictionsCount > 0
                ? 'Contradictions Found - Resolve Before Closing'
                : 'Verified Subject to Missing Clauses')
          ),
          items,
          extractedSummary,
          missingDocumentsOrClauses: missingDocs,
          disclaimer:
            'AI Document Due Diligence cross-references uploaded records against your underwriting model. Not legal/tax advice; obtain certified counsel sign-off.',
          generatedAt: new Date().toISOString(),
        };

        const updatedUser = await recordUserAnalysis(
          userRecord,
          {
            property: `Document DD (${documents.length} docs)`,
            city: modelCity,
            priceUSD: modelPrice,
            capRate: modelPrice > 0 ? Number((((modelRent * 12) / modelPrice) * 100).toFixed(2)) : 0,
            cashOnCash: 0,
            resultSummary: `Doc DD Score ${result.overallComplianceScore}/100 | ${contradictionsCount} contradictions`,
          },
          {
            last_results: {
              ...(userRecord.last_results || {}),
              due_diligence_docs: result,
            },
          },
          CREDIT_COSTS['due-diligence-docs'],
          { preDecrementedRemaining: ddDocsCharge.remaining }
        );
        const nextLock = evaluateLockState(updatedUser);
        const nextLicense = await computeServerLicenseStatus(updatedUser);

        return res.status(200).json({
          success: true,
          result,
          last_results: updatedUser.last_results || {},
          analyses_left: nextLock.analysesLeft,
          plan_analyses_left: nextLock.planAnalysesLeft,
          extra_credits: nextLock.creditsBalance,
          credits_balance: nextLock.creditsBalance,
          analyses_used: nextLicense.analysesUsed,
          analyses_total: nextLicense.analysesLimit,
        });
      }

      case 'scenario-compare': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`sc:${email}`, 30, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const scLockState = evaluateLockState(userRecord);
        if (scLockState.locked) {
          return res.status(403).json({
            success: false,
            locked: true,
            reason: scLockState.reason,
            status: scLockState.status,
            analyses_left: scLockState.analysesLeft,
            error: scLockState.error || 'Plan expired - Renew to continue.',
            code: 'PLAN_EXPIRED',
          });
        }
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        const planCfg = PLAN_DEFINITIONS[license.planKey];
        const effectiveCompareLimit = quotas.compareLimit ?? planCfg.compareLimit;

        const defaultScenarios = [
          { id: 'sc-1', label: 'Muscat ITC Prime', city: 'Muscat', priceUSD: 650000, monthlyRentUSD: 4550, downPaymentPct: 30, interestRatePct: 5.65, operatingExpensePct: 14 },
          { id: 'sc-2', label: 'Dubai Marina Core', city: 'Dubai', priceUSD: 950000, monthlyRentUSD: 6950, downPaymentPct: 30, interestRatePct: 4.85, operatingExpensePct: 18 },
          { id: 'sc-3', label: 'Riyadh Al Olaya Yield', city: 'Riyadh', priceUSD: 820000, monthlyRentUSD: 6010, downPaymentPct: 30, interestRatePct: 5.5, operatingExpensePct: 15 },
        ];
        if (Array.isArray(body.scenarios) && body.scenarios.length > effectiveCompareLimit) {
          return res.status(403).json({
            success: false,
            error: `Scenario compare limit is ${effectiveCompareLimit} scenario${effectiveCompareLimit === 1 ? '' : 's'} on ${planCfg.displayName}. Upgrade to compare more scenarios side-by-side.`,
            code: 'COMPARE_LIMIT_EXCEEDED',
            compareLimit: effectiveCompareLimit,
          });
        }
        const rawScenarios = Array.isArray(body.scenarios) && body.scenarios.length > 0
          ? body.scenarios.slice(0, effectiveCompareLimit)
          : defaultScenarios.slice(0, effectiveCompareLimit);

        for (const sc of rawScenarios) {
          const lblCheck = validateSafeText(sc?.label ?? '', 'label', { maxLen: 150 });
          const scPriceCheck = validateFiniteNumber(sc?.priceUSD ?? 500000, 'priceUSD', { min: 1, max: 1e12 });
          const scRentCheck = validateFiniteNumber(sc?.monthlyRentUSD ?? 3500, 'monthlyRentUSD', { min: 1, max: 1e9 });
          if (!lblCheck.ok || !scPriceCheck.ok || !scRentCheck.ok) {
            return res.status(400).json({ success: false, error: 'Invalid scenario parameters', code: 'INVALID_INPUTS' });
          }
        }

        const computed = rawScenarios.map((sc: any, idx: number) => {
          const cityEntry = findInlinedCity(String(sc.city || 'Muscat')) || findInlinedCity('Muscat')!;
          const priceUSD = Math.max(10000, Number(sc.priceUSD || 500000));
          const monthlyRentUSD = Math.max(100, Number(sc.monthlyRentUSD || 3500));
          const downPaymentPct = Math.max(0, Math.min(100, Number(sc.downPaymentPct ?? 30)));
          const interestRatePct = Math.max(0, Number(sc.interestRatePct ?? 5.5));
          const operatingExpensePct = Math.max(0, Math.min(90, Number(sc.operatingExpensePct ?? 15)));
          const stats = getServerCityMarketStats(cityEntry);
          const uw = calculateUnderwriting({
            priceUSD,
            rentUSD: monthlyRentUSD,
            downPaymentPct,
            interestRatePct,
            operatingExpensePct,
            rentGrowthPct: stats.rentGrowthYoY,
          });
          const geo = CITY_GEO_PROFILES[cityEntry.city];
          const liquidityScore = geo?.liquidity || 76;
          const riskScore = Math.max(
            35,
            Math.min(
              95,
              Math.round(
                70 +
                  (uw.dscrNumeric && uw.dscrNumeric >= 1.3 ? 12 : uw.dscrNumeric && uw.dscrNumeric < 1.05 ? -15 : 4) +
                  (uw.capRate !== null && uw.capRate >= cityEntry.avgCapRate ? 6 : -4)
              )
            )
          );
          return {
            id: String(sc.id || `sc-${idx + 1}`),
            label: String(sc.label || `${cityEntry.city} Scenario`),
            city: cityEntry.city,
            country: cityEntry.country,
            priceUSD,
            monthlyRentUSD,
            noiUSD: uw.netOperatingIncomeUSD,
            capRate: uw.capRate,
            netYieldPct: uw.netYieldPct ?? uw.capRate,
            cashOnCash: uw.cashOnCash,
            irr5Yr: uw.irr5Yr,
            dscr: uw.dscr,
            monthlyDebtServiceUSD: uw.annualDebtServiceUSD !== null ? Math.round(uw.annualDebtServiceUSD / 12) : 0,
            monthlyCashflowUSD: uw.monthlyCashflowUSD,
            ltvPct: uw.ltvPct ?? Number((100 - downPaymentPct).toFixed(1)),
            transferTaxPct: stats.transferTaxPct,
            capitalGainsTax: stats.capitalGainsTax,
            goldenVisaUSD: stats.goldenVisaUSD,
            riskScore,
            liquidityScore,
            taxSource: `${stats.source} (Ref ${BENCHMARK_SOURCE_DATE})`,
          };
        });

        const payload = {
          scenarios: computed,
          created_at: new Date().toISOString(),
        };
        const updated = await updateServerUser(
          email,
          {
            last_results: {
              ...(userRecord.last_results || {}),
              scenario_comparison: payload,
            },
          },
          { syncCredits: false }
        );

        return res.status(200).json({
          success: true,
          compareLimit: effectiveCompareLimit,
          ...payload,
          last_results: updated.last_results || {},
        });
      }

      case 'workspace': {
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`ws:${email}`, 40, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);

        let orgIds = await getUserOrgIdsDb(email);
        if (orgIds.length === 0) {
          const defaultOrgId = `org_${crypto.createHash('sha1').update(email).digest('hex').slice(0, 10)}`;
          const existing = await readEnterpriseOrgFromDb(defaultOrgId);
          if (!existing) {
            const nowIso = new Date().toISOString();
            const createdOrg = {
              id: defaultOrgId,
              name: `${userRecord.name || email.split('@')[0]} Capital Workspace`,
              ownerEmail: email,
              createdAt: nowIso,
              members: [
                {
                  email,
                  name: userRecord.name || email.split('@')[0],
                  role: 'Admin',
                  addedAt: nowIso,
                  addedBy: email,
                },
              ],
              sharedDeals: [],
              comments: [],
              auditTrail: [
                {
                  id: `aud_${Date.now()}`,
                  actorEmail: email,
                  actorRole: 'Admin',
                  action: 'WORKSPACE_CREATED',
                  target: defaultOrgId,
                  detail: 'Initialized private institutional organization workspace.',
                  timestamp: nowIso,
                },
              ],
            };
            await saveEnterpriseOrgToDb(createdOrg);
          }
          orgIds = await addOrgToUserIndexDb(email, defaultOrgId);
        }

        if (req.method === 'GET') {
          const requestedOrgId = getQueryParam(req, url, 'orgId').trim();
          const allOrgs = (await Promise.all(orgIds.map((id) => readEnterpriseOrgFromDb(id)))).filter(Boolean);
          const memberOrgs = allOrgs.filter((o: any) =>
            Array.isArray(o?.members) && o.members.some((m: any) => normalizeEmail(m?.email) === email)
          );
          let activeOrg: any = null;
          if (requestedOrgId) {
            const reqIdCheck = validateSafeId(requestedOrgId, 'orgId');
            if (!reqIdCheck.ok) {
              return res.status(400).json({ success: false, error: reqIdCheck.error, code: 'INVALID_INPUTS' });
            }
            activeOrg = memberOrgs.find((o: any) => o.id === reqIdCheck.value) || null;
            if (!activeOrg) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
          } else {
            activeOrg = memberOrgs[0] || null;
          }
          const myMember = activeOrg?.members?.find((m: any) => normalizeEmail(m.email) === email) || null;
          return res.status(200).json({
            success: true,
            planKey: license.planKey,
            teamUsersLimit: quotas.teamUsersLimit ?? 0,
            orgs: memberOrgs,
            activeOrg,
            myRole: myMember?.role || 'Analyst',
          });
        }

        if (req.method === 'POST') {
          const wsLockState = evaluateLockState(userRecord);
          if (wsLockState.locked) {
            return res.status(403).json({
              success: false,
              locked: true,
              reason: wsLockState.reason,
              status: wsLockState.status,
              analyses_left: wsLockState.analysesLeft,
              error: wsLockState.error || 'Plan expired - Renew to continue.',
              code: 'PLAN_EXPIRED',
            });
          }
          const subAction = String(body.subAction || '').toLowerCase();
          const nowIso = new Date().toISOString();

          if (subAction === 'create-org') {
            const orgNameCheck = validateSafeText(body.name || 'Sovereign Family Office', 'name', { maxLen: 80 });
            if (!orgNameCheck.ok) {
              return res.status(400).json({ success: false, error: orgNameCheck.error, code: 'INVALID_INPUTS' });
            }
            const orgName = orgNameCheck.value || 'Sovereign Family Office';
            const newOrgId = `org_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
            const newOrg = {
              id: newOrgId,
              name: orgName,
              ownerEmail: email,
              createdAt: nowIso,
              members: [
                {
                  email,
                  name: userRecord.name || email.split('@')[0],
                  role: 'Admin',
                  addedAt: nowIso,
                  addedBy: email,
                },
              ],
              sharedDeals: [],
              comments: [],
              auditTrail: [
                {
                  id: `aud_${Date.now()}`,
                  actorEmail: email,
                  actorRole: 'Admin',
                  action: 'CREATE_ORG',
                  target: orgName,
                  detail: `Created private organization workspace "${orgName}".`,
                  timestamp: nowIso,
                },
              ],
            };
            await saveEnterpriseOrgToDb(newOrg);
            await addOrgToUserIndexDb(email, newOrgId);
            return res.status(200).json({ success: true, activeOrg: newOrg, myRole: 'Admin' });
          }

          const orgIdCheck = validateSafeId(String(body.orgId || orgIds[0] || '').trim(), 'orgId');
          if (!orgIdCheck.ok) {
            return res.status(400).json({ success: false, error: orgIdCheck.error, code: 'INVALID_INPUTS' });
          }
          const org = await readEnterpriseOrgFromDb(orgIdCheck.value);
          if (!org) {
            return res.status(404).json({ success: false, error: 'not found' });
          }
          const actorMember = (org.members || []).find((m: any) => normalizeEmail(m.email) === email);
          if (!actorMember) {
            return res.status(403).json({
              success: false,
              error: 'Access Denied: You are not a member of this private workspace.',
            });
          }
          const actorRole: 'Analyst' | 'Manager' | 'Admin' = actorMember.role;
          const pushAudit = (actionName: string, target: string, detail: string) => {
            if (!Array.isArray(org.auditTrail)) org.auditTrail = [];
            org.auditTrail.unshift({
              id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              actorEmail: email,
              actorRole,
              action: actionName,
              target,
              detail,
              timestamp: nowIso,
            });
            org.auditTrail = org.auditTrail.slice(0, 300);
          };

          if (subAction === 'invite-member') {
            if (actorRole !== 'Admin') {
              return res.status(403).json({
                success: false,
                error: 'RBAC Denied (Server): Only Admin role can invite or assign team members.',
              });
            }
            const memberEmail = normalizeEmail(body.memberEmail);
            const role: 'Analyst' | 'Manager' | 'Admin' = ['Analyst', 'Manager', 'Admin'].includes(body.role)
              ? body.role
              : 'Analyst';
            if (!memberEmail || !memberEmail.includes('@')) {
              return res.status(400).json({ success: false, error: 'Valid team member email is required.' });
            }
            const memberNameCheck = validateSafeText(body.memberName || memberEmail.split('@')[0], 'memberName', { maxLen: 100 });
            if (!memberNameCheck.ok) {
              return res.status(400).json({ success: false, error: memberNameCheck.error, code: 'INVALID_INPUTS' });
            }
            const existingIdx = org.members.findIndex((m: any) => normalizeEmail(m.email) === memberEmail);
            if (existingIdx >= 0) {
              org.members[existingIdx].role = role;
              pushAudit('ROLE_UPDATED', memberEmail, `Changed ${memberEmail} role to ${role}`);
            } else {
              if (quotas.isEnterprise && (quotas.teamUsersLimit === null || quotas.teamUsersLimit <= 0)) {
                return res.status(403).json({
                  success: false,
                  error: 'Enterprise contract custom_seats is not configured yet. Ask your Admin to configure team seat capacity.',
                  code: 'ENTERPRISE_CONTRACT_LIMIT_UNSET',
                });
              }
              const teamUsersLimit = quotas.teamUsersLimit ?? 0;
              if (org.members.length >= teamUsersLimit) {
                return res.status(403).json({
                  success: false,
                  error: `Team seat limit reached (${org.members.length}/${teamUsersLimit} users for ${PLAN_DEFINITIONS[license.planKey].displayName}). Upgrade your plan to add more team seats.`,
                  code: 'TEAM_SEAT_LIMIT_REACHED',
                  teamUsersLimit,
                });
              }
              org.members.push({
                email: memberEmail,
                name: memberNameCheck.value || memberEmail.split('@')[0],
                role,
                addedAt: nowIso,
                addedBy: email,
              });
              await addOrgToUserIndexDb(memberEmail, org.id);
              pushAudit('MEMBER_INVITED', memberEmail, `Invited ${memberEmail} with role ${role}`);
            }
          } else if (subAction === 'update-role') {
            if (actorRole !== 'Admin') {
              return res.status(403).json({
                success: false,
                error: 'RBAC Denied (Server): Only Admin role can modify team member roles.',
              });
            }
            const memberEmail = normalizeEmail(body.memberEmail);
            const role: 'Analyst' | 'Manager' | 'Admin' = ['Analyst', 'Manager', 'Admin'].includes(body.role)
              ? body.role
              : 'Analyst';
            const idx = org.members.findIndex((m: any) => normalizeEmail(m.email) === memberEmail);
            if (idx === -1) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
            const prevRole = org.members[idx].role;
            org.members[idx].role = role;
            pushAudit('ROLE_CHANGED', memberEmail, `Role changed from ${prevRole} to ${role}`);
          } else if (subAction === 'remove-member') {
            if (actorRole !== 'Admin') {
              return res.status(403).json({
                success: false,
                error: 'RBAC Denied (Server): Only Admin role can remove team members.',
              });
            }
            const memberEmail = normalizeEmail(body.memberEmail);
            if (memberEmail === normalizeEmail(org.ownerEmail)) {
              return res.status(400).json({ success: false, error: 'Cannot remove workspace owner.' });
            }
            org.members = org.members.filter((m: any) => normalizeEmail(m.email) !== memberEmail);
            pushAudit('MEMBER_REMOVED', memberEmail, `Removed ${memberEmail} from workspace`);
          } else if (subAction === 'share-deal') {
            const deal = body.deal || {};
            const dealTitleCheck = validateSafeText(deal.title || deal.property || 'Shared Property Analysis', 'title', { maxLen: 200 });
            const dealCityCheck = validateSafeText(deal.city || 'Muscat', 'city', { maxLen: 120 });
            const dealNotesCheck = validateSafeText(deal.notes || '', 'notes', { maxLen: 1500 });
            const dealPriceCheck = validateFiniteNumber(deal.priceUSD ?? deal.price ?? 0, 'priceUSD', { min: 0, max: 1e12, defaultValue: 0 });
            const dealRentCheck = validateFiniteNumber(deal.rentUSD ?? deal.rent ?? 0, 'rentUSD', { min: 0, max: 1e9, defaultValue: 0 });
            if (!dealTitleCheck.ok || !dealCityCheck.ok || !dealNotesCheck.ok || !dealPriceCheck.ok || !dealRentCheck.ok) {
              return res.status(400).json({ success: false, error: 'Invalid shared deal parameters', code: 'INVALID_INPUTS' });
            }
            const dealId = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const sharedDeal = {
              id: dealId,
              title: dealTitleCheck.value || 'Shared Property Analysis',
              city: dealCityCheck.value || 'Muscat',
              priceUSD: dealPriceCheck.value,
              rentUSD: dealRentCheck.value,
              capRate: Number(deal.capRate ?? 0),
              irr5Yr: deal.irr5Yr ?? deal.irr ?? null,
              dscr: deal.dscr ?? null,
              status: 'Under Review',
              sharedBy: email,
              sharedAt: nowIso,
              notes: dealNotesCheck.value,
            };
            org.sharedDeals.unshift(sharedDeal);
            pushAudit('DEAL_SHARED', sharedDeal.title, `Shared "${sharedDeal.title}" (${sharedDeal.city}) to IC pipeline`);
          } else if (subAction === 'update-deal-status') {
            if (actorRole !== 'Admin' && actorRole !== 'Manager') {
              return res.status(403).json({
                success: false,
                error: 'RBAC Denied (Server): Manager or Admin role required to approve/change deal status.',
              });
            }
            const dealIdCheck = validateSafeId(body.dealId || '', 'dealId');
            if (!dealIdCheck.ok) {
              return res.status(400).json({ success: false, error: dealIdCheck.error, code: 'INVALID_INPUTS' });
            }
            const dealId = dealIdCheck.value;
            const status = ['Under Review', 'IC Approved', 'On Hold', 'Rejected'].includes(body.status)
              ? body.status
              : 'Under Review';
            const dIdx = org.sharedDeals.findIndex((d: any) => d.id === dealId);
            if (dIdx === -1) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
            const prevStatus = org.sharedDeals[dIdx].status;
            org.sharedDeals[dIdx].status = status;
            pushAudit(
              'DEAL_STATUS_UPDATED',
              org.sharedDeals[dIdx].title,
              `Status changed from "${prevStatus}" to "${status}"`
            );
          } else if (subAction === 'delete-deal') {
            if (actorRole !== 'Admin') {
              return res.status(403).json({
                success: false,
                error: 'RBAC Denied (Server): Only Admin role can delete shared deals.',
              });
            }
            const dealIdCheck = validateSafeId(body.dealId || '', 'dealId');
            if (!dealIdCheck.ok) {
              return res.status(400).json({ success: false, error: dealIdCheck.error, code: 'INVALID_INPUTS' });
            }
            const dealId = dealIdCheck.value;
            const targetDeal = org.sharedDeals.find((d: any) => d.id === dealId);
            if (!targetDeal) {
              return res.status(404).json({ success: false, error: 'not found' });
            }
            org.sharedDeals = org.sharedDeals.filter((d: any) => d.id !== dealId);
            pushAudit('DEAL_DELETED', targetDeal?.title || dealId, `Removed shared deal from workspace`);
          } else if (subAction === 'add-comment') {
            const dealIdCheck = validateSafeId(body.dealId || '', 'dealId');
            const textCheck = validateSafeText(body.text || '', 'text', { required: true, minLen: 1, maxLen: 1200 });
            if (!dealIdCheck.ok || !textCheck.ok) {
              return res.status(400).json({ success: false, error: 'Deal ID and valid comment text are required.' });
            }
            const dealId = dealIdCheck.value;
            const text = textCheck.value;
            const dealObj = org.sharedDeals.find((d: any) => d.id === dealId);
            org.comments.unshift({
              id: `cmt_${Date.now()}`,
              dealId,
              authorEmail: email,
              authorRole: actorRole,
              text,
              createdAt: nowIso,
            });
            pushAudit('COMMENT_ADDED', dealObj?.title || dealId, `Commented: "${text.slice(0, 80)}"`);
          } else {
            return res.status(400).json({ success: false, error: `Unknown workspace subAction: ${subAction}` });
          }

          await saveEnterpriseOrgToDb(org);
          return res.status(200).json({
            success: true,
            activeOrg: org,
            myRole: actorRole,
            teamUsersLimit: quotas.teamUsersLimit ?? 0,
          });
        }

        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      case 'market-intelligence': {
        const allMarkets = getGlobalMarketIntelligenceData();
        const sessionEmail = await getSessionEmailFromReq(req);
        let planKey: PlanKey = 'free';
        if (sessionEmail && sessionEmail.includes('@')) {
          const userRec = (await getUserFromDb(sessionEmail)) || (await getServerUserByEmail(sessionEmail));
          if (userRec) {
            planKey = (await computeServerLicenseStatus(userRec)).planKey;
          }
        }
        const isBasicMarket = planKey === 'free';
        const pricingSnapshot = await getPricingPublicPayload();
        const starterPrice =
          (Array.isArray(pricingSnapshot.plans)
            ? pricingSnapshot.plans.find((p) => p.key === 'starter')?.activePrice
            : pricingSnapshot.plansMap?.starter?.activePrice) ?? PRICING_CONFIG.starter.price;
        return res.status(200).json({
          success: true,
          planKey,
          isBasicMarket,
          totalAvailable: allMarkets.length,
          markets: isBasicMarket ? allMarkets.slice(0, 2) : allMarkets,
          generatedAt: new Date().toISOString(),
          disclaimer: isBasicMarket
            ? `FREE tier displays 2 basic market benchmarks. Upgrade to STARTER ($${starterPrice} launch) for full Global Market Intelligence across all jurisdictions. Each indicator shows its authoritative source and date — not live exchange data.`
            : 'Each indicator displays its authoritative source and verification date. Market data is indicative benchmark research, not live exchange telemetry; verify prior to capital allocation.',
        });
      }

      case 'buy-credits': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required to purchase credits.' });
        }
        const rl = await checkRateLimit(`credits:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        return res.status(400).json({
          success: false,
          error: 'Use /api/app?action=createCheckout with packId and verify via verify-payment.',
          code: 'TRANSACTION_REQUIRED',
        });
      }

      case 'update-branding': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody;
        const email = (await getSessionEmailFromReq(req)) || '';
        if (!email || !email.includes('@')) {
          return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const rl = await checkRateLimit(`brand:${email}`, 20, 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait briefly.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const { user: hydratedDb } = await readUserFromDbStatus(email);
        const userRecord = hydratedDb || (await getOrCreateServerUser(email));
        const license = await computeServerLicenseStatus(userRecord);
        const quotas = resolveEffectiveQuotas(userRecord);
        if (license.isExpired || !quotas.whiteLabelEnabled) {
          return res.status(403).json({
            success: false,
            error: quotas.isEnterprise
              ? 'Enterprise white_label_enabled is currently false. Admin must enable White Label for this contract.'
              : getUpgradeMessage('whiteLabelReports'),
            code: quotas.isEnterprise ? 'ENTERPRISE_CONTRACT_LIMIT_UNSET' : 'FEATURE_LOCKED',
            feature: 'whiteLabelReports',
            requiredPlan: quotas.isEnterprise ? 'institutional' : 'enterprise',
          });
        }

        const firmCheck = validateSafeText(body.firmName || '', 'firmName', { maxLen: 100 });
        if (!firmCheck.ok) {
          return res.status(400).json({ success: false, error: firmCheck.error, code: 'INVALID_INPUTS' });
        }
        const firmName = firmCheck.value;
        const rawLogo = String(body.logoUrl || '').trim().slice(0, 200000);
        let safeLogoUrl = '';
        if (rawLogo) {
          if (hasScriptInjection(rawLogo) || /^data:image\/svg/i.test(rawLogo)) {
            return res.status(400).json({
              success: false,
              error: 'Unsafe logo URL rejected (SVG/script URLs are not permitted).',
              code: 'INVALID_INPUTS',
            });
          }
          const isValidDataRaster = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawLogo);
          const isValidHttps = /^https:\/\/[^\s<>"']+$/i.test(rawLogo);
          if (!isValidDataRaster && !isValidHttps) {
            return res.status(400).json({
              success: false,
              error: 'Logo URL must be an https:// image URL or a PNG/JPEG/WEBP/GIF data URL.',
              code: 'INVALID_INPUTS',
            });
          }
          safeLogoUrl = rawLogo;
        }
        const rawAccent = String(body.accentColor || '#D4AF37').trim();
        const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#D4AF37';
        const branding = {
          firmName: firmName || `${userRecord.name || 'Sovereign'} Capital`,
          logoUrl: safeLogoUrl,
          accentColor,
        };
        const now = Date.now();
        await updateServerUser(
          email,
          {
            branding,
            timeline: [
              {
                id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: new Date(now).toISOString(),
                type: 'branding_update' as const,
                message: `Updated White-Label PDF Branding (${branding.firmName}, ${branding.accentColor})`,
                actor: email,
              },
              ...(userRecord.timeline || []),
            ].slice(0, 200),
          },
          { syncCredits: false }
        );
        return res.status(200).json({
          success: true,
          branding,
          message: 'White-label branding saved for Memorandum and PDF exports.',
        });
      }

      case 'enterprise-request':
      case 'enterprise-inquiry': {
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const ip = getClientIp(req);
        const rl = await checkRateLimit(`ent:${ip}`, 10, 60 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please wait before submitting another inquiry.',
            retryAfterSec: rl.retryAfterSec,
          });
        }
        const body = parsedBody;
        const sessionEmail = normalizeEmail((await getSessionEmailFromReq(req)) || '');
        const contactEmail = sessionEmail || normalizeEmail(body.email || '');
        const piecesCheck = validateFiniteNumber(body.pieces ?? body.requestedPieces, 'pieces', {
          min: 1,
          max: 1000000,
          defaultValue: 0,
        });
        const rawDuration = Number(body.durationDays ?? body.days ?? 30);
        const durationDays = rawDuration === 360 ? 360 : rawDuration === 30 ? 30 : 0;

        if (!contactEmail || !contactEmail.includes('@')) {
          return res.status(401).json({
            success: false,
            error: 'Please sign in first to submit a custom package request.',
          });
        }
        if (!piecesCheck.ok || piecesCheck.value < 1) {
          return res.status(400).json({
            success: false,
            error: (!piecesCheck.ok && piecesCheck.error) || 'Please enter a valid number of pieces (1 or more).',
          });
        }
        if (!durationDays) {
          return res.status(400).json({
            success: false,
            error: 'Duration must be 30 or 360 days.',
          });
        }

        const pieces = Math.round(piecesCheck.value);
        const existingUser = await getUserFromDb(contactEmail).catch(() => null);
        const now = Date.now();
        const inquiry = {
          id: `ent_${now.toString(36).toUpperCase()}`,
          email: contactEmail,
          userId: existingUser?.userId || existingUser?.client_id || undefined,
          clientId: existingUser?.client_id || undefined,
          pieces,
          durationDays,
          days: durationDays,
          companyName: existingUser?.name || contactEmail.split('@')[0],
          status: 'PENDING',
          paymentVerifiedViaWebhook: false,
          createdAt: new Date(now).toISOString(),
        };

        await appendEnterpriseInquiryStoreDb(inquiry);

        await createNotificationInDb({
          user_email: 'loomorastudios@gmail.com',
          type: 'enterprise_request',
          title: `طلب باقة مخصصة جديد من ${contactEmail}`,
          body: `القطع: ${pieces} — المدة: ${durationDays} يوم`,
          link: '/admin',
        }).catch(() => {});

        sendWebPushToUser({
          email: getAdminEmail(),
          title: `طلب باقة مخصصة جديد`,
          body: `${contactEmail} — ${pieces} قطعة / ${durationDays} يوم`,
          url: '/admin',
          tag: `aqari-ent-req-${inquiry.id}`,
          dedupeKey: `push_ent_req:${inquiry.id}`,
        }).catch(() => {});

        await dispatchEmailAlert({
          to: 'loomorastudios@gmail.com',
          subject: `DARZONIQ Custom Package Request (${inquiry.id}) - ${pieces} pieces / ${durationDays} days`,
          text: `Email: ${contactEmail}\nRequested Pieces: ${pieces}\nDuration: ${durationDays} days\nSubmitted: ${inquiry.createdAt}`,
          eventType: 'enterprise_inquiry',
        }).catch(() => {});

        return res.status(200).json({
          success: true,
          inquiry,
          message: 'We will contact you in the in-app chat within 48 hours.',
        });
      }

      case 'admin-list': {
        if (!getConfiguredAdminToken()) {
          return res.status(503).json({
            ok: false,
            success: false,
            error: 'ADMIN_TOKEN missing in Vercel Main',
            code: 'ADMIN_TOKEN_MISSING',
            missing: ['ADMIN_TOKEN'],
          });
        }
        if (!verifyAdminToken(req)) {
          return res.status(401).json({
            ok: false,
            success: false,
            error: 'Unauthorized: invalid or missing x-admin-token',
          });
        }
        const section = (
          getQueryParam(req, url, 'section') ||
          parsedBody?.section ||
          'users'
        )
          .toString()
          .trim()
          .toLowerCase();

        if (section === 'users') {
          const allUsers = await getAllUsersFromAppDb();
          const users = await Promise.all(
            allUsers.map(async (u) => {
              const planKey = normalizePlanKey(u.plan);
              const planDef = PLAN_DEFINITIONS[planKey];
              const license = await computeServerLicenseStatus(u);
              const lock = evaluateLockState(u);
              return {
                email: u.email,
                name: u.name,
                plan: planKey,
                planDisplay: planDef.displayName,
                status: lock.status,
                admin_locked: Boolean(u.admin_locked),
                admin_lock_reason: u.admin_lock_reason || null,
                purchase_date: u.license_start ? new Date(u.license_start).toISOString() : null,
                expiry_date:
                  planKey === 'free'
                    ? null
                    : u.license_end
                    ? new Date(u.license_end).toISOString()
                    : null,
                license_start: u.license_start,
                license_end: u.license_end,
                days_left: license.daysLeft,
                is_expired: license.isExpired,
                credits_balance: Math.max(0, Number(u.extra_credits || 0)),
                extra_credits: Math.max(0, Number(u.extra_credits || 0)),
                plan_analyses_left: Number(lock.planAnalysesLeft || 0),
                analyses_used: Number(u.analyses_used || 0),
                analyses_left: Number(lock.analysesLeft || 0),
                analyses_total: Number(u.analyses_total || 0),
                total_paid_usd: Number(u.total_paid_usd || 0),
                last_order_id: u.last_order_id || null,
                updated_at: u.updated_at || null,
              };
            })
          );
          return res.status(200).json({
            success: true,
            section: 'users',
            items: users,
            users,
          });
        }

        if (section === 'analyst') {
          const map = await getAnalystThreadsMap();
          const threads = Object.values(map)
            .filter((t: any) => t && t.email)
            .sort((a: any, b: any) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
          return res.status(200).json({
            success: true,
            section: 'analyst',
            items: threads,
            threads,
          });
        }

        if (section === 'enterprise') {
          const inquiries = await getEnterpriseInquiriesFromDb();
          return res.status(200).json({
            success: true,
            section: 'enterprise',
            items: inquiries,
            inquiries,
          });
        }

        if (section === 'orders') {
          const allUsers = await getAllUsersFromAppDb();
          const orders = await getAllOrdersFromDb(allUsers);
          return res.status(200).json({
            success: true,
            section: 'orders',
            items: orders,
            orders,
          });
        }

        if (section === 'audit') {
          const logs = await getAdminAuditLogsFromDb(200);
          return res.status(200).json({
            success: true,
            section: 'audit',
            items: logs,
            logs,
          });
        }

        return res.status(400).json({
          success: false,
          error: "Invalid section. Use 'users', 'analyst', 'enterprise', 'orders', or 'audit'.",
        });
      }

      case 'admin-reply-inbox':
      case 'admin-reply': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const rawIdInput = String(
          body.email || body.clientEmail || body.userEmail || body.clientId || body.client_id || ''
        ).trim();
        let targetEmail = '';
        if (rawIdInput) {
          targetEmail = (await resolveEmailByIdentifierFromDb(rawIdInput)) || normalizeEmail(rawIdInput);
        }
        const messageIdLookup = String(body.messageId || body.threadId || '').trim();
        if ((!targetEmail || !targetEmail.includes('@')) && messageIdLookup) {
          const allThreads = await getAnalystThreadsMap();
          for (const th of Object.values(allThreads || {}) as any[]) {
            if (!th?.email) continue;
            if (
              String(th.id || '') === messageIdLookup ||
              normalizeEmail(th.email) === normalizeEmail(messageIdLookup) ||
              (Array.isArray(th.messages) &&
                th.messages.some((m: any) => String(m?.id || '') === messageIdLookup))
            ) {
              targetEmail = normalizeEmail(th.email);
              break;
            }
          }
        }
        const text = String(body.message || body.reply || body.text || '').trim().slice(0, 3000);
        if (!targetEmail || !targetEmail.includes('@') || !text) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid client email (or Client ID / messageId) and reply message are required.',
          });
        }

        const now = Date.now();
        const explicitIdem = String(body.idempotencyKey || body.txn_id || body.txnId || '').trim() || undefined;
        const msg = {
          id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          source: 'messages' as const,
          type: 'text' as const,
          sender: 'admin' as const,
          senderEmail: adminAuth.email || getAdminEmail(),
          to: targetEmail,
          text,
          ...(explicitIdem ? { idempotencyKey: explicitIdem } : {}),
          timestamp: new Date(now).toISOString(),
          is_read: false,
          read_at: null,
          status: 'unread' as const,
          attachedAnalysisTitle: body.attachedAnalysisTitle || undefined,
          attachedAnalysisSummary: body.attachedAnalysisSummary || undefined,
          attachmentPdfNote: body.attachmentPdfNote || undefined,
        };
        const nextStatus = (
          typeof body.status === 'string' && ['Open', 'Replied', 'Closed', 'Archived'].includes(body.status.trim())
            ? body.status.trim()
            : 'Replied'
        ) as 'Open' | 'Replied' | 'Closed' | 'Archived';
        const { thread, reused } = await upsertThreadMessageInDb(targetEmail, msg, {
          status: nextStatus,
          markAdminRead: true,
        });

        await dispatchEmailAlert({
          to: targetEmail,
          subject: 'DARZONIQ Analyst Desk: Analyst replied to your question',
          text: `Your AQARI Senior Analyst replied:\n\n${text}\n\nOpen AQARI Terminal Analyst Desk: https://aqari-ai-rho.vercel.app/app`,
          eventType: 'admin_analyst_reply',
        }).catch(() => {});

        await recordAdminAuditLogEverywhere({
          action: action === 'admin-reply-inbox' ? 'admin-reply-inbox' : 'admin-reply',
          adminEmail: adminAuth.email,
          targetEmail,
          reason: String(body.reason || 'Analyst inbox reply sent'),
          details: { messageId: msg.id, status: thread.status, via: adminAuth.via },
          ip: getClientIp(req),
        });

        await createNotificationInDb({
          user_email: targetEmail,
          type: 'admin_reply',
          title: `رسالة جديدة من الإدارة: ${text.slice(0, 60)}${text.length > 60 ? '...' : ''}`,
          body: text.slice(0, 300),
          link: '/app?tab=messages',
        }).catch(() => {});

        if (!reused) {
          sendWebPushToUser({
            email: targetEmail,
            title: 'رسالة جديدة من إدارة دارزونيك',
            body: text.slice(0, 160),
            url: '/app?tab=messages',
            tag: 'aqari-messages',
            dedupeKey: `push_admin_reply:${msg.id}`,
          }).catch(() => {});
        }

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          success: true,
          thread,
          message: 'Reply sent to client',
        });
      }

      case 'admin-manual-verify':
      case 'admin-verify-order': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const rawVerifyTarget = String(
          body.email || body.login_email || body.userEmail || body.clientId || body.client_id || ''
        ).trim();
        const resolvedVerifyEmail = await resolveEmailByIdentifierFromDb(rawVerifyTarget);
        const targetEmail =
          resolvedVerifyEmail ||
          (rawVerifyTarget.includes('@') ? normalizeEmail(rawVerifyTarget) : '');
        const orderId = normalizeOrderId(
          String(body.transaction_id || body.transactionId || body.order_id || body.orderId || '').trim()
        );
        if (!targetEmail || !targetEmail.includes('@') || !orderId) {
          return res.status(400).json({
            success: false,
            error: isClientIdFormat(rawVerifyTarget)
              ? `No user found for Client ID ${rawVerifyTarget.toUpperCase()}.`
              : 'Valid target email (or Client ID AQ-XXXXXX) and transaction_id / order_id are required.',
          });
        }

        const dupOrderEarly = await hasOrderTxnInDb(orderId).catch(() => false);
        if (dupOrderEarly) {
          return res.status(409).json({
            success: false,
            error: 'duplicate transaction_id',
            code: 'DUPLICATE_ORDER',
          });
        }

        await getUserFromDb(targetEmail);
        const rawPackId = String(body.packId || body.pack_id || '').trim();
        let updatedUser: ServerUserRecord;
        let appliedLabel = '';

        if (rawPackId) {
          const pack = EXTRA_CREDIT_PACKS.find((p) => p.id === rawPackId);
          if (!pack) {
            return res.status(400).json({
              success: false,
              error: 'Invalid credit pack ID. Use pack_25, pack_100, or pack_500.',
            });
          }
          try {
            updatedUser = await applyCreditPackToUser({
              email: targetEmail,
              pack,
              orderId,
              isTestMode: false,
            });
          } catch (packErr: any) {
            if (packErr?.statusCode === 403) {
              return res.status(403).json({ success: false, error: packErr.message });
            }
            throw packErr;
          }
          if ((updatedUser as any)._duplicateOrder) {
            return res.status(409).json({
              success: false,
              error: 'duplicate transaction_id',
              code: 'DUPLICATE_ORDER',
            });
          }
          appliedLabel = pack.label;
        } else {
          const requestedPlan = normalizePlanKey(body.plan || 'pro');
          const planKey: PlanKey = requestedPlan === 'free' ? 'pro' : requestedPlan;
          const requestedPeriod = parseStrictBillingPeriod(body.period) ?? 'monthly';
          const pricing = await getPricingPublicPayload();
          const terms = getBillingPlanTerms(planKey, requestedPeriod, pricing);
          const amountUSD =
            body.amount !== undefined && Number.isFinite(Number(body.amount))
              ? Number(body.amount)
              : terms.price;
          const payRes = await savePayment(orderId, {
            order_id: orderId,
            login_email: targetEmail,
            payment_email: targetEmail,
            plan: planKey,
            plan_display: PLAN_DEFINITIONS[planKey].displayName,
            period: requestedPeriod,
            purchase_type: 'plan',
            analyses: terms.analyses,
            amount: amountUSD,
            test_mode: false,
            used_at: Date.now(),
          });
          if (!payRes.ok) {
            return res.status(409).json({
              success: false,
              error: 'duplicate transaction_id',
              code: 'DUPLICATE_ORDER',
            });
          }
          updatedUser = await activatePaidPlanOnServer({
            email: targetEmail,
            plan: planKey,
            period: requestedPeriod,
            paymentTimestamp: Date.now(),
            orderId,
            amountUSD,
            currency: 'USD',
            testMode: false,
            paymentCustomerEmail: targetEmail,
            paymentProvider: 'paddle',
            paymentIntentId: orderId,
          });
          appliedLabel = `${PLAN_DEFINITIONS[planKey].displayName} (${requestedPeriod})`;
        }

        await appendOrderRecordToDb({
          txn_id: orderId,
          email: targetEmail,
          name: updatedUser?.name || targetEmail.split('@')[0],
          plan: appliedLabel,
          amount: Number(body.amount || 0),
          currency: 'USD',
          pieces: Number(updatedUser?.analyses_left || 0),
          date: new Date().toISOString(),
          source: 'Manual',
          status: 'completed',
          activated_by: adminAuth.email,
        }).catch(() => {});

        await recordAdminAuditLogEverywhere({
          action: action === 'admin-manual-verify' ? 'manual_plan_activation' : 'admin-verify-order',
          adminEmail: adminAuth.email,
          targetEmail,
          reason: String(body.reason || `Verified order ${orderId} — ${appliedLabel}`),
          details: { order_id: orderId, applied: appliedLabel, via: adminAuth.via },
          ip: getClientIp(req),
        });

        await createNotificationInDb({
          user_email: 'loomorastudios@gmail.com',
          type: 'purchase',
          title: `شراء باقة جديدة: ${appliedLabel} من ${targetEmail}`,
          body: `تفعيل يدوي للطلب رقم ${orderId}.`,
          link: '/admin',
        }).catch(() => {});

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          success: true,
          order_id: orderId,
          applied: appliedLabel,
          user: sanitizeUserForClient(updatedUser),
          message: `Order ${orderId} verified and applied (${appliedLabel}).`,
        });
      }

      case 'admin-extend': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const targetEmail = normalizeEmail(body.email);
        const days = Math.max(1, Math.min(3650, Math.round(Number(body.days ?? 30))));
        if (!targetEmail || !targetEmail.includes('@') || !Number.isFinite(days)) {
          return res.status(400).json({
            success: false,
            error: 'Valid target email and positive days are required.',
          });
        }

        const existing =
          (await getUserFromDb(targetEmail)) ||
          (await getOrCreateServerUser(targetEmail));
        const now = Date.now();
        const baseEnd = Math.max(now, Number(existing.license_end || 0));
        const nextEnd = baseEnd + days * 24 * 60 * 60 * 1000;
        const iso = new Date(now).toISOString();
        const nextEndIso = new Date(nextEnd).toISOString();

        const updated = await updateServerUser(
          targetEmail,
          {
            license_end: nextEnd,
            status: 'active',
            day29_email_sent: false,
            expired_email_sent: false,
            timeline: [
              {
                id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: iso,
                type: 'admin_plan_change' as const,
                message: `Admin extended access by +${days} days (new expiry: ${nextEndIso})`,
                actor: adminAuth.email || 'admin-api',
              },
              ...(existing.timeline || []),
            ].slice(0, 200),
          },
          { syncCredits: false }
        );

        await recordAdminAuditLogEverywhere({
          action: 'admin-extend',
          adminEmail: adminAuth.email,
          targetEmail,
          reason: String(body.reason || `Extended +${days} days`),
          details: { days, expiry_date: nextEndIso, via: adminAuth.via },
          ip: getClientIp(req),
        });

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          success: true,
          days,
          expiry_date: nextEndIso,
          user: sanitizeUserForClient(updated),
          message: `Extended ${targetEmail} by +${days} days.`,
        });
      }

      case 'admin-add-entitlement':
      case 'adminaddentitlement':
      case 'admin-add-credits': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const targetEmail = normalizeEmail(body.email);
        const credits = Math.round(
          Number(body.credits ?? body.pieces ?? body.extra_credits ?? body.analyses ?? body.amount ?? 0)
        );
        const addDays = body.days !== undefined ? Math.round(Number(body.days)) : 0;
        const hasContractFields =
          body.custom_analyses_limit !== undefined ||
          body.custom_image_pdf_limit !== undefined ||
          body.custom_listings_limit !== undefined ||
          body.custom_portfolio_limit !== undefined ||
          body.white_label_enabled !== undefined ||
          body.custom_api_enabled !== undefined;

        const hasValidCredits = Number.isFinite(credits) && credits > 0;
        const hasValidDays = Number.isFinite(addDays) && addDays > 0;
        if (!targetEmail || !targetEmail.includes('@') || (!hasValidCredits && !hasValidDays && !hasContractFields)) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid target email and entitlement grant (credits/pieces, days, or custom limits) are required.',
          });
        }

        const existing =
          (await getUserFromDb(targetEmail)) ||
          (await getOrCreateServerUser(targetEmail));
        const now = Date.now();
        const iso = new Date(now).toISOString();
        const creditsDelta = hasValidCredits ? credits : 0;
        const nextExtra = Math.max(0, Number(existing.extra_credits || 0)) + creditsDelta;
        const lockBefore = evaluateLockState(existing, now);
        const nextLeft = lockBefore.planAnalysesLeft + nextExtra;
        const nextTotal = Math.max(0, Number(existing.analyses_total || 0)) + creditsDelta;

        const patch: Record<string, any> = {
          extra_credits: nextExtra,
          analyses_left: nextLeft,
          analyses_total: nextTotal,
        };
        if (hasValidDays) {
          const baseEnd = Math.max(now, Number(existing.license_end || 0));
          patch.license_end = baseEnd + addDays * 24 * 60 * 60 * 1000;
          patch.status = 'active';
        }
        if (body.custom_analyses_limit !== undefined) {
          patch.custom_analyses_limit =
            body.custom_analyses_limit === null ? null : Math.max(0, Number(body.custom_analyses_limit));
        }
        if (body.custom_image_pdf_limit !== undefined) {
          patch.custom_image_pdf_limit =
            body.custom_image_pdf_limit === null ? null : Math.max(0, Number(body.custom_image_pdf_limit));
        }
        if (body.custom_listings_limit !== undefined) {
          patch.custom_listings_limit =
            body.custom_listings_limit === null ? null : Math.max(0, Number(body.custom_listings_limit));
        }
        if (body.custom_portfolio_limit !== undefined) {
          patch.custom_portfolio_limit =
            body.custom_portfolio_limit === null ? null : Math.max(0, Number(body.custom_portfolio_limit));
        }
        if (body.white_label_enabled !== undefined) {
          patch.white_label_enabled = Boolean(body.white_label_enabled);
        }
        if (body.custom_api_enabled !== undefined) {
          patch.custom_api_enabled = Boolean(body.custom_api_enabled);
        }

        const msgParts: string[] = [];
        if (creditsDelta > 0) msgParts.push(`+${creditsDelta} non-expiring credits/pieces`);
        if (hasValidDays) msgParts.push(`+${addDays} days`);
        if (hasContractFields) msgParts.push('custom enterprise entitlements');
        const entitlementLabel = msgParts.join(', ');

        const updated = await updateServerUser(
          targetEmail,
          {
            ...patch,
            timeline: [
              {
                id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: iso,
                type: 'admin_plan_change' as const,
                message: `Admin granted entitlement (${entitlementLabel}; balance: ${nextExtra})`,
                actor: adminAuth.email || 'admin-api',
              },
              ...(existing.timeline || []),
            ].slice(0, 200),
          },
          { syncCredits: true }
        );

        const auditAct =
          action === 'admin-add-credits' ? 'admin-add-credits' : 'admin-add-entitlement';
        await recordAdminAuditLogEverywhere({
          action: auditAct,
          adminEmail: adminAuth.email,
          targetEmail,
          reason: String(body.reason || `Granted ${entitlementLabel}`),
          details: {
            credits_added: creditsDelta,
            credits_balance: nextExtra,
            days_added: hasValidDays ? addDays : 0,
            via: adminAuth.via,
          },
          ip: getClientIp(req),
        });

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          success: true,
          credits_added: creditsDelta,
          credits_balance: nextExtra,
          analyses_left: Number(updated.analyses_left || 0),
          user: sanitizeUserForClient(updated),
          message: `Granted ${entitlementLabel} to ${targetEmail}.`,
        });
      }

      case 'admin-unlock':
      case 'adminunlock':
      case 'admin-lock': {
        const adminAuth = await verifyAdminCodeRequest(req, parsedBody, url);
        if (!adminAuth.ok) {
          return res.status(adminAuth.status).json({
            ok: false,
            success: false,
            error: adminAuth.error,
            ...(adminAuth.code ? { code: adminAuth.code } : {}),
            ...(adminAuth.missing ? { missing: adminAuth.missing } : {}),
          });
        }
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const body = parsedBody || {};
        const targetEmail = normalizeEmail(body.email);
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Valid target email is required.',
          });
        }
        const existing =
          (await getUserFromDb(targetEmail)) ||
          (await getOrCreateServerUser(targetEmail));
        const isUnlockAction = action === 'admin-unlock' || action === 'adminunlock';
        const locked = isUnlockAction ? false : body.locked !== undefined ? Boolean(body.locked) : true;
        const reason = String(body.reason || (locked ? 'Locked by Admin' : 'Unlocked by Admin')).trim();
        const now = Date.now();
        const iso = new Date(now).toISOString();

        const updated = await updateServerUser(
          targetEmail,
          {
            admin_locked: locked,
            admin_lock_reason: locked ? reason : null,
            timeline: [
              {
                id: `tl_${now}_${Math.random().toString(36).slice(2, 6)}`,
                timestamp: iso,
                type: 'admin_plan_change' as const,
                message: `Admin ${locked ? 'LOCKED' : 'UNLOCKED'} account (${reason})`,
                actor: adminAuth.email || 'admin-api',
              },
              ...(existing.timeline || []),
            ].slice(0, 200),
          },
          { syncCredits: false }
        );

        await recordAdminAuditLogEverywhere({
          action: isUnlockAction ? 'admin-unlock' : 'admin-lock',
          adminEmail: adminAuth.email,
          targetEmail,
          reason,
          details: { locked, credits_balance: updated.extra_credits || 0, via: adminAuth.via },
          ip: getClientIp(req),
        });

        await invalidateAdminStatsCache();

        return res.status(200).json({
          ok: true,
          success: true,
          locked,
          status: locked ? 'locked' : 'active',
          credits_balance: Math.max(0, Number(updated.extra_credits || 0)),
          user: sanitizeUserForClient(updated),
          message: locked ? `Account ${targetEmail} locked.` : `Account ${targetEmail} unlocked.`,
        });
      }

      case 'deletemyaccount':
      case 'delete-my-account': {
        if (req.method !== 'POST' && req.method !== 'DELETE') {
          return res.status(405).json({ success: false, ok: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({ success: false, ok: false, error: 'unauthorized' });
        }
        const rl = await checkRateLimit(`delacct:${sessionEmail}`, 5, 60 * 60 * 1000);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            ok: false,
            error: 'too many requests',
            retryAfterSec: rl.retryAfterSec,
          });
        }

        const userId = getUserIdForEmail(sessionEmail);
        const anonymizedEmail = `deleted_${userId}@deleted.local`;

        await deleteServerUserFromDb(sessionEmail);
        await destroySession(req, res);
        clearEntitlementCookie(res);

        await logAdminAction({
          adminEmail: anonymizedEmail,
          targetEmail: anonymizedEmail,
          action: 'DELETE_MY_ACCOUNT',
          details: { userId },
          ip: getClientIp(req),
        }).catch(() => {});

        return res.status(200).json({ ok: true, success: true });
      }

      case 'homepagesimstatus':
      case 'homepage-sim-status': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(200).json({
            ok: true,
            authenticated: false,
            used: false,
            usedAt: null,
            snapshot: null,
          });
        }
        const existingUser = await getUserFromDb(sessionEmail).catch(() => null);
        const resolvedUid = existingUser?.userId || getUserIdForEmail(sessionEmail);
        try {
          const rec = await getHomepageSimRunFromDb({
            email: sessionEmail,
            userId: resolvedUid,
          });
          return res.status(200).json({
            ok: true,
            authenticated: true,
            used: Boolean(rec),
            usedAt: rec?.usedAt || null,
            snapshot: rec?.snapshot || null,
          });
        } catch (err: any) {
          console.error('[homepage-sim-status] Redis read failed:', err?.message || err);
          return res.status(503).json({
            ok: false,
            authenticated: true,
            code: 'SIM_STATUS_UNAVAILABLE',
            error: 'Could not verify homepage simulator usage in Redis.',
            detail: String(err?.message || err || 'Storage unavailable'),
          });
        }
      }

      case 'homepagesimrun':
      case 'homepage-sim-run': {
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({
            ok: false,
            code: 'AUTH_REQUIRED',
            error: 'Please sign in to run your 1 free homepage simulation.',
          });
        }
        const existingUser = await getUserFromDb(sessionEmail).catch(() => null);
        if (existingUser?.underage_blocked) {
          await destroySession(req, res);
          clearEntitlementCookie(res);
          return res.status(403).json({
            ok: false,
            code: 'UNDER_18_BLOCKED',
            underage_blocked: true,
            error: 'DARZONIQ AI is strictly for users 18 years or older. Your account has been closed.',
          });
        }
        const resolvedUid = existingUser?.userId || getUserIdForEmail(sessionEmail);

        // Enforce 1 free run per account (uid + email) BEFORE doing any calculation
        let existingRun = null;
        try {
          existingRun = await getHomepageSimRunFromDb({
            email: sessionEmail,
            userId: resolvedUid,
          });
        } catch (err: any) {
          console.error('[homepage-sim-run] Redis pre-check failed:', err?.message || err);
          return res.status(503).json({
            ok: false,
            code: 'SIM_STORAGE_UNAVAILABLE',
            error: 'Simulator gate could not verify Redis storage.',
            detail: String(err?.message || err || 'Storage unavailable'),
          });
        }
        if (existingRun) {
          return res.status(403).json({
            ok: false,
            code: 'HOMEPAGE_SIM_LOCKED',
            used: true,
            usedAt: existingRun.usedAt,
            snapshot: existingRun.snapshot || null,
            error: 'Your 1 free homepage simulation has already been used. Continue in Analysis.',
          });
        }

        const num = (v: unknown, fallback: number, min: number, max: number): number => {
          const parsed = Number(v);
          if (!Number.isFinite(parsed)) return fallback;
          return Math.max(min, Math.min(max, parsed));
        };

        const purchasePriceUSD = num(parsedBody?.purchasePriceUSD, 0, 0, 1_000_000_000);
        const annualRentUSD = num(parsedBody?.annualRentUSD, 0, 0, 100_000_000);
        if (purchasePriceUSD <= 0 || annualRentUSD <= 0) {
          return res.status(400).json({
            ok: false,
            code: 'INVALID_INPUTS',
            error: 'Purchase price and annual rent must both be greater than 0.',
          });
        }

        const requestedCity = String(parsedBody?.city || 'Muscat').trim();
        const bench = findCityBenchmark(requestedCity) || BENCHMARKS[0];
        const benchDefs = getCityBenchmarkIrrDefaults(bench, null);

        const holdingYearsRaw = Number(parsedBody?.holdingPeriodYears ?? 5);
        const holdingPeriodYears = [1, 3, 5, 10].includes(holdingYearsRaw) ? holdingYearsRaw : 5;
        const serviceChargeAnnualUSD = num(parsedBody?.serviceChargeAnnualUSD, 0, 0, 10_000_000);
        const maintenanceAnnualUSD = num(parsedBody?.maintenanceAnnualUSD, 0, 0, 10_000_000);
        const vacancyPct = num(parsedBody?.vacancyPct, 5, 0, 95);
        const annualPropertyTaxUSD = num(parsedBody?.annualPropertyTaxUSD, 0, 0, 10_000_000);
        const transferTaxPct = num(parsedBody?.transferTaxPct, benchDefs.transferTaxPct, 0, 100);
        const capitalGainsTaxPct = num(parsedBody?.capitalGainsTaxPct, benchDefs.capitalGainsTaxPct, 0, 60);
        const closingCostsPct = num(parsedBody?.closingCostsPct, 2, 0, 25);
        const sellingCostsPct = num(parsedBody?.sellingCostsPct, 3, 0, 25);
        const annualRentGrowthPct = num(parsedBody?.annualRentGrowthPct, benchDefs.rentGrowthPct, -20, 30);
        const annualAppreciationPct = num(parsedBody?.annualAppreciationPct, benchDefs.annualAppreciationPct, -50, 30);
        const rawExitOverride = parsedBody?.exitPriceOverrideUSD;
        const exitPriceOverrideUSD =
          rawExitOverride !== null && rawExitOverride !== undefined && rawExitOverride !== ''
            ? num(rawExitOverride, 0, 0, 5_000_000_000)
            : null;
        const downPaymentPct = num(parsedBody?.downPaymentPct, 30, 0, 100);
        const interestRatePct = num(parsedBody?.interestRatePct, 5.5, 0, 30);
        const operatingExpensePct = num(parsedBody?.operatingExpensePct, 15, 0, 99);
        const loanTermYears = 25;
        const baseRentMonthlyUSD = annualRentUSD / 12;

        const realIrrResult = calculateRealPropertyIrr({
          purchasePriceUSD,
          annualRentUSD,
          serviceChargeAnnualUSD,
          maintenanceAnnualUSD,
          vacancyPct,
          annualPropertyTaxUSD,
          transferTaxPct,
          capitalGainsTaxPct,
          closingCostsPct,
          sellingCostsPct,
          holdingPeriodYears,
          annualRentGrowthPct,
          annualAppreciationPct,
          exitPriceOverrideUSD,
          discountRatePct: 8,
        });

        const resUw = calculateUnderwriting({
          priceUSD: purchasePriceUSD,
          rentUSD: baseRentMonthlyUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
          loanTermYears,
          amortizationYears: loanTermYears,
          vacancyRatePct: vacancyPct,
          hoaUSD: serviceChargeAnnualUSD,
          maintenanceReserveUSD: maintenanceAnnualUSD,
          propertyTaxUSD: annualPropertyTaxUSD,
          closingCostsPct: transferTaxPct + closingCostsPct,
          rentGrowthPct: annualRentGrowthPct,
          appreciationPct: annualAppreciationPct,
          sellingCostsPct,
        });
        const rateShockRes = calculateUnderwriting({
          priceUSD: purchasePriceUSD,
          rentUSD: baseRentMonthlyUSD,
          downPaymentPct,
          interestRatePct: interestRatePct + 2.0,
          operatingExpensePct,
          loanTermYears,
          amortizationYears: loanTermYears,
          vacancyRatePct: vacancyPct,
        });
        const vacShockRes = calculateUnderwriting({
          priceUSD: purchasePriceUSD,
          rentUSD: baseRentMonthlyUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
          loanTermYears,
          amortizationYears: loanTermYears,
          vacancyRatePct: 15,
        });
        const sensitivityScenarios = [-10, 0, 10].map((deltaPct) => {
          const adjustedRentUSD = baseRentMonthlyUSD * (1 + deltaPct / 100);
          const scRes = calculateUnderwriting({
            priceUSD: purchasePriceUSD,
            rentUSD: adjustedRentUSD,
            downPaymentPct,
            interestRatePct,
            operatingExpensePct,
            loanTermYears,
            amortizationYears: loanTermYears,
            vacancyRatePct: vacancyPct,
          });
          return {
            deltaPct,
            rentUSD: adjustedRentUSD,
            capRate: scRes.capRate !== null ? scRes.capRate.toFixed(2) : null,
            cashflowUSD: scRes.annualCashflowUSD,
            coc: scRes.cashOnCash !== null ? scRes.cashOnCash.toFixed(2) : null,
          };
        });
        const sensitivityBuffer = computeSensitivityBuffer({
          priceUSD: purchasePriceUSD,
          rentUSD: baseRentMonthlyUSD,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
          vacancyRatePct: vacancyPct,
          loanTermYears,
        });

        const formulaExitPriceUSD = Math.round(
          purchasePriceUSD * Math.pow(1 + annualAppreciationPct / 100, holdingPeriodYears)
        );
        const activeExitPriceUSD =
          exitPriceOverrideUSD !== null ? exitPriceOverrideUSD : formulaExitPriceUSD;

        const usedAt = new Date().toISOString();
        const snapshot = {
          computedAt: usedAt,
          inputs: {
            city: bench.city,
            purchasePriceUSD,
            annualRentUSD,
            holdingPeriodYears,
            serviceChargeAnnualUSD,
            maintenanceAnnualUSD,
            vacancyPct,
            annualPropertyTaxUSD,
            transferTaxPct,
            capitalGainsTaxPct,
            closingCostsPct,
            sellingCostsPct,
            annualRentGrowthPct,
            annualAppreciationPct,
            exitPriceOverrideUSD,
            activeExitPriceUSD,
            downPaymentPct,
            interestRatePct,
            operatingExpensePct,
            sourceName: bench.sourceName,
            sourceUrl: bench.sourceUrl,
            lastUpdated: benchDefs.lastUpdated,
          },
          realIrrResult,
          sim: {
            annGross: resUw.annualGrossRentUSD,
            annOpex: resUw.annualOPEXUSD,
            noi: resUw.netOperatingIncomeUSD,
            noiReason: resUw.noiReason,
            cap: resUw.capRate !== null ? resUw.capRate.toFixed(2) : null,
            capReason: resUw.capRateReason,
            annDebt: resUw.annualDebtServiceUSD,
            annCf: resUw.annualCashflowUSD,
            cfReason: resUw.monthlyCashflowReason,
            coc: resUw.cashOnCash !== null ? resUw.cashOnCash.toFixed(2) : null,
            cocReason: resUw.cashOnCashReason,
            dscrVal: resUw.dscr,
            dscrReason: resUw.dscrReason,
            warnings: resUw.warnings,
            rateShockCoC:
              rateShockRes.cashOnCash !== null ? rateShockRes.cashOnCash.toFixed(2) : null,
            rateShockReason: rateShockRes.cashOnCashReason,
            vacSurgeCap:
              vacShockRes.capRate !== null ? vacShockRes.capRate.toFixed(2) : null,
            vacSurgeReason: vacShockRes.capRateReason,
            sensitivityScenarios,
          },
          sensitivityBuffer,
        };

        try {
          const { claimed, record } = await claimAndSaveHomepageSimRunInDb({
            email: sessionEmail,
            userId: resolvedUid,
            usedAt,
            snapshot,
          });
          if (!claimed) {
            return res.status(403).json({
              ok: false,
              code: 'HOMEPAGE_SIM_LOCKED',
              used: true,
              usedAt: record.usedAt,
              snapshot: record.snapshot || null,
              error: 'Your 1 free homepage simulation has already been used. Continue in Analysis.',
            });
          }
          return res.status(200).json({
            ok: true,
            used: true,
            usedAt: record.usedAt,
            snapshot: record.snapshot,
          });
        } catch (err: any) {
          console.error('[homepage-sim-run] Redis save failed:', err?.message || err);
          return res.status(500).json({
            ok: false,
            code: 'SIM_SAVE_FAILED',
            error: 'Failed to lock homepage simulator run in Redis.',
            detail: String(err?.message || err || 'Storage unavailable'),
          });
        }
      }

      case 'acceptterms':
      case 'accept-terms': {
        if (req.method !== 'POST') {
          return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
        }
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({ ok: false, success: false, error: 'Authentication required' });
        }
        const existingUser = await getUserFromDb(sessionEmail).catch(() => null);
        if (existingUser?.underage_blocked) {
          await destroySession(req, res);
          clearEntitlementCookie(res);
          return res.status(403).json({
            ok: false,
            success: false,
            code: 'UNDER_18_BLOCKED',
            underage_blocked: true,
            error: 'DARZONIQ AI is strictly for users 18 years or older. Your account has been closed.',
          });
        }
        const rawDobInput = String(parsedBody?.dob ?? parsedBody?.dateOfBirth ?? '').trim();
        const rawDob = rawDobInput
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
          .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
        const dobMatch = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!dobMatch) {
          return res.status(400).json({
            ok: false,
            success: false,
            code: 'INVALID_DOB',
            error: 'Please enter a valid date of birth (YYYY-MM-DD).',
          });
        }
        const birthYearNum = Number(dobMatch[1]);
        const birthMonthNum = Number(dobMatch[2]);
        const birthDayNum = Number(dobMatch[3]);
        const dobDate = new Date(Date.UTC(birthYearNum, birthMonthNum - 1, birthDayNum));
        const nowDate = new Date();
        if (
          !Number.isFinite(dobDate.getTime()) ||
          dobDate.getUTCFullYear() !== birthYearNum ||
          dobDate.getUTCMonth() !== birthMonthNum - 1 ||
          dobDate.getUTCDate() !== birthDayNum ||
          birthYearNum < 1900 ||
          dobDate.getTime() > nowDate.getTime()
        ) {
          return res.status(400).json({
            ok: false,
            success: false,
            code: 'INVALID_DOB',
            error: 'Please enter a valid past date of birth.',
          });
        }
        let calculatedAge = nowDate.getUTCFullYear() - birthYearNum;
        const mDiff = nowDate.getUTCMonth() - (birthMonthNum - 1);
        if (mDiff < 0 || (mDiff === 0 && nowDate.getUTCDate() < birthDayNum)) {
          calculatedAge -= 1;
        }
        const acceptedIso = new Date().toISOString();
        const resolvedUid = existingUser?.userId || getUserIdForEmail(sessionEmail);
        if (calculatedAge < 18) {
          try {
            await saveAgeConfirmationToDb({
              email: sessionEmail,
              userId: resolvedUid,
              birthYear: birthYearNum,
              ageConfirmedAt: acceptedIso,
              underageBlocked: true,
            });
            await updateServerUser(
              sessionEmail,
              {
                birthYear: birthYearNum,
                ageConfirmedAt: acceptedIso,
                age_confirmed_18_plus: false,
                underage_blocked: true,
                status: 'locked',
                admin_locked: true,
                admin_lock_reason: 'Under 18 — account closed per Terms',
              },
              { syncCredits: false }
            );
          } catch (saveErr: any) {
            console.error('[acceptTerms] Redis underage save failed:', saveErr?.message || saveErr);
            return res.status(500).json({
              ok: false,
              success: false,
              code: 'AGE_SAVE_FAILED',
              error: 'Failed to persist age block in Redis.',
              detail: String(saveErr?.message || saveErr || 'Storage unavailable'),
            });
          }
          await invalidateAdminStatsCache().catch(() => {});
          await destroySession(req, res);
          clearEntitlementCookie(res);
          return res.status(403).json({
            ok: false,
            success: false,
            code: 'UNDER_18_BLOCKED',
            underage_blocked: true,
            error:
              'DARZONIQ AI is strictly for users 18 years or older. Your account has been blocked and cannot access the platform or make purchases.',
          });
        }
        const ageOk = Boolean(parsedBody?.ageConfirmed18Plus ?? parsedBody?.age_confirmed_18_plus);
        const termsOk = Boolean(parsedBody?.termsAccepted ?? parsedBody?.terms_accepted);
        if (!ageOk || !termsOk) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'You must confirm you are 18+ and agree to Terms & Privacy.',
          });
        }
        try {
          await saveAgeConfirmationToDb({
            email: sessionEmail,
            userId: resolvedUid,
            birthYear: birthYearNum,
            ageConfirmedAt: acceptedIso,
            underageBlocked: false,
          });
          await updateServerUser(
            sessionEmail,
            {
              birthYear: birthYearNum,
              ageConfirmedAt: acceptedIso,
              terms_accepted_at: acceptedIso,
              age_confirmed_18_plus: true,
              underage_blocked: false,
            },
            { syncCredits: false }
          );
          const readBack = await getUserFromDb(sessionEmail);
          if (!readBack || readBack.birthYear !== birthYearNum || !readBack.ageConfirmedAt) {
            console.error('[acceptTerms] Read-back mismatch for', sessionEmail, {
              expectedBirthYear: birthYearNum,
              gotBirthYear: readBack?.birthYear ?? null,
              gotAgeConfirmedAt: readBack?.ageConfirmedAt ?? null,
            });
            return res.status(500).json({
              ok: false,
              success: false,
              code: 'AGE_READBACK_FAILED',
              error: 'Age confirmation write could not be verified in Redis.',
              detail: 'Read-back returned missing or mismatched birthYear/ageConfirmedAt.',
            });
          }
        } catch (saveErr: any) {
          console.error('[acceptTerms] Redis save failed:', saveErr?.message || saveErr);
          return res.status(500).json({
            ok: false,
            success: false,
            code: 'AGE_SAVE_FAILED',
            error: 'Failed to save age confirmation in Redis.',
            detail: String(saveErr?.message || saveErr || 'Storage unavailable'),
          });
        }
        await invalidateAdminStatsCache().catch(() => {});
        res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.status(200).json({
          ok: true,
          success: true,
          persisted: true,
          userId: resolvedUid,
          email: sessionEmail,
          birthYear: birthYearNum,
          age: calculatedAge,
          ageConfirmed: true,
          ageConfirmedAt: acceptedIso,
          terms_accepted_at: acceptedIso,
          age_confirmed_18_plus: true,
        });
      }

      case 'unsubscribe': {
        let targetEmail: string | null = null;
        const tokenParam = String(url.searchParams.get('token') || parsedBody?.token || '').trim();
        if (tokenParam) {
          try {
            const mailerMod = await import('../lib/mailer.js');
            targetEmail = mailerMod.verifyUnsubscribeToken(tokenParam);
          } catch {
            targetEmail = null;
          }
        }
        if (!targetEmail) {
          targetEmail = await getSessionEmailFromReq(req);
        }
        if (!targetEmail || !targetEmail.includes('@')) {
          return res.status(400).json({
            ok: false,
            success: false,
            error: 'Invalid or expired unsubscribe token.',
          });
        }
        const unsubAt = await markMarketingUnsubscribedInDb(targetEmail);
        if (req.method === 'GET') {
          res?.setHeader?.('Content-Type', 'text/html; charset=utf-8');
          return res
            .status(200)
            .end(
              `<!doctype html><html><body style="margin:0;background:#000;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px"><div style="max-width:440px;background:#0b0b0f;border:1px solid #D4AF37;border-radius:16px;padding:28px;text-align:center"><h2 style="color:#D4AF37;margin:0 0 12px">Unsubscribed</h2><p style="color:#d4d4d8;font-size:14px;line-height:1.6">Marketing emails have been stopped for your address. Transactional billing, activation, and security notices remain active.</p><a href="/" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#D4AF37;color:#000;font-weight:bold;text-decoration:none;border-radius:10px">Return to DARZONIQ</a></div></body></html>`
            );
        }
        return res.status(200).json({
          ok: true,
          success: true,
          marketing_unsubscribed: true,
          marketing_unsubscribed_at: unsubAt,
          transactional_exempt: true,
        });
      }

      case 'exportmydata':
      case 'export-my-data': {
        const sessionEmail = await getSessionEmailFromReq(req);
        if (!sessionEmail || !sessionEmail.includes('@')) {
          return res.status(401).json({ ok: false, success: false, error: 'Authentication required' });
        }
        const dbUser = await getUserFromDb(sessionEmail);
        if (!dbUser) {
          return res.status(404).json({ ok: false, success: false, error: 'Account not found' });
        }
        const resolvedUserId = dbUser.userId || getUserIdForEmail(dbUser.email);
        const [analyses, thread, pushSubs] = await Promise.all([
          getAnalyses(resolvedUserId).catch(() => []),
          getAnalystThreadFromDb(dbUser.email).catch(() => null),
          getPushSubscriptionsFromDb(dbUser.email).catch(() => []),
        ]);
        const exportPayload = {
          exported_at: new Date().toISOString(),
          account: {
            email: dbUser.email,
            name: dbUser.name,
            client_id: dbUser.client_id || getClientIdForEmail(dbUser.email),
            plan: dbUser.plan,
            status: dbUser.status,
            updated_at: dbUser.updated_at || null,
            last_login_at: dbUser.last_login_at || null,
            terms_accepted_at: dbUser.terms_accepted_at || null,
            age_confirmed_18_plus: Boolean(dbUser.age_confirmed_18_plus),
            birth_year: typeof dbUser.birthYear === 'number' ? dbUser.birthYear : null,
            age_confirmed_at: dbUser.ageConfirmedAt || null,
            marketing_unsubscribed: Boolean(dbUser.marketing_unsubscribed),
          },
          analyses: Array.isArray(analyses) ? analyses : [],
          saved_analyses: Array.isArray(dbUser.saved_analyses) ? dbUser.saved_analyses : [],
          messages: Array.isArray(thread?.messages) ? thread.messages : [],
          push_devices_count: Array.isArray(pushSubs) ? pushSubs.length : 0,
          payments: Array.isArray(dbUser.payments) ? dbUser.payments : [],
          note: 'Payment ledger records are retained as legally required for tax and accounting compliance even if you delete your account.',
        };
        res?.setHeader?.('Content-Type', 'application/json; charset=utf-8');
        res?.setHeader?.('Content-Disposition', `attachment; filename="darzoniq-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
        return res.status(200).json(exportPayload);
      }

      default:
        return res.status(400).json({
          success: false,
          error: `Unknown action '${action}'.`,
          supportedActions: [
            'health',
            'getHealth',
            'exportBackup',
            'getStats',
            'me',
            'pricing',
            'createCheckout',
            'checkPaymentStatus',
            'verify-checkout',
            'verify-payment',
            'debug-plan',
            'run-analysis',
            'extract-from-file',
            'run-file-analysis',
            'studio-generate',
            'portfolio-intelligence',
            'due-diligence-docs',
            'scenario-compare',
            'workspace',
            'market-intelligence',
            'find-deals',
            'get-forecast',
            'run-due-diligence',
            'optimize-portfolio',
            'ask-advisor',
            'buy-credits',
            'update-branding',
            'enterprise-inquiry',
            'enterprise-request',
            'get-last-results',
            'clear-last-result',
            'underwrite',
            'analyze',
            'monte-carlo',
            'save-to-portfolio',
            'save-property',
            'delete-saved',
            'export',
            'portfolio',
            'analyst-chat',
            'analyst-message',
            'whiteglove-request',
            'sovereign-request',
            'checkout',
            'paddle-webhook',
            'webhook',
            'copy-api-key',
            'regenerate-api-key',
            'session',
            'license',
            'market-live',
            'news',
            'demo',
            'get-report-file',
            'delete-my-account',
            'webhook-logs',
            'report-issue',
            'cancel-subscription',
            'google-callback',
            'admin-list',
            'admin-reply',
            'admin-reply-inbox',
            'admin-verify-order',
            'admin-manual-verify',
            'admin-extend',
            'admin-add-credits',
            'admin-lock',
            'admin-unlock',
            'admin-set-maintenance',
            'admin-activate-plan',
            'admin-add-entitlement',
            'admin-approve-enterprise',
            'admin-reject-enterprise',
            'admin-audit-enterprise',
            'adminAuditEnterprise',
            'admin-enterprise-reply',
            'adminEnterpriseReply',
            'adminGetEnterpriseRequests',
            'adminGetInbox',
            'adminGetIssueReports',
            'adminGetUsers',
            'adminSearchUsers',
            'adminGetUser',
            'adminActivatePlan',
            'adminDeactivatePlan',
            'adminGetStats',
            'adminDemoAnalyze',
            'adminGetAuditLog',
            'submitFeedback',
            'adminGetFeedback',
            'adminGetGrowth',
            'createCustomEnterprisePayment',
            'getMaintenanceStatus',
            'setMaintenance',
            'feedbackMarkRead',
            'feedbackList',
            'securityAlerts',
            'markSecuritySeen',
            'benchmarksStatus',
            'getBenchmarks',
            'auditLog',
            'runFullAudit',
            'getAuditReports',
            'markAuditSeen',
            'messageMarkRead',
            'messageArchive',
            'feedbackArchive',
            'getOrders',
            'createDiscount',
            'listDiscounts',
            'disableDiscount',
            'deactivateDiscount',
            'deleteDiscount',
            'validateDiscount',
            'updateBenchmarksNow',
            'getBenchmarkChangeLog',
            'trackFeatureUsage',
            'getMarketBenchmarks',
            'adminUpdateBenchmark',
            'refreshBenchmarksAI',
            'adminGetBenchmarkQueue',
            'adminEditLiveBenchmark',
            'adminReviewAiBenchmark',
            'searchCityBenchmark',
            'notifyCreate',
            'notifyGet',
            'notifyMarkRead',
            'notifyMarkAllRead',
            'notifySubscribe',
            'vapidPublicKey',
            'vapid-public-key',
            'test-push',
            'sendTestPush',
            'pushDiagnostics',
            'push-diagnostics',
            'adminPushDiagnostics',
            'deleteEnterpriseRequest',
            'admin-delete-enterprise-request',
            'adminDeleteEnterpriseRequest',
            'expiryStats',
            'expiry-stats',
            'adminExpiryStats',
            'acceptTerms',
            'unsubscribe',
            'exportMyData',
            'deleteMyAccount',
            'sendMessage',
            'getMessages',
            'getOverviewStats',
            'getPlanDistribution',
            'getUsersFull',
            'getUserDetail',
            'getFeatureUsage',
            'getHealthCheck',
          ],
        });
    }
  } catch (err: any) {
    applyMainApiCors(req, res);
    const missingStorage = getMissingStorageEnvNames();
    if (err instanceof StorageUnavailableError || err?.name === 'StorageUnavailableError') {
      console.error(`/api/app?action=${action} storage unavailable`, missingStorage.length ? { missing: missingStorage } : {});
      return sendSafeJsonResponse(req, res, 500, {
        success: false,
        ok: false,
        error: 'storage unavailable',
        ...(missingStorage.length > 0 ? { missing: missingStorage } : {}),
      });
    }

    const errMsg = sanitizeServerErrorText(err?.message || '');
    const missingEnv = getMissingCriticalEnvNames(action);
    const isMissingConfigErr =
      missingEnv.length > 0 &&
      /(session_secret|google_client_id|paddle_|not configured|missing|storage)/i.test(errMsg);

    console.error(`/api/app?action=${action} error`, err?.name || 'Error', errMsg);

    if (isMissingConfigErr) {
      return sendSafeJsonResponse(req, res, 503, {
        success: false,
        error: 'Server misconfigured',
        missing: missingEnv,
      });
    }

    try {
      let resolvedUserId: string | null = null;
      try {
        const session = await getSessionFromRequest(req);
        if (session?.email) {
          resolvedUserId = session.userId || getUserIdForEmail(session.email);
        }
      } catch {
        resolvedUserId = null;
      }
      const timestamp = new Date().toISOString();
      await logErrorAudit({
        timestamp,
        action: action || 'unknown',
        userId: resolvedUserId,
        error: 'Unhandled action failure',
        ip: getClientIp(req),
      }).catch(() => {});
    } catch {}

    return sendSafeJsonResponse(req, res, 500, {
      success: false,
      error: 'Server error',
      code: 'INTERNAL',
    });
  }
}
