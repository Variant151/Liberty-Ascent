/** Cloudflare Pages Function: /admin, the owner's reports, previews and site status. */
import { readReport, reportOptions } from '../_shared/admin-reports.js';
import { readBuild, readStatus } from '../_shared/admin-status.js';
import { renderAdmin } from '../_shared/admin-page.js';

export async function onRequest({ request, env }) {
  const build = await readBuild(request, env);
  const options = reportOptions(request, env, build.release);
  const [report, status] = await Promise.all([readReport(options), readStatus(env, build)]);
  return new Response(renderAdmin({ options, report, status }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
