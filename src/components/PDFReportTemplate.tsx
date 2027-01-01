import React from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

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

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFooterHtml(pageNum: number, totalPages: number): string {
  return `
    <div style="margin-top:auto;padding-top:10px;border-top:1.5px solid #D4AF37;font-size:9px;color:#333333;text-align:center;font-family:Arial,Helvetica,sans-serif;line-height:1.5;">
      <div style="font-weight:700;color:#111111;">DARZONIQ AI | loomorastudios@gmail.com | Page ${pageNum} of ${totalPages}</div>
      <div style="color:#555555;margin-top:2px;">indicative analysis, not financial advice</div>
    </div>
  `;
}

export function buildUnifiedPdfPagesHtml(data: UnifiedPdfData): {
  page1Html: string;
  page2Html: string;
} {
  const today = data.date || new Date().toISOString().slice(0, 10);
  const pdfTypeLabel = escapeHtml(data.pdfType || 'Analyze');
  const title = escapeHtml(data.title || `${data.city || 'Property'} Report`);
  const city = escapeHtml(data.city || 'N/A');
  const country = escapeHtml(data.country || 'International');
  const type = escapeHtml(data.type || 'Property Investment');
  const areaStr =
    data.area !== null && data.area !== undefined && String(data.area).trim() !== ''
      ? escapeHtml(`${data.area} sqm`)
      : 'N/A';
  const sizeStr =
    data.size !== null && data.size !== undefined && String(data.size).trim() !== ''
      ? escapeHtml(`${data.size}`)
      : areaStr;
  const priceStr = toEnMoney(data.price ?? null);

  const capStr = data.capRate !== null && data.capRate !== undefined && Number.isFinite(data.capRate)
    ? `${toEnNum(data.capRate, 2)}%`
    : 'N/A';
  const cocStr = data.cashOnCash !== null && data.cashOnCash !== undefined && Number.isFinite(data.cashOnCash)
    ? `${toEnNum(data.cashOnCash, 2)}%`
    : 'N/A';
  const roiStr = data.roi !== null && data.roi !== undefined && Number.isFinite(data.roi)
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
  const benchLabel = escapeHtml(data.benchmarkLabel || data.city || 'Market Benchmark');
  const confidence = data.confidenceLevel || 'Medium';
  const riskLabel = escapeHtml(data.riskLabel || 'Moderate Risk');
  const dscrStr =
    data.dscr !== null && data.dscr !== undefined && String(data.dscr).trim() !== ''
      ? `${escapeHtml(String(data.dscr))}x`
      : 'N/A';
  const ltvStr =
    data.ltvPct !== null && data.ltvPct !== undefined && Number.isFinite(data.ltvPct)
      ? `${toEnNum(data.ltvPct, 1)}%`
      : 'N/A';
  const riskSummary = escapeHtml(
    data.riskSummary ||
      `DSCR: ${dscrStr} | LTV: ${ltvStr}. Figures are modeled in USD using English numerals only.`
  );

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
  const barsHtml = flows
    .map((f) => {
      const hPct = Math.max(10, Math.round((Math.abs(f.value || 0) / maxAbs) * 100));
      const color = f.value < 0 ? '#B91C1C' : '#111111';
      return `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:130px;padding:0 4px;">
          <div style="font-size:9px;color:#111111;margin-bottom:4px;font-weight:700;">${toEnMoney(f.value)}</div>
          <div style="width:100%;max-width:52px;height:${hPct}%;background:${color};border-top:3px solid #D4AF37;border-radius:3px 3px 0 0;"></div>
          <div style="font-size:9px;color:#333333;margin-top:4px;font-weight:600;">Year ${f.year}</div>
        </div>
      `;
    })
    .join('');

  const pageStyle =
    'width:794px;height:1123px;padding:57px;box-sizing:border-box;background:#FFFFFF;color:#111111;font-family:Arial,Helvetica,sans-serif;display:flex;flex-direction:column;position:relative;overflow:hidden;';

  const rows: Array<[string, string]> =
    Array.isArray(data.tableRows) && data.tableRows.length > 0
      ? data.tableRows
      : [
          ['Report Module', pdfTypeLabel],
          ['Asset Title', title],
          ['City', city],
          ['Country', country],
          ['Area', areaStr],
          ['Type', type],
          ['Size', sizeStr],
          ['Price', priceStr],
          ['Date', today],
        ];

  const rowsHtml = rows
    .map(
      ([label, val], idx) => `
      <tr style="background:${idx % 2 === 0 ? '#FFFFFF' : '#F8F8F8'};">
        <td style="padding:12px 15px;border:1px solid #E2E2E2;font-weight:700;color:#111111;width:36%;font-size:12.5px;">${escapeHtml(label)}</td>
        <td style="padding:12px 15px;border:1px solid #E2E2E2;color:#111111;font-size:12.5px;">${escapeHtml(val)}</td>
      </tr>`
    )
    .join('');

  const extraNoticeHtml = data.extraNotice
    ? `<div style="margin-top:16px;padding:12px 14px;border:1px solid #D4AF37;background:#FFFDF5;color:#111111;font-size:11.5px;line-height:1.5;direction:rtl;text-align:right;">
        ${escapeHtml(data.extraNotice)}
       </div>`
    : '';

  const page1Html = `
    <div style="${pageStyle}">
      <div style="padding-bottom:14px;border-bottom:3px solid #D4AF37;margin-bottom:26px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;font-size:26px;font-weight:900;letter-spacing:1px;color:#111111;">
            <img src="/logo-main.png" alt="DARZONIQ" style="width:30px;height:30px;object-fit:contain;border-radius:5px;background:#000000;padding:2px;display:block;" />
            <span>DARZONIQ AI<span style="font-size:13px;color:#B8860B;vertical-align:super;margin-left:2px;">&#8482;</span></span>
          </div>
          <div style="font-size:11px;font-weight:700;color:#555555;letter-spacing:1px;">${today}</div>
        </div>
        <div style="margin-top:6px;font-size:13px;font-weight:700;letter-spacing:2px;color:#111111;text-transform:uppercase;">
          INSTITUTIONAL REPORT — ${pdfTypeLabel}
        </div>
      </div>

      <div style="margin-bottom:22px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:#B8860B;text-transform:uppercase;margin-bottom:6px;">
          Subject Asset / Portfolio
        </div>
        <h1 style="margin:0;font-size:27px;font-weight:800;color:#111111;line-height:1.25;">${title}</h1>
        <div style="margin-top:6px;font-size:13px;color:#444444;">
          ${city}, ${country} &nbsp;|&nbsp; ${type} &nbsp;|&nbsp; ${priceStr}
        </div>
      </div>

      <div>
        <div style="font-size:12px;font-weight:700;letter-spacing:1.2px;color:#111111;text-transform:uppercase;margin-bottom:10px;border-left:4px solid #D4AF37;padding-left:10px;">
          Key Specifications &amp; Summary
        </div>
        <table style="width:100%;border-collapse:collapse;">
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      ${extraNoticeHtml}

      ${buildFooterHtml(1, 2)}
    </div>
  `;

  const page2Html = `
    <div style="${pageStyle}">
      <div style="padding-bottom:10px;border-bottom:2.5px solid #D4AF37;margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;">
        <div style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:900;color:#111111;">
          <img src="/logo-main.png" alt="DARZONIQ" style="width:20px;height:20px;object-fit:contain;border-radius:4px;background:#000000;padding:1.5px;display:block;" />
          <span>DARZONIQ AI<span style="font-size:10px;color:#B8860B;vertical-align:super;margin-left:1px;">&#8482;</span></span>
          <span style="font-size:11px;font-weight:700;color:#444444;margin-left:6px;letter-spacing:1px;">INSTITUTIONAL REPORT — METRICS &amp; METHODOLOGY</span>
        </div>
        <div style="font-size:11px;color:#333333;font-weight:700;">${city}</div>
      </div>

      <!-- 4 KPI Cards in ONE row -->
      <div style="display:flex;flex-direction:row;gap:10px;margin-bottom:12px;">
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:12px;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;">Cap Rate</div>
          <div style="font-size:19px;font-weight:800;color:#111111;margin-top:5px;">${capStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:12px;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;">Cash-on-Cash</div>
          <div style="font-size:19px;font-weight:800;color:#111111;margin-top:5px;">${cocStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:12px;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;">ROI</div>
          <div style="font-size:19px;font-weight:800;color:#111111;margin-top:5px;">${roiStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:12px;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;">Price Estimate</div>
          <div style="font-size:17px;font-weight:800;color:#111111;margin-top:5px;">${estStr}</div>
        </div>
      </div>

      <!-- Monthly & Annual Rent -->
      <div style="display:flex;flex-direction:row;gap:12px;margin-bottom:18px;">
        <div style="flex:1;border:1px solid #D8D8D8;background:#FAFAFA;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:#444444;text-transform:uppercase;">Monthly Rent</span>
          <span style="font-size:16px;font-weight:800;color:#111111;">${toEnMoney(monthlyRentVal)}</span>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;background:#FAFAFA;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:#444444;text-transform:uppercase;">Annual Rent</span>
          <span style="font-size:16px;font-weight:800;color:#111111;">${toEnMoney(annualRentVal)}</span>
        </div>
      </div>

      <!-- Simple Div Bar Chart -->
      <div style="border:1px solid #D8D8D8;padding:14px;margin-bottom:16px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#111111;text-transform:uppercase;margin-bottom:10px;">
          Projected Cash Flow (USD)
        </div>
        <div style="display:flex;flex-direction:row;align-items:flex-end;border-bottom:1px solid #111111;padding-bottom:4px;gap:6px;">
          ${barsHtml}
        </div>
      </div>

      <!-- BENCHMARK & RISK -->
      <div style="display:flex;flex-direction:row;gap:12px;margin-bottom:16px;">
        <div style="flex:1;border:1px solid #D8D8D8;border-left:4px solid #D4AF37;padding:12px;background:#FAFAFA;">
          <div style="font-size:10.5px;font-weight:800;color:#111111;text-transform:uppercase;margin-bottom:6px;">BENCHMARK</div>
          <div style="font-size:12px;color:#111111;"><strong>Market:</strong> ${benchLabel}</div>
          <div style="font-size:12px;color:#111111;margin-top:3px;"><strong>Avg. Yield:</strong> ${benchYield}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-left:4px solid #111111;padding:12px;background:#FFFFFF;">
          <div style="font-size:10.5px;font-weight:800;color:#111111;text-transform:uppercase;margin-bottom:6px;">RISK SUMMARY (${riskLabel})</div>
          <div style="font-size:11.5px;color:#333333;line-height:1.45;">${riskSummary}</div>
        </div>
      </div>

      <!-- Required Sources & Methodology Section (EN default) -->
      <div style="border:1px solid #D4AF37;background:#FFFDF7;padding:14px 16px;text-align:left;line-height:1.65;margin-bottom:10px;">
        <div style="font-size:12px;font-weight:800;color:#111111;margin-bottom:4px;text-transform:uppercase;letter-spacing:0.6px;">Data Sources &amp; Methodology</div>
        <div style="font-size:11px;color:#222222;">General market reports / Numbeo / Global Property Guide</div>
        <div style="font-size:11px;color:#222222;">Updated: ${today}</div>
        <div style="font-size:11px;color:#222222;">Confidence: ${confidence}</div>
        <div style="font-size:11px;color:#444444;font-weight:700;">Indicative analysis, not financial advice</div>
      </div>

      ${extraNoticeHtml}

      ${buildFooterHtml(2, 2)}
    </div>
  `;

  return { page1Html, page2Html };
}

export async function downloadUnifiedPDF(data: UnifiedPdfData): Promise<string> {
  const today = data.date || new Date().toISOString().slice(0, 10);
  const filename = `DARZONIQ-${sanitizeFilePart(data.pdfType)}-${sanitizeFilePart(data.city)}-${today}.pdf`;

  const { page1Html, page2Html } = buildUnifiedPdfPagesHtml(data);

  const captureRoot = document.createElement('div');
  captureRoot.id = 'pdf-report-capture';
  captureRoot.style.position = 'fixed';
  captureRoot.style.left = '-10000px';
  captureRoot.style.top = '0';
  captureRoot.style.width = '794px';
  captureRoot.style.background = '#FFFFFF';
  captureRoot.style.zIndex = '-1';
  captureRoot.innerHTML = `<div id="pdf-unified-p1">${page1Html}</div><div id="pdf-unified-p2">${page2Html}</div>`;
  document.body.appendChild(captureRoot);

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const imgs = Array.from(captureRoot.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const timer = window.setTimeout(resolve, 1500);
            img.onload = () => {
              window.clearTimeout(timer);
              resolve();
            };
            img.onerror = () => {
              window.clearTimeout(timer);
              resolve();
            };
          })
      )
    );

    const p1El = captureRoot.querySelector('#pdf-unified-p1 > div') as HTMLElement;
    const p2El = captureRoot.querySelector('#pdf-unified-p2 > div') as HTMLElement;

    const canvas1 = await html2canvas(p1El, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
    });
    pdf.addImage(canvas1.toDataURL('image/png'), 'PNG', 0, 0, 210, 297, undefined, 'FAST');

    pdf.addPage('a4', 'portrait');
    const canvas2 = await html2canvas(p2El, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
    });
    pdf.addImage(canvas2.toDataURL('image/png'), 'PNG', 0, 0, 210, 297, undefined, 'FAST');

    pdf.save(filename);
    return filename;
  } finally {
    if (captureRoot.parentNode) {
      captureRoot.parentNode.removeChild(captureRoot);
    }
  }
}

export const PDFReportTemplate: React.FC<{ data: UnifiedPdfData }> = ({ data }) => {
  const { page1Html, page2Html } = buildUnifiedPdfPagesHtml(data);
  return (
    <div id="pdf-report" className="hidden" aria-hidden="true">
      {/* Shared hidden template markup kept off-DOM display until html2canvas capture */}
      <div data-pdf-pages="2" data-pdf-type={data.pdfType} data-has-p1={Boolean(page1Html)} data-has-p2={Boolean(page2Html)} />
    </div>
  );
};
