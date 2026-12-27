/** Live checks and preview links for /admin. */
export const REPOSITORY = 'Variant151/Liberty-Ascent';
const PREVIEW_HOST = 'liberty-ascent-pages.pages.dev';
const MAIN_SITE = 'https://libertyascent.org/';
const TABLES = {
  counts: ['interest_counts', 'use_case_counts', 'document_upload_counts'],
  calculator: ['shared_summaries', 'shared_program_results', 'shared_events', 'shared_daily_counts',
    'permanent_totals', 'permanent_program_totals', 'permanent_periods'],
};

/** Cloudflare Pages lowercases a branch, swaps other characters for hyphens and keeps 28 characters. */
export function previewUrl(branch) {
  const alias = branch.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-/, '').slice(0, 28).replace(/-$/, '');
  return `https://${alias}.${PREVIEW_HOST}/`;
}

/** build-info.json is written by scripts/build.mjs. */
export async function readBuild(request, env) {
  try {
    const response = await env.ASSETS.fetch(new URL('/build-info.json', request.url));
    return response.ok ? await response.json() : {};
  } catch {
    return {};
  }
}

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}${path}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'liberty-ascent-admin' },
    signal: AbortSignal.timeout(5_000),
    // Signed-out GitHub reads are limited per hour, so reuse a good answer for a few minutes.
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 180, '300-599': 0 } },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response.json();
}

async function openPulls() {
  const pulls = await github('/pulls?state=open&per_page=30');
  return pulls
    // Cloudflare doesn't build previews for pull requests from other people's copies.
    .filter((pull) => pull.head.repo?.full_name === REPOSITORY)
    .map((pull) => ({
      number: pull.number, title: pull.title, draft: pull.draft, branch: pull.head.ref, url: previewUrl(pull.head.ref),
    }));
}

/** Reads what `git fetch` sees, which has no hourly limit but can't tell open pull requests from finished ones. */
async function newestPulls() {
  const response = await fetch(`https://github.com/${REPOSITORY}.git/info/refs?service=git-upload-pack`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const refs = [...(await response.text()).matchAll(/([a-f\d]{40}) refs\/(heads|pull)\/([^\s\0]+)/g)];
  const branches = new Map(refs.filter(([, , kind, name]) => kind === 'heads' && name !== 'main' && name !== 'beta')
    .map(([, commit, , name]) => [commit, name]));
  return refs.filter(([, commit, kind, name]) => kind === 'pull' && name.endsWith('/head') && branches.has(commit))
    .map(([, commit, , name]) => ({ number: Number.parseInt(name, 10), title: branches.get(commit), url: previewUrl(branches.get(commit)) }))
    .sort((one, two) => two.number - one.number)
    .slice(0, 5);
}

async function readPreviews() {
  try {
    return { pulls: await openPulls(), openOnly: true };
  } catch {
    return { pulls: await newestPulls(), openOnly: false };
  }
}

async function readTests() {
  const { workflow_runs: runs } = await github('/actions/workflows/copy-beta-to-main.yml/runs?branch=beta&per_page=1');
  const [run] = runs;
  return run ? { commit: run.head_sha, state: run.conclusion ?? 'running' } : null;
}

async function readMainSite() {
  const response = await fetch(MAIN_SITE, { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`the main site answered ${response.status}`);
  return /<title>[^<]*private beta/i.test(await response.text()) ? 'notice' : 'live';
}

async function missingTables(db, expected) {
  if (!db) throw new Error('not connected');
  const { results } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const names = new Set(results.map(({ name }) => name));
  return expected.filter((name) => !names.has(name));
}

export async function readStatus(env, build) {
  const attempt = (promise) => promise.then((value) => ({ value }), (error) => ({ error: error.message }));
  const [previews, tests, mainSite, ...databases] = await Promise.all([
    readPreviews(),
    readTests(),
    readMainSite(),
    missingTables(env.BETA_COUNTS_DB, TABLES.counts),
    missingTables(env.BETA_CALC_ANALYTICS_DB, TABLES.calculator),
    missingTables(env.DB, TABLES.counts),
    missingTables(env.CALC_ANALYTICS_DB, TABLES.calculator),
  ].map(attempt));
  const labels = ['Beta visit counts', 'Beta calculator', 'Main visit counts', 'Main calculator'];
  return { build, previews, tests, mainSite, databases: databases.map((result, i) => ({ label: labels[i], ...result })) };
}
