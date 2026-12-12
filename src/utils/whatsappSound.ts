// WhatsApp-like notification ding sound (Web Audio API) + vibration + SW registration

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

export async function registerNotificationServiceWorkerAndSubscribe(
  email: string
): Promise<{ subscribed: boolean; permission: NotificationPermission | 'unsupported' }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { subscribed: false, permission: 'unsupported' };
  }

  const permission = await window.Notification.requestPermission();
  try {
    localStorage.setItem('notif_choice', permission);
  } catch {
    // Ignore storage errors
  }

  if (permission !== 'granted') {
    return { subscribed: false, permission };
  }

  let subscriptionJson: any = { permission: 'granted', userAgent: navigator.userAgent };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      if (reg.pushManager) {
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          subscriptionJson = existing.toJSON();
        }
      }
    } catch {
      // Fallback to permission-only registration record if pushManager unavailable
    }
  }

  try {
    await fetch('/api/app?action=notifySubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        subscription: subscriptionJson,
      }),
    });
  } catch {
    // Non-blocking save
  }

  return { subscribed: true, permission };
}
