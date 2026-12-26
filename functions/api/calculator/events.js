/**
 * Cloudflare Pages Function: /api/calculator/events
 * Counts opt-in funnel and interaction events (starts, completions, handoffs, report exports).
 * Reading the counts requires a verified Cloudflare Access sign-in.
 */
import { isAnalyticsAdmin } from '../../_shared/beta-access.js';
import { MODES, REGIONS, json, readAnalyticsBody } from '../../_shared/analytics-request.js';
import { siteDatabases } from '../../_shared/site-databases.js';

const ALLOWED_EVENTS = [
  'assessment_started',
  'assessment_completed',
  'questionnaire_to_calculator_handoff',
  'calculator_evaluated',
  'calculator_preset_used',
  'pdf_exported',
  'talking_points_viewed',
  'report_downloaded',
  'report_printed',
  'resource_clicked',
];
const ALLOWED_SOURCES = ['calculator', 'questionnaire', 'site'];
const KEYS = ['source', 'event_type', 'assessment_mode', 'ct_region'];

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  }
  if (request.method === 'GET' && !(await isAnalyticsAdmin(request, env))) {
    return json({ error: 'Access denied.' }, 403);
  }
  const db = siteDatabases(request, env).calculator;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);

  if (request.method === 'GET') {
    const { results } = await db.prepare(
      `SELECT day_utc, source, event_type, dimension_key, event_count
       FROM shared_daily_counts
       ORDER BY day_utc DESC, event_count DESC LIMIT 200`,
    ).all();
    return json({ count: results.length, rollups: results });
  }

  const { body, error } = await readAnalyticsBody(request, KEYS, 256);
  if (error) return error;
  if (!ALLOWED_SOURCES.includes(body.source) || !ALLOWED_EVENTS.includes(body.event_type)
      || !['none', ...MODES].includes(body.assessment_mode) || !['unknown', ...REGIONS].includes(body.ct_region)) {
    return json({ error: 'Choose valid analytics codes.' }, 400);
  }

  // Store the day only, so rows cannot be lined up with the time of a visit.
  const day = new Date().toISOString().slice(0, 10);
  await db.batch([
    db.prepare(
      `INSERT INTO shared_events (day_utc, source, event_type, assessment_mode, ct_region)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(day, body.source, body.event_type, body.assessment_mode, body.ct_region),
    db.prepare(
      `INSERT INTO shared_daily_counts (day_utc, source, event_type, dimension_key, event_count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day_utc, source, event_type, dimension_key)
       DO UPDATE SET event_count = event_count + 1`,
    ).bind(day, body.source, body.event_type, body.assessment_mode),
  ]);
  return json({ ok: true }, 201);
}
