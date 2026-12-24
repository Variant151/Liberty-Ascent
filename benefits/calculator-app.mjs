import { CT_TOWNS, townToRegion } from './ct-towns.mjs';
/**
 * Interactive Controller for Liberty Ascent CT Benefits Cliff Calculator (calculator.html).
 * Shares ct-rules-engine.mjs and profile-bridge.mjs with benefits.html.
 */

import {
  compareScenarios,
  normalizeProfile,
  sweepCliffCurve,
} from './ct-rules-engine.mjs';
import {
  buildAnalyticsPayload,
  loadCalculatorHandoff,
} from './profile-bridge.mjs';
import {
  mountAnalyticsConsent,
  recordAnalyticsEvent,
  recordAnalyticsSubmission,
  resetAnalyticsRun,
} from './analytics-client.mjs';
import {
  buildAgencyPacketData,
  renderAgencyPacketWidget,
  triggerAgencyPdfDownload,
} from './agency-packet.mjs';
import { PREFILL_KEY, calculatorPrefill } from '../toolkit/facts.mjs';

const PRESETS = {
  hartford_single_parent: {
    label: 'Hartford Single Parent + 2 Kids',
    annual_gross_income: 38000, proposed_income: 54000, adults: 1, married_filing_jointly: false,
    children_infant_toddler: 1, children_preschool: 0, children_school_age: 1, children_teen: 0,
    pregnant: false, elderly_or_disabled: false, town: 'hartford', region: 'north_central',
    monthly_rent_mortgage: 1550, utility_type: 'heat_cool', uses_childcare: true, care4kids_enrolled: false,
  },
  newhaven_family4: {
    label: 'New Haven Family of 4',
    annual_gross_income: 48000, proposed_income: 68000, adults: 2, married_filing_jointly: true,
    children_infant_toddler: 0, children_preschool: 1, children_school_age: 1, children_teen: 0,
    pregnant: false, elderly_or_disabled: false, town: 'new-haven', region: 'south_central',
    monthly_rent_mortgage: 1950, utility_type: 'heat_cool', uses_childcare: true, care4kids_enrolled: true,
  },
  stamford_single: {
    label: 'Stamford Single Adult', town: 'stamford',
    annual_gross_income: 22000, proposed_income: 32000, adults: 1, married_filing_jointly: false,
    children_infant_toddler: 0, children_preschool: 0, children_school_age: 0, children_teen: 0,
    pregnant: false, elderly_or_disabled: false, region: 'southwest',
    monthly_rent_mortgage: 1750, utility_type: 'non_heat', uses_childcare: false, care4kids_enrolled: false,
  },
  bridgeport_senior: {
    label: 'Bridgeport Senior / Disabled', town: 'bridgeport',
    annual_gross_income: 19500, proposed_income: 27000, adults: 1, married_filing_jointly: false,
    children_infant_toddler: 0, children_preschool: 0, children_school_age: 0, children_teen: 0,
    pregnant: false, elderly_or_disabled: true, region: 'southwest',
    monthly_rent_mortgage: 1200, utility_type: 'heat_in_rent', uses_childcare: false, care4kids_enrolled: false,
  },
};

const $ = (id) => document.getElementById(id);
const fmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const fmtSigned = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v === 0) return '$0';
  return `${v > 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US')}`;
};

let activeScenarioLabel = PRESETS.hartford_single_parent.label;
let lastComparison = null;

// Fields the person set themselves. Example-household numbers never count as theirs.
const ownFields = new Set();
const OWN_INPUTS = {
  'in-current-income': 'annual_gross_income', 'in-current-income-num': 'annual_gross_income',
  'in-town': 'town', 'in-rent': 'monthly_rent_mortgage', 'in-childcare': 'uses_childcare',
};

function openToolkit() {
  try {
    sessionStorage.setItem(PREFILL_KEY, JSON.stringify(calculatorPrefill(readInputs().profile, ownFields)));
  } catch {
    // The toolkit still opens, just without prefilled details.
  }
  window.location.href = 'toolkit.html?from=calculator';
}

// Adults the screener said programs count separately. The form has no fields for them.
let apart = {};
const APART_FIELDS = ['food_apart_adults', 'food_apart_income', 'food_elderly_or_disabled', 'tax_apart_adults', 'tax_apart_income', 'tax_pregnant'];

function setApart(profile = {}) {
  apart = Object.fromEntries(APART_FIELDS.filter((field) => field in profile).map((field) => [field, profile[field]]));
  $('handoff-apart').hidden = !(apart.food_apart_adults || apart.tax_apart_adults);
}

function readInputs() {
  const profile = normalizeProfile({
    ...apart,
    annual_gross_income: Number($('in-current-income-num').value) || 0,
    adults: Number($('in-adults').value) || 1,
    married_filing_jointly: $('in-mfj').checked,
    children_infant_toddler: Number($('in-infant').value) || 0,
    children_preschool: Number($('in-preschool').value) || 0,
    children_school_age: Number($('in-school').value) || 0,
    children_teen: Number($('in-teen').value) || 0,
    pregnant: $('in-pregnant').checked,
    elderly_or_disabled: $('in-elderly').checked,
    town: $('in-town').value,
    region: townToRegion($('in-town').value),
    monthly_rent_mortgage: Number($('in-rent').value) || 0,
    utility_type: $('in-utility').value,
    uses_childcare: $('in-childcare').checked,
    care4kids_enrolled: $('in-c4k-enrolled').checked,
    include_health_value_in_net: $('in-health-net').checked,
    target_agency: $('in-agency-filter').value,
  });
  const proposedIncome = Math.max(0, Number($('in-proposed-income-num').value) || 0);
  return { profile, proposedIncome };
}

function writeInputs(profile, proposedIncome) {
  const p = normalizeProfile(profile);
  const prop = proposedIncome != null ? proposedIncome : Math.min(130000, Math.round(p.annual_gross_income + 12000));
  $('in-current-income').value = Math.min(130000, p.annual_gross_income);
  $('in-current-income-num').value = Math.round(p.annual_gross_income);
  $('in-proposed-income').value = Math.min(130000, prop);
  $('in-proposed-income-num').value = Math.round(prop);
  $('in-adults').value = String(p.adults);
  $('in-town').value = Object.hasOwn(CT_TOWNS, p.town) ? p.town : 'hartford';
  $('in-infant').value = String(p.children_infant_toddler);
  $('in-preschool').value = String(p.children_preschool);
  $('in-school').value = String(p.children_school_age);
  $('in-teen').value = String(p.children_teen);
  $('in-rent').value = String(Math.round(p.monthly_rent_mortgage));
  $('in-utility').value = p.utility_type;
  $('in-mfj').checked = p.married_filing_jointly;
  $('in-pregnant').checked = p.pregnant;
  $('in-elderly').checked = p.elderly_or_disabled;
  $('in-childcare').checked = p.uses_childcare;
  $('in-c4k-enrolled').checked = p.care4kids_enrolled;
  $('in-health-net').checked = p.include_health_value_in_net;
}

function renderCliffSvg(profile, cmp) {
  const maxInc = Math.max(110000, Math.ceil((Math.max(profile.annual_gross_income, cmp.proposed.annual_gross_income) + 20000) / 10000) * 10000);
  const pts = sweepCliffCurve(profile, 0, maxInc, 2000);
  const W = 720, H = 260, padL = 56, padR = 20, padT = 20, padB = 34;
  const maxY = Math.max(...pts.map((d) => Math.max(d.net_resources, d.gross_income)), 60000) * 1.12;
  const x = (inc) => padL + (inc / maxInc) * (W - padL - padR);
  const y = (val) => H - padB - (val / maxY) * (H - padT - padB);

  const netPath = pts.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(d.gross_income).toFixed(1)},${y(d.net_resources).toFixed(1)}`).join(' ');
  const grossPath = `M${x(0).toFixed(1)},${y(0).toFixed(1)} L${x(maxInc).toFixed(1)},${y(maxInc).toFixed(1)}`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = maxY * t;
    const yy = y(val).toFixed(1);
    return `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e2e5dc" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${Number(yy) + 4}" text-anchor="end" font-size="11" fill="#596c63">$${Math.round(val / 1000)}k</text>`;
  }).join('');

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = maxInc * t;
    const xx = x(val).toFixed(1);
    return `<text x="${xx}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#596c63">$${Math.round(val / 1000)}k</text>`;
  }).join('');

  const fpl = cmp.current.fpl_100_annual;
  const smi60 = cmp.current.programs.find((pr) => pr.key === 'ceap')?.limit_annual || 0;
  const refLines = [
    { val: fpl * 1.75, label: '175% FPL', color: '#874725' },
    { val: fpl * 2.0, label: '200% FPL', color: '#9a3226' },
    { val: smi60, label: '60% SMI', color: '#173e35' },
  ].filter((r) => r.val > 5000 && r.val < maxInc - 5000).map((r) => {
    const xx = x(r.val).toFixed(1);
    return `<line x1="${xx}" y1="${padT}" x2="${xx}" y2="${H - padB}" stroke="${r.color}" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.7"/>
      <text x="${Number(xx) + 4}" y="${padT + 12}" font-size="10" font-weight="700" fill="${r.color}">${r.label}</text>`;
  }).join('');

  const curX = x(cmp.current.annual_gross_income).toFixed(1);
  const curY = y(cmp.current.net_resources_annual).toFixed(1);
  const propX = x(cmp.proposed.annual_gross_income).toFixed(1);
  const propY = y(cmp.proposed.net_resources_annual).toFixed(1);

  $('cliff-svg').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Connecticut benefits cliff curve showing net household resources versus gross income">
      ${gridLines}
      ${refLines}
      <path d="${grossPath}" fill="none" stroke="#9aa8a0" stroke-width="1.6" stroke-dasharray="6 4"/>
      <path d="${netPath}" fill="none" stroke="#173e35" stroke-width="2.8" stroke-linejoin="round"/>
      <circle cx="${curX}" cy="${curY}" r="6" fill="#173e35" stroke="#fffefa" stroke-width="2"/>
      <circle cx="${propX}" cy="${propY}" r="6" fill="#874725" stroke="#fffefa" stroke-width="2"/>
      ${xTicks}
      <g font-size="11" font-weight="600">
        <circle cx="${W - 210}" cy="${padT + 8}" r="4.5" fill="#173e35"/><text x="${W - 200}" y="${padT + 12}" fill="#173e35">Current (${fmtUsd(cmp.current.net_resources_annual)})</text>
        <circle cx="${W - 210}" cy="${padT + 25}" r="4.5" fill="#874725"/><text x="${W - 200}" y="${padT + 29}" fill="#874725">Proposed (${fmtUsd(cmp.proposed.net_resources_annual)})</text>
      </g>
    </svg>`;
  $('curve-meta').textContent = `Household of ${cmp.current.household_size} · ${cmp.current.pct_fpl}% FPL · ${cmp.current.pct_smi}% CT SMI`;
}

function renderAll() {
  const { profile, proposedIncome } = readInputs();
  $('lbl-current-income').textContent = fmtUsd(profile.annual_gross_income);
  $('lbl-proposed-income').textContent = fmtUsd(proposedIncome);

  const cmp = compareScenarios(profile, proposedIncome);
  lastComparison = { profile, comparison: cmp };
  const cur = cmp.current;
  const prop = cmp.proposed;

  const netClass = cmp.is_benefits_cliff ? 'kpi-cliff' : (cmp.delta_net_annual >= 0 ? 'kpi-positive' : '');
  $('kpi-strip').innerHTML = `
    <div class="kpi-tile">
      <span class="kpi-label">Current Net Resources</span>
      <span class="kpi-val">${fmtUsd(cur.net_resources_annual)}/yr</span>
      <span class="kpi-sub">${fmtUsd(cur.net_resources_monthly)}/mo · Benefits ${fmtUsd(cur.total_benefits_annual)}/yr</span>
    </div>
    <div class="kpi-tile">
      <span class="kpi-label">Proposed Net Resources</span>
      <span class="kpi-val">${fmtUsd(prop.net_resources_annual)}/yr</span>
      <span class="kpi-sub">${fmtUsd(prop.net_resources_monthly)}/mo · Benefits ${fmtUsd(prop.total_benefits_annual)}/yr</span>
    </div>
    <div class="kpi-tile ${netClass}">
      <span class="kpi-label">${cmp.is_benefits_cliff ? 'Benefits Cliff Alert' : 'Net Resource Change'}</span>
      <span class="kpi-val">${fmtSigned(cmp.delta_net_annual)}/yr</span>
      <span class="kpi-sub">${fmtSigned(cmp.delta_net_monthly)}/mo on ${fmtSigned(cmp.delta_gross_annual)} pay change</span>
    </div>
    <div class="kpi-tile ${cmp.effective_marginal_tax_rate_pct >= 70 ? 'kpi-cliff' : ''}">
      <span class="kpi-label">Effective Marginal Rate</span>
      <span class="kpi-val">${cmp.effective_marginal_tax_rate_pct}%</span>
      <span class="kpi-sub">Taxes ${fmtSigned(cmp.delta_taxes_annual)} · Benefits ${fmtSigned(cmp.delta_benefits_annual)}</span>
    </div>`;

  renderCliffSvg(profile, cmp);

  $('program-grid').innerHTML = cur.programs.map((pr, i) => {
    const pPr = prop.programs[i];
    const delta = Math.round(pPr.annual_value - pr.annual_value);
    const pctBar = Math.min(100, Math.max(0, pr.percent_of_metric));
    const statusLabel = pr.status.replace('_', ' ');
    const deltaHtml = delta !== 0
      ? `<span class="program-delta ${delta < 0 ? 'delta-neg' : 'delta-pos'}">Proposed: ${fmtSigned(delta)}/yr</span>`
      : `<span class="program-delta" style="color:var(--muted);">No change</span>`;
    return `
      <article class="program-card">
        <div class="program-card-head">
          <h3>${pr.name}</h3>
          <span class="status-pill status-${pr.status}">${statusLabel}</span>
        </div>
        <div class="program-amounts">
          <span class="program-annual">${fmtUsd(pr.monthly_value)}/mo <small style="font-weight:500;color:var(--muted);">(${fmtUsd(pr.annual_value)}/yr)</small></span>
          ${deltaHtml}
        </div>
        <div style="font-size:.86rem;font-weight:600;color:var(--ink);">${pr.tier_label}</div>
        <div class="program-meter"><div class="program-meter-fill ${pr.status === 'near_cliff' ? 'near' : ''}" style="width:${pctBar}%"></div></div>
        <p class="program-notes">${pr.notes}</p>
        <a href="${pr.source_url}" target="_blank" rel="noopener noreferrer" style="font-size:.82rem;font-weight:600;">Official 2026–2027 guideline →</a>
      </article>`;
  }).join('');

  renderAgencyPacketWidget($('talking-points-body'), () => ({
    profile: lastComparison.profile,
    proposedIncome: lastComparison.comparison.proposed.annual_gross_income,
    scenarioLabel: activeScenarioLabel,
  }));
}

function shareScenario() {
  recordAnalyticsSubmission({ ...buildAnalyticsPayload({ ...lastComparison, source: 'calculator' }), assessment_mode: 'calculator' });
}

// Only the visitor's own numbers are worth sharing, never the untouched examples.
function onVisitorInput() {
  renderAll();
  shareScenario();
}

async function exportPdf() {
  if (!lastComparison) return;
  recordAnalyticsEvent({
    source: 'calculator',
    eventType: 'pdf_exported',
    assessmentMode: 'calculator',
    ctRegion: lastComparison.profile.region,
  });
  const host = $('talking-points-body');
  const nameVal = host?.querySelector('[data-ap-name]')?.value ?? '';
  const page2Val = host?.querySelector('[data-ap-page2]')?.checked ?? true;
  const packet = buildAgencyPacketData(
    lastComparison.profile,
    lastComparison.comparison.proposed.annual_gross_income,
    {
      applicant_name: nameVal,
      target_agency: $('in-agency-filter').value,
      include_talking_points_page: page2Val,
    },
  );
  await triggerAgencyPdfDownload(packet, activeScenarioLabel);
}

function init() {
  // Check for Questionnaire handoff
  const handoff = loadCalculatorHandoff();
  if (handoff) {
    activeScenarioLabel = 'Screener Handoff Profile';
    setApart(handoff);
    writeInputs(handoff, Math.min(130000, Math.round(handoff.annual_gross_income + 12000)));
    $('handoff-banner').hidden = false;
    document.querySelectorAll('.preset-chip').forEach((b) => b.classList.remove('active'));
  }

  // A screener handoff can hold stand-in rent and income figures, so only the town counts here.
  if (handoff?.town) ownFields.add('town');
  for (const [id, field] of Object.entries(OWN_INPUTS)) {
    $(id).addEventListener('input', () => ownFields.add(field));
  }
  $('btn-toolkit').addEventListener('click', openToolkit);

  // Sync range <-> number inputs
  $('in-current-income').addEventListener('input', (e) => { $('in-current-income-num').value = e.target.value; onVisitorInput(); });
  $('in-current-income-num').addEventListener('input', (e) => { $('in-current-income').value = Math.min(130000, Number(e.target.value) || 0); onVisitorInput(); });
  $('in-proposed-income').addEventListener('input', (e) => { $('in-proposed-income-num').value = e.target.value; onVisitorInput(); });
  $('in-proposed-income-num').addEventListener('input', (e) => { $('in-proposed-income').value = Math.min(130000, Number(e.target.value) || 0); onVisitorInput(); });

  // The screener's split no longer fits once the household itself changes.
  for (const id of ['in-adults', 'in-pregnant', 'in-elderly']) $(id).addEventListener('change', () => setApart());
  for (const id of ['in-adults', 'in-town', 'in-infant', 'in-preschool', 'in-school', 'in-teen', 'in-rent', 'in-utility', 'in-mfj', 'in-pregnant', 'in-elderly', 'in-childcare', 'in-c4k-enrolled', 'in-health-net', 'in-agency-filter']) {
    $(id).addEventListener('change', onVisitorInput);
    $(id).addEventListener('input', onVisitorInput);
  }

  document.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESETS[btn.dataset.preset];
      if (!preset) return;
      activeScenarioLabel = preset.label;
      ownFields.clear();
      setApart();
      resetAnalyticsRun();
      recordAnalyticsEvent({ source: 'calculator', eventType: 'calculator_preset_used', assessmentMode: 'calculator', ctRegion: preset.region });
      document.querySelectorAll('.preset-chip').forEach((b) => b.classList.toggle('active', b === btn));
      writeInputs(preset, preset.proposed_income);
      renderAll();
    });
  });

  document.querySelectorAll('.calc-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.calc-tab').forEach((t) => t.classList.toggle('active', t === tab));
      $('panel-overview').hidden = tab.dataset.tab !== 'overview';
      $('panel-talking-points').hidden = tab.dataset.tab !== 'talking-points';

      if (tab.dataset.tab === 'talking-points' && lastComparison) recordAnalyticsEvent({ source: 'calculator', eventType: 'talking_points_viewed', assessmentMode: 'calculator', ctRegion: lastComparison.profile.region });
    });
  });


  $('btn-export-pdf').addEventListener('click', exportPdf);

  mountAnalyticsConsent($('analytics-consent'));
  renderAll();
  if (handoff) shareScenario();
}

document.addEventListener('DOMContentLoaded', init);
