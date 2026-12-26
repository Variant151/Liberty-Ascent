/**
 * Solo-Dev One-Command Ship Script (`npm run ship -- "Your update note"`).
 * Pass `--dry-run` to run all checks and preview without committing/pushing.
 */
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const msg = args.filter((a) => a !== '--dry-run').join(' ').trim() || `Update Liberty Ascent (${new Date().toISOString().slice(0, 10)})`;

function run(cmd, label) {
  console.log(`\n==> ${label}`);
  execSync(cmd, { stdio: 'inherit' });
}

try {
  run('node scripts/sync-policy.mjs', '1/4 Syncing 2026-2027 CT policy tables');
  run('npm run test:js', '2/4 Running JavaScript test suite');
  run('python3 -m unittest discover -s tests -v', '3/4 Running Python rules, analytics, and PDF tests');
  run('node scripts/build.mjs', '4/4 Building production Cloudflare Pages bundle (dist/)');

  if (dryRun) {
    console.log(`\n[DRY RUN PASSED] Everything is verified and ready to ship with message: "${msg}"`);
    console.log('Run without --dry-run to commit, push to GitHub, and trigger automatic deployment.');
    process.exit(0);
  }

  run('git add -A', 'Staging changes');
  run(`git commit -m ${JSON.stringify(msg)}`, 'Committing to git');
  run('git push origin HEAD:beta', 'Pushing to the beta branch on GitHub');
  console.log('\nShipped to beta! Once the tests pass on GitHub, the "Copy beta to main" workflow updates main.');
} catch (err) {
  console.error('\nRelease stopped: fix the issue above before deploying.');
  process.exit(1);
}
