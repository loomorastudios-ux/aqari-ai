import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldAlert,
  Scale,
  BookmarkPlus,
  FolderOpen,
  FileSearch,
  Database,
  Bot,
  Send,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Cell,
} from 'recharts';
import { SafeChartContainer } from './charts/SafeChartContainer';

export interface AnalysisSnapshot {
  propertyName: string;
  city: string;
  country?: string;
  priceUSD: number;
  monthlyRentUSD: number;
  downPaymentPct: number;
  interestRatePct: number;
  capRate: number | null;
  cashOnCash: number | null;
  irr5Yr: number | null;
  dscr: number | null;
  monthlyCashflowUSD: number | null;
  noiUSD: number | null;
  sourceName?: string;
  sourceDate?: string;
}

interface SavedScenario {
  id: string;
  name: string;
  createdAt: string;
  snapshot: AnalysisSnapshot;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AnalysisPowerSuiteProps {
  snapshot: AnalysisSnapshot;
  savedList?: Array<{
    id: string;
    propertyName?: string;
    title?: string;
    city?: string;
    priceUSD?: number;
    basePriceUSD?: number;
    capRate?: number | null;
    cashOnCash?: number | null;
    irr5Yr?: number | null;
    dscr?: number | null;
    monthlyCashflowUSD?: number | null;
  }>;
  userEmail?: string;
  lang?: 'en' | 'ar';
  onApplyScenario?: (s: AnalysisSnapshot) => void;
  onDownloadPdf?: () => void;
}

function computeRiskScore(s: AnalysisSnapshot, isAr: boolean): {
  score: number;
  level: string;
  tone: 'emerald' | 'amber' | 'rose';
  reasons: string[];
} {
  let score = 5.0;
  const reasons: string[] = [];

  const cap = Number(s.capRate ?? 0);
  if (cap >= 7.5) {
    score += 1.6;
    reasons.push(isAr ? `معدل رسملة قوي (${cap.toFixed(1)}%)` : `Strong cap rate cushion (${cap.toFixed(1)}%)`);
  } else if (cap >= 5.0) {
    score += 0.6;
    reasons.push(isAr ? `معدل رسملة متوازن (${cap.toFixed(1)}%)` : `Balanced cap rate (${cap.toFixed(1)}%)`);
  } else if (cap > 0) {
    score -= 1.0;
    reasons.push(isAr ? `معدل رسملة منخفض (${cap.toFixed(1)}%)` : `Tight cap rate margin (${cap.toFixed(1)}%)`);
  }

  const dscr = s.dscr !== null && Number.isFinite(Number(s.dscr)) ? Number(s.dscr) : null;
  if (dscr !== null) {
    if (dscr >= 1.35) {
      score += 1.4;
      reasons.push(isAr ? `تغطية دين مريحة (DSCR ${dscr.toFixed(2)}x)` : `Healthy debt coverage (DSCR ${dscr.toFixed(2)}x)`);
    } else if (dscr >= 1.1) {
      score += 0.3;
      reasons.push(isAr ? `تغطية دين مقبولة (DSCR ${dscr.toFixed(2)}x)` : `Adequate debt coverage (DSCR ${dscr.toFixed(2)}x)`);
    } else {
      score -= 1.4;
      reasons.push(isAr ? `مخاطر تغطية الدين منخفضة (DSCR ${dscr.toFixed(2)}x)` : `Low debt coverage risk (DSCR ${dscr.toFixed(2)}x)`);
    }
  }

  const cf = Number(s.monthlyCashflowUSD ?? 0);
  if (cf > 0) {
    score += 1.0;
    reasons.push(isAr ? `تدفق نقدي شهري إيجابي (+$${Math.round(cf).toLocaleString('en-US')})` : `Positive monthly cashflow (+$${Math.round(cf).toLocaleString('en-US')})`);
  } else if (cf < 0) {
    score -= 1.1;
    reasons.push(isAr ? `تدفق نقدي شهري سلبي (-$${Math.abs(Math.round(cf)).toLocaleString('en-US')})` : `Negative monthly cashflow (-$${Math.abs(Math.round(cf)).toLocaleString('en-US')})`);
  }

  const ltv = Math.max(0, 100 - Number(s.downPaymentPct || 0));
  if (ltv > 75) {
    score -= 0.9;
    reasons.push(isAr ? `رافعة مالية مرتفعة (LTV ${ltv.toFixed(0)}%)` : `Elevated leverage (LTV ${ltv.toFixed(0)}%)`);
  } else if (ltv <= 50) {
    score += 0.8;
    reasons.push(isAr ? `رافعة مالية محافظة (LTV ${ltv.toFixed(0)}%)` : `Conservative leverage (LTV ${ltv.toFixed(0)}%)`);
  }

  const finalScore = Math.max(1.0, Math.min(9.9, Math.round(score * 10) / 10));
  const tone: 'emerald' | 'amber' | 'rose' =
    finalScore >= 7.0 ? 'emerald' : finalScore >= 4.8 ? 'amber' : 'rose';
  const level =
    tone === 'emerald'
      ? isAr ? 'منخفض المخاطر' : 'Low Risk'
      : tone === 'amber'
      ? isAr ? 'متوسط المخاطر' : 'Moderate Risk'
      : isAr ? 'مرتفع المخاطر' : 'High Risk';

  return { score: finalScore, level, tone, reasons: reasons.slice(0, 4) };
}

function buildLocalWhatIfAnswer(q: string, s: AnalysisSnapshot, isAr: boolean): string {
  const lower = q.toLowerCase();
  const basePrice = Math.max(1, s.priceUSD || 0);
  const baseRent = Math.max(0, s.monthlyRentUSD || 0);
  const baseNoi = s.noiUSD ?? baseRent * 12 * 0.82;
  const baseCap = s.capRate ?? (baseNoi / basePrice) * 100;

  if (lower.includes('rent') || lower.includes('إيجار') || lower.includes('ايجار')) {
    const pctMatch = q.match(/(-?\d+(?:\.\d+)?)\s*%/);
    const deltaPct = pctMatch ? Number(pctMatch[1]) : 10;
    const isDrop = lower.includes('drop') || lower.includes('down') || lower.includes('fall') || lower.includes('انخفاض');
    const signedPct = isDrop && deltaPct > 0 ? -deltaPct : deltaPct;
    const newRent = baseRent * (1 + signedPct / 100);
    const newNoi = baseNoi * (1 + signedPct / 100);
    const newCap = (newNoi / basePrice) * 100;
    return isAr
      ? `إذا تغيّر الإيجار بنسبة ${signedPct > 0 ? '+' : ''}${signedPct}%: الإيجار الشهري يصبح $${Math.round(newRent).toLocaleString('en-US')}، صافي الدخل السنوي ~$${Math.round(newNoi).toLocaleString('en-US')}، ومعدل الرسملة ${newCap.toFixed(2)}% (مقابل ${baseCap.toFixed(2)}%).`
      : `With a ${signedPct > 0 ? '+' : ''}${signedPct}% rent shift on ${s.propertyName}: monthly rent moves to $${Math.round(newRent).toLocaleString('en-US')}, estimated NOI ~$${Math.round(newNoi).toLocaleString('en-US')}/yr, and Cap Rate becomes ${newCap.toFixed(2)}% (vs ${baseCap.toFixed(2)}%).`;
  }

  if (lower.includes('rate') || lower.includes('interest') || lower.includes('فائدة')) {
    const pctMatch = q.match(/(\d+(?:\.\d+)?)\s*%/);
    const bump = pctMatch ? Number(pctMatch[1]) : 1.0;
    const loan = basePrice * (1 - (s.downPaymentPct || 25) / 100);
    const deltaDebtAnnual = loan * (bump / 100);
    const deltaMonthly = deltaDebtAnnual / 12;
    const newCf = (s.monthlyCashflowUSD ?? 0) - deltaMonthly;
    return isAr
      ? `إذا ارتفع سعر الفائدة بمقدار +${bump.toFixed(1)}%: تزداد خدمة الدين بحوالي $${Math.round(deltaMonthly).toLocaleString('en-US')}/شهر، ليصبح التدفق النقدي التقديري $${Math.round(newCf).toLocaleString('en-US')}/شهر.`
      : `If the interest rate rises by +${bump.toFixed(1)}% on your $${Math.round(loan).toLocaleString('en-US')} loan: annual debt service rises ~$${Math.round(deltaDebtAnnual).toLocaleString('en-US')}/yr (~$${Math.round(deltaMonthly).toLocaleString('en-US')}/mo), shifting net cashflow to ~$${Math.round(newCf).toLocaleString('en-US')}/mo.`;
  }

  if (lower.includes('price') || lower.includes('discount') || lower.includes('سعر') || lower.includes('خصم')) {
    const pctMatch = q.match(/(\d+(?:\.\d+)?)\s*%/);
    const disc = pctMatch ? Number(pctMatch[1]) : 10;
    const newPrice = basePrice * (1 - disc / 100);
    const newCap = (baseNoi / Math.max(1, newPrice)) * 100;
    return isAr
      ? `عند التفاوض على خصم ${disc}% يصبح السعر $${Math.round(newPrice).toLocaleString('en-US')} ويرتفع معدل الرسملة إلى ${newCap.toFixed(2)}% (بزيادة ${(newCap - baseCap).toFixed(2)} نقطة).`
      : `At a ${disc}% purchase discount, price drops to $${Math.round(newPrice).toLocaleString('en-US')} and Cap Rate lifts from ${baseCap.toFixed(2)}% to ${newCap.toFixed(2)}% (+${(newCap - baseCap).toFixed(2)} pts).`;
  }

  return isAr
    ? `ملخص التحليل لـ ${s.propertyName} (${s.city}): السعر $${Math.round(basePrice).toLocaleString('en-US')}، معدل الرسملة ${baseCap.toFixed(2)}%، العائد النقدي ${(s.cashOnCash ?? 0).toFixed(2)}%، وIRR لمدة 5 سنوات ${(s.irr5Yr ?? 0).toFixed(1)}%. اسألني عن: "ماذا لو انخفض الإيجار 10%؟" أو "ماذا لو ارتفعت الفائدة 1%؟" أو "خصم 10% على السعر".`
    : `Based strictly on ${s.propertyName} (${s.city}): Price $${Math.round(basePrice).toLocaleString('en-US')}, Cap Rate ${baseCap.toFixed(2)}%, Cash-on-Cash ${(s.cashOnCash ?? 0).toFixed(2)}%, 5Y IRR ${(s.irr5Yr ?? 0).toFixed(1)}%. Try asking: "What if rent drops 10%?", "What if interest rate rises 1%?", or "What if I get a 10% discount?"`;
}

export const AnalysisPowerSuite: React.FC<AnalysisPowerSuiteProps> = ({
  snapshot,
  savedList = [],
  userEmail,
  lang = 'en',
  onApplyScenario,
  onDownloadPdf,
}) => {
  const isAr = lang === 'ar';
  const reduceMotion = useReducedMotion();
  const storageKey = `aqari_scenarios_${String(userEmail || 'guest').toLowerCase()}`;

  // Scenario A / B interactive cross-fade with 300ms debounce
  const [scenarioMode, setScenarioMode] = useState<'A' | 'B'>('A');
  const [rentShiftB, setRentShiftB] = useState<number>(10);
  const [rateShiftB, setRateShiftB] = useState<number>(0.5);
  const [debouncedShifts, setDebouncedShifts] = useState({ rent: 10, rate: 0.5 });

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedShifts({ rent: rentShiftB, rate: rateShiftB });
    }, 300);
    return () => window.clearTimeout(t);
  }, [rentShiftB, rateShiftB]);

  const activeScenario: AnalysisSnapshot = useMemo(() => {
    if (scenarioMode === 'A') return snapshot;
    const rentMult = 1 + debouncedShifts.rent / 100;
    const newRent = snapshot.monthlyRentUSD * rentMult;
    const newNoi = (snapshot.noiUSD ?? snapshot.monthlyRentUSD * 12 * 0.82) * rentMult;
    const newCap = snapshot.priceUSD > 0 ? (newNoi / snapshot.priceUSD) * 100 : null;
    const loan = snapshot.priceUSD * (1 - snapshot.downPaymentPct / 100);
    const extraMonthlyDebt = (loan * (debouncedShifts.rate / 100)) / 12;
    const newCf = (snapshot.monthlyCashflowUSD ?? 0) + (newRent - snapshot.monthlyRentUSD) * 0.82 - extraMonthlyDebt;
    const equity = Math.max(1, snapshot.priceUSD * (snapshot.downPaymentPct / 100));
    const newCoc = ((newCf * 12) / equity) * 100;
    return {
      ...snapshot,
      monthlyRentUSD: Math.round(newRent),
      noiUSD: Math.round(newNoi),
      capRate: newCap !== null ? Number(newCap.toFixed(2)) : null,
      interestRatePct: Number((snapshot.interestRatePct + debouncedShifts.rate).toFixed(2)),
      monthlyCashflowUSD: Math.round(newCf),
      cashOnCash: Number(newCoc.toFixed(2)),
      irr5Yr: snapshot.irr5Yr !== null ? Number((snapshot.irr5Yr + debouncedShifts.rent * 0.14 - debouncedShifts.rate * 0.9).toFixed(1)) : null,
    };
  }, [scenarioMode, snapshot, debouncedShifts]);

  const risk = useMemo(() => computeRiskScore(activeScenario, isAr), [activeScenario, isAr]);

  const riskVsProfitData = useMemo(
    () => [
      {
        name: isAr ? 'الرسملة %' : 'Cap Rate %',
        value: Number(activeScenario.capRate ?? 0),
        color: '#D4AF37',
      },
      {
        name: isAr ? 'العائد النقدي %' : 'CoC %',
        value: Math.max(0, Number(activeScenario.cashOnCash ?? 0)),
        color: (activeScenario.cashOnCash ?? 0) >= 0 ? '#10B981' : '#F43F5E',
      },
      {
        name: isAr ? 'IRR 5 سنوات %' : '5Y IRR %',
        value: Math.max(0, Number(activeScenario.irr5Yr ?? 0)),
        color: '#A78BFA',
      },
      {
        name: isAr ? 'درجة الأمان' : 'Safety /10',
        value: risk.score,
        color: risk.tone === 'emerald' ? '#10B981' : risk.tone === 'amber' ? '#F59E0B' : '#F43F5E',
      },
    ],
    [activeScenario, risk, isAr]
  );

  // Saved Scenarios (localStorage)
  const [scenarios, setScenarios] = useState<SavedScenario[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [scenarioName, setScenarioName] = useState('');
  const [scenarioToast, setScenarioToast] = useState<string | null>(null);

  const saveScenario = () => {
    const label = scenarioName.trim() || `${activeScenario.city} — Scenario ${scenarioMode}`;
    const entry: SavedScenario = {
      id: `sc_${Date.now()}`,
      name: label,
      createdAt: new Date().toISOString(),
      snapshot: activeScenario,
    };
    const next = [entry, ...scenarios].slice(0, 12);
    setScenarios(next);
    setScenarioName('');
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
    setScenarioToast(isAr ? 'تم حفظ السيناريو ✅' : 'Scenario saved ✅');
    window.setTimeout(() => setScenarioToast(null), 2500);
  };

  const deleteScenario = (id: string) => {
    const next = scenarios.filter((x) => x.id !== id);
    setScenarios(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  // Report Preview Modal with sample watermark
  const [previewOpen, setPreviewOpen] = useState(false);

  // AI Investment Assistant (contextual to THIS analysis only)
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([
    {
      id: 'init',
      role: 'assistant',
      text: isAr
        ? `مرحباً! أنا مساعد الاستثمار لتحليل "${snapshot.propertyName}". اسألني أسئلة "ماذا لو" مبنية فقط على أرقام هذا العقار.`
        : `Hi! I'm your Investment Assistant for "${snapshot.propertyName}". Ask any "what-if" question based strictly on this analysis.`,
    },
  ]);

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatLoading) return;
    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: 'user', text: q };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await fetch('/api/app?action=ask-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          city: snapshot.city,
          priceUSD: snapshot.priceUSD,
          monthlyRentUSD: snapshot.monthlyRentUSD,
          context: snapshot,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const replyText = data?.answer || data?.advice || data?.message;
        if (typeof replyText === 'string' && replyText.trim()) {
          setChatMessages((prev) => [
            ...prev,
            { id: `a_${Date.now()}`, role: 'assistant', text: replyText.trim() },
          ]);
          return;
        }
      }
      throw new Error('fallback');
    } catch {
      const localReply = buildLocalWhatIfAnswer(q, activeScenario, isAr);
      setChatMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: localReply },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // Property Comparison (2–3 side-by-side)
  const compareRows = useMemo(() => {
    const rows: Array<{
      label: string;
      city: string;
      price: number;
      cap: number | null;
      coc: number | null;
      irr: number | null;
      dscr: number | null;
    }> = [
      {
        label: `${snapshot.propertyName} (A)`,
        city: snapshot.city,
        price: snapshot.priceUSD,
        cap: snapshot.capRate,
        coc: snapshot.cashOnCash,
        irr: snapshot.irr5Yr,
        dscr: snapshot.dscr,
      },
      {
        label: `${snapshot.propertyName} (B: ${rentShiftB >= 0 ? '+' : ''}${rentShiftB}% rent)`,
        city: snapshot.city,
        price: snapshot.priceUSD,
        cap: activeScenario.capRate,
        coc: activeScenario.cashOnCash,
        irr: activeScenario.irr5Yr,
        dscr: activeScenario.dscr,
      },
    ];
    if (savedList.length > 0) {
      const other = savedList.find((x) => (x.city || '').toLowerCase() !== snapshot.city.toLowerCase()) || savedList[0];
      if (other) {
        rows.push({
          label: other.propertyName || other.title || 'Saved Asset',
          city: other.city || '—',
          price: Number(other.priceUSD ?? other.basePriceUSD ?? 0),
          cap: other.capRate ?? null,
          coc: other.cashOnCash ?? null,
          irr: other.irr5Yr ?? null,
          dscr: other.dscr ?? null,
        });
      }
    }
    return rows.slice(0, 3);
  }, [snapshot, activeScenario, rentShiftB, savedList]);

  const toneColors =
    risk.tone === 'emerald'
      ? { ring: 'border-emerald-500/40 bg-emerald-950/20', text: 'text-emerald-400', bar: 'bg-emerald-500' }
      : risk.tone === 'amber'
      ? { ring: 'border-amber-500/40 bg-amber-950/20', text: 'text-amber-400', bar: 'bg-amber-500' }
      : { ring: 'border-rose-500/40 bg-rose-950/20', text: 'text-rose-400', bar: 'bg-rose-500' };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6 mt-6">
      {/* Row 1: Risk Score Card (0-10 with why) + Scenario A/B Cross-Fade */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-5 glass-panel p-5 border ${toneColors.ring} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-white">
              <ShieldAlert className={`w-4 h-4 ${toneColors.text}`} />
              <span>{isAr ? 'مؤشر المخاطر (0-10)' : 'Risk Score (0–10)'}</span>
            </div>
            <span className={`text-xs font-mono font-bold ${toneColors.text}`}>{risk.level}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-black font-mono tabular-nums ${toneColors.text}`}>
              {risk.score.toFixed(1)}
            </span>
            <span className="text-sm font-mono text-zinc-400">/ 10</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <motion.div
              initial={false}
              animate={{ width: `${Math.min(100, risk.score * 10)}%` }}
              transition={{ duration: reduceMotion ? 0 : 0.4 }}
              className={`h-full ${toneColors.bar} rounded-full`}
            />
          </div>
          <ul className="space-y-1 text-[11px] font-mono text-zinc-300 pt-1">
            {risk.reasons.map((r, i) => (
              <li key={i} className="flex items-start gap-1.5">
                {risk.tone === 'rose' ? (
                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className={`w-3 h-3 ${toneColors.text} shrink-0 mt-0.5`} />
                )}
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Scenario A / B Interactive Cross-Fade */}
        <div className="lg:col-span-7 glass-panel p-5 border border-[#D4AF37]/25 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-white">
              <Scale className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'سيناريو A / B التفاعلي' : 'Interactive Scenario A / B'}</span>
            </div>
            <div className="inline-flex rounded-xl bg-black/50 p-1 border border-white/10">
              {(['A', 'B'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setScenarioMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    scenarioMode === m ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {isAr ? `سيناريو ${m}` : `Scenario ${m}`}
                </button>
              ))}
            </div>
          </div>

          {scenarioMode === 'B' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
              <label className="space-y-1">
                <span className="text-zinc-400 flex justify-between">
                  <span>{isAr ? 'تغير الإيجار %' : 'Rent Shift %'}</span>
                  <span className="text-[#D4AF37] font-bold">{rentShiftB >= 0 ? '+' : ''}{rentShiftB}%</span>
                </span>
                <input
                  type="range"
                  min={-25}
                  max={30}
                  step={1}
                  value={rentShiftB}
                  onChange={(e) => setRentShiftB(Number(e.target.value))}
                  className="w-full accent-[#D4AF37]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 flex justify-between">
                  <span>{isAr ? 'تغير الفائدة %' : 'Rate Shift %'}</span>
                  <span className="text-[#D4AF37] font-bold">{rateShiftB >= 0 ? '+' : ''}{rateShiftB.toFixed(1)}%</span>
                </span>
                <input
                  type="range"
                  min={-2}
                  max={3}
                  step={0.25}
                  value={rateShiftB}
                  onChange={(e) => setRateShiftB(Number(e.target.value))}
                  className="w-full accent-[#D4AF37]"
                />
              </label>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={`${scenarioMode}-${debouncedShifts.rent}-${debouncedShifts.rate}`}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.25 }}
              className="grid grid-cols-3 gap-2.5 text-center font-mono"
            >
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                <div className="text-[10px] text-zinc-400">{isAr ? 'معدل الرسملة' : 'Cap Rate'}</div>
                <div className="text-base font-bold text-[#D4AF37] tabular-nums">
                  {activeScenario.capRate !== null ? `${activeScenario.capRate.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                <div className="text-[10px] text-zinc-400">{isAr ? 'العائد النقدي' : 'Cash-on-Cash'}</div>
                <div
                  className={`text-base font-bold tabular-nums ${
                    (activeScenario.cashOnCash ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {activeScenario.cashOnCash !== null ? `${activeScenario.cashOnCash.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                <div className="text-[10px] text-zinc-400">{isAr ? 'التدفق الشهري' : 'Monthly CF'}</div>
                <div
                  className={`text-base font-bold tabular-nums ${
                    (activeScenario.monthlyCashflowUSD ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {activeScenario.monthlyCashflowUSD !== null
                    ? `$${Math.round(activeScenario.monthlyCashflowUSD).toLocaleString('en-US')}`
                    : '—'}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="w-full">
            <SafeChartContainer minWidth={200} minHeight={240} height={240} className="w-full">
              <BarChart data={riskVsProfitData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
                <RechartsTooltip
                  contentStyle={{ background: '#09090b', border: '1px solid rgba(212,175,55,0.35)', borderRadius: 10, fontSize: 11 }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={!reduceMotion} animationDuration={450}>
                  {riskVsProfitData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </SafeChartContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Side-by-Side Property Comparison (2-3) */}
      <div className="glass-panel p-5 border border-white/[0.08] space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-mono font-bold uppercase text-white flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#D4AF37]" />
            <span>{isAr ? 'مقارنة العقارات جنباً إلى جنب (2-3)' : 'Side-by-Side Property Comparison'}</span>
          </h4>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-black text-[11px] font-mono font-bold transition cursor-pointer"
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>{isAr ? 'معاينة التقرير (بعلامة مائية)' : 'Report Preview'}</span>
          </button>
        </div>
        <table className="w-full text-xs font-mono min-w-[480px]">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400">
              <th className="py-2 text-start">{isAr ? 'الأصل / السيناريو' : 'Property / Scenario'}</th>
              <th className="py-2 text-end">{isAr ? 'السعر' : 'Price'}</th>
              <th className="py-2 text-end">{isAr ? 'الرسملة' : 'Cap Rate'}</th>
              <th className="py-2 text-end">{isAr ? 'العائد النقدي' : 'CoC'}</th>
              <th className="py-2 text-end">IRR (5Y)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {compareRows.map((row, idx) => (
              <tr key={idx} className="hover:bg-white/[0.02]">
                <td className="py-2.5 text-white font-semibold truncate max-w-[200px]">{row.label}</td>
                <td className="py-2.5 text-end text-[#D4AF37] tabular-nums">
                  ${Math.round(row.price).toLocaleString('en-US')}
                </td>
                <td className="py-2.5 text-end text-emerald-400 tabular-nums">
                  {row.cap !== null ? `${row.cap.toFixed(2)}%` : '—'}
                </td>
                <td className="py-2.5 text-end text-zinc-200 tabular-nums">
                  {row.coc !== null ? `${row.coc.toFixed(2)}%` : '—'}
                </td>
                <td className="py-2.5 text-end text-purple-300 tabular-nums">
                  {row.irr !== null ? `${row.irr.toFixed(1)}%` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Row 3: Saved Scenarios + Market Data Sources + AI Investment Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Saved Scenarios + Data Sources */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-panel p-5 border border-white/[0.08] space-y-3">
            <h4 className="text-xs font-mono font-bold uppercase text-white flex items-center gap-2">
              <BookmarkPlus className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'السيناريوهات المحفوظة' : 'Saved Scenarios'}</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder={isAr ? 'اسم السيناريو...' : 'Name scenario...'}
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:border-[#D4AF37] outline-none"
              />
              <button
                type="button"
                onClick={saveScenario}
                className="px-3.5 py-2 rounded-xl bg-[#D4AF37] text-black text-xs font-mono font-bold cursor-pointer shrink-0"
              >
                {isAr ? 'حفظ' : 'Save'}
              </button>
            </div>
            {scenarioToast && <div className="text-[11px] font-mono text-emerald-400">{scenarioToast}</div>}
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {scenarios.length === 0 ? (
                <div className="text-[11px] font-mono text-zinc-500">
                  {isAr ? 'لا توجد سيناريوهات محفوظة بعد.' : 'No saved scenarios yet.'}
                </div>
              ) : (
                scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] font-mono"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyScenario?.(sc.snapshot)}
                      className="flex items-center gap-1.5 text-zinc-200 hover:text-[#D4AF37] truncate cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{sc.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteScenario(sc.id)}
                      aria-label="Delete scenario"
                      className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Market Data Sources */}
          <div className="glass-panel p-5 border border-white/[0.08] space-y-2 text-[11px] font-mono">
            <h4 className="text-xs font-bold uppercase text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <span>{isAr ? 'مصادر بيانات السوق' : 'Market Data Sources'}</span>
            </h4>
            <div className="text-zinc-300">
              {isAr ? 'المصدر:' : 'Source:'}{' '}
              <span className="text-white">
                {snapshot.sourceName || 'General Market Reports / Numbeo / Global Property Guide'}
              </span>
            </div>
            <div className="flex items-center justify-between text-zinc-400">
              <span>
                {isAr ? 'التحديث:' : 'Updated:'} {snapshot.sourceDate || new Date().toISOString().slice(0, 10)}
              </span>
              <span className="text-emerald-400 font-bold">
                {isAr ? 'الثقة: عالية / متوسطة' : 'Confidence: High'}
              </span>
            </div>
            <div className="text-[10px] text-zinc-500 pt-1">
              {isAr ? 'تحليل استرشادي وليس نصيحة مالية.' : 'Indicative analysis, not financial advice.'}
            </div>
          </div>
        </div>

        {/* AI Investment Assistant (Scoped to this analysis only) */}
        <div className="lg:col-span-7 glass-panel p-5 border border-[#D4AF37]/30 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-mono font-bold uppercase text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'مساعد الاستثمار الذكي (ماذا لو)' : 'AI Investment Assistant (What-If)'}</span>
            </h4>
            <span className="text-[10px] font-mono text-zinc-500">
              {isAr ? 'حسب هذا التحليل فقط' : 'This analysis only'}
            </span>
          </div>

          <div className="flex-1 min-h-[150px] max-h-[220px] overflow-y-auto space-y-2 pr-1">
            {chatMessages.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#D4AF37] text-black font-medium ms-8'
                    : 'bg-white/[0.04] border border-white/[0.08] text-zinc-200 me-8'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          <form onSubmit={sendChat} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: ماذا لو انخفض الإيجار 10%؟'
                  : 'e.g. What if rent drops 10%?'
              }
              className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:border-[#D4AF37] outline-none"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] text-black text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isAr ? 'إرسال' : 'Ask'}</span>
            </button>
          </form>
          <p className="text-[10px] font-mono text-zinc-500">
            {isAr
              ? 'إخلاء مسؤولية: إجابات استرشادية مبنية فقط على أرقام هذا التحليل، وليست نصيحة مالية.'
              : 'Disclaimer: Indicative what-if insights derived from this analysis only, not financial advice.'}
          </p>
        </div>
      </div>

      {/* Report Preview Modal with Sample Watermark */}
      {previewOpen && (
        <div
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-[10002] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl rounded-2xl bg-white text-zinc-900 p-6 sm:p-8 shadow-2xl overflow-hidden space-y-4"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-10 rotate-[-25deg] text-5xl font-black tracking-widest text-zinc-900"
            >
              SAMPLE PREVIEW
            </div>
            <div className="flex items-center justify-between border-b-2 border-[#D4AF37] pb-3 relative">
              <div>
                <div className="font-black text-lg tracking-tight">AQARI AI™</div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                  INSTITUTIONAL REPORT PREVIEW
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs font-mono relative">
              <div className="font-bold text-sm">{snapshot.propertyName} — {snapshot.city}</div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="text-[10px] text-zinc-500">Price</div>
                  <div className="font-bold">${Math.round(snapshot.priceUSD).toLocaleString('en-US')}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="text-[10px] text-zinc-500">Cap Rate</div>
                  <div className="font-bold text-[#996515]">{(snapshot.capRate ?? 0).toFixed(2)}%</div>
                </div>
                <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="text-[10px] text-zinc-500">Risk Score</div>
                  <div className="font-bold">{risk.score.toFixed(1)}/10</div>
                </div>
              </div>
              <div className="text-[10px] text-zinc-500 pt-2 border-t border-zinc-200">
                AQARI AI | loomorastudios@gmail.com | +968 78900731 | Indicative analysis, not financial advice.
              </div>
            </div>
            <div className="flex justify-end gap-2 relative pt-1">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-zinc-300 text-xs font-semibold cursor-pointer"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
              {onDownloadPdf && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewOpen(false);
                    onDownloadPdf();
                  }}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] text-black text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'تحميل ملف PDF' : 'Download Full PDF'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
