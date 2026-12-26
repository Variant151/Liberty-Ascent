/**
 * Cloudflare Pages Function: /api/calculator/export?format=csv|json
 * Exports anonymized calculator & questionnaire submission rows from D1 for BI / spreadsheet analysis.
 * Requires a verified Cloudflare Access sign-in.
 */
import { isAnalyticsAdmin } from '../../_shared/beta-access.js';
import { json, methodNotAllowed } from '../../_shared/http.js';
import { csvResponse } from '../../_shared/csv.js';
import { siteDatabases } from '../../_shared/site-databases.js';

const COLUMNS = [
  'id', 'day_utc', 'source', 'assessment_mode', 'policy_year',
  'ct_region', 'household_size', 'current_income', 'proposed_income', 'fpl_pct', 'smi_pct',
  'total_benefits_annual', 'current_net_resources', 'proposed_net_resources',
  'delta_net_annual', 'emtr_pct', 'is_benefits_cliff',
];

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }
  if (!(await isAnalyticsAdmin(request, env))) return json({ error: 'Access denied.' }, 403);
  const db = siteDatabases(request, env).calculator;
  if (!db) return json({ error: 'Calculator analytics database is not configured.' }, 503);

  const url = new URL(request.url);
  const format = (url.searchParams.get('format') || 'csv').toLowerCase();
  const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get('limit') || 1000)));

  const { results } = await db.prepare(
    `SELECT ${COLUMNS.join(', ')}
     FROM shared_summaries
     ORDER BY day_utc DESC LIMIT ?`,
  ).bind(limit).all();

  const rows = results ?? [];
  if (format === 'json') {
    return new Response(JSON.stringify({ exported_at: new Date().toISOString(), count: rows.length, rows }, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="liberty-ascent-analytics.json"',
        'Cache-Control': 'no-store',
      },
    });
  }

  return csvResponse(
    [COLUMNS, ...rows.map((row) => COLUMNS.map((column) => row[column]))],
    'liberty-ascent-analytics.csv',
  );
}
