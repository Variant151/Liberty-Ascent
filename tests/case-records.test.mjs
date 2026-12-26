import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest as caseRecords } from '../functions/api/case-records.js';
import cleanup from '../workers/case-record-cleanup.js';

const origin = 'https://site.test';
const migration = readFileSync(new URL('../migrations/0003_encrypted_case_records.sql', import.meta.url), 'utf8');

test('an encrypted record can be saved, opened only with its code, deleted and expired', async (t) => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(migration);
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    first: async () => database.prepare(sql).get(...args),
    run: async () => ({ meta: { changes: database.prepare(sql).run(...args).changes } }),
  });
  const env = { DB: { prepare } };
  const send = (body, from = origin) => caseRecords({ env, request: new Request(`${origin}/api/case-records`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from }, body: JSON.stringify(body),
  }) });

  const recordId = '0'.repeat(32);
  const secret = new Uint8Array(32);
  const token = Buffer.from(secret).toString('base64url');
  const tokenHash = Buffer.from(await crypto.subtle.digest('SHA-256', secret)).toString('hex');
  const record = { action: 'create', recordId, tokenHash, iv: 'A'.repeat(16), ciphertext: 'c2FtcGxl' };

  assert.equal((await send(record, 'https://other.test')).status, 403);
  assert.equal((await send({ ...record, name: 'extra' })).status, 400);
  assert.equal((await send({ ...record, ciphertext: 'A'.repeat(96 * 1024 + 1) })).status, 400);
  assert.equal((await send({ ...record, ciphertext: 'A'.repeat(100 * 1024) })).status, 413);
  for (const body of [null, [], {}, { action: 'list', recordId, token }]) assert.equal((await send(body)).status, 400);

  const saved = await send(record);
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('Referrer-Policy'), 'no-referrer');
  const { expiresAt } = await saved.json();
  assert.deepEqual(await (await send({ action: 'read', recordId, token })).json(), { iv: record.iv, ciphertext: record.ciphertext, expiresAt });
  assert.equal((await send({ action: 'read', recordId, token: `${'B'.repeat(42)}A` })).status, 404);
  assert.equal((await send({ action: 'delete', recordId, token })).status, 200);
  assert.equal((await send({ action: 'read', recordId, token })).status, 404);

  database.prepare('INSERT INTO encrypted_case_records (record_id, token_hash, iv, ciphertext, created_at, expires_at) VALUES (?, ?, ?, ?, 1, 2)')
    .run(recordId, tokenHash, record.iv, record.ciphertext);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM encrypted_case_records').get().n, 1);
  await cleanup.scheduled({}, env);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM encrypted_case_records').get().n, 0);
  assert.equal((await caseRecords({ env: {}, request: new Request(origin, { method: 'POST' }) })).status, 503);
});
