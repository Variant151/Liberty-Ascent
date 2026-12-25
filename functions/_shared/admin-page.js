/** Builds the /admin page. It is plain HTML with no scripts. */
import { RANGES } from './admin-reports.js';
import { REPOSITORY, previewUrl } from './admin-status.js';

const NAMES = {
  husky_health: 'HUSKY Health', snap: 'SNAP', care4kids: 'Care 4 Kids', ceap: 'Energy assistance', wic: 'WIC', eitc: 'Tax credits (EITC)',
  eastern: 'Eastern', north_central: 'North Central', northwest: 'Northwest', south_central: 'South Central', southwest: 'Southwest',
  quick: 'Quick', full: 'Full', detailed: 'Detailed', deep: 'Deep',
  understand_notice: 'Understand a notice', find_benefits: 'Find benefits', prepare_response: 'Prepare a response', find_help: 'Find help', explore: 'Just looking',
  husky: 'HUSKY', legal_help: 'Legal help', housing_utilities: 'Housing and utilities', income_work: 'Income and work',
  family_safety: 'Family and safety', basic_needs: 'Basic needs',
  upload_accepted: 'File chosen, accepted', upload_rejected: 'File chosen, refused', camera_accepted: 'Photo taken, accepted', camera_rejected: 'Photo taken, refused',
};
const REPORT_EVENTS = ['report_downloaded', 'report_printed', 'pdf_exported'];
const GITHUB = `https://github.com/${REPOSITORY}`;

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const e = escapeHtml;
const number = (value) => Number(value).toLocaleString('en-US');
const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a');
const nameOf = (key) => NAMES[key] ?? String(key).replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const dayLabel = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const link = (href, text) => `<a href="${e(href)}">${text}</a>`;

const UNAVAILABLE = '<p class="admin-empty">This report could not be read. See the databases under Site status.</p>';
const NOTHING = '<p class="admin-empty">Nothing recorded in this period.</p>';

function sum(rows, test) {
  return rows.filter(test).reduce((total, row) => total + row.event_count, 0);
}

function tile(label, value, note) {
  return `<li><span>${label}</span><strong>${value}</strong><small>${note}</small></li>`;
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
    ${tile('Results shared', number(total), `${percent(cliffs, total)} showed a benefits cliff`)}
  </ul>`;
}

function trend({ daily }, { since, days }) {
  if (daily.error) return UNAVAILABLE;
  if (!daily.rows.length) return NOTHING;
  const totals = Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.parse(since) + i * 86_400_000).toISOString().slice(0, 10);
    return { day, total: sum(daily.rows, (row) => row.day_utc === day) };
  });
  const top = Math.max(...totals.map(({ total }) => total));
  const step = 720 / days;
  const width = Math.min(24, step - 2);
  const bars = totals.map(({ day, total }, i) => {
    const height = total ? Math.max(3, (total / top) * 140) : 0;
    const x = i * step;
    const label = `${dayLabel(day)}: ${number(total)}`;
    // The clear rectangle makes the whole column answer to the pointer.
    return `<g><title>${label}</title><rect class="hit" x="${x.toFixed(1)}" y="0" width="${step.toFixed(1)}" height="160"/>${
      height ? `<path d="M${(x + (step - width) / 2).toFixed(1)} 160v-${(height - 2).toFixed(1)}q0-2 2-2h${(width - 4).toFixed(1)}q2 0 2 2v${(height - 2).toFixed(1)}z"/>` : ''}</g>`;
  }).join('');
  const table = totals.filter(({ total }) => total)
    .map(({ day, total }) => `<tr><th scope="row">${dayLabel(day)}</th><td>${number(total)}</td></tr>`).join('');
  return `<figure class="admin-trend">
    <p class="admin-scale">Busiest day: ${number(top)}</p>
    <svg viewBox="0 0 720 160" role="img" aria-label="Recorded actions per day. The table below lists each day." preserveAspectRatio="none">${bars}</svg>
    <figcaption><span>${dayLabel(totals[0].day)}</span><span>${dayLabel(totals.at(-1).day)}</span></figcaption>
    <details class="disclosure"><summary>Show as a table</summary><table class="admin-table"><thead><tr><th scope="col">Day (UTC)</th><th scope="col">Actions</th></tr></thead><tbody>${table}</tbody></table></details>
  </figure>`;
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
  const rows = ['quick', 'full', 'detailed', 'deep'].map((mode) => {
    const count = (type) => sum(daily.rows, (row) => row.source === 'questionnaire' && row.event_type === type && row.dimension_key === mode);
    return { mode, started: count('assessment_started'), finished: count('assessment_completed'), handoffs: count('questionnaire_to_calculator_handoff') };
  }).filter((row) => row.started || row.finished || row.handoffs);
  if (!rows.length) return NOTHING;
  return `<table class="admin-table"><thead><tr><th scope="col">Length</th><th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Went on to calculator</th></tr></thead><tbody>${
    rows.map((row) => `<tr><th scope="row">${nameOf(row.mode)}</th><td>${number(row.started)}</td><td>${number(row.finished)}<small>${percent(row.finished, row.started)}</small></td><td>${number(row.handoffs)}</td></tr>`).join('')
  }</tbody></table>`;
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

export function renderAdmin({ options, report, status }) {
  const { site, days } = options;
  const choice = (query, text, current) => `<a href="?${query}"${current ? ' aria-current="true"' : ''}>${text}</a>`;
  const card = (title, body, note = '') => `<section class="admin-card"><h3>${title}</h3>${note ? `<p>${note}</p>` : ''}${body}</section>`;
  const monthly = `By calendar month, from ${new Date(`${options.since}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}.`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Admin | Liberty Ascent</title>
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/holiday-theme.css">
  <link rel="stylesheet" href="/admin.css">
</head>
<body class="admin">
  <a class="skip-link" href="#main">Skip to main content</a>
  <header class="site-header"><div class="header-inner">
    <a class="brand" href="/admin"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><path d="M4 35 17 15l7 10 6-8 14 18H4Z"/><path d="M4 39c8-5 13 5 21 0s13 5 21 0"/></svg></span><strong>Liberty Ascent admin</strong></a>
    <nav class="admin-nav" aria-label="Admin"><a href="#previews">Previews</a><a href="#status">Status</a><a href="#reports">Reports</a><a href="/">View site</a></nav>
  </div></header>
  <main id="main" class="section-wrap" tabindex="-1">
    <h1>Site admin</h1>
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
        <a class="button button-outline" href="/admin/export?site=${site}&amp;days=${days}">Download CSV</a>
      </div>
      ${tiles(report)}
      ${card('Activity by day', trend(report, options), 'Every recorded action on the screener and calculator.')}
      <div class="admin-grid">
        ${card('Screener by length', lengths(report))}
        ${card('Programs people may qualify for', bars(report.programs, 'Results showing each program'), 'How many shared results showed each one.')}
        ${card('Regions', bars(report.regions, 'Shared results by region', (row) => `${percent(row.cliffs, row.total)} cliff`), 'Shared results by Care 4 Kids region.')}
        ${card('Reasons for visiting', bars(report.interest, 'Reasons visitors chose'), monthly)}
        ${card('Topics', bars(report.topics, 'Topics visitors chose'), monthly)}
        ${card('Document photos and files', bars(report.uploads, 'Files checked in the notice helper'), monthly)}
      </div>
    </section>
  </main>
</body>
</html>
`;
}
