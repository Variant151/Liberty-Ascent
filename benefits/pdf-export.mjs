/**
 * Client-Side Polished PDF Generator for Liberty Ascent (Screener & Cliff Calculator).
 * Powered by the bundled first-party vendor/pdf-lib.min.js engine (zero external CDN,
 * works 100% offline and on static Cloudflare Pages deployments).
 */

function sanitizePdfText(str) {
  return String(str ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapLines(text, font, size, maxWidth) {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const pdfFmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const pdfFmtSigned = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v === 0) return '$0';
  return `${v > 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US')}`;
};

function getPdfLib() {
  if (typeof globalThis !== 'undefined' && globalThis.PDFLib) return globalThis.PDFLib;
  if (typeof window !== 'undefined' && window.PDFLib) return window.PDFLib;
  return null;
}

function triggerPdfDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function createBrandedDoc(title, subtitle) {
  const PDFLib = getPdfLib();
  if (!PDFLib) throw new Error('PDFLib engine is not loaded.');
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const fontBody = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontSerif = await doc.embedFont(StandardFonts.TimesRomanBold);

  const colors = {
    navy: rgb(23 / 255, 62 / 255, 53 / 255),
    navyDeep: rgb(16 / 255, 43 / 255, 38 / 255),
    rust: rgb(135 / 255, 71 / 255, 37 / 255),
    gold: rgb(241 / 255, 201 / 255, 158 / 255),
    sage: rgb(232 / 255, 239 / 255, 231 / 255),
    cream: rgb(248 / 255, 247 / 255, 241 / 255),
    line: rgb(212 / 255, 218 / 255, 210 / 255),
    ink: rgb(32 / 255, 59 / 255, 53 / 255),
    muted: rgb(89 / 255, 108 / 255, 99 / 255),
    white: rgb(1, 1, 1),
  };

  const PAGE_W = 612;
  const PAGE_H = 792;
  const M = 42;
  const CW = PAGE_W - M * 2;

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H;

  // Branded Header Banner
  const headerH = 74;
  page.drawRectangle({ x: 0, y: PAGE_H - headerH, width: PAGE_W, height: headerH, color: colors.navyDeep });
  page.drawRectangle({ x: 0, y: PAGE_H - headerH, width: PAGE_W, height: 3, color: colors.gold });
  page.drawText('LIBERTY ASCENT  |  CONNECTICUT 2026-2027', {
    x: M, y: PAGE_H - 22, size: 8.5, font: fontBold, color: colors.gold,
  });
  page.drawText(sanitizePdfText(title), {
    x: M, y: PAGE_H - 44, size: 17, font: fontSerif, color: colors.white,
  });
  page.drawText(sanitizePdfText(subtitle), {
    x: M, y: PAGE_H - 60, size: 9, font: fontBody, color: rgb(0.86, 0.91, 0.88),
  });
  y = PAGE_H - headerH - 18;

  const addFooter = (pg, num) => {
    pg.drawLine({ start: { x: M, y: 36 }, end: { x: PAGE_W - M, y: 36 }, thickness: 0.6, color: colors.line });
    pg.drawText(
      'Liberty Ascent Connecticut Platform (2026-2027 rules, refreshed Dec 3, 2026). Estimates are educational; agencies determine final eligibility.',
      { x: M, y: 23, size: 7.5, font: fontBody, color: colors.muted },
    );
    pg.drawText(`Page ${num}`, { x: PAGE_W - M - 30, y: 23, size: 7.5, font: fontBold, color: colors.muted });
  };

  let pageNum = 1;
  addFooter(page, pageNum);

  const ensureSpace = (needed) => {
    if (y - needed < 54) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      pageNum += 1;
      y = PAGE_H - 46;
      addFooter(page, pageNum);
    }
  };

  const drawSectionHeading = (label) => {
    ensureSpace(26);
    page.drawText(sanitizePdfText(label), { x: M, y, size: 12, font: fontSerif, color: colors.navyDeep });
    y -= 5;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE_W - M, y }, thickness: 1, color: colors.gold });
    y -= 14;
  };

  const drawKpiRow = (items) => {
    ensureSpace(54);
    const gap = 8;
    const cardW = (CW - gap * (items.length - 1)) / items.length;
    const cardH = 46;
    items.forEach((item, idx) => {
      const cx = M + idx * (cardW + gap);
      page.drawRectangle({
        x: cx, y: y - cardH, width: cardW, height: cardH,
        color: item.accent ? colors.sage : colors.cream,
        borderColor: colors.line, borderWidth: 0.75,
      });
      page.drawText(sanitizePdfText(item.label).toUpperCase(), {
        x: cx + 8, y: y - 13, size: 7, font: fontBold, color: colors.muted,
      });
      page.drawText(sanitizePdfText(item.value), {
        x: cx + 8, y: y - 28, size: 12, font: fontBold, color: item.warn ? colors.rust : colors.navyDeep,
      });
      if (item.sub) {
        page.drawText(sanitizePdfText(item.sub).slice(0, 32), {
          x: cx + 8, y: y - 40, size: 7.2, font: fontBody, color: colors.muted,
        });
      }
    });
    y -= cardH + 16;
  };

  const drawParagraph = (text, opts = {}) => {
    const size = opts.size ?? 9;
    const font = opts.bold ? fontBold : fontBody;
    const color = opts.color ?? colors.ink;
    const indent = opts.indent ?? 0;
    const lines = wrapLines(text, font, size, CW - indent);
    ensureSpace(lines.length * (size + 3.5) + 4);
    for (const ln of lines) {
      page.drawText(ln, { x: M + indent, y, size, font, color });
      y -= size + 3.5;
    }
    y -= opts.gap ?? 3;
  };

  const drawProgramCard = (titleStr, statusStr, amountStr, detailLines = []) => {
    const allWrapped = detailLines.flatMap((d) => wrapLines(d, fontBody, 8.3, CW - 20));
    const h = 30 + allWrapped.length * 11.2 + 8;
    ensureSpace(h + 8);
    page.drawRectangle({
      x: M, y: y - h, width: CW, height: h,
      color: colors.cream, borderColor: colors.line, borderWidth: 0.75,
    });
    page.drawRectangle({ x: M, y: y - h, width: 3.5, height: h, color: colors.navy });
    page.drawText(sanitizePdfText(titleStr), { x: M + 10, y: y - 15, size: 10, font: fontBold, color: colors.navyDeep });
    if (amountStr) {
      const aw = fontBold.widthOfTextAtSize(sanitizePdfText(amountStr), 9.5);
      page.drawText(sanitizePdfText(amountStr), { x: M + CW - aw - 10, y: y - 15, size: 9.5, font: fontBold, color: colors.rust });
    }
    if (statusStr) {
      page.drawText(sanitizePdfText(statusStr), { x: M + 10, y: y - 26, size: 8, font: fontBold, color: colors.muted });
    }
    let dy = y - 38;
    for (const ln of allWrapped) {
      page.drawText(ln, { x: M + 10, y: dy, size: 8.3, font: fontBody, color: colors.ink });
      dy -= 11.2;
    }
    y -= h + 8;
  };

  return { doc, drawSectionHeading, drawKpiRow, drawParagraph, drawProgramCard, colors };
}

export async function generateScreenerPdfBytes({ rows = [], calculation = null, urgent = [], notice = false, mode = 'quick' }) {
  const today = new Date().toISOString().slice(0, 10);
  const builder = await createBrandedDoc(
    'Connecticut Benefits Assessment Report',
    `Generated ${today}  |  Assessment depth: ${mode}  |  2026-2027 Connecticut Policy Rules`,
  );

  if (calculation) {
    builder.drawSectionHeading('2026-2027 Household Snapshot');
    builder.drawKpiRow([
      { label: 'Annual Gross Income', value: pdfFmtUsd(calculation.annual_gross_income), sub: `${calculation.pct_fpl}% FPL / ${calculation.pct_smi}% CT SMI` },
      { label: 'Est. Annual Benefits', value: `${pdfFmtUsd(calculation.total_benefits_annual)}/yr`, sub: `${pdfFmtUsd(calculation.total_benefits_monthly)}/mo`, accent: true },
      { label: 'Est. Annual Taxes', value: pdfFmtUsd(calculation.estimated_taxes_annual), sub: 'FICA + Fed + CT est.' },
      { label: 'Est. Net Resources', value: `${pdfFmtUsd(calculation.net_resources_annual)}/yr`, sub: `${pdfFmtUsd(calculation.net_resources_monthly)}/mo`, accent: true },
    ]);
  }

  if (urgent.length) {
    builder.drawSectionHeading('Immediate Help Resources');
    for (const item of urgent) {
      builder.drawParagraph(`* ${item.label}: ${item.url}`, { bold: true, color: builder.colors.rust });
    }
  }

  if (notice) {
    builder.drawSectionHeading('Notice & Appeal Reminder');
    builder.drawParagraph('Keep a copy of your agency notice and follow the deadlines printed on it. Contact the issuing office or Connecticut Legal Services (https://ctlegal.org/get-help/) promptly if anything is unclear.');
  }

  const relevant = rows.filter((r) => r.interested);
  const displayRows = relevant.length ? relevant : rows;
  builder.drawSectionHeading('Recommended Connecticut Programs & Referrals');
  for (const row of displayRows) {
    const cr = row.calcResult;
    const amt = cr
      ? (cr.annual_value > 0 ? `${pdfFmtUsd(cr.monthly_value)}/mo (${pdfFmtUsd(cr.annual_value)}/yr)` : '$0 estimated')
      : row.statusText;
    const statusLine = cr ? `${cr.tier_label} (${cr.percent_of_metric}% ${cr.metric_name})` : row.statusText;
    const details = [];
    if (row.matchesText?.length) details.push(...row.matchesText);
    if (row.missing?.length) details.push(`Still to confirm: ${row.missing.join('; ')}.`);
    if (row.documents) details.push(`What to prepare: ${row.documents}`);
    if (row.source) details.push(`Official link: ${row.source}`);
    builder.drawProgramCard(row.name, statusLine, amt, details);
  }

  return builder.doc.save();
}

export async function generateCalculatorPdfBytes({ profile, comparison, talkingPoints, scenarioLabel = 'Connecticut Benefits Cliff Summary' }) {
  const today = new Date().toISOString().slice(0, 10);
  const cur = comparison.current;
  const prop = comparison.proposed;
  const builder = await createBrandedDoc(
    'Connecticut Benefits Cliff & Eligibility Summary',
    `${scenarioLabel}  |  Generated ${today}  |  Household of ${cur.household_size} (${cur.pct_fpl}% FPL / ${cur.pct_smi}% CT SMI)`,
  );

  builder.drawSectionHeading('Income Change & Net Resource Impact');
  builder.drawKpiRow([
    { label: 'Current Net Resources', value: `${pdfFmtUsd(cur.net_resources_annual)}/yr`, sub: `Gross ${pdfFmtUsd(cur.annual_gross_income)} | Ben ${pdfFmtUsd(cur.total_benefits_annual)}` },
    { label: 'Proposed Net Resources', value: `${pdfFmtUsd(prop.net_resources_annual)}/yr`, sub: `Gross ${pdfFmtUsd(prop.annual_gross_income)} | Ben ${pdfFmtUsd(prop.total_benefits_annual)}` },
    { label: comparison.is_benefits_cliff ? 'Benefits Cliff Alert' : 'Net Annual Change', value: `${pdfFmtSigned(comparison.delta_net_annual)}/yr`, sub: `${pdfFmtSigned(comparison.delta_net_monthly)}/mo`, warn: comparison.is_benefits_cliff, accent: !comparison.is_benefits_cliff },
    { label: 'Effective Marginal Rate', value: `${comparison.effective_marginal_tax_rate_pct}%`, sub: `Pay change ${pdfFmtSigned(comparison.delta_gross_annual)}`, warn: comparison.effective_marginal_tax_rate_pct >= 70 },
  ]);

  builder.drawSectionHeading('2026-2027 Program-by-Program Breakdown');
  cur.programs.forEach((pr, idx) => {
    const pPr = prop.programs[idx];
    const delta = Math.round(pPr.annual_value - pr.annual_value);
    const amt = `${pdfFmtUsd(pr.monthly_value)}/mo (${pdfFmtUsd(pr.annual_value)}/yr) | Proposed: ${pdfFmtSigned(delta)}/yr`;
    builder.drawProgramCard(
      pr.name,
      `${pr.status.replace('_', ' ').toUpperCase()} | ${pr.tier_label}`,
      amt,
      [pr.notes, `Official source: ${pr.source_url}`],
    );
  });

  if (talkingPoints) {
    builder.drawSectionHeading('Personalized Agency Talking Points');
    builder.drawParagraph(`"${talkingPoints.opening_script}"`, { bold: false });
    for (const sec of talkingPoints.sections || []) {
      builder.drawParagraph(`${sec.agency} (${sec.phone})`, { bold: true, color: builder.colors.navyDeep, gap: 2 });
      for (const q of sec.questions || []) {
        builder.drawParagraph(`* ${q}`, { indent: 10, gap: 2 });
      }
    }
  }

  return builder.doc.save();
}

export async function downloadScreenerPdf(args) {
  const bytes = await generateScreenerPdfBytes(args);
  triggerPdfDownload(bytes, 'Liberty-Ascent-CT-Benefits-Assessment.pdf');
}

export async function downloadCalculatorPdf(args) {
  const bytes = await generateCalculatorPdfBytes(args);
  triggerPdfDownload(bytes, 'Liberty-Ascent-CT-Benefits-Cliff-Report.pdf');
}
