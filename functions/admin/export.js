/** Cloudflare Pages Function: /admin/export?site=beta&days=30, daily totals as CSV. */
import { readDailyCounts, reportOptions } from '../_shared/admin-reports.js';
import { csvResponse } from '../_shared/csv.js';

const COLUMNS = ['day_utc', 'source', 'event_type', 'dimension_key', 'event_count'];

export async function onRequest({ request, env }) {
  const options = reportOptions(request, env);
  if (!options.databases.calculator) return new Response('This database is not connected.\n', { status: 503 });
  const rows = await readDailyCounts(options);
  return csvResponse(
    [COLUMNS, ...rows.map((row) => COLUMNS.map((column) => row[column]))],
    `liberty-ascent-${options.site}-${options.days}-days.csv`,
  );
}
