import React, { useState, useEffect } from 'react';
import { ShieldCheck, FileText, Loader2, Ban, Calendar } from 'lucide-react';
import { toEnglishDigits } from '../utils/formatters';
import { computeAgeFromDob } from '../utils/ageGateState';

interface AgeTermsGateModalProps {
  mode?: 'guest' | 'account';
  userEmail?: string;
  lang?: 'en' | 'ar';
  initialDob?: string;
  initialUnderageBlocked?: boolean;
  sessionError?: string | null;
  onAccepted: (payload: { acceptedAt: string; birthYear: number; ageConfirmedAt: string }) => void;
  onGuestAccepted?: (payload: { dob: string; birthYear: number; acceptedAt: string }) => void;
  onGuestUnderageBlocked?: (payload: { dob: string; birthYear: number; acceptedAt: string }) => void;
  onOpenLegal: (slug: 'terms' | 'privacy') => void;
  onSignOut?: () => void;
}

function formatDobEnglish(raw: string): string {
  const digits = toEnglishDigits(raw).replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

export const AgeTermsGateModal: React.FC<AgeTermsGateModalProps> = ({
  mode = 'account',
  userEmail = '',
  lang = 'en',
  initialDob = '',
  initialUnderageBlocked = false,
  sessionError = null,
  onAccepted,
  onGuestAccepted,
  onGuestUnderageBlocked,
  onOpenLegal,
  onSignOut,
}) => {
  const isAr = lang === 'ar';
  const isGuest = mode === 'guest';
  const [dob, setDob] = useState(() => (initialDob ? formatDobEnglish(initialDob) : ''));
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [underageBlocked, setUnderageBlocked] = useState(Boolean(initialUnderageBlocked));

  useEffect(() => {
    if (initialUnderageBlocked) {
      setUnderageBlocked(true);
    }
  }, [initialUnderageBlocked]);

  // Block Escape key and prevent any accidental modal dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const dobNormalized = toEnglishDigits(dob).trim();
  const dobIsValidFormat = /^\d{4}-\d{2}-\d{2}$/.test(dobNormalized);

  const handleConfirm = async () => {
    if (!dobIsValidFormat || !checked || submitting || underageBlocked) {
      if (!dobIsValidFormat && !submitting) {
        setError(
          isAr
            ? 'أدخل تاريخ الميلاد بصيغة YYYY-MM-DD بأرقام إنجليزية.'
            : 'Enter date of birth in YYYY-MM-DD format using English digits.'
        );
      }
      return;
    }

    const dobCheck = computeAgeFromDob(dobNormalized);
    if (!dobCheck.valid || typeof dobCheck.birthYear !== 'number') {
      setError(
        isAr
          ? 'يرجى إدخال تاريخ ميلاد صحيح في الماضي.'
          : dobCheck.error || 'Please enter a valid past date of birth.'
      );
      return;
    }

    const nowIso = new Date().toISOString();

    if (isGuest) {
      if (!dobCheck.isAdult) {
        setUnderageBlocked(true);
        setError(
          isAr
            ? 'منصة دارزونيك مخصصة حصرياً لمن أعمارهم 18 عاماً فأكثر.'
            : 'DARZONIQ AI is strictly for users 18 years or older.'
        );
        onGuestUnderageBlocked?.({
          dob: dobNormalized,
          birthYear: dobCheck.birthYear,
          acceptedAt: nowIso,
        });
        return;
      }
      onGuestAccepted?.({
        dob: dobNormalized,
        birthYear: dobCheck.birthYear,
        acceptedAt: nowIso,
      });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/app?action=acceptTerms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          email: userEmail,
          dob: dobNormalized,
          ageConfirmed18Plus: true,
          termsAccepted: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && (data?.code === 'UNDER_18_BLOCKED' || data?.underage_blocked)) {
        setUnderageBlocked(true);
        setError(
          isAr
            ? 'منصة دارزونيك مخصصة حصرياً لمن أعمارهم 18 عاماً فأكثر. تم إغلاق الحساب ولا يمكن الدخول أو الشراء.'
            : data?.error ||
                'DARZONIQ AI is strictly for users 18 years or older. Your account has been blocked and cannot access the platform or make purchases.'
        );
        setSubmitting(false);
        return;
      }
      if (!res.ok || data?.ok === false || !data?.birthYear || !data?.ageConfirmedAt) {
        const codeTag = data?.code ? `[${data.code}] ` : `[HTTP ${res.status}] `;
        const detailTag = data?.detail ? ` — ${String(data.detail)}` : '';
        const errMsg = `${codeTag}${data?.error || 'Could not persist age confirmation in Redis.'}${detailTag}`;
        console.error('[AgeGate] Save failed:', { status: res.status, data });
        setError(errMsg);
        setSubmitting(false);
        return;
      }
      const savedAt = String(data.terms_accepted_at || data.ageConfirmedAt || nowIso);
      const savedBirthYear = Number(data.birthYear);
      const savedAgeConfirmedAt = String(data.ageConfirmedAt);
      if (!Number.isFinite(savedBirthYear) || savedBirthYear < 1900) {
        console.error('[AgeGate] Invalid birthYear returned:', data);
        setError('[INVALID_RESPONSE] Server returned invalid birthYear. Refusing to enter app.');
        setSubmitting(false);
        return;
      }
      onAccepted({
        acceptedAt: savedAt,
        birthYear: savedBirthYear,
        ageConfirmedAt: savedAgeConfirmedAt,
      });
    } catch (err: any) {
      const msg = err?.message || 'Network error saving your confirmation.';
      console.error('[AgeGate] Network error:', err);
      setError(`[NETWORK_ERROR] ${msg}`);
      setSubmitting(false);
    }
  };

  if (underageBlocked) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={isAr ? 'تم حظر الحساب — أقل من 18 عاماً' : 'Account Blocked — Under 18'}
        dir={isAr ? 'rtl' : 'ltr'}
        className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/95 p-4 backdrop-blur-xl"
      >
        <div className="w-full max-w-md rounded-2xl border border-rose-500/50 bg-[#0b0b0f] p-6 sm:p-7 shadow-2xl space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-950/60">
            <Ban className="h-7 w-7 text-rose-400" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-white">
              {isAr ? 'الحساب مغلق — العمر أقل من 18 عاماً' : 'Account Closed — Under 18'}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-300">
              {isAr
                ? 'منصة DARZONIQ AI (دارزونيك) مخصصة حصرياً للمستخدمين بعمر 18 سنة فأكثر وفق الشروط والأحكام. لا يمكنك الدخول أو تنفيذ أي عملية شراء.'
                : 'DARZONIQ AI is strictly for users 18 years or older per our Terms of Service. Access and purchases are permanently blocked for this account.'}
            </p>
          </div>
          {!isGuest && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] w-full rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-sm font-bold text-white cursor-pointer transition"
            >
              {isAr ? 'تسجيل الخروج' : 'Sign Out'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تأكيد تاريخ الميلاد والشروط' : 'Age & Terms Confirmation'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/95 p-4 backdrop-blur-xl"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#0b0b0f] p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/darzoniq-icon-v3-192.png"
            alt="DARZONIQ AI"
            className="h-10 w-10 rounded-xl border border-[#D4AF37]/40 bg-[#00020f] object-contain p-0.5 shrink-0"
          />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37]">
              {isAr ? 'مطلوب قبل الدخول • DARZONIQ AI' : 'Required Before Entering • DARZONIQ AI'}
            </div>
            <h2 className="text-lg font-bold text-white">
              {isAr ? 'تأكيد العمر والشروط والخصوصية' : 'Age & Legal Confirmation'}
            </h2>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs leading-relaxed text-zinc-300 space-y-2">
          <p className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <span>
              {isAr
                ? 'منصة DARZONIQ AI (دارزونيك) مخصصة للبالغين بعمر 18 سنة فأكثر فقط. جميع التحليلات لأغراض التقييم الأولي ولا تُعد نصيحة مالية أو قانونية أو ضريبية.'
                : 'DARZONIQ AI is strictly for users aged 18 and older. All underwriting metrics are screening models only and do not constitute financial, legal, or tax advice.'}
            </span>
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="dz-dob-input"
            className="flex items-center gap-1.5 text-xs font-medium text-zinc-200"
          >
            <Calendar className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>
              {isAr ? 'تاريخ الميلاد (YYYY-MM-DD)' : 'Date of Birth (YYYY-MM-DD)'}
            </span>
          </label>
          <input
            id="dz-dob-input"
            type="text"
            inputMode="numeric"
            lang="en"
            dir="ltr"
            data-numeric="true"
            required
            autoComplete="bday"
            maxLength={10}
            placeholder="YYYY-MM-DD"
            value={dob}
            onChange={(e) => {
              setDob(formatDobEnglish(e.target.value));
              if (error) setError(null);
            }}
            className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black/70 px-3.5 py-2 text-sm text-white font-mono outline-none focus:border-[#D4AF37] transition"
          />
          <p className="text-[11px] text-zinc-500 leading-snug">
            {isAr
              ? 'نحفظ سنة الميلاد وتاريخ التأكيد فقط (0123456789) للتحقق من شرط العمر (18+).'
              : 'We store only your birth year and confirmation date to enforce the 18+ requirement.'}
          </p>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-white/15 bg-black/60 p-3.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              setChecked(e.target.checked);
              if (error) setError(null);
            }}
            className="mt-0.5 h-5 w-5 accent-[#D4AF37] shrink-0 cursor-pointer"
          />
          <span className="text-xs leading-relaxed text-zinc-100 font-medium">
            {isAr ? (
              <>
                أؤكد أن عمري 18 عاماً فأكثر وأوافق على{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }}
                  className="text-[#D4AF37] underline cursor-pointer"
                >
                  الشروط والأحكام
                </button>{' '}
                و
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }}
                  className="text-[#D4AF37] underline cursor-pointer"
                >
                  سياسة الخصوصية
                </button>
              </>
            ) : (
              <>
                I confirm I am 18+ and agree to{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }}
                  className="text-[#D4AF37] underline cursor-pointer"
                >
                  Terms
                </button>{' '}
                &amp;{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }}
                  className="text-[#D4AF37] underline cursor-pointer"
                >
                  Privacy
                </button>
              </>
            )}
          </span>
        </label>

        {(error || sessionError) && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs font-mono text-rose-200">
            {error || sessionError}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={!dobIsValidFormat || !checked || submitting}
            onClick={handleConfirm}
            className="min-h-[44px] w-full rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isAr ? 'جاري التحقق...' : 'Verifying...'}</span>
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                <span>{isAr ? 'تأكيد والمتابعة إلى المنصة' : 'Confirm & Continue'}</span>
              </>
            )}
          </button>
          {!isGuest && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-transparent px-4 py-2 text-xs text-zinc-400 hover:bg-white/[0.05] hover:text-white cursor-pointer"
            >
              {isAr ? 'تسجيل الخروج' : 'Sign out'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
