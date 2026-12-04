/**
 * Syncs backend/ct_policy_2026.json (single source of truth) into benefits/ct-policy-2026.mjs.
 * Edit ONE file (backend/ct_policy_2026.json), run `npm run sync:policy`, and both Python & JS match.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const jsonPath = join(root, 'backend/ct_policy_2026.json');
const mjsPath = join(root, 'benefits/ct-policy-2026.mjs');

const policy = JSON.parse(readFileSync(jsonPath, 'utf8'));
const out =
  `// Auto-synced from backend/ct_policy_2026.json (Policy Year ${policy.policy_year}, Refreshed ${policy.refreshed_on})\n` +
  `export const CT_POLICY_2026 = ${JSON.stringify(policy, null, 2)};\n`;

writeFileSync(mjsPath, out, 'utf8');
console.log(`Synced policy tables (${policy.policy_year}, refreshed ${policy.refreshed_on}) -> benefits/ct-policy-2026.mjs`);
