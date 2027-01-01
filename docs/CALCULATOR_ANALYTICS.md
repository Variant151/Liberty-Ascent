# Calculator and screener analytics

Main site database: `liberty-ascent-calculator-analytics`, bound as `CALC_ANALYTICS_DB`.
Beta database: `liberty-ascent-beta-calculator-analytics`, bound as `BETA_CALC_ANALYTICS_DB`.

`functions/_shared/site-databases.js` picks one by address. Only the hostnames in `MAIN_SITE_HOSTNAME` (`wrangler.toml`) use the main database. `libertyascent.dev`, preview addresses and localhost use the beta one, and so do the web reports opened there. The site's anonymous counts work the same way with `DB` and `BETA_COUNTS_DB`. A new migration has to be applied to both: `npm run db:migrate:beta`, then `npm run db:migrate`.

## What is shared, and when

Nothing is sent until a visitor checks the consent box on the calculator or screener page. The box starts unchecked. The choice is held in memory for that page visit and is not saved. Unchecking stops future sharing. Summaries already stored carry no identity, so they cannot be found and deleted for one person.

After opting in, the browser sends:

- **Events:** a fixed code for a button or step, with the assessment length and Care 4 Kids region. Each code counts once per run.
- **After-screener tools opened:** the tool's code and whether it was opened from the screener results, sent to `/api/tool-opens`. It adds one to a daily total in `shared_daily_counts` (`tool_opened`), with no row for the visit. The home page, library and letters page count these too, each with its own box. To count another tool, add its id to `TOOL_OPENS` in `shared/codes.mjs`.
- **One summary per run:** region, household size, income to the nearest $1,000, benefit and net resource estimates to the nearest $500, percentages to the nearest 5, whether the change is a benefits cliff, and the estimated status of each program. Later changes in the same run replace the summary. The calculator's untouched example households are never sent.

Names, towns, rent, exact amounts, topics, and answers about pregnancy, disability or marital status are never sent. Program status is an estimated result, so it can hint at household makeup, for example WIC. The consent text says program results are shared.

The privacy page and consent boxes say the data is used for research, published findings, improving the tools and building Liberty Ascent, and that we never try to identify anyone (Chandler, 2026-12-26). Any other use needs new wording and fresh consent first. Share only totals outside the company.

Summaries, program results and events are deleted 36 months after the day they were shared (Chandler, 2026-12-26). `functions/_shared/retention.js` does this when a new summary or event is stored. If nobody shares anything, nothing is deleted until the next share.

Before anything is deleted, `functions/_shared/permanent-totals.js` counts each finished month and year into `permanent_totals` and `permanent_program_totals`, which are kept for good. Each share counts at most one waiting period, and deletion waits until none are left. Groups with fewer than 5 results are not kept, and averages are rounded to the nearest $1,000 ($100 for program values), so that totals can't be used to work out one household. Years include pairs such as region and income. Months keep only single breakdowns. The totals are on `/admin/analytics` under "Totals kept for good", with a CSV of every breakdown at `/admin/permanent-totals`. Both databases need `0003_permanent_totals.sql`. Until it is applied, summaries are still saved and nothing is deleted. Daily and monthly counts of actions are also kept.

The API refuses unexpected fields, unrounded amounts, unknown codes, oversized bodies and other origins. It stores the day, not the time. The origin check guards browsers; it does not stop a script from posting made-up numbers, so add a Cloudflare rate limiting rule for `/api/calculator/*` before launch.

## Reading the data

Open https://libertyascent.dev/admin for reports on either site, or use the `npm run analytics:summary` (or `analytics:summary:beta`) and `npm run analytics:programs` commands.

How the admin page is protected:

- The Cloudflare Access application **Liberty Ascent Admin** covers `libertyascent.dev/admin` and everything under it. It is separate from the private beta's, so beta testers cannot open the reports.
- The admin sign-in covers only `/admin`, so its pages must not load files from anywhere else on the site. Styles are sent inside the page and fonts come from `/admin/fonts/`.
- `functions/admin/_middleware.js` checks the signed Access token again, using `ANALYTICS_ACCESS_TEAM_DOMAIN` and `ANALYTICS_ACCESS_AUD` in `wrangler.toml`. Any other address, including previews and the main site, answers 403. If a setting is missing, everyone gets 403.
- A Cloudflare service token allowed on that application can open `/admin`, `/admin/analytics` and the fonts, and nothing else. The CSV downloads and the older report addresses need the owner's own sign-in. See "Claude's key" in `SOLO_DEV_PLAYBOOK.md`.
- Reports show totals only. The CSV has daily totals, never a single run.

The older report addresses (`/api/calculator/analytics`, `/api/calculator/export`, and GET on `submissions` and `events`) use the same check. No sign-in page covers them, so they answer 403 to everyone. Don't put Access on `submissions` or `events`, which also receive visitor posts.

`/admin/analytics` adds filters, comparisons with the period before, and income, household, raise, program and region detail. Averages and rates stay hidden for groups with fewer than 5 results, and a filter that leaves fewer than 5 results shows no breakdown. Keep both rules in anything you add there.

To add a simple report, add a query to `functions/_shared/admin-reports.js` and a card to `functions/_shared/admin-page.js`. To add an advanced one, add a query and a table to `functions/_shared/admin-analytics.js`; the page and its CSV both pick it up.

## Old deployments

Copies of the site deployed before this change have no sign-in check on their reports, and Cloudflare keeps those copies online. `migrations-calculator/0002_opt_in_analytics.sql` deletes the tables they use, with the details collected before consent existed, and creates new `shared_*` tables. Old copies then answer with an error and cannot store anything. Never recreate the old table names.
