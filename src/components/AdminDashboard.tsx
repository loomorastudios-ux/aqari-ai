import React, { useState, useEffect, useMemo } from 'react';
import { User, AnalystThread, WhiteGloveRequest } from '../types';
import { PricingPublicPayload, PlanKey, findPlanPricing, PRICING_CONFIG } from '../../lib/plans';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  MarketBenchmarkRecord,
  BenchmarkConfidence,
  CityBenchmarkRecord,
  computeBenchmarkFreshness,
} from '../../lib/marketBenchmarks';
import type { AiResearchQueueItem, AiResearchMetaRecord } from '../../lib/serverStore';
import { CITIES, findCityEntry, searchCities, CityEntry } from '../../data/cities';
import { calculateUnderwriting, computePortfolioAggregation } from '../../lib/underwriting';
import { parseEnglishNumber, sanitizeEnglishDecimal } from '../utils/formatters';
import { getGoogleClientId, isValidGoogleClientId, verifyGoogleAccessToken } from '../utils/oauthConfig';
import { getPaddleClientToken, classifyPaddleClientTokenPrefix } from '../utils/paddleClient';
import { AdminDemoAnalyze } from './AdminDemoAnalyze';
import {
  ShieldCheck,
  Search,
  Download,
  ArrowLeft,
  AlertTriangle,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  DollarSign,
  Flame,
  Save,
  Users,
  MessageSquare,
  FileText,
  Mail,
  RefreshCw,
  Database,
  Lock,
  Key,
  Power,
  AlertCircle,
  Sparkles,
  ExternalLink,
  Send,
  Plus,
  Trash2,
} from 'lucide-react';

interface AdminDashboardProps {
  currentUser: User | null;
  onRedirectHome: (reason?: string) => void;
  onPricingUpdated?: (pricing: PricingPublicPayload) => void;
}

interface EditablePlanDraft {
  originalPrice: string;
  launchPrice: string;
  analysesLimit: string;
  featuresText: string;
}

interface ComplexPropertyDraft {
  id: string;
  title: string;
  cityInput: string;
  currency: string;
  valuation: string;
  monthlyRent: string;
  equityPct: string;
  ratePct: string;
  opexPct: string;
  spvNote: string;
}

function resolveAdminCity(rawInput: string): CityEntry | null {
  const cleaned = String(rawInput || '').trim();
  if (!cleaned) return null;
  const direct = findCityEntry(cleaned);
  if (direct) return direct;
  const strippedParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return findCityEntry(strippedParen) || findCityEntry(cleaned.split(',')[0].trim());
}

const EN_ADMIN_INPUT_STYLE: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  unicodeBidi: 'embed',
  direction: 'ltr',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  onRedirectHome,
  onPricingUpdated,
}) => {
  const [adminTab, setAdminTab] = useState<'users' | 'pricing' | 'benchmarks' | 'analyst' | 'whiteglove' | 'issues' | 'logs' | 'auditlog' | 'demo'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [userSearchFilter, setUserSearchFilter] = useState<'all' | 'paid' | 'free' | 'expired' | 'active'>('all');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [failedWebhooks, setFailedWebhooks] = useState<any[]>([]);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<any[]>([]);
  const [issuesList, setIssuesList] = useState<any[]>([]);
  const [cancellationsList, setCancellationsList] = useState<any[]>([]);
  const [resolvingIssueEmail, setResolvingIssueEmail] = useState<string | null>(null);
  const [issuesMsg, setIssuesMsg] = useState<string | null>(null);
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditReport, setAuditReport] = useState<any | null>(null);
  const [testPushRunning, setTestPushRunning] = useState(false);
  const [testPushResult, setTestPushResult] = useState<any | null>(null);
  const [pushDiagRunning, setPushDiagRunning] = useState(false);
  const [pushDiagResult, setPushDiagResult] = useState<any | null>(null);
  const [expiryStatsRunning, setExpiryStatsRunning] = useState(false);
  const [expiryStatsResult, setExpiryStatsResult] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [selectedUserAnalyses, setSelectedUserAnalyses] = useState<any[]>([]);
  const [selectedUserPayments, setSelectedUserPayments] = useState<any[]>([]);
  const [activatePlanChoice, setActivatePlanChoice] = useState<'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN'>('STARTER');
  const [activatePeriodChoice, setActivatePeriodChoice] = useState<'monthly' | 'yearly'>('monthly');
  const [planReason, setPlanReason] = useState('');
  const [deactivateReason, setDeactivateReason] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [entAnalysesLimit, setEntAnalysesLimit] = useState('');
  const [entImagePdfLimit, setEntImagePdfLimit] = useState('');
  const [entListingsLimit, setEntListingsLimit] = useState('');
  const [entPortfolioLimit, setEntPortfolioLimit] = useState('');
  const [entSeats, setEntSeats] = useState('');
  const [entStorageGb, setEntStorageGb] = useState('');
  const [entSlaLevel, setEntSlaLevel] = useState('');
  const [entContractEndDate, setEntContractEndDate] = useState('');
  const [entWhiteLabelEnabled, setEntWhiteLabelEnabled] = useState(false);
  const [entCustomApiEnabled, setEntCustomApiEnabled] = useState(false);
  const [entExtraCredits, setEntExtraCredits] = useState('');
  const [entOverrideReason, setEntOverrideReason] = useState('');
  const [savingEntLimits, setSavingEntLimits] = useState(false);
  const [isExportingWgPdf, setIsExportingWgPdf] = useState(false);

  // Analyst Desk Inbox state
  const [analystThreads, setAnalystThreads] = useState<AnalystThread[]>([]);
  const [selectedThreadEmail, setSelectedThreadEmail] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<AnalystThread | null>(null);
  const [activeClientSaved, setActiveClientSaved] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replyAttachedIdx, setReplyAttachedIdx] = useState('');
  const [replyPdfNote, setReplyPdfNote] = useState('');
  const [analystAdminMsg, setAnalystAdminMsg] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  // White-Glove Requests & Complex Analysis Workspace state
  const [wgRequests, setWgRequests] = useState<WhiteGloveRequest[]>([]);
  const [selectedWgId, setSelectedWgId] = useState<string | null>(null);
  const [wgDraftTitle, setWgDraftTitle] = useState('');
  const [wgDraftProps, setWgDraftProps] = useState<ComplexPropertyDraft[]>([]);
  const [wgOpenCityRowId, setWgOpenCityRowId] = useState<string | null>(null);
  const [wgSpvStructureNote, setWgSpvStructureNote] = useState('');
  const [wgRiskNote, setWgRiskNote] = useState('');
  const [wgRecommendation, setWgRecommendation] = useState('');
  const [wgAdminMsg, setWgAdminMsg] = useState<string | null>(null);
  const [deliveringWg, setDeliveringWg] = useState(false);

  // Dynamic Pricing Control state
  const [pricingState, setPricingState] = useState<PricingPublicPayload | null>(null);
  const [pricingLogs, setPricingLogs] = useState<any[]>([]);
  const [launchBadgeInput, setLaunchBadgeInput] = useState('LAUNCH -40% - First 30 users only');
  const [countdownDaysInput, setCountdownDaysInput] = useState('7');
  const [planDrafts, setPlanDrafts] = useState<Record<PlanKey, EditablePlanDraft>>({
    free: {
      originalPrice: String(PRICING_CONFIG.free.regularPrice),
      launchPrice: String(PRICING_CONFIG.free.price),
      analysesLimit: String(PRICING_CONFIG.free.analyses),
      featuresText: '',
    },
    starter: {
      originalPrice: String(PRICING_CONFIG.starter.regularPrice),
      launchPrice: String(PRICING_CONFIG.starter.price),
      analysesLimit: String(PRICING_CONFIG.starter.analyses),
      featuresText: '',
    },
    pro: {
      originalPrice: String(PRICING_CONFIG.professional.regularPrice),
      launchPrice: String(PRICING_CONFIG.professional.price),
      analysesLimit: String(PRICING_CONFIG.professional.analyses),
      featuresText: '',
    },
    enterprise: {
      originalPrice: String(PRICING_CONFIG.sovereign.regularPrice),
      launchPrice: String(PRICING_CONFIG.sovereign.price),
      analysesLimit: String(PRICING_CONFIG.sovereign.analyses),
      featuresText: '',
    },
    institutional: {
      originalPrice: String(PRICING_CONFIG.institutional.regularPrice),
      launchPrice: String(PRICING_CONFIG.institutional.price),
      analysesLimit: String(PRICING_CONFIG.institutional.analyses),
      featuresText: '',
    },
  });
  const [pricingMsg, setPricingMsg] = useState<string | null>(null);
  const [savingPricingKey, setSavingPricingKey] = useState<string | null>(null);

  // Market Benchmarks state
  const [benchmarksList, setBenchmarksList] = useState<MarketBenchmarkRecord[]>([]);
  const [loadingBenchmarks, setLoadingBenchmarks] = useState(false);
  const [benchmarksMsg, setBenchmarksMsg] = useState<string | null>(null);
  const [savingBenchmark, setSavingBenchmark] = useState(false);
  const [bmCity, setBmCity] = useState('Muscat');
  const [bmArea, setBmArea] = useState('Al Khuwair');
  const [bmType, setBmType] = useState('Apartment');
  const [bmAvgPricePerSqm, setBmAvgPricePerSqm] = useState('1612');
  const [bmAvgRentYield, setBmAvgRentYield] = useState('8.4');
  const [bmSource, setBmSource] = useState('Dubizzle / Ministry of Housing / Property Finder');
  const [bmLastUpdated, setBmLastUpdated] = useState(BENCHMARK_SOURCE_DATE);
  const [bmConfidence, setBmConfidence] = useState<BenchmarkConfidence>('Medium');
  const [cityBenchmarks, setCityBenchmarks] = useState<CityBenchmarkRecord[]>([...BENCHMARKS]);
  const [aiQueue, setAiQueue] = useState<AiResearchQueueItem[]>([]);
  const [aiMeta, setAiMeta] = useState<AiResearchMetaRecord | null>(null);
  const [editingCityKey, setEditingCityKey] = useState<string | null>(null);
  const [cityEditDraft, setCityEditDraft] = useState<{
    pricePerSqmUSD: string;
    grossYield: string;
    avgCapRate: string;
    transferTax: string;
    capitalGainsTax: string;
    goldenVisa: string;
    source: string;
  }>({
    pricePerSqmUSD: '',
    grossYield: '',
    avgCapRate: '',
    transferTax: '',
    capitalGainsTax: '',
    goldenVisa: '',
    source: '',
  });
  const [savingCityBenchmark, setSavingCityBenchmark] = useState<string | null>(null);
  const [runningAiResearch, setRunningAiResearch] = useState(false);
  const [reviewingQueueId, setReviewingQueueId] = useState<string | null>(null);
  const [aiResearchStatusMsg, setAiResearchStatusMsg] = useState<string | null>(null);

  // Inline Admin Auth Gate, Env Diagnostics, Maintenance & Duplicate Refund Alerts
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [adminAuthChecking, setAdminAuthChecking] = useState(true);
  const [adminAuthMethod, setAdminAuthMethod] = useState<'code' | 'token' | 'google' | null>(null);
  const [adminAuthEmail, setAdminAuthEmail] = useState<string>(currentUser?.email || 'Owner Admin');
  const [adminGateMode, setAdminGateMode] = useState<'code' | 'token'>('code');
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [adminTokenInput, setAdminTokenInput] = useState('');
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminAuthSubmitting, setAdminAuthSubmitting] = useState(false);
  const [showGoogleGateBtn, setShowGoogleGateBtn] = useState<boolean>(() =>
    isValidGoogleClientId(getGoogleClientId())
  );
  const [envDiagnostics, setEnvDiagnostics] = useState<{
    adminCodeConfigured?: boolean;
    adminTokenConfigured?: boolean;
    paddleApiKeyConfigured?: boolean;
    paddleWebhookSecretConfigured?: boolean;
    sessionSecretConfigured?: boolean;
    resendApiKeyConfigured?: boolean;
    extraPiecesConfigured?: boolean;
    allPaddlePricesConfigured?: boolean;
    paddlePricesConfigured?: Record<string, boolean>;
    missingPaddlePrices?: string[];
    missing?: string[];
    missingExtraPieces?: string[];
    configured?: string[];
  } | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState<string | null>(null);
  const [duplicatePayments, setDuplicatePayments] = useState<any[]>([]);

  const handleAdminUnauthorized = (msg?: string) => {
    setActionMsg(msg || 'Admin authorization check returned an error. Your session remains open — click Logout to sign out.');
    if (msg) setAdminAuthError(msg);
  };

  const hydratePricingDrafts = (p: PricingPublicPayload) => {
    setPricingState(p);
    setLaunchBadgeInput(p.launchBadgeText);
    setCountdownDaysInput(String(p.daysRemaining));
    const freeP = findPlanPricing(p, 'free');
    const starterP = findPlanPricing(p, 'starter');
    const proP = findPlanPricing(p, 'pro');
    const enterpriseP = findPlanPricing(p, 'enterprise');
    const institutionalP = findPlanPricing(p, 'institutional');
    setPlanDrafts({
      free: {
        originalPrice: String(freeP?.originalPrice ?? PRICING_CONFIG.free.regularPrice),
        launchPrice: String(freeP?.launchPrice ?? PRICING_CONFIG.free.price),
        analysesLimit: String(freeP?.analysesLimit ?? PRICING_CONFIG.free.analyses),
        featuresText: (freeP?.features || []).join('\n'),
      },
      starter: {
        originalPrice: String(starterP?.originalPrice ?? PRICING_CONFIG.starter.regularPrice),
        launchPrice: String(starterP?.launchPrice ?? PRICING_CONFIG.starter.price),
        analysesLimit: String(starterP?.analysesLimit ?? PRICING_CONFIG.starter.analyses),
        featuresText: (starterP?.features || []).join('\n'),
      },
      pro: {
        originalPrice: String(proP?.originalPrice ?? PRICING_CONFIG.professional.regularPrice),
        launchPrice: String(proP?.launchPrice ?? PRICING_CONFIG.professional.price),
        analysesLimit: String(proP?.analysesLimit ?? PRICING_CONFIG.professional.analyses),
        featuresText: (proP?.features || []).join('\n'),
      },
      enterprise: {
        originalPrice: String(enterpriseP?.originalPrice ?? PRICING_CONFIG.sovereign.regularPrice),
        launchPrice: String(enterpriseP?.launchPrice ?? PRICING_CONFIG.sovereign.price),
        analysesLimit: String(enterpriseP?.analysesLimit ?? PRICING_CONFIG.sovereign.analyses),
        featuresText: (enterpriseP?.features || []).join('\n'),
      },
      institutional: {
        originalPrice: String(institutionalP?.originalPrice ?? PRICING_CONFIG.institutional.regularPrice),
        launchPrice: String(institutionalP?.launchPrice ?? PRICING_CONFIG.institutional.price),
        analysesLimit: String(institutionalP?.analysesLimit ?? PRICING_CONFIG.institutional.analyses),
        featuresText: (institutionalP?.features || []).join('\n'),
      },
    });
  };

  const loadPricingControl = async () => {
    try {
      const res = await fetch('/api/admin?action=pricing', { credentials: 'include' });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data?.pricing) hydratePricingDrafts(data.pricing);
        if (Array.isArray(data?.logs)) setPricingLogs(data.logs);
      }
    } catch {}
  };

  const loadUsers = async (
    nextQuery = search,
    nextFilter = userSearchFilter,
    nextPage = usersPage
  ) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        action: 'adminSearchUsers',
        query: nextQuery.trim(),
        filter: nextFilter,
        page: String(nextPage),
        limit: '20',
        t: String(Date.now()),
      }).toString();
      const res = await fetch(`/api/app?${qs}`, { credentials: 'include', cache: 'no-store' });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setUsersTotal(Number(data?.total || 0));
        setUsersPage(Number(data?.page || 1));
        setUsersTotalPages(Math.max(1, Number(data?.totalPages || 1)));
      }
    } catch {
      setActionMsg('Unable to load users list right now.');
    } finally {
      setLoading(false);
    }
  };

  const loadAuditLog = async (nextPage = auditPage) => {
    setLoadingAudit(true);
    try {
      const qs = new URLSearchParams({
        action: 'adminGetAuditLog',
        page: String(nextPage),
        limit: '100',
      }).toString();
      const res = await fetch(`/api/app?${qs}`, { credentials: 'include' });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(Array.isArray(data?.logs) ? data.logs : []);
        setAuditTotal(Number(data?.total || 0));
        setAuditPage(Number(data?.page || 1));
        setAuditTotalPages(Math.max(1, Number(data?.totalPages || 1)));
      }
    } catch {
    } finally {
      setLoadingAudit(false);
    }
  };

  const loadBenchmarks = async () => {
    setLoadingBenchmarks(true);
    try {
      const [curatedRes, queueRes] = await Promise.all([
        fetch('/api/app?action=getMarketBenchmarks', { credentials: 'include' }),
        fetch('/api/app?action=adminGetBenchmarkQueue', { credentials: 'include' }),
      ]);
      if (curatedRes.status === 403 || curatedRes.status === 401 || queueRes.status === 403 || queueRes.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (curatedRes.ok) {
        const data = await curatedRes.json();
        if (Array.isArray(data?.benchmarks)) {
          setBenchmarksList(data.benchmarks);
        }
        if (Array.isArray(data?.cityBenchmarks) && data.cityBenchmarks.length > 0) {
          setCityBenchmarks(data.cityBenchmarks);
        }
      }
      if (queueRes.ok) {
        const qData = await queueRes.json();
        if (Array.isArray(qData?.cityBenchmarks) && qData.cityBenchmarks.length > 0) {
          setCityBenchmarks(qData.cityBenchmarks);
        }
        if (Array.isArray(qData?.queue)) {
          setAiQueue(qData.queue);
        }
        if (qData?.meta) {
          setAiMeta(qData.meta);
        }
      }
    } catch {
    } finally {
      setLoadingBenchmarks(false);
    }
  };

  const handleRunAiResearch = async () => {
    setRunningAiResearch(true);
    setAiResearchStatusMsg(null);
    try {
      const res = await fetch('/api/app?action=refreshBenchmarksAI', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ force: true }),
      });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized('Admin authorization required to run AI research.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data?.queue)) setAiQueue(data.queue);
        if (data?.meta) setAiMeta(data.meta);
        setAiResearchStatusMsg(
          data?.unavailable
            ? data?.message || 'AI Research unavailable - using last verified benchmarks'
            : data?.message || `AI Research completed (${Array.isArray(data?.queue) ? data.queue.length : 0} pending review).`
        );
      } else {
        setAiResearchStatusMsg(data?.error || 'AI Research failed.');
      }
    } catch {
      setAiResearchStatusMsg('AI Research unavailable - using last verified benchmarks');
    } finally {
      setRunningAiResearch(false);
    }
  };

  const handleStartEditLiveCity = (cityBench: CityBenchmarkRecord) => {
    setEditingCityKey(cityBench.city);
    setCityEditDraft({
      pricePerSqmUSD: String(cityBench.pricePerSqmUSD),
      grossYield: String(cityBench.grossYield),
      avgCapRate: String(cityBench.avgCapRate),
      transferTax: String(cityBench.transferTax),
      capitalGainsTax: String(cityBench.capitalGainsTax),
      goldenVisa: String(cityBench.goldenVisa),
      source: String(cityBench.source || cityBench.sourceName),
    });
  };

  const handleSaveLiveCityBenchmark = async (city: string) => {
    setSavingCityBenchmark(city);
    setAiResearchStatusMsg(null);
    try {
      const res = await fetch('/api/app?action=adminEditLiveBenchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          city,
          pricePerSqmUSD: Number(cityEditDraft.pricePerSqmUSD),
          grossYield: Number(cityEditDraft.grossYield),
          avgCapRate: Number(cityEditDraft.avgCapRate),
          transferTax: Number(cityEditDraft.transferTax),
          capitalGainsTax: cityEditDraft.capitalGainsTax.trim(),
          goldenVisa: cityEditDraft.goldenVisa.trim(),
          source: cityEditDraft.source.trim(),
        }),
      });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized('Admin authorization required to edit live benchmarks.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (Array.isArray(data?.cityBenchmarks)) setCityBenchmarks(data.cityBenchmarks);
        if (Array.isArray(data?.queue)) setAiQueue(data.queue);
        setEditingCityKey(null);
        setAiResearchStatusMsg(`Updated live verified benchmark for ${city} (Fresh as of today).`);
      } else {
        setAiResearchStatusMsg(data?.error || `Failed to save ${city} benchmark.`);
      }
    } catch {
      setAiResearchStatusMsg(`Network error saving ${city} benchmark.`);
    } finally {
      setSavingCityBenchmark(null);
    }
  };

  const handleReviewAiItem = async (
    decision: 'approve' | 'reject' | 'approveAllVerified',
    item?: AiResearchQueueItem
  ) => {
    const busyKey = decision === 'approveAllVerified' ? 'ALL' : `${decision}:${item?.id || item?.city}`;
    setReviewingQueueId(busyKey);
    setAiResearchStatusMsg(null);
    try {
      const res = await fetch('/api/app?action=adminReviewAiBenchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          decision,
          city: item?.city,
          id: item?.id,
        }),
      });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized('Admin authorization required to review AI benchmark queue.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (Array.isArray(data?.cityBenchmarks)) setCityBenchmarks(data.cityBenchmarks);
        if (Array.isArray(data?.queue)) setAiQueue(data.queue);
        if (decision === 'approveAllVerified') {
          const appCount = Array.isArray(data?.approvedCities) ? data.approvedCities.length : 0;
          const skipCount = Array.isArray(data?.skippedCities) ? data.skippedCities.length : 0;
          setAiResearchStatusMsg(
            `Approved ${appCount} verified AI update(s).${skipCount > 0 ? ` Skipped ${skipCount} flagged item(s) requiring manual review.` : ''}`
          );
        } else {
          setAiResearchStatusMsg(
            `${decision === 'approve' ? 'Approved' : 'Rejected'} AI benchmark update for ${item?.city || 'city'}.`
          );
        }
      } else {
        setAiResearchStatusMsg(data?.error || 'Failed to review AI benchmark update.');
      }
    } catch {
      setAiResearchStatusMsg('Network error reviewing AI benchmark queue.');
    } finally {
      setReviewingQueueId(null);
    }
  };

  const handleUpdateBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    setBenchmarksMsg(null);
    const priceNum = Number(bmAvgPricePerSqm);
    const yieldNum = Number(bmAvgRentYield);
    if (!bmCity.trim() || !bmArea.trim() || !bmType.trim() || !bmSource.trim()) {
      setBenchmarksMsg('City, Area, Property Type, and Source are all required.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0 || !Number.isFinite(yieldNum) || yieldNum < 0) {
      setBenchmarksMsg('Average Price/sqm (> 0) and Average Rent Yield (>= 0) must be valid numbers.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bmLastUpdated.trim())) {
      setBenchmarksMsg('Last Updated Date must use YYYY-MM-DD format.');
      return;
    }
    setSavingBenchmark(true);
    try {
      const res = await fetch('/api/app?action=adminUpdateBenchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          city: bmCity.trim(),
          area: bmArea.trim(),
          type: bmType.trim(),
          avgPricePerSqm: priceNum,
          avgRentYield: yieldNum,
          source: bmSource.trim(),
          lastUpdated: bmLastUpdated.trim(),
          confidence: bmConfidence,
        }),
      });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized('Admin authorization required to save benchmarks.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (Array.isArray(data.benchmarks)) setBenchmarksList(data.benchmarks);
        setBenchmarksMsg(`Saved benchmark: ${bmCity.trim()} / ${bmArea.trim()} (${bmType.trim()}) — Source: ${bmSource.trim()} (${bmLastUpdated.trim()})`);
      } else {
        setBenchmarksMsg(data?.error || 'Failed to save benchmark.');
      }
    } catch {
      setBenchmarksMsg('Network error saving benchmark.');
    } finally {
      setSavingBenchmark(false);
    }
  };

  const loadAnalystInbox = async () => {
    try {
      const res = await fetch('/api/admin?action=analyst-inbox', { credentials: 'include' });
      if (res.status === 403 || res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setAnalystThreads(Array.isArray(data?.threads) ? data.threads : []);
      }
    } catch {}
  };

  const openAnalystThread = async (email: string) => {
    setSelectedThreadEmail(email);
    setAnalystAdminMsg(null);
    setAnalystThreads((prev) =>
      prev.map((t) => (t.email.toLowerCase() === email.toLowerCase() ? { ...t, unreadForAdmin: 0 } : t))
    );
    try {
      const [res] = await Promise.all([
        fetch(`/api/admin?action=analyst-thread&email=${encodeURIComponent(email)}`, {
          credentials: 'include',
        }),
        fetch('/api/app?action=messageMarkRead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, asAdmin: true }),
        }).catch(() => null),
      ]);
      if (res.ok) {
        const data = await res.json();
        if (data?.thread) setActiveThread(data.thread);
        setActiveClientSaved(Array.isArray(data?.savedAnalyses) ? data.savedAnalyses : []);
        loadAnalystInbox();
      }
    } catch {}
  };

  const handleSendAnalystReply = async () => {
    if (!selectedThreadEmail || !replyText.trim()) {
      setAnalystAdminMsg('Select a thread and type a reply message.');
      return;
    }
    setSendingReply(true);
    setAnalystAdminMsg(null);
    try {
      const idxNum = replyAttachedIdx === '' ? -1 : Number(replyAttachedIdx);
      const attached = idxNum >= 0 ? activeClientSaved[idxNum] : null;
      const res = await fetch('/api/admin?action=analyst-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: selectedThreadEmail,
          message: replyText.trim(),
          attachedAnalysisTitle: attached ? `${attached.property} (${attached.city})` : undefined,
          attachedAnalysisSummary: attached
            ? `Price: $${Number(attached.price || 0).toLocaleString('en-US')} | Cap: ${attached.capRate}% | IRR: ${attached.irr}%`
            : undefined,
          attachmentPdfNote: replyPdfNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setActiveThread(data.thread);
        setReplyText('');
        setReplyAttachedIdx('');
        setReplyPdfNote('');
        setAnalystAdminMsg('Reply sent to client & email notification logged.');
        loadAnalystInbox();
        loadAdminLogs();
      } else {
        setAnalystAdminMsg(data?.error || 'Failed to send reply.');
      }
    } catch {
      setAnalystAdminMsg('Network error sending reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCloseThread = async () => {
    if (!selectedThreadEmail) return;
    try {
      const res = await fetch('/api/admin?action=analyst-close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: selectedThreadEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.thread) {
        setActiveThread(data.thread);
        setAnalystAdminMsg('Thread marked Closed.');
        loadAnalystInbox();
      }
    } catch {}
  };

  const loadWhiteGloveRequests = async () => {
    try {
      const res = await fetch('/api/admin?action=whiteglove-requests', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setWgRequests(Array.isArray(data?.requests) ? data.requests : []);
      }
    } catch {}
  };

  const selectWhiteGloveRequest = (reqItem: WhiteGloveRequest) => {
    setSelectedWgId(reqItem.id);
    setWgAdminMsg(null);
    const deliv = reqItem.deliverable;
    if (deliv) {
      setWgDraftTitle(deliv.title || `White-Glove Complex Dossier: ${reqItem.propertyTitle || reqItem.id}`);
      setWgSpvStructureNote(deliv.spvStructureNote || deliv.spvNote || '');
      setWgRiskNote(deliv.riskNote || '');
      setWgRecommendation(deliv.summaryRecommendation || '');
      setWgDraftProps(
        (deliv.properties || []).map((p: any, idx: number) => ({
          id: p.id || `prop_${idx + 1}`,
          title: p.title || `Asset #${idx + 1}`,
          cityInput: p.city || 'Muscat',
          currency: 'USD',
          valuation: String(p.valuation ?? p.priceUSD ?? 650000),
          monthlyRent: String(p.monthlyRent ?? p.rentUSD ?? 4500),
          equityPct: String(p.equityPct ?? p.downPaymentPct ?? 30),
          ratePct: String(p.ratePct ?? p.interestRatePct ?? 5.5),
          opexPct: String(p.opexPct ?? p.operatingExpensePct ?? 15),
          spvNote: p.spvNote || '',
        }))
      );
    } else {
      const cEntry = resolveAdminCity(reqItem.targetCity || 'Muscat');
      setWgDraftTitle(`White-Glove Underwriting: ${reqItem.propertyTitle || reqItem.id}`);
      setWgSpvStructureNote('');
      setWgRiskNote('');
      setWgRecommendation('');
      setWgDraftProps([
        {
          id: `prop_${Date.now()}`,
          title: reqItem.propertyTitle || 'Primary Subject Property',
          cityInput: cEntry ? `${cEntry.city} (${cEntry.country} ${cEntry.countryCode})` : (reqItem.targetCity || 'Muscat'),
          currency: 'USD',
          valuation: String(reqItem.valuation || 650000),
          monthlyRent: String(reqItem.expectedMonthlyRent || 4500),
          equityPct: '30',
          ratePct: '5.5',
          opexPct: '15',
          spvNote: reqItem.goalNotes || '',
        },
      ]);
    }
  };

  const wgLiveCombined = useMemo(() => {
    let totalValuation = 0;
    let totalMonthlyRent = 0;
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
    for (const p of wgDraftProps) {
      const val = Math.max(0, Number(p.valuation) || 0);
      const rent = Math.max(0, Number(p.monthlyRent) || 0);
      const eqPct = Math.min(100, Math.max(1, Number(p.equityPct) || 30));
      const ratePct = Math.max(0, Number(p.ratePct ?? 5.5) || 0);
      const opexPct = Math.min(95, Math.max(0, Number(p.opexPct) || 15));
      const uw = calculateUnderwriting({
        priceUSD: val,
        rentUSD: rent,
        downPaymentPct: eqPct,
        interestRatePct: ratePct,
        operatingExpensePct: opexPct,
        vacancyRatePct: 0,
      });
      totalValuation += val;
      totalMonthlyRent += rent;
      totalAnnualNOI += uw.netOperatingIncomeUSD ?? 0;
      totalAnnualDebt += uw.annualDebtServiceUSD ?? 0;
      totalEquity += uw.totalEquityInvestedUSD;
      aggItems.push({
        id: p.id,
        price: val,
        capRate: uw.capRate,
        noi: uw.netOperatingIncomeUSD,
        irr: uw.irr5Yr,
        monthlyCashflow: uw.monthlyCashflowUSD,
      });
    }
    const agg = computePortfolioAggregation(aggItems);
    const weightedCapRate =
      agg.weightedCapRateMetric.value ??
      (totalValuation > 0 ? Number(((totalAnnualNOI / totalValuation) * 100).toFixed(2)) : null);
    const annualCf = totalAnnualNOI - totalAnnualDebt;
    const blendedCoC = totalEquity > 0 ? Number(((annualCf / totalEquity) * 100).toFixed(2)) : null;
    const dscr = totalAnnualDebt > 0 ? Number((totalAnnualNOI / totalAnnualDebt).toFixed(2)) : null;
    const irr5Yr = agg.weightedIRR;
    return {
      totalValuation: Math.round(totalValuation),
      totalMonthlyRent: Math.round(totalMonthlyRent),
      totalMonthlyCashflow: Math.round(annualCf / 12),
      weightedCapRate,
      blendedCoC,
      dscr,
      irr5Yr,
    };
  }, [wgDraftProps]);

  const handleDeliverWhiteGlove = async () => {
    if (!selectedWgId || wgDraftProps.length === 0) return;
    setDeliveringWg(true);
    setWgAdminMsg(null);
    try {
      const payloadProps = wgDraftProps.map((p) => {
        const entry = resolveAdminCity(p.cityInput);
        return {
          id: p.id,
          title: p.title.trim() || 'Subject Property',
          city: entry ? entry.city : p.cityInput.trim() || 'Muscat',
          currency: 'USD',
          valuation: Math.max(1, parseEnglishNumber(p.valuation, 1)),
          monthlyRent: Math.max(0, parseEnglishNumber(p.monthlyRent, 0)),
          equityPct: Math.min(100, Math.max(1, parseEnglishNumber(p.equityPct, 30))),
          ratePct: Math.max(0, parseEnglishNumber(p.ratePct, 5.5)),
          opexPct: Math.min(95, Math.max(0, parseEnglishNumber(p.opexPct, 15))),
          spvNote: p.spvNote.trim(),
        };
      });
      const res = await fetch('/api/admin?action=whiteglove-deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          requestId: selectedWgId,
          title: wgDraftTitle.trim() || 'White-Glove Portfolio Dossier',
          currency: 'USD',
          properties: payloadProps,
          spvStructureNote: wgSpvStructureNote.trim(),
          riskNote: wgRiskNote.trim(),
          summaryRecommendation: wgRecommendation.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setWgAdminMsg('Sent — Client notified & deliverable ready for PDF download.');
        await loadWhiteGloveRequests();
        await loadAdminLogs();
      } else {
        setWgAdminMsg(data?.error || 'Failed to deliver White-Glove analysis.');
      }
    } catch {
      setWgAdminMsg('Network error delivering White-Glove analysis.');
    } finally {
      setDeliveringWg(false);
    }
  };

  const loadIssuesAndCancellations = async () => {
    try {
      const res = await fetch('/api/admin?action=issues', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setIssuesList(Array.isArray(data?.issues) ? data.issues : []);
        setCancellationsList(Array.isArray(data?.cancellations) ? data.cancellations : []);
      }
    } catch {}
  };

  const handleResolveIssue = async (email: string) => {
    setResolvingIssueEmail(email);
    setIssuesMsg(null);
    try {
      const res = await fetch('/api/admin?action=resolve-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setIssuesMsg(`Marked issue resolved for ${email}. User notified & Rule E clock updated.`);
        await loadIssuesAndCancellations();
        await loadUsers();
        await loadAdminLogs();
      } else {
        setIssuesMsg(data?.error || 'Failed to mark issue resolved.');
      }
    } catch {
      setIssuesMsg('Network error resolving issue.');
    } finally {
      setResolvingIssueEmail(null);
    }
  };

  const loadAdminLogs = async () => {
    try {
      const res = await fetch('/api/admin?action=email-logs', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setEmailLogs(Array.isArray(data?.emailLogs) ? data.emailLogs : []);
        setWebhookLogs(Array.isArray(data?.webhookLogs) ? data.webhookLogs : []);
        if (Array.isArray(data?.failedWebhooks)) setFailedWebhooks(data.failedWebhooks);
      }
    } catch {}
  };

  const loadDuplicatePayments = async () => {
    try {
      const res = await fetch('/api/admin?action=getpayments', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const all = Array.isArray(data?.payments) ? data.payments : [];
        setDuplicatePayments(
          all.filter(
            (p: any) =>
              p?.refundNeeded ||
              p?.status === 'duplicate_refund_needed' ||
              p?.status === 'quantity_mismatch_refund_needed'
          )
        );
      }
    } catch {}
  };

  const loadEnvDiagnostics = async () => {
    try {
      const res = await fetch('/api/app?action=admingetenvdiagnostics', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setEnvDiagnostics(data?.diagnostics || data);
      }
    } catch {}
  };

  const loadMaintenanceStatus = async () => {
    try {
      const res = await fetch('/api/app?action=appconfig', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setMaintenanceMode(Boolean(data?.maintenance));
      }
    } catch {}
  };

  const loadAllAdminData = () => {
    void loadUsers();
    void loadPricingControl();
    void loadAnalystInbox();
    void loadWhiteGloveRequests();
    void loadIssuesAndCancellations();
    void loadAdminLogs();
    void loadDuplicatePayments();
    void loadEnvDiagnostics();
    void loadMaintenanceStatus();
  };

  const bootstrapAdminSession = async () => {
    setAdminAuthChecking(true);
    try {
      const res = await fetch('/api/app?action=admingetenvdiagnostics', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setEnvDiagnostics(data?.diagnostics || data);
        setAdminAuthenticated(true);
        setAdminAuthError(null);
        setAdminAuthEmail(currentUser?.email || 'Owner Admin');
        loadAllAdminData();
      } else {
        setAdminAuthenticated(false);
        if (res.status === 503) {
          const data = await res.json().catch(() => ({}));
          if (data?.error) setAdminAuthError(String(data.error));
        }
      }
    } catch {
      setAdminAuthenticated(false);
    } finally {
      setAdminAuthChecking(false);
    }
  };

  useEffect(() => {
    void bootstrapAdminSession();
  }, [currentUser?.email]);

  const handleAdminGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthError(null);
    const payload =
      adminGateMode === 'code'
        ? { code: adminCodeInput.trim() }
        : { token: adminTokenInput.trim() };

    if ((adminGateMode === 'code' && !payload.code) || (adminGateMode === 'token' && !payload.token)) {
      setAdminAuthError(adminGateMode === 'code' ? 'Enter Admin Code.' : 'Enter Admin Token.');
      return;
    }

    setAdminAuthSubmitting(true);
    try {
      const res = await fetch('/api/app?action=adminLogin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAdminAuthError(data?.error || 'Admin login failed. Check code/token.');
        return;
      }
      setAdminAuthenticated(true);
      setAdminAuthMethod((data.method as any) || adminGateMode);
      setAdminAuthEmail(String(data.email || currentUser?.email || 'Owner Admin'));
      setAdminCodeInput('');
      setAdminTokenInput('');
      setAdminAuthError(null);
      loadAllAdminData();
    } catch {
      setAdminAuthError('Network error contacting Admin verification endpoint.');
    } finally {
      setAdminAuthSubmitting(false);
    }
  };

  const handleGateGoogleLogin = () => {
    const clientId = getGoogleClientId();
    const win = window as any;
    if (!clientId || !isValidGoogleClientId(clientId) || !win.google?.accounts?.oauth2?.initTokenClient) {
      setShowGoogleGateBtn(false);
      setAdminAuthError('Google login unavailable — use Admin Code above.');
      return;
    }
    setAdminAuthError(null);
    try {
      const client = win.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: async (resp: { access_token?: string; error?: string }) => {
          if (resp.error || !resp.access_token) {
            setShowGoogleGateBtn(false);
            setAdminAuthError('Google login unavailable — use Admin Code above.');
            return;
          }
          try {
            const verified = await verifyGoogleAccessToken(resp.access_token);
            const sessionRes = await fetch('/api/app?action=session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ accessToken: resp.access_token }),
            });
            if (!sessionRes.ok) {
              setShowGoogleGateBtn(false);
              setAdminAuthError('Google account does not have admin access. Use Admin Code above.');
              return;
            }
            const diagRes = await fetch('/api/app?action=admingetenvdiagnostics', { credentials: 'include' });
            if (diagRes.ok) {
              setAdminAuthenticated(true);
              setAdminAuthMethod('google');
              setAdminAuthEmail(verified.email);
              loadAllAdminData();
            } else {
              setShowGoogleGateBtn(false);
              setAdminAuthError('Signed in with Google, but Admin role is not enabled for this email. Use Admin Code.');
            }
          } catch {
            setShowGoogleGateBtn(false);
            setAdminAuthError('Google login unavailable — use Admin Code above.');
          }
        },
        error_callback: () => {
          setShowGoogleGateBtn(false);
          setAdminAuthError('Google login unavailable — use Admin Code above.');
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch {
      setShowGoogleGateBtn(false);
      setAdminAuthError('Google login unavailable — use Admin Code above.');
    }
  };

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/app?action=adminlogout', { method: 'POST', credentials: 'include' });
    } catch {}
    setAdminAuthenticated(false);
    setAdminAuthMethod(null);
    setSelectedUser(null);
  };

  const handleToggleMaintenance = async (nextState: boolean) => {
    setSavingMaintenance(true);
    setMaintenanceMsg(null);
    try {
      const res = await fetch('/api/app?action=adminsetmaintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ maintenance: nextState }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setMaintenanceMode(Boolean(data.maintenance));
        setMaintenanceMsg(Boolean(data.maintenance) ? 'Maintenance Mode enabled for non-admin visitors.' : 'Maintenance Mode turned OFF — Platform is LIVE.');
      } else {
        setMaintenanceMsg(data?.error || 'Failed to update Maintenance Mode.');
      }
    } catch {
      setMaintenanceMsg('Network error updating Maintenance Mode.');
    } finally {
      setSavingMaintenance(false);
    }
  };

  const handleToggleLaunchDiscount = async (nextActive: boolean) => {
    setSavingPricingKey('global');
    setPricingMsg(null);
    try {
      const res = await fetch('/api/admin?action=toggle-discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'toggle_launch_discount',
          launchDiscountActive: nextActive,
          launchBadgeText: launchBadgeInput,
          countdownDays: Number(countdownDaysInput || 7),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.pricing) {
        hydratePricingDrafts(data.pricing);
        if (Array.isArray(data?.logs)) setPricingLogs(data.logs);
        onPricingUpdated?.(data.pricing);
        window.dispatchEvent(new Event('aqari:pricing-updated'));
        setPricingMsg(data.log?.message || 'Launch discount settings saved & live.');
      } else {
        setPricingMsg(data?.error || 'Failed to update launch discount');
      }
    } catch {
      setPricingMsg('Network error updating launch discount');
    } finally {
      setSavingPricingKey(null);
    }
  };

  const handleSavePlanPricing = async (planKey: PlanKey) => {
    const draft = planDrafts[planKey];
    setSavingPricingKey(planKey);
    setPricingMsg(null);
    try {
      const res = await fetch('/api/admin?action=pricing-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'update_plan',
          planKey,
          originalPrice: Number(draft.originalPrice),
          launchPrice: Number(draft.launchPrice),
          analysesLimit: Number(draft.analysesLimit),
          features: draft.featuresText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.pricing) {
        hydratePricingDrafts(data.pricing);
        if (Array.isArray(data?.logs)) setPricingLogs(data.logs);
        onPricingUpdated?.(data.pricing);
        window.dispatchEvent(new Event('aqari:pricing-updated'));
        setPricingMsg(data.log?.message || 'Plan pricing updated & live.');
      } else {
        setPricingMsg(data?.error || 'Failed to save plan pricing');
      }
    } catch {
      setPricingMsg('Network error saving plan pricing');
    } finally {
      setSavingPricingKey(null);
    }
  };

  const openUserDetail = async (email: string) => {
    setActionMsg(null);
    try {
      const [appDetailRes, forensicRes] = await Promise.all([
        fetch(`/api/app?action=adminGetUser&email=${encodeURIComponent(email)}&t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        }),
        fetch(`/api/admin?action=user&email=${encodeURIComponent(email)}&t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        }),
      ]);
      if (appDetailRes.ok) {
        const appData = await appDetailRes.json();
        const forensicData = forensicRes.ok ? await forensicRes.json() : {};
        const fu = forensicData?.user || {};
        const u = appData.user || {};
        const birthYear =
          typeof u.birthYear === 'number'
            ? u.birthYear
            : typeof fu.birthYear === 'number'
            ? fu.birthYear
            : null;
        const ageConfirmedAt = u.ageConfirmedAt || fu.ageConfirmedAt || null;
        const underageBlocked = Boolean(u.underage_blocked ?? fu.underage_blocked);
        const merged = {
          ...fu,
          ...u,
          birthYear,
          age:
            typeof birthYear === 'number'
              ? Math.max(0, new Date().getUTCFullYear() - birthYear)
              : null,
          ageConfirmed: Boolean(typeof birthYear === 'number' && ageConfirmedAt && !underageBlocked),
          ageConfirmedAt,
          underage_blocked: underageBlocked,
          displayPlan: u.plan || fu.displayPlan || 'FREE',
          planKey: u.planKey || fu.plan || 'free',
        };
        setSelectedUser(merged);
        setSelectedUserAnalyses(Array.isArray(appData.analyses) ? appData.analyses : []);
        setSelectedUserPayments(Array.isArray(appData.payments) ? appData.payments : []);
        const currentPk = String(merged.planKey || 'free');
        setActivatePlanChoice(
          currentPk === 'starter'
            ? 'STARTER'
            : currentPk === 'pro'
            ? 'PROFESSIONAL'
            : currentPk === 'enterprise'
            ? 'SOVEREIGN'
            : 'STARTER'
        );
        setActivatePeriodChoice(merged.period === 'yearly' ? 'yearly' : 'monthly');
        setPlanReason('');
        setDeactivateReason('');
        setRefundNotes('');
        setEntAnalysesLimit(fu.custom_analyses_limit !== null && fu.custom_analyses_limit !== undefined ? String(fu.custom_analyses_limit) : '');
        setEntImagePdfLimit(fu.custom_image_pdf_limit !== null && fu.custom_image_pdf_limit !== undefined ? String(fu.custom_image_pdf_limit) : '');
        setEntListingsLimit(fu.custom_listings_limit !== null && fu.custom_listings_limit !== undefined ? String(fu.custom_listings_limit) : '');
        setEntPortfolioLimit(fu.custom_portfolio_limit !== null && fu.custom_portfolio_limit !== undefined ? String(fu.custom_portfolio_limit) : '');
        setEntSeats(fu.custom_seats !== null && fu.custom_seats !== undefined ? String(fu.custom_seats) : '');
        setEntStorageGb(fu.custom_storage_gb !== null && fu.custom_storage_gb !== undefined ? String(fu.custom_storage_gb) : '');
        setEntSlaLevel(fu.sla_level ? String(fu.sla_level) : '');
        setEntContractEndDate(fu.contract_end_date ? String(fu.contract_end_date) : '');
        setEntWhiteLabelEnabled(Boolean(fu.white_label_enabled));
        setEntCustomApiEnabled(Boolean(fu.custom_api_enabled));
        setEntExtraCredits(fu.extra_credits !== undefined && fu.extra_credits !== null ? String(fu.extra_credits) : '0');
        setEntOverrideReason('');
      }
    } catch {}
  };

  const handleSaveEnterpriseLimits = async () => {
    if (!selectedUser) return;
    setSavingEntLimits(true);
    setActionMsg(null);
    const parseOptNum = (v: string) => {
      const t = v.trim();
      if (!t) return null;
      const n = Number(t);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
    };
    try {
      const res = await fetch('/api/admin?action=user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          operation: 'update_enterprise_limits',
          email: selectedUser.email,
          custom_analyses_limit: parseOptNum(entAnalysesLimit),
          custom_image_pdf_limit: parseOptNum(entImagePdfLimit),
          custom_listings_limit: parseOptNum(entListingsLimit),
          custom_portfolio_limit: parseOptNum(entPortfolioLimit),
          custom_seats: parseOptNum(entSeats),
          custom_storage_gb: parseOptNum(entStorageGb),
          sla_level: entSlaLevel.trim() || null,
          contract_end_date: entContractEndDate.trim() || null,
          white_label_enabled: entWhiteLabelEnabled,
          custom_api_enabled: entCustomApiEnabled,
          extra_credits: parseOptNum(entExtraCredits) ?? 0,
          reason: entOverrideReason.trim() || 'Admin Enterprise Contract & Credits update',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setActionMsg('Enterprise contract overrides & extra credits saved.');
        await openUserDetail(selectedUser.email);
        await loadUsers();
      } else {
        setActionMsg(data?.error || 'Failed to update enterprise limits.');
      }
    } catch {
      setActionMsg('Network error updating enterprise limits.');
    } finally {
      setSavingEntLimits(false);
    }
  };

  const handleActivatePlan = async () => {
    if (!selectedUser) return;
    if (!planReason.trim()) {
      setActionMsg('Reason is mandatory to activate a plan.');
      return;
    }
    try {
      const res = await fetch('/api/app?action=adminActivatePlan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: selectedUser.email,
          plan: activatePlanChoice,
          period: activatePeriodChoice,
          reason: planReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const daysLabel = activatePeriodChoice === 'yearly' ? '360 days' : '30 days';
        setActionMsg(`Activated ${activatePlanChoice} (${activatePeriodChoice}, ${daysLabel}) & logged in Audit Log.`);
        setPlanReason('');
        await openUserDetail(selectedUser.email);
        await loadUsers(search, userSearchFilter, usersPage);
      } else {
        setActionMsg(data?.error || 'Failed to activate plan');
      }
    } catch {
      setActionMsg('Network error activating plan');
    }
  };

  const handleDeactivatePlan = async () => {
    if (!selectedUser) return;
    if (!deactivateReason.trim()) {
      setActionMsg('Reason is mandatory to deactivate a user plan.');
      return;
    }
    try {
      const res = await fetch('/api/app?action=adminDeactivatePlan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: selectedUser.email,
          reason: deactivateReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setActionMsg('Plan deactivated -> FREE & logged in Audit Log.');
        setDeactivateReason('');
        await openUserDetail(selectedUser.email);
        await loadUsers(search, userSearchFilter, usersPage);
      } else {
        setActionMsg(data?.error || 'Failed to deactivate plan');
      }
    } catch {
      setActionMsg('Network error deactivating plan');
    }
  };

  const handleRefundDecision = async (status: 'denied' | 'approved' | 'pending') => {
    if (!selectedUser) return;
    try {
      const res = await fetch('/api/admin?action=refund-decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: selectedUser.email,
          status,
          notes: refundNotes.trim() || selectedUser.refundEvaluation?.verdict || '',
        }),
      });
      if (res.ok) {
        setActionMsg(`Refund marked ${status.toUpperCase()} in timeline.`);
        setRefundNotes('');
        await openUserDetail(selectedUser.email);
        await loadUsers(search, userSearchFilter, usersPage);
      }
    } catch {}
  };

  if (adminAuthChecking) {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex items-center justify-center p-6">
        <div className="glass-panel p-8 rounded-3xl border border-[#D4AF37]/30 text-center space-y-3 max-w-sm w-full font-mono text-xs">
          <ShieldCheck className="w-8 h-8 text-[#D4AF37] mx-auto animate-pulse" />
          <div className="text-white font-bold">Checking Admin Session...</div>
        </div>
      </div>
    );
  }

  if (!adminAuthenticated) {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex items-center justify-center p-4 sm:p-8 relative z-20">
        <div className="w-full max-w-md glass-panel p-7 sm:p-9 rounded-[32px] border border-[#D4AF37]/40 shadow-[0_25px_80px_rgba(0,0,0,0.9)] space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 mx-auto flex items-center justify-center">
              <Lock className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <div className="text-[11px] font-mono text-[#D4AF37] uppercase tracking-wider font-bold">
              DARZONIQ ADMIN CONSOLE
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Admin Login Gate</h1>
            <p className="text-xs text-zinc-400">
              Sign in with your Vercel Admin Code or Admin Token. Google Sign-In is optional.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/60 border border-white/10 text-xs font-mono">
            <button
              type="button"
              onClick={() => {
                setAdminGateMode('code');
                setAdminAuthError(null);
              }}
              className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer ${
                adminGateMode === 'code' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              1. Admin Code
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminGateMode('token');
                setAdminAuthError(null);
              }}
              className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer ${
                adminGateMode === 'token' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              2. Admin Token
            </button>
          </div>

          {adminAuthError && (
            <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-mono flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{adminAuthError}</span>
            </div>
          )}

          <form onSubmit={handleAdminGateSubmit} className="space-y-3">
            {adminGateMode === 'code' ? (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono text-zinc-300 uppercase">
                  Admin Code (ADMIN_CODE)
                </label>
                <input
                  type="password"
                  required
                  value={adminCodeInput}
                  onChange={(e) => setAdminCodeInput(e.target.value)}
                  placeholder="Enter Vercel ADMIN_CODE"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white text-sm font-mono outline-none min-h-[44px]"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono text-zinc-300 uppercase">
                  Admin Token (ADMIN_TOKEN)
                </label>
                <input
                  type="password"
                  required
                  value={adminTokenInput}
                  onChange={(e) => setAdminTokenInput(e.target.value)}
                  placeholder="Enter Vercel ADMIN_TOKEN"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white text-sm font-mono outline-none min-h-[44px]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={adminAuthSubmitting}
              className="w-full py-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-60"
            >
              <Key className="w-4 h-4" />
              <span>
                {adminAuthSubmitting
                  ? 'Verifying...'
                  : adminGateMode === 'code'
                  ? 'Unlock with Admin Code'
                  : 'Unlock with Admin Token'}
              </span>
            </button>
          </form>

          {showGoogleGateBtn && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={handleGateGoogleLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono text-zinc-200 transition cursor-pointer min-h-[44px]"
              >
                3. Optional: Sign in with Owner Google
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onRedirectHome()}
            className="w-full py-2 text-center text-xs font-mono text-zinc-400 hover:text-white transition cursor-pointer"
          >
            ← Back to Site
          </button>

          <footer className="pt-3 border-t border-white/[0.08] text-[11px] font-mono text-zinc-500 text-center leading-relaxed">
            © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
          </footer>
        </div>
      </div>
    );
  }

  const clientGoogleConfigured = isValidGoogleClientId(getGoogleClientId());
  const clientPaddleTokenType = classifyPaddleClientTokenPrefix(getPaddleClientToken());
  const clientPaddleOk = clientPaddleTokenType === 'live' || clientPaddleTokenType === 'sandbox';

  return (
    <div className="min-h-screen bg-black text-slate-100 p-4 sm:p-8 relative z-20">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#D4AF37] uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>OWNER FORENSIC EVIDENCE CONSOLE • DARZONIQ SUPPORT</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Admin Compliance &amp; Dispute Evidence Dashboard
            </h1>
            <p className="text-xs font-mono text-zinc-400 mt-1">
              Authenticated Admin: {adminAuthEmail || currentUser?.email || 'Owner Admin'}
              {adminAuthMethod ? ` (${adminAuthMethod.toUpperCase()})` : ''} • DARZONIQ Support:{' '}
              <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline">
                loomorastudios@gmail.com
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <button
              type="button"
              onClick={() => setAdminTab('users')}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'users'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Users ({usersTotal})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('analyst');
                loadAnalystInbox();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'analyst'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>
                ANALYST INBOX ({analystThreads.filter((t) => (t.unreadForAdmin || 0) > 0 || t.status === 'Open').length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('whiteglove');
                loadWhiteGloveRequests();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'whiteglove'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>
                WHITE-GLOVE REQUESTS ({wgRequests.filter((r) => r.status !== 'Done').length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('pricing')}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'pricing'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <DollarSign className="w-4 h-4" />
              <span>Pricing Control</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('benchmarks');
                loadBenchmarks();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'benchmarks'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Database className="w-4 h-4" />
              <span>Market Benchmarks</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('demo')}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'demo'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <span>Demo Analyze</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('issues');
                loadIssuesAndCancellations();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'issues'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
              <span>
                ISSUES ({issuesList.filter((i) => i.issue_status === 'reported').length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('logs');
                loadAdminLogs();
                loadDuplicatePayments();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'logs'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>ADMIN BACKUP &amp; EMAIL ALERTS ({emailLogs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('auditlog');
                loadAuditLog(1);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 cursor-pointer border transition min-h-[44px] ${
                adminTab === 'auditlog'
                  ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                  : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Audit Log</span>
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="px-3.5 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-xs font-mono text-rose-200 flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Admin</span>
            </button>
            <button
              type="button"
              onClick={() => onRedirectHome()}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-mono text-white flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4 text-[#D4AF37]" />
              <span>Return to App</span>
            </button>
          </div>
        </div>

        {/* Maintenance Mode Control & Missing Vercel Env Diagnostics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs font-mono">
          <div className="lg:col-span-5 glass-panel p-4 border border-white/10 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-[#D4AF37] font-bold uppercase flex items-center gap-1.5">
                  <Power className="w-3.5 h-3.5" />
                  <span>Maintenance Mode Control</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Persistent site-wide switch. Admin console remains accessible while active.
                </p>
              </div>
              <button
                type="button"
                disabled={savingMaintenance}
                onClick={() => void handleToggleMaintenance(!maintenanceMode)}
                className={`px-3.5 py-2 rounded-xl font-bold uppercase cursor-pointer border transition shrink-0 min-h-[40px] ${
                  maintenanceMode
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200 hover:bg-emerald-500/20 hover:border-emerald-500/50 hover:text-emerald-200'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-rose-500/20 hover:border-rose-500/50 hover:text-rose-200'
                }`}
              >
                {savingMaintenance
                  ? 'Updating...'
                  : maintenanceMode
                  ? 'MAINTENANCE ON (Turn OFF)'
                  : 'LIVE (Turn Maintenance ON)'}
              </button>
            </div>
            {maintenanceMsg && (
              <div className="text-[11px] text-emerald-300">{maintenanceMsg}</div>
            )}
          </div>

          <div className="lg:col-span-7 glass-panel p-4 border border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#D4AF37] font-bold uppercase">
                Vercel Environment Diagnostics (Safe Key Checks Only)
              </span>
              <button
                type="button"
                onClick={() => void loadEnvDiagnostics()}
                className="text-[11px] text-zinc-400 hover:text-white underline cursor-pointer"
              >
                Re-check
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {[
                { key: 'ADMIN_CODE', ok: Boolean(envDiagnostics?.adminCodeConfigured) },
                { key: 'ADMIN_TOKEN', ok: Boolean(envDiagnostics?.adminTokenConfigured) },
                { key: 'PADDLE_API_KEY', ok: Boolean(envDiagnostics?.paddleApiKeyConfigured) },
                { key: 'PADDLE_WEBHOOK_SECRET', ok: Boolean(envDiagnostics?.paddleWebhookSecretConfigured) },
                { key: 'SESSION_SECRET', ok: Boolean(envDiagnostics?.sessionSecretConfigured) },
                { key: 'RESEND_API_KEY', ok: Boolean(envDiagnostics?.resendApiKeyConfigured) },
                { key: 'EXTRA_PIECES_PRICES', ok: Boolean(envDiagnostics?.extraPiecesConfigured) },
                { key: 'VITE_GOOGLE_CLIENT_ID', ok: clientGoogleConfigured },
                { key: 'VITE_PADDLE_CLIENT_TOKEN', ok: clientPaddleOk },
              ].map((item) => (
                <span
                  key={item.key}
                  className={`px-2 py-0.5 rounded border ${
                    item.ok
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  }`}
                >
                  {item.key}: {item.ok ? 'SET' : 'MISSING'}
                </span>
              ))}
            </div>
            {/* All 9 Required Paddle Price Envs Status */}
            <div className="pt-1 border-t border-white/[0.08] space-y-1">
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                All 9 Required Paddle Price Envs:
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {[
                  'PADDLE_PRICE_ID_STARTER_MONTHLY',
                  'PADDLE_PRICE_ID_STARTER_YEARLY',
                  'PADDLE_PRICE_ID_PRO_MONTHLY',
                  'PADDLE_PRICE_ID_PRO_YEARLY',
                  'PADDLE_PRICE_ID_SOVEREIGN_MONTHLY',
                  'PADDLE_PRICE_ID_SOVEREIGN_YEARLY',
                  'PADDLE_PRICE_ID_CREDIT_25',
                  'PADDLE_PRICE_ID_CREDIT_100',
                  'PADDLE_PRICE_ID_CREDIT_500',
                ].map((envName) => {
                  const ok = Boolean(envDiagnostics?.paddlePricesConfigured?.[envName]);
                  return (
                    <span
                      key={envName}
                      className={`px-2 py-0.5 rounded border ${
                        ok
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-rose-500/15 border-rose-500/40 text-rose-300 font-bold'
                      }`}
                    >
                      {envName}: {ok ? 'SET' : 'MISSING'}
                    </span>
                  );
                })}
              </div>
            </div>
            {((envDiagnostics?.missing?.length || 0) > 0 ||
              (envDiagnostics?.missingExtraPieces?.length || 0) > 0 ||
              (envDiagnostics?.missingPaddlePrices?.length || 0) > 0) && (
              <div className="text-[11px] text-amber-300">
                Missing in Vercel Production:{' '}
                {Array.from(
                  new Set([
                    ...(envDiagnostics?.missing || []),
                    ...(envDiagnostics?.missingExtraPieces || []),
                    ...(envDiagnostics?.missingPaddlePrices || []),
                  ])
                ).join(', ')}
              </div>
            )}
          </div>
        </div>

        {/* Duplicate / Quantity > 1 Refund Alert Strip */}
        {duplicatePayments.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/50 text-xs font-mono text-amber-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Refund / Manual Review Needed:</strong> {duplicatePayments.length} transaction(s) flagged (Duplicate or Quantity &gt; 1).
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setAdminTab('logs');
                void loadDuplicatePayments();
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-black font-bold cursor-pointer"
            >
              Inspect Flagged Payments
            </button>
          </div>
        )}

        {/* PRICING CONTROL TAB */}
        {adminTab === 'pricing' && (
          <div className="space-y-6">
            {pricingMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{pricingMsg}</span>
              </div>
            )}

            {/* Global Launch Discount Control */}
            <div className="glass-panel p-5 border border-[#D4AF37]/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#D4AF37] font-bold uppercase">
                    <Flame className="w-4 h-4" />
                    <span>Launch Discount Control (Live Checkout &amp; Pricing Page)</span>
                  </div>
                  <p className="text-xs font-mono text-zinc-400 mt-1">
                    When ON, checkout uses launchPrice. Toggle OFF to switch checkout and pricing page to originalPrice immediately without redeploy.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingPricingKey === 'global'}
                  onClick={() => handleToggleLaunchDiscount(!(pricingState?.launchDiscountActive ?? true))}
                  className={`px-4 py-2.5 rounded-xl text-xs font-mono font-black uppercase tracking-wider cursor-pointer transition shrink-0 ${
                    pricingState?.launchDiscountActive ?? true
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-500/50'
                      : 'bg-rose-950/60 text-rose-300 border border-rose-500/50 hover:bg-emerald-500/20 hover:text-emerald-300'
                  }`}
                >
                  {pricingState?.launchDiscountActive ?? true
                    ? 'Launch Discount ON (Click to Turn OFF)'
                    : 'Launch Discount OFF (Click to Turn ON)'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                    Launch Badge Text
                  </label>
                  <input
                    type="text"
                    value={launchBadgeInput}
                    onChange={(e) => setLaunchBadgeInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                    Countdown Days Remaining
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      data-numeric="true"
                      lang="en"
                      dir="ltr"
                      inputMode="decimal"
                      autoComplete="off"
                      style={EN_ADMIN_INPUT_STYLE}
                      value={countdownDaysInput}
                      onChange={(e) => setCountdownDaysInput(sanitizeEnglishDecimal(e.target.value, false))}
                      className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                    />
                    <button
                      type="button"
                      disabled={savingPricingKey === 'global'}
                      onClick={() => handleToggleLaunchDiscount(pricingState?.launchDiscountActive ?? true)}
                      className="px-3 py-2 rounded-xl bg-[#D4AF37] text-black font-bold cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Per-Plan Editors */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {(['starter', 'pro', 'enterprise', 'institutional'] as const).map((planKey) => {
                const draft = planDrafts[planKey];
                const title =
                  planKey === 'starter'
                    ? 'STARTER'
                    : planKey === 'pro'
                    ? 'PROFESSIONAL'
                    : planKey === 'enterprise'
                    ? 'SOVEREIGN'
                    : 'ENTERPRISE';
                return (
                  <div
                    key={planKey}
                    className="glass-panel p-5 border border-white/10 space-y-3.5 text-xs font-mono"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <span className="text-sm font-bold text-[#D4AF37]">{title}</span>
                      <span className="text-[10px] text-zinc-400">
                        Active: $
                        {(pricingState?.launchDiscountActive ?? true)
                          ? draft.launchPrice
                          : draft.originalPrice}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                          Original Price ($)
                        </label>
                        <input
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_ADMIN_INPUT_STYLE}
                          value={draft.originalPrice}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [planKey]: {
                                ...prev[planKey],
                                originalPrice: sanitizeEnglishDecimal(e.target.value, true),
                              },
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                          Launch Price ($)
                        </label>
                        <input
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_ADMIN_INPUT_STYLE}
                          value={draft.launchPrice}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [planKey]: {
                                ...prev[planKey],
                                launchPrice: sanitizeEnglishDecimal(e.target.value, true),
                              },
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl bg-black/60 border border-[#D4AF37]/40 text-[#D4AF37] font-bold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                        Analyses Limit (30 Days)
                      </label>
                      <input
                        type="text"
                        data-numeric="true"
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_ADMIN_INPUT_STYLE}
                        value={draft.analysesLimit}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [planKey]: {
                              ...prev[planKey],
                              analysesLimit: sanitizeEnglishDecimal(e.target.value, false),
                            },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-zinc-400 uppercase mb-1">
                        Features List (one per line)
                      </label>
                      <textarea
                        rows={5}
                        value={draft.featuresText}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [planKey]: { ...prev[planKey], featuresText: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-zinc-200 text-[11px] leading-relaxed"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={savingPricingKey === planKey}
                      onClick={() => handleSavePlanPricing(planKey)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingPricingKey === planKey ? 'Saving...' : `Save ${title} Pricing`}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Pricing Change Audit Log */}
            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="text-xs font-mono font-bold text-white uppercase flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D4AF37]" />
                <span>Pricing Change Audit Log ({pricingLogs.length})</span>
              </div>
              <div className="rounded-2xl bg-black/60 border border-white/10 p-4 max-h-60 overflow-y-auto space-y-2 text-xs font-mono">
                {pricingLogs.length === 0 ? (
                  <div className="text-zinc-500">No pricing changes recorded yet.</div>
                ) : (
                  pricingLogs.map((log: any) => (
                    <div
                      key={log.id}
                      className="py-1.5 border-b border-white/[0.05] last:border-0 text-zinc-200"
                    >
                      {log.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {adminTab === 'demo' && <AdminDemoAnalyze />}

        {adminTab === 'users' && (
          <>
        {/* Server-Side Search & Filter (20 per page) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setUsersPage(1);
            loadUsers(search, userSearchFilter, 1);
          }}
          className="glass-panel p-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3"
        >
          <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                const v = e.target.value;
                setSearch(v);
                setUsersPage(1);
                loadUsers(v, userSearchFilter, 1);
              }}
              placeholder="Search user by email..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-white outline-none focus:border-[#D4AF37] min-h-[44px]"
            />
          </div>

          <select
            value={userSearchFilter}
            onChange={(e) => {
              const nextF = e.target.value as 'all' | 'paid' | 'free' | 'expired' | 'active';
              setUserSearchFilter(nextF);
              setUsersPage(1);
              loadUsers(search, nextF, 1);
            }}
            className="w-full sm:w-auto px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-xs font-mono text-white min-h-[44px]"
          >
            <option value="all">Filter: All Users</option>
            <option value="paid">Paid Plans</option>
            <option value="free">Free Plan</option>
            <option value="active">Active Only</option>
            <option value="expired">Expired Only</option>
          </select>

          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#D4AF37] text-black text-xs font-mono font-bold cursor-pointer hover:brightness-110 min-h-[44px]"
          >
            Search
          </button>
        </form>

        {/* Failed Webhook Security Alerts */}
        {failedWebhooks.length > 0 && (
          <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-500/40 text-xs font-mono text-rose-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              <span>
                Security Log: {failedWebhooks.length} invalid/unsigned webhook attempt(s) rejected. Latest:{' '}
                {failedWebhooks[0]?.reason}
              </span>
            </div>
          </div>
        )}

        {/* Paginated Users Table (20/page) */}
        <div className="glass-panel overflow-hidden border border-white/10">
          <div className="md:hidden divide-y divide-white/[0.06] text-xs font-mono">
            {loading ? (
              <div className="py-8 text-center text-zinc-500">Loading forensic user database...</div>
            ) : users.length === 0 ? (
              <div className="py-8 text-center text-zinc-500">No matching user records found.</div>
            ) : (
              users.map((u) => {
                const expStr = u.expiryDate || u.planExpiresAt;
                const remAnalyses =
                  typeof u.analysesLeft === 'number'
                    ? u.analysesLeft
                    : Math.max(0, Number(u.totalAnalyses || 0) - Number(u.analysesCount || 0));
                const extraPieces = Number(u.extraCredits || 0);
                const periodLabel = u.period ? String(u.period).toUpperCase() : '—';
                return (
                  <div
                    key={u.email}
                    onClick={() => openUserDetail(u.email)}
                    className="w-full text-left p-4 space-y-2 hover:bg-[#D4AF37]/10 transition cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-white break-all">{u.email}</span>
                      <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] font-bold shrink-0">
                        {u.plan}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-zinc-500">Period: </span>
                        <span className="text-emerald-300 font-bold">{periodLabel}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Pieces: </span>
                        <span className="text-white font-bold">
                          {remAnalyses}
                          {extraPieces > 0
                            ? ` (${Math.max(0, remAnalyses - extraPieces)} Plan + ${extraPieces} Extra)`
                            : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Status: </span>
                        <span className="text-zinc-200 uppercase font-bold">{u.status}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Expiry: </span>
                        <span className="text-zinc-300">{expStr ? String(expStr).slice(0, 10) : '-'}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-zinc-500">Age: </span>
                        {u.underage_blocked ? (
                          <span className="text-rose-400 font-bold">Under 18 Blocked ({u.age ?? '—'})</span>
                        ) : u.ageConfirmed && typeof u.age === 'number' ? (
                          <span className="text-emerald-300 font-bold">{u.age} ✓ Confirmed</span>
                        ) : (
                          <span className="text-amber-300 font-bold">Pending</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void openUserDetail(u.email);
                      }}
                      className="w-full py-2 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37] text-[#D4AF37] hover:text-black font-bold text-xs cursor-pointer"
                    >
                      Activate / Inspect
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-white/[0.04] border-b border-white/10 text-zinc-400 uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Pieces</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Age</th>
                  <th className="py-3 px-4">Total Paid ($)</th>
                  <th className="py-3 px-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-zinc-500">
                      Loading forensic user database...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-zinc-500">
                      No matching user records found.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const expStr = u.expiryDate || u.planExpiresAt;
                    const remAnalyses =
                      typeof u.analysesLeft === 'number'
                        ? u.analysesLeft
                        : Math.max(0, Number(u.totalAnalyses || 0) - Number(u.analysesCount || 0));
                    const extraPieces = Number(u.extraCredits || 0);
                    const periodLabel = u.period ? String(u.period).toUpperCase() : '—';
                    return (
                      <tr
                        key={u.email}
                        onClick={() => openUserDetail(u.email)}
                        className="hover:bg-[#D4AF37]/10 cursor-pointer transition"
                      >
                        <td className="py-3 px-4 font-bold text-white">{u.email}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] font-bold">
                            {u.plan}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            periodLabel === 'YEARLY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : periodLabel === 'MONTHLY'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'text-zinc-500'
                          }`}>
                            {periodLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-400">
                          {expStr ? String(expStr).slice(0, 10) : '-'}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#D4AF37]">
                          {remAnalyses}
                          {extraPieces > 0 && (
                            <span className="ml-1.5 text-[10px] text-emerald-300">
                              ({Math.max(0, remAnalyses - extraPieces)} Plan + {extraPieces} Extra)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              u.isExpired || u.status === 'expired' || u.status === 'locked'
                                ? 'bg-rose-500/20 text-rose-300'
                                : u.status === 'exhausted'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {u.underage_blocked ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300">
                              Under 18 ({u.age ?? '—'})
                            </span>
                          ) : u.ageConfirmed && typeof u.age === 'number' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                              {u.age} ✓
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-emerald-400 font-bold">
                          ${u.totalPaidUSD || 0}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openUserDetail(u.email);
                            }}
                            className="px-3 py-1 rounded-lg bg-[#D4AF37] hover:brightness-110 text-black font-bold text-[11px] cursor-pointer"
                          >
                            Activate
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 border-t border-white/10 text-xs font-mono text-zinc-400">
            <span>
              Page {usersPage} of {usersTotalPages} • Total matching users: {usersTotal}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={usersPage <= 1 || loading}
                onClick={() => {
                  const p = Math.max(1, usersPage - 1);
                  setUsersPage(p);
                  loadUsers(search, userSearchFilter, p);
                }}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 cursor-pointer min-h-[44px]"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={usersPage >= usersTotalPages || loading}
                onClick={() => {
                  const p = Math.min(usersTotalPages, usersPage + 1);
                  setUsersPage(p);
                  loadUsers(search, userSearchFilter, p);
                }}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 cursor-pointer min-h-[44px]"
              >
                Next
              </button>
            </div>
          </div>
        </div>
          </>
        )}

        {/* ANALYST INBOX TAB */}
        {adminTab === 'analyst' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Client Threads List */}
            <div className="lg:col-span-4 glass-panel p-4 border border-white/10 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-[#D4AF37]">
                  Sovereign Client Threads ({analystThreads.length})
                </span>
                <button
                  type="button"
                  onClick={loadAnalystInbox}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              {analystThreads.length === 0 ? (
                <div className="text-xs font-mono text-zinc-500 py-8 text-center">
                  No analyst desk messages yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto">
                  {analystThreads.map((t) => (
                    <button
                      key={t.email}
                      type="button"
                      onClick={() => openAnalystThread(t.email)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer font-mono text-xs space-y-1 ${
                        selectedThreadEmail === t.email
                          ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                          : 'bg-black/40 border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold truncate">{t.email}</span>
                        {(t.unreadForAdmin || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                            {t.unreadForAdmin}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="text-[#D4AF37] font-bold">{t.status}</span>
                        <span>{t.updatedAt ? new Date(t.updatedAt).toLocaleString('en-US') : '-'}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Conversation & Reply Workspace */}
            <div className="lg:col-span-8 glass-panel p-5 border border-white/10 space-y-4">
              {!activeThread ? (
                <div className="text-xs font-mono text-zinc-500 py-16 text-center">
                  Select a Sovereign client conversation to read questions and send replies.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <div className="text-sm font-bold text-white font-mono">{activeThread.email}</div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Status: <strong className="text-[#D4AF37]">{activeThread.status}</strong> • Client Saved Analyses:{' '}
                        {activeClientSaved.length}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseThread}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-white cursor-pointer"
                    >
                      Mark Closed
                    </button>
                  </div>

                  {analystAdminMsg && (
                    <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-200">
                      {analystAdminMsg}
                    </div>
                  )}

                  <div className="max-h-72 overflow-y-auto space-y-2.5 p-3 rounded-xl bg-black/50 border border-white/10">
                    {(activeThread.messages || []).map((m) => {
                      const isRead = Boolean(m.read_at || m.status === 'read' || m.is_read);
                      const isPayCard = m.type === 'payment_link' && Boolean(m.payment_data?.url || m.paymentLink);
                      const payUrl = m.payment_data?.url || m.paymentLink || '';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${m.sender === 'admin' ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3 py-2 text-xs font-mono space-y-1 ${
                              isPayCard
                                ? 'bg-[#171207] border border-[#D4AF37]/60 text-white'
                                : m.sender === 'admin'
                                ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-white'
                                : 'bg-zinc-900 border border-white/15 text-zinc-200'
                            }`}
                          >
                            <div className="text-[10px] text-zinc-400 font-bold flex items-center justify-between gap-2">
                              <span>
                                {m.sender === 'admin' ? 'Admin (You)' : activeThread.email} •{' '}
                                {new Date(m.timestamp).toLocaleString('en-US')}
                              </span>
                              {m.sender === 'admin' && (
                                <span className={isRead ? 'text-emerald-400' : 'text-zinc-500'}>
                                  {isRead ? '✓✓ Read' : '✓✓ Delivered'}
                                </span>
                              )}
                            </div>
                            {m.attachedAnalysisTitle && (
                              <div className="text-[10px] text-[#D4AF37]">
                                Attached: {m.attachedAnalysisTitle} {m.attachedAnalysisSummary ? `(${m.attachedAnalysisSummary})` : ''}
                              </div>
                            )}
                            {m.replyByDate && <div className="text-[10px] text-amber-300">Requested reply by: {m.replyByDate}</div>}
                            {m.attachmentPdfNote && <div className="text-[10px] text-emerald-300">PDF/Memo Ref: {m.attachmentPdfNote}</div>}
                            {isPayCard ? (
                              <div className="space-y-1.5 pt-0.5">
                                <div className="text-[10px] text-[#D4AF37] uppercase tracking-wider font-bold">
                                  Custom Payment Link Card
                                </div>
                                <div className="whitespace-pre-wrap text-white font-semibold">{m.text}</div>
                                {payUrl && (
                                  <a
                                    href={payUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block px-3 py-1 rounded-lg bg-[#D4AF37] text-black font-bold text-[10px] hover:bg-[#E5C158]"
                                  >
                                    Open Checkout ↗
                                  </a>
                                )}
                              </div>
                            ) : (
                              <div className="whitespace-pre-wrap">{m.text}</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5 text-xs font-mono">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={replyAttachedIdx}
                        onChange={(e) => setReplyAttachedIdx(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white outline-none"
                      >
                        <option value="">Attach client saved analysis (optional)</option>
                        {activeClientSaved.map((s, idx) => (
                          <option key={s.id || idx} value={String(idx)}>
                            {s.property} ({s.city}) - {s.capRate}% Cap
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={replyPdfNote}
                        onChange={(e) => setReplyPdfNote(e.target.value)}
                        placeholder="Optional PDF / Memo reference note..."
                        className="px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white outline-none"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write your institutional analyst response..."
                      className="w-full p-3 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-[#D4AF37]"
                    />
                    <button
                      type="button"
                      disabled={sendingReply}
                      onClick={handleSendAnalystReply}
                      className="px-4 py-2.5 rounded-xl bg-[#D4AF37] text-black font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sendingReply ? 'Sending Reply...' : 'Send Reply'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* WHITE-GLOVE REQUESTS & COMPLEX MULTI-PROPERTY WORKSPACE TAB */}
        {adminTab === 'whiteglove' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Requests Queue */}
            <div className="lg:col-span-4 glass-panel p-4 border border-white/10 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-emerald-400">
                  White-Glove Queue ({wgRequests.length})
                </span>
                <button
                  type="button"
                  onClick={loadWhiteGloveRequests}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              {wgRequests.length === 0 ? (
                <div className="text-xs font-mono text-zinc-500 py-8 text-center">
                  No White-Glove underwriting briefs submitted yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-[600px] overflow-y-auto">
                  {wgRequests.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectWhiteGloveRequest(r)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer font-mono text-xs space-y-1 ${
                        selectedWgId === r.id
                          ? 'bg-emerald-950/40 border-emerald-400 text-white'
                          : 'bg-black/40 border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold truncate">{r.propertyTitle || r.id}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.status === 'Done'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        {r.email} • {r.targetCity || '-'} • {r.currency || 'USD'}{' '}
                        {Number(r.valuation || 0).toLocaleString('en-US')}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Complex Analysis Builder */}
            <div className="lg:col-span-8 glass-panel p-5 border border-white/10 space-y-4 text-xs font-mono">
              {!selectedWgId ? (
                <div className="text-zinc-500 py-16 text-center">
                  Select a White-Glove request from the queue to open Complex Multi-Property Underwriting Workspace.
                </div>
              ) : (
                (() => {
                  const activeReq = wgRequests.find((x) => x.id === selectedWgId);
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                        <div>
                          <div className="text-sm font-bold text-white">{activeReq?.propertyTitle || selectedWgId}</div>
                          <div className="text-[11px] text-zinc-400">
                            Client: {activeReq?.email} • City: {activeReq?.targetCity} • Notes:{' '}
                            {activeReq?.goalNotes || activeReq?.brief || 'None'}
                          </div>
                        </div>
                        {activeReq?.deliverable && (
                          <button
                            type="button"
                            disabled={isExportingWgPdf}
                            onClick={async () => {
                              if (isExportingWgPdf) return;
                              setIsExportingWgPdf(true);
                              try {
                                const { downloadWhiteGlovePdf } = await import('../utils/pdfExport');
                                downloadWhiteGlovePdf({
                                  deliverable: activeReq.deliverable!,
                                  userEmail: activeReq.email,
                                });
                              } finally {
                                setIsExportingWgPdf(false);
                              }
                            }}
                            className="px-3.5 py-2 rounded-lg bg-[#D4AF37] text-black font-bold flex items-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isExportingWgPdf ? 'Exporting...' : 'Preview PDF'}</span>
                          </button>
                        )}
                      </div>

                      {wgAdminMsg && (
                        <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200">
                          {wgAdminMsg}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          value={wgDraftTitle}
                          onChange={(e) => setWgDraftTitle(e.target.value)}
                          placeholder="Deliverable Report Title"
                          className="sm:col-span-3 px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white outline-none"
                        />
                        <div className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-[#D4AF37] font-bold flex items-center justify-center">
                          USD ($)
                        </div>
                      </div>

                      {/* Multi-Property Lines */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold uppercase text-zinc-300">
                            Modeled Properties ({wgDraftProps.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setWgDraftProps((prev) => [
                                ...prev,
                                {
                                  id: `prop_${Date.now()}_${prev.length + 1}`,
                                  title: `Property #${prev.length + 1}`,
                                  cityInput: 'Muscat (Oman OM)',
                                  currency: 'USD',
                                  valuation: '650000',
                                  monthlyRent: '4500',
                                  equityPct: '30',
                                  ratePct: '5.5',
                                  opexPct: '15',
                                  spvNote: '',
                                },
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ Add Property</span>
                          </button>
                        </div>

                        {wgDraftProps.map((prop, pIdx) => {
                          const cOptions =
                            prop.cityInput.trim().length >= 2
                              ? searchCities(prop.cityInput.replace(/\s*\([^)]*\)\s*$/, ''), 15)
                              : ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York']
                                  .map((n) => findCityEntry(n))
                                  .filter((c): c is CityEntry => Boolean(c));
                          return (
                            <div
                              key={prop.id}
                              className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-2.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#D4AF37]">Asset #{pIdx + 1}</span>
                                {wgDraftProps.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setWgDraftProps((prev) => prev.filter((item) => item.id !== prop.id))
                                    }
                                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  type="text"
                                  value={prop.title}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) => (x.id === prop.id ? { ...x, title: e.target.value } : x))
                                    )
                                  }
                                  placeholder="Property Name"
                                  className="px-2.5 py-2 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                                <div className="relative">
                                  <input
                                    type="text"
                                    value={prop.cityInput}
                                    onFocus={() => setWgOpenCityRowId(prop.id)}
                                    onBlur={() => setTimeout(() => setWgOpenCityRowId(null), 180)}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setWgOpenCityRowId(prop.id);
                                      setWgDraftProps((prev) =>
                                        prev.map((x) => (x.id === prop.id ? { ...x, cityInput: val } : x))
                                      );
                                    }}
                                    placeholder="City (type 2+ chars)"
                                    className="w-full px-2.5 py-2 rounded-lg bg-black/60 border border-white/10 text-white"
                                  />
                                  {wgOpenCityRowId === prop.id && cOptions.length > 0 && (
                                    <div className="absolute z-40 left-0 right-0 mt-1 max-h-40 overflow-y-auto rounded-lg bg-zinc-950 border border-[#D4AF37]/40 divide-y divide-white/[0.06]">
                                      {cOptions.map((c) => (
                                        <button
                                          key={`${prop.id}-${c.city}-${c.countryCode}`}
                                          type="button"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            setWgOpenCityRowId(null);
                                            setWgDraftProps((prev) =>
                                              prev.map((x) =>
                                                x.id === prop.id
                                                  ? { ...x, cityInput: `${c.city} (${c.country} ${c.countryCode})` }
                                                  : x
                                              )
                                            );
                                          }}
                                          className="w-full text-left px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-[#D4AF37]/20 cursor-pointer"
                                        >
                                          {c.city} ({c.country} {c.countryCode})
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <div className="px-2.5 py-2 rounded-lg bg-zinc-900 border border-white/10 text-[#D4AF37] font-bold flex items-center justify-center">
                                  USD ($)
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                <input
                                  type="text"
                                  data-numeric="true"
                                  lang="en"
                                  dir="ltr"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={prop.valuation}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) =>
                                        x.id === prop.id
                                          ? { ...x, valuation: sanitizeEnglishDecimal(e.target.value, true) }
                                          : x
                                      )
                                    )
                                  }
                                  placeholder="Valuation (USD)"
                                  className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                                <input
                                  type="text"
                                  data-numeric="true"
                                  lang="en"
                                  dir="ltr"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={prop.monthlyRent}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) =>
                                        x.id === prop.id
                                          ? { ...x, monthlyRent: sanitizeEnglishDecimal(e.target.value, true) }
                                          : x
                                      )
                                    )
                                  }
                                  placeholder="Rent/mo (USD)"
                                  className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                                <input
                                  type="text"
                                  data-numeric="true"
                                  lang="en"
                                  dir="ltr"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={prop.equityPct}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) =>
                                        x.id === prop.id
                                          ? { ...x, equityPct: sanitizeEnglishDecimal(e.target.value, true) }
                                          : x
                                      )
                                    )
                                  }
                                  placeholder="Equity %"
                                  className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                                <input
                                  type="text"
                                  data-numeric="true"
                                  lang="en"
                                  dir="ltr"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={prop.ratePct}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) =>
                                        x.id === prop.id
                                          ? { ...x, ratePct: sanitizeEnglishDecimal(e.target.value, true) }
                                          : x
                                      )
                                    )
                                  }
                                  placeholder="Rate %"
                                  className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                                <input
                                  type="text"
                                  data-numeric="true"
                                  lang="en"
                                  dir="ltr"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={prop.opexPct}
                                  onChange={(e) =>
                                    setWgDraftProps((prev) =>
                                      prev.map((x) =>
                                        x.id === prop.id
                                          ? { ...x, opexPct: sanitizeEnglishDecimal(e.target.value, true) }
                                          : x
                                      )
                                    )
                                  }
                                  placeholder="OPEX %"
                                  className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                                />
                              </div>

                              <input
                                type="text"
                                value={prop.spvNote}
                                onChange={(e) =>
                                  setWgDraftProps((prev) =>
                                    prev.map((x) => (x.id === prop.id ? { ...x, spvNote: e.target.value } : x))
                                  )
                                }
                                placeholder="Per-asset SPV / jurisdiction note..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* Combined Results Live Preview */}
                      <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-2">
                        <div className="font-bold uppercase text-emerald-300">Combined Portfolio Results (Live)</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div>
                            <div className="text-[10px] text-zinc-400">Total Valuation</div>
                            <div className="font-bold text-white">
                              USD ${wgLiveCombined.totalValuation.toLocaleString('en-US')}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-zinc-400">Weighted Cap Rate</div>
                            <div className="font-bold text-[#D4AF37]">
                              {wgLiveCombined.weightedCapRate !== null ? `${wgLiveCombined.weightedCapRate}%` : 'Not available'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-zinc-400">Blended CoC / IRR</div>
                            <div className="font-bold text-emerald-300">
                              {wgLiveCombined.blendedCoC !== null ? `${wgLiveCombined.blendedCoC}%` : 'N/A'} /{' '}
                              {wgLiveCombined.irr5Yr !== null ? `${wgLiveCombined.irr5Yr}%` : 'Not available'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-zinc-400">Net Cashflow/mo</div>
                            <div className="font-bold text-white">
                              USD ${wgLiveCombined.totalMonthlyCashflow.toLocaleString('en-US')}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <textarea
                          rows={2}
                          value={wgSpvStructureNote}
                          onChange={(e) => setWgSpvStructureNote(e.target.value)}
                          placeholder="SPV Structure & Tax Note..."
                          className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-white"
                        />
                        <textarea
                          rows={2}
                          value={wgRiskNote}
                          onChange={(e) => setWgRiskNote(e.target.value)}
                          placeholder="Macro / Interest Rate Risk Note..."
                          className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-white"
                        />
                        <textarea
                          rows={2}
                          value={wgRecommendation}
                          onChange={(e) => setWgRecommendation(e.target.value)}
                          placeholder="Executive Recommendation..."
                          className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-white"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={deliveringWg}
                        onClick={handleDeliverWhiteGlove}
                        className="w-full py-3 rounded-xl bg-[#D4AF37] text-black font-black uppercase tracking-wider cursor-pointer disabled:opacity-60"
                      >
                        {deliveringWg ? 'Delivering to Client...' : 'Send to Client (Mark Done + Email Alert)'}
                      </button>
                    </>
                  );
                })()
              )}
            </div>
          </div>
        )}

        {/* ISSUES & CANCELLATIONS TAB */}
        {adminTab === 'issues' && (
          <div className="space-y-6 text-xs font-mono">
            {issuesMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{issuesMsg}</span>
              </div>
            )}

            {/* Reported Tool Issues Table */}
            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase text-[#D4AF37]">
                  Reported Tool Issues ({issuesList.length})
                </span>
                <button
                  type="button"
                  onClick={loadIssuesAndCancellations}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
              {issuesList.length === 0 ? (
                <div className="text-zinc-500 py-6 text-center">No tool issues reported yet.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2.5">
                  {issuesList.map((iss) => (
                    <div key={iss.email} className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-white break-all">{iss.email}</span>
                        <span className="uppercase text-[#D4AF37] font-bold shrink-0">{iss.plan}</span>
                      </div>
                      <p className="text-zinc-300 whitespace-pre-wrap">{iss.issue_description || '-'}</p>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Runs: {iss.successful_analyses ?? 0}</span>
                        <span>{iss.issue_status === 'resolved' ? 'Resolved' : 'Reported Issue'}</span>
                      </div>
                      {iss.issue_status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={resolvingIssueEmail === iss.email}
                          onClick={() => handleResolveIssue(iss.email)}
                          className="w-full px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs cursor-pointer min-h-[44px] disabled:opacity-60"
                        >
                          {resolvingIssueEmail === iss.email ? 'Resolving...' : 'Mark Resolved'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 pr-3">Email</th>
                        <th className="py-2.5 pr-3">Plan</th>
                        <th className="py-2.5 pr-3">Issue Description</th>
                        <th className="py-2.5 pr-3">Reported At</th>
                        <th className="py-2.5 pr-3">Successful Runs</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-200">
                      {issuesList.map((iss) => (
                        <tr key={iss.email}>
                          <td className="py-2.5 pr-3 font-bold text-white">{iss.email}</td>
                          <td className="py-2.5 pr-3 uppercase text-[#D4AF37] font-bold">{iss.plan}</td>
                          <td className="py-2.5 pr-3 max-w-[300px] whitespace-pre-wrap text-zinc-300">
                            {iss.issue_description || '-'}
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-400">
                            {iss.issue_reported_at
                              ? new Date(iss.issue_reported_at).toLocaleString('en-US')
                              : '-'}
                          </td>
                          <td className="py-2.5 pr-3 font-bold">
                            {iss.successful_analyses ?? 0}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                iss.issue_status === 'resolved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {iss.issue_status === 'resolved' ? 'Resolved' : 'Reported Issue'}
                            </span>
                          </td>
                          <td className="py-2.5">
                            {iss.issue_status === 'resolved' ? (
                              <span className="text-[11px] text-emerald-400">
                                {iss.issue_resolved_at
                                  ? new Date(iss.issue_resolved_at).toLocaleDateString('en-US')
                                  : 'Done'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={resolvingIssueEmail === iss.email}
                                onClick={() => handleResolveIssue(iss.email)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-[11px] cursor-pointer disabled:opacity-60"
                              >
                                {resolvingIssueEmail === iss.email ? 'Resolving...' : 'Mark Resolved'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>

            {/* Cancellations & Paddle Refunds Log */}
            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="font-bold uppercase text-rose-300">
                Cancellations &amp; Paddle Refunds ({cancellationsList.length})
              </div>
              {cancellationsList.length === 0 ? (
                <div className="text-zinc-500 py-6 text-center">No cancellations processed yet.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2.5">
                  {cancellationsList.map((c: any) => (
                    <div key={c.id || `${c.email}-${c.timestamp}`} className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-white break-all">{c.email}</span>
                        <span className="text-emerald-400 font-bold shrink-0">${c.refunded_amount_usd ?? 0}</span>
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Plan: {c.previous_plan || '-'} • Rule {c.rule || '-'} • Order: {c.order_id || '-'}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 pr-3">Email</th>
                        <th className="py-2.5 pr-3">Previous Plan</th>
                        <th className="py-2.5 pr-3">Order ID</th>
                        <th className="py-2.5 pr-3">Refunded (USD)</th>
                        <th className="py-2.5 pr-3">Rule</th>
                        <th className="py-2.5">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-200">
                      {cancellationsList.map((c: any) => (
                        <tr key={c.id || `${c.email}-${c.timestamp}`}>
                          <td className="py-2.5 pr-3 font-bold text-white">{c.email}</td>
                          <td className="py-2.5 pr-3 uppercase text-[#D4AF37] font-bold">
                            {c.previous_plan || '-'}
                          </td>
                          <td className="py-2.5 pr-3">{c.order_id || '-'}</td>
                          <td className="py-2.5 pr-3 text-emerald-400 font-bold">
                            ${c.refunded_amount_usd ?? 0}
                          </td>
                          <td className="py-2.5 pr-3 uppercase text-amber-300 font-bold">
                            Rule {c.rule || '-'}
                          </td>
                          <td className="py-2.5 text-zinc-400">
                            {c.timestamp ? new Date(c.timestamp).toLocaleString('en-US') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ADMIN BACKUP & EMAIL ALERTS TAB */}
        {adminTab === 'logs' && (
          <div className="space-y-6 text-xs font-mono">
            <div className="glass-panel p-5 border border-[#D4AF37]/30 space-y-4">
              <div className="font-bold uppercase text-[#D4AF37]">
                Enterprise Lifecycle Audit &amp; Web Push Verification
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={auditRunning}
                  onClick={async () => {
                    setAuditRunning(true);
                    setAuditReport(null);
                    try {
                      const res = await fetch('/api/app?action=admin-audit-enterprise', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ deleteTestRequests: true }),
                      });
                      const data = await res.json().catch(() => ({}));
                      setAuditReport({ status: res.status, ...data });
                    } catch (err: any) {
                      setAuditReport({ ok: false, error: String(err?.message || err) });
                    } finally {
                      setAuditRunning(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  {auditRunning ? 'Auditing...' : 'Audit & Cleanup Enterprise Requests'}
                </button>
                <button
                  type="button"
                  disabled={testPushRunning}
                  onClick={async () => {
                    setTestPushRunning(true);
                    setTestPushResult(null);
                    try {
                      const res = await fetch('/api/app?action=sendTestPush', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({}),
                      });
                      const data = await res.json().catch(() => ({}));
                      setTestPushResult({ status: res.status, ...data });
                    } catch (err: any) {
                      setTestPushResult({ ok: false, error: String(err?.message || err) });
                    } finally {
                      setTestPushRunning(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  {testPushRunning ? 'Sending...' : 'Send Test Web Push'}
                </button>
                <button
                  type="button"
                  disabled={pushDiagRunning}
                  onClick={async () => {
                    setPushDiagRunning(true);
                    setPushDiagResult(null);
                    try {
                      const res = await fetch('/api/app?action=pushDiagnostics', {
                        method: 'GET',
                        credentials: 'include',
                        cache: 'no-store',
                      });
                      const data = await res.json().catch(() => ({}));
                      setPushDiagResult({ status: res.status, ...data });
                    } catch (err: any) {
                      setPushDiagResult({ ok: false, error: String(err?.message || err) });
                    } finally {
                      setPushDiagRunning(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  {pushDiagRunning ? 'Checking...' : 'Push Diagnostics'}
                </button>
                <button
                  type="button"
                  disabled={expiryStatsRunning}
                  onClick={async () => {
                    setExpiryStatsRunning(true);
                    setExpiryStatsResult(null);
                    try {
                      const res = await fetch('/api/app?action=expiryStats', {
                        method: 'GET',
                        credentials: 'include',
                        cache: 'no-store',
                      });
                      const data = await res.json().catch(() => ({}));
                      setExpiryStatsResult({ status: res.status, ...data });
                    } catch (err: any) {
                      setExpiryStatsResult({ ok: false, error: String(err?.message || err) });
                    } finally {
                      setExpiryStatsRunning(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-zinc-700 hover:bg-zinc-600 text-white font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  {expiryStatsRunning ? 'Loading...' : 'Expiry Stats'}
                </button>
              </div>
              {auditReport && (
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] space-y-1">
                  <div className={auditReport.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {auditReport.ok
                      ? `Audit fixed: ${auditReport.fixed ?? 0} (checked: ${auditReport.totalChecked ?? 0}, downgraded: ${auditReport.downgradedCount ?? 0}, test deleted: ${auditReport.deletedTestCount ?? 0}, users revoked: ${auditReport.revokedUsersCount ?? 0})`
                      : `Audit error: ${auditReport.error || 'failed'}`}
                  </div>
                  {Array.isArray(auditReport.details) && auditReport.details.length > 0 && (
                    <div className="text-zinc-400 max-h-32 overflow-y-auto space-y-0.5 pt-1">
                      {auditReport.details.map((line: string, i: number) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {pushDiagResult && (
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] space-y-1">
                  <div className={pushDiagResult.vapidConfigured ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    Push Diag — VAPID Pub: {String(Boolean(pushDiagResult.vapidPublicKeyPresent))} | VAPID Priv: {String(Boolean(pushDiagResult.vapidPrivateKeyPresent))} | Subject Valid: {String(Boolean(pushDiagResult.vapidSubjectValid))} | Admin Subs: {pushDiagResult.adminSubscriptionCount ?? 0} | Total Subs: {pushDiagResult.totalSubscriptionCount ?? 0} ({pushDiagResult.totalUsersWithSubscriptions ?? 0} users)
                  </div>
                  {pushDiagResult.vapidInitError && (
                    <div className="text-rose-300">VAPID error: {pushDiagResult.vapidInitError}</div>
                  )}
                  <div className="text-zinc-300">
                    Last Push:{' '}
                    {pushDiagResult.lastPushResult
                      ? `${pushDiagResult.lastPushResult.ok ? 'OK' : 'FAIL'} | sent: ${pushDiagResult.lastPushResult.sent}, failed: ${pushDiagResult.lastPushResult.failed}, subs: ${pushDiagResult.lastPushResult.subscriptionCount} @ ${pushDiagResult.lastPushResult.timestamp}${pushDiagResult.lastPushResult.error ? ` — ${pushDiagResult.lastPushResult.error}` : ''}`
                      : 'No push attempts recorded yet'}
                  </div>
                </div>
              )}
              {testPushResult && (
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px]">
                  <div className={testPushResult.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {testPushResult.ok
                      ? `Push PASS — sent: ${testPushResult.sent}, subs: ${testPushResult.subscriptionCount}, removed: ${testPushResult.removed}`
                      : `Push FAIL — vapidConfigured: ${String(Boolean(testPushResult.vapidConfigured))}, pub: ${String(Boolean(testPushResult.vapidPublicKeyPresent))}, priv: ${String(Boolean(testPushResult.vapidPrivateKeyPresent))}, subs: ${testPushResult.subscriptionCount ?? 0}, sent: ${testPushResult.sent ?? 0}, failed: ${testPushResult.failed ?? 0}${testPushResult.error ? ` — ${testPushResult.error}` : ''}`}
                  </div>
                </div>
              )}
              {expiryStatsResult && (
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] space-y-1">
                  {expiryStatsResult.ok ? (
                    <>
                      <div className="text-amber-300 font-bold">
                        Expiring &lt;24h: {expiryStatsResult.expiringWithin24h?.count ?? 0} | Expired Last 7d: {expiryStatsResult.expiredLast7Days?.count ?? 0} (checked {expiryStatsResult.totalUsersChecked ?? 0} users)
                      </div>
                      {Array.isArray(expiryStatsResult.expiringWithin24h?.items) &&
                        expiryStatsResult.expiringWithin24h.items.length > 0 && (
                          <div className="text-zinc-300">
                            <span className="text-amber-400 font-semibold">Within 24h:</span>{' '}
                            {expiryStatsResult.expiringWithin24h.items
                              .map((it: any) => `${it.email} (${it.plan}, ${it.expiryIso})`)
                              .join(' • ')}
                          </div>
                        )}
                      {Array.isArray(expiryStatsResult.expiredLast7Days?.items) &&
                        expiryStatsResult.expiredLast7Days.items.length > 0 && (
                          <div className="text-zinc-300">
                            <span className="text-rose-400 font-semibold">Expired 7d:</span>{' '}
                            {expiryStatsResult.expiredLast7Days.items
                              .map((it: any) => `${it.email} (${it.plan}, ${it.expiryIso})`)
                              .join(' • ')}
                          </div>
                        )}
                    </>
                  ) : (
                    <div className="text-rose-400 font-bold">
                      Expiry Stats error: {expiryStatsResult.error || 'failed'}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase text-[#D4AF37]">
                  Admin Email Alerts &amp; Client Notification Logs ({emailLogs.length})
                </span>
                <button
                  type="button"
                  onClick={loadAdminLogs}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer flex items-center gap-1.5 min-h-[44px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
              {emailLogs.length === 0 ? (
                <div className="text-zinc-500 py-4">No email alerts logged yet.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2">
                  {emailLogs.map((em) => (
                    <div key={em.id} className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#D4AF37] font-bold">{em.event_type}</span>
                        <span className="text-[10px] uppercase text-zinc-300">{em.status}</span>
                      </div>
                      <div className="text-white truncate">{em.subject}</div>
                      <div className="text-zinc-400 text-[11px] truncate">{em.to}</div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 pr-3">Event</th>
                        <th className="py-2 pr-3">To</th>
                        <th className="py-2 pr-3">Subject</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-300">
                      {emailLogs.map((em) => (
                        <tr key={em.id}>
                          <td className="py-2 pr-3 text-[#D4AF37] font-bold">{em.event_type}</td>
                          <td className="py-2 pr-3">{em.to}</td>
                          <td className="py-2 pr-3">{em.subject}</td>
                          <td className="py-2 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                em.status === 'sent'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : em.status === 'simulated'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {em.status}
                            </span>
                          </td>
                          <td className="py-2 text-zinc-400">
                            {em.timestamp ? new Date(em.timestamp).toLocaleString('en-US') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>

            {duplicatePayments.length > 0 && (
              <div className="glass-panel p-5 border border-amber-500/50 bg-amber-950/20 space-y-3">
                <div className="font-bold uppercase text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Duplicate - Refund needed ({duplicatePayments.length})</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-400 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 pr-3">Order / Txn ID</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Plan</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2">Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-200">
                      {duplicatePayments.map((dp: any) => (
                        <tr key={dp.orderId}>
                          <td className="py-2 pr-3 font-bold text-white">{dp.orderId}</td>
                          <td className="py-2 pr-3">{dp.email}</td>
                          <td className="py-2 pr-3 text-[#D4AF37] uppercase">{dp.plan}</td>
                          <td className="py-2 pr-3">${dp.amount || 0}</td>
                          <td className="py-2">
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[10px] uppercase">
                              {dp.label || 'Duplicate - Refund needed'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="font-bold uppercase text-white">
                Payment Webhook Audit Logs ({webhookLogs.length})
              </div>
              {webhookLogs.length === 0 ? (
                <div className="text-zinc-500 py-4">No payment webhooks logged yet.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2">
                  {webhookLogs.map((w) => (
                    <div key={w.id} className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white font-bold">{w.event || w.event_name || 'order_created'}</span>
                        <span className="text-[#D4AF37] font-bold uppercase">{w.plan}</span>
                      </div>
                      <div className="text-zinc-300 break-all">{w.payment_email || w.email}</div>
                      <div className="text-zinc-400 text-[11px]">${w.amount} • {w.order_id}</div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 pr-3">Event</th>
                        <th className="py-2 pr-3">Order ID</th>
                        <th className="py-2 pr-3">Plan</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-300">
                      {webhookLogs.map((w) => (
                        <tr key={w.id}>
                          <td className="py-2 pr-3">{w.event || w.event_name || 'order_created'}</td>
                          <td className="py-2 pr-3">{w.order_id}</td>
                          <td className="py-2 pr-3 uppercase text-[#D4AF37] font-bold">{w.plan}</td>
                          <td className="py-2 pr-3">{w.payment_email || w.email}</td>
                          <td className="py-2 pr-3">${w.amount}</td>
                          <td className="py-2 text-zinc-400">
                            {w.timestamp ? new Date(w.timestamp).toLocaleString('en-US') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </div>
        )}
        {/* AUDIT LOG TAB */}
        {adminTab === 'auditlog' && (
          <div className="space-y-4 text-xs font-mono">
            <div className="glass-panel p-5 border border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold uppercase text-[#D4AF37] flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Admin &amp; Refund Audit Log (Last {auditTotal} Entries)</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadAuditLog(auditPage)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer flex items-center gap-1.5 min-h-[44px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="md:hidden space-y-2.5">
                {loadingAudit ? (
                  <div className="py-6 text-center text-zinc-500">Loading audit log...</div>
                ) : auditLogs.length === 0 ? (
                  <div className="py-6 text-center text-zinc-500">No audit entries recorded yet.</div>
                ) : (
                  auditLogs.map((entry: any) => (
                    <div key={entry.id} className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#D4AF37] font-bold">{entry.action}</span>
                        <span className="text-[10px] text-zinc-400">
                          {entry.timestamp ? new Date(entry.timestamp).toLocaleDateString('en-US') : '-'}
                        </span>
                      </div>
                      <div className="text-white break-all">{entry.targetEmail}</div>
                      <div className="text-zinc-300 text-[11px]">{entry.reason}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 pr-3">Timestamp</th>
                      <th className="py-2.5 pr-3">Admin Email</th>
                      <th className="py-2.5 pr-3">Action</th>
                      <th className="py-2.5 pr-3">Target User</th>
                      <th className="py-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-300">
                    {loadingAudit ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-zinc-500">
                          Loading audit log...
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-zinc-500">
                          No audit entries recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((entry: any) => (
                        <tr key={entry.id}>
                          <td className="py-2.5 pr-3 text-zinc-400">
                            {entry.timestamp ? new Date(entry.timestamp).toLocaleString('en-US') : '-'}
                          </td>
                          <td className="py-2.5 pr-3 font-bold text-white">{entry.adminEmail}</td>
                          <td className="py-2.5 pr-3 text-[#D4AF37] font-bold">{entry.action}</td>
                          <td className="py-2.5 pr-3">{entry.targetEmail}</td>
                          <td className="py-2.5 text-zinc-200">{entry.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-zinc-400">
                <span>
                  Page {auditPage} of {auditTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={auditPage <= 1 || loadingAudit}
                    onClick={() => {
                      const p = Math.max(1, auditPage - 1);
                      setAuditPage(p);
                      loadAuditLog(p);
                    }}
                    className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={auditPage >= auditTotalPages || loadingAudit}
                    onClick={() => {
                      const p = Math.min(auditTotalPages, auditPage + 1);
                      setAuditPage(p);
                      loadAuditLog(p);
                    }}
                    className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SINGLE-SOURCE 10-CITY BENCHMARKS + AI RESEARCH QUEUE + CURATED AREA BENCHMARKS */}
        {adminTab === 'benchmarks' && (
          <div className="space-y-6 text-xs font-mono">
            {/* AI Research Runner & Queue Card */}
            <div className="glass-panel p-5 border border-[#D4AF37]/40 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-bold uppercase text-[#D4AF37]">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>AI Benchmark Research Queue ({aiQueue.length} pending)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Gemini weekly market &amp; law research queues suggested updates for admin review only — AI never auto-publishes live values.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={runningAiResearch}
                    onClick={handleRunAiResearch}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-black uppercase tracking-wider cursor-pointer disabled:opacity-60 flex items-center gap-1.5 min-h-[44px]"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{runningAiResearch ? 'Running AI Research...' : 'Run AI Research'}</span>
                  </button>
                  {aiQueue.length > 0 && (
                    <button
                      type="button"
                      disabled={reviewingQueueId === 'ALL'}
                      onClick={() => handleReviewAiItem('approveAllVerified')}
                      className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60 flex items-center gap-1.5 min-h-[44px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{reviewingQueueId === 'ALL' ? 'Approving...' : 'Approve All Verified'}</span>
                    </button>
                  )}
                </div>
              </div>

              {(aiResearchStatusMsg || aiMeta?.unavailable) && (
                <div
                  className={`p-3 rounded-xl border flex items-center gap-2 ${
                    aiMeta?.unavailable || String(aiResearchStatusMsg || '').toLowerCase().includes('unavailable')
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                      : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{aiResearchStatusMsg || aiMeta?.statusMessage || 'AI Research unavailable - using last verified benchmarks'}</span>
                </div>
              )}

              {aiQueue.length === 0 ? (
                <div className="p-4 rounded-xl bg-black/40 border border-white/10 text-zinc-400">
                  No pending AI benchmark updates. Click <strong>Run AI Research</strong> to check latest property prices, yields, and tax/visa law changes across the 10 verified markets.
                </div>
              ) : (
                <div className="space-y-3">
                  {aiQueue.map((item) => (
                    <div
                      key={item.id}
                      className={`p-4 rounded-xl border space-y-3 ${
                        item.lawChangeUrgent
                          ? 'bg-rose-950/25 border-rose-500/50'
                          : item.suspiciousChange || item.hasNullFields || item.missingSourceUrl
                          ? 'bg-amber-950/25 border-amber-500/40'
                          : 'bg-black/50 border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {item.city}, {item.country}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                              item.status === 'Needs Review'
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                            }`}
                          >
                            {item.status}
                          </span>
                          {item.suspiciousChange && (
                            <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                              Suspicious Change (&gt;30%)
                            </span>
                          )}
                          {item.lawChangeUrgent && (
                            <span className="px-2 py-0.5 rounded bg-rose-600/30 border border-rose-400 text-rose-200 text-[10px] font-bold">
                              URGENT Law Change
                            </span>
                          )}
                          {(item.hasNullFields || item.missingSourceUrl) && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                              Incomplete / Missing Source URL
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={reviewingQueueId === `approve:${item.id}`}
                            onClick={() => handleReviewAiItem('approve', item)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-bold cursor-pointer min-h-[36px]"
                          >
                            {reviewingQueueId === `approve:${item.id}` ? 'Approving...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingQueueId === `reject:${item.id}`}
                            onClick={() => handleReviewAiItem('reject', item)}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold cursor-pointer min-h-[36px]"
                          >
                            {reviewingQueueId === `reject:${item.id}` ? 'Rejecting...' : 'Reject'}
                          </button>
                        </div>
                      </div>

                      {item.lawChangeSummary && (
                        <div className="text-[11px] text-rose-200 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-1.5">
                          Law Note: {item.lawChangeSummary}
                        </div>
                      )}

                      {item.flaggedChanges.length > 0 && (
                        <div className="text-[11px] text-amber-200">
                          Flagged Deltas: {item.flaggedChanges.join(' • ')}
                        </div>
                      )}

                      {/* Side-by-side Old vs New comparison */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                        <div className="p-3 rounded-lg bg-black/50 border border-white/10 space-y-1">
                          <div className="text-[10px] uppercase text-zinc-400 font-bold">Current Live Benchmark</div>
                          <div>Price/m²: <strong className="text-white">${item.oldValues.pricePerSqmUSD.toLocaleString('en-US')}</strong></div>
                          <div>Gross Yield: <strong className="text-white">{item.oldValues.grossYield}%</strong> (Cap {item.oldValues.avgCapRate}%)</div>
                          <div>Transfer Tax: <strong className="text-white">{item.oldValues.transferTax}%</strong> &bull; CGT: {item.oldValues.capitalGainsTax}</div>
                          <div>Golden Visa: <strong className="text-white">{item.oldValues.goldenVisa}</strong></div>
                          <div className="text-zinc-400">Source: {item.oldValues.source} ({item.oldValues.lastUpdated})</div>
                        </div>
                        <div className="p-3 rounded-lg bg-black/60 border border-[#D4AF37]/30 space-y-1">
                          <div className="text-[10px] uppercase text-[#D4AF37] font-bold">AI Proposed Update</div>
                          <div>Price/m²: <strong className="text-[#D4AF37]">{item.newValues.pricePerSqmUSD !== null ? `$${item.newValues.pricePerSqmUSD.toLocaleString('en-US')}` : 'MISSING (null)'}</strong></div>
                          <div>Gross Yield: <strong className="text-[#D4AF37]">{item.newValues.grossYield !== null ? `${item.newValues.grossYield}%` : 'MISSING (null)'}</strong>{item.newValues.avgCapRate !== null ? ` (Cap ${item.newValues.avgCapRate}%)` : ''}</div>
                          <div>Transfer Tax: <strong className="text-[#D4AF37]">{item.newValues.transferTax !== null ? `${item.newValues.transferTax}%` : 'MISSING'}</strong> &bull; CGT: {item.newValues.capitalGainsTax || 'MISSING'}</div>
                          <div>Golden Visa: <strong className="text-[#D4AF37]">{item.newValues.goldenVisa || 'MISSING'}</strong></div>
                          <div className="text-zinc-300 flex flex-wrap items-center gap-1.5">
                            <span>Source: {item.newValues.source || 'Missing source'} ({item.newValues.sourceDate || BENCHMARK_SOURCE_DATE})</span>
                            {item.newValues.sourceUrl && (
                              <a
                                href={item.newValues.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#D4AF37] underline"
                              >
                                <span>Verify Link</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 10 Verified City Benchmarks Inline Table */}
            <div className="glass-panel p-5 border border-white/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold uppercase text-white">
                    Live Verified 10-City Benchmarks (Single Source of Truth)
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Editing any city immediately updates the Homepage Tickers, Matrix, Simulator, Analysis, Deal Finder, and resets Freshness to today.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadBenchmarks}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer flex items-center gap-1.5 min-h-[40px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                    <tr>
                      <th className="py-2 pr-3">City</th>
                      <th className="py-2 pr-3">$/m²</th>
                      <th className="py-2 pr-3">Yield / Cap</th>
                      <th className="py-2 pr-3">Transfer Tax</th>
                      <th className="py-2 pr-3">CGT</th>
                      <th className="py-2 pr-3">Golden Visa</th>
                      <th className="py-2 pr-3">Updated</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-200">
                    {cityBenchmarks.map((cb) => {
                      const isEd = editingCityKey === cb.city;
                      const fresh = computeBenchmarkFreshness(cb.lastUpdated || cb.sourceDate);
                      return (
                        <tr key={cb.city} className="align-top">
                          <td className="py-2.5 pr-3 font-bold text-white whitespace-nowrap">
                            {cb.flag} {cb.city}
                            <div className="text-[10px] font-normal text-zinc-400">{cb.country}</div>
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {isEd ? (
                              <input
                                type="text"
                                dir="ltr"
                                style={EN_ADMIN_INPUT_STYLE}
                                value={cityEditDraft.pricePerSqmUSD}
                                onChange={(e) => setCityEditDraft((p) => ({ ...p, pricePerSqmUSD: sanitizeEnglishDecimal(e.target.value, false) }))}
                                className="w-24 px-2 py-1 rounded bg-black/70 border border-[#D4AF37]/40 text-white"
                              />
                            ) : (
                              `$${cb.pricePerSqmUSD.toLocaleString('en-US')}`
                            )}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {isEd ? (
                              <div className="flex gap-1">
                                <input
                                  type="text"
                                  dir="ltr"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={cityEditDraft.grossYield}
                                  onChange={(e) => setCityEditDraft((p) => ({ ...p, grossYield: sanitizeEnglishDecimal(e.target.value, true) }))}
                                  className="w-16 px-2 py-1 rounded bg-black/70 border border-white/20 text-[#D4AF37]"
                                  title="Gross Yield %"
                                />
                                <input
                                  type="text"
                                  dir="ltr"
                                  style={EN_ADMIN_INPUT_STYLE}
                                  value={cityEditDraft.avgCapRate}
                                  onChange={(e) => setCityEditDraft((p) => ({ ...p, avgCapRate: sanitizeEnglishDecimal(e.target.value, true) }))}
                                  className="w-16 px-2 py-1 rounded bg-black/70 border border-white/20 text-emerald-300"
                                  title="Cap Rate %"
                                />
                              </div>
                            ) : (
                              <span>
                                <strong className="text-[#D4AF37]">{cb.grossYield}%</strong> / {cb.avgCapRate}%
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {isEd ? (
                              <input
                                type="text"
                                dir="ltr"
                                style={EN_ADMIN_INPUT_STYLE}
                                value={cityEditDraft.transferTax}
                                onChange={(e) => setCityEditDraft((p) => ({ ...p, transferTax: sanitizeEnglishDecimal(e.target.value, true) }))}
                                className="w-16 px-2 py-1 rounded bg-black/70 border border-white/20 text-white"
                              />
                            ) : (
                              `${cb.transferTax}%`
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            {isEd ? (
                              <input
                                type="text"
                                value={cityEditDraft.capitalGainsTax}
                                onChange={(e) => setCityEditDraft((p) => ({ ...p, capitalGainsTax: e.target.value }))}
                                className="w-28 px-2 py-1 rounded bg-black/70 border border-white/20 text-white"
                              />
                            ) : (
                              cb.capitalGainsTax
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            {isEd ? (
                              <input
                                type="text"
                                value={cityEditDraft.goldenVisa}
                                onChange={(e) => setCityEditDraft((p) => ({ ...p, goldenVisa: e.target.value }))}
                                className="w-24 px-2 py-1 rounded bg-black/70 border border-white/20 text-white"
                              />
                            ) : (
                              cb.goldenVisa
                            )}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                fresh.color === 'green'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                  : fresh.color === 'amber'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                              }`}
                            >
                              {cb.lastUpdated}
                            </span>
                          </td>
                          <td className="py-2.5 whitespace-nowrap">
                            {isEd ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingCityBenchmark === cb.city}
                                  onClick={() => handleSaveLiveCityBenchmark(cb.city)}
                                  className="px-2.5 py-1 rounded bg-[#D4AF37] text-black font-bold cursor-pointer"
                                >
                                  {savingCityBenchmark === cb.city ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCityKey(null)}
                                  className="px-2.5 py-1 rounded bg-white/10 text-zinc-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartEditLiveCity(cb)}
                                className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="glass-panel p-5 border border-[#D4AF37]/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 font-bold uppercase text-[#D4AF37]">
                    <Database className="w-4 h-4 shrink-0" />
                    <span>Curated Area Market Benchmarks (Admin Controlled)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Curated reference points only — never live market feeds. Areas without a verified entry show no benchmark in user analysis &amp; PDFs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadBenchmarks}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer flex items-center gap-1.5 min-h-[44px] self-start"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {benchmarksMsg && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{benchmarksMsg}</span>
                </div>
              )}

              <form onSubmit={handleUpdateBenchmark} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/10">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 uppercase block">City</span>
                  <input
                    type="text"
                    value={bmCity}
                    onChange={(e) => setBmCity(e.target.value)}
                    placeholder="Muscat"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 uppercase block">Area / District</span>
                  <input
                    type="text"
                    value={bmArea}
                    onChange={(e) => setBmArea(e.target.value)}
                    placeholder="Al Khuwair"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 uppercase block">Property Type</span>
                  <input
                    type="text"
                    value={bmType}
                    onChange={(e) => setBmType(e.target.value)}
                    placeholder="Apartment"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 uppercase block">Avg Price / sqm (USD)</span>
                  <input
                    type="text"
                    data-numeric="true"
                    lang="en"
                    dir="ltr"
                    inputMode="decimal"
                    style={EN_ADMIN_INPUT_STYLE}
                    value={bmAvgPricePerSqm}
                    onChange={(e) => setBmAvgPricePerSqm(sanitizeEnglishDecimal(e.target.value, true))}
                    placeholder="1612"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-[#D4AF37]/40 text-[#D4AF37] font-bold text-base sm:text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 uppercase block">Avg Rent Yield (%)</span>
                  <input
                    type="text"
                    data-numeric="true"
                    lang="en"
                    dir="ltr"
                    inputMode="decimal"
                    style={EN_ADMIN_INPUT_STYLE}
                    value={bmAvgRentYield}
                    onChange={(e) => setBmAvgRentYield(sanitizeEnglishDecimal(e.target.value, true))}
                    placeholder="8.4"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[10px] text-zinc-400 uppercase block">Verified Source Citation</span>
                  <input
                    type="text"
                    value={bmSource}
                    onChange={(e) => setBmSource(e.target.value)}
                    placeholder="Dubizzle / Ministry of Housing / Property Finder"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400 uppercase block">Date (YYYY-MM-DD)</span>
                    <input
                      type="text"
                      dir="ltr"
                      lang="en"
                      style={EN_ADMIN_INPUT_STYLE}
                      value={bmLastUpdated}
                      onChange={(e) => setBmLastUpdated(e.target.value)}
                      placeholder="2026-11-01"
                      className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400 uppercase block">Confidence</span>
                    <select
                      value={bmConfidence}
                      onChange={(e) => setBmConfidence(e.target.value as BenchmarkConfidence)}
                      className="w-full px-2.5 py-2 rounded-xl bg-black/60 border border-white/10 text-white text-base sm:text-xs"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </label>
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingBenchmark}
                    className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-black font-black uppercase tracking-wider cursor-pointer disabled:opacity-60 min-h-[44px] flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingBenchmark ? 'Saving Benchmark...' : 'Save / Update Benchmark'}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="glass-panel p-5 border border-white/10 space-y-3">
              <div className="font-bold uppercase text-white">
                Stored Curated Benchmarks ({benchmarksList.length})
              </div>

              <div className="md:hidden space-y-2.5">
                {loadingBenchmarks ? (
                  <div className="py-6 text-center text-zinc-500">Loading benchmarks...</div>
                ) : benchmarksList.length === 0 ? (
                  <div className="py-6 text-center text-zinc-500">No curated benchmarks stored.</div>
                ) : (
                  benchmarksList.map((bm) => (
                    <div
                      key={`${bm.city}-${bm.area}-${bm.type}`}
                      className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{bm.city} • {bm.area}</span>
                        <span className="text-[#D4AF37] font-bold">{bm.type}</span>
                      </div>
                      <div className="text-zinc-200 tabular-nums">
                        ${bm.avgPricePerSqm.toLocaleString('en-US')}/sqm • Yield {bm.avgRentYield}% • {bm.confidence}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Source: {bm.source} • Date: {bm.lastUpdated}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBmCity(bm.city);
                          setBmArea(bm.area);
                          setBmType(bm.type);
                          setBmAvgPricePerSqm(String(bm.avgPricePerSqm));
                          setBmAvgRentYield(String(bm.avgRentYield));
                          setBmSource(bm.source);
                          setBmLastUpdated(bm.lastUpdated);
                          setBmConfidence(bm.confidence);
                        }}
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold min-h-[44px] cursor-pointer"
                      >
                        Load into Editor
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 pr-3">City</th>
                      <th className="py-2.5 pr-3">Area</th>
                      <th className="py-2.5 pr-3">Type</th>
                      <th className="py-2.5 pr-3">Avg $/sqm</th>
                      <th className="py-2.5 pr-3">Avg Yield</th>
                      <th className="py-2.5 pr-3">Source</th>
                      <th className="py-2.5 pr-3">Date</th>
                      <th className="py-2.5 pr-3">Confidence</th>
                      <th className="py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-200">
                    {loadingBenchmarks ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-zinc-500">Loading benchmarks...</td>
                      </tr>
                    ) : benchmarksList.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-zinc-500">No curated benchmarks stored.</td>
                      </tr>
                    ) : (
                      benchmarksList.map((bm) => (
                        <tr key={`${bm.city}-${bm.area}-${bm.type}`}>
                          <td className="py-2.5 pr-3 font-bold text-white">{bm.city}</td>
                          <td className="py-2.5 pr-3">{bm.area}</td>
                          <td className="py-2.5 pr-3 text-[#D4AF37]">{bm.type}</td>
                          <td className="py-2.5 pr-3 tabular-nums font-bold">
                            ${bm.avgPricePerSqm.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">{bm.avgRentYield}%</td>
                          <td className="py-2.5 pr-3 max-w-[260px] text-zinc-300">{bm.source}</td>
                          <td className="py-2.5 pr-3 tabular-nums text-zinc-400">{bm.lastUpdated}</td>
                          <td className="py-2.5 pr-3">{bm.confidence}</td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setBmCity(bm.city);
                                setBmArea(bm.area);
                                setBmType(bm.type);
                                setBmAvgPricePerSqm(String(bm.avgPricePerSqm));
                                setBmAvgRentYield(String(bm.avgRentYield));
                                setBmSource(bm.source);
                                setBmLastUpdated(bm.lastUpdated);
                                setBmConfidence(bm.confidence);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <footer className="mt-10 pt-6 pb-4 border-t border-white/[0.08] text-[11px] font-mono text-zinc-500 text-center leading-relaxed">
          © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
        </footer>
      </div>

      {/* User Detail Forensic Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-3xl glass-dropdown border border-[#D4AF37]/40 p-6 sm:p-8 space-y-6 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-[10px] font-mono text-[#D4AF37] uppercase tracking-wider">
                  FORENSIC ACCOUNT DOSSIER
                </div>
                <h2 className="text-xl font-bold text-white mt-0.5">{selectedUser.email}</h2>
                <div className="text-xs font-mono text-zinc-400 mt-1">
                  Plan: <strong className="text-[#D4AF37]">{selectedUser.displayPlan}</strong> • Period:{' '}
                  <strong className="text-emerald-300 uppercase">{selectedUser.period || '—'}</strong> • Expiry Date:{' '}
                  {(selectedUser.expiryDate || selectedUser.planExpiresAt)
                    ? String(selectedUser.expiryDate || selectedUser.planExpiresAt).slice(0, 10)
                    : 'None'}{' '}
                  • Analyses Left:{' '}
                  <strong className="text-white">
                    {typeof selectedUser.analysesLeft === 'number'
                      ? selectedUser.analysesLeft
                      : Math.max(0, Number(selectedUser.totalAnalyses ?? selectedUser.analyses_total ?? 0) - Number(selectedUser.analysesCount ?? selectedUser.analyses_used ?? 0))}
                  </strong>{' '}
                  (Used {selectedUser.analysesCount ?? selectedUser.analyses_used ?? 0} /{' '}
                  {selectedUser.totalAnalyses ?? selectedUser.analyses_total ?? 0}) • Last Active:{' '}
                  {selectedUser.lastActive ? String(selectedUser.lastActive).slice(0, 10) : '-'} • Age:{' '}
                  {selectedUser.underage_blocked ? (
                    <strong className="text-rose-400">Under 18 Blocked ({selectedUser.age ?? '—'})</strong>
                  ) : selectedUser.ageConfirmed && typeof selectedUser.age === 'number' ? (
                    <strong className="text-emerald-300">
                      {selectedUser.age} (Confirmed {String(selectedUser.ageConfirmedAt || '').slice(0, 10)})
                    </strong>
                  ) : (
                    <strong className="text-amber-300">Pending</strong>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/api/admin?action=export&email=${encodeURIComponent(selectedUser.email)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono flex items-center gap-2 hover:brightness-110"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Evidence PDF</span>
                </a>
                <button
                  onClick={() => setSelectedUser(null)}
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {actionMsg && (
              <div className="p-3 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-mono text-[#D4AF37]">
                {actionMsg}
              </div>
            )}

            {/* Last 10 Analyses */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5 text-xs font-mono">
              <div className="font-bold text-white uppercase">
                Last 10 Analyses ({selectedUserAnalyses.length})
              </div>
              {selectedUserAnalyses.length === 0 ? (
                <div className="text-zinc-500">No analyses recorded for this user.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2">
                  {selectedUserAnalyses.map((a: any) => (
                    <div key={a.analysisId} className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#D4AF37] font-bold truncate">{a.analysisId}</span>
                        <span className="text-white font-semibold shrink-0">${Number(a.price || 0).toLocaleString('en-US')}</span>
                      </div>
                      <div className="text-zinc-300">{a.city}</div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-1.5 pr-3">Analysis ID</th>
                        <th className="py-1.5 pr-3">City / Property</th>
                        <th className="py-1.5 pr-3">Price ($)</th>
                        <th className="py-1.5">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-300">
                      {selectedUserAnalyses.map((a: any) => (
                        <tr key={a.analysisId}>
                          <td className="py-1.5 pr-3 text-[#D4AF37]">{a.analysisId}</td>
                          <td className="py-1.5 pr-3">{a.city}</td>
                          <td className="py-1.5 pr-3">${Number(a.price || 0).toLocaleString('en-US')}</td>
                          <td className="py-1.5 text-zinc-400">
                            {a.createdAt ? new Date(a.createdAt).toLocaleString('en-US') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>

            {/* Last 5 Payments with PAID / REFUNDED / CHARGEBACK / CANCELED badges */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5 text-xs font-mono">
              <div className="font-bold text-white uppercase">
                Last 5 Payments ({selectedUserPayments.length})
              </div>
              {selectedUserPayments.length === 0 ? (
                <div className="text-zinc-500">No payment orders recorded for this user.</div>
              ) : (
                <>
                <div className="md:hidden space-y-2">
                  {selectedUserPayments.map((p: any) => (
                    <div key={p.orderId} className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white font-bold truncate">{p.orderId}</span>
                        <span className="text-[#D4AF37] font-bold shrink-0">{p.plan}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-300">
                        <span>${Number(p.amount || 0)}</span>
                        <span className="uppercase font-bold">
                          {p.status === 'duplicate_refund_needed'
                            ? 'Duplicate - Refund needed'
                            : p.status === 'quantity_mismatch_refund_needed'
                            ? 'Quantity > 1 - Refund / Manual Review'
                            : p.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-zinc-500 border-b border-white/10 uppercase text-[10px]">
                      <tr>
                        <th className="py-1.5 pr-3">Order ID</th>
                        <th className="py-1.5 pr-3">Plan</th>
                        <th className="py-1.5 pr-3">Amount ($)</th>
                        <th className="py-1.5 pr-3">Status</th>
                        <th className="py-1.5">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-zinc-300">
                      {selectedUserPayments.map((p: any) => {
                        const isDupRefund = p.status === 'duplicate_refund_needed';
                        const isQtyRefund = p.status === 'quantity_mismatch_refund_needed';
                        const badgeCls =
                          p.status === 'PAID'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : p.status === 'REFUNDED' || isDupRefund || isQtyRefund
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : p.status === 'CHARGEBACK'
                            ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50'
                            : 'bg-zinc-600/30 text-zinc-300 border border-zinc-500/40';
                        return (
                          <tr key={p.orderId}>
                            <td className="py-1.5 pr-3 text-white font-bold">{p.orderId}</td>
                            <td className="py-1.5 pr-3 text-[#D4AF37]">{p.plan}</td>
                            <td className="py-1.5 pr-3">${Number(p.amount || 0)}</td>
                            <td className="py-1.5 pr-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${badgeCls}`}>
                                {isDupRefund
                                  ? 'Duplicate - Refund needed'
                                  : isQtyRefund
                                  ? 'Quantity > 1 - Refund / Manual Review'
                                  : p.status}
                              </span>
                            </td>
                            <td className="py-1.5 text-zinc-400">
                              {p.createdAt ? new Date(p.createdAt).toLocaleString('en-US') : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>

            {/* Refund Eligibility Verdict */}
            <div
              className={`p-4 rounded-2xl border text-xs font-mono flex items-start gap-3 ${
                selectedUser.refundEvaluation?.eligible
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
              }`}
            >
              {selectedUser.refundEvaluation?.eligible ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
              )}
              <div className="space-y-1 flex-1">
                <div className="font-bold">
                  Refund Policy Verdict: {selectedUser.refundEvaluation?.verdict}
                </div>
                <div className="text-[11px] opacity-80">
                  Policy (Rules A–E): Refund allowed ONLY if 0 successful analyses AND (within 7 days OR unresolved tool issue for 7+ days).
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <input
                    type="text"
                    value={refundNotes}
                    onChange={(e) => setRefundNotes(e.target.value)}
                    placeholder="Optional dispute note..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-black/50 border border-white/10 text-white text-xs"
                  />
                  <button
                    onClick={() => handleRefundDecision('denied')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                  >
                    Log Refund DENIED
                  </button>
                  <button
                    onClick={() => handleRefundDecision('approved')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    Log Refund APPROVED
                  </button>
                </div>
              </div>
            </div>

            {/* Audited Activate Plan (30 Days) & Deactivate Plan */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-mono font-bold text-white uppercase">
                  Activate Paid Plan (30-Day Monthly / 360-Day Yearly • Mandatory Audit Reason)
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <select
                    value={activatePlanChoice}
                    onChange={(e) => setActivatePlanChoice(e.target.value as 'STARTER' | 'PROFESSIONAL' | 'SOVEREIGN')}
                    className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white"
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="PROFESSIONAL">PROFESSIONAL</option>
                    <option value="SOVEREIGN">SOVEREIGN</option>
                  </select>
                  <select
                    value={activatePeriodChoice}
                    onChange={(e) => setActivatePeriodChoice(e.target.value as 'monthly' | 'yearly')}
                    className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-emerald-300 font-bold"
                  >
                    <option value="monthly">Monthly (30 Days)</option>
                    <option value="yearly">Yearly (360 Days)</option>
                  </select>
                  <input
                    type="text"
                    value={planReason}
                    onChange={(e) => setPlanReason(e.target.value)}
                    placeholder="Mandatory activation reason (e.g., Paddle manual reconciliation txn_123)"
                    className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                  />
                  <button
                    type="button"
                    onClick={handleActivatePlan}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold cursor-pointer"
                  >
                    Activate Plan
                  </button>
                </div>
              </div>

              <div className="border-t border-white/10 pt-3 space-y-2">
                <div className="text-xs font-mono font-bold text-rose-300 uppercase">
                  Deactivate Plan (Reverts to FREE • Plan Expiry Null • Resets Count to 0)
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <input
                    type="text"
                    value={deactivateReason}
                    onChange={(e) => setDeactivateReason(e.target.value)}
                    placeholder="Mandatory deactivation reason (e.g., Refund / chargeback revocation)"
                    className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-black/60 border border-rose-500/30 text-white"
                  />
                  <button
                    type="button"
                    onClick={handleDeactivatePlan}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    Deactivate Plan
                  </button>
                </div>
              </div>
            </div>

            {/* Enterprise Custom Contract Overrides (10 fields) & Non-Expiring Extra Credits */}
            <div className="p-4 rounded-2xl bg-[#D4AF37]/[0.04] border border-[#D4AF37]/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono font-bold text-[#D4AF37] uppercase">
                  Enterprise Custom Contract Overrides &amp; Extra Credits
                </div>
                <span className="text-[10px] font-mono text-zinc-400">
                  Null fields enforce Enterprise contract lock until set by Admin
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs font-mono">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom Analyses Limit</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entAnalysesLimit}
                    onChange={(e) => setEntAnalysesLimit(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom Image/PDF Limit</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entImagePdfLimit}
                    onChange={(e) => setEntImagePdfLimit(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom AI Listings Limit</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entListingsLimit}
                    onChange={(e) => setEntListingsLimit(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom Portfolio Limit</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entPortfolioLimit}
                    onChange={(e) => setEntPortfolioLimit(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom Team Seats</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entSeats}
                    onChange={(e) => setEntSeats(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Custom Storage (GB)</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entStorageGb}
                    onChange={(e) => setEntStorageGb(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    placeholder="null"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">SLA Level</span>
                  <input
                    type="text"
                    value={entSlaLevel}
                    onChange={(e) => setEntSlaLevel(e.target.value)}
                    placeholder="e.g. 99.9% Dedicated"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400 block">Contract End Date</span>
                  <input
                    type="text"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entContractEndDate}
                    onChange={(e) => setEntContractEndDate(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-emerald-300 block">Extra Credits (Never Expire)</span>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    lang="en"
                    inputMode="numeric"
                    value={entExtraCredits}
                    onChange={(e) => setEntExtraCredits(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d]/g, ''))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-emerald-500/30 text-emerald-300 font-bold tabular-nums"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-zinc-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={entWhiteLabelEnabled}
                    onChange={(e) => setEntWhiteLabelEnabled(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  <span>White-Label Enabled</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={entCustomApiEnabled}
                    onChange={(e) => setEntCustomApiEnabled(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  <span>Custom API Enabled</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <input
                  type="text"
                  value={entOverrideReason}
                  onChange={(e) => setEntOverrideReason(e.target.value)}
                  placeholder="Contract / Credits override note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-white"
                />
                <button
                  type="button"
                  disabled={savingEntLimits}
                  onClick={handleSaveEnterpriseLimits}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingEntLimits ? 'Saving...' : 'Save Contract & Credits'}
                </button>
              </div>
            </div>

            {/* Full Chronological Timeline */}
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold text-white uppercase flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D4AF37]" />
                <span>Immutable System Audit Timeline ({selectedUser.timeline?.length || 0})</span>
              </div>
              <div className="rounded-2xl bg-black/60 border border-white/10 p-4 max-h-64 overflow-y-auto space-y-2 text-xs font-mono">
                {(selectedUser.timeline || []).length === 0 ? (
                  <div className="text-zinc-500">No timeline events recorded yet.</div>
                ) : (
                  selectedUser.timeline.map((ev: any) => (
                    <div
                      key={ev.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-1.5 border-b border-white/[0.05] last:border-0"
                    >
                      <span className="text-zinc-200">{ev.message}</span>
                      <span className="text-[10px] text-zinc-500 shrink-0">{ev.timestamp}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
