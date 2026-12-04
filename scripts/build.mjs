import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const includeBeta = process.env.BUILD_PRIVATE_BETA === 'true';
const betaOnly = process.env.BUILD_BETA_ONLY === 'true';
const siteFiles = [
  'index.html', 'resources.html', 'styles.css', 'holiday-theme.css', 'app.js', 'resources.js',
  'resources-data.js', 'forms.js', 'forms-data.js', 'use-cases.js', 'case-vault.js',
  'assets', 'forms', 'vendor',
];

async function copySite(source, destination, files) {
  await mkdir(destination, { recursive: true });
  for (const file of files) {
    await cp(join(source, file), join(destination, file), { recursive: true });
  }
}

await rm(output, { recursive: true, force: true });
try {
  if (!betaOnly) {
    await copySite(root, output, [
      ...siteFiles, 'benefits.html', 'benefits.css', 'calculator.html', 'calculator.css', 'embed-widget.js', 'benefits', '_headers', 'specs/questionnaire.json',
    ]);
    // Package the schema as a first-party module so the assessment can use a
    // connect-src 'none' CSP and work without fetching data after page load.
    const questionnaire = JSON.parse(await readFile(join(root, 'specs/questionnaire.json'), 'utf8'));
    await writeFile(join(output, 'specs/questionnaire-data.mjs'), `export default ${JSON.stringify(questionnaire)};
`);
  }
  if (includeBeta) {
    await copySite(join(root, 'beta'), join(output, 'beta'), [...siteFiles, '404.html']);
  }

  const routes = {
    version: 1,
    // Route every request through middleware for beta builds so alternate URL
    // spellings can't bypass the access check and reach a static beta file.
    include: includeBeta || betaOnly ? ['/*'] : ['/api/*', '/beta', '/beta/*'],
    exclude: [],
  };
  await mkdir(output, { recursive: true });
  if (betaOnly) {
    await writeFile(join(output, '404.html'), '<!doctype html><meta charset="utf-8"><title>Not found</title><h1>Not found</h1>\n');
  }
  await writeFile(join(output, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
} catch (error) {
  await rm(output, { recursive: true, force: true });
  throw error;
}
