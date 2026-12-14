import React, { useState } from 'react';
import { MessageSquareHeart, Star, Send, CheckCircle2, AlertTriangle } from 'lucide-react';

interface HomepageFeedbackSectionProps {
  userEmail?: string | null;
  lang?: 'en' | 'ar';
}

const FEEDBACK_TYPES_EN = [
  { value: 'Suggestion', label: 'Suggestion' },
  { value: 'Issue', label: 'Issue' },
  { value: 'Praise', label: 'Praise' },
  { value: 'Question', label: 'Question' },
];

const FEEDBACK_TYPES_AR = [
  { value: 'Suggestion', label: 'اقتراح' },
  { value: 'Issue', label: 'مشكلة' },
  { value: 'Praise', label: 'مدح' },
  { value: 'Question', label: 'سؤال' },
];

export const HomepageFeedbackSection: React.FC<HomepageFeedbackSectionProps> = ({
  userEmail,
  lang = 'en',
}) => {
  const isAr = lang === 'ar';
  const [name, setName] = useState('');
  const [type, setType] = useState('Suggestion');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const types = isAr ? FEEDBACK_TYPES_AR : FEEDBACK_TYPES_EN;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMsg = message.trim();
    if (!cleanMsg || submitting) return;

    setSubmitting(true);
    setToast(null);
    try {
      const res = await fetch('/api/app?action=submitFeedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          type,
          rating,
          message: cleanMsg,
          user_email: userEmail || 'guest@aqari-ai.local',
          source: 'homepage_feedback',
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setName('');
      setType('Suggestion');
      setRating(5);
      setMessage('');
      setToast({
        kind: 'ok',
        text: isAr
          ? 'شكراً لك! وصلت ملاحظتك للإدارة ✅'
          : 'Thank you! Your feedback reached Admin ✅',
      });
    } catch {
      setToast({
        kind: 'err',
        text: isAr
          ? 'تعذر إرسال الملاحظة حالياً، يرجى المحاولة لاحقاً.'
          : 'Could not reach server. Please try again in a moment.',
      });
    } finally {
      setSubmitting(false);
      setTimeout(() => setToast(null), 5000);
    }
  };

  return (
    <section
      id="feedback"
      dir={isAr ? 'rtl' : 'ltr'}
      className="px-4 lg:px-8 max-w-4xl mx-auto relative z-10 py-10"
    >
      <div className="glass-panel rounded-2xl border border-[#D4AF37]/30 bg-[#0B1220]/90 p-6 sm:p-8 shadow-xl">
        <div className="text-center space-y-2 mb-6">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-[#D4AF37]">
            <MessageSquareHeart className="w-4 h-4" />
            <span>{isAr ? 'شاركنا تجربتك' : 'Feedback'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            {isAr
              ? 'رأيك يهمنا - شاركنا ملاحظاتك'
              : 'Share Your Feedback - Your Opinion Matters'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                {isAr ? 'الاسم (اختياري)' : 'Name (Optional)'}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isAr ? 'مثال: أحمد' : 'e.g. Alex'}
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                {isAr ? 'نوع الملاحظة' : 'Type'}
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {types.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-300 mb-1.5">
              {isAr ? 'التقييم (1 - 5)' : 'Rating (1 - 5)'}
            </label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <button
                  key={starVal}
                  type="button"
                  onClick={() => setRating(starVal)}
                  aria-label={isAr ? `تقييم ${starVal} من 5` : `Rate ${starVal} out of 5`}
                  className="p-1.5 rounded-lg hover:bg-white/5 transition cursor-pointer"
                >
                  <Star
                    className={`w-6 h-6 ${
                      starVal <= rating
                        ? 'fill-[#D4AF37] text-[#D4AF37]'
                        : 'text-zinc-600'
                    }`}
                  />
                </button>
              ))}
              <span className="text-xs font-mono text-zinc-400 mx-2">
                {rating} / 5
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-300 mb-1.5">
              {isAr ? 'رسالتك *' : 'Message *'}
            </label>
            <textarea
              required
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                isAr
                  ? 'اكتب اقتراحك أو ملاحظتك أو سؤالك...'
                  : 'Write your suggestion, issue, praise, or question...'
              }
              className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !message.trim()}
            data-testid="homepage-feedback-submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold text-sm px-6 py-3 transition disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {submitting
                ? isAr
                  ? 'جارٍ الإرسال...'
                  : 'Sending...'
                : isAr
                ? 'إرسال ملاحظتك'
                : 'Send Feedback'}
            </span>
          </button>
        </form>

        {toast && (
          <div
            data-testid="homepage-feedback-toast"
            className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
              toast.kind === 'ok'
                ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
                : 'border-rose-500/40 bg-rose-950/60 text-rose-200'
            }`}
          >
            {toast.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}
      </div>
    </section>
  );
};
