/** Cloudflare Pages Function: /admin/export?site=beta&days=30, daily totals as CSV. */
import { readDailyCounts, reportOptions } from '../_shared/admin-reports.js';

const COLUMNS = ['day_utc', 'source', 'event_type', 'dimension_key', 'event_count'];

function csvCell(value) {
  let text = String(value ?? '');
  // Keep spreadsheet programs from running a value as a formula.
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function onRequest({ request, env }) {
  const options = reportOptions(request, env);
  if (!options.databases.calculator) return new Response('This database is not connected.\n', { status: 503 });
  const rows = await readDailyCounts(options);
  const lines = [COLUMNS, ...rows.map((row) => COLUMNS.map((column) => row[column]))];
  return new Response(`${lines.map((line) => line.map(csvCell).join(',')).join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="liberty-ascent-${options.site}-${options.days}-days.csv"`,
    },
  });
}
