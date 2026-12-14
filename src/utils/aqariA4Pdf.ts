// Dedicated A4 PDF Report Exporter — delegates to shared PDFReportTemplate
import { downloadUnifiedPDF, type UnifiedPdfType } from '../components/PDFReportTemplate';

export interface A4ReportData {
  pdfType?: UnifiedPdfType;
  title: string;
  city: string;
  country?: string;
  area?: string | number | null;
  type?: string;
  size?: string | number | null;
  price: number;
  date?: string;
  capRate: number | null;
  cashOnCash: number | null;
  roi: number | null;
  priceEstimate: number | null;
  monthlyRent: number | null;
  annualRent: number | null;
  benchmarkLabel?: string;
  benchmarkYield?: number | null;
  benchmarkSource?: string;
  riskLabel?: string;
  riskSummary?: string;
  dscr?: string | number | null;
  ltvPct?: number | null;
  cashFlows?: Array<{ year: number; value: number }>;
  extraNotice?: string;
}

export async function downloadAqariA4Pdf(data: A4ReportData): Promise<string> {
  return downloadUnifiedPDF({
    pdfType: data.pdfType || 'Report',
    title: data.title,
    city: data.city,
    country: data.country,
    area: data.area,
    type: data.type,
    size: data.size,
    price: data.price,
    date: data.date,
    capRate: data.capRate,
    cashOnCash: data.cashOnCash,
    roi: data.roi,
    priceEstimate: data.priceEstimate,
    monthlyRent: data.monthlyRent,
    annualRent: data.annualRent,
    benchmarkLabel: data.benchmarkLabel,
    benchmarkYield: data.benchmarkYield,
    confidenceLevel: data.benchmarkSource?.toLowerCase().includes('verified') ? 'High' : 'Medium',
    riskLabel: data.riskLabel,
    riskSummary: data.riskSummary,
    dscr: data.dscr,
    ltvPct: data.ltvPct,
    cashFlows: data.cashFlows,
    extraNotice: data.extraNotice,
  });
}
