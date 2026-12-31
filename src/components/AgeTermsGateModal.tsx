import React, { useState } from 'react';
import { ShieldCheck, FileText, Loader2 } from 'lucide-react';

interface AgeTermsGateModalProps {
  userEmail: string;
  lang?: 'en' | 'ar';
  onAccepted: (acceptedAt: string) => void;
  onOpenLegal: (slug: 'terms' | 'privacy') => void;
  onSignOut: () => void;
}

export const AgeTermsGateModal: React.FC<AgeTermsGateModalProps> = ({
  userEmail,
  lang = 'en',
  onAccepted,
  onOpenLegal,
  onSignOut,
}) => {
  const isAr = lang === 'ar';
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (!checked || submitting) return;
    setSubmitting(true);
    setError(null);
    const nowIso = new Date().toISOString();
    try {
      const res = await fetch('/api/app?action=acceptTerms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: userEmail,
          ageConfirmed18Plus: true,
          termsAccepted: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data?.error ||
            (isAr ? 'تعذر حفظ الموافقة، حاول مرة أخرى.' : 'Could not save confirmation. Please try again.')
        );
        setSubmitting(false);
        return;
      }
      const savedAt = String(data?.terms_accepted_at || nowIso);
      try {
        localStorage.setItem(
          `aqari_terms_gate_v1:${userEmail.trim().toLowerCase()}`,
          JSON.stringify({ accepted: true, terms_accepted_at: savedAt, age_confirmed_18_plus: true })
        );
      } catch {}
      onAccepted(savedAt);
    } catch {
      setError(
        isAr ? 'خطأ في الاتصال بالخادم.' : 'Network error saving your confirmation.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تأكيد العمر والشروط' : 'Age & Terms Confirmation'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/95 p-4 backdrop-blur-xl"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#0b0b0f] p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/logo-main.png"
            alt="AQARI"
            className="h-10 w-10 rounded-xl border border-[#D4AF37]/40 bg-black object-contain p-1 shrink-0"
          />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37]">
              {isAr ? 'مطلوب قبل الدخول' : 'Required Before Entering'}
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
                ? 'منصة عقاري مخصصة للبالغين بعمر 18 سنة فأكثر فقط. جميع التحليلات لأغراض التقييم الأولي ولا تُعد نصيحة مالية أو قانونية أو ضريبية.'
                : 'Aqari is strictly for users aged 18 and older. All underwriting metrics are screening models only and do not constitute financial, legal, or tax advice.'}
            </span>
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

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs font-mono text-rose-200">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={!checked || submitting}
            onClick={handleConfirm}
            className="min-h-[44px] w-full rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isAr ? 'جاري الحفظ...' : 'Saving...'}</span>
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                <span>{isAr ? 'تأكيد والمتابعة إلى المنصة' : 'Confirm & Continue'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] w-full rounded-xl border border-white/10 bg-transparent px-4 py-2 text-xs text-zinc-400 hover:bg-white/[0.05] hover:text-white cursor-pointer"
          >
            {isAr ? 'تسجيل الخروج' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );
};
