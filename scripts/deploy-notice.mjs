/**
 * Deploys ONLY the static Private Beta warning page (index.html, 404.html, _headers)
 * to the main `liberty-ascent` Cloudflare Pages project from an isolated temp directory
 * so no Pages Functions (/api/*, /beta/*) or beta app files are uploaded.
 */
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const distDir = join(root, 'dist');
const stagingDir = await mkdtemp(join(tmpdir(), 'liberty-ascent-notice-'));

try {
  await cp(distDir, stagingDir, { recursive: true });
  execFileSync(
    'npx',
    ['wrangler', 'pages', 'deploy', stagingDir, '--project-name=liberty-ascent', '--branch=main', '--commit-dirty=true'],
    { cwd: stagingDir, stdio: 'inherit' },
  );
} finally {
  await rm(stagingDir, { recursive: true, force: true });
}
