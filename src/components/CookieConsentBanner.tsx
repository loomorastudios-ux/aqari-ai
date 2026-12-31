import React, { useEffect, useState } from 'react';
import { Cookie, X } from 'lucide-react';

export const COOKIE_CONSENT_KEY = 'aqari_cookie_consent_v1';

export type CookieConsentChoice = 'accepted' | 'rejected';

export interface CookieConsentRecord {
  choice: CookieConsentChoice;
  updated_at: string;
}

export function getStoredCookieConsent(): CookieConsentRecord | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.choice === 'accepted' || parsed?.choice === 'rejected') {
      return {
        choice: parsed.choice,
        updated_at: String(parsed.updated_at || new Date().toISOString()),
      };
    }
  } catch {
    // Ignore storage parse errors
  }
  return null;
}

export function openCookiePreferences(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aqari:open-cookie-prefs'));
  }
}

interface CookieConsentBannerProps {
  lang?: 'en' | 'ar';
  onOpenPrivacy?: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  lang = 'en',
  onOpenPrivacy,
}) => {
  const isAr = lang === 'ar';
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !getStoredCookieConsent();
  });
  const [currentChoice, setCurrentChoice] = useState<CookieConsentChoice | null>(() => {
    if (typeof window === 'undefined') return null;
    return getStoredCookieConsent()?.choice || null;
  });

  useEffect(() => {
    const onOpen = () => {
      setCurrentChoice(getStoredCookieConsent()?.choice || null);
      setVisible(true);
    };
    window.addEventListener('aqari:open-cookie-prefs', onOpen);
    return () => window.removeEventListener('aqari:open-cookie-prefs', onOpen);
  }, []);

  const saveChoice = (choice: CookieConsentChoice) => {
    const record: CookieConsentRecord = {
      choice,
      updated_at: new Date().toISOString(),
    };
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors
    }
    setCurrentChoice(choice);
    setVisible(false);
    window.dispatchEvent(new CustomEvent('aqari:cookie-consent-changed', { detail: record }));
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={isAr ? 'تفضيلات ملفات تعريف الارتباط' : 'Cookie Preferences'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed bottom-4 left-4 right-4 z-[9995] mx-auto max-w-xl rounded-2xl border border-white/15 bg-[#09090d]/95 p-4 sm:p-5 shadow-[0_20px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
          <Cookie className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'إعدادات الخصوصية وملفات الارتباط' : 'Cookie & Privacy Preferences'}
            </h3>
            {currentChoice && (
              <button
                type="button"
                onClick={() => setVisible(false)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-zinc-300">
            {isAr
              ? 'نستخدم ملفات تعريف الارتباط الأساسية فقط لتسجيل الدخول والأمان. لا توجد أدوات تسجيل جلسات أو إعلانات تتبع. رفض غير الأساسية يمنع أي تحليلات اختيارية.'
              : 'We use strictly essential cookies for sign-in and security. We never use session recording or ad trackers. Rejecting disables all non-essential cookies and optional analytics.'}{' '}
            {onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-[#D4AF37] underline cursor-pointer"
              >
                {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
              </button>
            )}
          </p>
          {currentChoice && (
            <p className="text-[11px] font-mono text-zinc-400">
              {isAr ? 'اختيارك الحالي:' : 'Current choice:'}{' '}
              <strong className="text-white">
                {currentChoice === 'accepted'
                  ? isAr
                    ? 'مقبول'
                    : 'Accepted'
                  : isAr
                  ? 'مرفوض (الأساسية فقط)'
                  : 'Rejected (essential only)'}
              </strong>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => saveChoice('rejected')}
              className="min-h-[44px] w-full rounded-xl border border-white/25 bg-white/[0.08] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/[0.14] cursor-pointer"
            >
              {isAr ? 'رفض غير الأساسية' : 'Reject'}
            </button>
            <button
              type="button"
              onClick={() => saveChoice('accepted')}
              className="min-h-[44px] w-full rounded-xl border border-white/25 bg-white/[0.08] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/[0.14] cursor-pointer"
            >
              {isAr ? 'قبول الكل' : 'Accept'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
