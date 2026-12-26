/** Cloudflare Pages Function: /admin/analytics, filtered reports with comparisons. */
import { analyticsOptions, readAnalytics } from '../_shared/admin-analytics.js';
import { renderAnalytics } from '../_shared/admin-analytics-page.js';
import { readBuild } from '../_shared/admin-status.js';
import { readStyles } from '../_shared/admin-styles.js';

export async function onRequest({ request, env, data }) {
  const { release } = await readBuild(request, env);
  const options = analyticsOptions(request, env, release);
  const [results, css] = await Promise.all([readAnalytics(options), readStyles(request, env)]);
  return new Response(renderAnalytics(options, results, { css, nonce: data.nonce }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
