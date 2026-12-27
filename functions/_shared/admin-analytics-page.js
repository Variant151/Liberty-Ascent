/** Builds the /admin/analytics page. */
import { REGIONS } from '../../shared/codes.mjs';
import {
  NONE, PERIODS, REPORTS, TOOLS, buildHeadlines, buildTables, buildTrends,
} from './admin-analytics.js';
import { NOTHING, adminPage, columnChart, escapeHtml as e, nameOf, number, tile } from './admin-ui.js';
import { SMALLEST_GROUP } from './summary-groups.js';

const UNAVAILABLE = '<p class="admin-empty">This report could not be read. See the databases under Site status on the admin page.</p>';
const HIDDEN = '<span class="admin-hidden">Too few</span>';
const UNITS = { day: 'Busiest day', week: 'Busiest week', month: 'Busiest month' };

function show(cell) {
  if (!cell) return HIDDEN;
  if (cell === NONE) return '–';
  if (cell.as === 'percent') return `${Math.round(cell.value)}%`;
  if (cell.as === 'money') return `${cell.value < 0 ? '-' : ''}$${number(Math.abs(cell.value))}`;
  return number(cell.value);
}

function change({ now, previous }, days) {
  if (days === 'all') return 'All time';
  const before = `the ${days} days before`;
  if (!previous || !now || previous === NONE || now === NONE) return 'Not enough to compare';
  const gap = now.value - previous.value;
  if (!gap) return `Same as ${before}`;
  const direction = gap > 0 ? 'Up' : 'Down';
  if (now.as === 'percent') return `${direction} from ${show(previous)} in ${before}`;
  return previous.value
    ? `${direction} ${Math.round((100 * Math.abs(gap)) / Math.abs(previous.value))}% from ${show(previous)} in ${before}`
    : `Up from 0 in ${before}`;
}

function select(name, label, choices, current) {
  return `<label><span>${label}</span><select name="${name}">${Object.entries(choices)
    .map(([value, text]) => `<option value="${value}"${value === current ? ' selected' : ''}>${e(text)}</option>`).join('')}</select></label>`;
}

function tableCard(table) {
  const top = table.rows ? Math.max(0, ...table.rows.map((row) => row[1]?.value ?? 0)) : 0;
  let body;
  if (table.error) body = UNAVAILABLE;
  else if (table.small) body = `<p class="admin-empty">This needs at least ${SMALLEST_GROUP} shared results, so that no one household can be picked out. This choice has ${table.small}.</p>`;
  else if (!table.rows.some((row) => row.slice(1).some((cell) => cell?.value))) body = NOTHING;
  else {
    const cells = (row) => row.slice(1).map((cell, i) => {
      if (table.bar && i === 0) return `<td class="admin-bar"><progress max="${top}" value="${cell.value}" aria-hidden="true"></progress></td><td>${show(cell)}</td>`;
      return `<td${table.heat && cell && cell !== NONE ? ` class="heat-${Math.min(4, Math.floor(cell.value / 20))}"` : ''}>${show(cell)}</td>`;
    }).join('');
    const [first, ...rest] = table.head;
    body = `<div class="admin-scroll" tabindex="0" role="region" aria-label="${e(table.title)}"><table class="admin-table"><thead><tr><th scope="col">${e(first)}</th>${
      rest.map((name, i) => `<th scope="col"${table.bar && i === 0 ? ' colspan="2"' : ''}>${e(name)}</th>`).join('')}</tr></thead><tbody>${
      table.rows.map((row) => `<tr><th scope="row">${e(row[0])}</th>${cells(row)}</tr>`).join('')}</tbody></table></div>`;
  }
  return `<section class="admin-card"><h3>${e(table.title)}</h3>${table.note ? `<p>${e(table.note)}</p>` : ''}${body}</section>`;
}

export function renderAnalytics(options, data, style) {
  const { site, days, report, tool, region } = options;
  const headlines = buildHeadlines(data, options);
  const trends = report === 'all' || report === 'trends' ? buildTrends(data, options) : [];
  const tables = buildTables(data, options);
  const query = new URLSearchParams({ site, days, report, tool, region });

  const sections = Object.entries(REPORTS).filter(([key]) => key !== 'all' && (report === 'all' || report === key)).map(([key, title]) => {
    const charts = key !== 'trends' ? '' : !trends ? UNAVAILABLE : trends.map((series) => `<section class="admin-card"><h3>${series.title}</h3>${
      columnChart(series.points, { subject: `${series.title} per ${series.unit}`, first: nameOf(series.unit), peak: UNITS[series.unit] })}</section>`).join('');
    const notes = [];
    if (key === 'topics') notes.push(`Counted by calendar month${days === 'all' ? '' : `, from ${new Date(`${options.since}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`}. The tool and region choices don't apply here.`);
    if (key === 'funnel' && region !== 'all') notes.push('This covers every region, because a start is counted before the region is known.');
    if (key === 'permanent') {
      notes.push(`Each month and year is added the next time someone shares a result after it ends, and stays after single results are deleted at 36 months. Groups with fewer than ${SMALLEST_GROUP} results are left out. The period, tool and region choices don't apply here.`);
      notes.push(`<a href="/admin/permanent-totals?site=${site}">Download every breakdown as CSV</a>`);
    }
    return `<details class="admin-report" open><summary><h2>${title}</h2></summary>${notes.map((note) => `<p>${note}</p>`).join('')}
      <div class="admin-grid">${charts}${tables.filter((table) => table.report === key).map(tableCard).join('')}</div></details>`;
  }).join('');

  return adminPage({
    title: 'Advanced analytics',
    style,
    nav: '<a href="/admin">Admin home</a>',
    main: `<h1>Advanced analytics</h1>
    <p class="admin-intro">These numbers come only from visitors who agreed to share, and they count visits, not people. Averages and rates stay hidden for groups with fewer than ${SMALLEST_GROUP} results.</p>
    <form class="admin-choices" method="get" action="/admin/analytics">
      ${select('report', 'Report', REPORTS, report)}
      ${select('site', 'Site', { beta: 'Beta', main: 'Main site' }, site)}
      ${select('days', 'Period', PERIODS, days)}
      ${select('tool', 'Tool', TOOLS, tool)}
      ${select('region', 'Region', { all: 'All regions', ...Object.fromEntries(REGIONS.map((area) => [area, nameOf(area)])) }, region)}
      <button class="button button-dark" type="submit">Show</button>
      <a class="button button-outline" href="/admin/analytics-export?${e(query)}">Download CSV</a>
    </form>
    ${headlines ? `<ul class="admin-tiles">${headlines.map((item) => tile(item.label, item.now ? show(item.now) : '<span class="admin-none">Too few</span>', change(item, days))).join('')}</ul>` : UNAVAILABLE}
    ${region !== 'all' ? '<p class="admin-empty">Starts, finishes and saved reports above cover every region. Results follow your region choice.</p>' : ''}
    ${sections}`,
  });
}
