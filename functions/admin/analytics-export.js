/** Cloudflare Pages Function: /admin/analytics-export, the same tables as /admin/analytics as CSV. */
import { REPORTS, analyticsOptions, buildHeadlines, buildTables, buildTrends, readAnalytics } from '../_shared/admin-analytics.js';
import { csvResponse } from '../_shared/csv.js';

export async function onRequest({ request, env }) {
  const options = analyticsOptions(request, env);
  const data = await readAnalytics(options);
  const headlines = buildHeadlines(data, options);
  if (!headlines) return new Response('These reports could not be read.\n', { status: 503 });

  // One number per line, so any spreadsheet can filter or pivot it.
  const rows = [['report', 'table', 'group', 'measure', 'value', 'unit']];
  const line = (report, table, group, measure, cell) => rows.push([report, table, group, measure, cell ? cell.value : 'too few', cell?.as ?? '']);
  for (const item of headlines) {
    line('Summary', 'This period', item.label, 'Value', item.now);
    if (options.days !== 'all') line('Summary', 'Period before', item.label, 'Value', item.previous);
  }
  if (options.report === 'all' || options.report === 'trends') {
    for (const { title, unit, points } of buildTrends(data, options)) {
      for (const point of points) line(REPORTS.trends, `${title} by ${unit}`, point.label, 'Count', { value: point.total, as: 'count' });
    }
  }
  for (const table of buildTables(data, options)) {
    if (table.error || table.small) continue;
    for (const [group, ...cells] of table.rows) cells.forEach((cell, i) => line(REPORTS[table.report], table.title, group, table.head[i + 1], cell));
  }
  return csvResponse(rows, `liberty-ascent-${options.site}-${options.report}-${options.days}.csv`);
}
