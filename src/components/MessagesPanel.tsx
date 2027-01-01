import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MessageSquare, Send, X, CheckCheck, ShieldCheck, Paperclip, CreditCard, ExternalLink } from 'lucide-react';

interface PaymentCardData {
  price?: number;
  pieces?: number;
  days?: number;
  org?: string;
  url: string;
  currency?: string;
  expires?: string | null;
  txn_id?: string | null;
}

interface ChatMessage {
  id: string;
  sender: 'client' | 'admin';
  senderEmail?: string;
  text: string;
  type?: 'text' | 'payment_link';
  paymentLink?: string | null;
  payment_data?: PaymentCardData | null;
  txn_id?: string | null;
  idempotencyKey?: string | null;
  timestamp: string;
  is_read?: boolean;
  read_at?: string | null;
  status?: 'read' | 'unread';
  source?: 'messages' | 'thread';
}

interface MessagesPanelProps {
  open: boolean;
  onClose?: () => void;
  userEmail: string | null | undefined;
  lang?: 'en' | 'ar';
  onUnreadChange?: (count: number) => void;
  embedded?: boolean;
}

const ADMIN_EMAIL = 'loomorastudios@gmail.com';
const POLL_INTERVAL_MS = 15_000;

function formatMessageTime(iso: string, isAr: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  // Western 0-9 numerals in both EN and AR; EN: MM/DD/YYYY, AR: DD/MM/YYYY
  return isAr ? `${dd}/${mm}/${yyyy} ${hh}:${min}` : `${mm}/${dd}/${yyyy} ${hh}:${min}`;
}

function isAdminOnlyLeakedAlert(m: ChatMessage): boolean {
  const text = String(m?.text || '').toLowerCase();
  const typ = String((m as any)?.type || '').toLowerCase();
  if (
    typ === 'benchmark_overdue' ||
    typ === 'security' ||
    typ === 'security_audit' ||
    typ === 'system_alert' ||
    typ === 'admin_alert' ||
    typ === 'benchmark_update'
  ) {
    return true;
  }
  if (
    text.includes('benchmark update overdue') ||
    text.includes('market benchmarks overdue') ||
    text.includes('benchmarks overdue') ||
    text.includes('security audit report') ||
    text.includes('next update in 7 days on')
  ) {
    return true;
  }
  return false;
}

function parsePaymentLinkFromMessage(m: ChatMessage): PaymentCardData | null {
  if (m.type === 'payment_link' && m.payment_data?.url && /^https?:\/\//i.test(m.payment_data.url)) {
    return m.payment_data;
  }
  const explicitUrl = String(m.payment_data?.url || m.paymentLink || '').trim();
  const urlMatch = !explicitUrl
    ? String(m.text || '').match(/(https?:\/\/[^\s]+(?:paddle|checkout|pay)[^\s]*|https?:\/\/[^\s]+)/i)
    : null;
  const candidateUrl = explicitUrl || (urlMatch ? urlMatch[1] : '');
  const looksLikePayment =
    m.type === 'payment_link' ||
    Boolean(explicitUrl) ||
    /payment link|رابط دفع|enterprise custom package/i.test(String(m.text || ''));
  if (!looksLikePayment || !candidateUrl || !/^https?:\/\//i.test(candidateUrl)) {
    return null;
  }
  const text = String(m.text || '');
  const priceMatch = text.match(/(?:amount:\s*[a-z]{3}\s*|\$)([\d,]+(?:\.\d+)?)/i);
  const piecesMatch = text.match(/(?:analyses:\s*|-\s*)(\d+)\s*(?:قطعة|analyses|pieces)?/i);
  const daysMatch = text.match(/(?:duration:\s*|-\s*)(\d+)\s*(?:days|يوم)/i);
  return {
    url: candidateUrl,
    price: m.payment_data?.price ?? (priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : undefined),
    pieces: m.payment_data?.pieces ?? (piecesMatch ? Number(piecesMatch[1]) : undefined),
    days: m.payment_data?.days ?? (daysMatch ? Number(daysMatch[1]) : undefined),
    org: m.payment_data?.org,
    currency: m.payment_data?.currency || 'USD',
    expires: m.payment_data?.expires || null,
    txn_id: m.payment_data?.txn_id || m.txn_id || null,
  };
}

function mergeMessagesById(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byKey = new Map<string, ChatMessage>();
  const keyOf = (m: ChatMessage) => {
    const idem = String(m.idempotencyKey || '').trim().toLowerCase();
    if (idem) return `idem:${idem}`;
    const txn = String(m.txn_id || m.payment_data?.txn_id || '').trim().toLowerCase();
    if (txn) return `txn:${txn}`;
    return m.id;
  };
  for (const m of prev) {
    if (m?.id && !isAdminOnlyLeakedAlert(m)) byKey.set(keyOf(m), m);
  }
  for (const m of incoming) {
    if (!m?.id || isAdminOnlyLeakedAlert(m)) continue;
    const k = keyOf(m);
    const existing = byKey.get(k);
    byKey.set(
      k,
      existing
        ? {
            ...existing,
            ...m,
            read_at: existing.read_at || m.read_at || null,
            is_read: Boolean(existing.read_at || m.read_at || existing.is_read || m.is_read),
            status: existing.read_at || m.read_at || existing.is_read || m.is_read ? 'read' : 'unread',
          }
        : {
            ...m,
            is_read: Boolean(m.read_at || m.is_read || m.status === 'read'),
            status: m.read_at || m.is_read || m.status === 'read' ? 'read' : 'unread',
          }
    );
  }
  return Array.from(byKey.values()).sort((a, b) => {
    const ta = new Date(a.timestamp).getTime() || 0;
    const tb = new Date(b.timestamp).getTime() || 0;
    return ta - tb;
  });
}

export const MessagesPanel: React.FC<MessagesPanelProps> = ({
  open,
  onClose,
  userEmail,
  lang = 'en',
  onUnreadChange,
  embedded = false,
}) => {
  const isAr = lang === 'ar';
  const email = String(userEmail || '').trim().toLowerCase();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [screenshotNote, setScreenshotNote] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedRef = useRef(false);
  const markingReadRef = useRef(false);

  const markThreadReadOnServer = useCallback(async () => {
    if (!email || markingReadRef.current) return;
    markingReadRef.current = true;
    try {
      const res = await fetch('/api/app?action=messageMarkRead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, asAdmin: false }),
      });
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        const nowIso = String(d?.read_at || new Date().toISOString());
        const serverUnread = Number(d?.unread_count ?? d?.unreadCount ?? 0);
        setMessages((prev) =>
          prev.map((m) =>
            m.sender === 'admin'
              ? { ...m, read_at: m.read_at || nowIso, is_read: true, status: 'read' }
              : m
          )
        );
        onUnreadChange?.(serverUnread);
        try {
          window.dispatchEvent(new Event('aqari:notifications-updated'));
        } catch {}
      }
    } catch {
      // Keep UI responsive; next poll retries cleanly
    } finally {
      markingReadRef.current = false;
    }
  }, [email, onUnreadChange]);

  const loadMessages = useCallback(async () => {
    if (!email) return;
    if (!hasLoadedRef.current) setLoading(true);
    setError(null);
    try {
      const msgRes = await fetch(`/api/app?action=getMessages&email=${encodeURIComponent(email)}`, {
        cache: 'no-store',
      });
      if (msgRes.ok) {
        const data = await msgRes.json();
        if (data?.ok) {
          const rawList: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
          const cleanList = rawList
            .filter((m) => m && !isAdminOnlyLeakedAlert(m))
            .map((m) => ({ ...m, source: 'messages' as const }));
          setMessages((prev) => mergeMessagesById(prev, cleanList));
          const serverUnread = Number(data.unread_count ?? data.unreadCount ?? 0);
          if (serverUnread > 0 || cleanList.some((m) => m.sender === 'admin' && !m.read_at)) {
            onUnreadChange?.(0);
            void markThreadReadOnServer();
          } else {
            onUnreadChange?.(0);
          }
        }
      }
      hasLoadedRef.current = true;
    } catch {
      setError(isAr ? 'تعذر تحميل الرسائل الآن.' : 'Could not load messages right now.');
    } finally {
      setLoading(false);
    }
  }, [email, isAr, markThreadReadOnServer, onUnreadChange]);

  // Initial fetch + mark read immediately + 15s polling while visible
  useEffect(() => {
    if ((!open && !embedded) || !email) return;
    onUnreadChange?.(0);
    void loadMessages();
    const timer = window.setInterval(() => {
      void loadMessages();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [open, embedded, email, loadMessages, onUnreadChange]);

  useEffect(() => {
    if (open || embedded) {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  }, [messages.length, open, embedded]);

  if (!open && !embedded) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const baseText = draft.trim();
    const noteText = screenshotNote.trim();
    const fullText = noteText
      ? `${baseText}\n[Screenshot / Attachment Note: ${noteText}]`
      : baseText;
    if (!fullText.trim() || !email || sending) return;
    setSending(true);
    setError(null);
    const idempotencyKey = `cli_${email}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await fetch('/api/app?action=sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: ADMIN_EMAIL,
          email,
          text: fullText,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Send failed');
      }
      if (data.message?.id) {
        setMessages((prev) => mergeMessagesById(prev, [{ ...data.message, source: 'messages' }]));
      }
      setDraft('');
      setScreenshotNote('');
      setShowNoteInput(false);
    } catch (err: any) {
      setError(err?.message || (isAr ? 'تعذر إرسال الرسالة.' : 'Failed to send message.'));
    } finally {
      setSending(false);
    }
  };

  const cardContent = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={
        embedded
          ? 'w-full h-[calc(100vh-190px)] min-h-[520px] rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] text-white shadow-xl flex flex-col overflow-hidden'
          : 'w-full max-w-2xl h-[82vh] max-h-[700px] rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] text-white shadow-2xl flex flex-col overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-[#070B14]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'الرسائل — الإدارة فقط' : 'Messages — Admin Only'}
            </h3>
            <p className="text-[11px] text-zinc-400 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>{ADMIN_EMAIL}</span>
            </p>
          </div>
        </div>
        {!embedded && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق الرسائل' : 'Close messages'}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* WhatsApp-style thread messages (NEVER deleted on mark-as-read) */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5 bg-[radial-gradient(circle_at_top,rgba(212,175,55,0.04),transparent_60%)]">
        {loading ? (
          <div className="text-center text-xs text-zinc-400 py-10">
            {isAr ? 'جارٍ تحميل الرسائل...' : 'Loading messages...'}
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center text-xs text-zinc-400 py-10 space-y-1.5">
            <p className="font-semibold text-zinc-200">
              {isAr
                ? 'لا توجد رسائل بعد. ابدأ محادثة خاصة مع الإدارة.'
                : 'No messages yet. Start a private conversation with Admin.'}
            </p>
            <p className="text-[11px] text-zinc-500">
              {isAr
                ? 'للدعم الفني، مشاكل الدفع، تفعيل الباقة، أو أي استفسار.'
                : 'For app errors, plan activation, payment issues, or any question.'}
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.sender === 'client';
            const isRead = Boolean(m.read_at || m.status === 'read' || m.is_read);
            const paymentCard = !isMine ? parsePaymentLinkFromMessage(m) : null;

            if (paymentCard) {
              const hasSummaryNums =
                Number.isFinite(Number(paymentCard.price)) &&
                Number(paymentCard.price) > 0 &&
                Number.isFinite(Number(paymentCard.pieces)) &&
                Number(paymentCard.pieces) > 0;
              const daysVal =
                Number.isFinite(Number(paymentCard.days)) && Number(paymentCard.days) > 0
                  ? Number(paymentCard.days)
                  : 30;
              const cardTitle = hasSummaryNums
                ? isAr
                  ? `رابط دفع مخصص $${paymentCard.price} - ${paymentCard.pieces} قطعة - ${daysVal} يوم`
                  : `Custom Payment Link $${paymentCard.price} - ${paymentCard.pieces} pieces - ${daysVal} days`
                : isAr
                ? 'رابط دفع مخصص جاهز'
                : 'Custom Payment Link Ready';

              return (
                <div key={m.id} className="flex flex-col items-start">
                  <div className="w-full max-w-[92%] sm:max-w-[82%] rounded-2xl rounded-tl-sm border border-[#D4AF37]/60 bg-gradient-to-br from-[#171207] to-[#0E1626] p-3.5 sm:p-4 shadow-lg space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                          {paymentCard.org
                            ? `${isAr ? 'باقة المؤسسات' : 'Enterprise'} • ${paymentCard.org}`
                            : isAr
                            ? 'فاتورة مخصصة آمنة'
                            : 'Secure Custom Invoice'}
                        </div>
                        <p className="text-sm font-bold text-white leading-snug">{cardTitle}</p>
                        {paymentCard.expires && (
                          <p className="text-[10px] text-zinc-400">
                            {isAr ? `ينتهي في: ${paymentCard.expires}` : `Expires: ${paymentCard.expires}`}
                          </p>
                        )}
                      </div>
                    </div>
                    <a
                      href={paymentCard.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-extrabold text-sm py-2.5 px-4 transition shadow-md cursor-pointer"
                    >
                      <span>{isAr ? 'ادفع الآن' : 'Pay Now'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 pt-0.5">
                      <span dir="ltr">{formatMessageTime(m.timestamp, isAr)}</span>
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>{isRead ? (isAr ? 'مقروء' : 'Read') : isAr ? 'تم التسليم' : 'Delivered'}</span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed border shadow-sm ${
                    isMine
                      ? 'bg-[#D4AF37] text-black border-[#D4AF37] rounded-tr-sm font-medium'
                      : 'bg-[#131C30] text-zinc-100 border-white/10 rounded-tl-sm'
                  }`}
                >
                  <p className="break-words whitespace-pre-line">{m.text}</p>
                  <div
                    className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono ${
                      isMine ? 'text-black/70' : 'text-zinc-400'
                    }`}
                  >
                    <span dir="ltr">{formatMessageTime(m.timestamp, isAr)}</span>
                    <span
                      className={`inline-flex items-center gap-0.5 ${
                        isRead
                          ? isMine
                            ? 'text-sky-900 font-bold'
                            : 'text-emerald-400 font-semibold'
                          : isMine
                          ? 'text-black/50'
                          : 'text-zinc-500'
                      }`}
                      title={isRead ? 'Read' : 'Delivered'}
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      {!isMine && isRead && <span>{isAr ? 'مقروء' : 'Read'}</span>}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="px-4 py-2 bg-rose-950/60 border-t border-rose-500/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Optional Screenshot Note */}
      {showNoteInput && (
        <div className="px-3 pt-2.5 bg-[#070B14] border-t border-white/10">
          <input
            type="text"
            value={screenshotNote}
            onChange={(e) => setScreenshotNote(e.target.value)}
            placeholder={
              isAr
                ? 'ملاحظة أو رابط لقطة الشاشة (اختياري)...'
                : 'Screenshot link or description note (optional)...'
            }
            className="w-full rounded-xl border border-[#D4AF37]/30 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      )}

      {/* Reply Box */}
      <form
        onSubmit={handleSend}
        className="p-3 border-t border-white/10 bg-[#070B14] flex items-center gap-2"
      >
        <button
          type="button"
          onClick={() => setShowNoteInput((v) => !v)}
          title={isAr ? 'إرفاق ملاحظة لقطة شاشة' : 'Attach screenshot note'}
          aria-label={isAr ? 'إرفاق ملاحظة لقطة شاشة' : 'Attach screenshot note'}
          className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
            showNoteInput
              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
              : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white'
          }`}
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            isAr
              ? 'اكتب رسالتك للإدارة...'
              : 'Write your message to Admin...'
          }
          className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold text-sm px-4 py-2.5 disabled:opacity-60 cursor-pointer shrink-0 transition"
        >
          <Send className="w-4 h-4" />
          <span>{isAr ? 'إرسال' : 'Send'}</span>
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return cardContent;
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[10001] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      {cardContent}
    </div>
  );
};
