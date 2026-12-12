import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';

export interface AppNotificationItem {
  id: string;
  user_email: string;
  type: string;
  title: string;
  body: string;
  link: string;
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

function formatNotifyTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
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
  const [activeToast, setActiveToast] = useState<AppNotificationItem | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showInAppToast = useCallback((n: AppNotificationItem) => {
    setActiveToast(n);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 5000);
  }, []);

  const triggerBrowserNotification = useCallback((n: AppNotificationItem) => {
    try {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        new window.Notification(n.title, {
          body: n.body || '',
        });
      }
    } catch {
      // Ignore browser notification errors in restricted iframes
    }
  }, []);

  const fetchNotifications = useCallback(
    async (targetPage = 1, append = false) => {
      if (!email) return;
      try {
        if (append) setLoading(true);
        const res = await fetch(
          `/api/app?action=notifyGet&email=${encodeURIComponent(email)}&page=${targetPage}&limit=${PAGE_LIMIT}`,
          { method: 'GET' }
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
          if (fresh.length > 0) {
            const newest = fresh[0];
            showInAppToast(newest);
            triggerBrowserNotification(newest);
          }
        }

        for (const n of list) seenIdsRef.current.add(n.id);
        initialLoadedRef.current = true;

        if (append) {
          setItems((prev) => {
            const existing = new Set(prev.map((x) => x.id));
            return [...prev, ...list.filter((x) => !existing.has(x.id))];
          });
        } else {
          setItems(list);
        }
      } catch {
        // Silent retry on next 30s poll
      } finally {
        setLoading(false);
      }
    },
    [email, showInAppToast, triggerBrowserNotification]
  );

  // Request browser notification permission on login
  useEffect(() => {
    if (!email) return;
    try {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'default'
      ) {
        window.Notification.requestPermission().catch(() => {});
      }
    } catch {
      // Ignore permission errors in restricted contexts
    }
  }, [email]);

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

  // Cleanup toast timer
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  if (!email) return null;

  const handleNotificationClick = async (item: AppNotificationItem) => {
    if (!item.is_read) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch('/api/app?action=notifyMarkRead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, email }),
      }).catch(() => {});
    }
    setOpen(false);
    if (item.link) {
      if (onNavigate) {
        onNavigate(item.link);
      } else if (item.link.startsWith('#')) {
        const el = document.querySelector(item.link);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      } else if (item.link.startsWith('/')) {
        window.location.href = item.link;
      }
    }
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    setUnreadCount(0);
    fetch('/api/app?action=notifyMarkAllRead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => {});
  };

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Notifications"
          title="Notifications"
          className={`relative inline-flex items-center justify-center rounded-sm border border-[#1E2A3F] bg-[#0B1220] text-[#E6E8EE] hover:border-[#D4AF37]/60 hover:text-[#D4AF37] transition-colors ${
            isMobile ? 'h-8 w-8' : 'h-8 w-8'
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
            className={`${
              isMobile
                ? 'fixed left-3 right-3 top-[60px]'
                : 'absolute right-0 mt-2 w-[340px]'
            } z-[220] rounded-sm border border-[#1E2A3F] bg-[#0B1220] shadow-2xl overflow-hidden`}
          >
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#1E2A3F] bg-[#070B14]">
              <div className="flex items-center gap-2">
                <Bell className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="text-xs font-semibold text-[#F4F6FA]">
                  Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] text-[#D4AF37] hover:underline"
                  >
                    <CheckCheck className="w-3 h-3" />
                    <span>Mark all</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-[#94A3B8] hover:text-white"
                  aria-label="Close notifications"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto divide-y divide-[#1E2A3F]/60">
              {items.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#94A3B8]">
                  No notifications yet.
                </div>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleNotificationClick(n)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors hover:bg-[#131C30] flex items-start gap-2.5 ${
                      n.is_read ? 'opacity-70' : 'bg-[#0E1729]'
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        n.is_read ? 'bg-transparent' : 'bg-red-500'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-[#F4F6FA] leading-snug break-words">
                          {n.title}
                        </p>
                        <span className="text-[10px] text-[#94A3B8] shrink-0">
                          {formatNotifyTime(n.created_at)}
                        </span>
                      </div>
                      {n.body && (
                        <p className="mt-0.5 text-[11px] text-[#94A3B8] line-clamp-2 break-words">
                          {n.body}
                        </p>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>

            {hasMore && (
              <div className="px-3 py-2 border-t border-[#1E2A3F] bg-[#070B14] text-center">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fetchNotifications(page + 1, true)}
                  className="text-[11px] text-[#D4AF37] hover:underline disabled:opacity-50"
                >
                  {loading ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom in-app toast for new notifications */}
      {activeToast && (
        <div
          data-testid="notification-bottom-toast"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[360px] z-[9999] rounded-sm border border-[#D4AF37]/50 bg-[#0B1220] text-[#F4F6FA] shadow-2xl p-3 flex items-start gap-2.5"
        >
          <Bell className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold leading-snug break-words">
              {activeToast.title}
            </p>
            {activeToast.body && (
              <p className="mt-0.5 text-[11px] text-[#94A3B8] line-clamp-2">
                {activeToast.body}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveToast(null)}
            className="text-[#94A3B8] hover:text-white shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
