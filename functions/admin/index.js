/** Cloudflare Pages Function: /admin, the owner's reports, previews and site status. */
import { readReport, reportOptions } from '../_shared/admin-reports.js';
import { readBuild, readStatus } from '../_shared/admin-status.js';
import { readStyles } from '../_shared/admin-styles.js';
import { renderAdmin } from '../_shared/admin-page.js';

export async function onRequest({ request, env, data }) {
  const build = await readBuild(request, env);
  const options = reportOptions(request, env, build.release);
  const [report, status, css] = await Promise.all([readReport(options), readStatus(env, build), readStyles(request, env)]);
  return new Response(renderAdmin({ options, report, status, style: { css, nonce: data.nonce } }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
