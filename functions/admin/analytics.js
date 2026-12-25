/** Cloudflare Pages Function: /admin/analytics, filtered reports with comparisons. */
import { analyticsOptions, readAnalytics } from '../_shared/admin-analytics.js';
import { renderAnalytics } from '../_shared/admin-analytics-page.js';
import { readBuild } from '../_shared/admin-status.js';

export async function onRequest({ request, env }) {
  const { release } = await readBuild(request, env);
  const options = analyticsOptions(request, env, release);
  return new Response(renderAnalytics(options, await readAnalytics(options)), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
