/**
 * Cloudflare Pages Function: /api/calculator/submissions
 * Stores one rounded, opt-in summary per calculator or screener run.
 * Reading summaries requires a verified Cloudflare Access sign-in.
 */
import { isAnalyticsAdmin } from '../../_shared/beta-access.js';
import { MODES, REGIONS, hasExactKeys, json, readAnalyticsBody } from '../../_shared/analytics-request.js';

const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const SOURCES = ['calculator', 'questionnaire'];
const PROGRAMS = ['husky_health', 'snap', 'care4kids', 'ceap', 'wic', 'eitc'];
const STATUSES = ['eligible', 'near_cliff', 'phase_out', 'ineligible', 'not_applicable'];
const PROGRAM_KEYS = ['key', 'status', 'annual_value'];

const wholeStep = (min, max, step) => (value) => (
  Number.isSafeInteger(value) && value >= min && value <= max && value % step === 0
);
const FIELDS = {
  id: (value) => typeof value === 'string' && UUID.test(value),
  source: (value) => SOURCES.includes(value),
  assessment_mode: (value) => MODES.includes(value),
  policy_year: (value) => typeof value === 'string' && /^\d{4}-\d{4}$/.test(value),
  ct_region: (value) => REGIONS.includes(value),
  household_size: wholeStep(1, 32, 1),
  // Rounded in the browser. Finer amounts are refused so exact figures cannot be stored.
  current_income: wholeStep(0, 10_000_000, 1000),
  proposed_income: wholeStep(0, 10_000_000, 1000),
  fpl_pct: wholeStep(0, 100_000, 5),
  smi_pct: wholeStep(0, 100_000, 5),
  total_benefits_annual: wholeStep(0, 1_000_000, 500),
  current_net_resources: wholeStep(-10_000_000, 10_000_000, 500),
  proposed_net_resources: wholeStep(-10_000_000, 10_000_000, 500),
  delta_net_annual: wholeStep(-10_000_000, 10_000_000, 500),
  emtr_pct: wholeStep(-500, 500, 5),
  is_benefits_cliff: (value) => typeof value === 'boolean',
  programs: (value) => Array.isArray(value) && value.length === PROGRAMS.length
    && new Set(value.map((program) => program?.key)).size === PROGRAMS.length
    && value.every((program) => hasExactKeys(program, PROGRAM_KEYS) && PROGRAMS.includes(program.key)
      && STATUSES.includes(program.status) && wholeStep(0, 1_000_000, 500)(program.annual_value)),
};

async function list(request, db) {
  const params = new URL(request.url).searchParams;
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(params.get('limit'))) || 25));
  const where = [];
  const values = [];
  for (const [param, column] of [['region', 'ct_region'], ['source', 'source'], ['mode', 'assessment_mode']]) {
    if (params.get(param)) {
      where.push(`${column} = ?`);
      values.push(params.get(param));
    }
  }
  const { results } = await db.prepare(
    `SELECT id, day_utc, source, assessment_mode, policy_year, scenario_label,
            ct_region, household_size, current_income, proposed_income, fpl_pct, smi_pct,
            total_benefits_annual, current_net_resources, proposed_net_resources,
            delta_net_annual, emtr_pct, is_benefits_cliff
     FROM calculator_submissions
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY day_utc DESC LIMIT ?`,
  ).bind(...values, limit).all();
  return json({ count: results.length, submissions: results });
}

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  }
  if (request.method === 'GET' && !(await isAnalyticsAdmin(request, env))) {
    return json({ error: 'Access denied.' }, 403);
  }
  const db = env.CALC_ANALYTICS_DB || env.DB;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);
  if (request.method === 'GET') return list(request, db);

  const { body, error } = await readAnalyticsBody(request, Object.keys(FIELDS), 2048);
  if (error) return error;
  if (!Object.entries(FIELDS).every(([key, valid]) => valid(body[key]))) {
    return json({ error: 'Send valid, rounded analytics values.' }, 400);
  }

  const day = new Date().toISOString().slice(0, 10);
  const label = body.source === 'questionnaire' ? 'Screener' : 'Calculator';
  // One transaction. A later summary from the same run replaces the earlier one instead of adding a row.
  await db.batch([
    db.prepare(
      `INSERT INTO daily_analytics_rollups (day_utc, source, event_type, dimension_key, event_count)
       SELECT ?, ?, 'calculator_evaluated', ?, 1
       WHERE NOT EXISTS (SELECT 1 FROM calculator_submissions WHERE id = ?)
       ON CONFLICT(day_utc, source, event_type, dimension_key)
       DO UPDATE SET event_count = event_count + 1`,
    ).bind(day, body.source, body.assessment_mode, body.id),
    db.prepare('DELETE FROM program_eligibility_events WHERE submission_id = ?').bind(body.id),
    db.prepare('DELETE FROM calculator_submissions WHERE id = ?').bind(body.id),
    db.prepare(
      `INSERT INTO calculator_submissions (
        id, created_at, day_utc, source, assessment_mode, policy_year, scenario_label,
        ct_region, household_size, current_income, proposed_income, fpl_pct, smi_pct,
        total_benefits_annual, current_net_resources, proposed_net_resources, delta_net_annual,
        emtr_pct, is_benefits_cliff, input_json, result_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', '{}')`,
    ).bind(
      body.id, day, day, body.source, body.assessment_mode, body.policy_year, label,
      body.ct_region, body.household_size, body.current_income, body.proposed_income, body.fpl_pct, body.smi_pct,
      body.total_benefits_annual, body.current_net_resources, body.proposed_net_resources, body.delta_net_annual,
      body.emtr_pct, body.is_benefits_cliff ? 1 : 0,
    ),
    ...body.programs.map((program) => db.prepare(
      `INSERT INTO program_eligibility_events (
        submission_id, created_at, day_utc, source, assessment_mode, ct_region,
        program_key, status, monthly_value, annual_value
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      body.id, day, day, body.source, body.assessment_mode, body.ct_region,
      program.key, program.status, program.annual_value / 12, program.annual_value,
    )),
  ]);
  return json({ ok: true }, 201);
}
