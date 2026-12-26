import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repo = fileURLToPath(new URL('../', import.meta.url));
const skipped = new Set(['.git', 'dist', 'node_modules', '.wrangler']);

async function copyRepo(t) {
  const root = await mkdtemp(join(tmpdir(), 'liberty-ascent-release-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const name of await readdir(repo)) {
    if (!skipped.has(name)) await cp(join(repo, name), join(root, name), { recursive: true });
  }
  return root;
}

function build(root, variables = {}) {
  const env = { ...process.env };
  for (const name of ['CF_PAGES_BRANCH', 'GITHUB_REF_NAME', 'BUILD_BETA_GATE_HOME']) delete env[name];
  return spawnSync(process.execPath, [join(root, 'scripts/build.mjs')], { env: { ...env, ...variables }, encoding: 'utf8' });
}

const release = (root, main) => writeFile(join(root, 'site-release.json'), JSON.stringify({ main }));
const output = (root, path) => readFile(join(root, 'dist', path), 'utf8');

test('main publishes only the notice until launch, while beta publishes the full site', async (t) => {
  const root = await copyRepo(t);
  const notice = await readFile(join(root, 'beta-notice.html'), 'utf8');
  const home = await readFile(join(root, 'index.html'), 'utf8');
  await release(root, 'notice');

  for (const variable of ['CF_PAGES_BRANCH', 'GITHUB_REF_NAME']) {
    const result = build(root, { [variable]: 'main' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual((await readdir(join(root, 'dist'))).sort(), ['404.html', '_headers', '_routes.json', 'index.html']);
    assert.equal(await output(root, 'index.html'), notice);
    assert.ok(!JSON.parse(await output(root, '_routes.json')).include.some((route) => route.startsWith('/api')));
  }

  assert.equal(build(root, { CF_PAGES_BRANCH: 'beta' }).status, 0);
  assert.equal(await output(root, 'index.html'), home);
  assert.match(await output(root, '_headers'), /noindex/);
});

test('launching gives main the same site as beta and lets search engines in', async (t) => {
  const root = await copyRepo(t);
  await release(root, 'live');

  assert.equal(build(root, { CF_PAGES_BRANCH: 'beta' }).status, 0);
  const betaFiles = (await readdir(join(root, 'dist'), { recursive: true })).sort();
  const betaHeaders = await output(root, '_headers');

  assert.equal(build(root, { CF_PAGES_BRANCH: 'main' }).status, 0);
  assert.deepEqual((await readdir(join(root, 'dist'), { recursive: true })).sort(), betaFiles);
  const mainHeaders = await output(root, '_headers');
  assert.doesNotMatch(mainHeaders, /noindex/);
  assert.equal(mainHeaders, betaHeaders.replace(/^ +X-Robots-Tag:.*\n/m, ''));
  assert.match(mainHeaders, /^\/\*\n {2}Strict-Transport-Security:/);
  assert.match(mainHeaders, /Content-Security-Policy/);
});

test('a missing or misspelled release setting stops the main build', async (t) => {
  const root = await copyRepo(t);
  await release(root, 'Live');
  assert.notEqual(build(root, { CF_PAGES_BRANCH: 'main' }).status, 0);
  await rm(join(root, 'site-release.json'));
  assert.notEqual(build(root, { CF_PAGES_BRANCH: 'main' }).status, 0);
});

test('only previews carry the preview label', async (t) => {
  const root = await copyRepo(t);
  assert.equal(build(root, { CF_PAGES_BRANCH: 'fix/<b>', CF_PAGES_COMMIT_SHA: 'abcdef1234567890' }).status, 0);
  for (const page of ['index.html', 'benefits.html', 'calculator.html', 'resources.html', 'toolkit.html']) {
    const html = await output(root, page);
    assert.match(html, /<body[^>]*><div class="preview-bar">Preview of <b>fix\/&#60;b&#62;<\/b> \(abcdef1\)/);
    assert.match(html, /href="\/preview-bar\.css"/);
  }
  assert.equal(JSON.parse(await output(root, 'build-info.json')).commit, 'abcdef1234567890');

  assert.equal(build(root, { CF_PAGES_BRANCH: 'beta' }).status, 0);
  assert.doesNotMatch(await output(root, 'index.html'), /preview-bar/);
});
