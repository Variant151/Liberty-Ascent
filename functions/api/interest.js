/** Cloudflare Pages Function: /api/interest. The home page poll and its public totals. */
import { INTERESTS } from '../../shared/codes.mjs';
import { json, methodNotAllowed } from '../_shared/http.js';
import { countChoice } from '../_shared/monthly-counts.js';
import { siteDatabases } from '../_shared/site-databases.js';

async function readTotals({ request, env }) {
  const db = siteDatabases(request, env).counts;
  if (!db) return json({ error: 'Analytics storage is not configured.' }, 503);
  const month = new Date().toISOString().slice(0, 7);
  const allTime = await db.prepare(
    'SELECT category, SUM(selections) AS selections FROM interest_counts GROUP BY category',
  ).all();
  const thisMonth = await db.prepare(
    'SELECT category, selections FROM interest_counts WHERE month_utc = ?',
  ).bind(month).all();
  const totals = ({ results }) => {
    const found = new Map((results ?? []).map((row) => [row.category, Number(row.selections) || 0]));
    return Object.fromEntries(INTERESTS.map((category) => [category, found.get(category) ?? 0]));
  };
  return json({ month, totals: totals(allTime), monthly: totals(thisMonth) });
}

export function onRequest(context) {
  const { method } = context.request;
  if (method === 'GET') return readTotals(context);
  if (method !== 'POST') return methodNotAllowed('GET, POST');
  return countChoice(context, { table: 'interest_counts', fields: { category: INTERESTS }, maxBytes: 256 });
}
