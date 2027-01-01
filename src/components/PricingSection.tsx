import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CurrencyCode, RemoteConfig, User, BillingPeriod } from '../types';
import {
  PLANS,
  PricingPublicPayload,
  PlanKey,
  DEFAULT_LAUNCH_BADGE,
  EXTRA_CREDIT_PACKS,
  CREDIT_COSTS,
  DEFAULT_LAUNCH_END_DATE_MS,
  findPlanPricing,
  getShortPlanLabel,
  getBillingPlanTerms,
  getUserExtraPiecesBalance,
  isUserPlanExpiredLocked,
  normalizeBillingPeriod,
} from '../../lib/plans';
import { formatPrice } from '../utils/formatters';
import {
  getPaddleEnvironment,
  formatPaddleDateMMDDYYYY,
  openPaddleCheckout,
  openPaddleCreditPackCheckout,
  CreditPackId,
  PADDLE_PRO_SUCCESS_MESSAGE,
} from '../utils/paddleClient';
import {
  Check,
  CheckCircle2,
  Sparkles,
  Zap,
  ShieldCheck,
  Building2,
  Crown,
  ArrowRight,
  Loader2,
  AlertCircle,
  CreditCard,
  Lock,
  Clock,
  Flame,
  Coins,
  Briefcase,
  X,
  Copy,
  Phone,
  Mail,
  MessageSquare,
} from 'lucide-react';

interface PricingSectionProps {
  currentCurrency: CurrencyCode;
  config: RemoteConfig;
  pricingData?: PricingPublicPayload | null;
  user: User | null;
  onOpenAuth: () => void;
  onTestUnlock?: (plan: 'starter' | 'pro' | 'enterprise') => void;
  onGoToTerminal?: () => void;
  onOpenLegal?: (page: 'terms' | 'privacy' | 'refund' | 'disclaimer') => void;
  isStandalonePage?: boolean;
  lang?: 'en' | 'ar';
}

type PaidTierCardKey = 'starter' | 'pro' | 'enterprise';

export const PricingSection: React.FC<PricingSectionProps> = ({
  currentCurrency,
  pricingData: externalPricing,
  user,
  onOpenAuth,
  onGoToTerminal,
  onOpenLegal,
  isStandalonePage = false,
  lang = 'en',
}) => {
  const isAr = lang === 'ar';
  const [livePricing, setLivePricing] = useState<PricingPublicPayload | null>(externalPricing || null);
  const [periodByPlan, setPeriodByPlan] = useState<Record<PaidTierCardKey, BillingPeriod>>({
    starter: 'monthly',
    pro: 'monthly',
    enterprise: 'monthly',
  });
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [loadingPackId, setLoadingPackId] = useState<CreditPackId | null>(null);
  const [lastFailedChoice, setLastFailedChoice] = useState<{
    plan: 'starter' | 'pro' | 'enterprise' | 'institutional';
    period: BillingPeriod;
  } | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [refundAccepted, setRefundAccepted] = useState<boolean>(false);
  const [highlightPolicy, setHighlightPolicy] = useState<boolean>(false);

  // Enterprise Contract Inquiry Modal State
  const [showEnterpriseModal, setShowEnterpriseModal] = useState<boolean>(false);
  const [entCompany, setEntCompany] = useState<string>('');
  const [entEmail, setEntEmail] = useState<string>('');
  const [entSeats, setEntSeats] = useState<string>('50');
  const [entAssets, setEntAssets] = useState<string>('1000');
  const [entNotes, setEntNotes] = useState<string>('');
  const [entSubmitting, setEntSubmitting] = useState<boolean>(false);
  const [entSuccessMsg, setEntSuccessMsg] = useState<string | null>(null);
  const [copiedDeskEmail, setCopiedDeskEmail] = useState<boolean>(false);

  const sanitizeEnglishDigitsOnly = (raw: string) =>
    raw
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[^0-9]/g, '');

  const isTestMode = getPaddleEnvironment() === 'sandbox';

  useEffect(() => {
    if (externalPricing) {
      setLivePricing(externalPricing);
    }
  }, [externalPricing]);

  const refreshPricing = async () => {
    try {
      const res = await fetch(`/api/app?action=pricing&t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data: PricingPublicPayload = await res.json();
        setLivePricing(data);
      }
    } catch {
      // Fall back gracefully if offline
    }
  };

  useEffect(() => {
    refreshPricing();
    const onUpdated = () => refreshPricing();
    const onFocus = () => refreshPricing();
    const onOpenEnterprise = () => setShowEnterpriseModal(true);
    window.addEventListener('aqari:pricing-updated', onUpdated);
    window.addEventListener('focus', onFocus);
    window.addEventListener('aqari:open-enterprise-modal', onOpenEnterprise);
    return () => {
      window.removeEventListener('aqari:pricing-updated', onUpdated);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('aqari:open-enterprise-modal', onOpenEnterprise);
    };
  }, []);

  useEffect(() => {
    if (!showEnterpriseModal || typeof document === 'undefined') return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [showEnterpriseModal]);

  const showError = (msg: string, keepOpen = false) => {
    setInfoToast(null);
    setErrorToast(msg);
    if (!keepOpen) {
      setTimeout(() => setErrorToast(null), 6500);
    }
  };

  const showInfo = (msg: string) => {
    setErrorToast(null);
    setInfoToast(msg);
    setTimeout(() => setInfoToast(null), 7000);
  };

  const showSuccess = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 8000);
  };

  const launchActive = livePricing?.launchDiscountActive ?? true;
  const launchBadgeText = livePricing?.launchBadgeText || DEFAULT_LAUNCH_BADGE;
  const daysRemaining = livePricing?.daysRemaining ?? 7;
  const launchEndsAt = livePricing?.launchEndsAt || DEFAULT_LAUNCH_END_DATE_MS;
  const launchEndDateStr = new Date(launchEndsAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const currentPlanKey: PlanKey | null = user
    ? user.plan === 'starter' ||
      user.plan === 'pro' ||
      user.plan === 'enterprise' ||
      user.plan === 'institutional' ||
      user.plan === 'free'
      ? user.plan
      : 'free'
    : null;
  const expiryMs = user?.subscriptionEndsAt ?? user?.subscriptionExpiry ?? null;
  const isPaidPlanExpired = Boolean(
    user &&
      currentPlanKey &&
      currentPlanKey !== 'free' &&
      (user.subscriptionStatus === 'expired' ||
        user.packageExpired ||
        (expiryMs !== null && Date.now() >= expiryMs))
  );
  const hasActivePaidPlan = Boolean(
    user && currentPlanKey && currentPlanKey !== 'free' && !isPaidPlanExpired
  );
  const activePeriod: BillingPeriod = normalizeBillingPeriod(
    user?.period ??
      user?.billingPeriod ??
      (expiryMs &&
      user?.subscriptionStartAt &&
      expiryMs - user.subscriptionStartAt >= 180 * 24 * 60 * 60 * 1000
        ? 'yearly'
        : 'monthly')
  );
  const activeUntilMMDD =
    user?.expiryDateFormatted || (expiryMs ? formatPaddleDateMMDDYYYY(expiryMs) : '');
  const extraPiecesBalance = getUserExtraPiecesBalance(user);
  const isPlanExpiredLocked = isUserPlanExpiredLocked(user);

  const handleBuyExtraPack = async (packId: CreditPackId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!refundAccepted) {
      setHighlightPolicy(true);
      showError('Please agree to the "7-Day Refund & Issue Policy" checkbox below before checkout.');
      setTimeout(() => setHighlightPolicy(false), 3000);
      return;
    }

    const acceptedAt = new Date().toISOString();
    setLoadingPackId(packId);
    setErrorToast(null);
    setInfoToast(null);
    setSuccessToast(null);

    try {
      await openPaddleCreditPackCheckout({
        packId,
        email: user.email,
        userId: user.id || user.googleId,
        refundAcceptedAt: acceptedAt,
        onVerified: (verifyData) => {
          setLoadingPackId(null);
          showSuccess(verifyData?.message || 'Standalone Extra Pieces activated! Never expires.');
        },
        onError: (msg) => {
          setLoadingPackId(null);
          const safeMsg = msg || 'Checkout unavailable, please try again in 1 minute';
          if (/coming soon|extra_pieces_not_configured|not configured/i.test(safeMsg)) {
            showInfo('Extra Pieces coming soon - Contact Support');
            return;
          }
          showError(safeMsg, true);
          if (/authentication required|sign in/i.test(safeMsg)) {
            onOpenAuth();
          }
        },
        onClose: () => {
          setLoadingPackId(null);
        },
      });
    } catch (err: any) {
      setLoadingPackId(null);
      const safeMsg = String(err?.message || '') || 'Checkout unavailable, please try again in 1 minute';
      if (
        err?.code === 'EXTRA_PIECES_NOT_CONFIGURED' ||
        /coming soon|extra_pieces_not_configured|not configured/i.test(safeMsg)
      ) {
        showInfo('Extra Pieces coming soon - Contact Support');
        return;
      }
      showError(safeMsg, true);
      if (/authentication required|sign in/i.test(safeMsg)) {
        onOpenAuth();
      }
    }
  };

  const handlePayPaddle = async (
    planId: 'starter' | 'pro' | 'enterprise' | 'institutional',
    period: BillingPeriod = 'monthly'
  ) => {
    if (planId === 'institutional') {
      setShowEnterpriseModal(true);
      return;
    }

    if (!user) {
      onOpenAuth();
      return;
    }

    if (hasActivePaidPlan && currentPlanKey === planId && activePeriod === period) {
      setLastFailedChoice(null);
      showError(
        `You already own ${getShortPlanLabel(planId)} until ${activeUntilMMDD || 'expiry'}. You can buy a different plan to switch, or wait until expiry.`
      );
      return;
    }

    if (hasActivePaidPlan && currentPlanKey === planId && activePeriod === 'yearly' && period === 'monthly') {
      setLastFailedChoice(null);
      showError(
        `You already own ${getShortPlanLabel(planId)} Yearly until ${activeUntilMMDD || 'expiry'}. You can upgrade to a higher tier or wait until expiry.`
      );
      return;
    }

    if (!refundAccepted) {
      setLastFailedChoice(null);
      setHighlightPolicy(true);
      showError('Please agree to the "7-Day Refund & Issue Policy" checkbox below before checkout.');
      setTimeout(() => setHighlightPolicy(false), 3000);
      return;
    }

    const acceptedAt = new Date().toISOString();
    setLoadingPlan(planId);
    setLastFailedChoice(null);
    setErrorToast(null);
    setSuccessToast(null);

    try {
      await openPaddleCheckout({
        plan: planId,
        period,
        email: user.email,
        userId: user.id || user.googleId,
        refundAcceptedAt: acceptedAt,
        onVerified: (verifyData) => {
          setLoadingPlan(null);
          setLastFailedChoice(null);
          showSuccess(verifyData?.message || PADDLE_PRO_SUCCESS_MESSAGE);
        },
        onError: (msg) => {
          console.error('[Paddle] Checkout failed in PricingSection:', msg);
          setLoadingPlan(null);
          const safeMsg = msg || 'Checkout unavailable, please try again in 1 minute';
          if (/not configured|paddle_config_error|coming soon|missing paddle config/i.test(safeMsg)) {
            setLastFailedChoice(null);
            showInfo(isAr ? 'غير متاح حالياً - تواصل مع الدعم' : 'Coming soon - Contact Support');
            return;
          }
          setLastFailedChoice({ plan: planId, period });
          showError(safeMsg, true);
          if (/authentication required|sign in/i.test(safeMsg)) {
            onOpenAuth();
          }
        },
        onClose: () => {
          setLoadingPlan(null);
        },
      });
    } catch (err: any) {
      console.error('[Paddle] Checkout exception in PricingSection:', err);
      setLoadingPlan(null);
      const rawMsg = String(err?.message || '');
      const safeMsg = rawMsg || 'Checkout unavailable, please try again in 1 minute';
      if (
        err?.code === 'PADDLE_CONFIG_ERROR' ||
        /not configured|paddle_config_error|coming soon|missing paddle config/i.test(safeMsg)
      ) {
        setLastFailedChoice(null);
        showInfo(isAr ? 'غير متاح حالياً - تواصل مع الدعم' : 'Coming soon - Contact Support');
        return;
      }
      setLastFailedChoice({ plan: planId, period });
      showError(safeMsg, true);
      if (/authentication required|sign in/i.test(safeMsg)) {
        onOpenAuth();
      }
    }
  };

  const handleChoosePlan = async (planId: PlanKey, period: BillingPeriod = 'monthly') => {
    if (planId === 'free') {
      await handlePayPaddle('starter', periodByPlan.starter);
      return;
    }

    if (planId === 'institutional') {
      setShowEnterpriseModal(true);
      return;
    }

    await handlePayPaddle(planId, period);
  };

  const handleSubmitEnterpriseInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntSuccessMsg(null);
    if (!entCompany.trim() || !entEmail.trim()) {
      showError('Please enter your Organization / Company Name and Corporate Email.');
      return;
    }
    setEntSubmitting(true);
    try {
      const res = await fetch('/api/app?action=enterprise-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: entCompany.trim(),
          email: entEmail.trim(),
          seats: Number(sanitizeEnglishDigitsOnly(entSeats) || 50),
          assetsCount: Number(sanitizeEnglishDigitsOnly(entAssets) || 1000),
          notes: entNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showError(data?.error || 'Unable to submit enterprise request.');
        return;
      }
      const confirmText = 'Request sent. We will contact you within 24h at your Corporate Email.';
      setEntSuccessMsg(confirmText);
      showSuccess(confirmText);
      setEntNotes('');
    } catch (err: any) {
      showError(err?.message || 'Network error submitting enterprise request.');
    } finally {
      setEntSubmitting(false);
    }
  };

  const getTierData = (key: PlanKey, period: BillingPeriod = 'monthly') => {
    const dyn = findPlanPricing(livePricing, key);
    const fallback = PLANS[key];
    const terms = getBillingPlanTerms(key, period, livePricing);
    const features = dyn ? dyn.features : fallback.features;
    return {
      originalPrice: terms.regularPrice,
      activePrice: key === 'free' ? 0 : terms.price,
      analysesLimit: terms.analyses,
      days: terms.days,
      features,
    };
  };

  const free = getTierData('free', 'monthly');
  const starterPeriod = periodByPlan.starter;
  const proPeriod = periodByPlan.pro;
  const sovereignPeriod = periodByPlan.enterprise;

  const starter = getTierData('starter', starterPeriod);
  const pro = getTierData('pro', proPeriod);
  const enterprise = getTierData('enterprise', sovereignPeriod);
  const institutional = getTierData('institutional', 'monthly');

  const isPlanPriceAvailable = (tierId: PaidTierCardKey, cardPeriod: BillingPeriod): boolean => {
    const dyn = findPlanPricing(livePricing, tierId);
    if (!dyn) return true;
    return cardPeriod === 'yearly' ? dyn.yearlyAvailable !== false : dyn.monthlyAvailable !== false;
  };

  const isPaidTierDisabled = (tierId: PaidTierCardKey, cardPeriod: BillingPeriod): boolean => {
    if (!isPlanPriceAvailable(tierId, cardPeriod)) return true;
    if (!hasActivePaidPlan || currentPlanKey !== tierId) return false;
    if (activePeriod === cardPeriod) return true;
    if (activePeriod === 'yearly' && cardPeriod === 'monthly') return true;
    return false;
  };

  const getPaidTierCtaLabel = (
    tierId: PaidTierCardKey,
    shortName: string,
    cardPeriod: BillingPeriod,
    activePrice: number
  ): string => {
    if (!isPlanPriceAvailable(tierId, cardPeriod)) {
      return isAr ? 'قريباً' : 'Coming soon';
    }
    const priceLabel = formatPrice(activePrice, currentCurrency);
    const periodSuffix = cardPeriod === 'yearly' ? ' Yearly' : '';
    if (hasActivePaidPlan && currentPlanKey === tierId) {
      if (activePeriod === cardPeriod) {
        return activeUntilMMDD
          ? `Current Plan - Active until ${activeUntilMMDD}`
          : 'Current Plan';
      }
      if (activePeriod === 'monthly' && cardPeriod === 'yearly') {
        return `Upgrade to Yearly (${priceLabel})`;
      }
      return 'Yearly Active';
    }
    if (hasActivePaidPlan) {
      return `Switch to ${shortName}${periodSuffix} (${priceLabel})`;
    }
    return `Buy ${shortName}${periodSuffix} (${priceLabel})`;
  };

  const tiers: Array<{
    id: PlanKey;
    name: string;
    subtitle: string;
    badge?: string;
    selectedPeriod?: BillingPeriod;
    originalPrice: number;
    activePrice: number;
    days: number;
    popular?: boolean;
    highValue?: boolean;
    contractOnly?: boolean;
    analysesLimitText: string;
    yearlyBannerText?: string;
    icon: React.ReactNode;
    features: string[];
    ctaLabel: string;
    disabled?: boolean;
  }> = [
    {
      id: 'free',
      name: 'FREE',
      subtitle: 'Full underwriting taste (NOI, Cap Rate, Cash Flow, DSCR, IRR)',
      originalPrice: free.originalPrice,
      activePrice: 0,
      days: 30,
      analysesLimitText: `${free.analysesLimit} Pieces Total (Never expires)`,
      icon: <Building2 className="w-5 h-5 text-zinc-400" />,
      features: free.features,
      ctaLabel: hasActivePaidPlan ? 'Active Paid Plan' : 'Upgrade to remove watermark',
      disabled: Boolean(hasActivePaidPlan),
    },
    {
      id: 'starter',
      name: 'STARTER',
      subtitle: 'Individual cross-border investors',
      selectedPeriod: starterPeriod,
      originalPrice: starter.originalPrice,
      activePrice: starter.activePrice,
      days: starter.days,
      analysesLimitText: `${starter.analysesLimit.toLocaleString('en-US')} Pieces / ${starter.days} days`,
      yearlyBannerText:
        starterPeriod === 'yearly'
          ? `Save 2 months - ${formatPrice(starter.activePrice, currentCurrency)} for ${starter.days} days`
          : undefined,
      icon: <Building2 className="w-5 h-5 text-zinc-300" />,
      features: starter.features,
      ctaLabel: getPaidTierCtaLabel('starter', 'STARTER', starterPeriod, starter.activePrice),
      disabled: isPaidTierDisabled('starter', starterPeriod),
    },
    {
      id: 'pro',
      name: 'PROFESSIONAL',
      subtitle: 'Brokers, syndicators & family offices',
      badge: 'MAIN MARKETING PLAN',
      selectedPeriod: proPeriod,
      originalPrice: pro.originalPrice,
      activePrice: pro.activePrice,
      days: pro.days,
      popular: true,
      analysesLimitText: `${pro.analysesLimit.toLocaleString('en-US')} Pieces / ${pro.days} days`,
      yearlyBannerText:
        proPeriod === 'yearly'
          ? `Save 2 months - ${formatPrice(pro.activePrice, currentCurrency)} for ${pro.days} days`
          : undefined,
      icon: <Zap className="w-5 h-5 text-[#D4AF37]" />,
      features: pro.features,
      ctaLabel: getPaidTierCtaLabel('pro', 'PRO', proPeriod, pro.activePrice),
      disabled: isPaidTierDisabled('pro', proPeriod),
    },
    {
      id: 'enterprise',
      name: 'SOVEREIGN',
      subtitle: 'Funds, REITs & institutional desks',
      badge: 'HIGHEST INSTITUTIONAL VALUE',
      highValue: true,
      selectedPeriod: sovereignPeriod,
      originalPrice: enterprise.originalPrice,
      activePrice: enterprise.activePrice,
      days: enterprise.days,
      analysesLimitText: `${enterprise.analysesLimit.toLocaleString('en-US')} Pieces / ${enterprise.days} days`,
      yearlyBannerText:
        sovereignPeriod === 'yearly'
          ? `Save 2 months - ${formatPrice(enterprise.activePrice, currentCurrency)} for ${enterprise.days} days`
          : undefined,
      icon: <Crown className="w-5 h-5 text-purple-400" />,
      features: enterprise.features,
      ctaLabel: getPaidTierCtaLabel('enterprise', 'SOVEREIGN', sovereignPeriod, enterprise.activePrice),
      disabled: isPaidTierDisabled('enterprise', sovereignPeriod),
    },
    {
      id: 'institutional',
      name: 'ENTERPRISE',
      subtitle: 'Custom SLA & contract pricing',
      badge: 'CONTRACT ONLY',
      contractOnly: true,
      originalPrice: 0,
      activePrice: 0,
      days: 360,
      analysesLimitText: 'Custom limits per contract',
      icon: <Briefcase className="w-5 h-5 text-sky-400" />,
      features: institutional.features,
      ctaLabel: 'Contact via Email / Messages',
      disabled: false,
    },
  ];

  return (
    <section
      id="pricing"
      className={`py-16 px-4 lg:px-6 max-w-[1440px] mx-auto relative z-10 ${isStandalonePage ? 'pt-24' : ''}`}
    >
      {isTestMode && (
        <div className="mb-6 mx-auto max-w-xl p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs font-mono flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
          <CreditCard className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-bold">TEST MODE - No real money - Test card 4242 4242 4242 4242</span>
        </div>
      )}

      {successToast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 p-4 rounded-xl bg-emerald-950/95 border border-emerald-500 text-white text-xs font-mono flex items-center gap-3 shadow-2xl animate-in slide-in-from-bottom-4 duration-200 sm:max-w-md">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="font-bold flex-1">{successToast}</span>
          <button
            onClick={() => setSuccessToast(null)}
            className="text-zinc-400 hover:text-white ml-2 text-sm font-bold min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            ×
          </button>
        </div>
      )}

      {infoToast && (
        <div
          role="status"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 p-4 rounded-xl bg-amber-950/95 border border-[#D4AF37]/60 text-amber-100 text-xs font-mono flex items-center gap-3 shadow-2xl animate-in slide-in-from-bottom-4 duration-200 sm:max-w-md"
        >
          <Coins className="w-5 h-5 text-[#D4AF37] shrink-0" />
          <span className="flex-1">{infoToast}</span>
          <button
            type="button"
            onClick={() => setInfoToast(null)}
            aria-label="Dismiss notice"
            className="text-zinc-400 hover:text-white ml-1 text-sm font-bold min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {errorToast && (
        <div
          role="alert"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 p-4 rounded-xl bg-rose-950/95 border border-rose-500 text-white text-xs font-mono flex items-center gap-3 shadow-2xl animate-in slide-in-from-bottom-4 duration-200 sm:max-w-md"
        >
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span className="flex-1">{errorToast}</span>
          {lastFailedChoice && (
            <button
              type="button"
              onClick={() => {
                const retryTarget = lastFailedChoice;
                setErrorToast(null);
                void handlePayPaddle(retryTarget.plan, retryTarget.period);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setErrorToast(null);
              setLastFailedChoice(null);
            }}
            aria-label="Dismiss error"
            className="text-zinc-400 hover:text-white ml-1 text-sm font-bold min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Section Header */}
      <div className="text-center max-w-3xl mx-auto mb-10">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/25 text-xs font-mono text-[#D4AF37] mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {isAr
              ? 'دفع لمرة واحدة بدون تجديد تلقائي • شهري (30 يوم) أو سنوي (360 يوم)'
              : 'ONE-TIME PAYMENT, NO RENEWAL • MONTHLY (30D) OR YEARLY (360D)'}
          </span>
        </div>
        <div className="text-xs font-mono uppercase tracking-[0.2em] text-[#D4AF37] font-bold mb-1">
          DARZONIQ AI™
        </div>
        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
          {isAr ? 'باقات واضحة للمحطة التحليلية' : 'Transparent Terminal Pricing'}
        </h2>
        <div className="text-xs font-mono text-[#D4AF37]/90 mt-2">
          DARZONIQ AI™ - THE INTELLIGENT WORLD OF REAL ESTATE
        </div>
        <p className="text-zinc-400 text-sm mt-3 leading-relaxed">
          {isAr
            ? 'جميع الباقات دفع لمرة واحدة بدون تجديد (باقة 30 يوم أو 360 يوم، الكمية مقفلة على 1). Quantity is locked to 1. Multiple quantities will be refunded.'
            : 'All plans are One-time payment, no renewal (30-day Monthly or 360-day Yearly passes, zero auto-renewal). Quantity is locked to 1. Multiple quantities will be refunded.'}
        </p>

        {launchActive && (
          <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#D4AF37]/20 via-amber-500/15 to-[#D4AF37]/20 border border-[#D4AF37]/50 shadow-[0_0_30px_rgba(212,175,55,0.2)]">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-black text-[#D4AF37] uppercase tracking-wider">
              <Flame className="w-4 h-4 text-amber-400" />
              <span>{launchBadgeText}</span>
            </span>
            <span className="text-zinc-500">•</span>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-300">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                Launch ends {launchEndDateStr}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* 5-Tier Pricing Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
        {tiers.map((tier) => {
          const isPaidSelectable =
            tier.id === 'starter' || tier.id === 'pro' || tier.id === 'enterprise';
          const selectedPeriod: BillingPeriod = tier.selectedPeriod || 'monthly';
          const isCurrentPlan = Boolean(tier.disabled);
          const isLoadingThis = loadingPlan === tier.id;
          const showLaunchStrike =
            !tier.contractOnly &&
            tier.id !== 'free' &&
            tier.originalPrice > tier.activePrice &&
            (launchActive || selectedPeriod === 'yearly');

          return (
            <div
              key={tier.id}
              className={`glass-panel relative rounded-[24px] p-5 flex flex-col justify-between transition-all duration-300 ${
                tier.popular
                  ? 'border-[#D4AF37] shadow-[0_0_50px_rgba(212,175,55,0.22)] bg-white/[0.05] xl:-translate-y-2'
                  : tier.highValue
                  ? 'border-purple-500/50 bg-purple-950/10 hover:border-purple-400/70'
                  : tier.contractOnly
                  ? 'border-sky-500/40 bg-sky-950/10 hover:border-sky-400/70'
                  : 'hover:border-white/20'
              }`}
            >
              {tier.badge && (
                <div
                  className={`-top-3 left-1/2 -translate-x-1/2 absolute px-2.5 py-0.5 rounded-full text-[9px] font-mono font-black tracking-wider uppercase shadow-md flex items-center gap-1 whitespace-nowrap ${
                    tier.popular
                      ? 'bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#D4AF37] text-black'
                      : tier.highValue
                      ? 'bg-purple-500 text-white'
                      : 'bg-sky-500 text-black'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>{tier.badge}</span>
                </div>
              )}

              {isLoadingThis && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm rounded-[24px] z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[#D4AF37]" />
                  <div className="text-xs font-mono font-bold text-white">Creating Secure Checkout...</div>
                  <div className="text-[10px] font-mono text-zinc-400">One-time payment, no renewal • Qty 1</div>
                </div>
              )}

              <div>
                <div className="flex items-center gap-2.5 mb-2.5 mt-1">
                  <div className="p-2 rounded-xl bg-white/[0.04] border border-white/10 shrink-0">
                    {tier.icon}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white tracking-tight">{tier.name}</h3>
                    <p className="text-[10px] text-zinc-400 font-normal leading-tight">{tier.subtitle}</p>
                  </div>
                </div>

                {/* Per-Plan Monthly / Yearly One-Time Toggle */}
                {isPaidSelectable && (
                  <div
                    role="group"
                    aria-label={`${tier.name} billing period`}
                    className="mt-2.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/60 border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setPeriodByPlan((prev) => ({ ...prev, [tier.id as PaidTierCardKey]: 'monthly' }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                        selectedPeriod === 'monthly'
                          ? 'bg-[#D4AF37] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Monthly (30d)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPeriodByPlan((prev) => ({ ...prev, [tier.id as PaidTierCardKey]: 'yearly' }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                        selectedPeriod === 'yearly'
                          ? 'bg-emerald-400 text-black'
                          : 'text-emerald-300/80 hover:text-emerald-200'
                      }`}
                    >
                      Yearly (360d)
                    </button>
                  </div>
                )}

                {/* Price Block */}
                <div className="my-3.5 pb-3.5 border-b border-white/[0.08]">
                  {tier.contractOnly ? (
                    <>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-black font-mono text-sky-300 tracking-tight">
                          Custom Contract
                        </span>
                      </div>
                      <div className="mt-1.5 text-[10px] font-mono text-sky-200/90 leading-snug">
                        No self-serve checkout or public fee. Tailored multi-seat terms, SLA &amp; quotas arranged directly.
                      </div>
                    </>
                  ) : (
                    <>
                      {showLaunchStrike && (
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-xs font-mono text-zinc-500 line-through">
                            {formatPrice(tier.originalPrice, currentCurrency)}
                          </span>
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            {selectedPeriod === 'yearly' ? 'SAVE 2 MONTHS' : 'LAUNCH PRICE'}
                          </span>
                        </div>
                      )}

                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-black font-mono text-white tracking-tight">
                          {tier.id === 'free'
                            ? 'FREE'
                            : formatPrice(tier.activePrice, currentCurrency)}
                        </span>
                        {tier.id !== 'free' && (
                          <span className="text-[11px] font-mono text-zinc-400">
                            / {tier.days} days
                          </span>
                        )}
                      </div>

                      {tier.yearlyBannerText && (
                        <div className="mt-1.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-emerald-300 leading-snug">
                          {tier.yearlyBannerText}
                        </div>
                      )}

                      {tier.id !== 'free' && (
                        <div className="mt-1.5 text-[10px] font-mono text-amber-200/90 leading-snug">
                          <span>
                            One-time payment, no renewal • {tier.days}-day pass (Qty 1) • Launch ends {launchEndDateStr}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="text-[11px] font-mono text-[#D4AF37] mt-2 font-semibold">
                    {tier.analysesLimitText}
                  </div>
                </div>

                {/* Features List */}
                <div className="space-y-2 mb-5">
                  <div className="text-[9px] font-mono uppercase tracking-wider text-zinc-400 font-semibold">
                    Included Quotas &amp; Capabilities:
                  </div>
                  {tier.features.map((feature, i) => {
                    const lower = feature.toLowerCase();
                    const isExclusion = lower.startsWith('no ');
                    const isPaidUnlock = lower.startsWith('paid unlocks:');
                    return (
                      <div
                        key={i}
                        className={`flex items-start gap-2 text-[11px] leading-tight ${
                          isPaidUnlock
                            ? 'text-amber-300/95 font-mono text-[10px] pt-0.5'
                            : isExclusion
                            ? 'text-zinc-500 font-mono text-[10px] pt-0.5'
                            : 'text-zinc-300 font-sans'
                        }`}
                      >
                        {isPaidUnlock ? (
                          <Lock className="w-3 h-3 text-[#D4AF37] mt-0.5 shrink-0" />
                        ) : isExclusion ? (
                          <Lock className="w-3 h-3 text-zinc-600 mt-0.5 shrink-0" />
                        ) : (
                          <div className="p-0.5 rounded-full bg-emerald-500/10 text-emerald-400 mt-0.5 shrink-0">
                            <Check className="w-3 h-3" />
                          </div>
                        )}
                        <span>{feature}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  disabled={isLoadingThis || isCurrentPlan}
                  onClick={() => handleChoosePlan(tier.id, selectedPeriod)}
                  className={`w-full py-3 px-3 rounded-xl text-[11px] font-bold font-mono tracking-wider transition-all duration-300 flex items-center justify-center gap-1.5 cursor-pointer shadow-lg min-h-[44px] ${
                    isCurrentPlan
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                      : tier.popular
                      ? 'bg-gradient-to-r from-[#D4AF37] via-[#E6C65A] to-[#B8860B] hover:brightness-110 text-black font-black shadow-[0_0_20px_rgba(212,175,55,0.35)]'
                      : tier.contractOnly
                      ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/50'
                      : 'bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/10 hover:border-[#D4AF37]/50'
                  }`}
                >
                  {isLoadingThis ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-current" />
                      <span>Checkout...</span>
                    </>
                  ) : isCurrentPlan ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{tier.ctaLabel}</span>
                    </>
                  ) : (
                    <>
                      <span>{tier.ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </>
                  )}
                </button>
                {isPaidSelectable && (
                  <p className="text-[9px] font-mono text-zinc-400 text-center leading-snug">
                    One-time payment, no renewal • {tier.days} days • Qty 1 • 7-Day Refund
                  </p>
                )}
                {tier.contractOnly && (
                  <p className="text-[9px] font-mono text-sky-300/80 text-center leading-snug">
                    Contact via Email / Messages • Dedicated SLA &amp; Onboarding
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Standalone Extra Pieces Top-Up Packs (Zero Expiry, One-Time Purchase) */}
      <div className="mt-10 glass-panel rounded-[24px] p-6 border border-[#D4AF37]/30 bg-white/[0.03] space-y-5">
        {isPlanExpiredLocked && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs font-mono text-rose-200 flex items-center justify-between gap-2">
            <span className="font-bold">Plan expired - Renew to continue</span>
            <span className="text-[11px] text-zinc-300">
              Buy a 30-day / 360-day pass above or purchase standalone Extra Pieces below (no day expiry).
            </span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-[#D4AF37]">
              <Coins className="w-4 h-4" />
              <span>STANDALONE EXTRA PIECES • NEVER EXPIRE BY DAYS</span>
            </div>
            <h3 className="text-lg font-bold text-white">Need Extra Pieces Without Changing Your Plan?</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Pieces deduct by compute cost: Standard Underwriting / Deal Finder / Forecast / File Extraction / PDF Export ={' '}
              <strong className="text-white">{CREDIT_COSTS['run-analysis']} Piece</strong> • AI Due Diligence / Portfolio Optimizer / Advisor / AI Studio ={' '}
              <strong className="text-white">{CREDIT_COSTS['run-due-diligence']} Pieces</strong> • Multi-Document Due Diligence Audit ={' '}
              <strong className="text-white">{CREDIT_COSTS['due-diligence-docs']} Pieces</strong>. Standalone Extra Pieces have zero day expiry and remain active even if your main plan expires.
            </p>
            {user && (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono text-emerald-300">
                <span>Extra Pieces Balance:</span>
                <strong className="text-white">{extraPiecesBalance} Pieces</strong>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
            {EXTRA_CREDIT_PACKS.map((pack) => {
              const isLoadingPack = loadingPackId === pack.id;
              const isPackAvailable = livePricing?.availableCreditPacks?.[pack.id] !== false;
              return (
                <button
                  key={pack.id}
                  type="button"
                  disabled={loadingPackId !== null || !isPackAvailable}
                  onClick={() => void handleBuyExtraPack(pack.id)}
                  className={`w-full min-h-[44px] p-3.5 rounded-xl border text-left transition shadow-md ${
                    !isPackAvailable
                      ? 'border-white/10 bg-black/40 opacity-60 cursor-not-allowed'
                      : 'border-[#D4AF37]/40 bg-black/70 hover:bg-[#D4AF37]/15 hover:border-[#D4AF37] cursor-pointer disabled:opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-black text-white">{pack.label}</span>
                    <span
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="text-sm font-mono font-black text-[#D4AF37]"
                    >
                      {formatPrice(pack.priceUSD, currentCurrency)}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400 mt-1">
                    {pack.badge || 'Standalone • Never expires'}
                  </div>
                  <div
                    className={`text-[11px] font-mono font-bold mt-2 flex items-center justify-between gap-2 ${
                      !isPackAvailable ? 'text-zinc-400' : 'text-emerald-400'
                    }`}
                  >
                    {!isPackAvailable ? (
                      <span>{isAr ? 'قريباً' : 'Coming soon'}</span>
                    ) : isLoadingPack ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{isAr ? 'جاري الفتح...' : 'Opening...'}</span>
                      </span>
                    ) : (
                      <>
                        <span>{isAr ? `شراء ${pack.label}` : `Buy ${pack.label}`}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        {(livePricing?.availableCreditPacks?.pack_25 === false ||
          livePricing?.availableCreditPacks?.pack_100 === false ||
          livePricing?.availableCreditPacks?.pack_500 === false) && (
          <div className="text-[11px] font-mono text-zinc-400">
            Extra Pieces coming soon - Contact Support
          </div>
        )}
      </div>

      {/* Required Checkout Policy Checkbox */}
      <div
        className={`mt-8 max-w-xl mx-auto p-4 rounded-2xl border transition-all ${
          highlightPolicy
            ? 'bg-rose-950/40 border-rose-500 shadow-[0_0_25px_rgba(244,63,94,0.3)]'
            : 'bg-white/[0.03] border-white/10'
        }`}
      >
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={refundAccepted}
            onChange={(e) => {
              setRefundAccepted(e.target.checked);
              if (e.target.checked) setHighlightPolicy(false);
            }}
            className="mt-0.5 w-4 h-4 accent-[#D4AF37] rounded cursor-pointer shrink-0"
          />
          <span className="text-xs font-mono text-zinc-200 leading-relaxed">
            By purchasing, you confirm a One-time payment, no renewal (Quantity: 1) and agree to{' '}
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
              className="text-[#D4AF37] underline font-bold hover:text-amber-300 cursor-pointer"
            >
              Refund Policy
            </a>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => {
                if (onOpenLegal) onOpenLegal('terms');
                else window.location.hash = '#/terms';
              }}
              className="text-[#D4AF37] underline hover:text-amber-300 cursor-pointer"
            >
              Terms of Service
            </button>
            .
          </span>
        </label>
      </div>

      {/* Trust & Honesty Footer */}
      <div className="mt-8 text-center text-xs text-zinc-400 font-mono flex flex-wrap items-center justify-center gap-4">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Secure Paddle 256-Bit SSL Checkout</span>
        </span>
        <span className="text-zinc-600">•</span>
        <span>Quantity is locked to 1. Multiple quantities will be refunded.</span>
        <span className="text-zinc-600">•</span>
        <span>Cited Benchmark Sources Only (No live exchange claims or legal/tax guarantees)</span>
      </div>

      {/* Dedicated Fullscreen Enterprise / Custom Package Page (Portal — zero homepage bleed) */}
      {showEnterpriseModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="DARZONIQ Enterprise Contract Desk"
            className="fixed inset-0 z-[9999] w-screen h-[100dvh] bg-[#0A0A0A] text-white overflow-y-auto overscroll-contain flex flex-col"
          >
            <div className="sticky top-0 z-10 w-full bg-[#0A0A0A]/95 backdrop-blur border-b border-white/10 px-4 sm:px-6 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setShowEnterpriseModal(false);
                  setEntSuccessMsg(null);
                  const pricingEl = document.getElementById('pricing');
                  if (pricingEl) pricingEl.scrollIntoView({ behavior: 'auto' });
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono text-zinc-200 cursor-pointer"
              >
                <span>&larr;</span>
                <span>Back to Pricing</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEnterpriseModal(false);
                  setEntSuccessMsg(null);
                  const pricingEl = document.getElementById('pricing');
                  if (pricingEl) pricingEl.scrollIntoView({ behavior: 'auto' });
                }}
                aria-label="Close Enterprise Page"
                className="p-2 rounded-full text-zinc-300 hover:text-white bg-white/[0.06] hover:bg-white/15 border border-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 w-full flex items-start justify-center p-4 sm:p-8">
              <div className="relative w-full max-w-2xl rounded-3xl bg-zinc-950 border border-sky-500/40 p-6 sm:p-8 shadow-2xl my-2 sm:my-6">
                <div className="flex items-center gap-2 text-xs font-mono text-sky-400 font-bold mb-1">
              <Briefcase className="w-4 h-4" />
              <span>DARZONIQ ENTERPRISE CONTRACT DESK</span>
            </div>
            <h3 className="text-xl font-bold text-white">Contact via Email / Messages</h3>
            <p className="text-xs text-zinc-400 mt-1">
              Enterprise access has no online self-serve checkout or public fee. Final pricing, analysis quotas, team seats, portfolio caps, API limits &amp; SLA are configured per written contract directly with our Admin desk.
            </p>
            {entSuccessMsg && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{entSuccessMsg}</span>
              </div>
            )}
            <form onSubmit={handleSubmitEnterpriseInquiry} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-[11px] font-mono text-zinc-300 mb-1">Organization / Fund Name *</label>
                <input
                  type="text"
                  required
                  value={entCompany}
                  onChange={(e) => setEntCompany(e.target.value)}
                  placeholder="e.g. Muscat Sovereign Capital LLC"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white focus:border-sky-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-zinc-300 mb-1">Corporate Email *</label>
                <input
                  type="email"
                  required
                  value={entEmail}
                  onChange={(e) => setEntEmail(e.target.value)}
                  placeholder="e.g. ceo@yourfund.com"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white focus:border-sky-400 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-zinc-300 mb-1">Requested Team Seats</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    lang="en"
                    min={1}
                    max={500}
                    placeholder="50"
                    value={entSeats}
                    onChange={(e) => setEntSeats(sanitizeEnglishDigitsOnly(e.target.value))}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white font-mono focus:border-sky-400 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-zinc-300 mb-1">Requested Portfolio Assets</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    lang="en"
                    min={1}
                    max={10000}
                    placeholder="1000"
                    value={entAssets}
                    onChange={(e) => setEntAssets(sanitizeEnglishDigitsOnly(e.target.value))}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white font-mono focus:border-sky-400 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-zinc-300 mb-1">ERP/CRM, Custom Risk Model &amp; SLA Notes</label>
                <textarea
                  rows={3}
                  value={entNotes}
                  onChange={(e) => setEntNotes(e.target.value)}
                  placeholder="Specify ERP/CRM integration needs, custom underwriting templates, or onboarding timeline..."
                  className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white focus:border-sky-400 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={entSubmitting}
                className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-black font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                {entSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                <span>Submit Enterprise Contract Request</span>
              </button>
            </form>

            {/* Fixed Direct Contact DARZONIQ Enterprise Desk Card */}
            <div className="mt-5 p-4 rounded-2xl bg-black/70 border border-[#D4AF37]/35 space-y-2.5">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D4AF37]">
                [CONTACT DARZONIQ ENTERPRISE DESK]
              </div>
              <p className="text-xs text-zinc-300">
                Contact via Email / Messages to finalize custom Enterprise terms.
              </p>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <a
                    href="mailto:loomorastudios@gmail.com"
                    className="flex items-center gap-2 text-white hover:text-[#D4AF37] transition"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span>loomorastudios@gmail.com</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText('loomorastudios@gmail.com').catch(() => {});
                      setCopiedDeskEmail(true);
                      setTimeout(() => setCopiedDeskEmail(false), 2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedDeskEmail ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <span className="text-xs text-zinc-300 font-mono">
                    Need help? Contact Admin directly in-app.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowEnterpriseModal(false);
                      window.dispatchEvent(new Event('aqari:open-messages'));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Messages</span>
                  </button>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </section>
  );
};
