import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MessageSquare, Send, X, CheckCheck, ShieldCheck, Paperclip } from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'client' | 'admin';
  senderEmail?: string;
  text: string;
  timestamp: string;
  is_read?: boolean;
  read_at?: string | null;
  status?: 'read' | 'unread';
  source?: 'thread' | 'notification';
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

function mergeMessagesById(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of prev) {
    if (m?.id) byId.set(m.id, m);
  }
  for (const m of incoming) {
    if (!m?.id) continue;
    const existing = byId.get(m.id);
    byId.set(
      m.id,
      existing
        ? {
            ...existing,
            ...m,
            read_at: existing.read_at || m.read_at || null,
            is_read: Boolean(existing.read_at || m.read_at || existing.is_read || m.is_read),
          }
        : {
            ...m,
            is_read: Boolean(m.read_at || m.is_read),
          }
    );
  }
  return Array.from(byId.values()).sort((a, b) => {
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
  const [markedReadIds, setMarkedReadIds] = useState<Set<string>>(new Set());
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedRef = useRef(false);

  const loadMessages = useCallback(async () => {
    if (!email) return;
    if (!hasLoadedRef.current) setLoading(true);
    setError(null);
    try {
      const [msgRes, notifyRes] = await Promise.all([
        fetch(`/api/app?action=getMessages&email=${encodeURIComponent(email)}`),
        fetch(`/api/app?action=notifyGet&email=${encodeURIComponent(email)}&page=1&limit=50`).catch(
          () => null
        ),
      ]);

      const incoming: ChatMessage[] = [];
      let threadUnread = 0;

      if (msgRes.ok) {
        const data = await msgRes.json();
        if (data?.ok) {
          const list: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
          for (const m of list) {
            incoming.push({ ...m, source: 'thread' });
          }
          threadUnread = Number(data.unread_count ?? data.unreadCount ?? 0);
        }
      }

      // Include Admin/Broadcast notifications in Messages history so clearing the Bell NEVER loses a message
      if (notifyRes && notifyRes.ok) {
        const nData = await notifyRes.json();
        const notifs = Array.isArray(nData?.notifications) ? nData.notifications : [];
        for (const n of notifs) {
          if (!n?.id) continue;
          const textParts = [n.title, n.body].filter(Boolean).join('\n');
          incoming.push({
            id: `notif_${n.id}`,
            sender: 'admin',
            senderEmail: ADMIN_EMAIL,
            text: textParts || 'Admin Notification',
            timestamp: n.created_at || new Date().toISOString(),
            is_read: Boolean(n.is_read),
            source: 'notification',
          });
        }
      }

      setMessages((prev) => mergeMessagesById(prev, incoming));
      onUnreadChange?.(threadUnread);
      hasLoadedRef.current = true;
    } catch {
      setError(isAr ? 'تعذر تحميل الرسائل الآن.' : 'Could not load messages right now.');
    } finally {
      setLoading(false);
    }
  }, [email, isAr, onUnreadChange]);

  // Initial fetch + 15s polling while visible
  useEffect(() => {
    if ((!open && !embedded) || !email) return;
    loadMessages();
    const timer = window.setInterval(loadMessages, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [open, embedded, email, loadMessages]);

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
    try {
      const res = await fetch('/api/app?action=sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: ADMIN_EMAIL,
          email,
          text: fullText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Send failed');
      }
      if (data.message?.id) {
        setMessages((prev) => mergeMessagesById(prev, [{ ...data.message, source: 'thread' }]));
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

  const handleMarkMessageRead = (msg: ChatMessage) => {
    setMarkedReadIds((prev) => new Set([...prev, msg.id]));
    if (msg.source === 'notification') {
      const rawId = msg.id.replace(/^notif_/, '');
      fetch('/api/app?action=notifyMarkRead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rawId, email }),
      }).catch(() => {});
    } else {
      fetch('/api/app?action=messageMarkRead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, messageId: msg.id, asAdmin: false }),
      })
        .then((r) => r.json())
        .then((d) => {
          const serverUnread = d?.unread_count ?? d?.unreadCount;
          if (typeof serverUnread === 'number') {
            onUnreadChange?.(serverUnread);
          }
        })
        .catch(() => {});
    }
  };

  const cardContent = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={
        embedded
          ? 'w-full h-[calc(100vh-190px)] min-h-[520px] rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] text-white shadow-xl flex flex-col overflow-hidden'
          : 'w-full max-w-2xl h-[80vh] max-h-[680px] rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] text-white shadow-2xl flex flex-col overflow-hidden'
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

      {/* Messages List (NEVER deleted on mark-as-read) */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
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
            const isRead = Boolean(m.read_at || m.status === 'read' || m.is_read || markedReadIds.has(m.id));
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed border ${
                    isMine
                      ? 'bg-[#D4AF37] text-black border-[#D4AF37] font-medium'
                      : 'bg-[#131C30] text-zinc-100 border-white/10'
                  }`}
                >
                  <p className="break-words whitespace-pre-line">
                    {m.text.split(/(https?:\/\/[^\s]+)/g).map((part, idx) =>
                      /^https?:\/\//i.test(part) ? (
                        <a
                          key={idx}
                          href={part}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`underline font-bold break-all ${
                            isMine ? 'text-black' : 'text-[#D4AF37] hover:text-[#F3E5AB]'
                          }`}
                        >
                          {part}
                        </a>
                      ) : (
                        <React.Fragment key={idx}>{part}</React.Fragment>
                      )
                    )}
                  </p>
                  <div
                    className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] font-mono ${
                      isMine ? 'text-black/70' : 'text-zinc-400'
                    }`}
                  >
                    <span dir="ltr">{formatMessageTime(m.timestamp, isAr)}</span>
                    {!isMine && !isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkMessageRead(m)}
                        className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>{isAr ? 'تحديد كمقروء' : 'Mark As Read'}</span>
                      </button>
                    )}
                    {!isMine && isRead && (
                      <span className="text-emerald-400 font-semibold">
                        {isAr ? 'مقروء' : 'Read'}
                      </span>
                    )}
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
