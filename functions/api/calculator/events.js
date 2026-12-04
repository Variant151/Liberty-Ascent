/**
 * Cloudflare Pages Function: /api/calculator/events
 * Tracks anonymized funnel & interaction events (starts, completions, handoffs, PDF/report exports).
 */

const ALLOWED_EVENTS = new Set([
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
]);

const ALLOWED_SOURCES = new Set(['calculator', 'questionnaire', 'site']);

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
  const db = env.CALC_ANALYTICS_DB || env.DB;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);

  if (request.method === 'GET') {
    const { results } = await db.prepare(
      `SELECT day_utc, source, event_type, dimension_key, event_count
       FROM daily_analytics_rollups
       ORDER BY day_utc DESC, event_count DESC LIMIT 200`,
    ).all();
    return json({ count: results.length, rollups: results });
  }

  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }
    const eventType = String(body.event_type || '');
    const source = ALLOWED_SOURCES.has(body.source) ? body.source : 'calculator';
    if (!ALLOWED_EVENTS.has(eventType)) {
      return json({ error: 'Unsupported analytics event_type.' }, 400);
    }

    const createdAt = new Date().toISOString();
    const dayUtc = createdAt.slice(0, 10);
    const mode = String(body.assessment_mode || 'none').slice(0, 24);
    const region = String(body.ct_region || 'unknown').slice(0, 32);
    const metadata = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};

    await db.prepare(
      `INSERT INTO analytics_events (created_at, day_utc, source, event_type, assessment_mode, ct_region, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(createdAt, dayUtc, source, eventType, mode, region, JSON.stringify(metadata)).run();

    await db.prepare(
      `INSERT INTO daily_analytics_rollups (day_utc, source, event_type, dimension_key, event_count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day_utc, source, event_type, dimension_key)
       DO UPDATE SET event_count = event_count + 1`,
    ).bind(dayUtc, source, eventType, mode).run();

    return json({ ok: true, event_type: eventType, day_utc: dayUtc }, 201);
  }

  return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
}
