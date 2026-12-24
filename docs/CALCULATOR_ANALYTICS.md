# Calculator and screener analytics

Database: `liberty-ascent-calculator-analytics`, bound as `CALC_ANALYTICS_DB`.

## What is shared, and when

Nothing is sent until a visitor checks the consent box on the calculator or screener page. The box starts unchecked. The choice is held in memory for that page visit and is not saved. Unchecking stops future sharing. Summaries already stored carry no identity, so they cannot be found and deleted for one person.

After opting in, the browser sends:

- **Events:** a fixed code for a button or step, with the assessment length and Care 4 Kids region. Each code counts once per run.
- **One summary per run:** region, household size, income to the nearest $1,000, benefit and net resource estimates to the nearest $500, percentages to the nearest 5, whether the change is a benefits cliff, and the estimated status of each program. Later changes in the same run replace the summary. The calculator's untouched example households are never sent.

Names, towns, rent, exact amounts, topics, and answers about pregnancy, disability or marital status are never sent. Program status is an estimated result, so it can hint at household makeup, for example WIC. The consent text says program results are shared.

The API refuses unexpected fields, unrounded amounts, unknown codes, oversized bodies and other origins. It stores the day, not the time. The origin check guards browsers; it does not stop a script from posting made-up numbers, so add a Cloudflare rate limiting rule for `/api/calculator/*` before launch.

The columns `input_json`, `result_json`, `topics_json`, `session_id` and `tier_label` remain from the first schema. New rows leave them at empty defaults.

## Reading the data

Use the `npm run analytics:summary` and `npm run analytics:programs` commands, or the web reports:

- `GET /api/calculator/analytics`
- `GET /api/calculator/export?format=csv`
- `GET /api/calculator/submissions` and `GET /api/calculator/events`

The web reports return 403 to everyone until both of these Pages variables are set:

1. In Cloudflare Zero Trust, create a self-hosted Access application covering those report paths, with a policy that allows only your email. Submissions and events also receive visitor posts at the same address, so protect only `analytics` and `export` with Access and leave the other two paths out.
2. Set `ANALYTICS_ACCESS_TEAM_DOMAIN` (for example `https://your-team.cloudflareaccess.com`) and `ANALYTICS_ACCESS_AUD` (the application's audience tag).

Use a separate Access application from the private beta, so beta testers cannot open the reports.

## Clearing records from before consent

After every older deployment is closed, run `npm run analytics:clear-old` once. It deletes only rows in the old format, which hold full household details. Older deployments keep writing such rows until they are closed.
