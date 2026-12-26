const FILES = ['styles.css', 'holiday-theme.css', 'admin.css'];

/**
 * Reads the stylesheets so they can be sent inside the page. The admin sign-in covers only
 * /admin, and the rest of the site has its own sign-in, so a linked /styles.css would be
 * redirected to that sign-in and the page would load unstyled.
 */
export async function readStyles(request, env) {
  const files = await Promise.all(FILES.map(async (file) => {
    try {
      const response = await env.ASSETS.fetch(new URL(`/${file}`, request.url));
      return response.ok ? await response.text() : '';
    } catch {
      return '';
    }
  }));
  return files.join('\n').replaceAll('url("vendor/fonts/', 'url("/admin/fonts/');
}
