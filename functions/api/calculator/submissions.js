/**
 * Cloudflare Pages Function: /api/calculator/submissions
 * Persists anonymized calculator & questionnaire runs + per-program events + daily rollups.
 */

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

const VALID_MODES = new Set(['calculator', 'quick', 'full', 'detailed', 'deep']);

export async function onRequest({ request, env }) {
  const db = env.CALC_ANALYTICS_DB || env.DB;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);

  const url = new URL(request.url);

  if (request.method === 'GET') {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 25)));
    const region = url.searchParams.get('region');
    const source = url.searchParams.get('source');
    const mode = url.searchParams.get('mode');

    const where = [];
    const params = [];
    if (region) { where.push('ct_region = ?'); params.push(region); }
    if (source) { where.push('source = ?'); params.push(source); }
    if (mode) { where.push('assessment_mode = ?'); params.push(mode); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit);

    const { results } = await db.prepare(
      `SELECT id, created_at, day_utc, source, assessment_mode, policy_year, scenario_label,
              ct_region, household_size, current_income, proposed_income, fpl_pct, smi_pct,
              total_benefits_annual, current_net_resources, proposed_net_resources,
              delta_net_annual, emtr_pct, is_benefits_cliff, topics_json
       FROM calculator_submissions
       ${whereSql}
       ORDER BY created_at DESC LIMIT ?`,
    ).bind(...params).all();

    return json({ count: results.length, submissions: results });
  }

  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Invalid JSON payload.' }, 400); }

    const id = body.id || crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const dayUtc = createdAt.slice(0, 10);
    const source = body.source === 'questionnaire' ? 'questionnaire' : 'calculator';
    const rawMode = String(body.assessment_mode || (source === 'questionnaire' ? 'quick' : 'calculator'));
    const assessmentMode = VALID_MODES.has(rawMode) ? rawMode : 'calculator';

    const inp = { ...(body.input || {}), applicant_name: '', town: '' };
    const cmp = body.comparison || {};
    const cur = cmp.current || {};
    const prop = cmp.proposed || cur;
    const topics = Array.isArray(body.topics) ? body.topics.map(String).slice(0, 25) : [];

    const adults = Number(inp.adults || 1);
    const kids =
      Number(inp.children_infant_toddler || 0) +
      Number(inp.children_preschool || 0) +
      Number(inp.children_school_age || 0) +
      Number(inp.children_teen || 0);
    const hhSize = Math.max(1, adults + kids);
    const region = String(inp.region || 'north_central');

    await db.prepare(
      `INSERT INTO calculator_submissions (
        id, created_at, day_utc, session_id, source, assessment_mode, policy_year, scenario_label,
        ct_region, household_size, current_income, proposed_income, fpl_pct, smi_pct,
        total_benefits_annual, current_net_resources, proposed_net_resources, delta_net_annual,
        emtr_pct, is_benefits_cliff, topics_json, input_json, result_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id, createdAt, dayUtc, String(body.session_id || 'web_client'), source, assessmentMode,
      String(cur.policy_year || '2026-2027'), String(body.scenario_label || 'Saved Scenario'),
      region, hhSize, Number(cur.annual_gross_income || 0), Number(prop.annual_gross_income || 0),
      Number(cur.pct_fpl || 0), Number(cur.pct_smi || 0), Number(cur.total_benefits_annual || 0),
      Number(cur.net_resources_annual || 0), Number(prop.net_resources_annual || 0),
      Number(cmp.delta_net_annual || 0), Number(cmp.effective_marginal_tax_rate_pct || 0),
      cmp.is_benefits_cliff ? 1 : 0, JSON.stringify(topics), JSON.stringify(inp), JSON.stringify(cmp),
    ).run();

    const programs = Array.isArray(cur.programs) ? cur.programs : [];
    for (const pr of programs) {
      await db.prepare(
        `INSERT INTO program_eligibility_events (
          submission_id, created_at, day_utc, source, assessment_mode, ct_region,
          program_key, status, tier_label, monthly_value, annual_value, percent_of_metric, metric_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id, createdAt, dayUtc, source, assessmentMode, region,
        String(pr.key || 'unknown'), String(pr.status || 'unknown'), String(pr.tier_label || ''),
        Number(pr.monthly_value || 0), Number(pr.annual_value || 0),
        Number(pr.percent_of_metric || 0), String(pr.metric_name || ''),
      ).run();
    }

    const rollupEvent = source === 'questionnaire' ? 'assessment_completed' : 'calculator_evaluated';
    await db.prepare(
      `INSERT INTO daily_analytics_rollups (day_utc, source, event_type, dimension_key, event_count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day_utc, source, event_type, dimension_key)
       DO UPDATE SET event_count = event_count + 1`,
    ).bind(dayUtc, source, rollupEvent, assessmentMode).run();

    return json({ ok: true, id, created_at: createdAt, programs_logged: programs.length }, 201);
  }

  return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
}
