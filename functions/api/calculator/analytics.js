/**
 * Cloudflare Pages Function: /api/calculator/analytics
 * Returns full aggregate analytics across all Calculator & Questionnaire D1 tables and views.
 * Requires a verified Cloudflare Access sign-in.
 */
import { isAnalyticsAdmin } from '../../_shared/beta-access.js';
import { json } from '../../_shared/analytics-request.js';
import { siteDatabases } from '../../_shared/site-databases.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  }
  if (!(await isAnalyticsAdmin(request, env))) return json({ error: 'Access denied.' }, 403);
  const db = siteDatabases(request, env).calculator;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);

  const summary = await db.prepare(
    `SELECT
      COUNT(*) AS total_submissions,
      COALESCE(SUM(is_benefits_cliff), 0) AS cliff_scenarios,
      ROUND(100.0 * COALESCE(SUM(is_benefits_cliff), 0) / MAX(COUNT(*), 1), 1) AS cliff_rate_pct,
      ROUND(COALESCE(AVG(current_income), 0), 0) AS avg_current_income,
      ROUND(COALESCE(AVG(total_benefits_annual), 0), 0) AS avg_total_benefits,
      ROUND(COALESCE(AVG(emtr_pct), 0), 1) AS avg_emtr_pct
    FROM shared_summaries`,
  ).first();

  const [byRegion, byProgram, bySource, modeFunnel, incomeBrackets, dailyActivity] = await Promise.all([
    db.prepare('SELECT * FROM v_region_cliff_summary ORDER BY total_runs DESC').all(),
    db.prepare('SELECT * FROM v_program_demand_summary ORDER BY eligible_count DESC').all(),
    db.prepare('SELECT * FROM v_source_comparison ORDER BY total_runs DESC').all(),
    db.prepare('SELECT * FROM v_assessment_mode_funnel').all(),
    db.prepare('SELECT * FROM v_income_bracket_distribution').all(),
    db.prepare('SELECT * FROM v_daily_activity_summary LIMIT 90').all(),
  ]);

  return json({
    ...(summary || { total_submissions: 0, cliff_scenarios: 0, cliff_rate_pct: 0, avg_current_income: 0 }),
    by_region: byRegion.results ?? [],
    by_program: byProgram.results ?? [],
    by_source: bySource.results ?? [],
    assessment_mode_funnel: modeFunnel.results ?? [],
    income_brackets: incomeBrackets.results ?? [],
    daily_activity: dailyActivity.results ?? [],
  });
}
