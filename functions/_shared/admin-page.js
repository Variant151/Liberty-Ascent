/** Builds the /admin page. It is plain HTML with no scripts. */
import { REPORT_EVENTS, SCREENER_MODES, TOOL_OPENED, TOOL_OPENS } from '../../shared/codes.mjs';
import { REPORTS } from './admin-analytics.js';
import { SMALLEST_GROUP } from './summary-groups.js';
import { RANGES } from './admin-reports.js';
import { REPOSITORY, previewUrl } from './admin-status.js';
import {
  NOTHING, adminPage, columnChart, dayLabel, escapeHtml, link, nameOf, number, percent, tile,
} from './admin-ui.js';

const GITHUB = `https://github.com/${REPOSITORY}`;

const e = escapeHtml;

const UNAVAILABLE = '<p class="admin-empty">This report could not be read. See the databases under Site status.</p>';

function sum(rows, test) {
  return rows.filter(test).reduce((total, row) => total + row.event_count, 0);
}

function tiles({ daily, summary }) {
  if (daily.error || summary.error) return UNAVAILABLE;
  const screener = (type) => sum(daily.rows, (row) => row.source === 'questionnaire' && row.event_type === type);
  const started = screener('assessment_started');
  const finished = screener('assessment_completed');
  const { total, cliffs } = summary.rows[0];
  return `<ul class="admin-tiles">
    ${tile('Screeners started', number(started), 'By visitors who opted in')}
    ${tile('Screeners finished', number(finished), `${percent(finished, started)} of starts`)}
    ${tile('Reports saved', number(sum(daily.rows, (row) => REPORT_EVENTS.includes(row.event_type))), 'Downloaded or printed')}
    ${tile('Results shared', number(total), total < SMALLEST_GROUP ? 'By visitors who opted in' : `${percent(cliffs, total)} showed a benefits cliff`)}
  </ul>`;
}

function trend({ daily }, { since, days }) {
  if (daily.error) return UNAVAILABLE;
  if (!daily.rows.length) return NOTHING;
  const totals = Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.parse(since) + i * 86_400_000).toISOString().slice(0, 10);
    return { day, total: sum(daily.rows, (row) => row.day_utc === day) };
  });
  return columnChart(
    totals.map(({ day, total }) => ({ label: dayLabel(day), total })),
    { subject: 'Recorded actions per day', first: 'Day (UTC)', peak: 'Busiest day' },
  );
}

function bars(section, caption, note) {
  if (section.error) return UNAVAILABLE;
  if (!section.rows.some(({ total }) => total)) return NOTHING;
  const top = Math.max(...section.rows.map(({ total }) => total));
  const body = section.rows.map((row) => `<tr><th scope="row">${e(nameOf(row.name))}</th>
    <td class="admin-bar"><progress max="${top}" value="${row.total}" aria-hidden="true"></progress></td>
    <td>${number(row.total)}${note ? `<small>${note(row)}</small>` : ''}</td></tr>`).join('');
  return `<table class="admin-table"><caption class="sr-only">${caption}</caption><tbody>${body}</tbody></table>`;
}

function lengths({ daily }) {
  if (daily.error) return UNAVAILABLE;
  const rows = SCREENER_MODES.map((mode) => {
    const count = (type) => sum(daily.rows, (row) => row.source === 'questionnaire' && row.event_type === type && row.dimension_key === mode);
    return { mode, started: count('assessment_started'), finished: count('assessment_completed'), handoffs: count('questionnaire_to_calculator_handoff') };
  }).filter((row) => row.started || row.finished || row.handoffs);
  if (!rows.length) return NOTHING;
  return `<table class="admin-table"><thead><tr><th scope="col">Length</th><th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Went on to calculator</th></tr></thead><tbody>${
    rows.map((row) => `<tr><th scope="row">${nameOf(row.mode)}</th><td>${number(row.started)}</td><td>${number(row.finished)}<small>${percent(row.finished, row.started)}</small></td><td>${number(row.handoffs)}</td></tr>`).join('')
  }</tbody></table>`;
}

function toolOpens({ daily }) {
  if (daily.error) return UNAVAILABLE;
  const rows = TOOL_OPENS.map((name) => ({ name, total: sum(daily.rows, (row) => row.event_type === TOOL_OPENED && row.dimension_key === name) }));
  return bars({ rows }, 'After-screener tools opened');
}

function check(state, label, text) {
  const words = { good: 'OK', warn: 'Check', unknown: 'Unknown' };
  return `<li class="is-${state}"><b>${words[state]}</b><div><strong>${label}</strong><span>${text}</span></div></li>`;
}

function statusList({ build, tests, mainSite, databases }) {
  const commit = build.commit ? link(`${GITHUB}/commit/${build.commit}`, e(build.commit.slice(0, 7))) : 'an unknown commit';
  const built = build.builtAt
    ? `, built ${new Date(build.builtAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' })} Eastern` : '';
  const items = [];

  const behind = tests.value && build.commit && tests.value.commit !== build.commit;
  items.push(check(build.commit && !behind ? 'good' : 'unknown', 'This site', `Running ${commit}${built}.${behind ? ' A newer version may still be building.' : ''}`));

  const actions = link(`${GITHUB}/actions`, 'See the runs');
  if (!tests.value) items.push(check('unknown', 'Tests', `GitHub did not answer. ${actions}.`));
  else if (tests.value.state === 'success') items.push(check('good', 'Tests', `The latest beta version passed. ${actions}.`));
  else if (tests.value.state === 'running') items.push(check('unknown', 'Tests', `Running now. ${actions}.`));
  else items.push(check('warn', 'Tests', `The latest beta version did not pass. ${actions}.`));

  const main = link('https://libertyascent.org/', 'libertyascent.org');
  if (mainSite.error) items.push(check('warn', 'Main site', `${main} did not load: ${e(mainSite.error)}.`));
  else items.push(check('good', 'Main site', `${main} is up and shows ${mainSite.value === 'notice' ? 'the private beta notice' : 'the full site'}.`));

  for (const { label, value, error } of databases) {
    if (error) items.push(check('warn', label, `The database could not be read: ${e(error)}.`));
    else if (value.length) items.push(check('warn', label, `Missing ${e(value.join(', '))}. Run <code>npm run db:migrate${label.startsWith('Beta') ? ':beta' : ''}</code>.`));
    else items.push(check('good', label, 'Connected, with every table in place.'));
  }
  return `<ul class="admin-status">${items.join('')}</ul>`;
}

function previewList({ previews }) {
  if (previews.error) return `<p class="admin-empty">GitHub did not answer. ${link(`${GITHUB}/pulls`, 'Open the pull requests on GitHub')}, where each one has a preview link.</p>`;
  const { pulls, openOnly } = previews.value;
  if (!pulls.length) return '<p class="admin-empty">No changes are waiting. A preview appears here when a pull request is opened.</p>';
  const note = openOnly ? '' : '<p class="admin-empty">GitHub is limiting requests, so these are the newest changes, finished ones included.</p>';
  return `${note}<ul class="admin-previews">${pulls.map((pull) => `<li>
    <div><strong>${e(pull.title)}</strong><small>${link(`${GITHUB}/pull/${pull.number}`, `Pull request ${pull.number}`)}${pull.draft ? ', draft' : ''}</small></div>
    <a class="button button-outline" href="${e(pull.url)}">Open preview<span class="sr-only"> of ${e(pull.title)}</span></a>
  </li>`).join('')}</ul>`;
}

export function renderAdmin({ options, report, status, style }) {
  const { site, days } = options;
  const choice = (query, text, current) => `<a href="?${query}"${current ? ' aria-current="true"' : ''}>${text}</a>`;
  const card = (title, body, note = '') => `<section class="admin-card"><h3>${title}</h3>${note ? `<p>${note}</p>` : ''}${body}</section>`;
  const monthly = `By calendar month, from ${new Date(`${options.since}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}.`;
  return adminPage({
    title: 'Admin',
    style,
    nav: '<a href="#previews">Previews</a><a href="#status">Status</a><a href="#reports">Reports</a><a href="/admin/analytics">Analytics</a>',
    main: `<h1>Site admin</h1>
    <div class="admin-columns">
      <section id="previews" aria-labelledby="previews-title">
        <h2 id="previews-title">Previews</h2>
        <p>Each open change has its own private copy of the site. Test entries there never reach the main site's reports.</p>
        ${previewList(status)}
        <p class="admin-links">${link('https://libertyascent.dev/', 'Beta site')}${link(previewUrl('beta'), 'Beta on the preview address')}${link(`${GITHUB}/pulls`, 'Pull requests')}</p>
      </section>
      <section id="status" aria-labelledby="status-title">
        <h2 id="status-title">Site status</h2>
        ${statusList(status)}
        <p class="admin-links">${link('https://dash.cloudflare.com/?to=/:account/workers-and-pages', 'Cloudflare projects')}${link('https://dash.cloudflare.com/?to=/:account/one/access/apps', 'Who can sign in')}${link(`${GITHUB}/blob/beta/SOLO_DEV_PLAYBOOK.md`, 'How-to guide')}</p>
      </section>
    </div>
    <section id="reports" aria-labelledby="reports-title">
      <h2 id="reports-title">Reports</h2>
      <p>These count actions by visitors who agreed to share, not people. Nobody can be identified from them.</p>
      <div class="admin-filters">
        <nav aria-label="Which site">${choice(`site=beta&amp;days=${days}#reports`, 'Beta', site === 'beta')}${choice(`site=main&amp;days=${days}#reports`, 'Main site', site === 'main')}</nav>
        <nav aria-label="Period">${RANGES.map((range) => choice(`site=${site}&amp;days=${range}#reports`, `${range} days`, range === days)).join('')}</nav>
        <details class="admin-menu"><summary>Advanced analytics</summary><ul>${Object.entries(REPORTS).map(([key, name]) => `<li>${link(`/admin/analytics?site=${site}&days=${days}&report=${key}`, name)}</li>`).join('')}</ul></details>
        <a class="button button-outline" href="/admin/export?site=${site}&amp;days=${days}">Download CSV</a>
      </div>
      ${tiles(report)}
      ${card('Activity by day', trend(report, options), 'Every recorded action on the screener, calculator and after-screener tools.')}
      <div class="admin-grid">
        ${card('Screener by length', lengths(report))}
        ${card('After-screener tools opened', toolOpens(report), 'From the results, home, library and letters pages.')}
        ${card('Programs people may qualify for', bars(report.programs, 'Results showing each program'), 'How many shared results showed each one.')}
        ${card('Regions', bars(report.regions, 'Shared results by region', (row) => (row.total < SMALLEST_GROUP ? '' : `${percent(row.cliffs, row.total)} cliff`)), 'Shared results by Care 4 Kids region.')}
        ${card('Reasons for visiting', bars(report.interest, 'Reasons visitors chose'), monthly)}
        ${card('Topics', bars(report.topics, 'Topics visitors chose'), monthly)}
        ${card('Document photos and files', bars(report.uploads, 'Files checked in the notice helper'), monthly)}
      </div>
    </section>`,
  });
}
