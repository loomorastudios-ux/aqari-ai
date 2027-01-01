// © 2026 Loomora Studios - DARZONIQ™ - All rights reserved. Unauthorized copying prohibited.
import React, { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import {
  CurrencyCode,
  RemoteConfig,
  User,
  SavedAnalysis,
  MarketMatrixRow,
  CustomCityCard,
  AnalystThread,
  WhiteGloveRequest,
  WhiteGloveDeliverable,
  DealFinderDeal,
  MarketForecastResult,
  DueDiligenceResult,
  PortfolioOptimizerResult,
  AdvisorResult,
  LastResultsData,
  FileAnalysisReport,
} from '../types';
import {
  PLAN_LIMITS,
  PROPERTY_LISTINGS,
  CROSS_BORDER_DATA,
} from '../constants';
import {
  PLANS,
  PricingPublicPayload,
  findPlanPricing,
  getPlanPricingSnapshot,
  normalizePlanKey,
  normalizeBillingPeriod,
  getBillingPlanTerms,
  computeLicenseStatus,
  canUseFeature,
} from '../../lib/plans';
import { CITIES, findCityEntry, searchCities, CityEntry } from '../../data/cities';
import {
  calculateRealPropertyIrr,
  calculateUnderwriting,
  computePortfolioAggregation,
} from '../../lib/underwriting';
import {
  formatAnalysisDateGB,
  formatPrice,
  formatUsdInputDisplay,
  parseEnglishNumber,
  sanitizeEnglishDecimal,
} from '../utils/formatters';
import { formatTimeLeft } from '../utils/emailService';
import type { InstitutionalMemoInput } from '../utils/pdfExport';
import type { LiveMarketResponse } from '../utils/marketDataService';
import { getPaddleEnvironment } from '../utils/paddleClient';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  NO_BENCHMARK_MESSAGE,
  NO_CITY_BENCHMARK_MESSAGE,
  VALUATION_DISCLAIMER,
  compareWithCityBenchmark,
  computeBenchmarkFreshness,
  computeSensitivityBuffer,
  findCityBenchmark,
  getCityBenchmarkIrrDefaults,
  type BenchmarkComparisonResult,
  type BenchmarkFreshnessResult,
  type CityBenchmarkComparisonResult,
  type MarketBenchmarkRecord,
  type SensitivityBufferResult,
} from '../../lib/marketBenchmarks';
import {
  Building2,
  Calculator,
  BookmarkCheck,
  Briefcase,
  Globe,
  Settings,
  Sparkles,
  Zap,
  Crown,
  Lock,
  LogOut,
  Home,
  ChevronDown,
  Search,
  Trash2,
  Download,
  Eye,
  Plus,
  TrendingUp,
  ShieldCheck,
  AlertTriangle,
  Check,
  Sliders,
  BarChart3,
  FileText,
  Headphones,
  Key,
  ExternalLink,
  Flame,
  ArrowRight,
  Menu,
  X,
  MapPin,
  Loader2,
  Bot,
  Radar,
  Calendar,
  RefreshCw,
  Send,
  MessageSquare,
  Copy,
  Mail,
  PieChart,
  CheckCircle2,
  XCircle,
  FileUp,
  Scale,
  Users,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { PWAInstallButton } from './PWAInstallButton';
import { MessagesPanel } from './MessagesPanel';
import { AnalysisPowerSuite } from './AnalysisPowerSuite';
import { Button } from './ui/button';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './ui/table';
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from './ui/sidebar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from './ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './ui/tabs';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from './ui/tooltip';
import { FadeInCard, CountUpNumber } from './ui/motion-primitives';
import {
  IrrNoiDscrChart,
  MarketComparisonChart,
  mapDealsToCompareItems,
  RiskScenarioChart,
  MonteCarloDistributionChart,
  ForecastTrajectoryChart,
} from './charts/LazyAqariCharts';

const InstitutionalPdfScreen = React.lazy(() =>
  import('./InstitutionalPdfScreen').then((m) => ({ default: m.InstitutionalPdfScreen }))
);
const AnalyzeFromFileTab = React.lazy(() =>
  import('./features/AnalyzeFromFileTab').then((m) => ({ default: m.AnalyzeFromFileTab }))
);
const PropertyStudioTab = React.lazy(() =>
  import('./features/PropertyStudioTab').then((m) => ({ default: m.PropertyStudioTab }))
);
const PortfolioIntelligencePanel = React.lazy(() =>
  import('./features/PortfolioIntelligenceTab').then((m) => ({ default: m.PortfolioIntelligencePanel }))
);
const DocumentDueDiligencePanel = React.lazy(() =>
  import('./features/DocumentDueDiligencePanel').then((m) => ({ default: m.DocumentDueDiligencePanel }))
);
const ScenarioComparatorTab = React.lazy(() =>
  import('./features/ScenarioComparatorTab').then((m) => ({ default: m.ScenarioComparatorTab }))
);
const EnterpriseWorkspaceTab = React.lazy(() =>
  import('./features/EnterpriseWorkspaceTab').then((m) => ({ default: m.EnterpriseWorkspaceTab }))
);
const MarketIntelligencePanel = React.lazy(() =>
  import('./features/MarketIntelligencePanel').then((m) => ({ default: m.MarketIntelligencePanel }))
);

function TabSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-24 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="h-56 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
        <div className="h-56 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
      </div>
    </div>
  );
}

function resolveCityFromInput(rawInput: string): CityEntry | null {
  const cleaned = String(rawInput || '').trim();
  if (!cleaned) return null;
  const direct = findCityEntry(cleaned);
  if (direct) return direct;
  const strippedParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const byParen = findCityEntry(strippedParen);
  if (byParen) return byParen;
  const beforeComma = cleaned.split(',')[0].trim();
  return findCityEntry(beforeComma);
}

function formatCityOptionLabel(entry: CityEntry): string {
  return `${entry.city} (${entry.country} ${entry.countryCode})`;
}

function computeSavedBenchmarkIrr(
  cityName: string,
  purchasePriceUSD: number,
  annualRentUSD: number,
  holdingPeriodYears = 5
): number | null {
  const bench = findCityBenchmark(cityName);
  const defaults = bench ? getCityBenchmarkIrrDefaults(bench) : null;
  const res = calculateRealPropertyIrr({
    purchasePriceUSD,
    annualRentUSD,
    vacancyPct: 5,
    transferTaxPct: defaults ? defaults.transferTaxPct : 0,
    capitalGainsTaxPct: defaults ? defaults.capitalGainsTaxPct : 0,
    annualRentGrowthPct: defaults ? defaults.rentGrowthPct : 0,
    annualAppreciationPct: defaults ? defaults.annualAppreciationPct : 0,
    holdingPeriodYears,
  });
  return res.irrPct !== null ? Number(res.irrPct.toFixed(1)) : null;
}

// Institutional Demo Benchmarks shown in Empty Saved/Portfolio and kept accessible
const DEMO_SAVED_BENCHMARKS: SavedAnalysis[] = [
  {
    id: 'demo-dubai-marina',
    property: 'Dubai Marina Waterfront Tower (DEMO)',
    city: 'Dubai',
    price: 1240000,
    rent: 9093,
    capRate: 8.8,
    cashOnCash: 9.4,
    irr: computeSavedBenchmarkIrr('Dubai', 1240000, 9093 * 12),
    dscr: '1.82',
    monthlyCashflow: 3920,
    riskScore: 'AAA',
    date: Date.now() - 86400000,
    imageUrl: PROPERTY_LISTINGS[1].imageUrl,
    notes: 'Demo institutional benchmark — 8.8% Gross Yield',
  },
  {
    id: 'demo-muscat-khuwair',
    property: 'Muscat Al Khuwair Residences (DEMO)',
    city: 'Muscat',
    price: 652800,
    rent: 4570,
    capRate: 8.4,
    cashOnCash: 9.8,
    irr: computeSavedBenchmarkIrr('Muscat', 652800, 4570 * 12),
    dscr: '1.85',
    monthlyCashflow: 2150,
    riskScore: 'AAA',
    date: Date.now() - 2 * 86400000,
    imageUrl: PROPERTY_LISTINGS[0].imageUrl,
    notes: 'Demo institutional benchmark — 8.4% Gross Yield',
  },
  {
    id: 'demo-riyadh-olaya',
    property: 'Riyadh Al Olaya Sovereign Suite (DEMO)',
    city: 'Riyadh',
    price: 980000,
    rent: 7186,
    capRate: 8.8,
    cashOnCash: 9.6,
    irr: computeSavedBenchmarkIrr('Riyadh', 980000, 7186 * 12),
    dscr: '1.79',
    monthlyCashflow: 3250,
    riskScore: 'AAA',
    date: Date.now() - 3 * 86400000,
    imageUrl: PROPERTY_LISTINGS[5]?.imageUrl || PROPERTY_LISTINGS[0].imageUrl,
    notes: 'Demo institutional benchmark — 8.8% Gross Yield',
  },
];

interface TerminalDashboardProps {
  user: User;
  currentCurrency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  config: RemoteConfig;
  pricingData?: PricingPublicPayload | null;
  marketLive?: LiveMarketResponse | null;
  onRefreshMarketLive?: () => Promise<void> | void;
  onSignOut: (forgetDevice?: boolean) => void;
  onGoToHome: () => void;
  onGoToPricing?: () => void;
  onOpenRenewal: () => void;
  onUpdateUser: (u: User) => void;
  onOpenAuth?: () => void;
  onOpenLegal?: (slug: 'terms' | 'privacy' | 'refund' | 'disclaimer') => void;
  initialToast?: string | null;
  lang?: 'en' | 'ar';
}

const EN_INPUT_STYLE: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  unicodeBidi: 'embed',
  direction: 'ltr',
};

export const TerminalDashboard: React.FC<TerminalDashboardProps> = ({
  user,
  currentCurrency,
  config,
  pricingData,
  marketLive,
  onRefreshMarketLive,
  onSignOut,
  onGoToHome,
  onGoToPricing,
  onOpenRenewal,
  onUpdateUser,
  onOpenAuth,
  onOpenLegal,
  initialToast,
  lang: langProp,
}) => {
  const [storedLang, setStoredLang] = useState<'en' | 'ar'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('aqari_lang') === 'ar' ? 'ar' : 'en'
  );
  const lang: 'en' | 'ar' = langProp ?? storedLang;
  const isAr = lang === 'ar';

  useEffect(() => {
    const syncLang = () => {
      try {
        setStoredLang(localStorage.getItem('aqari_lang') === 'ar' ? 'ar' : 'en');
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('storage', syncLang);
    return () => window.removeEventListener('storage', syncLang);
  }, []);

  // Navigation active tab
  const [activeTab, setActiveTab] = useState<
    | 'dashboard'
    | 'analyze'
    | 'fileanalyze'
    | 'studio'
    | 'dealfinder'
    | 'forecast'
    | 'duediligence'
    | 'optimizer'
    | 'advisor'
    | 'comparator'
    | 'workspace'
    | 'saved'
    | 'portfolio'
    | 'radar'
    | 'messages'
    | 'settings'
  >(() => {
    try {
      const qTab = new URLSearchParams(window.location.search).get('tab')?.toLowerCase();
      if (qTab === 'messages') return 'messages';
      if (qTab === 'settings') return 'settings';
      if (qTab === 'dashboard') return 'dashboard';
      if (qTab === 'saved') return 'saved';
      if (qTab === 'portfolio') return 'portfolio';
    } catch {}
    return initialToast?.startsWith('Welcome to DARZONIQ') ? 'dashboard' : 'analyze';
  });
  const [messagesUnread, setMessagesUnread] = useState(0);

  useEffect(() => {
    const onOpenMessages = () => {
      setActiveTab('messages');
      setMobileSidebarOpen(false);
    };
    window.addEventListener('aqari:open-messages', onOpenMessages);
    return () => window.removeEventListener('aqari:open-messages', onOpenMessages);
  }, []);

  useEffect(() => {
    const email = user?.email?.trim().toLowerCase();
    if (!email) return;
    const featureMap: Record<string, string> = {
      dashboard: 'Dashboard',
      analyze: 'Analyze',
      fileanalyze: 'Image/PDF',
      studio: 'Studio',
      dealfinder: 'Deal Finder',
      forecast: 'Market Forecast',
      duediligence: 'Due Diligence',
      optimizer: 'Portfolio Optimizer',
      advisor: 'Institutional Advisor',
      comparator: 'Scenario Comparator',
      workspace: 'Enterprise Workspace',
      saved: 'Saved Analyses',
      portfolio: 'Portfolio',
    };
    const featureName = featureMap[activeTab];
    if (!featureName) return;
    fetch('/api/app?action=trackFeatureUsage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, feature: featureName }),
    }).catch(() => {});
  }, [activeTab, user?.email]);

  useEffect(() => {
    const email = user?.email?.trim().toLowerCase();
    if (!email) return;
    let cancelled = false;
    const pollUnread = async () => {
      try {
        const res = await fetch(`/api/app?action=getMessages&email=${encodeURIComponent(email)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.ok) {
          setMessagesUnread(Number(data.unreadCount || 0));
        }
      } catch {
        // Silent retry
      }
    };
    pollUnread();
    const timer = window.setInterval(pollUnread, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user?.email]);

  // Mobile sidebar drawer state (supports swipe left to hide & swipe right from left edge to show)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const onTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024) return;
      const t = e.touches[0];
      if (!t) return;
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || window.innerWidth >= 1024) return;
      tracking = false;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      if (dy > 60) return;
      if (startX <= 32 && dx >= 56 && !mobileSidebarOpen) {
        setMobileSidebarOpen(true);
      } else if (dx <= -56 && mobileSidebarOpen) {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [mobileSidebarOpen]);
  const [pdfScreenMemo, setPdfScreenMemo] = useState<InstitutionalMemoInput | null>(null);
  const [exportingPdfKey, setExportingPdfKey] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Tool Issue & Subscription Cancellation modal states
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [issueDescInput, setIssueDescInput] = useState('');
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);
  const [issueModalError, setIssueModalError] = useState<string | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isCancellingSub, setIsCancellingSub] = useState(false);
  const [cancelModalError, setCancelModalError] = useState<string | null>(null);
  const [showRefundPolicyDrawer, setShowRefundPolicyDrawer] = useState(false);
  const [cancelPolicyAck, setCancelPolicyAck] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [isDeleteAcctModalOpen, setIsDeleteAcctModalOpen] = useState(false);
  const [deleteAcctConfirmText, setDeleteAcctConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAcctError, setDeleteAcctError] = useState<string | null>(null);

  const handleExportMyData = async () => {
    if (isExportingData) return;
    setIsExportingData(true);
    try {
      const res = await fetch('/api/app?action=exportMyData', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        showToast(lang === 'ar' ? 'تعذر تصدير بياناتك حالياً.' : 'Could not export your data right now.');
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const urlObj = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = urlObj;
      a.download = `aqari-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(urlObj);
      showToast(lang === 'ar' ? 'تم تنزيل بياناتك بصيغة JSON.' : 'Downloaded your data export (JSON).');
    } catch {
      showToast(lang === 'ar' ? 'خطأ في الاتصال أثناء تصدير البيانات.' : 'Network error exporting data.');
    } finally {
      setIsExportingData(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (isDeletingAccount || deleteAcctConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setIsDeletingAccount(true);
    setDeleteAcctError(null);
    try {
      const res = await fetch('/api/app?action=deleteMyAccount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (!data?.ok && !data?.success)) {
        setDeleteAcctError(
          data?.error ||
            (lang === 'ar' ? 'تعذر حذف الحساب، حاول مرة أخرى.' : 'Could not delete account. Please try again.')
        );
        setIsDeletingAccount(false);
        return;
      }
      try {
        if (user?.email) {
          localStorage.removeItem(`aqari_terms_gate_v1:${user.email.trim().toLowerCase()}`);
        }
        localStorage.removeItem('aqari_user');
      } catch {}
      setIsDeleteAcctModalOpen(false);
      window.location.href = '/';
    } catch {
      setDeleteAcctError(lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Network error deleting account.');
      setIsDeletingAccount(false);
    }
  };

  // AI Deal Finder state
  const [dfBudgetDraft, setDfBudgetDraft] = useState<string>('500000');
  const [dfBudgetUSD, setDfBudgetUSD] = useState<number>(500000);
  const [dfMinCapDraft, setDfMinCapDraft] = useState<string>('6');
  const [dfMinCapPct, setDfMinCapPct] = useState<number>(6);
  const [dfCityComboInput, setDfCityComboInput] = useState<string>('Muscat (Oman OM)');
  const [dfCityOpen, setDfCityOpen] = useState<boolean>(false);
  const [dfPropType, setDfPropType] = useState<'All' | 'Apartment' | 'Villa' | 'Commercial'>('All');
  const [dfRisk, setDfRisk] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [isFindingDeals, setIsFindingDeals] = useState<boolean>(false);
  const [dfError, setDfError] = useState<string | null>(null);
  const [dfDeals, setDfDeals] = useState<DealFinderDeal[]>([]);
  const [dfDisclaimer, setDfDisclaimer] = useState<string | null>(null);
  const [dfResultsCity, setDfResultsCity] = useState<string>('');
  const [dfBenchmarkMeta, setDfBenchmarkMeta] = useState<{
    capRate?: number;
    rentYield?: number;
    currency?: string;
    source?: string;
    date?: string;
    confidence?: string;
    freshness?: BenchmarkFreshnessResult | null;
  } | null>(null);
  const [dfCreatedAt, setDfCreatedAt] = useState<string | null>(null);
  const [savingDealId, setSavingDealId] = useState<string | null>(null);

  // AI Market Forecast state
  const [fcCityComboInput, setFcCityComboInput] = useState<string>('Muscat (Oman OM)');
  const [fcCityOpen, setFcCityOpen] = useState<boolean>(false);
  const [fcPropType, setFcPropType] = useState<'Apartment' | 'Villa' | 'Commercial'>('Apartment');
  const [fcPeriod, setFcPeriod] = useState<'12 months' | '3 years' | '5 years'>('12 months');
  const [isGettingForecast, setIsGettingForecast] = useState<boolean>(false);
  const [fcError, setFcError] = useState<string | null>(null);
  const [fcResult, setFcResult] = useState<MarketForecastResult | null>(null);
  const [fcCreatedAt, setFcCreatedAt] = useState<string | null>(null);
  const [isSavingForecast, setIsSavingForecast] = useState<boolean>(false);

  // AI Due Diligence state (PRO / SOVEREIGN)
  const [ddCityComboInput, setDdCityComboInput] = useState<string>('Muscat (Oman OM)');
  const [ddCityOpen, setDdCityOpen] = useState<boolean>(false);
  const [ddPropType, setDdPropType] = useState<'Apartment' | 'Villa' | 'Commercial'>('Apartment');
  const [ddPriceDraft, setDdPriceDraft] = useState<string>('500000');
  const [ddPriceUSD, setDdPriceUSD] = useState<number>(500000);
  const [ddRentDraft, setDdRentDraft] = useState<string>('4000');
  const [ddRentUSD, setDdRentUSD] = useState<number>(4000);
  const [ddOwnershipType, setDdOwnershipType] = useState<'Freehold' | 'Leasehold'>('Freehold');
  const [ddAgeDraft, setDdAgeDraft] = useState<string>('5');
  const [ddBuildingAge, setDdBuildingAge] = useState<number>(5);
  const [isRunningDd, setIsRunningDd] = useState<boolean>(false);
  const [ddError, setDdError] = useState<string | null>(null);
  const [ddResult, setDdResult] = useState<DueDiligenceResult | null>(null);
  const [ddCreatedAt, setDdCreatedAt] = useState<string | null>(null);
  const [isSavingDd, setIsSavingDd] = useState<boolean>(false);

  // Global Portfolio Optimizer state (SOVEREIGN only)
  const [optCapitalDraft, setOptCapitalDraft] = useState<string>('1000000');
  const [optCapitalUSD, setOptCapitalUSD] = useState<number>(1000000);
  const [optSelectedCities, setOptSelectedCities] = useState<string[]>(['Muscat', 'Dubai']);
  const [optCityComboInput, setOptCityComboInput] = useState<string>('');
  const [optCityOpen, setOptCityOpen] = useState<boolean>(false);
  const [optRisk, setOptRisk] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [isRunningOpt, setIsRunningOpt] = useState<boolean>(false);
  const [optError, setOptError] = useState<string | null>(null);
  const [optResult, setOptResult] = useState<PortfolioOptimizerResult | null>(null);
  const [optCreatedAt, setOptCreatedAt] = useState<string | null>(null);
  const [isSavingOpt, setIsSavingOpt] = useState<boolean>(false);

  // Institutional AI Advisor state (SOVEREIGN only)
  const [advQuestion, setAdvQuestion] = useState<string>('Should I invest $1M in Muscat or Dubai?');
  const [advCityComboInput, setAdvCityComboInput] = useState<string>('Muscat (Oman OM)');
  const [advCityOpen, setAdvCityOpen] = useState<boolean>(false);
  const [advBudgetDraft, setAdvBudgetDraft] = useState<string>('1000000');
  const [advBudgetUSD, setAdvBudgetUSD] = useState<number>(1000000);
  const [isAskingAdvisor, setIsAskingAdvisor] = useState<boolean>(false);
  const [advError, setAdvError] = useState<string | null>(null);
  const [advResult, setAdvResult] = useState<AdvisorResult | null>(null);
  const [advCreatedAt, setAdvCreatedAt] = useState<string | null>(null);
  const [isSavingAdv, setIsSavingAdv] = useState<boolean>(false);

  const [isClearingTool, setIsClearingTool] = useState<
    'analysis' | 'deal_finder' | 'forecast' | 'due_diligence' | 'portfolio_optimizer' | 'advisor' | null
  >(null);

  // Success / notification toast
  const [toastMessage, setToastMessage] = useState<string | null>(initialToast || null);

  useEffect(() => {
    if (initialToast) {
      setToastMessage(initialToast);
      if (initialToast.startsWith('Welcome to DARZONIQ')) {
        setActiveTab('dashboard');
      }
      const timer = setTimeout(() => {
        setToastMessage(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [initialToast]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Webhook & email audit logs for Settings/Admin view
  const [webhookLogs, setWebhookLogs] = useState<any[]>([]);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [webhookDebug, setWebhookDebug] = useState<string | null>(null);
  const [webhookEnvStatus, setWebhookEnvStatus] = useState<{
    webhookSecretPresent: boolean;
    apiKeyPresent: boolean;
    webhookStatus?: 'Connected' | 'Not Connected' | string;
    resendKeyPresent?: boolean;
    resendKeyPrefix?: string;
    lastResendAttempt?: string | null;
    lastResendError?: string | null;
  } | null>(null);
  const [isRefreshingWebhookLogs, setIsRefreshingWebhookLogs] = useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);
  const [isAnalyzingApi, setIsAnalyzingApi] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisSyncNote, setAnalysisSyncNote] = useState<string | null>(null);
  const [copiedAnalysisError, setCopiedAnalysisError] = useState(false);
  const [backupOrderId, setBackupOrderId] = useState('');
  const [backupTargetEmail, setBackupTargetEmail] = useState('');
  const [backupVerifyMsg, setBackupVerifyMsg] = useState<string | null>(null);
  const [isRunningBackupVerify, setIsRunningBackupVerify] = useState(false);
  const [isRefreshingBenchmarks, setIsRefreshingBenchmarks] = useState(false);
  const [benchmarkRefreshProgress, setBenchmarkRefreshProgress] = useState<string | null>(null);
  const [benchmarkRefreshResult, setBenchmarkRefreshResult] = useState<{
    ok: boolean;
    date?: string;
    message: string;
    verifiedBaseCount?: number;
    citiesCount?: number;
  } | null>(null);
  const isOwnerAdmin = ['loomorastudios@gmail.com', 'azzamalshmale@gmail.com'].includes(
    (user?.email || '').trim().toLowerCase()
  );

  const handleAdminRefreshBenchmarks = async () => {
    if (isRefreshingBenchmarks) return;
    setIsRefreshingBenchmarks(true);
    setBenchmarkRefreshResult(null);
    setBenchmarkRefreshProgress(
      isAr
        ? `جارٍ تحديث مؤشرات الماكرو و ${BENCHMARKS.length} سوقاً مرجعياً على الخادم...`
        : `Refreshing live macro feeds & ${BENCHMARKS.length} base city benchmarks on server...`
    );
    try {
      const res = await fetch('/api/app?action=admin-refresh-benchmarks', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setBenchmarkRefreshResult({
          ok: false,
          message:
            data?.error ||
            (isAr
              ? 'فشل تحديث المعايير على الخادم.'
              : 'Failed to refresh benchmarks on server.'),
        });
        return;
      }
      setBenchmarkRefreshProgress(
        isAr ? 'جارٍ مزامنة البيانات المحدثة مع الواجهة...' : 'Syncing refreshed data to UI...'
      );
      if (onRefreshMarketLive) {
        await onRefreshMarketLive();
      }
      setBenchmarkRefreshResult({
        ok: true,
        date: data.benchmarkDate || data.sourceDate,
        verifiedBaseCount: data.verifiedBaseCount ?? BENCHMARKS.length,
        citiesCount: data.citiesCount ?? BENCHMARKS.length,
        message:
          data.message ||
          `Benchmarks updated to ${data.benchmarkDate || new Date().toISOString().slice(0, 10)}.`,
      });
      showToast(
        isAr
          ? `تم تحديث المعايير إلى ${data.benchmarkDate || new Date().toISOString().slice(0, 10)}`
          : `Benchmarks refreshed — Date: ${data.benchmarkDate || new Date().toISOString().slice(0, 10)}`
      );
    } catch {
      setBenchmarkRefreshResult({
        ok: false,
        message: isAr
          ? 'خطأ في الشبكة أثناء تحديث المعايير.'
          : 'Network error while refreshing benchmarks.',
      });
    } finally {
      setIsRefreshingBenchmarks(false);
      setBenchmarkRefreshProgress(null);
    }
  };

  // Add Your City state & persistence
  const [isAddCityOpen, setIsAddCityOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [citySuggestions, setCitySuggestions] = useState<
    Array<{ city: string; country: string; displayName: string }>
  >([]);
  const [isSearchingCity, setIsSearchingCity] = useState(false);
  const [isAnalyzingCity, setIsAnalyzingCity] = useState(false);
  const [cityError, setCityError] = useState<string | null>(null);
  const [macroSyncInfo, setMacroSyncInfo] = useState<{
    source: string;
    last_updated: string;
    data_as_of: string;
    real_estate_note: string;
  } | null>(null);

  const customCities: CustomCityCard[] = useMemo(() => {
    return Array.isArray(user.customCities) ? user.customCities : [];
  }, [user.customCities]);

  const isTestMode = getPaddleEnvironment() === 'sandbox';

  // Plan info & Live 1-minute countdown interval
  const [, setMinuteTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setMinuteTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const formatDDMMYYYY = (ms?: number | null): string => {
    if (!ms || !Number.isFinite(ms)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  };

  const endsAt = user.subscriptionEndsAt || user.subscriptionExpiry;
  const msRemaining = endsAt ? Math.max(0, endsAt - Date.now()) : 0;

  const isCreditsLoaded =
    typeof user.analysesLeft === 'number' ||
    typeof user.freeAnalysesLeft === 'number' ||
    typeof user.freeAnalyses === 'number';

  const billingPeriod = normalizeBillingPeriod(
    user.period ??
      user.billingPeriod ??
      (endsAt && user.subscriptionStartAt && endsAt - user.subscriptionStartAt >= 180 * 24 * 60 * 60 * 1000
        ? 'yearly'
        : 'monthly')
  );
  const dynamicPlanPricing = findPlanPricing(pricingData, normalizePlanKey(user.plan));
  const pricingSnap = getPlanPricingSnapshot(pricingData);
  const starterPriceStr = `$${pricingSnap.starter.activePrice.toLocaleString('en-US')}`;
  const proPriceStr = `$${pricingSnap.pro.activePrice.toLocaleString('en-US')}`;
  const sovereignPriceStr = `$${pricingSnap.enterprise.activePrice.toLocaleString('en-US')}`;
  const refundTiersStr = `${starterPriceStr} / ${proPriceStr} / ${sovereignPriceStr}`;
  const dubaiStaticBench = BENCHMARKS.find((b) => b.city === 'Dubai') || BENCHMARKS[1];
  const license = computeLicenseStatus({
    plan: user.plan,
    period: billingPeriod,
    licenseStart: user.subscriptionStartAt,
    licenseEnd: endsAt,
    analysesUsed: user.analysesUsed,
    freeAnalysesLeft: user.freeAnalysesLeft ?? user.freeAnalyses,
    analysesLeft: user.analysesLeft,
    analysesLimitOverride: user.analysesTotal ?? dynamicPlanPricing?.analysesLimit,
    savedLimitOverride: dynamicPlanPricing?.savedLimit ?? undefined,
  });

  const planInfo = PLAN_LIMITS[license.planKey] || PLAN_LIMITS.free;
  const isFreePlan = license.planKey === 'free';
  const creditsBalance = Math.max(0, Number(user.creditsBalance ?? user.extraCredits ?? 0));
  const isPackageExpired =
    !isFreePlan &&
    (Boolean(user.packageExpired) ||
      user.status === 'expired' ||
      user.subscriptionStatus === 'expired' ||
      license.isExpired ||
      Boolean(endsAt && Date.now() > endsAt));
  const isCreditsOnlyMode = isPackageExpired && creditsBalance > 0;
  const isExpired = isPackageExpired;
  const daysLeft = isFreePlan ? null : isPackageExpired ? 0 : license.daysLeft;
  const expiryDateFormatted = user.expiryDateFormatted || (endsAt ? formatDDMMYYYY(endsAt) : '');
  const isEndingIn24h = Boolean(
    !isFreePlan && !isPackageExpired && (user.day29Reminder || (endsAt && msRemaining > 0 && msRemaining <= 24 * 60 * 60 * 1000))
  );
  const countdownText = !isFreePlan && endsAt ? formatTimeLeft(msRemaining) : null;

  const planAnalysesRemaining = isPackageExpired
    ? 0
    : !isCreditsLoaded
    ? 0
    : typeof user.planAnalysesLeft === 'number'
    ? Math.max(0, user.planAnalysesLeft)
    : Math.max(0, license.analysesLeft - creditsBalance);
  const analysesRemaining = !isCreditsLoaded
    ? 0
    : isPackageExpired
    ? creditsBalance
    : typeof user.planAnalysesLeft === 'number'
    ? planAnalysesRemaining + creditsBalance
    : Math.max(0, license.analysesLeft);
  const isPlanExpiredBlocked = Boolean(
    isPackageExpired ||
      (user.locked && (user.lockReason === 'expired' || user.status === 'expired'))
  );
  const isAccountLocked = Boolean(
    (user.locked && !isCreditsOnlyMode) ||
      (isPackageExpired && creditsBalance <= 0) ||
      (!isPackageExpired && isCreditsLoaded && analysesRemaining <= 0)
  );
  // Exports and non-metered plan features depend strictly on active plan + not expired (never on pieces balance).
  const canUsePackageFeatures = !isPlanExpiredBlocked;
  const lockReasonKind: 'expired' | 'exhausted' | null = isAccountLocked
    ? isPackageExpired || user.lockReason === 'expired' || user.status === 'expired'
      ? 'expired'
      : 'exhausted'
    : null;
  const analysesLeftStr = !isCreditsLoaded
    ? 'Loading...'
    : isCreditsOnlyMode
    ? `${analysesRemaining} Pieces (Plan: 0 + Extra: ${creditsBalance} • Package Expired)`
    : creditsBalance > 0
    ? `${analysesRemaining} Pieces (Plan: ${planAnalysesRemaining} + Extra: ${creditsBalance})`
    : `${analysesRemaining} Pieces`;

  const meFeatures: string[] = useMemo(() => {
    if (Array.isArray(user.features) && user.features.length > 0) {
      return user.features;
    }
    if (Array.isArray(dynamicPlanPricing?.features) && dynamicPlanPricing.features.length > 0) {
      return dynamicPlanPricing.features;
    }
    return PLANS[license.planKey].features;
  }, [user.features, dynamicPlanPricing?.features, license.planKey]);

  const maxSaved = useMemo(() => {
    if (isPackageExpired) {
      return PLANS.free.savedLimit;
    }
    if (typeof user.maxSaved === 'number' && user.maxSaved > 0) {
      return user.maxSaved;
    }
    const parsedSaveFeature = meFeatures
      .map((f) => /^save\s+(?:up\s+to\s+)?(\d[\d,]*)$/i.exec(f.trim()))
      .find((m) => Boolean(m));
    if (parsedSaveFeature) return Number(parsedSaveFeature[1].replace(/,/g, ''));
    if (meFeatures.some((f) => /^unlimited\s+saved$/i.test(f.trim()))) {
      return PLANS[license.planKey].savedLimit;
    }
    return PLANS[license.planKey].savedLimit;
  }, [user.maxSaved, meFeatures, license.planKey, isPackageExpired]);

  const planDisplayName = user.planName || license.displayName;
  const planPriceUSD =
    license.planKey === 'free' || license.planKey === 'institutional'
      ? 0
      : typeof user.planPrice === 'number' && user.planPrice > 0
      ? user.planPrice
      : getBillingPlanTerms(license.planKey, license.period, pricingData).price;

  const lockBannerMessage =
    user.lockError ||
    (isFreePlan && analysesRemaining <= 0
      ? 'You used your 3 free analyses. Buy a plan or credits to continue.'
      : isCreditsOnlyMode
      ? `Your ${planDisplayName} plan expired. You still have ${creditsBalance} Extra Pieces. Buy a plan to unlock full features, or continue with Extra Pieces.`
      : isPackageExpired
      ? `Your ${planDisplayName} expired${expiryDateFormatted ? ` on ${expiryDateFormatted}` : ''}. Renew to continue. No auto-charge was made.`
      : `No Pieces left for ${planDisplayName}. Buy a plan or Extra Pieces to continue.`);

  const expiredBannerMessage = `Your ${planDisplayName} expired${expiryDateFormatted ? ` on ${expiryDateFormatted}` : ''}. Renew to export or continue.`;

  const applyServerLockFromResponse = (data: any) => {
    if (!data?.locked) return;
    const isExp = Boolean(
      data.package_expired ?? (data.status === 'expired' || data.reason === 'expired')
    );
    const nextExtra =
      typeof data.extra_credits === 'number'
        ? data.extra_credits
        : typeof data.credits_balance === 'number'
        ? data.credits_balance
        : creditsBalance;
    const nextPlanLeft = isExp
      ? 0
      : typeof data.plan_analyses_left === 'number'
      ? data.plan_analyses_left
      : typeof data.analyses_left === 'number'
      ? Math.max(0, data.analyses_left - nextExtra)
      : 0;
    const nextLeft =
      typeof data.analyses_left === 'number' ? data.analyses_left : nextPlanLeft + nextExtra;
    onUpdateUser({
      ...user,
      status: data.status || data.reason || 'exhausted',
      locked: true,
      lockReason: data.reason || null,
      lockError: data.error || null,
      analysesLeft: nextLeft,
      freeAnalyses: nextLeft,
      freeAnalysesLeft: nextLeft,
      planAnalysesLeft: nextPlanLeft,
      extraCredits: nextExtra,
      creditsBalance: nextExtra,
      packageExpired: isExp,
      subscriptionStatus: isExp ? 'expired' : user.subscriptionStatus,
    });
  };

  const canSensitivity =
    canUsePackageFeatures &&
    (meFeatures.includes('Yield & Sensitivity Calculator') || canUseFeature(license.planKey, 'yieldSensitivity'));
  const canMonteCarlo =
    canUsePackageFeatures &&
    (meFeatures.includes('Monte Carlo Stress Tests +200bps') || canUseFeature(license.planKey, 'monteCarlo'));
  const canPdfExport =
    canUsePackageFeatures &&
    (meFeatures.includes('PDF Memorandum Export') || canUseFeature(license.planKey, 'pdfExport'));
  const canExcelExport =
    canUsePackageFeatures && canUseFeature(license.planKey, 'excelExport');
  const canMemorandumPdf =
    canUsePackageFeatures && canUseFeature(license.planKey, 'memorandumPdf');
  const canWhiteLabelReports =
    canUsePackageFeatures &&
    (license.planKey === 'institutional'
      ? user.whiteLabelEnabled !== false
      : canUseFeature(license.planKey, 'whiteLabelReports'));
  const canPortfolioAgg =
    canUsePackageFeatures &&
    (meFeatures.includes('Multi-asset Portfolio Aggregation') || canUseFeature(license.planKey, 'portfolioAggregation'));
  const canFullMatrix =
    canUsePackageFeatures &&
    (meFeatures.includes('Cross-border Tax & Visa Matrix') || canUseFeature(license.planKey, 'crossBorderMatrixFull'));
  const canApiAccess =
    canUsePackageFeatures &&
    (meFeatures.includes('Full REST API Credentials') || canUseFeature(license.planKey, 'apiAccess'));
  const canAnalystDesk =
    canUsePackageFeatures &&
    (meFeatures.includes('1-on-1 Dedicated Analyst Desk') || canUseFeature(license.planKey, 'analystDesk'));
  const canCustomUnderwriting =
    canUsePackageFeatures &&
    (meFeatures.includes('White-glove Custom Underwriting') || canUseFeature(license.planKey, 'customUnderwriting'));
  const canDealFinder =
    canUsePackageFeatures && canUseFeature(license.planKey, 'dealFinder');
  const canMarketForecast =
    canUsePackageFeatures && canUseFeature(license.planKey, 'forecastBasic');
  const canForecastAdvanced =
    canUsePackageFeatures && canUseFeature(license.planKey, 'forecastAdvanced');
  const canDueDiligence =
    canUsePackageFeatures && canUseFeature(license.planKey, 'dueDiligence');
  const canPortfolioOptimizer =
    canUsePackageFeatures && canUseFeature(license.planKey, 'globalOptimizer');
  const canInstitutionalAdvisor =
    canUsePackageFeatures && canUseFeature(license.planKey, 'institutionalAdvisor');
  const canSaveProperty = !isPlanExpiredBlocked && maxSaved > 0;

  const loadWebhookLogs = async () => {
    if (!isOwnerAdmin) return;
    setIsRefreshingWebhookLogs(true);
    try {
      const res = await fetch(`/api/app?action=webhook-logs&t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success) {
        setWebhookLogs(data.logs || data.webhooks || []);
        setEmailLogs(data.emailLogs || data.emails || []);
        setWebhookDebug(data.debug || null);
        if (data.envStatus) {
          setWebhookEnvStatus(data.envStatus);
        }
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setIsRefreshingWebhookLogs(false);
    }
  };

  const handleAdminBackupVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    setBackupVerifyMsg(null);
    if (!backupOrderId.trim() && !backupTargetEmail.trim()) {
      setBackupVerifyMsg('Enter Order ID or Payment Email.');
      return;
    }
    setIsRunningBackupVerify(true);
    try {
      const res = await fetch('/api/app?action=verify-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          order_id: backupOrderId.trim() || undefined,
          email: backupTargetEmail.trim() || user.email,
          login_email: backupTargetEmail.trim() || user.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setBackupVerifyMsg(`Verified ${data.plan || data.planKey} (Order #${data.order_id || data.order_id_used || backupOrderId}).`);
        loadWebhookLogs();
      } else {
        setBackupVerifyMsg(data?.error || 'Verification did not find a paid order.');
      }
    } catch {
      setBackupVerifyMsg('Backup verify request failed.');
    } finally {
      setIsRunningBackupVerify(false);
    }
  };

  // Webhook audit logs are loaded manually by owner admin only to prevent 403 console errors.

  // Verify portfolio endpoint when opening Portfolio tab if entitled
  useEffect(() => {
    if (activeTab === 'portfolio' && canPortfolioAgg && user?.email) {
      fetch('/api/app?action=portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          userPlan: user.plan,
          licenseStart: user.subscriptionStartAt,
          licenseEnd: endsAt,
          analysesUsed: user.analysesUsed,
          savedAnalyses: user.savedAnalyses || [],
        }),
      }).catch(() => {});
    }
  }, [activeTab, canPortfolioAgg]);

  // Analyzer Form State (in base USD — never auto-computes on edit)
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PROPERTY_LISTINGS[0].id);
  const [priceUSD, setPriceUSD] = useState<number>(PROPERTY_LISTINGS[0].basePriceUSD);
  const [rentUSD, setRentUSD] = useState<number>(PROPERTY_LISTINGS[0].baseRentMonthlyUSD);
  const [downPaymentPct, setDownPaymentPct] = useState<number>(30);
  const [downDraft, setDownDraft] = useState<string>('30');
  const [interestRatePct, setInterestRatePct] = useState<number>(5.5);
  const [rateDraft, setRateDraft] = useState<string>('5.5');
  const [operatingExpensePct, setOperatingExpensePct] = useState<number>(15);
  const [opexDraft, setOpexDraft] = useState<string>('15');
  const [showAdvancedInputs, setShowAdvancedInputs] = useState<boolean>(false);
  const [loanTermYears, setLoanTermYears] = useState<number>(25);
  const [loanTermDraft, setLoanTermDraft] = useState<string>('25');
  const [amortizationYears, setAmortizationYears] = useState<number>(25);
  const [amortDraft, setAmortDraft] = useState<string>('25');
  const [vacancyRatePct, setVacancyRatePct] = useState<number>(0);
  const [vacancyDraft, setVacancyDraft] = useState<string>('0');
  const [managementPct, setManagementPct] = useState<number>(0);
  const [mgmtDraft, setMgmtDraft] = useState<string>('0');
  const [propertyTaxUSD, setPropertyTaxUSD] = useState<number>(0);
  const [propTaxDraft, setPropTaxDraft] = useState<string>('0');
  const [insuranceUSD, setInsuranceUSD] = useState<number>(0);
  const [insuranceDraft, setInsuranceDraft] = useState<string>('0');
  const [maintenanceReserveUSD, setMaintenanceReserveUSD] = useState<number>(0);
  const [maintDraft, setMaintDraft] = useState<string>('0');
  const [hoaUSD, setHoaUSD] = useState<number>(0);
  const [hoaDraft, setHoaDraft] = useState<string>('0');
  const [closingCostsPct, setClosingCostsPct] = useState<number>(0);
  const [closingDraft, setClosingDraft] = useState<string>('0');
  const [rentGrowthPct, setRentGrowthPct] = useState<number>(3);
  const [rentGrowthDraft, setRentGrowthDraft] = useState<string>('3');
  const [expenseGrowthPct, setExpenseGrowthPct] = useState<number>(2.5);
  const [expGrowthDraft, setExpGrowthDraft] = useState<string>('2.5');
  const [appreciationPct, setAppreciationPct] = useState<number>(3);
  const [apprecDraft, setApprecDraft] = useState<string>('3');
  const [exitCapRatePct, setExitCapRatePct] = useState<number>(0);
  const [exitCapDraft, setExitCapDraft] = useState<string>('0');
  const [sellingCostsPct, setSellingCostsPct] = useState<number>(3);
  const [sellingDraft, setSellingDraft] = useState<string>('3');
  const [noExitValue, setNoExitValue] = useState<boolean>(false);

  const initialCityEntry = resolveCityFromInput(PROPERTY_LISTINGS[0].city);
  const countryOptions = useMemo(() => {
    const benchmarkCountries = Array.from(new Set(BENCHMARKS.map((b) => b.country)));
    const allOther = Array.from(new Set(CITIES.map((c) => c.country)))
      .filter((c) => !benchmarkCountries.includes(c))
      .sort((a, b) => a.localeCompare(b));
    return [...benchmarkCountries, ...allOther];
  }, []);
  const [selectedCountry, setSelectedCountry] = useState<string>(initialCityEntry?.country || 'Oman');
  const [city, setCity] = useState<string>(initialCityEntry?.city || PROPERTY_LISTINGS[0].city);
  const [cityComboInput, setCityComboInput] = useState<string>(
    initialCityEntry ? formatCityOptionLabel(initialCityEntry) : PROPERTY_LISTINGS[0].city
  );
  const [cityComboOpen, setCityComboOpen] = useState<boolean>(false);
  const cityComboInputRef = useRef<HTMLInputElement | null>(null);
  const [propertyName, setPropertyName] = useState<string>(PROPERTY_LISTINGS[0].title);
  const [propertyImageUrl, setPropertyImageUrl] = useState<string>(PROPERTY_LISTINGS[0].imageUrl);
  const [propertyArea, setPropertyArea] = useState<string>('');
  const [propertyType, setPropertyType] = useState<string>('Apartment');
  const [areaSqm, setAreaSqm] = useState<number>(PROPERTY_LISTINGS[0].areaSqM || 250);
  const [areaSqmDraft, setAreaSqmDraft] = useState<string>(String(PROPERTY_LISTINGS[0].areaSqM || 250));
  const [curatedBenchmarks, setCuratedBenchmarks] = useState<MarketBenchmarkRecord[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/app?action=getMarketBenchmarks', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.benchmarks)) {
          setCuratedBenchmarks(d.benchmarks);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Live pre-run validation warnings ONLY (never leaks metrics before clicking RUN ANALYSIS)
  const preRunWarnings = useMemo(() => {
    if (priceUSD <= 0 || rentUSD <= 0) return [];
    return calculateUnderwriting({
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
    }).warnings;
  }, [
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
  ]);

  // Authoritative Run Analysis result state — null until RUN ANALYSIS (-1 CREDIT) succeeds (or hydrated from DB last_results)
  const [hasRunAnalysis, setHasRunAnalysis] = useState(false);
  const [stressTestActive, setStressTestActive] = useState(false);
  const [analysisCreatedAt, setAnalysisCreatedAt] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{
    analysisId?: string;
    analyzedAt: string;
    inputs: {
      propertyTitle: string;
      city: string;
      area?: string;
      type?: string;
      areaSqm?: number;
      priceUSD: number;
      rentUSD: number;
      downPaymentPct: number;
      interestRatePct: number;
      operatingExpensePct: number;
      loanTermYears?: number;
      amortizationYears?: number;
      vacancyRatePct?: number;
      managementPct?: number;
      propertyTaxUSD?: number;
      insuranceUSD?: number;
      maintenanceReserveUSD?: number;
      hoaUSD?: number;
      closingCostsPct?: number;
      rentGrowthPct?: number;
      expenseGrowthPct?: number;
      appreciationPct?: number;
      exitCapRatePct?: number;
      sellingCostsPct?: number;
      noExitValue?: boolean;
    };
    capRate: number | null;
    capRateReason?: string | null;
    grossYieldPct?: number | null;
    netYieldPct?: number | null;
    cashOnCash: number | null;
    cashOnCashReason?: string | null;
    irr5Yr: number | null;
    irrStatus?: 'ok' | 'negative_cashflows' | 'no_exit_value' | 'insufficient_data';
    irrError?: string | null;
    dscr: string | null;
    dscrNumeric?: number | null;
    dscrReason?: string | null;
    ltvPct?: number | null;
    equityMultiple?: number | null;
    roiPct?: number | null;
    appreciationUSD?: number | null;
    monthlyCashflowUSD: number | null;
    monthlyCashflowReason?: string | null;
    annualCashflowUSD?: number | null;
    monthlyMortgageUSD: number | null;
    netOperatingIncomeUSD: number | null;
    noiReason?: string | null;
    annualGrossRentUSD: number | null;
    annualOPEXUSD: number | null;
    annualDebtServiceUSD: number | null;
    downPaymentUSD: number;
    loanAmountUSD?: number;
    closingCostsUSD?: number;
    totalEquityInvestedUSD?: number;
    exitGrossValueUSD?: number | null;
    netExitProceedsUSD?: number | null;
    assumptions?: string[];
    noiBreakdown?: {
      grossRentAnnualUSD: number;
      vacancyLossUSD: number;
      effectiveGrossIncomeUSD: number;
      baseOpexUSD: number;
      managementFeeUSD: number;
      propertyTaxUSD: number;
      insuranceUSD: number;
      maintenanceReserveUSD: number;
      hoaUSD: number;
      totalExpensesUSD: number;
      noiUSD: number;
    } | null;
    yearByYear?: Array<{
      year: number;
      grossRentUSD: number;
      vacancyLossUSD: number;
      effectiveGrossIncomeUSD: number;
      operatingExpensesUSD: number;
      noiUSD: number;
      debtServiceUSD: number;
      netCashflowUSD: number;
      remainingLoanUSD: number;
      dscr: number | null;
      cumulativeIrrPct: number | null;
    }>;
    warnings?: string[];
    sensitivity: Array<{
      deltaPct: number;
      rentUSD: number;
      capRate: number | null;
      cashOnCash: number | null;
      monthlyCashflowUSD: number | null;
    }> | null;
    monteCarlo: {
      cycles: number;
      passCount: number;
      failCount: number;
      passRatePct: number;
      positiveCashflowPct: number;
      probNegativeCashflowPct?: number;
      probValueDeclinePct?: number;
      meanDscr: number | null;
      minDscr: number | null;
      maxDscr: number | null;
      dscrP10: number | null;
      dscrP50: number | null;
      dscrP90: number | null;
      irrP10?: number | null;
      irrP50?: number | null;
      irrP90?: number | null;
      irrMean?: number | null;
      irrCalculablePct?: number;
      rateShockCoC: number | null;
      vacancySurgeNetYield: number | null;
      combinedStress?: {
        label: string;
        shockedRatePct: number;
        rentDropPct: number;
        vacancyPct: number;
        noiUSD: number | null;
        annualCashflowUSD: number | null;
        cocPct: number | null;
        dscr: string | null;
        dscrReason?: string | null;
        irr5Yr: number | null;
        irrError: string | null;
      };
      distribution: Array<{ label: string; count: number; pct: number }>;
      irrDistribution?: Array<{ label: string; count: number; pct: number }>;
      assumptions?: {
        cycles: number;
        rateShockMeanBps: number;
        rateShockStdBps: number;
        rentShockMeanPct: number;
        rentShockStdPct: number;
        vacancyMeanPct: number;
        vacancyStdPct: number;
        appreciationStdPct: number;
        methodology: string;
      };
    } | null;
    marketData?: {
      available: boolean;
      source: string;
      timestamp: string | null;
      cached?: boolean;
      notice?: string;
      data?: Record<string, unknown> | null;
    };
    benchmark?: {
      avgCapRate: number;
      avgRentYield: number;
      source: string;
      date: string;
      lastUpdated?: string;
      confidence?: string;
      country: string;
      city: string;
      currency: string;
    } | null;
    comparison?: string | null;
    cityBenchmarkComparison?: CityBenchmarkComparisonResult | null;
    benchmarkComparison?: BenchmarkComparisonResult | null;
    freshness?: BenchmarkFreshnessResult | null;
    sensitivityBuffer?: SensitivityBufferResult | null;
    aiAnalysis?: {
      summary: string;
      strengths: string[];
      risks: string[];
      recommendation: 'BUY' | 'HOLD' | 'AVOID' | 'NEEDS_REVIEW' | string;
      confidence: 'HIGH' | 'MEDIUM' | 'LOW' | string;
      assumptions?: string[];
      warnings?: string[];
    } | null;
    aiError?: string | null;
    aiMeta?: {
      status: string;
      error?: string | null;
      reason?: string | null;
      model?: string;
      temperature?: number;
      maxTokens?: number;
      cached?: boolean;
      marketDataAvailable?: boolean;
    } | null;
    disclaimer?: {
      en?: string;
      ar?: string;
      valuation?: string;
      benchmarkSource?: string | null;
    };
  } | null>(null);
  const [monteCarloResult, setMonteCarloResult] = useState<{
    cycles: number;
    passCount: number;
    failCount: number;
    passRatePct: number;
    positiveCashflowPct: number;
    probNegativeCashflowPct?: number;
    probValueDeclinePct?: number;
    meanDscr: number | null;
    minDscr: number | null;
    maxDscr: number | null;
    dscrP10: number | null;
    dscrP50: number | null;
    dscrP90: number | null;
    irrP10?: number | null;
    irrP50?: number | null;
    irrP90?: number | null;
    irrMean?: number | null;
    irrCalculablePct?: number;
    rateShockCoC: number | null;
    vacancySurgeNetYield: number | null;
    combinedStress?: {
      label: string;
      shockedRatePct: number;
      rentDropPct: number;
      vacancyPct: number;
      noiUSD: number | null;
      annualCashflowUSD: number | null;
      cocPct: number | null;
      dscr: string | null;
      dscrReason?: string | null;
      irr5Yr: number | null;
      irrError: string | null;
    };
    distribution: Array<{ label: string; count: number; pct: number }>;
    irrDistribution?: Array<{ label: string; count: number; pct: number }>;
    assumptions?: {
      cycles: number;
      rateShockMeanBps: number;
      rateShockStdBps: number;
      rentShockMeanPct: number;
      rentShockStdPct: number;
      vacancyMeanPct: number;
      vacancyStdPct: number;
      appreciationStdPct: number;
      methodology: string;
    };
  } | null>(null);
  const [isRunningMonteCarlo, setIsRunningMonteCarlo] = useState(false);

  // White-label branding editor & Sovereign Suite states
  const [brandingFirmDraft, setBrandingFirmDraft] = useState<string>(user.branding?.firmName || '');
  const [brandingColorDraft, setBrandingColorDraft] = useState<string>(user.branding?.accentColor || '#D4AF37');
  const [brandingLogoDraft, setBrandingLogoDraft] = useState<string>(user.branding?.logoUrl || '');
  const [isSavingBranding, setIsSavingBranding] = useState(false);

  useEffect(() => {
    setBrandingFirmDraft(user.branding?.firmName || '');
    setBrandingColorDraft(user.branding?.accentColor || '#D4AF37');
    setBrandingLogoDraft(user.branding?.logoUrl || '');
  }, [user.branding?.firmName, user.branding?.accentColor, user.branding?.logoUrl]);

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWhiteLabelReports) {
      showToast('White-Label branding is available in SOVEREIGN & ENTERPRISE.');
      onOpenRenewal();
      return;
    }
    setIsSavingBranding(true);
    try {
      const res = await fetch('/api/app?action=update-branding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          firmName: brandingFirmDraft.trim(),
          accentColor: brandingColorDraft.trim() || '#D4AF37',
          logoUrl: brandingLogoDraft.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        showToast(data?.error || 'Unable to save white-label branding.');
        return;
      }
      onUpdateUser({
        ...user,
        branding: data.branding || {
          firmName: brandingFirmDraft.trim(),
          accentColor: brandingColorDraft.trim() || '#D4AF37',
          logoUrl: brandingLogoDraft.trim(),
        },
      });
      showToast('White-Label branding saved for Institutional PDFs.');
    } catch {
      showToast('Network error saving branding.');
    } finally {
      setIsSavingBranding(false);
    }
  };

  const [copiedApiKey, setCopiedApiKey] = useState(false);
  const [isRegeneratingApiKey, setIsRegeneratingApiKey] = useState(false);
  const [showApiDocs, setShowApiDocs] = useState(false);

  const monteCarloCyclesLabel = PLANS[license.planKey].monteCarloMaxCycles || 1000;
  const maskedApiKeyDisplay = user.apiKey
    ? user.apiKey
    : user.apiKeyLast4
    ? `****${user.apiKeyLast4}`
    : null;

  const handleCopyApiKey = async () => {
    try {
      const res = await fetch('/api/app?action=copy-api-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: user.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        showToast(data?.error || 'Unable to copy API key.');
        return;
      }
      await navigator.clipboard?.writeText(String(data.token));
      setCopiedApiKey(true);
      showToast(`Full API token copied (${data.masked || '****'}). Store it securely.`);
      setTimeout(() => setCopiedApiKey(false), 2000);
    } catch {
      showToast('Unable to copy API key.');
    }
  };

  const handleRegenerateApiKey = async () => {
    setIsRegeneratingApiKey(true);
    try {
      const res = await fetch('/api/app?action=regenerate-api-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: user.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showToast(data?.error || 'Unable to regenerate API key.');
        return;
      }
      onUpdateUser({
        ...user,
        apiKey: data.api_key,
        apiKeyLast4: data.api_key_last4,
      });
      if (data.token) {
        await navigator.clipboard?.writeText(String(data.token)).catch(() => {});
      }
      showToast(data.message || `API key regenerated (${data.api_key}). Previous key revoked.`);
    } catch {
      showToast('Network error regenerating API key.');
    } finally {
      setIsRegeneratingApiKey(false);
    }
  };
  const [analystThread, setAnalystThread] = useState<AnalystThread | null>(null);
  const [analystUnread, setAnalystUnread] = useState<number>(user.analystUnread || 0);
  const [analystChatOpen, setAnalystChatOpen] = useState<boolean>(false);
  const [analystMsgInput, setAnalystMsgInput] = useState<string>('');
  const [analystAttachedId, setAnalystAttachedId] = useState<string>('');
  const [analystReplyBy, setAnalystReplyBy] = useState<string>('');
  const [isSendingAnalystMsg, setIsSendingAnalystMsg] = useState<boolean>(false);

  const [wgPropertyTitle, setWgPropertyTitle] = useState<string>('');
  const [wgDealLink, setWgDealLink] = useState<string>('');
  const [wgTargetCity, setWgTargetCity] = useState<string>('Muscat (Oman OM)');
  const [wgCityOpen, setWgCityOpen] = useState<boolean>(false);
  const [wgValuation, setWgValuation] = useState<string>('');
  const [wgExpectedRent, setWgExpectedRent] = useState<string>('');
  const [wgGoalNotes, setWgGoalNotes] = useState<string>('');
  const [isSubmittingWg, setIsSubmittingWg] = useState<boolean>(false);
  const [wgStatusMsg, setWgStatusMsg] = useState<string | null>(null);
  const [wgRequests, setWgRequests] = useState<WhiteGloveRequest[]>(user.whiteGloveRequests || []);
  const [wgDeliverables, setWgDeliverables] = useState<WhiteGloveDeliverable[]>(
    user.whiteGloveDeliverables || []
  );

  const clearPendingRun = () => {
    setHasRunAnalysis(false);
    setRunResult(null);
    setMonteCarloResult(null);
    setStressTestActive(false);
    setAnalysisCreatedAt(null);
  };

  const formatLastResultTimestamp = (iso?: string | null) => {
    if (!iso) return 'Recent';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'Recent';
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Recent';
    }
  };

  const lastHydratedSigRef = useRef<{
    analysis?: string;
    deal_finder?: string;
    forecast?: string;
    due_diligence?: string;
    portfolio_optimizer?: string;
    advisor?: string;
  }>({});

  const applyPersistedLastResults = (lr?: LastResultsData | null) => {
    if (!lr || typeof lr !== 'object') return;

    if (lr.analysis?.results) {
      const sig = `${lr.analysis.created_at}|${lr.analysis.inputs?.city}|${lr.analysis.inputs?.priceUSD}|${lr.analysis.inputs?.rentUSD}`;
      if (lastHydratedSigRef.current.analysis !== sig) {
        lastHydratedSigRef.current.analysis = sig;
        const inp = lr.analysis.inputs || ({} as any);
        if (inp.propertyTitle) setPropertyName(String(inp.propertyTitle));
        if (typeof inp.area === 'string') setPropertyArea(inp.area);
        if (typeof inp.type === 'string' && inp.type.trim()) setPropertyType(inp.type.trim());
        if (typeof inp.areaSqm === 'number' && inp.areaSqm > 0) {
          setAreaSqm(inp.areaSqm);
          setAreaSqmDraft(String(inp.areaSqm));
        }
        if (inp.city) {
          const entry = resolveCityFromInput(String(inp.city));
          if (entry) {
            setCity(entry.city);
            setCityComboInput(formatCityOptionLabel(entry));
          } else {
            setCity(String(inp.city));
            setCityComboInput(String(inp.city));
          }
        }
        if (typeof inp.priceUSD === 'number' && inp.priceUSD > 0) setPriceUSD(inp.priceUSD);
        if (typeof inp.rentUSD === 'number' && inp.rentUSD > 0) setRentUSD(inp.rentUSD);
        if (typeof inp.downPaymentPct === 'number') {
          setDownPaymentPct(inp.downPaymentPct);
          setDownDraft(String(inp.downPaymentPct));
        }
        if (typeof inp.interestRatePct === 'number') {
          setInterestRatePct(inp.interestRatePct);
          setRateDraft(String(inp.interestRatePct));
        }
        if (typeof inp.operatingExpensePct === 'number') {
          setOperatingExpensePct(inp.operatingExpensePct);
          setOpexDraft(String(inp.operatingExpensePct));
        }
        if (typeof inp.loanTermYears === 'number') {
          setLoanTermYears(inp.loanTermYears);
          setLoanTermDraft(String(inp.loanTermYears));
        }
        if (typeof inp.amortizationYears === 'number') {
          setAmortizationYears(inp.amortizationYears);
          setAmortDraft(String(inp.amortizationYears));
        }
        if (typeof inp.vacancyRatePct === 'number') {
          setVacancyRatePct(inp.vacancyRatePct);
          setVacancyDraft(String(inp.vacancyRatePct));
        }
        if (typeof inp.managementPct === 'number') {
          setManagementPct(inp.managementPct);
          setMgmtDraft(String(inp.managementPct));
        }
        if (typeof inp.propertyTaxUSD === 'number') {
          setPropertyTaxUSD(inp.propertyTaxUSD);
          setPropTaxDraft(String(inp.propertyTaxUSD));
        }
        if (typeof inp.insuranceUSD === 'number') {
          setInsuranceUSD(inp.insuranceUSD);
          setInsuranceDraft(String(inp.insuranceUSD));
        }
        if (typeof inp.maintenanceReserveUSD === 'number') {
          setMaintenanceReserveUSD(inp.maintenanceReserveUSD);
          setMaintDraft(String(inp.maintenanceReserveUSD));
        }
        if (typeof inp.hoaUSD === 'number') {
          setHoaUSD(inp.hoaUSD);
          setHoaDraft(String(inp.hoaUSD));
        }
        if (typeof inp.closingCostsPct === 'number') {
          setClosingCostsPct(inp.closingCostsPct);
          setClosingDraft(String(inp.closingCostsPct));
        }
        if (typeof inp.rentGrowthPct === 'number') {
          setRentGrowthPct(inp.rentGrowthPct);
          setRentGrowthDraft(String(inp.rentGrowthPct));
        }
        if (typeof inp.expenseGrowthPct === 'number') {
          setExpenseGrowthPct(inp.expenseGrowthPct);
          setExpGrowthDraft(String(inp.expenseGrowthPct));
        }
        if (typeof inp.appreciationPct === 'number') {
          setAppreciationPct(inp.appreciationPct);
          setApprecDraft(String(inp.appreciationPct));
        }
        if (typeof inp.exitCapRatePct === 'number') {
          setExitCapRatePct(inp.exitCapRatePct);
          setExitCapDraft(String(inp.exitCapRatePct));
        }
        if (typeof inp.sellingCostsPct === 'number') {
          setSellingCostsPct(inp.sellingCostsPct);
          setSellingDraft(String(inp.sellingCostsPct));
        }
        if (typeof inp.noExitValue === 'boolean') {
          setNoExitValue(inp.noExitValue);
        }
        setRunResult({
          analysisId: lr.analysis.analysisId || undefined,
          analyzedAt: lr.analysis.created_at || new Date().toISOString(),
          inputs: {
            propertyTitle: String(inp.propertyTitle || 'Institutional Asset'),
            city: String(inp.city || 'Muscat'),
            ...(inp.area ? { area: String(inp.area) } : {}),
            ...(inp.type ? { type: String(inp.type) } : {}),
            ...(typeof inp.areaSqm === 'number' && inp.areaSqm > 0 ? { areaSqm: inp.areaSqm } : {}),
            priceUSD: Number(inp.priceUSD || 0),
            rentUSD: Number(inp.rentUSD || 0),
            downPaymentPct: Number(inp.downPaymentPct ?? 30),
            interestRatePct: Number(inp.interestRatePct ?? 5.5),
            operatingExpensePct: Number(inp.operatingExpensePct ?? 15),
            loanTermYears: Number(inp.loanTermYears ?? 25),
            amortizationYears: Number(inp.amortizationYears ?? 25),
            vacancyRatePct: Number(inp.vacancyRatePct ?? 0),
            managementPct: Number(inp.managementPct ?? 0),
            propertyTaxUSD: Number(inp.propertyTaxUSD ?? 0),
            insuranceUSD: Number(inp.insuranceUSD ?? 0),
            maintenanceReserveUSD: Number(inp.maintenanceReserveUSD ?? 0),
            hoaUSD: Number(inp.hoaUSD ?? 0),
            closingCostsPct: Number(inp.closingCostsPct ?? 0),
            rentGrowthPct: Number(inp.rentGrowthPct ?? 3),
            expenseGrowthPct: Number(inp.expenseGrowthPct ?? 2.5),
            appreciationPct: Number(inp.appreciationPct ?? 3),
            exitCapRatePct: Number(inp.exitCapRatePct ?? 0),
            sellingCostsPct: Number(inp.sellingCostsPct ?? 3),
            noExitValue: Boolean(inp.noExitValue),
          },
          ...lr.analysis.results,
          marketData: lr.analysis.marketData,
          benchmark: lr.analysis.benchmark ?? null,
          comparison: lr.analysis.comparison ?? null,
          cityBenchmarkComparison: lr.analysis.cityBenchmarkComparison ?? null,
          benchmarkComparison: lr.analysis.benchmarkComparison ?? null,
          aiAnalysis: lr.analysis.aiAnalysis ?? null,
          aiError: lr.analysis.aiError ?? null,
          aiMeta: lr.analysis.aiMeta ?? null,
          disclaimer: lr.analysis.disclaimer,
        });
        setMonteCarloResult(lr.analysis.results.monteCarlo || null);
        setStressTestActive(Boolean(lr.analysis.results.monteCarlo));
        setAnalysisCreatedAt(lr.analysis.created_at || null);
        setHasRunAnalysis(true);
      }
    }

    if (lr.deal_finder && Array.isArray(lr.deal_finder.deals) && lr.deal_finder.deals.length > 0) {
      const dfSig = `${lr.deal_finder.created_at}|${lr.deal_finder.city}|${lr.deal_finder.deals.length}`;
      if (lastHydratedSigRef.current.deal_finder !== dfSig) {
        lastHydratedSigRef.current.deal_finder = dfSig;
        const inp = lr.deal_finder.inputs;
        if (inp?.city || lr.deal_finder.city) {
          const cEntry = resolveCityFromInput(inp?.city || lr.deal_finder.city);
          setDfCityComboInput(cEntry ? formatCityOptionLabel(cEntry) : (inp?.city || lr.deal_finder.city));
        }
        if (typeof inp?.budget === 'number' && inp.budget > 0) {
          setDfBudgetUSD(inp.budget);
          setDfBudgetDraft(String(inp.budget));
        }
        if (typeof inp?.minCapRate === 'number' && inp.minCapRate > 0) {
          setDfMinCapPct(inp.minCapRate);
          setDfMinCapDraft(String(inp.minCapRate));
        }
        if (inp?.propertyType === 'All' || inp?.propertyType === 'Apartment' || inp?.propertyType === 'Villa' || inp?.propertyType === 'Commercial') {
          setDfPropType(inp.propertyType);
        }
        if (inp?.risk === 'Low' || inp?.risk === 'Medium' || inp?.risk === 'High') {
          setDfRisk(inp.risk);
        }
        setDfDeals(lr.deal_finder.deals);
        setDfResultsCity(lr.deal_finder.city || inp?.city || '');
        const hydratedCap =
          typeof lr.deal_finder.benchmarkCapRate === 'number'
            ? lr.deal_finder.benchmarkCapRate
            : lr.deal_finder.avgCapRate;
        const hydratedYield =
          typeof lr.deal_finder.benchmarkRentYield === 'number'
            ? lr.deal_finder.benchmarkRentYield
            : lr.deal_finder.avgRentYield;
        setDfBenchmarkMeta(
          typeof hydratedCap === 'number'
            ? {
                capRate: hydratedCap,
                rentYield: hydratedYield,
                currency: lr.deal_finder.currency,
                source: lr.deal_finder.benchmarkSource,
                date: lr.deal_finder.benchmarkDate,
                confidence: (lr.deal_finder as any).benchmarkConfidence || 'Verified',
                freshness:
                  (lr.deal_finder as any).freshness ||
                  computeBenchmarkFreshness(lr.deal_finder.benchmarkDate || BENCHMARK_SOURCE_DATE),
              }
            : null
        );
        setDfDisclaimer(
          lr.deal_finder.disclaimer ||
            `AI Deal Finder - Simulated deals based on market avg for ${lr.deal_finder.city} - For illustration, verify with local agent`
        );
        setDfCreatedAt(lr.deal_finder.created_at || null);
      }
    }

    if (lr.forecast?.forecast) {
      const fcSig = `${lr.forecast.created_at}|${lr.forecast.forecast.city}|${lr.forecast.forecast.period}`;
      if (lastHydratedSigRef.current.forecast !== fcSig) {
        lastHydratedSigRef.current.forecast = fcSig;
        const inp = lr.forecast.inputs;
        if (inp?.city || lr.forecast.forecast.city) {
          const cEntry = resolveCityFromInput(inp?.city || lr.forecast.forecast.city);
          setFcCityComboInput(cEntry ? formatCityOptionLabel(cEntry) : (inp?.city || lr.forecast.forecast.city));
        }
        if (inp?.propertyType === 'Apartment' || inp?.propertyType === 'Villa' || inp?.propertyType === 'Commercial') {
          setFcPropType(inp.propertyType);
        }
        if (inp?.period === '12 months' || inp?.period === '3 years' || inp?.period === '5 years') {
          setFcPeriod(inp.period);
        }
        setFcResult(lr.forecast.forecast);
        setFcCreatedAt(lr.forecast.created_at || (lr.forecast.forecast as any).generatedAt || null);
      }
    }

    if (lr.due_diligence?.result) {
      const ddSig = `${lr.due_diligence.created_at}|${lr.due_diligence.result.city}|${lr.due_diligence.result.riskScore}`;
      if (lastHydratedSigRef.current.due_diligence !== ddSig) {
        lastHydratedSigRef.current.due_diligence = ddSig;
        const inp = lr.due_diligence.inputs;
        if (inp?.city || lr.due_diligence.result.city) {
          const cEntry = resolveCityFromInput(inp?.city || lr.due_diligence.result.city);
          setDdCityComboInput(cEntry ? formatCityOptionLabel(cEntry) : (inp?.city || lr.due_diligence.result.city));
        }
        if (inp?.propertyType === 'Apartment' || inp?.propertyType === 'Villa' || inp?.propertyType === 'Commercial') {
          setDdPropType(inp.propertyType);
        }
        if (typeof inp?.price === 'number' && inp.price > 0) {
          setDdPriceUSD(inp.price);
          setDdPriceDraft(String(inp.price));
        }
        if (typeof inp?.monthlyRent === 'number' && inp.monthlyRent > 0) {
          setDdRentUSD(inp.monthlyRent);
          setDdRentDraft(String(inp.monthlyRent));
        }
        if (inp?.ownershipType === 'Freehold' || inp?.ownershipType === 'Leasehold') {
          setDdOwnershipType(inp.ownershipType);
        }
        if (typeof inp?.buildingAge === 'number' && inp.buildingAge >= 0) {
          setDdBuildingAge(inp.buildingAge);
          setDdAgeDraft(String(inp.buildingAge));
        }
        setDdResult(lr.due_diligence.result);
        setDdCreatedAt(lr.due_diligence.created_at || lr.due_diligence.result.generatedAt || null);
      }
    }

    if (lr.portfolio_optimizer?.result) {
      const optSig = `${lr.portfolio_optimizer.created_at}|${(lr.portfolio_optimizer.result.cities || []).join(',')}|${lr.portfolio_optimizer.result.totalCapital}`;
      if (lastHydratedSigRef.current.portfolio_optimizer !== optSig) {
        lastHydratedSigRef.current.portfolio_optimizer = optSig;
        const inp = lr.portfolio_optimizer.inputs;
        if (typeof inp?.totalCapital === 'number' && inp.totalCapital > 0) {
          setOptCapitalUSD(inp.totalCapital);
          setOptCapitalDraft(String(inp.totalCapital));
        }
        if (Array.isArray(inp?.cities) && inp.cities.length >= 2) {
          setOptSelectedCities(inp.cities.slice(0, 3));
        }
        if (inp?.risk === 'Low' || inp?.risk === 'Medium' || inp?.risk === 'High') {
          setOptRisk(inp.risk);
        }
        setOptResult(lr.portfolio_optimizer.result);
        setOptCreatedAt(lr.portfolio_optimizer.created_at || lr.portfolio_optimizer.result.generatedAt || null);
      }
    }

    if (lr.advisor?.result) {
      const advSig = `${lr.advisor.created_at}|${lr.advisor.result.city}|${lr.advisor.result.budget}`;
      if (lastHydratedSigRef.current.advisor !== advSig) {
        lastHydratedSigRef.current.advisor = advSig;
        const inp = lr.advisor.inputs;
        if (inp?.question) setAdvQuestion(String(inp.question));
        if (inp?.city || lr.advisor.result.city) {
          const cEntry = resolveCityFromInput(inp?.city || lr.advisor.result.city);
          setAdvCityComboInput(cEntry ? formatCityOptionLabel(cEntry) : (inp?.city || lr.advisor.result.city));
        }
        if (typeof inp?.budget === 'number' && inp.budget > 0) {
          setAdvBudgetUSD(inp.budget);
          setAdvBudgetDraft(String(inp.budget));
        }
        setAdvResult(lr.advisor.result);
        setAdvCreatedAt(lr.advisor.created_at || lr.advisor.result.generatedAt || null);
      }
    }
  };

  useEffect(() => {
    if (user?.lastResults) {
      applyPersistedLastResults(user.lastResults);
    }
  }, [user?.email, user?.lastResults]);

  useEffect(() => {
    if (!user?.email) return;
    let cancelled = false;
    fetch(`/api/app?action=get-last-results&t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.success && d?.last_results) {
          applyPersistedLastResults(d.last_results);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.email]);

  const handleClearLastResult = async (
    tool: 'analysis' | 'deal_finder' | 'forecast' | 'due_diligence' | 'portfolio_optimizer' | 'advisor'
  ) => {
    if (!user?.email) return;
    setIsClearingTool(tool);
    try {
      const res = await fetch('/api/app?action=clear-last-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          tool,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        showToast(data?.error || 'Unable to clear saved result.');
        return;
      }
      if (tool === 'analysis') {
        lastHydratedSigRef.current.analysis = 'cleared';
        clearPendingRun();
      } else if (tool === 'deal_finder') {
        lastHydratedSigRef.current.deal_finder = 'cleared';
        setDfDeals([]);
        setDfDisclaimer(null);
        setDfResultsCity('');
        setDfCreatedAt(null);
      } else if (tool === 'forecast') {
        lastHydratedSigRef.current.forecast = 'cleared';
        setFcResult(null);
        setFcCreatedAt(null);
      } else if (tool === 'due_diligence') {
        lastHydratedSigRef.current.due_diligence = 'cleared';
        setDdResult(null);
        setDdCreatedAt(null);
      } else if (tool === 'portfolio_optimizer') {
        lastHydratedSigRef.current.portfolio_optimizer = 'cleared';
        setOptResult(null);
        setOptCreatedAt(null);
      } else if (tool === 'advisor') {
        lastHydratedSigRef.current.advisor = 'cleared';
        setAdvResult(null);
        setAdvCreatedAt(null);
      }
      onUpdateUser({
        ...user,
        lastResults: data.last_results || {},
      });
      showToast('Last result cleared.');
    } catch {
      showToast('Network error clearing result.');
    } finally {
      setIsClearingTool(null);
    }
  };

  const selectedCityEntry = useMemo(
    () => resolveCityFromInput(cityComboInput) || resolveCityFromInput(city),
    [cityComboInput, city]
  );

  const cityDropdownOptions = useMemo(() => {
    const q = cityComboInput.trim();
    const countryFilter = selectedCountry && selectedCountry !== 'All' ? selectedCountry : '';
    const filterByCountry = (list: CityEntry[]) =>
      countryFilter ? list.filter((c) => c.country === countryFilter) : list;
    const matched = resolveCityFromInput(q);
    if (matched && q === formatCityOptionLabel(matched)) {
      const pool = countryFilter ? CITIES.filter((c) => c.country === countryFilter) : searchCities(matched.city, 25);
      return pool.slice(0, 25);
    }
    if (q.length >= 1) {
      const searched = filterByCountry(searchCities(q, 50));
      if (searched.length > 0) return searched.slice(0, 25);
      return searchCities(q, 25);
    }
    if (countryFilter) {
      return CITIES.filter((c) => c.country === countryFilter).slice(0, 25);
    }
    const defaults = ['Muscat', 'Dubai', 'Abu Dhabi', 'Riyadh', 'Jeddah', 'Doha', 'Kuwait City', 'New York', 'London'];
    return defaults.map((n) => findCityEntry(n)).filter((c): c is CityEntry => Boolean(c));
  }, [cityComboInput, selectedCountry]);

  const wgCityOptions = useMemo(() => {
    const q = wgTargetCity.trim();
    if (q.length >= 1 && !resolveCityFromInput(q)) {
      return searchCities(q, 20);
    }
    if (q.length >= 1) {
      const m = resolveCityFromInput(q);
      if (m && q === formatCityOptionLabel(m)) return searchCities(m.city, 15);
      return searchCities(q, 20);
    }
    return ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York', 'Doha', 'Abu Dhabi']
      .map((n) => findCityEntry(n))
      .filter((c): c is CityEntry => Boolean(c));
  }, [wgTargetCity]);

  const selectTargetCity = (entryOrRaw: CityEntry | string, _syncCurrency = true) => {
    const entry = typeof entryOrRaw === 'string' ? resolveCityFromInput(entryOrRaw) : entryOrRaw;
    if (entry) {
      setCity(entry.city);
      setSelectedCountry(entry.country);
      setCityComboInput(formatCityOptionLabel(entry));
    } else if (typeof entryOrRaw === 'string') {
      setCity(entryOrRaw);
      setCityComboInput(entryOrRaw);
    }
  };

  const benchmarkCityChoices = useMemo(
    () =>
      BENCHMARKS.map((b) => {
        const entry = findCityEntry(b.city);
        const fallbackEntry: CityEntry = entry || {
          city_id: b.city.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          city: b.city,
          country: b.country,
          countryCode: b.country.slice(0, 2).toUpperCase(),
          currency: b.currency,
          avgCapRate: b.avgCapRate,
          taxRate: 0,
          visaNote: '',
        };
        return {
          benchmark: b,
          entry: fallbackEntry,
        };
      }),
    []
  );

  const resolveDealFinderBenchmarkCity = (rawInput: string) => {
    const cleaned = String(rawInput || '').trim();
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    const strippedParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const beforeComma = cleaned.split(',')[0].trim().toLowerCase();
    return (
      benchmarkCityChoices.find(
        ({ benchmark, entry }) =>
          benchmark.city.toLowerCase() === lower ||
          benchmark.city.toLowerCase() === strippedParen ||
          benchmark.city.toLowerCase() === beforeComma ||
          formatCityOptionLabel(entry).toLowerCase() === lower
      ) || null
    );
  };

  const dfCityOptions = useMemo(() => {
    const q = dfCityComboInput.trim();
    const matched = resolveDealFinderBenchmarkCity(q);
    if (!q || (matched && q.toLowerCase() === formatCityOptionLabel(matched.entry).toLowerCase())) {
      return benchmarkCityChoices;
    }
    const lower = q.toLowerCase();
    return benchmarkCityChoices.filter(
      ({ benchmark, entry }) =>
        benchmark.city.toLowerCase().includes(lower) ||
        benchmark.country.toLowerCase().includes(lower) ||
        benchmark.currency.toLowerCase().includes(lower) ||
        formatCityOptionLabel(entry).toLowerCase().includes(lower)
    );
  }, [dfCityComboInput, benchmarkCityChoices]);

  const handleFindDeals = async () => {
    if (isAccountLocked) {
      setDfError(lockBannerMessage);
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canDealFinder) {
      setDfError('Upgrade to Starter to unlock AI Deal Finder.');
      showToast('Upgrade to Starter to unlock AI Deal Finder.');
      onOpenRenewal();
      return;
    }
    if (!isCreditsLoaded || analysesRemaining <= 0) {
      setDfError('No Pieces remaining. Renew / Upgrade.');
      showToast('No Pieces remaining. Renew / Upgrade.');
      onOpenRenewal();
      return;
    }
    const matchedBenchmark = resolveDealFinderBenchmarkCity(dfCityComboInput);
    const cityEntry = matchedBenchmark?.entry || resolveCityFromInput(dfCityComboInput);
    const resolvedBench =
      matchedBenchmark?.benchmark ||
      (cityEntry ? BENCHMARKS.find((b) => b.city.toLowerCase() === cityEntry.city.toLowerCase()) : undefined);
    if (!cityEntry || !resolvedBench) {
      setDfError(`Select one of the ${BENCHMARKS.length} Benchmark Cities (Muscat, Dubai, Abu Dhabi, Riyadh, Jeddah, Doha, Kuwait City, New York, London).`);
      showToast('Please select a Benchmark City from the list.');
      return;
    }
    if (!Number.isFinite(dfBudgetUSD) || dfBudgetUSD <= 0 || !Number.isFinite(dfMinCapPct) || dfMinCapPct <= 0) {
      setDfError('Enter valid Budget ($) and Min Cap Rate (%) greater than 0.');
      return;
    }

    setDfError(null);
    setIsFindingDeals(true);
    try {
      const res = await fetch('/api/app?action=find-deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          city: resolvedBench.city,
          city_id: cityEntry.city_id,
          budget: dfBudgetUSD,
          minCapRate: dfMinCapPct,
          propertyType: dfPropType,
          risk: dfRisk,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        applyServerLockFromResponse(data);
        setDfError(data?.error || 'Upgrade to continue using AI Deal Finder.');
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false) {
        setDfError(data?.error || 'Unable to find deals with those inputs.');
        return;
      }

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining > 0
          ? creditsBalance
          : Math.max(0, creditsBalance - 1);
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 1);
      const nextLeft = Number(data.analyses_left ?? nextPlanLeft + nextExtraCredits);
      const nextTotal = Number(data.analyses_total ?? user.analysesTotal ?? license.analysesLimit);
      const createdAtVal = String(data.created_at || data.last_results?.deal_finder?.created_at || new Date().toISOString());
      const dealsArr = Array.isArray(data.deals) ? data.deals : [];
      const resCity = String(data.city || resolvedBench.city);
      lastHydratedSigRef.current.deal_finder = `${createdAtVal}|${resCity}|${dealsArr.length}`;
      onUpdateUser({
        ...user,
        analysesUsed: Number(data.analyses_used ?? (user.analysesUsed || 0) + 1),
        analysesTotal: nextTotal,
        analysesLeft: nextLeft,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: Number(data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        lastResults: data.last_results ?? user.lastResults,
      });

      setDfDeals(dealsArr);
      setDfResultsCity(resCity);
      setDfBenchmarkMeta({
        capRate:
          typeof data.benchmarkCapRate === 'number'
            ? data.benchmarkCapRate
            : typeof data.avgCapRate === 'number'
            ? data.avgCapRate
            : resolvedBench.avgCapRate,
        rentYield:
          typeof data.benchmarkRentYield === 'number'
            ? data.benchmarkRentYield
            : typeof data.avgRentYield === 'number'
            ? data.avgRentYield
            : resolvedBench.avgRentYield,
        currency: data.currency || resolvedBench.currency,
        source: data.benchmarkSource || resolvedBench.sourceName,
        date: data.benchmarkDate || resolvedBench.sourceDate,
        confidence: data.benchmarkConfidence || resolvedBench.confidence || 'Verified',
        freshness:
          data.freshness ||
          computeBenchmarkFreshness(data.benchmarkDate || resolvedBench.lastUpdated || BENCHMARK_SOURCE_DATE),
      });
      setDfCreatedAt(createdAtVal);
      setDfDisclaimer(
        data.disclaimer ||
          `AI Deal Finder - Simulated deals based on market avg for ${resCity} - For illustration, verify with local agent`
      );
      showToast(`Found ${dealsArr.length || 5} simulated deals in ${resCity} (-1 Piece, ${nextLeft} left).`);
    } catch {
      setDfError('Network error connecting to AI Deal Finder.');
    } finally {
      setIsFindingDeals(false);
    }
  };

  const fcCityOptions = useMemo(() => {
    const q = fcCityComboInput.trim();
    const matched = resolveCityFromInput(q);
    if (matched && q === formatCityOptionLabel(matched)) {
      return searchCities(matched.city, 25);
    }
    if (q.length >= 1) {
      return searchCities(q, 25);
    }
    const defaults = ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York', 'Singapore', 'Miami', 'Doha', 'Abu Dhabi', 'Cairo'];
    return defaults.map((n) => findCityEntry(n)).filter((c): c is CityEntry => Boolean(c));
  }, [fcCityComboInput]);

  const handleGetForecast = async () => {
    if (isAccountLocked) {
      setFcError(lockBannerMessage);
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canMarketForecast) {
      const msg = 'AI Market Forecast available in PROFESSIONAL / SOVEREIGN - Upgrade';
      setFcError(msg);
      showToast(msg);
      onOpenRenewal();
      return;
    }
    if (!isCreditsLoaded || analysesRemaining <= 0) {
      setFcError('No analyses left. Renew / Upgrade.');
      showToast('No analyses left. Renew / Upgrade.');
      onOpenRenewal();
      return;
    }
    const cityEntry = resolveCityFromInput(fcCityComboInput);
    if (!cityEntry) {
      setFcError('City not found, please select from list');
      showToast('City not found, please select from list');
      return;
    }

    setFcError(null);
    setIsGettingForecast(true);
    try {
      const res = await fetch('/api/app?action=get-forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          city: cityEntry.city,
          city_id: cityEntry.city_id,
          propertyType: fcPropType,
          period: fcPeriod,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        applyServerLockFromResponse(data);
        setFcError(data?.error || 'AI Market Forecast available in PROFESSIONAL / SOVEREIGN - Upgrade');
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false || !data?.forecast) {
        setFcError(data?.error || 'Unable to compute market forecast.');
        return;
      }

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining > 0
          ? creditsBalance
          : Math.max(0, creditsBalance - 1);
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 1);
      const nextLeft = Number(data.analyses_left ?? nextPlanLeft + nextExtraCredits);
      const nextTotal = Number(data.analyses_total ?? user.analysesTotal ?? license.analysesLimit);
      const fcCreated = String(data.created_at || data.forecast?.generatedAt || new Date().toISOString());
      lastHydratedSigRef.current.forecast = `${fcCreated}|${data.forecast.city}|${data.forecast.period}`;
      onUpdateUser({
        ...user,
        analysesUsed: Number(data.analyses_used ?? (user.analysesUsed || 0) + 1),
        analysesTotal: nextTotal,
        analysesLeft: nextLeft,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: Number(data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        lastResults: data.last_results ?? user.lastResults,
      });

      setFcResult(data.forecast as MarketForecastResult);
      setFcCreatedAt(fcCreated);
      showToast(`Market forecast ready for ${data.forecast.city} (-1 credit, ${nextLeft} left).`);
    } catch {
      setFcError('Network error connecting to AI Market Forecast.');
    } finally {
      setIsGettingForecast(false);
    }
  };

  const handleSaveForecast = async () => {
    if (!fcResult) return;
    if (isAccountLocked || !canSaveProperty) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    const savedList = user.savedAnalyses || [];
    if (savedList.length >= maxSaved) {
      showToast(`Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}. Upgrade to save more.`);
      onOpenRenewal();
      return;
    }

    const basePrice =
      fcResult.propertyType === 'Commercial'
        ? 950000
        : fcResult.propertyType === 'Villa'
        ? 680000
        : 420000;
    const estMonthlyRent = Math.round((basePrice * (fcResult.currentAvgCapRate / 100)) / 12);
    const estIrr = computeSavedBenchmarkIrr(fcResult.city, basePrice, estMonthlyRent * 12, 5);
    const estCashflow = Math.round(estMonthlyRent * 0.42);
    const newAnalysis: SavedAnalysis = {
      id: `fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      property: `${fcResult.city} ${fcResult.propertyType} Forecast (${fcResult.period})`,
      city: fcResult.city,
      price: basePrice,
      rent: estMonthlyRent,
      capRate: fcResult.forecastCap12M,
      cashOnCash: Number((fcResult.forecastCap12M + fcResult.rentGrowth12M * 0.6).toFixed(2)),
      irr: estIrr,
      dscr: fcResult.recommendation === 'Buy' ? '1.65' : fcResult.recommendation === 'Hold' ? '1.42' : '1.25',
      monthlyCashflow: estCashflow,
      riskScore: fcResult.confidence === 'High' ? 'AAA' : fcResult.confidence === 'Medium' ? 'AA' : 'A',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: `AI Market Forecast (${fcResult.period}) | Rec: ${fcResult.recommendation} | Confidence: ${fcResult.confidence} | 12M Rent +${fcResult.rentGrowth12M}% | 12M Price +${fcResult.priceGrowth12M}%`,
    };

    setIsSavingForecast(true);
    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || `Save limit reached (${savedList.length}/${maxSaved}).`);
        onOpenRenewal();
        return;
      }
      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: {
          totalValue: newSavedList.reduce((acc, curr) => acc + curr.price, 0),
          monthlyCashflow: newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0),
        },
      });
      showToast(`Saved forecast "${savedItem.property}" (${newSavedList.length}/${maxSaved}).`);
    } catch {
      showToast('Unable to save forecast right now. Please try again.');
    } finally {
      setIsSavingForecast(false);
    }
  };

  const handleExportForecastPdf = async () => {
    if (!fcResult || exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const title = `${fcResult.city} ${fcResult.propertyType} - AI Market Forecast (${fcResult.period})`;
    const metricsLines = [
      `Target Market: ${fcResult.city}, ${fcResult.country}`,
      `Property Type: ${fcResult.propertyType} | Forecast Horizon: ${fcResult.period}`,
      `Current Avg Cap Rate: ${fcResult.currentAvgCapRate}%`,
      `Forecast Cap Rate (12M / 3Y / 5Y): ${fcResult.forecastCap12M}% / ${fcResult.forecastCap3Y}% / ${fcResult.forecastCap5Y}%`,
      `Forecast Rent Growth (12M): +${fcResult.rentGrowth12M}% | Horizon Total: +${fcResult.rentGrowthSelected}%`,
      `Forecast Property Price Growth (12M): +${fcResult.priceGrowth12M}% | Horizon Total: +${fcResult.priceGrowthSelected}%`,
      `Confidence: ${fcResult.confidence} | Recommendation: ${fcResult.recommendation}`,
      `Disclaimer: ${fcResult.disclaimer}`,
    ];
    setExportingPdfKey('forecast');
    try {
      const { downloadMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: title,
        }),
      });
      if (res.status === 403) {
        const err = await res.json().catch(() => ({}));
        if (err?.locked) applyServerLockFromResponse(err);
        showToast(err?.error || 'Plan upgrade or active subscription required');
        onOpenRenewal();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = downloadMemorandumPdf({
        title,
        city: fcResult.city,
        userEmail: user.email,
        planDisplay: license.displayName,
        metricsLines,
        notes: fcResult.disclaimer,
        watermarkText: data?.watermark,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Exported PDF: ${filename}`);
    } catch {
      try {
        const { downloadMemorandumPdf } = await import('../utils/pdfExport');
        const filename = downloadMemorandumPdf({
          title,
          city: fcResult.city,
          userEmail: user.email,
          planDisplay: license.displayName,
          metricsLines,
          notes: fcResult.disclaimer,
          isWatermarked: license.planKey === 'free',
          branding: canWhiteLabelReports ? user.branding || null : null,
        });
        showToast(`Exported PDF: ${filename}`);
      } catch {
        showToast('Unable to export PDF right now.');
      }
    } finally {
      setExportingPdfKey(null);
    }
  };

  // --- AI Due Diligence options & handlers (PRO / SOVEREIGN) ---
  const ddCityOptions = useMemo(() => {
    const q = ddCityComboInput.trim();
    const matched = resolveCityFromInput(q);
    if (matched && q === formatCityOptionLabel(matched)) {
      return searchCities(matched.city, 25);
    }
    if (q.length >= 1) {
      return searchCities(q, 25);
    }
    const defaults = ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York', 'Singapore', 'Miami', 'Doha', 'Abu Dhabi', 'Cairo'];
    return defaults.map((n) => findCityEntry(n)).filter((c): c is CityEntry => Boolean(c));
  }, [ddCityComboInput]);

  const handleRunDueDiligence = async () => {
    if (isAccountLocked) {
      setDdError(lockBannerMessage);
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canDueDiligence) {
      const msg = 'AI Due Diligence available in PROFESSIONAL / SOVEREIGN - Upgrade';
      setDdError(msg);
      showToast(msg);
      onOpenRenewal();
      return;
    }
    if (!isCreditsLoaded || analysesRemaining <= 0) {
      setDdError('No analyses left. Renew / Upgrade.');
      showToast('No analyses left. Renew / Upgrade.');
      onOpenRenewal();
      return;
    }
    const cityEntry = resolveCityFromInput(ddCityComboInput);
    if (!cityEntry) {
      setDdError('City not found, please select from list');
      showToast('City not found, please select from list');
      return;
    }
    if (!Number.isFinite(ddPriceUSD) || ddPriceUSD <= 0 || !Number.isFinite(ddRentUSD) || ddRentUSD <= 0) {
      setDdError('Enter valid Property Price ($) and Gross Monthly Rent ($/mo) greater than 0.');
      return;
    }

    setDdError(null);
    setIsRunningDd(true);
    try {
      const res = await fetch('/api/app?action=run-due-diligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          city: cityEntry.city,
          city_id: cityEntry.city_id,
          propertyType: ddPropType,
          price: ddPriceUSD,
          monthlyRent: ddRentUSD,
          ownershipType: ddOwnershipType,
          buildingAge: ddBuildingAge,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        applyServerLockFromResponse(data);
        setDdError(data?.error || 'AI Due Diligence available in PROFESSIONAL / SOVEREIGN - Upgrade');
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false || !data?.result) {
        setDdError(data?.error || 'Unable to run Due Diligence.');
        return;
      }

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining >= 2
          ? creditsBalance
          : Math.max(0, creditsBalance - Math.max(0, 2 - planAnalysesRemaining));
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 2);
      const nextLeft = Number(data.analyses_left ?? nextPlanLeft + nextExtraCredits);
      const nextTotal = Number(data.analyses_total ?? user.analysesTotal ?? license.analysesLimit);
      const ddCreated = String(data.created_at || data.result?.generatedAt || new Date().toISOString());
      lastHydratedSigRef.current.due_diligence = `${ddCreated}|${data.result.city}|${data.result.riskScore}`;
      onUpdateUser({
        ...user,
        analysesUsed: Number(data.analyses_used ?? (user.analysesUsed || 0) + 2),
        analysesTotal: nextTotal,
        analysesLeft: nextLeft,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: Number(data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        lastResults: data.last_results ?? user.lastResults,
      });

      setDdResult(data.result as DueDiligenceResult);
      setDdCreatedAt(ddCreated);
      showToast(`Due Diligence ready for ${data.result.city}: Score ${data.result.riskScore}/100 (-2 credits, ${nextLeft} left).`);
    } catch {
      setDdError('Network error connecting to AI Due Diligence.');
    } finally {
      setIsRunningDd(false);
    }
  };

  const handleSaveDueDiligence = async () => {
    if (!ddResult) return;
    if (isAccountLocked || !canSaveProperty) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    const savedList = user.savedAnalyses || [];
    if (savedList.length >= maxSaved) {
      showToast(`Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}. Upgrade to save more.`);
      onOpenRenewal();
      return;
    }
    const estIrr = computeSavedBenchmarkIrr(ddResult.city, ddResult.price, ddResult.monthlyRent * 12, 5);
    const estCashflow = Math.round((ddResult.price * (ddResult.propertyCapRate / 100)) / 12);
    const newAnalysis: SavedAnalysis = {
      id: `dd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      property: `${ddResult.city} ${ddResult.propertyType} - Due Diligence`,
      city: ddResult.city,
      price: ddResult.price,
      rent: ddResult.monthlyRent,
      capRate: ddResult.propertyCapRate,
      cashOnCash: ddResult.propertyCapRate,
      irr: estIrr,
      dscr: ddResult.riskScore >= 75 ? '1.70' : ddResult.riskScore >= 50 ? '1.35' : '1.05',
      monthlyCashflow: estCashflow,
      riskScore: ddResult.riskScore >= 75 ? 'AAA' : ddResult.riskScore >= 50 ? 'AA' : 'BBB',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: `AI Due Diligence: Score ${ddResult.riskScore}/100 (${ddResult.verdict}) | ${ddResult.ownershipType}, Age ${ddResult.buildingAge} yrs`,
    };
    setIsSavingDd(true);
    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || `Save limit reached (${savedList.length}/${maxSaved}).`);
        onOpenRenewal();
        return;
      }
      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: {
          totalValue: newSavedList.reduce((acc, curr) => acc + curr.price, 0),
          monthlyCashflow: newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0),
        },
      });
      showToast(`Saved Due Diligence "${savedItem.property}" (${newSavedList.length}/${maxSaved}).`);
    } catch {
      showToast('Unable to save Due Diligence right now.');
    } finally {
      setIsSavingDd(false);
    }
  };

  const handleExportDueDiligencePdf = async () => {
    if (!ddResult || exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const title = `${ddResult.city} ${ddResult.propertyType} - AI Due Diligence`;
    const metricsLines = [
      `Target City: ${ddResult.city}, ${ddResult.country} | ${ddResult.propertyType}`,
      `Ownership: ${ddResult.ownershipType} | Building Age: ${ddResult.buildingAge} years`,
      `Property Price: ${formatPrice(ddResult.price, 'USD')} | Monthly Rent: ${formatPrice(ddResult.monthlyRent, 'USD')}/mo`,
      `Property Cap Rate: ${ddResult.propertyCapRate}% vs City Avg: ${ddResult.cityAvgCapRate}%`,
      `Risk Score: ${ddResult.riskScore}/100 | Overall Verdict: ${ddResult.verdict}`,
      ...ddResult.checklist.map(
        (row) => `[${row.status.toUpperCase()}] ${row.category} - ${row.item}: ${row.note}`
      ),
    ];
    setExportingPdfKey('dd');
    try {
      const { downloadMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || 'Plan upgrade or active subscription required');
        onOpenRenewal();
        return;
      }
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = downloadMemorandumPdf({
        title,
        city: ddResult.city,
        userEmail: user.email,
        planDisplay: license.displayName,
        metricsLines,
        notes: ddResult.disclaimer,
        watermarkText: data?.watermark,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Exported PDF: ${filename}`);
    } catch {
      try {
        const { downloadMemorandumPdf } = await import('../utils/pdfExport');
        const filename = downloadMemorandumPdf({
          title,
          city: ddResult.city,
          userEmail: user.email,
          planDisplay: license.displayName,
          metricsLines,
          notes: ddResult.disclaimer,
          isWatermarked: license.planKey === 'free',
          branding: canWhiteLabelReports ? user.branding || null : null,
        });
        showToast(`Exported PDF: ${filename}`);
      } catch {
        showToast('Unable to export PDF right now.');
      }
    } finally {
      setExportingPdfKey(null);
    }
  };

  // --- Global Portfolio Optimizer options & handlers (SOVEREIGN ONLY) ---
  const optCityOptions = useMemo(() => {
    const q = optCityComboInput.trim();
    if (q.length >= 1) {
      return searchCities(q, 25);
    }
    const defaults = ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York', 'Singapore', 'Miami', 'Doha', 'Abu Dhabi', 'Cairo'];
    return defaults.map((n) => findCityEntry(n)).filter((c): c is CityEntry => Boolean(c));
  }, [optCityComboInput]);

  const handleAddOptimizerCity = (entry: CityEntry) => {
    if (optSelectedCities.some((c) => c.toLowerCase() === entry.city.toLowerCase())) {
      setOptCityComboInput('');
      setOptCityOpen(false);
      return;
    }
    if (optSelectedCities.length >= 3) {
      showToast('Maximum 3 target cities allowed. Remove a city first.');
      setOptCityOpen(false);
      return;
    }
    setOptSelectedCities([...optSelectedCities, entry.city]);
    setOptCityComboInput('');
    setOptCityOpen(false);
  };

  const handleRemoveOptimizerCity = (cityName: string) => {
    setOptSelectedCities((prev) => prev.filter((c) => c.toLowerCase() !== cityName.toLowerCase()));
  };

  const handleOptimizePortfolio = async () => {
    if (isAccountLocked) {
      setOptError(lockBannerMessage);
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPortfolioOptimizer) {
      const msg = 'Global Portfolio Optimizer available in PROFESSIONAL / SOVEREIGN - Upgrade';
      setOptError(msg);
      showToast(msg);
      onOpenRenewal();
      return;
    }
    if (!isCreditsLoaded || analysesRemaining <= 0) {
      setOptError('No analyses left. Renew / Upgrade.');
      showToast('No analyses left. Renew / Upgrade.');
      onOpenRenewal();
      return;
    }
    if (optSelectedCities.length < 2 || optSelectedCities.length > 3) {
      setOptError(`Select 2 to 3 target cities from the ${CITIES.length} city list.`);
      return;
    }
    if (!Number.isFinite(optCapitalUSD) || optCapitalUSD <= 0) {
      setOptError('Enter valid Total Capital ($) greater than 0.');
      return;
    }

    setOptError(null);
    setIsRunningOpt(true);
    try {
      const res = await fetch('/api/app?action=optimize-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          totalCapital: optCapitalUSD,
          cities: optSelectedCities,
          risk: optRisk,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        applyServerLockFromResponse(data);
        setOptError(data?.error || 'Global Portfolio Optimizer available in PROFESSIONAL / SOVEREIGN - Upgrade');
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false || !data?.result) {
        setOptError(data?.error || 'Unable to optimize portfolio.');
        return;
      }

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining >= 2
          ? creditsBalance
          : Math.max(0, creditsBalance - Math.max(0, 2 - planAnalysesRemaining));
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 2);
      const nextLeft = Number(data.analyses_left ?? nextPlanLeft + nextExtraCredits);
      const nextTotal = Number(data.analyses_total ?? user.analysesTotal ?? license.analysesLimit);
      const optCreated = String(data.created_at || data.result?.generatedAt || new Date().toISOString());
      lastHydratedSigRef.current.portfolio_optimizer = `${optCreated}|${(data.result.cities || []).join(',')}|${data.result.totalCapital}`;
      onUpdateUser({
        ...user,
        analysesUsed: Number(data.analyses_used ?? (user.analysesUsed || 0) + 2),
        analysesTotal: nextTotal,
        analysesLeft: nextLeft,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: Number(data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        lastResults: data.last_results ?? user.lastResults,
      });

      setOptResult(data.result as PortfolioOptimizerResult);
      setOptCreatedAt(optCreated);
      showToast(`Portfolio optimized (${data.result.blendedCapRate}% blended cap) (-2 credits, ${nextLeft} left).`);
    } catch {
      setOptError('Network error connecting to Global Portfolio Optimizer.');
    } finally {
      setIsRunningOpt(false);
    }
  };

  const handleSaveOptimizer = async () => {
    if (!optResult) return;
    if (isAccountLocked || !canSaveProperty) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    const savedList = user.savedAnalyses || [];
    if (savedList.length >= maxSaved) {
      showToast(`Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}.`);
      onOpenRenewal();
      return;
    }
    const monthlyCashflow = Math.round(optResult.totalEstAnnualIncomeUSD / 12);
    const newAnalysis: SavedAnalysis = {
      id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      property: `Global Portfolio (${optResult.cities.join(' + ')})`,
      city: optResult.cities[0] || 'Multi-City',
      price: optResult.totalCapital,
      rent: monthlyCashflow,
      capRate: optResult.blendedCapRate,
      cashOnCash: optResult.blendedCapRate,
      irr: computeSavedBenchmarkIrr(
        optResult.cities[0] || 'Muscat',
        optResult.totalCapital,
        optResult.totalEstAnnualIncomeUSD,
        5
      ),
      dscr: '1.85',
      monthlyCashflow,
      riskScore: optResult.diversificationScore >= 80 ? 'AAA' : 'AA',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: optResult.allocations.map((a) => `${a.city}: ${a.allocationPct}% (${formatPrice(a.amountUSD, 'USD')})`).join(' | '),
    };
    setIsSavingOpt(true);
    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || `Save limit reached (${savedList.length}/${maxSaved}).`);
        return;
      }
      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: {
          totalValue: newSavedList.reduce((acc, curr) => acc + curr.price, 0),
          monthlyCashflow: newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0),
        },
      });
      showToast(`Saved optimized portfolio (${newSavedList.length}/${maxSaved}).`);
    } catch {
      showToast('Unable to save portfolio right now.');
    } finally {
      setIsSavingOpt(false);
    }
  };

  const handleExportOptimizerPdf = async () => {
    if (!optResult || exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const title = `Global Portfolio Optimizer - ${optResult.cities.join(' / ')}`;
    const metricsLines = [
      `Total Capital: ${formatPrice(optResult.totalCapital, 'USD')} | Risk Profile: ${optResult.risk}`,
      `Total Est. Annual Income: ${formatPrice(optResult.totalEstAnnualIncomeUSD, 'USD')}/yr`,
      `Blended Cap Rate: ${optResult.blendedCapRate}% | Diversification Score: ${optResult.diversificationScore}/100`,
      ...optResult.allocations.map(
        (a) =>
          `${a.city} (${a.country}): ${a.allocationPct}% | ${formatPrice(a.amountUSD, 'USD')} | Cap ${a.estCapRate}% | Est Rent ${formatPrice(a.estAnnualRentUSD, 'USD')}/yr`
      ),
    ];
    setExportingPdfKey('optimizer');
    try {
      const { downloadMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = downloadMemorandumPdf({
        title,
        city: optResult.cities.join(', '),
        userEmail: user.email,
        planDisplay: license.displayName,
        metricsLines,
        notes: optResult.disclaimer,
        watermarkText: data?.watermark,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Exported PDF: ${filename}`);
    } catch {
      try {
        const { downloadMemorandumPdf } = await import('../utils/pdfExport');
        const filename = downloadMemorandumPdf({
          title,
          city: optResult.cities.join(', '),
          userEmail: user.email,
          planDisplay: license.displayName,
          metricsLines,
          notes: optResult.disclaimer,
          isWatermarked: license.planKey === 'free',
          branding: canWhiteLabelReports ? user.branding || null : null,
        });
        showToast(`Exported PDF: ${filename}`);
      } catch {
        showToast('Unable to export PDF right now.');
      }
    } finally {
      setExportingPdfKey(null);
    }
  };

  // --- Institutional AI Advisor options & handlers (SOVEREIGN ONLY) ---
  const advCityOptions = useMemo(() => {
    const q = advCityComboInput.trim();
    const matched = resolveCityFromInput(q);
    if (matched && q === formatCityOptionLabel(matched)) {
      return searchCities(matched.city, 25);
    }
    if (q.length >= 1) {
      return searchCities(q, 25);
    }
    const defaults = ['Muscat', 'Dubai', 'Riyadh', 'London', 'New York', 'Singapore', 'Miami', 'Doha', 'Abu Dhabi', 'Cairo'];
    return defaults.map((n) => findCityEntry(n)).filter((c): c is CityEntry => Boolean(c));
  }, [advCityComboInput]);

  const handleAskAdvisor = async () => {
    if (isAccountLocked) {
      setAdvError(lockBannerMessage);
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canInstitutionalAdvisor) {
      const msg = 'Institutional AI Advisor available in PROFESSIONAL / SOVEREIGN - Upgrade';
      setAdvError(msg);
      showToast(msg);
      onOpenRenewal();
      return;
    }
    if (!isCreditsLoaded || analysesRemaining <= 0) {
      setAdvError('No analyses left. Renew / Upgrade.');
      showToast('No analyses left. Renew / Upgrade.');
      onOpenRenewal();
      return;
    }
    const cityEntry = resolveCityFromInput(advCityComboInput);
    if (!cityEntry) {
      setAdvError('City not found, please select from list');
      showToast('City not found, please select from list');
      return;
    }
    if (advQuestion.trim().length < 4) {
      setAdvError('Enter your investment question (minimum 4 characters).');
      return;
    }
    if (!Number.isFinite(advBudgetUSD) || advBudgetUSD <= 0) {
      setAdvError('Enter valid Budget ($) greater than 0.');
      return;
    }

    setAdvError(null);
    setIsAskingAdvisor(true);
    try {
      const res = await fetch('/api/app?action=ask-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          question: advQuestion.trim(),
          city: cityEntry.city,
          city_id: cityEntry.city_id,
          budget: advBudgetUSD,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        applyServerLockFromResponse(data);
        setAdvError(data?.error || 'Institutional AI Advisor available in PROFESSIONAL / SOVEREIGN - Upgrade');
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false || !data?.result) {
        setAdvError(data?.error || 'Unable to generate Institutional Advisor memo.');
        return;
      }

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining >= 2
          ? creditsBalance
          : Math.max(0, creditsBalance - Math.max(0, 2 - planAnalysesRemaining));
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 2);
      const nextLeft = Number(data.analyses_left ?? nextPlanLeft + nextExtraCredits);
      const nextTotal = Number(data.analyses_total ?? user.analysesTotal ?? license.analysesLimit);
      const advCreated = String(data.created_at || data.result?.generatedAt || new Date().toISOString());
      lastHydratedSigRef.current.advisor = `${advCreated}|${data.result.city}|${data.result.budget}`;
      onUpdateUser({
        ...user,
        analysesUsed: Number(data.analyses_used ?? (user.analysesUsed || 0) + 2),
        analysesTotal: nextTotal,
        analysesLeft: nextLeft,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: Number(data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        lastResults: data.last_results ?? user.lastResults,
      });

      setAdvResult(data.result as AdvisorResult);
      setAdvCreatedAt(advCreated);
      showToast(`Advisor memo ready for ${data.result.city} (-2 credits, ${nextLeft} left).`);
    } catch {
      setAdvError('Network error connecting to Institutional AI Advisor.');
    } finally {
      setIsAskingAdvisor(false);
    }
  };

  const handleSaveAdvisor = async () => {
    if (!advResult) return;
    if (isAccountLocked || !canSaveProperty) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    const savedList = user.savedAnalyses || [];
    if (savedList.length >= maxSaved) {
      showToast(`Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}.`);
      onOpenRenewal();
      return;
    }
    const newAnalysis: SavedAnalysis = {
      id: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      property: `AI Advisor Memo - ${advResult.city} (${advResult.recommendation})`,
      city: advResult.city,
      price: advResult.budget,
      rent: advResult.estMonthlyIncomeUSD,
      capRate: advResult.cityAvgCapRate,
      cashOnCash: advResult.cityAvgCapRate,
      irr: computeSavedBenchmarkIrr(
        advResult.city,
        advResult.budget,
        advResult.estMonthlyIncomeUSD * 12,
        5
      ),
      dscr: advResult.recommendation === 'Buy' ? '1.72' : '1.40',
      monthlyCashflow: advResult.estMonthlyIncomeUSD,
      riskScore: advResult.recommendation === 'Buy' ? 'AAA' : 'AA',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: `Q: ${advResult.question} | ${advResult.headline}`,
    };
    setIsSavingAdv(true);
    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || `Save limit reached (${savedList.length}/${maxSaved}).`);
        return;
      }
      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: {
          totalValue: newSavedList.reduce((acc, curr) => acc + curr.price, 0),
          monthlyCashflow: newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0),
        },
      });
      showToast(`Saved Advisor memo (${newSavedList.length}/${maxSaved}).`);
    } catch {
      showToast('Unable to save Advisor memo right now.');
    } finally {
      setIsSavingAdv(false);
    }
  };

  const handleExportAdvisorPdf = async () => {
    if (!advResult || exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const title = `Institutional AI Advisor - ${advResult.city} (${advResult.recommendation})`;
    const metricsLines = [
      `Question: ${advResult.question}`,
      `Target Market: ${advResult.city}, ${advResult.country} | Avg Cap Rate: ${advResult.cityAvgCapRate}%`,
      `Budget: ${formatPrice(advResult.budget, 'USD')} | Est. Annual NOI: ${formatPrice(advResult.estAnnualIncomeUSD, 'USD')}/yr`,
      `Recommendation: ${advResult.recommendation} - ${advResult.headline}`,
      ...advResult.reasoning.map((r, i) => `Reasoning ${i + 1}: ${r}`),
      ...advResult.riskFactors.map((r, i) => `Risk ${i + 1}: ${r}`),
      ...advResult.nextSteps.map((s, i) => `Next Step ${i + 1}: ${s}`),
    ];
    setExportingPdfKey('advisor');
    try {
      const { downloadMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || 'Upgrade required');
        onOpenRenewal();
        return;
      }
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = downloadMemorandumPdf({
        title,
        city: advResult.city,
        userEmail: user.email,
        planDisplay: license.displayName,
        metricsLines,
        notes: advResult.disclaimer,
        watermarkText: data?.watermark,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Exported PDF: ${filename}`);
    } catch {
      try {
        const { downloadMemorandumPdf } = await import('../utils/pdfExport');
        const filename = downloadMemorandumPdf({
          title,
          city: advResult.city,
          userEmail: user.email,
          planDisplay: license.displayName,
          metricsLines,
          notes: advResult.disclaimer,
          isWatermarked: license.planKey === 'free',
          branding: canWhiteLabelReports ? user.branding || null : null,
        });
        showToast(`Exported PDF: ${filename}`);
      } catch {
        showToast('Unable to export PDF right now.');
      }
    } finally {
      setExportingPdfKey(null);
    }
  };

  const handleViewDealInAnalyze = (deal: DealFinderDeal) => {
    setPropertyName(deal.name);
    selectTargetCity(deal.city, true);
    setPriceUSD(deal.price);
    setRentUSD(deal.rent);
    setDownPaymentPct(deal.downPaymentPct);
    setDownDraft(String(deal.downPaymentPct));
    setInterestRatePct(deal.interestRatePct);
    setRateDraft(String(deal.interestRatePct));
    setOperatingExpensePct(deal.operatingExpensePct);
    setOpexDraft(String(deal.operatingExpensePct));

    const calc = calculateUnderwriting({
      priceUSD: deal.price,
      rentUSD: deal.rent,
      downPaymentPct: deal.downPaymentPct,
      interestRatePct: deal.interestRatePct,
      operatingExpensePct: deal.operatingExpensePct,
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
    });

    const finderCityBench = compareWithCityBenchmark({
      city: deal.city,
      country: resolveCityFromInput(deal.city)?.country,
      userCapRate: calc.capRate,
      userGrossYield: calc.grossYieldPct,
    });
    setRunResult({
      analyzedAt: new Date().toISOString(),
      inputs: {
        propertyTitle: deal.name,
        city: deal.city,
        priceUSD: deal.price,
        rentUSD: deal.rent,
        downPaymentPct: deal.downPaymentPct,
        interestRatePct: deal.interestRatePct,
        operatingExpensePct: deal.operatingExpensePct,
      },
      ...calc,
      cityBenchmarkComparison: finderCityBench,
      comparison: finderCityBench.available ? finderCityBench.comparisonText : finderCityBench.message,
      sensitivity: null,
      monteCarlo: null,
    });
    setHasRunAnalysis(true);
    setActiveTab('analyze');
    showToast(`Opened "${deal.name}" in Analyze (no extra credit deducted).`);
  };

  const handleSaveDealFromFinder = async (deal: DealFinderDeal) => {
    if (isAccountLocked || !canSaveProperty) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }
    const savedList = user.savedAnalyses || [];
    if (savedList.length >= maxSaved) {
      showToast(`Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}. Upgrade to save more.`);
      onOpenRenewal();
      return;
    }
    const newAnalysis: SavedAnalysis = {
      id: `saved_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      property: deal.name,
      city: deal.city,
      price: deal.price,
      rent: deal.rent,
      capRate: deal.capRate,
      cashOnCash: deal.cashOnCash,
      irr: deal.irr,
      dscr: deal.dscr,
      monthlyCashflow: deal.monthlyCashflow,
      riskScore: deal.risk === 'Low' ? 'AAA' : deal.risk === 'High' ? 'A' : 'AA',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: `AI Deal Finder (${deal.propertyType}) - Score ${deal.score}/100 - Risk: ${deal.risk}`,
    };

    setSavingDealId(deal.id);
    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(data?.error || `Save limit reached (${savedList.length}/${maxSaved}).`);
        onOpenRenewal();
        return;
      }
      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: {
          totalValue: newSavedList.reduce((acc, curr) => acc + curr.price, 0),
          monthlyCashflow: newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0),
        },
      });
      showToast(`Saved "${savedItem.property}" to Portfolio (${newSavedList.length}/${maxSaved}).`);
    } catch {
      showToast('Unable to save deal to portfolio right now. Please try again.');
    } finally {
      setSavingDealId(null);
    }
  };

  const handleExportDealPdf = async (deal: DealFinderDeal) => {
    if (exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const metricsLines = [
      `Source: AI Deal Finder (Simulated Deal - Verify with Local Agent)`,
      `Deal Score: ${deal.score}/100 | Risk: ${deal.risk} | Type: ${deal.propertyType}`,
      `Target City: ${deal.city}, ${deal.country}`,
      `Acquisition Price: ${formatPrice(deal.price, 'USD')}`,
      `Est. Monthly Rent: ${formatPrice(deal.rent, 'USD')}/mo`,
      `Unlevered Cap Rate: ${deal.capRate}%`,
      `Cash-on-Cash Return: ${deal.cashOnCash}%`,
      `5-Year Equity IRR: ${deal.irr !== null && deal.irr !== undefined ? `${deal.irr}%` : 'Not available'}`,
      `Debt Service Coverage Ratio (DSCR): ${deal.dscr ? `${deal.dscr}x` : 'Not available: No debt'}`,
      `Est. Monthly Cashflow: ${formatPrice(deal.monthlyCashflow, 'USD')}`,
    ];
    setExportingPdfKey(`deal:${deal.id}`);
    try {
      const { downloadMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: deal.name,
        }),
      });
      if (res.status === 403) {
        const err = await res.json().catch(() => ({}));
        showToast(err?.error || 'Plan upgrade or active subscription required');
        onOpenRenewal();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = downloadMemorandumPdf({
        title: deal.name,
        city: deal.city,
        userEmail: user.email,
        planDisplay: license.displayName,
        metricsLines,
        notes: 'AI Deal Finder Simulated Memorandum',
        watermarkText: data?.watermark,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Exported PDF: ${filename}`);
    } catch {
      try {
        const { downloadMemorandumPdf } = await import('../utils/pdfExport');
        const filename = downloadMemorandumPdf({
          title: deal.name,
          city: deal.city,
          userEmail: user.email,
          planDisplay: license.displayName,
          metricsLines,
          notes: 'AI Deal Finder Simulated Memorandum',
          isWatermarked: license.planKey === 'free',
          branding: canWhiteLabelReports ? user.branding || null : null,
        });
        showToast(`Exported PDF: ${filename}`);
      } catch {
        showToast('Unable to export PDF right now.');
      }
    } finally {
      setExportingPdfKey(null);
    }
  };

  useEffect(() => {
    if (!canAnalystDesk || !user?.email) return;
    let active = true;

    const fetchWhiteGloveAndUnread = async () => {
      try {
        const [wgRes, meRes] = await Promise.all([
          fetch(`/api/app?action=whiteglove-request&t=${Date.now()}`, {
            credentials: 'include',
          }),
          fetch(`/api/app?action=me&t=${Date.now()}`, { credentials: 'include' }),
        ]);
        if (!active) return;
        if (wgRes.ok) {
          const wgData = await wgRes.json().catch(() => null);
          if (wgData?.success) {
            setWgRequests(Array.isArray(wgData.requests) ? wgData.requests : []);
            setWgDeliverables(Array.isArray(wgData.deliverables) ? wgData.deliverables : []);
          }
        }
        if (meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          if (meData?.success) {
            if (meData.analyst_thread) setAnalystThread(meData.analyst_thread);
            const nextUnread = Number(meData.analyst_unread || 0);
            setAnalystUnread((prev) => {
              if (nextUnread > prev && !analystChatOpen) {
                showToast('Analyst replied');
              }
              return nextUnread;
            });
          }
        }
      } catch {}
    };

    fetchWhiteGloveAndUnread();
    const timer = setInterval(fetchWhiteGloveAndUnread, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [canAnalystDesk, user?.email, analystChatOpen]);

  const handleOpenAnalystChat = async () => {
    setAnalystChatOpen(true);
    if (!canAnalystDesk || !user?.email) return;
    try {
      const res = await fetch(`/api/app?action=analyst-message&t=${Date.now()}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.thread) {
          setAnalystThread(data.thread);
          setAnalystUnread(0);
        }
      }
    } catch {}
  };

  const handleSendAnalystChat = async () => {
    if (!canAnalystDesk) {
      showToast('Available in SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const text = analystMsgInput.trim();
    if (!text) {
      showToast('Please enter your question for the analyst first.');
      return;
    }
    const attachedObj = (user.savedAnalyses || []).find((s) => s.id === analystAttachedId) || null;
    setIsSendingAnalystMsg(true);
    try {
      const res = await fetch('/api/app?action=analyst-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          message: text,
          attachedAnalysisId: attachedObj?.id || undefined,
          attachedAnalysisTitle: attachedObj ? `${attachedObj.property} (${attachedObj.city})` : undefined,
          attachedAnalysisSummary: attachedObj
            ? `Price: $${attachedObj.price.toLocaleString('en-US')} | Cap: ${attachedObj.capRate}% | IRR: ${attachedObj.irr !== null ? `${attachedObj.irr}%` : 'N/A'} | DSCR: ${attachedObj.dscr ? `${attachedObj.dscr}x` : 'No debt'}`
            : undefined,
          replyByDate: analystReplyBy.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        showToast(data?.error || 'Unable to send message to analyst desk.');
        return;
      }
      if (data?.thread) setAnalystThread(data.thread);
      setAnalystMsgInput('');
      setAnalystAttachedId('');
      setAnalystReplyBy('');
      setAnalystChatOpen(true);
      showToast('Sent - We will contact you in the in-app chat within 48 hours.');
    } catch {
      showToast('Network error sending message to analyst.');
    } finally {
      setIsSendingAnalystMsg(false);
    }
  };

  const handleSubmitWhiteGloveRequest = async () => {
    if (!canCustomUnderwriting) {
      showToast('Available in SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    const title = wgPropertyTitle.trim();
    const cityEntry = resolveCityFromInput(wgTargetCity);
    const resolvedCity = cityEntry ? cityEntry.city : wgTargetCity.trim();
    if (!title || !resolvedCity) {
      showToast('Please enter Property Title and Target City.');
      return;
    }
    setIsSubmittingWg(true);
    setWgStatusMsg(null);
    try {
      const res = await fetch('/api/app?action=whiteglove-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          propertyTitle: title,
          dealLink: wgDealLink.trim() || undefined,
          targetCity: resolvedCity,
          currency: 'USD',
          valuation: parseEnglishNumber(wgValuation, 0),
          expectedMonthlyRent: parseEnglishNumber(wgExpectedRent, 0),
          goalNotes: wgGoalNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        showToast(data?.error || 'Unable to submit White-Glove brief.');
        return;
      }
      if (data?.request) {
        setWgRequests((prev) => [data.request, ...prev]);
      }
      setWgPropertyTitle('');
      setWgDealLink('');
      setWgValuation('');
      setWgExpectedRent('');
      setWgGoalNotes('');
      setWgStatusMsg('Request received. Analysis will be delivered in 48h.');
      showToast('Request received. Analysis will be delivered in 48h.');
    } catch {
      showToast('Network error submitting White-Glove brief.');
    } finally {
      setIsSubmittingWg(false);
    }
  };

  // Saved Analyses filter
  const [savedSearch, setSavedSearch] = useState('');
  const [savedCityFilter, setSavedCityFilter] = useState('All');

  // Load macro sync status honestly (Source + Last updated + Data as of date)
  useEffect(() => {
    fetch('/api/app?action=macro-sync', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success) {
          setMacroSyncInfo({
            source: d.source || 'FRED / World Bank / ExchangeRate API',
            last_updated: d.last_updated || marketLive?.last_synced_display || 'Today',
            data_as_of: d.data_as_of || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
            real_estate_note: d.real_estate_note || 'Estimated / Demo data',
          });
        }
      })
      .catch(() => {});
  }, [activeTab]);

  // Debounced city search autocomplete via /api/app?action=city-search
  useEffect(() => {
    if (!isAddCityOpen) return;
    const q = cityQuery.trim();
    if (q.length < 1) {
      setCitySuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingCity(true);
      try {
        const res = await fetch(`/api/app?action=city-search&q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          setCitySuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
        }
      } catch {
        setCitySuggestions([]);
      } finally {
        setIsSearchingCity(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [cityQuery, isAddCityOpen]);

  // Analyze custom city via /api/app?action=city-analyze (consumes 1 credit, persists to DB + localStorage)
  const handleAnalyzeCustomCity = async (explicitName?: string) => {
    const targetCity = (explicitName || cityQuery).trim();
    if (!targetCity) {
      setCityError('City not found, please select from list');
      return;
    }

    if (isAccountLocked) {
      showToast(lockBannerMessage);
      setIsAddCityOpen(false);
      onOpenRenewal();
      return;
    }

    setCityError(null);
    setIsAnalyzingCity(true);
    try {
      const res = await fetch('/api/app?action=city-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          city: targetCity,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 || !res.ok || !data?.success || !data?.cityCard) {
        if (data?.locked) {
          applyServerLockFromResponse(data);
          setIsAddCityOpen(false);
          onOpenRenewal();
        }
        setCityError(
          data?.error || 'City not found, please select from list'
        );
        return;
      }

      const nextCustomCities: CustomCityCard[] = Array.isArray(data.custom_cities)
        ? data.custom_cities
        : [data.cityCard, ...customCities.filter((c) => c.city.toLowerCase() !== data.cityCard.city.toLowerCase())];

      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining > 0
          ? creditsBalance
          : Math.max(0, creditsBalance - 1);
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 1);
      const nextLeft = Number(
        data.analyses_left ?? data.license?.analysesLeft ?? nextPlanLeft + nextExtraCredits
      );

      onUpdateUser({
        ...user,
        customCities: nextCustomCities,
        analysesUsed: data.analyses_used ?? data.license?.analysesUsed ?? (user.analysesUsed || 0) + 1,
        analysesTotal: data.analyses_total ?? user.analysesTotal,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        analysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        successfulAnalyses: data.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1,
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
      });

      const card: CustomCityCard = data.cityCard;
      setSelectedPresetId(card.id);
      setPropertyName(`${card.city} Prime Residential`);
      setCity(card.city);
      setPriceUSD(card.estimatedAvgPriceUSD);
      setRentUSD(card.estimatedAvgRentUSD);
      setStressTestActive(false);
      setHasRunAnalysis(true);

      setIsAddCityOpen(false);
      setCityQuery('');
      setCitySuggestions([]);
      showToast(`Added ${card.city} (${card.grossYield}% Gross Estimated) • 1 credit deducted`);
    } catch {
      setCityError('City not found, please select from list');
    } finally {
      setIsAnalyzingCity(false);
    }
  };

  const handleSelectCustomCity = (card: CustomCityCard) => {
    setSelectedPresetId(card.id);
    setPropertyName(`${card.city} Prime Residential`);
    selectTargetCity(card.city, false);
    setPriceUSD(card.estimatedAvgPriceUSD);
    setRentUSD(card.estimatedAvgRentUSD);
    clearPendingRun();
    showToast(`Loaded ${card.city} inputs - click RUN ANALYSIS (-1 CREDIT) to calculate`);
  };

  // Load a preset property into analyzer (does NOT deduct credit or auto-run)
  const handleSelectPreset = (id: string) => {
    const prop = PROPERTY_LISTINGS.find((p) => p.id === id);
    if (!prop) return;
    setSelectedPresetId(prop.id);
    setPropertyName(prop.title);
    selectTargetCity(prop.city, true);
    setPriceUSD(prop.basePriceUSD);
    setRentUSD(prop.baseRentMonthlyUSD);
    if (prop.areaSqM > 0) {
      setAreaSqm(prop.areaSqM);
      setAreaSqmDraft(String(prop.areaSqM));
    }
    setPropertyImageUrl(prop.imageUrl);
    clearPendingRun();
  };

  // Run Analysis Action (Backend enforced + Consumes 1 Credit — ONLY way metrics calculate)
  const handleRunAnalysis = async () => {
    if (isAccountLocked) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }

    const validatedCity = resolveCityFromInput(cityComboInput);
    if (!validatedCity) {
      showToast('City not found, please select from list');
      return;
    }
    const cleanCityName = validatedCity.city;
    if (city !== cleanCityName) {
      setCity(cleanCityName);
    }

    if (
      !Number.isFinite(priceUSD) ||
      priceUSD <= 0 ||
      !Number.isFinite(rentUSD) ||
      rentUSD <= 0 ||
      !Number.isFinite(downPaymentPct) ||
      downPaymentPct <= 0 ||
      downPaymentPct > 100 ||
      !Number.isFinite(interestRatePct) ||
      interestRatePct < 0 ||
      !Number.isFinite(operatingExpensePct) ||
      operatingExpensePct < 0 ||
      operatingExpensePct >= 100
    ) {
      showToast('Please enter valid numeric values (Price/Rent/Down > 0, OPEX < 100%).');
      return;
    }

    const previewUw = calculateUnderwriting({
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
    });
    if (previewUw.capRate !== null && (previewUw.capRate > 25 || previewUw.capRate < 0)) {
      showToast(
        `Check inputs: Cap Rate (${previewUw.capRate}%) exceeds 25%. Verify Purchase Price ($${priceUSD.toLocaleString('en-US')}) and Monthly Rent ($${rentUSD.toLocaleString('en-US')}/mo).`
      );
      return;
    }

    setAnalysisError(null);
    setCopiedAnalysisError(false);
    setIsAnalyzingApi(true);

    const buildLocalFallback = (note: string, showAsNote = true) => {
      const cityKey = cleanCityName.trim().toUpperCase();
      const cityYields: Record<string, number> = {
        DUBAI: 8.8,
        MUSCAT: 8.4,
        RIYADH: 8.8,
        LONDON: 4.8,
        'NEW YORK': 4.6,
      };
      const y = cityYields[cityKey] ?? 6;
      const fallbackCapRate = Number(y.toFixed(2));
      const fallbackCashOnCash = Number((y - 2.5).toFixed(2));
      const fallbackRoi = Number((y * 1.2).toFixed(2));
      const priceEstimate = Math.round(priceUSD * 1.05);
      const uw = previewUw;
      const analyzedAtStr = new Date().toISOString();

      setRunResult({
        analysisId: `local-${Date.now()}`,
        analyzedAt: analyzedAtStr,
        inputs: {
          propertyTitle: propertyName.trim() || 'Institutional Asset',
          city: cleanCityName,
          ...(propertyArea.trim() ? { area: propertyArea.trim() } : {}),
          ...(propertyType.trim() ? { type: propertyType.trim() } : {}),
          ...(areaSqm > 0 ? { areaSqm } : {}),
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
        },
        ...uw,
        capRate: fallbackCapRate,
        cashOnCash: fallbackCashOnCash,
        roiPct: fallbackRoi,
        exitGrossValueUSD: priceEstimate,
        sensitivity: null,
        monteCarlo: null,
        aiAnalysis: {
          summary: `Instant estimate for ${cleanCityName}: Cap Rate ${fallbackCapRate}%, Cash-on-Cash ${fallbackCashOnCash}%, Projected ROI ${fallbackRoi}%, Estimated Value $${priceEstimate.toLocaleString('en-US')}. (${note})`,
          strengths: [`Instant city benchmark yield (${fallbackCapRate}%).`],
          risks: ['Updating with live server underwriting and AI commentary in background.'],
          recommendation: 'Estimate - server updating',
          confidence: 'Instant Estimate',
          warnings: [],
        },
        aiError: null,
        disclaimer: {
          en: 'Instant estimate — updating with server analysis. Not financial advice.',
        },
      });
      setAnalysisCreatedAt(analyzedAtStr);
      setHasRunAnalysis(true);
      if (showAsNote) {
        setAnalysisSyncNote(note);
      }
    };

    // INSTANT local estimate (<300ms) — never block UI waiting for server
    buildLocalFallback('Estimate - server updating', true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const storedToken =
        (typeof window !== 'undefined' &&
          (window.localStorage.getItem('aqari_session_token') ||
            window.localStorage.getItem('aqari_token') ||
            window.localStorage.getItem('token'))) ||
        '';
      const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedToken) {
        reqHeaders.Authorization = `Bearer ${storedToken}`;
      }

      const res = await fetch('/api/app?action=run-analysis', {
        method: 'POST',
        headers: reqHeaders,
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          propertyTitle: propertyName.trim() || 'Institutional Asset',
          country: validatedCity.country || (selectedCountry !== 'All' ? selectedCountry : undefined),
          city: cleanCityName,
          city_id: validatedCity.city_id,
          ...(propertyArea.trim() ? { area: propertyArea.trim() } : {}),
          ...(propertyType.trim() ? { type: propertyType.trim() } : {}),
          ...(areaSqm > 0 ? { areaSqm } : {}),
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
          useSensitivity: canSensitivity,
          useMonteCarlo: false,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        const msg = data?.error || 'Rate limit exceeded. Please wait before retrying.';
        setAnalysisError(`HTTP 429: ${msg}`);
        showToast(msg);
        return;
      }
      if (res.status === 400) {
        const msg = data?.error || 'Invalid inputs. Check acquisition and expense values.';
        setAnalysisError(`HTTP 400: ${msg}`);
        showToast(msg);
        return;
      }
      if (res.status === 403 && data?.locked) {
        applyServerLockFromResponse(data);
        const msg = data?.error || 'No analyses left. Renew / Upgrade.';
        setAnalysisError(`HTTP 403: ${msg}`);
        showToast(msg);
        onOpenRenewal();
        return;
      }
      if (!res.ok || data?.success === false) {
        const msg = data?.error || `Server error (HTTP ${res.status})`;
        if (res.status === 403) {
          applyServerLockFromResponse(data);
          setAnalysisError(`HTTP 403: ${msg}`);
          showToast(msg);
          onOpenRenewal();
          return;
        }
        buildLocalFallback('Estimate - server updating', true);
        return;
      }

      const nextLeft = Number(
        data.analyses_left ?? data?.license?.analysesLeft ?? Math.max(0, analysesRemaining - 1)
      );
      const nextTotal = Number(
        data.analyses_total ?? data?.license?.analysesLimit ?? user.analysesTotal ?? license.analysesLimit
      );
      const nextSucc =
        typeof data.successful_analyses === 'number'
          ? data.successful_analyses
          : (user.successfulAnalyses ?? 0) + 1;
      const analyzedAtStr = String(data.analyzedAt || data.last_results?.analysis?.created_at || new Date().toISOString());
      const resCityName = data.inputs?.city || cleanCityName;
      lastHydratedSigRef.current.analysis = `${analyzedAtStr}|${resCityName}|${priceUSD}|${rentUSD}`;
      const nextExtraCredits =
        typeof data.extra_credits === 'number'
          ? data.extra_credits
          : planAnalysesRemaining > 0
          ? creditsBalance
          : Math.max(0, creditsBalance - 1);
      const nextPlanLeft =
        typeof data.plan_analyses_left === 'number'
          ? data.plan_analyses_left
          : isPackageExpired
          ? 0
          : Math.max(0, planAnalysesRemaining - 1);
      onUpdateUser({
        ...user,
        plan: data?.license?.planKey || user.plan,
        analysesUsed: data?.license?.analysesUsed ?? (user.analysesUsed || 0) + 1,
        analysesTotal: nextTotal,
        successfulAnalyses: nextSucc,
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
        freeAnalyses: nextLeft,
        freeAnalysesLeft: nextLeft,
        analysesLeft: nextLeft,
        planAnalysesLeft: nextPlanLeft,
        extraCredits: nextExtraCredits,
        creditsBalance: nextExtraCredits,
        lastResults: data.last_results ?? user.lastResults,
      });

      if (data?.result) {
        setRunResult({
          analysisId: data.analysisId || data.last_results?.analysis?.analysisId || undefined,
          analyzedAt: analyzedAtStr,
          inputs: data.inputs || {
            propertyTitle: propertyName,
            city: cleanCityName,
            ...(propertyArea.trim() ? { area: propertyArea.trim() } : {}),
            ...(propertyType.trim() ? { type: propertyType.trim() } : {}),
            ...(areaSqm > 0 ? { areaSqm } : {}),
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
          },
          ...data.result,
          marketData: data.marketData,
          benchmark: data.benchmark ?? null,
          comparison: data.comparison ?? null,
          cityBenchmarkComparison: data.cityBenchmarkComparison ?? null,
          benchmarkComparison: data.benchmarkComparison ?? null,
          freshness: data.freshness ?? null,
          sensitivityBuffer: data.sensitivityBuffer ?? null,
          aiAnalysis: data.aiAnalysis ?? data.fallback ?? null,
          aiError: data.aiError ?? null,
          aiMeta: data.aiMeta ?? null,
          disclaimer: data.disclaimer,
        });
        setMonteCarloResult(data.result.monteCarlo || null);
        setStressTestActive(Boolean(data.result.monteCarlo));
        setAnalysisCreatedAt(analyzedAtStr);
      }
      setHasRunAnalysis(true);
      setAnalysisSyncNote(null);
      setAnalysisError(null);
      const nextRemaining =
        data?.analyses_left ?? data?.license?.analysesLeft ?? Math.max(0, analysesRemaining - 1);
      showToast(`Analysis complete. 1 credit deducted (${nextRemaining} left).`);
    } catch {
      // Keep the instant local estimate displayed with subtle updating note — no blocking timeout error banner
      setAnalysisSyncNote('Estimate - server updating');
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzingApi(false);
    }
  };

  // Trigger Monte Carlo Scenario (1,000 cycles for Starter/Pro, 10,000 cycles for Sovereign)
  const handleToggleMonteCarlo = async () => {
    if (!canMonteCarlo) {
      showToast('Available in STARTER / PROFESSIONAL / SOVEREIGN - Upgrade');
      onOpenRenewal();
      return;
    }
    setIsRunningMonteCarlo(true);
    try {
      const targetInputs = runResult?.inputs || {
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
      const res = await fetch('/api/app?action=monte-carlo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          priceUSD: targetInputs.priceUSD,
          rentUSD: targetInputs.rentUSD,
          downPaymentPct: targetInputs.downPaymentPct,
          interestRatePct: targetInputs.interestRatePct,
          operatingExpensePct: targetInputs.operatingExpensePct,
          loanTermYears: targetInputs.loanTermYears ?? loanTermYears,
          amortizationYears: targetInputs.amortizationYears ?? amortizationYears,
          vacancyRatePct: targetInputs.vacancyRatePct ?? vacancyRatePct,
          managementPct: targetInputs.managementPct ?? managementPct,
          propertyTaxUSD: targetInputs.propertyTaxUSD ?? propertyTaxUSD,
          insuranceUSD: targetInputs.insuranceUSD ?? insuranceUSD,
          maintenanceReserveUSD: targetInputs.maintenanceReserveUSD ?? maintenanceReserveUSD,
          hoaUSD: targetInputs.hoaUSD ?? hoaUSD,
          closingCostsPct: targetInputs.closingCostsPct ?? closingCostsPct,
          rentGrowthPct: targetInputs.rentGrowthPct ?? rentGrowthPct,
          expenseGrowthPct: targetInputs.expenseGrowthPct ?? expenseGrowthPct,
          appreciationPct: targetInputs.appreciationPct ?? appreciationPct,
          exitCapRatePct: targetInputs.exitCapRatePct ?? exitCapRatePct,
          sellingCostsPct: targetInputs.sellingCostsPct ?? sellingCostsPct,
          noExitValue: targetInputs.noExitValue ?? noExitValue,
          seedOffset: Date.now() % 100000,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 || !res.ok || data?.success === false) {
        showToast(data?.error || 'Available in STARTER / PROFESSIONAL - Upgrade');
        onOpenRenewal();
        return;
      }
      if (data?.monteCarlo) {
        setMonteCarloResult(data.monteCarlo);
        setStressTestActive(true);
        const ranCycles = Number(data.monteCarlo.cycles || monteCarloCyclesLabel);
        showToast(`${ranCycles.toLocaleString('en-US')}-cycle Monte Carlo stress test completed.`);
      }
    } catch {
      showToast('Unable to run Monte Carlo simulation. Please retry.');
    } finally {
      setIsRunningMonteCarlo(false);
    }
  };

  // Save Analysis to Portfolio (Strict Save <= Analyses Limit Enforced by Server)
  const handleSaveAnalysis = async () => {
    if (isAccountLocked) {
      showToast(lockBannerMessage);
      onOpenRenewal();
      return;
    }

    if (!hasRunAnalysis || !runResult) {
      showToast('Click RUN ANALYSIS (-1 CREDIT) first before saving to portfolio.');
      return;
    }

    const savedList = user.savedAnalyses || [];
    if (!canSaveProperty || savedList.length >= maxSaved) {
      showToast(
        `Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}. Upgrade to save more.`
      );
      onOpenRenewal();
      return;
    }

    const newAnalysis: SavedAnalysis = {
      id: 'saved_' + Date.now(),
      property: runResult.inputs.propertyTitle || propertyName,
      city: runResult.inputs.city || city,
      price: runResult.inputs.priceUSD,
      rent: runResult.inputs.rentUSD,
      noi: runResult.netOperatingIncomeUSD ?? 0,
      capRate: runResult.capRate ?? 0,
      cashOnCash: runResult.cashOnCash ?? 0,
      irr: runResult.irr5Yr,
      dscr: runResult.dscr ?? null,
      monthlyCashflow: runResult.monthlyCashflowUSD ?? 0,
      riskScore: runResult.capRate !== null && runResult.capRate > 7 ? 'AAA' : 'AA',
      date: Date.now(),
      imageUrl: propertyImageUrl,
      notes: `${runResult.inputs.downPaymentPct}% down, ${runResult.inputs.interestRatePct}% rate, ${runResult.inputs.operatingExpensePct}% OPEX`,
    };

    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(
          data?.error ||
            `Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}.`
        );
        onOpenRenewal();
        return;
      }

      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      const newTotalVal = newSavedList.reduce((acc, curr) => acc + curr.price, 0);
      const newMonthlyCash = newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0);

      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: { totalValue: newTotalVal, monthlyCashflow: newMonthlyCash },
      });
      showToast(`Saved "${savedItem.property}" (${newSavedList.length}/${maxSaved})!`);
    } catch {
      showToast('Unable to save to portfolio right now. Please try again.');
    }
  };

  // Delete saved analysis (Backend Single Source of Truth)
  const handleDeleteSaved = async (id: string) => {
    try {
      const res = await fetch('/api/app?action=delete-saved', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id,
          email: user.email,
          login_email: user.email,
        }),
      });
      const data = await res.json().catch(() => null);
      const updatedList = Array.isArray(data?.saved_analyses)
        ? data.saved_analyses
        : (user.savedAnalyses || []).filter((item) => item.id !== id);
      const newTotalVal = updatedList.reduce((acc: number, curr: SavedAnalysis) => acc + curr.price, 0);
      const newMonthlyCash = updatedList.reduce((acc: number, curr: SavedAnalysis) => acc + curr.monthlyCashflow, 0);
      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? updatedList.length,
        savedAnalyses: updatedList,
        portfolio: { totalValue: newTotalVal, monthlyCashflow: newMonthlyCash },
      });
      showToast('Analysis deleted from portfolio.');
    } catch {
      showToast('Unable to delete analysis from server. Please retry.');
    }
  };

  // Load saved analysis back into calculator
  const handleLoadSaved = (item: SavedAnalysis) => {
    setPropertyName(item.property);
    selectTargetCity(item.city, false);
    setPriceUSD(item.price);
    setRentUSD(item.rent);
    if (item.imageUrl) setPropertyImageUrl(item.imageUrl);
    if (item.id.startsWith('demo-')) {
      clearPendingRun();
      showToast(`Loaded demo inputs for ${item.property} — click RUN ANALYSIS (-1 CREDIT) to run.`);
    } else {
      const calc = calculateUnderwriting({
        priceUSD: item.price,
        rentUSD: item.rent,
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
      });
      const savedCityBench = compareWithCityBenchmark({
        city: item.city,
        country: resolveCityFromInput(item.city)?.country,
        userCapRate: item.capRate,
        userGrossYield: calc.grossYieldPct,
      });
      setRunResult({
        analyzedAt: new Date(item.date || Date.now()).toISOString(),
        inputs: {
          propertyTitle: item.property,
          city: item.city,
          priceUSD: item.price,
          rentUSD: item.rent,
          downPaymentPct,
          interestRatePct,
          operatingExpensePct,
        },
        ...calc,
        capRate: item.capRate,
        cashOnCash: item.cashOnCash,
        irr5Yr: item.irr,
        dscr: item.dscr,
        monthlyCashflowUSD: item.monthlyCashflow,
        cityBenchmarkComparison: savedCityBench,
        comparison: savedCityBench.available ? savedCityBench.comparisonText : savedCityBench.message,
        sensitivity: null,
        monteCarlo: null,
      });
      setHasRunAnalysis(true);
      showToast(`Loaded saved report: ${item.property}`);
    }
    setActiveTab('analyze');
  };

  // Seed sample portfolio if empty
  const handleSeedSamplePortfolio = () => {
    const sampleItems: SavedAnalysis[] = [
      {
        id: 'seed-1',
        property: 'The Wave Marina Sky Residence',
        city: 'Muscat',
        price: 652800,
        rent: 4570,
        capRate: 8.4,
        cashOnCash: 9.8,
        irr: computeSavedBenchmarkIrr('Muscat', 652800, 4570 * 12),
        dscr: '1.85',
        monthlyCashflow: 2150,
        riskScore: 'AAA',
        date: Date.now() - 2 * 24 * 60 * 60 * 1000,
        imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      },
      {
        id: 'seed-2',
        property: 'Downtown Burj Crown Skyline Suite',
        city: 'Dubai',
        price: 1240000,
        rent: 8160,
        capRate: 7.9,
        cashOnCash: 8.4,
        irr: computeSavedBenchmarkIrr('Dubai', 1240000, 8160 * 12),
        dscr: '1.68',
        monthlyCashflow: 3840,
        riskScore: 'AAA',
        date: Date.now() - 5 * 24 * 60 * 60 * 1000,
        imageUrl: PROPERTY_LISTINGS[1].imageUrl,
      },
      {
        id: 'seed-3',
        property: 'Mayfair Sovereign Residences',
        city: 'London',
        price: 3180000,
        rent: 12720,
        capRate: 4.8,
        cashOnCash: 5.1,
        irr: computeSavedBenchmarkIrr('London', 3180000, 12720 * 12),
        dscr: '1.42',
        monthlyCashflow: 4100,
        riskScore: 'AA',
        date: Date.now() - 10 * 24 * 60 * 60 * 1000,
        imageUrl: PROPERTY_LISTINGS[2].imageUrl,
      },
    ];

    const newTotalVal = sampleItems.reduce((acc, curr) => acc + curr.price, 0);
    const newMonthlyCash = sampleItems.reduce((acc, curr) => acc + curr.monthlyCashflow, 0);

    onUpdateUser({
      ...user,
      savedAnalyses: sampleItems,
      portfolio: { totalValue: newTotalVal, monthlyCashflow: newMonthlyCash },
    });
    showToast('Loaded 3 institutional sample assets into portfolio.');
  };

  // Save File Analysis Report directly into User Portfolio
  const handleSaveFileAnalysisToPortfolio = async (report: FileAnalysisReport) => {
    const savedList = user.savedAnalyses || [];
    if (!canSaveProperty || savedList.length >= maxSaved) {
      showToast(
        `Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}. Upgrade to save more.`
      );
      onOpenRenewal();
      return;
    }

    const newAnalysis: SavedAnalysis = {
      id: `saved_file_${Date.now()}`,
      property: report.inputs.propertyTitle || report.fileName,
      city: report.inputs.city || 'Muscat',
      price: report.inputs.priceUSD,
      rent: report.inputs.rentUSD,
      noi: report.results.netOperatingIncomeUSD ?? 0,
      capRate: report.results.capRate ?? 0,
      cashOnCash: report.results.cashOnCash ?? 0,
      irr: report.results.irr5Yr,
      dscr: report.results.dscr ?? null,
      monthlyCashflow: report.results.monthlyCashflowUSD ?? 0,
      riskScore: report.results.capRate !== null && report.results.capRate > 7 ? 'AAA' : 'AA',
      date: Date.now(),
      imageUrl: PROPERTY_LISTINGS[0].imageUrl,
      notes: `Source File: ${report.fileName} | ${report.inputs.downPaymentPct}% down, ${report.inputs.interestRatePct}% rate`,
    };

    try {
      const res = await fetch('/api/app?action=save-to-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          name: user.name,
          currentSavedCount: savedList.length,
          analysis: newAnalysis,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        if (data?.locked) applyServerLockFromResponse(data);
        showToast(
          data?.error ||
            `Save limit reached for ${planDisplayName}: ${savedList.length}/${maxSaved}.`
        );
        onOpenRenewal();
        return;
      }

      const savedItem = data?.savedItem || newAnalysis;
      const newSavedList = [savedItem, ...savedList];
      const newTotalVal = newSavedList.reduce((acc, curr) => acc + curr.price, 0);
      const newMonthlyCash = newSavedList.reduce((acc, curr) => acc + curr.monthlyCashflow, 0);

      onUpdateUser({
        ...user,
        savedCount: data?.saved_count ?? newSavedList.length,
        savedAnalyses: newSavedList,
        portfolio: { totalValue: newTotalVal, monthlyCashflow: newMonthlyCash },
      });
      showToast(`Saved "${savedItem.property}" (${newSavedList.length}/${maxSaved})!`);
    } catch {
      showToast('Unable to save file analysis to portfolio.');
    }
  };

  const buildAnalysisMemoInput = (title: string): InstitutionalMemoInput | null => {
    if (!hasRunAnalysis || !runResult) return null;
    const r = runResult;
    const mc = monteCarloResult || r.monteCarlo;
    const targetCity = r.inputs.city || city;
    const cityBench = CROSS_BORDER_DATA.find(
      (m) => m.city.toLowerCase() === targetCity.toLowerCase()
    );
    return {
      analysisId: r.analysisId,
      createdAt: r.analyzedAt,
      title,
      city: targetCity,
      country: selectedCityEntry?.country || cityBench?.country || undefined,
      userEmail: user.email,
      planDisplay: license.displayName,
      valuationUSD: r.inputs.priceUSD,
      monthlyRentUSD: r.inputs.rentUSD,
      noiUSD: r.netOperatingIncomeUSD,
      noiReason: r.noiReason ?? undefined,
      capRate: r.capRate,
      capRateReason: r.capRateReason ?? undefined,
      cashOnCash: r.cashOnCash,
      cashOnCashReason: r.cashOnCashReason ?? undefined,
      irr5Yr: r.irr5Yr,
      irrError: r.irrError,
      dscr: r.dscr ?? null,
      dscrReason: r.dscrReason ?? undefined,
      monthlyCashflowUSD: r.monthlyCashflowUSD,
      monthlyCashflowReason: r.monthlyCashflowReason ?? undefined,
      riskScore:
        r.capRate !== null && r.capRate >= 7.5 && (r.dscrNumeric ?? 0) >= 1.35
          ? 'AAA Institutional Grade'
          : 'Moderate Sensitivity',
      downPaymentPct: r.inputs.downPaymentPct,
      interestRatePct: r.inputs.interestRatePct,
      closingCostsPct: r.inputs.closingCostsPct ?? closingCostsPct,
      loanAmountUSD: r.loanAmountUSD ?? Math.max(0, r.inputs.priceUSD - r.downPaymentUSD),
      totalEquityInvestedUSD: r.totalEquityInvestedUSD ?? r.downPaymentUSD,
      noiBreakdown: r.noiBreakdown ?? undefined,
      yearByYear: r.yearByYear,
      marketBenchmarks: {
        avgGrossYield: cityBench?.avgGrossYield ?? selectedCityEntry?.avgCapRate,
        transferTaxPct: cityBench?.transferTaxPct,
        capitalGainsTax: cityBench?.capitalGainsTax,
        rentGrowthYoY: cityBench?.rentalGrowthYoY,
        source: r.marketData?.available
          ? r.marketData.source
          : cityBench?.source || 'Static Reference Schedule (Not Live)',
        updatedDate: r.marketData?.timestamp || cityBench?.updatedDate || 'Not live',
      },
      marketStatus: r.marketData,
      benchmarkComparison: r.benchmarkComparison ?? null,
      cityBenchmarkComparison: r.cityBenchmarkComparison ?? null,
      aiAnalysis: r.aiAnalysis ?? null,
      disclaimer: r.disclaimer,
      monteCarlo: mc || null,
      assumptions: r.assumptions,
      warnings: r.warnings || [],
      notes: `${r.inputs.downPaymentPct}% Equity Down | ${r.inputs.interestRatePct}% Interest Rate | ${r.inputs.operatingExpensePct}% OPEX`,
      isWatermarked: license.planKey === 'free',
      branding: canWhiteLabelReports ? user.branding || null : null,
    };
  };

  // Separate mobile-ready editorial PDF viewer screen
  const handleOpenMobilePdfScreen = (title: string) => {
    const memoPayload = buildAnalysisMemoInput(title);
    if (!memoPayload) {
      showToast('Please run analysis first before opening the PDF screen.');
      return;
    }
    setPdfScreenMemo(memoPayload);
  };

  // Backend-enforced Institutional PDF Memorandum Export
  const handleExportPDF = async (title: string, key = 'main') => {
    if (exportingPdfKey) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canPdfExport) {
      showToast('Available in PROFESSIONAL - Upgrade');
      onOpenRenewal();
      return;
    }
    const memoPayload = buildAnalysisMemoInput(title);
    if (!memoPayload) {
      showToast('Please run analysis first before exporting PDF.');
      return;
    }

    setExportingPdfKey(key);
    try {
      const { downloadInstitutionalMemorandumPdf } = await import('../utils/pdfExport');
      const res = await fetch('/api/app?action=export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          format: 'pdf',
          docType: canMemorandumPdf ? 'memorandum' : 'pdf',
          propertyTitle: title,
        }),
      });
      if (res.status === 403) {
        const err = await res.json().catch(() => ({}));
        if (err?.locked) applyServerLockFromResponse(err);
        showToast(err?.error || 'Plan upgrade or active subscription required');
        onOpenRenewal();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const nextLeft = typeof data?.analyses_left === 'number' ? data.analyses_left : user.analysesLeft;
      onUpdateUser({
        ...user,
        ...(typeof nextLeft === 'number'
          ? { analysesLeft: nextLeft, freeAnalyses: nextLeft, freeAnalysesLeft: nextLeft }
          : {}),
        ...(typeof data?.plan_analyses_left === 'number' ? { planAnalysesLeft: data.plan_analyses_left } : {}),
        ...(typeof data?.extra_credits === 'number'
          ? { extraCredits: data.extra_credits, creditsBalance: data.extra_credits }
          : {}),
        ...(typeof data?.analyses_used === 'number' ? { analysesUsed: data.analyses_used } : {}),
        ...(typeof data?.pdfs_used === 'number' ? { pdfsUsed: data.pdfs_used } : {}),
      });
      const filename = await downloadInstitutionalMemorandumPdf({
        ...memoPayload,
        isWatermarked: Boolean(data?.isWatermarked ?? license.planKey === 'free'),
        branding: data?.branding || (canWhiteLabelReports ? user.branding || null : null),
      });
      showToast(`Downloaded Institutional Memorandum PDF: ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to export PDF from server. Please try again.');
    } finally {
      setExportingPdfKey(null);
    }
  };

  // Paid-only Excel (.csv) Model Export
  const handleExportExcel = async (title: string) => {
    if (isExportingExcel) return;
    if (isPlanExpiredBlocked) {
      showToast(expiredBannerMessage);
      onOpenRenewal();
      return;
    }
    if (!canExcelExport) {
      showToast('Excel export is available in STARTER or higher - Upgrade');
      onOpenRenewal();
      return;
    }
    if (!hasRunAnalysis || !runResult) {
      showToast('Please run analysis first before exporting Excel.');
      return;
    }

    setIsExportingExcel(true);
    try {
      const { exportAnalysisExcelFromServer } = await import('../utils/pdfExport');
      const filename = await exportAnalysisExcelFromServer({
        analysisId: runResult.analysisId,
        propertyTitle: title,
        city: runResult.inputs?.city || city,
        priceUSD: Number(runResult.inputs?.priceUSD ?? priceUSD),
        capRate: runResult.capRate,
        cashOnCash: runResult.cashOnCash,
        noiUSD: runResult.netOperatingIncomeUSD,
        irr5Yr: runResult.irr5Yr,
        dscr: runResult.dscr,
        monthlyCashflowUSD: runResult.monthlyCashflowUSD,
      });
      showToast(`Downloaded Excel model (.csv): ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Available in STARTER or higher - Upgrade');
      onOpenRenewal();
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Value-weighted Portfolio Aggregation (NOI sum / AUM sum — excludes corrupted rows)
  const savedAnalyses = user.savedAnalyses || [];
  const portfolioAgg = useMemo(
    () => computePortfolioAggregation(savedAnalyses),
    [savedAnalyses]
  );
  const portfolioTotalValUSD = portfolioAgg.totalAumUSD;
  const portfolioMonthlyCashflowUSD = portfolioAgg.monthlyCashflowUSD;
  const portfolioAvgCapRate = portfolioAgg.weightedCapRate.toFixed(2);
  const portfolioAvgIRR =
    portfolioAgg.weightedIRR !== null ? portfolioAgg.weightedIRR.toFixed(1) : null;

  // Filtered saved list
  const filteredSaved = useMemo(() => {
    return savedAnalyses.filter((item) => {
      const matchCity = savedCityFilter === 'All' || item.city.toLowerCase() === savedCityFilter.toLowerCase();
      const matchSearch = item.property.toLowerCase().includes(savedSearch.toLowerCase()) ||
                          item.city.toLowerCase().includes(savedSearch.toLowerCase());
      return matchCity && matchSearch;
    });
  }, [savedAnalyses, savedCityFilter, savedSearch]);

  // Computed Rules A-E cancellation & refund eligibility (mirrored with backend /api/app)
  const localCancelEligibility = useMemo(() => {
    const serverElig = user.cancellationEligibility;
    const succ = Math.max(
      Number(user.successfulAnalyses ?? 0),
      Number(serverElig?.successfulAnalyses ?? 0)
    );
    const hasIssue = Boolean(user.hasReportedIssue || serverElig?.hasReportedIssue);
    const issueReportedAt = user.issueReportedAt ?? serverElig?.issueReportedAt ?? null;
    const issueResolvedAt = user.issueResolvedAt ?? serverElig?.issueResolvedAt ?? null;
    const issueStatus = String(user.issueStatus || serverElig?.issueStatus || (hasIssue ? (issueResolvedAt ? 'resolved' : 'reported') : 'none'));
    const activatedAt = user.subscriptionStartAt || Date.now();
    const daysSinceActivation = Math.max(0, Math.floor((Date.now() - activatedAt) / (24 * 60 * 60 * 1000)));
    const refundableAmountUSD = Number(serverElig?.refundableAmountUSD ?? planPriceUSD ?? 0);

    if (license.planKey === 'free') {
      return {
        canCancel: false,
        rule: 'FREE',
        reason: 'Free plan does not have an active paid subscription.',
        buttonText: 'No Active Paid Subscription',
        daysSinceActivation: 0,
        successfulAnalyses: succ,
        hasReportedIssue: hasIssue,
        issueStatus,
        refundableAmountUSD: 0,
      };
    }

    if (succ >= 1) {
      return {
        canCancel: false,
        rule: 'A',
        reason: 'Cancellation unavailable - You completed 1 successful analysis. Refund not eligible.',
        buttonText: 'Cancellation Locked (Analysis Used)',
        daysSinceActivation,
        successfulAnalyses: succ,
        hasReportedIssue: hasIssue,
        issueStatus,
        refundableAmountUSD,
      };
    }

    if (hasIssue && issueReportedAt && !issueResolvedAt) {
      const daysSinceReport = (Date.now() - issueReportedAt) / (24 * 60 * 60 * 1000);
      if (daysSinceReport >= 7) {
        return {
          canCancel: true,
          rule: 'D',
          reason: 'Cancel - Tool issue not resolved in 7 days. Eligible for full refund.',
          buttonText: 'Cancel - Tool issue not resolved in 7 days',
          daysSinceActivation,
          successfulAnalyses: succ,
          hasReportedIssue: hasIssue,
          issueStatus,
          refundableAmountUSD,
        };
      }
      if (daysSinceActivation > 7) {
        return {
          canCancel: false,
          rule: 'PENDING_REVIEW',
          reason: 'Issue reported - Under 7-day review.',
          buttonText: 'Issue Reported - Under 7-Day Review',
          daysSinceActivation,
          successfulAnalyses: succ,
          hasReportedIssue: hasIssue,
          issueStatus,
          refundableAmountUSD,
        };
      }
    }

    if (
      hasIssue &&
      issueReportedAt &&
      issueResolvedAt &&
      issueResolvedAt - issueReportedAt <= 7 * 24 * 60 * 60 * 1000 &&
      daysSinceActivation > 7
    ) {
      return {
        canCancel: false,
        rule: 'E',
        reason: 'Cancellation unavailable - Tool issue resolved within 7 days and 7-day window passed.',
        buttonText: 'Cancellation Locked (Issue Resolved)',
        daysSinceActivation,
        successfulAnalyses: succ,
        hasReportedIssue: hasIssue,
        issueStatus,
        refundableAmountUSD,
      };
    }

    if (daysSinceActivation <= 7) {
      return {
        canCancel: true,
        rule: 'C',
        reason: 'Cancel within 7 days - No successful analysis yet',
        buttonText: 'Cancel within 7 days - No successful analysis yet',
        daysSinceActivation,
        successfulAnalyses: succ,
        hasReportedIssue: hasIssue,
        issueStatus,
        refundableAmountUSD,
      };
    }

    return {
      canCancel: false,
      rule: 'B',
      reason: 'Cancellation unavailable - 7-day window passed and no tool issue reported.',
      buttonText: 'Cancellation Locked (7-Day Window Passed)',
      daysSinceActivation,
      successfulAnalyses: succ,
      hasReportedIssue: hasIssue,
      issueStatus,
      refundableAmountUSD,
    };
  }, [user, license.planKey, planPriceUSD]);

  const handleReportToolIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const desc = issueDescInput.trim();
    if (desc.length < 5) {
      setIssueModalError('Please describe the technical issue (at least 5 characters).');
      return;
    }
    setIsSubmittingIssue(true);
    setIssueModalError(null);
    try {
      const res = await fetch('/api/app?action=report-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
          description: desc,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        setIssueModalError(data?.error || 'Unable to submit issue report.');
        return;
      }
      onUpdateUser({
        ...user,
        hasReportedIssue: true,
        issueReportedAt: data.issue_reported_at ?? Date.now(),
        issueResolvedAt: null,
        issueDescription: desc,
        issueStatus: 'reported',
        cancellationEligibility: data.cancellationEligibility ?? user.cancellationEligibility,
      });
      setIsIssueModalOpen(false);
      setIssueDescInput('');
      showToast('Tool issue reported. DARZONIQ Support has been notified.');
    } catch {
      setIssueModalError('Network error submitting issue report.');
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const handleCancelSubscription = async () => {
    setIsCancellingSub(true);
    setCancelModalError(null);
    try {
      const res = await fetch('/api/app?action=cancel-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: user.email,
          login_email: user.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        setCancelModalError(
          data?.error || 'Refund API failed. Your subscription remains active.'
        );
        return;
      }

      const freeCfg = PLANS.free;
      onUpdateUser({
        ...user,
        plan: 'free',
        planName: freeCfg.displayName,
        planPrice: 0,
        features: [...freeCfg.features],
        maxSaved: freeCfg.savedLimit,
        subscriptionPlan: 'free',
        subscriptionStatus: 'free',
        subscriptionEndsAt: null,
        subscriptionExpiry: null,
        analysesUsed: 0,
        successfulAnalyses: 0,
        freeAnalyses: freeCfg.analysesLimit,
        freeAnalysesLeft: freeCfg.analysesLimit,
        analysesLeft: freeCfg.analysesLimit,
        cancelStatus: 'refunded',
        cancellationEligibility: data.cancellationEligibility ?? null,
      });
      setIsCancelModalOpen(false);
      showToast(data?.message || 'Subscription cancelled & refund issued via Paddle in 5-10 business days');
    } catch {
      setCancelModalError('Network error processing cancellation. Plan not deactivated.');
    } finally {
      setIsCancellingSub(false);
    }
  };

  return (
    <TooltipProvider delayDuration={180}>
    <div className="min-h-screen bg-black text-slate-100 flex flex-col font-sans select-none relative">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 p-4 rounded-2xl bg-zinc-900 border border-[#D4AF37]/50 text-white text-xs font-mono shadow-[0_10px_35px_rgba(0,0,0,0.8)] animate-in fade-in slide-in-from-top-4 duration-200 flex items-center gap-2.5 backdrop-blur-xl">
          <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Unified Account Lock Banner (Expired OR Exhausted) */}
      {isAccountLocked && (
        <div className="bg-rose-950/90 border-b border-rose-500/40 text-rose-200 text-xs py-2.5 px-4 flex items-center justify-between backdrop-blur-md z-50">
          <div className="flex items-center gap-2 max-w-4xl mx-auto font-mono">
            <Lock className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>Account Locked:</strong> {lockBannerMessage}
            </span>
          </div>
          <button
            onClick={onOpenRenewal}
            className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-xs font-semibold transition cursor-pointer shrink-0 ml-3 shadow-sm"
          >
            Upgrade / Renew
          </button>
        </div>
      )}

      {/* Subscription Ending in 24 Hours Banner */}
      {!isAccountLocked && isEndingIn24h && (
        <div className="bg-amber-950/90 border-b border-amber-500/40 text-amber-200 text-xs py-2 px-4 flex items-center justify-between backdrop-blur-md z-50">
          <div className="flex items-center gap-2 max-w-4xl mx-auto">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Your plan ends tomorrow. Renew to keep your analyses.
            </span>
          </div>
          <button
            onClick={onOpenRenewal}
            className="px-3 py-1 bg-[#D4AF37] hover:bg-[#F3E5AB] text-black rounded text-xs font-bold font-mono transition cursor-pointer shrink-0 ml-3"
          >
            Renew Now
          </button>
        </div>
      )}

      {/* Guest Mode Banner */}
      {user.provider === 'guest' && (
        <div className="bg-amber-950/80 border-b border-amber-500/40 text-amber-200 text-xs py-2.5 px-4 flex items-center justify-between backdrop-blur-md z-50">
          <div className="flex items-center gap-2 max-w-4xl mx-auto">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Guest Mode:</strong> Sign in to save your analyses permanently across devices and sessions.
            </span>
          </div>
          {onOpenAuth && (
            <button
              onClick={onOpenAuth}
              className="px-3 py-1 bg-[#D4AF37] hover:bg-amber-400 text-black rounded text-xs font-bold font-mono transition cursor-pointer shrink-0 ml-3"
            >
              Sign In to Save
            </button>
          )}
        </div>
      )}

      {/* Payment Test Mode Banner */}
      {isTestMode && (
        <div className="bg-amber-950/95 border-b border-amber-500/40 text-amber-200 text-[11px] font-mono py-1.5 px-4 flex items-center justify-center gap-2 z-50">
          <span className="font-bold">⚠️ TEST MODE - No real money - Test card 4242 4242 4242 4242</span>
        </div>
      )}

      {/* Fixed Mobile Sidebar Toggle (<1024px) — always visible above header & content */}
      <button
        type="button"
        onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        className="lg:hidden fixed top-3 left-3 z-50 p-2 rounded-xl bg-black/90 hover:bg-zinc-900 border border-[#D4AF37]/40 text-white min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer shadow-[0_4px_20px_rgba(0,0,0,0.8)] transition"
        aria-label="Toggle terminal menu"
      >
        {mobileSidebarOpen ? <X className="w-5 h-5 text-[#D4AF37]" /> : <Menu className="w-5 h-5 text-[#D4AF37]" />}
      </button>

      {/* Top Header */}
      <header className="h-16 border-b border-white/[0.08] bg-black/80 backdrop-blur-2xl px-4 lg:px-6 flex items-center justify-between shrink-0 sticky top-0 z-30 overflow-x-clip">
        
        {/* Brand / Logo */}
        <div className="flex items-center gap-2 sm:gap-3 pl-12 lg:pl-0">

          <img
            src="/darzoniq-icon-v3-192.png"
            alt="DARZONIQ AI"
            className="w-8 h-8 rounded-xl object-contain bg-[#00020f] border border-[#D4AF37]/50 p-0.5 shadow-[0_0_15px_rgba(212,175,55,0.4)] shrink-0"
          />
          <div className="flex items-center gap-2">
            <span className="font-bold text-white tracking-tight text-sm sm:text-base whitespace-nowrap">
              <span className="sm:hidden">
                DARZONIQ<sup className="text-[0.65em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
              </span>
              <span className="hidden sm:inline">
                DARZONIQ AI<sup className="text-[0.6em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
              </span>
            </span>
            <span className="hidden sm:inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-[#D4AF37]/10 text-[#D4AF37] border border-[#D4AF37]/30 uppercase font-semibold">
              TERMINAL APP
            </span>
          </div>
        </div>

        {/* Status Indicators & User Controls */}
        <div className="flex items-center gap-1.5 sm:gap-4 min-w-0">
          
          {/* Unified Plan Badge: Free No Expiry / Paid Days Left / Credits Only */}
          {isEndingIn24h ? (
            <button
              onClick={onOpenRenewal}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-red-950/80 border border-red-500/60 text-xs font-mono text-red-300 font-bold uppercase cursor-pointer tabular-nums min-w-0 max-w-[145px] sm:max-w-none min-h-[36px]"
              title={`Your ${planDisplayName} expires tomorrow ${expiryDateFormatted}. Renew now to keep access. No auto-charge will happen.`}
            >
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping shrink-0" />
              <span className="truncate">{planDisplayName} • {expiryDateFormatted}</span>
            </button>
          ) : isCreditsOnlyMode ? (
            <button
              onClick={onOpenRenewal}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-amber-950/70 border border-amber-500/50 text-xs font-mono text-amber-200 font-bold uppercase cursor-pointer tabular-nums min-w-0 max-w-[145px] sm:max-w-none min-h-[36px]"
            >
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              <span className="truncate">{analysesRemaining} Pieces</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono tabular-nums min-w-0 max-w-[145px] sm:max-w-none">
              <span className={`w-2 h-2 rounded-full shrink-0 ${isExpired ? 'bg-rose-500' : isFreePlan ? 'bg-[#D4AF37]' : 'bg-emerald-400 animate-pulse'}`} />
              <span className="font-bold uppercase text-white tracking-wide truncate">
                {license.displayName}
              </span>
              <span className="hidden sm:inline text-zinc-600">•</span>
              <span className={`hidden sm:inline ${isExpired ? 'text-rose-400 font-bold' : 'text-zinc-300'}`}>
                {isFreePlan ? 'No Expiry' : isExpired ? 'Expired' : `${daysLeft} days left`}
              </span>
            </div>
          )}

          {/* Analyses Left Badge */}
          <div className={`hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-mono ${
            analysesRemaining <= 0
              ? 'bg-rose-950/40 border-rose-500/30 text-rose-300'
              : 'bg-[#D4AF37]/10 border-[#D4AF37]/30 text-[#D4AF37]'
          }`}>
            <strong className="text-white">{analysesLeftStr}</strong>
          </div>

          <div className="hidden xs:flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono text-zinc-200">
            <span>🇺🇸</span>
            <span className="font-semibold">USD</span>
          </div>
        </div>

      </header>

      {/* Main Terminal Layout: Sidebar + Content */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* Mobile Sidebar Overlay Backdrop */}
        {mobileSidebarOpen && (
          <div
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[38] lg:hidden animate-in fade-in duration-200"
          />
        )}

        {/* Left Sidebar (Desktop fixed, Mobile sliding drawer) using shadcn Sidebar primitives */}
        <Sidebar open={mobileSidebarOpen}>
          <SidebarContent>
            <SidebarHeader>
              <div className="lg:hidden flex items-center justify-between pb-1">
                <span className="text-xs font-mono font-bold text-[#D4AF37]">DARZONIQ AI™</span>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-label="Hide navigation sidebar"
                  className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#D4AF37] font-mono text-sm font-bold cursor-pointer"
                >
                  ‹
                </button>
              </div>
              {/* Top Navigation: Back to Homepage */}
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onGoToHome();
                }}
                className="w-full min-h-[44px] group"
              >
                <span className="text-sm transition-transform group-hover:-translate-x-0.5">🏠</span>
                <span>Back to Homepage</span>
              </Button>

              {/* Test Mode Badge in Sidebar if active */}
              {isTestMode && (
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-mono text-center leading-tight">
                  ⚠️ TEST MODE - No real money - Test card 4242 4242 4242 4242
                </div>
              )}

              {/* User Profile Overview */}
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center gap-3">
                {user.picture ? (
                  <img
                    src={user.picture}
                    alt={user.name || user.email}
                    loading="lazy"
                    className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]/40 shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] flex items-center justify-center text-black font-black font-mono text-sm uppercase shadow-sm shrink-0">
                    {user.email.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="truncate flex-1">
                  <div className="text-xs font-bold text-white truncate">{user.email}</div>
                  <div className="text-[10px] font-mono text-[#D4AF37] flex items-center gap-1 mt-0.5">
                    <ShieldCheck className="w-3 h-3" />
                    <span className="uppercase">{license.displayName} TERMINAL</span>
                  </div>
                </div>
              </div>

              {/* Live 30-Day Licensing Countdown & Credits Summary */}
              <div className="px-3.5 py-3 rounded-xl bg-white/[0.02] border border-white/[0.08] font-mono text-[11px] space-y-2 tabular-nums">
                <div className="text-zinc-400 uppercase text-[9px] font-bold tracking-wider flex items-center justify-between">
                  <span>
                    {isFreePlan
                      ? 'FREE TRIAL QUOTA'
                      : `${license.daysTotal}-DAY ONE-TIME PASS (${license.period.toUpperCase()})`}
                  </span>
                  <span className={`w-1.5 h-1.5 rounded-full ${isExpired ? 'bg-rose-500' : 'bg-emerald-400 animate-pulse'}`} />
                </div>
                {isExpired ? (
                  <div className="space-y-1">
                    <div className="text-rose-400 font-bold leading-tight">
                      {planDisplayName} expired {expiryDateFormatted ? `on ${expiryDateFormatted}` : ''}
                    </div>
                    {creditsBalance > 0 && (
                      <div className="text-emerald-400 text-[10px] font-bold">
                        {analysesRemaining} Total Pieces (Plan: 0 + Extra: {creditsBalance} • Never Expire)
                      </div>
                    )}
                  </div>
                ) : isFreePlan ? (
                  <>
                    <div className="text-[#D4AF37] font-bold leading-snug">
                      FREE (No Time Expiry) • {analysesRemaining} Total Pieces
                    </div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#D4AF37] to-emerald-400 transition-all duration-500 rounded-full"
                        style={{ width: `${Math.min(100, Math.round((planAnalysesRemaining / 3) * 100))}%` }}
                      />
                    </div>
                    {creditsBalance > 0 && (
                      <div className="text-[10px] text-emerald-400">
                        Plan: {planAnalysesRemaining} + Extra: {creditsBalance} = {analysesRemaining} Total
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-[#D4AF37] font-bold leading-snug">
                      {isCreditsLoaded
                        ? `${planDisplayName} • ${daysLeft}d left • ${analysesRemaining} Pieces`
                        : `${planDisplayName} • ${daysLeft} days left - Loading...`}
                    </div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#D4AF37] to-emerald-400 transition-all duration-500 rounded-full"
                        style={{ width: `${license.progressPct}%` }}
                      />
                    </div>
                    {expiryDateFormatted && (
                      <div className="text-[10px] text-zinc-400">
                        Ends {expiryDateFormatted} (No auto-renew){countdownText ? ` • ${countdownText}` : ''}
                      </div>
                    )}
                    {isCreditsLoaded && (
                      <div className="text-[10px] text-emerald-400">
                        Plan: {planAnalysesRemaining} + Extra: {creditsBalance} = {analysesRemaining} Total
                      </div>
                    )}
                  </>
                )}
              </div>
            </SidebarHeader>

            {/* Navigation Tabs */}
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'dashboard'}
                  onClick={() => { setActiveTab('dashboard'); setMobileSidebarOpen(false); }}
                >
                  <span className="flex items-center gap-3">
                    <BarChart3 className="w-4 h-4" />
                    <span>{isAr ? 'لوحة التحكم' : 'My Dashboard'}</span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'analyze'}
                  onClick={() => { setActiveTab('analyze'); setMobileSidebarOpen(false); }}
                  className={isAccountLocked ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Calculator className="w-4 h-4" />
                    <span>{isAr ? 'تحليل عقار جديد' : 'Analyze New Property'}</span>
                  </span>
                  {isAccountLocked && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'analyze' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'fileanalyze'}
                  onClick={() => { setActiveTab('fileanalyze'); setMobileSidebarOpen(false); }}
                  className={isAccountLocked ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <FileUp className="w-4 h-4" />
                    <span>{isAr ? 'تحليل صورة / PDF' : 'Analyze Image / PDF'}</span>
                  </span>
                  {isAccountLocked && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'fileanalyze' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'studio'}
                  onClick={() => { setActiveTab('studio'); setMobileSidebarOpen(false); }}
                  className={isAccountLocked ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Sparkles className="w-4 h-4" />
                    <span>{isAr ? 'استوديو العقار الذكي' : 'AI Property Studio'}</span>
                  </span>
                  {isAccountLocked && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'studio' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'dealfinder'}
                  onClick={() => { setActiveTab('dealfinder'); setMobileSidebarOpen(false); }}
                  className={!canDealFinder ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Radar className="w-4 h-4" />
                    <span>{isAr ? 'مكتشف الصفقات الذكي' : 'AI Deal Finder'}</span>
                  </span>
                  {!canDealFinder && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'dealfinder' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'forecast'}
                  onClick={() => { setActiveTab('forecast'); setMobileSidebarOpen(false); }}
                  className={!canMarketForecast ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <TrendingUp className="w-4 h-4" />
                    <span>{isAr ? 'توقعات السوق الذكية' : 'AI Market Forecast'}</span>
                  </span>
                  {!canMarketForecast && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'forecast' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'duediligence'}
                  onClick={() => { setActiveTab('duediligence'); setMobileSidebarOpen(false); }}
                  className={!canDueDiligence ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isAr ? 'العناية الواجبة الذكية' : 'AI Due Diligence'}</span>
                  </span>
                  {!canDueDiligence && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'duediligence' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'optimizer'}
                  onClick={() => { setActiveTab('optimizer'); setMobileSidebarOpen(false); }}
                  className={!canPortfolioOptimizer ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <PieChart className="w-4 h-4" />
                    <span>{isAr ? 'محسّن المحفظة العالمية' : 'Global Portfolio Optimizer'}</span>
                  </span>
                  {!canPortfolioOptimizer && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'optimizer' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'advisor'}
                  onClick={() => { setActiveTab('advisor'); setMobileSidebarOpen(false); }}
                  className={!canInstitutionalAdvisor ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Bot className="w-4 h-4" />
                    <span>{isAr ? 'المستشار المؤسسي الذكي' : 'Institutional AI Advisor'}</span>
                  </span>
                  {!canInstitutionalAdvisor && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'advisor' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'comparator'}
                  onClick={() => { setActiveTab('comparator'); setMobileSidebarOpen(false); }}
                  className={isAccountLocked ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Scale className="w-4 h-4" />
                    <span>{isAr ? 'مقارن السيناريوهات' : 'Scenario Comparator'}</span>
                  </span>
                  {isAccountLocked && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'comparator' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'workspace'}
                  onClick={() => { setActiveTab('workspace'); setMobileSidebarOpen(false); }}
                  className={isAccountLocked ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Users className="w-4 h-4" />
                    <span>{isAr ? 'مساحة عمل المؤسسات' : 'Enterprise Workspace'}</span>
                  </span>
                  {isAccountLocked && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'workspace' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'saved'}
                  onClick={() => { setActiveTab('saved'); setMobileSidebarOpen(false); }}
                >
                  <span className="flex items-center gap-3">
                    <BookmarkCheck className="w-4 h-4" />
                    <span>{isAr ? 'التحليلات المحفوظة' : 'Saved Analyses'}</span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'portfolio'}
                  onClick={() => { setActiveTab('portfolio'); setMobileSidebarOpen(false); }}
                  className={!canPortfolioAgg ? 'opacity-60' : undefined}
                >
                  <span className="flex items-center gap-3">
                    <Briefcase className="w-4 h-4" />
                    <span>{isAr ? 'المحفظة' : 'Portfolio'}</span>
                  </span>
                  {!canPortfolioAgg && (
                    <Lock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'portfolio' ? 'text-black' : 'text-[#D4AF37]'}`} />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'radar'}
                  onClick={() => { setActiveTab('radar'); setMobileSidebarOpen(false); }}
                >
                  <span className="flex items-center gap-3">
                    <Globe className="w-4 h-4" />
                    <span>{isAr ? 'رادار السوق' : 'Market Radar'}</span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'messages'}
                  onClick={() => { setActiveTab('messages'); setMobileSidebarOpen(false); }}
                >
                  <span className="flex items-center gap-3">
                    <MessageSquare className="w-4 h-4" />
                    <span>{isAr ? 'الرسائل' : 'Messages'}</span>
                  </span>
                  {messagesUnread > 0 && (
                    <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center leading-none shrink-0">
                      {messagesUnread > 99 ? '99+' : messagesUnread}
                    </span>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === 'settings'}
                  onClick={() => { setActiveTab('settings'); setMobileSidebarOpen(false); }}
                >
                  <span className="flex items-center gap-3">
                    <Settings className="w-4 h-4" />
                    <span>{isAr ? 'الإعدادات' : 'Settings'}</span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>

            {/* Sign Out and Forget Device options */}
            <div className="pt-2 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onSignOut(false);
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 active:bg-rose-500/30 border border-rose-500/30 hover:border-rose-500/60 text-rose-300 hover:text-rose-200 transition cursor-pointer min-h-[44px] font-mono text-xs font-bold"
                aria-label={isAr ? 'تسجيل الخروج' : 'Sign Out'}
              >
                <span className="font-semibold tracking-wide">{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onSignOut(true);
                }}
                className="w-full text-center py-1 text-[10px] font-mono text-zinc-500 hover:text-rose-400 hover:underline transition cursor-pointer"
                title={isAr ? 'تسجيل الخروج ونسيان هذا الجهاز' : 'Sign out and remove from remembered accounts on this device'}
              >
                {isAr ? 'تسجيل الخروج ونسيان هذا الجهاز' : 'Sign out and forget this device'}
              </button>
            </div>
          </SidebarContent>

          {/* Bottom Upgrade / Renew Button */}
          <SidebarFooter>
            <Button
              type="button"
              onClick={onOpenRenewal}
              className="w-full py-3 px-3 uppercase tracking-wider shadow-[0_0_20px_rgba(212,175,55,0.35)] min-h-[44px]"
            >
              <Zap className="w-4 h-4 fill-black" />
              <span>{isAr ? 'ترقية / تجديد الباقة' : 'Upgrade / Renew Plan'}</span>
            </Button>
            <div className="text-[11px] text-center text-zinc-500 font-mono">
              {isAr
                ? `دفع لمرة واحدة لمدة ${license.daysTotal} يوماً بدون تجديد تلقائي • دفع آمن عبر Paddle`
                : `${license.daysTotal}-day one-time payment, no renewal • Secure Paddle Checkout`}
            </div>
          </SidebarFooter>
        </Sidebar>

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-8">
          
          {/* TAB 1: ANALYZE NEW PROPERTY */}
          {activeTab === 'analyze' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{isAr ? 'وحدة التقييم والتحليل المؤسسي' : 'INSTITUTIONAL UNDERWRITING MODULE'}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    {isAr ? 'تحليل عقار جديد' : 'Underwrite New Property'}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIssueModalError(null);
                      setIsIssueModalOpen(true);
                    }}
                    className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 transition cursor-pointer flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{isAr ? 'الإبلاغ عن مشكلة' : 'Report Tool Issue'}</span>
                  </button>
                  <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37]">
                    {license.displayName}
                  </span>
                  <span className="text-xs font-mono text-white bg-white/[0.04] px-3 py-1.5 rounded-xl border border-white/[0.08] tabular-nums">
                    {analysesLeftStr}
                  </span>
                  <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 tabular-nums">
                    {isFreePlan
                      ? isAr ? 'بلا انتهاء' : 'No Expiry'
                      : isExpired
                      ? isAr ? 'منتهية' : 'Expired'
                      : isAr ? `متبقي ${daysLeft} يوم` : `${daysLeft} days left`}
                  </span>
                </div>
              </div>

              {isAccountLocked && (
                <div className="p-4 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="text-xs font-mono font-bold text-[#D4AF37]">
                      {isAr ? 'انتهت الباقة - وضع المعاينة للقراءة فقط. جدد للمتابعة.' : 'Plan expired - Read-only preview. Renew to run new analyses.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToPricing}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAr ? 'اشترك / جدد' : 'Subscribe / Renew'}
                  </button>
                </div>
              )}

              {isCreditsOnlyMode && (
                <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono tabular-nums">
                  <span>
                    {isAr
                      ? `انتهت صلاحية باقة ${planDisplayName}. لا يزال لديك ${creditsBalance} رصيد إضافي.`
                      : `Your ${planDisplayName} plan expired. You still have `}
                    {!isAr && <strong className="text-white">{creditsBalance} Credits</strong>}
                    {!isAr && '. Buy a plan to unlock full features, or continue with credits.'}
                  </span>
                  <Button variant="solidGold" size="sm" onClick={onOpenRenewal} className="shrink-0">
                    {isAr ? 'عرض الباقات' : 'Buy a Plan'}
                  </Button>
                </div>
              )}

              {/* Presets & Add Your City */}
              <div className="glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm font-mono text-zinc-300">
                  <span>{isAr ? 'تحميل سريع لأصل مرجعي:' : 'Quick Load Sovereign Reference Listing:'}</span>
                  <span className="text-[#D4AF37] font-bold">{isAr ? '6 أصول عالمية رئيسية' : '6 Prime Global Assets'}</span>
                </div>

                {/* Searchable City Shortcut Button */}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setCityComboOpen(true);
                      cityComboInputRef.current?.focus();
                      cityComboInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-black font-mono text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>
                      {isAr
                        ? `+ اختر من بين ${CITIES.length.toLocaleString('en-US')}+ مدينة عالمية`
                        : `+ Select From ${CITIES.length.toLocaleString('en-US')}+ Global Cities`}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {PROPERTY_LISTINGS.slice(0, 6).map((p) => {
                    const isSelected = selectedPresetId === p.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => handleSelectPreset(p.id)}
                        className={`p-3 rounded-xl text-left transition border cursor-pointer ${
                          isSelected
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-white'
                            : 'bg-white/[0.02] border-white/[0.08] text-zinc-400 hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-mono font-bold uppercase text-[#D4AF37] truncate">{p.city}</div>
                        <div className="text-sm font-semibold truncate text-white mt-0.5">{p.title.split(' ')[0]}</div>
                        <div className="text-xs font-mono text-zinc-300 font-bold mt-1">{p.grossYield}% Gross</div>
                      </button>
                    );
                  })}

                  {customCities.map((c) => {
                    const isSelected = selectedPresetId === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => handleSelectCustomCity(c)}
                        className={`p-3 rounded-xl text-left transition border cursor-pointer ${
                          isSelected
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-white'
                            : 'bg-emerald-950/20 border-emerald-500/30 text-zinc-300 hover:border-[#D4AF37]/60 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-mono font-bold uppercase text-emerald-400 truncate">
                          {c.city.toUpperCase()}
                        </div>
                        <div className="text-sm font-semibold truncate text-white mt-0.5">City</div>
                        <div className="text-xs font-mono text-[#D4AF37] font-bold mt-1">{c.grossYield}% Gross</div>
                        <div className="text-[11px] font-mono text-zinc-400 mt-0.5 truncate">Estimated • {c.country}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Your City Modal */}
              {isAddCityOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
                  onClick={() => setIsAddCityOpen(false)}
                >
                  <div
                    className="w-full max-w-md rounded-3xl bg-zinc-950 border border-[#D4AF37]/40 p-6 space-y-5 shadow-[0_20px_60px_rgba(0,0,0,0.9)]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <MapPin className="w-5 h-5 text-[#D4AF37]" />
                        <h3 className="text-lg font-bold text-white">Add Your City</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsAddCityOpen(false)}
                        className="p-2 rounded-full bg-white/5 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2 relative">
                      <label className="text-xs font-mono text-zinc-400 uppercase block">
                        City Name (Worldwide)
                      </label>
                      <input
                        type="text"
                        value={cityQuery}
                        onChange={(e) => {
                          setCityQuery(e.target.value);
                          setCityError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAnalyzeCustomCity();
                          }
                        }}
                        placeholder="Type your city... e.g. Salalah, Sohar, Jeddah, Doha, Abu Dhabi"
                        className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/15 text-white text-sm font-mono outline-none focus:border-[#D4AF37]"
                        autoFocus
                      />

                      {isSearchingCity && (
                        <div className="text-xs font-mono text-zinc-400 flex items-center gap-1.5 pt-1">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                          <span>Searching global cities...</span>
                        </div>
                      )}

                      {citySuggestions.length > 0 && (
                        <div className="max-h-48 overflow-y-auto rounded-xl bg-black/95 border border-white/15 divide-y divide-white/[0.06]">
                          {citySuggestions.map((s, idx) => (
                            <button
                              key={`${s.city}-${idx}`}
                              type="button"
                              onClick={() => {
                                setCityQuery(s.displayName);
                                setCitySuggestions([]);
                                handleAnalyzeCustomCity(s.displayName);
                              }}
                              className="w-full text-left px-4 py-2.5 text-sm font-mono text-zinc-200 hover:bg-[#D4AF37]/15 hover:text-white flex items-center justify-between cursor-pointer"
                            >
                              <span>{s.city}</span>
                              <span className="text-xs text-zinc-400">{s.country}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {cityError && (
                      <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-sm font-mono text-rose-200">
                        {cityError}
                      </div>
                    )}

                    <div className="text-xs font-mono text-zinc-400">
                      Estimated / Demo data • Consumes 1 analysis credit if valid city is found.
                    </div>

                    <button
                      type="button"
                      disabled={isAnalyzingCity}
                      onClick={() => handleAnalyzeCustomCity()}
                      className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:brightness-110 text-black font-black text-sm font-mono transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 min-h-[48px]"
                    >
                      {isAnalyzingCity ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Analyzing City...</span>
                        </>
                      ) : (
                        <span>Analyze My City</span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Typed Parameter Controls & Underwriting Model */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* Left: Explicit Typed Numeric Input Controls (ZERO sliders, ZERO auto-calc) */}
                <div className="lg:col-span-7 glass-panel p-6 space-y-5">
                  <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-white border-b border-white/[0.06] pb-3 flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[#D4AF37]" />
                    <span>{isAr ? 'بيانات الشراء والتمويل' : 'Acquisition & Financing Inputs'}</span>
                  </h3>

                  {/* Property Name, Country & Searchable City Combobox */}
                  <fieldset disabled={isAccountLocked} className={`space-y-5 ${isAccountLocked ? 'opacity-65' : ''}`}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="td-asset-title" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        {isAr ? 'اسم العقار' : 'Asset Title'}
                      </label>
                      <input
                        id="td-asset-title"
                        type="text"
                        lang="en"
                        value={propertyName}
                        onChange={(e) => {
                          setPropertyName(e.target.value);
                          clearPendingRun();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm font-mono outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label htmlFor="td-target-country" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        {isAr ? 'الدولة' : 'Country'}
                      </label>
                      <select
                        id="td-target-country"
                        value={selectedCountry}
                        onChange={(e) => {
                          const nextCountry = e.target.value;
                          setSelectedCountry(nextCountry);
                          if (nextCountry !== 'All') {
                            const preferred =
                              BENCHMARKS.find((b) => b.country === nextCountry)?.city;
                            const firstCity =
                              (preferred ? CITIES.find((c) => c.country === nextCountry && c.city === preferred) : null) ||
                              CITIES.find((c) => c.country === nextCountry);
                            if (firstCity) {
                              setCity(firstCity.city);
                              setCityComboInput(formatCityOptionLabel(firstCity));
                            }
                          }
                          clearPendingRun();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/15 focus:border-[#D4AF37] text-white text-sm font-mono outline-none"
                      >
                        <option value="All">{isAr ? `جميع الدول (${CITIES.length})` : `All Countries (${CITIES.length})`}</option>
                        {countryOptions.map((countryName) => (
                          <option key={countryName} value={countryName}>
                            {countryName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="relative">
                      <label htmlFor="td-target-city" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        {isAr
                          ? `المدينة (${CITIES.length.toLocaleString('en-US')}+ سوق)`
                          : `City (${CITIES.length.toLocaleString('en-US')}+ Markets)`}
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={cityComboInputRef}
                          id="td-target-city"
                          type="text"
                          lang="en"
                          dir="ltr"
                          style={EN_INPUT_STYLE}
                          value={cityComboInput}
                          onFocus={() => setCityComboOpen(true)}
                          onBlur={() => setTimeout(() => setCityComboOpen(false), 180)}
                          onChange={(e) => {
                            setCityComboInput(e.target.value);
                            setCityComboOpen(true);
                            clearPendingRun();
                          }}
                          placeholder="Type 1+ letter (e.g. M -> Muscat, Madrid...)"
                          autoComplete="off"
                          className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-zinc-900 border border-white/15 focus:border-[#D4AF37] text-white text-sm font-mono outline-none"
                        />
                        {cityComboInput && (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setCityComboInput('');
                              setCityComboOpen(true);
                              cityComboInputRef.current?.focus();
                              clearPendingRun();
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                            aria-label="Clear city"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {cityComboOpen && (
                        <div className="absolute z-40 left-0 right-0 mt-1.5 max-h-60 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-[0_14px_40px_rgba(0,0,0,0.9)] divide-y divide-white/[0.06]">
                          {cityDropdownOptions.length === 0 ? (
                            <div className="px-3.5 py-3 text-xs font-mono text-rose-300">
                              City not found, please select from list
                            </div>
                          ) : (
                            cityDropdownOptions.map((c) => (
                              <button
                                key={`${c.city}-${c.countryCode}`}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectTargetCity(c, true);
                                  setCityComboOpen(false);
                                  clearPendingRun();
                                }}
                                className="w-full text-left px-3.5 py-2.5 text-xs font-mono text-zinc-200 hover:bg-[#D4AF37]/20 hover:text-white flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="font-bold">{formatCityOptionLabel(c)}</span>
                                <span className="text-[11px] text-[#D4AF37] shrink-0">
                                  {c.avgCapRate}% Cap &bull; {c.currency}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}

                      {selectedCityEntry ? (
                        <div className="text-[10px] font-mono text-emerald-400 mt-1 truncate" style={EN_INPUT_STYLE}>
                          Market: {selectedCityEntry.city}, {selectedCityEntry.country} - Avg Cap Rate {selectedCityEntry.avgCapRate}% - Display in USD
                        </div>
                      ) : cityComboInput.trim() ? (
                        <div className="text-[10px] font-mono text-rose-400 mt-1">
                          City not found, please select from list
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Area / District, Property Type & Size (sqm) for Curated Benchmark Comparison */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="td-property-area" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        Area / District
                      </label>
                      <input
                        id="td-property-area"
                        type="text"
                        lang="en"
                        list="td-area-suggestions"
                        value={propertyArea}
                        onChange={(e) => {
                          setPropertyArea(e.target.value);
                          clearPendingRun();
                        }}
                        placeholder="e.g. Al Khuwair"
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-sm font-mono outline-none focus:border-[#D4AF37]"
                      />
                      <datalist id="td-area-suggestions">
                        {curatedBenchmarks
                          .filter(
                            (b) =>
                              !city ||
                              b.city.toLowerCase() === city.toLowerCase()
                          )
                          .map((b) => (
                            <option
                              key={`${b.city}-${b.area}-${b.type}`}
                              value={b.area}
                            />
                          ))}
                      </datalist>
                    </div>

                    <div>
                      <label htmlFor="td-property-type" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        Property Type
                      </label>
                      <select
                        id="td-property-type"
                        value={propertyType}
                        onChange={(e) => {
                          setPropertyType(e.target.value);
                          clearPendingRun();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-white text-base sm:text-sm font-mono outline-none focus:border-[#D4AF37]"
                      >
                        <option value="Apartment">Apartment</option>
                        <option value="Villa">Villa</option>
                        <option value="Commercial">Commercial</option>
                        <option value="Office">Office</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="td-area-sqm" className="text-xs font-mono text-zinc-400 block mb-1 uppercase">
                        Size (sqm)
                      </label>
                      <div className="flex items-center rounded-xl bg-white/[0.04] border border-white/10 focus-within:border-[#D4AF37] px-3">
                        <input
                          id="td-area-sqm"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={areaSqmDraft}
                          onChange={(e) => {
                            const clean = sanitizeEnglishDecimal(e.target.value, true);
                            setAreaSqmDraft(clean);
                            setAreaSqm(Math.max(0, parseEnglishNumber(clean, 0)));
                            clearPendingRun();
                          }}
                          onBlur={() => setAreaSqmDraft(areaSqm > 0 ? String(areaSqm) : '')}
                          placeholder="e.g. 120"
                          className="w-full py-2.5 bg-transparent text-white font-mono text-base sm:text-sm outline-none"
                        />
                        <span className="text-[11px] font-mono text-zinc-400 ml-1.5">m²</span>
                      </div>
                    </div>
                  </div>

                  {/* Typed English Number Inputs: Acquisition Valuation ($) & Gross Monthly Rent ($/mo) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="td-price-usd" className="text-xs font-mono text-zinc-300 block">
                        Acquisition Valuation ($)
                      </label>
                      <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                        <span className="text-xs font-mono text-[#D4AF37] mr-2">$</span>
                        <input
                          id="td-price-usd"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={formatUsdInputDisplay(priceUSD)}
                          onChange={(e) => {
                            const num = Math.max(0, Math.round(parseEnglishNumber(e.target.value, 0)));
                            setPriceUSD(num);
                            clearPendingRun();
                          }}
                          onPaste={(e) => {
                            e.preventDefault();
                            const text = e.clipboardData?.getData('text') || '';
                            const num = Math.max(0, Math.round(parseEnglishNumber(text, 0)));
                            setPriceUSD(num);
                            clearPendingRun();
                          }}
                          className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none"
                        />
                        <span className="text-[11px] font-mono text-zinc-400 ml-2">USD</span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        USD Valuation: {formatPrice(priceUSD, 'USD')}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="td-rent-usd" className="text-xs font-mono text-zinc-300 block">
                        Gross Monthly Rent ($/mo)
                      </label>
                      <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-emerald-400 px-3">
                        <span className="text-xs font-mono text-emerald-400 mr-2">$</span>
                        <input
                          id="td-rent-usd"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={formatUsdInputDisplay(rentUSD)}
                          onChange={(e) => {
                            const num = Math.max(0, Math.round(parseEnglishNumber(e.target.value, 0)));
                            setRentUSD(num);
                            clearPendingRun();
                          }}
                          onPaste={(e) => {
                            e.preventDefault();
                            const text = e.clipboardData?.getData('text') || '';
                            const num = Math.max(0, Math.round(parseEnglishNumber(text, 0)));
                            setRentUSD(num);
                            clearPendingRun();
                          }}
                          className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none"
                        />
                        <span className="text-[11px] font-mono text-zinc-400 ml-2">$/mo</span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        Monthly Rent: {formatPrice(rentUSD, 'USD')} / mo
                      </div>
                    </div>
                  </div>

                  {/* Typed English Number Inputs: Equity Down (%), Mortgage Rate (%), OPEX & HOA (%) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
                      <label htmlFor="td-down-pct" className="text-xs font-mono text-zinc-300 block">
                        Equity Down (%)
                      </label>
                      <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-2.5">
                        <input
                          id="td-down-pct"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={downDraft}
                          onChange={(e) => {
                            const clean = sanitizeEnglishDecimal(e.target.value, true);
                            setDownDraft(clean);
                            setDownPaymentPct(Math.max(0, Math.min(100, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          onBlur={() => setDownDraft(String(downPaymentPct))}
                          onPaste={(e) => {
                            e.preventDefault();
                            const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                            setDownDraft(clean);
                            setDownPaymentPct(Math.max(0, Math.min(100, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                        />
                        <span className="text-xs font-mono text-zinc-400">%</span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
                      <label htmlFor="td-rate-pct" className="text-xs font-mono text-zinc-300 block">
                        Mortgage Rate (%)
                      </label>
                      <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-purple-400 px-2.5">
                        <input
                          id="td-rate-pct"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={rateDraft}
                          onChange={(e) => {
                            const clean = sanitizeEnglishDecimal(e.target.value, true);
                            setRateDraft(clean);
                            setInterestRatePct(Math.max(0, Math.min(30, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          onBlur={() => setRateDraft(String(interestRatePct))}
                          onPaste={(e) => {
                            e.preventDefault();
                            const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                            setRateDraft(clean);
                            setInterestRatePct(Math.max(0, Math.min(30, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                        />
                        <span className="text-xs font-mono text-zinc-400">%</span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
                      <label htmlFor="td-opex-pct" className="text-xs font-mono text-zinc-300 block">
                        Base OPEX (%)
                      </label>
                      <div className="flex items-center rounded-lg bg-black/50 border border-white/15 focus-within:border-cyan-400 px-2.5">
                        <input
                          id="td-opex-pct"
                          type="text"
                          data-numeric="true"
                          lang="en"
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          style={EN_INPUT_STYLE}
                          value={opexDraft}
                          onChange={(e) => {
                            const clean = sanitizeEnglishDecimal(e.target.value, true);
                            setOpexDraft(clean);
                            setOperatingExpensePct(Math.max(0, Math.min(99, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          onBlur={() => setOpexDraft(String(operatingExpensePct))}
                          onPaste={(e) => {
                            e.preventDefault();
                            const clean = sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true);
                            setOpexDraft(clean);
                            setOperatingExpensePct(Math.max(0, Math.min(99, parseEnglishNumber(clean, 0))));
                            clearPendingRun();
                          }}
                          className="w-full py-2 bg-transparent text-white font-mono text-sm outline-none"
                        />
                        <span className="text-xs font-mono text-zinc-400">%</span>
                      </div>
                    </div>
                  </div>

                  {/* Collapsible Advanced Financing, Expense Waterfall & Exit Assumptions */}
                  <div className="rounded-xl border border-white/10 bg-white/[0.015] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedInputs((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-mono text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <span className="font-semibold text-[#D4AF37]">
                        Advanced Financing, Itemized OPEX/HOA &amp; Exit Assumptions (15 Inputs)
                      </span>
                      <ChevronDown className={`w-4 h-4 transition-transform ${showAdvancedInputs ? 'rotate-180' : ''}`} />
                    </button>

                    {showAdvancedInputs && (
                      <div className="p-3.5 pt-1 border-t border-white/[0.06] space-y-3">
                        <div className="text-[10px] font-mono text-zinc-400 leading-relaxed">
                          Base OPEX (%) covers general utilities, repairs &amp; leasing. Set Base OPEX to 0% if entering all expenses individually below to prevent double-counting.
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] font-mono">
                          <div className="space-y-1">
                            <label htmlFor="td-loan-term" className="text-zinc-400 block">Loan Term (yrs)</label>
                            <input
                              id="td-loan-term"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="numeric"
                              style={EN_INPUT_STYLE}
                              value={loanTermDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setLoanTermDraft(clean);
                                setLoanTermYears(Math.max(1, Math.min(40, Math.round(parseEnglishNumber(clean, 25)))));
                                clearPendingRun();
                              }}
                              onBlur={() => setLoanTermDraft(String(loanTermYears))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-amort-yrs" className="text-zinc-400 block">Amortization (yrs)</label>
                            <input
                              id="td-amort-yrs"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="numeric"
                              style={EN_INPUT_STYLE}
                              value={amortDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setAmortDraft(clean);
                                setAmortizationYears(Math.max(1, Math.min(40, Math.round(parseEnglishNumber(clean, 25)))));
                                clearPendingRun();
                              }}
                              onBlur={() => setAmortDraft(String(amortizationYears))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-vac-pct" className="text-zinc-400 block">Vacancy (%)</label>
                            <input
                              id="td-vac-pct"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={vacancyDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setVacancyDraft(clean);
                                setVacancyRatePct(Math.max(0, Math.min(95, parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setVacancyDraft(String(vacancyRatePct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-mgmt-pct" className="text-zinc-400 block">Management (%)</label>
                            <input
                              id="td-mgmt-pct"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={mgmtDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setMgmtDraft(clean);
                                setManagementPct(Math.max(0, Math.min(50, parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setMgmtDraft(String(managementPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-proptax-usd" className="text-zinc-400 block">Property Tax ($/yr)</label>
                            <input
                              id="td-proptax-usd"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={propTaxDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setPropTaxDraft(clean);
                                setPropertyTaxUSD(Math.max(0, Math.round(parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setPropTaxDraft(String(propertyTaxUSD))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-ins-usd" className="text-zinc-400 block">Insurance ($/yr)</label>
                            <input
                              id="td-ins-usd"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={insuranceDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setInsuranceDraft(clean);
                                setInsuranceUSD(Math.max(0, Math.round(parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setInsuranceDraft(String(insuranceUSD))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-maint-usd" className="text-zinc-400 block">Maint. Reserve ($/yr)</label>
                            <input
                              id="td-maint-usd"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={maintDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setMaintDraft(clean);
                                setMaintenanceReserveUSD(Math.max(0, Math.round(parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setMaintDraft(String(maintenanceReserveUSD))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-hoa-usd" className="text-zinc-400 block">HOA Fees ($/yr)</label>
                            <input
                              id="td-hoa-usd"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={hoaDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, false);
                                setHoaDraft(clean);
                                setHoaUSD(Math.max(0, Math.round(parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setHoaDraft(String(hoaUSD))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-closing-pct" className="text-zinc-400 block">Closing Costs (%)</label>
                            <input
                              id="td-closing-pct"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={closingDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setClosingDraft(clean);
                                setClosingCostsPct(Math.max(0, Math.min(25, parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setClosingDraft(String(closingCostsPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-rent-growth" className="text-zinc-400 block">Rent Growth (%/yr)</label>
                            <input
                              id="td-rent-growth"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={rentGrowthDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setRentGrowthDraft(clean);
                                setRentGrowthPct(Math.max(-20, Math.min(30, parseEnglishNumber(clean, 3))));
                                clearPendingRun();
                              }}
                              onBlur={() => setRentGrowthDraft(String(rentGrowthPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-exp-growth" className="text-zinc-400 block">Expense Growth (%)</label>
                            <input
                              id="td-exp-growth"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={expGrowthDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setExpGrowthDraft(clean);
                                setExpenseGrowthPct(Math.max(-10, Math.min(30, parseEnglishNumber(clean, 2.5))));
                                clearPendingRun();
                              }}
                              onBlur={() => setExpGrowthDraft(String(expenseGrowthPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-apprec-pct" className="text-zinc-400 block">Appreciation (%/yr)</label>
                            <input
                              id="td-apprec-pct"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={apprecDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setApprecDraft(clean);
                                setAppreciationPct(Math.max(-50, Math.min(30, parseEnglishNumber(clean, 3))));
                                clearPendingRun();
                              }}
                              onBlur={() => setApprecDraft(String(appreciationPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-exit-cap" className="text-zinc-400 block">Exit Cap % (0=Apprec)</label>
                            <input
                              id="td-exit-cap"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={exitCapDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setExitCapDraft(clean);
                                setExitCapRatePct(Math.max(0, Math.min(40, parseEnglishNumber(clean, 0))));
                                clearPendingRun();
                              }}
                              onBlur={() => setExitCapDraft(String(exitCapRatePct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="td-sell-pct" className="text-zinc-400 block">Selling Costs (%)</label>
                            <input
                              id="td-sell-pct"
                              type="text"
                              lang="en"
                              dir="ltr"
                              inputMode="decimal"
                              style={EN_INPUT_STYLE}
                              value={sellingDraft}
                              onChange={(e) => {
                                const clean = sanitizeEnglishDecimal(e.target.value, true);
                                setSellingDraft(clean);
                                setSellingCostsPct(Math.max(0, Math.min(20, parseEnglishNumber(clean, 3))));
                                clearPendingRun();
                              }}
                              onBlur={() => setSellingDraft(String(sellingCostsPct))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                            />
                          </div>

                          <div className="col-span-2 flex items-end pb-1">
                            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={noExitValue}
                                onChange={(e) => {
                                  setNoExitValue(e.target.checked);
                                  clearPendingRun();
                                }}
                                className="accent-[#D4AF37] w-4 h-4"
                              />
                              <span>Hold Without Exit Sale (No Exit Value)</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  </fieldset>

                  {/* Pre-Run Input Sanity / Outlier Warnings */}
                  {preRunWarnings.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs font-mono text-amber-200 space-y-1">
                      <div className="font-bold text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Validation Alert (Check Inputs Before Running):</span>
                      </div>
                      {preRunWarnings.map((w, idx) => (
                        <div key={idx} className="text-[11px] leading-snug">• {w}</div>
                      ))}
                    </div>
                  )}

                  {/* Main Action Buttons + Live Remaining Credits Counter */}
                  <div className="pt-3 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <motion.button
                        type="button"
                        whileHover={isAnalyzingApi || isAccountLocked ? undefined : { scale: 1.02 }}
                        whileTap={isAnalyzingApi || isAccountLocked ? undefined : { scale: 0.99 }}
                        transition={{ duration: 0.15 }}
                        onClick={handleRunAnalysis}
                        disabled={isAnalyzingApi || isAccountLocked}
                        className={`flex-1 py-3.5 px-4 rounded-xl text-xs font-bold font-mono tracking-wider uppercase transition flex items-center justify-center gap-2 shadow-lg ${
                          isAccountLocked
                            ? 'bg-zinc-800 text-zinc-400 border border-zinc-700 cursor-not-allowed'
                            : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.35)]'
                        }`}
                      >
                        {isAccountLocked ? (
                          <>
                            <Lock className="w-4 h-4 text-amber-400" />
                            <span>{lockReasonKind === 'expired' ? 'Plan Expired - Renew' : 'No analyses left. Renew / Upgrade.'}</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>{isAnalyzingApi ? 'RUNNING ANALYSIS...' : 'RUN ANALYSIS (-1 CREDIT)'}</span>
                          </>
                        )}
                      </motion.button>

                      <div
                        className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono font-bold text-center shrink-0 ${
                          isAccountLocked
                            ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                            : 'bg-[#D4AF37]/10 border-[#D4AF37]/30 text-[#D4AF37]'
                        }`}
                      >
                        {isAccountLocked
                          ? '0 analyses left'
                          : analysesLeftStr}
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveAnalysis}
                        disabled={!hasRunAnalysis || !runResult || isAccountLocked}
                        className={`py-3.5 px-5 rounded-xl border font-bold text-xs font-mono uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                          !hasRunAnalysis || !runResult || isAccountLocked
                            ? 'bg-white/[0.02] border-white/5 text-zinc-600 cursor-not-allowed'
                            : !canSaveProperty || savedAnalyses.length >= maxSaved
                            ? 'bg-amber-500/10 border-amber-500/40 text-amber-300 cursor-pointer'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-white cursor-pointer'
                        }`}
                      >
                        {canSaveProperty && savedAnalyses.length < maxSaved ? (
                          <BookmarkCheck className="w-4 h-4 text-[#D4AF37]" />
                        ) : (
                          <Lock className="w-4 h-4 text-amber-400" />
                        )}
                        <span>
                          {`SAVE TO MY ANALYSES (${savedAnalyses.length}/${maxSaved})`}
                        </span>
                      </button>
                    </div>
                    {analysisSyncNote && !analysisError && (
                      <div className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/25 text-[#F3E5AB] text-[11px] font-mono flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] animate-pulse shrink-0" />
                        <span>{analysisSyncNote}</span>
                      </div>
                    )}
                    {analysisError && (
                      <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-100 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
                        <span className="break-all leading-relaxed">{analysisError}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(analysisError).catch(() => {});
                            setCopiedAnalysisError(true);
                            window.setTimeout(() => setCopiedAnalysisError(false), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-[11px] shrink-0 cursor-pointer transition"
                        >
                          {copiedAnalysisError ? 'Copied!' : 'Copy Error'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Authoritative Backend Underwriting Output */}
                <div className="lg:col-span-5 glass-panel p-6 space-y-5 border border-[#D4AF37]/30 shadow-[0_0_35px_rgba(212,175,55,0.08)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${hasRunAnalysis && runResult ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                      <h3 className="text-sm font-mono font-bold uppercase text-white">Underwriting Model</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                        hasRunAnalysis && runResult
                          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                          : 'text-amber-400 bg-amber-500/10 border-amber-500/20'
                      }`}>
                        {hasRunAnalysis && runResult ? 'SERVER RUN' : 'AWAITING RUN'}
                      </span>
                      {hasRunAnalysis && runResult && (
                        <button
                          type="button"
                          disabled={isClearingTool === 'analysis'}
                          onClick={() => handleClearLastResult('analysis')}
                          className="text-[10px] font-mono px-2 py-0.5 rounded border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                        >
                          {isClearingTool === 'analysis' ? 'Clearing...' : 'Clear Last Result'}
                        </button>
                      )}
                    </div>
                  </div>
                  {hasRunAnalysis && runResult && (
                    <div className="px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.07] text-[11px] font-mono text-[#D4AF37]">
                      Last Result - {formatLastResultTimestamp(analysisCreatedAt || runResult.analyzedAt)} - {runResult.inputs?.city || city}
                    </div>
                  )}

                  {!hasRunAnalysis || !runResult ? (
                    <>
                      <div className="p-5 rounded-2xl border border-dashed border-white/15 bg-white/[0.015] text-center space-y-2">
                        <div className="w-10 h-10 rounded-full bg-white/[0.04] border border-white/10 mx-auto flex items-center justify-center text-[#D4AF37]">
                          <Calculator className="w-5 h-5" />
                        </div>
                        <div className="text-sm font-mono font-bold text-white">
                          Enter inputs and click RUN ANALYSIS
                        </div>
                        <p className="text-xs font-mono text-zinc-400 max-w-sm mx-auto leading-relaxed">
                          Editing inputs pauses calculation. Click <strong className="text-[#D4AF37]">RUN ANALYSIS (-1 CREDIT)</strong> to generate results.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                          <div className="text-[10px] font-mono uppercase text-zinc-400">Unlevered Cap Rate</div>
                          <div className="text-2xl font-black font-mono text-zinc-500 mt-1">--</div>
                          <div className="text-[9px] text-zinc-500 font-mono mt-0.5">NOI / Purchase Price</div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                          <div className="text-[10px] font-mono uppercase text-zinc-400">Cash-on-Cash Return</div>
                          <div className="text-2xl font-black font-mono text-zinc-500 mt-1">--</div>
                          <div className="text-[9px] text-zinc-500 font-mono mt-0.5">Net Cash / Equity</div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                          <div className="text-[10px] font-mono uppercase text-zinc-400">5-Year Equity IRR</div>
                          <div className="text-2xl font-black font-mono text-zinc-500 mt-1">--</div>
                          <div className="text-[9px] text-zinc-500 font-mono mt-0.5">DSCR: --</div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                          <div className="text-[10px] font-mono uppercase text-zinc-400">Monthly Net Cashflow</div>
                          <div className="text-2xl font-black font-mono text-zinc-500 mt-1">--</div>
                          <div className="text-[9px] text-zinc-500 font-mono mt-0.5">Net After Debt Service</div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => showToast('Run analysis first')}
                          className="w-full py-2.5 px-4 rounded-xl text-xs font-mono font-semibold bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border border-white/10 cursor-pointer flex items-center justify-center gap-2 transition"
                        >
                          <Download className="w-3.5 h-3.5 text-zinc-400" />
                          <span>EXPORT PDF (Run analysis first)</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {(runResult.warnings?.length ?? 0) > 0 && (
                        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs font-mono text-amber-200 space-y-1">
                          <div className="font-bold text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Underwriting Sanity Warnings:</span>
                          </div>
                          {runResult.warnings!.map((w, idx) => (
                            <div key={idx} className="text-[11px] leading-snug">• {w}</div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-help">
                              <div className="text-[10px] font-mono uppercase text-zinc-400">Unlevered Cap Rate</div>
                              <div
                                className={`font-black font-mono mt-1 ${
                                  runResult.capRate !== null && runResult.capRate <= 25 && runResult.capRate >= 0
                                    ? 'text-2xl text-[#D4AF37]'
                                    : 'text-sm text-amber-300'
                                }`}
                              >
                                {runResult.capRate !== null ? (
                                  runResult.capRate > 25 || runResult.capRate < 0 ? (
                                    <span>Check inputs</span>
                                  ) : (
                                    <CountUpNumber value={runResult.capRate} decimals={2} suffix="%" />
                                  )
                                ) : (
                                  <span>Not available</span>
                                )}
                              </div>
                              <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                                {runResult.capRate === null
                                  ? `Not available: ${runResult.capRateReason || 'Invalid inputs'}`
                                  : runResult.capRate > 25 || runResult.capRate < 0
                                  ? `Calculated ${runResult.capRate}% > 25% — verify Purchase Price vs Rent`
                                  : runResult.netOperatingIncomeUSD !== null
                                  ? `NOI: ${formatPrice(runResult.netOperatingIncomeUSD, currentCurrency)}/yr`
                                  : `NOI: Not available (${runResult.noiReason || 'Invalid inputs'})`}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>Net Operating Income divided by Purchase Price</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-help">
                              <div className="text-[10px] font-mono uppercase text-zinc-400">Cash-on-Cash Return</div>
                              <div
                                className={`font-black font-mono mt-1 ${
                                  runResult.cashOnCash === null
                                    ? 'text-sm text-amber-300'
                                    : runResult.cashOnCash >= 0
                                    ? 'text-2xl text-emerald-400'
                                    : 'text-2xl text-rose-400'
                                }`}
                              >
                                {runResult.cashOnCash !== null ? (
                                  <CountUpNumber value={runResult.cashOnCash} decimals={2} suffix="%" />
                                ) : (
                                  <span>Not available</span>
                                )}
                              </div>
                              <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                                {runResult.cashOnCash === null
                                  ? `Not available: ${runResult.cashOnCashReason || 'Invalid equity basis'}`
                                  : `Equity: ${formatPrice(runResult.totalEquityInvestedUSD ?? runResult.downPaymentUSD, currentCurrency)}`}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>Annual pre-tax cashflow divided by total cash equity invested</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-help">
                              <div className="text-[10px] font-mono uppercase text-zinc-400">5-Year Equity IRR</div>
                              <div className={`font-black font-mono mt-1 ${runResult.irr5Yr !== null ? 'text-2xl text-purple-400' : 'text-sm text-amber-300'}`}>
                                {runResult.irr5Yr !== null ? (
                                  <CountUpNumber
                                    value={Number(runResult.irr5Yr)}
                                    decimals={1}
                                    suffix="%"
                                  />
                                ) : (
                                  <span>Not available</span>
                                )}
                              </div>
                              <div className="text-[9px] text-zinc-400 font-mono mt-0.5">
                                {runResult.irr5Yr === null && runResult.irrError
                                  ? `Not available: ${runResult.irrError}`
                                  : runResult.dscr
                                  ? `DSCR: ${runResult.dscr}x`
                                  : `DSCR: Not available (${runResult.dscrReason || 'No debt'})`}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>Real 5-Year DCF Internal Rate of Return &amp; Debt Service Coverage Ratio</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-help">
                              <div className="text-[10px] font-mono uppercase text-zinc-400">Monthly Net Cashflow</div>
                              <div
                                className={`font-black font-mono mt-1 ${
                                  runResult.monthlyCashflowUSD === null
                                    ? 'text-sm text-amber-300'
                                    : runResult.monthlyCashflowUSD >= 0
                                    ? 'text-2xl text-emerald-400'
                                    : 'text-2xl text-rose-400'
                                }`}
                              >
                                {runResult.monthlyCashflowUSD !== null ? (
                                  <CountUpNumber
                                    value={Math.round(runResult.monthlyCashflowUSD)}
                                    prefix={runResult.monthlyCashflowUSD < 0 ? '-$' : '$'}
                                    formatLocale
                                  />
                                ) : (
                                  <span>Not available</span>
                                )}
                              </div>
                              <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                                {runResult.monthlyCashflowUSD === null
                                  ? `Not available: ${runResult.monthlyCashflowReason || 'Invalid inputs'}`
                                  : `Debt/yr: ${formatPrice(runResult.annualDebtServiceUSD ?? 0, currentCurrency)}`}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>Monthly Net Operating Income minus Debt Service</TooltipContent>
                        </Tooltip>
                      </div>

                      <AnalysisPowerSuite
                        snapshot={{
                          propertyName: propertyName || city || 'Property Analysis',
                          city: city || 'Dubai',
                          country: selectedCountry !== 'All' ? selectedCountry : undefined,
                          priceUSD: Number(priceUSD || 0),
                          monthlyRentUSD: Number(rentUSD || 0),
                          downPaymentPct: Number(downPaymentPct || 25),
                          interestRatePct: Number(interestRatePct || 5.25),
                          capRate: runResult.capRate ?? null,
                          cashOnCash: runResult.cashOnCash ?? null,
                          irr5Yr: runResult.irr5Yr ?? null,
                          dscr: runResult.dscr !== null && Number.isFinite(Number(runResult.dscr)) ? Number(runResult.dscr) : null,
                          monthlyCashflowUSD: runResult.monthlyCashflowUSD ?? null,
                          noiUSD: runResult.netOperatingIncomeUSD ?? null,
                          sourceDate: BENCHMARK_SOURCE_DATE,
                        }}
                        savedList={savedAnalyses.map((item) => ({
                          id: item.id,
                          propertyName: item.property,
                          city: item.city,
                          priceUSD: item.price,
                          capRate: item.capRate ?? null,
                          cashOnCash: item.cashOnCash ?? null,
                          irr5Yr: item.irr ?? null,
                          dscr: item.dscr !== null && Number.isFinite(Number(item.dscr)) ? Number(item.dscr) : null,
                          monthlyCashflowUSD: item.monthlyCashflow ?? null,
                        }))}
                        userEmail={user?.email}
                        lang={lang}
                      />

                      {/* Full Itemized NOI Breakdown Waterfall */}
                      {(() => {
                        const nb = runResult.noiBreakdown;
                        if (!nb) {
                          return (
                            <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.08] text-[11px] font-mono text-amber-300">
                              Annual NOI Breakdown Waterfall: Not available ({runResult.noiReason || 'Invalid inputs'})
                            </div>
                          );
                        }
                        return (
                          <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.08] space-y-1.5 text-[11px] font-mono">
                            <div className="text-[10px] uppercase text-[#D4AF37] font-bold pb-1 border-b border-white/[0.06]">
                              Annual NOI Breakdown Waterfall
                            </div>
                            <div className="flex justify-between text-zinc-200">
                              <span>Gross Scheduled Rent</span>
                              <span>{formatPrice(nb.grossRentAnnualUSD, currentCurrency)}</span>
                            </div>
                            <div className="flex justify-between text-rose-400">
                              <span>- Vacancy ({runResult.inputs?.vacancyRatePct ?? 0}%)</span>
                              <span>-{formatPrice(nb.vacancyLossUSD, currentCurrency)}</span>
                            </div>
                            <div className="flex justify-between text-rose-400">
                              <span>- Base OPEX ({runResult.inputs?.operatingExpensePct ?? 15}%)</span>
                              <span>-{formatPrice(nb.baseOpexUSD, currentCurrency)}</span>
                            </div>
                            {nb.managementFeeUSD > 0 && (
                              <div className="flex justify-between text-rose-400">
                                <span>- Management ({runResult.inputs?.managementPct ?? 0}%)</span>
                                <span>-{formatPrice(nb.managementFeeUSD, currentCurrency)}</span>
                              </div>
                            )}
                            {nb.propertyTaxUSD > 0 && (
                              <div className="flex justify-between text-rose-400">
                                <span>- Property Tax</span>
                                <span>-{formatPrice(nb.propertyTaxUSD, currentCurrency)}</span>
                              </div>
                            )}
                            {nb.insuranceUSD > 0 && (
                              <div className="flex justify-between text-rose-400">
                                <span>- Insurance</span>
                                <span>-{formatPrice(nb.insuranceUSD, currentCurrency)}</span>
                              </div>
                            )}
                            {nb.maintenanceReserveUSD > 0 && (
                              <div className="flex justify-between text-rose-400">
                                <span>- Maintenance Reserve</span>
                                <span>-{formatPrice(nb.maintenanceReserveUSD, currentCurrency)}</span>
                              </div>
                            )}
                            {nb.hoaUSD > 0 && (
                              <div className="flex justify-between text-rose-400">
                                <span>- HOA / Service Fees</span>
                                <span>-{formatPrice(nb.hoaUSD, currentCurrency)}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-emerald-400 font-bold pt-1.5 border-t border-white/10 text-xs">
                              <span>= Net Operating Income (NOI)</span>
                              <span>{formatPrice(nb.noiUSD, currentCurrency)}</span>
                            </div>
                            <div className="text-[9px] text-zinc-500 pt-1 leading-relaxed">
                              OPEX includes utilities, routine repairs, turnover &amp; admin (via Base OPEX % or itemized fields). HOA covers condo/strata community charges.
                            </div>
                          </div>
                        );
                      })()}

                      {/* Honest Market Data Status + AI Analyst Opinion + Bilingual Disclaimer */}
                      <div className="space-y-3 pt-1">
                        <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10 text-[11px] font-mono space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400 uppercase font-semibold">Market Data Status</span>
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                runResult.marketData?.available
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {runResult.marketData?.available ? 'LIVE MACRO' : 'INPUTS ONLY'}
                            </span>
                          </div>
                          {runResult.marketData?.available ? (
                            <div className="text-zinc-300 leading-relaxed">
                              Source: {runResult.marketData.source} | Updated: {runResult.marketData.timestamp || 'N/A'}
                              {runResult.marketData.cached ? ' (24h Cache)' : ''}
                            </div>
                          ) : (
                            <div className="text-amber-300 leading-relaxed">
                              Market data not available for this city - analysis based on your inputs only
                            </div>
                          )}
                        </div>

                        {/* City Benchmark Comparison Card + Freshness & Sensitivity Buffer */}
                        {(() => {
                          const cityCmp =
                            runResult.cityBenchmarkComparison ??
                            compareWithCityBenchmark({
                              city: runResult.inputs.city,
                              country: selectedCityEntry?.country || selectedCountry,
                              userCapRate: runResult.capRate,
                              userGrossYield: runResult.grossYieldPct,
                            });
                          const compText = runResult.comparison || (cityCmp.available ? cityCmp.comparisonText : cityCmp.message);
                          const cityFreshness =
                            runResult.freshness ||
                            (cityCmp.available && cityCmp.freshness
                              ? cityCmp.freshness
                              : computeBenchmarkFreshness(
                                  cityCmp.available ? cityCmp.lastUpdated || cityCmp.sourceDate : BENCHMARK_SOURCE_DATE
                                ));
                          const sensBuffer =
                            runResult.sensitivityBuffer ||
                            computeSensitivityBuffer({
                              priceUSD: runResult.inputs.priceUSD,
                              rentUSD: runResult.inputs.rentUSD,
                              downPaymentPct: runResult.inputs.downPaymentPct,
                              interestRatePct: runResult.inputs.interestRatePct,
                              operatingExpensePct: runResult.inputs.operatingExpensePct,
                              vacancyRatePct: runResult.inputs.vacancyRatePct ?? vacancyRatePct,
                              loanTermYears: runResult.inputs.loanTermYears ?? loanTermYears,
                            });
                          return (
                            <div className="space-y-3">
                              <div className="p-3 rounded-xl bg-[#D4AF37]/[0.05] border border-[#D4AF37]/30 text-[11px] font-mono space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[#D4AF37] uppercase font-bold">
                                    City Market Benchmark Comparison
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {cityCmp.available ? (
                                      <span
                                        className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                          cityFreshness.color === 'green'
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                            : cityFreshness.color === 'amber'
                                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                            : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                        }`}
                                      >
                                        {cityFreshness.badgeLabel}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded border text-[10px] font-bold bg-amber-500/10 text-amber-300 border-amber-500/30">
                                        NO CITY BENCHMARK
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className={cityCmp.available ? 'text-white font-semibold leading-relaxed' : 'text-amber-300 leading-relaxed'}>
                                  {compText}
                                </div>
                                {cityCmp.available && (
                                  <div className="text-[10px] text-zinc-300">
                                    Benchmark: {cityCmp.city} - Source: {cityCmp.sourceName}, Updated:{' '}
                                    {cityCmp.lastUpdated || cityCmp.sourceDate}, Confidence:{' '}
                                    {cityCmp.confidence || 'Verified'}
                                  </div>
                                )}
                                {cityCmp.available && cityFreshness.blockBuy && (
                                  <div className="p-2 rounded bg-rose-950/60 border border-rose-500/40 text-[10px] text-rose-200">
                                    Stale benchmark notice: Buy recommendations are locked to NEEDS_REVIEW until benchmarks are refreshed or verified locally.
                                  </div>
                                )}
                              </div>

                              {/* Sensitivity Buffer (+/- 10% Price, +/- 1% Yield, +/- 0.5% Cap) */}
                              <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10 text-[11px] font-mono space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-zinc-200 uppercase font-bold">
                                    Sensitivity Buffer (+/- 10% Price)
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                      sensBuffer.isMarginal
                                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                    }`}
                                  >
                                    {sensBuffer.verdictLabel}
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
                                  <div className="p-2 rounded-lg bg-black/40 border border-white/[0.06]">
                                    <div className="text-zinc-400">Price Range (+/-10%)</div>
                                    <div className="font-bold text-white mt-0.5 tabular-nums">
                                      {formatPrice(sensBuffer.priceRange.minus10USD, currentCurrency, { compact: true })} -{' '}
                                      {formatPrice(sensBuffer.priceRange.plus10USD, currentCurrency, { compact: true })}
                                    </div>
                                  </div>
                                  <div className="p-2 rounded-lg bg-black/40 border border-white/[0.06]">
                                    <div className="text-zinc-400">Yield (+/-1%)</div>
                                    <div className="font-bold text-[#D4AF37] mt-0.5 tabular-nums">
                                      {sensBuffer.yieldRange.minus1Pct !== null
                                        ? `${sensBuffer.yieldRange.minus1Pct.toFixed(2)}% - ${sensBuffer.yieldRange.plus1Pct?.toFixed(2)}%`
                                        : '--'}
                                    </div>
                                  </div>
                                  <div className="p-2 rounded-lg bg-black/40 border border-white/[0.06]">
                                    <div className="text-zinc-400">Cap Rate (+/-0.5%)</div>
                                    <div className="font-bold text-emerald-400 mt-0.5 tabular-nums">
                                      {sensBuffer.capRateRange.minus05Pct !== null
                                        ? `${sensBuffer.capRateRange.minus05Pct.toFixed(2)}% - ${sensBuffer.capRateRange.plus05Pct?.toFixed(2)}%`
                                        : '--'}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Curated Area Benchmark Comparison */}
                        <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10 text-[11px] font-mono space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-300 uppercase font-semibold">
                              Area Benchmark Comparison
                            </span>
                            {runResult.benchmarkComparison?.available ? (
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                  runResult.benchmarkComparison.verdict === 'Above'
                                    ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                                    : runResult.benchmarkComparison.verdict === 'Below'
                                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                    : 'bg-[#D4AF37]/10 text-[#D4AF37] border-[#D4AF37]/30'
                                }`}
                              >
                                {runResult.benchmarkComparison.verdict || 'CURATED BENCHMARK'}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded border text-[10px] font-bold bg-amber-500/10 text-amber-300 border-amber-500/30">
                                NO BENCHMARK
                              </span>
                            )}
                          </div>

                          {runResult.benchmarkComparison?.available ? (
                            <div className="space-y-1.5 text-zinc-200">
                              <div className="text-[10px] text-zinc-400">
                                {runResult.benchmarkComparison.city} &bull; {runResult.benchmarkComparison.area} ({runResult.benchmarkComparison.type})
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="p-2 rounded-lg bg-black/40 border border-white/[0.06]">
                                  <div className="text-[9px] text-zinc-400 uppercase">User Price vs Benchmark Avg</div>
                                  <div className="font-bold text-white mt-0.5">
                                    {runResult.benchmarkComparison.userPricePerSqm !== null
                                      ? `$${runResult.benchmarkComparison.userPricePerSqm.toLocaleString('en-US')}/m² vs $${runResult.benchmarkComparison.benchmarkAvgPricePerSqm.toLocaleString('en-US')}/m²`
                                      : `Benchmark: $${runResult.benchmarkComparison.benchmarkAvgPricePerSqm.toLocaleString('en-US')}/m²`}
                                  </div>
                                </div>
                                <div className="p-2 rounded-lg bg-black/40 border border-white/[0.06]">
                                  <div className="text-[9px] text-zinc-400 uppercase">Difference % / Verdict</div>
                                  <div className="font-bold text-[#D4AF37] mt-0.5">
                                    {runResult.benchmarkComparison.differencePct !== null
                                      ? `${runResult.benchmarkComparison.differencePct >= 0 ? '+' : ''}${runResult.benchmarkComparison.differencePct.toFixed(1)}% (${runResult.benchmarkComparison.verdict})`
                                      : 'Enter Size (sqm) to compare $/m²'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-300">
                                <span>
                                  Avg Rent Yield: {runResult.benchmarkComparison.benchmarkAvgRentYield.toFixed(2)}%
                                  {runResult.benchmarkComparison.userGrossYieldPct !== null
                                    ? ` (Yours: ${runResult.benchmarkComparison.userGrossYieldPct.toFixed(2)}%)`
                                    : ''}
                                </span>
                                <span>Confidence: {runResult.benchmarkComparison.confidence}</span>
                              </div>
                              <div className="text-[10px] text-zinc-400 leading-relaxed border-t border-white/[0.06] pt-1.5">
                                Source: {runResult.benchmarkComparison.source} | Date: {runResult.benchmarkComparison.lastUpdated} | Curated static reference (NOT live prices or exchange data).
                              </div>
                            </div>
                          ) : (
                            <div className="text-amber-300 leading-relaxed">
                              {runResult.benchmarkComparison?.message || NO_BENCHMARK_MESSAGE}
                            </div>
                          )}
                        </div>

                        {runResult.aiAnalysis && (
                          <div className="p-3 rounded-xl bg-white/[0.025] border border-[#D4AF37]/25 text-[11px] font-mono space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[#D4AF37] uppercase font-bold">AI Analyst Opinion</span>
                              <div className="flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/15 text-white font-bold text-[10px]">
                                  {runResult.aiAnalysis.recommendation}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                    runResult.aiAnalysis.confidence === 'HIGH'
                                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                      : runResult.aiAnalysis.confidence === 'MEDIUM'
                                      ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                                      : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  Confidence: {runResult.aiAnalysis.confidence}
                                </span>
                              </div>
                            </div>
                            <p className="text-zinc-200 leading-relaxed">{runResult.aiAnalysis.summary}</p>
                            {runResult.aiError && (
                              <div className="text-amber-300 text-[10px]">
                                Note: {runResult.aiError} (showing calculated metrics &amp; safe fallback)
                              </div>
                            )}
                            {Array.isArray(runResult.aiAnalysis.warnings) && runResult.aiAnalysis.warnings.length > 0 && (
                              <div className="space-y-0.5 text-amber-300 text-[10px]">
                                {runResult.aiAnalysis.warnings.map((w, idx) => (
                                  <div key={idx}>• {w}</div>
                                ))}
                              </div>
                            )}
                            {Array.isArray(runResult.aiAnalysis.strengths) && runResult.aiAnalysis.strengths.length > 0 && (
                              <div className="space-y-0.5 text-emerald-300 text-[10px]">
                                {runResult.aiAnalysis.strengths.slice(0, 3).map((s, idx) => (
                                  <div key={idx}>+ {s}</div>
                                ))}
                              </div>
                            )}
                            {Array.isArray(runResult.aiAnalysis.risks) && runResult.aiAnalysis.risks.length > 0 && (
                              <div className="space-y-0.5 text-rose-300 text-[10px]">
                                {runResult.aiAnalysis.risks.slice(0, 3).map((rItem, idx) => (
                                  <div key={idx}>- {rItem}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                          <div>
                            Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                            {onOpenLegal ? (
                              <button
                                type="button"
                                onClick={() => onOpenLegal('terms')}
                                className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                              >
                                Terms
                              </button>
                            ) : (
                              'Terms'
                            )}
                            .
                          </div>
                          <div dir="rtl">
                            تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                          </div>
                        </div>
                      </div>

                      {/* PDF Memorandum / Mobile PDF Screen Preview & Binary Download */}
                      <div className="pt-2 space-y-2">
                        {canPdfExport ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={exportingPdfKey !== null}
                              onClick={() => handleExportPDF(runResult.inputs.propertyTitle || propertyName, 'main')}
                              className="w-full min-h-[44px]"
                            >
                              {exportingPdfKey === 'main' ? (
                                <Loader2 className="w-3.5 h-3.5 text-[#D4AF37] animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                              )}
                              <span>
                                {exportingPdfKey === 'main'
                                  ? 'Exporting...'
                                  : canMemorandumPdf
                                  ? 'EXPORT MEMORANDUM PDF'
                                  : license.planKey === 'free'
                                  ? 'EXPORT 1-PAGE FREE PREVIEW PDF'
                                  : 'EXPORT INVESTMENT PDF'}
                              </span>
                            </Button>
                            {canExcelExport ? (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isExportingExcel}
                                onClick={() => handleExportExcel(runResult.inputs.propertyTitle || propertyName)}
                                className="w-full min-h-[44px]"
                              >
                                {isExportingExcel ? (
                                  <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                                <span>{isExportingExcel ? 'Exporting Excel...' : 'EXPORT EXCEL MODEL (.CSV)'}</span>
                              </Button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  showToast('Upgrade to Starter to unlock Excel export.');
                                  onOpenRenewal();
                                }}
                                className="w-full py-2.5 px-4 rounded-xl text-xs font-mono font-semibold bg-white/[0.03] text-amber-300 border border-amber-500/30 hover:border-amber-400/60 transition flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <Lock className="w-3.5 h-3.5 text-amber-400" />
                                <span>EXPORT EXCEL (.CSV) — Upgrade to Starter to unlock</span>
                              </button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => handleOpenMobilePdfScreen(runResult.inputs.propertyTitle || propertyName)}
                              className="w-full border border-white/10 text-zinc-200 hover:border-[#D4AF37]/40"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>PREVIEW SEPARATE MOBILE PDF SCREEN</span>
                            </Button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              showToast('Upgrade to Starter to unlock PDF export.');
                              onOpenRenewal();
                            }}
                            className="w-full py-2.5 px-4 rounded-xl text-xs font-mono font-semibold bg-white/[0.03] text-amber-300 border border-amber-500/30 hover:border-amber-400/60 transition flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5 text-amber-400" />
                            <span>PDF Export — Upgrade to Starter to unlock</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

              </div>

              {/* Split Recharts: Chart 1 (NOI + Net Cashflow) & Chart 2 (IRR % + DSCR x) */}
              {hasRunAnalysis && runResult && (
                <FadeInCard>
                  <Card className="p-5 sm:p-6 border border-[#D4AF37]/25">
                    <CardHeader className="pb-3 flex flex-row items-center justify-between">
                      <CardTitle className="flex items-center gap-2 text-[#D4AF37]">
                        <BarChart3 className="w-4 h-4" />
                        <span>5-Year NOI, Cashflow, IRR (%) &amp; DSCR (x) Trajectory</span>
                      </CardTitle>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {runResult.inputs?.city || city} • 2 Separate Charts
                      </span>
                    </CardHeader>
                    <CardContent>
                      <IrrNoiDscrChart
                        capRate={Number(runResult.capRate) || 0}
                        cashOnCash={Number(runResult.cashOnCash) || 0}
                        irr5Yr={runResult.irr5Yr ?? null}
                        irrError={runResult.irrError ?? null}
                        dscr={runResult.dscr ?? null}
                        netOperatingIncomeUSD={Number(runResult.netOperatingIncomeUSD) || 0}
                        monthlyCashflowUSD={Number(runResult.monthlyCashflowUSD) || 0}
                        annualDebtServiceUSD={Number(runResult.annualDebtServiceUSD) || 0}
                        yearByYear={runResult.yearByYear}
                        currency={currentCurrency}
                      />
                    </CardContent>
                  </Card>
                </FadeInCard>
              )}

              {/* REAL GATED CAPABILITY WORKSPACE (Immediate Unlock / Explicit Locked Cards) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Yield & Sensitivity Matrix (STARTER+) */}
                <div className="glass-panel p-6 space-y-4 border border-white/[0.08]">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2 text-sm font-mono font-bold text-white uppercase">
                      <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
                      <span>Yield &amp; Sensitivity Calculator</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.05] text-zinc-300">
                      STARTER+
                    </span>
                  </div>
                  {!canSensitivity ? (
                    <div className="p-5 rounded-2xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs font-mono text-zinc-300 space-y-1">
                          <div className="font-bold text-white">Upgrade to Starter to unlock</div>
                          <div className="text-zinc-400">
                            Unlock -10% / Base / +10% rent &amp; yield sensitivity matrix modeling, Excel export, and full multi-page PDF without watermark.
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="solidGold"
                        onClick={onOpenRenewal}
                        className="shrink-0"
                      >
                        Upgrade
                      </Button>
                    </div>
                  ) : runResult?.sensitivity ? (
                    <Tabs defaultValue="chart" className="w-full">
                      <TabsList>
                        <TabsTrigger value="chart">Risk Scenario Chart</TabsTrigger>
                        <TabsTrigger value="table">Sensitivity Table</TabsTrigger>
                      </TabsList>
                      <TabsContent value="chart">
                        <RiskScenarioChart
                          mode="sensitivity"
                          sensitivity={runResult.sensitivity}
                        />
                      </TabsContent>
                      <TabsContent value="table">
                        <Table>
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead>Scenario</TableHead>
                              <TableHead>Monthly Rent</TableHead>
                              <TableHead>Cap Rate</TableHead>
                              <TableHead>CoC</TableHead>
                              <TableHead>Cashflow/mo</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {runResult.sensitivity.map((sc) => (
                              <TableRow
                                key={sc.deltaPct}
                                className={sc.deltaPct === 0 ? 'bg-[#D4AF37]/10 text-white font-bold' : 'text-zinc-300'}
                              >
                                <TableCell className="py-2">{sc.deltaPct > 0 ? `+${sc.deltaPct}% Bull` : sc.deltaPct < 0 ? `${sc.deltaPct}% Bear` : 'Base (0%)'}</TableCell>
                                <TableCell className="py-2">{formatPrice(sc.rentUSD, currentCurrency)}</TableCell>
                                <TableCell className="py-2 text-[#D4AF37]">
                                  {sc.capRate !== null ? `${sc.capRate}%` : 'Not available'}
                                </TableCell>
                                <TableCell className="py-2 text-emerald-400">
                                  {sc.cashOnCash !== null ? `${sc.cashOnCash}%` : 'Not available'}
                                </TableCell>
                                <TableCell className="py-2">
                                  {sc.monthlyCashflowUSD !== null
                                    ? formatPrice(sc.monthlyCashflowUSD, currentCurrency)
                                    : 'Not available'}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TabsContent>
                    </Tabs>
                  ) : (
                    <div className="text-xs font-mono text-zinc-400 py-3">
                      Click <strong className="text-[#D4AF37]">RUN ANALYSIS (-1 CREDIT)</strong> above to generate -10% / 0% / +10% sensitivity scenarios.
                    </div>
                  )}
                </div>

                {/* 2. Cross-Border Tax & Visa Matrix Card (STARTER+) */}
                <div className="glass-panel p-6 space-y-4 border border-white/[0.08]">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2 text-sm font-mono font-bold text-white uppercase">
                      <Globe className="w-4 h-4 text-cyan-400" />
                      <span>Cross-Border Tax &amp; Visa Matrix</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.05] text-zinc-300">
                      STARTER+
                    </span>
                  </div>
                  {!canFullMatrix ? (
                    <div className="p-5 rounded-2xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs font-mono text-zinc-300 space-y-1">
                          <div className="font-bold text-white">Upgrade to Starter to unlock</div>
                          <div className="text-zinc-400">
                            Unlock transfer tax, capital gains rules, and Golden Visa thresholds across 7 global jurisdictions.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenRenewal}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                      >
                        Upgrade
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const matchedEntry = resolveCityFromInput(city) || selectedCityEntry || findCityEntry('Muscat')!;
                      const matchedRadar = CROSS_BORDER_DATA.find(
                        (row) => row.city.toLowerCase() === matchedEntry.city.toLowerCase()
                      );
                      return (
                        <div className="space-y-3 text-xs font-mono">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white font-bold text-sm">
                              {matchedRadar?.flag || matchedEntry.countryCode} {matchedEntry.city}, {matchedEntry.country} ({matchedEntry.currency})
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab('radar')}
                              className="text-[#D4AF37] underline cursor-pointer font-bold shrink-0"
                            >
                              Open Market Radar
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                              <div className="text-[10px] text-zinc-400">Avg Cap Rate</div>
                              <div className="text-sm font-bold text-[#D4AF37]">
                                {matchedRadar?.avgGrossYield ?? matchedEntry.avgCapRate}%
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                              <div className="text-[10px] text-zinc-400">Transfer Tax</div>
                              <div className="text-sm font-bold text-white">
                                {matchedRadar?.transferTaxPct ?? matchedEntry.taxRate}%
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                              <div className="text-[10px] text-zinc-400">Currency</div>
                              <div className="text-xs font-bold text-emerald-400 truncate">
                                {matchedEntry.currency}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                              <div className="text-[10px] text-zinc-400">Residency / Visa</div>
                              <div className="text-[11px] font-bold text-cyan-400 truncate" title={matchedEntry.visaNote}>
                                {matchedEntry.visaNote}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>

                {/* 3. Stochastic Monte Carlo Stress Test (1,000 Starter/Pro • 10,000 Sovereign) */}
                <div className="glass-panel p-6 space-y-4 border border-white/[0.08]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2 text-sm font-mono font-bold text-white uppercase">
                      <BarChart3 className="w-4 h-4 text-purple-400" />
                      <span>{monteCarloCyclesLabel.toLocaleString('en-US')}-Cycle Monte Carlo Stress Test</span>
                    </div>
                    {canMonteCarlo && (
                      <button
                        type="button"
                        onClick={handleToggleMonteCarlo}
                        disabled={isRunningMonteCarlo}
                        className="px-3 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#F3E5AB] text-black font-bold text-[11px] font-mono cursor-pointer disabled:opacity-60"
                      >
                        {isRunningMonteCarlo
                          ? `Running ${monteCarloCyclesLabel.toLocaleString('en-US')}...`
                          : `Run ${monteCarloCyclesLabel.toLocaleString('en-US')}-Cycle Simulation`}
                      </button>
                    )}
                  </div>
                  {!canMonteCarlo ? (
                    <div className="p-5 rounded-2xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs font-mono text-zinc-300 space-y-1">
                          <div className="font-bold text-white">Upgrade to Starter to unlock</div>
                          <div className="text-zinc-400">
                            Simulate 1,000 (Starter), 5,000 (Professional), or 10,000 (Sovereign) stochastic cycles with IRR P10/P50/P90 &amp; combined rate/rent/vacancy stress.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenRenewal}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                      >
                        Upgrade
                      </button>
                    </div>
                  ) : monteCarloResult ? (
                    <div className="space-y-3 text-xs font-mono">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                          <div className="text-[10px] text-zinc-400">DSCR &gt;= 1.20x Pass Rate</div>
                          <div className="text-base font-black text-emerald-400">
                            {monteCarloResult.passRatePct}% ({monteCarloResult.passCount.toLocaleString('en-US')}/{monteCarloResult.cycles.toLocaleString('en-US')})
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.08]">
                          <div className="text-[10px] text-zinc-400">IRR P10 / P50 / P90</div>
                          <div className="text-xs font-bold text-purple-300 mt-1">
                            {monteCarloResult.irrP10 !== null && monteCarloResult.irrP10 !== undefined ? `${monteCarloResult.irrP10}%` : 'N/A'} /{' '}
                            {monteCarloResult.irrP50 !== null && monteCarloResult.irrP50 !== undefined ? `${monteCarloResult.irrP50}%` : 'N/A'} /{' '}
                            {monteCarloResult.irrP90 !== null && monteCarloResult.irrP90 !== undefined ? `${monteCarloResult.irrP90}%` : 'N/A'}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.08]">
                          <div className="text-[10px] text-zinc-400">DSCR P10 / P50 / P90</div>
                          <div className="text-xs font-bold text-[#D4AF37] mt-1">
                            {monteCarloResult.dscrP10 !== null ? `${monteCarloResult.dscrP10}x` : 'N/A'} /{' '}
                            {monteCarloResult.dscrP50 !== null ? `${monteCarloResult.dscrP50}x` : 'N/A'} /{' '}
                            {monteCarloResult.dscrP90 !== null ? `${monteCarloResult.dscrP90}x` : 'N/A'}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20">
                          <div className="text-[10px] text-zinc-400">Prob. Negative Cashflow</div>
                          <div className="text-sm font-black text-rose-300">
                            {monteCarloResult.probNegativeCashflowPct ?? (100 - (monteCarloResult.positiveCashflowPct || 0)).toFixed(1)}%
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                          <div className="text-[10px] text-zinc-400">Prob. Exit Value Decline</div>
                          <div className="text-sm font-black text-amber-300">
                            {monteCarloResult.probValueDeclinePct ?? 0}%
                          </div>
                        </div>
                      </div>

                      {monteCarloResult.combinedStress && (
                        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase text-rose-300">
                            Combined Stress Scenario ({monteCarloResult.combinedStress.label})
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            <div>
                              <span className="text-zinc-400 block">Stressed NOI</span>
                              <span className="text-white font-bold">
                                {monteCarloResult.combinedStress.noiUSD !== null
                                  ? formatPrice(monteCarloResult.combinedStress.noiUSD, currentCurrency)
                                  : 'Not available'}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-400 block">Stressed CoC</span>
                              <span className="text-white font-bold">
                                {monteCarloResult.combinedStress.cocPct !== null
                                  ? `${monteCarloResult.combinedStress.cocPct}%`
                                  : 'Not available'}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-400 block">Stressed DSCR</span>
                              <span className="text-cyan-300 font-bold">
                                {monteCarloResult.combinedStress.dscr
                                  ? `${monteCarloResult.combinedStress.dscr}x`
                                  : `Not available: ${monteCarloResult.combinedStress.dscrReason || 'No debt'}`}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-400 block">Stressed IRR</span>
                              <span className="text-amber-300 font-bold">
                                {monteCarloResult.combinedStress.irr5Yr !== null
                                  ? `${monteCarloResult.combinedStress.irr5Yr}%`
                                  : `Not available${monteCarloResult.combinedStress.irrError ? `: ${monteCarloResult.combinedStress.irrError}` : ''}`}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      <MonteCarloDistributionChart
                        cycles={monteCarloResult.cycles}
                        dscrBins={monteCarloResult.distribution}
                        irrBins={monteCarloResult.irrDistribution || []}
                      />

                      {monteCarloResult.assumptions && (
                        <div className="p-2.5 rounded-lg bg-black/50 border border-white/10 text-[10px] text-zinc-400 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <strong className="text-emerald-400">[REAL STOCHASTIC SIMULATION]</strong>{' '}
                            Cycles={monteCarloResult.assumptions.cycles.toLocaleString('en-US')} | Rate Mean +{monteCarloResult.assumptions.rateShockMeanBps}bps (SD {monteCarloResult.assumptions.rateShockStdBps}bps) | Rent Mean {monteCarloResult.assumptions.rentShockMeanPct}% (SD {monteCarloResult.assumptions.rentShockStdPct}%) | Vacancy Mean {monteCarloResult.assumptions.vacancyMeanPct}% (SD {monteCarloResult.assumptions.vacancyStdPct}%). {monteCarloResult.assumptions.methodology}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleToggleMonteCarlo}
                            disabled={isRunningMonteCarlo}
                            className="shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Re-Run Seed</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs font-mono text-zinc-400 py-3">
                      Click <strong className="text-[#D4AF37]">Run {monteCarloCyclesLabel.toLocaleString('en-US')}-Cycle Simulation</strong> to compute IRR P10/P50/P90, negative cashflow risk, value decline odds &amp; combined stress.
                    </div>
                  )}
                </div>

                {/* 4. Multi-Asset Portfolio Aggregation & PDF Summary (PROFESSIONAL+) */}
                <div className="glass-panel p-6 space-y-4 border border-white/[0.08]">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2 text-sm font-mono font-bold text-white uppercase">
                      <Briefcase className="w-4 h-4 text-emerald-400" />
                      <span>Multi-Asset Portfolio Aggregation</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.05] text-zinc-300">
                      STARTER+
                    </span>
                  </div>
                  {!canPortfolioAgg ? (
                    <div className="p-5 rounded-2xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs font-mono text-zinc-300 space-y-1">
                          <div className="font-bold text-white">Upgrade to Starter to unlock</div>
                          <div className="text-zinc-400">
                            Aggregate AUM, weighted Cap Rate, weighted IRR, and institutional PDF memorandums across saved assets.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenRenewal}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                      >
                        Upgrade
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs font-mono">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[10px] text-zinc-400">Tracked Assets</div>
                          <div className="text-base font-bold text-white">{savedAnalyses.length} / {maxSaved}</div>
                        </div>
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[10px] text-zinc-400">Total AUM</div>
                          <div className="text-sm font-bold text-[#D4AF37]">{formatPrice(portfolioTotalValUSD, currentCurrency, { compact: true })}</div>
                        </div>
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[10px] text-zinc-400">Weighted Cap</div>
                          <div className="text-base font-bold text-emerald-400">{portfolioAvgCapRate}%</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('portfolio')}
                        className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white font-bold text-xs cursor-pointer"
                      >
                        Open Portfolio Intelligence
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 5. SOVEREIGN EXECUTIVE SUITE (REST API + 1-on-1 Analyst Desk + White-Glove Underwriting) */}
              <div className="glass-panel p-6 space-y-4 border border-purple-500/30">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                  <div className="flex items-center gap-2 text-sm font-mono font-bold text-purple-300 uppercase">
                    <Crown className="w-4 h-4 text-[#D4AF37]" />
                    <span>Sovereign Executive Suite: REST API, 1-on-1 Analyst Desk &amp; White-Glove Underwriting</span>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                    SOVEREIGN
                  </span>
                </div>

                {!canApiAccess ? (
                  <div className="p-5 rounded-2xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs font-mono text-zinc-300 space-y-1">
                        <div className="font-bold text-white">Upgrade to Professional to unlock REST API (Upgrade to Sovereign for Analyst Desk)</div>
                        <div className="text-zinc-400">
                          Unlock Full REST API Credentials, 1-on-1 Dedicated Analyst Desk messaging, and White-glove Custom Underwriting intake.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenRenewal}
                      className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                    >
                      Upgrade Plan
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* REST API Token + API Docs */}
                    <div className="p-4 rounded-xl bg-black/50 border border-purple-500/25 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-mono uppercase text-zinc-300 font-bold flex items-center gap-2">
                          <Key className="w-3.5 h-3.5 text-purple-400" />
                          <span>Full REST API Bearer Token</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowApiDocs((v) => !v)}
                          className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-mono text-zinc-200 cursor-pointer"
                        >
                          {showApiDocs ? 'Hide API Docs' : 'API Docs'}
                        </button>
                      </div>

                      <div className="p-3 rounded-lg bg-black/70 font-mono text-xs text-zinc-200 border border-white/10 break-all flex flex-wrap items-center justify-between gap-2">
                        <span>{maskedApiKeyDisplay ? `Bearer ${maskedApiKeyDisplay}` : 'Loading active API credential...'}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {maskedApiKeyDisplay && (
                            <button
                              type="button"
                              onClick={handleCopyApiKey}
                              className="px-3 py-1 rounded bg-purple-500/25 text-purple-200 hover:bg-purple-500/35 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedApiKey ? 'Copied' : 'COPY'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isRegeneratingApiKey}
                            onClick={handleRegenerateApiKey}
                            className="px-3 py-1 rounded bg-amber-500/20 text-amber-200 hover:bg-amber-500/35 text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${isRegeneratingApiKey ? 'animate-spin' : ''}`} />
                            <span>{isRegeneratingApiKey ? 'Rotating...' : 'REGENERATE'}</span>
                          </button>
                        </div>
                      </div>

                      {showApiDocs && (
                        <div className="p-4 rounded-xl bg-zinc-950 border border-white/10 space-y-2.5 text-xs font-mono text-zinc-300">
                          <div className="text-purple-300 font-bold">REST API Quickstart</div>
                          <div className="text-[11px] text-zinc-400">
                            Endpoint: <code className="text-white">POST https://aqari-ai-rho.vercel.app/api/analyze</code>
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Header: <code className="text-white">Authorization: Bearer {maskedApiKeyDisplay || '****'}</code> (Click COPY above for full secret)
                          </div>
                          <pre className="p-2.5 rounded-lg bg-black border border-white/10 text-[11px] text-emerald-300 overflow-x-auto">
{`// Request JSON
{
  "city": "Muscat",
  "valuation": 650000,
  "rent": 4500,
  "equity": 30,
  "rate": 5.5,
  "opex": 15
}`}
                          </pre>
                          <div className="text-[11px] text-amber-300 font-semibold">
                            Your developer needs to integrate this. Not automatic.
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 1-on-1 Dedicated Analyst Desk - Ask Analyst (SOVEREIGN+) */}
                    {!canAnalystDesk ? (
                      <div className="p-4 rounded-xl bg-black/50 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 text-xs font-mono text-zinc-300">
                          <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-white">1-on-1 Dedicated Analyst Desk — Upgrade to Sovereign to unlock</div>
                            <div className="text-zinc-400 text-[11px]">Direct async deal review thread + custom underwriting intake included in Sovereign.</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenRenewal}
                          className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                        >
                          Upgrade to Sovereign
                        </button>
                      </div>
                    ) : (
                    <>
                    {/* 1-on-1 Dedicated Analyst Desk - Ask Analyst (Async Chat Thread) */}
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-[#D4AF37]/30 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#D4AF37]">
                          <MessageSquare className="w-4 h-4" />
                          <span>1-on-1 Dedicated Analyst Desk - Ask Analyst</span>
                          {analystUnread > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-black text-[10px] font-black">
                              ({analystUnread}) New Reply
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenAnalystChat}
                          className="px-3 py-1 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] text-[11px] font-mono font-bold cursor-pointer"
                        >
                          {analystChatOpen ? 'Refresh Thread' : 'Open Chat History'}
                        </button>
                      </div>

                      {analystThread && analystThread.messages.length > 0 && (
                        <div className="max-h-60 overflow-y-auto space-y-2.5 p-3 rounded-xl bg-black/50 border border-white/10">
                          {analystThread.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`flex flex-col ${m.sender === 'client' ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-xl px-3 py-2 text-xs font-mono space-y-1 ${
                                  m.sender === 'client'
                                    ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-white'
                                    : 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-100'
                                }`}
                              >
                                <div className="text-[10px] font-bold uppercase text-zinc-400">
                                  {m.sender === 'client' ? 'You' : 'DARZONIQ Dedicated Analyst'} •{' '}
                                  {new Date(m.timestamp).toLocaleString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                                {m.attachedAnalysisTitle && (
                                  <div className="text-[10px] px-2 py-1 rounded bg-black/40 border border-white/10 text-[#D4AF37]">
                                    Attached: {m.attachedAnalysisTitle}
                                  </div>
                                )}
                                {m.replyByDate && (
                                  <div className="text-[10px] text-amber-300" style={EN_INPUT_STYLE}>
                                    Need reply by:{' '}
                                    {(() => {
                                      const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.replyByDate.trim());
                                      return parts ? `${parts[2]}/${parts[3]}/${parts[1]}` : m.replyByDate;
                                    })()}
                                  </div>
                                )}
                                <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                        <select
                          value={analystAttachedId}
                          onChange={(e) => setAnalystAttachedId(e.target.value)}
                          className="px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-white outline-none"
                        >
                          <option value="">Attach Saved Analysis (optional)</option>
                          {savedAnalyses.map((sa) => (
                            <option key={sa.id} value={sa.id}>
                              {sa.property} ({sa.city}) - {sa.capRate}% Cap
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-zinc-400 shrink-0">Need reply by:</span>
                          <input
                            type="date"
                            lang="en"
                            dir="ltr"
                            placeholder="MM/DD/YYYY"
                            style={EN_INPUT_STYLE}
                            value={analystReplyBy}
                            onChange={(e) => setAnalystReplyBy(e.target.value)}
                            className="flex-1 px-2.5 py-2 rounded-lg bg-black/60 border border-white/10 text-white text-xs font-mono outline-none"
                          />
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        lang="en"
                        value={analystMsgInput}
                        onChange={(e) => setAnalystMsgInput(e.target.value)}
                        placeholder="Ask your analyst about a deal, market, portfolio..."
                        className="w-full p-2.5 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-white outline-none focus:border-[#D4AF37]"
                      />

                      {/* Fixed Non-Editable Direct Analyst Desk Contact Card */}
                      <div
                        className="p-3 rounded-xl bg-black/50 border border-[#D4AF37]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-mono"
                        style={EN_INPUT_STYLE}
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 text-zinc-200">
                            <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <a
                              href="mailto:loomorastudios@gmail.com"
                              className="hover:text-[#D4AF37] underline"
                            >
                              loomorastudios@gmail.com
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText('loomorastudios@gmail.com');
                                showToast('Copied loomorastudios@gmail.com');
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-[#D4AF37] hover:text-black text-[10px] font-bold text-zinc-300 cursor-pointer transition"
                            >
                              Copy
                            </button>
                          </span>
                          <span className="inline-flex items-center gap-2 text-zinc-200">
                            <button
                              type="button"
                              onClick={() => window.dispatchEvent(new Event('aqari:open-messages'))}
                              className="px-2.5 py-0.5 rounded bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-black text-[10px] font-bold transition cursor-pointer"
                            >
                              In-App Messages
                            </button>
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-400">
                          Direct Institutional Analyst Desk
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[11px] font-mono text-zinc-400">
                          Replies arrive directly in this chat + email notification.
                        </span>
                        <button
                          type="button"
                          disabled={isSendingAnalystMsg}
                          onClick={handleSendAnalystChat}
                          className="px-4 py-2 rounded-lg bg-[#D4AF37] text-black font-bold text-xs font-mono cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isSendingAnalystMsg ? 'Sending...' : 'Send Question'}</span>
                        </button>
                      </div>
                    </div>

                    {/* White-Glove Custom Underwriting Intake + Deliverables */}
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-emerald-500/30 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-400">
                          <FileText className="w-4 h-4" />
                          <span>White-glove Custom Underwriting</span>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400">48h Institutional Turnaround</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                        <input
                          type="text"
                          value={wgPropertyTitle}
                          onChange={(e) => setWgPropertyTitle(e.target.value)}
                          placeholder="Asset / Portfolio Title"
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-white outline-none focus:border-emerald-400"
                        />
                        <input
                          type="text"
                          value={wgDealLink}
                          onChange={(e) => setWgDealLink(e.target.value)}
                          placeholder="Listing / Deal Room URL (optional)"
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-white outline-none focus:border-emerald-400"
                        />
                        <div className="relative">
                          <input
                            type="text"
                            lang="en"
                            dir="ltr"
                            value={wgTargetCity}
                            onFocus={() => setWgCityOpen(true)}
                            onBlur={() => setTimeout(() => setWgCityOpen(false), 180)}
                            onChange={(e) => {
                              setWgTargetCity(e.target.value);
                              setWgCityOpen(true);
                            }}
                            placeholder="Target City (type 1+ char)"
                            className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-white outline-none focus:border-emerald-400"
                          />
                          {wgCityOpen && wgCityOptions.length > 0 && (
                            <div className="absolute z-40 left-0 right-0 mt-1 max-h-40 overflow-y-auto rounded-lg bg-zinc-950 border border-emerald-500/40 divide-y divide-white/[0.06]">
                              {wgCityOptions.map((c) => (
                                <button
                                  key={`wg-${c.city}-${c.countryCode}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setWgTargetCity(formatCityOptionLabel(c));
                                    setWgCityOpen(false);
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-xs font-mono text-zinc-200 hover:bg-emerald-500/20 cursor-pointer"
                                >
                                  {formatCityOptionLabel(c)}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            id="td-wg-val"
                            type="text"
                            data-numeric="true"
                            lang="en"
                            dir="ltr"
                            inputMode="decimal"
                            autoComplete="off"
                            style={EN_INPUT_STYLE}
                            value={wgValuation}
                            onChange={(e) => setWgValuation(sanitizeEnglishDecimal(e.target.value, true))}
                            onPaste={(e) => {
                              e.preventDefault();
                              setWgValuation(sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true));
                            }}
                            placeholder="Valuation (USD $)"
                            className="px-2.5 py-2 rounded-lg bg-black/50 border border-white/10 text-white outline-none"
                          />
                          <input
                            id="td-wg-rent"
                            type="text"
                            data-numeric="true"
                            lang="en"
                            dir="ltr"
                            inputMode="decimal"
                            autoComplete="off"
                            style={EN_INPUT_STYLE}
                            value={wgExpectedRent}
                            onChange={(e) => setWgExpectedRent(sanitizeEnglishDecimal(e.target.value, true))}
                            onPaste={(e) => {
                              e.preventDefault();
                              setWgExpectedRent(sanitizeEnglishDecimal(e.clipboardData?.getData('text') || '', true));
                            }}
                            placeholder="Rent/mo (USD $)"
                            className="px-2.5 py-2 rounded-lg bg-black/50 border border-white/10 text-white outline-none"
                          />
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={wgGoalNotes}
                        onChange={(e) => setWgGoalNotes(e.target.value)}
                        placeholder="Describe SPV structure, financing constraints, tax jurisdiction & target IRR..."
                        className="w-full p-2.5 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-white outline-none focus:border-emerald-400"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isSubmittingWg}
                          onClick={handleSubmitWhiteGloveRequest}
                          className="px-4 py-2 rounded-lg bg-emerald-500 text-black font-bold text-xs font-mono cursor-pointer disabled:opacity-60"
                        >
                          {isSubmittingWg ? 'Submitting...' : 'Submit White-Glove Deal Brief'}
                        </button>
                        {wgStatusMsg && (
                          <span className="text-xs font-mono text-emerald-300">{wgStatusMsg}</span>
                        )}
                      </div>

                      {(wgRequests.length > 0 || wgDeliverables.length > 0) && (
                        <div className="pt-3 border-t border-white/10 space-y-2">
                          <div className="text-[11px] font-mono uppercase text-zinc-400 font-bold">
                            Your White-Glove Briefs &amp; Deliverables ({wgRequests.length})
                          </div>
                          {wgRequests.map((reqItem) => (
                            <div
                              key={reqItem.id}
                              className="p-2.5 rounded-lg bg-black/50 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                            >
                              <div>
                                <span className="font-bold text-white">{reqItem.propertyTitle || reqItem.id}</span>{' '}
                                <span className="text-zinc-400">({reqItem.targetCity || '-'})</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    reqItem.status === 'Done'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                  }`}
                                >
                                  {reqItem.status}
                                </span>
                                {reqItem.status === 'Done' && reqItem.deliverable && (
                                  <button
                                    type="button"
                                    disabled={exportingPdfKey !== null}
                                    onClick={async () => {
                                      setExportingPdfKey(`wg:${reqItem.id}`);
                                      try {
                                        const { downloadWhiteGlovePdf } = await import('../utils/pdfExport');
                                        downloadWhiteGlovePdf({
                                          deliverable: reqItem.deliverable!,
                                          userEmail: user.email,
                                        });
                                      } finally {
                                        setExportingPdfKey(null);
                                      }
                                    }}
                                    className="px-3 py-2 rounded-lg bg-[#D4AF37] text-black font-bold text-[11px] cursor-pointer flex items-center gap-1.5 min-h-[44px] disabled:opacity-50"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>{exportingPdfKey === `wg:${reqItem.id}` ? 'Exporting...' : 'Download Custom PDF'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    </>
                    )}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* TAB 1B: AI DEAL FINDER */}
          {activeTab === 'dealfinder' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-xs font-mono text-amber-300 mb-2">
                    <Radar className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>GENERATED / SIMULATED SCREENING — NOT LIVE MLS • 5 MODELED DEALS</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    AI Deal Finder <span className="text-xs font-mono text-amber-300 font-normal ml-2">[Simulated]</span>
                  </h2>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Pieces Remaining: <strong className="text-[#D4AF37]">{isCreditsLoaded ? `${analysesRemaining} Pieces` : 'Loading...'}</strong>
                </div>
              </div>

              {!canDealFinder && (
                <div className="p-5 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-mono font-bold text-[#D4AF37]">
                        {isAccountLocked ? lockBannerMessage : 'Upgrade to Starter to unlock AI Deal Finder'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    Upgrade / Renew
                  </button>
                </div>
              )}

              {/* Deal Finder Form */}
              <div className={`glass-panel p-6 space-y-5 ${!canDealFinder ? 'opacity-65' : ''}`}>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  {/* Budget ($) */}
                  <div className="space-y-1.5">
                    <label htmlFor="df-budget" className="text-xs font-mono text-zinc-300 block">
                      Budget ($)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <span className="text-xs font-mono text-zinc-400 mr-1.5">$</span>
                      <input
                        id="df-budget"
                        type="text"
                        disabled={!canDealFinder}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={dfBudgetDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setDfBudgetDraft(clean);
                          setDfBudgetUSD(Math.max(0, parseEnglishNumber(clean, 0)));
                        }}
                        onBlur={() => setDfBudgetDraft(String(dfBudgetUSD || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {formatUsdInputDisplay(dfBudgetUSD)}
                    </div>
                  </div>

                  {/* Target City (9 Benchmark Cities) */}
                  <div className="space-y-1.5 relative">
                    <label htmlFor="df-city" className="text-xs font-mono text-zinc-300 block">
                      Target City ({BENCHMARKS.length} Benchmark Cities)
                    </label>
                    <input
                      id="df-city"
                      type="text"
                      disabled={!canDealFinder}
                      lang="en"
                      dir="ltr"
                      autoComplete="off"
                      value={dfCityComboInput}
                      onFocus={() => canDealFinder && setDfCityOpen(true)}
                      onBlur={() => setTimeout(() => setDfCityOpen(false), 180)}
                      onChange={(e) => {
                        setDfCityComboInput(e.target.value);
                        setDfCityOpen(true);
                      }}
                      placeholder="Select 1 of 9 Benchmark Cities..."
                      style={EN_INPUT_STYLE}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    />
                    {dfCityOpen && canDealFinder && (
                      <div className="absolute z-40 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-2xl">
                        {dfCityOptions.length === 0 ? (
                          <div className="px-3 py-2 text-xs font-mono text-rose-300">
                            Select from the {BENCHMARKS.length} Benchmark Cities
                          </div>
                        ) : (
                          dfCityOptions.map(({ benchmark, entry }) => (
                            <button
                              key={`${benchmark.city}-${entry.countryCode}`}
                              type="button"
                              onMouseDown={() => {
                                setDfCityComboInput(formatCityOptionLabel(entry));
                                setDfCityOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-200 hover:bg-[#D4AF37] hover:text-black transition cursor-pointer flex items-center justify-between gap-2"
                            >
                              <span>{formatCityOptionLabel(entry)}</span>
                              <span className="text-[10px] opacity-75 shrink-0">{benchmark.avgCapRate}% Cap &bull; {benchmark.currency}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    {dfCityComboInput.trim() && !resolveDealFinderBenchmarkCity(dfCityComboInput) && !dfCityOpen && (
                      <div className="text-[10px] font-mono text-rose-400 mt-1">
                        Select 1 of the {BENCHMARKS.length} Benchmark Cities
                      </div>
                    )}
                  </div>

                  {/* Min Cap Rate (%) */}
                  <div className="space-y-1.5">
                    <label htmlFor="df-min-cap" className="text-xs font-mono text-zinc-300 block">
                      Min Cap Rate (%)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <input
                        id="df-min-cap"
                        type="text"
                        disabled={!canDealFinder}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={dfMinCapDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, true);
                          setDfMinCapDraft(clean);
                          setDfMinCapPct(Math.max(0, Math.min(50, parseEnglishNumber(clean, 0))));
                        }}
                        onBlur={() => setDfMinCapDraft(String(dfMinCapPct || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                      <span className="text-xs font-mono text-zinc-400">%</span>
                    </div>
                  </div>

                  {/* Property Type */}
                  <div className="space-y-1.5">
                    <label htmlFor="df-prop-type" className="text-xs font-mono text-zinc-300 block">
                      Property Type
                    </label>
                    <select
                      id="df-prop-type"
                      disabled={!canDealFinder}
                      value={dfPropType}
                      onChange={(e) => setDfPropType(e.target.value as any)}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="All">All</option>
                      <option value="Apartment">Apartment</option>
                      <option value="Villa">Villa</option>
                      <option value="Commercial">Commercial</option>
                    </select>
                  </div>

                  {/* Risk */}
                  <div className="space-y-1.5">
                    <label htmlFor="df-risk" className="text-xs font-mono text-zinc-300 block">
                      Risk
                    </label>
                    <select
                      id="df-risk"
                      disabled={!canDealFinder}
                      value={dfRisk}
                      onChange={(e) => setDfRisk(e.target.value as any)}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                    </select>
                  </div>
                </div>

                {dfError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                    {dfError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <motion.button
                    type="button"
                    whileHover={
                      !canDealFinder ||
                      isFindingDeals ||
                      isExpired ||
                      !isCreditsLoaded ||
                      analysesRemaining <= 0
                        ? undefined
                        : { scale: 1.02 }
                    }
                    whileTap={
                      !canDealFinder ||
                      isFindingDeals ||
                      isExpired ||
                      !isCreditsLoaded ||
                      analysesRemaining <= 0
                        ? undefined
                        : { scale: 0.99 }
                    }
                    transition={{ duration: 0.15 }}
                    disabled={
                      !canDealFinder ||
                      isFindingDeals ||
                      isExpired ||
                      !isCreditsLoaded ||
                      analysesRemaining <= 0
                    }
                    onClick={handleFindDeals}
                    className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition min-h-[46px] ${
                      !canDealFinder ||
                      isExpired ||
                      !isCreditsLoaded ||
                      analysesRemaining <= 0
                        ? 'bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed'
                        : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                    }`}
                  >
                    {!canDealFinder ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>FIND DEALS (-1 Piece)</span>
                      </>
                    ) : isFindingDeals ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Scanning Deals...</span>
                      </>
                    ) : !isCreditsLoaded ? (
                      <span>Loading...</span>
                    ) : analysesRemaining <= 0 ? (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span>0 Pieces Remaining</span>
                      </>
                    ) : (
                      <>
                        <Radar className="w-4 h-4" />
                        <span>FIND DEALS (-1 Piece)</span>
                      </>
                    )}
                  </motion.button>

                  <span className="text-[11px] font-mono text-zinc-400">
                    Returns 5 ranked benchmark-calibrated deals across {BENCHMARKS.length} Benchmark Cities (sorted by score 0-100)
                  </span>
                </div>
              </div>

              {/* Deals Results Table + Feature 1 Market Comparison Rechart */}
              {dfDeals.length > 0 && (
                <FadeInCard className="glass-panel p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                    <div>
                      <div className="text-[11px] font-mono text-[#D4AF37]">
                        Last Result - {formatLastResultTimestamp(dfCreatedAt)} - {dfResultsCity}
                      </div>
                      <h3 className="text-sm font-mono font-bold uppercase text-white mt-0.5 flex flex-wrap items-center gap-2">
                        <span>Ranked Simulated Deals • {dfResultsCity}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                          GENERATED / SIMULATED SCREENING — NOT LIVE MLS
                        </span>
                      </h3>
                      {dfBenchmarkMeta?.capRate !== undefined && (() => {
                        const dfFresh =
                          dfBenchmarkMeta.freshness ||
                          computeBenchmarkFreshness(dfBenchmarkMeta.date || BENCHMARK_SOURCE_DATE);
                        return (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400 mt-1">
                            <span>
                              Benchmark: {dfResultsCity} - {dfBenchmarkMeta.capRate}% Avg Cap • {dfBenchmarkMeta.rentYield}% Avg Yield • Source: {dfBenchmarkMeta.source || 'DARZONIQ Benchmark'}, Updated: {dfBenchmarkMeta.date || BENCHMARK_SOURCE_DATE}, Confidence: {dfBenchmarkMeta.confidence || 'Verified'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                dfFresh.color === 'green'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                  : dfFresh.color === 'amber'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                              }`}
                            >
                              {dfFresh.badgeLabel}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-emerald-400">
                        Sorted by Score Desc
                      </span>
                      <button
                        type="button"
                        disabled={isClearingTool === 'deal_finder'}
                        onClick={() => handleClearLastResult('deal_finder')}
                        className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-xs font-mono text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                      >
                        {isClearingTool === 'deal_finder' ? 'Clearing...' : 'Clear Last Result'}
                      </button>
                    </div>
                  </div>

                  {/* Recharts Deal Yield Comparison */}
                  <MarketComparisonChart
                    title={`Deal Yield & Cash-on-Cash Comparison (${dfResultsCity})`}
                    subtitle="Ranked Simulated Deals"
                    items={mapDealsToCompareItems(dfDeals)}
                    secondarySeriesName="Cash-on-Cash (%)"
                  />

                  <div className="md:hidden space-y-3">
                    {dfDeals.map((deal) => (
                      <div key={deal.id} className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3 font-mono text-xs tabular-nums">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-white text-sm">{deal.name}</div>
                            <div className="text-[11px] text-zinc-400">{deal.city} • {deal.propertyType}</div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] font-bold shrink-0">
                            {deal.score}/100
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2 rounded-lg bg-white/[0.03] border border-white/5">
                            <div className="text-[10px] text-zinc-500 uppercase">Price</div>
                            <div className="text-white font-semibold">${deal.price.toLocaleString('en-US')}</div>
                          </div>
                          <div className="p-2 rounded-lg bg-white/[0.03] border border-white/5">
                            <div className="text-[10px] text-zinc-500 uppercase">Est. Rent</div>
                            <div className="text-zinc-200">${deal.rent.toLocaleString('en-US')}/mo</div>
                          </div>
                          <div className="p-2 rounded-lg bg-white/[0.03] border border-white/5">
                            <div className="text-[10px] text-zinc-500 uppercase">Cap Rate</div>
                            <div className="text-[#D4AF37] font-bold">{deal.capRate}%</div>
                          </div>
                          <div className="p-2 rounded-lg bg-white/[0.03] border border-white/5">
                            <div className="text-[10px] text-zinc-500 uppercase">Cash-on-Cash</div>
                            <div className="text-emerald-400 font-bold">{deal.cashOnCash}%</div>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleViewDealInAnalyze(deal)}
                            className="w-full px-3 py-2 rounded-xl bg-white/10 hover:bg-[#D4AF37] hover:text-black text-white font-bold text-xs cursor-pointer transition min-h-[44px]"
                          >
                            View Analysis
                          </button>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={savingDealId === deal.id || isAccountLocked}
                              onClick={() => handleSaveDealFromFinder(deal)}
                              className="w-full px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-bold text-xs cursor-pointer transition min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {savingDealId === deal.id ? 'Saving...' : 'Save Deal'}
                            </button>
                            <button
                              type="button"
                              disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                              onClick={() => handleExportDealPdf(deal)}
                              className="w-full px-3 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-bold text-xs cursor-pointer transition flex items-center justify-center gap-1 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {exportingPdfKey === `deal:${deal.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : null}
                              <span>{exportingPdfKey === `deal:${deal.id}` ? 'Exporting...' : 'Export PDF'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Deal Name</TableHead>
                        <TableHead>City</TableHead>
                        <TableHead>Price ($)</TableHead>
                        <TableHead>Est. Rent ($/mo)</TableHead>
                        <TableHead>Cap Rate (%)</TableHead>
                        <TableHead>Cash-on-Cash (%)</TableHead>
                        <TableHead>Score (0-100)</TableHead>
                        <TableHead>Risk</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dfDeals.map((deal) => (
                        <TableRow key={deal.id}>
                          <TableCell>
                            <div className="font-bold text-white">{deal.name}</div>
                            <div className="text-[10px] text-zinc-500">{deal.propertyType}</div>
                          </TableCell>
                          <TableCell className="text-zinc-300">{deal.city}</TableCell>
                          <TableCell className="text-white font-semibold">
                            ${deal.price.toLocaleString('en-US')}
                          </TableCell>
                          <TableCell className="text-zinc-200">
                            ${deal.rent.toLocaleString('en-US')}/mo
                          </TableCell>
                          <TableCell className="text-[#D4AF37] font-bold">
                            {deal.capRate}%
                          </TableCell>
                          <TableCell className="text-emerald-400 font-bold">
                            {deal.cashOnCash}%
                          </TableCell>
                          <TableCell>
                            <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] font-bold">
                              {deal.score}/100
                            </span>
                          </TableCell>
                          <TableCell>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                deal.risk === 'Low'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : deal.risk === 'High'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {deal.risk}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewDealInAnalyze(deal)}
                                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-[#D4AF37] hover:text-black text-white font-bold text-[11px] cursor-pointer transition min-h-[36px]"
                              >
                                View Analysis
                              </button>
                              <button
                                type="button"
                                disabled={savingDealId === deal.id || isAccountLocked}
                                onClick={() => handleSaveDealFromFinder(deal)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-bold text-[11px] cursor-pointer transition min-h-[36px] disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {savingDealId === deal.id ? 'Saving...' : 'Save to Portfolio'}
                              </button>
                              <button
                                type="button"
                                disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                                onClick={() => handleExportDealPdf(deal)}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-bold text-[11px] cursor-pointer transition flex items-center gap-1 min-h-[36px] disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {exportingPdfKey === `deal:${deal.id}` ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                                  <Lock className="w-3 h-3" />
                                ) : null}
                                <span>{exportingPdfKey === `deal:${deal.id}` ? 'Exporting...' : 'Export PDF'}</span>
                              </button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                    <div>
                      Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                      {onOpenLegal ? (
                        <button
                          type="button"
                          onClick={() => onOpenLegal('terms')}
                          className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                        >
                          Terms
                        </button>
                      ) : (
                        'Terms'
                      )}
                      .
                    </div>
                    <div dir="rtl">
                      تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                    </div>
                  </div>
                </FadeInCard>
              )}
            </div>
          )}

          {/* TAB 1C: AI MARKET FORECAST (STARTER 12M • PRO / SOVEREIGN 3Y & 5Y) */}
          {activeTab === 'forecast' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>AI MARKET FORECAST • STARTER (12M) / PRO+ (3Y, 5Y)</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    AI Market Forecast
                  </h2>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Pieces Remaining: <strong className="text-[#D4AF37]">{isCreditsLoaded ? `${analysesRemaining} Pieces` : 'Loading...'}</strong>
                </div>
              </div>

              {!canMarketForecast && (
                <div className="p-5 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-mono font-bold text-[#D4AF37]">
                        {isAccountLocked
                          ? lockBannerMessage
                          : 'Upgrade to Starter to unlock AI Market Forecast'}
                      </div>
                      <div className="text-xs font-mono text-zinc-300">
                        {isAccountLocked
                          ? 'Upgrade or renew your subscription to unlock city-level Cap Rate, Rent Growth, and Property Appreciation forecasts.'
                          : 'Upgrade to Starter to unlock 12M projections, or Professional for 3Y and 5Y trajectories.'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAccountLocked ? 'Upgrade / Renew' : 'Upgrade Plan'}
                  </button>
                </div>
              )}

              {/* Forecast Inputs */}
              <div className={`glass-panel p-6 space-y-5 ${!canMarketForecast ? 'opacity-65' : ''}`}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Target City (Searchable Global Directory Combobox) */}
                  <div className="space-y-1.5 relative">
                    <label htmlFor="fc-city" className="text-xs font-mono text-zinc-300 block">
                      City ({CITIES.length}+ Markets)
                    </label>
                    <input
                      id="fc-city"
                      type="text"
                      disabled={!canMarketForecast}
                      lang="en"
                      dir="ltr"
                      autoComplete="off"
                      value={fcCityComboInput}
                      onFocus={() => canMarketForecast && setFcCityOpen(true)}
                      onBlur={() => setTimeout(() => setFcCityOpen(false), 180)}
                      onChange={(e) => {
                        setFcCityComboInput(e.target.value);
                        setFcCityOpen(true);
                      }}
                      placeholder="Type 1+ letter (e.g. M -> Muscat, Madrid...)"
                      style={EN_INPUT_STYLE}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    />
                    {fcCityOpen && canMarketForecast && (
                      <div className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-2xl">
                        {fcCityOptions.length === 0 ? (
                          <div className="px-3 py-2 text-xs font-mono text-rose-300">
                            City not found, please select from list
                          </div>
                        ) : (
                          fcCityOptions.map((c) => (
                            <button
                              key={`fc-${c.city}-${c.countryCode}`}
                              type="button"
                              onMouseDown={() => {
                                setFcCityComboInput(formatCityOptionLabel(c));
                                setFcCityOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-200 hover:bg-[#D4AF37] hover:text-black transition cursor-pointer flex items-center justify-between"
                            >
                              <span>{formatCityOptionLabel(c)}</span>
                              <span className="text-[10px] opacity-75">{c.avgCapRate}% Cap &bull; {c.currency}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    {fcCityComboInput.trim() && !resolveCityFromInput(fcCityComboInput) && !fcCityOpen && (
                      <div className="text-[10px] font-mono text-rose-400 mt-1">
                        City not found, please select from list
                      </div>
                    )}
                  </div>

                  {/* Property Type */}
                  <div className="space-y-1.5">
                    <label htmlFor="fc-prop-type" className="text-xs font-mono text-zinc-300 block">
                      Property Type
                    </label>
                    <select
                      id="fc-prop-type"
                      disabled={!canMarketForecast}
                      value={fcPropType}
                      onChange={(e) => setFcPropType(e.target.value as 'Apartment' | 'Villa' | 'Commercial')}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="Apartment">Apartment</option>
                      <option value="Villa">Villa</option>
                      <option value="Commercial">Commercial</option>
                    </select>
                  </div>

                  {/* Period */}
                  <div className="space-y-1.5">
                    <label htmlFor="fc-period" className="text-xs font-mono text-zinc-300 block">
                      Forecast Period {!canForecastAdvanced && <span className="text-amber-300">(12M Starter • 3Y/5Y Pro+)</span>}
                    </label>
                    <select
                      id="fc-period"
                      disabled={!canMarketForecast}
                      value={!canForecastAdvanced ? '12 months' : fcPeriod}
                      onChange={(e) => {
                        const val = e.target.value as '12 months' | '3 years' | '5 years';
                        if (!canForecastAdvanced && val !== '12 months') {
                          showToast(`3-Year & 5-Year Forecasts unlock in PROFESSIONAL (${proPriceStr})+`);
                          onOpenRenewal();
                          setFcPeriod('12 months');
                          return;
                        }
                        setFcPeriod(val);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="12 months">12 months</option>
                      <option value="3 years" disabled={!canForecastAdvanced}>
                        3 years{!canForecastAdvanced ? ' (PRO+)' : ''}
                      </option>
                      <option value="5 years" disabled={!canForecastAdvanced}>
                        5 years{!canForecastAdvanced ? ' (PRO+)' : ''}
                      </option>
                    </select>
                  </div>
                </div>

                {fcError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                    {fcError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <motion.button
                    type="button"
                    whileHover={
                      !canMarketForecast || isGettingForecast || isAccountLocked || !isCreditsLoaded
                        ? undefined
                        : { scale: 1.02 }
                    }
                    whileTap={
                      !canMarketForecast || isGettingForecast || isAccountLocked || !isCreditsLoaded
                        ? undefined
                        : { scale: 0.99 }
                    }
                    transition={{ duration: 0.15 }}
                    disabled={
                      !canMarketForecast ||
                      isGettingForecast ||
                      isAccountLocked ||
                      !isCreditsLoaded
                    }
                    onClick={handleGetForecast}
                    className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition min-h-[46px] ${
                      !canMarketForecast || isAccountLocked || !isCreditsLoaded
                        ? 'bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed'
                        : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                    }`}
                  >
                    {isAccountLocked ? (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span>{lockReasonKind === 'expired' ? 'Plan Expired - Renew' : 'No analyses left'}</span>
                      </>
                    ) : !canMarketForecast ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Get Forecast (-1 CREDIT)</span>
                      </>
                    ) : isGettingForecast ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Computing Forecast...</span>
                      </>
                    ) : !isCreditsLoaded ? (
                      <span>Loading...</span>
                    ) : (
                      <>
                        <TrendingUp className="w-4 h-4" />
                        <span>Get Forecast (-1 CREDIT)</span>
                      </>
                    )}
                  </motion.button>

                  <span className="text-[11px] font-mono text-zinc-400">
                    Projects 12M / 3Y / 5Y Cap Rate, Rent Growth (2-5% YoY) &amp; Appreciation (3-7% YoY)
                  </span>
                </div>
              </div>

              {/* Forecast Results & SVG Chart + Recharts Peer Market Comparison */}
              {fcResult && (
                <FadeInCard className="glass-panel p-6 space-y-6 border border-[#D4AF37]/30">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400 mb-0.5">
                        Last Result - {formatLastResultTimestamp(fcCreatedAt || (fcResult as any).generatedAt)} - {fcResult.city}
                      </div>
                      <div className="text-[11px] font-mono text-[#D4AF37] uppercase tracking-wider">
                        {fcResult.city}, {fcResult.country} • {fcResult.propertyType} • Horizon: {fcResult.period}
                      </div>
                      <h3 className="text-xl font-bold text-white mt-0.5">
                        Market Yield &amp; Capital Growth Projection
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span
                        className={`px-3 py-1 rounded-lg font-bold border ${
                          fcResult.confidence === 'High'
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : fcResult.confidence === 'Medium'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-zinc-700/40 border-white/15 text-zinc-300'
                        }`}
                      >
                        Confidence: {fcResult.confidence}
                      </span>
                      <span
                        className={`px-3 py-1 rounded-lg font-black uppercase border ${
                          fcResult.recommendation === 'Buy'
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : fcResult.recommendation === 'Hold'
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                            : 'bg-rose-500/20 border-rose-400 text-rose-300'
                        }`}
                      >
                        Recommendation: {fcResult.recommendation}
                      </span>
                      <button
                        type="button"
                        disabled={isClearingTool === 'forecast'}
                        onClick={() => handleClearLastResult('forecast')}
                        className="px-3 py-1 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-xs font-mono text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                      >
                        {isClearingTool === 'forecast' ? 'Clearing...' : 'Clear Last Result'}
                      </button>
                    </div>
                  </div>

                  {/* Metrics Grid with Framer Motion CountUp */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Current Avg Cap Rate</div>
                      <div className="text-xl font-black text-white mt-1">
                        <CountUpNumber value={Number(fcResult.currentAvgCapRate) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Forecast Cap (12M)</div>
                      <div className="text-xl font-black text-[#D4AF37] mt-1">
                        <CountUpNumber value={Number(fcResult.forecastCap12M) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Forecast Cap (3Y)</div>
                      <div className="text-xl font-black text-emerald-400 mt-1">
                        <CountUpNumber value={Number(fcResult.forecastCap3Y) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Forecast Cap (5Y)</div>
                      <div className="text-xl font-black text-cyan-400 mt-1">
                        <CountUpNumber value={Number(fcResult.forecastCap5Y) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Rent Growth (12M / {fcResult.period})</div>
                      <div className="text-lg font-black text-emerald-300 mt-1">
                        +<CountUpNumber value={Number(fcResult.rentGrowth12M) || 0} decimals={1} suffix="%" />{' '}
                        <span className="text-xs text-zinc-400">(+{fcResult.rentGrowthSelected}%)</span>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Price Growth (12M / {fcResult.period})</div>
                      <div className="text-lg font-black text-purple-300 mt-1">
                        +<CountUpNumber value={Number(fcResult.priceGrowth12M) || 0} decimals={1} suffix="%" />{' '}
                        <span className="text-xs text-zinc-400">(+{fcResult.priceGrowthSelected}%)</span>
                      </div>
                    </div>
                  </div>

                  {/* Documented Recharts Forecast Trajectory */}
                  {Array.isArray(fcResult.series) && fcResult.series.length >= 2 && (
                    <ForecastTrajectoryChart city={fcResult.city} series={fcResult.series} />
                  )}

                  {/* Documented Forecast Model & Historical Baseline Transparency Box */}
                  <div className="rounded-2xl border border-white/10 bg-black/45 p-4 space-y-3 text-xs font-mono">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2">
                      <span className="font-bold uppercase text-[#D4AF37]">
                        {fcResult.modelSpec?.modelName || 'Documented Forecast Model & Historical Baseline'}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                        {fcResult.modelSpec?.dataType || 'Historical Benchmark + Compounding Model'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      {fcResult.modelSpec?.methodologySummary ||
                        `Calibrated to ${fcResult.city} benchmark avg cap rate (${fcResult.currentAvgCapRate}%) with compounding rent (+${fcResult.rentGrowth12M}% YoY) and capital growth (+${fcResult.priceGrowth12M}% YoY).`}
                    </p>
                    {fcResult.modelSpec?.formulas && fcResult.modelSpec.formulas.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        {fcResult.modelSpec.formulas.map((eq, idx) => (
                          <div key={idx} className="p-2 rounded-lg bg-white/[0.03] border border-white/[0.06] text-[10px] text-zinc-200">
                            {eq}
                          </div>
                        ))}
                      </div>
                    )}
                    {fcResult.historicalBaseline?.historicalPriceIndex && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex flex-wrap items-center justify-between text-[10px] text-zinc-400">
                          <span>{fcResult.historicalBaseline.dataType} (2022=100)</span>
                          <span>
                            Source: {fcResult.historicalBaseline.source} • Updated: {fcResult.historicalBaseline.updatedDate}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-2">
                          {fcResult.historicalBaseline.historicalPriceIndex.map((pt) => (
                            <div key={pt.year} className="p-2 rounded-lg bg-white/[0.03] border border-white/[0.05] text-center">
                              <div className="text-[10px] text-zinc-400">{pt.year}</div>
                              <div className="text-xs font-bold text-white">{pt.index}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Feature 2 Recharts Companion: Cross-Market Yield & Growth Benchmark */}
                  <MarketComparisonChart
                    title={`${fcResult.city} Forecast vs Global Market Benchmarks`}
                    subtitle="Cap Rate (%) vs Annual Rent Growth (%)"
                    secondarySeriesName="Rent Growth YoY (%)"
                    items={[
                      {
                        name: `${fcResult.city} (5Y)`,
                        capRate: Number(fcResult.forecastCap5Y) || fcResult.currentAvgCapRate,
                        secondaryMetric: Number(fcResult.rentGrowth12M) || 0,
                      },
                      ...CROSS_BORDER_DATA.filter(
                        (r) => r.city.toLowerCase() !== fcResult.city.toLowerCase()
                      )
                        .slice(0, 5)
                        .map((r) => ({
                          name: r.city,
                          capRate: r.avgGrossYield,
                          secondaryMetric: r.rentalGrowthYoY,
                        })),
                    ]}
                  />

                  {/* Actions & Disclaimer */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isSavingForecast || isAccountLocked}
                      onClick={handleSaveForecast}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <BookmarkCheck className="w-4 h-4" />
                      <span>{isSavingForecast ? 'Saving...' : `Save to Portfolio (${savedAnalyses.length}/${maxSaved})`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                      onClick={handleExportForecastPdf}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {exportingPdfKey === 'forecast' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{exportingPdfKey === 'forecast' ? 'Exporting...' : 'Export PDF'}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                    <div>
                      Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                      {onOpenLegal ? (
                        <button
                          type="button"
                          onClick={() => onOpenLegal('terms')}
                          className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                        >
                          Terms
                        </button>
                      ) : (
                        'Terms'
                      )}
                      .
                    </div>
                    <div dir="rtl">
                      تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                    </div>
                  </div>
                </FadeInCard>
              )}
            </div>
          )}

          {/* TAB 1D: AI DUE DILIGENCE (PROFESSIONAL / SOVEREIGN ONLY) */}
          {activeTab === 'duediligence' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>AI DUE DILIGENCE • PROFESSIONAL / SOVEREIGN</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    AI Due Diligence
                  </h2>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Pieces Remaining: <strong className="text-[#D4AF37]">{isCreditsLoaded ? `${analysesRemaining} Pieces` : 'Loading...'}</strong>
                </div>
              </div>

              {!canDueDiligence && (
                <div className="p-5 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-mono font-bold text-[#D4AF37]">
                        {isAccountLocked
                          ? lockBannerMessage
                          : 'Upgrade to Professional to unlock AI Due Diligence'}
                      </div>
                      <div className="text-xs font-mono text-zinc-300">
                        {isAccountLocked
                          ? 'Upgrade or renew your subscription to unlock automated Legal, Financial, and Market risk audits.'
                          : 'Upgrade to Professional to audit title, cap rate spreads, and building age risks.'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAccountLocked ? 'Upgrade / Renew' : 'Upgrade Plan'}
                  </button>
                </div>
              )}

              {/* Due Diligence Inputs */}
              <div className={`glass-panel p-6 space-y-5 ${!canDueDiligence ? 'opacity-65' : ''}`}>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Target City */}
                  <div className="space-y-1.5 relative">
                    <label htmlFor="dd-city" className="text-xs font-mono text-zinc-300 block">
                      Target City ({CITIES.length}+ Markets)
                    </label>
                    <input
                      id="dd-city"
                      type="text"
                      disabled={!canDueDiligence}
                      lang="en"
                      dir="ltr"
                      autoComplete="off"
                      value={ddCityComboInput}
                      onFocus={() => canDueDiligence && setDdCityOpen(true)}
                      onBlur={() => setTimeout(() => setDdCityOpen(false), 180)}
                      onChange={(e) => {
                        setDdCityComboInput(e.target.value);
                        setDdCityOpen(true);
                      }}
                      placeholder="Type 1+ letter (e.g. M -> Muscat, Madrid...)"
                      style={EN_INPUT_STYLE}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    />
                    {ddCityOpen && canDueDiligence && (
                      <div className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-2xl">
                        {ddCityOptions.length === 0 ? (
                          <div className="px-3 py-2 text-xs font-mono text-rose-300">
                            City not found, please select from list
                          </div>
                        ) : (
                          ddCityOptions.map((c) => (
                            <button
                              key={`dd-${c.city}-${c.countryCode}`}
                              type="button"
                              onMouseDown={() => {
                                setDdCityComboInput(formatCityOptionLabel(c));
                                setDdCityOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-200 hover:bg-[#D4AF37] hover:text-black transition cursor-pointer flex items-center justify-between"
                            >
                              <span>{formatCityOptionLabel(c)}</span>
                              <span className="text-[10px] opacity-75">{c.avgCapRate}% Cap &bull; {c.currency}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Property Type */}
                  <div className="space-y-1.5">
                    <label htmlFor="dd-prop-type" className="text-xs font-mono text-zinc-300 block">
                      Property Type
                    </label>
                    <select
                      id="dd-prop-type"
                      disabled={!canDueDiligence}
                      value={ddPropType}
                      onChange={(e) => setDdPropType(e.target.value as 'Apartment' | 'Villa' | 'Commercial')}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="Apartment">Apartment</option>
                      <option value="Villa">Villa</option>
                      <option value="Commercial">Commercial</option>
                    </select>
                  </div>

                  {/* Ownership Type */}
                  <div className="space-y-1.5">
                    <label htmlFor="dd-ownership" className="text-xs font-mono text-zinc-300 block">
                      Ownership Type
                    </label>
                    <select
                      id="dd-ownership"
                      disabled={!canDueDiligence}
                      value={ddOwnershipType}
                      onChange={(e) => setDdOwnershipType(e.target.value as 'Freehold' | 'Leasehold')}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="Freehold">Freehold</option>
                      <option value="Leasehold">Leasehold</option>
                    </select>
                  </div>

                  {/* Property Price ($) */}
                  <div className="space-y-1.5">
                    <label htmlFor="dd-price" className="text-xs font-mono text-zinc-300 block">
                      Property Price ($)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <span className="text-xs font-mono text-zinc-400 mr-1.5">$</span>
                      <input
                        id="dd-price"
                        type="text"
                        disabled={!canDueDiligence}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={ddPriceDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setDdPriceDraft(clean);
                          setDdPriceUSD(Math.max(0, parseEnglishNumber(clean, 0)));
                        }}
                        onBlur={() => setDdPriceDraft(String(ddPriceUSD || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {formatUsdInputDisplay(ddPriceUSD)}
                    </div>
                  </div>

                  {/* Gross Monthly Rent ($/mo) */}
                  <div className="space-y-1.5">
                    <label htmlFor="dd-rent" className="text-xs font-mono text-zinc-300 block">
                      Gross Monthly Rent ($/mo)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <span className="text-xs font-mono text-zinc-400 mr-1.5">$</span>
                      <input
                        id="dd-rent"
                        type="text"
                        disabled={!canDueDiligence}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={ddRentDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setDdRentDraft(clean);
                          setDdRentUSD(Math.max(0, parseEnglishNumber(clean, 0)));
                        }}
                        onBlur={() => setDdRentDraft(String(ddRentUSD || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {formatUsdInputDisplay(ddRentUSD)} / mo
                    </div>
                  </div>

                  {/* Building Age (years) */}
                  <div className="space-y-1.5">
                    <label htmlFor="dd-age" className="text-xs font-mono text-zinc-300 block">
                      Building Age (years)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <input
                        id="dd-age"
                        type="text"
                        disabled={!canDueDiligence}
                        lang="en"
                        dir="ltr"
                        inputMode="numeric"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={ddAgeDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setDdAgeDraft(clean);
                          setDdBuildingAge(Math.max(0, Math.min(200, Math.round(parseEnglishNumber(clean, 0)))));
                        }}
                        onBlur={() => setDdAgeDraft(String(ddBuildingAge))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                      <span className="text-xs font-mono text-zinc-400">yrs</span>
                    </div>
                  </div>
                </div>

                {ddError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                    {ddError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <motion.button
                    type="button"
                    whileHover={
                      !canDueDiligence || isRunningDd || isAccountLocked || !isCreditsLoaded
                        ? undefined
                        : { scale: 1.02 }
                    }
                    whileTap={
                      !canDueDiligence || isRunningDd || isAccountLocked || !isCreditsLoaded
                        ? undefined
                        : { scale: 0.99 }
                    }
                    transition={{ duration: 0.15 }}
                    disabled={!canDueDiligence || isRunningDd || isAccountLocked || !isCreditsLoaded}
                    onClick={handleRunDueDiligence}
                    className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition min-h-[46px] ${
                      !canDueDiligence || isAccountLocked || !isCreditsLoaded
                        ? 'bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed'
                        : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                    }`}
                  >
                    {isAccountLocked ? (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span>{lockReasonKind === 'expired' ? 'Plan Expired - Renew' : 'No analyses left'}</span>
                      </>
                    ) : !canDueDiligence ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Run Due Diligence (-2 CREDITS)</span>
                      </>
                    ) : isRunningDd ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Auditing Risks...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Run Due Diligence (-2 CREDITS)</span>
                      </>
                    )}
                  </motion.button>

                  <span className="text-[11px] font-mono text-zinc-400">
                    Audits Legal Tenure, Transfer Tax, Cap Rate Spread, Rent Comp, Building Age &amp; Market Risk
                  </span>
                </div>
              </div>

              {/* Due Diligence Output + Feature 2 Risk Scenario Audit Rechart */}
              {ddResult && (
                <FadeInCard className="glass-panel p-6 space-y-6 border border-[#D4AF37]/30">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400 mb-0.5">
                        Last Result - {formatLastResultTimestamp(ddCreatedAt || ddResult.generatedAt)} - {ddResult.city}
                      </div>
                      <div className="text-[11px] font-mono text-[#D4AF37] uppercase tracking-wider">
                        {ddResult.city}, {ddResult.country} • {ddResult.propertyType} • {ddResult.ownershipType} • {ddResult.buildingAge} yrs
                      </div>
                      <h3 className="text-xl font-bold text-white mt-0.5">
                        Risk Score &amp; Institutional Checklist
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span
                        className={`px-3 py-1.5 rounded-lg font-black border ${
                          ddResult.riskScore >= 75
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : ddResult.riskScore >= 50
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-rose-500/20 border-rose-400 text-rose-300'
                        }`}
                      >
                        Risk Score: <CountUpNumber value={Number(ddResult.riskScore) || 0} suffix="/100" />
                      </span>
                      <span
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          ddResult.verdict.startsWith('Low Risk')
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : ddResult.verdict.startsWith('Medium Risk')
                            ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#D4AF37]'
                            : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        {ddResult.verdict}
                      </span>
                      <button
                        type="button"
                        disabled={isClearingTool === 'due_diligence'}
                        onClick={() => handleClearLastResult('due_diligence')}
                        className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-xs font-mono text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                      >
                        {isClearingTool === 'due_diligence' ? 'Clearing...' : 'Clear Last Result'}
                      </button>
                    </div>
                  </div>

                  {/* Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Property Cap Rate</div>
                      <div className="text-xl font-black text-white mt-1">
                        <CountUpNumber value={Number(ddResult.propertyCapRate) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">{ddResult.city} Avg Cap Rate</div>
                      <div className="text-xl font-black text-[#D4AF37] mt-1">
                        <CountUpNumber value={Number(ddResult.cityAvgCapRate) || 0} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Rent vs Market Est.</div>
                      <div className="text-base font-black text-emerald-300 mt-1">
                        ${ddResult.monthlyRent.toLocaleString('en-US')} <span className="text-xs text-zinc-400">/ ${ddResult.marketAvgRent.toLocaleString('en-US')}</span>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">OPEX / Vacancy / Growth</div>
                      <div className="text-base font-black text-cyan-300 mt-1">
                        {ddResult.estimatedOpexPct}% / {ddResult.estVacancyPct}% / +{ddResult.estPriceGrowthPct}%
                      </div>
                    </div>
                  </div>

                  {/* Recharts Risk Resilience Chart */}
                  <RiskScenarioChart
                    mode="risk-audit"
                    auditItems={ddResult.checklist}
                    overallRiskScore={ddResult.riskScore}
                  />

                  {/* Checklist Table */}
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Category</TableHead>
                        <TableHead>Audit Item</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Assessment Notes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ddResult.checklist.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="font-bold text-[#D4AF37] whitespace-nowrap">
                            {row.category}
                          </TableCell>
                          <TableCell className="text-white font-semibold whitespace-nowrap">
                            {row.item}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-[11px] ${
                                row.status === 'Pass'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : row.status === 'Warning'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              }`}
                            >
                              {row.status === 'Pass' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : row.status === 'Warning' ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              <span>{row.status}</span>
                            </span>
                          </TableCell>
                          <TableCell className="text-zinc-300 leading-relaxed">{row.note}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  {/* Save + Export PDF */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isSavingDd || isAccountLocked}
                      onClick={handleSaveDueDiligence}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <BookmarkCheck className="w-4 h-4" />
                      <span>{isSavingDd ? 'Saving...' : `Save to Portfolio (${savedAnalyses.length}/${maxSaved})`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                      onClick={handleExportDueDiligencePdf}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {exportingPdfKey === 'dd' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{exportingPdfKey === 'dd' ? 'Exporting...' : 'Export PDF'}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                    <div>
                      Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                      {onOpenLegal ? (
                        <button
                          type="button"
                          onClick={() => onOpenLegal('terms')}
                          className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                        >
                          Terms
                        </button>
                      ) : (
                        'Terms'
                      )}
                      .
                    </div>
                    <div dir="rtl">
                      تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                    </div>
                  </div>
                </FadeInCard>
              )}

              <Suspense fallback={<TabSkeleton />}>
              <DocumentDueDiligencePanel
                userEmail={user.email}
                canDueDiligence={canDueDiligence}
                isAccountLocked={isAccountLocked}
                financialModel={{
                  city: resolveCityFromInput(ddCityComboInput)?.city || 'Muscat',
                  priceUSD: ddPriceUSD,
                  monthlyRentUSD: ddRentUSD,
                  hoaUSD,
                  ownershipType: ddOwnershipType,
                }}
                persistedDocResult={user.lastResults?.due_diligence_docs || null}
                onResultCreated={(docResult, billingPatch: any) => {
                  const bpLeft = typeof billingPatch?.analysesLeft === 'number' ? billingPatch.analysesLeft : analysesRemaining;
                  const bpExtra =
                    typeof billingPatch?.extraCredits === 'number'
                      ? billingPatch.extraCredits
                      : planAnalysesRemaining > 0
                      ? creditsBalance
                      : Math.max(0, bpLeft);
                  const bpPlanLeft =
                    typeof billingPatch?.planAnalysesLeft === 'number'
                      ? billingPatch.planAnalysesLeft
                      : isPackageExpired
                      ? 0
                      : Math.max(0, bpLeft - bpExtra);
                  onUpdateUser({
                    ...user,
                    ...(typeof billingPatch?.analysesLeft === 'number'
                      ? {
                          analysesLeft: bpLeft,
                          freeAnalyses: bpLeft,
                          freeAnalysesLeft: bpLeft,
                          planAnalysesLeft: bpPlanLeft,
                          extraCredits: bpExtra,
                          creditsBalance: bpExtra,
                        }
                      : {}),
                    ...(typeof billingPatch?.analysesUsed === 'number'
                      ? { analysesUsed: billingPatch.analysesUsed }
                      : {}),
                    lastResults: {
                      ...(user.lastResults || {}),
                      due_diligence_docs: docResult,
                    },
                  });
                  showToast('Document Due Diligence scan complete.');
                }}
                onOpenRenewal={onOpenRenewal}
                onOpenLegal={onOpenLegal}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 1E: GLOBAL PORTFOLIO OPTIMIZER */}
          {activeTab === 'optimizer' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/25 text-xs font-mono text-purple-300 mb-2">
                    <PieChart className="w-3.5 h-3.5" />
                    <span>GLOBAL PORTFOLIO OPTIMIZER • PRO / SOVEREIGN / ENTERPRISE</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Global Portfolio Optimizer
                  </h2>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Pieces Remaining: <strong className="text-[#D4AF37]">{isCreditsLoaded ? `${analysesRemaining} Pieces` : 'Loading...'}</strong>
                </div>
              </div>

              {!canPortfolioOptimizer && (
                <div className="p-5 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-mono font-bold text-[#D4AF37]">
                        {isAccountLocked
                          ? lockBannerMessage
                          : 'Upgrade to Professional to unlock Global Portfolio Optimizer'}
                      </div>
                      <div className="text-xs font-mono text-zinc-300">
                        {isAccountLocked
                          ? 'Renew or upgrade your plan to allocate capital across global markets.'
                          : `Multi-city capital allocation optimization unlocks in PROFESSIONAL (${proPriceStr}) and above.`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAccountLocked ? 'Upgrade / Renew' : 'Upgrade Plan'}
                  </button>
                </div>
              )}

              {/* Optimizer Inputs */}
              <div className={`glass-panel p-6 space-y-5 ${!canPortfolioOptimizer ? 'opacity-65' : ''}`}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Total Capital ($) */}
                  <div className="space-y-1.5">
                    <label htmlFor="opt-capital" className="text-xs font-mono text-zinc-300 block">
                      Total Capital ($)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <span className="text-xs font-mono text-zinc-400 mr-1.5">$</span>
                      <input
                        id="opt-capital"
                        type="text"
                        disabled={!canPortfolioOptimizer}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={optCapitalDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setOptCapitalDraft(clean);
                          setOptCapitalUSD(Math.max(0, parseEnglishNumber(clean, 0)));
                        }}
                        onBlur={() => setOptCapitalDraft(String(optCapitalUSD || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {formatUsdInputDisplay(optCapitalUSD)}
                    </div>
                  </div>

                  {/* Risk Profile */}
                  <div className="space-y-1.5">
                    <label htmlFor="opt-risk" className="text-xs font-mono text-zinc-300 block">
                      Risk Tolerance
                    </label>
                    <select
                      id="opt-risk"
                      disabled={!canPortfolioOptimizer}
                      value={optRisk}
                      onChange={(e) => setOptRisk(e.target.value as 'Low' | 'Medium' | 'High')}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    >
                      <option value="Low">Low (Core Preservation)</option>
                      <option value="Medium">Medium (Balanced Yield &amp; Stability)</option>
                      <option value="High">High (Maximum Yield Tilt)</option>
                    </select>
                  </div>

                  {/* Target Cities (2-3 multi-select) */}
                  <div className="space-y-1.5 relative">
                    <label htmlFor="opt-city-search" className="text-xs font-mono text-zinc-300 block">
                      Target Cities (2-3 from {CITIES.length}+ Markets)
                    </label>
                    <input
                      id="opt-city-search"
                      type="text"
                      disabled={!canPortfolioOptimizer || optSelectedCities.length >= 3}
                      lang="en"
                      dir="ltr"
                      autoComplete="off"
                      value={optCityComboInput}
                      onFocus={() => canPortfolioOptimizer && setOptCityOpen(true)}
                      onBlur={() => setTimeout(() => setOptCityOpen(false), 180)}
                      onChange={(e) => {
                        setOptCityComboInput(e.target.value);
                        setOptCityOpen(true);
                      }}
                      placeholder={
                        optSelectedCities.length >= 3
                          ? '3/3 cities selected'
                          : 'Add city... e.g. London, Singapore'
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    />
                    {optCityOpen && canPortfolioOptimizer && optSelectedCities.length < 3 && (
                      <div className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-2xl">
                        {optCityOptions.length === 0 ? (
                          <div className="px-3 py-2 text-xs font-mono text-rose-300">
                            City not found, please select from list
                          </div>
                        ) : (
                          optCityOptions.map((c) => {
                            const already = optSelectedCities.some(
                              (sc) => sc.toLowerCase() === c.city.toLowerCase()
                            );
                            return (
                              <button
                                key={`opt-${c.city}-${c.countryCode}`}
                                type="button"
                                disabled={already}
                                onMouseDown={() => handleAddOptimizerCity(c)}
                                className={`w-full text-left px-3 py-2 text-xs font-mono transition flex items-center justify-between ${
                                  already
                                    ? 'text-zinc-500 bg-white/[0.02] cursor-default'
                                    : 'text-zinc-200 hover:bg-[#D4AF37] hover:text-black cursor-pointer'
                                }`}
                              >
                                <span>{formatCityOptionLabel(c)}</span>
                                <span className="text-[10px] opacity-75">
                                  {already ? 'Selected' : `Avg ${c.avgCapRate}%`}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {optSelectedCities.map((cName) => (
                        <span
                          key={cName}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-mono text-[#D4AF37]"
                        >
                          <span>{cName}</span>
                          {canPortfolioOptimizer && (
                            <button
                              type="button"
                              onClick={() => handleRemoveOptimizerCity(cName)}
                              className="hover:text-white cursor-pointer"
                              aria-label={`Remove ${cName}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      ))}
                      <span className="text-[10px] font-mono text-zinc-500">
                        ({optSelectedCities.length}/3 cities selected • min 2)
                      </span>
                    </div>
                  </div>
                </div>

                {optError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                    {optError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={!canPortfolioOptimizer || isRunningOpt || isAccountLocked || !isCreditsLoaded}
                    onClick={handleOptimizePortfolio}
                    className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition min-h-[46px] ${
                      !canPortfolioOptimizer || isAccountLocked || !isCreditsLoaded
                        ? 'bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed'
                        : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                    }`}
                  >
                    {isAccountLocked ? (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span>{lockReasonKind === 'expired' ? 'Plan Expired - Renew' : 'No analyses left'}</span>
                      </>
                    ) : !canPortfolioOptimizer ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Optimize Portfolio (-2 CREDITS)</span>
                      </>
                    ) : isRunningOpt ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Optimizing Allocation...</span>
                      </>
                    ) : (
                      <>
                        <PieChart className="w-4 h-4" />
                        <span>Optimize Portfolio (-2 CREDITS)</span>
                      </>
                    )}
                  </button>

                  <span className="text-[11px] font-mono text-zinc-400">
                    Computes optimal 100% cross-border capital weights, blended yield &amp; diversification score
                  </span>
                </div>
              </div>

              {/* Optimizer Output */}
              {optResult && (
                <div className="glass-panel p-6 space-y-6 border border-[#D4AF37]/30">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400 mb-0.5">
                        Last Result - {formatLastResultTimestamp(optCreatedAt || optResult.generatedAt)} - {optResult.cities.join(' + ')}
                      </div>
                      <h3 className="text-xl font-bold text-white">
                        Optimal Cross-Border Capital Allocation ({optResult.risk} Risk)
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={isClearingTool === 'portfolio_optimizer'}
                      onClick={() => handleClearLastResult('portfolio_optimizer')}
                      className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-xs font-mono text-zinc-300 hover:text-rose-200 cursor-pointer transition self-start sm:self-auto"
                    >
                      {isClearingTool === 'portfolio_optimizer' ? 'Clearing...' : 'Clear Last Result'}
                    </button>
                  </div>

                  {/* Summary KPIs */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Total Capital Allocated</div>
                      <div className="text-xl font-black text-white mt-1">
                        {formatPrice(optResult.totalCapital, 'USD')}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Total Est. Annual Income</div>
                      <div className="text-xl font-black text-emerald-400 mt-1">
                        {formatPrice(optResult.totalEstAnnualIncomeUSD, 'USD')}/yr
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Blended Cap Rate</div>
                      <div className="text-xl font-black text-[#D4AF37] mt-1">
                        {optResult.blendedCapRate}%
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Diversification Score</div>
                      <div className="text-xl font-black text-purple-300 mt-1">
                        {optResult.diversificationScore}/100
                      </div>
                    </div>
                  </div>

                  {/* Pie Chart + Allocation Table */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                    <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-black/50 border border-white/10">
                      {(() => {
                        const colors = ['#D4AF37', '#34d399', '#a855f7'];
                        let cumulativePct = 0;
                        const R = 64;
                        const C = 2 * Math.PI * R;
                        return (
                          <>
                            <svg viewBox="0 0 180 180" className="w-44 h-44 -rotate-90">
                              {optResult.allocations.map((row, idx) => {
                                const segLen = (row.allocationPct / 100) * C;
                                const offset = -((cumulativePct / 100) * C);
                                cumulativePct += row.allocationPct;
                                return (
                                  <circle
                                    key={row.city}
                                    cx="90"
                                    cy="90"
                                    r={R}
                                    fill="transparent"
                                    stroke={colors[idx % colors.length]}
                                    strokeWidth="28"
                                    strokeDasharray={`${segLen} ${C}`}
                                    strokeDashoffset={offset}
                                  />
                                );
                              })}
                            </svg>
                            <div className="w-full space-y-1.5 mt-3 font-mono text-xs">
                              {optResult.allocations.map((row, idx) => (
                                <div key={row.city} className="flex items-center justify-between">
                                  <span className="flex items-center gap-2 text-zinc-300">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full inline-block"
                                      style={{ backgroundColor: colors[idx % colors.length] }}
                                    />
                                    <span>{row.city}</span>
                                  </span>
                                  <span className="font-bold text-white">{row.allocationPct}%</span>
                                </div>
                              ))}
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="lg:col-span-8">
                      <div className="md:hidden space-y-2.5 font-mono text-xs tabular-nums">
                        {optResult.allocations.map((row) => (
                          <div key={row.city} className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="font-bold text-white">{row.city}</div>
                                <div className="text-[10px] text-zinc-500">{row.country}</div>
                              </div>
                              <span className="text-[#D4AF37] font-bold">{row.allocationPct}%</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/10">
                              <div>
                                <div className="text-[10px] text-zinc-500">Amount</div>
                                <div className="text-white font-semibold">{formatPrice(row.amountUSD, 'USD')}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-zinc-500">Cap</div>
                                <div className="text-cyan-300">{row.estCapRate}%</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-zinc-500">Est Rent</div>
                                <div className="text-emerald-400 font-bold">{formatPrice(row.estAnnualRentUSD, 'USD')}/yr</div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
                        <thead>
                          <tr className="border-b border-white/10 text-zinc-400 uppercase text-[10px]">
                            <th className="py-3 pr-3">City</th>
                            <th className="py-3 pr-3">Allocation (%)</th>
                            <th className="py-3 pr-3">Amount ($)</th>
                            <th className="py-3 pr-3">Est. Cap Rate (%)</th>
                            <th className="py-3 text-right">Est. Annual Rent ($)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {optResult.allocations.map((row) => (
                            <tr key={row.city} className="hover:bg-white/[0.03]">
                              <td className="py-3.5 pr-3">
                                <div className="font-bold text-white">{row.city}</div>
                                <div className="text-[10px] text-zinc-500">{row.country}</div>
                              </td>
                              <td className="py-3.5 pr-3 text-[#D4AF37] font-bold">{row.allocationPct}%</td>
                              <td className="py-3.5 pr-3 text-white font-semibold">
                                {formatPrice(row.amountUSD, 'USD')}
                              </td>
                              <td className="py-3.5 pr-3 text-cyan-300">{row.estCapRate}%</td>
                              <td className="py-3.5 text-right text-emerald-400 font-bold">
                                {formatPrice(row.estAnnualRentUSD, 'USD')}/yr
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      </div>
                    </div>
                  </div>

                  {/* Save + Export PDF */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isSavingOpt || isAccountLocked}
                      onClick={handleSaveOptimizer}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <BookmarkCheck className="w-4 h-4" />
                      <span>{isSavingOpt ? 'Saving...' : `Save (${savedAnalyses.length}/${maxSaved})`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                      onClick={handleExportOptimizerPdf}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {exportingPdfKey === 'optimizer' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{exportingPdfKey === 'optimizer' ? 'Exporting...' : 'Export PDF'}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                    <div>
                      Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                      {onOpenLegal ? (
                        <button
                          type="button"
                          onClick={() => onOpenLegal('terms')}
                          className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                        >
                          Terms
                        </button>
                      ) : (
                        'Terms'
                      )}
                      .
                    </div>
                    <div dir="rtl">
                      تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 1F: INSTITUTIONAL AI ADVISOR */}
          {activeTab === 'advisor' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/25 text-xs font-mono text-purple-300 mb-2">
                    <Bot className="w-3.5 h-3.5" />
                    <span>INSTITUTIONAL AI ADVISOR • PRO / SOVEREIGN / ENTERPRISE</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Institutional AI Advisor
                  </h2>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Pieces Remaining: <strong className="text-[#D4AF37]">{isCreditsLoaded ? `${analysesRemaining} Pieces` : 'Loading...'}</strong>
                </div>
              </div>

              {!canInstitutionalAdvisor && (
                <div className="p-5 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-mono font-bold text-[#D4AF37]">
                        {isAccountLocked
                          ? lockBannerMessage
                          : 'Upgrade to Professional to unlock Institutional AI Advisor'}
                      </div>
                      <div className="text-xs font-mono text-zinc-300">
                        {isAccountLocked
                          ? 'Renew or upgrade your plan to consult the Institutional AI Advisor.'
                          : `Bespoke investment memos comparing global cap rates, tax regimes, and capital budgets unlock in PROFESSIONAL (${proPriceStr})+.`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAccountLocked ? 'Upgrade / Renew' : 'Upgrade Plan'}
                  </button>
                </div>
              )}

              {/* Advisor Inputs */}
              <div className={`glass-panel p-6 space-y-5 ${!canInstitutionalAdvisor ? 'opacity-65' : ''}`}>
                <div className="space-y-1.5">
                  <label htmlFor="adv-question" className="text-xs font-mono text-zinc-300 block">
                    Investment Question
                  </label>
                  <textarea
                    id="adv-question"
                    rows={3}
                    disabled={!canInstitutionalAdvisor}
                    lang="en"
                    dir="ltr"
                    value={advQuestion}
                    onChange={(e) => setAdvQuestion(e.target.value)}
                    placeholder="e.g. Should I invest $1M in Muscat or Dubai?"
                    className="w-full p-3.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Target City */}
                  <div className="space-y-1.5 relative">
                    <label htmlFor="adv-city" className="text-xs font-mono text-zinc-300 block">
                      Primary Target City ({CITIES.length}+ Markets)
                    </label>
                    <input
                      id="adv-city"
                      type="text"
                      disabled={!canInstitutionalAdvisor}
                      lang="en"
                      dir="ltr"
                      autoComplete="off"
                      value={advCityComboInput}
                      onFocus={() => canInstitutionalAdvisor && setAdvCityOpen(true)}
                      onBlur={() => setTimeout(() => setAdvCityOpen(false), 180)}
                      onChange={(e) => {
                        setAdvCityComboInput(e.target.value);
                        setAdvCityOpen(true);
                      }}
                      placeholder="Type city... e.g. Muscat"
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#D4AF37] text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                    />
                    {advCityOpen && canInstitutionalAdvisor && (
                      <div className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-zinc-950 border border-[#D4AF37]/40 shadow-2xl">
                        {advCityOptions.length === 0 ? (
                          <div className="px-3 py-2 text-xs font-mono text-rose-300">
                            City not found, please select from list
                          </div>
                        ) : (
                          advCityOptions.map((c) => (
                            <button
                              key={`adv-${c.city}-${c.countryCode}`}
                              type="button"
                              onMouseDown={() => {
                                setAdvCityComboInput(formatCityOptionLabel(c));
                                setAdvCityOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-200 hover:bg-[#D4AF37] hover:text-black transition cursor-pointer flex items-center justify-between"
                            >
                              <span>{formatCityOptionLabel(c)}</span>
                              <span className="text-[10px] opacity-75">Avg {c.avgCapRate}%</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Budget ($) */}
                  <div className="space-y-1.5">
                    <label htmlFor="adv-budget" className="text-xs font-mono text-zinc-300 block">
                      Capital Budget ($)
                    </label>
                    <div className="flex items-center rounded-xl bg-black/50 border border-white/15 focus-within:border-[#D4AF37] px-3">
                      <span className="text-xs font-mono text-zinc-400 mr-1.5">$</span>
                      <input
                        id="adv-budget"
                        type="text"
                        disabled={!canInstitutionalAdvisor}
                        lang="en"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        style={EN_INPUT_STYLE}
                        value={advBudgetDraft}
                        onChange={(e) => {
                          const clean = sanitizeEnglishDecimal(e.target.value, false);
                          setAdvBudgetDraft(clean);
                          setAdvBudgetUSD(Math.max(0, parseEnglishNumber(clean, 0)));
                        }}
                        onBlur={() => setAdvBudgetDraft(String(advBudgetUSD || 0))}
                        className="w-full py-2.5 bg-transparent text-white font-mono text-sm outline-none disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {formatUsdInputDisplay(advBudgetUSD)}
                    </div>
                  </div>
                </div>

                {advError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                    {advError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={!canInstitutionalAdvisor || isAskingAdvisor || isAccountLocked || !isCreditsLoaded}
                    onClick={handleAskAdvisor}
                    className={`px-6 py-3.5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition min-h-[46px] ${
                      !canInstitutionalAdvisor || isAccountLocked || !isCreditsLoaded
                        ? 'bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed'
                        : 'bg-[#D4AF37] hover:bg-[#F3E5AB] text-black cursor-pointer shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                    }`}
                  >
                    {isAccountLocked ? (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span>{lockReasonKind === 'expired' ? 'Plan Expired - Renew' : 'No analyses left'}</span>
                      </>
                    ) : !canInstitutionalAdvisor ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Ask Advisor (-2 CREDITS)</span>
                      </>
                    ) : isAskingAdvisor ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Drafting Institutional Memo...</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-4 h-4" />
                        <span>Ask Advisor (-2 CREDITS)</span>
                      </>
                    )}
                  </button>

                  <span className="text-[11px] font-mono text-zinc-400">
                    Generates market-grounded Buy/Hold/Wait memo with cap rate spread, risk factors &amp; next steps
                  </span>
                </div>
              </div>

              {/* Advisor Output */}
              {advResult && (
                <div className="glass-panel p-6 space-y-6 border border-[#D4AF37]/30">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400 mb-0.5">
                        Last Result - {formatLastResultTimestamp(advCreatedAt || advResult.generatedAt)} - {advResult.city}
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                        {advResult.headline}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-3 py-1.5 rounded-lg font-mono font-black text-xs uppercase border ${
                          advResult.recommendation === 'Buy'
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : advResult.recommendation === 'Hold'
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                            : 'bg-rose-500/20 border-rose-400 text-rose-300'
                        }`}
                      >
                        {advResult.recommendation}
                      </span>
                      <button
                        type="button"
                        disabled={isClearingTool === 'advisor'}
                        onClick={() => handleClearLastResult('advisor')}
                        className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-rose-500/20 hover:border-rose-500/40 text-xs font-mono text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                      >
                        {isClearingTool === 'advisor' ? 'Clearing...' : 'Clear Last Result'}
                      </button>
                    </div>
                  </div>

                  {/* Quick Metrics Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Target City</div>
                      <div className="text-base font-bold text-white mt-1">
                        {advResult.city}, {advResult.country}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Benchmark Cap Rate</div>
                      <div className="text-xl font-black text-[#D4AF37] mt-1">
                        {advResult.cityAvgCapRate}%
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Deployment Budget</div>
                      <div className="text-xl font-black text-white mt-1">
                        {formatPrice(advResult.budget, 'USD')}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <div className="text-[10px] uppercase text-zinc-400">Est. Annual Net Income</div>
                      <div className="text-xl font-black text-emerald-400 mt-1">
                        {formatPrice(advResult.estAnnualIncomeUSD, 'USD')}/yr
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono">
                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5">
                      <div className="text-xs font-bold uppercase text-[#D4AF37]">
                        Reasoning
                      </div>
                      <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                        {advResult.reasoning.map((item, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-emerald-400 font-bold mt-0.5">&bull;</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5">
                      <div className="text-xs font-bold uppercase text-amber-300">
                        Risk Factors
                      </div>
                      <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                        {advResult.riskFactors.map((item, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-amber-400 font-bold mt-0.5">&bull;</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-2.5">
                      <div className="text-xs font-bold uppercase text-cyan-300">
                        Recommended Next Steps
                      </div>
                      <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                        {advResult.nextSteps.map((item, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-cyan-400 font-bold mt-0.5">{i + 1}.</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Save + Export PDF */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isSavingAdv || isAccountLocked}
                      onClick={handleSaveAdvisor}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <BookmarkCheck className="w-4 h-4" />
                      <span>{isSavingAdv ? 'Saving...' : `Save (${savedAnalyses.length}/${maxSaved})`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPlanExpiredBlocked || exportingPdfKey !== null}
                      onClick={handleExportAdvisorPdf}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-black border border-purple-500/40 text-purple-200 font-mono font-bold text-xs cursor-pointer transition flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {exportingPdfKey === 'advisor' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (!canPdfExport || isPlanExpiredBlocked) ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{exportingPdfKey === 'advisor' ? 'Exporting...' : 'Export PDF'}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 space-y-1 leading-relaxed">
                    <div>
                      Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in{' '}
                      {onOpenLegal ? (
                        <button
                          type="button"
                          onClick={() => onOpenLegal('terms')}
                          className="text-zinc-400 underline hover:text-[#D4AF37] cursor-pointer"
                        >
                          Terms
                        </button>
                      ) : (
                        'Terms'
                      )}
                      .
                    </div>
                    <div dir="rtl">
                      تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 1G: ANALYZE FROM IMAGE / PDF */}
          {activeTab === 'fileanalyze' && (
            <div className="max-w-6xl mx-auto">
              <Suspense fallback={<TabSkeleton />}>
              <AnalyzeFromFileTab
                userEmail={user.email}
                planDisplay={license.displayName}
                currentCurrency={currentCurrency}
                isAccountLocked={isAccountLocked}
                isPlanExpired={isPlanExpiredBlocked}
                lockBannerMessage={lockBannerMessage}
                analysesLeftStr={analysesLeftStr}
                canPdfExport={canPdfExport}
                canMemorandumPdf={canMemorandumPdf}
                imagePdfUsed={user.imagePdfUsed ?? 0}
                imagePdfLimit={user.imagePdfLimit ?? PLANS[license.planKey].imagePdfLimit}
                isFreeTier={license.planKey === 'free'}
                branding={canWhiteLabelReports ? user.branding || null : null}
                persistedReport={user.lastResults?.file_analysis || null}
                onReportCreated={(report, billingPatch: any) => {
                  const bpLeft = typeof billingPatch?.analysesLeft === 'number' ? billingPatch.analysesLeft : analysesRemaining;
                  const bpExtra =
                    typeof billingPatch?.extraCredits === 'number'
                      ? billingPatch.extraCredits
                      : planAnalysesRemaining > 0
                      ? creditsBalance
                      : Math.max(0, bpLeft);
                  const bpPlanLeft =
                    typeof billingPatch?.planAnalysesLeft === 'number'
                      ? billingPatch.planAnalysesLeft
                      : isPackageExpired
                      ? 0
                      : Math.max(0, bpLeft - bpExtra);
                  onUpdateUser({
                    ...user,
                    ...(typeof billingPatch?.analysesLeft === 'number'
                      ? {
                          analysesLeft: bpLeft,
                          freeAnalyses: bpLeft,
                          freeAnalysesLeft: bpLeft,
                          planAnalysesLeft: bpPlanLeft,
                          extraCredits: bpExtra,
                          creditsBalance: bpExtra,
                        }
                      : {}),
                    ...(typeof billingPatch?.analysesUsed === 'number'
                      ? { analysesUsed: billingPatch.analysesUsed }
                      : {}),
                    ...(typeof billingPatch?.imagePdfUsed === 'number'
                      ? { imagePdfUsed: billingPatch.imagePdfUsed }
                      : {}),
                    ...(typeof billingPatch?.pdfsUsed === 'number'
                      ? { pdfsUsed: billingPatch.pdfsUsed }
                      : {}),
                    lastResults: {
                      ...(user.lastResults || {}),
                      file_analysis: report,
                    },
                  });
                  showToast(`Underwriting generated from "${report.fileName}"`);
                }}
                onClearPersisted={async () => {
                  try {
                    await fetch('/api/app?action=clear-last-result', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({
                        email: user.email,
                        login_email: user.email,
                        tool: 'file_analysis',
                      }),
                    });
                  } catch {}
                  onUpdateUser({
                    ...user,
                    lastResults: {
                      ...(user.lastResults || {}),
                      file_analysis: null,
                    },
                  });
                  showToast('Cleared file analysis report.');
                }}
                onSaveToPortfolio={handleSaveFileAnalysisToPortfolio}
                onOpenRenewal={onOpenRenewal}
                onOpenLegal={onOpenLegal}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 1H: AI PROPERTY STUDIO */}
          {activeTab === 'studio' && (
            <div className="max-w-6xl mx-auto">
              <Suspense fallback={<TabSkeleton />}>
              <PropertyStudioTab
                userEmail={user.email}
                userName={user.name}
                aiListingsUsed={user.aiListingsUsed ?? 0}
                aiListingLimit={user.aiListingLimit ?? PLANS[license.planKey].aiListingLimit}
                isAccountLocked={isAccountLocked}
                isPlanExpired={isPlanExpiredBlocked}
                isFreeTier={license.planKey === 'free'}
                canPdfExport={canPdfExport}
                canMemorandumPdf={canMemorandumPdf}
                branding={canWhiteLabelReports ? user.branding || null : null}
                persistedDraft={user.lastResults?.property_studio || null}
                onUsageUpdate={(patch: any) => {
                  const pLeft = typeof patch.analysesLeft === 'number' ? patch.analysesLeft : analysesRemaining;
                  const pExtra =
                    typeof patch.extraCredits === 'number'
                      ? patch.extraCredits
                      : planAnalysesRemaining > 0
                      ? creditsBalance
                      : Math.max(0, pLeft);
                  const pPlanLeft =
                    typeof patch.planAnalysesLeft === 'number'
                      ? patch.planAnalysesLeft
                      : isPackageExpired
                      ? 0
                      : Math.max(0, pLeft - pExtra);
                  onUpdateUser({
                    ...user,
                    ...(typeof patch.analysesLeft === 'number'
                      ? {
                          analysesLeft: pLeft,
                          freeAnalyses: pLeft,
                          freeAnalysesLeft: pLeft,
                          planAnalysesLeft: pPlanLeft,
                          extraCredits: pExtra,
                          creditsBalance: pExtra,
                        }
                      : {}),
                    ...(typeof patch.analysesUsed === 'number'
                      ? { analysesUsed: patch.analysesUsed }
                      : {}),
                    ...(typeof patch.aiListingsUsed === 'number'
                      ? { aiListingsUsed: patch.aiListingsUsed }
                      : {}),
                    ...(typeof patch.pdfsUsed === 'number'
                      ? { pdfsUsed: patch.pdfsUsed }
                      : {}),
                  });
                }}
                onOpenRenewal={onOpenRenewal}
                onDraftSaved={(draft, billingPatch: any) => {
                  const bpLeft = typeof billingPatch?.analysesLeft === 'number' ? billingPatch.analysesLeft : analysesRemaining;
                  const bpExtra =
                    typeof billingPatch?.extraCredits === 'number'
                      ? billingPatch.extraCredits
                      : planAnalysesRemaining > 0
                      ? creditsBalance
                      : Math.max(0, bpLeft);
                  const bpPlanLeft =
                    typeof billingPatch?.planAnalysesLeft === 'number'
                      ? billingPatch.planAnalysesLeft
                      : isPackageExpired
                      ? 0
                      : Math.max(0, bpLeft - bpExtra);
                  onUpdateUser({
                    ...user,
                    ...(typeof billingPatch?.analysesLeft === 'number'
                      ? {
                          analysesLeft: bpLeft,
                          freeAnalyses: bpLeft,
                          freeAnalysesLeft: bpLeft,
                          planAnalysesLeft: bpPlanLeft,
                          extraCredits: bpExtra,
                          creditsBalance: bpExtra,
                        }
                      : {}),
                    ...(typeof billingPatch?.analysesUsed === 'number'
                      ? { analysesUsed: billingPatch.analysesUsed }
                      : {}),
                    ...(typeof billingPatch?.aiListingsUsed === 'number'
                      ? { aiListingsUsed: billingPatch.aiListingsUsed }
                      : {}),
                    lastResults: {
                      ...(user.lastResults || {}),
                      property_studio: draft,
                    },
                  });
                  showToast('Property Studio brief generated and saved.');
                }}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 1I: SCENARIO COMPARATOR */}
          {activeTab === 'comparator' && (
            <div className="max-w-6xl mx-auto space-y-4">
              {isAccountLocked && (
                <div className="p-4 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span className="text-xs font-mono font-bold text-[#D4AF37]">
                      {isAr ? 'انتهت الباقة - وضع المعاينة للقراءة فقط. جدد للمتابعة.' : 'Plan expired - Read-only preview. Renew to compare new scenarios.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToPricing}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAr ? 'اشترك / جدد' : 'Subscribe / Renew'}
                  </button>
                </div>
              )}
              <fieldset disabled={isAccountLocked} className={isAccountLocked ? 'opacity-65' : undefined}>
              <Suspense fallback={<TabSkeleton />}>
              <ScenarioComparatorTab
                userEmail={user.email}
                currentCurrency={currentCurrency}
                savedAnalyses={savedAnalyses}
                compareLimit={user.compareLimit ?? PLANS[license.planKey].compareLimit}
                onOpenRenewal={onOpenRenewal}
                persistedComparison={user.lastResults?.scenario_comparison || null}
                onComparisonSaved={(payload) => {
                  onUpdateUser({
                    ...user,
                    lastResults: {
                      ...(user.lastResults || {}),
                      scenario_comparison: payload,
                    },
                  });
                  showToast('Scenario comparison updated.');
                }}
              />
              </Suspense>
              </fieldset>
            </div>
          )}

          {/* TAB 1J: ENTERPRISE WORKSPACE */}
          {activeTab === 'workspace' && (
            <div className="max-w-6xl mx-auto space-y-4">
              {isAccountLocked && (
                <div className="p-4 rounded-2xl bg-amber-950/35 border border-[#D4AF37]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span className="text-xs font-mono font-bold text-[#D4AF37]">
                      {isAr ? 'انتهت الباقة - وضع المعاينة للقراءة فقط. جدد للمتابعة.' : 'Plan expired - Read-only preview. Renew to edit workspace.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToPricing}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
                  >
                    {isAr ? 'اشترك / جدد' : 'Subscribe / Renew'}
                  </button>
                </div>
              )}
              <fieldset disabled={isAccountLocked} className={isAccountLocked ? 'opacity-65' : undefined}>
              <Suspense fallback={<TabSkeleton />}>
              <EnterpriseWorkspaceTab
                userEmail={user.email}
                currentCurrency={currentCurrency}
                savedAnalyses={savedAnalyses}
                teamUsersLimit={user.teamUsersLimit ?? PLANS[license.planKey].teamUsersLimit}
                isInstitutional={license.planKey === 'institutional'}
              />
              </Suspense>
              </fieldset>
            </div>
          )}

          {/* TAB 2: MY SAVED ANALYSES */}
          {activeTab === 'saved' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>PORTFOLIO ASSET REGISTRY</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    My Saved Analyses ({savedAnalyses.length} / {maxSaved})
                  </h2>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setActiveTab('analyze')}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F3E5AB] text-black font-bold text-xs font-mono flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Analysis</span>
                  </button>
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 glass-panel p-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                    placeholder="Search saved properties or cities..."
                    className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="flex items-center gap-1 text-xs font-mono">
                  {['All', 'Muscat', 'Dubai', 'London', 'Riyadh'].map((c) => (
                    <button
                      key={c}
                      onClick={() => setSavedCityFilter(c)}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        savedCityFilter === c ? 'bg-[#D4AF37] text-black font-bold' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {/* Empty State with 3 DEMO Reference Cards + Accessible Benchmarks */}
              {savedAnalyses.length === 0 ? (
                <div className="space-y-6">
                  <div className="glass-panel p-6 sm:p-8 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto text-zinc-500">
                      <BookmarkCheck className="w-7 h-7 text-[#D4AF37]" />
                    </div>
                    <h3 className="text-xl font-bold text-white">No Real Analyses Saved Yet</h3>
                    <p className="text-sm text-zinc-400 max-w-lg mx-auto font-mono">
                      These are demos, your real analyses will appear here
                    </p>
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      <button
                        onClick={() => setActiveTab('analyze')}
                        className="px-5 py-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-sm font-mono cursor-pointer min-h-[44px]"
                      >
                        Start Your First Real Analysis
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {DEMO_SAVED_BENCHMARKS.map((demo) => (
                      <div
                        key={demo.id}
                        className="glass-panel rounded-2xl p-5 flex flex-col justify-between border border-amber-500/25 hover:border-[#D4AF37]/60 transition"
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-xs font-mono text-amber-300 font-bold">
                              DEMO
                            </span>
                            <span className="text-xs font-mono text-zinc-400">{demo.city}</span>
                          </div>
                          <h4 className="text-base font-bold text-white tracking-tight mt-2">{demo.property}</h4>
                          <div className="text-xl font-black font-mono text-[#D4AF37] mt-1">
                            {demo.capRate}% Gross • {formatPrice(demo.price, currentCurrency)}
                          </div>
                          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] my-4 text-center font-mono">
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">Gross %</span>
                              <span className="text-lg font-bold text-[#D4AF37]">{demo.capRate}%</span>
                            </div>
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">IRR</span>
                              <span className="text-lg font-bold text-purple-400">{demo.irr}%</span>
                            </div>
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">DSCR</span>
                              <span className="text-lg font-bold text-emerald-400">{demo.dscr}x</span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleLoadSaved(demo)}
                          className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-[#D4AF37] hover:text-black text-white font-mono text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Open Demo Analysis</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Grid of Saved Properties */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {filteredSaved.map((item) => (
                      <div
                        key={item.id}
                        className="glass-panel rounded-2xl p-5 flex flex-col justify-between hover:border-[#D4AF37]/50 transition duration-300"
                      >
                        <div>
                          {/* Header & City */}
                          <div className="flex items-center justify-between mb-2">
                            <span className="px-2.5 py-0.5 rounded bg-black/60 border border-white/10 text-xs font-mono text-[#D4AF37] font-bold uppercase">
                              {item.city}
                            </span>
                            <span className="text-xs font-mono text-zinc-500" dir="ltr">
                              {formatAnalysisDateGB(item.date)}
                            </span>
                          </div>

                          <h4 className="text-base font-bold text-white tracking-tight line-clamp-1">{item.property}</h4>
                          <div className="text-xl font-black font-mono text-white mt-1">
                            {formatPrice(item.price, currentCurrency)}
                          </div>

                          {/* Metrics Grid */}
                          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] my-4 text-center font-mono">
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">Cap Rate</span>
                              <span className="text-lg font-bold text-[#D4AF37]">
                                {item.capRate > 25 || item.capRate < 0 ? 'Check inputs' : `${item.capRate}%`}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">5Y IRR</span>
                              <span className="text-lg font-bold text-purple-400">
                                {item.irr !== null && item.irr !== undefined ? `${item.irr}%` : 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs text-zinc-400 block uppercase">DSCR</span>
                              <span className="text-lg font-bold text-emerald-400">
                                {item.dscr ? `${item.dscr}x` : 'N/A'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          <button
                            onClick={() => handleLoadSaved(item)}
                            className="flex items-center gap-1.5 text-sm font-mono text-[#D4AF37] hover:underline cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                            <span>View Model</span>
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              disabled={exportingPdfKey !== null}
                              onClick={async () => {
                                const key = `saved:${item.id}`;
                                setExportingPdfKey(key);
                                try {
                                  const { exportAnalysisPdfFromServer } = await import('../utils/pdfExport');
                                  const filename = await exportAnalysisPdfFromServer(item.id);
                                  showToast(`Exported PDF: ${filename}`);
                                } catch (err: any) {
                                  showToast(err?.message || 'Unable to export saved PDF.');
                                } finally {
                                  setExportingPdfKey(null);
                                }
                              }}
                              className="px-2.5 py-2 rounded-lg text-[#D4AF37] hover:text-white bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 border border-[#D4AF37]/30 transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5 text-[11px] font-mono disabled:opacity-40 disabled:cursor-not-allowed"
                              title="Export PDF"
                            >
                              {exportingPdfKey === `saved:${item.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>{exportingPdfKey === `saved:${item.id}` ? 'Exporting...' : 'Export PDF'}</span>
                            </button>
                            <button
                              onClick={() => handleDeleteSaved(item.id)}
                              className="p-2.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                              title="Delete Analysis"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Keep Demo Reference Analyses accessible even after saving real ones */}
                  <div className="pt-4 border-t border-white/[0.08] space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-mono font-bold text-zinc-300 uppercase">
                        Reference Demo Benchmarks (DEMO)
                      </span>
                      <span className="text-xs font-mono text-zinc-500">
                        Always accessible • Not counted toward saved limit
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {DEMO_SAVED_BENCHMARKS.map((demo) => (
                        <div
                          key={demo.id}
                          className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.08] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <span className="text-[11px] font-mono text-amber-300 font-bold block">
                              DEMO &bull; {demo.city}
                            </span>
                            <div className="text-sm font-bold text-white truncate">{demo.property}</div>
                            <div className="text-sm font-mono text-[#D4AF37] font-bold">{demo.capRate}% Gross</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleLoadSaved(demo)}
                            className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-[#D4AF37] hover:text-black text-xs font-mono font-bold text-white shrink-0 cursor-pointer"
                          >
                            Open Demo
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* TAB 3: PORTFOLIO AGGREGATION */}
          {activeTab === 'portfolio' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              {!canPortfolioAgg ? (
                <div className="glass-panel p-10 sm:p-16 text-center space-y-6 border border-[#D4AF37]/40 shadow-[0_20px_60px_rgba(212,175,55,0.15)] relative overflow-hidden">
                  <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-[#D4AF37]/50 flex items-center justify-center mx-auto text-[#D4AF37] shadow-[0_0_25px_rgba(212,175,55,0.3)]">
                    <Lock className="w-8 h-8 text-[#D4AF37]" />
                  </div>
                  <div className="max-w-md mx-auto space-y-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 font-mono text-[10px] font-bold uppercase tracking-wider">
                      <Crown className="w-3.5 h-3.5" />
                      <span>STARTER &amp; ABOVE</span>
                    </div>
                    <h3 className="text-2xl font-bold text-white tracking-tight">
                      Multi-Asset Portfolio Aggregation
                    </h3>
                    <p className="text-sm text-zinc-400 font-mono leading-relaxed">
                      Upgrade to Starter to unlock multi-asset portfolio yield aggregation, weighted IRR tracking, and PDF exports.
                    </p>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={onOpenRenewal}
                      className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:brightness-110 text-black font-black text-xs font-mono uppercase tracking-wider transition cursor-pointer shadow-lg"
                    >
                      Upgrade to Starter to unlock
                    </button>
                  </div>
                </div>
              ) : savedAnalyses.length === 0 ? (
                <div className="space-y-6">
                  <div className="glass-panel p-6 sm:p-10 text-center space-y-4 border border-dashed border-white/15">
                    <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto text-[#D4AF37]">
                      <Briefcase className="w-7 h-7 text-[#D4AF37]" />
                    </div>
                    <div className="max-w-lg mx-auto space-y-2">
                      <h3 className="text-xl font-bold text-white tracking-tight">No real assets in portfolio yet</h3>
                      <p className="text-sm text-zinc-400 font-mono leading-relaxed">
                        These are demos, your real analyses will appear here
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      <button
                        onClick={() => setActiveTab('analyze')}
                        className="px-6 py-3 rounded-xl bg-[#D4AF37] hover:bg-amber-400 text-black font-bold text-sm font-mono uppercase tracking-wider transition cursor-pointer"
                      >
                        Start Your First Real Analysis
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {DEMO_SAVED_BENCHMARKS.map((demo) => (
                      <div key={demo.id} className="glass-panel p-5 border border-amber-500/25 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-xs font-mono text-amber-300 font-bold">
                            DEMO
                          </span>
                          <span className="text-xs font-mono text-zinc-400">{demo.city}</span>
                        </div>
                        <div className="text-base font-bold text-white">{demo.property}</div>
                        <div className="text-lg font-black font-mono text-[#D4AF37]">{demo.capRate}% Gross</div>
                        <button
                          type="button"
                          onClick={() => handleLoadSaved(demo)}
                          className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-[#D4AF37] hover:text-black text-white font-mono text-sm font-bold transition cursor-pointer"
                        >
                          Open Demo Analysis
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                    <div>
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                        <Briefcase className="w-3.5 h-3.5" />
                        <span>SOVEREIGN WEALTH AGGREGATOR</span>
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                        Total Portfolio Intelligence ({portfolioAgg.trackedAssets} valid properties)
                      </h2>
                      {portfolioAgg.excludedInvalidCount > 0 && (
                        <div className="text-xs font-mono text-amber-300 mt-1">
                          Excluded {portfolioAgg.excludedInvalidCount} corrupted/outlier record(s) from weighted aggregation.
                        </div>
                      )}
                    </div>
                  </div>

              {/* Macro Portfolio Metrics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass-panel p-5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400">Total Portfolio AUM</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
                    {formatPrice(portfolioTotalValUSD, currentCurrency)}
                  </div>
                  <div className="text-[10px] text-emerald-400 font-mono mt-1">
                    {portfolioAgg.trackedAssets} Valid Properties Tracked
                  </div>
                </div>

                <div className="glass-panel p-5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400">Monthly Net Cashflow</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-[#D4AF37] mt-1">
                    {formatPrice(portfolioMonthlyCashflowUSD, currentCurrency)}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-mono mt-1">
                    Annual: {formatPrice(portfolioMonthlyCashflowUSD * 12, currentCurrency)}
                  </div>
                </div>

                <div className="glass-panel p-5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400">Weighted Cap Rate (SUM NOI / SUM Val)</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-cyan-400 mt-1">
                    {portfolioAvgCapRate}%
                  </div>
                  <div className="text-[10px] text-cyan-400 font-mono mt-1">
                    Value-Weighted Unlevered Yield
                  </div>
                </div>

                <div className="glass-panel p-5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400">Weighted 5Y IRR</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-purple-400 mt-1">
                    {portfolioAvgIRR !== null ? `${portfolioAvgIRR}%` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-purple-400 font-mono mt-1">
                    Value-Weighted Equity IRR
                  </div>
                </div>
              </div>

              {/* Geographic Diversification Bar */}
              <div className="glass-panel p-6 space-y-4">
                <h3 className="text-xs font-mono font-bold uppercase text-white tracking-wider">
                  Jurisdictional Allocation Breakdown
                </h3>

                <div className="space-y-3">
                  <div className="w-full h-3 bg-zinc-900 rounded-full overflow-hidden flex gap-0.5">
                    {savedAnalyses.map((item, idx) => (
                      <div
                        key={item.id}
                        className={`h-full ${idx % 3 === 0 ? 'bg-[#D4AF37]' : idx % 3 === 1 ? 'bg-emerald-400' : 'bg-purple-400'}`}
                        style={{ width: `${Math.max(10, Math.round((item.price / (portfolioTotalValUSD || 1)) * 100))}%` }}
                        title={`${item.property}: ${formatPrice(item.price, currentCurrency)}`}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    {savedAnalyses.map((item) => (
                      <div key={item.id} className="text-xs font-mono p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.05]">
                        <span className="font-bold text-white block truncate">{item.property}</span>
                        <span className="text-[10px] text-zinc-400">{item.city} • {item.capRate}% Cap</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
                </>
              )}

              <Suspense fallback={<TabSkeleton />}>
              <PortfolioIntelligencePanel
                userEmail={user.email}
                currentCurrency={currentCurrency}
                savedAnalyses={savedAnalyses}
                initialAssets={user.portfolioAssets}
                portfolioAssetsLimit={user.portfolioAssetsLimit ?? PLANS[license.planKey].portfolioAssetsLimit}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 4: MARKET RADAR */}
          {activeTab === 'radar' && (
            <div className="space-y-6 max-w-6xl mx-auto">
              <div className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/20 text-xs font-mono text-[#D4AF37] mb-2">
                    <Globe className="w-3.5 h-3.5" />
                    <span>CROSS-BORDER ARBITRAGE RADAR</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Sovereign Real Estate Capital Matrix
                  </h2>
                  <div className="text-xs font-mono text-zinc-400 mt-1.5 flex flex-wrap items-center gap-2">
                    <span>
                      Source: {macroSyncInfo?.source || 'World Bank / FRED / DLD / JLL'} • Updated:{' '}
                      {macroSyncInfo?.last_updated || marketLive?.last_synced_display || BENCHMARK_SOURCE_DATE}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold">
                      [Estimated]
                    </span>
                  </div>
                </div>
                {!canFullMatrix && (
                  <button
                    onClick={onOpenRenewal}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono cursor-pointer shrink-0"
                  >
                    Upgrade to Starter to unlock full matrix
                  </button>
                )}
              </div>

              <div className="glass-panel overflow-hidden">
                <div className="md:hidden divide-y divide-white/[0.06] font-mono text-xs tabular-nums">
                  {(canFullMatrix ? CROSS_BORDER_DATA : CROSS_BORDER_DATA.slice(0, 2)).map((row: MarketMatrixRow) => (
                    <div key={row.city} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-white text-sm">
                          <span className="mr-1.5">{row.flag}</span>
                          {row.city}
                        </div>
                        <span className="text-[#D4AF37] font-bold text-base">
                          {row.avgGrossYield}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="text-[10px] text-zinc-500">Price / m²</div>
                          <div className="text-zinc-200 font-semibold">{formatPrice(row.basePriceSqMUSD, currentCurrency)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Transfer Tax</div>
                          <div className="text-zinc-300">{canFullMatrix ? `${row.transferTaxPct}%` : '🔒 Starter'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Capital Gains</div>
                          <div className="text-emerald-400 font-semibold">{canFullMatrix ? row.capitalGainsTax : '🔒 Starter'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Golden Visa</div>
                          <div className="text-cyan-400">
                            {canFullMatrix
                              ? row.goldenVisaUSD
                                ? formatPrice(row.goldenVisaUSD, currentCurrency, { compact: true })
                                : 'N/A'
                              : '🔒 Starter'}
                          </div>
                        </div>
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {row.taxSource || row.source || 'Official Registry'} • {row.updatedDate || BENCHMARK_SOURCE_DATE}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm font-mono">
                    <thead className="bg-white/[0.03] border-b border-white/[0.06] text-zinc-400 uppercase text-xs">
                      <tr>
                        <th className="py-3.5 px-4 font-semibold">City</th>
                        <th className="py-3.5 px-4 font-semibold">Price / m² ({currentCurrency})</th>
                        <th className="py-3.5 px-4 font-semibold">Gross Yield</th>
                        <th className="py-3.5 px-4 font-semibold">Transfer Tax</th>
                        <th className="py-3.5 px-4 font-semibold">Capital Gains Tax</th>
                        <th className="py-3.5 px-4 font-semibold">Golden Visa</th>
                        <th className="py-3.5 px-4 font-semibold">Source &amp; Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {(canFullMatrix ? CROSS_BORDER_DATA : CROSS_BORDER_DATA.slice(0, 2)).map((row: MarketMatrixRow) => (
                        <tr key={row.city} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                            <span className="mr-2">{row.flag}</span>
                            {row.city}
                            <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                              [{row.dataType || 'Estimated'}]
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-zinc-200">
                            {formatPrice(row.basePriceSqMUSD, currentCurrency)}
                          </td>
                          <td className="py-3.5 px-4 text-[#D4AF37] font-bold text-lg">
                            {row.avgGrossYield}%
                          </td>
                          <td className="py-3.5 px-4 text-zinc-300">
                            {canFullMatrix ? `${row.transferTaxPct}%` : '🔒 Starter'}
                          </td>
                          <td className="py-3.5 px-4 text-emerald-400 font-semibold">
                            {canFullMatrix ? row.capitalGainsTax : '🔒 Starter'}
                          </td>
                          <td className="py-3.5 px-4 text-cyan-400">
                            {canFullMatrix
                              ? row.goldenVisaUSD
                                ? formatPrice(row.goldenVisaUSD, currentCurrency, { compact: true })
                                : 'N/A'
                              : '🔒 Starter'}
                          </td>
                          <td className="py-3.5 px-4 text-[10px] text-zinc-400">
                            <div className="text-zinc-300 truncate max-w-[200px]" title={row.taxSource || row.source}>
                              {row.taxSource || row.source || 'Official Registry'}
                            </div>
                            <div className="text-zinc-500">
                              Updated: {row.updatedDate || BENCHMARK_SOURCE_DATE} • Schedule Ref: {row.taxVerifiedDate || BENCHMARK_SOURCE_DATE}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-2.5 bg-amber-500/[0.06] border-t border-amber-500/20 text-[11px] font-mono text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>Reference Tax &amp; Registry Schedules: MoHUP Oman, DLD/FTA, REGA/ZATCA, IRS, HMRC, IRAS (Ref {BENCHMARK_SOURCE_DATE} — Verify locally).</span>
                  <span className="font-bold text-amber-300">Not legal/tax advice. Verify with licensed counsel.</span>
                </div>
                {!canFullMatrix && (
                  <div className="p-4 bg-black/70 border-t border-[#D4AF37]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-amber-200">
                    <span className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>{Math.max(0, CROSS_BORDER_DATA.length - 2)} additional markets + full tax &amp; visa rules locked on FREE tier.</span>
                    </span>
                    <button onClick={onOpenRenewal} className="text-[#D4AF37] font-bold underline cursor-pointer min-h-[44px] sm:min-h-0 text-left">
                      Upgrade to Starter to unlock
                    </button>
                  </div>
                )}
              </div>

              <Suspense fallback={<TabSkeleton />}>
              <MarketIntelligencePanel
                currentCurrency={currentCurrency}
                onOpenRenewal={onOpenRenewal}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 5: MY DASHBOARD OVERVIEW (2 Separate Cards: Current Plan + My Credits + Calm Key Metrics) */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6 max-w-6xl mx-auto">

              {/* Day 29 Pre-Expiry Reminder Banner */}
              {isEndingIn24h && (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-950/40 border border-amber-500/50 text-amber-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 tabular-nums">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">Pre-Expiry Plan Notice</div>
                      <div className="text-xs text-amber-200 font-mono mt-0.5">
                        Your {planDisplayName} expires tomorrow {expiryDateFormatted}. Renew now to keep access. No auto-charge will happen.
                      </div>
                    </div>
                  </div>
                  <Button variant="solidGold" onClick={onOpenRenewal} className="shrink-0">
                    Renew Plan
                  </Button>
                </div>
              )}

              {/* Expiration / Free Exhausted / Credits-Only Notice */}
              {(isExpired || (isFreePlan && isAccountLocked)) && (
                <div className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 tabular-nums ${
                  isCreditsOnlyMode
                    ? 'bg-amber-950/40 border-amber-500/50 text-amber-100'
                    : 'bg-rose-950/40 border-rose-500/50 text-rose-200'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-xl ${isCreditsOnlyMode ? 'bg-amber-500/20 text-amber-300' : 'bg-rose-500/20 text-rose-400'}`}>
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        {isCreditsOnlyMode
                          ? `${planDisplayName} Plan Expired • ${creditsBalance} Credits Ready`
                          : isFreePlan
                          ? 'Free Trial Analyses Exhausted'
                          : `${planDisplayName} ${license.daysTotal}-Day Pass Expired`}
                      </div>
                      <div className="text-xs font-mono mt-0.5">
                        {isFreePlan
                          ? 'You used your 3 free analyses. Buy a plan or credits to continue.'
                          : isCreditsOnlyMode
                          ? `Your ${planDisplayName} plan expired. You still have ${creditsBalance} Credits. Buy a plan to unlock full features, or continue with credits.`
                          : `Your ${planDisplayName} expired${expiryDateFormatted ? ` on ${expiryDateFormatted}` : ''}. Renew to continue. No auto-charge was made.`}
                      </div>
                    </div>
                  </div>
                  <Button variant="solidGold" onClick={onOpenRenewal} className="shrink-0">
                    {isCreditsOnlyMode ? 'Buy Plan to Unlock Features' : isFreePlan ? 'Buy Plan or Credits' : 'Renew Plan'}
                  </Button>
                </div>
              )}

              {/* TWO SEPARATE ENTITLEMENT CARDS: Card 1 (Current Plan) + Card 2 (My Credits) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
                {/* CARD 1: CURRENT PLAN */}
                <FadeInCard>
                  <Card className="p-5 sm:p-6 rounded-3xl border border-[#D4AF37]/30 bg-black/60 h-full flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#D4AF37]">
                          CARD 1 • CURRENT PLAN
                        </div>
                        <h3 className="text-xl font-bold text-white mt-1">
                          {planDisplayName}
                          <span className="text-xs font-mono font-normal text-zinc-400 ml-2">
                            {isFreePlan
                              ? '(Free Tier)'
                              : license.planKey === 'institutional'
                              ? `(${license.daysTotal}d Custom Contract)`
                              : `($${planPriceUSD.toLocaleString('en-US')} / ${license.daysTotal}d ${license.period} • One-time payment, no renewal)`}
                          </span>
                        </h3>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold uppercase border ${
                        isExpired
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : isFreePlan
                          ? 'bg-zinc-800 border-white/15 text-zinc-200'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      }`}>
                        Status: {isExpired ? 'Expired' : 'Active'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3 font-mono text-xs">
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-[10px] text-zinc-400 uppercase block mb-1">Expires On</span>
                        <strong className="text-sm font-bold text-white">
                          {isFreePlan ? 'Never' : expiryDateFormatted || '--'}
                        </strong>
                      </div>
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-[10px] text-zinc-400 uppercase block mb-1">Days Left</span>
                        <strong className={`text-sm font-bold ${isExpired ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {isFreePlan ? 'Never (Free Plan)' : isExpired ? '0 days' : `${daysLeft} days`}
                        </strong>
                      </div>
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-[10px] text-zinc-400 uppercase block mb-1">Plan Quota</span>
                        <strong className="text-sm font-bold text-[#D4AF37]">
                          {isCreditsLoaded ? `${planAnalysesRemaining} left` : '--'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono text-zinc-400">
                      <span>{isFreePlan ? 'Locks after 3 free analyses unless upgraded.' : `One-time payment, no renewal • Manual ${license.daysTotal}-day renewal.`}</span>
                      <Button variant="solidGold" size="sm" onClick={onOpenRenewal}>
                        <Zap className="w-3.5 h-3.5 fill-black" />
                        <span>{isExpired ? 'Renew Plan' : 'Buy / Upgrade Plan'}</span>
                      </Button>
                    </div>
                  </Card>
                </FadeInCard>

                {/* CARD 2: TOTAL BALANCE (PLAN + EXTRA) */}
                <FadeInCard>
                  <Card className="p-5 sm:p-6 rounded-3xl border border-emerald-500/30 bg-black/60 h-full flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-emerald-400">
                          CARD 2 • TOTAL BALANCE (PLAN + EXTRA)
                        </div>
                        <h3 className="text-xl font-bold text-white mt-1">
                          <span className="text-emerald-400 font-mono">
                            {isCreditsLoaded ? <CountUpNumber value={analysesRemaining} /> : '--'}
                          </span>{' '}
                          Total Pieces
                        </h3>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold uppercase bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                        Extra: {isCreditsLoaded ? creditsBalance : '--'} (Never Expires)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-[10px] text-zinc-400 uppercase block mb-1">Breakdown</span>
                        <strong className="text-sm font-bold text-emerald-400">
                          {isCreditsLoaded ? `Plan: ${planAnalysesRemaining} + Extra: ${creditsBalance}` : '--'}
                        </strong>
                      </div>
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-[10px] text-zinc-400 uppercase block mb-1">Total Available Now</span>
                        <strong className="text-sm font-bold text-white">
                          {isCreditsLoaded ? `${analysesRemaining} Pieces` : '--'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono text-zinc-400">
                      <span>Plan pieces deduct first for runs; exports cost 0 pieces.</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={onOpenRenewal}
                        className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15 shrink-0"
                      >
                        + Buy Extra Pieces
                      </Button>
                    </div>
                  </Card>
                </FadeInCard>
              </div>

              {/* Calm Portfolio Metrics Strip */}
              <FadeInCard>
                <Card className="p-5 sm:p-6 rounded-3xl border border-white/10">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                    <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.07]">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                        PORTFOLIO AUM
                      </span>
                      <strong className="text-xl font-black font-mono text-white tabular-nums">
                        {formatPrice(portfolioTotalValUSD, currentCurrency, { compact: true })}
                      </strong>
                      <span className="text-[10px] font-mono text-zinc-500 block mt-0.5">
                        {portfolioAgg.trackedAssets} tracked assets
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.07]">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                        WEIGHTED CAP RATE
                      </span>
                      <strong className="text-xl font-black font-mono text-emerald-400 tabular-nums">
                        {portfolioAgg.trackedAssets > 0 ? (
                          <CountUpNumber value={Number(portfolioAvgCapRate) || 0} decimals={2} suffix="%" />
                        ) : '--'}
                      </strong>
                      <span className="text-[10px] font-mono text-zinc-500 block mt-0.5">
                        {formatPrice(portfolioMonthlyCashflowUSD, currentCurrency)}/mo net
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.07] col-span-2 sm:col-span-1">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                        ANALYSES COMPLETED
                      </span>
                      <strong className="text-xl font-black font-mono text-[#D4AF37] tabular-nums">
                        <CountUpNumber value={Number(user.analysesUsed ?? 0)} />
                      </strong>
                      <span className="text-[10px] font-mono text-zinc-500 block mt-0.5">
                        {isCreditsOnlyMode ? 'Credits-Only Mode' : isPackageExpired ? 'Package Expired' : 'Standard + AI Runs'}
                      </span>
                    </div>
                  </div>
                </Card>
              </FadeInCard>

              {/* Calm Organized Tabs: Portfolio, Quotas, Market Benchmarks, Capabilities */}
              <Tabs defaultValue="portfolio" className="w-full space-y-4">
                <TabsList className="w-full sm:w-auto overflow-x-auto">
                  <TabsTrigger value="portfolio">Portfolio Summary</TabsTrigger>
                  <TabsTrigger value="quotas">Usage &amp; Quotas</TabsTrigger>
                  <TabsTrigger value="benchmarks">Market Benchmarks</TabsTrigger>
                  <TabsTrigger value="capabilities">Plan Capabilities</TabsTrigger>
                </TabsList>

                <TabsContent value="portfolio" className="space-y-4">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-300">
                      Recent Saved Analyses ({savedAnalyses.length}/{maxSaved})
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab('analyze')}
                        className="text-xs font-mono text-emerald-400 hover:underline cursor-pointer"
                      >
                        + New Underwriting
                      </button>
                      {savedAnalyses.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('portfolio')}
                          className="text-xs font-mono text-[#D4AF37] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <span>Full Portfolio</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {savedAnalyses.length === 0 ? (
                    <div className="glass-panel p-6 sm:p-8 border border-dashed border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="text-base font-bold text-white">No saved analyses yet</div>
                        <p className="text-xs text-zinc-400 font-mono mt-1">
                          Run an analysis and save it to monitor NOI, yield, and risk coverage across sessions.
                        </p>
                      </div>
                      <Button variant="solidGold" onClick={() => setActiveTab('analyze')}>
                        <span>Run First Analysis</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {savedAnalyses.slice(0, 3).map((item) => (
                        <div key={item.id} className="glass-panel p-4 space-y-2 border border-white/[0.08] hover:border-[#D4AF37]/40 transition">
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="text-zinc-400">{item.city}</span>
                            <span className="text-emerald-400 font-bold">{item.capRate}% Cap</span>
                          </div>
                          <div className="text-sm font-bold text-white truncate">{item.property}</div>
                          <div className="flex items-center justify-between text-xs font-mono text-zinc-400 pt-1.5 border-t border-white/[0.05]">
                            <span>{formatPrice(item.price, currentCurrency)}</span>
                            <button
                              type="button"
                              onClick={() => handleLoadSaved(item)}
                              className="text-[#D4AF37] hover:underline cursor-pointer text-[11px] flex items-center gap-1"
                            >
                              <span>Open</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="quotas">
                  <div className="glass-panel p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">Image / PDF Scans</div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {user.imagePdfUsed ?? 0} / {user.imagePdfLimit ?? PLANS[license.planKey].imagePdfLimit}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">AI Listings</div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {user.aiListingsUsed ?? 0} / {user.aiListingLimit ?? PLANS[license.planKey].aiListingLimit}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">PDF Exports (0 Pieces)</div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {user.pdfsUsed ?? 0} exported • Plan Gated
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">Portfolio Cap</div>
                      <div className="text-sm font-bold text-emerald-400 mt-0.5">
                        {(user.portfolioAssets?.length ?? 0)} / {user.portfolioAssetsLimit ?? PLANS[license.planKey].portfolioAssetsLimit}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">Compare / Seats</div>
                      <div className="text-sm font-bold text-zinc-200 mt-0.5">
                        {user.compareLimit ?? PLANS[license.planKey].compareLimit}x / {user.teamUsersLimit ?? PLANS[license.planKey].teamUsersLimit}u
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/40 border border-white/[0.07] font-mono">
                      <div className="text-[10px] text-zinc-400 uppercase">REST API Today</div>
                      <div className="text-sm font-bold text-zinc-200 mt-0.5">
                        {user.apiCallsToday ?? 0} / {PLANS[license.planKey].apiDailyLimit.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="benchmarks" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-mono">
                    <span className="text-zinc-300">
                      Updated: {macroSyncInfo?.data_as_of || marketLive?.last_synced_display || BENCHMARK_SOURCE_DATE}
                    </span>
                    <span className="text-zinc-400">
                      [Actual] FRED US10Y • [Estimated] Regional Yields
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="glass-panel p-4 border border-white/[0.08]">
                      <div className="text-[11px] font-mono uppercase text-zinc-400">Muscat vs US 10Y Spread</div>
                      <div className="text-lg font-black font-mono text-[#D4AF37] mt-1">
                        +{marketLive?.metrics?.muscat_vs_us10y_bps ?? 412} bps • {marketLive?.cities?.find((c) => c.city === 'Muscat')?.gross_yield ?? 8.4}%
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono mt-1">Source: FRED + Oman NCSI</div>
                    </div>
                    <div className="glass-panel p-4 border border-white/[0.08]" title={`Source: ${dubaiStaticBench.sourceName}`}>
                      <div className="text-[11px] font-mono uppercase text-zinc-400">Dubai Market Benchmark</div>
                      <div className="text-lg font-black font-mono text-emerald-400 mt-1">
                        {dubaiStaticBench.avgCapRate.toFixed(1)}% Cap Rate • {dubaiStaticBench.avgRentYield.toFixed(1)}% Yield
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono mt-1">Benchmark - {dubaiStaticBench.sourceDate} ({dubaiStaticBench.sourceName})</div>
                    </div>
                    <div className="glass-panel p-4 border border-white/[0.08]">
                      <div className="text-[11px] font-mono uppercase text-zinc-400">Riyadh Rental YoY</div>
                      <div className="text-lg font-black font-mono text-white mt-1">
                        +{marketLive?.cities?.find((c) => c.city === 'Riyadh')?.rental_yoy ?? 14.8}% YoY
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono mt-1">Source: JLL KSA Baseline [Estimated]</div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="capabilities">
                  <div className="glass-panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {meFeatures.map((cap, idx) => {
                      const isExclusion = cap.toLowerCase().startsWith('no ');
                      return (
                        <div
                          key={`${cap}_${idx}`}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs font-mono ${
                            isExclusion
                              ? 'bg-black/30 border-white/[0.04] text-zinc-500'
                              : 'bg-emerald-500/[0.06] border-emerald-500/20 text-zinc-200'
                          }`}
                        >
                          {isExclusion ? (
                            <Lock className="w-4 h-4 text-zinc-500 mt-0.5 shrink-0" />
                          ) : (
                            <div className="p-0.5 rounded-full bg-emerald-500/20 text-emerald-400 mt-0.5 shrink-0">
                              <Check className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <span>{cap}</span>
                        </div>
                      );
                    })}
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          )}

          {/* TAB: MESSAGES (Admin Only) */}
          {activeTab === 'messages' && (
            <div className="space-y-4 max-w-5xl mx-auto">
              <MessagesPanel
                open
                embedded
                userEmail={user?.email}
                lang={lang}
                onUnreadChange={setMessagesUnread}
              />
            </div>
          )}

          {/* TAB 6: SETTINGS & ENTITLEMENTS */}
          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-4xl mx-auto">
              <div className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-white tracking-tight">Account & Entitlements</h2>
                  <p className="text-xs text-zinc-400 font-mono mt-0.5">Manage your active {license.daysTotal}-day licensing (One-time payment, no renewal), plan limits, and payment audit logs.</p>
                </div>
                {isTestMode && (
                  <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 font-mono text-xs flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                    <span>TEST MODE - No real money - Test card 4242 4242 4242 4242</span>
                  </div>
                )}
              </div>

              {/* Subscription Management Card (Start Date, End Date, Days Left, Extend CTA) */}
              <div className="glass-panel p-6 space-y-5 border border-[#D4AF37]/30">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div className="flex items-center gap-2 text-base font-mono font-bold uppercase text-white">
                    <Calendar className="w-5 h-5 text-[#D4AF37]" />
                    <span>One-Time {license.daysTotal}-Day Licensing ({license.period.toUpperCase()})</span>
                  </div>
                  <span className="text-xs font-mono font-bold uppercase px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37]">
                    {license.displayName}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-xs text-zinc-400 uppercase block mb-1">Plan</span>
                    <strong className="text-lg font-bold text-[#D4AF37]">{license.displayName}</strong>
                  </div>
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-xs text-zinc-400 uppercase block mb-1">Start Date</span>
                    <strong className="text-sm font-bold text-white">
                      {user.subscriptionStartAt ? formatDDMMYYYY(user.subscriptionStartAt) : 'Active'}
                    </strong>
                  </div>
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-xs text-zinc-400 uppercase block mb-1">Expires On</span>
                    <strong className="text-sm font-bold text-white">
                      {isFreePlan ? 'Never (Free Plan)' : expiryDateFormatted || `${license.daysTotal}-Day Pass`}
                    </strong>
                  </div>
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-xs text-zinc-400 uppercase block mb-1">Days Left</span>
                    <strong className={`text-lg font-bold ${isExpired ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {isFreePlan ? 'No Expiry' : isExpired ? '0 days' : `${daysLeft} days`}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                  <p className="text-sm font-mono text-zinc-300 tabular-nums">
                    {isFreePlan
                      ? 'Free plan has no time expiry (locks after 3 analyses). Purchased credits never expire.'
                      : `One-time payment, no renewal — ends ${expiryDateFormatted || `after ${license.daysTotal} days`}. Total Balance: ${analysesRemaining} Pieces (Plan: ${planAnalysesRemaining} + Extra: ${creditsBalance}).`}
                  </p>
                  <button
                    type="button"
                    onClick={() => (onGoToPricing ? onGoToPricing() : onOpenRenewal())}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C99D28] hover:brightness-110 text-black font-black text-sm font-mono transition cursor-pointer shadow-lg shrink-0 min-h-[44px]"
                  >
                    Buy / Upgrade One-Time Pass
                  </button>
                </div>
              </div>

              {/* SUBSCRIPTION & CANCELLATION (Rules A–E + Report Tool Issue + Auto-Locked Cancel) */}
              <div className="glass-panel p-6 space-y-5 border border-white/15">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div className="flex items-center gap-2 text-base font-mono font-bold uppercase text-white">
                    <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
                    <span>SUBSCRIPTION &amp; CANCELLATION</span>
                  </div>
                  <span
                    className={`text-xs font-mono font-bold uppercase px-3 py-1 rounded-full border ${
                      localCancelEligibility.canCancel
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-zinc-900 border-white/15 text-zinc-400'
                    }`}
                  >
                    {localCancelEligibility.canCancel ? 'ELIGIBLE FOR REFUND' : 'REFUND LOCKED'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono text-xs">
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Plan</span>
                    <strong className="text-sm font-bold text-[#D4AF37]">{license.displayName}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Activated</span>
                    <strong className="text-sm font-bold text-white">
                      {user.subscriptionStartAt
                        ? new Date(user.subscriptionStartAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : '-'}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Days Active</span>
                    <strong className="text-sm font-bold text-white">
                      {localCancelEligibility.daysSinceActivation}d
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Credits Used</span>
                    <strong className="text-sm font-bold text-white">
                      {user.analysesUsed ?? 0} / {license.analysesLimit}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Successful Runs</span>
                    <strong className={`text-sm font-bold ${localCancelEligibility.successfulAnalyses > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {localCancelEligibility.successfulAnalyses}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <span className="text-[10px] text-zinc-400 uppercase block">Tool Status</span>
                    <strong
                      className={`text-sm font-bold uppercase ${
                        localCancelEligibility.issueStatus === 'reported'
                          ? 'text-amber-300'
                          : localCancelEligibility.issueStatus === 'resolved'
                          ? 'text-cyan-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {localCancelEligibility.issueStatus === 'reported'
                        ? 'Reported Issue'
                        : localCancelEligibility.issueStatus === 'resolved'
                        ? 'Resolved'
                        : 'Working'}
                    </strong>
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-xl border text-xs font-mono flex items-start gap-2.5 ${
                    localCancelEligibility.canCancel
                      ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                      : 'bg-zinc-900/70 border-white/10 text-zinc-300'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      localCancelEligibility.canCancel ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span>{localCancelEligibility.reason}</span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIssueModalError(null);
                      setIsIssueModalOpen(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs font-mono transition cursor-pointer flex items-center gap-2 min-h-[44px]"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>Report Tool Issue</span>
                  </button>

                  {license.planKey !== 'free' && (
                    <button
                      type="button"
                      disabled={!localCancelEligibility.canCancel}
                      onClick={() => {
                        setCancelModalError(null);
                        setCancelPolicyAck(false);
                        setIsCancelModalOpen(true);
                      }}
                      className={`px-4 py-2.5 rounded-xl font-bold text-xs font-mono transition min-h-[44px] flex items-center gap-2 ${
                        localCancelEligibility.canCancel
                          ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-lg'
                          : 'bg-zinc-800/80 text-zinc-500 border border-white/10 cursor-not-allowed'
                      }`}
                    >
                      {!localCancelEligibility.canCancel && <Lock className="w-3.5 h-3.5" />}
                      <span>{localCancelEligibility.buttonText}</span>
                    </button>
                  )}
                </div>

                {/* Collapsible Refund Policy - Read before cancelling */}
                <div className="pt-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setShowRefundPolicyDrawer((v) => !v)}
                    className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-mono font-bold text-[#D4AF37] cursor-pointer transition"
                  >
                    <span>Refund Policy - Read before cancelling</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        showRefundPolicyDrawer ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showRefundPolicyDrawer && (
                    <div className="mt-3 p-4 rounded-xl bg-black/50 border border-white/10 space-y-2.5 text-xs font-mono text-zinc-300 leading-relaxed">
                      <div className="font-bold text-white">
                        DARZONIQ AI - Refund &amp; Cancellation Policy
                      </div>
                      <p>
                        1. 7-Day Cancellation Window: You may cancel within 7 days of activation ONLY if you have completed ZERO (0) successful analyses.
                      </p>
                      <p>
                        2. No Refund After 1 Successful Analysis: If you complete 1 or more successful analyses, your subscription is non-refundable and non-cancellable, even within 7 days.
                      </p>
                      <p>
                        3. No Refund After 7 Days Without Tool Issue: If 7 days have passed since activation and you have not reported a tool issue, you cannot cancel or request a refund, even if you completed 0 analyses.
                      </p>
                      <p>
                        4. Tool Issue Exception: If tool has verified issue and you reported it via Report Tool Issue, and we do NOT resolve it within 7 days of report, AND you completed 0 successful analyses, you may cancel and receive full refund in 5-10 business days. If we resolve within 7 days, standard 7-day window applies.
                      </p>
                      <p>
                        5. How to Cancel: Settings &gt; SUBSCRIPTION &amp; CANCELLATION. If eligible, Cancel button enabled. If not eligible, automatically locked with reason.
                      </p>
                      <p>
                        6. What Happens After Cancellation: Plan reverts to FREE (3 analyses), paid analyses deactivated, refund ({refundTiersStr}) issued to original payment method via Paddle in 5-10 business days.
                      </p>
                      <p>
                        7. No Partial Refunds for unused days or unused analyses. By purchasing, you agree to this policy.
                      </p>
                      <div className="pt-1">
                        <a
                          href="/refund-policy"
                          onClick={(e) => {
                            e.preventDefault();
                            if (onOpenLegal) {
                              onOpenLegal('refund');
                            } else {
                              window.history.pushState({}, '', '/refund-policy');
                              window.dispatchEvent(new PopStateEvent('popstate'));
                            }
                          }}
                          className="text-[#D4AF37] underline font-bold hover:text-amber-300"
                        >
                          Open public /refund-policy page &rarr;
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Account Card */}
              <div className="glass-panel p-6 space-y-4">
                <h3 className="text-sm font-mono font-bold uppercase text-white">Profile Credentials</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm font-mono">
                  <div>
                    <span className="text-zinc-500 block mb-0.5">User ID</span>
                    <span className="text-white truncate block">{user.id}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block mb-0.5">Email Address</span>
                    <span className="text-white truncate block">{user.email}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block mb-0.5">Current Plan</span>
                    <span className="text-[#D4AF37] font-bold uppercase">{license.displayName}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block mb-0.5">Licensing Expiry &amp; Countdown</span>
                    <span className={isExpired ? 'text-rose-400 font-bold' : 'text-[#D4AF37] font-bold'}>
                      {isFreePlan
                        ? 'Never (Free Plan)'
                        : isExpired
                        ? `Expired (${expiryDateFormatted || 'Renew'})`
                        : `${daysLeft} days left`}
                    </span>
                    {endsAt && !isFreePlan && (
                      <span className="text-xs text-zinc-500 block mt-0.5 tabular-nums">
                        Ends: {expiryDateFormatted}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-zinc-500 block mb-0.5">Total Pieces (Plan + Extra)</span>
                    <span className="text-emerald-400 font-bold tabular-nums">
                      {isCreditsLoaded
                        ? `${analysesRemaining} Total (Plan: ${planAnalysesRemaining} + Extra: ${creditsBalance})`
                        : 'Loading...'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block mb-0.5">Saved Properties Limit</span>
                    <span className="text-white tabular-nums">
                      {savedAnalyses.length} / {maxSaved}
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-zinc-400">DARZONIQ Support:</span>
                  <a
                    href="mailto:loomorastudios@gmail.com"
                    className="text-[#D4AF37] underline font-bold hover:text-amber-300"
                  >
                    loomorastudios@gmail.com
                  </a>
                </div>
              </div>

              {/* Plan Feature Matrix */}
              <div className="glass-panel p-6 space-y-4">
                <h3 className="text-sm font-mono font-bold uppercase text-white">Feature Entitlements Checklist</h3>
                <div className="space-y-2 text-sm font-mono">
                  {[
                    { label: 'Basic Cap Rate, Watermarked PDF Trial & Deal Preview', unlocked: true, req: 'FREE' },
                    { label: 'Yield & Sensitivity, 1,000 Monte Carlo, Full Matrix & 12M Forecast', unlocked: canSensitivity, req: 'STARTER' },
                    { label: 'Memorandum PDF, Advanced Stress (5,000 Monte Carlo), DD & REST API (100/day)', unlocked: canMemorandumPdf, req: 'PROFESSIONAL' },
                    { label: 'White-Label Reports, 10,000 Monte Carlo, 1-on-1 Analyst Desk & 2,000 req/day API', unlocked: canWhiteLabelReports, req: 'SOVEREIGN' },
                    { label: 'Full Platform White-Label, Audit Trail & Contract SLA (1,000/mo, 10,000 req/day)', unlocked: license.planKey === 'institutional', req: 'ENTERPRISE' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between p-3 rounded-lg bg-white/[0.02]">
                      <div className="flex items-center gap-2">
                        {item.unlocked ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Lock className="w-4 h-4 text-amber-400" />
                        )}
                        <span>{item.label}</span>
                      </div>
                      {item.unlocked ? (
                        <span className="text-emerald-400 font-bold">UNLOCKED</span>
                      ) : (
                        <span className="text-zinc-500 font-semibold">LOCKED ({item.req})</span>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  onClick={onOpenRenewal}
                  className="mt-4 px-5 py-2.5 rounded-xl bg-[#D4AF37] text-black font-bold text-sm font-mono cursor-pointer"
                >
                  Upgrade / Renew / Buy AI Credits
                </button>
              </div>

              {/* White-Label PDF & Report Branding (SOVEREIGN & ENTERPRISE) */}
              <div className="glass-panel p-6 border border-[#D4AF37]/30 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-mono font-bold uppercase text-[#D4AF37]">
                    White-Label PDF &amp; Report Branding ({license.planKey === 'institutional' ? 'Full Platform + Reports' : 'Institutional Reports'})
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
                    SOVEREIGN / ENTERPRISE
                  </span>
                </div>
                {canWhiteLabelReports ? (
                  <form onSubmit={handleSaveBranding} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                    <div>
                      <label className="text-zinc-400 block mb-1 uppercase text-[10px]">Firm / Organization Name</label>
                      <input
                        type="text"
                        value={brandingFirmDraft}
                        onChange={(e) => setBrandingFirmDraft(e.target.value)}
                        placeholder="e.g. Gulf Sovereign Capital"
                        className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1 uppercase text-[10px]">Brand Accent Hex</label>
                      <input
                        type="text"
                        value={brandingColorDraft}
                        onChange={(e) => setBrandingColorDraft(e.target.value)}
                        placeholder="#D4AF37"
                        className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1 uppercase text-[10px]">Logo HTTPS URL (Optional)</label>
                      <input
                        type="url"
                        value={brandingLogoDraft}
                        onChange={(e) => setBrandingLogoDraft(e.target.value)}
                        placeholder="https://example.com/logo.png"
                        className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center justify-between pt-1">
                      <span className="text-[11px] text-zinc-400">
                        Applied automatically to Institutional Memorandum, Studio &amp; Deal PDFs.
                      </span>
                      <button
                        type="submit"
                        disabled={isSavingBranding}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {isSavingBranding ? 'Saving Branding...' : 'Save White-Label Branding'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono text-zinc-300">
                    <span className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Upgrade to Sovereign to unlock custom PDF headers, firm name, accent color &amp; white-label branding ({sovereignPriceStr}).</span>
                    </span>
                    <button
                      type="button"
                      onClick={onOpenRenewal}
                      className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs shrink-0 cursor-pointer"
                    >
                      Upgrade to Sovereign
                    </button>
                  </div>
                )}
              </div>

              {/* REST API Credentials & Executive Services */}
              {canApiAccess ? (
                <div className="glass-panel p-6 border border-purple-500/40 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-purple-400 font-mono text-xs font-bold uppercase">
                      <Key className="w-4 h-4" />
                      <span>
                        REST API Credentials ({PLANS[license.planKey].apiDailyLimit.toLocaleString('en-US')} req/day)
                      </span>
                    </div>
                    <span className="text-[10px] font-mono px-2.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 font-bold">
                      {canAnalystDesk ? 'ANALYST DESK & WHITE-GLOVE ACTIVE' : `API RATE CAP: ${PLANS[license.planKey].apiDailyLimit}/DAY`}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-mono uppercase text-zinc-400">Full REST API Bearer Token</span>
                      <button
                        type="button"
                        onClick={() => setShowApiDocs((v) => !v)}
                        className="text-[11px] font-mono text-purple-300 underline cursor-pointer"
                      >
                        {showApiDocs ? 'Hide API Docs' : 'API Docs'}
                      </button>
                    </div>
                    <div className="p-3 rounded-lg bg-black/60 font-mono text-xs text-zinc-200 border border-white/10 break-all flex flex-wrap items-center justify-between gap-2">
                      <span>{maskedApiKeyDisplay ? `Bearer ${maskedApiKeyDisplay}` : 'Loading active API credential...'}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {maskedApiKeyDisplay && (
                          <button
                            type="button"
                            onClick={handleCopyApiKey}
                            className="px-2.5 py-1 rounded bg-purple-500/20 text-purple-300 hover:bg-purple-500/30 text-[10px] font-bold cursor-pointer"
                          >
                            {copiedApiKey ? 'Copied' : 'COPY'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isRegeneratingApiKey}
                          onClick={handleRegenerateApiKey}
                          className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {isRegeneratingApiKey ? 'Rotating...' : 'REGENERATE'}
                        </button>
                      </div>
                    </div>
                    {showApiDocs && (
                      <div className="mt-2 p-3 rounded-lg bg-zinc-950 border border-white/10 text-[11px] font-mono text-zinc-300 space-y-1">
                        <div>POST /api/analyze • Header: Authorization: Bearer {maskedApiKeyDisplay || '****'} (Click COPY above for full secret)</div>
                        <div className="text-amber-300">Daily Server Quota: {user.apiCallsToday ?? 0} / {PLANS[license.planKey].apiDailyLimit.toLocaleString('en-US')} calls today.</div>
                      </div>
                    )}
                  </div>

                  {canAnalystDesk && (
                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('analyze');
                          handleOpenAnalystChat();
                        }}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono cursor-pointer flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Open 1-on-1 Analyst Desk Chat {analystUnread > 0 ? `(${analystUnread})` : ''}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('analyze')}
                        className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs font-mono cursor-pointer"
                      >
                        Open White-Glove Custom Underwriting ({wgRequests.length})
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="glass-panel p-6 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs font-mono text-zinc-300 space-y-1">
                      <div className="font-bold text-white">Upgrade to Professional to unlock REST API ({proPriceStr})</div>
                      <div className="text-zinc-400">
                        Unlock REST API Credentials (PRO 100/day, SOVEREIGN 2,000/day, ENTERPRISE 10,000/day), Dedicated Analyst Desk, and White-Label Reporting.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRenewal}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] text-black font-bold text-xs font-mono shrink-0 cursor-pointer"
                  >
                    Upgrade Plan
                  </button>
                </div>
              )}

              {/* Global Benchmark Controls (Owner Admin Only) */}
              {isOwnerAdmin && (
                <div className="glass-panel p-6 space-y-4 border border-[#D4AF37]/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-mono font-bold uppercase text-[#D4AF37]">
                        {isAr ? 'تحديث معايير المدن (للمشرف فقط)' : 'Global Benchmark Controls (Admin Only)'}
                      </h3>
                      <p className="text-xs font-mono text-zinc-400 mt-1">
                        {isAr
                          ? `المدن المرجعية الأساسية الموثقة: ${BENCHMARKS.length} • المحمّلة حالياً: ${marketLive?.cities?.length ?? BENCHMARKS.length}`
                          : `Verified Base Cities: ${BENCHMARKS.length} • Currently Loaded: ${marketLive?.cities?.length ?? BENCHMARKS.length}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAdminRefreshBenchmarks}
                      disabled={isRefreshingBenchmarks}
                      data-testid="admin-refresh-benchmarks-btn"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#C59B27] to-[#996515] hover:brightness-110 text-black font-bold text-xs font-mono transition cursor-pointer disabled:opacity-60 min-h-[42px]"
                    >
                      <RefreshCw className={`w-4 h-4 ${isRefreshingBenchmarks ? 'animate-spin' : ''}`} />
                      <span>
                        {isRefreshingBenchmarks
                          ? isAr
                            ? 'جارٍ التحديث...'
                            : 'Refreshing Benchmarks...'
                          : isAr
                          ? 'تحديث المعايير الآن'
                          : 'Refresh Benchmarks Now'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                      <span className="text-[10px] text-zinc-400 uppercase block">Verified Base Cities</span>
                      <strong className="text-base text-white tabular-nums">{BENCHMARKS.length}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                      <span className="text-[10px] text-zinc-400 uppercase block">Current Data Date</span>
                      <strong className="text-base text-emerald-400 tabular-nums">
                        {benchmarkRefreshResult?.date ||
                          marketLive?.cities?.[0]?.updated_date ||
                          BENCHMARK_SOURCE_DATE}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                      <span className="text-[10px] text-zinc-400 uppercase block">Trigger Mode</span>
                      <strong className="text-xs text-[#D4AF37]">Server-side (CRON_SECRET internal)</strong>
                    </div>
                  </div>

                  {benchmarkRefreshProgress && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs font-mono flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>{benchmarkRefreshProgress}</span>
                    </div>
                  )}

                  {benchmarkRefreshResult && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-mono ${
                        benchmarkRefreshResult.ok
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                          : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                      }`}
                    >
                      <div className="font-bold">
                        {benchmarkRefreshResult.ok
                          ? `Refreshed — New Data Date: ${benchmarkRefreshResult.date || BENCHMARK_SOURCE_DATE}`
                          : 'Refresh Failed'}
                      </div>
                      <div className="mt-1 opacity-90">{benchmarkRefreshResult.message}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Webhook & Day-29 Email Audit Logs (Owner Admin Only) */}
              {isOwnerAdmin && (
              <div className="glass-panel p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-mono font-bold uppercase text-white">
                    Payment Webhook &amp; Email Audit Logs
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={loadWebhookLogs}
                      disabled={isRefreshingWebhookLogs}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-3 py-1 rounded bg-white/10 hover:bg-white/15 text-white border border-white/15 transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWebhookLogs ? 'animate-spin' : ''}`} />
                      <span>{isRefreshingWebhookLogs ? 'Refreshing...' : 'Refresh Logs'}</span>
                    </button>
                    <span className="text-xs font-mono px-2.5 py-1 rounded bg-white/5 text-zinc-300">
                      {webhookLogs.length} webhooks • {emailLogs.length} emails
                    </span>
                  </div>
                </div>

                {/* Yellow Webhook Setup & Env Status Box (never shows full keys) */}
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/40 space-y-3 text-xs font-mono">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-amber-300 font-bold uppercase tracking-wider">
                        Webhook URL to copy:
                      </div>
                      <div className="text-white break-all select-all">
                        https://aqari-ai-rho.vercel.app/api/app?action=paddle-webhook
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText('https://aqari-ai-rho.vercel.app/api/app?action=paddle-webhook');
                        setCopiedWebhookUrl(true);
                        setTimeout(() => setCopiedWebhookUrl(false), 2000);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition cursor-pointer shrink-0"
                    >
                      {copiedWebhookUrl ? 'Copied URL!' : 'Copy Webhook URL'}
                    </button>
                  </div>

                  <div className="pt-2 border-t border-amber-400/25 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-amber-200 font-bold">Paddle Webhook:</span>
                      {(() => {
                        const isConn =
                          webhookEnvStatus?.webhookStatus === 'Connected' ||
                          Boolean(webhookEnvStatus?.webhookSecretPresent);
                        return (
                          <span
                            className={`px-2.5 py-0.5 rounded font-bold border ${
                              webhookEnvStatus
                                ? isConn
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-zinc-800 text-zinc-300 border-white/10'
                            }`}
                          >
                            {webhookEnvStatus ? (isConn ? 'Connected' : 'Not Connected') : 'Checking...'}
                          </span>
                        );
                      })()}
                      <span className="text-zinc-200">
                        PADDLE_WEBHOOK_SECRET present?{' '}
                        <strong className={webhookEnvStatus?.webhookSecretPresent ? 'text-emerald-400' : 'text-rose-400'}>
                          {webhookEnvStatus ? (webhookEnvStatus.webhookSecretPresent ? 'Yes' : 'No') : '...'}
                        </strong>
                      </span>
                      <span className="text-zinc-200">
                        PADDLE_API_KEY present?{' '}
                        <strong className={webhookEnvStatus?.apiKeyPresent ? 'text-emerald-400' : 'text-rose-400'}>
                          {webhookEnvStatus ? (webhookEnvStatus.apiKeyPresent ? 'Yes' : 'No') : '...'}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {webhookLogs.length === 0 ? (
                  <div className="text-sm font-mono text-zinc-300 p-4 rounded-xl bg-black/40 border border-white/10">
                    {webhookDebug ||
                      'No payment webhook events received yet.'}
                  </div>
                ) : (
                  <>
                  <div className="md:hidden space-y-2.5 font-mono text-xs">
                    {webhookLogs.slice(0, 20).map((w) => (
                      <div key={w.id} className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-white font-bold truncate">{w.event || w.event_name || 'order_created'}</span>
                          <span className="uppercase text-[#D4AF37] font-bold shrink-0">{w.plan}</span>
                        </div>
                        <div className="text-zinc-300 break-all">{w.payment_email || w.email}</div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                          <span>${w.amount} {w.currency}</span>
                          <span>• {w.signature_valid === false ? 'FAILED' : 'VALID'}</span>
                          <span>• {w.test_mode ? 'TEST' : 'LIVE'}</span>
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {w.order_id} • {w.timestamp ? new Date(w.timestamp).toLocaleString('en-US') : '-'}
                        </div>
                        {(w.raw_error || w.error) && (
                          <div className="text-rose-400 text-[11px]">{w.raw_error || w.error}</div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm font-mono">
                      <thead className="text-zinc-500 border-b border-white/10 uppercase text-xs">
                        <tr>
                          <th className="py-2.5 pr-3">Event</th>
                          <th className="py-2.5 pr-3">Order ID</th>
                          <th className="py-2.5 pr-3">Plan</th>
                          <th className="py-2.5 pr-3">Email</th>
                          <th className="py-2.5 pr-3">Amount</th>
                          <th className="py-2.5 pr-3">Signature</th>
                          <th className="py-2.5 pr-3">Mode</th>
                          <th className="py-2.5">Timestamp / Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-zinc-300">
                        {webhookLogs.slice(0, 20).map((w) => (
                          <tr key={w.id}>
                            <td className="py-2.5 pr-3 text-xs text-white font-semibold">{w.event || w.event_name || 'order_created'}</td>
                            <td className="py-2.5 pr-3 text-xs">{w.order_id}</td>
                            <td className="py-2.5 pr-3 uppercase text-[#D4AF37] font-bold">{w.plan}</td>
                            <td className="py-2.5 pr-3 text-xs">{w.payment_email || w.email}</td>
                            <td className="py-2.5 pr-3">${w.amount} {w.currency}</td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  w.signature_valid === false
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {w.signature_valid === false ? 'FAILED' : 'VALID'}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className={`px-2 py-0.5 rounded text-xs font-bold ${w.test_mode ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                                {w.test_mode ? 'TEST' : 'LIVE'}
                              </span>
                            </td>
                            <td className="py-2.5 text-xs">
                              <div className="text-zinc-400">
                                {w.timestamp ? new Date(w.timestamp).toLocaleString('en-US') : '-'}
                              </div>
                              {(w.raw_error || w.error) && (
                                <div className="text-rose-400 mt-0.5">{w.raw_error || w.error}</div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

                {/* Email Dispatch & Admin Alert Audit Logs */}
                <div className="pt-4 border-t border-white/10 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-zinc-300">
                    <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Email Dispatch &amp; Admin Alert Logs ({emailLogs.length})</span>
                  </div>
                  {emailLogs.length === 0 ? (
                    <div className="text-xs font-mono text-zinc-400 p-3 rounded-xl bg-black/40 border border-white/10">
                      No email notifications logged yet.
                    </div>
                  ) : (
                    <>
                    <div className="md:hidden space-y-2 font-mono text-xs">
                      {emailLogs.slice(0, 20).map((em) => (
                        <div key={em.id} className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#D4AF37] font-bold">{em.event_type || 'alert'}</span>
                            <span className="text-[10px] uppercase text-zinc-300">{em.status || 'logged'}</span>
                          </div>
                          <div className="text-white truncate">{em.subject}</div>
                          <div className="text-zinc-400 text-[11px] truncate">{em.to}</div>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="text-zinc-500 border-b border-white/10 uppercase text-[11px]">
                          <tr>
                            <th className="py-2 pr-3">Event</th>
                            <th className="py-2 pr-3">Recipient</th>
                            <th className="py-2 pr-3">Subject</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-zinc-300">
                          {emailLogs.slice(0, 20).map((em) => (
                            <tr key={em.id}>
                              <td className="py-2 pr-3 text-[#D4AF37] font-bold">{em.event_type || 'alert'}</td>
                              <td className="py-2 pr-3">{em.to}</td>
                              <td className="py-2 pr-3 max-w-[260px] truncate">{em.subject}</td>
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
                                  {em.status || 'logged'}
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

                {isOwnerAdmin && (
                  <form
                    onSubmit={handleAdminBackupVerify}
                    className="pt-4 border-t border-white/10 space-y-2.5 text-xs font-mono"
                  >
                    <div className="text-zinc-400 uppercase font-bold">
                      Admin Backup: Manual Payment Order Verification
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={backupOrderId}
                        onChange={(e) => setBackupOrderId(e.target.value)}
                        placeholder="Payment Intent / Order ID (e.g. pi_123456)"
                        className="px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                      />
                      <input
                        type="email"
                        value={backupTargetEmail}
                        onChange={(e) => setBackupTargetEmail(e.target.value)}
                        placeholder="Account / Payment Email"
                        className="px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white outline-none focus:border-[#D4AF37]"
                      />
                      <button
                        type="submit"
                        disabled={isRunningBackupVerify}
                        className="px-3 py-2 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37]/30 border border-[#D4AF37]/40 text-[#D4AF37] font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        {isRunningBackupVerify ? 'Checking Payment...' : 'Admin Verify Order'}
                      </button>
                    </div>
                    {backupVerifyMsg && (
                      <div className="text-zinc-300 bg-black/40 border border-white/10 rounded-lg px-3 py-2">
                        {backupVerifyMsg}
                      </div>
                    )}
                  </form>
                )}
              </div>
              )}

              {/* Privacy & Data Rights Card */}
              <div className="glass-panel p-6 space-y-4 border border-white/15">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div className="flex items-center gap-2 text-base font-mono font-bold uppercase text-white">
                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                    <span>{lang === 'ar' ? 'الخصوصية وحقوق البيانات' : 'Privacy & Data Rights'}</span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400">
                    {lang === 'ar' ? 'تصدير / حذف الحساب' : 'Export / Delete Account'}
                  </span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {lang === 'ar'
                    ? 'يمكنك تنزيل نسخة JSON من جميع بياناتك أو حذف حسابك نهائياً (تُحذف التحليلات والرسائل وإشعارات المتصفح، مع الاحتفاظ بسجلات الدفع القانونية فقط).'
                    : 'Download a JSON copy of your account data or permanently delete your account. Analyses, messages, and push subscriptions are deleted; anonymized payment records are retained as legally required.'}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isExportingData}
                    onClick={() => void handleExportMyData()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono font-bold text-white transition cursor-pointer disabled:opacity-50 min-h-[44px]"
                  >
                    <Download className="w-4 h-4 text-[#D4AF37]" />
                    <span>
                      {isExportingData
                        ? lang === 'ar'
                          ? 'جاري التصدير...'
                          : 'Exporting...'
                        : lang === 'ar'
                        ? 'تصدير بياناتي (JSON)'
                        : 'Export my data (JSON)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteAcctConfirmText('');
                      setDeleteAcctError(null);
                      setIsDeleteAcctModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-xs font-mono font-bold text-rose-200 transition cursor-pointer min-h-[44px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'حذف حسابي نهائياً' : 'Delete my account'}</span>
                  </button>
                </div>
              </div>

            </div>
          )}

          {/* Bottom Dashboard Footer with Single Centered PWA Install Button */}
          <footer className="max-w-6xl mx-auto pt-8 pb-4 border-t border-white/[0.08] space-y-5 text-center">
            <div className="flex justify-center">
              <PWAInstallButton variant="footer" />
            </div>
            <div className="text-[11px] font-mono text-zinc-400 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('aqari:open-cookie-prefs'))}
                className="underline hover:text-[#D4AF37] cursor-pointer"
              >
                {lang === 'ar' ? 'إعدادات الكوكيز' : 'Cookie Preferences'}
              </button>
            </div>
            <div className="text-[11px] font-mono text-zinc-500 text-center leading-relaxed">
              © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
            </div>
          </footer>

        </main>

      </div>

      {/* Report Tool Issue Modal (Radix Dialog) */}
      <Dialog open={isIssueModalOpen} onOpenChange={setIsIssueModalOpen}>
        <DialogContent className="border-amber-500/40 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-amber-300">
              <AlertTriangle className="w-4 h-4" />
              <span>Report Tool Issue</span>
            </DialogTitle>
            <DialogDescription className="pt-1">
              Experiencing a bug or calculation failure? Describe the issue below. Reported issues are logged with a timestamp and reviewed by engineering.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReportToolIssue} className="space-y-3">
            <textarea
              rows={4}
              value={issueDescInput}
              onChange={(e) => setIssueDescInput(e.target.value)}
              placeholder="Describe what happened, e.g., error message, city input, or failed output..."
              className="w-full p-3 rounded-xl bg-black/60 border border-white/15 focus:border-amber-400 text-xs font-mono text-white outline-none"
            />
            {issueModalError && (
              <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-200">
                {issueModalError}
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsIssueModalOpen(false)}
              >
                Close
              </Button>
              <Button
                type="submit"
                variant="solidGold"
                disabled={isSubmittingIssue}
              >
                {isSubmittingIssue ? 'Submitting...' : 'Submit Issue Report'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Cancel Subscription + Refund Modal (Radix Dialog) */}
      <Dialog open={isCancelModalOpen} onOpenChange={setIsCancelModalOpen}>
        <DialogContent className="border-rose-500/40 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-rose-400">
              <AlertTriangle className="w-4 h-4" />
              <span>Confirm Subscription Cancellation</span>
            </DialogTitle>
            <DialogDescription className="pt-1 text-zinc-200">
              Cancel <strong className="text-[#D4AF37]">{license.displayName}</strong>? Your analyses will be lost,{' '}
              <strong className="text-[#D4AF37]">{license.displayName}</strong> will be deactivated, refund of{' '}
              <strong className="text-emerald-400">
                ${localCancelEligibility.refundableAmountUSD || planPriceUSD}
              </strong>{' '}
              will be issued to original payment method in 5-10 business days. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer select-none text-xs font-mono text-zinc-200">
            <input
              type="checkbox"
              checked={cancelPolicyAck}
              onChange={(e) => setCancelPolicyAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#D4AF37] cursor-pointer shrink-0"
            />
            <span>I have read the Refund Policy above</span>
          </label>
          {cancelModalError && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs font-mono text-rose-200">
              {cancelModalError}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCancelModalOpen(false)}
              className="w-full sm:w-auto"
            >
              Keep Subscription
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isCancellingSub || !cancelPolicyAck}
              onClick={handleCancelSubscription}
              className="w-full sm:w-auto"
            >
              {isCancellingSub ? 'Processing Refund...' : 'Confirm Cancel + Refund'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Account Modal */}
      <Dialog open={isDeleteAcctModalOpen} onOpenChange={setIsDeleteAcctModalOpen}>
        <DialogContent className="border-rose-500/40 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-rose-400">
              <Trash2 className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تأكيد حذف الحساب نهائياً' : 'Delete My Account'}</span>
            </DialogTitle>
            <DialogDescription className="pt-1 text-zinc-200">
              {lang === 'ar'
                ? 'سيتم حذف حسابك وجميع التحليلات والرسائل وإشعارات المتصفح بشكل نهائي لا يمكن التراجع عنه. تُحفظ سجلات الدفع فقط كما يقتضي القانون.'
                : 'This permanently deletes your account, saved analyses, messages, and push subscriptions. Anonymized payment records are retained only as legally required for tax/accounting compliance.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label className="text-xs font-mono text-zinc-300 block">
              {lang === 'ar' ? 'اكتب DELETE للتأكيد:' : 'Type DELETE to confirm:'}
            </label>
            <input
              type="text"
              value={deleteAcctConfirmText}
              onChange={(e) => setDeleteAcctConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 focus:border-rose-500 text-sm font-mono text-white outline-none min-h-[44px]"
            />
          </div>
          {deleteAcctError && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs font-mono text-rose-200">
              {deleteAcctError}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDeleteAcctModalOpen(false)}
              className="w-full sm:w-auto"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeletingAccount || deleteAcctConfirmText.trim().toUpperCase() !== 'DELETE'}
              onClick={() => void handleConfirmDeleteAccount()}
              className="w-full sm:w-auto"
            >
              {isDeletingAccount
                ? lang === 'ar'
                  ? 'جاري الحذف...'
                  : 'Deleting...'
                : lang === 'ar'
                ? 'حذف الحساب نهائياً'
                : 'Permanently Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Separate Editorial Mobile-Friendly PDF Template Screen */}
      {pdfScreenMemo && (
        <Suspense fallback={null}>
          <InstitutionalPdfScreen
            open={Boolean(pdfScreenMemo)}
            onClose={() => setPdfScreenMemo(null)}
            memo={pdfScreenMemo}
            onAfterDownload={(filename) => showToast(`Downloaded Official PDF: ${filename}`)}
          />
        </Suspense>
      )}

    </div>
    </TooltipProvider>
  );
};
