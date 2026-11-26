import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest as caseRecords } from '../functions/beta/api/case-records.js';
import { onRequest as interest } from '../functions/beta/api/interest.js';
import { onRequest as useCases } from '../functions/beta/api/use-cases.js';
import cleanup from '../workers/beta-case-record-cleanup.js';

const origin = 'https://beta.example.test';
const betaSchema = readFileSync(new URL('../migrations-beta/0001_beta_storage.sql', import.meta.url), 'utf8');
const stableMigrations = ['0001_interest_counts.sql', '0002_use_case_counts.sql', '0003_encrypted_case_records.sql'];

function d1(database) {
  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      const actions = (args) => ({
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args),
        run: async () => ({ meta: { changes: statement.run(...args).changes } }),
      });
      return { ...actions([]), bind: (...args) => actions(args) };
    },
  };
}

function databases(t) {
  const beta = new DatabaseSync(':memory:');
  const stable = new DatabaseSync(':memory:');
  t.after(() => {
    beta.close();
    stable.close();
  });
  beta.exec(betaSchema);
  for (const name of stableMigrations) {
    stable.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }

  return {
    beta,
    env: { BETA_DB: d1(beta), DB: d1(stable) },
    checkStable() {
      for (const table of ['interest_counts', 'use_case_counts', 'encrypted_case_records']) {
        assert.equal(stable.prepare(`SELECT COUNT(*) AS rows FROM ${table}`).get().rows, 0);
      }
    },
  };
}

function request(endpoint, body, requestOrigin = origin) {
  const url = `${origin}/beta/api/${endpoint}`;
  if (body === undefined) return new Request(url);
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: requestOrigin },
    body: JSON.stringify(body),
  });
}

test('beta analytics tag and aggregate choices on the server and leave stable storage untouched', async (t) => {
  const { beta, env, checkStable } = databases(t);
  const choice = { category: 'explore' };
  const event = { event: 'path_selected', path: 'benefits', topic: 'none', issue: 'none' };

  for (const [endpoint, handler, data] of [['interest', interest, choice], ['use-cases', useCases, event]]) {
    for (let i = 0; i < 2; i += 1) {
      const saved = await handler({ request: request(endpoint, data), env });
      assert.equal(saved.status, 200);
      assert.equal((await saved.json()).source, 'beta');
    }
    const spoofed = await handler({ request: request(endpoint, { ...data, source: 'stable' }), env });
    assert.equal(spoofed.status, 400);
    const foreign = await handler({ request: request(endpoint, data, 'https://external.example.test'), env });
    assert.equal(foreign.status, 403);
  }

  for (const table of ['beta_interest_counts', 'beta_use_case_counts']) {
    const rows = beta.prepare(`SELECT source, selections FROM ${table}`).all();
    assert.deepEqual(rows.map((row) => ({ ...row })), [{ source: 'beta', selections: 2 }]);
    assert.throws(() => beta.exec(`UPDATE ${table} SET source = 'stable'`), /CHECK constraint failed/);
  }
  for (const file of ['beta_interest.sql', 'beta_use_cases.sql']) {
    const sql = readFileSync(new URL(`../queries/${file}`, import.meta.url), 'utf8');
    const report = beta.prepare(sql).all();
    assert.deepEqual(report.map(({ source, total_selections }) => ({ source, total_selections })), [
      { source: 'beta', total_selections: 2 },
    ]);
  }
  const summary = await interest({ request: request('interest'), env });
  const { source, totals, monthly } = await summary.json();
  assert.equal(source, 'beta');
  assert.equal(totals.explore, 2);
  assert.equal(monthly.explore, 2);
  checkStable();
});

test('beta handlers require the independent binding and query only beta tables', async (t) => {
  const { env, checkStable } = databases(t);
  for (const [endpoint, handler] of [['interest', interest], ['use-cases', useCases], ['case-records', caseRecords]]) {
    const data = endpoint === 'interest' ? { category: 'explore' } : {};
    const missingBeta = await handler({ request: request(endpoint, data), env: { DB: env.DB } });
    assert.equal(missingBeta.status, 503);
  }

  const misconfiguredEnv = { BETA_DB: env.DB };
  await assert.rejects(interest({ request: request('interest', { category: 'explore' }), env: misconfiguredEnv }), /no such table: beta_interest_counts/);
  checkStable();
});

test('the encrypted sample lifecycle and cleanup stay in the beta vault', async (t) => {
  const { beta, env, checkStable } = databases(t);
  const recordId = '0'.repeat(32);
  const tokenBytes = new Uint8Array(32);
  const token = Buffer.from(tokenBytes).toString('base64url');
  const tokenHash = Buffer.from(await crypto.subtle.digest('SHA-256', tokenBytes)).toString('hex');
  const ivBytes = new Uint8Array(12);
  const iv = Buffer.from(ivBytes).toString('base64url');
  const key = await crypto.subtle.importKey('raw', new Uint8Array(32), { name: 'AES-GCM' }, false, ['encrypt']);
  const sample = new TextEncoder().encode(JSON.stringify({ caseNumber: 'BETA-FICTIONAL' }));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBytes }, key, sample);
  const ciphertext = Buffer.from(encrypted).toString('base64url');
  const save = await caseRecords({ request: request('case-records', { action: 'create', recordId, tokenHash, iv, ciphertext }), env });
  assert.equal(save.status, 200);
  const { expiresAt } = await save.json();
  assert.ok(expiresAt > Date.now() / 1000);

  const read = await caseRecords({ request: request('case-records', { action: 'read', recordId, token }), env });
  assert.deepEqual(await read.json(), { iv, ciphertext, expiresAt });
  const wrongToken = 'B'.repeat(42) + 'A';
  const invalid = await caseRecords({ request: request('case-records', { action: 'read', recordId, token: wrongToken }), env });
  assert.equal(invalid.status, 404);

  const deleted = await caseRecords({ request: request('case-records', { action: 'delete', recordId, token }), env });
  assert.equal(deleted.status, 200);
  const missing = await caseRecords({ request: request('case-records', { action: 'read', recordId, token }), env });
  assert.equal(missing.status, 404);

  beta.prepare(
    `INSERT INTO beta_encrypted_case_records (record_id, token_hash, iv, ciphertext, created_at, expires_at)
     VALUES (?, ?, ?, ?, 1, 2)`,
  ).run(recordId, tokenHash, iv, ciphertext);
  const expired = await caseRecords({ request: request('case-records', { action: 'read', recordId, token }), env });
  assert.equal(expired.status, 404);
  await cleanup.scheduled({}, env);
  assert.equal(beta.prepare('SELECT COUNT(*) AS rows FROM beta_encrypted_case_records').get().rows, 0);
  checkStable();
});
