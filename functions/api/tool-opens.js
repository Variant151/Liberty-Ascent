/**
 * Cloudflare Pages Function: /api/tool-opens. Adds one to a daily total when someone who
 * opted in opens an after-screener tool. Only the total is stored, never a single visit.
 */
import { TOOL_OPENED, TOOL_OPENS } from '../../shared/codes.mjs';
import { json, methodNotAllowed, readJson } from '../_shared/http.js';
import { siteDatabases } from '../_shared/site-databases.js';

const SOURCES = ['questionnaire', 'site'];

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const db = siteDatabases(request, env).calculator;
  if (!db) return json({ error: 'Analytics storage is not configured.' }, 503);
  const { body, error } = await readJson(request, { keys: ['tool', 'source'], maxBytes: 128 });
  if (error) return error;
  if (!TOOL_OPENS.includes(body.tool) || !SOURCES.includes(body.source)) return json({ error: 'Choose valid analytics codes.' }, 400);

  await db.prepare(
    `INSERT INTO shared_daily_counts (day_utc, source, event_type, dimension_key, event_count)
     VALUES (?, ?, ?, ?, 1)
     ON CONFLICT(day_utc, source, event_type, dimension_key)
     DO UPDATE SET event_count = event_count + 1`,
  ).bind(new Date().toISOString().slice(0, 10), body.source, TOOL_OPENED, body.tool).run();
  return json({ ok: true }, 201);
}
