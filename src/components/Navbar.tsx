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
import { PWAInstallButton } from './PWAInstallButton';
import { NotificationBell } from './NotificationBell';
import { MessagesPanel } from './MessagesPanel';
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
  ChevronLeft,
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
  Copy,
  Check,
} from 'lucide-react';

export const HOMEPAGE_NAV_LINKS = [
  { id: 'properties', label: 'Asset Intelligence', labelAr: 'ذكاء الأصول', href: '#properties', tag: 'ASSETS' },
  { id: 'yield-simulator', label: 'Yield Simulator', labelAr: 'محاكي العائد', href: '#yield-simulator', tag: 'SIMULATOR' },
  { id: 'matrix', label: 'Cross-Border Matrix', labelAr: 'مصفوفة الأسواق', href: '#matrix', tag: 'MATRIX' },
  { id: 'portfolio', label: 'Portfolio AUM', labelAr: 'محفظة الأصول', href: '#portfolio', tag: 'PORTFOLIO' },
  { id: 'pricing', label: 'Pricing Tiers', labelAr: 'باقات الأسعار', href: '#pricing', tag: 'TIERS' },
  { id: 'news', label: 'News', labelAr: 'الأخبار', href: '#news', tag: 'WIRE' },
  { id: 'faq', label: 'FAQ', labelAr: 'الأسئلة الشائعة', href: '#faq', tag: 'HELP' },
] as const;

export function truncateEmailMax18(email: string): string {
  const clean = String(email || '').trim();
  if (clean.length <= 18) return clean;
  return `${clean.slice(0, 18)}...`;
}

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
  const isAr = lang === 'ar';
  // Session-only manual hide/show preferences so we never fight the user on scroll
  const MOBILE_SB_HIDDEN_KEY = 'aqari_mobile_sb_hidden';
  const [mobileManualHidden, setMobileManualHidden] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(MOBILE_SB_HIDDEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileManualOpen, setMobileManualOpen] = useState(false);
  const [isScrolledMobile, setIsScrolledMobile] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [isScrolledDesktop, setIsScrolledDesktop] = useState(false);
  const [desktopSidebarSettled, setDesktopSidebarSettled] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('properties');
  const [emailCopied, setEmailCopied] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const hideMobileSidebar = () => {
    setMobileSidebarOpen(false);
    setMobileManualOpen(false);
    setMobileManualHidden(true);
    try {
      window.sessionStorage.setItem(MOBILE_SB_HIDDEN_KEY, '1');
    } catch {
      // ignore
    }
  };

  const showMobileSidebar = () => {
    setMobileManualHidden(false);
    setMobileManualOpen(true);
    setMobileSidebarOpen(true);
    try {
      window.sessionStorage.removeItem(MOBILE_SB_HIDDEN_KEY);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onOpenMessages = () => setMessagesOpen(true);
    window.addEventListener('aqari:open-messages', onOpenMessages);
    return () => window.removeEventListener('aqari:open-messages', onOpenMessages);
  }, []);

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  useEffect(() => {
    let rafId = 0;
    let debounceTimer = 0;

    const applyScrollState = () => {
      if (typeof window === 'undefined') return;
      const y = window.scrollY;
      // Strict hysteresis (show >= 700, hide <= 500) to prevent scroll-boundary flicker
      setIsScrolledDesktop((prev) => (y >= 700 ? true : y <= 500 ? false : prev));
      setIsScrolledMobile((prev) => (y >= 700 ? true : y <= 500 ? false : prev));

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
      setActiveSectionId((prev) => (prev === currentActive ? prev : currentActive));
    };

    const handleScroll = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        if (debounceTimer) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(applyScrollState, 50);
      });
    };

    applyScrollState();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (debounceTimer) window.clearTimeout(debounceTimer);
    };
  }, []);

  // Wait until docked sidebar finishes sliding in before dimming desktop topnav
  useEffect(() => {
    if (isScrolledDesktop && desktopSidebarVisible) {
      const t = window.setTimeout(() => setDesktopSidebarSettled(true), 300);
      return () => window.clearTimeout(t);
    }
    setDesktopSidebarSettled(false);
    return undefined;
  }, [isScrolledDesktop, desktopSidebarVisible]);

  // Auto show/hide on mobile (<1024px) using hysteresis state without fighting manual user preference
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    if (isScrolledMobile) {
      if (!mobileManualHidden) {
        setMobileSidebarOpen(true);
      }
    } else if (!mobileManualOpen) {
      setMobileSidebarOpen(false);
    }
  }, [isScrolledMobile, mobileManualHidden, mobileManualOpen]);

  // Swipe right from left edge opens mobile sidebar; swipe left closes it
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024) return;
      const t = e.touches[0];
      if (!t) return;
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (window.innerWidth >= 1024) return;
      const start = touchStartRef.current;
      touchStartRef.current = null;
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = Math.abs(t.clientY - start.y);
      if (dy > 60) return;
      // Swipe right from left edge -> show
      if (start.x <= 32 && dx >= 56 && !mobileSidebarOpen) {
        showMobileSidebar();
      }
      // Swipe left while open -> hide
      if (dx <= -56 && mobileSidebarOpen) {
        hideMobileSidebar();
      }
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [mobileSidebarOpen]);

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
    ? isAr
      ? 'جاري التحميل...'
      : 'Loading...'
    : license?.isUnlimitedAnalyses
    ? isAr
      ? 'تحليلات غير محدودة'
      : 'Unlimited Pieces left'
    : isAr
    ? `${license?.analysesLeft ?? 0} قطعة متبقية`
    : `${license?.analysesLeft ?? 0} Pieces left`;

  const daysLeftDisplay = isFreePlan
    ? isAr
      ? 'بدون انتهاء'
      : 'No Expiry'
    : isExpired
    ? isAr
      ? 'منتهي'
      : 'Expired'
    : isAr
    ? `${daysLeft} يوم متبقي`
    : `${daysLeft} days left`;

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
      {/* Desktop Docked Left Sidebar on Scroll (always mounted for smooth transition, hysteresis 700/500) */}
      <div className="hidden lg:block">
        <button
          type="button"
          onClick={() => setDesktopSidebarVisible(true)}
          aria-hidden={!(isScrolledDesktop && !desktopSidebarVisible)}
          className={`fixed left-4 top-4 z-50 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-black/90 border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-mono font-bold shadow-xl hover:bg-zinc-900 cursor-pointer transition-all duration-300 ease-out ${
            isScrolledDesktop && !desktopSidebarVisible
              ? 'opacity-100 translate-x-0 pointer-events-auto'
              : 'opacity-0 -translate-x-4 pointer-events-none'
          }`}
          aria-label="Show navigation sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
          <span>{isAr ? 'القائمة' : 'Menu'}</span>
        </button>

        <aside
          aria-label="Docked Section Navigation Sidebar"
          aria-hidden={!(isScrolledDesktop && desktopSidebarVisible)}
          className={`fixed left-3 top-3 bottom-3 w-60 z-40 flex flex-col justify-between rounded-2xl bg-black/95 border border-white/15 backdrop-blur-2xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.85)] transition-all duration-300 ease-out will-change-transform ${
            isScrolledDesktop && desktopSidebarVisible
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-[115%] opacity-0 pointer-events-none'
          }`}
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
                    <img
                      src="/darzoniq-icon-v3-192.png"
                      alt="DARZONIQ AI"
                      className="w-8 h-8 rounded-lg object-contain bg-[#00020f] border border-[#D4AF37]/40 p-0.5 shrink-0"
                    />
                    <span className="font-bold text-white text-sm tracking-tight">
                      DARZONIQ AI<sup className="text-[0.65em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
                    </span>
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
                      <span
                        dir="ltr"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                        className={isExpired ? 'text-rose-400' : 'text-zinc-400'}
                      >
                        {isFreePlan ? (isAr ? 'بدون انتهاء' : 'No Expiry') : isExpired ? (isAr ? 'منتهي' : 'Expired') : `${daysLeft}d left`}
                      </span>
                    </div>
                    <div
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="text-zinc-200 font-semibold"
                    >
                      {piecesLeftDisplay}
                    </div>
                    {extraPieces > 0 && (
                      <div
                        dir="ltr"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                        className="text-emerald-300 flex items-center gap-1"
                      >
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
                        {isAr ? 'انتهت الباقة - جدد الآن' : 'Plan expired - Renew'}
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
                        <span>{isAr ? item.labelAr : item.label}</span>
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
                    <span>{isAr ? 'English (EN)' : 'العربية (AR)'}</span>
                  </button>
                )}
                {!user ? (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تسجيل الدخول للمحطة' : 'Sign In to Terminal'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onGoToTerminal}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-bold text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isAr ? 'دخول المحطة' : 'Enter Terminal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSignOut(false)}
                      className="w-full py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-mono text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                    </button>
                  </>
                )}
              </div>
            </aside>
      </div>

      {/* Mobile (<1024px) Scroll-Triggered Left Sidebar (260px max 80vw, overlay z-40, toggle z-50) */}
      <div className="lg:hidden">
        {/* Small floating [☰] toggle on left edge when hidden */}
        {!mobileSidebarOpen && (
          <button
            type="button"
            onClick={showMobileSidebar}
            className="fixed left-0 top-1/2 -translate-y-1/2 z-50 flex items-center justify-center w-9 h-12 rounded-r-xl bg-black/90 border border-l-0 border-[#D4AF37]/60 text-[#D4AF37] shadow-[0_4px_20px_rgba(0,0,0,0.8)] backdrop-blur-xl cursor-pointer transition hover:bg-zinc-900"
            aria-label="Show navigation sidebar"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        {/* Sliding left overlay sidebar */}
        <aside
          aria-label="Mobile Navigation Sidebar"
          className={`fixed top-0 left-0 bottom-0 z-40 w-[260px] max-w-[80vw] bg-black/95 backdrop-blur-2xl border-r border-white/15 p-4 flex flex-col justify-between shadow-[12px_0_48px_rgba(0,0,0,0.85)] overflow-y-auto overflow-x-hidden transition-transform duration-300 ease-out ${
            mobileSidebarOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
          }`}
        >
          <div className="space-y-4 overflow-y-auto overflow-x-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <a
                href="#/landing"
                onClick={(e) => {
                  hideMobileSidebar();
                  if (onGoToHome) {
                    e.preventDefault();
                    onGoToHome();
                  }
                }}
                className="flex items-center gap-2 min-w-0"
              >
                <img
                  src="/darzoniq-icon-v3-192.png"
                  alt="DARZONIQ AI"
                  className="w-8 h-8 rounded-lg object-contain bg-[#00020f] border border-[#D4AF37]/40 p-0.5 shrink-0"
                />
                <span className="font-bold text-white text-sm tracking-tight truncate">
                  DARZONIQ AI<sup className="text-[0.65em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
                </span>
              </a>
              <button
                type="button"
                onClick={hideMobileSidebar}
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#D4AF37] min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Hide navigation sidebar"
                title="Hide sidebar"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {user && license && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] font-mono space-y-1.5">
                <div className="text-[11px] text-zinc-400 truncate" title={user.email}>
                  {user.email}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#D4AF37] font-bold uppercase">{license.displayName}</span>
                  <span
                    dir="ltr"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className={isExpired ? 'text-rose-400' : 'text-zinc-400'}
                  >
                    {daysLeftDisplay}
                  </span>
                </div>
                <div
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className="font-bold text-white"
                >
                  {piecesLeftDisplay}
                </div>
                {extraPieces > 0 && (
                  <div
                    dir="ltr"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className="text-emerald-300"
                  >
                    +{extraPieces} Extra Pieces (No expiry)
                  </div>
                )}
              </div>
            )}

            <nav className="space-y-1">
              {HOMEPAGE_NAV_LINKS.map((item) => {
                const active = activeSectionId === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(item.id);
                      hideMobileSidebar();
                    }}
                    className={`px-3 py-2.5 min-h-[42px] rounded-xl text-xs font-medium transition flex items-center justify-between ${
                      active
                        ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37] font-bold'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
                    }`}
                  >
                    <span>{isAr ? item.labelAr : item.label}</span>
                    <span className="text-[9px] font-mono text-zinc-500">{item.tag}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="pt-3 border-t border-white/[0.08] space-y-2">
            <div className="md:hidden">
              <PWAInstallButton />
            </div>
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                aria-label="Toggle language"
                className="w-full py-2 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-zinc-200 hover:text-[#D4AF37] font-mono text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px] transition"
              >
                <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{isAr ? 'English (EN)' : 'العربية (AR)'}</span>
              </button>
            )}
            {!user ? (
              <button
                type="button"
                onClick={() => {
                  hideMobileSidebar();
                  onOpenAuth();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C5A028] text-black font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-1.5 cursor-pointer shadow-md min-h-[40px]"
              >
                <Sparkles className="w-3.5 h-3.5 text-black shrink-0" />
                <span>{isAr ? 'تسجيل الدخول' : 'Sign In to Terminal'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    hideMobileSidebar();
                    onGoToTerminal();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#D4AF37] text-black font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px]"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'دخول المحطة' : 'Enter Terminal'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hideMobileSidebar();
                    onSignOut(false);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold text-xs uppercase tracking-wider font-mono flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px]"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                </button>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Top Two-Row Header (Always visible at top on initial desktop load; never cut off at 1280/1440/1920) */}
      <header className="sticky top-0 z-40 w-full overflow-x-clip">
        {isTestMode && (
          <div className="bg-amber-950/95 border-b border-amber-500/40 text-amber-200 text-[11px] font-mono py-1.5 px-4 flex items-center justify-center gap-2 z-50">
            <CreditCard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span dir="ltr" className="font-bold">
              TEST MODE - No real money - Test card 4242 4242 4242 4242
            </span>
          </div>
        )}

        {isExpiringIn1Day && (
          <div className="bg-gradient-to-r from-red-600 via-amber-600 to-red-600 text-white text-xs font-semibold py-2 px-4 flex items-center justify-between shadow-lg z-50">
            <div className="flex items-center gap-2 max-w-4xl mx-auto">
              <AlertTriangle className="w-4 h-4 text-white shrink-0" />
              <span>
                Your <strong className="uppercase">{license?.displayName}</strong> expires tomorrow{' '}
                <strong dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {expiryDDMMYYYY}
                </strong>
                . Renew now to keep access. No auto-charge will happen.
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
          <>
            {/* MOBILE ONLY (<768px): 2 lines centered, 13px, black on gold, NO truncation */}
            <div className="md:hidden bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#D4AF37] text-black text-[13px] leading-snug font-semibold py-2 px-3 text-center tracking-wide shadow-lg space-y-1">
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                <Flame className="w-3.5 h-3.5 fill-amber-900 text-amber-900 shrink-0" />
                <span>{offerHeadline}</span>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {(config.discount.percent > 0 || config.discount.code) && (
                  <span
                    dir="ltr"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    className="bg-black text-[#D4AF37] px-2 py-0.5 rounded text-[11px] font-mono font-bold tracking-wider"
                  >
                    {config.discount.percent > 0 ? `-${config.discount.percent}%` : ''}
                    {config.discount.code ? `${config.discount.percent > 0 ? ' • ' : ''}${config.discount.code}` : ''}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onOpenPricing}
                  className="underline font-bold hover:opacity-80 transition cursor-pointer text-[13px]"
                >
                  {isAr ? 'استفد من العرض' : 'Claim Offer'} &rarr;
                </button>
              </div>
            </div>

            {/* DESKTOP (>=768px): Unchanged single-row Launch Offer banner */}
            <div className="hidden md:flex bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#D4AF37] text-black text-xs font-semibold py-1.5 px-4 text-center tracking-wide flex-wrap items-center justify-center gap-2 shadow-lg">
              <Flame className="w-4 h-4 fill-amber-900 text-amber-900 shrink-0" />
              <span>{offerHeadline}</span>
              {(config.discount.percent > 0 || config.discount.code) && (
                <span
                  dir="ltr"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  className="bg-black text-[#D4AF37] px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider"
                >
                  {config.discount.percent > 0 ? `-${config.discount.percent}%` : ''}
                  {config.discount.code ? `${config.discount.percent > 0 ? ' • ' : ''}${config.discount.code}` : ''}
                </span>
              )}
              <button
                type="button"
                onClick={onOpenPricing}
                className="ml-2 underline font-bold hover:opacity-80 transition cursor-pointer text-[11px]"
              >
                {isAr ? 'استفد من العرض' : 'Claim Offer'} &rarr;
              </button>
            </div>
          </>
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
          aria-label="Primary Navigation"
          className={`bg-black/85 backdrop-blur-2xl border-b border-white/[0.08] px-3 sm:px-5 lg:px-8 py-2.5 transition-opacity duration-300 ease-out ${
            desktopSidebarSettled ? 'lg:opacity-0 lg:pointer-events-none' : 'lg:opacity-100'
          }`}
        >
          <div className="max-w-7xl mx-auto w-full min-w-0">
            {/* MOBILE ONLY (<768px): 3 Clear Rows with zero truncation & zero horizontal overflow */}
            <div className="md:hidden flex flex-col gap-2 w-full min-w-0">
              {/* Mobile Row 1: Logo AQARI AI™ (left) + [عربي] + [☰] (right), height 44px, no overlap */}
              <div className="flex items-center justify-between gap-2 w-full min-w-0 h-[44px]">
                <a
                  href="#/landing"
                  onClick={(e) => {
                    if (onGoToHome) {
                      e.preventDefault();
                      onGoToHome();
                    }
                  }}
                  className="flex items-center gap-2 shrink-0"
                >
                  <img
                    src="/darzoniq-icon-v3-192.png"
                    alt="DARZONIQ AI"
                    className="w-7 h-7 rounded-lg object-contain bg-[#00020f] border border-[#D4AF37]/40 p-0.5 shadow-[0_0_12px_rgba(212,175,55,0.35)] shrink-0"
                  />
                  <span className="font-bold tracking-tight text-white text-sm whitespace-nowrap">
                    DARZONIQ AI<sup className="text-[0.65em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
                  </span>
                </a>

                <div className="flex items-center gap-2 shrink-0">
                  {onToggleLang && (
                    <button
                      type="button"
                      onClick={onToggleLang}
                      aria-label="Toggle language"
                      title={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[12px] font-mono font-bold text-zinc-200 hover:text-[#D4AF37] transition cursor-pointer min-h-[36px] shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                      <span>{isAr ? 'EN' : 'عربي'}</span>
                    </button>
                  )}

                  {user?.email && <NotificationBell userEmail={user.email} isMobile />}

                  <button
                    type="button"
                    onClick={() => (mobileSidebarOpen ? hideMobileSidebar() : showMobileSidebar())}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer transition shrink-0"
                    aria-label="Toggle mobile navigation sidebar"
                  >
                    {mobileSidebarOpen ? (
                      <X className="w-4 h-4 text-[#D4AF37]" />
                    ) : (
                      <Menu className="w-4 h-4 text-white" />
                    )}
                  </button>
                </div>
              </div>

              {user && license ? (
                <>
                  {/* Mobile Row 2: Full email on its own line, NOT truncated, 12px + copy icon */}
                  <div className="flex items-center justify-center gap-1.5 w-full min-w-0 pt-1.5 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={onGoToTerminal}
                      dir="ltr"
                      className="text-[12px] font-sans font-medium text-white hover:text-[#D4AF37] break-all text-center cursor-pointer"
                    >
                      {user.email}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyEmail(user.email)}
                      aria-label={emailCopied ? 'Email copied' : 'Copy email'}
                      title={emailCopied ? 'Copied' : 'Copy email'}
                      className="p-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-[#D4AF37] shrink-0 cursor-pointer transition"
                    >
                      {emailCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Mobile Row 3: [X Pieces] [No Expiry] as 2 pills side by side centered */}
                  <div className="flex items-center justify-center gap-2 w-full flex-wrap text-[12px] font-mono">
                    <span
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className="text-[12px] px-2.5 py-0.5 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37] font-semibold whitespace-nowrap shrink-0"
                    >
                      {!isPiecesLoaded
                        ? '...'
                        : license.isUnlimitedAnalyses
                        ? isAr
                          ? 'غير محدود'
                          : 'Unlimited'
                        : isAr
                        ? `${license.analysesLeft ?? 0} قطعة`
                        : `${license.analysesLeft ?? 0} Pieces`}
                    </span>
                    <span
                      dir="ltr"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className={`text-[12px] px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
                        isExpired
                          ? 'bg-rose-950/60 border-rose-500/40 text-rose-300 font-bold'
                          : isFreePlan
                          ? 'bg-white/[0.04] border-white/10 text-zinc-300'
                          : 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                      }`}
                    >
                      {isFreePlan
                        ? isAr
                          ? 'بدون انتهاء'
                          : 'No Expiry'
                        : isExpired
                        ? isAr
                          ? 'منتهي'
                          : 'Expired'
                        : isAr
                        ? `${daysLeft}ي متبقي`
                        : `${daysLeft}d left`}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-center gap-2 w-full pt-1.5 border-t border-white/[0.06] text-[12px] font-mono flex-wrap">
                  <span
                    dir="ltr"
                    className="text-[12px] px-2.5 py-0.5 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37] font-semibold whitespace-nowrap shrink-0"
                  >
                    {isAr ? '3 قطع مجانية' : '3 Free Pieces'}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="text-[12px] px-3 py-0.5 rounded-full bg-[#D4AF37] text-black font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isAr ? 'دخول' : 'Sign In'}
                  </button>
                </div>
              )}
            </div>

            {/* DESKTOP (>768px): Keep Two-Row Header from PROMPT 9 unchanged */}
            <div className="hidden md:flex flex-col gap-2 w-full min-w-0">
            {/* ROW 1: Logo + Plan/Pieces/Days + Language Toggle + User Email (Truncated w/ Tooltip) */}
            <div className="flex items-center justify-between gap-2 sm:gap-3 w-full min-w-0">
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => (mobileSidebarOpen ? hideMobileSidebar() : showMobileSidebar())}
                  className="lg:hidden p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer transition shrink-0"
                  aria-label="Toggle mobile navigation sidebar"
                >
                  {mobileSidebarOpen ? (
                    <X className="w-5 h-5 text-[#D4AF37]" />
                  ) : (
                    <Menu className="w-5 h-5 text-white" />
                  )}
                </button>

                <a
                  href="#/landing"
                  onClick={(e) => {
                    if (onGoToHome) {
                      e.preventDefault();
                      onGoToHome();
                    }
                  }}
                  className="flex items-center gap-2 sm:gap-2.5 group shrink-0"
                >
                  <img
                    src="/darzoniq-icon-v3-192.png"
                    alt="DARZONIQ AI"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[#00020f] border border-[#D4AF37]/50 p-0.5 shadow-[0_0_15px_rgba(212,175,55,0.4)] group-hover:shadow-[0_0_25px_rgba(212,175,55,0.7)] transition-all duration-300 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <span className="font-bold tracking-tight text-white text-sm sm:text-base lg:text-lg group-hover:text-[#D4AF37] transition whitespace-nowrap">
                        <span className="sm:hidden">
                          DARZONIQ<sup className="text-[0.65em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
                        </span>
                        <span className="hidden sm:inline">
                          DARZONIQ AI<sup className="text-[0.6em] text-[#D4AF37] font-bold ml-0.5 align-super">™</sup>
                        </span>
                      </span>
                      <span className="text-[9px] sm:text-[10px] uppercase font-mono px-1 sm:px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 tracking-wider hidden sm:inline-block whitespace-nowrap">
                        TERMINAL
                      </span>
                    </div>
                    <div className="text-[9px] sm:text-[10px] text-zinc-400 font-mono flex items-center gap-1 whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span className="hidden md:inline">INSTITUTIONAL ANALYTICS • </span>
                      <span className="text-emerald-400 font-semibold">BENCHMARKS</span>
                    </div>
                  </div>
                </a>
              </div>

              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 justify-end">
                {user && license ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08] whitespace-nowrap shrink-0">
                        {isExpiringIn1Day ? (
                          <button
                            type="button"
                            onClick={onOpenPricing}
                            className="flex items-center gap-1.5 text-xs font-mono px-2 py-0.5 rounded-lg bg-red-950/80 border border-red-500/60 text-red-300 hover:text-white transition cursor-pointer"
                          >
                            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                            <span
                              dir="ltr"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                              className="text-red-400 font-bold uppercase tracking-wider"
                            >
                              {license.displayName} • {piecesLeftDisplay} • 1d left
                            </span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs font-mono">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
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
                            <span
                              dir="ltr"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                              className="text-zinc-200 font-semibold"
                            >
                              {piecesLeftDisplay}
                            </span>
                            {extraPieces > 0 && (
                              <>
                                <span className="text-zinc-500">•</span>
                                <span
                                  dir="ltr"
                                  style={{ fontVariantNumeric: 'tabular-nums' }}
                                  className="text-emerald-300 font-semibold"
                                >
                                  +{extraPieces} Extra
                                </span>
                              </>
                            )}
                            <span className="text-zinc-500">•</span>
                            <span
                              dir="ltr"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                              className="text-zinc-300 font-medium"
                            >
                              {daysLeftDisplay}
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

                {user?.email && <NotificationBell userEmail={user.email} />}

                {onToggleLang && (
                  <button
                    type="button"
                    onClick={onToggleLang}
                    aria-label="Toggle language"
                    title={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#D4AF37]/50 text-xs font-mono font-bold text-zinc-200 hover:text-[#D4AF37] transition cursor-pointer min-h-[38px] shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span>{isAr ? 'EN' : 'عربي'}</span>
                  </button>
                )}

                {!user ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.15 }}
                    onClick={onOpenAuth}
                    className="relative inline-flex items-center justify-center p-0.5 overflow-hidden rounded-xl group cursor-pointer min-h-[40px] shrink-0 border border-[#D4AF37]/60 hover:border-[#D4AF37]"
                    title={isAr ? 'تسجيل الدخول للمحطة' : 'Sign in to Terminal'}
                  >
                    <span className="w-full h-full bg-gradient-to-br from-[#D4AF37] via-[#C5A028] to-[#996515] group-hover:from-[#F3E5AB] group-hover:to-[#D4AF37] absolute opacity-20 group-hover:opacity-100 transition"></span>
                    <span className="relative px-2.5 sm:px-3.5 py-1.5 transition-all ease-out bg-black rounded-[10px] group-hover:bg-opacity-0 duration-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] group-hover:text-black transition shrink-0" />
                      <span className="text-xs font-bold text-white group-hover:text-black tracking-wide whitespace-nowrap">
                        <span className="inline sm:hidden">{isAr ? 'دخول' : 'Sign In'}</span>
                        <span className="hidden sm:inline">
                          {isAr ? 'تسجيل الدخول للمحطة' : 'Sign in to Terminal'}
                        </span>
                      </span>
                    </span>
                  </motion.button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0 min-w-0">
                    <DropdownMenu>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="flex items-center gap-2 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#D4AF37]/50 text-xs text-white transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 min-h-[40px] max-w-[240px] justify-center"
                              title={user.email}
                            >
                              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] flex items-center justify-center text-black font-bold text-xs uppercase shadow-sm overflow-hidden shrink-0">
                                {user.picture ? (
                                  <img
                                    src={user.picture}
                                    alt={user.email}
                                    loading="lazy"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  user.email.charAt(0).toUpperCase()
                                )}
                              </div>
                              <div className="text-left hidden sm:block min-w-0">
                                <div className="text-[11px] font-semibold text-white truncate max-w-[140px] md:max-w-[170px] leading-tight">
                                  {user.email}
                                </div>
                                <div className="text-[9px] font-mono text-[#D4AF37] uppercase font-bold truncate">
                                  {license?.displayName || 'FREE'}
                                </div>
                              </div>
                              <ChevronDown className="w-3 h-3 text-zinc-400 transition-transform shrink-0" />
                            </button>
                          </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent>
                          <span dir="ltr">{user.email}</span>
                        </TooltipContent>
                      </Tooltip>

                      <DropdownMenuContent align="end" className="w-64">
                        <div className="p-3 bg-white/[0.03] rounded-xl border border-white/[0.05] mb-2">
                          <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                            {isAr ? 'الحساب النشط' : 'Active Profile'}
                          </div>
                          <div className="text-xs font-medium text-white truncate mt-0.5" title={user.email}>
                            {user.email}
                          </div>
                          <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px]">
                            <span className="text-zinc-400">{isAr ? 'الباقة:' : 'Plan:'}</span>
                            <span
                              dir="ltr"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                              className="text-[#D4AF37] font-bold uppercase font-mono"
                            >
                              {license?.displayName} {isFreePlan ? '' : `• ${daysLeft}d left`}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] font-mono">
                            <span className="text-zinc-400">{isAr ? 'الرصيد:' : 'Balance:'}</span>
                            <span
                              dir="ltr"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                              className="text-emerald-400 font-bold"
                            >
                              {piecesLeftDisplay}
                            </span>
                          </div>
                          {extraPieces > 0 && (
                            <div className="mt-1 flex items-center justify-between text-[11px] font-mono">
                              <span className="text-zinc-400">{isAr ? 'رصيد إضافي:' : 'Extra Pieces:'}</span>
                              <span
                                dir="ltr"
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                                className="text-emerald-300 font-bold"
                              >
                                +{extraPieces} Pieces
                              </span>
                            </div>
                          )}
                        </div>

                        <DropdownMenuItem
                          onSelect={() => onGoToTerminal()}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-black bg-[#D4AF37] hover:brightness-110 focus:bg-[#F3E5AB] focus:text-black mb-1 font-mono font-bold"
                        >
                          <Sparkles className="w-3.5 h-3.5 fill-black" />
                          <span>{isAr ? 'دخول المحطة' : 'Enter Terminal'}</span>
                        </DropdownMenuItem>

                        {(user.plan === 'free' || isExpiredLocked) && (
                          <DropdownMenuItem
                            onSelect={() => onOpenPricing()}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.12] mb-1"
                          >
                            <Zap className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>
                              {isExpiredLocked
                                ? isAr
                                  ? 'تجديد الباقة'
                                  : 'Renew Plan'
                                : isAr
                                ? 'ترقية الباقة'
                                : 'Upgrade Plan'}
                            </span>
                          </DropdownMenuItem>
                        )}

                        <DropdownMenuSeparator />

                        <DropdownMenuItem
                          onSelect={() => onSignOut(false)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-rose-400 focus:bg-rose-500/15 focus:text-rose-300"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>
            </div>

            {/* ROW 2: Centered Section Navigation Links (wrap allowed, never cut off at 1280/1440/1920) */}
            <div className="hidden xl:flex items-center justify-center flex-wrap gap-1.5 w-full pt-2 border-t border-white/[0.06] text-xs font-medium text-zinc-400">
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
                    className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                      active
                        ? 'text-[#D4AF37] bg-[#D4AF37]/15 border border-[#D4AF37]/40 font-semibold'
                        : 'hover:text-white hover:bg-white/[0.06] border border-transparent'
                    }`}
                  >
                    {isAr ? item.labelAr : item.label}
                  </a>
                );
              })}
            </div>
            </div>
          </div>
        </nav>
      </header>

      {user?.email && (
        <MessagesPanel
          open={messagesOpen}
          onClose={() => setMessagesOpen(false)}
          userEmail={user.email}
          lang={isAr ? 'ar' : 'en'}
        />
      )}
    </TooltipProvider>
  );
};
