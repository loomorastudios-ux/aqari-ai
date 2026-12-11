import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { User } from '../types';
import { PLANS, normalizePlanKey } from '../../lib/plans';
import { saveUser } from '../utils/userStorage';
import {
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  Calendar,
  ArrowRight,
} from 'lucide-react';

interface PaymentSuccessViewProps {
  currentUser: User | null;
  onEnterTerminal: () => void;
  onGoToHome: () => void;
}

export const PaymentSuccessView: React.FC<PaymentSuccessViewProps> = ({
  currentUser,
  onEnterTerminal,
  onGoToHome,
}) => {
  const [activatedUser, setActivatedUser] = useState<User | null>(currentUser);
  const [planDisplay, setPlanDisplay] = useState<string>('SUBSCRIPTION');
  const [quotaLabel, setQuotaLabel] = useState<string>('Loading...');

  useEffect(() => {
    try {
      confetti({
        particleCount: 180,
        spread: 90,
        origin: { y: 0.55 },
        colors: ['#D4AF37', '#F3E5AB', '#8B5CF6', '#10B981'],
      });
    } catch {}

    fetch(`/api/app?action=me&t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((me) => {
        if (!me?.authenticated || !me?.email) {
          setQuotaLabel('Sign in to sync');
          return;
        }
        const planKey = normalizePlanKey(me.planKey || me.user?.plan);
        const cfg = PLANS[planKey];
        const total = Number(me.analyses_total ?? cfg.analysesLimit);
        const left = Number(me.analyses_left ?? Math.max(0, total - Number(me.analyses_used ?? 0)));
        setPlanDisplay(me.plan_name || cfg.displayName);
        setQuotaLabel(`${left} / ${total} Analyses`);

        const synced: User = {
          ...(currentUser || {
            id: 'user_' + me.email,
            email: me.email,
            name: me.name || me.email.split('@')[0],
            avatar: me.email.charAt(0).toUpperCase(),
            provider: 'google',
            createdAt: Date.now(),
            savedAnalyses: [],
          }),
          email: me.email,
          plan: planKey,
          planName: me.plan_name || cfg.displayName,
          subscriptionPlan: planKey,
          subscriptionStatus: planKey === 'free' ? 'free' : 'active',
          subscriptionStartAt: me.license_start ?? null,
          subscriptionEndsAt: me.license_end ?? null,
          subscriptionExpiry: me.license_end ?? null,
          analysesUsed: Number(me.analyses_used ?? 0),
          analysesTotal: total,
          analysesLeft: left,
          freeAnalyses: left,
          freeAnalysesLeft: left,
          successfulAnalyses: Number(me.successful_analyses ?? 0),
          maxSaved: Number(me.maxSaved ?? cfg.savedLimit),
          savedCount: Number(me.saved_count ?? 0),
          savedAnalyses: Array.isArray(me.saved_analyses) ? me.saved_analyses : [],
        };
        saveUser(synced);
        setActivatedUser(synced);
      })
      .catch(() => {
        setQuotaLabel('Syncing...');
      });
  }, []);

  const endsAtFormatted = activatedUser?.subscriptionEndsAt
    ? new Date(activatedUser.subscriptionEndsAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '30 Days from today';

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-[#D4AF37]/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-xl rounded-[36px] glass-panel border border-[#D4AF37]/40 p-8 sm:p-12 shadow-[0_20px_90px_rgba(212,175,55,0.25)] text-center animate-in zoom-in-95 duration-300">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#B8860B] p-0.5 mx-auto mb-6 shadow-[0_0_30px_rgba(212,175,55,0.5)]">
          <div className="w-full h-full bg-black rounded-[14px] flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-[#D4AF37]" />
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-xs mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          <span>PAYMENT VERIFIED • 30-DAY ONE-TIME ACCESS</span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-3">
          30-Day License Activated!
        </h1>

        <p className="text-sm text-zinc-400 max-w-md mx-auto mb-8 leading-relaxed">
          Your one-time payment was processed via Paddle with zero auto-renew. Your institutional license is unlocked for 30 days.
        </p>

        <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3.5 text-left mb-8">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-400">Account:</span>
            <span className="text-white font-semibold truncate max-w-[200px]">{activatedUser?.email || 'Investor'}</span>
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-400">Plan:</span>
            <span className="text-[#D4AF37] font-bold uppercase">{planDisplay}</span>
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-400">Analyses Quota:</span>
            <span className="text-emerald-400 font-bold">{quotaLabel}</span>
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-zinc-400">Access Status:</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] uppercase">
              Active (30 Days • No Auto-Renew)
            </span>
          </div>

          <div className="flex items-center justify-between text-xs font-mono border-t border-white/[0.08] pt-2">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-zinc-500" />
              <span>Valid Until:</span>
            </span>
            <span className="text-white font-bold">{endsAtFormatted}</span>
          </div>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={onEnterTerminal}
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#B8860B] hover:brightness-110 text-black font-black text-sm font-mono tracking-wider transition-all shadow-[0_0_30px_rgba(212,175,55,0.4)] flex items-center justify-center gap-2 cursor-pointer active:scale-98 min-h-[48px]"
          >
            <span>LAUNCH TERMINAL NOW</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onGoToHome}
            className="w-full py-3 text-xs font-mono text-zinc-400 hover:text-white transition cursor-pointer"
          >
            ← Back to Aqari Home
          </button>
        </div>

        <div className="mt-8 text-center text-[11px] font-mono text-zinc-400 space-y-1.5">
          <div className="flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Invoice and confirmation sent to your email by Paddle</span>
          </div>
          <div>
            By purchasing, you agree to{' '}
            <a href="/refund-policy" className="text-[#D4AF37] underline font-bold hover:text-amber-300">
              Refund Policy
            </a>{' '}
            • Support:{' '}
            <a href="mailto:loomorastudios@gmail.com" className="text-[#D4AF37] underline">
              loomorastudios@gmail.com
            </a>
          </div>
          <footer className="pt-3 border-t border-white/[0.08] text-[11px] text-zinc-500 text-center leading-relaxed">
            © 2026 Loomora Studios. All rights reserved. AQARI AI™ name, logo, design, code and content are trademarks of Loomora Studios. Do not copy, reproduce or use without written permission.
          </footer>
        </div>
      </div>
    </div>
  );
};
