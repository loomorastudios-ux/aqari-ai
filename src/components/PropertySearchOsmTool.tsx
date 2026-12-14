import React, { useState, useRef } from 'react';
import { Search, MapPin, AlertTriangle, CheckCircle2, Download, Sparkles } from 'lucide-react';
import { downloadUnifiedPDF } from './PDFReportTemplate';

interface OsmResult {
  place_id: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  type?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    suburb?: string;
    neighbourhood?: string;
    country?: string;
  };
}

interface OsmAnalysisResult {
  title: string;
  city: string;
  country: string;
  area: string;
  price: number;
  size: number;
  capRate: number;
  cashOnCash: number;
  roi: number;
  priceEstimate: number;
  annualRent: number;
  monthlyRent: number;
  yieldPct: number;
  usedOsm: boolean;
}

interface PropertySearchOsmToolProps {
  availablePieces: number;
  isUnlimited?: boolean;
  onDeductPieces?: (count: number) => void;
  onGoToPricing?: () => void;
}

const CITY_YIELD_MAP: Record<string, number> = {
  dubai: 8.8,
  muscat: 8.4,
  riyadh: 8.8,
  london: 4.8,
  'new york': 4.6,
};

function getYieldForCity(cityInput: string): number {
  const key = String(cityInput || '').trim().toLowerCase();
  for (const [k, v] of Object.entries(CITY_YIELD_MAP)) {
    if (key.includes(k)) return v;
  }
  return 6;
}

const OSM_COST_PIECES = 8;
const OSM_PDF_NOTICE =
  'تم العثور على الموقع عبر OpenStreetMap - السعر والمساحة من إدخال المستخدم - تحقق من التفاصيل قبل اتخاذ قرار';

export const PropertySearchOsmTool: React.FC<PropertySearchOsmToolProps> = ({
  availablePieces,
  isUnlimited = false,
  onDeductPieces,
  onGoToPricing,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<OsmResult[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [usedOsm, setUsedOsm] = useState(false);

  // Selected / Manual Form State
  const [propName, setPropName] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [area, setArea] = useState('');
  const [price, setPrice] = useState('');
  const [size, setSize] = useState('');

  const [analysis, setAnalysis] = useState<OsmAnalysisResult | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const deductedForCurrentRef = useRef(false);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const hasEnoughPieces = isUnlimited || availablePieces >= OSM_COST_PIECES;

  const handleSearch = async () => {
    setErrorMsg(null);
    setNotFound(false);
    setResults([]);
    setAnalysis(null);
    setShowForm(false);
    deductedForCurrentRef.current = false;

    if (!hasEnoughPieces) {
      setErrorMsg('رصيدك غير كافٍ - اشترِ باقة');
      return;
    }

    const q = query.trim();
    if (!q) {
      setErrorMsg('أدخل اسم العقار أولاً');
      return;
    }

    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        q
      )}&format=json&addressdetails=1&limit=5`;
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('OSM search failed');
      const data = await res.json();
      const list: OsmResult[] = Array.isArray(data) ? data : [];

      if (list.length === 0) {
        setNotFound(true);
        setPropName(q);
        setUsedOsm(false);
        setShowForm(true); // Manual form without deducting pieces
      } else {
        setResults(list);
      }
    } catch {
      // Never deduct pieces on failure; open manual entry
      setNotFound(true);
      setPropName(q);
      setUsedOsm(false);
      setShowForm(true);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectOsm = (item: OsmResult) => {
    const addr = item.address || {};
    const resolvedCity =
      addr.city || addr.town || addr.village || addr.state || '';
    const resolvedCountry = addr.country || '';
    const resolvedArea = addr.suburb || addr.neighbourhood || '';
    const resolvedName =
      item.name || item.display_name.split(',')[0] || query.trim();

    setPropName(resolvedName);
    setCity(resolvedCity);
    setCountry(resolvedCountry);
    setArea(resolvedArea);
    setPrice(''); // NEVER invent price from OSM
    setSize('');  // NEVER invent size from OSM
    setUsedOsm(true);
    setResults([]);
    setShowForm(true);
    setErrorMsg(null);
  };

  const handleConfirmAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasEnoughPieces && !deductedForCurrentRef.current) {
      setErrorMsg('رصيدك غير كافٍ - اشترِ باقة');
      return;
    }

    const numPrice = Number(String(price || '').replace(/,/g, '').trim());
    const numSize = Number(String(size || '').replace(/,/g, '').trim());
    const cleanCity = city.trim();

    if (!cleanCity || !Number.isFinite(numPrice) || numPrice <= 0) {
      setErrorMsg('أدخل السعر والمدينة أولاً');
      return;
    }

    // Deduct 8 Pieces ONCE on confirm (only when found/confirmed)
    if (!deductedForCurrentRef.current && usedOsm && onDeductPieces) {
      onDeductPieces(OSM_COST_PIECES);
      deductedForCurrentRef.current = true;
    }

    const yieldPct = getYieldForCity(cleanCity);
    const annualRent = numPrice * (yieldPct / 100);
    const monthlyRent = annualRent / 12;
    const capRate = (annualRent / numPrice) * 100;
    const cashOnCash = capRate - 2.5;
    const roi = capRate * 1.2;
    const priceEstimate = numPrice * 1.05;

    setAnalysis({
      title: propName.trim() || `${cleanCity} Property`,
      city: cleanCity,
      country: country.trim() || 'International',
      area: area.trim(),
      price: numPrice,
      size: Number.isFinite(numSize) && numSize > 0 ? numSize : 0,
      capRate: Number(capRate.toFixed(2)),
      cashOnCash: Number(cashOnCash.toFixed(2)),
      roi: Number(roi.toFixed(2)),
      priceEstimate: Math.round(priceEstimate),
      annualRent: Math.round(annualRent),
      monthlyRent: Math.round(monthlyRent),
      yieldPct,
      usedOsm,
    });

    setTimeout(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleDownloadPdf = async () => {
    if (!analysis || pdfLoading) return;
    setPdfLoading(true);
    try {
      await downloadUnifiedPDF({
        pdfType: 'Analyze',
        title: analysis.title,
        city: analysis.city,
        country: analysis.country,
        area: analysis.area || (analysis.size ? `${analysis.size} sqm` : null),
        size: analysis.size ? `${analysis.size} sqm` : null,
        type: 'Property Search (OSM)',
        price: analysis.price,
        capRate: analysis.capRate,
        cashOnCash: analysis.cashOnCash,
        roi: analysis.roi,
        priceEstimate: analysis.priceEstimate,
        monthlyRent: analysis.monthlyRent,
        annualRent: analysis.annualRent,
        benchmarkLabel: analysis.city,
        benchmarkYield: analysis.yieldPct,
        confidenceLevel: 'Medium',
        riskLabel: analysis.capRate >= 7 ? 'Low Risk' : 'Moderate Risk',
        extraNotice: analysis.usedOsm ? OSM_PDF_NOTICE : undefined,
      });
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <section
      id="property-search-osm"
      dir="rtl"
      className="px-4 lg:px-8 max-w-4xl mx-auto relative z-10 py-8"
    >
      <div className="glass-panel rounded-2xl border border-[#D4AF37]/30 bg-[#0B1220]/95 p-6 sm:p-8 shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D4AF37] mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>OpenStreetMap مجاني • بدون Google Key</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              البحث باسم العقار 🔍 - تحليل ذكي
            </h2>
          </div>
          <span className="rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1 text-xs font-bold text-[#D4AF37]">
            تكلفة هذا التحليل: 8 قطع
          </span>
        </div>

        {/* Search bar */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSearch();
            }}
            placeholder="اسم العقار فقط - مثال: Marina Gate Dubai"
            className="flex-1 rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
          <button
            type="button"
            disabled={searching}
            onClick={handleSearch}
            data-testid="osm-search-btn"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold text-sm px-5 py-3 disabled:opacity-60 cursor-pointer shrink-0 transition"
          >
            <Search className="w-4 h-4" />
            <span>{searching ? 'جارٍ البحث... ⏳' : 'ابحث وحلّل'}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {errorMsg.includes('رصيدك غير كافٍ') && (
              <button
                type="button"
                onClick={() => {
                  if (onGoToPricing) onGoToPricing();
                  else {
                    document.querySelector('#pricing')?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="rounded-lg bg-[#D4AF37] text-black font-bold px-3 py-1.5 cursor-pointer"
              >
                عرض الباقات
              </button>
            )}
          </div>
        )}

        {/* Top 5 OSM Results */}
        {results.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs text-zinc-400">
              اختر العقار من نتائج OpenStreetMap ({results.length}):
            </p>
            {results.map((item) => {
              const addr = item.address || {};
              const cName = addr.city || addr.town || addr.village || addr.state || '—';
              const countryName = addr.country || '—';
              const shortName = item.name || item.display_name.split(',')[0];
              return (
                <div
                  key={item.place_id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 p-3.5 hover:border-[#D4AF37]/50 transition"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <MapPin className="w-4 h-4 text-[#D4AF37] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white break-words">{shortName}</p>
                      <p className="text-xs text-zinc-400">
                        المدينة: {cName} • الدولة: {countryName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectOsm(item)}
                    className="rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black text-xs font-bold px-3.5 py-2 cursor-pointer shrink-0 transition"
                  >
                    اختر هذا العقار
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Not Found Notice */}
        {notFound && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>لم نجد العقار بدقة - أدخل السعر والمدينة يدوياً (لم يتم خصم أي قطعة)</span>
          </div>
        )}

        {/* Price + Size Entry Form */}
        {showForm && (
          <form onSubmit={handleConfirmAnalyze} className="space-y-3 border-t border-white/10 pt-4">
            <p className="text-xs text-zinc-300">
              {usedOsm
                ? 'تم تعبئة الموقع من OpenStreetMap. أدخل السعر والمساحة (لا نختلق أي أسعار):'
                : 'أدخل بيانات العقار يدوياً:'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">اسم العقار</label>
                <input
                  type="text"
                  value={propName}
                  onChange={(e) => setPropName(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">المدينة *</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">الدولة</label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">المنطقة / الحي</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">السعر (USD) *</label>
                <input
                  type="number"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="مثال: 500000"
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">المساحة (m²)</label>
                <input
                  type="number"
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  placeholder="مثال: 120"
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-black font-bold text-sm px-5 py-2.5 cursor-pointer transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>تأكيد وتحليل العقار {usedOsm ? '(8 قطع)' : ''}</span>
            </button>
          </form>
        )}

        {/* Analysis Output + Unified PDF */}
        {analysis && (
          <div
            ref={resultRef}
            className="rounded-xl border border-emerald-500/30 bg-black/40 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{analysis.title}</h3>
                <p className="text-xs text-zinc-400">
                  {analysis.city}، {analysis.country} • ${analysis.price.toLocaleString('en-US')}
                </p>
              </div>
              <button
                type="button"
                disabled={pdfLoading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-black text-xs font-bold px-3.5 py-2 disabled:opacity-60 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pdfLoading ? 'جارٍ تجهيز PDF... ⏳' : 'تحميل التقرير PDF'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-center">
              <div className="rounded-lg border border-white/10 bg-[#0B1220] p-3">
                <p className="text-[11px] text-zinc-400">Cap Rate</p>
                <p className="text-lg font-bold font-mono text-[#D4AF37]">{analysis.capRate.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0B1220] p-3">
                <p className="text-[11px] text-zinc-400">Cash-on-Cash</p>
                <p className="text-lg font-bold font-mono text-emerald-400">{analysis.cashOnCash.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0B1220] p-3">
                <p className="text-[11px] text-zinc-400">ROI</p>
                <p className="text-lg font-bold font-mono text-sky-400">{analysis.roi.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0B1220] p-3">
                <p className="text-[11px] text-zinc-400">Price Estimate</p>
                <p className="text-lg font-bold font-mono text-white">
                  ${analysis.priceEstimate.toLocaleString('en-US')}
                </p>
              </div>
            </div>

            {analysis.usedOsm && (
              <p className="text-[11px] text-amber-200/90 border-t border-white/10 pt-2">
                {OSM_PDF_NOTICE}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
