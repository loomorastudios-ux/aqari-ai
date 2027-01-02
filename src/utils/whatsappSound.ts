// WhatsApp-like notification ding sound (Web Audio API) + vibration + SW + VAPID Web Push subscription

export function playWhatsAppDingAndVibrate(): void {
  // Vibrate on mobile
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([100, 50, 100]);
    }
  } catch {
    // Ignore vibration errors
  }

  // Short double-chime ding using Web Audio API
  try {
    const AudioCtx =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, volume: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    // Classic pleasant two-note incoming chime
    playTone(880, now, 0.14, 0.16);
    playTone(1174.66, now + 0.12, 0.22, 0.14);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay/audio context blocks before user gesture
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function fetchVapidPublicKey(): Promise<string> {
  try {
    const res = await fetch('/api/app?action=vapidPublicKey', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return '';
    const data = await res.json().catch(() => null);
    return typeof data?.publicKey === 'string' ? data.publicKey.trim() : '';
  } catch {
    return '';
  }
}

async function persistPushSubscription(
  email: string
): Promise<{ hasRealEndpoint: boolean; reason?: string }> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return { hasRealEndpoint: false, reason: 'missing_email' };

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { hasRealEndpoint: false, reason: 'service_worker_unsupported' };
  }

  let subscriptionJson: any = null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', {
      updateViaCache: 'none',
    });
    reg.update().catch(() => {});
    await navigator.serviceWorker.ready;

    if (!reg.pushManager) {
      return { hasRealEndpoint: false, reason: 'push_manager_unavailable' };
    }

    const vapidPublicKey = await fetchVapidPublicKey();
    if (!vapidPublicKey) {
      return { hasRealEndpoint: false, reason: 'vapid_not_configured' };
    }

    const storageKey = `darzoniq_vapid_pub:${cleanEmail}`;
    let lastVapid = '';
    try {
      lastVapid = localStorage.getItem(storageKey) || '';
    } catch {
      lastVapid = '';
    }

    let sub = await reg.pushManager.getSubscription();
    if (sub && lastVapid && lastVapid !== vapidPublicKey) {
      // VAPID key rotated — unsubscribe old endpoint so push works with the new key
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }

    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as unknown as BufferSource,
      });
    }

    subscriptionJson = sub?.toJSON ? sub.toJSON() : null;
    const hasEndpoint = Boolean(
      subscriptionJson?.endpoint &&
        /^https:\/\//i.test(String(subscriptionJson.endpoint)) &&
        subscriptionJson?.keys?.p256dh &&
        subscriptionJson?.keys?.auth
    );
    if (!hasEndpoint) {
      return { hasRealEndpoint: false, reason: 'invalid_subscription_keys' };
    }

    try {
      localStorage.setItem(storageKey, vapidPublicKey);
    } catch {
      // Ignore storage errors
    }
  } catch (err: any) {
    return {
      hasRealEndpoint: false,
      reason: String(err?.message || 'push_subscribe_failed'),
    };
  }

  try {
    const res = await fetch('/api/app?action=notifySubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        email: cleanEmail,
        device: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : '',
        subscription: subscriptionJson,
      }),
    });
    if (!res.ok) {
      return { hasRealEndpoint: false, reason: `server_status_${res.status}` };
    }
    return { hasRealEndpoint: true };
  } catch {
    return { hasRealEndpoint: false, reason: 'network_error' };
  }
}

export async function syncExistingPushSubscription(email: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  await persistPushSubscription(email);
}

export async function registerNotificationServiceWorkerAndSubscribe(
  email: string
): Promise<{
  subscribed: boolean;
  permission: NotificationPermission | 'unsupported';
  pushEndpoint: boolean;
  reason?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { subscribed: false, permission: 'unsupported', pushEndpoint: false, reason: 'unsupported' };
  }

  const permission = await window.Notification.requestPermission();
  try {
    localStorage.setItem('notif_choice', permission);
  } catch {
    // Ignore storage errors
  }

  if (permission !== 'granted') {
    return { subscribed: false, permission, pushEndpoint: false, reason: 'permission_denied' };
  }

  const result = await persistPushSubscription(email);
  return {
    subscribed: result.hasRealEndpoint,
    permission,
    pushEndpoint: result.hasRealEndpoint,
    ...(result.reason ? { reason: result.reason } : {}),
  };
}
