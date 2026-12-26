/**
 * Portable Environment & Cloudflare Readiness Doctor (`npm run doctor`).
 * Verifies Node, Python, optional backend PDF packages, and Wrangler CLI.
 */

import { execSync } from 'node:child_process';

function check(label, fn) {
  try {
    const out = fn();
    console.log(`[OK]   ${label}: ${out}`);
    return true;
  } catch (err) {
    console.log(`[INFO] ${label}: ${err.message}`);
    return false;
  }
}

console.log('Liberty Ascent Portable Environment Check\n========================================');

check('Node.js (>=18 required)', () => process.version);

check('Python 3', () => execSync('python3 --version', { encoding: 'utf8' }).trim());

check('Optional Python API + PDF deps (fastapi, weasyprint, matplotlib, pypdf)', () => {
  execSync('python3 -c "import fastapi, uvicorn, weasyprint, matplotlib, pypdf"', { stdio: 'pipe' });
  return 'installed (npm run dev:api ready)';
});

check('Wrangler CLI (for Cloudflare Pages & D1 deploy)', () => {
  return execSync('npx --no-install wrangler --version 2>/dev/null || which wrangler', { encoding: 'utf8' }).trim();
});

console.log('\nQuick commands (no npm install needed for static build & JS tests):');
console.log('  npm run build      # Build Cloudflare Pages bundle -> dist/');
console.log('  npm run preview    # Serve dist/ locally with zero dependencies');
console.log('  npm test           # Run JS + Python verification suites');
console.log('  npm run ship:check # Full pre-deploy dry run');
