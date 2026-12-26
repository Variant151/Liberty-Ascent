/**
 * Picks the databases for the address a request came in on.
 *
 * The beta and main sites run the same code and the same wrangler.toml. Only the
 * hostnames in MAIN_SITE_HOSTNAME use the main site's databases. Every other
 * address, including pages.dev previews and localhost, uses the beta's, so test
 * visits can't reach real data. A missing binding is returned as undefined; it
 * never falls back to the other site's database.
 */
export function siteDatabases(request, env) {
  const mainHosts = String(env.MAIN_SITE_HOSTNAME || '').split(',').map((host) => host.trim()).filter(Boolean);
  return databasesFor(mainHosts.includes(new URL(request.url).hostname) ? 'main' : 'beta', env);
}

/** Only the signed-in admin pages choose a site by name. Everything else uses siteDatabases(). */
export function databasesFor(site, env) {
  return site === 'main'
    ? { counts: env.DB, calculator: env.CALC_ANALYTICS_DB }
    : { counts: env.BETA_COUNTS_DB, calculator: env.BETA_CALC_ANALYTICS_DB };
}
