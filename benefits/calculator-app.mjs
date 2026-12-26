/**
 * Interactive Controller for Liberty Ascent CT Benefits Cliff Calculator (calculator.html).
 * Shares ct-rules-engine.mjs and profile-bridge.mjs with benefits.html.
 */

import { CT_TOWNS, townToRegion } from './ct-towns.mjs';
import { compareScenarios, normalizeProfile } from './ct-rules-engine.mjs';
import { mountCliffChart } from './cliff-chart.mjs';
import { raiseAdvice, usd } from './raise-advice.mjs';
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
import { renderAgencyPacketWidget } from './agency-packet.mjs';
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
const signed = (n) => {
  const v = Math.round(Number(n) || 0);
  return v === 0 ? '$0' : `${v > 0 ? '+' : '\u2212'}${usd(v)}`;
};
const STATUS_LABELS = {
  eligible: 'Likely fit', near_cliff: 'Near the limit', phase_out: 'Shrinking', ineligible: 'Not a match', not_applicable: 'Doesn\u2019t apply',
};

let activeScenarioLabel = PRESETS.hartford_single_parent.label;
let lastComparison = null;
let chart;
let packet;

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

function renderAdvice(profile, comparison) {
  const { tone, title, text, changes } = raiseAdvice(profile, comparison);
  const box = $('raise-advice');
  box.className = `raise-advice is-${tone}`;
  const heading = document.createElement('h2');
  heading.textContent = title;
  const detail = document.createElement('p');
  detail.textContent = text;
  const list = document.createElement('ul');
  list.append(...changes.map(({ label, change, ends }) => {
    const item = document.createElement('li');
    const amount = document.createElement('strong');
    amount.textContent = `${ends ? 'ends, ' : ''}${signed(change)} a year`;
    item.append(`${label}: `, amount);
    return item;
  }));
  box.replaceChildren(heading, detail, ...(changes.length ? [list] : []));
}

/** What happens to one dollar of the pay change, in cents. */
function perDollar({ delta_gross_annual: pay, delta_net_annual: net }) {
  if (!pay) return ['From each extra $1', 'No change yet'];
  const cents = Math.round((net / pay) * 100);
  const amount = `${Math.abs(cents)}\u00a2`;
  return pay > 0
    ? ['From each extra $1', `You ${cents < 0 ? 'lose' : 'keep'} ${amount}`]
    : ['For each $1 less in pay', `You ${cents < 0 ? 'gain' : 'lose'} ${amount}`];
}

function renderTiles(cmp) {
  const { current, proposed } = cmp;
  const warn = cmp.is_benefits_cliff ? 'kpi-cliff' : '';
  $('kpi-strip').innerHTML = [
    ['Now', `${usd(current.net_resources_annual)} a year`, `After taxes, with ${usd(current.total_benefits_annual)} in benefits`, ''],
    ['With the new pay', `${usd(proposed.net_resources_annual)} a year`, `After taxes, with ${usd(proposed.total_benefits_annual)} in benefits`, ''],
    ['Difference', `${signed(cmp.delta_net_annual)} a year`, `${signed(cmp.delta_net_monthly)} a month`, warn || (cmp.delta_net_annual > 0 ? 'kpi-positive' : '')],
    [...perDollar(cmp), `Taxes ${signed(cmp.delta_taxes_annual)}, benefits ${signed(cmp.delta_benefits_annual)}`, warn],
  ].map(([label, value, note, className]) => `
    <div class="kpi-tile ${className}">
      <span class="kpi-label">${label}</span>
      <span class="kpi-val">${value}</span>
      <span class="kpi-sub">${note}</span>
    </div>`).join('');
}

function renderPrograms({ current, program_deltas: deltas }) {
  const grid = $('program-grid');
  // Keep whatever someone opened while they move a slider.
  const open = new Set([...grid.querySelectorAll('details[open]')].map((node) => node.dataset.program));
  grid.innerHTML = current.programs.map((program, index) => {
    const delta = Math.round(deltas[index].delta_annual);
    return `
      <article class="program-card">
        <div class="program-card-head">
          <h3>${program.name}</h3>
          <span class="status-pill status-${program.status}">${STATUS_LABELS[program.status] ?? program.status}</span>
        </div>
        <div class="program-amounts">
          <span class="program-annual">${usd(program.monthly_value)} <small>a month</small></span>
          <span class="program-delta ${delta < 0 ? 'delta-neg' : delta > 0 ? 'delta-pos' : ''}">${delta ? `New pay: ${signed(delta)} a year` : 'No change'}</span>
        </div>
        <p class="program-tier">${program.tier_label}</p>
        <div class="program-meter"><div class="program-meter-fill ${program.status === 'near_cliff' ? 'near' : ''}" data-percent="${Math.min(100, Math.max(0, program.percent_of_metric))}"></div></div>
        <details class="program-more" data-program="${program.key}"${open.has(program.key) ? ' open' : ''}><summary>How we worked this out</summary>
          <p class="program-notes">${program.notes}</p>
          <a href="${program.source_url}" target="_blank" rel="noopener noreferrer">Read the official rules<span class="sr-only"> for ${program.name}</span></a>
        </details>
      </article>`;
  }).join('');
  // The page's security policy blocks style attributes in markup.
  for (const bar of grid.querySelectorAll('[data-percent]')) bar.style.width = `${bar.dataset.percent}%`;
}

function renderAll() {
  const { profile, proposedIncome } = readInputs();
  $('lbl-current-income').textContent = usd(profile.annual_gross_income);
  $('lbl-proposed-income').textContent = usd(proposedIncome);
  const comparison = compareScenarios(profile, proposedIncome);
  lastComparison = { profile, comparison };
  const { household_size: size, pct_fpl: poverty, pct_smi: median } = comparison.current;
  $('curve-meta').textContent = `Household of ${size}. Your pay now is ${poverty}% of the federal poverty level and ${median}% of the state median income.`;
  renderAdvice(profile, comparison);
  renderTiles(comparison);
  chart.update(profile, comparison);
  renderPrograms(comparison);
  packet?.refresh();
}

function shareScenario() {
  recordAnalyticsSubmission({ ...buildAnalyticsPayload({ ...lastComparison, source: 'calculator' }), assessment_mode: 'calculator' });
}

function markExample(active) {
  for (const chip of document.querySelectorAll('.preset-chip')) {
    chip.classList.toggle('active', chip === active);
    chip.setAttribute('aria-pressed', String(chip === active));
  }
}

// Only the visitor's own numbers are worth sharing, never the untouched examples.
function onVisitorInput() {
  activeScenarioLabel = 'Your Numbers';
  markExample();
  renderAll();
  shareScenario();
}

function exportPdf() {
  recordAnalyticsEvent({
    source: 'calculator',
    eventType: 'pdf_exported',
    assessmentMode: 'calculator',
    ctRegion: lastComparison.profile.region,
  });
  return packet.download();
}

function showTab(selected) {
  for (const tab of document.querySelectorAll('.calc-tab')) {
    const on = tab === selected;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  }
  if (selected.id === 'tab-talking-points') recordAnalyticsEvent({ source: 'calculator', eventType: 'talking_points_viewed', assessmentMode: 'calculator', ctRegion: lastComparison.profile.region });
}

function init() {
  chart = mountCliffChart($('cliff-chart'));
  // Check for Questionnaire handoff
  const handoff = loadCalculatorHandoff();
  if (handoff) {
    activeScenarioLabel = 'Screener Handoff Profile';
    setApart(handoff);
    writeInputs(handoff, Math.min(130000, Math.round(handoff.annual_gross_income + 12000)));
    $('handoff-banner').hidden = false;
    markExample();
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
  for (const id of ['in-adults', 'in-town', 'in-infant', 'in-preschool', 'in-school', 'in-teen', 'in-rent', 'in-utility', 'in-mfj', 'in-pregnant', 'in-elderly', 'in-childcare', 'in-c4k-enrolled', 'in-health-net']) {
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
      markExample(btn);
      writeInputs(preset, preset.proposed_income);
      renderAll();
    });
  });

  const tabs = [...document.querySelectorAll('.calc-tab')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => showTab(tab));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      showTab(next);
      next.focus();
    });
  });

  $('btn-export-pdf').addEventListener('click', exportPdf);

  mountAnalyticsConsent($('analytics-consent'));
  renderAll();
  packet = renderAgencyPacketWidget($('talking-points-body'), () => ({
    profile: lastComparison.profile,
    proposedIncome: lastComparison.comparison.proposed.annual_gross_income,
    scenarioLabel: activeScenarioLabel,
  }));
  if (handoff) shareScenario();
}

document.addEventListener('DOMContentLoaded', init);
