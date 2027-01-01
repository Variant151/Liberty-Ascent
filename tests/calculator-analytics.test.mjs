import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { compareScenarios } from '../benefits/ct-rules-engine.mjs';
import { buildAnalyticsPayload } from '../benefits/profile-bridge.mjs';
import { onRequest as analytics } from '../functions/api/calculator/analytics.js';
import { onRequest as events } from '../functions/api/calculator/events.js';
import { onRequest as exportRows } from '../functions/api/calculator/export.js';
import { onRequest as submissions } from '../functions/api/calculator/submissions.js';
import { onRequest as toolOpens } from '../functions/api/tool-opens.js';

const origin = 'https://liberty.example';
const migration = (name) => readFileSync(new URL(`../migrations-calculator/${name}`, import.meta.url), 'utf8');
const original = migration('0001_calculator_analytics.sql');
const optIn = migration('0002_opt_in_analytics.sql');
const permanent = migration('0003_permanent_totals.sql');
const event = { source: 'questionnaire', event_type: 'assessment_started', assessment_mode: 'quick', ct_region: 'unknown' };

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(original + optIn + permanent);
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args),
    run: () => db.prepare(sql).run(...args),
  });
  return {
    db,
    env: {
      MAIN_SITE_HOSTNAME: 'liberty.example',
      CALC_ANALYTICS_DB: {
        prepare,
        async batch(statements) {
          db.exec('BEGIN');
          try {
            for (const statement of statements) statement.run();
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        },
      },
    },
  };
}

function post(handler, env, body, headers = {}) {
  return handler({
    env,
    request: new Request(`${origin}/api/calculator/x`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  });
}

function summary(proposed = 54000, profile = {}) {
  const household = { annual_gross_income: 38123, children_infant_toddler: 1, region: 'eastern', ...profile };
  return {
    id: '11111111-1111-4111-8111-111111111111',
    ...buildAnalyticsPayload({ profile: household, comparison: compareScenarios(household, proposed) }).summary,
    assessment_mode: 'calculator',
  };
}

test('a rounded summary is stored once per run, with no raw answers', async (t) => {
  const { db, env } = database(t);
  assert.equal((await post(submissions, env, summary())).status, 201);
  assert.equal((await post(submissions, env, summary(70000))).status, 201);

  const rows = db.prepare('SELECT * FROM shared_summaries').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].current_income, 38000);
  assert.equal(rows[0].proposed_income, 70000);
  assert.match(rows[0].day_utc, /^\d{4}-\d\d-\d\d$/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shared_program_results').get().n, 6);
  assert.equal(db.prepare('SELECT event_count FROM shared_daily_counts').get().event_count, 1);
});

test('summaries from varied households pass the same limits the browser rounds to', async (t) => {
  const { env } = database(t);
  for (const profile of [
    { annual_gross_income: 0 },
    { annual_gross_income: 499999.99, adults: 2, married_filing_jointly: true },
    { annual_gross_income: 1, children_teen: 6, children_school_age: 6, children_preschool: 6, children_infant_toddler: 6, adults: 8 },
    { annual_gross_income: 19500, elderly_or_disabled: true, pregnant: true },
  ]) {
    for (const proposed of [0, 2, 38124, 500000]) {
      const body = summary(proposed, profile);
      const response = await post(submissions, env, body);
      assert.equal(response.status, 201, JSON.stringify(body));
    }
  }
});

test('unrounded, unexpected, oversized and cross-site data is refused', async (t) => {
  const { db, env } = database(t);
  const good = summary();
  for (const body of [
    { ...good, current_income: 38123 },
    { ...good, applicant_name: 'Private Name' },
    { ...good, id: 'x' },
    { ...good, ct_region: 'hartford' },
    { ...good, programs: good.programs.slice(1) },
    { ...good, programs: good.programs.map((program) => ({ ...program, tier_label: 'text' })) },
    [], 'not json',
  ]) assert.equal((await post(submissions, env, body)).status, 400);
  assert.equal((await post(submissions, env, 'x'.repeat(2049))).status, 413);
  assert.equal((await post(submissions, env, good, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await post(submissions, env, good, { 'Content-Type': 'text/plain' })).status, 415);

  for (const body of [{ ...event, metadata: { note: 'text' } }, { ...event, event_type: 'other' }, { ...event, ct_region: 'free text' }]) {
    assert.equal((await post(events, env, body)).status, 400);
  }
  for (const table of ['shared_summaries', 'shared_events', 'shared_daily_counts']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0);
  }
});

test('tool opens add to a daily total and keep no row for the visit', async (t) => {
  const { db, env } = database(t);
  const open = { tool: 'bill-check', source: 'questionnaire' };
  for (let i = 0; i < 2; i++) assert.equal((await post(toolOpens, env, open)).status, 201);
  for (const body of [{ ...open, tool: 'monthly-budget' }, { ...open, source: 'x' }, { ...open, town: 'hartford' }]) {
    assert.equal((await post(toolOpens, env, body)).status, 400);
  }
  const { day_utc: day, ...row } = db.prepare('SELECT * FROM shared_daily_counts').get();
  assert.match(day, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(row, { source: 'questionnaire', event_type: 'tool_opened', dimension_key: 'bill-check', event_count: 2 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shared_events').get().n, 0);
});

test('events reach the funnel report', async (t) => {
  const { db, env } = database(t);
  assert.equal((await post(events, env, event)).status, 201);
  assert.equal((await post(events, env, { ...event, event_type: 'assessment_completed' })).status, 201);
  const funnel = db.prepare('SELECT * FROM v_assessment_mode_funnel').get();
  assert.equal(funnel.starts, 1);
  assert.equal(funnel.completions, 1);
});

test('summaries and events are deleted after 36 months, and totals are kept', async (t) => {
  const { db, env } = database(t);
  const age = (table, when) => db.exec(`UPDATE ${table} SET day_utc = date('now', ${when})`);
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const tables = ['shared_summaries', 'shared_program_results', 'shared_events'];
  const second = { ...summary(), id: '22222222-2222-4222-8222-222222222222' };

  // These periods are already counted, so expired records can go.
  for (let month = 0; month < 40; month += 1) {
    db.exec(`INSERT OR IGNORE INTO permanent_periods VALUES (strftime('%Y-%m', 'now', 'start of month', '-${month} months'), '');
      INSERT OR IGNORE INTO permanent_periods VALUES (strftime('%Y', 'now', 'start of month', '-${month} months'), '')`);
  }
  await post(submissions, env, summary());
  await post(events, env, event);
  for (const table of ['shared_summaries', 'shared_events', 'shared_daily_counts']) age(table, "'-36 months'");
  await post(events, env, event);
  assert.deepEqual(tables.map(count), [1, 6, 2], 'records are kept for the full 36 months');

  for (const table of ['shared_summaries', 'shared_events']) age(table, "'-36 months', '-1 day'");
  await post(submissions, env, second);
  assert.deepEqual(tables.map(count), [1, 6, 0]);
  assert.equal(db.prepare('SELECT id FROM shared_summaries').get().id, second.id);

  age('shared_summaries', "'-37 months'");
  await post(events, env, event);
  assert.deepEqual(tables.map(count), [0, 0, 1], 'a new event clears old summaries too');
  assert.equal(db.prepare('SELECT SUM(event_count) AS n FROM shared_daily_counts').get().n, 5);
});

test('finished months and years become permanent totals before anything is deleted', async (t) => {
  const { db, env } = database(t);
  const all = (sql) => db.prepare(sql).all().map((row) => ({ ...row }));
  const id = (n) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
  // Six eastern results and one northwest result, all from March four years ago.
  const year = new Date().getUTCFullYear() - 4;
  for (let n = 1; n <= 7; n += 1) {
    await post(submissions, env, { ...summary(54000, n === 7 ? { region: 'northwest' } : {}), id: id(n) });
  }
  db.exec(`UPDATE shared_summaries SET day_utc = '${year}-03-31'`);

  let shares = 0;
  while (all("SELECT * FROM shared_summaries WHERE day_utc < '2100' AND day_utc LIKE '%-03-31'").length && shares < 80) {
    await post(events, env, event);
    shares += 1;
    if (shares === 1) assert.deepEqual(all('SELECT period FROM permanent_periods'), [{ period: `${year}-03` }]);
  }
  assert.ok(shares > 1 && shares < 80, 'expired results go once every period is counted');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shared_program_results').get().n, 0);

  const totals = (period) => all(`SELECT breakdown, group_name, results FROM permanent_totals WHERE period = '${period}' AND breakdown LIKE '%region%' ORDER BY breakdown`);
  assert.deepEqual(totals(`${year}-03`), [{ breakdown: 'region', group_name: 'eastern', results: 6 }]);
  assert.deepEqual(totals(year), [
    { breakdown: 'region', group_name: 'eastern', results: 6 },
    { breakdown: 'region+household_size', group_name: 'eastern+3', results: 6 },
    { breakdown: 'region+income', group_name: 'eastern+35k_to_50k', results: 6 },
  ]);
  const [whole] = all(`SELECT * FROM permanent_totals WHERE period = '${year}' AND breakdown = 'all'`);
  assert.equal(whole.results, 7);
  assert.equal(whole.avg_income, 38000);
  assert.ok(Number.isInteger(whole.avg_net_change / 1000));
  assert.equal(all(`SELECT * FROM permanent_program_totals WHERE period = '${year}' AND breakdown = 'all'`).length, 6);
  assert.equal(db.prepare('SELECT MIN(results) AS n FROM permanent_program_totals').get().n, 6);
});

test('summaries are still saved, and none are deleted, before the totals tables exist', async (t) => {
  const { db, env } = database(t);
  t.mock.method(console, 'error', () => {});
  await post(submissions, env, summary());
  db.exec("UPDATE shared_summaries SET day_utc = '2020-01-01'; DROP TABLE permanent_periods");
  assert.equal((await post(submissions, env, { ...summary(), id: '22222222-2222-4222-8222-222222222222' })).status, 201);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shared_summaries').get().n, 2);
});

test('reports need their own verified sign-in and stay closed when it is not configured', async (t) => {
  const { env } = database(t);
  await post(submissions, env, summary());
  const { privateKey, publicKey } = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'fixture' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [jwk] }));
  const issuer = 'https://admin-fixture.cloudflareaccess.com';
  const admin = 'a'.repeat(64);
  const beta = 'b'.repeat(64);
  const now = Math.floor(Date.now() / 1000);
  const sign = async (aud) => {
    const unsigned = [{ alg: 'RS256', kid: jwk.kid }, {
      iss: issuer, aud: [aud], type: 'app', exp: now + 600, nbf: now - 10, sub: 'owner', email: 'owner@example.test',
    }].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(unsigned));
    return `${unsigned}.${Buffer.from(signature).toString('base64url')}`;
  };
  const configured = {
    ...env, ANALYTICS_ACCESS_TEAM_DOMAIN: issuer, ANALYTICS_ACCESS_AUD: admin,
    BETA_ACCESS_TEAM_DOMAIN: issuer, BETA_ACCESS_AUD: beta,
  };
  const get = (handler, bindings, token) => handler({
    env: bindings,
    request: new Request(`${origin}/api/calculator/x`, { headers: token ? { 'Cf-Access-Jwt-Assertion': token } : {} }),
  });

  for (const handler of [analytics, exportRows, submissions, events]) {
    assert.equal((await get(handler, env, await sign(admin))).status, 403);
    assert.equal((await get(handler, configured)).status, 403);
    assert.equal((await get(handler, configured, await sign(beta))).status, 403);
    assert.equal((await get(handler, configured, await sign(admin))).status, 200);
  }
  const report = await (await get(analytics, configured, await sign(admin))).json();
  assert.equal(report.total_submissions, 1);
  assert.match(await (await get(exportRows, configured, await sign(admin))).text(), /eastern,3,38000,54000,.*,-1500,110,1/);
});

test('the browser sends nothing without consent, and stops when it is withdrawn', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push([url, JSON.parse(options.body)]);
    return new Response(null, { status: 201 });
  });
  const client = await import('../benefits/analytics-client.mjs');
  const { id, assessment_mode: mode, ...values } = summary();
  const share = () => client.recordAnalyticsSubmission({ summary: values, assessment_mode: mode, topics: ['health'] });
  const settle = () => t.mock.timers.tick(5000);

  assert.equal(client.hasConsent(), false);
  await client.recordAnalyticsEvent({ eventType: 'pdf_exported' });
  share();
  settle();
  assert.deepEqual(sent, []);

  client.setConsent(true);
  settle();
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0][1]).sort(), Object.keys(summary()).sort());
  await client.recordAnalyticsEvent({ eventType: 'pdf_exported', metadata: { note: 'text' } });
  await client.recordAnalyticsEvent({ eventType: 'pdf_exported' });
  assert.equal(sent.length, 2);
  assert.deepEqual(Object.keys(sent[1][1]), ['source', 'event_type', 'assessment_mode', 'ct_region']);

  share();
  client.setConsent(false);
  settle();
  await client.recordAnalyticsEvent({ eventType: 'talking_points_viewed' });
  assert.equal(sent.length, 2);

  client.resetAnalyticsRun();
  client.setConsent(true);
  settle();
  assert.equal(sent.length, 2, 'a cleared run is not shared');
});

test('the opt-in migration removes the tables that old deployments read and write, and keeps shared data', async (t) => {
  const { db, env } = database(t);
  await post(submissions, env, summary());
  db.exec(original);
  db.exec(`INSERT INTO calculator_submissions (id, created_at, ct_region, household_size, current_income, current_net_resources, input_json, result_json)
    VALUES ('old', '2026-12-04T08:00:00.000Z', 'eastern', 3, 38123, 80000, '{"pregnant":true}', '{}');
    INSERT INTO program_eligibility_events (submission_id, created_at, ct_region, program_key, status) VALUES ('old', '2026-12-04T08:00:00.000Z', 'eastern', 'wic', 'eligible');
    INSERT INTO daily_analytics_rollups (day_utc, source, event_type, dimension_key, event_count) VALUES ('2026-12-04', 'calculator', 'calculator_evaluated', 'calculator', 7);`);
  db.exec(optIn);
  db.exec(optIn);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  assert.deepEqual(tables.map(({ name }) => name), [
    'permanent_periods', 'permanent_program_totals', 'permanent_totals',
    'shared_daily_counts', 'shared_events', 'shared_program_results', 'shared_summaries',
  ]);
  assert.equal(db.prepare("SELECT event_count FROM shared_daily_counts WHERE day_utc = '2026-12-04'").get().event_count, 7);
  assert.equal(db.prepare('SELECT total_runs FROM v_region_cliff_summary').get().total_runs, 1);
});
