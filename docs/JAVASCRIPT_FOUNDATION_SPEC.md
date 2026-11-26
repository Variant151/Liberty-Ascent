# JavaScript foundation — Level 1 benefits discovery

Trigger: introduce javascript step

## Objective
Add a fourth homepage pathway, Discover benefits I may qualify for, and a standalone benefits.html assessment. Connecticut first, extensible to New England. Use native browser JavaScript (not Java), HTML and CSS with the existing buildless Cloudflare Pages architecture. No framework migration, mandatory accounts or external API. Inspect latest main and reuse branding, resource/form catalogs and navigation.

## Deliverables
- benefits.html, benefits.css and isolated modules under benefits/ for assessment state, questionnaire, validation, household normalization, eligibility, estimates, reporting and privacy. Keep app.js changes minimal.
- Accessible adaptive wizard with back/next, optional answers, review/edit, reset, progress and local print/download. Offer quick and detailed modes. Surface urgent referrals immediately. Reuse current colors and local/system fonts.
- Schema-driven questions with stable IDs, types, scope, conditions, validation, sensitivity, help, program tags and explicit unknown/skipped states. Repeat anonymous household member records and construct program-specific household units.
- Modular question bank covering geography, residence, household relationships and ages, shared meals, tax dependency, work, income by source/frequency, assets when necessary, expenses, housing, utilities, food, healthcare, disability, children, pregnancy, caregiving, education, veterans, taxes, debt, emergencies, existing benefits and rights/appeals. Ask only relevant questions. Avoid collecting exact identifiers, SSNs, legal names, addresses, credentials, documents or exact diagnoses. Do not treat missing as no or zero.
- Source-reviewed program registry with effective dates, source URLs, required fields, rule versions, supported scope, resource/form IDs and explicit draft/verified status. Start with SNAP, HUSKY, WIC, CEAP and Care 4 Kids; unsupported or unverified rules return not evaluated or further review, not invented thresholds. Separate referral from eligibility determination. Distinguish each person's eligibility and benefit interactions; avoid double-counting. Never infer legal deadlines.
- Results explain matched rules, missing facts, official applications, document checklist, relevant existing notice/appeal tools, and estimates only when verified. No official eligibility guarantees or unsupported probabilities.
- Keep all questionnaire answers and results in volatile browser memory, no storage, URLs, network, telemetry or third-party scripts. Explicit reset and safe exit. Existing analytics remain opt-in, fixed-code only; no conditional sensitive-module tracking. Consult ANALYTICS_DASHBOARD_SPEC.md for approved future hooks.
- Restrictive CSP and safe DOM rendering; no untrusted HTML. Update explicit dist copy/build instructions and relevant README/PROGRAM_MAP. No D1 changes needed.
- Tests: synthetic household fixtures, unknown/skipped cases, branching, stale rules, income units, household differences, threshold boundaries, accessibility, network/storage privacy and existing-path regression. Document unverified programs and limitations.

Deliver a reviewable feature branch and PR; prepare deployment instructions. No live deployment, remote migrations or merge without separate authorization.
