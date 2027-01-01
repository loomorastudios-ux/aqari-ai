// © 2026 Loomora Studios - DARZONIQ™ - All rights reserved. Unauthorized copying prohibited.
import React from 'react';
import { ArrowLeft, FileText, ShieldCheck, RefreshCw, AlertTriangle } from 'lucide-react';
import { PricingPublicPayload, getPlanPricingSnapshot } from '../../lib/plans';
import { BENCHMARK_SOURCE_DATE } from '../../lib/marketBenchmarks';

export type LegalDocSlug = 'terms' | 'privacy' | 'refund' | 'disclaimer';

interface LegalPagesProps {
  slug: LegalDocSlug;
  pricingData?: PricingPublicPayload | null;
  onGoHome: () => void;
  onNavigateLegal: (slug: LegalDocSlug) => void;
}

export const LegalPages: React.FC<LegalPagesProps> = ({
  slug,
  pricingData,
  onGoHome,
  onNavigateLegal,
}) => {
  const pricingSnap = getPlanPricingSnapshot(pricingData);
  const navItems: Array<{ id: LegalDocSlug; label: string }> = [
    { id: 'terms', label: 'Terms of Service' },
    { id: 'privacy', label: 'Privacy Policy' },
    { id: 'refund', label: 'Refund Policy' },
    { id: 'disclaimer', label: 'Disclaimer' },
  ];

  return (
    <div className="min-h-screen bg-black text-slate-100 py-10 px-4 lg:px-8 relative z-20">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Top Back Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-mono text-white cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4 text-[#D4AF37]" />
            <span>Back to DARZONIQ Home</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateLegal(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition ${
                  slug === item.id
                    ? 'bg-[#D4AF37] text-black font-bold'
                    : 'bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content Card */}
        <div className="glass-panel p-6 sm:p-10 border border-white/10 space-y-6 leading-relaxed">
          {slug === 'terms' && (
            <>
              <div className="flex items-center gap-3">
                <FileText className="w-6 h-6 text-[#D4AF37]" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37]">
                    LAST UPDATED: DECEMBER 2026 • LEGAL AGREEMENT • LOOMORA STUDIOS
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">Terms of Service</h1>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 text-xs sm:text-sm text-zinc-200 leading-relaxed">
                <strong className="text-[#D4AF37]">Trademark Notice:</strong> DARZONIQ™ and DARZONIQ AI™ are trademarks of
                Loomora Studios. Use of the registered symbol is not permitted until a registration
                certificate is issued. Use ™ only.
              </div>
              <div className="space-y-4 text-sm text-zinc-300">
                <p>
                  <strong>Operator &amp; Company:</strong> DARZONIQ TERMINAL is operated by{' '}
                  <strong>Loomora Studios</strong>, owned by <strong>Hamed Al Shami</strong>, Oman.
                  Official support and legal correspondence:{' '}
                  <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline">
                    loomorastudios@gmail.com
                  </a>
                  .
                </p>
                <p>
                  <strong>1. Nature of Service:</strong> DARZONIQ TERMINAL is a Software-as-a-Service (SaaS)
                  real estate underwriting, yield sensitivity, and macro-data analytical tool. Paid access is
                  provided on a non-transferable <strong>one-time 30-day license (no auto-renew)</strong> basis. DARZONIQ
                  TERMINAL does not own, broker, custody, sell, or convey ownership of any real estate
                  properties.
                </p>
                <p>
                  <strong>2. Age Requirement:</strong> DARZONIQ AI is strictly for users 18 years or older.
                  By creating an account you confirm your age. Accounts found under 18 will be closed and data deleted.
                </p>
                <p>
                  <strong>3. Not Financial Advice &amp; No Guarantee of Returns:</strong> DARZONIQ TERMINAL
                  is <strong>NOT financial, investment, legal, or tax advice</strong>. All cap rates,
                  cash-on-cash yields, IRR projections, tax matrix summaries, and Monte Carlo stress
                  simulations are mathematical screening models based on user inputs and public third-party
                  benchmarks. Loomora Studios makes{' '}
                  <strong>no guarantee of future investment returns, rental occupancy, or capital appreciation</strong>.
                  Analysis is screening based on benchmarks dated {BENCHMARK_SOURCE_DATE}, not a guarantee. Verify price, rent, taxes with licensed local agent / counsel before purchase.
                </p>
                <p>
                  <strong>4. Intellectual Property:</strong> The DARZONIQ™ name, DARZONIQ AI™ logo,
                  software code, user interface, design system, calculation engines, analytical models,
                  and exported reports are the exclusive intellectual property of{' '}
                  <strong>Loomora Studios</strong>. Copying, reselling, sublicensing, redistributing,
                  automated scraping, or reverse engineering any part of the platform or its outputs is
                  strictly prohibited. Generated reports are licensed solely for the internal evaluation
                  of the purchasing buyer and may not be resold or published as a competing product.
                  Account sharing or bypassing plan quotas/gating terminates access immediately.
                </p>
              </div>
            </>
          )}

          {slug === 'privacy' && (
            <>
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-6 h-6 text-emerald-400" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                    LAST UPDATED: DECEMBER 2026 • DATA GOVERNANCE • LOOMORA STUDIOS
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">Privacy Policy</h1>
                </div>
              </div>
              <div className="space-y-4 text-sm text-zinc-300">
                <p>
                  <strong>1. Data We Collect:</strong> DARZONIQ AI collects only the minimum operational data
                  required to authenticate your account, enforce licensing and age eligibility, and deliver requested reports:
                </p>
                <ul className="list-disc pl-6 space-y-1.5 text-zinc-300">
                  <li>
                    <strong>Account Identity &amp; Age Verification:</strong> Email address, display name, profile avatar
                    (via Google OAuth), permanent Client ID, your <strong>birth year</strong>, and your 18+ / Terms confirmation timestamp.
                    We collect date of birth once solely to verify eligibility under our 18+ requirement. Only your birth year and
                    confirmation timestamp are stored in our database — your full date of birth is never retained or displayed back to you.
                    Accounts found to be under 18 are closed and prohibited from access or purchases.
                  </li>
                  <li>
                    <strong>Usage, Analyses &amp; Messages:</strong> Property inputs, underwriting metrics,
                    saved analyses/portfolios, PDF export timestamps, support messages, and optional
                    Web Push subscription endpoints (when explicitly enabled by you).
                  </li>
                  <li>
                    <strong>Billing Metadata:</strong> Payment email, transaction/order ID, plan tier,
                    and purchase timestamp received via Paddle webhooks. <strong>We NEVER store, process,
                    or have access to credit or debit card numbers.</strong>
                  </li>
                </ul>
                <p>
                  <strong>2. Third-Party Data Processors:</strong> We share only the minimum data needed
                  with trusted service processors:
                </p>
                <ul className="list-disc pl-6 space-y-1.5 text-zinc-300">
                  <li><strong>Paddle (paddle.com):</strong> Merchant of Record handling checkout, payments, taxes, and refunds.</li>
                  <li><strong>Google (accounts.google.com):</strong> OAuth sign-in authentication (no Google Fonts or ad pixels are loaded).</li>
                  <li><strong>Vercel &amp; Upstash Redis:</strong> Encrypted cloud hosting and persistent database storage.</li>
                  <li><strong>Resend (resend.com):</strong> Transactional account/billing emails and optional marketing emails (with 1-click unsubscribe).</li>
                </ul>
                <p>
                  <strong>3. Zero Sale of Data &amp; Zero Session Recording:</strong> Loomora Studios does{' '}
                  <strong>NOT</strong> sell, rent, or trade personal data, and we do <strong>NOT</strong>{' '}
                  use Hotjar, Clarity, FullStory, session recording, or third-party advertising trackers.
                  All fonts are self-hosted locally.
                </p>
                <p>
                  <strong>4. Cookies &amp; Consent:</strong> We use strictly essential session cookies
                  (HttpOnly authentication and security) and local preferences. You may accept or reject
                  non-essential cookies anytime via the <strong>Cookie Preferences</strong> link in the footer.
                </p>
                <p>
                  <strong>5. Your Privacy Rights (Export, Delete &amp; Unsubscribe):</strong>
                </p>
                <ul className="list-disc pl-6 space-y-1.5 text-zinc-300">
                  <li><strong>Export My Data (JSON):</strong> Download a copy of your account, birth year, analyses, messages, and payment history anytime from <strong>Settings &rarr; Privacy &amp; Data Rights</strong>.</li>
                  <li>
                    <strong>Delete My Account:</strong> Permanently delete your profile details, saved analyses, messages, threads, and push subscriptions from <strong>Settings &rarr; Privacy &amp; Data Rights</strong>. To prevent quota reset abuse, a one-way HMAC-SHA256 cryptographic hash of your email address permanently retains your license entitlement record (plan tier, licensing expiry, pieces used/remaining, homepage simulator run status, and age verification / under-18 block). Logging back in with the same email restores your prior entitlement and remaining piece balance, but will not restore deleted property analyses or messages. Anonymized payment ledger records are retained as required by tax law.
                  </li>
                  <li><strong>Marketing Unsubscribe:</strong> Marketing/broadcast emails include a 1-click unsubscribe link and <code>List-Unsubscribe</code> header. Transactional billing and security emails are exempt.</li>
                </ul>
                <p>
                  <strong>6. Contact &amp; Privacy Inquiries:</strong> For any privacy, GDPR, or data
                  request, contact{' '}
                  <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline">
                    loomorastudios@gmail.com
                  </a>
                  .
                </p>
              </div>
            </>
          )}

          {slug === 'refund' && (
            <>
              <div className="flex items-center gap-3">
                <RefreshCw className="w-6 h-6 text-[#D4AF37]" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37]">
                    LAST UPDATED: DECEMBER 2026 • OFFICIAL BINDING POLICY
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">DARZONIQ AI - Refund Policy</h1>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-amber-500/10 border border-[#D4AF37]/40 text-xs font-mono text-amber-200 space-y-1">
                <div className="font-bold text-white">DARZONIQ AI - Refund &amp; Cancellation Policy</div>
                <div>
                  Support:{' '}
                  <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline font-bold">
                    loomorastudios@gmail.com
                  </a>{' '}
                  • Or report a tool issue via Settings &gt; Report Tool Issue
                </div>
              </div>
              <div className="space-y-3.5 text-sm text-zinc-200 leading-relaxed font-mono">
                <p>
                  <strong className="text-white">DARZONIQ AI - Refund &amp; Cancellation Policy</strong>
                </p>
                <p>
                  1. 7-Day Cancellation Window: You may cancel within 7 days of activation ONLY if you have completed ZERO (0) successful analyses.
                </p>
                <p>
                  2. No Refund After 1 Successful Analysis: If you complete 1 or more successful analyses, your 30-day one-time license is non-refundable and non-cancellable, even within 7 days.
                </p>
                <p>
                  3. No Refund After 7 Days Without Tool Issue: If 7 days have passed since activation and you have not reported a tool issue, you cannot cancel or request a refund, even if you completed 0 analyses.
                </p>
                <p>
                  4. Tool Issue Exception: If tool has verified issue and you reported it via Report Tool Issue, and we do NOT resolve it within 7 days of report, AND you completed 0 successful analyses, you may cancel and receive full refund in 5-10 business days. If we resolve within 7 days, standard 7-day window applies.
                </p>
                <p>
                  5. How to Cancel: Settings &gt; LICENSE &amp; CANCELLATION. If eligible, Cancel button enabled. If not eligible, automatically locked with reason.
                </p>
                <p>
                  6. What Happens After Cancellation: Paid plan is deactivated, non-expiring purchased Extra Credits remain intact if applicable, your account reverts to FREE with remaining unused free analyses only (3 minus already used free analyses, never reset to 3), and refund of amount paid is issued to your original payment method via Paddle in 5-10 business days.
                </p>
                <p>
                  7. No Partial Refunds for unused days or unused analyses. All plans are one-time 30-day purchases with no auto-renew. By purchasing, you agree to this policy.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-mono text-zinc-300">
                Contact:{' '}
                <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline font-bold">
                  loomorastudios@gmail.com
                </a>{' '}
                or via <strong className="text-[#D4AF37]">Settings &gt; Report Tool Issue</strong>
              </div>
            </>
          )}

          {slug === 'disclaimer' && (
            <>
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-400" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                    LAST UPDATED: DECEMBER 2026 • MARKET DATA &amp; INVESTMENT NOTICE
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">Financial &amp; Market Disclaimer</h1>
                </div>
              </div>
              <div className="space-y-4 text-sm text-zinc-300">
                <p>
                  <strong>1. Indicative Market Data:</strong> Macro-economic and regional real estate
                  metrics displayed on DARZONIQ TERMINAL are indicative benchmarks synced daily from public
                  and institutional sources including the <strong>World Bank</strong>,{' '}
                  <strong>FRED (Federal Reserve Economic Data)</strong>,{' '}
                  <strong>Dubai Land Department (DLD)</strong>, <strong>ONS</strong>,{' '}
                  <strong>JLL</strong>, <strong>Savills</strong>, <strong>IRAS</strong>, and{' '}
                  <strong>StreetEasy</strong>.
                </p>
                <p>
                  <strong>2. Not Financial, Legal, or Tax Advice:</strong> Nothing in DARZONIQ TERMINAL,
                  its underwriting calculators, cross-border tax &amp; visa matrix, or PDF memoranda
                  constitutes personalized financial, investment, legal, or tax advice. Always consult a
                  licensed financial advisor, attorney, or tax specialist before executing cross-border
                  property transactions.
                </p>
                <p>
                  <strong>3. Past Yield Warning:</strong> Historical rental yields, cap rates, and capital
                  appreciation figures do not guarantee future yield, liquidity, or capital preservation.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
