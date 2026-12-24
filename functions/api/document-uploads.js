import { siteDatabases } from '../_shared/site-databases.js';

const METHODS = ['upload', 'camera'];
const FILE_TYPES = ['pdf', 'image', 'unsupported'];
const OUTCOMES = ['accepted', 'rejected'];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  const db = siteDatabases(request, env).counts;
  if (!db) return json({ error: 'Document analytics storage is not configured.' }, 503);

  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return json({ error: 'This request must come from the Liberty Ascent site.' }, 403);
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Send fixed category codes as JSON.' }, 415);
  }

  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > 128) return json({ error: 'That request is too large.' }, 413);

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 128) return json({ error: 'That request is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'The document analytics request could not be read.' }, 400);
  }

  const keys = ['method', 'file_type', 'outcome'];
  if (!body || Array.isArray(body) || Object.keys(body).length !== keys.length || keys.some((key) => !Object.hasOwn(body, key))) {
    return json({ error: 'Send only the allowed document categories.' }, 400);
  }
  if (!METHODS.includes(body.method) || !FILE_TYPES.includes(body.file_type) || !OUTCOMES.includes(body.outcome)) {
    return json({ error: 'Choose valid document categories.' }, 400);
  }

  const month = new Date().toISOString().slice(0, 7);
  await db.prepare(
    `INSERT INTO document_upload_counts (month_utc, method, file_type, outcome, selections)
     VALUES (?, ?, ?, ?, 1)
     ON CONFLICT (month_utc, method, file_type, outcome)
     DO UPDATE SET selections = selections + 1`,
  ).bind(month, body.method, body.file_type, body.outcome).run();

  return json({ ok: true });
}
