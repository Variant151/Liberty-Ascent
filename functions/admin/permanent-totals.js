/** Cloudflare Pages Function: /admin/permanent-totals?site=beta, every total kept for good, as CSV. */
import { reportOptions } from '../_shared/admin-reports.js';
import { csvResponse } from '../_shared/csv.js';

const COLUMNS = [
  'period', 'breakdown', 'group_name', 'program_key', 'results', 'cliffs', 'avg_income', 'avg_benefits', 'avg_net_change',
  'likely', 'near_cliff', 'phase_out', 'avg_value',
];

export async function onRequest({ request, env }) {
  const { site, databases: { calculator } } = reportOptions(request, env);
  if (!calculator) return new Response('This database is not connected.\n', { status: 503 });
  const tables = await Promise.all(['permanent_totals', 'permanent_program_totals'].map((table) => (
    calculator.prepare(`SELECT * FROM ${table} ORDER BY period, breakdown, group_name`).all())));
  const rows = tables.flatMap(({ results }) => results);
  return csvResponse([COLUMNS, ...rows.map((row) => COLUMNS.map((column) => row[column]))], `liberty-ascent-${site}-permanent-totals.csv`);
}
