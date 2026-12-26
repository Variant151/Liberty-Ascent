/** Cloudflare Pages Function: /admin/fonts/*, the site's fonts under the admin sign-in. */
export async function onRequest({ request, env, params }) {
  if (!/^[A-Za-z-]+\.woff2$/.test(params.name)) return new Response('Not found\n', { status: 404 });
  return env.ASSETS.fetch(new URL(`/vendor/fonts/${params.name}`, request.url));
}
