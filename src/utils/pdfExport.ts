// © 2026 Loomora Studios - DARZONIQ™ - All rights reserved. Unauthorized copying prohibited.
// Server-Only PDF & Excel Export Client Wrapper (NO client-side PDF generation or underwriting calculations).
import type { WhiteGloveDeliverable } from '../types';
import type {
  BenchmarkComparisonResult,
  CityBenchmarkComparisonResult,
} from '../../lib/marketBenchmarks';

export const PDF_AI_DISCLAIMER_EN =
  'This is an AI-assisted estimate, not financial advice. Verify prices, rents, laws with local sources before investing.';
export const PDF_AI_DISCLAIMER_AR =
  'هذا تقدير مدعوم بالذكاء الاصطناعي وليس نصيحة مالية. تحقق من الأسعار والإيجارات والقوانين من المصادر المحلية قبل الاستثمار.';

export function toPdfSafeAscii(input: string): string {
  return String(input || '')
    .replace(/﷼/g, 'OMR ')
    .replace(/د\.إ/g, 'AED ')
    .replace(/£/g, 'GBP ')
    .replace(/€/g, 'EUR ')
    .replace(/[—–]/g, '-')
    .replace(/∞/g, 'Infinity')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/×/g, 'x')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E\n]/g, '');
}

export interface PdfBrandingOptions {
  firmName?: string;
  logoUrl?: string;
  accentColor?: string;
}

export interface InstitutionalMemoInput {
  analysisId?: string;
  createdAt?: string;
  title: string;
  city: string;
  country?: string;
  userEmail: string;
  planDisplay: string;
  valuationUSD: number;
  monthlyRentUSD: number;
  noiUSD: number | null;
  noiReason?: string | null;
  capRate: number | null;
  capRateReason?: string | null;
  cashOnCash: number | null;
  cashOnCashReason?: string | null;
  irr5Yr: number | null;
  irrError?: string | null;
  dscr: string | null;
  dscrReason?: string | null;
  monthlyCashflowUSD: number | null;
  monthlyCashflowReason?: string | null;
  riskScore?: string | number;
  downPaymentPct?: number;
  interestRatePct?: number;
  closingCostsPct?: number;
  loanAmountUSD?: number;
  totalEquityInvestedUSD?: number;
  noiBreakdown?: {
    grossRentAnnualUSD: number;
    vacancyLossUSD: number;
    effectiveGrossIncomeUSD: number;
    baseOpexUSD: number;
    managementFeeUSD: number;
    propertyTaxUSD: number;
    insuranceUSD: number;
    maintenanceReserveUSD: number;
    hoaUSD: number;
    annualOperatingExpensesUSD?: number;
    totalExpensesUSD: number;
    noiUSD: number;
  } | null;
  yearByYear?: Array<{
    year: number;
    grossRentUSD: number;
    operatingExpensesUSD: number;
    noiUSD: number;
    debtServiceUSD: number;
    netCashflowUSD: number;
    dscr: number | null;
  }>;
  marketBenchmarks?: {
    avgGrossYield?: number;
    transferTaxPct?: number;
    capitalGainsTax?: string;
    rentGrowthYoY?: number;
    vacancyPct?: number;
    source?: string;
    updatedDate?: string;
  };
  benchmarkComparison?: BenchmarkComparisonResult | null;
  cityBenchmarkComparison?: CityBenchmarkComparisonResult | null;
  monteCarlo?: {
    cycles?: number;
    irrP10?: number | null;
    irrP50?: number | null;
    irrP90?: number | null;
    probNegativeCashflowPct?: number;
    probValueDeclinePct?: number;
    combinedStress?: {
      irr5Yr?: number | null;
      monthlyCashflowUSD?: number | null;
      annualCashflowUSD?: number | null;
      dscr?: string | null;
      dscrReason?: string | null;
    };
  } | null;
  assumptions?: string[];
  warnings?: string[];
  notes?: string;
  recommendation?: string;
  sources?: string[];
  marketStatus?: {
    available: boolean;
    source?: string;
    timestamp?: string | null;
    notice?: string;
  };
  aiAnalysis?: {
    summary: string;
    strengths: string[];
    risks: string[];
    recommendation: string;
    confidence: string;
    assumptions?: string[];
    warnings?: string[];
  } | null;
  disclaimer?: {
    en?: string;
    ar?: string;
  };
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
}

export interface PropertyStudioPdfInput {
  docType: 'listing' | 'memorandum';
  isVirtual: boolean;
  title: string;
  country: string;
  city: string;
  areaDistrict: string;
  propertyType: 'Apartment' | 'Villa' | 'Commercial' | 'Land' | 'Hotel';
  budgetUSD: number;
  areaSqM: number;
  bedrooms: number;
  bathrooms: number;
  expectedMonthlyRentUSD: number;
  targetYieldPct: number;
  finishing: string;
  amenities: string[];
  targetAudience: string;
  description: string;
  locationNarrative: string;
  investmentHighlights: string[];
  riskNotes: string[];
  isRentYieldReliable: boolean;
  rentYieldBasisNote: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  contactFirm?: string;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
}

function parseFilenameFromContentDisposition(headerVal: string | null, fallback: string): string {
  if (!headerVal) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i.exec(headerVal);
  return match && match[1] ? match[1].trim().replace(/^["']|["']$/g, '') : fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
}

/**
 * Paid-only Server Excel (.csv) Export:
 * Calls `/api/app?action=export` with `format: 'excel'` and downloads the spreadsheet.
 */
export async function exportAnalysisExcelFromServer(params: {
  analysisId?: string;
  propertyTitle: string;
  city: string;
  priceUSD: number;
  capRate?: number | null;
  cashOnCash?: number | null;
  noiUSD?: number | null;
  irr5Yr?: number | null;
  dscr?: string | null;
  monthlyCashflowUSD?: number | null;
}): Promise<string> {
  const res = await fetch('/api/app?action=export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      format: 'excel',
      analysisId: params.analysisId,
      propertyTitle: params.propertyTitle,
      city: params.city,
      priceUSD: params.priceUSD,
      capRate: params.capRate ?? undefined,
      cashOnCash: params.cashOnCash ?? undefined,
      noiUSD: params.noiUSD ?? undefined,
      irr5Yr: params.irr5Yr ?? undefined,
      dscr: params.dscr ?? undefined,
      monthlyCashflowUSD: params.monthlyCashflowUSD ?? undefined,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || 'Available in STARTER or higher - Upgrade');
  }
  const csvContent = String(data?.csvContent || '');
  const filename = String(
    data?.filename ||
      `DARZONIQ-Model-${new Date().toISOString().slice(0, 10)}.csv`
  );
  if (typeof Blob !== 'undefined') {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, filename);
  }
  return filename;
}

/**
 * Authoritative Server-Only Analysis PDF Download:
 * Sends ONLY authenticated session cookie + `analysisId` to `/api/app?action=exportPDF`.
 * Never generates PDFs in the browser or sends untrusted numbers.
 */
export async function exportAnalysisPdfFromServer(analysisId: string): Promise<string> {
  const cleanId = String(analysisId || '').trim();
  if (!cleanId) {
    throw new Error('analysisId is required for server PDF export');
  }

  const res = await fetch('/api/app?action=exportPDF', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ analysisId: cleanId }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      errBody?.error ||
      (res.status === 401
        ? 'Authentication required to export PDF'
        : res.status === 403
        ? 'Access denied for this analysis'
        : res.status === 429
        ? 'Rate limit exceeded: max 20 PDF exports per hour'
        : `Server PDF export failed (${res.status})`);
    throw new Error(msg);
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const safeId = cleanId.replace(/[^a-zA-Z0-9_-]+/g, '-') || 'report';
  const defaultFilename = `DARZONIQ-Analysis-${safeId}-${dateStr}.pdf`;
  const filename = parseFilenameFromContentDisposition(
    res.headers.get('Content-Disposition'),
    defaultFilename
  );

  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
  return filename;
}

async function requestServerCustomPdfDownload(
  payload: Record<string, unknown>,
  fallbackFilename: string
): Promise<string> {
  const res = await fetch('/api/app?action=exportPDF', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || `Server PDF export failed (${res.status})`);
  }
  const filename = parseFilenameFromContentDisposition(
    res.headers.get('Content-Disposition'),
    fallbackFilename
  );
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function downloadInstitutionalMemorandumPdf(
  params: InstitutionalMemoInput
): Promise<string> {
  if (params.analysisId) {
    return exportAnalysisPdfFromServer(params.analysisId);
  }
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeTitle =
    String(params.title || 'Asset')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-') || 'Asset';
  return requestServerCustomPdfDownload(
    { reportKind: 'memorandum', memorandumInput: params },
    `DARZONIQ-MEMO-${safeTitle}-${dateStr}.pdf`
  );
}

export function downloadMemorandumPdf(params: {
  title: string;
  city: string;
  userEmail: string;
  planDisplay: string;
  metricsLines: string[];
  notes?: string;
  watermarkText?: string;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
}): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeName =
    params.title
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'Asset';
  const filename = `DARZONIQ-${safeName}-${dateStr}.pdf`;
  void requestServerCustomPdfDownload(
    { reportKind: 'summary', summaryInput: params },
    filename
  ).catch(() => {});
  return filename;
}

export function downloadPropertyStudioPdf(params: PropertyStudioPdfInput): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeName =
    params.title
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'Property-Studio';
  const kindSlug = params.docType === 'listing' ? 'LISTING' : 'MEMO';
  const filename = `DARZONIQ-STUDIO-${kindSlug}-${safeName}-${dateStr}.pdf`;
  void requestServerCustomPdfDownload(
    { reportKind: 'studio', studioInput: params },
    filename
  ).catch(() => {});
  return filename;
}

export function downloadWhiteGlovePdf(params: {
  deliverable: WhiteGloveDeliverable | any;
  userEmail: string;
}): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeName =
    String(params.deliverable?.title || 'WhiteGlove')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'WhiteGlove';
  const filename = `DARZONIQ-${safeName}-${dateStr}.pdf`;
  void requestServerCustomPdfDownload(
    { reportKind: 'whiteglove', whiteGloveInput: params },
    filename
  ).catch(() => {});
  return filename;
}
