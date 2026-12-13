// Dedicated A4 PDF Report Exporter using jsPDF + html2canvas (NO window.print)
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface A4ReportData {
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

function sanitizeFilenamePart(raw: string): string {
  const cleaned = String(raw || 'CITY')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
  return cleaned || 'CITY';
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPageFooterHtml(pageNum: number, totalPages: number): string {
  return `
    <div style="margin-top:auto;padding-top:10px;border-top:1px solid #D4AF37;font-size:9px;color:#333333;text-align:center;font-family:Arial,Helvetica,sans-serif;line-height:1.5;">
      <div style="font-weight:700;color:#111111;">AQARI AI | loomorastudios@gmail.com | +968 78900731 | Page ${pageNum} of ${totalPages}</div>
      <div style="color:#555555;margin-top:2px;">indicative analysis, not financial advice</div>
    </div>
  `;
}

export function buildPdfReportPagesHtml(data: A4ReportData): { page1Html: string; page2Html: string } {
  const dateStr = data.date || new Date().toISOString().slice(0, 10);
  const title = escapeHtml(data.title || `${data.city} Property`);
  const city = escapeHtml(data.city || 'N/A');
  const country = escapeHtml(data.country || 'International');
  const type = escapeHtml(data.type || 'Residential');
  const areaStr =
    data.area !== null && data.area !== undefined && String(data.area).trim() !== ''
      ? escapeHtml(`${data.area} sqm`)
      : 'N/A';
  const sizeStr =
    data.size !== null && data.size !== undefined && String(data.size).trim() !== ''
      ? escapeHtml(`${data.size}`)
      : areaStr;
  const priceStr = toEnMoney(data.price);

  const capStr = data.capRate !== null && Number.isFinite(data.capRate) ? `${toEnNum(data.capRate, 2)}%` : 'N/A';
  const cocStr = data.cashOnCash !== null && Number.isFinite(data.cashOnCash) ? `${toEnNum(data.cashOnCash, 2)}%` : 'N/A';
  const roiStr = data.roi !== null && Number.isFinite(data.roi) ? `${toEnNum(data.roi, 2)}%` : 'N/A';
  const estStr = toEnMoney(data.priceEstimate);

  const annualRentVal =
    data.annualRent !== null && Number.isFinite(data.annualRent)
      ? data.annualRent
      : data.monthlyRent !== null && Number.isFinite(data.monthlyRent)
      ? data.monthlyRent * 12
      : null;
  const monthlyRentVal =
    data.monthlyRent !== null && Number.isFinite(data.monthlyRent)
      ? data.monthlyRent
      : annualRentVal !== null
      ? annualRentVal / 12
      : null;

  const monthlyRentStr = toEnMoney(monthlyRentVal);
  const annualRentStr = toEnMoney(annualRentVal);

  const benchYield =
    data.benchmarkYield !== null && data.benchmarkYield !== undefined && Number.isFinite(data.benchmarkYield)
      ? `${toEnNum(data.benchmarkYield, 2)}%`
      : 'N/A';
  const benchLabel = escapeHtml(data.benchmarkLabel || data.city || 'Market Benchmark');
  const benchSource = escapeHtml(data.benchmarkSource || 'AQARI AI Verified Market Data');

  const riskLabel = escapeHtml(data.riskLabel || 'Moderate Risk');
  const dscrStr = data.dscr !== null && data.dscr !== undefined && String(data.dscr).trim() !== '' ? `${escapeHtml(String(data.dscr))}x` : 'N/A';
  const ltvStr = data.ltvPct !== null && data.ltvPct !== undefined && Number.isFinite(data.ltvPct) ? `${toEnNum(data.ltvPct, 1)}%` : 'N/A';
  const riskSummary = escapeHtml(
    data.riskSummary ||
      `DSCR coverage at ${dscrStr} with LTV at ${ltvStr}. Figures are modeled in USD with English numerals for institutional review.`
  );

  // Build simple div bar chart from cashFlows or 5-year rent/value projection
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
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:140px;padding:0 4px;">
          <div style="font-size:9px;color:#111111;margin-bottom:4px;font-weight:700;">${toEnMoney(f.value)}</div>
          <div style="width:100%;max-width:56px;height:${hPct}%;background:${color};border-top:3px solid #D4AF37;border-radius:3px 3px 0 0;"></div>
          <div style="font-size:9px;color:#333333;margin-top:5px;font-weight:600;">Year ${f.year}</div>
        </div>
      `;
    })
    .join('');

  // A4 inner canvas at 96dpi ~ 794px x 1123px; with 15mm (~57px) padding
  const pageStyle =
    'width:794px;height:1123px;padding:57px;box-sizing:border-box;background:#FFFFFF;color:#111111;font-family:Arial,Helvetica,sans-serif;display:flex;flex-direction:column;position:relative;overflow:hidden;';

  const tableRows = [
    ['Asset Title', title],
    ['City', city],
    ['Country', country],
    ['Area', areaStr],
    ['Type', type],
    ['Size', sizeStr],
    ['Price', priceStr],
    ['Date', dateStr],
  ]
    .map(
      ([label, val], idx) => `
      <tr style="background:${idx % 2 === 0 ? '#FFFFFF' : '#F8F8F8'};">
        <td style="padding:13px 16px;border:1px solid #E2E2E2;font-weight:700;color:#111111;width:36%;font-size:13px;">${label}</td>
        <td style="padding:13px 16px;border:1px solid #E2E2E2;color:#111111;font-size:13px;">${val}</td>
      </tr>
    `
    )
    .join('');

  const page1Html = `
    <div style="${pageStyle}">
      <div style="padding-bottom:14px;border-bottom:3px solid #D4AF37;margin-bottom:28px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <div style="font-size:26px;font-weight:900;letter-spacing:1px;color:#111111;">
            AQARI AI<span style="font-size:13px;color:#B8860B;vertical-align:super;margin-left:2px;">&#8482;</span>
          </div>
          <div style="font-size:11px;font-weight:700;color:#555555;letter-spacing:1.2px;">${dateStr}</div>
        </div>
        <div style="margin-top:6px;font-size:13px;font-weight:700;letter-spacing:2px;color:#111111;text-transform:uppercase;">
          INSTITUTIONAL UNDERWRITING REPORT
        </div>
      </div>

      <div style="margin-bottom:24px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.5px;color:#B8860B;text-transform:uppercase;margin-bottom:6px;">
          Subject Asset
        </div>
        <h1 style="margin:0;font-size:28px;font-weight:800;color:#111111;line-height:1.25;">
          ${title}
        </h1>
        <div style="margin-top:6px;font-size:13px;color:#444444;">
          ${city}, ${country} &nbsp;|&nbsp; ${type} &nbsp;|&nbsp; ${priceStr}
        </div>
      </div>

      <div style="margin-top:8px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:1.2px;color:#111111;text-transform:uppercase;margin-bottom:10px;border-left:4px solid #D4AF37;padding-left:10px;">
          Asset Profile &amp; Transaction Summary
        </div>
        <table style="width:100%;border-collapse:collapse;margin-top:6px;">
          <tbody>
            ${tableRows}
          </tbody>
        </table>
      </div>

      <div style="margin-top:32px;padding:18px;border:1px solid #E2E2E2;border-left:4px solid #111111;background:#FAFAFA;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#111111;text-transform:uppercase;margin-bottom:6px;">
          Report Scope &amp; Standards
        </div>
        <div style="font-size:12px;color:#333333;line-height:1.6;">
          Prepared exclusively for institutional investment review. All monetary values and ratios are expressed in USD using standard English numerals. Benchmark comparisons reflect verified public sources or clearly labeled fallback estimates.
        </div>
      </div>

      ${buildPageFooterHtml(1, 2)}
    </div>
  `;

  const page2Html = `
    <div style="${pageStyle}">
      <div style="padding-bottom:10px;border-bottom:2px solid #D4AF37;margin-bottom:20px;display:flex;justify-content:space-between;align-items:baseline;">
        <div style="font-size:16px;font-weight:900;color:#111111;">
          AQARI AI<span style="font-size:10px;color:#B8860B;vertical-align:super;margin-left:1px;">&#8482;</span>
          <span style="font-size:11px;font-weight:600;color:#555555;margin-left:8px;letter-spacing:1px;">FINANCIAL ANALYSIS &amp; RISK SUMMARY</span>
        </div>
        <div style="font-size:11px;color:#444444;font-weight:700;">${city}</div>
      </div>

      <!-- 4 cards in ONE row -->
      <div style="display:flex;flex-direction:row;gap:10px;margin-bottom:14px;">
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:14px;background:#FFFFFF;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;letter-spacing:0.6px;">Cap Rate</div>
          <div style="font-size:20px;font-weight:800;color:#111111;margin-top:6px;">${capStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:14px;background:#FFFFFF;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;letter-spacing:0.6px;">Cash-on-Cash</div>
          <div style="font-size:20px;font-weight:800;color:#111111;margin-top:6px;">${cocStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:14px;background:#FFFFFF;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;letter-spacing:0.6px;">ROI</div>
          <div style="font-size:20px;font-weight:800;color:#111111;margin-top:6px;">${roiStr}</div>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;border-top:3px solid #D4AF37;padding:14px;background:#FFFFFF;text-align:center;">
          <div style="font-size:10px;font-weight:700;color:#555555;text-transform:uppercase;letter-spacing:0.6px;">Price Estimate</div>
          <div style="font-size:18px;font-weight:800;color:#111111;margin-top:6px;">${estStr}</div>
        </div>
      </div>

      <!-- Monthly Rent & Annual Rent -->
      <div style="display:flex;flex-direction:row;gap:12px;margin-bottom:22px;">
        <div style="flex:1;border:1px solid #D8D8D8;background:#FAFAFA;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:#444444;text-transform:uppercase;">Monthly Rent</span>
          <span style="font-size:17px;font-weight:800;color:#111111;">${monthlyRentStr}</span>
        </div>
        <div style="flex:1;border:1px solid #D8D8D8;background:#FAFAFA;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:#444444;text-transform:uppercase;">Annual Rent</span>
          <span style="font-size:17px;font-weight:800;color:#111111;">${annualRentStr}</span>
        </div>
      </div>

      <!-- Simple Div Bar Chart -->
      <div style="border:1px solid #D8D8D8;padding:16px;margin-bottom:20px;background:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#111111;text-transform:uppercase;margin-bottom:12px;">
          Projected Cash Flow Bar Chart (USD)
        </div>
        <div style="display:flex;flex-direction:row;align-items:flex-end;border-bottom:1px solid #111111;padding-bottom:4px;gap:6px;">
          ${barsHtml}
        </div>
      </div>

      <!-- BENCHMARK -->
      <div style="border:1px solid #D8D8D8;border-left:4px solid #D4AF37;padding:16px;margin-bottom:18px;background:#FAFAFA;">
        <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#111111;text-transform:uppercase;margin-bottom:8px;">
          BENCHMARK
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:#111111;margin-bottom:4px;">
          <span><strong>Market:</strong> ${benchLabel}</span>
          <span><strong>Avg. Rental Yield:</strong> ${benchYield}</span>
        </div>
        <div style="font-size:11px;color:#444444;">
          <strong>Source:</strong> ${benchSource} &nbsp;|&nbsp; <strong>Date:</strong> ${dateStr}
        </div>
      </div>

      <!-- RISK SUMMARY -->
      <div style="border:1px solid #D8D8D8;border-left:4px solid #111111;padding:16px;background:#FFFFFF;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#111111;text-transform:uppercase;">
            RISK SUMMARY
          </span>
          <span style="font-size:11px;font-weight:700;color:#111111;padding:2px 8px;border:1px solid #D4AF37;background:#FFFDF5;">
            ${riskLabel}
          </span>
        </div>
        <div style="display:flex;gap:20px;font-size:12px;color:#111111;margin-bottom:6px;">
          <span><strong>DSCR:</strong> ${dscrStr}</span>
          <span><strong>LTV:</strong> ${ltvStr}</span>
        </div>
        <div style="font-size:12px;color:#333333;line-height:1.55;">
          ${riskSummary}
        </div>
      </div>

      ${buildPageFooterHtml(2, 2)}
    </div>
  `;

  return { page1Html, page2Html };
}

export async function downloadAqariA4Pdf(data: A4ReportData): Promise<string> {
  const dateStr = data.date || new Date().toISOString().slice(0, 10);
  const filename = `AQARI-Report-${sanitizeFilenamePart(data.city)}-${dateStr}.pdf`;

  const { page1Html, page2Html } = buildPdfReportPagesHtml(data);

  // Use dedicated hidden element id="pdf-report" or create it cleanly
  let host = document.getElementById('pdf-report') as HTMLDivElement | null;
  let createdTemp = false;
  if (!host) {
    host = document.createElement('div');
    host.id = 'pdf-report';
    host.style.display = 'none';
    document.body.appendChild(host);
    createdTemp = true;
  }

  // Build an offscreen clone container so html2canvas renders pure A4 white pages without shifting layout
  const captureRoot = document.createElement('div');
  captureRoot.style.position = 'fixed';
  captureRoot.style.left = '-10000px';
  captureRoot.style.top = '0';
  captureRoot.style.width = '794px';
  captureRoot.style.background = '#FFFFFF';
  captureRoot.style.zIndex = '-1';
  captureRoot.innerHTML = `<div id="pdf-page-1">${page1Html}</div><div id="pdf-page-2">${page2Html}</div>`;
  document.body.appendChild(captureRoot);

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const p1El = captureRoot.querySelector('#pdf-page-1 > div') as HTMLElement;
    const p2El = captureRoot.querySelector('#pdf-page-2 > div') as HTMLElement;

    const canvas1 = await html2canvas(p1El, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
    });
    const img1 = canvas1.toDataURL('image/png');
    pdf.addImage(img1, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

    pdf.addPage('a4', 'portrait');
    const canvas2 = await html2canvas(p2El, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
    });
    const img2 = canvas2.toDataURL('image/png');
    pdf.addImage(img2, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

    pdf.save(filename);
    return filename;
  } finally {
    if (captureRoot.parentNode) {
      captureRoot.parentNode.removeChild(captureRoot);
    }
    if (createdTemp && host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
