// Lazy-loaded, crash-isolated Web Push helper (ZERO top-level web-push import!)
// web-push v4 is pure ESM with named exports (no default export).
import {
  claimPushEventDedupeKey,
  getPushSubscriptionsFromDb,
  removePushSubscriptionFromDb,
  saveLastPushResultInDb,
} from './serverStore.js';

function cleanKeyEnv(key: string): string {
  try {
    return String(process?.env?.[key] || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '')
      .trim();
  } catch {
    return '';
  }
}

function normalizeVapidSubject(): { subject: string; valid: boolean } {
  try {
    const raw = String(process?.env?.VAPID_SUBJECT || '')
      .replace(/^["']|["']$/g, '')
      .trim();
    if (!raw) {
      return { subject: 'mailto:loomorastudios@gmail.com', valid: true };
    }
    if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(raw)) {
      return { subject: raw, valid: true };
    }
    if (/^https:\/\/[^\s]+$/i.test(raw)) {
      return { subject: raw, valid: true };
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      return { subject: `mailto:${raw}`, valid: true };
    }
    return { subject: raw, valid: false };
  } catch {
    return { subject: 'mailto:loomorastudios@gmail.com', valid: true };
  }
}

let cachedWebPushMod: any = null;
let vapidInitialized = false;
let vapidMissingLogged = false;
let lastVapidInitError: string | null = null;

export function getVapidPublicKey(): string {
  return cleanKeyEnv('VAPID_PUBLIC_KEY');
}

export function isWebPushConfigured(): boolean {
  return Boolean(cleanKeyEnv('VAPID_PUBLIC_KEY') && cleanKeyEnv('VAPID_PRIVATE_KEY'));
}

export function getVapidDiagnostics(): {
  vapidPublicKeyPresent: boolean;
  vapidPrivateKeyPresent: boolean;
  vapidConfigured: boolean;
  vapidSubject: string;
  vapidSubjectValid: boolean;
  vapidInitError: string | null;
} {
  const pub = cleanKeyEnv('VAPID_PUBLIC_KEY');
  const priv = cleanKeyEnv('VAPID_PRIVATE_KEY');
  const { subject, valid } = normalizeVapidSubject();
  return {
    vapidPublicKeyPresent: Boolean(pub),
    vapidPrivateKeyPresent: Boolean(priv),
    vapidConfigured: Boolean(pub && priv),
    vapidSubject: subject,
    vapidSubjectValid: valid,
    vapidInitError: lastVapidInitError,
  };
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
      lastVapidInitError = 'web-push module missing expected named exports';
      console.warn('[WebPush] web-push module missing expected named exports — push skipped.');
      return null;
    }
    cachedWebPushMod = resolved;
    return cachedWebPushMod;
  } catch (err: any) {
    lastVapidInitError = String(err?.message || err || 'Lazy import failed');
    console.warn('[WebPush] Lazy import failed (ignored):', lastVapidInitError);
    return null;
  }
}

async function ensureVapidConfigured(): Promise<{
  sendNotification: (sub: any, payload: string, options?: any) => Promise<any>;
} | null> {
  const publicKey = cleanKeyEnv('VAPID_PUBLIC_KEY');
  const privateKey = cleanKeyEnv('VAPID_PRIVATE_KEY');
  const { subject, valid } = normalizeVapidSubject();
  if (!publicKey || !privateKey) {
    lastVapidInitError = 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing in server environment.';
    if (!vapidMissingLogged) {
      vapidMissingLogged = true;
      console.warn('[WebPush] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not configured — push disabled.');
    }
    return null;
  }
  if (!valid) {
    lastVapidInitError = `Invalid VAPID_SUBJECT format: "${subject}". Must start with mailto: or https://.`;
    return null;
  }
  const wp = await loadWebPushModule();
  if (!wp) return null;
  if (!vapidInitialized) {
    try {
      wp.setVapidDetails(subject, publicKey, privateKey);
      vapidInitialized = true;
      lastVapidInitError = null;
    } catch (err: any) {
      lastVapidInitError = String(err?.message || err || 'Invalid VAPID configuration');
      console.error('[WebPush] Invalid VAPID configuration:', lastVapidInitError);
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
  subscriptionCount?: number;
  sent: number;
  removed: number;
  failed: number;
  statusCode?: number | null;
  error?: string;
}

export async function sendWebPushToUser(
  params: SendWebPushParams
): Promise<SendWebPushResult> {
  const email = String(params.email || '').trim().toLowerCase();
  const title = String(params.title || 'DARZONIQ - دارزونيك').slice(0, 80);
  try {
    const wp = await ensureVapidConfigured();
    if (!wp) {
      const error =
        lastVapidInitError || 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing on the server.';
      await saveLastPushResultInDb({
        ok: false,
        configured: false,
        targetEmail: email,
        title,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        statusCode: null,
        error,
        timestamp: new Date().toISOString(),
      });
      return {
        configured: false,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        error,
      };
    }

    if (!email) {
      const error = 'Missing recipient email.';
      return {
        configured: true,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        error,
      };
    }

    if (params.dedupeKey) {
      const claimed = await claimPushEventDedupeKey(params.dedupeKey);
      if (!claimed) {
        return { configured: true, deduped: true, sent: 0, removed: 0, failed: 0 };
      }
    }

    const allSubs = await getPushSubscriptionsFromDb(email);
    const validSubs = allSubs.filter((record) => {
      const sub = record?.subscription;
      const endpoint = String(sub?.endpoint || '').trim();
      return Boolean(endpoint && /^https:\/\//i.test(endpoint) && sub?.keys?.p256dh && sub?.keys?.auth);
    });

    if (!validSubs.length) {
      const error = 'No valid Web Push endpoint subscriptions stored for this user.';
      await saveLastPushResultInDb({
        ok: false,
        configured: true,
        targetEmail: email,
        title,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        statusCode: null,
        error,
        timestamp: new Date().toISOString(),
      });
      return {
        configured: true,
        subscriptionCount: 0,
        sent: 0,
        removed: 0,
        failed: 0,
        error,
      };
    }

    const targetUrl = params.url || '/app';
    const payload = JSON.stringify({
      title,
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
    let lastError = '';
    let lastStatusCode: number | null = null;

    await Promise.all(
      validSubs.map(async (record) => {
        const sub = record.subscription;
        const endpoint = String(sub.endpoint).trim();

        try {
          await wp.sendNotification(sub, payload, {
            TTL: 24 * 60 * 60,
            urgency: 'high',
          });
          sent += 1;
        } catch (err: any) {
          const statusCode = Number(err?.statusCode || 0);
          lastStatusCode = statusCode || null;
          if (statusCode === 410 || statusCode === 404) {
            removed += await removePushSubscriptionFromDb(email, endpoint);
            lastError = `HTTP ${statusCode}: subscription expired/gone and removed`;
          } else {
            failed += 1;
            const bodySnippet = err?.body ? ` ${String(err.body).slice(0, 120)}` : '';
            lastError = `HTTP ${statusCode || 'ERR'}: ${String(err?.message || 'unknown push delivery error')}${bodySnippet}`;
            console.warn('[WebPush] Delivery failed:', lastError);
          }
        }
      })
    );

    await saveLastPushResultInDb({
      ok: sent > 0,
      configured: true,
      targetEmail: email,
      title,
      subscriptionCount: validSubs.length,
      sent,
      removed,
      failed,
      statusCode: lastStatusCode,
      error: lastError || null,
      timestamp: new Date().toISOString(),
    });

    return {
      configured: true,
      subscriptionCount: validSubs.length,
      sent,
      removed,
      failed,
      statusCode: lastStatusCode,
      ...(lastError ? { error: lastError } : {}),
    };
  } catch (err: any) {
    const msg = String(err?.message || err || 'unexpected error');
    console.warn('[WebPush] Unexpected isolated error:', msg);
    await saveLastPushResultInDb({
      ok: false,
      configured: isWebPushConfigured(),
      targetEmail: email,
      title,
      subscriptionCount: 0,
      sent: 0,
      removed: 0,
      failed: 0,
      statusCode: null,
      error: msg,
      timestamp: new Date().toISOString(),
    });
    return { configured: isWebPushConfigured(), sent: 0, removed: 0, failed: 0, error: msg };
  }
}
