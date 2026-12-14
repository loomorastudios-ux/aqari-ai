import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MessageSquare, Send, X, CheckCheck, ShieldCheck } from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'client' | 'admin';
  senderEmail?: string;
  text: string;
  timestamp: string;
  is_read?: boolean;
}

interface MessagesPanelProps {
  open: boolean;
  onClose: () => void;
  userEmail: string | null | undefined;
  lang?: 'en' | 'ar';
  onUnreadChange?: (count: number) => void;
}

const ADMIN_EMAIL = 'loomorastudios@gmail.com';

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd}/${yyyy} ${hh}:${min}`;
}

export const MessagesPanel: React.FC<MessagesPanelProps> = ({
  open,
  onClose,
  userEmail,
  lang = 'en',
  onUnreadChange,
}) => {
  const isAr = lang === 'ar';
  const email = String(userEmail || '').trim().toLowerCase();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markedReadIds, setMarkedReadIds] = useState<Set<string>>(new Set());
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadMessages = useCallback(async () => {
    if (!email) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/app?action=getMessages&email=${encodeURIComponent(email)}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data?.ok) {
        const list: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        setMessages(list);
        onUnreadChange?.(Number(data.unreadCount || 0));
      }
    } catch {
      setError(isAr ? 'تعذر تحميل الرسائل الآن.' : 'Could not load messages right now.');
    } finally {
      setLoading(false);
    }
  }, [email, isAr, onUnreadChange]);

  useEffect(() => {
    if (open && email) {
      loadMessages();
    }
  }, [open, email, loadMessages]);

  useEffect(() => {
    if (open) {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  }, [messages, open]);

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !email || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/app?action=sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: ADMIN_EMAIL,
          email,
          text,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Send failed');
      }
      setMessages((prev) => [...prev, data.message]);
      setDraft('');
    } catch (err: any) {
      setError(err?.message || (isAr ? 'تعذر إرسال الرسالة.' : 'Failed to send message.'));
    } finally {
      setSending(false);
    }
  };

  const handleMarkMessageRead = (id: string) => {
    setMarkedReadIds((prev) => new Set([...prev, id]));
    onUnreadChange?.(0);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[10001] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl h-[80vh] max-h-[680px] rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] text-white shadow-2xl flex flex-col overflow-hidden">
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
          <button
            type="button"
            onClick={onClose}
            aria-label="Close messages"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages List (NEVER deleted on mark-as-read) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="text-center text-xs text-zinc-400 py-10">
              {isAr ? 'جارٍ تحميل الرسائل...' : 'Loading messages...'}
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center text-xs text-zinc-400 py-10">
              {isAr
                ? 'لا توجد رسائل بعد. ابدأ محادثة خاصة مع الإدارة.'
                : 'No messages yet. Start a private conversation with Admin.'}
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.sender === 'client';
              const isRead = Boolean(m.is_read || markedReadIds.has(m.id));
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
                    <p className="break-words">{m.text}</p>
                    <div
                      className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] font-mono ${
                        isMine ? 'text-black/70' : 'text-zinc-400'
                      }`}
                    >
                      <span>{formatMessageTime(m.timestamp)}</span>
                      {!isMine && !isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkMessageRead(m.id)}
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

        {/* Reply Box */}
        <form
          onSubmit={handleSend}
          className="p-3 border-t border-white/10 bg-[#070B14] flex items-center gap-2"
        >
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
    </div>
  );
};
