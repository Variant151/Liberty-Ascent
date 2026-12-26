import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import cleanup from '../workers/beta-case-record-cleanup.js';

// The site no longer writes to this older beta database, but its cleanup Worker is still
// deployed, so it has to keep working until both are retired in Cloudflare.
test('the older beta cleanup Worker deletes expired records and keeps current ones', async (t) => {
  const beta = new DatabaseSync(':memory:');
  t.after(() => beta.close());
  beta.exec(readFileSync(new URL('../migrations-beta/0001_beta_storage.sql', import.meta.url), 'utf8'));
  const add = beta.prepare(
    `INSERT INTO beta_encrypted_case_records (record_id, token_hash, iv, ciphertext, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const now = Math.floor(Date.now() / 1000);
  add.run('0'.repeat(32), '0'.repeat(64), 'A'.repeat(16), 'c2FtcGxl', 1, 2);
  add.run('1'.repeat(32), '0'.repeat(64), 'A'.repeat(16), 'c2FtcGxl', now, now + 3600);
  const env = { BETA_DB: { prepare: (sql) => ({ bind: (...args) => ({ run: async () => beta.prepare(sql).run(...args) }) }) } };
  await cleanup.scheduled({}, env);
  assert.deepEqual(beta.prepare('SELECT record_id FROM beta_encrypted_case_records').all().map((row) => row.record_id), ['1'.repeat(32)]);
});
