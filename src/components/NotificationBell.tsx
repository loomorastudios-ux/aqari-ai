import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, X, MessageSquare, Reply, Send } from 'lucide-react';
import {
  playWhatsAppDingAndVibrate,
  registerNotificationServiceWorkerAndSubscribe,
  syncExistingPushSubscription,
} from '../utils/whatsappSound';

export interface AppNotificationItem {
  id: string;
  user_email: string;
  type: string;
  title: string;
  body: string;
  link: string;
  important?: boolean;
  is_read: boolean;
  created_at: string;
}

interface NotificationBellProps {
  userEmail: string | null | undefined;
  isMobile?: boolean;
  onNavigate?: (link: string) => void;
}

const POLL_INTERVAL_MS = 30_000;
const PAGE_LIMIT = 20;
const CARD_AUTO_HIDE_MS = 8_000;

function formatNotifyTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'الآن';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

function getBrowserNotifPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  userEmail,
  isMobile = false,
  onNavigate,
}) => {
  const email = String(userEmail || '').trim().toLowerCase();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  // Full-screen permission popup right after login
  const [showPermissionPopup, setShowPermissionPopup] = useState(false);
  const [notifChoice, setNotifChoice] = useState<string>(() => {
    try {
      return localStorage.getItem('notif_choice') || '';
    } catch {
      return '';
    }
  });
  const [showDeniedHelp, setShowDeniedHelp] = useState(false);

  // WhatsApp-style stacked incoming message cards (newest on top)
  const [incomingCards, setIncomingCards] = useState<AppNotificationItem[]>([]);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [replySentMsg, setReplySentMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);
  const cardTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const hoveredCardIdsRef = useRef<Set<string>>(new Set());
  const popupShownForEmailRef = useRef<string | null>(null);

  const scheduleCardAutoHide = useCallback((id: string) => {
    const existing = cardTimersRef.current.get(id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      if (!hoveredCardIdsRef.current.has(id)) {
        setIncomingCards((prev) => prev.filter((c) => c.id !== id));
        cardTimersRef.current.delete(id);
      }
    }, CARD_AUTO_HIDE_MS);
    cardTimersRef.current.set(id, timer);
  }, []);

  const dismissCard = useCallback((id: string) => {
    const existing = cardTimersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      cardTimersRef.current.delete(id);
    }
    hoveredCardIdsRef.current.delete(id);
    setIncomingCards((prev) => prev.filter((c) => c.id !== id));
    if (replyOpenId === id) {
      setReplyOpenId(null);
      setReplyText('');
    }
  }, [replyOpenId]);

  const showIncomingWhatsAppCard = useCallback(
    (n: AppNotificationItem) => {
      setIncomingCards((prev) => {
        if (prev.some((x) => x.id === n.id)) return prev;
        return [n, ...prev].slice(0, 5);
      });
      playWhatsAppDingAndVibrate();
      scheduleCardAutoHide(n.id);

      // Browser/Phone push notification if tab is in background or permission granted
      try {
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted' &&
          document.visibilityState !== 'visible'
        ) {
          new window.Notification('DARZONIQ - دارزونيك', {
            body: String(n.body || n.title || '').slice(0, 140),
            icon: '/darzoniq-icon-v3-192.png',
            badge: '/darzoniq-icon-v3-192.png',
          });
        }
      } catch {
        // Ignore restricted iframe errors
      }
    },
    [scheduleCardAutoHide]
  );

  const fetchNotifications = useCallback(
    async (targetPage = 1, append = false) => {
      if (!email) return;
      try {
        if (append) setLoading(true);
        const res = await fetch(
          `/api/app?action=notifyGet&email=${encodeURIComponent(email)}&page=${targetPage}&limit=${PAGE_LIMIT}&t=${Date.now()}`,
          { method: 'GET', cache: 'no-store', credentials: 'include' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.ok && !data?.success) return;
        const list: AppNotificationItem[] = Array.isArray(data.notifications)
          ? data.notifications
          : [];
        setUnreadCount(Number(data.unreadCount || 0));
        setHasMore(Boolean(data.hasMore));
        setPage(targetPage);

        if (!append && initialLoadedRef.current) {
          const fresh = list.filter((n) => !n.is_read && !seenIdsRef.current.has(n.id));
          for (const item of fresh.slice(0, 3)) {
            showIncomingWhatsAppCard(item);
          }
        }

        for (const n of list) seenIdsRef.current.add(n.id);
        initialLoadedRef.current = true;

        const unreadOnly = list.filter((n) => !n.is_read);
        if (append) {
          setItems((prev) => {
            const existing = new Set(prev.map((x) => x.id));
            return [...prev, ...unreadOnly.filter((x) => !existing.has(x.id))];
          });
        } else {
          setItems(unreadOnly);
        }
      } catch {
        // Silent retry on next 30s poll
      } finally {
        setLoading(false);
      }
    },
    [email, showIncomingWhatsAppCard]
  );

  // Show full-screen Permission Popup IMMEDIATELY after login if not granted
  useEffect(() => {
    if (!email) {
      popupShownForEmailRef.current = null;
      setShowPermissionPopup(false);
      return;
    }
    // Avoid duplicating popup on mobile+desktop mounted instances simultaneously
    if (isMobile) return;

    if (popupShownForEmailRef.current === email) return;
    popupShownForEmailRef.current = email;

    const browserPerm = getBrowserNotifPermission();
    let storedChoice = '';
    try {
      storedChoice = localStorage.getItem('notif_choice') || '';
    } catch {
      storedChoice = '';
    }

    if (browserPerm === 'granted' || storedChoice === 'granted') {
      setNotifChoice('granted');
      setShowPermissionPopup(false);
      syncExistingPushSubscription(email).catch(() => {});
      return;
    }
    if (browserPerm === 'denied' || storedChoice === 'denied') {
      setNotifChoice('denied');
      setShowPermissionPopup(false);
      return;
    }
    if (storedChoice === 'later' || storedChoice === 'dismissed' || browserPerm === 'unsupported') {
      setShowPermissionPopup(false);
      return;
    }
    // Show permission prompt once after login
    setShowPermissionPopup(true);
  }, [email, isMobile]);

  // Listen for immediate custom incoming notification events (e.g., instant test push)
  useEffect(() => {
    if (!email || isMobile) return;
    const onCustomIncoming = (e: Event) => {
      const detail = (e as CustomEvent<AppNotificationItem>).detail;
      if (detail && (detail.title || detail.body)) {
        const normalized: AppNotificationItem = {
          id: detail.id || `live_${Date.now()}`,
          user_email: detail.user_email || email,
          type: detail.type || 'info',
          title: detail.title || 'DARZONIQ AI - رسالة جديدة',
          body: detail.body || '',
          link: detail.link || '/app',
          is_read: false,
          created_at: detail.created_at || new Date().toISOString(),
        };
        setItems((prev) => [normalized, ...prev]);
        setUnreadCount((c) => c + 1);
        showIncomingWhatsAppCard(normalized);
      }
    };
    window.addEventListener('aqari:incoming-notification', onCustomIncoming);
    const onRefresh = () => {
      void fetchNotifications(1, false);
    };
    window.addEventListener('aqari:notifications-updated', onRefresh);
    return () => {
      window.removeEventListener('aqari:incoming-notification', onCustomIncoming);
      window.removeEventListener('aqari:notifications-updated', onRefresh);
    };
  }, [email, isMobile, showIncomingWhatsAppCard, fetchNotifications]);

  // Poll every 30s (NOT faster)
  useEffect(() => {
    if (!email) {
      setItems([]);
      setUnreadCount(0);
      initialLoadedRef.current = false;
      seenIdsRef.current = new Set();
      return;
    }
    fetchNotifications(1, false);
    const interval = setInterval(() => {
      fetchNotifications(1, false);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [email, fetchNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  // Cleanup card timers on unmount
  useEffect(() => {
    return () => {
      cardTimersRef.current.forEach((t) => clearTimeout(t));
      cardTimersRef.current.clear();
    };
  }, []);

  if (!email) return null;

  const handleEnableNotifications = async () => {
    const res = await registerNotificationServiceWorkerAndSubscribe(email);
    setNotifChoice(res.permission === 'granted' ? 'granted' : res.permission === 'denied' ? 'denied' : 'later');
    setShowPermissionPopup(false);
  };

  const handleLater = () => {
    try {
      localStorage.setItem('notif_choice', 'later');
    } catch {
      // Ignore storage errors
    }
    setNotifChoice('later');
    setShowPermissionPopup(false);
  };

  const handleMarkRead = (item: AppNotificationItem) => {
    // Bell is ONLY an alert: remove from Bell list immediately, NEVER delete message from DB/Messages
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    if (!item.is_read) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    fetch('/api/app?action=notifyMarkRead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, email }),
    }).catch(() => {});
  };

  const handleNotificationClick = (item: AppNotificationItem) => {
    handleMarkRead(item);
    dismissCard(item.id);
    setOpen(false);
    // Open Messages page so the message stays visible there as Read
    try {
      window.dispatchEvent(new CustomEvent('aqari:open-messages', { detail: { notificationId: item.id } }));
    } catch {
      // Ignore event dispatch errors
    }
    if (item.link) {
      if (onNavigate) {
        onNavigate(item.link);
      } else if (item.link.startsWith('#')) {
        const el = document.querySelector(item.link);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const handleMarkAllRead = () => {
    // Clear all alerts from the Bell list immediately; messages stay visible in Messages page as Read
    setItems([]);
    setUnreadCount(0);
    fetch('/api/app?action=notifyMarkAllRead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => {});
  };

  const handleSendReply = async (card: AppNotificationItem) => {
    const text = replyText.trim();
    if (!text) return;
    setReplySending(true);
    try {
      await fetch('/api/app?action=notifyCreate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_email: 'loomorastudios@gmail.com',
          type: 'user_reply',
          title: `رد من ${email}`,
          body: text,
          link: '/admin',
        }),
      });
      setReplySentMsg('تم إرسال الرد بنجاح ✅');
      setReplyText('');
      setTimeout(() => {
        setReplySentMsg(null);
        dismissCard(card.id);
      }, 1200);
    } catch {
      setReplySentMsg('تعذر إرسال الرد الآن');
    } finally {
      setReplySending(false);
    }
  };

  const shouldPulseBell = notifChoice === 'later' || unreadCount > 0;
  const isDenied = notifChoice === 'denied' || getBrowserNotifPermission() === 'denied';

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Notifications"
          title="الإشعارات"
          data-testid={isMobile ? 'notification-bell-mobile' : 'notification-bell-desktop'}
          className={`relative inline-flex items-center justify-center rounded-sm border border-[#1E2A3F] bg-[#0B1220] text-[#E6E8EE] hover:border-[#25D366]/70 hover:text-[#25D366] transition-colors h-8 w-8 ${
            shouldPulseBell ? 'animate-pulse' : ''
          }`}
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span
              data-testid="notification-unread-badge"
              className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div
            data-testid="notification-dropdown"
            dir="rtl"
            className={`${
              isMobile
                ? 'fixed left-3 right-3 top-[60px]'
                : 'absolute right-0 mt-2 w-[360px]'
            } z-[220] rounded-2xl border border-[#25D366]/40 bg-white text-zinc-900 shadow-2xl overflow-hidden`}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-[#075E54] text-white">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#25D366]" />
                <span className="text-sm font-bold">
                  Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full transition cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark All As Read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-white/80 hover:text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Bell rule banner: unread alerts only; read messages stay in Messages */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-zinc-50 border-b border-zinc-200 text-[11px] text-zinc-600">
              <span>Unread alerts only • Read items stay in Messages</span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  try {
                    window.dispatchEvent(new CustomEvent('aqari:open-messages'));
                  } catch {
                    // Ignore
                  }
                }}
                className="font-bold text-[#075E54] hover:underline shrink-0 cursor-pointer"
              >
                Messages
              </button>
            </div>

            {/* Denied permission help inside dropdown */}
            {isDenied && (
              <div className="px-3.5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">الإشعارات محظورة من المتصفح</span>
                  <button
                    type="button"
                    onClick={() => setShowDeniedHelp((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer shrink-0"
                  >
                    تفعيل الإشعارات من المتصفح
                  </button>
                </div>
                {showDeniedHelp && (
                  <p className="text-[11px] leading-relaxed text-amber-800">
                    اضغط على أيقونة القفل بجانب رابط الموقع في المتصفح → اختر &quot;الإشعارات&quot; (Notifications) → اختر &quot;سماح&quot; (Allow) ثم أعد تحميل الصفحة.
                  </p>
                )}
              </div>
            )}

            {/* Alert list (unread alerts only; read items disappear from bell and stay in Messages) */}
            <div className="max-h-[340px] overflow-y-auto divide-y divide-zinc-100">
              {(() => {
                const visibleItems = items.filter((n) => !n.is_read);
                if (visibleItems.length === 0) {
                  return (
                    <div className="px-4 py-8 text-center space-y-2.5">
                      <p className="text-xs text-zinc-500">
                        No unread alerts. Read messages stay in Messages.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          try {
                            window.dispatchEvent(new CustomEvent('aqari:open-messages'));
                          } catch {
                            // Ignore
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#075E54] text-white text-xs font-semibold hover:bg-[#064e46] cursor-pointer transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Open Messages</span>
                      </button>
                    </div>
                  );
                }
                return visibleItems.map((n) => {
                  const isImportant = Boolean(
                    n.important || n.type === 'payment_link' || n.type === 'enterprise_payment'
                  );
                  return (
                  <div
                    key={n.id}
                    onClick={() => handleNotificationClick(n)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') handleNotificationClick(n);
                    }}
                    className={`w-full text-right px-3.5 py-3 transition-colors hover:bg-zinc-50 flex items-start gap-3 cursor-pointer ${
                      isImportant
                        ? 'bg-amber-50/90 border-r-4 border-[#D4AF37]'
                        : n.is_read
                        ? 'bg-white'
                        : 'bg-[#E7F8EE]/60'
                    }`}
                  >
                    <img
                      src="/darzoniq-icon-v3-192.png"
                      alt="DARZONIQ AI"
                      className="w-10 h-10 rounded-full object-contain bg-[#00020f] border border-[#D4AF37]/50 p-1 shrink-0 shadow-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 truncate flex items-center gap-1.5">
                          <span>DARZONIQ AI - الإدارة</span>
                          {isImportant && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-black text-[9px] font-bold uppercase shrink-0">
                              مهم
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {formatNotifyTime(n.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] font-semibold text-zinc-800 break-words leading-snug">
                        {n.title}
                      </p>
                      {n.body && (
                        <p className="mt-0.5 text-[12px] text-zinc-600 line-clamp-2 break-words">
                          {n.body}
                        </p>
                      )}
                      {!n.is_read && (
                        <div className="mt-1.5 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkRead(n);
                            }}
                            className="text-[11px] font-semibold text-[#075E54] hover:underline cursor-pointer"
                          >
                            تحديد كمقروء
                          </button>
                          <span className="w-5 h-5 rounded-full bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center">
                            1
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                });
              })()}
            </div>

            {hasMore && (
              <div className="px-3 py-2 border-t border-zinc-100 bg-zinc-50 text-center">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fetchNotifications(page + 1, true)}
                  className="text-xs font-semibold text-[#075E54] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'جارٍ التحميل...' : 'عرض المزيد'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full-Screen Permission Popup right after login (portaled to body for mobile + desktop) */}
      {!isMobile &&
        showPermissionPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="notification-permission-popup"
            dir="rtl"
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white text-zinc-900 shadow-2xl border-t-4 border-[#25D366] p-6 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-full bg-[#25D366]/15 flex items-center justify-center text-3xl">
                🔔
              </div>
              <h2 className="text-xl font-bold text-zinc-900">تفعيل الإشعارات؟ 🔔</h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                توصلك رسائل الإدارة وطلباتك وتحديثات الباقات مثل رسائل واتساب، حتى لو كان التطبيق مغلقاً.
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  data-testid="notification-enable-btn"
                  className="flex-1 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-sm py-3 px-4 transition cursor-pointer shadow"
                >
                  ✅ تفعيل الإشعارات
                </button>
                <button
                  type="button"
                  onClick={handleLater}
                  data-testid="notification-later-btn"
                  className="sm:w-32 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 font-semibold text-sm py-3 px-4 transition cursor-pointer"
                >
                  لاحقاً
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* WhatsApp-Style Stacked Incoming Message Cards (portaled to body for mobile + desktop) */}
      {!isMobile &&
        incomingCards.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir="rtl"
            data-testid="whatsapp-incoming-stack"
            className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:w-[390px] z-[9999] flex flex-col gap-2.5 pointer-events-none"
          >
            {incomingCards.map((card) => (
              <div
                key={card.id}
                data-testid="whatsapp-incoming-card"
                onMouseEnter={() => {
                  hoveredCardIdsRef.current.add(card.id);
                  const t = cardTimersRef.current.get(card.id);
                  if (t) clearTimeout(t);
                }}
                onMouseLeave={() => {
                  hoveredCardIdsRef.current.delete(card.id);
                  scheduleCardAutoHide(card.id);
                }}
                className="pointer-events-auto w-full rounded-[16px] bg-white text-zinc-900 shadow-2xl border-t-4 border-[#25D366] overflow-hidden animate-in slide-in-from-bottom duration-300"
              >
                <div className="p-4 space-y-3">
                  {/* Row 1: Green circle avatar + "AQARI AI - الإدارة" + "الآن" + [x] */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src="/darzoniq-icon-v3-192.png"
                        alt="DARZONIQ AI"
                        className="w-9 h-9 rounded-full object-contain bg-[#00020f] border border-[#D4AF37]/50 p-1 shrink-0 shadow"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900 truncate">
                          DARZONIQ AI - الإدارة
                        </p>
                        <p className="text-[11px] text-[#075E54] font-semibold">الآن</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissCard(card.id)}
                      aria-label="إغلاق الرسالة"
                      className="p-1 rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Row 2: Full message text, 15px, NOT truncated */}
                  <div className="text-[15px] leading-relaxed text-zinc-800 break-words">
                    <p className="font-bold text-zinc-900">{card.title}</p>
                    {card.body && <p className="mt-0.5 text-zinc-700">{card.body}</p>}
                  </div>

                  {/* Inline Reply box when [رد] is clicked */}
                  {replyOpenId === card.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSendReply(card);
                        }}
                        placeholder="اكتب ردك هنا..."
                        className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-[#25D366] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={replySending}
                        onClick={() => handleSendReply(card)}
                        className="inline-flex items-center justify-center rounded-xl bg-[#25D366] text-white px-3 py-2 hover:bg-[#1EBE5D] disabled:opacity-60 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {replySentMsg && replyOpenId === card.id && (
                    <p className="text-xs font-semibold text-[#075E54]">{replySentMsg}</p>
                  )}

                  {/* Row 3: Buttons [عرض الرسالة] [رد] [تجاهل] */}
                  <div className="flex items-center gap-2 pt-1 border-t border-zinc-100">
                    <button
                      type="button"
                      onClick={() => handleNotificationClick(card)}
                      className="flex-1 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold py-2 px-2 transition cursor-pointer"
                    >
                      عرض الرسالة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        hoveredCardIdsRef.current.add(card.id);
                        const t = cardTimersRef.current.get(card.id);
                        if (t) clearTimeout(t);
                        setReplyOpenId(card.id);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#25D366] text-[#075E54] hover:bg-[#25D366]/10 text-xs font-bold py-2 px-3 transition cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>رد</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissCard(card.id)}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-600 text-xs font-semibold py-2 px-3 transition cursor-pointer"
                    >
                      تجاهل
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};
