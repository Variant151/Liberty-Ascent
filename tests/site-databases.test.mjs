import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { siteDatabases } from '../functions/_shared/site-databases.js';
import { onRequest as events } from '../functions/api/calculator/events.js';
import { onRequest as documentUploads } from '../functions/api/document-uploads.js';
import { onRequest as interest } from '../functions/api/interest.js';
import { onRequest as toolOpens } from '../functions/api/tool-opens.js';
import { onRequest as useCases } from '../functions/api/use-cases.js';

const root = new URL('../', import.meta.url);
const MAIN_SITE_HOSTNAME = /^MAIN_SITE_HOSTNAME = "(.+)"$/m.exec(readFileSync(new URL('wrangler.toml', root), 'utf8'))[1];
const mainHosts = ['libertyascent.org', 'www.libertyascent.org'];
const betaHosts = [
  'libertyascent.dev', 'www.libertyascent.dev', 'liberty-ascent-pages.pages.dev', 'liberty-ascent-beta.pages.dev',
  'abc123.liberty-ascent-pages.pages.dev', 'localhost', 'libertyascent.org.example.com',
];

function database(t, folder) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const file of readdirSync(new URL(folder, root)).sort()) db.exec(readFileSync(new URL(`${folder}/${file}`, root), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args),
    run: async () => db.prepare(sql).run(...args),
  });
  const rows = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return { binding: { prepare, batch: async (list) => { for (const item of list) await item.run(); } }, rows };
}

const post = (handler, host, env, body) => handler({
  env,
  request: new Request(`https://${host}/api/x`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${host}` },
    body: JSON.stringify(body),
  }),
});

const writes = [
  [interest, 'counts', 'interest_counts', { category: 'explore' }],
  [useCases, 'counts', 'use_case_counts', { event: 'path_selected', path: 'benefits', topic: 'none', issue: 'none' }],
  [documentUploads, 'counts', 'document_upload_counts', { method: 'upload', file_type: 'pdf', outcome: 'accepted' }],
  [toolOpens, 'calculator', 'shared_daily_counts', { tool: 'hours-log', source: 'site' }],
  [events, 'calculator', 'shared_events', { source: 'questionnaire', event_type: 'assessment_started', assessment_mode: 'quick', ct_region: 'unknown' }],
];

test('only the public address writes to the main databases', async (t) => {
  for (const host of [...mainHosts, ...betaHosts]) {
    const main = { counts: database(t, 'migrations'), calculator: database(t, 'migrations-calculator') };
    const beta = { counts: database(t, 'migrations'), calculator: database(t, 'migrations-calculator') };
    const env = {
      MAIN_SITE_HOSTNAME,
      DB: main.counts.binding, CALC_ANALYTICS_DB: main.calculator.binding,
      BETA_COUNTS_DB: beta.counts.binding, BETA_CALC_ANALYTICS_DB: beta.calculator.binding,
    };
    const [used, untouched] = mainHosts.includes(host) ? [main, beta] : [beta, main];
    for (const [handler, kind, table, body] of writes) {
      const response = await post(handler, host, env, body);
      assert.ok(response.ok, `${host} ${table}: ${response.status} ${await response.clone().text()}`);
      assert.equal(used[kind].rows(table), 1, `${host} ${table}`);
      assert.equal(untouched[kind].rows(table), 0, `${host} ${table}`);
    }
  }
});

test('a missing beta database is an error, never a write to the main one', async () => {
  const main = { prepare() { throw new Error('the main database was used'); } };
  const env = { MAIN_SITE_HOSTNAME, DB: main, CALC_ANALYTICS_DB: main };
  for (const [handler, , , body] of writes) {
    assert.equal((await post(handler, 'libertyascent.dev', env, body)).status, 503);
  }
  assert.equal(siteDatabases(new Request('https://libertyascent.org/'), { DB: main }).counts, undefined);
});
