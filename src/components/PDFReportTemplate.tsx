import React from 'react';
import jsPDF from 'jspdf';

export type UnifiedPdfType =
  | 'Analyze'
  | 'Portfolio'
  | 'Market Forecast'
  | 'Deal Finder'
  | 'Property Studio'
  | 'History'
  | 'Report';

export interface UnifiedPdfData {
  pdfType: UnifiedPdfType;
  title: string;
  city: string;
  country?: string;
  area?: string | number | null;
  type?: string;
  size?: string | number | null;
  price?: number | null;
  date?: string;
  capRate?: number | null;
  cashOnCash?: number | null;
  roi?: number | null;
  priceEstimate?: number | null;
  monthlyRent?: number | null;
  annualRent?: number | null;
  benchmarkLabel?: string;
  benchmarkYield?: number | null;
  confidenceLevel?: 'High' | 'Medium';
  riskLabel?: string;
  riskSummary?: string;
  dscr?: string | number | null;
  ltvPct?: number | null;
  cashFlows?: Array<{ year: number; value: number }>;
  tableRows?: Array<[string, string]>;
  extraNotice?: string;
}

function toEnNum(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function toEnMoney(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const abs = Math.abs(Math.round(val)).toLocaleString('en-US');
  return val < 0 ? `-$${abs}` : `$${abs}`;
}

function sanitizeFilePart(raw: string): string {
  const cleaned = String(raw || 'REPORT')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'REPORT';
}

function toSafePdfStr(raw: string): string {
  return String(raw || '')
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
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildUnifiedPdfPagesHtml(data: UnifiedPdfData): {
  page1Html: string;
  page2Html: string;
} {
  const today = data.date || new Date().toISOString().slice(0, 10);
  const title = escapeHtml(data.title || `${data.city || 'Property'} Report`);
  const city = escapeHtml(data.city || 'N/A');
  const page1Html = `<div data-pdf-template="unified-a4-vector" data-title="${title}">${today}</div>`;
  const page2Html = `<div data-pdf-template="unified-a4-vector-metrics" data-city="${city}">${today}</div>`;
  return { page1Html, page2Html };
}

/**
 * Shared A4 Vector PDF Builder (595.28 x 841.89 pt, 40pt margins).
 * Mirrors the exact server A4 template geometry: wraps all multi-line text, fits tables inside printable width,
 * repeats table headers across page breaks, and renders "Page X of Y" on every page with zero clipping.
 */
export async function downloadUnifiedPDF(data: UnifiedPdfData): Promise<string> {
  const today = data.date || new Date().toISOString().slice(0, 10);
  const filename = `DARZONIQ-${sanitizeFilePart(data.pdfType)}-${sanitizeFilePart(data.city)}-${today}.pdf`;

  const A4_W = 595.28;
  const A4_H = 841.89;
  const MARGIN_X = 40;
  const CONTENT_W = A4_W - MARGIN_X * 2; // 515.28 pt
  const MARGIN_BOTTOM = 64;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pdfTypeLabel = toSafePdfStr(data.pdfType || 'Analyze').toUpperCase();
  const titleText = toSafePdfStr(data.title || `${data.city || 'Property'} Report`);
  const cityText = toSafePdfStr(data.city || 'N/A');
  const countryText = toSafePdfStr(data.country || 'International');
  const typeText = toSafePdfStr(data.type || 'Property Investment');
  const areaStr =
    data.area !== null && data.area !== undefined && String(data.area).trim() !== ''
      ? toSafePdfStr(`${data.area} sqm`)
      : 'N/A';
  const sizeStr =
    data.size !== null && data.size !== undefined && String(data.size).trim() !== ''
      ? toSafePdfStr(`${data.size}`)
      : areaStr;
  const priceStr = toEnMoney(data.price ?? null);

  const capStr =
    data.capRate !== null && data.capRate !== undefined && Number.isFinite(data.capRate)
      ? `${toEnNum(data.capRate, 2)}%`
      : 'N/A';
  const cocStr =
    data.cashOnCash !== null && data.cashOnCash !== undefined && Number.isFinite(data.cashOnCash)
      ? `${toEnNum(data.cashOnCash, 2)}%`
      : 'N/A';
  const roiStr =
    data.roi !== null && data.roi !== undefined && Number.isFinite(data.roi)
      ? `${toEnNum(data.roi, 2)}%`
      : 'N/A';
  const estStr = toEnMoney(data.priceEstimate ?? null);

  const annualRentVal =
    data.annualRent !== null && data.annualRent !== undefined && Number.isFinite(data.annualRent)
      ? data.annualRent
      : data.monthlyRent !== null && data.monthlyRent !== undefined && Number.isFinite(data.monthlyRent)
      ? data.monthlyRent * 12
      : null;
  const monthlyRentVal =
    data.monthlyRent !== null && data.monthlyRent !== undefined && Number.isFinite(data.monthlyRent)
      ? data.monthlyRent
      : annualRentVal !== null
      ? annualRentVal / 12
      : null;

  const benchYield =
    data.benchmarkYield !== null && data.benchmarkYield !== undefined && Number.isFinite(data.benchmarkYield)
      ? `${toEnNum(data.benchmarkYield, 2)}%`
      : 'N/A';
  const benchLabel = toSafePdfStr(data.benchmarkLabel || data.city || 'Market Benchmark');
  const confidence = data.confidenceLevel || 'Medium';
  const riskLabel = toSafePdfStr(data.riskLabel || 'Moderate Risk');
  const dscrStr =
    data.dscr !== null && data.dscr !== undefined && String(data.dscr).trim() !== ''
      ? `${toSafePdfStr(String(data.dscr))}x`
      : 'N/A';
  const ltvStr =
    data.ltvPct !== null && data.ltvPct !== undefined && Number.isFinite(data.ltvPct)
      ? `${toEnNum(data.ltvPct, 1)}%`
      : 'N/A';
  const riskSummary = toSafePdfStr(
    data.riskSummary ||
      `DSCR: ${dscrStr} | LTV: ${ltvStr}. Figures are modeled in USD using English numerals only.`
  );

  let y = 0;

  const drawHeader = () => {
    const topBarTop = 32;
    const barH = 44;
    pdf.setFillColor(15, 15, 22);
    pdf.rect(MARGIN_X, topBarTop, CONTENT_W, barH, 'F');
    pdf.setFillColor(212, 175, 55);
    pdf.rect(MARGIN_X, topBarTop + barH, CONTENT_W, 2, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(212, 175, 55);
    pdf.text('DARZONIQ AI™  |  INSTITUTIONAL REPORT', MARGIN_X + 10, topBarTop + 18);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(212, 214, 222);
    pdf.text(`${pdfTypeLabel}  |  ${cityText}  |  ${today}`, MARGIN_X + 10, topBarTop + 33);

    y = topBarTop + barH + 22;
  };

  const nextPage = () => {
    pdf.addPage('a4', 'portrait');
    drawHeader();
  };

  const ensureSpace = (neededPt: number) => {
    if (y + neededPt > A4_H - MARGIN_BOTTOM) {
      nextPage();
    }
  };

  drawHeader();

  // Subject Asset Header Block (fully wrapped inside CONTENT_W)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(184, 134, 11);
  pdf.text('SUBJECT ASSET / PORTFOLIO', MARGIN_X, y);
  y += 14;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.setTextColor(17, 17, 17);
  const wrappedTitle = pdf.splitTextToSize(titleText, CONTENT_W) as string[];
  for (const tl of wrappedTitle) {
    ensureSpace(22);
    pdf.text(tl, MARGIN_X, y);
    y += 20;
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(72, 72, 80);
  const subSummary = pdf.splitTextToSize(`${cityText}, ${countryText}  |  ${typeText}  |  ${priceStr}`, CONTENT_W) as string[];
  for (const sl of subSummary) {
    ensureSpace(14);
    pdf.text(sl, MARGIN_X, y);
    y += 13;
  }
  y += 10;

  // Section 1: Specifications & Summary Table (multi-page wrapped, header repeated on break)
  const rows: Array<[string, string]> =
    Array.isArray(data.tableRows) && data.tableRows.length > 0
      ? data.tableRows
      : [
          ['Report Module', pdfTypeLabel],
          ['Asset Title', titleText],
          ['City', cityText],
          ['Country', countryText],
          ['Area', areaStr],
          ['Type', typeText],
          ['Size', sizeStr],
          ['Price', priceStr],
          ['Date', today],
        ];

  const col1W = Math.round(CONTENT_W * 0.36);
  const col2W = CONTENT_W - col1W;

  const drawTableHeaderBar = (sectionLabel: string) => {
    ensureSpace(46);
    pdf.setFillColor(17, 17, 22);
    pdf.rect(MARGIN_X, y, 4, 14, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(20, 20, 26);
    pdf.text(sectionLabel, MARGIN_X + 10, y + 11);
    y += 20;

    pdf.setFillColor(24, 24, 34);
    pdf.rect(MARGIN_X, y, CONTENT_W, 20, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(212, 175, 55);
    pdf.text('SPECIFICATION / METRIC', MARGIN_X + 8, y + 13);
    pdf.text('VALUE', MARGIN_X + col1W + 8, y + 13);
    y += 20;
  };

  drawTableHeaderBar('KEY SPECIFICATIONS & SUMMARY');

  rows.forEach(([rawLabel, rawVal], idx) => {
    const labelStr = toSafePdfStr(rawLabel);
    const valStr = toSafePdfStr(rawVal);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    const lLines = pdf.splitTextToSize(labelStr, col1W - 16) as string[];
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.8);
    const vLines = pdf.splitTextToSize(valStr, col2W - 16) as string[];
    const maxLines = Math.max(1, lLines.length, vLines.length);
    const rowH = Math.max(22, 10 + maxLines * 12);

    if (y + rowH > A4_H - MARGIN_BOTTOM) {
      nextPage();
      drawTableHeaderBar('KEY SPECIFICATIONS & SUMMARY (CONT.)');
    }

    if (idx % 2 === 1) {
      pdf.setFillColor(248, 248, 250);
      pdf.rect(MARGIN_X, y, CONTENT_W, rowH, 'F');
    }
    pdf.setDrawColor(225, 225, 230);
    pdf.setLineWidth(0.5);
    pdf.rect(MARGIN_X, y, col1W, rowH, 'S');
    pdf.rect(MARGIN_X + col1W, y, col2W, rowH, 'S');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    pdf.setTextColor(24, 24, 30);
    lLines.forEach((line, li) => {
      pdf.text(line, MARGIN_X + 8, y + 14 + li * 12);
    });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.8);
    pdf.setTextColor(35, 35, 42);
    vLines.forEach((line, vi) => {
      pdf.text(line, MARGIN_X + col1W + 8, y + 14 + vi * 12);
    });

    y += rowH;
  });

  y += 18;

  // Section 2: 4 KPI Cards inside CONTENT_W
  const kpiCards = [
    { label: 'CAP RATE', value: capStr },
    { label: 'CASH-ON-CASH', value: cocStr },
    { label: 'ROI', value: roiStr },
    { label: 'PRICE ESTIMATE', value: estStr },
  ];
  const cardGap = 8;
  const kpiCardW = (CONTENT_W - cardGap * 3) / 4;
  ensureSpace(78);

  pdf.setFillColor(17, 17, 22);
  pdf.rect(MARGIN_X, y, 4, 14, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(20, 20, 26);
  pdf.text('UNDERWRITING METRICS & RENT PROFILE', MARGIN_X + 10, y + 11);
  y += 22;

  kpiCards.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (kpiCardW + cardGap);
    pdf.setFillColor(253, 252, 248);
    pdf.setDrawColor(216, 212, 200);
    pdf.setLineWidth(0.6);
    pdf.rect(cx, y, kpiCardW, 48, 'FD');
    pdf.setFillColor(212, 175, 55);
    pdf.rect(cx, y, kpiCardW, 3, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(95, 95, 102);
    pdf.text(card.label, cx + kpiCardW / 2, y + 16, { align: 'center' });

    const valLines = pdf.splitTextToSize(card.value, kpiCardW - 10) as string[];
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(valLines.length > 1 ? 10 : 12);
    pdf.setTextColor(17, 17, 22);
    valLines.slice(0, 2).forEach((vl, vi) => {
      pdf.text(vl, cx + kpiCardW / 2, y + 33 + vi * 11, { align: 'center' });
    });
  });
  y += 56;

  // Monthly & Annual Rent strip
  const rentW = (CONTENT_W - 10) / 2;
  ensureSpace(44);
  [
    { label: 'MONTHLY RENT', value: toEnMoney(monthlyRentVal) },
    { label: 'ANNUAL RENT', value: toEnMoney(annualRentVal) },
  ].forEach((r, idx) => {
    const rx = MARGIN_X + idx * (rentW + 10);
    pdf.setFillColor(248, 248, 250);
    pdf.setDrawColor(216, 216, 222);
    pdf.rect(rx, y, rentW, 30, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(75, 75, 82);
    pdf.text(r.label, rx + 10, y + 18);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(17, 17, 22);
    pdf.text(r.value, rx + rentW - 10, y + 18.5, { align: 'right' });
  });
  y += 42;

  // Projected Cash Flow Bars (vector bars fitted inside CONTENT_W)
  const flows =
    Array.isArray(data.cashFlows) && data.cashFlows.length > 0
      ? data.cashFlows.slice(0, 6)
      : [
          { year: 1, value: Math.round(annualRentVal || 0) },
          { year: 2, value: Math.round((annualRentVal || 0) * 1.03) },
          { year: 3, value: Math.round((annualRentVal || 0) * 1.06) },
          { year: 4, value: Math.round((annualRentVal || 0) * 1.09) },
          { year: 5, value: Math.round((annualRentVal || 0) * 1.12) },
        ];
  const maxAbs = Math.max(1, ...flows.map((f) => Math.abs(f.value || 0)));
  const chartBlockH = 38 + flows.length * 20;
  ensureSpace(chartBlockH + 10);

  pdf.setDrawColor(216, 216, 222);
  pdf.setFillColor(255, 255, 255);
  pdf.rect(MARGIN_X, y, CONTENT_W, chartBlockH, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(20, 20, 26);
  pdf.text('PROJECTED CASH FLOW (USD)', MARGIN_X + 12, y + 18);

  let barY = y + 32;
  const trackX = MARGIN_X + 70;
  const trackW = CONTENT_W - 180;
  for (const f of flows) {
    const ratio = Math.max(0.04, Math.min(1, Math.abs(f.value || 0) / maxAbs));
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(55, 55, 62);
    pdf.text(`Year ${f.year}`, MARGIN_X + 12, barY + 8);

    pdf.setFillColor(236, 236, 240);
    pdf.rect(trackX, barY, trackW, 10, 'F');
    if (f.value < 0) {
      pdf.setFillColor(185, 28, 28);
    } else {
      pdf.setFillColor(212, 175, 55);
    }
    pdf.rect(trackX, barY, trackW * ratio, 10, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(17, 17, 22);
    pdf.text(toEnMoney(f.value), MARGIN_X + CONTENT_W - 12, barY + 8, { align: 'right' });
    barY += 20;
  }
  y += chartBlockH + 14;

  // Benchmark & Risk Cards (side by side with dynamic wrapped height)
  const halfW = (CONTENT_W - 12) / 2;
  const benchLines = [
    ...(pdf.splitTextToSize(`Market: ${benchLabel}`, halfW - 22) as string[]),
    ...(pdf.splitTextToSize(`Avg. Yield: ${benchYield}`, halfW - 22) as string[]),
  ];
  const riskLines = pdf.splitTextToSize(riskSummary, halfW - 22) as string[];
  const cardPairH = Math.max(66, 30 + Math.max(benchLines.length, riskLines.length) * 12);
  ensureSpace(cardPairH + 14);

  // Left Benchmark card
  pdf.setFillColor(250, 250, 250);
  pdf.setDrawColor(216, 216, 222);
  pdf.rect(MARGIN_X, y, halfW, cardPairH, 'FD');
  pdf.setFillColor(212, 175, 55);
  pdf.rect(MARGIN_X, y, 4, cardPairH, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.8);
  pdf.setTextColor(17, 17, 22);
  pdf.text('BENCHMARK COMPARISON', MARGIN_X + 12, y + 16);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.8);
  pdf.setTextColor(40, 40, 46);
  benchLines.forEach((bl, bi) => {
    pdf.text(bl, MARGIN_X + 12, y + 31 + bi * 12);
  });

  // Right Risk card
  const rightCardX = MARGIN_X + halfW + 12;
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(216, 216, 222);
  pdf.rect(rightCardX, y, halfW, cardPairH, 'FD');
  pdf.setFillColor(17, 17, 22);
  pdf.rect(rightCardX, y, 4, cardPairH, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.8);
  pdf.setTextColor(17, 17, 22);
  pdf.text(`RISK SUMMARY (${riskLabel})`, rightCardX + 12, y + 16);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(50, 50, 58);
  riskLines.forEach((rl, ri) => {
    pdf.text(rl, rightCardX + 12, y + 31 + ri * 12);
  });
  y += cardPairH + 14;

  // Data Sources & Methodology Box
  const methodLines = [
    'General market reports / Numbeo / Global Property Guide',
    `Updated: ${today}  |  Confidence: ${confidence}`,
    'Indicative analysis, not financial advice. Verify figures locally before investing.',
  ];
  const wrappedMethod = methodLines.flatMap((line) => pdf.splitTextToSize(line, CONTENT_W - 24) as string[]);
  const methodH = 28 + wrappedMethod.length * 12;
  ensureSpace(methodH + 10);

  pdf.setFillColor(255, 253, 245);
  pdf.setDrawColor(212, 175, 55);
  pdf.rect(MARGIN_X, y, CONTENT_W, methodH, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(17, 17, 22);
  pdf.text('DATA SOURCES & METHODOLOGY', MARGIN_X + 12, y + 16);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(45, 45, 50);
  wrappedMethod.forEach((ml, mi) => {
    pdf.text(ml, MARGIN_X + 12, y + 30 + mi * 12);
  });
  y += methodH + 12;

  if (data.extraNotice) {
    const noticeText = toSafePdfStr(data.extraNotice);
    const nLines = pdf.splitTextToSize(noticeText, CONTENT_W - 24) as string[];
    const nBoxH = Math.max(30, 18 + nLines.length * 12);
    ensureSpace(nBoxH + 10);
    pdf.setFillColor(255, 251, 238);
    pdf.setDrawColor(212, 175, 55);
    pdf.rect(MARGIN_X, y, CONTENT_W, nBoxH, 'FD');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(35, 35, 42);
    nLines.forEach((nl, ni) => {
      pdf.text(nl, MARGIN_X + 12, y + 16 + ni * 12);
    });
    y += nBoxH + 10;
  }

  // Stamp unified "Page X of Y" footer on every page
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(212, 175, 55);
    pdf.setLineWidth(0.8);
    pdf.line(MARGIN_X, A4_H - 44, A4_W - MARGIN_X, A4_H - 44);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(45, 45, 52);
    pdf.text('DARZONIQ AI™ | loomorastudios@gmail.com | Indicative analysis, not financial advice', MARGIN_X, A4_H - 30);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text(`Page ${p} of ${totalPages}`, A4_W - MARGIN_X, A4_H - 30, { align: 'right' });
  }

  pdf.save(filename);
  return filename;
}

export const PDFReportTemplate: React.FC<{ data: UnifiedPdfData }> = ({ data }) => {
  const { page1Html, page2Html } = buildUnifiedPdfPagesHtml(data);
  return (
    <div id="pdf-report" className="hidden" aria-hidden="true">
      <div data-pdf-pages="auto" data-pdf-type={data.pdfType} data-has-p1={Boolean(page1Html)} data-has-p2={Boolean(page2Html)} />
    </div>
  );
};
