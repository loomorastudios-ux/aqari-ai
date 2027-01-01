// Lazy-loaded, crash-isolated Web Push helper (ZERO top-level web-push import!)
// web-push v4 is pure ESM with named exports (no default export).
import {
  claimPushEventDedupeKey,
  getPushSubscriptionsFromDb,
  removePushSubscriptionFromDb,
} from './serverStore.js';

function cleanEnv(key: string): string {
  try {
    return String(process?.env?.[key] || '')
      .replace(/^["']|["']$/g, '')
      .trim();
  } catch {
    return '';
  }
}

let cachedWebPushMod: any = null;
let vapidInitialized = false;
let vapidMissingLogged = false;

export function getVapidPublicKey(): string {
  return cleanEnv('VAPID_PUBLIC_KEY');
}

export function isWebPushConfigured(): boolean {
  return Boolean(cleanEnv('VAPID_PUBLIC_KEY') && cleanEnv('VAPID_PRIVATE_KEY'));
}

async function loadWebPushModule(): Promise<{
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (sub: any, payload: string, options?: any) => Promise<any>;
} | null> {
  if (cachedWebPushMod) return cachedWebPushMod;
  try {
    const mod: any = await import('web-push');
    const resolved =
      typeof mod?.sendNotification === 'function' && typeof mod?.setVapidDetails === 'function'
        ? mod
        : mod?.default &&
          typeof mod.default.sendNotification === 'function' &&
          typeof mod.default.setVapidDetails === 'function'
        ? mod.default
        : null;
    if (!resolved) {
      console.warn('[WebPush] web-push module missing expected named exports — push skipped.');
      return null;
    }
    cachedWebPushMod = resolved;
    return cachedWebPushMod;
  } catch (err: any) {
    console.warn('[WebPush] Lazy import failed (ignored):', err?.message || err);
    return null;
  }
}

async function ensureVapidConfigured(): Promise<{
  sendNotification: (sub: any, payload: string, options?: any) => Promise<any>;
} | null> {
  const publicKey = cleanEnv('VAPID_PUBLIC_KEY');
  const privateKey = cleanEnv('VAPID_PRIVATE_KEY');
  const subject = cleanEnv('VAPID_SUBJECT') || 'mailto:loomorastudios@gmail.com';
  if (!publicKey || !privateKey) {
    if (!vapidMissingLogged) {
      vapidMissingLogged = true;
      console.warn('[WebPush] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not configured — push disabled.');
    }
    return null;
  }
  const wp = await loadWebPushModule();
  if (!wp) return null;
  if (!vapidInitialized) {
    try {
      wp.setVapidDetails(subject, publicKey, privateKey);
      vapidInitialized = true;
    } catch (err: any) {
      console.error('[WebPush] Invalid VAPID configuration:', err?.message || err);
      return null;
    }
  }
  return wp;
}

export interface SendWebPushParams {
  email: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  dedupeKey?: string;
  icon?: string;
  badge?: string;
}

export interface SendWebPushResult {
  configured: boolean;
  deduped?: boolean;
  sent: number;
  removed: number;
  failed: number;
}

export async function sendWebPushToUser(
  params: SendWebPushParams
): Promise<SendWebPushResult> {
  try {
    const wp = await ensureVapidConfigured();
    if (!wp) {
      return { configured: false, sent: 0, removed: 0, failed: 0 };
    }

    const email = String(params.email || '').trim().toLowerCase();
    if (!email) {
      return { configured: true, sent: 0, removed: 0, failed: 0 };
    }

    if (params.dedupeKey) {
      const claimed = await claimPushEventDedupeKey(params.dedupeKey);
      if (!claimed) {
        return { configured: true, deduped: true, sent: 0, removed: 0, failed: 0 };
      }
    }

    const subs = await getPushSubscriptionsFromDb(email);
    if (!subs.length) {
      return { configured: true, sent: 0, removed: 0, failed: 0 };
    }

    const targetUrl = params.url || '/app';
    const payload = JSON.stringify({
      title: String(params.title || 'DARZONIQ - دارزونيك').slice(0, 80),
      body: String(params.body || '').slice(0, 180),
      icon: params.icon || '/darzoniq-icon-v3-192.png',
      badge: params.badge || '/darzoniq-icon-v3-192.png',
      url: targetUrl,
      link: targetUrl,
      tag: String(params.tag || 'darzoniq-notification').slice(0, 80),
    });

    let sent = 0;
    let removed = 0;
    let failed = 0;

    await Promise.all(
      subs.map(async (record) => {
        const sub = record?.subscription;
        const endpoint = String(sub?.endpoint || '').trim();
        const hasKeys = Boolean(sub?.keys?.p256dh && sub?.keys?.auth);
        if (!endpoint || !hasKeys) return;

        try {
          await wp.sendNotification(sub, payload, {
            TTL: 24 * 60 * 60,
            urgency: 'high',
          });
          sent += 1;
        } catch (err: any) {
          const statusCode = Number(err?.statusCode || 0);
          if (statusCode === 410 || statusCode === 404) {
            removed += await removePushSubscriptionFromDb(email, endpoint);
          } else {
            failed += 1;
            console.warn('[WebPush] Delivery failed:', statusCode || err?.message || 'unknown');
          }
        }
      })
    );

    return { configured: true, sent, removed, failed };
  } catch (err: any) {
    console.warn('[WebPush] Unexpected isolated error:', err?.message || err);
    return { configured: false, sent: 0, removed: 0, failed: 0 };
  }
}
