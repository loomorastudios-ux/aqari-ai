// © 2026 Loomora Studios - DARZONIQ TERMINAL - All rights reserved. Unauthorized copying prohibited.
import { calculateUnderwriting, type UnderwritingInputs, type UnderwritingResult } from './underwriting.js';
import {
  AI_DISCLAIMER_AR,
  AI_DISCLAIMER_EN,
  VALUATION_DISCLAIMER,
  buildAiFallbackAnalysis,
  validateAiAnalysisOutput,
  type AiAnalysisOutput,
} from './ai.js';
import type { MarketDataResult } from './marketData.js';
import {
  NO_BENCHMARK_MESSAGE,
  compareWithCityBenchmark,
  findCityBenchmark,
  type BenchmarkComparisonResult,
  type CityBenchmarkComparisonResult,
} from './marketBenchmarks.js';

export const PDF_AI_DISCLAIMER_EN = AI_DISCLAIMER_EN;
export const PDF_AI_DISCLAIMER_AR = AI_DISCLAIMER_AR;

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

function escapePdfText(input: string): string {
  return redactPdfSecrets(input || '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 84): string[] {
  const clean = redactPdfSecrets(text || '').trim();
  if (!clean) return [''];
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (w.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < w.length; i += maxChars) {
        lines.push(w.slice(i, i + maxChars));
      }
      continue;
    }
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface PdfBrandingOptions {
  firmName?: string;
  logoUrl?: string;
  accentColor?: string;
}

function hexToPdfRgb(hex?: string, fallback = '0.83 0.69 0.22'): string {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(2);
  const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(2);
  const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(2);
  return `${r} ${g} ${b}`;
}

export interface PdfBuildOptions {
  title: string;
  subtitle?: string;
  lines: string[];
  watermark: string;
  footer: string;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
  utf8Disclaimers?: string[];
}

export interface InstitutionalPdfKpi {
  label: string;
  value: string;
}

export interface InstitutionalPdfKeyValue {
  label: string;
  value: string;
  note?: string;
}

export interface InstitutionalPdfBarItem {
  label: string;
  value: number; // relative or percentage
  displayValue: string;
}

export interface InstitutionalPdfTable {
  headers: string[];
  rows: string[][];
}

export interface InstitutionalPdfSection {
  heading: string;
  subtitle?: string;
  callout?: {
    tone?: 'gold' | 'warning';
    text: string;
  };
  paragraphs?: string[];
  keyValues?: InstitutionalPdfKeyValue[];
  table?: InstitutionalPdfTable;
  bars?: {
    title?: string;
    items: InstitutionalPdfBarItem[];
  };
}

export interface InstitutionalPdfOptions {
  docTitle: string;
  docSubtitle: string;
  watermark: string;
  footer: string;
  virtualBanner?: string | null;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
  cover: {
    eyebrow: string;
    title: string;
    subtitle: string;
    preparedFor: string;
    dateStr: string;
    highlights: InstitutionalPdfKpi[];
    contactLines?: string[];
  };
  sections: InstitutionalPdfSection[];
  utf8Disclaimers?: string[];
}

const utf8Encoder = new TextEncoder();

export const A4_PAGE_WIDTH_PT = 595.28;
export const A4_PAGE_HEIGHT_PT = 841.89;
export const A4_MARGIN_X = 40;
export const A4_MARGIN_BOTTOM = 64;
export const A4_CONTENT_WIDTH = 515.28; // 595.28 - 40 * 2

function utf8ByteLength(str: string): number {
  return utf8Encoder.encode(str).length;
}

function escapePdfUtf8Literal(input: string): string {
  return redactPdfSecrets(String(input || ''))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r|\n/g, ' ');
}

function drawA4Footer(
  ops: string[],
  footerText: string,
  pageNum: number,
  totalPages: number,
  isDark = false
) {
  const lineColor = isDark ? '0.28 0.25 0.14 RG' : '0.84 0.84 0.88 RG';
  const textColor = isDark ? '0.62 0.63 0.70 rg' : '0.38 0.39 0.44 rg';
  const rightX = A4_MARGIN_X + A4_CONTENT_WIDTH;
  const pageLabel = `Page ${pageNum} of ${totalPages}`;
  const maxFooterChars = 84;
  const cleanFooter = redactPdfSecrets(toPdfSafeAscii(footerText || 'DARZONIQ AI')).trim();
  const displayLeft =
    cleanFooter.length > maxFooterChars
      ? `${cleanFooter.slice(0, maxFooterChars - 3)}...`
      : cleanFooter;

  ops.push(lineColor);
  ops.push('0.5 w');
  ops.push(`${A4_MARGIN_X} 44 m ${rightX.toFixed(2)} 44 l S`);
  ops.push('BT');
  ops.push('/F1 8 Tf');
  ops.push(textColor);
  ops.push(`${A4_MARGIN_X} 30 Td (${escapePdfText(displayLeft)}) Tj`);
  ops.push('ET');

  const pageLabelW = pageLabel.length * 4.2;
  const pageX = Math.max(A4_MARGIN_X + 340, rightX - pageLabelW);
  ops.push('BT');
  ops.push('/F2 8 Tf');
  ops.push(textColor);
  ops.push(`${pageX.toFixed(1)} 30 Td (${escapePdfText(pageLabel)}) Tj`);
  ops.push('ET');
}

function finalizePdfFromPageStreams(
  pageStreams: string[],
  utf8Disclaimers: string[] = []
): Uint8Array {
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  let nextObjNum = 5;

  const cleanDisclaimers = utf8Disclaimers.map((s) => String(s || '').trim()).filter(Boolean);
  let infoObjNum: number | null = null;
  if (cleanDisclaimers.length > 0) {
    infoObjNum = nextObjNum++;
    objects[infoObjNum] = `<< /Producer (DARZONIQ Terminal) /Subject (${escapePdfUtf8Literal(
      cleanDisclaimers.join(' | ')
    )}) >>`;
  }

  for (let i = 0; i < pageStreams.length; i++) {
    const pageNum = nextObjNum++;
    const contentNum = nextObjNum++;
    pageObjNums.push(pageNum);
    objects[pageNum] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PAGE_WIDTH_PT} ${A4_PAGE_HEIGHT_PT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>`;
    const stream = pageStreams[i];
    objects[contentNum] = `<< /Length ${utf8ByteLength(stream)} >>\nstream\n${stream}\nendstream`;
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

  let pdf = '%PDF-1.4\n';
  let byteCursor = utf8ByteLength(pdf);
  const offsets: number[] = [0];
  for (let i = 1; i < nextObjNum; i++) {
    offsets[i] = byteCursor;
    const objStr = `${i} 0 obj\n${objects[i]}\nendobj\n`;
    pdf += objStr;
    byteCursor += utf8ByteLength(objStr);
  }

  const xrefStart = byteCursor;
  pdf += `xref\n0 ${nextObjNum}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < nextObjNum; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const infoRef = infoObjNum ? ` /Info ${infoObjNum} 0 R` : '';
  pdf += `trailer\n<< /Size ${nextObjNum} /Root 1 0 R${infoRef} >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return utf8Encoder.encode(pdf);
}

/**
 * Generates a valid multi-page A4 PDF 1.4 binary using built-in Helvetica / Helvetica-Bold fonts.
 * Shared A4 layout engine for text/line-based exports (White-Glove, Admin KYC dossiers, audits).
 */
export function buildPdfDocument(opts: PdfBuildOptions): Uint8Array {
  const wrappedLines: string[] = [];
  for (const rawLine of opts.lines) {
    for (const seg of String(rawLine).split('\n')) {
      wrappedLines.push(...wrapLine(toPdfSafeAscii(seg), 84));
    }
  }
  if (wrappedLines.length === 0) wrappedLines.push('');

  const accentRgb = hexToPdfRgb(opts.branding?.accentColor, '0.83 0.69 0.22');
  const titleLines = wrapLine(toPdfSafeAscii(opts.title), 58).slice(0, 2);
  const subLines = opts.subtitle ? wrapLine(toPdfSafeAscii(opts.subtitle), 84).slice(0, 2) : [];
  const headerH = Math.max(46, 18 + titleLines.length * 14 + subLines.length * 11);
  const headerBottom = A4_PAGE_HEIGHT_PT - 32 - headerH;
  const contentStartY = headerBottom - 36;
  const linesPerPage = Math.max(36, Math.floor((contentStartY - A4_MARGIN_BOTTOM) / 14));

  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['']);

  const pageStreams: string[] = pages.map((pageLines, pageIdx) => {
    const ops: string[] = [];
    ops.push('0.06 0.06 0.09 rg');
    ops.push(`${A4_MARGIN_X} ${headerBottom.toFixed(1)} ${A4_CONTENT_WIDTH} ${headerH} re f`);
    ops.push(`${accentRgb} rg`);
    ops.push(`${A4_MARGIN_X} ${(headerBottom - 2).toFixed(1)} ${A4_CONTENT_WIDTH} 2 re f`);

    let ty = headerBottom + headerH - 18;
    for (const tl of titleLines) {
      ops.push('BT');
      ops.push('/F2 12 Tf');
      ops.push(`${accentRgb} rg`);
      ops.push(`${A4_MARGIN_X + 12} ${ty.toFixed(1)} Td (${escapePdfText(tl)}) Tj`);
      ops.push('ET');
      ty -= 14;
    }
    for (const sl of subLines) {
      ops.push('BT');
      ops.push('/F1 8.5 Tf');
      ops.push('0.85 0.85 0.88 rg');
      ops.push(`${A4_MARGIN_X + 12} ${ty.toFixed(1)} Td (${escapePdfText(sl)}) Tj`);
      ops.push('ET');
      ty -= 11;
    }

    if (opts.isWatermarked) {
      const ribbonY = headerBottom - 20;
      ops.push('0.96 0.90 0.86 rg');
      ops.push(`${A4_MARGIN_X} ${ribbonY.toFixed(1)} ${A4_CONTENT_WIDTH} 16 re f`);
      ops.push('BT');
      ops.push('/F2 8 Tf');
      ops.push('0.68 0.22 0.14 rg');
      ops.push(`${A4_MARGIN_X + 8} ${(ribbonY + 5).toFixed(1)} Td (${escapePdfText('DARZONIQ - Free Preview - Upgrade to remove watermark')}) Tj`);
      ops.push('ET');
    } else {
      const wmLine = wrapLine(toPdfSafeAscii(opts.watermark), 88)[0] || '';
      ops.push('BT');
      ops.push('/F1 7.8 Tf');
      ops.push('0.55 0.45 0.15 rg');
      ops.push(`${A4_MARGIN_X} ${(headerBottom - 16).toFixed(1)} Td (${escapePdfText(wmLine)}) Tj`);
      ops.push('ET');
    }

    let y = contentStartY;
    for (const line of pageLines) {
      const isHeading =
        line.startsWith('===') ||
        line.endsWith(':') ||
        line.startsWith('SECTION') ||
        line.startsWith('REFUND POLICY');
      ops.push('BT');
      ops.push(isHeading ? '/F2 10 Tf' : '/F1 9.5 Tf');
      ops.push(isHeading ? '0.08 0.08 0.12 rg' : '0.18 0.18 0.22 rg');
      ops.push(`${A4_MARGIN_X} ${y.toFixed(1)} Td (${escapePdfText(line)}) Tj`);
      ops.push('ET');
      y -= 14;
    }

    drawA4Footer(ops, opts.footer, pageIdx + 1, pages.length, false);
    return ops.join('\n');
  });

  return finalizePdfFromPageStreams(pageStreams, opts.utf8Disclaimers);
}

/**
 * Shared Institutional A4 PDF Builder (595.28 x 841.89 pt)
 * Consistent 40pt margins, wrapped headers/cards/tables/bars, repeating table headers across page breaks,
 * and "Page X of Y" footer on every page. Zero truncation or overflow.
 */
export function buildInstitutionalPdfDocument(opts: InstitutionalPdfOptions): Uint8Array {
  const pagesOps: string[][] = [];
  const accentRgb = hexToPdfRgb(opts.branding?.accentColor, '0.83 0.69 0.22');
  const firmName = String(opts.branding?.firmName || '').trim();

  if (opts.isWatermarked) {
    // Multi-page safe A4 Free Preview with watermark banner & full text wrapping (zero overflow/cut)
    const previewPages: string[][] = [];
    let pOps: string[] = [];
    let py = 0;

    const startPreviewPage = (isFirst: boolean) => {
      pOps = [];
      const titleLines = isFirst ? wrapLine(toPdfSafeAscii(opts.cover.title), 54).slice(0, 3) : [wrapLine(toPdfSafeAscii(opts.docTitle), 62)[0] || 'DARZONIQ TERMINAL'];
      const subLines = isFirst ? wrapLine(toPdfSafeAscii(opts.cover.subtitle), 82).slice(0, 2) : [];
      const bandH = isFirst ? Math.max(88, 52 + titleLines.length * 17 + subLines.length * 12) : 54;
      const bandBottom = A4_PAGE_HEIGHT_PT - bandH;

      pOps.push('0.05 0.05 0.08 rg');
      pOps.push(`0 ${bandBottom.toFixed(1)} ${A4_PAGE_WIDTH_PT} ${bandH.toFixed(1)} re f`);
      pOps.push(`${accentRgb} rg`);
      pOps.push(`0 ${(bandBottom - 3).toFixed(1)} ${A4_PAGE_WIDTH_PT} 3 re f`);

      pOps.push('0.36 0.10 0.08 rg');
      pOps.push(`${A4_MARGIN_X} ${(A4_PAGE_HEIGHT_PT - 24).toFixed(1)} ${A4_CONTENT_WIDTH} 16 re f`);
      pOps.push('BT');
      pOps.push('/F2 8 Tf');
      pOps.push('0.99 0.86 0.82 rg');
      pOps.push(`${A4_MARGIN_X + 8} ${(A4_PAGE_HEIGHT_PT - 19).toFixed(1)} Td (${escapePdfText('DARZONIQ - Free Preview | Upgrade to remove watermark')}) Tj`);
      pOps.push('ET');

      let hy = A4_PAGE_HEIGHT_PT - 42;
      for (const tl of titleLines) {
        pOps.push('BT');
        pOps.push(isFirst ? '/F2 14 Tf' : '/F2 11 Tf');
        pOps.push('0.98 0.98 0.99 rg');
        pOps.push(`${A4_MARGIN_X} ${hy.toFixed(1)} Td (${escapePdfText(tl)}) Tj`);
        pOps.push('ET');
        hy -= isFirst ? 17 : 13;
      }
      for (const sl of subLines) {
        pOps.push('BT');
        pOps.push('/F1 9 Tf');
        pOps.push('0.80 0.81 0.86 rg');
        pOps.push(`${A4_MARGIN_X} ${hy.toFixed(1)} Td (${escapePdfText(sl)}) Tj`);
        pOps.push('ET');
        hy -= 12;
      }
      if (isFirst) {
        const metaStr = wrapLine(toPdfSafeAscii(`DARZONIQ - Free Preview | ${opts.cover.preparedFor} | ${opts.cover.dateStr}`), 90)[0] || '';
        pOps.push('BT');
        pOps.push('/F1 8 Tf');
        pOps.push(`${accentRgb} rg`);
        pOps.push(`${A4_MARGIN_X} ${(bandBottom + 8).toFixed(1)} Td (${escapePdfText(metaStr)}) Tj`);
        pOps.push('ET');
      }

      // Subtle rotated diagonal watermark
      pOps.push('q');
      pOps.push('BT');
      pOps.push('/F2 38 Tf');
      pOps.push('0.90 0.89 0.87 rg');
      pOps.push('0.866 0.500 -0.500 0.866 130 295 cm');
      pOps.push(`(${escapePdfText('DARZONIQ - Free Preview')}) Tj`);
      pOps.push('ET');
      pOps.push('Q');

      py = bandBottom - 20;
    };

    const flushPreviewPage = () => {
      previewPages.push(pOps);
      startPreviewPage(false);
    };

    const ensurePreviewSpace = (h: number, reserveBottom = 86) => {
      if (py - h < reserveBottom) {
        flushPreviewPage();
      }
    };

    startPreviewPage(true);

    const execSection = opts.sections[0];
    const kpiSource: InstitutionalPdfKeyValue[] =
      execSection?.keyValues && execSection.keyValues.length > 0
        ? execSection.keyValues.slice(0, 8)
        : (opts.cover.highlights || []).map((h) => ({ label: h.label, value: h.value })).slice(0, 6);

    pOps.push('BT');
    pOps.push('/F2 10.5 Tf');
    pOps.push('0.08 0.08 0.12 rg');
    pOps.push(`${A4_MARGIN_X} ${py.toFixed(1)} Td (${escapePdfText('EXECUTIVE UNDERWRITING SNAPSHOT (FREE PREVIEW)')}) Tj`);
    pOps.push('ET');
    py -= 16;

    const kpiGap = 12;
    const kpiColW = (A4_CONTENT_WIDTH - kpiGap) / 2;
    for (let i = 0; i < kpiSource.length; i += 2) {
      const pair = [kpiSource[i], kpiSource[i + 1]].map((it) =>
        it
          ? {
              labels: wrapLine(toPdfSafeAscii(it.label), 38),
              values: wrapLine(toPdfSafeAscii(it.value), 31),
            }
          : null
      );
      const calcH = (entry: { labels: string[]; values: string[] } | null) =>
        entry ? 12 + entry.labels.length * 10 + entry.values.length * 11.5 : 0;
      const boxH = Math.max(32, calcH(pair[0]), calcH(pair[1]));
      ensurePreviewSpace(boxH + 6);

      for (let col = 0; col < 2; col++) {
        const entry = pair[col];
        if (!entry) continue;
        const bx = A4_MARGIN_X + col * (kpiColW + kpiGap);
        const by = py - boxH;
        pOps.push('0.975 0.972 0.960 rg');
        pOps.push(`${bx.toFixed(1)} ${by.toFixed(1)} ${kpiColW.toFixed(1)} ${boxH.toFixed(1)} re f`);
        pOps.push('0.84 0.82 0.76 RG');
        pOps.push('0.5 w');
        pOps.push(`${bx.toFixed(1)} ${by.toFixed(1)} ${kpiColW.toFixed(1)} ${boxH.toFixed(1)} re S`);

        let ty = by + boxH - 12;
        for (const ll of entry.labels) {
          pOps.push('BT');
          pOps.push('/F1 7.3 Tf');
          pOps.push('0.42 0.41 0.39 rg');
          pOps.push(`${(bx + 8).toFixed(1)} ${ty.toFixed(1)} Td (${escapePdfText(ll)}) Tj`);
          pOps.push('ET');
          ty -= 10;
        }
        for (const vl of entry.values) {
          pOps.push('BT');
          pOps.push('/F2 8.8 Tf');
          pOps.push('0.08 0.08 0.12 rg');
          pOps.push(`${(bx + 8).toFixed(1)} ${ty.toFixed(1)} Td (${escapePdfText(vl)}) Tj`);
          pOps.push('ET');
          ty -= 11.5;
        }
      }
      py -= boxH + 6;
    }

    py -= 6;

    const marketSection = opts.sections.find((s) => s.heading.includes('MARKET'));
    const benchLines: string[] = [];
    if (marketSection?.keyValues) {
      for (const kv of marketSection.keyValues.slice(0, 4)) {
        benchLines.push(`${toPdfSafeAscii(kv.label)}: ${toPdfSafeAscii(kv.value)}`);
      }
    }
    if (benchLines.length > 0) {
      ensurePreviewSpace(26);
      pOps.push('BT');
      pOps.push('/F2 9.5 Tf');
      pOps.push('0.08 0.08 0.12 rg');
      pOps.push(`${A4_MARGIN_X} ${py.toFixed(1)} Td (${escapePdfText('MARKET BENCHMARK COMPARISON')}) Tj`);
      pOps.push('ET');
      py -= 13;
      for (const bl of benchLines) {
        for (const wl of wrapLine(bl, 88)) {
          ensurePreviewSpace(13);
          pOps.push('BT');
          pOps.push('/F1 8.2 Tf');
          pOps.push('0.20 0.20 0.25 rg');
          pOps.push(`${A4_MARGIN_X + 2} ${py.toFixed(1)} Td (${escapePdfText(wl)}) Tj`);
          pOps.push('ET');
          py -= 11.5;
        }
      }
      py -= 6;
    }

    const aiSection = opts.sections.find((s) => s.heading.includes('RECOMMENDATION') || s.heading.includes('AI'));
    const summaryText =
      (aiSection?.paragraphs && aiSection.paragraphs[0]) ||
      (execSection?.paragraphs && execSection.paragraphs[execSection.paragraphs.length - 1]) ||
      '';
    if (summaryText) {
      ensurePreviewSpace(28);
      pOps.push('BT');
      pOps.push('/F2 9.5 Tf');
      pOps.push('0.08 0.08 0.12 rg');
      pOps.push(`${A4_MARGIN_X} ${py.toFixed(1)} Td (${escapePdfText('AI ANALYST SUMMARY')}) Tj`);
      pOps.push('ET');
      py -= 13;
      for (const sl of wrapLine(toPdfSafeAscii(summaryText), 88)) {
        ensurePreviewSpace(14);
        pOps.push('BT');
        pOps.push('/F1 8.5 Tf');
        pOps.push('0.18 0.19 0.23 rg');
        pOps.push(`${A4_MARGIN_X + 2} ${py.toFixed(1)} Td (${escapePdfText(sl)}) Tj`);
        pOps.push('ET');
        py -= 12;
      }
      py -= 6;
    }

    const discSection = opts.sections.find((s) => s.heading.includes('DISCLAIMER'));
    const discLines = (discSection?.paragraphs || [])
      .filter((p) => p.includes('Investment analysis') || p.includes('AI Disclaimer') || p.includes('Not financial'))
      .slice(0, 2);
    for (const dl of discLines) {
      for (const wl of wrapLine(toPdfSafeAscii(dl), 92)) {
        ensurePreviewSpace(13);
        pOps.push('BT');
        pOps.push('/F1 7.5 Tf');
        pOps.push('0.40 0.40 0.44 rg');
        pOps.push(`${A4_MARGIN_X + 2} ${py.toFixed(1)} Td (${escapePdfText(wl)}) Tj`);
        pOps.push('ET');
        py -= 10.5;
      }
    }

    // Ensure enough room above footer for Upgrade banner
    ensurePreviewSpace(36, 56);
    pOps.push('0.98 0.94 0.84 rg');
    pOps.push(`${A4_MARGIN_X} 50 ${A4_CONTENT_WIDTH} 22 re f`);
    pOps.push('0.78 0.62 0.16 RG');
    pOps.push('0.7 w');
    pOps.push(`${A4_MARGIN_X} 50 ${A4_CONTENT_WIDTH} 22 re S`);
    pOps.push('BT');
    pOps.push('/F2 7.8 Tf');
    pOps.push('0.48 0.34 0.04 rg');
    pOps.push(`${A4_MARGIN_X + 8} 58 Td (${escapePdfText('DARZONIQ - Free Preview | Upgrade to remove watermark, unlock full multi-page PDF & Excel export')}) Tj`);
    pOps.push('ET');

    previewPages.push(pOps);
    const totalPreview = previewPages.length;
    const finalizedPreview = previewPages.map((ops, idx) => {
      drawA4Footer(ops, `DARZONIQ - Free Preview | ${opts.footer}`, idx + 1, totalPreview, false);
      return ops.join('\n');
    });
    return finalizePdfFromPageStreams(finalizedPreview, opts.utf8Disclaimers);
  }

  // ---- COVER PAGE (Page 1 - Full A4 Black & Gold / White-Label Theme) ----
  const coverOps: string[] = [];
  coverOps.push('0.05 0.05 0.07 rg');
  coverOps.push(`0 0 ${A4_PAGE_WIDTH_PT} ${A4_PAGE_HEIGHT_PT} re f`);
  coverOps.push(`${accentRgb} rg`);
  coverOps.push(`${A4_MARGIN_X} 790 ${A4_CONTENT_WIDTH} 3 re f`);
  coverOps.push(`${A4_MARGIN_X} 58 ${A4_CONTENT_WIDTH} 1.5 re f`);
  coverOps.push(`${A4_MARGIN_X} 728 4 64 re f`);

  // Eyebrow wrapped safely
  const eyebrowText = (firmName ? `${firmName} | ${opts.cover.eyebrow}` : opts.cover.eyebrow).toUpperCase();
  const eyebrowLines = wrapLine(toPdfSafeAscii(eyebrowText), 68).slice(0, 2);
  let cy = 766;
  for (const el of eyebrowLines) {
    coverOps.push('BT');
    coverOps.push('/F2 9 Tf');
    coverOps.push(`${accentRgb} rg`);
    coverOps.push(`54 ${cy} Td (${escapePdfText(el)}) Tj`);
    coverOps.push('ET');
    cy -= 14;
  }

  // Main Cover Title (wrapped cleanly inside A4 margins)
  const titleLines = wrapLine(toPdfSafeAscii(opts.cover.title), 32).slice(0, 4);
  cy = Math.min(cy - 18, 720);
  for (const tl of titleLines) {
    coverOps.push('BT');
    coverOps.push('/F2 21 Tf');
    coverOps.push('0.98 0.98 0.99 rg');
    coverOps.push(`54 ${cy} Td (${escapePdfText(tl)}) Tj`);
    coverOps.push('ET');
    cy -= 27;
  }

  // Subtitle wrapped cleanly
  const subLines = wrapLine(toPdfSafeAscii(opts.cover.subtitle), 64).slice(0, 3);
  cy -= 6;
  for (const sl of subLines) {
    coverOps.push('BT');
    coverOps.push('/F1 11 Tf');
    coverOps.push('0.72 0.72 0.78 rg');
    coverOps.push(`54 ${cy} Td (${escapePdfText(sl)}) Tj`);
    coverOps.push('ET');
    cy -= 15;
  }

  // Optional Virtual Concept Warning Banner (wrapped inside A4 width)
  if (opts.virtualBanner) {
    const vbLines = wrapLine(toPdfSafeAscii(opts.virtualBanner), 62).slice(0, 3);
    const vbH = 14 + vbLines.length * 14;
    cy -= 10;
    coverOps.push('0.32 0.19 0.04 rg');
    coverOps.push(`54 ${cy - vbH + 10} 487 ${vbH} re f`);
    coverOps.push('0.94 0.65 0.14 RG');
    coverOps.push('1.2 w');
    coverOps.push(`54 ${cy - vbH + 10} 487 ${vbH} re S`);
    let vby = cy - 4;
    for (const vbl of vbLines) {
      coverOps.push('BT');
      coverOps.push('/F2 9.5 Tf');
      coverOps.push('0.99 0.84 0.42 rg');
      coverOps.push(`64 ${vby} Td (${escapePdfText(vbl)}) Tj`);
      coverOps.push('ET');
      vby -= 14;
    }
    cy -= vbH + 12;
  } else {
    cy -= 18;
  }

  // Horizontal accent divider
  coverOps.push(`${accentRgb} rg`);
  coverOps.push(`54 ${cy} 120 2 re f`);
  cy -= 26;

  // Highlight KPI Cards (up to 4 cards in 2x2 grid inside 54..541)
  const highlights = (opts.cover.highlights || []).slice(0, 4);
  const cardW = 236;
  const cardGap = 15;
  for (let row = 0; row < 2; row++) {
    const rowItems = [highlights[row * 2], highlights[row * 2 + 1]].filter(Boolean);
    if (rowItems.length === 0) continue;
    const cardH = 68;
    const ky = cy - cardH;
    if (ky < 210) break;
    rowItems.forEach((kpi, col) => {
      const kx = 54 + col * (cardW + cardGap);
      coverOps.push('0.09 0.09 0.12 rg');
      coverOps.push(`${kx} ${ky} ${cardW} ${cardH} re f`);
      coverOps.push('0.35 0.29 0.10 RG');
      coverOps.push('0.8 w');
      coverOps.push(`${kx} ${ky} ${cardW} ${cardH} re S`);

      const kpiLabelLines = wrapLine(toPdfSafeAscii(kpi.label).toUpperCase(), 32).slice(0, 2);
      const kpiValLines = wrapLine(toPdfSafeAscii(kpi.value), 20).slice(0, 2);
      let kty = ky + cardH - 16;
      for (const ll of kpiLabelLines) {
        coverOps.push('BT');
        coverOps.push('/F1 8 Tf');
        coverOps.push('0.65 0.66 0.72 rg');
        coverOps.push(`${kx + 12} ${kty} Td (${escapePdfText(ll)}) Tj`);
        coverOps.push('ET');
        kty -= 10;
      }
      let kvy = Math.min(kty - 6, ky + 22);
      for (const vl of kpiValLines) {
        coverOps.push('BT');
        coverOps.push('/F2 13.5 Tf');
        coverOps.push('0.89 0.75 0.30 rg');
        coverOps.push(`${kx + 12} ${kvy} Td (${escapePdfText(vl)}) Tj`);
        coverOps.push('ET');
        kvy -= 14;
      }
    });
    cy -= cardH + 14;
  }

  // Prepared For + Date + Contact at Bottom of Cover (wrapped safely)
  const rawMetaLines = [
    `PREPARED FOR: ${toPdfSafeAscii(opts.cover.preparedFor)}`,
    `ISSUE DATE: ${toPdfSafeAscii(opts.cover.dateStr)}`,
    ...(opts.cover.contactLines || []).map((c) => toPdfSafeAscii(c)).slice(0, 3),
  ];
  const wrappedMetaLines: string[] = [];
  for (const ml of rawMetaLines) {
    wrappedMetaLines.push(...wrapLine(ml, 76));
  }
  const metaDisplay = wrappedMetaLines.slice(0, 7);
  const metaBoxH = Math.max(88, 22 + metaDisplay.length * 14);
  const metaBoxBottom = 76;
  coverOps.push('0.11 0.11 0.15 rg');
  coverOps.push(`54 ${metaBoxBottom} 487 ${metaBoxH} re f`);
  coverOps.push('0.28 0.28 0.34 RG');
  coverOps.push('0.6 w');
  coverOps.push(`54 ${metaBoxBottom} 487 ${metaBoxH} re S`);

  let metaY = metaBoxBottom + metaBoxH - 18;
  for (const ml of metaDisplay) {
    coverOps.push('BT');
    coverOps.push('/F1 9 Tf');
    coverOps.push('0.84 0.85 0.90 rg');
    coverOps.push(`66 ${metaY} Td (${escapePdfText(ml)}) Tj`);
    coverOps.push('ET');
    metaY -= 14;
  }

  pagesOps.push(coverOps);

  // ---- INTERIOR PAGES (A4 Editorial Paper with Black & Gold Header/Accents) ----
  let currentOps: string[] = [];
  let y = 736;

  const docTitleSafe = wrapLine(toPdfSafeAscii(opts.docTitle), 68)[0] || 'DARZONIQ TERMINAL';
  const docSubSafe = wrapLine(toPdfSafeAscii(opts.docSubtitle), 88)[0] || '';

  const startInteriorPage = () => {
    currentOps = [];
    // Dark obsidian header bar inside A4 40pt margins
    currentOps.push('0.06 0.06 0.09 rg');
    currentOps.push(`${A4_MARGIN_X} 776 ${A4_CONTENT_WIDTH} 42 re f`);
    currentOps.push(`${accentRgb} rg`);
    currentOps.push(`${A4_MARGIN_X} 774 ${A4_CONTENT_WIDTH} 2 re f`);

    currentOps.push('BT');
    currentOps.push('/F2 10.5 Tf');
    currentOps.push(`${accentRgb} rg`);
    currentOps.push(`${A4_MARGIN_X + 10} 800 Td (${escapePdfText(docTitleSafe)}) Tj`);
    currentOps.push('ET');

    currentOps.push('BT');
    currentOps.push('/F1 8.2 Tf');
    currentOps.push('0.82 0.82 0.86 rg');
    currentOps.push(`${A4_MARGIN_X + 10} 785 Td (${escapePdfText(docSubSafe)}) Tj`);
    currentOps.push('ET');

    if (opts.virtualBanner) {
      const vbLine = wrapLine(toPdfSafeAscii(opts.virtualBanner), 86)[0] || '';
      currentOps.push('0.98 0.93 0.82 rg');
      currentOps.push(`${A4_MARGIN_X} 752 ${A4_CONTENT_WIDTH} 16 re f`);
      currentOps.push('BT');
      currentOps.push('/F2 7.8 Tf');
      currentOps.push('0.62 0.36 0.04 rg');
      currentOps.push(`${A4_MARGIN_X + 8} 757 Td (${escapePdfText(vbLine)}) Tj`);
      currentOps.push('ET');
      y = 732;
    } else {
      const wmLine = wrapLine(toPdfSafeAscii(opts.watermark), 90)[0] || '';
      currentOps.push('BT');
      currentOps.push('/F1 7.5 Tf');
      currentOps.push('0.50 0.44 0.22 rg');
      currentOps.push(`${A4_MARGIN_X} 759 Td (${escapePdfText(wmLine)}) Tj`);
      currentOps.push('ET');
      y = 738;
    }
  };

  const flushInteriorPage = () => {
    if (currentOps.length > 0) {
      pagesOps.push(currentOps);
    }
    startInteriorPage();
  };

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < A4_MARGIN_BOTTOM) {
      flushInteriorPage();
    }
  };

  startInteriorPage();

  for (const sec of opts.sections) {
    const headingLines = wrapLine(toPdfSafeAscii(sec.heading), 62);
    const subLines = sec.subtitle ? wrapLine(toPdfSafeAscii(sec.subtitle), 88) : [];
    const headerBlockH = 18 + headingLines.length * 14 + subLines.length * 12;
    ensureSpace(Math.max(48, headerBlockH));

    y -= 6;
    currentOps.push('0.08 0.08 0.11 rg');
    currentOps.push(`${A4_MARGIN_X} ${y - 4} 4 ${Math.max(18, headingLines.length * 14)} re f`);
    currentOps.push(`${accentRgb} rg`);
    currentOps.push(`${A4_MARGIN_X + 4} ${y - 6 - (headingLines.length - 1) * 14} ${(A4_CONTENT_WIDTH - 4).toFixed(2)} 1 re f`);

    for (const hl of headingLines) {
      currentOps.push('BT');
      currentOps.push('/F2 11.5 Tf');
      currentOps.push('0.08 0.08 0.12 rg');
      currentOps.push(`${A4_MARGIN_X + 10} ${y} Td (${escapePdfText(hl)}) Tj`);
      currentOps.push('ET');
      y -= 15;
    }
    y -= 2;

    if (subLines.length > 0) {
      for (const sl of subLines) {
        currentOps.push('BT');
        currentOps.push('/F1 8.5 Tf');
        currentOps.push('0.42 0.43 0.48 rg');
        currentOps.push(`${A4_MARGIN_X + 10} ${y} Td (${escapePdfText(sl)}) Tj`);
        currentOps.push('ET');
        y -= 12;
      }
      y -= 3;
    } else {
      y -= 4;
    }

    // Callout Box (full width inside A4 margins, wrapped lines)
    if (sec.callout && sec.callout.text) {
      const cLines = wrapLine(toPdfSafeAscii(sec.callout.text), 82);
      const boxH = 16 + cLines.length * 13;
      ensureSpace(boxH + 10);
      const isWarn = sec.callout.tone === 'warning';
      currentOps.push(isWarn ? '0.99 0.95 0.88 rg' : '0.96 0.96 0.98 rg');
      currentOps.push(`${A4_MARGIN_X} ${y - boxH + 10} ${A4_CONTENT_WIDTH} ${boxH} re f`);
      currentOps.push(isWarn ? '0.85 0.52 0.10 RG' : '0.83 0.69 0.22 RG');
      currentOps.push('0.8 w');
      currentOps.push(`${A4_MARGIN_X} ${y - boxH + 10} ${A4_CONTENT_WIDTH} ${boxH} re S`);
      let cyBox = y - 4;
      for (const cl of cLines) {
        currentOps.push('BT');
        currentOps.push('/F2 8.5 Tf');
        currentOps.push(isWarn ? '0.55 0.30 0.04 rg' : '0.16 0.16 0.20 rg');
        currentOps.push(`${A4_MARGIN_X + 10} ${cyBox} Td (${escapePdfText(cl)}) Tj`);
        currentOps.push('ET');
        cyBox -= 13;
      }
      y -= boxH + 8;
    }

    // Paragraphs (wrapped inside A4 margins)
    if (sec.paragraphs && sec.paragraphs.length > 0) {
      for (const p of sec.paragraphs) {
        const pLines = wrapLine(toPdfSafeAscii(p), 86);
        for (const pl of pLines) {
          ensureSpace(16);
          currentOps.push('BT');
          currentOps.push('/F1 9.5 Tf');
          currentOps.push('0.18 0.19 0.23 rg');
          currentOps.push(`${A4_MARGIN_X + 2} ${y} Td (${escapePdfText(pl)}) Tj`);
          currentOps.push('ET');
          y -= 14;
        }
        y -= 4;
      }
    }

    // Key-Value Grid (2 columns inside A4 width, dynamic height wrapping BOTH label & value — zero truncation)
    if (sec.keyValues && sec.keyValues.length > 0) {
      const colGap = 12;
      const colW = (A4_CONTENT_WIDTH - colGap) / 2; // 251.64pt
      for (let i = 0; i < sec.keyValues.length; i += 2) {
        const pair = [sec.keyValues[i], sec.keyValues[i + 1]].map((item) =>
          item
            ? {
                raw: item,
                labels: wrapLine(toPdfSafeAscii(item.label), 39),
                values: wrapLine(toPdfSafeAscii(item.value), 31),
              }
            : null
        );
        const calcCardH = (entry: { labels: string[]; values: string[] } | null) =>
          entry ? 12 + entry.labels.length * 10 + entry.values.length * 12 : 0;
        const cardH = Math.max(34, calcCardH(pair[0]), calcCardH(pair[1]));
        ensureSpace(cardH + 6);

        for (let col = 0; col < 2; col++) {
          const entry = pair[col];
          if (!entry) continue;
          const bx = A4_MARGIN_X + col * (colW + colGap);
          const by = y - cardH;
          const isNoiOrHighlight =
            entry.raw.label.toLowerCase().includes('noi') ||
            entry.raw.label.toLowerCase().includes('effective gross');
          currentOps.push('0.985 0.980 0.965 rg');
          currentOps.push(`${bx.toFixed(1)} ${by.toFixed(1)} ${colW.toFixed(1)} ${cardH.toFixed(1)} re f`);
          currentOps.push(isNoiOrHighlight ? '0.68 0.56 0.22 RG' : '0.86 0.84 0.78 RG');
          currentOps.push('0.5 w');
          currentOps.push(`${bx.toFixed(1)} ${by.toFixed(1)} ${colW.toFixed(1)} ${cardH.toFixed(1)} re S`);

          let ty = by + cardH - 12;
          for (const ll of entry.labels) {
            currentOps.push('BT');
            currentOps.push('/F1 7.5 Tf');
            currentOps.push('0.42 0.41 0.39 rg');
            currentOps.push(`${(bx + 8).toFixed(1)} ${ty.toFixed(1)} Td (${escapePdfText(ll)}) Tj`);
            currentOps.push('ET');
            ty -= 10;
          }
          for (const vl of entry.values) {
            currentOps.push('BT');
            currentOps.push('/F2 9.2 Tf');
            currentOps.push(isNoiOrHighlight ? '0.08 0.42 0.26 rg' : '0.08 0.08 0.12 rg');
            currentOps.push(`${(bx + 8).toFixed(1)} ${ty.toFixed(1)} Td (${escapePdfText(vl)}) Tj`);
            currentOps.push('ET');
            ty -= 12;
          }
        }
        y -= cardH + 6;
      }
      y -= 4;
    }

    // Embedded Vector Bar Chart (fits cleanly inside A4 margins, wraps long labels)
    if (sec.bars && sec.bars.items.length > 0) {
      const barItems = sec.bars.items;
      const maxVal = Math.max(
        1,
        ...barItems.map((b) => (Number.isFinite(b.value) ? Math.abs(b.value) : 0))
      );
      ensureSpace(34);
      if (sec.bars.title) {
        for (const btLine of wrapLine(toPdfSafeAscii(sec.bars.title), 80)) {
          ensureSpace(16);
          currentOps.push('BT');
          currentOps.push('/F2 9 Tf');
          currentOps.push('0.20 0.20 0.25 rg');
          currentOps.push(`${A4_MARGIN_X + 2} ${y} Td (${escapePdfText(btLine)}) Tj`);
          currentOps.push('ET');
          y -= 15;
        }
      }
      const trackX = 198;
      const trackW = 228;
      const valX = trackX + trackW + 10;
      for (const bar of barItems) {
        const labelLines = wrapLine(toPdfSafeAscii(bar.label), 24).slice(0, 2);
        const rowH = Math.max(20, labelLines.length * 10 + 8);
        ensureSpace(rowH);
        const ratio = Math.max(0.03, Math.min(1, Math.abs(bar.value) / maxVal));

        let ly = y;
        for (const ll of labelLines) {
          currentOps.push('BT');
          currentOps.push('/F1 8.2 Tf');
          currentOps.push('0.22 0.22 0.26 rg');
          currentOps.push(`${A4_MARGIN_X + 2} ${ly} Td (${escapePdfText(ll)}) Tj`);
          currentOps.push('ET');
          ly -= 10;
        }

        currentOps.push('0.93 0.93 0.95 rg');
        currentOps.push(`${trackX} ${y - 2} ${trackW} 10 re f`);
        currentOps.push(bar.value >= 0 ? '0.78 0.62 0.16 rg' : '0.76 0.22 0.25 rg');
        currentOps.push(`${trackX} ${y - 2} ${Math.round(trackW * ratio)} 10 re f`);

        const dispText = wrapLine(toPdfSafeAscii(bar.displayValue), 18)[0] || '';
        currentOps.push('BT');
        currentOps.push('/F2 8.2 Tf');
        currentOps.push('0.10 0.10 0.14 rg');
        currentOps.push(`${valX} ${y} Td (${escapePdfText(dispText)}) Tj`);
        currentOps.push('ET');
        y -= rowH;
      }
      y -= 6;
    }

    // Wrapped Multi-Page Table (fits 515.28pt A4 printable width, wraps every header & cell, repeats headers on break)
    if (sec.table && sec.table.headers.length > 0) {
      const colCount = sec.table.headers.length;
      const tableW = A4_CONTENT_WIDTH;
      const colW = tableW / colCount;
      const maxCellChars = Math.max(8, Math.floor((colW - 10) / 4.4));

      const wrappedHeaders = sec.table.headers.map((h) => wrapLine(toPdfSafeAscii(String(h ?? '')), maxCellChars));
      const headerMaxLines = Math.max(1, ...wrappedHeaders.map((ls) => ls.length));
      const headerH = 10 + headerMaxLines * 10.5;

      const drawTableHeader = () => {
        ensureSpace(headerH + 22);
        const hTop = y;
        const hBottom = hTop - headerH;
        currentOps.push('0.10 0.10 0.14 rg');
        currentOps.push(`${A4_MARGIN_X} ${hBottom.toFixed(1)} ${tableW.toFixed(2)} ${headerH.toFixed(1)} re f`);
        wrappedHeaders.forEach((hLines, cIdx) => {
          let hy = hTop - 12;
          for (const hl of hLines) {
            currentOps.push('BT');
            currentOps.push('/F2 7.8 Tf');
            currentOps.push('0.88 0.75 0.30 rg');
            currentOps.push(`${(A4_MARGIN_X + 5 + cIdx * colW).toFixed(1)} ${hy.toFixed(1)} Td (${escapePdfText(hl)}) Tj`);
            currentOps.push('ET');
            hy -= 10.5;
          }
        });
        y = hBottom - 2;
      };

      drawTableHeader();
      sec.table.rows.forEach((row, rIdx) => {
        const wrappedCells = row
          .slice(0, colCount)
          .map((cell) => wrapLine(toPdfSafeAscii(String(cell ?? '')), maxCellChars));
        const maxLines = Math.max(1, ...wrappedCells.map((ls) => ls.length));
        const rowH = Math.max(17, 7 + maxLines * 10.5);

        if (y - rowH < A4_MARGIN_BOTTOM) {
          flushInteriorPage();
          drawTableHeader();
        }
        const rowBottom = y - rowH;
        if (rIdx % 2 === 1) {
          currentOps.push('0.96 0.96 0.97 rg');
          currentOps.push(`${A4_MARGIN_X} ${rowBottom.toFixed(1)} ${tableW.toFixed(2)} ${rowH.toFixed(1)} re f`);
        }
        currentOps.push('0.90 0.90 0.92 RG');
        currentOps.push('0.35 w');
        currentOps.push(`${A4_MARGIN_X} ${rowBottom.toFixed(1)} m ${(A4_MARGIN_X + tableW).toFixed(2)} ${rowBottom.toFixed(1)} l S`);

        wrappedCells.forEach((cLines, cIdx) => {
          let cyCell = y - 11.5;
          for (const cl of cLines) {
            currentOps.push('BT');
            currentOps.push(cIdx === 0 ? '/F2 7.8 Tf' : '/F1 7.8 Tf');
            currentOps.push('0.18 0.18 0.22 rg');
            currentOps.push(`${(A4_MARGIN_X + 5 + cIdx * colW).toFixed(1)} ${cyCell.toFixed(1)} Td (${escapePdfText(cl)}) Tj`);
            currentOps.push('ET');
            cyCell -= 10.5;
          }
        });
        y = rowBottom;
      });
      y -= 10;
    }

    y -= 8;
  }

  pagesOps.push(currentOps);

  const totalPages = pagesOps.length;
  const finalStreams = pagesOps.map((ops, idx) => {
    const isCover = idx === 0;
    const opsCopy = [...ops];
    drawA4Footer(opsCopy, opts.footer, idx + 1, totalPages, isCover);
    return opsCopy.join('\n');
  });

  return finalizePdfFromPageStreams(finalStreams, opts.utf8Disclaimers);
}

function sanitizePdfFilenameSegment(input: string, fallback = 'report'): string {
  const clean = String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

function redactPdfSecrets(text: string): string {
  return String(text || '')
    .replace(/\b(sk-[a-zA-Z0-9_-]{10,}|AIza[0-9A-Za-z_-]{15,}|aqari_[a-zA-Z0-9_-]{8,}|pdl_[a-zA-Z0-9_-]{8,}|tok_[a-zA-Z0-9_-]{8,}|us_[a-zA-Z0-9_-]{12,})\b/g, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
}

export interface ServerInstitutionalMemoInput {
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
  benchmarkComparison?: BenchmarkComparisonResult | null;
  cityBenchmarkComparison?: CityBenchmarkComparisonResult | null;
}

export function buildInstitutionalMemorandumBytes(params: ServerInstitutionalMemoInput): {
  filename: string;
  pdfBytes: Uint8Array;
} {
  const nowIso = new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);
  const dateTimeStr = `${(params.createdAt || nowIso).replace('T', ' ').slice(0, 19)} UTC`;
  const analysisIdClean = params.analysisId ? sanitizePdfFilenameSegment(params.analysisId) : '';
  const safeName = sanitizePdfFilenameSegment(params.title, 'Asset');
  const brandSlug = params.branding?.firmName
    ? sanitizePdfFilenameSegment(params.branding.firmName, 'DARZONIQ-MEMO').toUpperCase()
    : 'DARZONIQ-MEMO';
  const filename = analysisIdClean
    ? `DARZONIQ-Analysis-${analysisIdClean}-${dateStr}.pdf`
    : `${brandSlug}-${safeName}-${dateStr}.pdf`;

  const cleanOwnerEmail = redactPdfSecrets(toPdfSafeAscii(params.userEmail));
  const firmLabel = params.branding?.firmName ? toPdfSafeAscii(params.branding.firmName) : 'DARZONIQ TERMINAL';
  const watermark = params.isWatermarked
    ? `DARZONIQ - Free Preview | ${cleanOwnerEmail} | ${dateStr}`
    : toPdfSafeAscii(
        `${firmLabel} | Institutional Memorandum | Licensed to ${cleanOwnerEmail} | ${dateStr}`
      );

  const naLabel = (reason?: string | null, fallback = 'Unavailable') =>
    toPdfSafeAscii(`Not available: ${reason || fallback}`);

  const irrLabel =
    params.irr5Yr !== null && Number.isFinite(params.irr5Yr)
      ? `${params.irr5Yr.toFixed(1)}%`
      : naLabel(params.irrError, 'Insufficient data');
  const noiLabel =
    params.noiUSD !== null && Number.isFinite(params.noiUSD)
      ? `$${Math.round(params.noiUSD).toLocaleString('en-US')}/yr`
      : naLabel(params.noiReason, 'Invalid inputs');
  const capRateLabel =
    params.capRate !== null && Number.isFinite(params.capRate)
      ? `${params.capRate.toFixed(2)}%`
      : naLabel(params.capRateReason, 'Unavailable');
  const cocLabel =
    params.cashOnCash !== null && Number.isFinite(params.cashOnCash)
      ? `${params.cashOnCash.toFixed(2)}%`
      : naLabel(params.cashOnCashReason, 'Unavailable');
  const dscrLabel = params.dscr
    ? `${params.dscr}x`
    : naLabel(params.dscrReason, 'No debt');
  const monthlyCashflowLabel =
    params.monthlyCashflowUSD !== null && Number.isFinite(params.monthlyCashflowUSD)
      ? `$${Math.round(params.monthlyCashflowUSD).toLocaleString('en-US')}/mo`
      : naLabel(params.monthlyCashflowReason, 'Unavailable');

  const noiBreakdown = params.noiBreakdown;
  const recommendationText =
    params.recommendation ||
    (params.capRate === null
      ? 'UNDERWRITING INCOMPLETE: Core valuation or income inputs unavailable; verify property inputs prior to underwriting.'
      : params.capRate >= 7.5 && (params.monthlyCashflowUSD ?? 0) >= 0
      ? 'PROCEED / ACCUMULATE: Positive unlevered yield spread and resilient debt coverage support acquisition subject to legal title and lease audit.'
      : params.capRate >= 5.5
      ? 'SELECTIVE HOLD / NEGOTIATE: Moderate yield profile; negotiate acquisition basis or optimize financing/OPEX before closing.'
      : 'CAUTIOUS / PASS OR RE-PRICE: Low initial unlevered yield or negative cashflow requires sharper pricing discount.');

  const financingPairs: Array<{ label: string; value: string }> = [
    ...(typeof params.downPaymentPct === 'number'
      ? [{ label: 'Equity Down Payment (%)', value: `${params.downPaymentPct}%` }]
      : []),
    ...(typeof params.interestRatePct === 'number'
      ? [{ label: 'Debt Interest Rate (%)', value: `${params.interestRatePct}%` }]
      : []),
    ...(typeof params.loanAmountUSD === 'number'
      ? [{ label: 'Senior Loan Principal (USD)', value: `$${Math.round(params.loanAmountUSD).toLocaleString('en-US')}` }]
      : []),
    ...(typeof params.totalEquityInvestedUSD === 'number'
      ? [{ label: 'Total Cash Equity Invested (USD)', value: `$${Math.round(params.totalEquityInvestedUSD).toLocaleString('en-US')}` }]
      : []),
  ];

  const cityBenchmarkCmp: CityBenchmarkComparisonResult =
    params.cityBenchmarkComparison ??
    compareWithCityBenchmark({
      city: params.city,
      country: params.country,
      userCapRate: params.capRate,
    });

  const sections: InstitutionalPdfSection[] = [
    {
      heading: '1. EXECUTIVE SUMMARY',
      subtitle: `${toPdfSafeAscii(params.title)} | ${toPdfSafeAscii(params.city)}${params.country ? `, ${toPdfSafeAscii(params.country)}` : ''}`,
      paragraphs: [
        ...(analysisIdClean ? [`Analysis ID: ${analysisIdClean} | Owner: ${cleanOwnerEmail} | Date & Time: ${dateTimeStr}`] : [`Owner: ${cleanOwnerEmail} | Date & Time: ${dateTimeStr}`]),
        `This Institutional Investment Memorandum evaluates the acquisition of ${toPdfSafeAscii(params.title)} located in ${toPdfSafeAscii(params.city)}. All currency values are normalized to USD (en-US).`,
        redactPdfSecrets(recommendationText),
      ],
      keyValues: [
        { label: 'Acquisition Valuation (USD)', value: `$${Math.round(params.valuationUSD).toLocaleString('en-US')}` },
        { label: 'Gross Monthly Rent (USD)', value: `$${Math.round(params.monthlyRentUSD).toLocaleString('en-US')}/mo` },
        { label: 'Annual Net Operating Income (NOI)', value: noiLabel },
        { label: 'Unlevered Cap Rate', value: capRateLabel },
        { label: 'Cash-on-Cash Return', value: cocLabel },
        { label: '5-Year Levered Equity IRR', value: irrLabel },
        { label: 'Debt Service Coverage (DSCR)', value: dscrLabel },
        { label: 'Monthly Net Cashflow', value: monthlyCashflowLabel },
      ],
    },
    {
      heading: '2. FINANCIAL UNDERWRITING & NOI WATERFALL',
      subtitle: 'Transparent expense waterfall & capital structure matching underwriting outputs',
      ...(noiBreakdown
        ? {
            keyValues: [
              { label: 'Gross Annual Rent', value: `$${Math.round(noiBreakdown.grossRentAnnualUSD).toLocaleString('en-US')}` },
              { label: 'Vacancy Allowance', value: `-$${Math.round(noiBreakdown.vacancyLossUSD).toLocaleString('en-US')}` },
              { label: 'Effective Gross Income (EGI)', value: `$${Math.round(noiBreakdown.effectiveGrossIncomeUSD).toLocaleString('en-US')}` },
              { label: 'Base OPEX + Management', value: `-$${Math.round(noiBreakdown.baseOpexUSD + noiBreakdown.managementFeeUSD).toLocaleString('en-US')}` },
              { label: 'Property Tax + Insurance', value: `-$${Math.round(noiBreakdown.propertyTaxUSD + noiBreakdown.insuranceUSD).toLocaleString('en-US')}` },
              { label: 'Maintenance Reserve + HOA', value: `-$${Math.round(noiBreakdown.maintenanceReserveUSD + noiBreakdown.hoaUSD).toLocaleString('en-US')}` },
              ...financingPairs,
            ],
            bars: {
              title: 'Annual Cashflow Waterfall (USD)',
              items: [
                {
                  label: 'Gross Annual Rent',
                  value: noiBreakdown.grossRentAnnualUSD,
                  displayValue: `$${Math.round(noiBreakdown.grossRentAnnualUSD).toLocaleString('en-US')}`,
                },
                {
                  label: 'Total Operating Expenses',
                  value: noiBreakdown.totalExpensesUSD,
                  displayValue: `-$${Math.round(noiBreakdown.totalExpensesUSD).toLocaleString('en-US')}`,
                },
                {
                  label: 'Net Operating Income (NOI)',
                  value: noiBreakdown.noiUSD,
                  displayValue: `$${Math.round(noiBreakdown.noiUSD).toLocaleString('en-US')}`,
                },
              ],
            },
          }
        : financingPairs.length > 0
        ? { keyValues: financingPairs }
        : {}),
      ...(params.yearByYear && params.yearByYear.length > 0
        ? {
            table: {
              headers: ['Year', 'Gross Rent', 'Total OPEX', 'NOI', 'Debt Service', 'Net Cashflow', 'DSCR'],
              rows: params.yearByYear.map((yr) => [
                `Year ${yr.year}`,
                `$${Math.round(yr.grossRentUSD).toLocaleString('en-US')}`,
                `$${Math.round(yr.operatingExpensesUSD).toLocaleString('en-US')}`,
                `$${Math.round(yr.noiUSD).toLocaleString('en-US')}`,
                `$${Math.round(yr.debtServiceUSD).toLocaleString('en-US')}`,
                `$${Math.round(yr.netCashflowUSD).toLocaleString('en-US')}`,
                yr.dscr !== null ? `${yr.dscr.toFixed(2)}x` : 'N/A',
              ]),
            },
          }
        : {}),
    },
    {
      heading: '3. MARKET ANALYSIS & TAX CONTEXT',
      subtitle: `Sub-market benchmark comparison for ${toPdfSafeAscii(params.city)}`,
      keyValues: [
        {
          label: 'Market Data Feed Status',
          value:
            params.marketStatus?.available === true
              ? 'Live Macro Feed Available (No Live Property Price Feed)'
              : 'Market data not available - inputs only',
        },
        ...(cityBenchmarkCmp.available
          ? [
              {
                label: `${toPdfSafeAscii(cityBenchmarkCmp.city)} Avg Cap Rate`,
                value: `${cityBenchmarkCmp.avgCapRate.toFixed(2)}% (Benchmark - ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)})`,
              },
              {
                label: 'City Cap Rate Comparison',
                value: toPdfSafeAscii(cityBenchmarkCmp.comparisonText),
              },
              {
                label: 'City Benchmark Source',
                value: `${toPdfSafeAscii(cityBenchmarkCmp.sourceName)} (${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)})`,
              },
            ]
          : [
              {
                label: 'City Benchmark Status',
                value: toPdfSafeAscii(cityBenchmarkCmp.message),
              },
            ]),
        {
          label: 'Market Avg Gross Yield',
          value:
            cityBenchmarkCmp.available
              ? `${cityBenchmarkCmp.avgRentYield.toFixed(2)}% (Source: ${toPdfSafeAscii(cityBenchmarkCmp.sourceName)}, ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)})`
              : params.marketBenchmarks?.avgGrossYield !== undefined
              ? `${params.marketBenchmarks.avgGrossYield}% [Benchmark Ref]`
              : 'Not available',
        },
        {
          label: 'Transfer Tax / Stamp Duty',
          value:
            params.marketBenchmarks?.transferTaxPct !== undefined
              ? `${params.marketBenchmarks.transferTaxPct}% (Schedule Ref - Verify locally)`
              : 'Jurisdiction Standard',
        },
        {
          label: 'Capital Gains Tax Regime',
          value: toPdfSafeAscii(params.marketBenchmarks?.capitalGainsTax || 'Verify with tax counsel'),
        },
      ],
      paragraphs: [
        ...(cityBenchmarkCmp.available
          ? [
              toPdfSafeAscii(cityBenchmarkCmp.comparisonText),
              `${VALUATION_DISCLAIMER} Benchmark source: ${toPdfSafeAscii(cityBenchmarkCmp.sourceName)}, ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)}.`,
            ]
          : [toPdfSafeAscii(cityBenchmarkCmp.message), VALUATION_DISCLAIMER]),
      ],
      callout: {
        tone: params.marketStatus?.available === true ? 'gold' : 'warning',
        text:
          params.marketStatus?.available === true
            ? `Source: ${toPdfSafeAscii(params.marketStatus.source || 'World Bank / FRED / ExchangeRate-API')} | Timestamp: ${toPdfSafeAscii(params.marketStatus.timestamp || nowIso)}`
            : 'Market data not available for this city - analysis based on your inputs only. Reference tax/yield figures are indicative only.',
      },
    },
    {
      heading: '3B. CURATED AREA BENCHMARK COMPARISON',
      subtitle: params.benchmarkComparison?.available
        ? `${toPdfSafeAscii(params.benchmarkComparison.city)} - ${toPdfSafeAscii(params.benchmarkComparison.area)} (${toPdfSafeAscii(params.benchmarkComparison.type)})`
        : `Area benchmark lookup for ${toPdfSafeAscii(params.city)}`,
      keyValues: params.benchmarkComparison?.available
        ? [
            {
              label: 'User Price vs Benchmark Avg ($/m2)',
              value:
                params.benchmarkComparison.userPricePerSqm !== null
                  ? `$${params.benchmarkComparison.userPricePerSqm.toLocaleString('en-US')}/m2 vs $${params.benchmarkComparison.benchmarkAvgPricePerSqm.toLocaleString('en-US')}/m2`
                  : `Benchmark: $${params.benchmarkComparison.benchmarkAvgPricePerSqm.toLocaleString('en-US')}/m2 (Enter size m2)`,
            },
            {
              label: 'Price Difference %',
              value:
                params.benchmarkComparison.differencePct !== null
                  ? `${params.benchmarkComparison.differencePct >= 0 ? '+' : ''}${params.benchmarkComparison.differencePct.toFixed(1)}%`
                  : 'Size m2 required',
            },
            {
              label: 'Area Price Verdict',
              value: toPdfSafeAscii(params.benchmarkComparison.verdict || 'Size m2 required'),
            },
            {
              label: 'User Gross Yield vs Benchmark Rent Yield',
              value: `${
                params.benchmarkComparison.userGrossYieldPct !== null
                  ? `${params.benchmarkComparison.userGrossYieldPct.toFixed(2)}%`
                  : 'N/A'
              } vs ${params.benchmarkComparison.benchmarkAvgRentYield.toFixed(2)}% avg`,
            },
            {
              label: 'Benchmark Source',
              value: toPdfSafeAscii(params.benchmarkComparison.source),
            },
            {
              label: 'Benchmark Date & Confidence',
              value: `${toPdfSafeAscii(params.benchmarkComparison.lastUpdated)} (${toPdfSafeAscii(params.benchmarkComparison.confidence)})`,
            },
          ]
        : [
            {
              label: 'Area Benchmark Status',
              value: 'Not available for this area',
            },
          ],
      callout: {
        tone: params.benchmarkComparison?.available ? 'gold' : 'warning',
        text: params.benchmarkComparison?.available
          ? `Source: ${toPdfSafeAscii(params.benchmarkComparison.source)} | Date: ${toPdfSafeAscii(params.benchmarkComparison.lastUpdated)} | Curated reference benchmark (NOT live pricing or exchange data).`
          : toPdfSafeAscii(params.benchmarkComparison?.message || NO_BENCHMARK_MESSAGE),
      },
    },
    {
      heading: '4. RISK ASSESSMENT',
      subtitle: 'Model sanity checks, debt coverage, and structural exposures',
      keyValues: [
        { label: 'Institutional Risk Tier', value: toPdfSafeAscii(String(params.riskScore || 'Standard Audit')) },
        { label: 'DSCR Covenant Cushion', value: dscrLabel },
      ],
      paragraphs:
        params.warnings && params.warnings.length > 0
          ? params.warnings.map((w, idx) => `Flag #${idx + 1}: ${redactPdfSecrets(toPdfSafeAscii(w))}`)
          : ['No extreme metric anomalies triggered during underwriting validation checks.'],
    },
    {
      heading: '5. SCENARIO & MONTE CARLO STRESS ANALYSIS',
      subtitle: params.monteCarlo?.cycles
        ? `${Number(params.monteCarlo.cycles).toLocaleString('en-US')}-cycle stochastic rate, rent, vacancy, and exit cap stress`
        : 'Base vs down-side sensitivity envelope',
      keyValues: [
        {
          label: 'IRR P10 / P50 / P90',
          value: params.monteCarlo
            ? `${params.monteCarlo.irrP10 ?? 'N/A'}% / ${params.monteCarlo.irrP50 ?? 'N/A'}% / ${params.monteCarlo.irrP90 ?? 'N/A'}%`
            : irrLabel,
        },
        {
          label: 'Negative Cashflow Probability',
          value:
            params.monteCarlo?.probNegativeCashflowPct !== undefined
              ? `${params.monteCarlo.probNegativeCashflowPct}%`
              : 'Run Monte Carlo in terminal',
        },
        {
          label: 'Combined Stress (+200bps / -10% Rent / 15% Vac)',
          value: (() => {
            const cs = params.monteCarlo?.combinedStress;
            const csMonthly =
              cs?.monthlyCashflowUSD !== undefined && cs?.monthlyCashflowUSD !== null
                ? cs.monthlyCashflowUSD
                : cs?.annualCashflowUSD !== undefined && cs?.annualCashflowUSD !== null
                ? cs.annualCashflowUSD / 12
                : null;
            if (csMonthly === null) return 'See terminal simulation';
            const csDscrLabel = cs?.dscr ? `${cs.dscr}x` : naLabel(cs?.dscrReason, 'No debt');
            return `$${Math.round(csMonthly).toLocaleString('en-US')}/mo (DSCR ${csDscrLabel})`;
          })(),
        },
        {
          label: 'Exit Value Decline Risk',
          value:
            params.monteCarlo?.probValueDeclinePct !== undefined
              ? `${params.monteCarlo.probValueDeclinePct}%`
              : 'N/A',
        },
      ],
    },
    {
      heading: '6. INVESTMENT RECOMMENDATION & AI ANALYST OPINION',
      keyValues: params.aiAnalysis
        ? [
            { label: 'AI Recommendation', value: toPdfSafeAscii(params.aiAnalysis.recommendation) },
            { label: 'AI Confidence Tier', value: toPdfSafeAscii(params.aiAnalysis.confidence) },
          ]
        : undefined,
      paragraphs: [
        redactPdfSecrets(toPdfSafeAscii(params.aiAnalysis?.summary || recommendationText)),
        ...(params.aiAnalysis?.strengths?.length
          ? [`AI Key Strengths: ${params.aiAnalysis.strengths.map((s) => redactPdfSecrets(toPdfSafeAscii(s))).join('; ')}`]
          : []),
        ...(params.aiAnalysis?.risks?.length
          ? [`AI Key Risks: ${params.aiAnalysis.risks.map((r) => redactPdfSecrets(toPdfSafeAscii(r))).join('; ')}`]
          : []),
        ...(params.notes ? [`Analyst Notes: ${redactPdfSecrets(toPdfSafeAscii(params.notes))}`] : []),
        cityBenchmarkCmp.available
          ? `${VALUATION_DISCLAIMER} Benchmark source: ${toPdfSafeAscii(cityBenchmarkCmp.sourceName)}, ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)}.`
          : VALUATION_DISCLAIMER,
      ],
    },
    {
      heading: '7. SOURCES, ASSUMPTIONS & DISCLAIMER',
      paragraphs: [
        ...(params.assumptions && params.assumptions.length > 0
          ? params.assumptions.map((a) => `Assumption: ${redactPdfSecrets(toPdfSafeAscii(a))}`)
          : []),
        ...(params.sources && params.sources.length > 0
          ? params.sources.map((s) => `- ${redactPdfSecrets(toPdfSafeAscii(s))}`)
          : [
              '- Financial underwriting computed deterministically from user-entered inputs via underwriting engine.',
              ...(cityBenchmarkCmp.available
                ? [
                    `- City Benchmark Source: ${toPdfSafeAscii(cityBenchmarkCmp.sourceName)}, ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)}`,
                  ]
                : []),
              params.marketStatus?.available
                ? `- Market Source: ${toPdfSafeAscii(params.marketStatus.source || '')} | Timestamp: ${toPdfSafeAscii(params.marketStatus.timestamp || nowIso)}`
                : '- Market data not available for this city - analysis based on your inputs only.',
            ]),
        cityBenchmarkCmp.available
          ? `${VALUATION_DISCLAIMER} Benchmark source: ${toPdfSafeAscii(cityBenchmarkCmp.sourceName)}, ${toPdfSafeAscii(cityBenchmarkCmp.sourceDate)}.`
          : VALUATION_DISCLAIMER,
        `AI Disclaimer (EN): ${toPdfSafeAscii(params.disclaimer?.en || PDF_AI_DISCLAIMER_EN)}`,
        'AI Disclaimer (AR UTF-8 Metadata): AI-assisted estimate, not financial advice. Verify prices, rents, laws with local sources before investing.',
        'Regulatory Disclaimer: This memorandum is prepared solely for decision support and informational modeling. It does not constitute legal, tax, valuation, or regulated investment advice.',
      ],
    },
  ];

  const disclaimerEn = params.disclaimer?.en || PDF_AI_DISCLAIMER_EN;
  const disclaimerAr = params.disclaimer?.ar || PDF_AI_DISCLAIMER_AR;

  const pdfBytes = buildInstitutionalPdfDocument({
    docTitle: params.branding?.firmName
      ? `${toPdfSafeAscii(params.branding.firmName)} | INSTITUTIONAL MEMORANDUM`
      : 'DARZONIQ TERMINAL | INSTITUTIONAL MEMORANDUM',
    docSubtitle: `${toPdfSafeAscii(params.title)} (${toPdfSafeAscii(params.city)})${analysisIdClean ? ` | ID: ${analysisIdClean}` : ''}`,
    watermark,
    footer: params.branding?.firmName
      ? `${toPdfSafeAscii(params.branding.firmName)} | Prepared for ${cleanOwnerEmail} | ${dateTimeStr}`
      : `Loomora Studios - DARZONIQ TERMINAL | ${cleanOwnerEmail} | ${dateTimeStr}`,
    isWatermarked: Boolean(params.isWatermarked),
    branding: params.branding || null,
    utf8Disclaimers: [disclaimerEn, disclaimerAr],
    cover: {
      eyebrow: params.branding?.firmName
        ? `${toPdfSafeAscii(params.branding.firmName)} • INVESTMENT COMMITTEE MEMORANDUM`
        : 'DARZONIQ TERMINAL • INSTITUTIONAL INVESTMENT COMMITTEE MEMORANDUM',
      title: toPdfSafeAscii(params.title),
      subtitle: `${toPdfSafeAscii(params.city)}${params.country ? `, ${toPdfSafeAscii(params.country)}` : ''} • Underwriting, Risk & Scenario Dossier`,
      preparedFor: `${cleanOwnerEmail} (${toPdfSafeAscii(params.planDisplay)})`,
      dateStr: dateTimeStr,
      highlights: [
        { label: 'Acquisition Price', value: `$${Math.round(params.valuationUSD).toLocaleString('en-US')}` },
        { label: 'Unlevered Cap Rate', value: capRateLabel },
        {
          label: 'Annual NOI',
          value:
            params.noiUSD !== null && Number.isFinite(params.noiUSD)
              ? `$${Math.round(params.noiUSD).toLocaleString('en-US')}`
              : naLabel(params.noiReason, 'Invalid inputs'),
        },
        { label: '5-Yr Equity IRR', value: irrLabel },
      ],
      contactLines: [
        ...(analysisIdClean ? [`ANALYSIS ID: ${analysisIdClean}`] : []),
        `MARKET STATUS: ${params.marketStatus?.available ? `Source ${toPdfSafeAscii(params.marketStatus.source || 'Live Macro')} (${toPdfSafeAscii(params.marketStatus.timestamp || nowIso)})` : 'Market data not available'}`,
      ],
    },
    sections,
  });

  return { filename, pdfBytes };
}

export interface ServerAnalysisPdfInput {
  analysisId: string;
  userEmail: string;
  planDisplay: string;
  createdAt?: string;
  title: string;
  city: string;
  country?: string;
  inputs: UnderwritingInputs;
  aiAnalysis?: unknown;
  marketData?: Partial<MarketDataResult> | null;
  monteCarlo?: ServerInstitutionalMemoInput['monteCarlo'];
  marketBenchmarks?: ServerInstitutionalMemoInput['marketBenchmarks'];
  benchmarkComparison?: BenchmarkComparisonResult | null;
  cityBenchmarkComparison?: CityBenchmarkComparisonResult | null;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
}

/**
 * Authoritative Server-Only Analysis PDF Builder:
 * - Calculates all financial metrics exclusively via `calculateUnderwriting` (lib/underwriting.ts).
 * - Validates AI summary strictly via `validateAiAnalysisOutput` (lib/ai.ts) or safe fallback.
 * - Uses honest marketData `available` flag + source + timestamp.
 * - Filename: `DARZONIQ-Analysis-{analysisId}-{YYYY-MM-DD}.pdf` (no email / userId in filename).
 */
export function buildServerAnalysisPdfBytes(params: ServerAnalysisPdfInput): {
  filename: string;
  pdfBytes: Uint8Array;
  underwriting: UnderwritingResult;
  validatedAi: AiAnalysisOutput;
} {
  const cleanId = sanitizePdfFilenameSegment(params.analysisId, 'analysis');
  const uw = calculateUnderwriting(params.inputs);
  const marketAvail = Boolean(params.marketData?.available);
  const cityBenchmark = findCityBenchmark(params.city, params.country);
  const resolvedCityComparison =
    params.cityBenchmarkComparison ??
    compareWithCityBenchmark({
      city: params.city,
      country: params.country,
      userCapRate: uw.capRate,
      userGrossYield: uw.grossYieldPct,
    });

  const aiCheck = params.aiAnalysis
    ? validateAiAnalysisOutput(params.aiAnalysis, uw, marketAvail, cityBenchmark)
    : null;
  const validatedAi: AiAnalysisOutput =
    aiCheck && aiCheck.ok
      ? aiCheck.analysis
      : buildAiFallbackAnalysis(uw.assumptions, aiCheck && !aiCheck.ok ? aiCheck.reason : undefined);

  const combinedWarnings = Array.from(
    new Set([
      ...(uw.warnings || []),
      ...(validatedAi.warnings || []),
      ...(!marketAvail ? ['Market data unavailable'] : []),
    ])
  );

  const dateIso = params.createdAt || new Date().toISOString();
  const dateYmd = dateIso.slice(0, 10);

  const { pdfBytes } = buildInstitutionalMemorandumBytes({
    analysisId: cleanId,
    createdAt: dateIso,
    title: params.title,
    city: params.city,
    country: params.country,
    userEmail: params.userEmail,
    planDisplay: params.planDisplay,
    valuationUSD: Number(params.inputs.priceUSD || 0),
    monthlyRentUSD: Number(params.inputs.rentUSD || 0),
    noiUSD: uw.netOperatingIncomeUSD,
    noiReason: uw.noiReason,
    capRate: uw.capRate,
    capRateReason: uw.capRateReason,
    cashOnCash: uw.cashOnCash,
    cashOnCashReason: uw.cashOnCashReason,
    irr5Yr: uw.irr5Yr,
    irrError: uw.irrError,
    dscr: uw.dscr,
    dscrReason: uw.dscrReason,
    monthlyCashflowUSD: uw.monthlyCashflowUSD,
    monthlyCashflowReason: uw.monthlyCashflowReason,
    riskScore:
      uw.capRate !== null && uw.capRate >= 7.5 && (uw.dscrNumeric ?? 0) >= 1.35
        ? 'AAA Institutional Grade'
        : 'Moderate Sensitivity',
    downPaymentPct: Number(params.inputs.downPaymentPct ?? 30),
    interestRatePct: Number(params.inputs.interestRatePct ?? 5.5),
    closingCostsPct: Number(params.inputs.closingCostsPct ?? 0),
    loanAmountUSD: uw.loanAmountUSD,
    totalEquityInvestedUSD: uw.totalEquityInvestedUSD,
    noiBreakdown: uw.noiBreakdown,
    yearByYear: uw.yearByYear,
    marketBenchmarks: params.marketBenchmarks,
    benchmarkComparison: params.benchmarkComparison ?? null,
    cityBenchmarkComparison: resolvedCityComparison,
    monteCarlo: params.monteCarlo || null,
    assumptions: uw.assumptions,
    warnings: combinedWarnings,
    marketStatus: {
      available: marketAvail,
      source: params.marketData?.source || 'none',
      timestamp: params.marketData?.timestamp ?? null,
      notice:
        params.marketData?.notice ||
        (marketAvail ? `Source: ${params.marketData?.source}` : 'Market data not available'),
    },
    aiAnalysis: validatedAi,
    disclaimer: {
      en: PDF_AI_DISCLAIMER_EN,
      ar: PDF_AI_DISCLAIMER_AR,
    },
    isWatermarked: Boolean(params.isWatermarked),
    branding: params.branding || null,
  });

  return {
    filename: `DARZONIQ-Analysis-${cleanId}-${dateYmd}.pdf`,
    pdfBytes,
    underwriting: uw,
    validatedAi,
  };
}

export function buildServerMemorandumPdfBytes(params: {
  title: string;
  city: string;
  userEmail: string;
  planDisplay: string;
  metricsLines: string[];
  notes?: string;
  watermarkText?: string;
  isWatermarked?: boolean;
  branding?: PdfBrandingOptions | null;
}): { filename: string; pdfBytes: Uint8Array } {
  const nowIso = new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);
  const dateTimeStr = `${nowIso.replace('T', ' ').slice(0, 19)} UTC`;
  const safeName = sanitizePdfFilenameSegment(params.title, 'Asset');
  const filename = `DARZONIQ-${safeName}-${dateStr}.pdf`;
  const cleanEmail = redactPdfSecrets(toPdfSafeAscii(params.userEmail));
  const firmLabel = params.branding?.firmName ? toPdfSafeAscii(params.branding.firmName) : 'DARZONIQ TERMINAL';
  const watermark = params.isWatermarked
    ? `DARZONIQ - Free Preview - ${dateStr}`
    : toPdfSafeAscii(
        params.watermarkText || `Generated by ${firmLabel} - Licensed to ${cleanEmail} - ${dateStr}`
      );

  const parsedPairs = (params.metricsLines || [])
    .map((line) => {
      const idx = String(line).indexOf(':');
      if (idx > 0 && idx < 42) {
        return {
          label: redactPdfSecrets(toPdfSafeAscii(line.slice(0, idx).trim())),
          value: redactPdfSecrets(toPdfSafeAscii(line.slice(idx + 1).trim())),
        };
      }
      return null;
    })
    .filter((x): x is { label: string; value: string } => Boolean(x));

  const pdfBytes = buildInstitutionalPdfDocument({
    docTitle: params.branding?.firmName ? `${firmLabel} | INVESTMENT REPORT` : 'DARZONIQ TERMINAL | INSTITUTIONAL MEMORANDUM',
    docSubtitle: `${toPdfSafeAscii(params.title)} - ${toPdfSafeAscii(params.city)}`,
    watermark,
    footer: `DARZONIQ TERMINAL | ${cleanEmail} | ${dateTimeStr}`,
    isWatermarked: Boolean(params.isWatermarked),
    branding: params.branding || null,
    utf8Disclaimers: [PDF_AI_DISCLAIMER_EN, PDF_AI_DISCLAIMER_AR],
    cover: {
      eyebrow: params.branding?.firmName ? `${firmLabel} • INSTITUTIONAL UNDERWRITING REPORT` : 'DARZONIQ TERMINAL • INSTITUTIONAL UNDERWRITING REPORT',
      title: toPdfSafeAscii(params.title),
      subtitle: `Target Market: ${toPdfSafeAscii(params.city)}`,
      preparedFor: `${cleanEmail} (${toPdfSafeAscii(params.planDisplay)})`,
      dateStr: dateTimeStr,
      highlights: parsedPairs.slice(0, 4),
    },
    sections: [
      {
        heading: '1. EXECUTIVE SUMMARY & UNDERWRITING INPUTS',
        subtitle: `Prepared on ${dateTimeStr}`,
        keyValues: parsedPairs.length > 0 ? parsedPairs : undefined,
        paragraphs: parsedPairs.length === 0 ? (params.metricsLines || []).map((l) => redactPdfSecrets(toPdfSafeAscii(l))) : undefined,
      },
      ...(params.notes
        ? [{ heading: '2. ANALYST NOTES & OBSERVATIONS', paragraphs: [redactPdfSecrets(toPdfSafeAscii(params.notes))] }]
        : []),
      {
        heading: params.notes ? '3. SOURCES & REGULATORY DISCLAIMER' : '2. SOURCES & REGULATORY DISCLAIMER',
        paragraphs: [
          'Market data may be unavailable for some metrics; verify with local registries and official sources.',
          `AI Disclaimer (EN): ${PDF_AI_DISCLAIMER_EN}`,
          'Not financial, legal, or tax advice. Consult a licensed advisor prior to execution.',
        ],
      },
    ],
  });

  return { filename, pdfBytes };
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

export function buildServerPropertyStudioPdfBytes(params: PropertyStudioPdfInput): {
  filename: string;
  pdfBytes: Uint8Array;
} {
  const nowIso = new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);
  const dateTimeStr = `${nowIso.replace('T', ' ').slice(0, 19)} UTC`;
  const safeName = sanitizePdfFilenameSegment(params.title, 'Property-Studio');
  const kindSlug = params.docType === 'listing' ? 'LISTING' : 'MEMO';
  const studioBrand = params.branding?.firmName
    ? toPdfSafeAscii(params.branding.firmName)
    : 'DARZONIQ PROPERTY STUDIO';
  const filename = `DARZONIQ-STUDIO-${kindSlug}-${safeName}-${dateStr}.pdf`;

  const virtualBanner = params.isVirtual
    ? 'VIRTUAL CONCEPT - NOT A REAL LISTING | NO REAL ADDRESS, NO FABRICATED PHOTOS, NO GUARANTEED RETURNS'
    : null;
  const watermark = params.isWatermarked
    ? `DARZONIQ - Free Preview | ${dateStr}`
    : params.isVirtual
    ? `VIRTUAL CONCEPT - NOT A REAL LISTING | ${studioBrand} | ${dateStr}`
    : `${studioBrand} | Prepared by ${toPdfSafeAscii(params.contactName || params.contactEmail)} | ${dateStr}`;

  const annualRent = Number(params.expectedMonthlyRentUSD || 0) * 12;
  const budgetUSD = Number(params.budgetUSD || 0);
  const impliedGrossYield =
    budgetUSD > 0 && params.expectedMonthlyRentUSD > 0
      ? Number(((annualRent / budgetUSD) * 100).toFixed(2))
      : null;
  const pricePerSqM =
    params.areaSqM > 0 && budgetUSD > 0
      ? Math.round(budgetUSD / params.areaSqM)
      : null;

  const sections: InstitutionalPdfSection[] = [
    {
      heading: params.docType === 'listing' ? '1. PROPERTY OVERVIEW & CONCEPT BRIEF' : '1. EXECUTIVE INVESTMENT BRIEF',
      subtitle: `${toPdfSafeAscii(params.propertyType)} in ${toPdfSafeAscii(params.areaDistrict)}, ${toPdfSafeAscii(params.city)}, ${toPdfSafeAscii(params.country)}`,
      paragraphs: [redactPdfSecrets(toPdfSafeAscii(params.description))],
    },
    {
      heading: '2. PRICING, RENT & YIELD PROFILE',
      subtitle: toPdfSafeAscii(params.rentYieldBasisNote),
      keyValues: [
        { label: 'Asking / Concept Budget (USD)', value: `$${Math.round(budgetUSD).toLocaleString('en-US')}` },
        { label: 'Indicative Price / m2', value: pricePerSqM ? `$${pricePerSqM.toLocaleString('en-US')} / m2` : 'N/A' },
        ...(params.isRentYieldReliable && params.expectedMonthlyRentUSD > 0
          ? [
              { label: 'Indicative Monthly Rent (Unverified)', value: `$${Math.round(params.expectedMonthlyRentUSD).toLocaleString('en-US')}/mo` },
              { label: 'Indicative Gross Yield', value: `${impliedGrossYield ?? params.targetYieldPct}%` },
            ]
          : [{ label: 'Target Yield Objective', value: `${params.targetYieldPct}% (Target only)` }]),
      ],
    },
    ...(params.docType === 'memorandum'
      ? [
          {
            heading: '3. INVESTMENT HIGHLIGHTS & RISKS',
            paragraphs: [
              ...(params.investmentHighlights || []).map((h, i) => `${i + 1}. ${redactPdfSecrets(toPdfSafeAscii(h))}`),
              ...(params.riskNotes || []).map((r) => `- ${redactPdfSecrets(toPdfSafeAscii(r))}`),
            ],
          },
        ]
      : []),
    {
      heading: '4. DISCLAIMER',
      paragraphs: [
        `AI Disclaimer (EN): ${PDF_AI_DISCLAIMER_EN}`,
        'Not legal, tax, or investment advice.',
      ],
    },
  ];

  const pdfBytes = buildInstitutionalPdfDocument({
    docTitle: params.docType === 'listing' ? `${studioBrand} | PROPERTY LISTING` : `${studioBrand} | INVESTMENT MEMORANDUM`,
    docSubtitle: `${toPdfSafeAscii(params.title)} (${toPdfSafeAscii(params.city)}, ${toPdfSafeAscii(params.country)})`,
    watermark,
    footer: `${studioBrand} | ${dateTimeStr}`,
    virtualBanner,
    isWatermarked: Boolean(params.isWatermarked),
    branding: params.branding || null,
    utf8Disclaimers: [PDF_AI_DISCLAIMER_EN, PDF_AI_DISCLAIMER_AR],
    cover: {
      eyebrow: params.docType === 'listing' ? `${studioBrand} • PROPERTY LISTING DOSSIER` : `${studioBrand} • INVESTMENT MEMORANDUM`,
      title: toPdfSafeAscii(params.title),
      subtitle: `${toPdfSafeAscii(params.propertyType)} • ${toPdfSafeAscii(params.city)}, ${toPdfSafeAscii(params.country)}`,
      preparedFor: toPdfSafeAscii(params.targetAudience || 'Institutional Desk'),
      dateStr: dateTimeStr,
      highlights: [
        { label: 'Indicative Budget', value: `$${Math.round(budgetUSD).toLocaleString('en-US')}` },
        { label: 'Area & Layout', value: `${Math.round(params.areaSqM || 0)} m2 | ${params.bedrooms || 0}B/${params.bathrooms || 0}Ba` },
        { label: 'Finishing Tier', value: toPdfSafeAscii(params.finishing || 'Luxury') },
        { label: 'Target Yield', value: `${params.targetYieldPct}%` },
      ],
    },
    sections,
  });

  return { filename, pdfBytes };
}

export function buildServerWhiteGlovePdfBytes(params: {
  deliverable: any;
  userEmail: string;
}): { filename: string; pdfBytes: Uint8Array } {
  const { deliverable, userEmail } = params;
  const nowIso = new Date().toISOString();
  const dateObj = new Date(deliverable?.deliveredAt || Date.now());
  const dateStr = Number.isNaN(dateObj.getTime()) ? nowIso.slice(0, 10) : dateObj.toISOString().slice(0, 10);
  const safeName = sanitizePdfFilenameSegment(String(deliverable?.title || 'WhiteGlove'), 'WhiteGlove');
  const filename = `DARZONIQ-${safeName}-${dateStr}.pdf`;
  const ccy = String(deliverable?.currency || 'USD').toUpperCase();
  const combined = deliverable?.combined || deliverable?.combinedResults || {};
  const cleanEmail = redactPdfSecrets(toPdfSafeAscii(userEmail));

  const lines: string[] = [
    '=== SOVEREIGN WHITE-GLOVE CUSTOM UNDERWRITING DELIVERABLE ===',
    `Client Account: ${cleanEmail} (SOVEREIGN)`,
    `Delivered At: ${dateObj.toISOString()}`,
    `Combined Valuation: ${ccy} ${Number(combined.totalValuation ?? combined.totalValuationUSD ?? 0).toLocaleString('en-US')}`,
    `Combined Monthly Rent: ${ccy} ${Number(combined.totalMonthlyRent ?? combined.totalMonthlyRentUSD ?? 0).toLocaleString('en-US')}/mo`,
    '',
    '=== UNDERWRITTEN ASSETS ===',
  ];

  (deliverable?.properties || []).forEach((p: any, idx: number) => {
    const val = Number(p.valuation ?? p.priceUSD ?? 0);
    const rent = Number(p.monthlyRent ?? p.rentUSD ?? 0);
    const eq = Number(p.equityPct ?? p.downPaymentPct ?? 30);
    const rt = Number(p.ratePct ?? p.interestRatePct ?? 5.5);
    const opx = Number(p.opexPct ?? p.operatingExpensePct ?? 15);
    const vacPct = Number(p.vacancyPct ?? p.vacancyRatePct ?? 0);
    const uw = calculateUnderwriting({
      priceUSD: val,
      rentUSD: rent,
      downPaymentPct: eq,
      interestRatePct: rt,
      operatingExpensePct: opx,
      vacancyRatePct: vacPct,
    });
    const capDisplay = uw.capRate !== null ? `${uw.capRate.toFixed(2)}%` : `Not available: ${uw.capRateReason || 'Invalid inputs'}`;
    lines.push(`#${idx + 1}: ${redactPdfSecrets(toPdfSafeAscii(p.title || 'Asset'))} | Cap Rate: ${capDisplay}`);
  });

  lines.push('', '=== DISCLAIMER ===', PDF_AI_DISCLAIMER_EN);

  const pdfBytes = buildPdfDocument({
    title: 'DARZONIQ TERMINAL | White-Glove Institutional Portfolio',
    subtitle: redactPdfSecrets(toPdfSafeAscii(deliverable?.title || 'Custom Underwriting Dossier')),
    lines,
    watermark: `DARZONIQ SOVEREIGN WHITE-GLOVE | ${cleanEmail} | ${dateStr}`,
    footer: `Loomora Studios - DARZONIQ SOVEREIGN DESK | ${dateStr}`,
    utf8Disclaimers: [PDF_AI_DISCLAIMER_EN, PDF_AI_DISCLAIMER_AR],
  });

  return { filename, pdfBytes };
}


