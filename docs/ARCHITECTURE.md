# How Liberty Ascent fits together

Read this before changing code. The site is one product with several tools, so a change should fit the whole site and not only the page that prompted it.

## What the code is built around

1. **Answer once, use everywhere.** The screener is the centerpiece. What someone tells it can fill in the calculator, the letters and the worksheets.
2. **Useful numbers, collected with permission.** Reports come from fixed codes and rounded figures that a visitor chose to share.
3. **One codebase for beta and main.** Both sites run the same files. A setting decides what each one shows.
4. **One set of rules.** Every estimate comes from the same Connecticut figures.

## Where things live

| Part | Home | Used by |
| --- | --- | --- |
| Codes the site counts, regions, program keys | `shared/codes.mjs` | Pages, `functions/api`, `/admin` |
| Passing answers between tools | `shared/handoff.mjs` | Screener, calculator, letters |
| Short lists: sorting, counts, "Show more" | `shared/list-view.mjs` | Library, forms, letters |
| What comes after the screener, in the order every page leads with | `shared/next-steps.mjs` | Home page, screener results, letters |
| Icons drawn by scripts | `shared/icons.mjs` | Screener, library |
| Money and pay periods | `shared/money.mjs` | Every tool |
| Benefit figures | `backend/ct_policy_2026.json`, then `npm run sync:policy` | Rules engine, Python backend |
| Benefit rules | `benefits/ct-rules-engine.mjs`, matched by `backend/ct_rules.py` | Screener, calculator, PDFs |
| Towns | `benefits/ct-towns.mjs` | Every tool |
| Questions | `specs/questionnaire.json` | Screener |
| Screener flow | `benefits/wizard.mjs`, with result cards in `benefits/results-view.mjs` | `benefits.html` |
| Letters and worksheets | `toolkit/tools.mjs`, filled from `toolkit/facts.mjs` | `toolkit.html` |
| Medical bill checks | `toolkit/bill-check.mjs` | Bill checker and its letter |
| Medical bill dispute routes | `toolkit/bill-dispute.mjs` | Dispute letter, and how to send it |
| Town offices, state offices and hospitals | `toolkit/places.mjs`, data in `toolkit/places-data.mjs` | Office letter, bill letters, call planner |
| Menu and footer | `scripts/sync-chrome.mjs`, then `npm run sync:chrome` | Every page |
| Request checks and replies | `functions/_shared/http.js` | Every API endpoint |
| Income, household and other result groups | `functions/_shared/summary-groups.js` | `/admin/analytics`, permanent totals |
| Totals kept for good | `functions/_shared/permanent-totals.js` | `retention.js` |
| How long shared summaries are kept | `functions/_shared/retention.js` | Calculator APIs |
| Which database to use | `functions/_shared/site-databases.js` | APIs and `/admin` |
| What the site stores and shares, in plain words | `privacy.html` | Linked from every footer |
| What gets published | `scripts/build.mjs` and `site-release.json` | Beta, main, previews |

`shared/` holds only what both the pages and the server, or more than one tool, need. It must not import from the tools.

## Adding something

Form answers stay in the browser. The site stopped saving eviction answers on 2026-12-26, so do not add server storage for them without the owner's decision.

- **A letter or worksheet:** add one entry to `toolkit/tools.mjs`. If it needs a new detail, add it to `toolkit/facts.mjs` so the screener can fill it. If it goes to an outside office, take the address from `toolkit/places.mjs` and add `send` with the steps and official links. The person sends it, never this site.
- **A library resource:** add it to `resources-data.js`. A new audience tag also goes in a group there, or in the general list.
- **Something to count:** add the code to `shared/codes.mjs`, send it from the page only after the visitor opts in, then add it to a report. Never send free text, names or towns. Update `privacy.html` and its date in the same change.
- **An endpoint:** use `readJson()` and `siteDatabases()`. If it only adds one to a monthly total, use `countChoice()`.
- **A link that carries answers to another tool:** add it to `shared/handoff.mjs`. Do not use `sessionStorage` directly.
- **A page:** add it to `PAGES` in `scripts/sync-chrome.mjs` and to the file list in `scripts/build.mjs`.
- **A change to beta or main:** change the one shared copy on the `beta` branch. Do not make a second copy of a page or endpoint.

`tests/shared-code.test.mjs` checks that pages send only known codes and that the build publishes every file a page loads.

## Parts that predate this structure

- **Home page forms.** The hearing letter, housing packet and eviction answer are built in `app.js`. They take contact details from the toolkit but are not toolkit entries.
- **Two consent boxes.** The home page and library use `use-cases.js`. The screener and calculator use `benefits/analytics-client.mjs`.
