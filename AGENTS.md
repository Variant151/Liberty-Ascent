# Liberty Ascent agent instructions

## Analytics dashboard shorthand

When the user explicitly requests **build out analytics dashboard** (case-insensitive, surrounding whitespace/punctuation ignored), read [docs/ANALYTICS_DASHBOARD_SPEC.md](docs/ANALYTICS_DASHBOARD_SPEC.md) in full and use it as the implementation brief. Inspect the current repository before making changes. Implement on a feature branch and preserve existing functionality. Follow the privacy, authorization, testing and deployment guardrails in the spec. If a critical dependency is missing, implement only the safe independent pieces and disclose the blocker.

This phrase is a repository-level instruction for a coding agent, not an automatic webhook or background trigger. Merely mentioning, quoting, discussing or previewing the phrase is not authorization to implement. Do not implement until the user asks. Do not deploy, run remote D1 migrations, merge, or change Cloudflare configuration without explicit authorization.

## General guardrails

Use current verified government sources for eligibility or rights claims; do not infer eligibility/deadlines from incomplete data. Preserve browser-local sensitive processing and opt-in aggregate-only analytics. No SSNs, credentials, citizen records, or real personal data in code, tests, logs or repository. Follow README.md, PROGRAM_MAP.md and USE_CASE_ANALYTICS.md. Do not overwrite unrelated user changes.

## Benefits foundation shorthands

When explicitly requested (case-insensitive, ignoring surrounding whitespace/punctuation):
- **introduce javascript step**: read [docs/JAVASCRIPT_FOUNDATION_SPEC.md](docs/JAVASCRIPT_FOUNDATION_SPEC.md) and implement the browser-local Level 1 assessment foundation.
- **introduce python step**: read [docs/PYTHON_FOUNDATION_SPEC.md](docs/PYTHON_FOUNDATION_SPEC.md) and implement the Python eligibility modeling and validation foundation, including optional PolicyEngine integration.

These are independent implementation requests, not automatic triggers or live deployment authorization. Quoting/discussing a phrase is not authorization. Use a feature branch, inspect current code, preserve existing tools and privacy guarantees, run tests, and prepare a reviewable PR and deployment instructions. Do not merge, deploy to production, transmit citizen data, apply remote migrations or change Cloudflare configuration without separate explicit authorization.

## Independent private beta shorthand

When the user explicitly requests **build out private beta** (case-insensitive, ignoring surrounding whitespace or punctuation), implement an invite-only version of Liberty Ascent at `/beta/`. Use the existing repository, domain and Cloudflare Pages deployment. Inspect the current site, Pages Functions, build output and bindings first. Work on a feature branch. On repeat requests, update the existing beta and preserve its changes.

- Keep the stable site at its existing paths. Seed the beta once from the working version, giving it its own pages, scripts, styles, data files and assets under the beta path. Keep links and asset URLs within the correct version. Neither version may import the other's application files. Package both with one build and one deployment. Promote beta changes to stable only on a separate request.
- Keep beta APIs under `/beta/api/`. Beta actions must use beta handlers and a separate test database binding. Never fall back to the stable APIs or production database. Isolate any browser storage and service worker scopes used by the beta. Use fictional test profiles and preserve opt-in, aggregate-only analytics and browser-local handling of sensitive inputs.
- Require invitation-based access for the entire beta, including its entry page, nested pages, assets and APIs on every hostname serving them. Account for the bare `/beta` path and Pages preview aliases. Keep beta output disabled by default until access controls are configured and verified. Document the required Cloudflare settings for the operator.
- Verify that a beta-only edit leaves stable application files and behavior intact, an unauthenticated request cannot retrieve beta content or use beta APIs, and beta submissions cannot write to the stable database. Distinguish local checks from hosted verification. Prepare a reviewable PR with the results. The phrase authorizes implementation only. Follow the existing guardrails for merging, deployment, remote migrations and Cloudflare configuration. Discussing or quoting the phrase does not invoke it.

## Master eligibility questionnaire shorthand

When the user explicitly requests **build out eligibility questionnaire** (case-insensitive, ignoring surrounding whitespace/punctuation), read [docs/MASTER_QUESTIONNAIRE.md](docs/MASTER_QUESTIONNAIRE.md), [docs/JAVASCRIPT_FOUNDATION_SPEC.md](docs/JAVASCRIPT_FOUNDATION_SPEC.md) and [docs/PYTHON_FOUNDATION_SPEC.md](docs/PYTHON_FOUNDATION_SPEC.md). Build the Level 1 adaptive self-reported assessment using the master question bank as the baseline. Create or update specs/questionnaire.json and docs/ELIGIBILITY_MAPPING.md; map every question to stable IDs, typed answers, scope, conditional display, privacy classification, validation, and relevant programs. Preserve the full question bank while showing only relevant questions to each visitor. Do not invent eligibility rules or claim exhaustive program coverage; verify official sources and distinguish referrals from eligibility calculations. Keep citizen data in browser memory, never collect SSNs or direct identifiers, and never transmit answers or derived eligibility outcomes to analytics. Use synthetic fixtures, test branching, unknown/skipped values, accessibility, privacy and regressions. Reuse existing foundations rather than duplicating them. Work on a feature branch and prepare a reviewable PR. This trigger authorizes implementation, not merging, live deployment, remote migrations or Cloudflare changes. Quoting or discussing it is not authorization.
