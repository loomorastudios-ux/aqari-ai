// © 2026 Loomora Studios - DARZONIQ™ - All rights reserved. Unauthorized copying prohibited.
import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Lenis from 'lenis';
import { CurrencyCode, PropertyListing, RemoteConfig, User, MarketMatrixRow } from './types';
import {
  CONFIG_URL,
  DEFAULT_CONFIG,
  PROPERTY_LISTINGS,
  FALLBACK_CROSS_BORDER_DATA,
} from './constants';
import {
  fetchLiveExchangeRates,
  fetchLiveMarketData,
  fetchLiveNews,
  mapLiveCitiesToMatrix,
  LiveMarketResponse,
  MarketNewsArticle,
} from './utils/marketDataService';
import {
  getSessionUser,
  saveUser,
  clearSession,
  removeRememberedAccount,
  loginOrCreateUser,
} from './utils/userStorage';
import { verifyGoogleAccessToken, verifyGoogleIdToken } from './utils/oauthConfig';
import {
  canUseFeature,
  FEATURES,
  findPlanPricing,
  formatDynamicFaqPricingAnswer,
  isUserPlanExpiredLocked,
  normalizePlanKey,
  PLANS,
  PricingPublicPayload,
  PRODUCTION_URL,
} from '../lib/plans';
import {
  BENCHMARKS,
  BENCHMARK_SOURCE_DATE,
  BENCHMARK_SOURCE_NAME,
} from '../lib/marketBenchmarks';
import { calculateUnderwriting } from '../lib/underwriting';
import { getPaddleClient, getPaddleClientToken, getPaddleEnvironment, openPaddleCheckout } from './utils/paddleClient';
import { exportAnalysisPdfFromServer } from './utils/pdfExport';
import { AmbientBackground } from './components/AmbientBackground';
import { CustomCursor } from './components/CustomCursor';
import { CinematicSplash } from './components/CinematicSplash';
import { Navbar } from './components/Navbar';
import { MarqueeTicker } from './components/MarqueeTicker';
import { Hero } from './components/Hero';
import { PropertyGrid } from './components/PropertyGrid';
import { YieldSimulator } from './components/YieldSimulator';
import { CrossBorderMatrix } from './components/CrossBorderMatrix';
import { PortfolioSummary } from './components/PortfolioSummary';
import { PricingSection } from './components/PricingSection';
import { HomepageFeedbackSection } from './components/HomepageFeedbackSection';
import { AuthModal } from './components/AuthModal';
import { LimitModal } from './components/LimitModal';
import { AnalysisModal } from './components/AnalysisModal';
import { RenewalModal } from './components/RenewalModal';
const TerminalDashboard = React.lazy(() =>
  import('./components/TerminalDashboard').then((m) => ({ default: m.TerminalDashboard }))
);
import { PaymentSuccessView } from './components/PaymentSuccessView';
import { DemoAnalysisView } from './components/DemoAnalysisView';
import { LegalPages, LegalDocSlug } from './components/LegalPages';
const AdminDashboard = React.lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
import { PWAInstallButton } from './components/PWAInstallButton';
import { IOSInstallBanner } from './components/IOSInstallBanner';
import { AgeTermsGateModal } from './components/AgeTermsGateModal';
import {
  AgeGateStatus,
  PendingGuestAge,
  resolveServerAgeGateStatus,
  savePendingGuestAge,
  loadPendingGuestAge,
  clearPendingGuestAge,
} from './utils/ageGateState';
import { CookieConsentBanner, openCookiePreferences } from './components/CookieConsentBanner';
import { checkAndSendExpiryEmail } from './utils/emailService';
import { formatAnalysisDateGB } from './utils/formatters';
import {
  Sparkles,
  X,
  AlertOctagon,
  CheckCircle2,
  Loader2,
  Newspaper,
  ExternalLink,
  FileText,
  ShieldCheck,
  ArrowRight,
  Calculator,
  ChevronDown,
  Building2,
  Lock,
  MessageSquare,
  History,
  Clock,
  TrendingUp,
  Eye,
  Download,
} from 'lucide-react';

type FeedbackCategory = 'Bug' | 'Feature Request' | 'Wrong Calculation' | 'Other';

interface UserHistoryItem {
  id: string;
  propertyTitle: string;
  city: string;
  country?: string;
  priceUSD: number;
  rentUSD: number;
  capRate: number | null;
  noi: number | null;
  cashOnCash: number | null;
  irr5Yr: number | null;
  dscr: string | null;
  monthlyCashflowUSD: number | null;
  createdAt: string;
  inputs?: any;
  results?: any;
  aiAnalysis?: any;
  marketData?: any;
  disclaimer?: { en?: string; ar?: string };
}

interface AdminGrowthSummary {
  newUsers7d: number;
  newUsers30d: number;
  paidUsers: number;
  expiredUsers: number;
  analyses7d: number;
  analyses30d: number;
  topCities: Array<{ city: string; count: number }>;
}

interface AdminFeedbackItem {
  id: string;
  timestamp: string;
  userEmail: string;
  type: FeedbackCategory | string;
  message: string;
  analysisId: string | null;
}

function DashboardSkeleton({ label }: { label?: string }) {
  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <div className="h-16 border-b border-white/[0.08] px-4 lg:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-white/10 animate-pulse" />
          <div className="w-36 h-4 rounded bg-white/10 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="w-24 h-7 rounded-xl bg-white/10 animate-pulse" />
          <div className="w-10 h-9 rounded-xl bg-white/10 animate-pulse" />
        </div>
      </div>
      <div className="flex-1 flex">
        <div className="hidden md:flex w-64 border-r border-white/[0.08] p-4 flex-col gap-3">
          <div className="h-14 rounded-2xl bg-white/[0.06] animate-pulse" />
          <div className="h-20 rounded-xl bg-white/[0.04] animate-pulse" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 rounded-xl bg-white/[0.04] animate-pulse" />
          ))}
        </div>
        <div className="flex-1 p-4 lg:p-8 space-y-6">
          {label && (
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4AF37]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{label}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 h-72 rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse" />
            <div className="lg:col-span-7 h-72 rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

type AppRoute =
  | 'landing'
  | 'terminal'
  | 'pricing'
  | 'payment-success'
  | 'demo'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'disclaimer'
  | 'admin'
  | 'checkout-verifying';

const OWNER_ADMIN_EMAILS = ['loomorastudios@gmail.com', 'azzamalshmale@gmail.com'];
const isOwnerAdminEmail = (email?: string | null) =>
  Boolean(email && OWNER_ADMIN_EMAILS.includes(email.trim().toLowerCase()));

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    // Error caught by boundary; prevent white screen or secret leakage
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full glass-panel p-8 rounded-3xl border border-rose-500/40 text-center space-y-5">
            <AlertOctagon className="w-12 h-12 text-rose-400 mx-auto" />
            <h1 className="text-lg font-bold tracking-tight text-white">
              Something went wrong. Please refresh.
            </h1>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono uppercase tracking-wider transition cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const SAMPLE_BENCHMARK_SPECS = [
  {
    id: 'Dubai' as const,
    city: 'Dubai',
    country: 'UAE',
    label: 'Sample - Dubai Benchmark',
    propertyTitle: 'Dubai Residential Benchmark (Sample)',
    priceUSD: 450000,
    annualRentUSD: 39600,
    rentUSD: 3300,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    loanTermYears: 25,
  },
  {
    id: 'London' as const,
    city: 'London',
    country: 'United Kingdom',
    label: 'Sample - London Benchmark',
    propertyTitle: 'London Residential Benchmark (Sample)',
    priceUSD: 650000,
    annualRentUSD: 31200,
    rentUSD: 2600,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    loanTermYears: 25,
  },
] as const;

const SAMPLE_BENCHMARKS = SAMPLE_BENCHMARK_SPECS.map((spec) => {
  const bench = BENCHMARKS.find((b) => b.city.toLowerCase() === spec.city.toLowerCase());
  const metrics = calculateUnderwriting({
    priceUSD: spec.priceUSD,
    rentUSD: spec.rentUSD,
    downPaymentPct: spec.downPaymentPct,
    interestRatePct: spec.interestRatePct,
    operatingExpensePct: spec.operatingExpensePct,
    loanTermYears: spec.loanTermYears,
  });
  return {
    ...spec,
    benchmarkAvgCapRate: bench?.avgCapRate ?? null,
    benchmarkAvgRentYield: bench?.avgRentYield ?? null,
    benchmarkSource: bench?.sourceName || BENCHMARK_SOURCE_NAME,
    benchmarkDate: bench?.sourceDate || BENCHMARK_SOURCE_DATE,
    metrics,
  };
});

const EXAMPLE_CITY_PRESETS = [
  { city: 'Muscat', priceUSD: 120000, rentUSD: 800, note: 'Oman Benchmark' },
  { city: 'Dubai', priceUSD: 450000, rentUSD: 3200, note: 'UAE Benchmark' },
  { city: 'Riyadh', priceUSD: 320000, rentUSD: 2400, note: 'KSA Benchmark' },
] as const;

const ONBOARDING_STEPS = [
  {
    step: 1,
    title: 'Enter property details',
    description: 'Select City, Purchase Price, and Monthly or Annual Rent.',
  },
  {
    step: 2,
    title: 'Review calculated metrics',
    description: 'See deterministic NOI, Cap Rate, Cash Flow, DSCR, and 5-Year IRR.',
  },
  {
    step: 3,
    title: 'Get AI summary & PDF',
    description: 'Generate an AI brief and export PDF (or upgrade after your free trial).',
  },
] as const;

const getLandingFaqItems = (pricingData?: PricingPublicPayload | null) =>
  [
    {
      question: 'What is DARZONIQ?',
      answer:
        'DARZONIQ GLOBAL TERMINAL is a web-based real estate investment underwriting platform covering Oman, GCC, and international markets. Select Country and City, enter property price, rent, and financing assumptions to compute NOI, Cap Rate, Cash Flow, DSCR, and 5-Year IRR with an AI summary benchmarked against static market reports and a PDF report.',
    },
    {
      question: 'Is it financial advice?',
      answer:
        'No. All outputs, static city benchmarks, and AI summaries are investment analysis from your inputs, not an official valuation or financial, legal, or tax advice. Always verify property data with qualified local professionals before committing capital.',
    },
    {
      question: 'How does pricing work?',
      answer: formatDynamicFaqPricingAnswer(pricingData),
    },
    {
      question: 'One-time or subscription?',
      answer:
        'One-time payment, no renewal — Paddle checkout is locked to Quantity = 1 with zero recurring subscription or auto-renewal. Monthly passes grant 30 days of access and Yearly passes grant 360 days (saving 2 months), expiring automatically unless you purchase again. Enterprise contracts are arranged via email (loomorastudios@gmail.com) or Admin Messages.',
    },
    {
      question: 'Can I refund?',
      answer:
        'You can cancel and receive a full refund within 7 days of activation only if you have completed zero (0) successful analyses. Once 1 or more successful analyses are completed, the one-time pass is non-refundable unless a reported tool issue goes unresolved for 7 days with 0 analyses completed.',
    },
    {
      question: 'Is my data private?',
      answer:
        'Yes. Analyses, saved properties, and PDF reports require verified Google sign-in and are isolated strictly to your account on the server. Other users cannot view or export your deals, and no advertising tracking pixels are loaded.',
    },
  ] as const;

function AppContent() {
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    try {
      localStorage.removeItem('aqari_currency');
    } catch {}
    return 'USD';
  });

  const [user, setUser] = useState<User | null>(() => {
    const cached = getSessionUser();
    if (!cached) return null;
    // Never trust localStorage age confirmation — always require fresh server confirmation.
    return {
      ...cached,
      birthYear: null,
      ageConfirmedAt: null,
      ageConfirmed18Plus: false,
      underageBlocked: false,
    };
  });
  const [splashDone, setSplashDone] = useState<boolean>(false);
  const handleSplashComplete = useCallback(() => {
    setSplashDone(true);
  }, []);
  const [ageGateStatus, setAgeGateStatus] = useState<AgeGateStatus>('unknown');
  const ageGateStatusRef = useRef<AgeGateStatus>(ageGateStatus);
  ageGateStatusRef.current = ageGateStatus;
  const [ageGateUnderageBlocked, setAgeGateUnderageBlocked] = useState<boolean>(() =>
    Boolean(loadPendingGuestAge()?.isUnder18)
  );
  const [ageGateSessionError, setAgeGateSessionError] = useState<string | null>(null);
  const [legalOverlaySlug, setLegalOverlaySlug] = useState<'terms' | 'privacy' | null>(null);
  const ageSaveInFlightRef = useRef(false);
  const guestPendingDobRef = useRef<PendingGuestAge | null>(loadPendingGuestAge());

  const [demoSlug, setDemoSlug] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (path.startsWith('/demo/')) {
        return path.replace('/demo/', '').split('?')[0] || 'tribeca';
      }
      if (hash.startsWith('#/demo/')) {
        return hash.replace('#/demo/', '').split('?')[0] || 'tribeca';
      }
    }
    return 'tribeca';
  });

  const [route, setRoute] = useState<AppRoute>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const hash = window.location.hash;
      const params = new URLSearchParams(window.location.search);

      if (path === '/terms' || hash === '#/terms') return 'terms';
      if (path === '/privacy' || hash === '#/privacy') return 'privacy';
      if (path === '/refund' || path === '/refund-policy' || hash === '#/refund' || hash === '#/refund-policy') return 'refund';
      if (path === '/disclaimer' || hash === '#/disclaimer') return 'disclaimer';
      if (path === '/admin' || hash === '#/admin') return 'admin';
      if (path === '/payment-success' || hash.startsWith('#/payment-success')) return 'payment-success';
      if (path === '/pricing' || hash === '#/pricing') return 'pricing';
      if (path.startsWith('/demo/') || hash.startsWith('#/demo/')) return 'demo';

      if (params.get('checkout') === 'success' || params.get('success') === 'true') {
        return 'checkout-verifying';
      }

      if (path === '/app' || hash === '#/terminal') {
        const sessionUser = getSessionUser();
        if (sessionUser) return 'terminal';
      }
    }
    return 'landing';
  });

  const [verifyingPlanName, setVerifyingPlanName] = useState<string>('SUBSCRIPTION');

  const [config, setConfig] = useState<RemoteConfig>(() => {
    const localOverride = localStorage.getItem('aqari_remote_config');
    if (localOverride) {
      try {
        return JSON.parse(localOverride);
      } catch {}
    }
    const cached = localStorage.getItem('aqari_remote_config_cached');
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {}
    }
    return DEFAULT_CONFIG;
  });

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isLimitOpen, setIsLimitOpen] = useState(false);
  const [limitModalMode, setLimitModalMode] = useState<'quota' | 'enterprise_showcase'>('quota');
  const [isRenewalOpen, setIsRenewalOpen] = useState(false);
  const [activePropertyAnalysis, setActivePropertyAnalysis] = useState<PropertyListing | null>(null);

  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [pricingData, setPricingData] = useState<PricingPublicPayload | null>(null);
  const [marketLive, setMarketLive] = useState<LiveMarketResponse | null>(null);
  const [matrixData, setMatrixData] = useState<MarketMatrixRow[]>(FALLBACK_CROSS_BORDER_DATA);
  const [newsArticles, setNewsArticles] = useState<MarketNewsArticle[]>([]);
  const [selectedNewsArticle, setSelectedNewsArticle] = useState<MarketNewsArticle | null>(null);
  const [newsLastUpdatedIso, setNewsLastUpdatedIso] = useState<string | null>(null);
  const [newsStale, setNewsStale] = useState<boolean>(false);

  const [showToast, setShowToast] = useState(true);
  const [unlockSuccessMsg, setUnlockSuccessMsg] = useState<string | null>(() => {
    try {
      const msg = sessionStorage.getItem('aqari_unlock_msg');
      if (msg) sessionStorage.removeItem('aqari_unlock_msg');
      return msg;
    } catch {
      return null;
    }
  });
  const [terminalToast, setTerminalToast] = useState<string | null>(() => {
    try {
      const msg = sessionStorage.getItem('aqari_unlock_toast');
      if (msg) sessionStorage.removeItem('aqari_unlock_toast');
      return msg;
    } catch {
      return null;
    }
  });
  const [verifyState, setVerifyState] = useState<'verifying' | 'activated' | 'error'>('verifying');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyUnpaid, setVerifyUnpaid] = useState<boolean>(false);
  const [checkoutUrlOrderId, setCheckoutUrlOrderId] = useState<string | null>(null);
  const [manualOrderId, setManualOrderId] = useState<string>('');
  const [verifiedSummary, setVerifiedSummary] = useState<{
    plan: string;
    analysesLeft: number | string;
    purchaseType?: 'plan' | 'credit_pack';
    creditsBalance?: number;
  } | null>(null);
  const [serverSynced, setServerSynced] = useState<boolean>(() => !getSessionUser());
  const [meError, setMeError] = useState<string | null>(null);
  const [syncTrigger, setSyncTrigger] = useState<number>(0);
  const [lang, setLang] = useState<'en' | 'ar'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('aqari_lang') === 'ar' ? 'ar' : 'en'
  );
  const [serverMaintenance, setServerMaintenance] = useState<boolean>(false);
  const [maintenanceReason, setMaintenanceReason] = useState<string>('');

  // Phase 12 Onboarding, Sample Analysis Preview, Empty State & FAQ states
  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3>(1);
  const [isSampleModalOpen, setIsSampleModalOpen] = useState<boolean>(false);
  const [activeSampleCity, setActiveSampleCity] = useState<'Dubai' | 'London'>('Dubai');
  const [isSamplePdfPreviewOpen, setIsSamplePdfPreviewOpen] = useState<boolean>(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showEmptyStateGuide, setShowEmptyStateGuide] = useState<boolean>(true);
  const [draftCity, setDraftCity] = useState<string>('Muscat');
  const [draftPriceUSD, setDraftPriceUSD] = useState<number>(120000);
  const [draftRentUSD, setDraftRentUSD] = useState<number>(800);

  // Phase 16 Feedback, History, Expiry Banner, Free Upgrade & Admin Growth states
  const [analysesHistory, setAnalysesHistory] = useState<UserHistoryItem[]>([]);
  const [expiredFromPlan, setExpiredFromPlan] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'month'>('all');
  const [viewingHistoryItem, setViewingHistoryItem] = useState<UserHistoryItem | null>(null);
  const [exportingHistoryId, setExportingHistoryId] = useState<string | null>(null);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState<boolean>(false);
  const [feedbackType, setFeedbackType] = useState<FeedbackCategory>('Bug');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [feedbackAnalysisId, setFeedbackAnalysisId] = useState<string>('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [inlineCheckoutLoading, setInlineCheckoutLoading] = useState<'starter' | 'pro' | 'enterprise' | null>(null);
  const [inlineRefundAccepted, setInlineRefundAccepted] = useState<boolean>(false);
  const [inlineCheckoutError, setInlineCheckoutError] = useState<string | null>(null);
  const [lastInlineFailedPlan, setLastInlineFailedPlan] = useState<'starter' | 'pro' | 'enterprise' | null>(null);
  const [adminViewTab, setAdminViewTab] = useState<'console' | 'growth' | 'feedback'>('console');
  const [adminGrowthData, setAdminGrowthData] = useState<AdminGrowthSummary | null>(null);
  const [adminGrowthLoading, setAdminGrowthLoading] = useState<boolean>(false);
  const [adminGrowthError, setAdminGrowthError] = useState<string | null>(null);
  const [adminFeedbackList, setAdminFeedbackList] = useState<AdminFeedbackItem[]>([]);
  const [adminFeedbackLoading, setAdminFeedbackLoading] = useState<boolean>(false);
  const [adminFeedbackError, setAdminFeedbackError] = useState<string | null>(null);

  const draftPreviewMetrics = React.useMemo(
    () =>
      calculateUnderwriting({
        priceUSD: Number(draftPriceUSD) > 0 ? Number(draftPriceUSD) : 120000,
        rentUSD: Number(draftRentUSD) >= 0 ? Number(draftRentUSD) : 800,
        downPaymentPct: 30,
        interestRatePct: 5.5,
        operatingExpensePct: 15,
        loanTermYears: 25,
      }),
    [draftPriceUSD, draftRentUSD]
  );

  const showTempToast = (msg: string, duration = 3500) => {
    setTerminalToast(msg);
    setTimeout(() => setTerminalToast(null), duration);
  };

  // Force production Vercel domain redirect immediately if accessed via any preview .vercel.app host
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (host.includes('vercel.app') && host !== 'aqari-ai-rho.vercel.app') {
        window.location.replace(
          `${PRODUCTION_URL}${window.location.pathname}${window.location.search}${window.location.hash}`
        );
      }
    }
  }, []);

  // Navigation helpers supporting both clean pathnames and hash fallbacks
  const navigateLegal = (slug: LegalDocSlug) => {
    window.history.pushState({}, '', slug === 'refund' ? '/refund-policy' : `/${slug}`);
    setRoute(slug);
    window.scrollTo(0, 0);
  };

  const handleGoToHome = () => {
    window.history.pushState({}, '', '/');
    setRoute('landing');
    window.scrollTo(0, 0);
  };

  const handleGoToTerminal = () => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
    if (ageGateStatus !== 'confirmed' || !user.birthYear || !user.ageConfirmedAt || user.underageBlocked) {
      window.scrollTo(0, 0);
      return;
    }
    window.history.pushState({}, '', '/app');
    setRoute('terminal');
    window.scrollTo(0, 0);
  };

  const handleGoToPricing = () => {
    window.history.pushState({}, '', '/pricing');
    setRoute('pricing');
    window.scrollTo(0, 0);
  };

  const handleGoToHomePricing = () => {
    window.history.pushState({}, '', '/#pricing');
    setRoute('landing');
    window.setTimeout(() => {
      document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
    }, 90);
  };

  // Listen to hash and pathname changes
  useEffect(() => {
    const handleLocationChange = () => {
      const hash = window.location.hash;
      const path = window.location.pathname;
      const currentUser = getSessionUser();

      if (path === '/terms' || hash === '#/terms') return setRoute('terms');
      if (path === '/privacy' || hash === '#/privacy') return setRoute('privacy');
      if (path === '/refund' || path === '/refund-policy' || hash === '#/refund' || hash === '#/refund-policy') return setRoute('refund');
      if (path === '/disclaimer' || hash === '#/disclaimer') return setRoute('disclaimer');
      if (path === '/admin' || hash === '#/admin') return setRoute('admin');
      if (path === '/payment-success' || hash.startsWith('#/payment-success')) return setRoute('payment-success');
      if (path === '/pricing' || hash === '#/pricing') return setRoute('pricing');

      if (path.startsWith('/demo/') || hash.startsWith('#/demo/')) {
        const s = (path.startsWith('/demo/') ? path.replace('/demo/', '') : hash.replace('#/demo/', '')).split('?')[0] || 'tribeca';
        setDemoSlug(s);
        setRoute('demo');
        return;
      }
      if (hash === '#/terminal' || path === '/app') {
        if (currentUser) {
          setRoute('terminal');
        } else {
          setIsAuthOpen(true);
          setRoute('landing');
        }
        return;
      }
      if (hash === '#pricing') {
        setRoute('landing');
        window.setTimeout(() => {
          document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
        }, 90);
        return;
      }
      if (path === '/' || hash === '#/landing' || hash === '' || hash === '#') {
        setRoute('landing');
      }
    };

    if (window.location.pathname === '/' && window.location.hash === '#pricing') {
      window.setTimeout(() => {
        document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    }

    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const toggleLang = () => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aqari_lang', lang);
    }
  }, [lang]);

  // Smooth scrolling via Lenis (disabled automatically if user prefers reduced motion)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      touchMultiplier: 1.2,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    const anyAppModalOpen = Boolean(
      selectedNewsArticle || isSampleModalOpen || viewingHistoryItem || isFeedbackModalOpen
    );
    if (!anyAppModalOpen || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selectedNewsArticle, isSampleModalOpen, viewingHistoryItem, isFeedbackModalOpen]);

  useEffect(() => {
    const fetchMaintenanceStatus = async () => {
      try {
        const res = await fetch(`/api/app?action=getMaintenanceStatus&t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data?.enabled === 'boolean') {
            setServerMaintenance(data.enabled);
            setMaintenanceReason(String(data.reason || ''));
          } else if (typeof data?.maintenance === 'boolean') {
            setServerMaintenance(data.maintenance);
          }
        }
      } catch {}
    };
    void fetchMaintenanceStatus();
    const interval = window.setInterval(() => {
      void fetchMaintenanceStatus();
    }, 30_000);
    const onMaint = () => void fetchMaintenanceStatus();
    window.addEventListener('aqari:maintenance-updated', onMaint);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('aqari:maintenance-updated', onMaint);
    };
  }, []);

  const handleCurrencyChange = (_newCurrency: CurrencyCode) => {
    setCurrency('USD');
  };

  // Fetch Dynamic Pricing from /api/pricing (single source) immediately on mount, focus, or admin update
  useEffect(() => {
    const fetchDynamicPricing = async () => {
      try {
        const res = await fetch(`/api/app?action=pricing&t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data: PricingPublicPayload = await res.json();
          setPricingData(data);
        }
      } catch {}
    };
    fetchDynamicPricing();
    const onUpdated = () => fetchDynamicPricing();
    const onFocus = () => fetchDynamicPricing();
    window.addEventListener('aqari:pricing-updated', onUpdated);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('aqari:pricing-updated', onUpdated);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Fetch Remote Config on load
  useEffect(() => {
    const fetchRemoteConfig = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${CONFIG_URL}?t=${Date.now()}`, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data: RemoteConfig = await res.json();
          const localOverride = localStorage.getItem('aqari_remote_config');
          if (!localOverride) setConfig(data);
          localStorage.setItem('aqari_remote_config_cached', JSON.stringify(data));
        }
      } catch {}
    };
    fetchRemoteConfig();
  }, []);

  const loadLiveFeeds = useCallback(async (forceRefresh = false) => {
    await fetchLiveExchangeRates();
    const live = await fetchLiveMarketData(forceRefresh);
    setMarketLive(live);
    const mapped = mapLiveCitiesToMatrix(live);
    if (mapped.length > 0) setMatrixData(mapped);
  }, []);

  // Poll live FX, live market metrics (/api/market/live), and live Google News RSS (/api/news)
  useEffect(() => {
    loadLiveFeeds(false);
    fetchLiveNews().then((res) => {
      if (res?.success && Array.isArray(res.articles)) {
        setNewsArticles(res.articles.slice(0, 12));
        setNewsLastUpdatedIso(res.lastSyncedIso || new Date().toISOString());
        setNewsStale(Boolean(res.stale));
      }
    });

    const intervalId = setInterval(() => loadLiveFeeds(false), 5 * 60 * 1000);
    return () => clearInterval(intervalId);
  }, [loadLiveFeeds]);

  // Day 29 Expiration Reminder Modal Check (paid 30-day plans only, once per day)
  useEffect(() => {
    if (user && user.plan !== 'free') {
      const expiry = user.subscriptionEndsAt ?? user.subscriptionExpiry;
      const msLeft = expiry ? expiry - Date.now() : 0;
      const isDay29 = Boolean(user.day29Reminder) || (msLeft > 0 && msLeft <= 24 * 60 * 60 * 1000);
      if (isDay29) {
        const todayStr = new Date().toISOString().slice(0, 10);
        if (user.lastReminderDate !== todayStr) {
          const updated: User = { ...user, lastReminderDate: todayStr };
          setUser(updated);
          saveUser(updated);
          setIsRenewalOpen(true);
        }
      }
    }
  }, [user]);

  const cleanPlaceholderOrderId = (raw?: string | null): string => {
    const cleaned = String(raw || '').replace(/^#/, '').trim();
    const lower = cleaned.toLowerCase();
    if (
      !cleaned ||
      cleaned === '{ORDER_ID}' ||
      cleaned === '[order_id]' ||
      cleaned === '{order_id}' ||
      lower === 'null' ||
      lower === 'undefined' ||
      lower === 'none' ||
      lower === 'empty'
    ) {
      return '';
    }
    return cleaned;
  };

  const applyVerifiedUserPayload = (data: any, meData: any, fallbackEmail: string) => {
    const sessionUser = getSessionUser();
    const existing = sessionUser || user;
    const verifiedPlan = normalizePlanKey(
      meData?.planKey || data?.planKey || data?.user?.plan
    );
    const verifiedCfg = PLANS[verifiedPlan];
    const planDisplay =
      meData?.plan_name ||
      meData?.plan ||
      data?.plan_name ||
      data?.plan ||
      verifiedCfg.displayName;
    const planPrice =
      typeof meData?.price === 'number'
        ? meData.price
        : typeof data?.price === 'number'
        ? data.price
        : verifiedCfg.priceUSD;
    const planFeatures: string[] = Array.isArray(meData?.features)
      ? meData.features
      : Array.isArray(data?.features)
      ? data.features
      : verifiedCfg.features;
    const analysesLeftVal =
      meData?.analyses_left ??
      data?.analyses_left ??
      (Number.isFinite(verifiedCfg.analysesLimit) ? verifiedCfg.analysesLimit : 999999);

    const serverUsed = Number(meData?.analyses_used ?? data?.user?.analyses_used ?? 0);
    const numericLeft =
      typeof analysesLeftVal === 'number'
        ? analysesLeftVal
        : Number.isFinite(verifiedCfg.analysesLimit)
        ? verifiedCfg.analysesLimit
        : 999999;

    const licenseStartVal = meData?.license_start ?? data?.user?.license_start ?? Date.now();
    const licenseEndVal =
      meData?.license_end ?? data?.license_end ?? data?.user?.license_end ?? null;

    const maxSavedVal =
      typeof meData?.maxSaved === 'number'
        ? meData.maxSaved
        : verifiedCfg.savedLimit;
    const serverSavedList =
      Array.isArray(meData?.saved_analyses) && meData.saved_analyses.length > 0
        ? meData.saved_analyses
        : existing?.savedAnalyses || [];

    const resolvedEmail = meData?.email || data?.login_email || fallbackEmail || existing?.email || '';
    const updatedUser: User = {
      ...(existing || {
        id: 'user_' + Date.now(),
        email: resolvedEmail,
        name: resolvedEmail.split('@')[0],
        avatar: resolvedEmail.charAt(0).toUpperCase(),
        provider: 'google',
        createdAt: Date.now(),
        savedAnalyses: [],
      }),
      email: resolvedEmail,
      plan: verifiedPlan,
      planName: planDisplay,
      planPrice,
      period:
        meData?.period ??
        meData?.billing_period ??
        data?.period ??
        data?.user?.billing_period ??
        existing?.period ??
        null,
      daysTotal: Number(
        meData?.days_total ??
          data?.days_total ??
          ((meData?.period ?? data?.period) === 'yearly' ? 360 : 30)
      ),
      features: planFeatures,
      maxSaved: maxSavedVal,
      savedCount:
        typeof meData?.saved_count === 'number'
          ? meData.saved_count
          : serverSavedList.length,
      savedAnalyses: serverSavedList,
      apiKey: meData?.api_key ?? null,
      apiKeyLast4: meData?.api_key_last4 ?? existing?.apiKeyLast4 ?? null,
      subscriptionPlan: verifiedPlan,
      subscriptionStatus:
        verifiedPlan === 'free'
          ? 'free'
          : Boolean(meData?.package_expired ?? data?.package_expired)
          ? 'expired'
          : 'active',
      subscriptionStartAt: licenseStartVal,
      subscriptionEndsAt: licenseEndVal,
      subscriptionExpiry: licenseEndVal,
      analysesUsed: serverUsed,
      analysesTotal: Number(meData?.analyses_total ?? data?.analyses_total ?? verifiedCfg.analysesLimit),
      successfulAnalyses: Number(meData?.successful_analyses ?? data?.user?.successful_analyses ?? 0),
      freeAnalyses: numericLeft,
      freeAnalysesLeft: numericLeft,
      analysesLeft: numericLeft,
      planAnalysesLeft: typeof (meData?.plan_analyses_left ?? data?.plan_analyses_left) === 'number'
        ? Number(meData?.plan_analyses_left ?? data?.plan_analyses_left)
        : existing?.planAnalysesLeft,
      extraCredits: Number(meData?.extra_credits ?? data?.extra_credits ?? data?.user?.extra_credits ?? existing?.extraCredits ?? 0),
      creditsBalance: Number(meData?.credits_balance ?? meData?.extra_credits ?? data?.extra_credits ?? data?.user?.extra_credits ?? existing?.creditsBalance ?? 0),
      packageExpired: Boolean(meData?.package_expired ?? data?.package_expired ?? false),
      creditsOnlyMode: Boolean(meData?.credits_only_mode ?? data?.credits_only_mode ?? false),
      day29Reminder: Boolean(meData?.day29Reminder ?? false),
      expiryBanner: meData?.expiryBanner ?? null,
      expiryDateFormatted: meData?.expiryDateFormatted ?? null,
      imagePdfUsed: Number(meData?.image_pdf_used ?? data?.image_pdf_used ?? data?.user?.image_pdf_used ?? existing?.imagePdfUsed ?? 0),
      imagePdfLimit: Number(meData?.image_pdf_limit ?? data?.image_pdf_limit ?? verifiedCfg.imagePdfLimit),
      aiListingsUsed: Number(meData?.ai_listings_used ?? data?.ai_listings_used ?? data?.user?.ai_listings_used ?? existing?.aiListingsUsed ?? 0),
      aiListingLimit: Number(meData?.ai_listing_limit ?? data?.ai_listing_limit ?? verifiedCfg.aiListingLimit),
      pdfsUsed: Number(meData?.pdfs_used ?? data?.pdfs_used ?? data?.user?.pdfs_used ?? existing?.pdfsUsed ?? 0),
      investmentPdfLimit: Number(meData?.investment_pdf_limit ?? data?.investment_pdf_limit ?? verifiedCfg.investmentPdfLimit),
      portfolioAssetsLimit: Number(meData?.portfolio_assets_limit ?? data?.portfolio_assets_limit ?? verifiedCfg.portfolioAssetsLimit),
      compareLimit: Number(meData?.compare_limit ?? data?.compare_limit ?? verifiedCfg.compareLimit),
      teamUsersLimit: Number(meData?.team_users_limit ?? data?.team_users_limit ?? verifiedCfg.teamUsersLimit),
      apiDailyLimit: Number(meData?.api_daily_limit ?? data?.api_daily_limit ?? verifiedCfg.apiDailyLimit),
      apiCallsToday: Number(meData?.api_calls_today ?? data?.api_calls_today ?? existing?.apiCallsToday ?? 0),
      branding: meData?.branding ?? data?.branding ?? data?.user?.branding ?? existing?.branding ?? null,
      status: String(meData?.status ?? data?.status ?? 'active'),
      locked: Boolean(meData?.locked ?? data?.locked ?? false),
      lockReason: meData?.lockReason ?? data?.lockReason ?? null,
      lockError: meData?.lockError ?? data?.lockError ?? null,
      lockedLaunchPrice:
        meData?.locked_launch_price ?? data?.user?.locked_launch_price ?? null,
      customCities: Array.isArray(meData?.custom_cities)
        ? meData.custom_cities
        : Array.isArray(data?.user?.custom_cities)
        ? data.user.custom_cities
        : existing?.customCities || [],
      analystUnread: typeof meData?.analyst_unread === 'number' ? meData.analyst_unread : existing?.analystUnread || 0,
      whiteGloveRequests: Array.isArray(meData?.whiteglove_requests) ? meData.whiteglove_requests : existing?.whiteGloveRequests || [],
      whiteGloveDeliverables: Array.isArray(meData?.whiteglove_deliverables) ? meData.whiteglove_deliverables : existing?.whiteGloveDeliverables || [],
      hasReportedIssue: Boolean(meData?.has_reported_issue ?? data?.user?.has_reported_issue),
      issueReportedAt: meData?.issue_reported_at ?? data?.user?.issue_reported_at ?? null,
      issueResolvedAt: meData?.issue_resolved_at ?? data?.user?.issue_resolved_at ?? null,
      issueDescription: meData?.issue_description ?? data?.user?.issue_description ?? '',
      issueStatus: meData?.issue_status ?? data?.user?.issue_status ?? 'none',
      cancelStatus: meData?.cancel_status ?? data?.user?.cancel_status ?? 'none',
      lastOrderId: meData?.last_order_id ?? data?.user?.last_order_id ?? null,
      lastResults: meData?.last_results ?? data?.user?.last_results ?? null,
      portfolioAssets: Array.isArray(meData?.portfolio_assets)
        ? meData.portfolio_assets
        : Array.isArray(data?.user?.portfolio_assets)
        ? data.user.portfolio_assets
        : existing?.portfolioAssets || [],
      whiteLabelEnabled:
        typeof meData?.white_label_enabled === 'boolean'
          ? meData.white_label_enabled
          : typeof data?.user?.white_label_enabled === 'boolean'
          ? data.user.white_label_enabled
          : existing?.whiteLabelEnabled,
      customApiEnabled:
        typeof meData?.custom_api_enabled === 'boolean'
          ? meData.custom_api_enabled
          : typeof data?.user?.custom_api_enabled === 'boolean'
          ? data.user.custom_api_enabled
          : existing?.customApiEnabled,
      customAnalysesLimit: meData?.custom_analyses_limit ?? data?.user?.custom_analyses_limit ?? existing?.customAnalysesLimit ?? null,
      customImagePdfLimit: meData?.custom_image_pdf_limit ?? data?.user?.custom_image_pdf_limit ?? existing?.customImagePdfLimit ?? null,
      customListingsLimit: meData?.custom_listings_limit ?? data?.user?.custom_listings_limit ?? existing?.customListingsLimit ?? null,
      customPortfolioLimit: meData?.custom_portfolio_limit ?? data?.user?.custom_portfolio_limit ?? existing?.customPortfolioLimit ?? null,
      customSeats: meData?.custom_seats ?? data?.user?.custom_seats ?? existing?.customSeats ?? null,
      customStorageGb: meData?.custom_storage_gb ?? data?.user?.custom_storage_gb ?? existing?.customStorageGb ?? null,
      slaLevel: meData?.sla_level ?? data?.user?.sla_level ?? existing?.slaLevel ?? null,
      contractEndDate: meData?.contract_end_date ?? data?.user?.contract_end_date ?? existing?.contractEndDate ?? null,
      cancellationEligibility: meData?.cancellationEligibility ?? data?.cancellationEligibility ?? null,
      termsAcceptedAt: meData?.terms_accepted_at ?? data?.user?.terms_accepted_at ?? existing?.termsAcceptedAt ?? null,
      ageConfirmed18Plus: Boolean(meData?.age_confirmed_18_plus ?? data?.user?.age_confirmed_18_plus),
      birthYear:
        meData && 'birthYear' in meData
          ? typeof meData.birthYear === 'number'
            ? Number(meData.birthYear)
            : null
          : typeof data?.user?.birthYear === 'number'
          ? Number(data.user.birthYear)
          : null,
      ageConfirmedAt:
        meData && 'ageConfirmedAt' in meData
          ? meData.ageConfirmedAt || null
          : data?.user?.ageConfirmedAt ?? null,
      underageBlocked: Boolean(meData?.underage_blocked ?? data?.user?.underage_blocked),
      marketingUnsubscribed: Boolean(meData?.marketing_unsubscribed ?? data?.user?.marketing_unsubscribed ?? existing?.marketingUnsubscribed),
      expiryEmailSent: false,
    };

    if (Array.isArray(meData?.analyses_history)) {
      setAnalysesHistory(meData.analyses_history);
    }
    if (meData?.expired_from_plan !== undefined) {
      setExpiredFromPlan(meData.expired_from_plan || null);
    }
    saveUser(updatedUser);
    setUser(updatedUser);
    setServerSynced(true);
    return { updatedUser, planDisplay, analysesLeftVal, verifiedPlan };
  };

  const runAutoVerifyCheckout = async (overrideOrderId?: string) => {
    setVerifyState('verifying');
    setVerifyError(null);
    setVerifyUnpaid(false);

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlOrderId = cleanPlaceholderOrderId(
        urlParams.get('transaction_id') ||
          urlParams.get('_ptxn') ||
          urlParams.get('order_id') ||
          urlParams.get('order')
      );
      setCheckoutUrlOrderId(urlOrderId || null);

      // 1. Get login_email from /api/app?action=me
      let loginEmail = '';
      try {
        const meRes = await fetch(`/api/app?action=me&t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (meRes.ok) {
          const meJson = await meRes.json().catch(() => null);
          if (meJson?.email) {
            loginEmail = String(meJson.email).trim().toLowerCase();
          }
        }
      } catch {}

      const sessionUser = getSessionUser();
      if (!loginEmail) {
        loginEmail = String(user?.email || sessionUser?.email || '').trim().toLowerCase();
      }

      if (!loginEmail) {
        setVerifyState('error');
        setVerifyError('Please sign in first to activate your terminal.');
        return;
      }

      const targetOrderId =
        overrideOrderId && overrideOrderId !== 'LAST'
          ? cleanPlaceholderOrderId(overrideOrderId)
          : urlOrderId;

      // 2. Verify checkout with /api/app?action=verify-payment when txn ID present, or checkPaymentStatus via DB
      let verifyRes: Response = await fetch(
        targetOrderId
          ? '/api/app?action=verify-payment'
          : `/api/app?action=checkPaymentStatus&t=${Date.now()}`,
        targetOrderId
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                transaction_id: targetOrderId,
              }),
            }
          : {
              method: 'GET',
              credentials: 'include',
              cache: 'no-store',
            }
      );

      let rawText = await verifyRes.text().catch(() => '');
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }

      // If webhook hasn't finished writing yet, poll briefly (up to 5x every 2s) so entitlements activate immediately without re-login
      if (!targetOrderId && (!verifyRes.ok || !data?.verified)) {
        for (let attempt = 0; attempt < 5; attempt++) {
          await new Promise((r) => setTimeout(r, 2000));
          const pollRes = await fetch(`/api/app?action=checkPaymentStatus&t=${Date.now()}`, {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
          });
          const pollRaw = await pollRes.text().catch(() => '');
          let pollJson: any = null;
          try {
            pollJson = pollRaw ? JSON.parse(pollRaw) : null;
          } catch {
            pollJson = null;
          }
          if (pollRes.ok && pollJson?.success && pollJson?.verified) {
            verifyRes = pollRes;
            rawText = pollRaw;
            data = pollJson;
            break;
          }
        }
      }

      if (verifyRes.ok && data?.success && (targetOrderId || data?.verified)) {
        let meData: any = null;
        try {
          const meRes = await fetch(`/api/app?action=me&t=${Date.now()}`, {
            credentials: 'include',
            cache: 'no-store',
          });
          if (meRes.ok) {
            meData = await meRes.json().catch(() => null);
          }
        } catch {}

        const isCreditPackCheckout = data?.purchase_type === 'credit_pack';
        const { planDisplay, analysesLeftVal, verifiedPlan, updatedUser } = applyVerifiedUserPayload(
          data,
          meData,
          loginEmail
        );
        const summaryLabel = isCreditPackCheckout
          ? String(data?.pack?.label || '+25 AI Credits')
          : planDisplay;
        setVerifyingPlanName(summaryLabel);
        setVerifiedSummary({
          plan: summaryLabel,
          analysesLeft: analysesLeftVal,
          purchaseType: isCreditPackCheckout ? 'credit_pack' : 'plan',
          creditsBalance: updatedUser.creditsBalance ?? updatedUser.extraCredits ?? 0,
        });
        setVerifyState('activated');

        import('canvas-confetti')
          .then((mod) =>
            mod.default({
              particleCount: 160,
              spread: 85,
              origin: { y: 0.6 },
              colors: ['#D4AF37', '#F3E5AB', '#8B5CF6', '#06B6D4'],
            })
          )
          .catch(() => {});

        const isYearlyUnlock =
          String(data?.period || data?.user?.billing_period || '').toLowerCase() === 'yearly';
        const unlockDaysLabel = isYearlyUnlock ? '360-day' : '30-day';
        const unlockBanner = isCreditPackCheckout
          ? data?.message ||
            `Added ${summaryLabel} — Credits Balance: ${updatedUser.creditsBalance ?? 0} (Never expires)`
          : data?.switched && data?.message
          ? String(data.message)
          : data?.message
          ? String(data.message)
          : verifiedPlan === 'pro' && !isYearlyUnlock
          ? 'One-time 30-day PRO access activated! PRO plan is now active.'
          : `One-time ${unlockDaysLabel} ${planDisplay} access activated! One-time payment, no renewal.`;
        const unlockToast = isCreditPackCheckout
          ? `${summaryLabel} added to your balance!`
          : data?.switched && data?.message
          ? String(data.message)
          : verifiedPlan === 'pro' && !isYearlyUnlock
          ? 'One-time 30-day PRO access activated!'
          : `Welcome to DARZONIQ ${planDisplay} - Unlocked for ${isYearlyUnlock ? 360 : 30} Days!`;
        try {
          sessionStorage.setItem('aqari_unlock_msg', unlockBanner);
          sessionStorage.setItem('aqari_unlock_toast', unlockToast);
        } catch {}

        setTimeout(() => {
          setUnlockSuccessMsg(unlockBanner);
          showTempToast(unlockToast, 5000);
          window.history.replaceState({}, document.title, '/app');
          setRoute('terminal');
          window.scrollTo(0, 0);
        }, 850);
        return;
      }

      const realError = rawText.includes('FUNCTION_INVOCATION_FAILED')
        ? `Server function failed to start. Check Vercel > Logs > FUNCTION_INVOCATION_FAILED for first Error line.\n\n${rawText.trim().slice(0, 350)}`
        : data?.error ||
          data?.message ||
          (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 350) : '') ||
          `Unable to verify payment (status ${verifyRes.status})`;
      const isUnpaid = Boolean(
        data?.unpaid ||
          /draft|unpaid|not completed|not paid|لم يكتمل/i.test(String(realError))
      );
      setVerifyUnpaid(isUnpaid);
      setVerifyState('error');
      setVerifyError(isUnpaid ? 'لم يكتمل الدفع بعد' : realError);
    } catch (err: any) {
      setVerifyUnpaid(false);
      setVerifyState('error');
      setVerifyError(err?.message || 'Unable to verify payment with server.');
    }
  };

  // Verify post-checkout success & Google OAuth redirect tokens on mount
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);

    if (urlParams.get('checkout') === 'cancelled') {
      setRoute('pricing');
      window.history.replaceState({}, document.title, '/pricing');
      showTempToast('Checkout cancelled — no charge was made.', 4000);
    }

    if (urlParams.get('success') === 'true' || urlParams.get('checkout') === 'success') {
      setRoute('checkout-verifying');
      runAutoVerifyCheckout();
    }

    const emailLoginToken = urlParams.get('email_login_token');
    if (emailLoginToken) {
      void (async () => {
        try {
          const cleanUrl = window.location.pathname || '/';
          window.history.replaceState({}, document.title, cleanUrl);
          const res = await fetch('/api/app?action=verify-email-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ token: emailLoginToken }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.user?.email) {
            showTempToast(data?.error || 'Email sign-in link invalid or expired.', 5000);
            return;
          }
          const { user: authedUser } = loginOrCreateUser(
            data.user.email,
            'email',
            data.user.name || data.user.email.split('@')[0],
            '',
            undefined
          );
          await handleSignIn(authedUser, {
            serverVerifiedSession: true,
            sessionPayload: data,
          });
        } catch {
          showTempToast('Unable to verify email sign-in link.', 5000);
        }
      })();
    }

    // Check if returning from Google OAuth redirect
    const rawHash = window.location.hash.replace(/^#\/?/, '');
    const hashParams = new URLSearchParams(rawHash.includes('=') ? rawHash : '');
    const accessToken = hashParams.get('access_token') || urlParams.get('access_token');
    const idToken = hashParams.get('id_token') || urlParams.get('id_token');
    const oauthCredential = urlParams.get('credential') || hashParams.get('credential');

    const handleVerifyRedirectToken = async () => {
      try {
        let verified: { googleId: string; email: string; name: string; avatar: string; picture?: string } | null = null;
        if (accessToken) {
          verified = await verifyGoogleAccessToken(accessToken);
        } else if (idToken) {
          verified = await verifyGoogleIdToken(idToken);
        } else if (oauthCredential) {
          verified = await verifyGoogleIdToken(oauthCredential);
        }

        if (verified && verified.email) {
          const { user: authedUser } = loginOrCreateUser(
            verified.email,
            'google',
            verified.name,
            verified.picture || verified.avatar,
            verified.googleId
          );
          await handleSignIn(authedUser, {
            accessToken: accessToken || undefined,
            idToken: idToken || oauthCredential || undefined,
          });
          window.history.replaceState({}, document.title, '/app');
        }
      } catch (err) {
        console.warn('Google OAuth verification failed on redirect:', err);
      }
    };

    if (accessToken || idToken || oauthCredential) {
      handleVerifyRedirectToken();
    }

    getPaddleEnvironment();
    if (getPaddleClientToken()) {
      void getPaddleClient().catch((err) => {
        console.warn('[Paddle] Startup init warning:', err);
      });
    } else {
      console.warn('Missing VITE_PADDLE_CLIENT_TOKEN');
    }

    const handlePaddleVerified = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.verifyData) return;
      const { verifyData, meData, message } = detail;
      const fallbackEmail = String(verifyData?.login_email || user?.email || '').trim().toLowerCase();
      applyVerifiedUserPayload(verifyData, meData, fallbackEmail);
      const successMsg = message || 'Subscription activated! PRO plan is now active.';
      setUnlockSuccessMsg(successMsg);
      showTempToast(successMsg, 6000);
      setIsLimitOpen(false);
      setIsRenewalOpen(false);
      import('canvas-confetti')
        .then((mod) =>
          mod.default({
            particleCount: 160,
            spread: 85,
            origin: { y: 0.6 },
            colors: ['#D4AF37', '#F3E5AB', '#8B5CF6', '#06B6D4'],
          })
        )
        .catch(() => {});
    };

    const handleUserUpdatedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail || typeof detail !== 'object') return;
      setUser((prev) => {
        if (!prev) return prev;
        const nextLeft =
          typeof detail.analyses_left === 'number'
            ? detail.analyses_left
            : prev.analysesLeft;
        const nextExtra =
          typeof detail.credits_balance === 'number'
            ? detail.credits_balance
            : typeof detail.extra_credits === 'number'
            ? detail.extra_credits
            : prev.creditsBalance ?? prev.extraCredits;
        const nextTotal =
          typeof detail.analyses_total === 'number'
            ? detail.analyses_total
            : prev.analysesTotal;
        const nextPlanLeft =
          typeof detail.plan_analyses_left === 'number'
            ? detail.plan_analyses_left
            : prev.planAnalysesLeft;
        const unlocked = typeof nextLeft === 'number' && nextLeft > 0;
        const nextUser: User = {
          ...prev,
          analysesLeft: nextLeft,
          freeAnalyses: nextLeft,
          freeAnalysesLeft: nextLeft,
          analysesTotal: nextTotal,
          planAnalysesLeft: nextPlanLeft,
          extraCredits: nextExtra,
          creditsBalance: nextExtra,
          packageExpired:
            typeof detail.package_expired === 'boolean' ? detail.package_expired : prev.packageExpired,
          creditsOnlyMode:
            typeof detail.credits_only_mode === 'boolean'
              ? detail.credits_only_mode
              : Boolean((typeof detail.package_expired === 'boolean' ? detail.package_expired : prev.packageExpired) && (nextExtra ?? 0) > 0),
          branding: detail.branding !== undefined ? detail.branding : prev.branding,
          status: unlocked ? (detail.package_expired ? 'expired' : 'active') : prev.status,
          locked: unlocked ? false : prev.locked,
          lockReason: unlocked ? null : prev.lockReason,
          lockError: unlocked ? null : prev.lockError,
        };
        saveUser(nextUser);
        return nextUser;
      });
      if (detail.message) {
        showTempToast(String(detail.message), 5000);
      }
      if (typeof detail.analyses_left === 'number' && detail.analyses_left > 0) {
        setIsLimitOpen(false);
        setIsRenewalOpen(false);
      }
      setSyncTrigger((c) => c + 1);
    };

    window.addEventListener('aqari:paddle-verified', handlePaddleVerified);
    window.addEventListener('aqari:user-updated', handleUserUpdatedEvent);
    return () => {
      window.removeEventListener('aqari:paddle-verified', handlePaddleVerified);
      window.removeEventListener('aqari:user-updated', handleUserUpdatedEvent);
    };
  }, []);

  const handleSaveUser = (updatedUser: User | null) => {
    if (updatedUser) {
      saveUser(updatedUser);
      setUser(updatedUser);
    } else {
      clearSession();
      setUser(null);
    }
  };

  // Sign In Action -> create or hydrate signed server session cookie
  const handleSignIn = async (
    newUser: User,
    authTokens?: {
      accessToken?: string;
      idToken?: string;
      serverVerifiedSession?: boolean;
      sessionPayload?: any;
    }
  ) => {
    setIsAuthOpen(false);
    setMeError(null);
    setServerSynced(false);

    if (!authTokens?.serverVerifiedSession && !authTokens?.idToken && !authTokens?.accessToken) {
      handleSaveUser(null);
      setMeError('Sign-in verification is required.');
      setServerSynced(true);
      return;
    }

    let resolvedUser: User | null = null;
    try {
      let data: any = authTokens?.serverVerifiedSession ? authTokens.sessionPayload : null;
      if (!data) {
        const res = await fetch('/api/app?action=session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            idToken: authTokens?.idToken,
            accessToken: authTokens?.accessToken,
          }),
        });
        if (!res.ok) {
          const errPayload = await res.json().catch(() => null);
          handleSaveUser(null);
          setMeError(errPayload?.error || 'Authentication failed. Please sign in again.');
          setServerSynced(true);
          return;
        }
        data = await res.json();
      }
      if (data?.user) {
          const serverPlan = normalizePlanKey(data.planKey || data.user.plan);
          const serverCfg = PLANS[serverPlan];
          const serverTotal = Number(
            data.analyses_total ?? data.user.analyses_total ?? serverCfg.analysesLimit
          );
          const serverUsed = Number(data.analyses_used ?? data.user.analyses_used ?? 0);
          const serverLeft = Number(
            data.analyses_left ??
              data.user.analyses_left ??
              Math.max(0, serverTotal - serverUsed)
          );
          const serverMaxSaved =
            typeof data.maxSaved === 'number'
              ? data.maxSaved
              : typeof data.user.max_saved === 'number'
              ? data.user.max_saved
              : typeof data.user.maxSaved === 'number'
              ? data.user.maxSaved
              : serverCfg.savedLimit;
          const serverSaved = Array.isArray(data.saved_analyses)
            ? data.saved_analyses
            : Array.isArray(data.user.saved_analyses)
            ? data.user.saved_analyses
            : [];
          const serverLocked = Boolean(data.locked || data.status === 'expired' || data.status === 'exhausted' || data.license?.isExpired);
          const serverStatus = String(data.status || (serverLocked ? (data.license?.isExpired ? 'expired' : 'exhausted') : 'active'));
          const serverLockReason = data.lockReason ?? data.reason ?? null;
          const serverLockError = data.lockError ?? data.error ?? null;
          const syncedUser: User = {
            ...newUser,
            plan: serverPlan,
            planName: data.plan_name || data.license?.displayName || serverCfg.displayName,
            planPrice: serverPlan === 'free' ? 0 : serverCfg.priceUSD,
            period: data.period ?? data.billing_period ?? data.user?.billing_period ?? null,
            daysTotal: Number(
              data.days_total ??
                ((data.period ?? data.billing_period ?? data.user?.billing_period) === 'yearly' ? 360 : 30)
            ),
            features: Array.isArray(data.features) ? data.features : serverCfg.features,
            maxSaved: serverMaxSaved,
            savedCount:
              typeof data.saved_count === 'number'
                ? data.saved_count
                : typeof data.user.saved_count === 'number'
                ? data.user.saved_count
                : serverSaved.length,
            savedAnalyses: serverSaved,
            customCities: Array.isArray(data.custom_cities)
              ? data.custom_cities
              : Array.isArray(data.user.custom_cities)
              ? data.user.custom_cities
              : [],
            apiKey: data.api_key ?? data.user?.api_key ?? null,
            apiKeyLast4: data.api_key_last4 ?? data.user?.api_key_last4 ?? null,
            subscriptionPlan: serverPlan,
            subscriptionStatus: serverStatus === 'expired' || serverStatus === 'exhausted' ? 'expired' : serverPlan === 'free' ? 'free' : 'active',
            subscriptionStartAt: data.license_start ?? data.user.license_start ?? undefined,
            subscriptionEndsAt: data.license_end ?? data.user.license_end ?? null,
            subscriptionExpiry: data.license_end ?? data.user.license_end ?? null,
            analysesUsed: serverUsed,
            analysesTotal: serverTotal,
            successfulAnalyses: Number(data.successful_analyses ?? data.user.successful_analyses ?? 0),
            freeAnalyses: serverLeft,
            freeAnalysesLeft: serverLeft,
            analysesLeft: serverLeft,
            planAnalysesLeft: typeof data.plan_analyses_left === 'number' ? data.plan_analyses_left : undefined,
            extraCredits: Number(data.extra_credits ?? data.user?.extra_credits ?? 0),
            creditsBalance: Number(data.credits_balance ?? data.extra_credits ?? data.user?.extra_credits ?? 0),
            packageExpired: Boolean(data.package_expired || serverStatus === 'expired'),
            creditsOnlyMode: Boolean(data.credits_only_mode),
            day29Reminder: Boolean(data.day29Reminder),
            expiryBanner: data.expiryBanner ?? null,
            expiryDateFormatted: data.expiryDateFormatted ?? null,
            imagePdfUsed: Number(data.image_pdf_used ?? data.user?.image_pdf_used ?? 0),
            imagePdfLimit: Number(data.image_pdf_limit ?? serverCfg.imagePdfLimit),
            aiListingsUsed: Number(data.ai_listings_used ?? data.user?.ai_listings_used ?? 0),
            aiListingLimit: Number(data.ai_listing_limit ?? serverCfg.aiListingLimit),
            pdfsUsed: Number(data.pdfs_used ?? data.user?.pdfs_used ?? 0),
            investmentPdfLimit: Number(data.investment_pdf_limit ?? serverCfg.investmentPdfLimit),
            portfolioAssetsLimit: Number(data.portfolio_assets_limit ?? serverCfg.portfolioAssetsLimit),
            compareLimit: Number(data.compare_limit ?? serverCfg.compareLimit),
            teamUsersLimit: Number(data.team_users_limit ?? serverCfg.teamUsersLimit),
            apiDailyLimit: Number(data.api_daily_limit ?? serverCfg.apiDailyLimit),
            apiCallsToday: Number(data.api_calls_today ?? 0),
            branding: data.branding ?? data.user?.branding ?? null,
            lockedLaunchPrice: data.user.locked_launch_price ?? null,
            hasReportedIssue: Boolean(data.user.has_reported_issue),
            issueReportedAt: data.user.issue_reported_at ?? null,
            issueResolvedAt: data.user.issue_resolved_at ?? null,
            issueDescription: data.user.issue_description ?? '',
            issueStatus: data.user.issue_status ?? 'none',
            cancelStatus: data.user.cancel_status ?? 'none',
            lastOrderId: data.user.last_order_id ?? null,
            cancellationEligibility: data.cancellationEligibility ?? null,
            status: serverStatus,
            locked: serverLocked,
            lockReason: serverLockReason,
            lockError: serverLockError,
            paymentProvider: data.payment_provider ?? data.user?.payment_provider ?? 'paddle',
            paymentIntentId: data.payment_intent_id ?? data.user?.payment_intent_id ?? null,
            lastResults: data.last_results ?? data.user?.last_results ?? null,
            portfolioAssets: Array.isArray(data.portfolio_assets)
              ? data.portfolio_assets
              : Array.isArray(data.user?.portfolio_assets)
              ? data.user.portfolio_assets
              : [],
            whiteLabelEnabled:
              typeof data.white_label_enabled === 'boolean'
                ? data.white_label_enabled
                : data.user?.white_label_enabled,
            customApiEnabled:
              typeof data.custom_api_enabled === 'boolean'
                ? data.custom_api_enabled
                : data.user?.custom_api_enabled,
            customAnalysesLimit: data.custom_analyses_limit ?? data.user?.custom_analyses_limit ?? null,
            customImagePdfLimit: data.custom_image_pdf_limit ?? data.user?.custom_image_pdf_limit ?? null,
            customListingsLimit: data.custom_listings_limit ?? data.user?.custom_listings_limit ?? null,
            customPortfolioLimit: data.custom_portfolio_limit ?? data.user?.custom_portfolio_limit ?? null,
            customSeats: data.custom_seats ?? data.user?.custom_seats ?? null,
            customStorageGb: data.custom_storage_gb ?? data.user?.custom_storage_gb ?? null,
            slaLevel: data.sla_level ?? data.user?.sla_level ?? null,
            contractEndDate: data.contract_end_date ?? data.user?.contract_end_date ?? null,
            termsAcceptedAt: data.terms_accepted_at ?? data.user?.terms_accepted_at ?? null,
            ageConfirmed18Plus: Boolean(data.age_confirmed_18_plus ?? data.user?.age_confirmed_18_plus),
            birthYear:
              typeof data.birthYear === 'number'
                ? data.birthYear
                : typeof data.user?.birthYear === 'number'
                ? data.user.birthYear
                : null,
            ageConfirmedAt: data.ageConfirmedAt ?? data.user?.ageConfirmedAt ?? null,
            underageBlocked: Boolean(data.underage_blocked ?? data.user?.underage_blocked),
            marketingUnsubscribed: Boolean(data.marketing_unsubscribed ?? data.user?.marketing_unsubscribed),
          };
          handleSaveUser(syncedUser);
          resolvedUser = syncedUser;
          setServerSynced(true);
        }
    } catch {
      handleSaveUser(null);
      setMeError('Unable to synchronize credits from server. Please retry.');
    } finally {
      setServerSynced(true);
    }

    if (!resolvedUser) {
      setAgeGateStatus('unconfirmed');
      return;
    }

    const serverAgeStatus = resolveServerAgeGateStatus({
      birthYear: resolvedUser.birthYear,
      ageConfirmedAt: resolvedUser.ageConfirmedAt,
      underageBlocked: resolvedUser.underageBlocked,
      ageRequired: (authTokens?.sessionPayload as any)?.ageRequired,
    });

    if (serverAgeStatus === 'confirmed') {
      clearPendingGuestAge();
      guestPendingDobRef.current = null;
      setAgeGateUnderageBlocked(false);
      setAgeGateSessionError(null);
      setAgeGateStatus('confirmed');
    } else if (resolvedUser.underageBlocked) {
      clearPendingGuestAge();
      guestPendingDobRef.current = null;
      setAgeGateUnderageBlocked(true);
      setAgeGateSessionError(null);
      setAgeGateStatus('unconfirmed');
      window.scrollTo(0, 0);
      return;
    } else {
      const pendingGuest = guestPendingDobRef.current || loadPendingGuestAge();
      if (pendingGuest && !pendingGuest.isUnder18) {
        ageSaveInFlightRef.current = true;
        setAgeGateStatus('unknown');
        setAgeGateSessionError(null);
        try {
          const saveRes = await fetch('/api/app?action=acceptTerms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            cache: 'no-store',
            body: JSON.stringify({
              email: resolvedUser.email,
              dob: pendingGuest.dob,
              ageConfirmed18Plus: true,
              termsAccepted: true,
            }),
          });
          const saveData = await saveRes.json().catch(() => ({}));
          if (saveRes.status === 403 && (saveData?.code === 'UNDER_18_BLOCKED' || saveData?.underage_blocked)) {
            clearPendingGuestAge();
            guestPendingDobRef.current = null;
            setAgeGateUnderageBlocked(true);
            setAgeGateSessionError(
              saveData?.error ||
                'DARZONIQ AI is strictly for users 18 years or older. Your account has been closed.'
            );
            setAgeGateStatus('unconfirmed');
            window.scrollTo(0, 0);
            return;
          }
          if (
            saveRes.ok &&
            saveData?.ok !== false &&
            typeof saveData?.birthYear === 'number' &&
            saveData.birthYear >= 1900 &&
            saveData?.ageConfirmedAt
          ) {
            const persistedUser: User = {
              ...resolvedUser,
              birthYear: Math.floor(saveData.birthYear),
              ageConfirmedAt: String(saveData.ageConfirmedAt),
              termsAcceptedAt: String(saveData.terms_accepted_at || saveData.ageConfirmedAt),
              ageConfirmed18Plus: true,
              underageBlocked: false,
            };
            handleSaveUser(persistedUser);
            resolvedUser = persistedUser;
            clearPendingGuestAge();
            guestPendingDobRef.current = null;
            setAgeGateUnderageBlocked(false);
            setAgeGateSessionError(null);
            setAgeGateStatus('confirmed');
          } else {
            setAgeGateSessionError(
              saveData?.error ||
                'Could not save your pending date of birth to your account. Please confirm again.'
            );
            setAgeGateStatus('unconfirmed');
            window.scrollTo(0, 0);
            return;
          }
        } catch {
          setAgeGateSessionError(
            'Network error saving your date of birth to your account. Please confirm again.'
          );
          setAgeGateStatus('unconfirmed');
          window.scrollTo(0, 0);
          return;
        } finally {
          ageSaveInFlightRef.current = false;
        }
      } else {
        setAgeGateUnderageBlocked(false);
        setAgeGateSessionError(null);
        setAgeGateStatus('unconfirmed');
        window.scrollTo(0, 0);
        return;
      }
    }

    window.history.pushState({}, '', '/app');
    setRoute('terminal');
    window.scrollTo(0, 0);

    const welcomeQuota =
      typeof resolvedUser.analysesLeft === 'number'
        ? `${resolvedUser.analysesLeft} analyses left`
        : 'Syncing credits...';
    showTempToast(`Welcome back, ${resolvedUser.name || resolvedUser.email.split('@')[0]} - ${welcomeQuota}`, 3000);
  };

  // Sign Out (clears session cookie & localStorage session, stays cleanly on '/')
  const handleSignOut = async (forgetDevice = false) => {
    if (user && forgetDevice) {
      removeRememberedAccount(user.email);
    }
    clearSession();
    clearPendingGuestAge();
    guestPendingDobRef.current = null;
    setUser(null);
    setAgeGateUnderageBlocked(false);
    setAgeGateSessionError(null);
    setLegalOverlaySlug(null);
    setAgeGateStatus('unconfirmed');
    setAnalysesHistory([]);
    setExpiredFromPlan(null);
    setTerminalToast(null);
    try {
      await fetch('/api/app?action=session', { method: 'DELETE', credentials: 'include' });
    } catch {}
    window.history.pushState({}, '', '/');
    setRoute('landing');
    window.scrollTo(0, 0);
  };

  // Server-authoritative /api/app?action=me Sync: ALWAYS use verified HttpOnly session cookie
  useEffect(() => {
    const syncMeFromServer = async () => {
      if (ageSaveInFlightRef.current) return;
      try {
        const res = await fetch(`/api/app?action=me&t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.status === 401) {
          if (ageSaveInFlightRef.current) return;
          if (user?.email) {
            if (ageGateStatusRef.current !== 'confirmed') {
              // Do NOT auto-dismiss the age gate on transient 401 — keep blocking and ask to sign out/retry.
              setAgeGateSessionError('Session could not be verified. Please sign out and sign in again to complete age confirmation.');
              setAgeGateStatus('unconfirmed');
            } else {
              clearSession();
              setUser(null);
              const pending = guestPendingDobRef.current || loadPendingGuestAge();
              if (pending?.isUnder18) {
                setAgeGateUnderageBlocked(true);
                setAgeGateStatus('unconfirmed');
              } else if (pending && !pending.isUnder18) {
                setAgeGateStatus('confirmed');
              } else {
                setAgeGateStatus('unconfirmed');
              }
            }
          } else {
            const pending = guestPendingDobRef.current || loadPendingGuestAge();
            guestPendingDobRef.current = pending;
            if (pending?.isUnder18) {
              setAgeGateUnderageBlocked(true);
              setAgeGateStatus('unconfirmed');
            } else if (pending && !pending.isUnder18) {
              setAgeGateStatus('confirmed');
            } else {
              setAgeGateStatus('unconfirmed');
            }
          }
          setServerSynced(true);
          return;
        }

        if (res.status === 403) {
          const data403 = await res.json().catch(() => ({}));
          if (data403?.code === 'UNDER_18_BLOCKED' || data403?.underage_blocked) {
            clearPendingGuestAge();
            guestPendingDobRef.current = null;
            setAgeGateUnderageBlocked(true);
            setAgeGateSessionError(data403?.error || 'DARZONIQ AI is strictly for users 18 years or older.');
            setAgeGateStatus('unconfirmed');
            setServerSynced(true);
            return;
          }
        }

        if (!res.ok) {
          if (user?.email && typeof user.analysesLeft !== 'number') {
            setMeError(`Unable to load credits from server (HTTP ${res.status}).`);
          }
          // Fail-closed: never auto-confirm on error
          setAgeGateStatus((prev) => (prev === 'confirmed' ? prev : 'unconfirmed'));
          setServerSynced(true);
          return;
        }
        const data = await res.json();
        if (!data?.authenticated || !data?.email) {
          if (ageSaveInFlightRef.current) return;
          if (user?.email) {
            if (ageGateStatusRef.current !== 'confirmed') {
              setAgeGateSessionError('Session expired. Please sign out and sign in again.');
              setAgeGateStatus('unconfirmed');
            } else {
              clearSession();
              setUser(null);
              const pending = guestPendingDobRef.current || loadPendingGuestAge();
              setAgeGateStatus(pending && !pending.isUnder18 ? 'confirmed' : 'unconfirmed');
            }
          } else {
            const pending = guestPendingDobRef.current || loadPendingGuestAge();
            if (pending?.isUnder18) {
              setAgeGateUnderageBlocked(true);
              setAgeGateStatus('unconfirmed');
            } else {
              setAgeGateStatus(pending && !pending.isUnder18 ? 'confirmed' : 'unconfirmed');
            }
          }
          setServerSynced(true);
          return;
        }

        setMeError(null);
        setAgeGateSessionError(null);
        if (Array.isArray(data.analyses_history)) {
          setAnalysesHistory(data.analyses_history);
        }
        setExpiredFromPlan(data.expired_from_plan ? String(data.expired_from_plan) : null);
        const serverPlan = normalizePlanKey(data.planKey || data.user?.plan);
        const serverPlanName = data.plan_name || data.plan || PLANS[serverPlan].displayName;
        const serverPlanPrice =
          typeof data.price === 'number'
            ? data.price
            : serverPlan === 'free'
            ? 0
            : PLANS[serverPlan].priceUSD;
        const serverFeatures: string[] = Array.isArray(data.features)
          ? data.features
          : PLANS[serverPlan].features;
        const serverTotal = Number(
          data.analyses_total ?? data.license?.analysesLimit ?? PLANS[serverPlan].analysesLimit
        );
        const serverUsed = Number(data.analyses_used ?? 0);
        const serverEnd = data.license_end ?? null;
        const serverLeft = Number(
          data.analyses_left ?? Math.max(0, serverTotal - serverUsed)
        );
        const serverLockedLaunch = data.locked_launch_price ?? null;
        const serverCustomCities = Array.isArray(data.custom_cities)
          ? data.custom_cities
          : Array.isArray(data.user?.custom_cities)
          ? data.user.custom_cities
          : [];

        const serverMaxSaved =
          typeof data.maxSaved === 'number'
            ? data.maxSaved
            : PLANS[serverPlan].savedLimit;
        const serverSavedList = Array.isArray(data.saved_analyses)
          ? data.saved_analyses
          : [];
        const serverApiKey = typeof data.api_key === 'string' ? data.api_key : null;

        const baseUser: User = user || {
          id: 'user_' + data.email,
          email: data.email,
          name: data.name || data.email.split('@')[0],
          avatar: data.email.charAt(0).toUpperCase(),
          provider: 'google',
          createdAt: Date.now(),
          savedAnalyses: [],
          plan: serverPlan,
          planName: serverPlanName,
          planPrice: serverPlanPrice,
          features: serverFeatures,
          maxSaved: serverMaxSaved,
          savedCount: serverSavedList.length,
          apiKey: serverApiKey,
          apiKeyLast4: typeof data.api_key_last4 === 'string' ? data.api_key_last4 : null,
          subscriptionExpiry: serverEnd,
          analysesUsed: serverUsed,
          analysesTotal: serverTotal,
          freeAnalyses: serverLeft,
          freeAnalysesLeft: serverLeft,
          analysesLeft: serverLeft,
          customCities: serverCustomCities,
        };

        const serverAnalystUnread = typeof data.analyst_unread === 'number' ? data.analyst_unread : 0;
        const serverWgReqs = Array.isArray(data.whiteglove_requests) ? data.whiteglove_requests : [];
        const serverWgDelivs = Array.isArray(data.whiteglove_deliverables) ? data.whiteglove_deliverables : [];

        const serverSuccessfulAnalyses = Number(data.successful_analyses ?? data.user?.successful_analyses ?? 0);
        const serverHasReportedIssue = Boolean(data.has_reported_issue ?? data.user?.has_reported_issue);
        const serverIssueStatus = String(data.issue_status ?? data.user?.issue_status ?? 'none');
        const serverIssueResolvedAt = data.issue_resolved_at ?? data.user?.issue_resolved_at ?? null;
        const serverCancelStatus = String(data.cancel_status ?? data.user?.cancel_status ?? 'none');
        const serverEligibility = data.cancellationEligibility ?? null;
        const serverLocked = Boolean(
          data.locked || data.status === 'expired' || data.status === 'exhausted' || data.license?.isExpired
        );
        const serverStatus = String(
          data.status || (serverLocked ? (data.license?.isExpired ? 'expired' : 'exhausted') : 'active')
        );
        const serverLockReason = data.lockReason ?? data.reason ?? null;
        const serverLockError = data.lockError ?? data.error ?? null;
        const serverPaymentProvider = String(data.payment_provider ?? data.user?.payment_provider ?? 'paddle');
        const serverPaymentIntentId = data.payment_intent_id ?? data.user?.payment_intent_id ?? null;
        const serverLastResults = data.last_results ?? data.user?.last_results ?? null;
        const serverCfg = PLANS[serverPlan];
        const serverExtraCredits = Number(data.extra_credits ?? data.user?.extra_credits ?? 0);
        const serverImagePdfUsed = Number(data.image_pdf_used ?? data.user?.image_pdf_used ?? 0);
        const serverImagePdfLimit = Number(data.image_pdf_limit ?? serverCfg.imagePdfLimit);
        const serverAiListingsUsed = Number(data.ai_listings_used ?? data.user?.ai_listings_used ?? 0);
        const serverAiListingLimit = Number(data.ai_listing_limit ?? serverCfg.aiListingLimit);
        const serverPdfsUsed = Number(data.pdfs_used ?? data.user?.pdfs_used ?? 0);
        const serverInvestmentPdfLimit = Number(data.investment_pdf_limit ?? serverCfg.investmentPdfLimit);
        const serverPortfolioAssetsLimit = Number(data.portfolio_assets_limit ?? serverCfg.portfolioAssetsLimit);
        const serverCompareLimit = Number(data.compare_limit ?? serverCfg.compareLimit);
        const serverTeamUsersLimit = Number(data.team_users_limit ?? serverCfg.teamUsersLimit);
        const serverApiDailyLimit = Number(data.api_daily_limit ?? serverCfg.apiDailyLimit);
        const serverApiCallsToday = Number(data.api_calls_today ?? 0);
        const serverBranding = data.branding ?? data.user?.branding ?? null;

        const serverWhiteLabelEnabled =
          typeof data.white_label_enabled === 'boolean'
            ? data.white_label_enabled
            : data.user?.white_label_enabled;
        const serverCustomApiEnabled =
          typeof data.custom_api_enabled === 'boolean'
            ? data.custom_api_enabled
            : data.user?.custom_api_enabled;
        const serverCustomAnalysesLimit = data.custom_analyses_limit ?? data.user?.custom_analyses_limit ?? null;
        const serverCustomImagePdfLimit = data.custom_image_pdf_limit ?? data.user?.custom_image_pdf_limit ?? null;
        const serverCustomListingsLimit = data.custom_listings_limit ?? data.user?.custom_listings_limit ?? null;
        const serverCustomPortfolioLimit = data.custom_portfolio_limit ?? data.user?.custom_portfolio_limit ?? null;
        const serverCustomSeats = data.custom_seats ?? data.user?.custom_seats ?? null;
        const serverCustomStorageGb = data.custom_storage_gb ?? data.user?.custom_storage_gb ?? null;
        const serverSlaLevel = data.sla_level ?? data.user?.sla_level ?? null;
        const serverContractEndDate = data.contract_end_date ?? data.user?.contract_end_date ?? null;
        const serverPlanAnalysesLeft =
          typeof data.plan_analyses_left === 'number' ? data.plan_analyses_left : undefined;
        const serverCreditsBalance = Number(data.credits_balance ?? serverExtraCredits);
        const serverPackageExpired = Boolean(data.package_expired || serverStatus === 'expired');
        const serverCreditsOnlyMode = Boolean(data.credits_only_mode);
        const serverDay29Reminder = Boolean(data.day29Reminder);
        const serverExpiryBanner = data.expiryBanner ?? null;
        const serverExpiryDateFormatted = data.expiryDateFormatted ?? null;
        const serverPeriod = data.period ?? data.billing_period ?? data.user?.billing_period ?? null;
        const serverDaysTotal = Number(
          data.days_total ?? (serverPeriod === 'yearly' ? 360 : 30)
        );
        const serverTermsAcceptedAt = data.terms_accepted_at ?? null;
        const serverAgeConfirmed18Plus = Boolean(data.age_confirmed_18_plus);
        const serverBirthYear =
          typeof data.birthYear === 'number' && Number.isFinite(data.birthYear)
            ? Math.floor(data.birthYear)
            : null;
        const serverAgeConfirmedAt = data.ageConfirmedAt || null;
        const serverUnderageBlocked = Boolean(data.underage_blocked);
        const serverMarketingUnsubscribed = Boolean(data.marketing_unsubscribed);
        const nextAgeStatus = resolveServerAgeGateStatus({
          birthYear: serverBirthYear,
          ageConfirmedAt: serverAgeConfirmedAt,
          underageBlocked: serverUnderageBlocked,
          ageRequired: data.ageRequired,
        });
        if (!ageSaveInFlightRef.current) {
          if (nextAgeStatus === 'confirmed') {
            clearPendingGuestAge();
            guestPendingDobRef.current = null;
            setAgeGateUnderageBlocked(false);
            setAgeGateSessionError(null);
            setAgeGateStatus('confirmed');
          } else {
            setAgeGateUnderageBlocked(serverUnderageBlocked);
            setAgeGateStatus('unconfirmed');
          }
        }

        const changed =
          !user ||
          typeof user.analysesLeft !== 'number' ||
          normalizePlanKey(user.plan) !== serverPlan ||
          (user.period ?? null) !== serverPeriod ||
          (user.daysTotal ?? 30) !== serverDaysTotal ||
          user.planName !== serverPlanName ||
          user.planPrice !== serverPlanPrice ||
          JSON.stringify(user.features || []) !== JSON.stringify(serverFeatures) ||
          (user.maxSaved ?? -1) !== serverMaxSaved ||
          (user.savedCount ?? -1) !== Number(data.saved_count ?? serverSavedList.length) ||
          (user.apiKey ?? null) !== serverApiKey ||
          (user.analysesUsed ?? -1) !== serverUsed ||
          (user.analysesTotal ?? -1) !== serverTotal ||
          (user.extraCredits ?? -1) !== serverExtraCredits ||
          (user.creditsBalance ?? -1) !== serverCreditsBalance ||
          user.planAnalysesLeft !== serverPlanAnalysesLeft ||
          Boolean(user.packageExpired) !== serverPackageExpired ||
          Boolean(user.creditsOnlyMode) !== serverCreditsOnlyMode ||
          Boolean(user.day29Reminder) !== serverDay29Reminder ||
          (user.expiryBanner ?? null) !== serverExpiryBanner ||
          (user.expiryDateFormatted ?? null) !== serverExpiryDateFormatted ||
          (user.imagePdfUsed ?? -1) !== serverImagePdfUsed ||
          (user.imagePdfLimit ?? -1) !== serverImagePdfLimit ||
          (user.aiListingsUsed ?? -1) !== serverAiListingsUsed ||
          (user.aiListingLimit ?? -1) !== serverAiListingLimit ||
          (user.pdfsUsed ?? -1) !== serverPdfsUsed ||
          (user.investmentPdfLimit ?? -1) !== serverInvestmentPdfLimit ||
          (user.portfolioAssetsLimit ?? -1) !== serverPortfolioAssetsLimit ||
          (user.compareLimit ?? -1) !== serverCompareLimit ||
          (user.teamUsersLimit ?? -1) !== serverTeamUsersLimit ||
          (user.apiDailyLimit ?? -1) !== serverApiDailyLimit ||
          (user.apiCallsToday ?? -1) !== serverApiCallsToday ||
          Boolean(user.whiteLabelEnabled) !== Boolean(serverWhiteLabelEnabled) ||
          Boolean(user.customApiEnabled) !== Boolean(serverCustomApiEnabled) ||
          (user.customAnalysesLimit ?? null) !== serverCustomAnalysesLimit ||
          (user.customImagePdfLimit ?? null) !== serverCustomImagePdfLimit ||
          (user.customListingsLimit ?? null) !== serverCustomListingsLimit ||
          (user.customPortfolioLimit ?? null) !== serverCustomPortfolioLimit ||
          (user.customSeats ?? null) !== serverCustomSeats ||
          (user.customStorageGb ?? null) !== serverCustomStorageGb ||
          (user.slaLevel ?? null) !== serverSlaLevel ||
          (user.contractEndDate ?? null) !== serverContractEndDate ||
          JSON.stringify(user.branding || null) !== JSON.stringify(serverBranding) ||
          (user.successfulAnalyses ?? -1) !== serverSuccessfulAnalyses ||
          Boolean(user.hasReportedIssue) !== serverHasReportedIssue ||
          (user.issueStatus ?? 'none') !== serverIssueStatus ||
          (user.issueResolvedAt ?? null) !== serverIssueResolvedAt ||
          (user.cancelStatus ?? 'none') !== serverCancelStatus ||
          JSON.stringify(user.cancellationEligibility || null) !== JSON.stringify(serverEligibility) ||
          (user.subscriptionEndsAt ?? null) !== serverEnd ||
          (user.lockedLaunchPrice ?? null) !== serverLockedLaunch ||
          (user.analystUnread ?? 0) !== serverAnalystUnread ||
          (serverWgReqs.length !== (user.whiteGloveRequests?.length ?? 0)) ||
          (serverWgDelivs.length !== (user.whiteGloveDeliverables?.length ?? 0)) ||
          (serverCustomCities.length !== (user.customCities?.length ?? 0)) ||
          (serverSavedList.length !== (user.savedAnalyses?.length ?? 0)) ||
          Boolean(user.locked) !== serverLocked ||
          (user.status ?? 'active') !== serverStatus ||
          (user.lockReason ?? null) !== serverLockReason ||
          (user.lockError ?? null) !== serverLockError ||
          (user.paymentProvider ?? 'paddle') !== serverPaymentProvider ||
          (user.paymentIntentId ?? null) !== serverPaymentIntentId ||
          (user.birthYear ?? null) !== serverBirthYear ||
          (user.ageConfirmedAt ?? null) !== serverAgeConfirmedAt ||
          (user.termsAcceptedAt ?? null) !== serverTermsAcceptedAt ||
          Boolean(user.ageConfirmed18Plus) !== serverAgeConfirmed18Plus ||
          Boolean(user.underageBlocked) !== serverUnderageBlocked ||
          Boolean(user.marketingUnsubscribed) !== serverMarketingUnsubscribed ||
          JSON.stringify(user.lastResults || null) !== JSON.stringify(serverLastResults) ||
          user.analysesLeft !== serverLeft;

        if (changed) {
          const syncedUser: User = {
            ...baseUser,
            email: data.email,
            name: baseUser.name || data.name || data.email.split('@')[0],
            plan: serverPlan,
            planName: serverPlanName,
            planPrice: serverPlanPrice,
            period: serverPeriod,
            daysTotal: serverDaysTotal,
            features: serverFeatures,
            maxSaved: serverMaxSaved,
            savedCount:
              typeof data.saved_count === 'number'
                ? data.saved_count
                : serverSavedList.length,
            savedAnalyses: serverSavedList,
            apiKey: serverApiKey,
            apiKeyLast4: typeof data.api_key_last4 === 'string' ? data.api_key_last4 : baseUser.apiKeyLast4 ?? null,
            subscriptionPlan: serverPlan,
            subscriptionStatus:
              serverPackageExpired || serverStatus === 'expired'
                ? 'expired'
                : serverPlan === 'free'
                ? 'free'
                : 'active',
            subscriptionStartAt: data.license_start ?? undefined,
            subscriptionEndsAt: serverEnd,
            subscriptionExpiry: serverEnd,
            analysesUsed: serverUsed,
            analysesTotal: serverTotal,
            successfulAnalyses: serverSuccessfulAnalyses,
            freeAnalyses: serverLeft,
            freeAnalysesLeft: serverLeft,
            analysesLeft: serverLeft,
            planAnalysesLeft: serverPlanAnalysesLeft,
            extraCredits: serverExtraCredits,
            creditsBalance: serverCreditsBalance,
            packageExpired: serverPackageExpired,
            creditsOnlyMode: serverCreditsOnlyMode,
            day29Reminder: serverDay29Reminder,
            expiryBanner: serverExpiryBanner,
            expiryDateFormatted: serverExpiryDateFormatted,
            imagePdfUsed: serverImagePdfUsed,
            imagePdfLimit: serverImagePdfLimit,
            aiListingsUsed: serverAiListingsUsed,
            aiListingLimit: serverAiListingLimit,
            pdfsUsed: serverPdfsUsed,
            investmentPdfLimit: serverInvestmentPdfLimit,
            portfolioAssetsLimit: serverPortfolioAssetsLimit,
            compareLimit: serverCompareLimit,
            teamUsersLimit: serverTeamUsersLimit,
            apiDailyLimit: serverApiDailyLimit,
            apiCallsToday: serverApiCallsToday,
            whiteLabelEnabled: serverWhiteLabelEnabled,
            customApiEnabled: serverCustomApiEnabled,
            customAnalysesLimit: serverCustomAnalysesLimit,
            customImagePdfLimit: serverCustomImagePdfLimit,
            customListingsLimit: serverCustomListingsLimit,
            customPortfolioLimit: serverCustomPortfolioLimit,
            customSeats: serverCustomSeats,
            customStorageGb: serverCustomStorageGb,
            slaLevel: serverSlaLevel,
            contractEndDate: serverContractEndDate,
            branding: serverBranding,
            lockedLaunchPrice: serverLockedLaunch,
            customCities: serverCustomCities,
            analystUnread: serverAnalystUnread,
            whiteGloveRequests: serverWgReqs,
            whiteGloveDeliverables: serverWgDelivs,
            hasReportedIssue: serverHasReportedIssue,
            issueReportedAt: data.issue_reported_at ?? data.user?.issue_reported_at ?? null,
            issueResolvedAt: serverIssueResolvedAt,
            issueDescription: data.issue_description ?? data.user?.issue_description ?? '',
            issueStatus: serverIssueStatus,
            cancelStatus: serverCancelStatus,
            lastOrderId: data.last_order_id ?? data.user?.last_order_id ?? null,
            cancellationEligibility: serverEligibility,
            status: serverStatus,
            locked: serverLocked,
            lockReason: serverLockReason,
            lockError: serverLockError,
            paymentProvider: serverPaymentProvider,
            paymentIntentId: serverPaymentIntentId,
            termsAcceptedAt: serverTermsAcceptedAt,
            ageConfirmed18Plus: serverAgeConfirmed18Plus,
            birthYear: serverBirthYear,
            ageConfirmedAt: serverAgeConfirmedAt,
            underageBlocked: serverUnderageBlocked,
            marketingUnsubscribed: serverMarketingUnsubscribed,
            lastResults: serverLastResults,
            portfolioAssets: Array.isArray(data.portfolio_assets)
              ? data.portfolio_assets
              : Array.isArray(data.user?.portfolio_assets)
              ? data.user.portfolio_assets
              : baseUser.portfolioAssets || [],
          };
          saveUser(syncedUser);
          setUser(syncedUser);
        }
      } catch {
        if (user?.email && typeof user.analysesLeft !== 'number') {
          setMeError('Network error loading account credits from server. Please retry.');
        }
        // Fail-closed: never auto-confirm on network failure
        if (!ageSaveInFlightRef.current) {
          setAgeGateStatus((prev) => (prev === 'confirmed' ? prev : 'unconfirmed'));
        }
      } finally {
        setServerSynced(true);
      }
    };

    syncMeFromServer();
    const onFocus = () => syncMeFromServer();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.email, route, pricingData?.updatedAt, syncTrigger]);

  // 24h expiry email check
  useEffect(() => {
    if (user && user.plan !== 'free') {
      const { user: updatedUser } = checkAndSendExpiryEmail(user);
      if (updatedUser.expiryEmailSent !== user.expiryEmailSent) {
        setUser(updatedUser);
      }
    }
  }, [user]);

  const handleAdminTestUnlock = (plan: 'starter' | 'pro' | 'enterprise') => {
    if (!user || !isOwnerAdminEmail(user.email)) {
      showTempToast('Admin sandbox unlock is restricted to owner email.', 4000);
      return;
    }
    const dynamicPlan = findPlanPricing(pricingData, plan);
    const planCfg = PLANS[plan];
    const limit = dynamicPlan ? (dynamicPlan.analysesLimit === null ? Infinity : dynamicPlan.analysesLimit) : planCfg.analysesLimit;
    const planQuota = Number.isFinite(limit) ? limit : 999999;
    const now = Date.now();
    const subscriptionDuration = 30 * 24 * 60 * 60 * 1000;
    const updated: User = {
      ...user,
      plan,
      subscriptionPlan: plan,
      subscriptionStatus: 'active',
      subscriptionStartAt: now,
      subscriptionEndsAt: now + subscriptionDuration,
      subscriptionExpiry: now + subscriptionDuration,
      expiryEmailSent: false,
      analysesUsed: 0,
      freeAnalyses: planQuota,
      freeAnalysesLeft: planQuota,
      analysesLeft: planQuota,
    };
    handleSaveUser(updated);
    showTempToast(`Admin Sandbox: ${planCfg.displayName} updated locally.`);
  };

  const handleAnalyzeProperty = (property: PropertyListing) => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
    fetch('/api/app?action=run-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: user.name,
        propertyTitle: property.title,
        city: property.city,
        priceUSD: property.basePriceUSD,
        rentUSD: property.baseRentMonthlyUSD,
        downPaymentPct: 30,
        interestRatePct: 5.5,
        operatingExpensePct: 15,
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.status === 429) {
          showTempToast(data?.error || 'Rate limit exceeded. Please wait.');
          return;
        }
        if (res.status === 403 || !res.ok || data?.success === false) {
          if (data?.locked) {
            handleSaveUser({
              ...user,
              status: data.status || data.reason || 'exhausted',
              locked: true,
              lockReason: data.reason || null,
              lockError: data.error || null,
              analysesLeft: typeof data.analyses_left === 'number' ? data.analyses_left : 0,
              freeAnalyses: typeof data.analyses_left === 'number' ? data.analyses_left : 0,
              freeAnalysesLeft: typeof data.analyses_left === 'number' ? data.analyses_left : 0,
              subscriptionStatus: 'expired',
            });
          }
          showTempToast(data?.error || 'No analyses left. Renew / Upgrade.');
          setIsRenewalOpen(true);
          return;
        }
        const nextLeft = Number(data?.analyses_left ?? data?.license?.analysesLeft ?? 0);
        const nextTotal = Number(data?.analyses_total ?? data?.license?.analysesLimit ?? user.analysesTotal ?? 0);
        const nextExtra = typeof data?.extra_credits === 'number' ? data.extra_credits : user.creditsBalance ?? user.extraCredits;
        const nextPlanLeft = typeof data?.plan_analyses_left === 'number' ? data.plan_analyses_left : user.planAnalysesLeft;
        handleSaveUser({
          ...user,
          plan: data?.license?.planKey || user.plan,
          analysesUsed: Number(data?.license?.analysesUsed ?? user.analysesUsed + 1),
          analysesTotal: nextTotal,
          successfulAnalyses: Number(data?.successful_analyses ?? (user.successfulAnalyses ?? 0) + 1),
          cancellationEligibility: data?.cancellationEligibility ?? user.cancellationEligibility,
          freeAnalyses: nextLeft,
          freeAnalysesLeft: nextLeft,
          analysesLeft: nextLeft,
          planAnalysesLeft: nextPlanLeft,
          extraCredits: nextExtra,
          creditsBalance: nextExtra,
          lastResults: data?.last_results ?? user.lastResults,
        });
        setActivePropertyAnalysis(property);
      })
      .catch(() => {
        showTempToast('Network error contacting underwriting server. Please retry.');
      });
  };

  const lastSyncDisplay = marketLive?.last_synced_display || 'Synced Daily';

  // Reusable Legal Footer across public views
  const renderLegalFooter = () => (
    <footer className="mt-20 border-t border-white/[0.08] bg-black/95 backdrop-blur-2xl py-10 px-4 lg:px-8 relative z-20 text-xs text-zinc-400 font-mono">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex justify-center">
          <PWAInstallButton variant="footer" />
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-center md:text-left">
            <div className="text-white font-bold tracking-tight">
              © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
            </div>
            <div className="text-[11px] text-zinc-500 mt-1">
              Bloomberg-style UI, not affiliated with Bloomberg L.P.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <button onClick={() => navigateLegal('terms')} className="hover:text-[#D4AF37] underline cursor-pointer">
              Terms
            </button>
            <span className="text-zinc-700">|</span>
            <button onClick={() => navigateLegal('privacy')} className="hover:text-[#D4AF37] underline cursor-pointer">
              Privacy
            </button>
            <span className="text-zinc-700">|</span>
            <button onClick={() => navigateLegal('refund')} className="hover:text-[#D4AF37] underline cursor-pointer">
              Refund Policy
            </button>
            <span className="text-zinc-700">|</span>
            <button onClick={() => navigateLegal('disclaimer')} className="hover:text-[#D4AF37] underline cursor-pointer">
              Disclaimer
            </button>
            <span className="text-zinc-700">|</span>
            <button onClick={() => openCookiePreferences()} className="hover:text-[#D4AF37] underline cursor-pointer">
              {lang === 'ar' ? 'إعدادات الكوكيز' : 'Cookie Preferences'}
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.06] text-[11px] text-zinc-500 text-center md:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            Based on verified benchmarks + your inputs. Full methodology in Terms. Data as of {lastSyncDisplay}.
          </span>
          <a href="mailto:loomorastudios@gmail.com" className="text-zinc-400 hover:text-[#D4AF37]">
            loomorastudios@gmail.com
          </a>
        </div>

        <div className="pt-3 border-t border-white/[0.06] text-[11px] text-zinc-500 text-center leading-relaxed flex flex-col sm:flex-row items-center justify-center gap-2">
          <img
            src="/darzoniq-icon-v3-192.png"
            alt="DARZONIQ AI"
            className="w-5 h-5 rounded object-contain bg-[#00020f] border border-[#D4AF37]/40 p-0.5 shrink-0"
          />
          <span>
            © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
          </span>
        </div>
      </div>
    </footer>
  );

  // Maintenance Screen (Admin bypasses with top banner; clients auto-return within 30s when disabled)
  const isMaintenanceActive = Boolean(config.maintenance || serverMaintenance);
  const isAdminBypass = isMaintenanceActive && isOwnerAdminEmail(user?.email);

  if (isMaintenanceActive && route !== 'admin' && !isOwnerAdminEmail(user?.email)) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center relative overflow-hidden select-none">
        <CinematicSplash lang={lang} onComplete={handleSplashComplete} />
        <AmbientBackground />
        <div className="z-10 max-w-xl w-full p-10 rounded-3xl bg-zinc-950/90 border border-[#D4AF37]/40 shadow-[0_0_80px_rgba(212,175,55,0.18)] space-y-6">
          <div className="flex justify-center">
            <img
              src="/darzoniq-icon-v3-512.png"
              alt="DARZONIQ"
              className="w-28 h-28 object-contain rounded-2xl drop-shadow-[0_0_24px_rgba(212,175,55,0.45)]"
            />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F3E5AB]">
              دارزونيك تحت الصيانة
            </h1>
            <h2 className="text-lg sm:text-xl font-mono font-semibold text-[#D4AF37] uppercase tracking-wider">
              DARZONIQ Under Maintenance
            </h2>
          </div>
          <p className="text-sm text-zinc-300 leading-relaxed">
            {maintenanceReason ||
              'نقوم حالياً بإجراء تحديثات مهمة لتحسين سرعة ودقة المنصة. ستعود الخدمة تلقائياً خلال لحظات بدون الحاجة لتحديث الصفحة.'}
          </p>
          <p className="text-xs text-zinc-400 font-mono leading-relaxed">
            We are performing scheduled upgrades to improve platform speed and reliability. Access will resume automatically once complete.
          </p>
          <div className="pt-2">
            <a
              href="mailto:loomorastudios@gmail.com"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D4AF37] hover:bg-[#F3E5AB] text-black font-bold text-xs font-mono uppercase tracking-wider transition"
            >
              <span>Email • loomorastudios@gmail.com</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // View: Post-Checkout Auto-Activation Screen (/app?checkout=success&order_id=...)
  if (route === 'checkout-verifying') {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-6 relative overflow-hidden">
        <AmbientBackground />
        <div className="z-10 max-w-lg w-full glass-panel p-8 sm:p-10 rounded-[32px] border border-[#D4AF37]/40 text-center space-y-5 shadow-[0_0_60px_rgba(212,175,55,0.2)]">
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold">
            DARZONIQ GLOBAL TERMINAL • AUTO-ACTIVATION
          </div>

          {verifyState === 'verifying' && (
            <>
              <div className="flex justify-center py-2">
                <div className="w-12 h-12 rounded-full border-4 border-[#D4AF37]/25 border-t-[#D4AF37] animate-spin" />
              </div>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Activating Your Terminal...
              </h1>
              <p className="text-sm font-mono text-zinc-200 leading-relaxed">
                Please wait, verifying your payment with Paddle...
              </p>
            </>
          )}

          {verifyState === 'activated' && (
            <>
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xl font-bold mx-auto">
                ✓
              </div>
              <h1 className="text-2xl font-bold text-emerald-300 tracking-tight">
                Activated
              </h1>
              <div className="p-4 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 font-mono text-sm space-y-1.5 text-emerald-100">
                <div>
                  {verifiedSummary?.purchaseType === 'credit_pack' ? 'Pack Added:' : 'Plan:'}{' '}
                  <span className="text-[#D4AF37] font-bold">{verifiedSummary?.plan || verifyingPlanName}</span>
                </div>
                {verifiedSummary?.purchaseType === 'credit_pack' && (
                  <div>
                    Credits Balance:{' '}
                    <span className="text-emerald-300 font-bold">{verifiedSummary?.creditsBalance ?? 0} credits (Never expires)</span>
                  </div>
                )}
                <div>
                  Analyses Left:{' '}
                  <span className="text-white font-bold">{verifiedSummary?.analysesLeft ?? 'Loading...'}</span>
                </div>
              </div>
              <p className="text-xs font-mono text-zinc-400">Redirecting to terminal...</p>
            </>
          )}

          {verifyState === 'error' && (
            <>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                {verifyUnpaid ? 'لم يكتمل الدفع بعد' : 'Terminal Activation'}
              </h1>
              <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-500/50 text-left text-xs font-mono text-rose-200 leading-relaxed break-words">
                {verifyUnpaid ? 'لم يكتمل الدفع بعد' : verifyError || 'Unable to verify checkout'}
              </div>
              {checkoutUrlOrderId && (
                <div className="text-[11px] font-mono text-zinc-400">
                  Order ID from URL: <span className="text-zinc-200">{checkoutUrlOrderId}</span>
                </div>
              )}

              {isOwnerAdminEmail(user?.email) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = cleanPlaceholderOrderId(manualOrderId);
                    if (!cleaned) {
                      setVerifyError('Please enter your Paddle Transaction / Order ID (e.g. txn_123456) from your Paddle invoice.');
                      return;
                    }
                    runAutoVerifyCheckout(cleaned);
                  }}
                  className="space-y-2.5 text-left p-4 rounded-2xl bg-zinc-900/80 border border-white/15"
                >
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-300 font-bold">
                    Enter Paddle Transaction / Order ID (from invoice)
                  </label>
                  <input
                    type="text"
                    value={manualOrderId}
                    onChange={(e) => setManualOrderId(e.target.value)}
                    placeholder="Enter Paddle Transaction / Order ID (e.g. txn_123456)"
                    className="w-full px-3.5 py-3 rounded-xl bg-black/70 border border-white/20 text-white font-mono text-sm placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="submit"
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs sm:text-sm font-mono uppercase tracking-wider transition cursor-pointer shadow-lg"
                  >
                    ACTIVATE WITH ORDER ID
                  </button>
                </form>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    window.history.replaceState({}, document.title, '/pricing');
                    setRoute('pricing');
                    window.scrollTo(0, 0);
                  }}
                  className="w-full py-4 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:brightness-110 text-black font-black text-sm font-mono uppercase tracking-wider transition cursor-pointer shadow-lg min-h-[52px]"
                >
                  {lang === 'ar' || verifyUnpaid ? 'العودة إلى الباقات / Back to Pricing' : 'Back to Pricing'}
                </button>
                <button
                  type="button"
                  onClick={() => runAutoVerifyCheckout()}
                  className="w-full py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-zinc-200 font-bold text-xs font-mono uppercase tracking-wider transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إعادة المحاولة / Try Again' : 'Try Again'}
                </button>
                {isOwnerAdminEmail(user?.email) && (
                  <button
                    type="button"
                    onClick={() => runAutoVerifyCheckout('LAST')}
                    className="w-full py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-zinc-200 font-bold text-xs font-mono uppercase tracking-wider transition cursor-pointer"
                  >
                    Use Last Order From Webhook Logs
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // View: Public Legal Pages (/terms, /privacy, /refund, /disclaimer) - No login required
  if (route === 'terms' || route === 'privacy' || route === 'refund' || route === 'disclaimer') {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex flex-col selection:bg-[#D4AF37]/30 selection:text-white relative">
        <AmbientBackground />
        <CustomCursor />
        <Navbar
          currentCurrency={currency}
          onCurrencyChange={handleCurrencyChange}
          user={user}
          config={config}
          pricingData={pricingData}
          onOpenAuth={() => setIsAuthOpen(true)}
          onSignOut={handleSignOut}
          onGoToTerminal={handleGoToTerminal}
          onOpenPricing={handleGoToPricing}
          onGoToHome={handleGoToHome}
          lang={lang}
          onToggleLang={toggleLang}
        />
        <div className="flex-1">
          <LegalPages
            slug={route}
            pricingData={pricingData}
            onGoHome={handleGoToHome}
            onNavigateLegal={navigateLegal}
          />
        </div>
        {renderLegalFooter()}
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onSignIn={handleSignIn}
          />
        )}
      </div>
    );
  }

  const fetchAdminGrowth = async () => {
    setAdminGrowthLoading(true);
    setAdminGrowthError(null);
    try {
      const res = await fetch(`/api/app?action=adminGetGrowth&t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setAdminGrowthError(json?.error || `Failed to load growth metrics (${res.status})`);
      } else {
        setAdminGrowthData({
          newUsers7d: Number(json.newUsers7d || 0),
          newUsers30d: Number(json.newUsers30d || 0),
          paidUsers: Number(json.paidUsers || 0),
          expiredUsers: Number(json.expiredUsers || 0),
          analyses7d: Number(json.analyses7d || 0),
          analyses30d: Number(json.analyses30d || 0),
          topCities: Array.isArray(json.topCities) ? json.topCities : [],
        });
      }
    } catch {
      setAdminGrowthError('Network error loading growth metrics.');
    } finally {
      setAdminGrowthLoading(false);
    }
  };

  const fetchAdminFeedback = async () => {
    setAdminFeedbackLoading(true);
    setAdminFeedbackError(null);
    try {
      const res = await fetch(`/api/app?action=adminGetFeedback&t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setAdminFeedbackError(json?.error || `Failed to load user feedback (${res.status})`);
      } else {
        const list = Array.isArray(json.feedback) ? json.feedback : Array.isArray(json.feedbacks) ? json.feedbacks : [];
        setAdminFeedbackList(list);
      }
    } catch {
      setAdminFeedbackError('Network error loading feedback.');
    } finally {
      setAdminFeedbackLoading(false);
    }
  };

  // View: Forensic Admin Dashboard (/admin) with inline Admin Code / Token Gate
  if (route === 'admin') {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex flex-col relative overflow-x-hidden">
        <AmbientBackground />
        <div className="relative z-20 border-b border-white/[0.08] bg-zinc-950/90 backdrop-blur-xl px-4 lg:px-8 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminViewTab('console')}
                className={`px-4 py-2 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer min-h-[44px] ${
                  adminViewTab === 'console'
                    ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                }`}
              >
                Admin Console
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminViewTab('growth');
                  void fetchAdminGrowth();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer min-h-[44px] flex items-center gap-1.5 ${
                  adminViewTab === 'growth'
                    ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Growth</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminViewTab('feedback');
                  void fetchAdminFeedback();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer min-h-[44px] flex items-center gap-1.5 ${
                  adminViewTab === 'feedback'
                    ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Feedback</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleGoToHome}
              className="px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-mono text-zinc-300 hover:text-white transition cursor-pointer min-h-[44px]"
            >
              Back to Site
            </button>
          </div>
        </div>

        {adminViewTab === 'console' && (
          <Suspense fallback={<DashboardSkeleton label="Loading Admin Console..." />}>
            <AdminDashboard
              currentUser={user}
              onRedirectHome={(reason) => {
                if (reason) showTempToast(reason, 4000);
                handleGoToHome();
              }}
              onPricingUpdated={(updated) => setPricingData(updated)}
            />
          </Suspense>
        )}

        {adminViewTab === 'growth' && (
          <main className="relative z-10 max-w-7xl w-full mx-auto px-4 lg:px-8 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  Growth &amp; Retention Summary
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Aggregated platform counts only (no personal user data).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchAdminGrowth()}
                disabled={adminGrowthLoading}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-mono text-white cursor-pointer min-h-[44px]"
              >
                {adminGrowthLoading ? 'Refreshing...' : 'Refresh Growth'}
              </button>
            </div>

            {adminGrowthError && (
              <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-200">
                {adminGrowthError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-mono tabular-nums">
              <div className="glass-panel p-5 rounded-2xl border border-white/[0.08]">
                <div className="text-xs text-zinc-400">New Users (7d / 30d)</div>
                <div className="text-2xl font-bold text-white mt-2">
                  {adminGrowthData ? `${adminGrowthData.newUsers7d} / ${adminGrowthData.newUsers30d}` : '—'}
                </div>
              </div>
              <div className="glass-panel p-5 rounded-2xl border border-white/[0.08]">
                <div className="text-xs text-zinc-400">Paid Users</div>
                <div className="text-2xl font-bold text-[#D4AF37] mt-2">
                  {adminGrowthData ? adminGrowthData.paidUsers : '—'}
                </div>
              </div>
              <div className="glass-panel p-5 rounded-2xl border border-white/[0.08]">
                <div className="text-xs text-zinc-400">Expired Users</div>
                <div className="text-2xl font-bold text-amber-300 mt-2">
                  {adminGrowthData ? adminGrowthData.expiredUsers : '—'}
                </div>
              </div>
              <div className="glass-panel p-5 rounded-2xl border border-white/[0.08]">
                <div className="text-xs text-zinc-400">Analyses (7d / 30d)</div>
                <div className="text-2xl font-bold text-emerald-400 mt-2">
                  {adminGrowthData ? `${adminGrowthData.analyses7d} / ${adminGrowthData.analyses30d}` : '—'}
                </div>
              </div>
              <div className="glass-panel p-5 rounded-2xl border border-white/[0.08] sm:col-span-2">
                <div className="text-xs text-zinc-400 mb-3">Top Cities</div>
                {adminGrowthData && adminGrowthData.topCities.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {adminGrowthData.topCities.map((c) => (
                      <div
                        key={c.city}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/50 border border-white/[0.08] text-xs"
                      >
                        <span className="text-white truncate">{c.city}</span>
                        <span className="text-[#D4AF37] font-bold ml-2">{c.count}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-zinc-500">No city activity recorded yet.</div>
                )}
              </div>
            </div>
          </main>
        )}

        {adminViewTab === 'feedback' && (
          <main className="relative z-10 max-w-7xl w-full mx-auto px-4 lg:px-8 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  Private User Feedback (Last 50)
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Admin-only inbox for bug reports, feature requests, and calculation checks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchAdminFeedback()}
                disabled={adminFeedbackLoading}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-mono text-white cursor-pointer min-h-[44px]"
              >
                {adminFeedbackLoading ? 'Refreshing...' : 'Refresh Feedback'}
              </button>
            </div>

            {adminFeedbackError && (
              <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-200">
                {adminFeedbackError}
              </div>
            )}

            {adminFeedbackList.length === 0 ? (
              <div className="glass-panel p-8 rounded-2xl border border-white/[0.08] text-center text-xs font-mono text-zinc-400">
                {adminFeedbackLoading ? 'Loading feedback...' : 'No feedback submissions yet.'}
              </div>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {adminFeedbackList.map((fb) => (
                    <div
                      key={fb.id}
                      className="glass-panel p-4 rounded-2xl border border-white/[0.08] space-y-2 text-xs font-mono"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#D4AF37] font-bold">{fb.type}</span>
                        <span className="text-zinc-500" dir="ltr">
                          {formatAnalysisDateGB(fb.timestamp)}
                        </span>
                      </div>
                      <div className="text-zinc-300 break-all">{fb.userEmail}</div>
                      <p className="text-white font-sans text-sm leading-relaxed">{fb.message}</p>
                      {fb.analysisId && (
                        <div className="text-[11px] text-zinc-400">Analysis: {fb.analysisId}</div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block glass-panel rounded-2xl border border-white/[0.08] overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="border-b border-white/[0.08] text-zinc-400">
                      <tr>
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-4">User Email</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Message</th>
                        <th className="py-3 px-4">Analysis ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {adminFeedbackList.map((fb) => (
                        <tr key={fb.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                            {new Date(fb.timestamp).toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-zinc-200">{fb.userEmail}</td>
                          <td className="py-3 px-4 text-[#D4AF37] font-semibold whitespace-nowrap">
                            {fb.type}
                          </td>
                          <td className="py-3 px-4 text-white font-sans max-w-md break-words">
                            {fb.message}
                          </td>
                          <td className="py-3 px-4 text-zinc-400">
                            {fb.analysisId || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </main>
        )}
      </div>
    );
  }

  // View: Public Demo Analyses (No Login Required)
  if (route === 'demo') {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex flex-col selection:bg-[#D4AF37]/30 selection:text-white relative">
        <AmbientBackground />
        <CustomCursor />
        <DemoAnalysisView
          slug={demoSlug}
          currentCurrency={currency}
          onCurrencyChange={handleCurrencyChange}
          onOpenAuth={() => setIsAuthOpen(true)}
          onGoHome={handleGoToHome}
          onSelectOtherDemo={(s) => {
            setDemoSlug(s);
            window.history.pushState({}, '', `/demo/${s}`);
          }}
        />
        {renderLegalFooter()}
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onSignIn={handleSignIn}
          />
        )}
      </div>
    );
  }

  // View: Payment Success
  if (route === 'payment-success') {
    return (
      <PaymentSuccessView
        currentUser={user}
        onEnterTerminal={handleGoToTerminal}
        onGoToHome={handleGoToHome}
      />
    );
  }

  // View: Standalone Pricing Page
  if (route === 'pricing') {
    return (
      <div className="min-h-screen bg-black text-slate-100 flex flex-col selection:bg-[#D4AF37]/30 selection:text-white relative">
        <AmbientBackground />
        <CustomCursor />
        <Navbar
          currentCurrency={currency}
          onCurrencyChange={handleCurrencyChange}
          user={user}
          config={config}
          pricingData={pricingData}
          onOpenAuth={() => setIsAuthOpen(true)}
          onSignOut={handleSignOut}
          onGoToTerminal={handleGoToTerminal}
          onOpenPricing={handleGoToPricing}
          onGoToHome={handleGoToHome}
          lang={lang}
          onToggleLang={toggleLang}
        />
        <div className="flex-1">
          <PricingSection
            isStandalonePage={true}
            currentCurrency={currency}
            config={config}
            pricingData={pricingData}
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
            onTestUnlock={handleAdminTestUnlock}
            onGoToTerminal={handleGoToTerminal}
            onOpenLegal={navigateLegal}
          />
        </div>
        {renderLegalFooter()}
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onSignIn={handleSignIn}
          />
        )}
      </div>
    );
  }

  // Strict Age Gate State Machine: unknown | unconfirmed | confirmed
  // NEVER render homepage or terminal while status is unknown or unconfirmed!
  if (ageGateStatus !== 'confirmed') {
    const isAccountGate = Boolean(user?.email);
    const pendingGuest = guestPendingDobRef.current || loadPendingGuestAge();
    return (
      <div className="min-h-screen bg-[#00020f] text-slate-100 relative overflow-hidden">
        <CinematicSplash lang={lang} onComplete={handleSplashComplete} />
        {ageGateStatus === 'unknown' ? (
          <div
            className="fixed inset-0 z-[9990] flex flex-col items-center justify-center bg-[#00020f] gap-4 p-6"
            aria-busy="true"
            aria-live="polite"
          >
            <img
              src="/darzoniq-icon-v3-192.png"
              alt="DARZONIQ AI"
              className="h-14 w-14 rounded-2xl border border-[#D4AF37]/40 bg-[#00020f] object-contain p-1"
            />
            <Loader2 className="h-6 w-6 animate-spin text-[#D4AF37]" />
            <p className="text-xs font-mono uppercase tracking-widest text-zinc-400">
              {lang === 'ar' ? 'جاري التحقق...' : 'Verifying access...'}
            </p>
          </div>
        ) : splashDone ? (
          <>
            <AgeTermsGateModal
              mode={isAccountGate ? 'account' : 'guest'}
              userEmail={user?.email || ''}
              lang={lang}
              initialDob={!isAccountGate && pendingGuest && !pendingGuest.isUnder18 ? pendingGuest.dob : ''}
              initialUnderageBlocked={Boolean(user?.underageBlocked || ageGateUnderageBlocked)}
              sessionError={ageGateSessionError}
              onAccepted={({ acceptedAt, birthYear, ageConfirmedAt }) => {
                if (!user) return;
                const updated = {
                  ...user,
                  termsAcceptedAt: acceptedAt,
                  ageConfirmed18Plus: true,
                  birthYear,
                  ageConfirmedAt,
                  underageBlocked: false,
                };
                clearPendingGuestAge();
                guestPendingDobRef.current = null;
                setAgeGateUnderageBlocked(false);
                setAgeGateSessionError(null);
                setLegalOverlaySlug(null);
                handleSaveUser(updated);
                setAgeGateStatus('confirmed');
                setSyncTrigger((t) => t + 1);
              }}
              onGuestAccepted={({ dob, birthYear, acceptedAt }) => {
                const record: PendingGuestAge = { dob, birthYear, acceptedAt, isUnder18: false };
                savePendingGuestAge(record);
                guestPendingDobRef.current = record;
                setAgeGateUnderageBlocked(false);
                setAgeGateSessionError(null);
                setLegalOverlaySlug(null);
                setAgeGateStatus('confirmed');
              }}
              onGuestUnderageBlocked={({ dob, birthYear, acceptedAt }) => {
                const record: PendingGuestAge = { dob, birthYear, acceptedAt, isUnder18: true };
                savePendingGuestAge(record);
                guestPendingDobRef.current = record;
                setAgeGateUnderageBlocked(true);
                setAgeGateStatus('unconfirmed');
              }}
              onOpenLegal={(slug) => setLegalOverlaySlug(slug)}
              onSignOut={isAccountGate ? () => void handleSignOut() : undefined}
            />
            {legalOverlaySlug && (
              <div className="fixed inset-0 z-[10060] overflow-y-auto bg-black/95 backdrop-blur-xl">
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-black/90 px-4 py-3 backdrop-blur-md">
                  <span className="text-xs font-mono uppercase tracking-wider text-[#D4AF37]">
                    {legalOverlaySlug === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLegalOverlaySlug(null)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                    <span>{lang === 'ar' ? 'العودة للتأكيد' : 'Back to Confirmation'}</span>
                  </button>
                </div>
                <LegalPages
                  slug={legalOverlaySlug}
                  pricingData={pricingData}
                  onGoHome={() => setLegalOverlaySlug(null)}
                  onNavigateLegal={(slug) => {
                    if (slug === 'terms' || slug === 'privacy') setLegalOverlaySlug(slug);
                  }}
                />
              </div>
            )}
          </>
        ) : null}
      </div>
    );
  }

  const isTerminal = route === 'terminal' && !!user && ageGateStatus === 'confirmed';

  return (
    <>
      {isAdminBypass && (
        <div className="fixed top-0 inset-x-0 z-[190] bg-[#D4AF37] text-black text-xs font-mono font-bold text-center py-1.5 px-4 shadow-md">
          Maintenance ON - Admin bypass
        </div>
      )}
      <CinematicSplash lang={lang} onComplete={handleSplashComplete} />

      {terminalToast && (
        <div id="terminalToast" className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 p-4 rounded-2xl bg-zinc-900 border border-[#D4AF37]/50 text-white text-xs font-mono shadow-[0_10px_35px_rgba(0,0,0,0.8)] animate-in fade-in slide-in-from-top-4 duration-200 flex items-center gap-2.5 backdrop-blur-xl">
          <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>{terminalToast}</span>
        </div>
      )}

      {/* VIEW: TERMINAL DASHBOARD APP */}
      <div
        id="terminalPage"
        style={{ display: isTerminal ? 'block' : 'none' }}
        className="min-h-screen bg-black text-slate-100 selection:bg-[#D4AF37]/30 selection:text-white relative"
      >
        {user && !serverSynced ? (
          <DashboardSkeleton label="Loading Server License & Credits..." />
        ) : user && meError && typeof user.analysesLeft !== 'number' ? (
          <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
            <div className="max-w-md w-full glass-panel p-8 rounded-3xl border border-rose-500/40 text-center space-y-4">
              <AlertOctagon className="w-10 h-10 text-rose-400 mx-auto" />
              <div className="text-sm font-mono font-bold text-white">
                Failed to Sync Credits from Server
              </div>
              <p className="text-xs font-mono text-zinc-300 leading-relaxed">{meError}</p>
              <button
                type="button"
                onClick={() => {
                  setServerSynced(false);
                  setMeError(null);
                  setSyncTrigger((c) => c + 1);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono uppercase tracking-wider cursor-pointer"
              >
                Retry Sync
              </button>
            </div>
          </div>
        ) : user ? (
          <>
            <AmbientBackground />
            <CustomCursor />

            {(() => {
              const planKey = normalizePlanKey(user.plan);
              const planLabel = user.planName || PLANS[planKey].displayName;
              const analysesLeftCount = Math.max(0, Number(user.analysesLeft ?? 0));
              const analysesTotalCount = Math.max(3, Number(user.analysesTotal ?? PLANS[planKey].analysesLimit ?? 3));
              const expiryTs = user.subscriptionEndsAt ?? user.subscriptionExpiry ?? null;
              const daysLeft = expiryTs
                ? Math.max(0, Math.ceil((expiryTs - Date.now()) / (24 * 60 * 60 * 1000)))
                : 0;
              const isExpiredNotice = Boolean(
                user.packageExpired || user.subscriptionStatus === 'expired' || expiredFromPlan
              );
              const isPlanExpiredLocked = isUserPlanExpiredLocked(user) || Boolean(expiredFromPlan && (user.creditsBalance ?? user.extraCredits ?? 0) <= 0);
              const isFreeLimitReached = planKey === 'free' && analysesLeftCount <= 0 && (user.creditsBalance ?? user.extraCredits ?? 0) <= 0;

              const mergedHistory: UserHistoryItem[] = (() => {
                const cutoffMs = Date.parse('2026-12-01T00:00:00.000Z');
                const savedIdSet = new Set(
                  (Array.isArray(user.savedAnalyses) ? user.savedAnalyses : []).map((s) => s.id)
                );
                const rawList: UserHistoryItem[] =
                  analysesHistory.length > 0
                    ? analysesHistory
                    : Array.isArray(user.savedAnalyses) && user.savedAnalyses.length > 0
                    ? user.savedAnalyses.map((s) => ({
                        id: s.id,
                        propertyTitle: s.property || 'Saved Property',
                        city: s.city || 'Unknown',
                        priceUSD: Number(s.price || 0),
                        rentUSD: Number(s.rent || 0),
                        capRate: typeof s.capRate === 'number' ? s.capRate : null,
                        noi: typeof s.noi === 'number' ? s.noi : null,
                        cashOnCash: typeof s.cashOnCash === 'number' ? s.cashOnCash : null,
                        irr5Yr: typeof s.irr === 'number' ? s.irr : null,
                        dscr: s.dscr ?? null,
                        monthlyCashflowUSD: typeof s.monthlyCashflow === 'number' ? s.monthlyCashflow : null,
                        createdAt: s.date ? new Date(s.date).toISOString() : new Date().toISOString(),
                      }))
                    : [];

                const dedupMap = new Map<string, UserHistoryItem>();
                for (const item of [...rawList].sort(
                  (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
                )) {
                  const tsMs = Date.parse(item.createdAt || '');
                  if (!savedIdSet.has(item.id) && Number.isFinite(tsMs) && tsMs > 0 && tsMs < cutoffMs) {
                    continue;
                  }
                  const normTitle = String(item.propertyTitle || '').trim().toLowerCase().replace(/\s+/g, ' ');
                  const normCity = String(item.city || '').trim().toLowerCase().replace(/\s+/g, ' ');
                  const normPrice = Math.round(Number(item.priceUSD || 0));
                  const assetKey = `${normTitle}|${normCity}|${normPrice}`;
                  const sanitizedCap =
                    item.capRate !== null && (item.capRate > 25 || item.capRate < 0)
                      ? null
                      : item.capRate;
                  if (!dedupMap.has(assetKey)) {
                    dedupMap.set(assetKey, { ...item, capRate: sanitizedCap });
                  }
                }
                return Array.from(dedupMap.values()).slice(0, 20);
              })();

              const filteredHistory =
                historyFilter === 'month'
                  ? mergedHistory.filter((item) => {
                      const d = new Date(item.createdAt);
                      const now = new Date();
                      return (
                        !Number.isNaN(d.getTime()) &&
                        d.getUTCFullYear() === now.getUTCFullYear() &&
                        d.getUTCMonth() === now.getUTCMonth()
                      );
                    })
                  : mergedHistory;

              const triggerInlineSubscribe = async (targetPlan: 'starter' | 'pro' | 'enterprise') => {
                if (!inlineRefundAccepted) {
                  setLastInlineFailedPlan(null);
                  setInlineCheckoutError('Please confirm the 7-day refund policy checkbox before subscribing.');
                  return;
                }
                setInlineCheckoutError(null);
                setLastInlineFailedPlan(null);
                setInlineCheckoutLoading(targetPlan);
                try {
                  await openPaddleCheckout({
                    plan: targetPlan,
                    email: user.email,
                    userId: user.id || user.googleId,
                    refundAcceptedAt: new Date().toISOString(),
                    onVerified: () => {
                      setInlineCheckoutLoading(null);
                      setLastInlineFailedPlan(null);
                    },
                    onError: (msg) => {
                      setInlineCheckoutLoading(null);
                      setLastInlineFailedPlan(targetPlan);
                      const safeMsg = msg || 'Checkout unavailable, please try again in 1 minute';
                      setInlineCheckoutError(safeMsg);
                      if (/authentication required|sign in/i.test(safeMsg)) {
                        setIsAuthOpen(true);
                      }
                    },
                    onClose: () => {
                      setInlineCheckoutLoading(null);
                    },
                  });
                } catch (err: any) {
                  setInlineCheckoutLoading(null);
                  setLastInlineFailedPlan(targetPlan);
                  const rawMsg = String(err?.message || '');
                  const safeMsg = rawMsg || 'Checkout unavailable, please try again in 1 minute';
                  setInlineCheckoutError(safeMsg);
                  if (/authentication required|sign in/i.test(safeMsg)) {
                    setIsAuthOpen(true);
                  }
                }
              };

              return (
                <>
                  {/* Dashboard Header Plan / Expiry Reminder Strip (Non-blocking) */}
                  <div className="max-w-7xl mx-auto px-4 lg:px-8 pt-4 relative z-20">
                    <div
                      className={`glass-panel rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono ${
                        isExpiredNotice
                          ? 'border-amber-500/40 bg-amber-950/20'
                          : planKey === 'free'
                          ? 'border-white/[0.1] bg-zinc-950/70'
                          : 'border-[#D4AF37]/30 bg-zinc-950/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-zinc-200">
                        <Clock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        {isPlanExpiredLocked || isFreeLimitReached ? (
                          <span className="font-bold text-rose-300">
                            {lang === 'ar' ? 'انتهت الباقة - جدد للمتابعة' : 'Plan expired - Renew to continue'}
                          </span>
                        ) : isExpiredNotice ? (
                          <span>
                            Your {planLabel} plan expired, but your standalone Extra Pieces are active.
                          </span>
                        ) : planKey === 'free' ? (
                          <span>
                            Free - {analysesLeftCount} / {analysesTotalCount} Pieces left
                          </span>
                        ) : (
                          <span>
                            {planLabel} - Expires in {daysLeft} {daysLeft === 1 ? 'day' : 'days'} - {analysesLeftCount} Pieces left
                          </span>
                        )}
                      </div>
                      {(planKey === 'free' || isExpiredNotice || isPlanExpiredLocked || isFreeLimitReached || daysLeft <= 3) && (
                        <button
                          type="button"
                          onClick={handleGoToHomePricing}
                          className="px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs transition cursor-pointer min-h-[44px] sm:min-h-[36px] shrink-0"
                        >
                          {isExpiredNotice || isPlanExpiredLocked || isFreeLimitReached ? (lang === 'ar' ? 'ترقية / تجديد' : 'Upgrade / Renew') : 'View Plans'}
                        </button>
                      )}
                    </div>
                  </div>



                  {showEmptyStateGuide &&
                    (user.analysesUsed ?? 0) === 0 &&
                    mergedHistory.length === 0 && (
                      <section
                        aria-label="New user onboarding empty state"
                        className="max-w-7xl mx-auto px-4 lg:px-8 pt-6 relative z-20"
                      >
                        <div className="glass-panel rounded-2xl border border-[#D4AF37]/30 p-5 sm:p-6 space-y-5">
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2 text-xs font-mono text-[#D4AF37]">
                                <span>Step {onboardingStep} of 3</span>
                                <span aria-hidden="true">·</span>
                                <span>Quick Start</span>
                              </div>
                              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                                Start your first analysis
                              </h2>
                              <p className="text-sm text-zinc-400 max-w-2xl">
                                Pick an example GCC city to preview instant underwriting metrics, adjust the numbers, or inspect the Muscat sample before running your first analysis.
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setIsSampleModalOpen(true)}
                                className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-[#D4AF37]/40 text-xs font-mono font-semibold text-[#D4AF37] transition cursor-pointer flex items-center gap-2 min-h-[44px]"
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span>View Sample Analysis</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowEmptyStateGuide(false)}
                                className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-zinc-400 hover:text-white transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                                aria-label="Dismiss quick start guide"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* 3-Step Onboarding Strip */}
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {ONBOARDING_STEPS.map((s) => {
                              const active = onboardingStep === s.step;
                              return (
                                <button
                                  key={s.step}
                                  type="button"
                                  onClick={() => setOnboardingStep(s.step)}
                                  className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                                    active
                                      ? 'bg-[#D4AF37]/10 border-[#D4AF37]/60 text-white'
                                      : 'bg-white/[0.02] border-white/[0.08] text-zinc-300 hover:border-white/20'
                                  }`}
                                >
                                  <div className="text-[11px] font-mono text-[#D4AF37] font-semibold">
                                    0{s.step}. Step {s.step} of 3
                                  </div>
                                  <div className="text-sm font-semibold text-white mt-0.5">{s.title}</div>
                                  <div className="text-xs text-zinc-400 mt-1">{s.description}</div>
                                </button>
                              );
                            })}
                          </div>

                          {/* 3 Example City Buttons + Editable Starter Strip (Does NOT auto-run analysis) */}
                          <div className="pt-3 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                            <div className="lg:col-span-5 space-y-2">
                              <div className="text-xs font-mono text-zinc-400">
                                Example Markets (click to fill starter numbers):
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {EXAMPLE_CITY_PRESETS.map((preset) => {
                                  const selected = draftCity === preset.city;
                                  return (
                                    <button
                                      key={preset.city}
                                      type="button"
                                      onClick={() => {
                                        setDraftCity(preset.city);
                                        setDraftPriceUSD(preset.priceUSD);
                                        setDraftRentUSD(preset.rentUSD);
                                        setOnboardingStep(2);
                                      }}
                                      className={`px-3.5 py-2 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer min-h-[44px] ${
                                        selected
                                          ? 'bg-[#D4AF37] text-black border-[#D4AF37]'
                                          : 'bg-white/[0.04] hover:bg-white/[0.08] text-white border-white/10'
                                      }`}
                                    >
                                      {preset.city}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                              <div>
                                <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                                  City
                                </label>
                                <input
                                  type="text"
                                  value={draftCity}
                                  onChange={(e) => {
                                    setDraftCity(e.target.value);
                                    setOnboardingStep(1);
                                  }}
                                  className="w-full px-3 py-2 rounded-xl bg-black/70 border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                                  Price (USD)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  lang="en"
                                  dir="ltr"
                                  inputMode="numeric"
                                  data-numeric="true"
                                  value={draftPriceUSD}
                                  onChange={(e) => {
                                    setDraftPriceUSD(Number(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d.]/g, '')) || 0);
                                    setOnboardingStep(2);
                                  }}
                                  className="w-full px-3 py-2 rounded-xl bg-black/70 border border-white/15 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-[#D4AF37]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                                  Rent / mo (USD)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  lang="en"
                                  dir="ltr"
                                  inputMode="numeric"
                                  data-numeric="true"
                                  value={draftRentUSD}
                                  onChange={(e) => {
                                    setDraftRentUSD(Number(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d.]/g, '')) || 0);
                                    setOnboardingStep(2);
                                  }}
                                  className="w-full px-3 py-2 rounded-xl bg-black/70 border border-white/15 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-[#D4AF37]"
                                />
                              </div>
                              <div className="p-2.5 rounded-xl bg-black/60 border border-white/10 font-mono text-xs tabular-nums">
                                <div className="text-[10px] text-zinc-400">Preview Cap / NOI</div>
                                <div className="text-[#D4AF37] font-bold">
                                  {draftPreviewMetrics.capRate !== null ? `${draftPreviewMetrics.capRate}%` : '—'} · $
                                  {draftPreviewMetrics.netOperatingIncomeUSD !== null
                                    ? Math.round(draftPreviewMetrics.netOperatingIncomeUSD).toLocaleString('en-US')
                                    : '—'}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                  <Suspense fallback={<DashboardSkeleton label="Initializing Terminal..." />}>
                    <TerminalDashboard
                      user={user}
                      currentCurrency={currency}
                      onCurrencyChange={handleCurrencyChange}
                      config={config}
                      pricingData={pricingData}
                      marketLive={marketLive}
                      onRefreshMarketLive={() => loadLiveFeeds(true)}
                      onSignOut={handleSignOut}
                      onGoToHome={handleGoToHome}
                      onGoToPricing={handleGoToHomePricing}
                      onOpenRenewal={() => setIsRenewalOpen(true)}
                      onUpdateUser={handleSaveUser}
                      onOpenAuth={() => setIsAuthOpen(true)}
                      onOpenLegal={navigateLegal}
                      initialToast={terminalToast}
                      lang={lang}
                    />
                  </Suspense>

                  {/* Saved Properties (Read-Only) */}
                  {Array.isArray(user.savedAnalyses) && user.savedAnalyses.length > 0 && (
                    <section
                      aria-label="Saved Properties Read-Only"
                      className="max-w-7xl mx-auto px-4 lg:px-8 pt-6 relative z-20"
                    >
                      <div className="glass-panel rounded-2xl border border-white/[0.08] p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-[#D4AF37]" />
                            <h2 className="text-lg font-bold text-white tracking-tight">
                              Saved Properties (Read-Only)
                            </h2>
                          </div>
                          <span className="text-xs font-mono text-zinc-400">
                            {user.savedAnalyses.length} saved
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                          {user.savedAnalyses.slice(0, 12).map((s) => (
                            <div
                              key={s.id}
                              className="p-4 rounded-xl bg-black/50 border border-white/[0.08] space-y-1.5"
                            >
                              <div className="text-white font-semibold truncate">{s.property || s.city}</div>
                              <div className="text-zinc-400">{s.city}</div>
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-zinc-200">${Number(s.price || 0).toLocaleString('en-US')}</span>
                                <span className="text-[#D4AF37] font-bold">
                                  {typeof s.capRate === 'number' ? `${s.capRate}% Cap` : 'Saved'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* My Analyses Read-Only History (Last 20, No Delete) */}
                  {mergedHistory.length > 0 && (
                    <section
                      aria-label="My Analyses History"
                      className="max-w-7xl mx-auto px-4 lg:px-8 pt-6 relative z-20"
                    >
                      <div className="glass-panel rounded-2xl border border-white/[0.08] p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <History className="w-4 h-4 text-[#D4AF37]" />
                            <h2 className="text-lg font-bold text-white tracking-tight">
                              My Analyses
                            </h2>
                            <span className="text-xs font-mono text-zinc-400">
                              (Last {Math.min(20, filteredHistory.length)})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setHistoryFilter('all')}
                              className={`px-3.5 py-2 rounded-xl text-xs font-mono border transition cursor-pointer min-h-[44px] sm:min-h-[36px] ${
                                historyFilter === 'all'
                                  ? 'bg-[#D4AF37] text-black border-[#D4AF37] font-bold'
                                  : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                              }`}
                            >
                              All
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryFilter('month')}
                              className={`px-3.5 py-2 rounded-xl text-xs font-mono border transition cursor-pointer min-h-[44px] sm:min-h-[36px] ${
                                historyFilter === 'month'
                                  ? 'bg-[#D4AF37] text-black border-[#D4AF37] font-bold'
                                  : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                              }`}
                            >
                              This Month
                            </button>
                          </div>
                        </div>

                        {filteredHistory.length === 0 ? (
                          <div className="p-6 text-center text-xs font-mono text-zinc-400">
                            No analyses recorded this month.
                          </div>
                        ) : (
                          <>
                            <div className="space-y-3 md:hidden">
                              {filteredHistory.map((item) => (
                                <div
                                  key={item.id}
                                  className="p-4 rounded-xl bg-black/50 border border-white/[0.08] space-y-2.5 text-xs font-mono"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-white font-semibold truncate">
                                      {item.city}
                                    </span>
                                    <span className="text-[#D4AF37] font-bold tabular-nums">
                                      {item.capRate !== null
                                        ? item.capRate > 25 || item.capRate < 0
                                          ? 'Check inputs'
                                          : `${item.capRate}% Cap`
                                        : (item as any).capRateWarning || 'Check inputs'}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-zinc-400 tabular-nums">
                                    <span>${Number(item.priceUSD || 0).toLocaleString('en-US')}</span>
                                    <span dir="ltr">{formatAnalysisDateGB(item.createdAt)}</span>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setViewingHistoryItem(item)}
                                      className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-white text-xs cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                                      <span>View</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={exportingHistoryId === item.id}
                                      onClick={() => {
                                        setExportingHistoryId(item.id);
                                        void exportAnalysisPdfFromServer(item.id)
                                          .then(() => showTempToast('PDF exported from server.', 3500))
                                          .catch((err) => showTempToast(err?.message || 'PDF export unavailable.', 4500))
                                          .finally(() => setExportingHistoryId(null));
                                      }}
                                      className="px-3 py-2 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] text-xs cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5 disabled:opacity-60"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>
                                        {exportingHistoryId === item.id
                                          ? 'Exporting...'
                                          : 'Export PDF'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div className="hidden md:block overflow-x-auto">
                              <table className="w-full text-left text-xs font-mono">
                                <thead className="border-b border-white/[0.08] text-zinc-400">
                                  <tr>
                                    <th className="py-2.5 px-3">City / Property</th>
                                    <th className="py-2.5 px-3">Price</th>
                                    <th className="py-2.5 px-3">Cap Rate</th>
                                    <th className="py-2.5 px-3">Created</th>
                                    <th className="py-2.5 px-3 text-right">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.06] tabular-nums">
                                  {filteredHistory.map((item) => (
                                    <tr key={item.id} className="hover:bg-white/[0.02]">
                                      <td className="py-2.5 px-3 text-white font-medium">
                                        {item.city}
                                        {item.propertyTitle && item.propertyTitle !== item.city ? (
                                          <span className="text-zinc-400 font-normal"> · {item.propertyTitle}</span>
                                        ) : null}
                                      </td>
                                      <td className="py-2.5 px-3 text-zinc-200">
                                        ${Number(item.priceUSD || 0).toLocaleString('en-US')}
                                      </td>
                                      <td className="py-2.5 px-3 text-[#D4AF37] font-bold">
                                        {item.capRate !== null
                                          ? item.capRate > 25 || item.capRate < 0
                                            ? 'Check inputs'
                                            : `${item.capRate}%`
                                          : (item as any).capRateWarning || 'Check inputs'}
                                      </td>
                                      <td className="py-2.5 px-3 text-zinc-400" dir="ltr">
                                        {formatAnalysisDateGB(item.createdAt)}
                                      </td>
                                      <td className="py-2.5 px-3 text-right">
                                        <div className="inline-flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setViewingHistoryItem(item)}
                                            className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-white cursor-pointer"
                                          >
                                            View
                                          </button>
                                          <button
                                            type="button"
                                            disabled={exportingHistoryId === item.id}
                                            onClick={() => {
                                              setExportingHistoryId(item.id);
                                              void exportAnalysisPdfFromServer(item.id)
                                                .then(() => showTempToast('PDF exported from server.', 3500))
                                                .catch((err) => showTempToast(err?.message || 'PDF export unavailable.', 4500))
                                                .finally(() => setExportingHistoryId(null));
                                            }}
                                            className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] cursor-pointer disabled:opacity-60"
                                          >
                                            {exportingHistoryId === item.id
                                              ? 'Exporting...'
                                              : 'Export PDF'}
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Terminal Dashboard Footer with Feedback / Report Issue Button */}
                  <footer className="max-w-7xl mx-auto px-4 lg:px-8 py-6 relative z-20 border-t border-white/[0.08] mt-6">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono text-zinc-400">
                      <span>
                        Based on verified benchmarks + your inputs. Full methodology in Terms. Need help or spot a calculation discrepancy?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackError(null);
                          setFeedbackSuccess(null);
                          setFeedbackAnalysisId(mergedHistory[0]?.id || '');
                          setIsFeedbackModalOpen(true);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-[#D4AF37]/40 text-[#D4AF37] font-semibold transition cursor-pointer flex items-center gap-2 min-h-[44px]"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>Feedback / Report Issue</span>
                      </button>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/[0.06] text-[11px] font-mono text-zinc-500 text-center leading-relaxed">
                      © 2026 Loomora Studios. DARZONIQ™ All rights reserved.
                    </div>
                  </footer>
                </>
              );
            })()}
          </>
        ) : null}
      </div>

      {/* VIEW: LANDING PAGE */}
      <div
        id="landingPage"
        style={{ display: isTerminal ? 'none' : 'block' }}
        className="min-h-screen bg-black text-slate-100 flex flex-col selection:bg-[#D4AF37]/30 selection:text-white relative overflow-x-clip"
      >
        <AmbientBackground />
        <CustomCursor />

        <Navbar
          currentCurrency={currency}
          onCurrencyChange={handleCurrencyChange}
          user={user}
          config={config}
          pricingData={pricingData}
          onOpenAuth={() => setIsAuthOpen(true)}
          onSignOut={handleSignOut}
          onGoToTerminal={handleGoToTerminal}
          onOpenPricing={() => {
            const el = document.getElementById('pricing');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
          onGoToHome={handleGoToHome}
          lang={lang}
          onToggleLang={toggleLang}
        />

        <MarqueeTicker marketLive={marketLive} />

        {unlockSuccessMsg && (
          <div className="max-w-4xl mx-auto px-4 mt-6 z-20 w-full animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#D4AF37]/20 via-emerald-500/20 to-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-between gap-3 backdrop-blur-xl shadow-[0_0_30px_rgba(212,175,55,0.2)]">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-white font-mono">
                  {unlockSuccessMsg}
                </span>
              </div>
              <button
                onClick={() => setUnlockSuccessMsg(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 space-y-10">
          <Hero
            currentCurrency={currency}
            selectedCity={selectedCity}
            user={user}
            marketLive={marketLive}
            onSelectCity={(city) => setSelectedCity(city)}
            onExploreProperties={() => {
              const el = document.getElementById('properties');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            onExploreSimulator={() => {
              const el = document.getElementById('yield-simulator');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            onOpenAuth={() => setIsAuthOpen(true)}
            onSignOut={() => handleSignOut(false)}
            onGoToTerminal={handleGoToTerminal}
            lang={lang}
          />

          {/* 5-Second Value Summary + Sample Analysis CTA + 3-Step Onboarding Strip (No Login Required) */}
          <section className="px-4 lg:px-8 max-w-7xl mx-auto relative z-10 -mt-4 space-y-6">
            <div className="glass-panel rounded-2xl border border-[#D4AF37]/30 p-6 sm:p-8">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="text-xs font-mono text-[#D4AF37]">
                    {lang === 'ar'
                      ? 'تقييم عقاري لعُمان والخليج والعالم · دفع لمرة واحدة بدون اشتراك متجدد'
                      : 'Oman & GCC Property Underwriting · No Auto-Renewing Subscription'}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
                    {lang === 'ar'
                      ? 'احسب صافي الدخل التشغيلي، معدل الرسملة، التدفق النقدي وIRR لـ 5 سنوات خلال ثوانٍ'
                      : 'Calculate NOI, Cap Rate, Cash Flow & 5-Year IRR in Seconds'}
                  </h2>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {lang === 'ar'
                      ? 'أدخل سعر العقار والإيجار وشروط التمويل للحصول على معادلات دقيقة ومقارنة معيارية وتقرير PDF. ابدأ بـ 3 تحليلات مجانية أو اختر باقة 30 أو 360 يوماً لمرة واحدة.'
                      : 'Enter your property price, rent, and loan terms to get verified underwriting formulas, a benchmark-aligned brief, and a downloadable PDF report. Start with 3 free Pieces or unlock a 30-day or 360-day one-time pass.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsSampleModalOpen(true)}
                    className="px-5 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-[#D4AF37]/50 text-white font-semibold text-sm font-mono transition cursor-pointer flex items-center justify-center gap-2 min-h-[46px] whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span>{lang === 'ar' ? 'معاينة تحليل تجريبي' : 'View Sample Analysis'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => (user ? handleGoToTerminal() : setIsAuthOpen(true))}
                    className="px-5 py-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-sm font-mono transition cursor-pointer flex items-center justify-center gap-2 min-h-[46px] whitespace-nowrap"
                  >
                    <span>
                      {user
                        ? lang === 'ar'
                          ? 'فتح المحطة'
                          : 'Open Terminal'
                        : lang === 'ar'
                        ? 'ابدأ بـ 3 قطع مجانية'
                        : 'Start 3 Free Pieces'}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* 3-Step Onboarding Strip */}
              <div className="mt-6 pt-6 border-t border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                  <span>How DARZONIQ Works</span>
                  <span className="text-[#D4AF37] font-semibold">Step {onboardingStep} of 3</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {ONBOARDING_STEPS.map((s) => {
                    const isActive = onboardingStep === s.step;
                    return (
                      <button
                        key={s.step}
                        type="button"
                        onClick={() => setOnboardingStep(s.step)}
                        className={`text-left p-4 rounded-xl border transition cursor-pointer ${
                          isActive
                            ? 'bg-[#D4AF37]/10 border-[#D4AF37]/60'
                            : 'bg-white/[0.02] border-white/[0.08] hover:border-white/20'
                        }`}
                      >
                        <div className="text-xs font-mono text-[#D4AF37] font-semibold">
                          0{s.step}. Step {s.step} of 3
                        </div>
                        <div className="text-base font-bold text-white mt-1">{s.title}</div>
                        <div className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                          {s.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Dual Benchmark Samples Showcase: Dubai + London (No Login Required) */}
          <section id="sample-analysis" className="px-4 lg:px-8 max-w-7xl mx-auto relative z-10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[#D4AF37]">Computed Benchmark Previews</div>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
                  Sample Benchmarks: Dubai &amp; London
                </h2>
              </div>
              <span className="text-xs font-mono text-amber-300">
                Computed Benchmark Example
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {SAMPLE_BENCHMARKS.map((sample) => (
                <div
                  key={sample.id}
                  className="glass-panel rounded-2xl border border-white/[0.08] p-6 space-y-5 flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-300">
                          <span className="font-semibold">{sample.label}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-400">{sample.country}</span>
                        </div>
                        <h3 className="text-xl font-bold text-white mt-1">{sample.propertyTitle}</h3>
                        <p className="text-xs font-mono text-zinc-400 mt-1 tabular-nums">
                          Price: ${sample.priceUSD.toLocaleString('en-US')} · Rent: $
                          {sample.annualRentUSD.toLocaleString('en-US')}/yr ($
                          {sample.rentUSD.toLocaleString('en-US')}/mo) · {sample.downPaymentPct}% Down ·{' '}
                          {sample.interestRatePct}% Rate
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono tabular-nums">
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">Price / Rent</div>
                        <div className="text-sm font-bold text-white mt-0.5">
                          ${sample.priceUSD.toLocaleString('en-US')} / ${sample.rentUSD.toLocaleString('en-US')}mo
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">Annual NOI</div>
                        <div className="text-base font-bold text-white mt-0.5">
                          ${sample.metrics.netOperatingIncomeUSD?.toLocaleString('en-US') ?? '—'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">Cap Rate</div>
                        <div className="text-base font-bold text-[#D4AF37] mt-0.5">
                          {sample.metrics.capRate !== null ? `${sample.metrics.capRate}%` : '—'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">Annual Cash Flow</div>
                        <div className="text-base font-bold text-emerald-400 mt-0.5">
                          ${sample.metrics.annualCashflowUSD?.toLocaleString('en-US') ?? '—'}/yr
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">DSCR</div>
                        <div className="text-base font-bold text-white mt-0.5">
                          {sample.metrics.dscrNumeric !== null ? `${sample.metrics.dscrNumeric}x` : '—'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-black/50 border border-white/[0.07]">
                        <div className="text-[10px] text-zinc-400">5-Year IRR</div>
                        <div className="text-base font-bold text-white mt-0.5">
                          {sample.metrics.irr5Yr !== null ? `${sample.metrics.irr5Yr}%` : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#D4AF37] font-semibold">
                          Benchmark Cap Avg: {sample.benchmarkAvgCapRate ?? '—'}%
                        </span>
                        <span className="text-zinc-400 truncate">
                          {sample.benchmarkSource}, {sample.benchmarkDate}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Based on verified benchmarks + your inputs. Full methodology in Terms.
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSampleCity(sample.id);
                        setIsSamplePdfPreviewOpen(false);
                        setIsSampleModalOpen(true);
                      }}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-mono text-white transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
                    >
                      <Calculator className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Inspect {sample.city} Breakdown</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSampleCity(sample.id);
                        setIsSamplePdfPreviewOpen(true);
                        setIsSampleModalOpen(true);
                      }}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/50 text-xs font-mono text-[#D4AF37] font-semibold transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{sample.city} PDF Preview</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <PropertyGrid
            properties={PROPERTY_LISTINGS}
            currentCurrency={currency}
            selectedCity={selectedCity}
            user={user}
            isPlanExpiredLocked={isUserPlanExpiredLocked(user)}
            onAnalyze={handleAnalyzeProperty}
            onOpenPricing={() => {
              const el = document.getElementById('pricing');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            onOpenDemo={(slug) => {
              setDemoSlug(slug);
              setRoute('demo');
              window.history.pushState({}, '', `/demo/${slug}`);
            }}
            onEnterpriseShowcaseLock={() => {
              setLimitModalMode('enterprise_showcase');
              setIsLimitOpen(true);
            }}
          />

          <YieldSimulator
            currentCurrency={currency}
            user={user}
            onAnalyzeSimulation={handleGoToTerminal}
            onRequireAuth={() => setIsAuthOpen(true)}
            onOpenPricing={() => {
              const el = document.getElementById('pricing');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            lang={lang}
            marketLive={marketLive}
          />

          <CrossBorderMatrix
            currentCurrency={currency}
            matrixData={matrixData}
            lastSyncedDisplay={lastSyncDisplay}
            user={user}
            onOpenPricing={() => {
              const el = document.getElementById('pricing');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            lang={lang}
          />

          <PortfolioSummary
            currentCurrency={currency}
            marketLive={marketLive}
            onExploreAssets={() => {
              const el = document.getElementById('properties');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
          />

          {/* Real Estate News Wire (6h cache, up to 12 items from Google News RSS + World Bank/FRED RSS) */}
          <section id="news" className="py-12 px-4 lg:px-8 max-w-7xl mx-auto relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-6 gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4AF37] mb-1">
                  <Newspaper className="w-4 h-4" />
                  <span>REAL ESTATE WIRE • GOOGLE NEWS &amp; MACRO RSS (6H CACHE)</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  Global Property &amp; Macro Headlines
                </h2>
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                <span>
                  Last updated:{' '}
                  {newsLastUpdatedIso
                    ? new Date(newsLastUpdatedIso).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Syncing...'}
                </span>
                {newsStale && <span className="ml-2 text-amber-300">(Cached feed)</span>}
              </div>
            </div>

            {newsArticles.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {newsArticles.slice(0, 12).map((article, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSelectedNewsArticle(article)}
                    className="glass-panel p-5 border border-white/[0.08] hover:border-[#D4AF37]/50 transition flex flex-col justify-between gap-3 group text-left cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#D4AF37]">
                        <span className="uppercase font-bold truncate">
                          {article.source}
                          {article.category ? ` • ${article.category}` : ''}
                        </span>
                        {article.city && (
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#D4AF37] shrink-0">
                            {article.city}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-white group-hover:text-[#D4AF37] transition line-clamp-2 leading-snug">
                        {article.title}
                      </h3>
                      {article.summary && (
                        <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                          {article.summary}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 pt-1">
                      <span className="truncate">{article.pubDate}</span>
                      <span className="text-[#D4AF37] font-semibold shrink-0">Read in App &rarr;</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="glass-panel p-6 border border-white/[0.08] text-xs font-mono text-zinc-400">
                RSS headlines are refreshing from Google News &amp; World Bank / FRED feeds.
              </div>
            )}

            {/* In-App News Reader Modal */}
            {selectedNewsArticle && (
              <div
                role="dialog"
                aria-modal="true"
                className="fixed inset-0 z-50 bg-[#0A0A0A] flex items-center justify-center p-4 overflow-y-auto"
                onClick={() => setSelectedNewsArticle(null)}
              >
                <div
                  className="glass-panel max-w-2xl w-full p-6 sm:p-8 border border-[#D4AF37]/40 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#D4AF37]">
                        <span className="uppercase font-bold">{selectedNewsArticle.source}</span>
                        {selectedNewsArticle.category && (
                          <span className="text-zinc-400">&bull; {selectedNewsArticle.category}</span>
                        )}
                        {selectedNewsArticle.city && (
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#D4AF37] font-bold">
                            {selectedNewsArticle.city}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                        {selectedNewsArticle.title}
                      </h3>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Published: {selectedNewsArticle.pubDate} &bull; Last updated:{' '}
                        {newsLastUpdatedIso
                          ? new Date(newsLastUpdatedIso).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Synced'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNewsArticle(null)}
                      aria-label="Close news brief"
                      className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="text-sm text-zinc-200 leading-relaxed whitespace-pre-line">
                    {selectedNewsArticle.summary || selectedNewsArticle.title}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
                    <span className="text-[10px] font-mono text-zinc-500">
                      DARZONIQ In-App Briefing (7-day rolling filter)
                    </span>
                    <div className="flex items-center gap-2.5">
                      {selectedNewsArticle.link && /^https?:\/\//i.test(selectedNewsArticle.link) && (
                        <a
                          href={selectedNewsArticle.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono text-zinc-200 transition"
                        >
                          <span>External Source</span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedNewsArticle(null)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black text-xs font-mono font-bold cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* What You Get: All 10 Features Rendered Dynamically from lib/plans.ts FEATURES */}
          <section id="features" className="px-4 lg:px-8 max-w-7xl mx-auto relative z-10 py-6">
            <div className="mb-6">
              <div className="text-xs font-mono text-[#D4AF37]">
                {lang === 'ar' ? '10 قدرات أساسية في المحطة' : '10 Core Terminal Capabilities'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
                {lang === 'ar'
                  ? 'مصممة للتقييم العقاري الشفاف والموثّق'
                  : 'Built for Transparent Property Underwriting'}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-5">
              {FEATURES.map((feat, idx) => (
                <a
                  key={feat.id}
                  href={feat.href}
                  className="relative bg-[#09090D] border border-white/[0.08] hover:border-[#D4AF37]/50 rounded-2xl p-5 sm:p-6 transition-all duration-300 flex flex-col justify-between gap-4 group overflow-hidden shadow-lg hover:shadow-[0_8px_30px_rgba(212,175,55,0.08)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#D4AF37] text-xs font-bold tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                          {feat.tierLabel}
                        </span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#D4AF37] group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-white group-hover:text-[#D4AF37] transition-colors leading-snug">
                      {feat.title}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                  <div className="pt-2 flex items-center justify-between text-[11px] font-mono text-zinc-500 group-hover:text-[#D4AF37] transition-colors">
                    <span>{lang === 'ar' ? 'عرض في المحطة' : 'Inspect Module'}</span>
                    <span className="text-xs">→</span>
                  </div>
                </a>
              ))}
            </div>
          </section>

          <PricingSection
            currentCurrency={currency}
            config={config}
            pricingData={pricingData}
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
            onTestUnlock={handleAdminTestUnlock}
            onGoToTerminal={handleGoToTerminal}
            onOpenLegal={navigateLegal}
            lang={lang}
          />

          <HomepageFeedbackSection userEmail={user?.email} lang={lang} />

          {/* 6-Question FAQ */}
          <section id="faq" className="px-4 lg:px-8 max-w-4xl mx-auto relative z-10 py-6">
            <div className="text-center mb-8 space-y-2">
              <div className="text-xs font-mono text-[#D4AF37]">
                {lang === 'ar' ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {lang === 'ar' ? 'الأسعار، الخصوصية والمنهجية' : 'Pricing, Privacy & Methodology'}
              </h2>
            </div>

            <div className="space-y-3">
              {getLandingFaqItems(pricingData).map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={item.question}
                    className="glass-panel rounded-2xl border border-white/[0.08] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.02] transition"
                    >
                      <span className="text-sm sm:text-base font-semibold text-white">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#D4AF37] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-xs sm:text-sm text-zinc-300 leading-relaxed border-t border-white/[0.06] pt-3">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </main>

        {renderLegalFooter()}
      </div>

      {/* Dual Sample Analysis Modal (Accessible Without Login) */}
      {isSampleModalOpen && (() => {
        const activeSample =
          SAMPLE_BENCHMARKS.find((s) => s.id === activeSampleCity) || SAMPLE_BENCHMARKS[0];
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-[#0A0A0A] flex items-center justify-center p-4 overflow-y-auto"
          >
            <div className="max-w-3xl w-full glass-panel rounded-2xl border border-[#D4AF37]/40 p-6 sm:p-8 space-y-5 my-8 relative max-h-[92vh] overflow-y-auto">
              <div className="flex flex-wrap items-center gap-2 pb-1">
                {SAMPLE_BENCHMARKS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSampleCity(s.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                      activeSample.id === s.id
                        ? 'bg-[#D4AF37] text-black'
                        : 'bg-white/[0.05] text-zinc-300 hover:text-white border border-white/10'
                    }`}
                  >
                    {s.city} Benchmark
                  </button>
                ))}
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-300">
                    <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span className="font-bold">Benchmark Preview</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-zinc-400">No login required</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    {activeSample.propertyTitle}
                  </h3>
                  <p className="text-xs font-mono text-zinc-400 mt-1 tabular-nums">
                    City: {activeSample.city} · Price: $
                    {activeSample.priceUSD.toLocaleString('en-US')} · Rent: $
                    {activeSample.annualRentUSD.toLocaleString('en-US')}/year ($
                    {activeSample.rentUSD.toLocaleString('en-US')}/mo)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsSampleModalOpen(false);
                    setIsSamplePdfPreviewOpen(false);
                  }}
                  className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
                  aria-label="Close sample analysis"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">Annual NOI</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    ${activeSample.metrics.netOperatingIncomeUSD?.toLocaleString('en-US') ?? '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">Cap Rate</div>
                  <div className="text-lg font-bold text-[#D4AF37] mt-0.5">
                    {activeSample.metrics.capRate !== null ? `${activeSample.metrics.capRate}%` : '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">Annual Cash Flow</div>
                  <div className="text-lg font-bold text-emerald-400 mt-0.5">
                    ${activeSample.metrics.annualCashflowUSD?.toLocaleString('en-US') ?? '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">DSCR</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {activeSample.metrics.dscrNumeric !== null ? `${activeSample.metrics.dscrNumeric}x` : '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">5-Year IRR</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {activeSample.metrics.irr5Yr !== null ? `${activeSample.metrics.irr5Yr}%` : '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                  <div className="text-[11px] text-zinc-400">Cash-on-Cash</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {activeSample.metrics.cashOnCash !== null ? `${activeSample.metrics.cashOnCash}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="text-xs font-mono text-[#D4AF37] font-semibold">
                  {activeSample.label} Summary · Benchmark Avg Cap: {activeSample.benchmarkAvgCapRate ?? '—'}%
                </div>
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                  This {activeSample.city} benchmark (${activeSample.priceUSD.toLocaleString('en-US')} acquisition, ${activeSample.annualRentUSD.toLocaleString('en-US')}/year rent) yields a {activeSample.metrics.capRate}% unlevered Cap Rate, ${activeSample.metrics.netOperatingIncomeUSD?.toLocaleString('en-US')} NOI, and {activeSample.metrics.dscrNumeric}x DSCR at 30% down / 5.5% interest. Source: {activeSample.benchmarkSource}, {activeSample.benchmarkDate}.
                </p>
              </div>

              {/* Toggleable Read-Only Sample PDF Preview */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setIsSamplePdfPreviewOpen((v) => !v)}
                    className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-mono text-white cursor-pointer flex items-center gap-2 min-h-[44px]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{isSamplePdfPreviewOpen ? 'Hide Sample PDF Preview' : 'Preview Sample PDF'}</span>
                  </button>
                  <span className="text-[11px] font-mono text-zinc-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-zinc-500" />
                    <span>Sample PDF download disabled — run your own analysis to export</span>
                  </span>
                </div>

                {isSamplePdfPreviewOpen && (
                  <div className="p-4 rounded-xl bg-zinc-950 border border-white/15 font-mono text-xs space-y-2 text-zinc-300">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="font-bold text-white">DARZONIQ MEMORANDUM PREVIEW · {activeSample.city.toUpperCase()} SAMPLE</span>
                      <span className="text-amber-300">SAMPLE ONLY</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 tabular-nums">
                      <div>Purchase Price: ${activeSample.priceUSD.toLocaleString('en-US')}</div>
                      <div>Annual Rent: ${activeSample.annualRentUSD.toLocaleString('en-US')}</div>
                      <div>Annual NOI: ${activeSample.metrics.netOperatingIncomeUSD?.toLocaleString('en-US')}</div>
                      <div>Cap Rate: {activeSample.metrics.capRate}%</div>
                      <div>Monthly Cash Flow: ${activeSample.metrics.monthlyCashflowUSD?.toLocaleString('en-US')}</div>
                      <div>DSCR: {activeSample.metrics.dscrNumeric}x</div>
                    </div>
                    <div className="pt-2 border-t border-white/10 text-[11px] text-zinc-400">
                      Based on verified benchmarks + your inputs. Full methodology in Terms.
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                <span className="text-[11px] font-mono text-zinc-400">
                  Computed benchmark preview · Full methodology in Terms.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsSampleModalOpen(false);
                    if (user) {
                      handleGoToTerminal();
                    } else {
                      setIsAuthOpen(true);
                    }
                  }}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono transition cursor-pointer min-h-[44px]"
                >
                  {user ? 'Analyze Your Property' : 'Start Free (3 Pieces)'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bottom Toast Announcement */}
      {config.announcement.active && showToast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-40 sm:max-w-sm rounded-2xl glass-dropdown p-4 border border-cyan-500/30 shadow-[0_15px_40px_rgba(0,0,0,0.8)] animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-bold">
                  Terminal Broadcast
                </div>
                <div className="text-xs text-white mt-0.5 font-medium">
                  {config.announcement.text}
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowToast(false)}
              className="text-zinc-500 hover:text-white transition p-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSignIn={handleSignIn}
      />

      <LimitModal
        isOpen={isLimitOpen}
        mode={limitModalMode}
        onClose={() => {
          setIsLimitOpen(false);
          setLimitModalMode('quota');
        }}
        user={user}
        config={config}
        pricingData={pricingData}
        currentCurrency={currency}
        onTestUnlock={handleAdminTestUnlock}
        onOpenPricing={handleGoToHomePricing}
        onRequestEnterpriseDemo={() => {
          handleGoToHomePricing();
          setTimeout(() => {
            window.dispatchEvent(new Event('aqari:open-enterprise-modal'));
          }, 250);
        }}
      />

      <RenewalModal
        isOpen={isRenewalOpen}
        onClose={() => setIsRenewalOpen(false)}
        user={user}
        config={config}
        pricingData={pricingData}
        currentCurrency={currency}
        onOpenLegal={navigateLegal}
        onOpenPricing={handleGoToHomePricing}
      />

      <AnalysisModal
        property={activePropertyAnalysis}
        currentCurrency={currency}
        user={user}
        onClose={() => setActivePropertyAnalysis(null)}
        onOpenUpgrade={() => setIsRenewalOpen(true)}
        onSaveAnalysis={async (prop) => {
          if (!user) {
            setIsAuthOpen(true);
            return;
          }
          const planCfg = PLANS[normalizePlanKey(user.plan)];
          const currentSaved = user.savedAnalyses || [];
          const hasMeFeatures = Array.isArray(user.features) && user.features.length > 0;
          const parsedSaveFeature = hasMeFeatures
            ? user.features!
                .map((f) => /^save\s+(\d+)$/i.exec(f.trim()))
                .find((m) => Boolean(m))
            : null;
          const effectiveSavedLimit =
            typeof user.maxSaved === 'number'
              ? user.maxSaved
              : parsedSaveFeature
              ? Number(parsedSaveFeature[1])
              : hasMeFeatures && user.features!.some((f) => /^unlimited\s+saved$/i.test(f.trim()))
              ? 400
              : planCfg.savedLimit;

          if (currentSaved.length >= effectiveSavedLimit) {
            showTempToast(
              `Save limit reached for ${user.planName || planCfg.displayName}: ${currentSaved.length}/${effectiveSavedLimit}.`,
              4000
            );
            setIsRenewalOpen(true);
            return;
          }

          const uw = calculateUnderwriting({
            priceUSD: prop.basePriceUSD,
            rentUSD: prop.baseRentMonthlyUSD,
            downPaymentPct: 30,
            interestRatePct: 5.5,
            operatingExpensePct: prop.managementPct || 10,
            vacancyRatePct: prop.vacancyPct || 0,
            hoaUSD: prop.hoaUSD || 0,
          });
          const newAnalysis = {
            id: 'saved_' + Date.now(),
            property: prop.title,
            city: prop.city,
            price: prop.basePriceUSD,
            rent: prop.baseRentMonthlyUSD,
            noi: uw.netOperatingIncomeUSD ?? prop.noiUSD,
            capRate: uw.capRate ?? prop.capRate,
            cashOnCash: uw.cashOnCash ?? 0,
            irr: uw.irr5Yr,
            dscr: uw.dscr,
            monthlyCashflow: uw.monthlyCashflowUSD ?? 0,
            riskScore: prop.tenantRiskScore,
            date: Date.now(),
            imageUrl: prop.imageUrl,
          };

          try {
            const res = await fetch('/api/app?action=save-to-portfolio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                currentSavedCount: currentSaved.length,
                analysis: newAnalysis,
              }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || data?.success === false) {
              showTempToast(
                data?.error ||
                  `Save limit reached for ${user.planName || planCfg.displayName}: ${currentSaved.length}/${effectiveSavedLimit}.`,
                4000
              );
              setIsRenewalOpen(true);
              return;
            }
            const nextList = [data?.savedItem || newAnalysis, ...currentSaved];
            handleSaveUser({
              ...user,
              savedCount: data?.saved_count ?? nextList.length,
              savedAnalyses: nextList,
            });
            showTempToast(`Saved "${prop.title}" to portfolio (${nextList.length}/${effectiveSavedLimit}).`);
          } catch {
            showTempToast('Unable to save to portfolio right now. Please try again.');
          }
        }}
      />

      {/* Admin modal removed from main app per security requirements */}

      {/* Phase 16 Read-Only Stored Analysis Snapshot Modal (Zero recalculation) */}
      {viewingHistoryItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0A0A0A] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="max-w-2xl w-full glass-panel rounded-2xl border border-[#D4AF37]/40 p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div>
                <div className="text-xs font-mono text-[#D4AF37]" dir="ltr">
                  Stored Read-Only Snapshot · {formatAnalysisDateGB(viewingHistoryItem.createdAt)}
                </div>
                <h3 className="text-xl font-bold text-white mt-1">
                  {viewingHistoryItem.propertyTitle || viewingHistoryItem.city}
                </h3>
                <div className="text-xs font-mono text-zinc-400 mt-0.5">
                  {viewingHistoryItem.city}{viewingHistoryItem.country ? `, ${viewingHistoryItem.country}` : ''} · ID: {viewingHistoryItem.id}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingHistoryItem(null)}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
                aria-label="Close analysis snapshot"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono tabular-nums">
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">Purchase Price</div>
                <div className="text-base font-bold text-white mt-0.5">
                  ${Number(viewingHistoryItem.priceUSD || 0).toLocaleString('en-US')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">Monthly Rent</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {viewingHistoryItem.rentUSD > 0
                    ? `$${Number(viewingHistoryItem.rentUSD).toLocaleString('en-US')}`
                    : 'Not recorded'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">Cap Rate</div>
                <div className="text-base font-bold text-[#D4AF37] mt-0.5">
                  {viewingHistoryItem.capRate !== null
                    ? viewingHistoryItem.capRate > 25 || viewingHistoryItem.capRate < 0
                      ? 'Check inputs'
                      : `${viewingHistoryItem.capRate}%`
                    : (viewingHistoryItem as any).capRateWarning || 'Check inputs'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">Annual NOI</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {viewingHistoryItem.noi !== null
                    ? `$${Math.round(viewingHistoryItem.noi).toLocaleString('en-US')}`
                    : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">Cash-on-Cash</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {viewingHistoryItem.cashOnCash !== null ? `${viewingHistoryItem.cashOnCash}%` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-black/60 border border-white/10">
                <div className="text-[11px] text-zinc-400">DSCR / 5Y IRR</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {viewingHistoryItem.dscr || '—'} / {viewingHistoryItem.irr5Yr !== null ? `${viewingHistoryItem.irr5Yr}%` : '—'}
                </div>
              </div>
            </div>

            {viewingHistoryItem.aiAnalysis?.summary && (
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="text-xs font-mono text-[#D4AF37] font-semibold">
                  Saved AI Summary ({viewingHistoryItem.aiAnalysis?.confidence || 'Stored'})
                </div>
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                  {String(viewingHistoryItem.aiAnalysis.summary)}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
              <span className="text-[11px] font-mono text-zinc-400">
                Based on verified benchmarks + your inputs. Full methodology in Terms.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exportingHistoryId === viewingHistoryItem.id}
                  onClick={() => {
                    setExportingHistoryId(viewingHistoryItem.id);
                    void exportAnalysisPdfFromServer(viewingHistoryItem.id)
                      .then(() => showTempToast('PDF exported from server.', 3500))
                      .catch((err) => showTempToast(err?.message || 'PDF export unavailable.', 4500))
                      .finally(() => setExportingHistoryId(null));
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono cursor-pointer min-h-[44px] disabled:opacity-60"
                >
                  {exportingHistoryId === viewingHistoryItem.id
                    ? 'Exporting...'
                    : 'Export PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Phase 16 Feedback / Report Issue Modal */}
      {isFeedbackModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0A0A0A] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="max-w-lg w-full glass-panel rounded-2xl border border-[#D4AF37]/40 p-6 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight">
                  Feedback / Report Issue
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Send feedback privately to DARZONIQ Support (max 5 submissions/day).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFeedbackModalOpen(false)}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
                aria-label="Close feedback modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFeedbackError(null);
                setFeedbackSuccess(null);
                const cleanMsg = feedbackMessage.trim();
                if (!cleanMsg) {
                  setFeedbackError('Please enter a brief description.');
                  return;
                }
                if (cleanMsg.length > 500) {
                  setFeedbackError('Message must be 500 characters or fewer.');
                  return;
                }
                setFeedbackSubmitting(true);
                try {
                  const res = await fetch('/api/app?action=submitFeedback', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                      type: feedbackType,
                      message: cleanMsg,
                      analysisId: feedbackAnalysisId.trim() || undefined,
                    }),
                  });
                  const json = await res.json().catch(() => null);
                  if (!res.ok || !json?.success) {
                    setFeedbackError(json?.error || `Unable to submit feedback (${res.status}).`);
                  } else {
                    setFeedbackSuccess('Thank you! Your feedback has been recorded for review.');
                    setFeedbackMessage('');
                    setFeedbackAnalysisId('');
                  }
                } catch {
                  setFeedbackError('Network error submitting feedback. Please try again.');
                } finally {
                  setFeedbackSubmitting(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-mono text-zinc-300 mb-1.5">
                  Type
                </label>
                <select
                  value={feedbackType}
                  onChange={(e) => setFeedbackType(e.target.value as FeedbackCategory)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#D4AF37] min-h-[44px]"
                >
                  <option value="Bug">Bug</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Wrong Calculation">Wrong Calculation</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-mono text-zinc-300">
                    Message
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400">
                    {feedbackMessage.length} / 500
                  </span>
                </div>
                <textarea
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value.slice(0, 500))}
                  maxLength={500}
                  rows={4}
                  required
                  placeholder="Describe the issue, wrong figure, or feature idea..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-zinc-300 mb-1.5">
                  Related Analysis ID (optional)
                </label>
                <input
                  type="text"
                  value={feedbackAnalysisId}
                  onChange={(e) => setFeedbackAnalysisId(e.target.value)}
                  placeholder="e.g. ana_123456"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-base sm:text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37] min-h-[44px]"
                />
              </div>

              {feedbackError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-200">
                  {feedbackError}
                </div>
              )}

              {feedbackSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs font-mono text-emerald-200">
                  {feedbackSuccess}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFeedbackModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-xs font-mono text-zinc-200 cursor-pointer min-h-[44px]"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={feedbackSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:brightness-110 disabled:opacity-60 text-black font-bold text-xs font-mono cursor-pointer min-h-[44px]"
                >
                  {feedbackSubmitting ? 'Sending...' : 'Submit Feedback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CookieConsentBanner lang={lang} onOpenPrivacy={() => navigateLegal('privacy')} />
      <IOSInstallBanner lang={lang} />
    </>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
