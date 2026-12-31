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

async function persistPushSubscription(email: string): Promise<boolean> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return false;

  let subscriptionJson: any = {
    permission: 'granted',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  };
  let hasRealEndpoint = false;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        updateViaCache: 'none',
      });
      reg.update().catch(() => {});
      await navigator.serviceWorker.ready;

      if (reg.pushManager) {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const vapidPublicKey = await fetchVapidPublicKey();
          if (vapidPublicKey) {
            const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: appServerKey as unknown as BufferSource,
            });
          }
        }
        if (sub) {
          subscriptionJson = sub.toJSON();
          hasRealEndpoint = Boolean(subscriptionJson?.endpoint);
        }
      }
    } catch {
      // Fallback gracefully if PushManager unavailable or blocked (e.g., non-standalone iOS Safari)
    }
  }

  try {
    await fetch('/api/app?action=notifySubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        email: cleanEmail,
        device: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : '',
        subscription: subscriptionJson,
      }),
    });
  } catch {
    // Non-blocking save
  }

  return hasRealEndpoint;
}

export async function syncExistingPushSubscription(email: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  await persistPushSubscription(email);
}

export async function registerNotificationServiceWorkerAndSubscribe(
  email: string
): Promise<{ subscribed: boolean; permission: NotificationPermission | 'unsupported'; pushEndpoint: boolean }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { subscribed: false, permission: 'unsupported', pushEndpoint: false };
  }

  const permission = await window.Notification.requestPermission();
  try {
    localStorage.setItem('notif_choice', permission);
  } catch {
    // Ignore storage errors
  }

  if (permission !== 'granted') {
    return { subscribed: false, permission, pushEndpoint: false };
  }

  const pushEndpoint = await persistPushSubscription(email);
  return { subscribed: true, permission, pushEndpoint };
}
