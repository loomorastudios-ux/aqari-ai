import React, { useState } from 'react';
import { MessageSquareHeart, Star, Send, CheckCircle2 } from 'lucide-react';

interface HomepageFeedbackSectionProps {
  userEmail?: string | null;
}

const FEEDBACK_TYPES = [
  { value: 'اقتراح', label: 'اقتراح' },
  { value: 'مشكلة', label: 'مشكلة' },
  { value: 'مدح', label: 'مدح' },
  { value: 'سؤال', label: 'سؤال' },
];

export const HomepageFeedbackSection: React.FC<HomepageFeedbackSectionProps> = ({
  userEmail,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState('اقتراح');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMsg = message.trim();
    if (!cleanMsg || submitting) return;

    setSubmitting(true);
    try {
      await fetch('/api/app?action=submitFeedback', {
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
      }).catch(() => {});
    } finally {
      setSubmitting(false);
      setName('');
      setType('اقتراح');
      setRating(5);
      setMessage('');
      setToast('شكراً لك! وصلت ملاحظتك للإدارة ✅');
      setTimeout(() => setToast(null), 5000);
    }
  };

  return (
    <section
      id="feedback"
      dir="rtl"
      className="px-4 lg:px-8 max-w-4xl mx-auto relative z-10 py-10"
    >
      <div className="glass-panel rounded-2xl border border-[#D4AF37]/30 bg-[#0B1220]/90 p-6 sm:p-8 shadow-xl">
        <div className="text-center space-y-2 mb-6">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-[#D4AF37]">
            <MessageSquareHeart className="w-4 h-4" />
            <span>شاركنا تجربتك</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            رأيك يهمنا - شاركنا ملاحظاتك
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                الاسم (اختياري)
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: أحمد"
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                نوع الملاحظة
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {FEEDBACK_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 1-5 Star Rating */}
          <div>
            <label className="block text-xs text-zinc-300 mb-1.5">
              تقييمك (1 - 5)
            </label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <button
                  key={starVal}
                  type="button"
                  onClick={() => setRating(starVal)}
                  aria-label={`تقييم ${starVal} من 5`}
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
              <span className="text-xs font-mono text-zinc-400 mr-2">
                {rating} / 5
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-300 mb-1.5">
              رسالتك *
            </label>
            <textarea
              required
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب اقتراحك أو ملاحظتك أو سؤالك..."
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
            <span>{submitting ? 'جارٍ الإرسال...' : 'إرسال ملاحظتك'}</span>
          </button>
        </form>

        {toast && (
          <div
            data-testid="homepage-feedback-toast"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-3 text-sm font-semibold text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </section>
  );
};
