# AQARI GLOBAL TERMINAL — LAUNCH CHECKLIST

Pre-flight production readiness checklist covering environment configuration, Vercel project settings, Paddle Sandbox-to-Live cutover, Admin Console wiring, 6-step smoke test, rollback procedures, and operational guardrails.

> **IMPORTANT:** Do NOT switch Paddle to Live or deploy directly to Production until all Preview Sandbox checks pass cleanly.

---

## 1. Production Environment Variables (Names Only — Never Commit Values)

Set these in **Vercel Project Settings → Environment Variables** with exact scope separation (`Preview` vs `Production`):

### Core & AI (Server-Only Secrets)
- `GEMINI_API_KEY`
- `APP_URL` (`https://aqari-ai-rho.vercel.app` for Production; preview URL for Preview)
- `SESSION_SECRET` (minimum 32-byte cryptographically random secret; rotate from dev/preview)
- `ADMIN_EMAIL` (exact Google Workspace/Gmail address allowed into Admin Console)

### Google OAuth
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` (`https://aqari-ai-rho.vercel.app/api/auth/callback/google`)
- `VITE_GOOGLE_CLIENT_ID` (public client ID exposed to Vite frontend)
- `VITE_GOOGLE_REDIRECT_URI`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (if referenced by shared client config)
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`

### Paddle Payments — Server-Only Secrets
- `PADDLE_API_KEY` (Live API key in Production; Sandbox key in Preview)
- `PADDLE_CLIENT_SIDE_TOKEN`
- `PADDLE_WEBHOOK_SECRET` (Live webhook endpoint signing secret in Production; Sandbox secret in Preview)
- `PADDLE_ENVIRONMENT` (`live` for Production; `sandbox` for Preview)
- `PADDLE_PRICE_STARTER`
- `PADDLE_PRICE_PRO`
- `PADDLE_PRICE_SOVEREIGN`
- `PADDLE_PRICE_ENTERPRISE`
- `PADDLE_PRICE_CREDIT_25`
- `PADDLE_PRICE_CREDIT_100`
- `PADDLE_PRICE_CREDIT_500`

### Paddle Checkout — Public Frontend Tokens Only
*(Never put `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, or Price IDs in `VITE_*` variables)*
- `VITE_PADDLE_CLIENT_TOKEN` (Live client token in Production; Sandbox client token in Preview)
- `VITE_PADDLE_ENVIRONMENT` (`production` for Production; `sandbox` for Preview)
- `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`
- `NEXT_PUBLIC_PADDLE_ENVIRONMENT`

### Transactional Email
- `RESEND_API_KEY`
- `EMAIL_FROM` (verified sender domain in Resend)

### Persistent Storage (Upstash Redis / Vercel KV)
*(Use a dedicated Production Redis database separate from Preview)*
- `KV_URL`
- `KV_REST_API_URL`
- `KV_REST_API_TOKEN`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

### Scheduled Cron Jobs
- `CRON_SECRET` (Vercel Cron Authorization Bearer secret matching `/api/cron/check-expiry`)

### Deprecated / Unused
- `ADMIN_TOKEN` — keep **unset** in Production unless an emergency legacy CLI script explicitly requires it (primary admin access uses `ADMIN_EMAIL` + Google-verified session).

---

## 2. Vercel Project Settings

1. **Framework & Build**
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Node.js Version: `20.x`
2. **Environment Isolation**
   - Strictly scope Sandbox keys (`PADDLE_ENVIRONMENT=sandbox`, `VITE_PADDLE_ENVIRONMENT=sandbox`, Sandbox Redis, Sandbox tokens) to **Preview**.
   - Strictly scope Live keys (`PADDLE_ENVIRONMENT=live`, `VITE_PADDLE_ENVIRONMENT=production`, Live Redis, Live tokens) to **Production**.
3. **Security Headers (`vercel.json`)**
   - Verify active response headers on `https://aqari-ai-rho.vercel.app`:
     - `X-Frame-Options: DENY`
     - `X-Content-Type-Options: nosniff`
     - `Referrer-Policy: strict-origin-when-cross-origin`
     - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
     - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
     - `Content-Security-Policy` (includes `frame-ancestors 'none'`)
4. **Cron Schedule**
   - Confirm `/api/cron/check-expiry` runs daily (`0 9 * * *`) and `CRON_SECRET` is configured.

---

## 3. Paddle Sandbox → Live Cutover Checklist

1. Create Live Products & Prices in Paddle Live Dashboard matching exact server-enforced amounts (`STARTER`: `$79` launch / `$129` regular, `PROFESSIONAL`: `$199` launch / `$349` regular, `SOVEREIGN`: `$599` launch / `$999` regular, `ENTERPRISE`: `$1499` launch / `$2499` regular; Extra Credit Packs `+25`/`+100`/`+500` remain Coming Soon / disabled until Phase 17).
   - **CRITICAL:** Set ALL `PADDLE_PRICE_*` environment variables (`PADDLE_PRICE_STARTER`, `PADDLE_PRICE_PRO`, `PADDLE_PRICE_SOVEREIGN`, `PADDLE_PRICE_ENTERPRISE`, `PADDLE_PRICE_CREDIT_25`, `PADDLE_PRICE_CREDIT_100`, `PADDLE_PRICE_CREDIT_500`) in Vercel **Production** with Live `pri_...` IDs so `lib/paddle.ts` does NOT fall back to hardcoded `pri_01m7tg*` IDs (`lib/paddle.ts:113,124,135`).
2. Configure Live Webhook destination in Paddle Live Dashboard:
   - URL: `https://aqari-ai-rho.vercel.app/api/app?action=paddleWebhook`
   - Subscribed events: `transaction.completed`, `transaction.paid`, `transaction.canceled`, `transaction.payment_failed`, `transaction.refunded`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `subscription.past_due`, `adjustment.created`, `adjustment.updated`.
3. Copy the Live Webhook Signing Secret into Vercel **Production** env `PADDLE_WEBHOOK_SECRET`.
4. Copy Live `PADDLE_API_KEY`, Live `PADDLE_PRICE_*` IDs, and Live `VITE_PADDLE_CLIENT_TOKEN` / `PADDLE_CLIENT_SIDE_TOKEN` into Vercel **Production** environment variables.
5. Set `PADDLE_ENVIRONMENT=live` and `VITE_PADDLE_ENVIRONMENT=production` in Vercel **Production**.
6. Deploy Production, run the **5-step Post-Deploy Live Check (WITHOUT charging a real card — open Live Checkout modal only and close)**, and optionally perform at most **one** controlled `$1` Live verification + immediate refund only if needed for end-to-end Live webhook validation:
   - Confirm webhook signature verification succeeds (`200 OK`).
   - Confirm plan/credits upgrade persists in Redis and appears in Admin Console.
   - Immediately trigger a **full refund** (`cancel-subscription` or Paddle dashboard adjustment) and confirm entitlement reverts cleanly to `FREE`.

---

## 4. Admin App Setup (`https://admin-aqari2.vercel.app`)

1. Set `VITE_MAIN_API_BASE=https://aqari-ai-rho.vercel.app` (or Preview API base while testing in Preview) in the Admin Vercel project.
2. Verify `ADMIN_EMAIL` in the main app matches the exact Google account used to sign in on Admin.
3. In Google Cloud Console → OAuth 2.0 Client → Authorized JavaScript origins, ensure `https://admin-aqari2.vercel.app` is listed alongside `https://aqari-ai-rho.vercel.app`.
4. Confirm CORS headers on `/api/admin` and `/api/app` reflect `Access-Control-Allow-Origin: https://admin-aqari2.vercel.app` with `Access-Control-Allow-Credentials: true` and `SameSite=None; Secure; HttpOnly` cookie behavior for admin requests.
5. Test Admin login, user inspection, order audit logs, and lock/unlock actions in **Preview** before Production cutover.

---

## 5. 6-Step Smoke Test (Run in Preview with Sandbox First, Then Once After Live Cutover)

1. **Login with Google**: Sign in via Google OAuth; verify HttpOnly session cookie is issued and `/api/app?action=session` returns authenticated profile.
2. **Create Analysis**: Submit a property underwriting calculation in the terminal; verify deterministic financial metrics match `lib/underwriting.ts` and AI summary respects schema + rate limit (`10/hr`).
3. **Export PDF**: Export the saved analysis PDF; confirm ownership check passes for your own ID, rejects tampered cross-user IDs with `403`/`404`, and displays the `"AI-assisted estimate, not financial advice"` disclaimer.
4. **Buy Sandbox Plan**: Complete checkout via Paddle Sandbox; confirm `verify-payment` and webhook credit the subscription/pack once (replay/duplicate transaction ID stays idempotent).
5. **Refund Removes Plan**: Trigger cancellation/refund; confirm Paddle adjustment processes and plan downgrades to `FREE` immediately.
6. **Admin Sees Payment**: Log into Admin Console (`https://admin-aqari2.vercel.app`); verify payment, order record, and audit log entry appear accurately.

---

## 6. Rollback Plan

1. **Application Code Rollback (Instant via Vercel)**:
   - Open **Vercel Dashboard → Deployments** → locate last known-good **Ready** deployment → click **Promote to Production**.
   - Alternatively run locally: `git revert <commit_sha>` and push to main branch.
2. **Database / Redis State**:
   - Do NOT flush or reset Upstash Redis in Production. Inspect affected user/payment keys via Upstash console or Admin endpoints before manual repair.
3. **Emergency Payment / Checkout Kill Switch**:
   - In Vercel Production Environment Variables, unset `PADDLE_ENVIRONMENT` (or rotate `PADDLE_API_KEY`) and redeploy immediately to halt new checkout session creation while keeping read-only user dashboards operational.
   - To revoke all active user sessions in an incident, rotate `SESSION_SECRET` and redeploy.

---

## 7. Production Do-Nots

- **Do NOT** run casual or repeated Live card tests; test checkout flows in Preview + Paddle Sandbox only (except the single controlled $1 live smoke verification + immediate refund).
- **Do NOT** commit `.env`, `.env.local`, API keys, webhook secrets, or `SESSION_SECRET` to Git.
- **Do NOT** expose `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, or `PADDLE_PRICE_*` in any `VITE_*` or frontend file.
- **Do NOT** set `Access-Control-Allow-Origin: *` or weaken `SameSite` / `HttpOnly` / `Secure` cookie flags.
- **Do NOT** share `ADMIN_TOKEN` or admin session cookies.

---

## 8. MONITORING (Built-In Uptime, Logs & Incident Checks)

- **First 24h Launch Cadence (Every 2 Hours)**:
  - Check `https://aqari-ai-rho.vercel.app/api/app?action=getHealth` returns `200 OK` with `{ "status": "ok", "version": "1.0" }` (also check `action=health` for Redis status `{ "ok": true, "storage": "upstash-redis" }`).
  - Check **Vercel Dashboard → Deployments + Logs** for runtime errors or spike in `500` responses.
  - Check **Paddle Dashboard → Developer Tools → Events / Notifications** for failed or retrying webhook deliveries.
  - Check **Admin Console → Audit Log & Payments** for `action: "error:*"`, `WEBHOOK_AUTH_FAILED`, stuck orders, and `getStats` (`/api/app?action=getStats`, cached 5 min) anomalies.
- **Daily Uptime Check (Post-24h)**: Verify `getHealth` returns `200 OK` daily.
- **Failure Threshold Rule**: If `getHealth` fails **3 consecutive times**, immediately click **Promote to Production** on the previous **Ready** deployment in Vercel Dashboard.

---

## 9. BACKUP (Weekly Manual Export)

- **Backup Frequency**: Export a **manual backup** at Launch + **weekly** thereafter (daily during high-traffic launch weeks) from Admin (`GET /api/app?action=exportBackup` or Admin Backup button) to download the JSON snapshot (`users` plan/expiry/analyses count, `payments`, and `analysesCount` — zero passwords, tokens, or secrets).
- **Storage & Handling**: Store exported JSON backups **encrypted** at rest (e.g., encrypted vault / password-protected archive). **Never share** backups or commit them to Git.
- **Safety Policy**: Data is never auto-deleted by backup jobs; backup is strictly export-only.

---

## 10. ONBOARDING & CONVERSION CHECKLIST

- **SEO Meta Tags (`index.html`)**: `<title>`, `<meta name="description">`, `og:title`, `og:description`, and `og:type="website"` verified; `<html lang="en">` preserved; **no** tracking pixels (Google Analytics / Facebook Pixel) or invented `og:image`.
- **5-Second Clarity + Sample Analysis (No Login Required)**: Landing hero area clearly explains Aqari underwriting + one-time 30-day pricing and exposes **"View Sample Analysis"** displaying static Muscat benchmark metrics (`$120,000` price, `$9,600/yr` rent) computed directly via `lib/underwriting.ts`, sample AI summary, read-only Sample PDF preview, and **"Sample - Not real investment advice"** label.
- **3-Step Onboarding Strip (`Step 1 of 3`)**: Interactive progress guide (`1. Enter property` -> `2. Review calculated metrics` -> `3. AI summary + PDF`) with zero popups or tutorial videos.
- **New-User Empty State (0 Analyses)**: Logged-in users with 0 analyses see **"Start your first analysis"** + editable example city quick-fill buttons (**Muscat**, **Dubai**, **Riyadh**) that never auto-run or deduct credits.
- **Landing Trust & FAQ**: **"What you get"** section and **6-question FAQ** align accurately with real one-time 30-day pricing (`$79 / $199 / $599` launch), 7-day 0-analysis refund policy, private user scoping, and non-advice disclaimers; footer preserves PWA Install button and contact `loomorastudios@gmail.com`.

---

## 11. ADMIN & REFUND OPERATIONS CHECKLIST

- **Strict Admin Gate (`requireAdmin`)**: `adminSearchUsers`, `adminGetUser`, `adminActivatePlan`, `adminDeactivatePlan`, and `adminGetAuditLog` require verified Google admin session (`ADMIN_EMAIL`) and return `401` if unauthenticated or `403` for non-admin users.
- **Paginated Search & Customer Dossier**: Admin user search runs server-side (`20/page`) with filter (`all | paid | free | expired | active`); user dossier returns only that user's safe summary, last 10 analyses, and last 5 payments (never exposing `api_key_token`, passwords, or secrets).
- **Audited Plan Activation & Deactivation**: Manual activation allows only `STARTER | PROFESSIONAL | SOVEREIGN` with fixed 30-day expiry and mandatory non-empty `reason`; deactivation requires a mandatory `reason`, reverts user to `FREE`, clears `planExpiresAt = null`, resets `analysesCount = 0`, and records every change in `auditLog`.
- **Automatic Paddle Refund / Chargeback / Cancel Revocation**: Signed webhooks (`transaction.refunded`, `adjustment.created`/`updated` with `refund`/`chargeback`, `transaction.canceled`, and immediate `subscription.canceled`) downgrade user plan to `FREE` immediately, clear `planExpiresAt = null`, update payment status (`REFUNDED`, `CHARGEBACK`, or `CANCELED`), and write to the audit log.
- **Audit Log Visibility**: Admin Console **Audit Log** tab displays the last 100 entries (`timestamp`, `adminEmail`, `action`, `targetEmail`, `reason`) with pagination and automatic token/secret redaction.

---

## 12. MOBILE, PERFORMANCE & PWA CHECKLIST

- **Mobile Layout (`375px` / `390px` / `768px`)**: Zero horizontal page scroll across Landing, Terminal Dashboard, Pricing, and Admin Dashboard; KPI/dashboard/pricing cards stack vertically on mobile; all multi-column data tables convert cleanly to stacked mobile cards (`md:hidden` + `hidden md:block`); bottom toast notifications use `left-4 right-4 sm:left-auto sm:right-6`.
- **Touch Targets & Inputs**: All primary buttons, modal close buttons, dropdown triggers, and mobile drawer items enforce `min-h-[44px]` (`min-w-[44px]` for icon buttons); `<input>`, `<select>`, and `<textarea>` enforce `font-size: 16px` below `768px` in `src/index.css` to prevent iOS Safari focus auto-zoom.
- **Navigation, Auth & Install Placement**: Terminal sidebar collapses to mobile drawer with hamburger toggle; **"Sign Out"** stays visible in mobile sidebar (`TerminalDashboard.tsx`) and drawer (`Navbar.tsx`) never obscured by any install banner; `<PWAInstallButton variant="footer" />` renders strictly in footer only (zero duplicates in header or sidebar).
- **Code Splitting & Bundle Performance**: `TerminalDashboard`, `AdminDashboard`, `InstitutionalPdfScreen`, all heavy feature panels (`AnalyzeFromFileTab`, `PropertyStudioTab`, `PortfolioIntelligencePanel`, `DocumentDueDiligencePanel`, `ScenarioComparatorTab`, `EnterpriseWorkspaceTab`, `MarketIntelligencePanel`), Recharts wrappers (`LazyAqariCharts`), `pdfExport` (`jspdf`), and `canvas-confetti` load lazily with skeleton fallbacks; PDF export buttons lock against double-clicks with `"Exporting..."` state.
- **Images, Fonts & PWA Compliance**: `muscat_al_mouj_villa` asset compressed below `200KB` (`147KB`), non-hero images use `loading="lazy"`, Google Fonts use `display=swap`; `public/manifest.json` sets `"AQARI GLOBAL TERMINAL"`, `display: "standalone"`, `#000000` colors, and verified 192px/512px/maskable icons alongside `<meta name="theme-color" content="#000000" />` and `viewport-fit=cover` in `index.html`.

---

## 13. PHASE 15 — PRODUCTION GO-LIVE RUNBOOK (COPY-PASTE OPERATOR STEPS)

1. **Pre-Flight Check in Preview**:
   - Confirm `npx tsc --noEmit`, `npm run build`, and `npm test` all PASS cleanly (`55/55` tests).
   - Confirm `GET /api/app?action=getHealth` returns `{ "status": "ok", "version": "1.0" }`.
   - Resolve every item in the **MUST FIX** pre-launch audit (set Live `PADDLE_PRICE_*` IDs in Vercel Production, align `SESSION_SECRET`, `PADDLE_CLIENT_SIDE_TOKEN`/`VITE_PADDLE_CLIENT_TOKEN`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`, `UPSTASH_REDIS_REST_*`, `CRON_SECRET`, `RESEND_API_KEY`).
2. **Deploy to Production (`https://aqari-ai-rho.vercel.app`)**:
   - Push verified release branch to `main` (or in **Vercel Dashboard → Deployments** promote the verified Preview build to Production once Production env vars are saved).
   - Wait for Vercel Production build status **Ready**.
3. **Post-Deploy Live Smoke Verification (DO NOT Submit a Real Card)**:
   - `1.` Open `https://aqari-ai-rho.vercel.app` — confirm landing loads with zero console/network errors.
   - `2.` Visit `https://aqari-ai-rho.vercel.app/api/app?action=getHealth` — confirm `{ "status": "ok" }`.
   - `3.` Sign in with Google — confirm authenticated `FREE` dashboard renders.
   - `4.` Run one free analysis and export PDF — confirm deterministic metrics match `lib/underwriting.ts` and disclaimer `"AI-assisted estimate, not financial advice"` appears.
   - `5.` Open Pricing → click an upgrade button — confirm **Paddle Live Checkout modal opens** cleanly without error, then **close without paying**.
4. **First 24h Post-Launch Loop (Every 2 Hours)**:
   - `getHealth` check → Vercel Logs (`500`s) → Paddle Webhooks → Admin `auditLog` (`error:*`).
   - Run encrypted Admin backup (`GET /api/app?action=exportBackup`) after first live customer activity and weekly thereafter.

---

## 14. POST-LAUNCH (Feedback, Retention & Growth)

- **Private User Feedback Intake (`submitFeedback` / `adminGetFeedback`)**:
  - Authenticated users can submit `"Feedback / Report Issue"` (`Bug | Feature Request | Wrong Calculation | Other`, max `500` chars, optional `analysisId`) from the Dashboard footer; inputs strip HTML/`<script>` XSS tags and enforce a **5 submissions / user / day** server rate limit (`HTTP 429`).
  - Feedback entries are **strictly private** (stored in Upstash Redis list `aqari:feedback:list:v1` + metadata logged in `auditLog`) and readable **only** by verified admin session (`requireAdmin` → `GET /api/app?action=adminGetFeedback`, returning last 50 items); zero public feedback boards and zero auto-emails sent.
- **Retention History (`My Analyses`) & Read-Only Snapshot Integrity**:
  - `GET /api/app?action=me` returns `analyses_history` (up to last **20** user analyses, scoped strictly to session owner, filterable by `All` / `This Month`).
  - **View** opens the stored analysis snapshot verbatim (never recalculates past reports against newer market defaults); **Export PDF** routes exclusively through server-side `/api/app?action=exportPDF`. Zero delete buttons are exposed on history items in Phase 16.
- **Non-Blocking Plan Expiry & Free Limit Conversion Prompts**:
  - Active paid accounts display `"<PLAN> - Expires in X days - Y analyses left"` in the Dashboard header strip; Free accounts display `"Free - X / 3 analyses left"`.
  - Expired accounts auto-downgrade to `FREE` server-side (`enforceServerUserExpiry`), preserve all past analyses, and display `"Your plan expired. Your past analyses are still available."`
  - When a Free user reaches `0` remaining analyses, a non-blocking inline Upgrade Card displays `"You used 3 free analyses. Upgrade to continue."` alongside live pricing (`STARTER / PROFESSIONAL / SOVEREIGN`) wired to existing Paddle Checkout without locking historical views.
- **Privacy-Safe Admin Growth Metrics (`adminGetGrowth`)**:
  - `GET /api/app?action=adminGetGrowth` requires `requireAdmin` (`401`/`403` otherwise) and returns aggregated counts only (`newUsers7d`, `newUsers30d`, `paidUsers`, `expiredUsers`, `analyses7d`, `analyses30d`, `topCities`) — **zero personal user emails, IDs, or PII**.
- **Weekly Post-Launch Review Cadence**:
  - Review **Admin → Feedback** inbox for calculation edge cases and UX bugs, **Admin → Growth** for 7d/30d activation and expiry churn, and continue **Weekly Encrypted Backup** exports (`exportBackup`).

