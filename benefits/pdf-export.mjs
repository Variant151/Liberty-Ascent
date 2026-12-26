/**
 * Official Client-Side PDF Generator for Liberty Ascent (Screener & Cliff Calculator).
 * Powered by the bundled first-party vendor/pdf-lib.min.js engine (zero external CDN,
 * works 100% offline, on any portable computer/VM, and on static Cloudflare Pages).
 *
 * Brand System: Liberty Ascent Official Brand Guide
 *   - Deep Forest (#102B26), Primary Forest (#173E35), Warm Gold (#F1C99E)
 *   - Terracotta Rust (#874725), Warm Cream (#F8F7F1), Paper White (#FFFEFA)
 *   - Soft Sage (#E8EFE7), Body Ink (#203B35), Muted (#596C63)
 */

import {
  AGENCY_DIRECTORY,
  getCtSmi,
  getFpl2026,
  sweepCliffCurve,
} from './ct-rules-engine.mjs';
import { CT_TOWNS } from './ct-towns.mjs';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2; // 540 pt

const REGION_LABELS = {
  eastern: 'Eastern CT',
  north_central: 'North Central CT',
  northwest: 'Northwest CT',
  south_central: 'South Central CT',
  southwest: 'Southwest CT',
};

const UTILITY_SHORT = {
  heat_cool: 'Pays Heat/Cool (SUA $1,010)',
  non_heat: 'Non-Heat Util. (LUA $445)',
  phone_only: 'Phone Only (TUA $37)',
  heat_in_rent: 'Heat Included in Rent',
};

const PROGRAM_AGENCIES = {
  husky_health: 'CT DSS / Access Health CT',
  snap: 'CT DSS (MyDSS.ct.gov)',
  care4kids: 'CT Care 4 Kids (OEC)',
  ceap: 'Local CAA / CT CEAP',
  wic: 'CT DPH WIC Office',
  eitc: 'IRS & CT DRS (Tax Return)',
};

const STATUS_BADGE = {
  eligible: { label: 'Eligible', bgKey: 'sage', fgKey: 'forest' },
  near_cliff: { label: 'Near Cliff', bgKey: 'rustSoft', fgKey: 'rust' },
  phase_out: { label: 'Phase-Out', bgKey: 'amberSoft', fgKey: 'amber' },
  ineligible: { label: 'Ineligible', bgKey: 'graySoft', fgKey: 'muted' },
  not_applicable: { label: 'N/A', bgKey: 'graySoft', fgKey: 'muted' },
};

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

function splitLongToken(token, font, size, maxWidth) {
  const chunks = [];
  let rest = token;
  while (rest.length > 0) {
    if (font.widthOfTextAtSize(rest, size) <= maxWidth) {
      chunks.push(rest);
      break;
    }
    let cut = rest.length - 1;
    while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) {
      cut -= 1;
    }
    // Prefer breaking cleanly after a slash, hyphen, or underscore when nearby
    const windowStart = Math.max(1, Math.floor(cut * 0.6));
    let niceCut = -1;
    for (let i = cut - 1; i >= windowStart; i -= 1) {
      if (rest[i] === '/' || rest[i] === '-' || rest[i] === '_') {
        niceCut = i + 1;
        break;
      }
    }
    const splitAt = niceCut > 0 ? niceCut : Math.max(1, cut);
    chunks.push(rest.slice(0, splitAt));
    rest = rest.slice(splitAt);
  }
  return chunks;
}

function wrapLines(text, font, size, maxWidth) {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const rawWords = clean.split(' ');
  const words = rawWords.flatMap((w) => (
    font.widthOfTextAtSize(w, size) <= maxWidth ? [w] : splitLongToken(w, font, size, maxWidth)
  ));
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

const fmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const fmtSigned = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v === 0) return '$0';
  return `${v > 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US')}`;
};

function shortTier(text, maxLen = 60) {
  const clean = sanitizePdfText(text).replace('Access Health CT (ACA Marketplace)', 'ACA Marketplace');
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 3).trimEnd()}...`;
}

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

function buildPalette(rgb) {
  return {
    forestDeep: rgb(16 / 255, 43 / 255, 38 / 255),
    forest: rgb(23 / 255, 62 / 255, 53 / 255),
    gold: rgb(241 / 255, 201 / 255, 158 / 255),
    goldDark: rgb(196 / 255, 146 / 255, 92 / 255),
    rust: rgb(135 / 255, 71 / 255, 37 / 255),
    rustSoft: rgb(253 / 255, 243 / 255, 238 / 255),
    amber: rgb(161 / 255, 98 / 255, 7 / 255),
    amberSoft: rgb(254 / 255, 249 / 255, 231 / 255),
    sage: rgb(232 / 255, 239 / 255, 231 / 255),
    cream: rgb(248 / 255, 247 / 255, 241 / 255),
    paper: rgb(255 / 255, 254 / 255, 250 / 255),
    graySoft: rgb(236 / 255, 239 / 255, 236 / 255),
    line: rgb(214 / 255, 220 / 255, 211 / 255),
    ink: rgb(32 / 255, 59 / 255, 53 / 255),
    muted: rgb(89 / 255, 108 / 255, 99 / 255),
    mintText: rgb(220 / 255, 233 / 255, 225 / 255),
    white: rgb(1, 1, 1),
  };
}

function drawEmblem(page, cx, cy, radius, colors) {
  page.drawCircle({
    x: cx,
    y: cy,
    size: radius,
    color: colors.forest,
    borderColor: colors.gold,
    borderWidth: 1.4,
  });
  // Vector twin mountain peaks + Connecticut River wave (scaled from 48x48 viewBox)
  const scale = (radius * 1.45) / 48;
  const ox = cx - 24 * scale;
  const oy = cy + 24 * scale;
  page.drawSvgPath('M4 35 L17 15 L24 25 L30 17 L44 35 Z', {
    x: ox,
    y: oy,
    scale,
    borderColor: colors.gold,
    borderWidth: 1.5,
  });
  page.drawSvgPath('M4 39 C12 34 17 44 25 39 C33 34 38 44 46 39', {
    x: ox,
    y: oy,
    scale,
    borderColor: colors.white,
    borderWidth: 1.4,
  });
}

function drawHeaderBand(page, { eyebrow, title, rightLines = [] }, fonts, colors) {
  const headerH = 68;
  page.drawRectangle({ x: 0, y: PAGE_H - headerH, width: PAGE_W, height: headerH, color: colors.forestDeep });
  page.drawRectangle({ x: 0, y: PAGE_H - headerH, width: PAGE_W, height: 3, color: colors.gold });

  drawEmblem(page, MARGIN + 17, PAGE_H - 33, 16.5, colors);
  const textX = MARGIN + 44;

  page.drawText(sanitizePdfText(eyebrow).toUpperCase(), {
    x: textX,
    y: PAGE_H - 22,
    size: 7.5,
    font: fonts.bold,
    color: colors.gold,
  });
  page.drawText(sanitizePdfText(title), {
    x: textX,
    y: PAGE_H - 43,
    size: 16.5,
    font: fonts.serif,
    color: colors.white,
  });

  let ry = PAGE_H - 22;
  for (const rl of rightLines.slice(0, 3)) {
    const clean = sanitizePdfText(rl);
    const w = fonts.body.widthOfTextAtSize(clean, 8.2);
    page.drawText(clean, {
      x: PAGE_W - MARGIN - w,
      y: ry,
      size: 8.2,
      font: fonts.body,
      color: colors.mintText,
    });
    ry -= 13;
  }

  return PAGE_H - headerH - 14;
}

function drawRightText(page, text, rightX, y, size, font, color) {
  const clean = sanitizePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

function drawPill(page, text, centerX, centerY, fonts, bgColor, fgColor) {
  const clean = sanitizePdfText(text);
  const size = 7.1;
  const tw = fonts.bold.widthOfTextAtSize(clean, size);
  const pw = tw + 11;
  const ph = 13;
  page.drawRectangle({
    x: centerX - pw / 2,
    y: centerY - ph / 2 + 1,
    width: pw,
    height: ph,
    color: bgColor,
    borderColor: fgColor,
    borderWidth: 0.4,
  });
  page.drawText(clean, {
    x: centerX - tw / 2,
    y: centerY - 2.3,
    size,
    font: fonts.bold,
    color: fgColor,
  });
}

function buildPersonalizedCallout(profile, comparison, singleIncome) {
  const cur = comparison.current;
  const prop = comparison.proposed;
  const eligibleNames = cur.programs
    .filter((pr) => pr.annual_value > 0)
    .map((pr) => pr.name.split(' (')[0]);

  if (singleIncome) {
    const progsStr = eligibleNames.length ? eligibleNames.slice(0, 4).join(', ') : 'none of the 6 core CT programs';
    return {
      tone: 'sage',
      title: 'What This Means for Your Household:',
      text:
        `At ${fmtUsd(cur.annual_gross_income)}/yr (${cur.pct_fpl}% FPL / ${cur.pct_smi}% CT SMI), ` +
        `your household of ${cur.household_size} appears eligible for ${progsStr}, ` +
        `totaling roughly ${fmtUsd(cur.total_benefits_monthly)}/mo (${fmtUsd(cur.total_benefits_annual)}/yr). ` +
        `Ask CT DSS to verify your rent/mortgage (${fmtUsd(profile.monthly_rent_mortgage)}/mo) and Oct 2026 CT utility allowance, ` +
        'and confirm Care 4 Kids or HUSKY redetermination protections.',
    };
  }

  const shifts = [...comparison.program_deltas]
    .filter((d) => Math.abs(d.delta_annual) >= 100)
    .sort((a, b) => Math.abs(b.delta_annual) - Math.abs(a.delta_annual))
    .slice(0, 2);
  const shiftStr = shifts.length
    ? shifts.map((d) => `${d.name.split(' (')[0]} (${fmtSigned(d.delta_annual)}/yr)`).join(' and ')
    : 'minor phase-outs';

  if (comparison.is_benefits_cliff) {
    return {
      tone: 'rust',
      title: 'Benefits Cliff Alert:',
      text:
        `A raise from ${fmtUsd(cur.annual_gross_income)} (${cur.pct_fpl}% FPL) to ` +
        `${fmtUsd(prop.annual_gross_income)} (${prop.pct_fpl}% FPL) triggers a net drop of ` +
        `${fmtSigned(comparison.delta_net_annual)}/yr (EMTR ${comparison.effective_marginal_tax_rate_pct}%), driven mainly by ${shiftStr}. ` +
        'Ask CT DSS about 12-month HUSKY Transitional Medical Assistance (TMA), pre-tax 401(k)/HSA MAGI deductions, and Care 4 Kids 85% SMI redetermination rules.',
    };
  }

  if (comparison.effective_marginal_tax_rate_pct >= 60) {
    return {
      tone: 'amber',
      title: 'High Benefit Phase-Out Watch:',
      text:
        `Moving from ${fmtUsd(cur.annual_gross_income)} to ${fmtUsd(prop.annual_gross_income)} adds ` +
        `${fmtSigned(comparison.delta_net_annual)}/yr in net resources, but ${comparison.effective_marginal_tax_rate_pct}% of the raise ` +
        `is absorbed by taxes and benefit adjustments (${shiftStr}). Ask about pre-tax MAGI deductions, Covered CT (138%-175% FPL), and SNAP shelter deductions.`,
    };
  }

  return {
    tone: 'sage',
    title: 'What This Means for Your Household:',
    text:
      `At ${fmtUsd(prop.annual_gross_income)}/yr (${prop.pct_fpl}% FPL / ${prop.pct_smi}% CT SMI), ` +
      `your household gains ${fmtSigned(comparison.delta_net_annual)}/yr (${fmtSigned(comparison.delta_net_monthly)}/mo) ` +
      `in net resources after taxes and program adjustments (${shiftStr}). Confirm reporting deadlines with each agency below.`,
  };
}

function buildDefaultChecklist(profile, comparison, singleIncome) {
  const curMap = Object.fromEntries(comparison.current.programs.map((pr) => [pr.key, pr]));
  const items = [
    `Photo ID and last 4 weeks of pay stubs${singleIncome ? '' : ' plus written raise or offer letter'}`,
  ];
  if ((curMap.snap?.annual_value || 0) > 0 || (curMap.ceap?.annual_value || 0) > 0) {
    items.push('Current lease/mortgage statement and recent heating or utility bill (CT SUA $1,010/mo)');
  }
  if ((curMap.care4kids?.annual_value || 0) > 0 || profile.uses_childcare) {
    items.push('Childcare provider license/rate sheet and parent work or school schedule');
  }
  if ((curMap.husky_health?.annual_value || 0) > 0) {
    items.push('Recent tax return or pay stub showing pre-tax 401(k)/HSA/IRA deductions for MAGI & TMA');
  }
  if (items.length < 4) {
    items.push('Birth certificates / SSN cards for household members and any recent CT DSS or Access Health CT notices');
  }
  return items.slice(0, 4);
}

function drawCliffCurveChart(page, x, topY, w, h, profile, comparison, singleIncome, fonts, colors) {
  const cur = comparison.current;
  const prop = comparison.proposed;
  page.drawRectangle({
    x,
    y: topY - h,
    width: w,
    height: h,
    color: colors.paper,
    borderColor: colors.line,
    borderWidth: 0.75,
  });

  page.drawText('NET RESOURCES VS. GROSS INCOME ($K)', {
    x: x + 10,
    y: topY - 14,
    size: 7.5,
    font: fonts.bold,
    color: colors.forestDeep,
  });

  const maxInc = Math.max(
    100000,
    Math.ceil((Math.max(cur.annual_gross_income, prop.annual_gross_income) + 20000) / 10000) * 10000,
  );
  const pts = sweepCliffCurve(profile, 0, maxInc, 2000);
  const maxVal = Math.max(...pts.map((pt) => Math.max(pt.net_resources, pt.gross_income)), 60000) * 1.15;

  const px = x + 36;
  const py = topY - h + 24;
  const pw = w - 48;
  const ph = h - 52;
  const toX = (inc) => px + (inc / maxInc) * pw;
  const toY = (val) => py + (Math.max(0, val) / maxVal) * ph;

  // Gridlines & Y labels
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const val = maxVal * frac;
    const yy = toY(val);
    page.drawLine({
      start: { x: px, y: yy },
      end: { x: px + pw, y: yy },
      thickness: frac === 0 ? 0.8 : 0.4,
      color: frac === 0 ? colors.muted : colors.line,
      dashArray: frac === 0 ? undefined : [2, 2],
    });
    drawRightText(page, `$${Math.round(val / 1000)}k`, px - 4, yy - 2.5, 6.8, fonts.body, colors.muted);
  }

  // X ticks
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const inc = maxInc * frac;
    const xx = toX(inc);
    const lbl = `$${Math.round(inc / 1000)}k`;
    const lw = fonts.body.widthOfTextAtSize(lbl, 6.8);
    const lx = frac === 1 ? xx - lw : (frac === 0 ? xx : xx - lw / 2);
    page.drawText(lbl, { x: lx, y: py - 10, size: 6.8, font: fonts.body, color: colors.muted });
  }

  // Threshold markers (175% FPL, 200% FPL, 60% SMI)
  const fpl = getFpl2026(cur.household_size);
  const smi60 = getCtSmi(cur.household_size, 60);
  const markers = [
    { val: fpl * 1.75, label: '175% FPL', color: colors.amber, yOff: 4 },
    { val: fpl * 2.0, label: '200% FPL', color: colors.rust, yOff: 14 },
    { val: smi60, label: '60% SMI', color: colors.forestDeep, yOff: 4 },
  ].filter((m) => m.val >= 6000 && m.val <= maxInc - 8000);

  for (const m of markers) {
    const mx = toX(m.val);
    page.drawLine({
      start: { x: mx, y: py },
      end: { x: mx, y: py + ph },
      thickness: 0.7,
      color: m.color,
      dashArray: [2, 2],
    });
    page.drawText(m.label, {
      x: Math.min(px + pw - 34, mx + 2),
      y: py + ph - m.yOff,
      size: 6.2,
      font: fonts.bold,
      color: m.color,
    });
  }

  // Gross pay reference line (y = x)
  page.drawLine({
    start: { x: toX(0), y: toY(0) },
    end: { x: toX(maxInc), y: toY(maxInc) },
    thickness: 1.0,
    color: colors.muted,
    dashArray: [4, 3],
  });

  // Net resources polyline
  for (let i = 1; i < pts.length; i += 1) {
    page.drawLine({
      start: { x: toX(pts[i - 1].gross_income), y: toY(pts[i - 1].net_resources) },
      end: { x: toX(pts[i].gross_income), y: toY(pts[i].net_resources) },
      thickness: 1.7,
      color: colors.forest,
    });
  }

  // Current & Proposed markers
  const curX = toX(cur.annual_gross_income);
  const curY = toY(cur.net_resources_annual);
  page.drawCircle({ x: curX, y: curY, size: 4.2, color: colors.forest, borderColor: colors.white, borderWidth: 1.2 });

  if (!singleIncome) {
    const propX = toX(prop.annual_gross_income);
    const propY = toY(prop.net_resources_annual);
    page.drawCircle({ x: propX, y: propY, size: 4.2, color: colors.rust, borderColor: colors.white, borderWidth: 1.2 });
  }

  // Compact top-right legend
  const legY = topY - 14;
  let legX = x + w - 10;
  if (!singleIncome) {
    const lw = fonts.body.widthOfTextAtSize('Proposed', 6.8);
    legX -= lw;
    page.drawText('Proposed', { x: legX, y: legY, size: 6.8, font: fonts.body, color: colors.rust });
    legX -= 7;
    page.drawCircle({ x: legX, y: legY + 2.5, size: 2.5, color: colors.rust });
    legX -= 10;
  }
  const cw = fonts.body.widthOfTextAtSize('Current', 6.8);
  legX -= cw;
  page.drawText('Current', { x: legX, y: legY, size: 6.8, font: fonts.body, color: colors.forest });
  legX -= 7;
  page.drawCircle({ x: legX, y: legY + 2.5, size: 2.5, color: colors.forest });
}

function drawKeyValueCard(page, x, topY, w, h, title, rows, fonts, colors) {
  page.drawRectangle({
    x,
    y: topY - h,
    width: w,
    height: h,
    color: colors.cream,
    borderColor: colors.line,
    borderWidth: 0.75,
  });
  page.drawRectangle({ x, y: topY - 2.5, width: w, height: 2.5, color: colors.forest });

  page.drawText(sanitizePdfText(title).toUpperCase(), {
    x: x + 10,
    y: topY - 15,
    size: 7.6,
    font: fonts.bold,
    color: colors.forestDeep,
  });

  let ry = topY - 31;
  for (const row of rows) {
    page.drawText(sanitizePdfText(row.label), {
      x: x + 10,
      y: ry,
      size: 8.1,
      font: fonts.body,
      color: colors.muted,
    });
    drawRightText(
      page,
      row.value,
      x + w - 10,
      ry,
      8.3,
      fonts.bold,
      row.tone === 'rust' ? colors.rust : (row.tone === 'forest' ? colors.forest : colors.forestDeep),
    );
    ry -= 15;
  }
}

function drawCalloutBanner(page, x, topY, w, callout, fonts, colors) {
  const titleSize = 8.4;
  const textSize = 8.4;
  const leading = 11.8;
  const maxTextW = w - 22;
  const lines = wrapLines(callout.text, fonts.body, textSize, maxTextW);
  const h = 24 + lines.length * leading;

  const fill = callout.tone === 'rust'
    ? colors.rustSoft
    : (callout.tone === 'amber' ? colors.amberSoft : colors.sage);
  const stripe = callout.tone === 'rust'
    ? colors.rust
    : (callout.tone === 'amber' ? colors.amber : colors.forest);

  page.drawRectangle({
    x,
    y: topY - h,
    width: w,
    height: h,
    color: fill,
    borderColor: colors.line,
    borderWidth: 0.6,
  });
  page.drawRectangle({ x, y: topY - h, width: 3.5, height: h, color: stripe });

  page.drawText(sanitizePdfText(callout.title.replace(/:$/, '')).toUpperCase(), {
    x: x + 11,
    y: topY - 13,
    size: 7.4,
    font: fonts.bold,
    color: callout.tone === 'rust' ? colors.rust : (callout.tone === 'amber' ? colors.amber : colors.forest),
  });

  let ty = topY - 26;
  for (const ln of lines) {
    page.drawText(ln, { x: x + 11, y: ty, size: textSize, font: fonts.body, color: colors.ink });
    ty -= leading;
  }
  return topY - h;
}

function drawPortalsAndFooter(doc, fonts, colors) {
  const pages = doc.getPages();
  const total = pages.length;
  pages.forEach((pg, idx) => {
    pg.drawLine({
      start: { x: MARGIN, y: 40 },
      end: { x: PAGE_W - MARGIN, y: 40 },
      thickness: 0.6,
      color: colors.line,
    });
    pg.drawText(
      'Sources: 2026 HHS FPL, CT DSS HUSKY (Mar 2026), CT SNAP FY27 COLA & Oct 2026 SUA/LUA/TUA, CT SMI, FFY27 CEAP, WIC, TY26 EITC.',
      { x: MARGIN, y: 29, size: 6.7, font: fonts.body, color: colors.muted },
    );
    pg.drawText(
      'Liberty Ascent Connecticut Platform (refreshed Dec 24, 2026). Planning estimate only; official agencies determine final eligibility.',
      { x: MARGIN, y: 19, size: 6.7, font: fonts.body, color: colors.muted },
    );
    drawRightText(pg, `Page ${idx + 1} of ${total}`, PAGE_W - MARGIN, 24, 7.6, fonts.bold, colors.forestDeep);
  });
}

function renderOfficialSummaryPage(doc, { profile, comparison, checklist, singleIncome, urgent = [], notice = false }, fonts, colors) {
  const page = doc.addPage([PAGE_W, PAGE_H]);
  const cur = comparison.current;
  const prop = comparison.proposed;
  const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const nameDisplay = profile.applicant_name?.trim() ? profile.applicant_name.trim() : '________________________';
  const townLabel = CT_TOWNS[profile.town] || profile.town || REGION_LABELS[profile.region] || 'Connecticut';
  const locDisplay = townLabel === 'Connecticut' || townLabel.endsWith('CT') ? townLabel : `${townLabel}, CT`;

  let y = drawHeaderBand(page, {
    eyebrow: 'Liberty Ascent  |  Connecticut 2026-2027 Agency Reference Sheet',
    title: 'Personal Income & Benefits Summary',
    rightLines: [
      `Prepared for: ${nameDisplay}`,
      `Location: ${locDisplay}`,
      `Date: ${todayStr}`,
    ],
  }, fonts, colors);

  // Two-column summary strip
  const kidsParts = [];
  if (profile.children_infant_toddler) kidsParts.push(`${profile.children_infant_toddler} inf/tod`);
  if (profile.children_preschool) kidsParts.push(`${profile.children_preschool} pre-k`);
  if (profile.children_school_age) kidsParts.push(`${profile.children_school_age} school`);
  if (profile.children_teen) kidsParts.push(`${profile.children_teen} teen`);
  const totalKids = profile.children_infant_toddler + profile.children_preschool + profile.children_school_age + profile.children_teen;
  const kidsDesc = kidsParts.length ? kidsParts.join(', ') : '0 children';
  const adultsDesc = `${profile.adults} adult${profile.adults === 1 ? '' : 's'}`;
  const compStr = `Size ${cur.household_size} (${adultsDesc}, ${kidsDesc})`;
  const filingDesc = profile.married_filing_jointly ? 'Married Filing Jointly' : (totalKids > 0 ? 'Head of Household' : 'Single');
  const utilDesc = UTILITY_SHORT[profile.utility_type] || 'Standard';
  const c4kDesc = profile.care4kids_enrolled
    ? 'Enrolled (85% SMI redeterm)'
    : (profile.uses_childcare ? 'Uses childcare (<60% SMI)' : 'No childcare');

  const cardW = (CONTENT_W - 10) / 2;
  const cardH = 88;
  drawKeyValueCard(page, MARGIN, y, cardW, cardH, 'Household Profile', [
    { label: 'Composition', value: compStr.length <= 36 ? compStr : `Size ${cur.household_size} (${adultsDesc}, ${totalKids} children)` },
    { label: 'Tax Filing', value: filingDesc },
    { label: 'Housing / Util.', value: `${fmtUsd(profile.monthly_rent_mortgage)}/mo | ${utilDesc.split(' (')[0]}` },
    { label: 'Childcare', value: c4kDesc },
  ], fonts, colors);

  if (singleIncome) {
    drawKeyValueCard(page, MARGIN + cardW + 10, y, cardW, cardH, 'Current Eligibility Snapshot', [
      { label: 'Gross Income', value: `${fmtUsd(cur.annual_gross_income)}/yr (${cur.pct_fpl}% FPL)` },
      { label: 'CT Median Income', value: `${cur.pct_smi}% CT SMI` },
      { label: 'Est. Total Benefits', value: `${fmtUsd(cur.total_benefits_monthly)}/mo (${fmtUsd(cur.total_benefits_annual)}/yr)`, tone: 'forest' },
      { label: 'Est. Net Resources', value: `${fmtUsd(cur.net_resources_monthly)}/mo (${fmtUsd(cur.net_resources_annual)}/yr)`, tone: 'forest' },
    ], fonts, colors);
  } else {
    const netTone = comparison.delta_net_annual < 0 ? 'rust' : 'forest';
    drawKeyValueCard(page, MARGIN + cardW + 10, y, cardW, cardH, 'Income Change Snapshot', [
      { label: 'Current Gross', value: `${fmtUsd(cur.annual_gross_income)}/yr (${cur.pct_fpl}% FPL)` },
      { label: 'Proposed Gross', value: `${fmtUsd(prop.annual_gross_income)}/yr (${prop.pct_fpl}% FPL)` },
      { label: 'Pay Change / EMTR', value: `${fmtSigned(comparison.delta_gross_annual)}/yr (${comparison.effective_marginal_tax_rate_pct}% EMTR)` },
      { label: 'Net Impact', value: `${fmtSigned(comparison.delta_net_annual)}/yr (${fmtSigned(comparison.delta_net_monthly)}/mo)`, tone: netTone },
    ], fonts, colors);
  }

  y -= cardH + 10;

  // Personalized callout
  const callout = buildPersonalizedCallout(profile, comparison, singleIncome);
  y = drawCalloutBanner(page, MARGIN, y, CONTENT_W, callout, fonts, colors) - 10;

  // Program Breakdown Table
  const headH = 22;
  page.drawRectangle({ x: MARGIN, y: y - headH, width: CONTENT_W, height: headH, color: colors.forestDeep });
  const cols = singleIncome
    ? [
      { label: 'CT Program & Tier', x: MARGIN + 8, align: 'left' },
      { label: 'Monthly', x: MARGIN + 292, align: 'right' },
      { label: 'Annual', x: MARGIN + 354, align: 'right' },
      { label: 'Status', x: MARGIN + 394, align: 'center' },
      { label: 'CT Agency', x: MARGIN + 434, align: 'left' },
    ]
    : [
      { label: 'CT Program & Status', x: MARGIN + 8, align: 'left' },
      { label: 'Current', x: MARGIN + 288, align: 'right' },
      { label: 'Proposed', x: MARGIN + 350, align: 'right' },
      { label: 'Net Change', x: MARGIN + 426, align: 'right' },
      { label: 'CT Agency', x: MARGIN + 438, align: 'left' },
    ];

  for (const col of cols) {
    if (col.align === 'right') drawRightText(page, col.label, col.x, y - 14.5, 8.0, fonts.bold, colors.white);
    else if (col.align === 'center') {
      const cw = fonts.bold.widthOfTextAtSize(col.label, 8.0);
      page.drawText(col.label, { x: col.x - cw / 2, y: y - 14.5, size: 8.0, font: fonts.bold, color: colors.white });
    } else {
      page.drawText(col.label, { x: col.x, y: y - 14.5, size: 8.0, font: fonts.bold, color: colors.white });
    }
  }
  y -= headH;

  const rowH = 34;
  cur.programs.forEach((cPr, idx) => {
    const pPr = prop.programs[idx];
    const rowBg = idx % 2 === 1 ? colors.cream : colors.paper;
    page.drawRectangle({ x: MARGIN, y: y - rowH, width: CONTENT_W, height: rowH, color: rowBg });
    page.drawLine({
      start: { x: MARGIN, y: y - rowH },
      end: { x: PAGE_W - MARGIN, y: y - rowH },
      thickness: 0.5,
      color: colors.line,
    });

    const targetPr = singleIncome ? cPr : pPr;
    const badge = STATUS_BADGE[targetPr.status] || STATUS_BADGE.not_applicable;
    const agencyLbl = PROGRAM_AGENCIES[cPr.key] || 'CT Agency';

    page.drawText(sanitizePdfText(cPr.name), {
      x: MARGIN + 8,
      y: y - 12.5,
      size: 8.8,
      font: fonts.bold,
      color: colors.forestDeep,
    });
    page.drawText(shortTier(targetPr.tier_label, 58), {
      x: MARGIN + 8,
      y: y - 24.5,
      size: 7.3,
      font: fonts.body,
      color: colors.muted,
    });

    if (singleIncome) {
      drawRightText(page, `${fmtUsd(cPr.monthly_value)}/mo`, MARGIN + 292, y - 14, 8.4, fonts.bold, colors.ink);
      drawRightText(page, `${fmtUsd(cPr.annual_value)}/yr`, MARGIN + 354, y - 14, 8.4, fonts.body, colors.ink);
      drawPill(page, badge.label, MARGIN + 394, y - 15, fonts, colors[badge.bgKey], colors[badge.fgKey]);
      page.drawText(sanitizePdfText(agencyLbl), { x: MARGIN + 434, y: y - 14, size: 7.5, font: fonts.body, color: colors.ink });
    } else {
      const dMo = pPr.monthly_value - cPr.monthly_value;
      const dYr = pPr.annual_value - cPr.annual_value;
      const dColor = dYr < -0.5 ? colors.rust : (dYr > 0.5 ? colors.forest : colors.muted);
      drawRightText(page, `${fmtUsd(cPr.monthly_value)}/mo`, MARGIN + 288, y - 14, 8.3, fonts.body, colors.ink);
      drawRightText(page, `${fmtUsd(pPr.monthly_value)}/mo`, MARGIN + 350, y - 14, 8.3, fonts.bold, colors.ink);
      drawRightText(page, `${fmtSigned(dMo)}/mo`, MARGIN + 426, y - 12.5, 8.3, fonts.bold, dColor);
      drawRightText(page, `${fmtSigned(dYr)}/yr`, MARGIN + 426, y - 23.5, 7.2, fonts.body, dColor);
      page.drawText(sanitizePdfText(agencyLbl), { x: MARGIN + 438, y: y - 13, size: 7.5, font: fonts.body, color: colors.ink });
      drawPill(page, badge.label, MARGIN + 468, y - 24.5, fonts, colors[badge.bgKey], colors[badge.fgKey]);
    }

    y -= rowH;
  });

  y -= 10;

  // Bottom Visual Band: Cliff Chart (left) + Document Checklist (right)
  const bottomH = Math.min(168, Math.max(134, y - 82));
  const chartW = 294;
  const checkW = CONTENT_W - chartW - 10;

  drawCliffCurveChart(page, MARGIN, y, chartW, bottomH, profile, comparison, singleIncome, fonts, colors);

  const checkX = MARGIN + chartW + 10;
  page.drawRectangle({
    x: checkX,
    y: y - bottomH,
    width: checkW,
    height: bottomH,
    color: colors.cream,
    borderColor: colors.line,
    borderWidth: 0.75,
  });
  page.drawRectangle({ x: checkX, y: y - 2.5, width: checkW, height: 2.5, color: colors.goldDark });
  page.drawText('BRING TO YOUR AGENCY VISIT', {
    x: checkX + 10,
    y: y - 15,
    size: 7.6,
    font: fonts.bold,
    color: colors.forestDeep,
  });

  const finalChecklist = (checklist?.length ? checklist : buildDefaultChecklist(profile, comparison, singleIncome)).slice(0, 4);
  if (notice) finalChecklist[finalChecklist.length - 1] = 'Copy of your agency notice and appeal deadline (ctlegal.org/get-help)';
  let cy = y - 30;
  for (const item of finalChecklist) {
    if (cy < y - bottomH + 14) break;
    page.drawRectangle({
      x: checkX + 10,
      y: cy - 1.5,
      width: 6.5,
      height: 6.5,
      color: colors.paper,
      borderColor: colors.forest,
      borderWidth: 0.8,
    });
    const lines = wrapLines(item, fonts.body, 7.8, checkW - 28);
    for (const ln of lines.slice(0, 2)) {
      page.drawText(ln, { x: checkX + 21, y: cy, size: 7.8, font: fonts.body, color: colors.ink });
      cy -= 10.5;
    }
    cy -= 4;
  }

  if (urgent.length && cy > y - bottomH + 22) {
    page.drawText('IMMEDIATE HELP: Dial 2-1-1 (211ct.org)', {
      x: checkX + 10,
      y: y - bottomH + 10,
      size: 7.4,
      font: fonts.bold,
      color: colors.rust,
    });
  }

  // Key CT Portals bar right above footer
  const portalY = 50;
  const portalH = 20;
  page.drawRectangle({
    x: MARGIN,
    y: portalY,
    width: CONTENT_W,
    height: portalH,
    color: colors.sage,
    borderColor: colors.line,
    borderWidth: 0.6,
  });
  const portalsText = 'Key CT Portals: MyDSS.ct.gov (1-855-626-6632)  |  AccessHealthCT.com (1-855-805-4325)  |  CTCare4Kids.com (1-888-214-5437)  |  211ct.org (2-1-1)';
  const pw = fonts.bold.widthOfTextAtSize(portalsText, 7.1);
  page.drawText(portalsText, {
    x: MARGIN + Math.max(8, (CONTENT_W - pw) / 2),
    y: portalY + 7,
    size: 7.1,
    font: fonts.bold,
    color: colors.forestDeep,
  });
}

function renderTalkingPointsPage(doc, { profile, comparison, talkingPoints, singleIncome }, fonts, colors) {
  const page = doc.addPage([PAGE_W, PAGE_H]);
  const cur = comparison.current;
  const prop = comparison.proposed;
  const nameDisplay = profile.applicant_name?.trim() ? profile.applicant_name.trim() : '________________________';

  let y = drawHeaderBand(page, {
    eyebrow: 'Page 2  |  Personal Agency Conversation Guide',
    title: 'Agency Questions & Talking Points',
    rightLines: [
      `Prepared for: ${nameDisplay}`,
      `Target Agency: ${talkingPoints.agency_label}`,
    ],
  }, fonts, colors);

  // 20-Second Opening Script Box
  const scriptLines = wrapLines(`"${talkingPoints.opening_script}"`, fonts.body, 8.9, CONTENT_W - 24);
  const scriptH = 26 + scriptLines.length * 12.6;
  page.drawRectangle({
    x: MARGIN,
    y: y - scriptH,
    width: CONTENT_W,
    height: scriptH,
    color: colors.sage,
    borderColor: colors.line,
    borderWidth: 0.6,
  });
  page.drawRectangle({ x: MARGIN, y: y - scriptH, width: 3.5, height: scriptH, color: colors.forest });
  page.drawText('20-SECOND OPENING SCRIPT', {
    x: MARGIN + 12,
    y: y - 14,
    size: 7.6,
    font: fonts.bold,
    color: colors.forest,
  });
  let sy = y - 28;
  for (const ln of scriptLines) {
    page.drawText(ln, { x: MARGIN + 12, y: sy, size: 8.9, font: fonts.body, color: colors.ink });
    sy -= 12.6;
  }
  y -= scriptH + 9;

  // Quick Facts Strip
  const factsH = 22;
  page.drawRectangle({
    x: MARGIN,
    y: y - factsH,
    width: CONTENT_W,
    height: factsH,
    color: colors.cream,
    borderColor: colors.line,
    borderWidth: 0.6,
  });
  const factsParts = [
    `Size: ${cur.household_size}`,
    `Current: ${fmtUsd(cur.annual_gross_income)}/yr (${cur.pct_fpl}% FPL)`,
    ...(singleIncome ? [] : [`Proposed: ${fmtUsd(prop.annual_gross_income)}/yr (${prop.pct_fpl}% FPL)`]),
    `CT SMI: ${cur.pct_smi}%`,
    `Rent/Mtg: ${fmtUsd(profile.monthly_rent_mortgage)}/mo`,
  ];
  page.drawText(factsParts.join('   |   '), {
    x: MARGIN + 10,
    y: y - 14,
    size: 7.9,
    font: fonts.bold,
    color: colors.forestDeep,
  });
  y -= factsH + 10;

  // Agency Question Cards (capped safely to fit above Caseworker Notes)
  const notesReserve = 154;
  for (const sec of (talkingPoints.sections || []).slice(0, 5)) {
    const qWrapped = sec.questions.slice(0, 2).map((q) => wrapLines(q, fonts.body, 8.2, CONTENT_W - 30));
    const totalLines = qWrapped.reduce((sum, lines) => sum + lines.length, 0);
    const secH = 26 + totalLines * 11.4 + qWrapped.length * 4;
    if (y - secH < notesReserve) break;

    page.drawRectangle({
      x: MARGIN,
      y: y - secH,
      width: CONTENT_W,
      height: secH,
      color: colors.paper,
      borderColor: colors.line,
      borderWidth: 0.75,
    });
    page.drawText(sanitizePdfText(sec.agency), {
      x: MARGIN + 10,
      y: y - 14,
      size: 8.8,
      font: fonts.bold,
      color: colors.forestDeep,
    });
    drawRightText(page, sec.phone, PAGE_W - MARGIN - 10, y - 14, 7.8, fonts.bold, colors.rust);
    page.drawLine({
      start: { x: MARGIN + 10, y: y - 19 },
      end: { x: PAGE_W - MARGIN - 10, y: y - 19 },
      thickness: 0.5,
      color: colors.line,
    });

    let qy = y - 31;
    for (const lines of qWrapped) {
      page.drawCircle({ x: MARGIN + 13, y: qy + 2.5, size: 1.6, color: colors.forest });
      for (const ln of lines) {
        page.drawText(ln, { x: MARGIN + 20, y: qy, size: 8.2, font: fonts.body, color: colors.ink });
        qy -= 11.4;
      }
      qy -= 3;
    }
    y -= secH + 7;
  }

  // Caseworker Notes & Next Steps Box
  const notesH = 98;
  const notesTop = Math.min(y, 50 + 20 + 8 + notesH);
  page.drawRectangle({
    x: MARGIN,
    y: notesTop - notesH,
    width: CONTENT_W,
    height: notesH,
    color: colors.cream,
    borderColor: colors.line,
    borderWidth: 0.75,
  });
  page.drawText('CASEWORKER NOTES & NEXT STEPS', {
    x: MARGIN + 10,
    y: notesTop - 14,
    size: 7.6,
    font: fonts.bold,
    color: colors.forestDeep,
  });

  const halfW = (CONTENT_W - 32) / 2;
  page.drawText('Caseworker Name & Case #', { x: MARGIN + 10, y: notesTop - 28, size: 7.5, font: fonts.bold, color: colors.muted });
  page.drawLine({ start: { x: MARGIN + 10, y: notesTop - 42 }, end: { x: MARGIN + 10 + halfW, y: notesTop - 42 }, thickness: 0.7, color: colors.muted });

  page.drawText('Date & Follow-Up Deadline', { x: MARGIN + 22 + halfW, y: notesTop - 28, size: 7.5, font: fonts.bold, color: colors.muted });
  page.drawLine({ start: { x: MARGIN + 22 + halfW, y: notesTop - 42 }, end: { x: PAGE_W - MARGIN - 10, y: notesTop - 42 }, thickness: 0.7, color: colors.muted });

  page.drawText('Documents Requested / Verification Needed', { x: MARGIN + 10, y: notesTop - 56, size: 7.5, font: fonts.bold, color: colors.muted });
  page.drawLine({ start: { x: MARGIN + 10, y: notesTop - 70 }, end: { x: PAGE_W - MARGIN - 10, y: notesTop - 70 }, thickness: 0.7, color: colors.muted });

  page.drawText('Agreed Next Steps & Effective Date', { x: MARGIN + 10, y: notesTop - 83, size: 7.5, font: fonts.bold, color: colors.muted });
  page.drawLine({ start: { x: MARGIN + 10, y: notesTop - 94 }, end: { x: PAGE_W - MARGIN - 10, y: notesTop - 94 }, thickness: 0.7, color: colors.muted });

  // Direct Contact Bar
  const dirY = 50;
  page.drawRectangle({ x: MARGIN, y: dirY, width: CONTENT_W, height: 20, color: colors.sage, borderColor: colors.line, borderWidth: 0.6 });
  const meta = AGENCY_DIRECTORY[talkingPoints.agency_key] ?? AGENCY_DIRECTORY.all;
  const dirText = `Direct Contact: ${meta.label}  |  ${meta.portal}  |  ${meta.phone}`;
  const dw = fonts.bold.widthOfTextAtSize(sanitizePdfText(dirText), 7.2);
  page.drawText(sanitizePdfText(dirText), {
    x: MARGIN + Math.max(8, (CONTENT_W - dw) / 2),
    y: dirY + 7,
    size: 7.2,
    font: fonts.bold,
    color: colors.forestDeep,
  });
}

function renderReferralOnlyScreenerPdf(doc, { rows = [], urgent = [], notice = false, mode = 'quick' }, fonts, colors) {
  let page = doc.addPage([PAGE_W, PAGE_H]);
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  let y = drawHeaderBand(page, {
    eyebrow: 'Liberty Ascent  |  Connecticut 2026-2027 Screener Report',
    title: 'Benefits & Community Resource Summary',
    rightLines: [
      `Assessment depth: ${mode}`,
      `Generated: ${today}`,
    ],
  }, fonts, colors);

  const ensureSpace = (needed) => {
    if (y - needed < 60) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      y = drawHeaderBand(page, {
        eyebrow: 'Liberty Ascent  |  Connecticut 2026-2027 Screener Report (Continued)',
        title: 'Recommended Programs & Referrals',
        rightLines: [`Generated: ${today}`],
      }, fonts, colors);
    }
  };

  if (urgent.length) {
    const lines = urgent.map((u) => `${u.label}: ${u.url}`).flatMap((t) => wrapLines(t, fonts.body, 8.4, CONTENT_W - 24));
    const h = 24 + lines.length * 12;
    ensureSpace(h + 8);
    page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: colors.rustSoft, borderColor: colors.line, borderWidth: 0.6 });
    page.drawRectangle({ x: MARGIN, y: y - h, width: 3.5, height: h, color: colors.rust });
    page.drawText('IMMEDIATE HELP RESOURCES', { x: MARGIN + 12, y: y - 14, size: 7.8, font: fonts.bold, color: colors.rust });
    let uy = y - 28;
    for (const ln of lines) {
      page.drawText(ln, { x: MARGIN + 12, y: uy, size: 8.4, font: fonts.body, color: colors.ink });
      uy -= 12;
    }
    y -= h + 10;
  }

  if (notice) {
    const noticeLines = wrapLines(
      'Keep a copy of your agency notice and follow the deadlines printed on it. Contact the issuing office or Connecticut Legal Services (https://ctlegal.org/get-help/) promptly if anything is unclear.',
      fonts.body,
      8.4,
      CONTENT_W - 24,
    );
    const h = 24 + noticeLines.length * 12;
    ensureSpace(h + 8);
    page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: colors.amberSoft, borderColor: colors.line, borderWidth: 0.6 });
    page.drawRectangle({ x: MARGIN, y: y - h, width: 3.5, height: h, color: colors.amber });
    page.drawText('NOTICE & APPEAL REMINDER', { x: MARGIN + 12, y: y - 14, size: 7.8, font: fonts.bold, color: colors.amber });
    let ny = y - 28;
    for (const ln of noticeLines) {
      page.drawText(ln, { x: MARGIN + 12, y: ny, size: 8.4, font: fonts.body, color: colors.ink });
      ny -= 12;
    }
    y -= h + 10;
  }

  const relevant = rows.filter((r) => r.interested);
  const displayRows = relevant.length ? relevant : rows;

  ensureSpace(44);
  page.drawText('Recommended Connecticut Programs & Referrals', { x: MARGIN, y: y - 2, size: 11.5, font: fonts.serif, color: colors.forestDeep });
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1, color: colors.gold });
  y -= 12;

  for (const row of displayRows) {
    const details = [];
    if (row.matchesText?.length) details.push(...row.matchesText);
    if (row.missing?.length) details.push(`Still to confirm: ${row.missing.join('; ')}.`);
    if (row.documents) details.push(`What to prepare: ${row.documents}`);
    if (row.source) details.push(`Official portal: ${row.source}`);
    const wrapped = details.flatMap((d) => wrapLines(d, fonts.body, 8.2, CONTENT_W - 24));
    const cardH = 30 + wrapped.length * 11.4 + 8;

    ensureSpace(cardH + 8);
    page.drawRectangle({ x: MARGIN, y: y - cardH, width: CONTENT_W, height: cardH, color: colors.paper, borderColor: colors.line, borderWidth: 0.75 });
    page.drawRectangle({ x: MARGIN, y: y - cardH, width: 3.5, height: cardH, color: colors.forest });
    page.drawText(sanitizePdfText(row.name), { x: MARGIN + 11, y: y - 15, size: 9.8, font: fonts.bold, color: colors.forestDeep });
    if (row.statusText) {
      drawRightText(page, row.statusText, PAGE_W - MARGIN - 10, y - 15, 8.2, fonts.bold, colors.rust);
    }
    let dy = y - 30;
    for (const ln of wrapped) {
      page.drawText(ln, { x: MARGIN + 11, y: dy, size: 8.2, font: fonts.body, color: colors.ink });
      dy -= 11.4;
    }
    y -= cardH + 8;
  }
}

async function initPdfContext() {
  const PDFLib = getPdfLib();
  if (!PDFLib) throw new Error('PDFLib engine is not loaded.');
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const fonts = {
    body: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    serif: await doc.embedFont(StandardFonts.TimesRomanBold),
  };
  const colors = buildPalette(rgb);
  return { doc, fonts, colors };
}

export async function generateCalculatorPdfBytes({
  profile,
  comparison,
  talkingPoints = null,
  checklist = null,
  singleIncome = null,
  scenarioLabel = 'Personal Income & Benefits Summary',
}) {
  const { doc, fonts, colors } = await initPdfContext();
  const isSingle = singleIncome ?? (Math.abs((comparison.proposed?.annual_gross_income ?? 0) - comparison.current.annual_gross_income) < 1);

  renderOfficialSummaryPage(doc, {
    profile,
    comparison,
    checklist,
    singleIncome: isSingle,
    scenarioLabel,
  }, fonts, colors);

  if (talkingPoints && profile.include_talking_points_page !== false) {
    renderTalkingPointsPage(doc, {
      profile,
      comparison,
      talkingPoints,
      singleIncome: isSingle,
    }, fonts, colors);
  }

  drawPortalsAndFooter(doc, fonts, colors);
  return doc.save();
}

export async function generateScreenerPdfBytes({
  rows = [],
  profile = null,
  calculation = null,
  comparison = null,
  talkingPoints = null,
  checklist = null,
  urgent = [],
  notice = false,
  mode = 'quick',
}) {
  const { doc, fonts, colors } = await initPdfContext();

  if (calculation) {
    const resolvedProfile = profile || calculation.profile;
    const resolvedComparison = comparison || {
      current: calculation,
      proposed: calculation,
      delta_gross_annual: 0,
      delta_benefits_annual: 0,
      delta_taxes_annual: 0,
      delta_net_annual: 0,
      delta_net_monthly: 0,
      effective_marginal_tax_rate_pct: 0,
      is_benefits_cliff: false,
      program_deltas: [],
    };
    renderOfficialSummaryPage(doc, {
      profile: resolvedProfile,
      comparison: resolvedComparison,
      checklist,
      singleIncome: true,
      urgent,
      notice,
    }, fonts, colors);

    if (talkingPoints && resolvedProfile.include_talking_points_page !== false) {
      renderTalkingPointsPage(doc, {
        profile: resolvedProfile,
        comparison: resolvedComparison,
        talkingPoints,
        singleIncome: true,
      }, fonts, colors);
    }
  } else {
    renderReferralOnlyScreenerPdf(doc, { rows, urgent, notice, mode }, fonts, colors);
  }

  drawPortalsAndFooter(doc, fonts, colors);
  return doc.save();
}

export async function downloadScreenerPdf(args) {
  const bytes = await generateScreenerPdfBytes(args);
  triggerPdfDownload(bytes, 'Liberty-Ascent-CT-Benefits-Assessment.pdf');
}

export async function downloadCalculatorPdf(args) {
  const bytes = await generateCalculatorPdfBytes(args);
  triggerPdfDownload(bytes, 'Liberty-Ascent-CT-Benefits-Cliff-Report.pdf');
}
