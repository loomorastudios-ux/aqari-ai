import { initializePaddle, Paddle, PaddleEventData } from '@paddle/paddle-js';
import type { BillingPeriod } from '../../lib/plans';

export type PaidPlanId = 'starter' | 'pro' | 'enterprise' | 'institutional';
export type CreditPackId = 'pack_25' | 'pack_100' | 'pack_500';
export type { BillingPeriod };

export const CREDIT_PACK_CREDITS: Record<CreditPackId, number> = {
  pack_25: 25,
  pack_100: 100,
  pack_500: 500,
};

export interface PaddleCheckoutHandlers {
  plan?: PaidPlanId;
  period?: BillingPeriod;
  purchaseType?: 'subscription' | 'credit_pack';
  packId?: CreditPackId;
  email?: string;
  userId?: string;
  refundAcceptedAt?: string;
  onVerified?: (verifyData: any, meData?: any) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}

export interface PaddleCreditCheckoutHandlers {
  packId: CreditPackId;
  email?: string;
  userId?: string;
  refundAcceptedAt?: string;
  onVerified?: (verifyData: any, meData?: any) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}

export interface ServerCheckoutSession {
  transactionId: string;
  checkoutUrl: string;
  environment: 'production' | 'sandbox';
  clientToken?: string;
  purchaseType: 'plan' | 'credit_pack';
  period?: BillingPeriod;
  quantity?: number;
  oneTimeOnly?: boolean;
  licensingDays?: number;
}

export const PADDLE_PRO_SUCCESS_MESSAGE = 'Subscription activated! PRO plan is now active.';

let paddleInstancePromise: Promise<Paddle | undefined> | null = null;
let cachedPaddleInstance: Paddle | undefined;
let cachedEnvMode: 'production' | 'sandbox' | null = null;
let cachedTokenUsed: string | null = null;
let activeHandlers: PaddleCheckoutHandlers | null = null;
let activeTransactionId: string | null = null;
let isVerifyingTransaction = false;

export function getCreditPackDisabledTooltip(_packId: CreditPackId): string {
  return 'Standalone Extra Pieces — never expire by days';
}

export function formatPaddleDateMMDDYYYY(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function cleanEnvStr(val: unknown): string {
  const s =
    typeof val === 'string'
      ? val.replace(/\\n|\\r|\\t/gi, '').replace(/^["']|["']$/g, '').trim()
      : '';
  return s && s !== 'undefined' && s !== 'null' ? s : '';
}

export function classifyPaddleClientTokenPrefix(
  token: string
): 'live' | 'sandbox' | 'api_key_not_allowed' | 'invalid' | 'missing' {
  const clean = cleanEnvStr(token);
  if (!clean) return 'missing';
  if (clean.startsWith('pdl_')) return 'api_key_not_allowed';
  if (clean.startsWith('live_')) return 'live';
  if (clean.startsWith('test_')) return 'sandbox';
  return 'invalid';
}

export function getPaddleEnvironment(): 'production' | 'sandbox' {
  const metaEnv = cleanEnvStr(
    (import.meta.env && import.meta.env.VITE_PADDLE_ENVIRONMENT) || ''
  );
  let procEnv = '';
  try {
    procEnv = cleanEnvStr(process.env.VITE_PADDLE_ENVIRONMENT);
  } catch {}
  const configured = metaEnv || procEnv;
  if (!configured) {
    console.warn('Missing VITE_PADDLE_ENVIRONMENT, defaulting to "live"');
  }
  const normalized = (configured || 'live').trim().toLowerCase();
  return normalized === 'sandbox' ? 'sandbox' : 'production';
}

export function getPaddleClientToken(): string {
  const metaToken = cleanEnvStr(
    (import.meta.env && import.meta.env.VITE_PADDLE_CLIENT_TOKEN) || ''
  );
  let procToken = '';
  try {
    procToken = cleanEnvStr(process.env.VITE_PADDLE_CLIENT_TOKEN);
  } catch {}
  return metaToken || procToken;
}

export const PADDLE_CHECKOUT_SUCCESS_URL = 'https://aqari-ai-rho.vercel.app/app?checkout=success';
export const PADDLE_DEFAULT_CHECKOUT_SETTINGS = {
  successUrl: PADDLE_CHECKOUT_SUCCESS_URL,
  displayMode: 'overlay' as const,
  theme: 'dark' as const,
  locale: 'en',
};
export const PADDLE_MISSING_SETTINGS_ERROR =
  'Checkout settings missing in Paddle, contact support loomorastudios@gmail.com';

export function formatPaddleCheckoutErrorMessage(
  raw: unknown,
  fallback = 'Paddle checkout encountered an error.'
): string {
  const serialized =
    typeof raw === 'string'
      ? raw
      : raw && typeof raw === 'object'
      ? [
          (raw as any).code,
          (raw as any).error?.code,
          (raw as any).detail,
          (raw as any).error?.detail,
          (raw as any).message,
          JSON.stringify(raw),
        ]
          .filter(Boolean)
          .join(' ')
      : String(raw || '');
  const lower = serialized.toLowerCase();
  if (
    lower.includes('transaction_default_checkout_url_not_set') ||
    lower.includes('default checkout url') ||
    lower.includes('default payment link')
  ) {
    return PADDLE_MISSING_SETTINGS_ERROR;
  }
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw && typeof raw === 'object') {
    const detail =
      (raw as any).detail ||
      (raw as any).error?.detail ||
      (raw as any).message ||
      (raw as any).error?.message;
    if (typeof detail === 'string' && detail.trim()) return detail.trim();
  }
  return fallback;
}

export function getCheckoutSuccessUrl(transactionId?: string): string {
  const base = PADDLE_CHECKOUT_SUCCESS_URL;
  return transactionId ? `${base}&transaction_id=${encodeURIComponent(transactionId)}` : base;
}

async function handlePaddleEvent(event: PaddleEventData) {
  if (!event || !event.name) return;

  if (event.name === 'checkout.closed') {
    activeHandlers?.onClose?.();
    return;
  }

  if (event.name === 'checkout.error' || event.name === 'checkout.failed' || (event as any)?.error) {
    console.error('[Paddle] Checkout error event:', String(event.name || 'error'), event);
    const rawError = (event as any)?.error || (event as any)?.detail || event;
    const rawSerialized = JSON.stringify(rawError || '').toLowerCase();
    if (
      rawSerialized.includes('authentication_malformed') ||
      rawSerialized.includes('client_token') ||
      rawSerialized.includes('unauthorized') ||
      rawSerialized.includes('forbidden')
    ) {
      activeHandlers?.onError?.(
        'Server key OK / Client token WRONG — Paddle.js rejected VITE_PADDLE_CLIENT_TOKEN (check Live Client Token & Approved Domains in Paddle).'
      );
      return;
    }
    const detail = formatPaddleCheckoutErrorMessage(
      rawError,
      'Paddle checkout encountered an error.'
    );
    activeHandlers?.onError?.(detail);
    return;
  }

  if (event.name === 'checkout.completed') {
    if (isVerifyingTransaction) return;
    isVerifyingTransaction = true;
    const handlers = activeHandlers;
    const transactionId = String(event.data?.transaction_id || activeTransactionId || '').trim();
    const eventCustomData = ((event.data as any)?.custom_data || {}) as Record<string, any>;

    const isCreditPack =
      handlers?.purchaseType === 'credit_pack' ||
      eventCustomData?.purchase_type === 'credit_pack' ||
      Boolean(handlers?.packId || eventCustomData?.packId);

    try {
      if (isCreditPack) {
        const creditRes = await fetch('/api/app?action=verify-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            transaction_id: transactionId,
            refundAcceptedAt: handlers?.refundAcceptedAt || new Date().toISOString(),
          }),
        });
        const creditData = await creditRes.json().catch(() => null);
        if (!creditRes.ok || !creditData?.success) {
          const msg = creditData?.error || 'Unable to verify Paddle Extra Pieces transaction.';
          console.error('[Paddle] Extra Pieces verification failed with status:', creditRes.status);
          handlers?.onError?.(msg);
          return;
        }

        let meData: any = null;
        try {
          const meRes = await fetch(`/api/app?action=me&t=${Date.now()}`, {
            credentials: 'include',
            cache: 'no-store',
          });
          if (meRes.ok) {
            meData = await meRes.json().catch(() => null);
          }
        } catch {}

        try {
          cachedPaddleInstance?.Checkout.close();
        } catch {}

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aqari:user-updated', { detail: creditData }));
        }
        handlers?.onVerified?.(creditData, meData);
        if (typeof window !== 'undefined' && transactionId) {
          const alreadyOnSuccess =
            window.location.pathname === '/app' &&
            new URLSearchParams(window.location.search).get('checkout') === 'success';
          if (!alreadyOnSuccess) {
            window.location.assign(getCheckoutSuccessUrl(transactionId));
          }
        }
        return;
      }

      const verifyRes = await fetch('/api/app?action=verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          transaction_id: transactionId,
          refundAcceptedAt: handlers?.refundAcceptedAt || new Date().toISOString(),
        }),
      });
      const verifyData = await verifyRes.json().catch(() => null);

      if (!verifyRes.ok || !verifyData?.success) {
        const msg = verifyData?.error || 'Unable to verify Paddle payment with server.';
        console.error('[Paddle] Payment verification failed with status:', verifyRes.status);
        handlers?.onError?.(msg);
        return;
      }

      let meData: any = null;
      try {
        const meRes = await fetch(`/api/app?action=me&t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (meRes.ok) {
          meData = await meRes.json().catch(() => null);
        }
      } catch {}

      try {
        cachedPaddleInstance?.Checkout.close();
      } catch {}

      const planKey = String(verifyData?.planKey || handlers?.plan || 'pro');
      const resolvedPeriod: BillingPeriod =
        String(verifyData?.period || handlers?.period || 'monthly').toLowerCase() === 'yearly'
          ? 'yearly'
          : 'monthly';
      const daysLabel = resolvedPeriod === 'yearly' ? '360-day' : '30-day';
      const successMsg =
        verifyData?.switched && verifyData?.message
          ? String(verifyData.message)
          : verifyData?.message
          ? String(verifyData.message)
          : planKey === 'pro' && resolvedPeriod === 'monthly'
          ? PADDLE_PRO_SUCCESS_MESSAGE
          : `One-time ${daysLabel} access activated! ${verifyData?.plan || planKey} plan is now active. One-time payment, no renewal.`;

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('aqari:paddle-verified', {
            detail: {
              message: successMsg,
              verifyData,
              meData,
            },
          })
        );
      }

      handlers?.onVerified?.({ ...verifyData, message: successMsg }, meData);
      if (typeof window !== 'undefined' && transactionId) {
        const alreadyOnSuccess =
          window.location.pathname === '/app' &&
          new URLSearchParams(window.location.search).get('checkout') === 'success';
        if (!alreadyOnSuccess) {
          window.location.assign(getCheckoutSuccessUrl(transactionId));
        }
      }
    } catch (err: any) {
      console.error('[Paddle] Payment verification exception:', err);
      handlers?.onError?.(err?.message || 'Payment verification request failed.');
    } finally {
      isVerifyingTransaction = false;
    }
  }
}

export async function getPaddleClient(override?: {
  environment?: 'production' | 'sandbox';
}): Promise<Paddle | undefined> {
  // Always read client-side token exclusively from VITE_PADDLE_CLIENT_TOKEN (never server API key)
  const token = getPaddleClientToken();
  const environment = override?.environment || getPaddleEnvironment();
  const tokenPrefixType = classifyPaddleClientTokenPrefix(token);

  console.info('[Paddle] Client init check:', {
    env: environment,
    tokenPrefix: tokenPrefixType,
  });

  if (tokenPrefixType === 'missing') {
    console.warn('Missing VITE_PADDLE_CLIENT_TOKEN');
    return undefined;
  }

  if (tokenPrefixType === 'api_key_not_allowed') {
    throw new Error(
      'WRONG_CLIENT_TOKEN: VITE_PADDLE_CLIENT_TOKEN must be Client Token from Paddle > Client-side tokens, NOT API Key (Server key OK / Client token WRONG; secret API key prefix (pdl_) is rejected).'
    );
  }

  if (environment === 'production' && tokenPrefixType === 'sandbox') {
    throw new Error(
      'Server key OK / Client token WRONG — Paddle environment mismatch: Sandbox client token (test_...) cannot be used in Live checkout.'
    );
  }

  if (tokenPrefixType === 'invalid') {
    throw new Error(
      'WRONG_CLIENT_TOKEN: VITE_PADDLE_CLIENT_TOKEN must start with live_ (Server key OK / Client token WRONG).'
    );
  }

  if (cachedPaddleInstance && cachedEnvMode === environment && cachedTokenUsed === token) {
    return cachedPaddleInstance;
  }

  if (!paddleInstancePromise || cachedEnvMode !== environment || cachedTokenUsed !== token) {
    cachedEnvMode = environment;
    cachedTokenUsed = token;
    cachedPaddleInstance = undefined;
    paddleInstancePromise = initializePaddle({
      environment,
      token,
      eventCallback: handlePaddleEvent,
      checkout: {
        settings: {
          successUrl: PADDLE_CHECKOUT_SUCCESS_URL,
          displayMode: 'overlay',
          theme: 'dark',
          locale: 'en',
          showAddDiscounts: true,
        },
      },
    })
      .then((paddle) => {
        if (!paddle) {
          console.error('[Paddle] initializePaddle resolved with undefined instance.');
          paddleInstancePromise = null;
          return undefined;
        }
        if (!(paddle as any).Initialized) {
          try {
            paddle.Environment.set(environment);
            paddle.Initialize({
              token,
              eventCallback: handlePaddleEvent,
              checkout: {
                settings: {
                  successUrl: PADDLE_CHECKOUT_SUCCESS_URL,
                  displayMode: 'overlay',
                  theme: 'dark',
                  locale: 'en',
                  showAddDiscounts: true,
                },
              },
            });
          } catch (reinitErr) {
            console.error('[Paddle] Re-initialization error:', reinitErr);
          }
        }
        if (!(paddle as any).Initialized) {
          console.error('[Paddle] Paddle failed to reach Initialized state. Check VITE_PADDLE_CLIENT_TOKEN & Approved Domains.');
          paddleInstancePromise = null;
          return undefined;
        }
        cachedPaddleInstance = paddle;
        return paddle;
      })
      .catch((err) => {
        console.error('[Paddle] initializePaddle error:', err);
        paddleInstancePromise = null;
        throw new Error(formatPaddleCheckoutErrorMessage(err, 'Failed to initialize Paddle Checkout.'));
      });
  }

  return paddleInstancePromise;
}

/**
 * Creates a locked server-side Paddle transaction via /api/app?action=createCheckout.
 * The client sends ONLY the plan + billing period; prices, IDs, and quantity=1 are strictly enforced on the server.
 */
export async function createServerCheckoutSession(payload: {
  plan?: PaidPlanId;
  period?: BillingPeriod;
  packId?: CreditPackId;
  refundAcceptedAt?: string;
}): Promise<ServerCheckoutSession> {
  const period: BillingPeriod = payload.period === 'yearly' ? 'yearly' : 'monthly';
  const requestBody = payload.packId
    ? {
        purchaseType: 'credit_pack',
        packId: payload.packId,
        refundAcceptedAt: payload.refundAcceptedAt || new Date().toISOString(),
      }
    : {
        plan: payload.plan || 'pro',
        period,
        refundAcceptedAt: payload.refundAcceptedAt || new Date().toISOString(),
      };

  let res: Response;
  try {
    res = await fetch('/api/app?action=createCheckout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(requestBody),
    });
  } catch (netErr: any) {
    console.error('[Paddle] createCheckout network error:', netErr?.message || netErr);
    throw new Error('Network error contacting checkout service. Please try again.');
  }

  const rawText = await res.text().catch(() => '');
  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  if (!res.ok || !data?.success || !data?.transactionId) {
    console.error('[Paddle] createCheckout failed response:', {
      status: res.status,
      code: data?.code || null,
      paddleErrorCode: data?.paddleErrorCode || null,
      paddleStatus: data?.paddleStatus || null,
      error: data?.error || null,
      missing: data?.missing || null,
    });

    if (data?.paddleErrorCode === 'transaction_default_checkout_url_not_set') {
      throw new Error(PADDLE_MISSING_SETTINGS_ERROR);
    }
    if (res.status === 401) {
      throw new Error(data?.error || 'Authentication required for checkout. Please sign in again.');
    }
    if (res.status === 429) {
      throw new Error(data?.error || 'Too many checkout attempts. Please wait briefly.');
    }
    if (typeof data?.fix === 'string' && data.fix.trim()) {
      const errCode = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : '';
      throw new Error(errCode ? `${errCode}: ${data.fix.trim()}` : data.fix.trim());
    }
    if (
      data?.blocked ||
      data?.code === 'WRONG_CLIENT_TOKEN' ||
      String(data?.code || '').startsWith('WRONG_PADDLE_') ||
      String(data?.code || '').startsWith('MISSING_PADDLE_') ||
      data?.code === 'SANDBOX_PRICE_ID' ||
      data?.code === 'PADDLE_ENV_MISMATCH' ||
      data?.code === 'PADDLE_CONFIG_ERROR' ||
      data?.code === 'CREDIT_PACKS_DISABLED' ||
      data?.code === 'INVALID_PLAN' ||
      data?.code === 'INVALID_PERIOD' ||
      data?.code === 'INVALID_PRICE_ID' ||
      data?.code === 'SAME_PLAN_ACTIVE'
    ) {
      throw new Error(
        formatPaddleCheckoutErrorMessage(
          data?.error || data,
          'Checkout unavailable, please try again in 1 minute'
        )
      );
    }
    if (data?.paddleErrorCode || data?.paddleStatus) {
      const detailCode = data?.paddleErrorCode || `Paddle ${data.paddleStatus}`;
      const localClientType = classifyPaddleClientTokenPrefix(getPaddleClientToken());
      const clientStatusLabel =
        localClientType === 'live'
          ? 'Client token OK (live_...)'
          : localClientType === 'missing'
          ? 'Client token MISSING'
          : `Client token WRONG (${localClientType})`;
      const diag = data?.diagnostics;
      const serverFormatHint = diag?.startsWithPdlLiveApiKey
        ? 'starts with pdl_live_apikey_ but rejected by Paddle'
        : 'invalid or rejected';
      const priceHint = diag?.priceIdPrefix ? `; price: ${diag.priceIdPrefix}...` : '';

      if (detailCode === 'authentication_malformed') {
        throw new Error(
          `Paddle live checkout rejected (authentication_malformed): Server key WRONG (${serverFormatHint}) / ${clientStatusLabel}${priceHint}. Verify Live API key in Vercel Production, Live Price IDs, and redeploy.`
        );
      }
      if (data?.paddleStatus === 401 || data?.paddleStatus === 403) {
        throw new Error(
          `Paddle live checkout rejected (${detailCode}): Server key WRONG (${serverFormatHint}) / ${clientStatusLabel}${priceHint}.`
        );
      }
      if (data?.paddleStatus === 404 || String(data?.paddleErrorCode || '').includes('not_found')) {
        throw new Error(
          `Paddle price or product not found (${detailCode}): Server key OK / Price ID WRONG${priceHint}.`
        );
      }
      throw new Error(`Checkout unavailable (${detailCode}). Please try again.`);
    }
    if (typeof data?.error === 'string' && data.error.trim() && data.error !== 'Checkout unavailable, please try again') {
      throw new Error(data.error.trim());
    }
    throw new Error('Checkout unavailable, please try again in 1 minute');
  }

  return {
    transactionId: String(data.transactionId),
    checkoutUrl: String(data.checkoutUrl || data.url || ''),
    environment: data.environment === 'sandbox' ? 'sandbox' : 'production',
    purchaseType: data.purchaseType === 'credit_pack' ? 'credit_pack' : 'plan',
    period: data.period === 'yearly' ? 'yearly' : 'monthly',
    quantity: Number(data.quantity || 1),
    oneTimeOnly: Boolean(data.oneTimeOnly ?? true),
    licensingDays: Number(data.licensingDays || (data.period === 'yearly' ? 360 : 30)),
  };
}

export async function createExtraPiecesCheckoutSession(payload: {
  pack?: 25 | 100 | 500;
  packId?: CreditPackId;
  refundAcceptedAt?: string;
}): Promise<ServerCheckoutSession> {
  const resolvedPack =
    payload.pack ||
    (payload.packId ? CREDIT_PACK_CREDITS[payload.packId] : 25);

  let res: Response;
  try {
    res = await fetch('/api/app?action=createExtraPiecesCheckout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        pack: resolvedPack,
        packId: payload.packId,
        refundAcceptedAt: payload.refundAcceptedAt || new Date().toISOString(),
      }),
    });
  } catch {
    throw new Error('Network error contacting checkout service. Please try again.');
  }

  const rawText = await res.text().catch(() => '');
  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  if (!res.ok || !data?.success || !data?.transactionId) {
    if (data?.code === 'EXTRA_PIECES_NOT_CONFIGURED') {
      const err = new Error(data?.error || 'Extra Pieces coming soon - Contact Support');
      (err as any).code = 'EXTRA_PIECES_NOT_CONFIGURED';
      throw err;
    }
    if (res.status === 401) {
      throw new Error(data?.error || 'Authentication required for checkout. Please sign in again.');
    }
    if (res.status === 429) {
      throw new Error(data?.error || 'Too many checkout attempts. Please wait briefly.');
    }
    if (typeof data?.fix === 'string' && data.fix.trim()) {
      const errCode = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : '';
      throw new Error(errCode ? `${errCode}: ${data.fix.trim()}` : data.fix.trim());
    }
    throw new Error(
      formatPaddleCheckoutErrorMessage(
        data?.error || data,
        'Checkout unavailable, please try again in 1 minute'
      )
    );
  }

  return {
    transactionId: String(data.transactionId),
    checkoutUrl: String(data.checkoutUrl || data.url || ''),
    environment: data.environment === 'sandbox' ? 'sandbox' : 'production',
    purchaseType: 'credit_pack',
    quantity: Number(data.quantity || 1),
    oneTimeOnly: Boolean(data.oneTimeOnly ?? true),
    licensingDays: 0,
  };
}

async function openServerTransactionCheckout(session: ServerCheckoutSession): Promise<void> {
  activeTransactionId = session.transactionId;
  let paddle: Paddle | undefined;
  try {
    paddle = await getPaddleClient({
      environment: session.environment,
    });
  } catch (err: any) {
    const errText = String(err?.message || '');
    if (/(WRONG_CLIENT_TOKEN|VITE_PADDLE_CLIENT_TOKEN|environment mismatch|api key prefix)/i.test(errText)) {
      throw err;
    }
    console.warn('[Paddle] getPaddleClient failed, using hosted checkoutUrl fallback if available:', err);
    if (typeof window !== 'undefined' && session.checkoutUrl) {
      window.location.assign(session.checkoutUrl);
      return;
    }
    throw err;
  }

  if (!paddle || !(paddle as any).Initialized) {
    if (typeof window !== 'undefined' && session.checkoutUrl) {
      window.location.assign(session.checkoutUrl);
      return;
    }
    throw new Error('Failed to initialize Paddle Checkout. Check VITE_PADDLE_CLIENT_TOKEN.');
  }

  try {
    paddle.Checkout.open({
      transactionId: session.transactionId,
      settings: {
        successUrl: getCheckoutSuccessUrl(session.transactionId),
        displayMode: 'overlay',
        theme: 'dark',
        locale: 'en',
        showAddDiscounts: true,
      },
    });
  } catch (openErr: any) {
    console.error('[Paddle] Paddle.Checkout.open failed:', openErr);
    if (typeof window !== 'undefined' && session.checkoutUrl) {
      window.location.assign(session.checkoutUrl);
      return;
    }
    throw new Error(formatPaddleCheckoutErrorMessage(openErr, 'Unable to open Paddle Checkout.'));
  }
}

export async function openPaddleCheckout(handlers: PaddleCheckoutHandlers): Promise<void> {
  const targetPlan = handlers.plan || 'pro';
  const targetPeriod: BillingPeriod = handlers.period === 'yearly' ? 'yearly' : 'monthly';
  activeHandlers = { ...handlers, plan: targetPlan, period: targetPeriod, purchaseType: 'subscription' };

  const session = await createServerCheckoutSession({
    plan: targetPlan,
    period: targetPeriod,
    refundAcceptedAt: handlers.refundAcceptedAt,
  });

  await openServerTransactionCheckout(session);
}

export async function openPaddleCreditPackCheckout(
  handlers: PaddleCreditCheckoutHandlers
): Promise<void> {
  activeHandlers = {
    purchaseType: 'credit_pack',
    packId: handlers.packId,
    email: handlers.email,
    userId: handlers.userId,
    refundAcceptedAt: handlers.refundAcceptedAt,
    onVerified: handlers.onVerified,
    onError: handlers.onError,
    onClose: handlers.onClose,
  };

  const session = await createExtraPiecesCheckoutSession({
    pack: (CREDIT_PACK_CREDITS[handlers.packId] ?? 25) as 25 | 100 | 500,
    packId: handlers.packId,
    refundAcceptedAt: handlers.refundAcceptedAt,
  });

  await openServerTransactionCheckout(session);
}
