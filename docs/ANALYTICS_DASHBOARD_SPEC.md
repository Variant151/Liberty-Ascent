# Liberty Ascent Analytics Center — implementation specification

Status: the private `/admin` page (2026-12-25) covers reports, site status and previews, using the analytics already collected. The new event tables, feedback questions and separate report pages below are not built.
Scope: Connecticut-first, extensible to New England. Use existing static HTML/CSS/JavaScript, Cloudflare Pages Functions and D1; preserve existing notice, housing, forms, resources and analytics features. No framework migration.

## Goal
A private administrator dashboard for aggregate website usage, assessment funnel, program interest, application engagement, paperwork usage, voluntarily reported administrative barriers, broad geographic demand and community impact. This measures interactions, not verified eligibility, enrollment, unique people or representative population statistics.

## Dashboard design
Reuse existing CSS variables, DM Sans/Fraunces (prefer self-hosted fonts), mountain/creek mark and palette: lake #173e4a, rust #a94c22, gold #dba64c, cream #f7f3ea, paper #fffefa, sage #e7eee7. Responsive accessible dashboard with overview, benefits, barriers, privacy tabs, 7/30/90 day filters, KPI cards, activity trend, funnel bars, program comparison, feedback breakdown and aggregate CSV export. Use real query results, not fabricated values; show empty and unavailable states. Clearly label demo fixtures. Keyboard navigation, semantic tables, readable contrast, accessible chart alternatives and mobile layouts.

Suggested protected routes (adapt to existing buildless routing):
- /admin: overview, starts, completions, official resource clicks, report downloads, activity trend.
- /admin/assessments: section reach and completion-to-start ratio.
- /admin/programs: resource views and official application clicks by program.
- /admin/geography: broad state-level demand, optionally collected; no ZIP/county or demographic combinations.
- /admin/barriers: voluntary broad feedback categories.
- /admin/forms: preparation tool usage.
- /admin/impact: reports, resource engagement, helpfulness feedback.
- /admin/privacy: plain-language collection policy and configuration.
- /admin/export: aggregate CSV.

## Collection architecture
Browser consent unchecked by default; no analytics network calls before consent. Keep assessment state in browser memory only. New analytics module emits fixed allowlisted event codes, never answers or computed eligibility outcomes. No cookies, unique IDs, session histories, fingerprinting, free text, exact locations, medical details, immigration status, income, assets, SSNs, documents, notice contents, case numbers, benefit estimates or individual eligibility results. No advertising trackers, session replay or request-body logging. Standard hosting connection metadata may still be processed; document this accurately. Do not infer barriers from sensitive answers. Explicit opt-in feedback only; consent withdrawal stops subsequent sends and explain that past aggregate counts cannot be individually deleted.

Suggested events: assessment_started, core_section_reached, assessment_completed, report_viewed, report_downloaded, program_resource_viewed, application_link_opened, form_tool_opened, form_packet_downloaded, barrier_selected, helpfulness_selected, improvement_selected, region_selected. Only track universal core sections (not conditional medical/disability/immigration modules). Program interest means voluntary resource interaction, not inferred eligibility. Broad feedback: confusing instructions, obtaining documents, agency contact, unclear requirements, processing delays, appeal instructions, accessibility, language, technology, other. Helpfulness: helpful, partly_helpful, not_helpful. Improvement: simpler forms, clearer explanations, checklists, application guidance, other. Region: state-level explicit selection only, optional, separate from other dimensions.

Dedupe core milestones within current in-memory assessment where feasible; do not create persistent identifiers. A fresh assessment or reload can count again. Report completion/start and click/start ratios as aggregate event ratios, not person-level conversion or abandonment; date boundaries can produce mismatched denominators. No outcome claims from external link clicks. Never delay navigation if analytics fails.

## D1 and API
Preserve interest_counts and use_case_counts and existing endpoints/migrations. Add a new numbered migration after inspecting current tree; do not modify already deployed migrations. Proposed tables: assessment_counts, program_counts, barrier_counts, regional_counts, resource_counts, feedback_counts. Form usage can use resource_counts or its own aggregate table if justified. Each new table stores UTC day, a narrowly scoped fixed event/category code (or approved minimal dimensions), and nonnegative count, with primary key on day + relevant codes. Keep regional counts independent; no cross-tab joins that reconstruct people. Use atomic INSERT ... ON CONFLICT DO UPDATE with bound values, SQL CHECK constraints and fixed allowlists. Daily buckets enable 7/30/90-day reporting; existing monthly data remains separately labeled. No raw event rows or per-request timestamps.

Suggested new POST /api/assessment-analytics: same-origin check, application/json, strict small payload cap, exact keys, event/category pair validation, no arbitrary table names, parameterized SQL, no-store, fail safely, no echo of user input. Enforce actual byte cap with bounded reading; treat same-origin as a browser guard not authentication or bot protection. Apply rate limits/abuse controls at Cloudflare without persisting identity in D1; document that unauthenticated counters can be manipulated. Do not expose D1 reads publicly. Keep existing optional use-case consent behavior unchanged.

Protected read/export API: enforce Cloudflare Access for BOTH admin pages and read APIs, validate Access JWT signature, issuer, audience and expiry or use equivalent verified server-side authorization; never trust an unverified header or hide-only UI. Deny by default if config missing. Use allowlisted report types, validated bounded date ranges, parameterized queries, no-store, no public CORS, no credentials in repo. Document Access configuration and local development behavior; no insecure production bypass. CSV columns are fixed, no raw responses, protect against spreadsheet formula injection. Public/partner exports require separate review and small-cell suppression (default suppress counts below 10 including complementary cells where needed); do not publish automatically. Define retention policy before deployment (proposed daily aggregates 12 months, review with owner).

## Integration
Inspect latest main, README, PROGRAM_MAP.md, USE_CASE_ANALYTICS.md, use-cases.js, functions/api/use-cases.js, migrations, queries, wrangler.toml and assessment feature if present. If personalized assessment does not exist, build analytics adapter and document integration hooks; do not fabricate funnel usage or implement the full benefits checker as a side effect. Update explicit dist copy/build instructions to include dashboard assets and new scripts. Keep API functions at repository root. Provide saved SQL queries and documentation for D1 migration, preview deployment, Access setup, rate limits, retention, rollback and CSV exports. Do not apply remote migrations, deploy, change Access settings, merge or expose admin endpoints without explicit authorization.

## Acceptance tests
- Consent off: no analytics requests; withdrawal prevents future sends.
- Strict rejection of extra keys, unknown event/category combinations, oversized bodies, malformed JSON and wrong origins; no sensitive answers transmitted.
- Valid events atomically increment correct daily buckets; concurrent increments and UTC boundaries tested.
- Repeat milestone dedupe within page; no persistence or session ID.
- API errors do not interrupt assessment or navigation.
- Admin page AND APIs deny anonymous, invalid, expired and wrong-audience credentials.
- Date ranges and totals correct; zero denominators handled; demo data explicitly marked.
- Existing interest/use-case features unchanged; migration works on local D1 with prior migrations.
- Export contains aggregate counts only; public release suppression reviewed.
- Accessibility, responsive layout, no sensitive data in URLs/storage/network/logs; tests use synthetic data only.

## Deliverables when triggered
Feature branch, implementation, tests, migration(s), saved queries, deployment/security instructions and reviewable PR. Explain what was tested and what requires owner configuration. No production deployment or database changes by default.
