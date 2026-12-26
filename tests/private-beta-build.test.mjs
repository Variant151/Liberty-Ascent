import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const stableFiles = [
  'index.html', 'resources.html', 'styles.css', 'holiday-theme.css', 'app.js', 'resources.js',
  'resources-data.js', 'forms.js', 'forms-data.js', 'use-cases.js', 'case-vault.js',
  'assets/image.webp', 'forms/form.pdf', 'vendor/fonts/font.ttf',
];

const assessmentFiles = [
  'benefits.html', 'benefits.css', 'calculator.html', 'calculator.css',
  'embed-widget.js', 'benefits/wizard.mjs', '_headers',
];
const schemaPath = 'specs/questionnaire.json';
const schemaModule = 'specs/questionnaire-data.mjs';
const schema = { version: 'fixture', topics: [], questions: [], repeatables: [] };

test('beta assets are opt-in, independent, and removed by a subsequent default build', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'liberty-ascent-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const buildScript = join(root, 'scripts', 'build.mjs');
  await mkdir(dirname(buildScript));
  await cp(new URL('../scripts/build.mjs', import.meta.url), buildScript);

  const write = async (path, value) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), value);
  };
  for (const file of stableFiles) {
    await write(file, `stable ${file}`);
    await write(`beta/${file}`, `beta ${file}`);
  }
  for (const file of assessmentFiles) await write(file, `stable ${file}`);
  await write(schemaPath, JSON.stringify(schema));
  await write('beta/404.html', 'beta not found');
  await write('beta/internal-notes.md', 'do not publish');

  const build = (switchValue, { betaOnly = false } = {}) => {
    const env = { ...process.env };
    delete env.BUILD_PRIVATE_BETA;
    delete env.BUILD_BETA_ONLY;
    delete env.BUILD_BETA_GATE_HOME;
    delete env.BUILD_NOTICE_ONLY;
    delete env.BUILD_SEPARATE_BETA;
    if (betaOnly) env.BUILD_BETA_ONLY = 'true';
    if (switchValue !== undefined) env.BUILD_PRIVATE_BETA = switchValue;
    const result = spawnSync(process.execPath, [buildScript], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  const readOutput = (path) => readFile(join(root, 'dist', path), 'utf8');
  const verifyStable = async () => {
    for (const file of [...stableFiles, ...assessmentFiles]) {
      assert.equal(await readOutput(file), `stable ${file}`);
    }
    assert.deepEqual(JSON.parse(await readOutput(schemaPath)), schema);
    assert.equal(await readOutput(schemaModule), `export default ${JSON.stringify(schema)};\n`);
  };

  build();
  await verifyStable();
  await assert.rejects(readOutput('beta/index.html'), { code: 'ENOENT' });

  build('true');
  await verifyStable();
  for (const file of stableFiles) {
    assert.equal(await readOutput(`beta/${file}`), `beta ${file}`);
  }
  for (const file of [...assessmentFiles, schemaPath, schemaModule]) await assert.rejects(readOutput(`beta/${file}`), { code: 'ENOENT' });
  assert.equal(await readOutput('beta/404.html'), 'beta not found');
  assert.deepEqual(JSON.parse(await readOutput('_routes.json')).include, ['/*']);
  await assert.rejects(readOutput('beta/internal-notes.md'), { code: 'ENOENT' });

  await write('beta/app.js', 'next beta iteration');
  build('true');
  assert.equal(await readOutput('beta/app.js'), 'next beta iteration');
  await verifyStable();

  build();
  await assert.rejects(readOutput('beta/app.js'), { code: 'ENOENT' });
  await verifyStable();

  build(undefined, { betaOnly: true });
  assert.match(await readOutput('404.html'), /<h1>Not found<\/h1>/);
  for (const file of [...stableFiles, ...assessmentFiles, schemaPath, schemaModule]) await assert.rejects(readOutput(file), { code: 'ENOENT' });
  await assert.rejects(readOutput('beta/index.html'), { code: 'ENOENT' });
  assert.deepEqual(JSON.parse(await readOutput('_routes.json')).include, ['/*']);

  build('true', { betaOnly: true });
  for (const file of stableFiles) {
    await assert.rejects(readOutput(file), { code: 'ENOENT' });
    const expected = file === 'app.js' ? 'next beta iteration' : `beta ${file}`;
    assert.equal(await readOutput(`beta/${file}`), expected);
  }
  assert.deepEqual(JSON.parse(await readOutput('_routes.json')).include, ['/*']);
});

test('notice-only build outputs only the beta warning page and separate-beta build outputs a non-indexed standalone app', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'liberty-ascent-separate-beta-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const buildScript = join(root, 'scripts', 'build.mjs');
  await mkdir(dirname(buildScript));
  await cp(new URL('../scripts/build.mjs', import.meta.url), buildScript);

  const write = async (path, value) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), value);
  };
  for (const file of [...stableFiles, ...assessmentFiles]) {
    await write(file, `content ${file}`);
  }
  await write(schemaPath, JSON.stringify(schema));
  await write('beta-notice.html', '<!doctype html><title>Private Beta</title><h1>Private Beta</h1>');

  const runBuild = (extraEnv) => {
    const env = { ...process.env };
    delete env.BUILD_PRIVATE_BETA;
    delete env.BUILD_BETA_ONLY;
    delete env.BUILD_BETA_GATE_HOME;
    delete env.BUILD_NOTICE_ONLY;
    delete env.BUILD_SEPARATE_BETA;
    Object.assign(env, extraEnv);
    const result = spawnSync(process.execPath, [buildScript], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  const readOutput = (path) => readFile(join(root, 'dist', path), 'utf8');

  runBuild({ BUILD_NOTICE_ONLY: 'true' });
  assert.match(await readOutput('index.html'), /Private Beta/);
  assert.match(await readOutput('404.html'), /Private Beta/);
  assert.match(await readOutput('_headers'), /X-Robots-Tag: noindex, nofollow/);
  await assert.rejects(readOutput('beta/index.html'), { code: 'ENOENT' });
  await assert.rejects(readOutput('app.js'), { code: 'ENOENT' });
  await assert.rejects(readOutput('_routes.json'), { code: 'ENOENT' });

  runBuild({ BUILD_SEPARATE_BETA: 'true' });
  assert.equal(await readOutput('index.html'), 'content index.html');
  assert.equal(await readOutput('calculator.html'), 'content calculator.html');
  assert.match(await readOutput('robots.txt'), /Disallow: \//);
  assert.match(await readOutput('_headers'), /X-Robots-Tag: noindex, nofollow, noarchive/);
  assert.deepEqual(JSON.parse(await readOutput('_routes.json')).include, ['/api/*']);
  await assert.rejects(readOutput('beta/index.html'), { code: 'ENOENT' });
});
