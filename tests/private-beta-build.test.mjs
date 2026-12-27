import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const siteFiles = [
  'index.html', 'resources.html', 'styles.css', 'holiday-theme.css', 'app.js', 'resources.js',
  'resources-data.js', 'forms.js', 'forms-data.js', 'use-cases.js', 'case-vault.js',
  'assets/image.webp', 'forms/form.pdf', 'vendor/fonts/font.ttf',
  'privacy.html', 'benefits.html', 'benefits.css', 'calculator.html', 'calculator.css',
  'embed-widget.js', 'admin.css', 'benefits/wizard.mjs', 'toolkit.html', 'toolkit.css', 'toolkit/app.mjs', 'shared/codes.mjs', '_headers',
];
const schemaPath = 'specs/questionnaire.json';
const schemaModule = 'specs/questionnaire-data.mjs';
const schema = { version: 'fixture', topics: [], questions: [], repeatables: [] };

test('the full site is packaged at the root, or behind /beta/ with the notice in front', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'liberty-ascent-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const write = async (path, value) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), value);
  };
  const buildScript = join(root, 'scripts', 'build.mjs');
  await write('scripts/build.mjs', await readFile(new URL('../scripts/build.mjs', import.meta.url), 'utf8'));
  for (const file of [...siteFiles, '404.html', 'beta-notice.html']) await write(file, `source ${file}`);
  await write(schemaPath, JSON.stringify(schema));
  await write('internal-notes.md', 'do not publish');

  const build = (variables = {}) => {
    const env = { ...process.env };
    for (const name of ['CF_PAGES_BRANCH', 'GITHUB_REF_NAME', 'BUILD_BETA_GATE_HOME']) delete env[name];
    const result = spawnSync(process.execPath, [buildScript], { env: { ...env, ...variables }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  const output = (path) => readFile(join(root, 'dist', path), 'utf8');
  const verifySite = async (folder) => {
    for (const file of siteFiles) {
      if (file !== '_headers') assert.equal(await output(`${folder}${file}`), `source ${file}`);
    }
    assert.equal(await output(`${folder}${schemaModule}`), `export default ${JSON.stringify(schema)};\n`);
  };

  build();
  await verifySite('');
  assert.equal(await output('404.html'), 'source 404.html');
  await assert.rejects(output('internal-notes.md'), { code: 'ENOENT' });
  await assert.rejects(output('beta/index.html'), { code: 'ENOENT' });

  build({ BUILD_BETA_GATE_HOME: 'true' });
  await verifySite('beta/');
  for (const page of ['index.html', '404.html', 'beta/404.html']) assert.equal(await output(page), 'source beta-notice.html');
  await assert.rejects(output('benefits.html'), { code: 'ENOENT' });
  // Every request goes through the sign-in check.
  assert.deepEqual(JSON.parse(await output('_routes.json')).include, ['/*']);
});
