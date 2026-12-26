/**
 * Shared Personalized Agency Packet Module for BOTH Screener (benefits.html)
 * and Cliff Calculator (calculator.html).
 *
 * Provides:
 *  - mapScreenerToReportProfile(state, overrides)
 *  - buildAgencyPacketData(profile, proposedIncome, opts)
 *  - renderAgencyPacketWidget(container, getContextFn)
 *  - triggerAgencyPdfDownloadOrPrint(profile, proposedIncome, opts)
 */

import {
  buildAgencyTalkingPoints,
  compareScenarios,
  normalizeProfile,
} from './ct-rules-engine.mjs';
import { questionnaireStateToProfile } from './profile-bridge.mjs';
import { CT_TOWNS, townToRegion } from './ct-towns.mjs';
import { downloadCalculatorPdf } from './pdf-export.mjs';

const fmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

export function mapScreenerToReportProfile(state, overrides = {}) {
  const { profile } = questionnaireStateToProfile(state);
  const town = overrides.town || profile.town || '';
  return normalizeProfile({
    ...profile,
    ...overrides,
    town,
    region: town ? townToRegion(town) : profile.region,
  });
}

export function buildAgencyChecklist(profile, comparison, singleIncome) {
  const curMap = Object.fromEntries(comparison.current.programs.map((pr) => [pr.key, pr]));
  const items = [
    `Photo ID + last 4 weeks of pay stubs${singleIncome ? '' : ' and written raise or offer letter'}`,
  ];
  if ((curMap.snap?.annual_value || 0) > 0 || (curMap.ceap?.annual_value || 0) > 0) {
    items.push('Current lease or mortgage statement and most recent heating or utility bill (CT SUA $1,010/mo)');
  }
  if ((curMap.care4kids?.annual_value || 0) > 0 || profile.uses_childcare) {
    items.push('Childcare provider license/rate sheet and parent work or school schedule');
  }
  if ((curMap.husky_health?.annual_value || 0) > 0) {
    items.push('Recent tax return or pay stub showing pre-tax 401(k)/HSA/IRA deductions for MAGI & TMA review');
  }
  if (items.length < 4) {
    items.push('Birth certificates / SSN cards for household members and any recent CT DSS or Access Health CT notices');
  }
  return items.slice(0, 4);
}

export function buildAgencyPacketData(rawProfile, proposedIncome, opts = {}) {
  const profile = normalizeProfile({
    ...rawProfile,
    applicant_name: opts.applicant_name ?? rawProfile.applicant_name ?? '',
    town: opts.town ?? rawProfile.town ?? '',
    target_agency: opts.target_agency ?? rawProfile.target_agency ?? 'all',
    include_talking_points_page: opts.include_talking_points_page ?? rawProfile.include_talking_points_page ?? true,
  });
  const propInc = proposedIncome == null ? profile.annual_gross_income : Number(proposedIncome);
  const singleIncome = Math.abs(propInc - profile.annual_gross_income) < 1;
  const comparison = compareScenarios(profile, propInc);
  const talkingPoints = buildAgencyTalkingPoints(profile, comparison, profile.target_agency);

  if (singleIncome) {
    const cur = comparison.current;
    const townName = CT_TOWNS[profile.town] || profile.town;
    const townLabel = townName ? `${townName}, CT` : 'Connecticut';
    const nameIntro = profile.applicant_name.trim() ? `Hi, my name is ${profile.applicant_name.trim()}. ` : 'Hi, ';
    talkingPoints.opening_script =
      `${nameIntro}I live in ${townLabel} with a household of ${cur.household_size} ` +
      `and current gross income of about ${fmtUsd(cur.annual_gross_income)}/year (${cur.pct_fpl}% FPL / ${cur.pct_smi}% CT SMI). ` +
      `I am applying for and reviewing 2026-2027 Connecticut benefits and want to verify that all eligible deductions (rent/mortgage, Oct 2026 utility allowance, childcare, and pre-tax payroll items) are applied.`;
  }

  const checklist = buildAgencyChecklist(profile, comparison, singleIncome);
  return { profile, proposedIncome: propInc, singleIncome, comparison, talkingPoints, checklist };
}

export async function triggerAgencyPdfDownload(packetData, scenarioLabel = 'Personal Income & Benefits Summary', opts = {}) {
  const { profile, proposedIncome, singleIncome, comparison, talkingPoints, checklist } = packetData;
  if (opts.useServerPdf) {
    try {
      const resp = await fetch('/api/report/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...profile,
          proposed_income: proposedIncome,
          scenario_label: scenarioLabel,
        }),
      });
      if (resp.ok && resp.headers.get('content-type')?.includes('pdf')) {
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'CT-Agency-Benefits-Packet-2026.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      }
    } catch {
      // Fall back to client-side pdf-lib engine cleanly
    }
  }
  await downloadCalculatorPdf({
    profile,
    comparison,
    talkingPoints: profile.include_talking_points_page ? talkingPoints : null,
    checklist,
    singleIncome,
    scenarioLabel,
  });
  return true;
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The screener's Content-Security-Policy blocks style attributes in markup, so
// styles are written as data-css and applied through the CSSOM, which it allows.
function applyStyles(root) {
  for (const node of root.querySelectorAll('[data-css]')) node.style.cssText = node.dataset.css;
}

/**
 * Renders the shared Personalize & Preview Agency Packet card into any container
 * (used identically on Screener results and Calculator Talking Points tab).
 * Returns `refresh` for when the household changes and `download` for the PDF.
 */
export function renderAgencyPacketWidget(container, getBaseContext) {
  if (!container) return undefined;
  const ctx0 = getBaseContext();
  const townOptions = '<option value="">Not specified</option>' + Object.entries(CT_TOWNS)
    .map(([slug, label]) => `<option value="${slug}"${slug === ctx0.profile.town ? ' selected' : ''}>${label}</option>`)
    .join('');

  container.innerHTML = `
    <div class="agency-packet-card" data-css="background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:1.15rem;display:grid;gap:.9rem;">
      <div data-css="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.65rem;">
        <div>
          <div data-css="font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--rust);">One or two page PDF</div>
          <h3 data-css="font-family:var(--display-font);color:var(--navy-deep);margin:.15rem 0 0;">Prepare for a call or visit</h3>
        </div>
        <button type="button" data-ap-download class="calc-btn calc-btn-primary">Download PDF</button>
      </div>

      <div data-css="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.65rem;">
        <label data-css="display:grid;gap:.25rem;font-size:.82rem;font-weight:600;">
          Your name (optional)
          <input type="text" data-ap-name placeholder="Leave blank for write-in line" value="${escapeHtml(ctx0.profile.applicant_name || '')}" data-css="min-height:38px;padding:.35rem .6rem;border:1px solid var(--line);border-radius:8px;background:#fff;">
        </label>
        <label data-css="display:grid;gap:.25rem;font-size:.82rem;font-weight:600;">
          Connecticut town
          <select data-ap-town data-css="min-height:38px;padding:.35rem .6rem;border:1px solid var(--line);border-radius:8px;background:#fff;">${townOptions}</select>
        </label>
        <label data-css="display:grid;gap:.25rem;font-size:.82rem;font-weight:600;">
          Agency
          <select data-ap-agency data-css="min-height:38px;padding:.35rem .6rem;border:1px solid var(--line);border-radius:8px;background:#fff;">
            <option value="all">All agencies</option>
            <option value="dss">DSS (HUSKY and SNAP)</option>
            <option value="access_health">Access Health CT (Covered CT)</option>
            <option value="care4kids">Care 4 Kids</option>
            <option value="ceap">Energy assistance</option>
            <option value="wic">WIC</option>
          </select>
        </label>
      </div>

      <label data-css="display:flex;align-items:center;gap:.5rem;font-size:.86rem;cursor:pointer;">
        <input type="checkbox" data-ap-page2 checked data-css="width:16px;height:16px;accent-color:var(--navy);">
        <span>Add a second page with questions to ask, what to say, and room for notes</span>
      </label>

      <div data-ap-preview data-css="display:grid;gap:.75rem;"></div>
    </div>`;
  applyStyles(container);

  const nameIn = container.querySelector('[data-ap-name]');
  const townIn = container.querySelector('[data-ap-town]');
  const agencyIn = container.querySelector('[data-ap-agency]');
  const page2In = container.querySelector('[data-ap-page2]');
  const prevEl = container.querySelector('[data-ap-preview]');
  const dlBtn = container.querySelector('[data-ap-download]');

  function readPacket() {
    const base = getBaseContext();
    return buildAgencyPacketData(base.profile, base.proposedIncome, {
      applicant_name: nameIn.value,
      town: townIn.value,
      target_agency: agencyIn.value,
      include_talking_points_page: page2In.checked,
    });
  }

  function updatePreview() {
    const pkt = readPacket();
    const tp = pkt.talkingPoints;
    const modeNote = pkt.singleIncome
      ? 'Based on your income now'
      : 'Compares your pay now with the new pay';
    prevEl.innerHTML = `
      <div data-css="font-size:.78rem;font-weight:700;color:var(--muted);">${modeNote} &bull; ${pkt.profile.include_talking_points_page ? 'Two pages' : 'One page'}</div>
      <div class="talking-script" data-css="margin-bottom:0;"><strong>What to say first:</strong> &ldquo;${escapeHtml(tp.opening_script)}&rdquo;</div>
      <div data-css="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:.75rem;">
        <div data-css="background:var(--cream);border:1px solid var(--line);border-radius:10px;padding:.8rem;">
          <strong data-css="font-size:.88rem;color:var(--navy-deep);">Questions to ask (${tp.agency_label})</strong>
          <ul data-css="margin:.4rem 0 0;padding-left:1.1rem;font-size:.84rem;display:grid;gap:.3rem;">
            ${tp.sections.slice(0, 3).flatMap((s) => s.questions.slice(0, 1).map((q) => `<li><strong>${s.agency}:</strong> ${q}</li>`)).join('')}
          </ul>
        </div>
        <div data-css="background:var(--cream);border:1px solid var(--line);border-radius:10px;padding:.8rem;">
          <strong data-css="font-size:.88rem;color:var(--navy-deep);">What to bring</strong>
          <ul data-css="margin:.4rem 0 0;padding-left:1.1rem;font-size:.84rem;display:grid;gap:.3rem;">
            ${pkt.checklist.map((item) => `<li>${item}</li>`).join('')}
          </ul>
        </div>
      </div>`;
    applyStyles(prevEl);
  }

  for (const el of [nameIn, townIn, agencyIn, page2In]) {
    el.addEventListener('input', updatePreview);
    el.addEventListener('change', updatePreview);
  }
  const download = () => triggerAgencyPdfDownload(readPacket(), getBaseContext().scenarioLabel || 'Personal Income & Benefits Summary');
  dlBtn.addEventListener('click', download);
  updatePreview();

  let shownTown = townIn.value;
  return {
    download,
    // Keeps what was typed here, and follows the household's town until someone picks one here.
    refresh() {
      const { town } = getBaseContext().profile;
      if (townIn.value === shownTown && town !== shownTown) {
        townIn.value = town;
        shownTown = townIn.value;
      }
      updatePreview();
    },
  };
}
