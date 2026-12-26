/**
 * Cloudflare Pages Function: /api/case-records
 * Keeps records that were encrypted in the browser. Opening or deleting one takes an
 * access token that case-vault.js makes from the recovery code. The code itself never arrives here.
 * Records expire after 30 days.
 */
import { hasExactKeys, json, methodNotAllowed, readJson } from '../_shared/http.js';

const MAX_BODY_BYTES = 100 * 1024;
const MAX_CIPHERTEXT_CHARS = 96 * 1024;
const RETENTION_SECONDS = 30 * 24 * 60 * 60;

function validId(value) {
  return typeof value === 'string' && /^[a-f\d]{32}$/u.test(value);
}

function validToken(value) {
  return typeof value === 'string' && /^[A-Za-z\d_-]{43}$/u.test(value);
}

async function tokenDigest(token) {
  const bytes = Uint8Array.from(atob(token.replaceAll('-', '+').replaceAll('_', '/') + '='), (char) => char.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (!env.DB) return json({ error: 'Encrypted case storage is not configured.' }, 503);
  const { body, error } = await readJson(request, { maxBytes: MAX_BODY_BYTES, subject: 'encrypted record' });
  if (error) return error;
  if (!body || Array.isArray(body) || typeof body.action !== 'string') return json({ error: 'Choose a valid case record action.' }, 400);

  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('DELETE FROM encrypted_case_records WHERE expires_at <= ?').bind(now).run();

  if (body.action === 'create') {
    const keys = ['action', 'recordId', 'tokenHash', 'iv', 'ciphertext'];
    if (!hasExactKeys(body, keys)) {
      return json({ error: 'The encrypted record has unexpected fields.' }, 400);
    }
    if (!validId(body.recordId)
      || typeof body.tokenHash !== 'string' || !/^[a-f\d]{64}$/u.test(body.tokenHash)
      || typeof body.iv !== 'string' || !/^[A-Za-z\d_-]{16}$/u.test(body.iv)
      || typeof body.ciphertext !== 'string' || body.ciphertext.length < 1
      || body.ciphertext.length > MAX_CIPHERTEXT_CHARS || !/^[A-Za-z\d_-]+$/u.test(body.ciphertext)) {
      return json({ error: 'The encrypted record has invalid fields.' }, 400);
    }
    const expiresAt = now + RETENTION_SECONDS;
    await env.DB.prepare(
      `INSERT INTO encrypted_case_records (record_id, token_hash, iv, ciphertext, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(body.recordId, body.tokenHash, body.iv, body.ciphertext, now, expiresAt).run();
    return json({ ok: true, expiresAt });
  }

  if (!['read', 'delete'].includes(body.action) || !hasExactKeys(body, ['action', 'recordId', 'token'])) {
    return json({ error: 'Choose a valid case record action.' }, 400);
  }
  if (!validId(body.recordId) || !validToken(body.token)) return json({ error: 'The recovery code is invalid.' }, 400);

  const digest = await tokenDigest(body.token);
  if (body.action === 'read') {
    const record = await env.DB.prepare(
      `SELECT iv, ciphertext, expires_at FROM encrypted_case_records
       WHERE record_id = ? AND token_hash = ? AND expires_at > ?`,
    ).bind(body.recordId, digest, now).first();
    if (!record) return json({ error: 'No active record matches that recovery code.' }, 404);
    return json({ iv: record.iv, ciphertext: record.ciphertext, expiresAt: record.expires_at });
  }

  const deleted = await env.DB.prepare(
    'DELETE FROM encrypted_case_records WHERE record_id = ? AND token_hash = ? AND expires_at > ?',
  ).bind(body.recordId, digest, now).run();
  if (!deleted.meta?.changes) return json({ error: 'No active record matches that recovery code.' }, 404);
  return json({ ok: true });
}
