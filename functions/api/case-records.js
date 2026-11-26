const MAX_BODY_BYTES = 100 * 1024;
const MAX_CIPHERTEXT_CHARS = 96 * 1024;
const RETENTION_SECONDS = 30 * 24 * 60 * 60;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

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

function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  return Boolean(origin && origin === new URL(request.url).origin);
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!env.DB) return json({ error: 'Encrypted case storage is not configured.' }, 503);
  if (!sameOrigin(request)) return json({ error: 'This request must come from the Liberty Ascent site.' }, 403);
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Send the encrypted case record as JSON.' }, 415);
  }
  const contentLength = Number(request.headers.get('Content-Length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) return json({ error: 'The encrypted record is too large.' }, 413);

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json({ error: 'The encrypted record is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'The encrypted record could not be read.' }, 400);
  }
  if (!body || Array.isArray(body) || typeof body.action !== 'string') return json({ error: 'Choose a valid case record action.' }, 400);

  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('DELETE FROM encrypted_case_records WHERE expires_at <= ?').bind(now).run();

  if (body.action === 'create') {
    const keys = ['action', 'recordId', 'tokenHash', 'iv', 'ciphertext'];
    if (Object.keys(body).length !== keys.length || keys.some((key) => !Object.hasOwn(body, key))) {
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

  const keys = body.action === 'read' ? ['action', 'recordId', 'token']
    : body.action === 'delete' ? ['action', 'recordId', 'token'] : null;
  if (!keys || Object.keys(body).length !== keys.length || keys.some((key) => !Object.hasOwn(body, key))) {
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
