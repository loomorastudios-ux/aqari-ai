import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { CurrencyCode, User, RemoteConfig } from '../types';
import {
  computeLicenseStatus,
  getUserExtraPiecesBalance,
  isUserPlanExpiredLocked,
  PricingPublicPayload,
} from '../../lib/plans';
import { getPaddleEnvironment } from '../utils/paddleClient';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from './ui/tooltip';
import {
  ChevronDown,
  Sparkles,
  LogOut,
  Flame,
  AlertTriangle,
  Zap,
  Menu,
  X,
  CreditCard,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  Globe,
} from 'lucide-react';

export const HOMEPAGE_NAV_LINKS = [
  { id: 'properties', label: 'Asset Intelligence', href: '#properties', tag: 'ASSETS' },
  { id: 'yield-simulator', label: 'Yield Simulator', href: '#yield-simulator', tag: 'SIMULATOR' },
  { id: 'matrix', label: 'Cross-Border Matrix', href: '#matrix', tag: 'MATRIX' },
  { id: 'portfolio', label: 'Portfolio AUM', href: '#portfolio', tag: 'PORTFOLIO' },
  { id: 'pricing', label: 'Pricing Tiers', href: '#pricing', tag: 'TIERS' },
  { id: 'news', label: 'News', href: '#news', tag: 'WIRE' },
  { id: 'faq', label: 'FAQ', href: '#faq', tag: 'HELP' },
] as const;

interface NavbarProps {
  currentCurrency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  user: User | null;
  config: RemoteConfig;
  pricingData?: PricingPublicPayload | null;
  onOpenAuth: () => void;
  onSignOut: (forgetDevice?: boolean) => void;
  onGoToTerminal: () => void;
  onOpenPricing: () => void;
  onGoToHome?: () => void;
  lang?: 'en' | 'ar';
  onToggleLang?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  config,
  pricingData,
  onOpenAuth,
  onSignOut,
  onGoToTerminal,
  onOpenPricing,
  onGoToHome,
  lang = 'en',
  onToggleLang,
}) => {
  // Mobile starts as collapsible left sidebar with explicit show/hide toggle; Desktop transitions on scroll
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [isScrolledDesktop, setIsScrolledDesktop] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('properties');

  useEffect(() => {
    const handleScroll = () => {
      if (typeof window === 'undefined') return;
      setIsScrolledDesktop(window.scrollY > 140);

      let currentActive = 'properties';
      const viewportOffset = 180;
      for (const link of HOMEPAGE_NAV_LINKS) {
        const el = document.getElementById(link.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= viewportOffset) {
          currentActive = link.id;
        }
      }
      setActiveSectionId(currentActive);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isTestMode = getPaddleEnvironment() === 'sandbox';

  const endsAt = user?.subscriptionEndsAt || user?.subscriptionExpiry || null;
  const msLeft = endsAt ? endsAt - Date.now() : 0;

  const license = user
    ? computeLicenseStatus({
        plan: user.plan,
        period: user.period ?? user.billingPeriod,
        licenseStart: user.subscriptionStartAt,
        licenseEnd: endsAt,
        analysesUsed: user.analysesUsed,
        freeAnalysesLeft: user.freeAnalysesLeft ?? user.freeAnalyses,
        analysesLeft: user.analysesLeft,
      })
    : null;

  const isPiecesLoaded = Boolean(
    user &&
      (typeof user.analysesLeft === 'number' ||
        typeof user.freeAnalysesLeft === 'number' ||
        typeof user.freeAnalyses === 'number')
  );

  const daysLeft = license ? license.daysLeft : 0;
  const isFreePlan = license?.planKey === 'free';
  const extraPieces = getUserExtraPiecesBalance(user);
  const isExpired = Boolean(!isFreePlan && (license?.isExpired || user?.packageExpired));
  const isExpiredLocked = isUserPlanExpiredLocked(user);
  const isExpiringIn1Day = Boolean(
    user &&
      license &&
      !isFreePlan &&
      !isExpired &&
      (user.day29Reminder || (endsAt && msLeft > 0 && msLeft <= 24 * 60 * 60 * 1000))
  );

  const expiryDDMMYYYY = (() => {
    if (user?.expiryDateFormatted) return user.expiryDateFormatted;
    if (!endsAt || !Number.isFinite(endsAt)) return 'N/A';
    const d = new Date(endsAt);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  })();

  const piecesLeftDisplay = !user
    ? '--'
    : !isPiecesLoaded
    ? 'Loading...'
    : license?.isUnlimitedAnalyses
    ? 'Unlimited Pieces left'
    : `${license?.analysesLeft ?? 0} Pieces left`;

  const offerActive =
    !isExpiringIn1Day &&
    Boolean(config?.discount?.active) &&
    pricingData?.launchDiscountActive !== false;

  const offerHeadline =
    pricingData?.launchBadgeText ||
    config?.discount?.banner ||
    '';

  const scrollToSection = (id: string) => {
    setMobileSidebarOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      setActiveSectionId(id);
    } else if (onGoToHome) {
      onGoToHome();
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      {/* Desktop Docked Left Sidebar on Scroll */}
      {isScrolledDesktop && (
        <>
          {!desktopSidebarVisible ? (
            <button
              type="button"
              onClick={() => setDesktopSidebarVisible(true)}
              className="hidden xl:flex fixed left-4 top-4 z-50 items-center gap-2 px-3 py-2.5 rounded-xl bg-black/90 border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-mono font-bold shadow-xl hover:bg-zinc-900 cursor-pointer transition"
              aria-label="Show navigation sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
              <span>Menu</span>
            </button>
          ) : (
            <aside
              aria-label="Docked Section Navigation Sidebar"
              className="hidden xl:flex fixed left-3 top-3 bottom-3 w-60 z-50 flex-col justify-between rounded-2xl bg-black/95 border border-white/15 backdrop-blur-2xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
            >
              <div className="space-y-4 overflow-y-auto pr-1">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <a
                    href="#/landing"
                    onClick={(e) => {
                      if (onGoToHome) {
                        e.preventDefault();
                        onGoToHome();
                      }
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#D4AF37] to-[#996515] p-0.5 shrink-0">
                      <div className="w-full h-full bg-black rounded-[6px] flex items-center justify-center">
                        <span className="font-mono font-black text-xs text-[#D4AF37]">AQ</span>
                      </div>
                    </div>
                    <span className="font-bold text-white text-sm tracking-tight">AQARI</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setDesktopSidebarVisible(false)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                    aria-label="Hide navigation sidebar"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                </div>

                {user && license && (
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5 text-[11px] font-mono">
                    <div className="flex items-center justify-between">
                      <span className="text-[#D4AF37] font-bold uppercase">{license.displayName}</span>
                      <span className={isExpired ? 'text-rose-400' : 'text-zinc-400'}>
                        {isFreePlan ? 'No Expiry' : isExpired ? 'Expired' : `${daysLeft}d left`}
                      </span>
                    </div>
                    <div className="text-zinc-200 font-semibold">{piecesLeftDisplay}</div>
                    {extraPieces > 0 && (
                      <div className="text-emerald-300 flex items-center gap-1">
                        <Coins className="w-3 h-3 shrink-0" />
                        <span>+{extraPieces} Extra Pieces (No expiry)</span>
                      </div>
                    )}
                    {isExpiredLocked && (
                      <button
                        type="button"
                        onClick={onOpenPricing}
                        className="w-full mt-1 py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Plan expired - Renew
                      </button>
                    )}
                  </div>
                )}

                <nav className="space-y-1" aria-label="Homepage sections">
                  {HOMEPAGE_NAV_LINKS.map((item) => {
                    const active = activeSectionId === item.id;
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        onClick={(e) => {
                          e.preventDefault();
                          scrollToSection(item.id);
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                          active
                            ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37] font-bold'
                            : 'text-zinc-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <span>{item.label}</span>
                        <span className="text-[9px] font-mono opacity-70">{item.tag}</span>
                      </a>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                {onToggleLang && (
                  <button
                    type="button"
                    onClick={onToggleLang}
                    aria-label="Toggle language"
                    className="w-full py-2 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-zinc-200 hover:text-[#D4AF37] font-mono text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}</span>
                  </button>
                )}
                {!user ? (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Sign In to Terminal</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onGoToTerminal}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Enter Terminal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSignOut(false)}
                      className="w-full py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-mono text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                )}
              </div>
            </aside>
          )}
        </>
      )}

      {/* Mobile Persistent Left Sidebar Drawer + Toggle */}
      <div className="xl:hidden">
        {!mobileSidebarOpen && (
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="fixed left-3 bottom-4 z-50 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-black/90 border border-[#D4AF37]/60 text-[#D4AF37] text-xs font-mono font-bold shadow-2xl backdrop-blur-xl cursor-pointer min-h-[44px]"
            aria-label="Show navigation sidebar"
          >
            <Menu className="w-4 h-4" />
            <span>Sections</span>
          </button>
        )}

        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileSidebarOpen(false)}
          >
            <aside
              aria-label="Mobile Navigation Sidebar"
              className="fixed top-0 left-0 bottom-0 w-72 bg-zinc-950 border-r border-white/15 p-4 flex flex-col justify-between shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <span className="font-mono font-bold text-sm text-[#D4AF37]">AQARI SECTIONS</span>
                  <button
                    type="button"
                    onClick={() => setMobileSidebarOpen(false)}
                    className="p-2 rounded-lg bg-white/5 text-zinc-300 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                    aria-label="Hide navigation sidebar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {user && license && (
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-mono space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#D4AF37] font-bold">{license.displayName}</span>
                      <span className="text-zinc-400">
                        {isFreePlan ? 'No Expiry' : isExpired ? 'Expired' : `${daysLeft}d left`}
                      </span>
                    </div>
                    <div className="font-bold text-white">{piecesLeftDisplay}</div>
                    {extraPieces > 0 && (
                      <div className="text-emerald-300">+{extraPieces} Extra Pieces (No expiry)</div>
                    )}
                  </div>
                )}

                <nav className="space-y-1.5">
                  {HOMEPAGE_NAV_LINKS.map((item) => {
                    const active = activeSectionId === item.id;
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        onClick={(e) => {
                          e.preventDefault();
                          scrollToSection(item.id);
                        }}
                        className={`px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm transition flex items-center justify-between ${
                          active
                            ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37] font-bold'
                            : 'text-zinc-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <span>{item.label}</span>
                        <span className="text-[10px] font-mono text-zinc-500">{item.tag}</span>
                      </a>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                {onToggleLang && (
                  <button
                    type="button"
                    onClick={onToggleLang}
                    aria-label="Toggle language"
                    className="w-full py-2.5 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-zinc-200 hover:text-[#D4AF37] font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer min-h-[44px] transition"
                  >
                    <Globe className="w-4 h-4 text-[#D4AF37]" />
                    <span>{lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}</span>
                  </button>
                )}
                {!user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSidebarOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C5A028] text-black font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-2 cursor-pointer shadow-md min-h-[44px]"
                  >
                    <Sparkles className="w-4 h-4 text-black shrink-0" />
                    <span>Sign In to Terminal</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSidebarOpen(false);
                        onGoToTerminal();
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#D4AF37] text-black font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>Enter Terminal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSidebarOpen(false);
                        onSignOut(false);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                    >
                      <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Top Header (Always at top on desktop initial load; banners remain clean) */}
      <header className="sticky top-0 z-40 w-full">
        {isTestMode && (
          <div className="bg-amber-950/95 border-b border-amber-500/40 text-amber-200 text-[11px] font-mono py-1.5 px-4 flex items-center justify-center gap-2 z-50">
            <CreditCard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="font-bold">TEST MODE - No real money - Test card 4242 4242 4242 4242</span>
          </div>
        )}

        {isExpiringIn1Day && (
          <div className="bg-gradient-to-r from-red-600 via-amber-600 to-red-600 text-white text-xs font-semibold py-2 px-4 flex items-center justify-between shadow-lg z-50">
            <div className="flex items-center gap-2 max-w-4xl mx-auto">
              <AlertTriangle className="w-4 h-4 text-white shrink-0" />
              <span>
                Your <strong className="uppercase">{license?.displayName}</strong> expires tomorrow{' '}
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{expiryDDMMYYYY}</strong>. Renew now to keep access. No auto-charge will happen.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenPricing}
              className="px-3 py-1 bg-black text-[#D4AF37] hover:bg-zinc-900 rounded text-xs font-mono font-bold transition shrink-0 ml-2 cursor-pointer"
            >
              Renew Plan &rarr;
            </button>
          </div>
        )}

        {offerActive && offerHeadline && (
          <div className="bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#D4AF37] text-black text-xs font-semibold py-1.5 px-4 text-center tracking-wide flex flex-wrap items-center justify-center gap-2 shadow-lg">
            <Flame className="w-4 h-4 fill-amber-900 text-amber-900 shrink-0" />
            <span>{offerHeadline}</span>
            {(config.discount.percent > 0 || config.discount.code) && (
              <span className="bg-black text-[#D4AF37] px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider">
                {config.discount.percent > 0 ? `-${config.discount.percent}%` : ''}
                {config.discount.code ? `${config.discount.percent > 0 ? ' • ' : ''}${config.discount.code}` : ''}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenPricing}
              className="ml-2 underline font-bold hover:opacity-80 transition cursor-pointer text-[11px]"
            >
              Claim Offer &rarr;
            </button>
          </div>
        )}

        {isExpired && (
          <div className="bg-rose-950/95 border-b border-rose-500/50 text-rose-200 text-xs py-2 px-4 flex items-center justify-between backdrop-blur-md">
            <div className="flex items-center gap-2 max-w-4xl mx-auto">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                {extraPieces > 0
                  ? `Your ${license?.displayName || 'Plan'} plan expired. You still have ${extraPieces} Extra Pieces. Renew a pass to unlock full tier features, or continue with Extra Pieces.`
                  : `Plan expired - Renew to continue (${license?.displayName || 'Plan'} expired ${expiryDDMMYYYY}). Saved analyses remain read-only.`}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenPricing}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-xs font-semibold transition shrink-0 ml-2 cursor-pointer"
            >
              {extraPieces > 0 ? 'Buy Plan' : 'Upgrade / Renew'}
            </button>
          </div>
        )}

        <nav
          className={`bg-black/80 backdrop-blur-2xl border-b border-white/[0.08] px-3 sm:px-4 lg:px-8 py-3 transition-all ${
            isScrolledDesktop ? 'xl:hidden' : ''
          }`}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
                className="xl:hidden p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer transition"
                aria-label="Toggle mobile navigation sidebar"
              >
                {mobileSidebarOpen ? <X className="w-5 h-5 text-[#D4AF37]" /> : <Menu className="w-5 h-5 text-white" />}
              </button>

              <a
                href="#/landing"
                onClick={(e) => {
                  if (onGoToHome) {
                    e.preventDefault();
                    onGoToHome();
                  }
                }}
                className="flex items-center gap-2 sm:gap-2.5 group"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-[#D4AF37] via-[#B8860B] to-[#996515] p-0.5 shadow-[0_0_15px_rgba(212,175,55,0.4)] group-hover:shadow-[0_0_25px_rgba(212,175,55,0.7)] transition-all duration-300 shrink-0">
                  <div className="w-full h-full bg-black rounded-[10px] flex items-center justify-center">
                    <span className="font-mono font-black text-xs sm:text-sm text-[#D4AF37] tracking-tighter">AQ</span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <span className="font-bold tracking-tight text-white text-sm sm:text-base lg:text-lg group-hover:text-[#D4AF37] transition whitespace-nowrap">
                      AQARI
                    </span>
                    <span className="text-[9px] sm:text-[10px] uppercase font-mono px-1 sm:px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 tracking-wider hidden xs:inline-block">
                      TERMINAL
                    </span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-zinc-400 font-mono flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="hidden sm:inline">INSTITUTIONAL ANALYTICS • </span>
                    <span className="text-emerald-400 font-semibold">BENCHMARKS</span>
                  </div>
                </div>
              </a>

              {/* Quick Links across all 7 sections */}
              <div className="hidden xl:flex items-center gap-0.5 ml-4 text-xs text-zinc-400 font-medium">
                {HOMEPAGE_NAV_LINKS.map((item) => {
                  const active = activeSectionId === item.id;
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      onClick={(e) => {
                        e.preventDefault();
                        scrollToSection(item.id);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
                        active
                          ? 'text-[#D4AF37] bg-[#D4AF37]/10 font-semibold'
                          : 'hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {user && license ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      {isExpiringIn1Day ? (
                        <button
                          onClick={onOpenPricing}
                          className="flex items-center gap-1.5 text-xs font-mono px-2.5 py-0.5 rounded-lg bg-red-950/80 border border-red-500/60 text-red-300 hover:text-white transition cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                          <span className="text-red-400 font-bold uppercase tracking-wider">
                            {license.displayName} • {piecesLeftDisplay} • 1d left
                          </span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs font-mono">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isFreePlan ? 'bg-[#D4AF37]' : isExpired ? 'bg-rose-500' : 'bg-emerald-400'
                            } animate-pulse`}
                          />
                          <span
                            className={`${
                              isFreePlan ? 'text-[#D4AF37]' : isExpired ? 'text-rose-400' : 'text-emerald-400'
                            } font-bold uppercase tracking-wider`}
                          >
                            {license.displayName}
                          </span>
                          <span className="text-zinc-500">•</span>
                          <span className="text-zinc-200 font-semibold">{piecesLeftDisplay}</span>
                          {extraPieces > 0 && (
                            <>
                              <span className="text-zinc-500">•</span>
                              <span className="text-emerald-300 font-semibold">+{extraPieces} Extra</span>
                            </>
                          )}
                          <span className="text-zinc-500">•</span>
                          <span className="text-zinc-300 font-medium">
                            {isFreePlan ? 'No Expiry' : isExpired ? 'Expired' : `${daysLeft} days left`}
                          </span>
                        </div>
                      )}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    {isFreePlan
                      ? `Free plan (no time expiry) • ${piecesLeftDisplay}${extraPieces > 0 ? ` • +${extraPieces} Extra Pieces` : ''}`
                      : isExpired
                      ? `${license.daysTotal}-day pass expired (${extraPieces} standalone Extra Pieces remaining)`
                      : `${license.daysTotal}-day one-time pass (No auto-renew) • ${license.displayName} (${daysLeft}d remaining)`}
                  </TooltipContent>
                </Tooltip>
              ) : null}

              {onToggleLang && (
                <button
                  type="button"
                  onClick={onToggleLang}
                  aria-label="Toggle language"
                  title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#D4AF37]/50 text-xs font-mono font-bold text-zinc-200 hover:text-[#D4AF37] transition cursor-pointer min-h-[40px] shrink-0"
                >
                  <Globe className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
                </button>
              )}

              {!user ? (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.15 }}
                  onClick={onOpenAuth}
                  className="relative inline-flex items-center justify-center p-0.5 overflow-hidden rounded-xl group cursor-pointer min-h-[44px] shrink-0 border border-[#D4AF37]/60 hover:border-[#D4AF37]"
                  title="Sign in to Terminal"
                >
                  <span className="w-full h-full bg-gradient-to-br from-[#D4AF37] via-[#C5A028] to-[#996515] group-hover:from-[#F3E5AB] group-hover:to-[#D4AF37] absolute opacity-20 group-hover:opacity-100 transition"></span>
                  <span className="relative px-2.5 sm:px-4 py-1.5 sm:py-2 transition-all ease-out bg-black rounded-[10px] group-hover:bg-opacity-0 duration-300 flex items-center gap-1.5 sm:gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] group-hover:text-black transition shrink-0" />
                    <span className="text-xs font-bold text-white group-hover:text-black tracking-wide whitespace-nowrap">
                      <span className="inline sm:hidden">Sign In</span>
                      <span className="hidden sm:inline">Sign in to Terminal</span>
                    </span>
                  </span>
                </motion.button>
              ) : (
                <div className="flex items-center gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex items-center gap-2 px-2 py-1 sm:p-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#D4AF37]/50 text-xs text-white transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 justify-center"
                        title={user.email}
                      >
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] flex items-center justify-center text-black font-bold text-xs uppercase shadow-sm overflow-hidden shrink-0">
                          {user.picture ? (
                            <img src={user.picture} alt={user.email} loading="lazy" className="w-full h-full object-cover" />
                          ) : (
                            user.email.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="text-left hidden lg:block pr-1">
                          <div className="text-[11px] font-semibold text-white truncate max-w-[120px] leading-tight">
                            {user.email}
                          </div>
                          <div className="text-[9px] font-mono text-[#D4AF37] uppercase font-bold">
                            {license?.displayName || 'FREE'}
                          </div>
                        </div>
                        <ChevronDown className="w-3 h-3 text-zinc-400 transition-transform" />
                      </button>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent align="end" className="w-64">
                      <div className="p-3 bg-white/[0.03] rounded-xl border border-white/[0.05] mb-2">
                        <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                          Active Profile
                        </div>
                        <div className="text-xs font-medium text-white truncate mt-0.5">
                          {user.email}
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">Plan:</span>
                          <span className="text-[#D4AF37] font-bold uppercase font-mono">
                            {license?.displayName} {isFreePlan ? '' : `• ${daysLeft}d left`}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono">
                          <span className="text-zinc-400">Balance:</span>
                          <span className="text-emerald-400 font-bold">{piecesLeftDisplay}</span>
                        </div>
                        {extraPieces > 0 && (
                          <div className="mt-1 flex items-center justify-between text-[11px] font-mono">
                            <span className="text-zinc-400">Extra Pieces:</span>
                            <span className="text-emerald-300 font-bold">+{extraPieces} Pieces</span>
                          </div>
                        )}
                      </div>

                      <DropdownMenuItem
                        onSelect={() => onGoToTerminal()}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-black bg-[#D4AF37] hover:brightness-110 focus:bg-[#F3E5AB] focus:text-black mb-1 font-mono font-bold"
                      >
                        <Sparkles className="w-3.5 h-3.5 fill-black" />
                        <span>Enter Terminal</span>
                      </DropdownMenuItem>

                      {(user.plan === 'free' || isExpiredLocked) && (
                        <DropdownMenuItem
                          onSelect={() => onOpenPricing()}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.12] mb-1"
                        >
                          <Zap className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>{isExpiredLocked ? 'Renew Plan' : 'Upgrade Plan'}</span>
                        </DropdownMenuItem>
                      )}

                      <DropdownMenuSeparator />

                      <DropdownMenuItem
                        onSelect={() => onSignOut(false)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-rose-400 focus:bg-rose-500/15 focus:text-rose-300"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
          </div>
        </nav>
      </header>
    </TooltipProvider>
  );
};
