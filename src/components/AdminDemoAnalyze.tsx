import React, { useRef, useState } from 'react';
import { BarChart3, Sparkles, AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { downloadAqariA4Pdf } from '../utils/aqariA4Pdf';
import { sanitizeEnglishDecimal } from '../utils/formatters';

interface AdminDemoAnalyzeProps {
  adminToken?: string;
}

interface DemoAnalyzeResult {
  source: 'api' | 'local_fallback';
  label?: string;
  city: string;
  title: string;
  price: number;
  area: number | null;
  type: string;
  capRate: number;
  cashOnCash: number;
  roi: number;
  priceEstimate: number;
  annualRent: number;
  cityYieldPct: number;
  benchmark: {
    city?: string;
    avgRentYield?: number;
    avgPricePerSqm?: number;
    sourceName?: string;
    lastUpdated?: string;
  } | null;
  charts: {
    cashFlows: Array<{ year: number; cashFlowUSD: number }>;
  };
}

const CITY_YIELD_MAP: Record<string, number> = {
  dubai: 8.8,
  muscat: 8.4,
  riyadh: 8.8,
  london: 4.8,
  'new york': 4.6,
};

function getLocalCityYieldPct(cityInput: string): number {
  const key = String(cityInput || '').trim().toLowerCase();
  for (const [k, v] of Object.entries(CITY_YIELD_MAP)) {
    if (key.includes(k)) return v;
  }
  return 6;
}

export const AdminDemoAnalyze: React.FC<AdminDemoAnalyzeProps> = ({ adminToken }) => {
  const [city, setCity] = useState('Dubai');
  const [price, setPrice] = useState('500000');
  const [area, setArea] = useState('120');
  const [type, setType] = useState('Apartment');
  const [title, setTitle] = useState('Dubai Marina Demo Unit');
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<DemoAnalyzeResult | null>(null);
  const [runCount, setRunCount] = useState(0);
  const [pdfLoading, setPdfLoading] = useState(false);

  const resultRef = useRef<HTMLDivElement | null>(null);

  const computeLocalFallback = (
    numPrice: number,
    numArea: number | null,
    cleanCity: string,
    cleanType: string,
    cleanTitle: string
  ): DemoAnalyzeResult => {
    const cityYieldPct = getLocalCityYieldPct(cleanCity);
    const annualRent = numPrice * (cityYieldPct / 100);
    const capRate = (annualRent / numPrice) * 100;
    const cashOnCash = capRate - 2.5;
    const roi = capRate * 1.2;
    const priceEstimate = numPrice * 1.05;
    const cashFlows = Array.from({ length: 6 }, (_, yr) => ({
      year: yr,
      cashFlowUSD:
        yr === 0
          ? -Math.round(numPrice)
          : yr === 5
          ? Math.round(annualRent + priceEstimate)
          : Math.round(annualRent),
    }));

    return {
      source: 'local_fallback',
      label: 'نتيجة محسوبة محلياً - السيرفر غير متاح',
      city: cleanCity,
      title: cleanTitle || `${cleanCity} ${cleanType}`,
      price: numPrice,
      area: numArea,
      type: cleanType,
      capRate: Number(capRate.toFixed(2)),
      cashOnCash: Number(cashOnCash.toFixed(2)),
      roi: Number(roi.toFixed(2)),
      priceEstimate: Math.round(priceEstimate),
      annualRent: Math.round(annualRent),
      cityYieldPct,
      benchmark: {
        city: cleanCity,
        avgRentYield: cityYieldPct,
        sourceName: 'Local Fallback Estimate',
      },
      charts: { cashFlows },
    };
  };

  const handleAnalyze = async () => {
    console.log('Analyze clicked');
    setValidationError(null);

    // Step 1: Loading state + disable button
    setLoading(true);

    // Step 2: Validate required inputs
    const cleanCity = String(city || '').trim();
    const numPrice = Number(String(price || '').replace(/,/g, '').trim());
    const numAreaRaw = Number(String(area || '').replace(/,/g, '').trim());
    const numArea = Number.isFinite(numAreaRaw) && numAreaRaw > 0 ? numAreaRaw : null;
    const cleanType = String(type || 'Apartment').trim() || 'Apartment';
    const cleanTitle = String(title || '').trim() || `${cleanCity} ${cleanType}`;

    if (!cleanCity || !Number.isFinite(numPrice) || numPrice <= 0) {
      setValidationError('أدخل السعر والمدينة أولاً');
      setLoading(false);
      return;
    }

    // Step 3: Call API with 15s timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);
    let nextResult: DemoAnalyzeResult | null = null;

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken && adminToken.trim()) {
        headers['x-admin-token'] = adminToken.trim();
      }
      const res = await fetch('/api/app?action=adminDemoAnalyze', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          city: cleanCity,
          price: numPrice,
          area: numArea ?? undefined,
          type: cleanType,
          title: cleanTitle,
          ...(adminToken ? { adminToken } : {}),
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!data?.ok && !data?.success) {
        throw new Error(data?.error || 'API returned ok:false');
      }

      const apiRes = data.result || data;
      const fallbackYield = getLocalCityYieldPct(cleanCity);
      const apiAnnualRent = Number(apiRes.annualGrossRentUSD || numPrice * (fallbackYield / 100));
      const apiCapRate =
        typeof apiRes.capRate === 'number'
          ? apiRes.capRate
          : (apiAnnualRent / numPrice) * 100;
      const apiCashOnCash =
        typeof apiRes.cashOnCash === 'number' ? apiRes.cashOnCash : apiCapRate - 2.5;
      const apiRoi =
        typeof apiRes.roi === 'number'
          ? apiRes.roi
          : typeof apiRes.roiPct === 'number'
          ? apiRes.roiPct
          : apiCapRate * 1.2;
      const apiPriceEstimate = Number(
        apiRes.priceEstimate?.benchmarkEstimatedValueUSD ||
          apiRes.priceEstimate?.inputPriceUSD ||
          numPrice * 1.05
      );

      console.log('API success', data);

      nextResult = {
        source: 'api',
        label: data.watermark || 'نسخة تجريبية - للعرض فقط',
        city: apiRes.city || cleanCity,
        title: apiRes.title || cleanTitle,
        price: numPrice,
        area: numArea,
        type: cleanType,
        capRate: Number(apiCapRate.toFixed(2)),
        cashOnCash: Number(apiCashOnCash.toFixed(2)),
        roi: Number(apiRoi.toFixed(2)),
        priceEstimate: Math.round(apiPriceEstimate),
        annualRent: Math.round(apiAnnualRent),
        cityYieldPct: Number(apiRes.benchmark?.avgRentYield ?? fallbackYield),
        benchmark: apiRes.benchmark || null,
        charts: {
          cashFlows: Array.isArray(apiRes.charts?.cashFlows)
            ? apiRes.charts.cashFlows
            : [],
        },
      };
    } catch (err) {
      // Step 5: Fallback to local calculation on ANY failure
      console.log('API fail', err);
      nextResult = computeLocalFallback(numPrice, numArea, cleanCity, cleanType, cleanTitle);
    } finally {
      clearTimeout(timeoutId);
      setResult(nextResult);
      setRunCount((c) => c + 1);
      // Step 6: Re-enable button & scroll to result
      setLoading(false);
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const maxAbsCf = Math.max(
    1,
    ...(result?.charts.cashFlows.map((c) => Math.abs(c.cashFlowUSD)) || [1])
  );

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0B1220] p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-base font-bold text-white">
              Admin Demo Analyze (Fallback Enabled)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-zinc-400">
            Runs: {runCount}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">City *</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Dubai, Muscat, Riyadh, London, New York"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Price (USD) *</label>
            <input
              type="number"
              lang="en"
              dir="ltr"
              inputMode="numeric"
              data-numeric="true"
              value={price}
              onChange={(e) => setPrice(sanitizeEnglishDecimal(e.target.value, true))}
              placeholder="500000"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white tabular-nums focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Area (m²)</label>
            <input
              type="number"
              lang="en"
              dir="ltr"
              inputMode="decimal"
              data-numeric="true"
              value={area}
              onChange={(e) => setArea(sanitizeEnglishDecimal(e.target.value, true))}
              placeholder="120"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white tabular-nums focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Type</label>
            <input
              type="text"
              value={type}
              onChange={(e) => setType(e.target.value)}
              placeholder="Apartment"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-zinc-400 mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Property title"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {validationError && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleAnalyze}
          data-testid="admin-demo-analyze-btn"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-bold text-black hover:bg-[#E5C158] disabled:opacity-60 disabled:cursor-not-allowed transition cursor-pointer"
        >
          {loading ? 'جارٍ التحليل... ⏳' : 'حلّل الآن مجاناً'}
        </button>
      </div>

      {result && (
        <div
          ref={resultRef}
          data-testid="admin-demo-analyze-result"
          className="rounded-xl border border-white/10 bg-[#0B1220] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h4 className="text-sm font-bold text-white">{result.title}</h4>
              <p className="text-xs text-zinc-400">
                {result.city} • {result.type} • ${result.price.toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pdfLoading}
                onClick={async () => {
                  if (!result || pdfLoading) return;
                  setPdfLoading(true);
                  try {
                    await downloadAqariA4Pdf({
                      title: result.title,
                      city: result.city,
                      country: 'International',
                      area: result.area,
                      type: result.type,
                      size: result.area ? `${result.area} sqm` : null,
                      price: result.price,
                      capRate: result.capRate,
                      cashOnCash: result.cashOnCash,
                      roi: result.roi,
                      priceEstimate: result.priceEstimate,
                      monthlyRent: Math.round(result.annualRent / 12),
                      annualRent: result.annualRent,
                      benchmarkLabel: result.benchmark?.city || result.city,
                      benchmarkYield: result.benchmark?.avgRentYield ?? result.cityYieldPct,
                      benchmarkSource: result.benchmark?.sourceName || 'Verified Benchmark',
                      riskLabel: result.capRate >= 7 ? 'Low Risk' : 'Moderate Risk',
                      cashFlows: result.charts.cashFlows.map((c) => ({
                        year: c.year,
                        value: c.cashFlowUSD,
                      })),
                    });
                  } finally {
                    setPdfLoading(false);
                  }
                }}
                data-testid="admin-demo-download-pdf-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black text-xs font-bold px-3 py-1.5 disabled:opacity-60 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pdfLoading ? 'جارٍ تجهيز PDF... ⏳' : 'تحميل التقرير PDF'}</span>
              </button>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
                  result.source === 'api'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                }`}
              >
                {result.source === 'api' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>{result.label}</span>
              </span>
            </div>
            <div id="pdf-report" className="hidden" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-white/10 bg-black/40 p-3">
              <p className="text-[11px] text-zinc-400">Cap Rate</p>
              <p className="text-lg font-bold text-[#D4AF37] font-mono">
                {result.capRate.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-3">
              <p className="text-[11px] text-zinc-400">Cash-on-Cash</p>
              <p className="text-lg font-bold text-emerald-400 font-mono">
                {result.cashOnCash.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-3">
              <p className="text-[11px] text-zinc-400">ROI</p>
              <p className="text-lg font-bold text-sky-400 font-mono">
                {result.roi.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-3">
              <p className="text-[11px] text-zinc-400">Price Estimate</p>
              <p className="text-lg font-bold text-white font-mono">
                ${result.priceEstimate.toLocaleString()}
              </p>
            </div>
          </div>

          {result.benchmark && (
            <div className="rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-zinc-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Benchmark: <strong className="text-white">{result.benchmark.city || result.city}</strong> • Yield{' '}
                <strong className="text-[#D4AF37]">
                  {result.benchmark.avgRentYield ?? result.cityYieldPct}%
                </strong>
              </span>
              <span className="text-zinc-400">{result.benchmark.sourceName || 'Verified Benchmark'}</span>
            </div>
          )}

          {result.charts.cashFlows.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-black/30 p-4">
              <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-zinc-200">
                <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
                <span>Cash Flow Projection (USD)</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 items-end h-28">
                {result.charts.cashFlows.map((cf) => {
                  const pct = Math.max(10, Math.round((Math.abs(cf.cashFlowUSD) / maxAbsCf) * 100));
                  const isNeg = cf.cashFlowUSD < 0;
                  return (
                    <div key={cf.year} className="flex flex-col items-center justify-end h-full gap-1">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t ${
                          isNeg ? 'bg-rose-500/70' : 'bg-[#D4AF37]/80'
                        }`}
                        title={`Year ${cf.year}: $${cf.cashFlowUSD.toLocaleString()}`}
                      />
                      <span className="text-[10px] font-mono text-zinc-400">Y{cf.year}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
