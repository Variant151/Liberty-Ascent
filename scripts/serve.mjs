/**
 * Zero-Dependency Portable Static Preview Server for Liberty Ascent (`dist/`).
 * Works on any laptop, desktop, or VM with Node.js >= 18 and no npm install required.
 *
 * Usage:
 *   npm run preview            # builds dist/ if missing and serves http://127.0.0.1:8788
 *   node scripts/serve.mjs 4173
 */

import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const distDir = resolve(root, 'dist');
const port = Number(process.argv[2] || process.env.PORT || 8788);
const host = process.env.HOST || '127.0.0.1';

if (!existsSync(distDir)) {
  console.log('dist/ not found, building production bundle...');
  execSync('node scripts/build.mjs', { cwd: root, stdio: 'inherit' });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

async function resolveTarget(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  const rel = cleanPath.replace(/^\/+/, '');
  const candidates = rel
    ? [rel, `${rel}.html`, join(rel, 'index.html')]
    : ['index.html'];

  for (const candidate of candidates) {
    const full = resolve(distDir, candidate);
    if (!full.startsWith(distDir)) continue;
    try {
      const info = await stat(full);
      if (info.isFile()) return full;
    } catch {
      // try next candidate
    }
  }
  const notFound = resolve(distDir, '404.html');
  return existsSync(notFound) ? notFound : null;
}

const server = createServer(async (req, res) => {
  try {
    const target = await resolveTarget(req.url || '/');
    if (!target) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = extname(target).toLowerCase();
    const is404 = target.endsWith('404.html') && !(req.url || '/').includes('404');
    res.writeHead(is404 ? 404 : 200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(await readFile(target));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(err.message || err));
  }
});

server.listen(port, host, () => {
  console.log(`Liberty Ascent local preview running at http://${host}:${port}/`);
  console.log('Press Ctrl+C to stop.');
});
