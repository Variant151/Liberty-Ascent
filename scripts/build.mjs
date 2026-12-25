import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const includeBeta = process.env.BUILD_PRIVATE_BETA === 'true';
const betaOnly = process.env.BUILD_BETA_ONLY === 'true';
const betaGateHome = process.env.BUILD_BETA_GATE_HOME === 'true';
// Cloudflare Pages sets CF_PAGES_BRANCH and GitHub Actions sets GITHUB_REF_NAME.
const branch = process.env.CF_PAGES_BRANCH || process.env.GITHUB_REF_NAME || '';
const siteFiles = [
  'index.html', 'resources.html', 'styles.css', 'holiday-theme.css', 'app.js', 'resources.js',
  'resources-data.js', 'forms.js', 'forms-data.js', 'use-cases.js', 'case-vault.js',
  'assets', 'forms', 'vendor',
];
const fullAppExtras = [
  '404.html', 'benefits.html', 'benefits.css', 'calculator.html', 'calculator.css',
  'embed-widget.js', 'benefits', 'toolkit.html', 'toolkit.css', 'toolkit', 'specs/questionnaire.json',
];

async function copySite(source, destination, files) {
  await mkdir(destination, { recursive: true });
  for (const file of files) {
    await cp(join(source, file), join(destination, file), { recursive: true });
  }
}

// main carries the same code as beta. site-release.json decides whether the
// public gets the full site ("live") or only the private beta notice ("notice").
async function mainShowsNotice() {
  let mode;
  try {
    mode = JSON.parse(await readFile(join(root, 'site-release.json'), 'utf8')).main;
  } catch (error) {
    throw new Error(`Cannot read site-release.json: ${error.message}`);
  }
  if (mode !== 'notice' && mode !== 'live') {
    throw new Error('site-release.json: "main" must be "notice" or "live"');
  }
  return mode === 'notice';
}

await rm(output, { recursive: true, force: true });
const noticeOnly = branch === 'main' && !betaGateHome && !betaOnly && await mainShowsNotice();
try {
  if (noticeOnly) {
    await mkdir(output, { recursive: true });
    for (const page of ['index.html', '404.html']) {
      await cp(join(root, 'beta-notice.html'), join(output, page));
    }
    await cp(join(root, '_headers'), join(output, '_headers'));
  } else if (betaGateHome) {
    // Public root (libertyascent.org/) shows the themed Private Beta notice page,
    // while the entire unified Liberty Ascent app lives behind /beta/.
    await mkdir(output, { recursive: true });
    const noticeHtml = await readFile(join(root, 'beta-notice.html'), 'utf8');
    await writeFile(join(output, 'index.html'), noticeHtml);
    await writeFile(join(output, '404.html'), noticeHtml);
    await cp(join(root, '_headers'), join(output, '_headers'));

    const betaDest = join(output, 'beta');
    await copySite(root, betaDest, [...siteFiles, ...fullAppExtras]);
    const questionnaire = JSON.parse(await readFile(join(root, 'specs/questionnaire.json'), 'utf8'));
    await writeFile(join(betaDest, 'specs/questionnaire-data.mjs'), `export default ${JSON.stringify(questionnaire)};\n`);
    await writeFile(join(betaDest, '404.html'), noticeHtml);
  } else {
    if (!betaOnly) {
      await copySite(root, output, [...siteFiles, ...fullAppExtras, '_headers']);
      // Package the schema as a first-party module so the assessment can use a
      // connect-src 'none' CSP and work without fetching data after page load.
      const questionnaire = JSON.parse(await readFile(join(root, 'specs/questionnaire.json'), 'utf8'));
      await writeFile(join(output, 'specs/questionnaire-data.mjs'), `export default ${JSON.stringify(questionnaire)};\n`);
      if (branch === 'main') {
        // The launched site should be findable. Everything else stays out of search.
        const headers = await readFile(join(output, '_headers'), 'utf8');
        await writeFile(join(output, '_headers'), headers.replace(/^\/\*\r?\n[ \t]+X-Robots-Tag:.*\r?\n/m, ''));
      }
    }
    if (includeBeta) {
      await copySite(join(root, 'beta'), join(output, 'beta'), [...siteFiles, '404.html']);
    }
  }

  const routes = {
    version: 1,
    // Route every request through middleware for beta builds so alternate URL
    // spellings can't bypass the access check and reach a static beta file.
    // The notice has no use for the APIs, so they stay unrouted until launch.
    include: noticeOnly ? ['/beta', '/beta/*']
      : includeBeta || betaOnly || betaGateHome ? ['/*'] : ['/api/*', '/beta', '/beta/*'],
    exclude: [],
  };
  await mkdir(output, { recursive: true });
  if (betaOnly && !betaGateHome) {
    await writeFile(join(output, '404.html'), '<!doctype html><meta charset="utf-8"><title>Not found</title><h1>Not found</h1>\n');
  }
  await writeFile(join(output, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
} catch (error) {
  await rm(output, { recursive: true, force: true });
  throw error;
}
