import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest as gate } from '../functions/admin/_middleware.js';
import { onRequest as analyticsCsv } from '../functions/admin/analytics-export.js';
import { onRequest as analytics } from '../functions/admin/analytics.js';
import { onRequest as exportCsv } from '../functions/admin/export.js';
import { onRequest as font } from '../functions/admin/fonts/[name].js';
import { onRequest as page } from '../functions/admin/index.js';
import { onRequest as permanentCsv } from '../functions/admin/permanent-totals.js';
import { isAnalyticsAdmin, isInvitedBetaUser } from '../functions/_shared/beta-access.js';
import { previewUrl } from '../functions/_shared/admin-status.js';

const root = new URL('../', import.meta.url);
const issuer = 'https://admin-fixture.cloudflareaccess.com';
const admin = 'a'.repeat(64);
const today = new Date().toISOString().slice(0, 10);

// One key for the whole file, because the sign-in check remembers keys for a minute.
const { privateKey, publicKey } = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
}, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'fixture' };

function database(t, folder, seed = '') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const file of readdirSync(new URL(folder, root)).sort()) db.exec(readFileSync(new URL(`${folder}/${file}`, root), 'utf8'));
  db.exec(seed);
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { prepare };
}

function environment(t, build = { branch: 'beta', commit: 'abcdef1234567890', release: 'notice', builtAt: '2026-12-25T15:00:00Z' }) {
  return {
    ANALYTICS_ACCESS_TEAM_DOMAIN: issuer,
    ANALYTICS_ACCESS_AUD: admin,
    ASSETS: {
      fetch: async (url) => (url.pathname === '/build-info.json'
        ? Response.json(build) : new Response(readFileSync(new URL(`.${url.pathname}`, root)))),
    },
    BETA_COUNTS_DB: database(t, 'migrations', "INSERT INTO interest_counts VALUES (strftime('%Y-%m', 'now'), 'find_benefits', 4)"),
    BETA_CALC_ANALYTICS_DB: database(t, 'migrations-calculator', `INSERT INTO shared_daily_counts VALUES
      ('${today}', 'questionnaire', 'assessment_started', 'quick', 8), ('${today}', 'questionnaire', 'assessment_completed', 'quick', 6),
      ('2020-01-01', 'questionnaire', 'assessment_started', 'quick', 999)`),
    DB: database(t, 'migrations', 'DROP TABLE document_upload_counts'),
    CALC_ANALYTICS_DB: database(t, 'migrations-calculator', `INSERT INTO shared_daily_counts VALUES ('${today}', 'questionnaire', 'assessment_started', '=1+1', 3)`),
  };
}

async function signer(t, pulls = [], refs = null) {
  t.mock.method(globalThis, 'fetch', async (address) => {
    const url = String(address);
    if (url.startsWith(issuer)) return Response.json({ keys: [jwk] });
    if (url.includes('/pulls')) return pulls ? Response.json(pulls) : new Response('', { status: 403 });
    if (url.includes('/info/refs')) return refs ? new Response(refs) : new Response('', { status: 500 });
    if (url.includes('/runs')) return Response.json({ workflow_runs: [{ head_sha: 'abcdef1234567890', conclusion: 'success' }] });
    return new Response('<title>Liberty Ascent | Connecticut Private Beta</title>');
  });
  return async (claims = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const unsigned = [{ alg: 'RS256', kid: jwk.kid }, {
      iss: issuer, aud: [admin], type: 'app', exp: now + 600, nbf: now - 10, sub: 'owner', email: 'owner@example.test', ...claims,
    }].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(unsigned));
    return `${unsigned}.${Buffer.from(signature).toString('base64url')}`;
  };
}

const visit = (env, path, token, handler = page) => {
  const request = new Request(`https://libertyascent.dev${path}`, { headers: token ? { 'Cf-Access-Jwt-Assertion': token } : {} });
  const context = { request, env, data: {}, params: { name: path.split('/').at(-1) } };
  return gate({ ...context, next: () => handler(context) });
};

test('admin pages open only for a valid admin sign-in', async (t) => {
  const env = environment(t);
  const sign = await signer(t);
  const past = Math.floor(Date.now() / 1000) - 60;
  for (const token of [undefined, 'x.y.z', await sign({ aud: ['b'.repeat(64)] }), await sign({ exp: past }), await sign({ iss: 'https://other.cloudflareaccess.com' })]) {
    for (const handler of [page, exportCsv, analytics, analyticsCsv, permanentCsv]) {
      const response = await visit(env, '/admin', token, handler);
      assert.equal(response.status, 403);
      assert.doesNotMatch(await response.text(), /Screeners|day_utc|measure/);
    }
  }
  assert.equal((await visit({ ...env, ANALYTICS_ACCESS_AUD: undefined }, '/admin', await sign())).status, 403);
  const response = await visit(env, '/admin', await sign());
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.match(response.headers.get('Content-Security-Policy'), /default-src 'none'/);
});

test("Claude's key opens the admin pages but not the downloads", async (t) => {
  const env = environment(t);
  const sign = await signer(t);
  const now = Math.floor(Date.now() / 1000);
  // Cloudflare's own example of this sign-in has no nbf.
  const key = { sub: '', email: undefined, nbf: undefined, iat: now - 10, common_name: `${'c'.repeat(32)}.access` };
  const token = await sign(key);
  assert.equal((await visit(env, '/admin', token)).status, 200);
  assert.equal((await visit(env, '/admin/analytics', token, analytics)).status, 200);
  for (const [path, handler] of [['/admin/export', exportCsv], ['/admin/analytics-export', analyticsCsv], ['/admin/permanent-totals', permanentCsv],
    ['/admin//export', exportCsv], ['/admin/%65xport', exportCsv], ['/admin/anything-new', page]]) {
    assert.equal((await visit(env, path, token, handler)).status, 403, path);
  }
  for (const claims of [{ ...key, common_name: 'someone' }, { ...key, common_name: undefined }, { ...key, aud: ['b'.repeat(64)] },
    { ...key, sub: 'owner' }, { ...key, email: 'x' },
    { ...key, iat: undefined }, { ...key, iat: now + 600 }, { nbf: undefined, iat: now - 10 }]) {
    assert.equal((await visit(env, '/admin', await sign(claims))).status, 403);
  }
  const request = new Request('https://libertyascent.dev/', { headers: { 'Cf-Access-Jwt-Assertion': token } });
  assert.equal(await isAnalyticsAdmin(request, env), false);
  assert.equal(await isInvitedBetaUser(request, { BETA_ACCESS_TEAM_DOMAIN: issuer, BETA_ACCESS_AUD: admin }), false);
});

test('the wrangler settings name the admin sign-in', () => {
  const config = readFileSync(new URL('wrangler.toml', root), 'utf8');
  assert.match(config, /^ANALYTICS_ACCESS_TEAM_DOMAIN = "https:\/\/[a-z\d-]+\.cloudflareaccess\.com"$/m);
  assert.match(config, /^ANALYTICS_ACCESS_AUD = "[a-f\d]{64}"$/m);
});

test('reports use the chosen site and period', async (t) => {
  const env = environment(t);
  const token = await (await signer(t))();
  const beta = await (await visit(env, '/admin?days=7', token)).text();
  assert.match(beta, /Screeners started<\/span><strong>8</);
  assert.match(beta, /75% of starts/);
  assert.match(beta, /Find benefits/);
  const main = await (await visit(env, '/admin?site=main&days=7', token)).text();
  assert.match(main, /Screeners started<\/span><strong>3</);
  // A missing table is named, and leaves the rest of the page working.
  assert.match(main, /Missing document_upload_counts\. Run <code>npm run db:migrate</);
  assert.match(main, /This report could not be read/);

  const csv = await (await visit(env, '/admin/export?site=beta&days=30', token, exportCsv)).text();
  assert.equal(csv, `day_utc,source,event_type,dimension_key,event_count\n${today},questionnaire,assessment_completed,quick,6\n${today},questionnaire,assessment_started,quick,8\n`);
  assert.match(await (await visit(env, '/admin/export?site=main', token, exportCsv)).text(), /,'=1\+1,3\n/);
});

test('open pull requests link to their previews, and their text is escaped', async (t) => {
  const pull = (number, title, name = 'Variant151/Liberty-Ascent') => ({ number, title, draft: false, head: { ref: 'claude/project-thread-w5vf9r', repo: { full_name: name } } });
  const token = await (await signer(t, [pull(7, '<script>alert(1)</script>'), pull(8, 'From a fork', 'someone/Liberty-Ascent')]))();
  const html = await (await visit(environment(t), '/admin', token)).text();
  assert.match(html, /https:\/\/claude-project-thread-w5vf9r\.liberty-ascent-pages\.pages\.dev\//);
  assert.doesNotMatch(html, /<script|From a fork/);
  assert.equal(previewUrl('Fix/Big_Thing--now'), 'https://fix-big-thing-now.liberty-ascent-pages.pages.dev/');
});

test('the page still loads when GitHub and the build details are unavailable', async (t) => {
  const token = await (await signer(t, null))();
  const env = environment(t);
  env.ASSETS.fetch = async () => new Response('', { status: 404 });
  const html = await (await visit(env, '/admin', token)).text();
  assert.match(html, /GitHub did not answer/);
  assert.match(html, /Running an unknown commit/);
});

test('previews still list when GitHub limits its API', async (t) => {
  const [one, two] = ['1'.repeat(40), '2'.repeat(40)];
  const refs = `0000${one} HEAD\0symref=HEAD:refs/heads/main\n003d${one} refs/heads/beta\n003d${one} refs/heads/fix/old\n003d${two} refs/heads/fix/new\n003d${one} refs/pull/9/head\n003d${two} refs/pull/10/head\n0000`;
  const token = await (await signer(t, null, refs))();
  const html = await (await visit(environment(t), '/admin', token)).text();
  assert.match(html, /finished ones included/);
  assert.match(html, /fix-new\.liberty-ascent-pages[^]*fix-old\.liberty-ascent-pages/);
});

const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

// Six results this month (four of them cliffs, five in Eastern) and ten in the month before.
function analyticsSeed() {
  const result = (id, day, { source = 'calculator', mode = 'calculator', region = 'eastern', raise = 8000, cliff = 0, status = 'eligible' } = {}) => `
    INSERT INTO shared_summaries VALUES ('${id}', '${day}', '${source}', '${mode}', '2026-2027', '${region}', 3, 38000, ${38000 + raise}, 140, 40, 12000, 50000, 51000, 1000, ${cliff ? 120 : 40}, ${cliff});
    INSERT INTO shared_program_results VALUES ('${id}', 'snap', '${status}', 3000);`;
  const event = (day, type, mode = 'quick') => `INSERT INTO shared_events (day_utc, source, event_type, assessment_mode, ct_region) VALUES ('${day}', 'questionnaire', '${type}', '${mode}', 'unknown');`;
  return [
    ...[1, 1, 1, 1, 0].map((cliff, i) => result(`now${i}`, daysAgo(i), { cliff, status: i ? 'eligible' : 'near_cliff' })),
    result('now5', daysAgo(2), { source: 'questionnaire', mode: 'quick', region: 'southwest', raise: 10000, status: 'ineligible' }),
    ...Array.from({ length: 10 }, (_, i) => result(`old${i}`, daysAgo(35))),
    `INSERT INTO shared_daily_counts VALUES ('${today}', 'questionnaire', 'tool_opened', 'hours-log', 3), ('${today}', 'site', 'tool_opened', 'hours-log', 1);`,
    ...Array.from({ length: 8 }, () => event(today, 'assessment_started')),
    ...Array.from({ length: 6 }, () => event(today, 'assessment_completed')),
    ...Array.from({ length: 4 }, () => event(daysAgo(40), 'assessment_started')),
  ].join('');
}

async function advanced(t) {
  const env = environment(t);
  env.BETA_CALC_ANALYTICS_DB = database(t, 'migrations-calculator', analyticsSeed());
  const token = await (await signer(t))();
  return {
    env,
    html: async (query = '') => (await visit(env, `/admin/analytics${query}`, token, analytics)).text(),
    csv: async (query = '') => (await visit(env, `/admin/analytics-export${query}`, token, analyticsCsv)).text(),
  };
}

test('advanced analytics compares periods and reports the right totals', async (t) => {
  const { html, csv } = await advanced(t);
  const lines = await csv('?days=30');
  for (const line of [
    'Summary,This period,Screeners started,Value,8,count', 'Summary,Period before,Screeners started,Value,4,count',
    'Summary,This period,Finish rate,Value,75,percent', 'Summary,This period,Results shared,Value,6,count',
    'Summary,Period before,Results shared,Value,10,count', 'Summary,This period,Showed a benefits cliff,Value,66.7,percent',
    'Raises and benefits cliffs,Size of the raise people try,"$5,001 to $10,000",Results,5,count',
    'Raises and benefits cliffs,Size of the raise people try,"$5,001 to $10,000",Benefits cliff,80,percent',
    'Raises and benefits cliffs,How much of a raise people keep,"Keep nothing, or lose money",Results,4,count',
    'Income and household size,Household size,3 people,Results,6,count',
    'Programs,Program results,SNAP,Likely,5,count', 'Programs,Program results,SNAP,Close to the limit,1,count',
    'Regions,Likely programs by region,SNAP,Eastern,100,percent',
    'Reasons and topics,After-screener tools opened,Work hours log,Opened,4,count',
    'Reasons and topics,After-screener tools opened,Work hours log,From screener results,3,count',
  ]) assert.ok(lines.split('\n').includes(line), `${line}\nmissing from\n${lines}`);

  const { env } = await advanced(t);
  assert.match(await (await visit(env, '/admin?days=7', await (await signer(t))())).text(), /Work hours log<\/th>[^]*?<td>4</);
  const page = await html('?days=30');
  assert.match(page, /Screeners started<\/span><strong>8<\/strong><small>Up 100% from 4 in the 30 days before/);
  assert.doesNotMatch(page, /could not be read|NaN|undefined|Infinity/);
  for (const days of ['7', '90', '365', 'all']) assert.doesNotMatch(await html(`?days=${days}`), /could not be read|NaN|undefined|Infinity/);
});

test('advanced analytics never describes a group of fewer than five', async (t) => {
  const { html, csv } = await advanced(t);
  // One result in Southwest: its region row has no rate, and choosing the region hides the detail.
  assert.match(await csv('?days=30'), /Regions,Results by region,Southwest,Avg\. income,too few,/);
  const lines = await csv('?days=30&region=southwest');
  assert.doesNotMatch(lines, /Household size|Yearly income|Program results/);
  assert.match(lines, /Showed a benefits cliff,Value,too few/);
  assert.match(await html('?days=30&region=southwest'), /This choice has 1\./);
});

test('advanced analytics filters by report and tool, and ignores unknown choices', async (t) => {
  const { html, csv } = await advanced(t);
  assert.match(await csv('?tool=calculator'), /This period,Results shared,Value,5,count/);
  assert.match(await csv('?tool=quick'), /This period,Results shared,Value,1,count/);
  const funnel = await html('?report=funnel');
  assert.match(funnel, /Screener steps/);
  assert.doesNotMatch(funnel, /Results by region|Household size<\/h3>/);
  const odd = await html(`?region=${encodeURIComponent("eastern' OR 1=1 --")}&tool=x&days=9999&report=<script>`);
  assert.match(odd, /<option value="30" selected>/);
  assert.doesNotMatch(odd, /<script|OR 1=1/);
});

test('a missing table leaves the rest of advanced analytics working', async (t) => {
  const { env, html } = await advanced(t);
  env.BETA_COUNTS_DB = undefined;
  const page = await html();
  assert.match(page, /could not be read/);
  assert.match(page, /Results by region/);
});

test('admin pages need nothing from outside /admin, which has a different sign-in', async (t) => {
  const env = environment(t);
  const token = await (await signer(t))();
  for (const handler of [page, analytics]) {
    const response = await visit(env, '/admin', token, handler);
    const html = await response.text();
    const [, nonce, css] = /<style nonce="([^"]+)">([^]*?)<\/style>/.exec(html);
    assert.ok(response.headers.get('Content-Security-Policy').includes(`style-src 'nonce-${nonce}'`));
    assert.match(css, /\.site-header[^]*\.admin-tiles/);
    assert.doesNotMatch(html.replace(css, ''), /<link|<img|<script/);
    for (const [, url] of css.matchAll(/@font-face[^}]*url\("([^"]+)"\)/g)) {
      assert.match(url, /^\/admin\/fonts\//);
      assert.equal((await visit(env, url, token, font)).status, 200);
    }
  }
  assert.equal((await visit(env, '/admin/fonts/DMSans.woff2', undefined, font)).status, 403);
  assert.equal((await visit(env, '/admin/fonts/..%2fx', token, font)).status, 404);
});

test('permanent totals show on the analytics page and download in full', async (t) => {
  const env = environment(t);
  env.BETA_CALC_ANALYTICS_DB = database(t, 'migrations-calculator', `
    INSERT INTO permanent_totals VALUES ('2027', 'all', 'all', 40, 10, 38000, 9000, 4000), ('2027-03', 'all', 'all', 8, 2, 41000, 7000, 3000),
      ('2027', 'region+income', 'eastern+under_20k', 6, 1, 15000, 12000, 5000);
    INSERT INTO permanent_program_totals VALUES ('2027', 'all', 'all', 'snap', 40, 20, 3, 4, 3100)`);
  const token = await (await signer(t))();
  const html = await (await visit(env, '/admin/analytics?report=permanent', token, analytics)).text();
  assert.match(html, /Results by year[\s\S]*2027[\s\S]*25%[\s\S]*\$38,000/);
  assert.match(html, /Mar 2027/);
  const csv = await (await visit(env, '/admin/permanent-totals?site=beta', token, permanentCsv)).text();
  assert.match(csv, /2027,region\+income,eastern\+under_20k,,6,1,15000,12000,5000,,,,/);
  assert.match(csv, /2027,all,all,snap,40,,,,,20,3,4,3100/);
});
