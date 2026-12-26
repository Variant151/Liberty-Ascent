/**
 * Everything under /admin needs a verified sign-in to the "Liberty Ascent Admin"
 * Cloudflare Access application. The check runs here as well as at Cloudflare's
 * edge, so addresses without an Access login (pages.dev, the main site) stay closed.
 */
import { adminVisitor } from '../_shared/beta-access.js';

// A service token (Claude's key) may look at these pages. Everything else, including
// the CSV downloads and anything added later, needs the owner's own sign-in.
const SERVICE_PAGES = /^\/admin(?:\/analytics|\/fonts\/[^/]+)?\/?$/;

async function mayOpen(request, env) {
  const visitor = await adminVisitor(request, env);
  return visitor === 'person'
    || (visitor === 'service' && SERVICE_PAGES.test(new URL(request.url).pathname));
}

export async function onRequest({ request, env, next, data }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  data.nonce = crypto.randomUUID();
  const response = await mayOpen(request, env)
    ? await next()
    : new Response('Sign in at https://libertyascent.dev/admin to open this page.\n', { status: 403 });
  const result = new Response(response.body, response);
  const isFont = response.ok && new URL(request.url).pathname.startsWith('/admin/fonts/');
  result.headers.set('Cache-Control', isFont ? 'private, max-age=604800' : 'private, no-store');
  result.headers.set('Referrer-Policy', 'no-referrer');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  result.headers.set(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'nonce-${data.nonce}'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  );
  return result;
}
