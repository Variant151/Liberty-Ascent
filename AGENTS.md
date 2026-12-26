# Liberty Ascent Agent Roster & Shorthand Instructions (v2.0)

Use any shorthand phrase below with your coding agent (Gemini, Cursor, Codex, Claude Code, or GitHub Copilot) to run repeatable solo-dev maintenance tasks safely. All shorthands are repository-level instructions, never automatic live deploys. Do not push, merge, apply remote D1 migrations, or change Cloudflare settings without explicit owner approval.

## General Guardrails

* **Build for the whole product**: Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing code. If a second tool needs something, move it to its shared home instead of copying it.

* **Connecticut-only scope**: Every location selector across the site (Quick/Full/Deep Screener, work location, and Cliff Calculator) must use only the 169 Connecticut towns in `benefits/ct-towns.mjs` and `specs/questionnaire.json` (`P001`, `P004`, `E025`).

* **Single source of truth**: Keep `backend/ct_policy_2026.json` and `benefits/ct-policy-2026.mjs` locked in sync via `npm run sync:policy`. Never duplicate rules or break Python/JavaScript parity.

* **Privacy & private analytics**: Never expose analytics dashboards, export buttons, or D1 read views on public pages. Keep citizen answers browser-local, strip free-text PII (`applicant_name`, `town`) before analytics posts, and protect `/api/calculator/analytics` and `/api/calculator/export` behind Cloudflare Access.

* **Human writing**: Avoid em-dashes, robotic filler, and bureaucratic jargon in user-facing copy. Use verified official government sources as of today's date.

## Everyday Solo-Dev Agent Shorthands

### 1. `refresh ct policy` (Annual & Mid-Year Policy Updater)

When requested:

1. Verify current official figures for HHS FPL, CT HUSKY A/B/D & Covered CT, CT SNAP COLA & CT DSS utility allowances (SUA/LUA/TUA), CT SMI (60%/85%/100%), CT Care 4 Kids rates & family share, CT CEAP/LIHEAP tiers, CT WIC (185% FPL), and Federal + CT EITC.

2. Update **one file**: `backend/ct_policy_2026.json` (including `policy_year` and `refreshed_on`).

3. Run `npm run sync:policy` to regenerate `benefits/ct-policy-2026.mjs`.

4. Run `npm run test` to confirm Python/JS parity and update `backend/ct_rules.py` or `tests/` if any statutory formula changed.

### 2. `audit dead links` (Dead-Link & Official CT Portal Auditor)

When requested:

1. Extract every external `http://` and `https://` URL across `.html`, `.js`, `.mjs`, `.json`, `.py`, and `.md` files (excluding `vendor/` and `dist/`).

2. Verify each official CT and federal URL (`portal.ct.gov`, `ctcare4kids.com`, `portaldir.ct.gov`, `aspe.hhs.gov`, `irs.gov`, `211ct.org`, `ctlegal.org`, `help.accesshealthct.com`).

3. Replace broken, redirected, or legacy paths with verified canonical URLs (prefer stable HTML landing pages over dated PDF filenames).

4. Re-run `npm run test:js` to confirm zero dead patterns remain.

### 3. `check pdf layout` (Agency PDF Page-Budget & Visual QA Agent)

When requested:

1. Run `python3 -m unittest tests.test_ct_rules.TestCTRules2026.test_pdf_exact_page_counts_both_modes -v`.

2. Confirm `include_talking_points_page=False` outputs **exact 1 page** and `include_talking_points_page=True` outputs **exact 2 pages** (zero blank Page 3) for both Screener single-income mode and Calculator raise mode.

3. Verify the client-side `benefits/pdf-export.mjs` (`vendor/pdf-lib.min.js`) produces valid `%PDF-` binaries for both flows.

### 4. `pull analytics report` (Private D1 Insights & Cliff Hotspot Agent)

When requested:

1. Query `CALC_ANALYTICS_DB` using `npm run analytics:summary` and `npm run analytics:programs`, or inspect `queries/calculator_cliff_hotspots.sql` and the 6 SQL views (`v_region_cliff_summary`, `v_program_demand_summary`, `v_source_comparison`, `v_assessment_mode_funnel`, `v_income_bracket_distribution`, `v_daily_activity_summary`).

2. Summarize total runs, Quick (5m) vs. Full (15m) vs. Deep (40m) completion and calculator-handoff rates, top programs, and regional cliff hotspots without exposing any personal data.

### 5. `polish copy and grammar` (Human-Tone & Accessibility Editor)

When requested:

1. Scan all user-facing strings in `index.html`, `benefits.html`, `calculator.html`, `resources.html`, `benefits/*.mjs`, `backend/ct_rules.py`, and `backend/pdf_report.py`.

2. Remove em-dashes and stiff phrasing, replace with natural punctuation (commas, periods, colons, parentheses), and check heading hierarchy and WCAG contrast.

### 6. `enforce ct-only towns` (Connecticut Geography Guard)

When requested:

1. Verify `benefits/ct-towns.mjs` and `specs/questionnaire.json` (`P001`, `P004`, `E025`) contain all 169 Connecticut municipalities and zero non-CT state options.

2. Confirm every town maps cleanly to one of the 5 CT Care 4 Kids regions (`eastern`, `north_central`, `northwest`, `south_central`, `southwest`).

### 7. `prep release` (Pre-Deploy Verification & Commit Prep Agent)

When requested:

1. Run `npm run ship:check` (`scripts/release.mjs --dry-run`), which syncs policy tables, runs all 20 JavaScript tests and 11 Python tests, and builds `dist/`.

2. Report git status, changed files, test results, and the exact `npm run ship -- "<message>"` command for owner approval.

## Feature Expansion Shorthands (Preserved from v1)

### `build out analytics dashboard`

Read [docs/ANALYTICS_DASHBOARD_SPEC.md](docs/ANALYTICS_DASHBOARD_SPEC.md) in full and implement a private, Cloudflare Access-protected `/admin` dashboard reading from `DB` and `CALC_ANALYTICS_DB` on a feature branch. Never expose D1 reads publicly.

### `build out private beta`

Work on the `beta` branch, which serves the invite-only site at libertyascent.dev from the same code as the main site. Keep the separate beta D1 bindings (`BETA_COUNTS_DB`, `BETA_CALC_ANALYTICS_DB`) and Cloudflare Access enforcement on all hostnames and preview aliases. See [docs/PRIVATE_BETA.md](docs/PRIVATE_BETA.md).

### `build out eligibility questionnaire`

Read [docs/MASTER_QUESTIONNAIRE.md](docs/MASTER_QUESTIONNAIRE.md), [docs/JAVASCRIPT_FOUNDATION_SPEC.md](docs/JAVASCRIPT_FOUNDATION_SPEC.md), and [docs/PYTHON_FOUNDATION_SPEC.md](docs/PYTHON_FOUNDATION_SPEC.md) before expanding the 389-question bank or branching rules in `specs/questionnaire.json` and `benefits/`. Preserve Quick (\~5 min), Full (\~15 min), and Deep (\~30-40 min) parity with `benefits/ct-rules-engine.mjs`.