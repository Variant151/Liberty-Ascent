/**
 * Builds the pieces of the screener's results page. These functions only turn data into
 * page elements. wizard.mjs decides which pieces to show and what the buttons do.
 */
import { usd } from '../shared/money.mjs';
import { element } from './fields.mjs';
import { icon } from '../shared/icons.mjs';
import { known } from './validation.mjs';

export function link(label, url) {
  const node = element('a', label);
  node.href = url;
  // Answers live only in this page, so open other pages beside it.
  if (!url.startsWith('tel:')) {
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  }
  return node;
}

export const programIcons = { snap: 'food', husky: 'health', wic: 'child', ceap: 'heat', care4kids: 'child', eitc: 'tax' };

function resultLinks(row) {
  const links = element('ul', null, 'result-links');
  const addLink = (label, url) => {
    const item = element('li');
    item.append(link(label, url));
    links.append(item);
  };
  const resource = window.CT_RESOURCE_RECORDS.find(record => record.id === row.resource);
  if (resource && resource.url !== row.source) addLink(resource.name, resource.url);
  const form = window.CT_FORM_RECORDS.find(record => record.id === row.form);
  if (form) addLink(form.title, form.officialUrl);
  return links;
}

/** One program. `compact` is for programs someone probably does not need. */
export function resultCard(row, { compact = false } = {}) {
  const article = element('article', null, `assessment-result${compact ? ' compact' : ''}`);
  const title = element('div', null, 'assessment-result-title');
  if (programIcons[row.id] && !compact) {
    const badge = element('span', null, 'result-icon');
    badge.append(icon(programIcons[row.id]));
    title.append(badge);
  }
  const name = element('div');
  name.append(element('h4', row.name));
  if (row.about) name.append(element('p', row.about));
  title.append(name);
  if (row.value && !compact) {
    const value = element('p', null, 'result-value');
    value.append(element('strong', row.value.amount), element('span', row.value.note));
    title.append(value);
  }
  article.append(title);
  const { calcResult } = row;
  if (calcResult?.status === 'near_cliff') {
    article.append(element('p', 'Your income is close to the limit for this program, so ask before your pay changes.', 'calc-cliff-note'));
  }
  if (compact && calcResult) article.append(element('p', `Why: ${calcResult.tier_label}.`));
  for (const line of [...row.matchesText, ...row.existingText]) article.append(element('p', line));

  const more = element('details', null, 'result-more');
  more.append(element('summary', 'What to prepare and confirm'));
  if (row.documents) more.append(element('p', row.documents));
  if (row.missing.length) {
    const missing = element('ul');
    for (const fact of row.missing) missing.append(element('li', fact));
    more.append(element('p', 'The agency will still confirm:', 'result-label'), missing);
  }
  if (calcResult && !compact) {
    more.append(element('p', 'How we estimated this:', 'result-label'), element('p', `${calcResult.tier_label}. ${calcResult.notes}`));
  }
  const links = resultLinks(row);
  if (links.children.length) more.append(links);

  const apply = link(row.kind === 'referral' ? 'Visit the official page' : 'How to apply', row.source);
  apply.className = `button ${compact || row.kind === 'referral' ? 'button-outline' : 'button-dark'}`;
  apply.setAttribute('aria-label', `${apply.textContent}: ${row.name}`);
  const foot = element('div', null, 'result-foot');
  foot.append(apply, more);
  article.append(foot);
  return article;
}

/** A titled list of programs, or nothing when the list is empty. */
export function resultGroup(title, description, rows, options) {
  if (!rows.length) return [];
  const section = element('section', null, 'match-group');
  section.append(element('h3', title), element('p', description), ...rows.map(row => resultCard(row, options)));
  return [section];
}

/** What to do after applying. `open` takes a tool id and carries the answers over. */
export function nextStepsPanel(steps, open) {
  const section = element('section', null, 'next-tools');
  const list = element('ul', null, 'next-step-list');
  for (const { tool, icon: name, title, text } of steps) {
    const control = element('button', null, 'next-step');
    control.type = 'button';
    const copy = element('span');
    copy.append(element('strong', title), element('small', text));
    control.append(icon(name), copy, icon('arrow'));
    control.addEventListener('click', () => open(tool));
    const item = element('li');
    item.append(control);
    list.append(item);
  }
  section.append(element('h3', 'After you apply'), element('p', 'Keep the benefits you get. Each one fills in from your answers.'), list);
  return section;
}

export function noticePanel(snapshot, outside) {
  const dssNotice = !outside && (!known(snapshot.answers.G002) || snapshot.answers.G002 === 'dss');
  const help = element('div', null, 'notice-assistance');
  const appeal = window.CT_FORM_RECORDS.find(record => record.id === 'dss-fair-hearing');
  const tools = element('ul');
  for (const node of [
    link('Open the notice and appeal tools', 'index.html#understand'),
    dssNotice && appeal?.prepForm && link('Prepare a hearing letter for a DSS notice', `index.html?form=${encodeURIComponent(appeal.prepForm)}#prepare-response`),
  ].filter(Boolean)) {
    const item = element('li');
    item.append(node);
    tools.append(item);
  }
  help.append(element('h3', 'Help with a benefits notice'), element('p', 'Follow the dates and instructions printed on your notice.'), tools);
  return help;
}

/** Income, taxes and benefits for the whole household. */
export function financesPanel({ calculation }) {
  const details = element('details', null, 'assessment-details');
  const box = element('div', null, 'calc-summary-banner');
  const grid = element('div', null, 'calc-kpi-grid');
  for (const [label, value, note] of [
    ['Yearly income before taxes', usd(calculation.annual_gross_income), `${calculation.pct_fpl}% of the federal poverty level`],
    ['Estimated taxes', usd(calculation.estimated_taxes_annual), 'Payroll, federal and Connecticut'],
    ['Estimated benefits', `${usd(calculation.total_benefits_annual)} a year`, 'Includes the value of health coverage'],
    ['After taxes and benefits', `${usd(calculation.net_resources_annual)} a year`, 'Includes the value of health coverage'],
  ]) {
    const card = element('div', null, 'calc-kpi');
    card.append(element('span', label, 'calc-kpi-label'), element('strong', value, 'calc-kpi-value'), element('span', note, 'calc-kpi-sub'));
    grid.append(card);
  }
  box.append(grid);
  details.append(element('summary', 'See the full household picture'), box);
  return details;
}
