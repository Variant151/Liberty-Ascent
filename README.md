# Liberty Ascent

A small, Connecticut-first foundation for helping people understand public benefits notices and find a next step.

## Run it

Open `index.html` in a browser for the local-only notice and response tools. To serve the stable site with a static web server, run `node scripts/build.mjs` and serve `dist/`. The live popularity tally requires the Cloudflare Pages Function and D1 setup below.

## What is here

- Mobile-first navigation with direct access to the notice helper, benefits navigator, housing preparation, and resource library.
- A local-only notice text scanner that spots possible decision words, dates, time phrases, and response words.
- A guided, two-question benefits intake that routes people to official starting resources for SNAP, HUSKY Health, energy assistance, cash assistance, and unemployment.
- A privacy-first needs finder that suggests public programs and support organizations without asking for names, exact income, addresses, case numbers, or documents.
- A searchable Connecticut resource library at `resources.html`, backed by a structured public catalog in `resources-data.js` and organized by need, provider, coverage, and audience.
- A dedicated Forms & applications tab, backed by `forms-data.js`, with official-source links and clear labels for the local preparation tools available for each form route.
- A guided Connecticut DSS fair-hearing letter builder that reuses checklist details and creates a source-backed draft for review, copying, download, or printing.
- A Connecticut unemployment route that links to the Department of Labor’s filing instructions without trying to fill a stage-specific form.
- A four-step Connecticut housing and eviction worksheet that helps people organize notices, court dates as printed, events, communications, rent notes, documents, goals, and questions for a lawyer or advocate. It stays in the browser and can be printed or downloaded.
- An optional site-interest poll and opt-in use-case analytics, backed by Cloudflare Pages Functions and monthly aggregate counts in D1.
- Connecticut DSS and legal help links.
- Clear boundary language: general information, not legal advice.

The scanner and response tools are intentionally modest. They do not use AI, identify a legal deadline, calculate a due date, determine eligibility, or submit a response. They run in the current browser page and do not save form values. The scanner only scans up to 5,000 characters. People should verify dates and instructions against the complete notice. A generated DSS letter is a draft, not the official DSS PDF; DSS says to use the form attached to the Notice of Action when possible. The housing packet is an organizer for contacting a housing attorney, advocate, court self-help resource, or service provider; it is not a court form or legal advice. It does not interpret eviction notices, determine a defense, or calculate a deadline. People with court papers should contact qualified help promptly rather than waiting to finish the packet.

The optional interest poll sends one fixed category only after a visitor chooses it. Separate use-case analytics is off unless the visitor checks the optional consent box. When enabled, the app sends only fixed path, program, issue, and resource-category codes. For notice documents, it counts only the picker method, broad file type, and whether local type/size checks pass. Documents and filenames stay in the browser; the document-selection API never receives file content. APIs store monthly aggregate counts and no individual event history. They never accept names, case details, notice text, free text, or search terms. Counts are selections/actions, not unique people; repeated use can add counts. The hosting provider may still process standard connection information. The endpoints require `use_case_counts` (migration `0002`) and `document_upload_counts` (migration `0004`) in D1.

## How the code is organized

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the goals the site is built around, where each part lives, and the rules for adding to it.

## Shared menu, footer and fonts

The header, phone menu and footer come from `scripts/sync-chrome.mjs`. Edit that file, then run `npm run sync:chrome` to update every page. A test fails if a page is out of date or a link inside the site is broken. Fonts are served from `vendor/fonts/`, so pages load nothing from other sites.

## Raise calculator

`calculator.html` compares pay now with a new amount. `benefits/raise-advice.mjs` writes the plain-language answer, including the pay level where a household is back to where it started. `benefits/cliff-chart.mjs` draws the chart and its table. Both use the shared rules engine and hold no policy figures.

## Letters and worksheets

`toolkit.html` offers prefillable letters, checklists, and worksheets. A person enters a detail once and every tool reuses it, along with the older hearing, housing, and eviction forms.

- `toolkit/facts.mjs` is the prefill layer. The screener writes `{ version: 1, snapshot, programs }` to `sessionStorage` under `liberty_ascent_prefill_v1`, where `snapshot` is the output of `activeState()`. The calculator writes only the fields the person changed. The toolkit reads that once and keeps its own copy in the same tab.
- `toolkit/tools.mjs` is the catalog. To add a letter or worksheet, add one entry there. The rules for new entries are at the top of the file.
- `toolkit/bill-check.mjs` compares a medical bill with its own math, the insurer's explanation of benefits and a good faith estimate. The bill letter starts from its results.
- `toolkit/bill-dispute.mjs` holds the letter, address, steps and official links for each kind of bill dispute. The site never sends a dispute itself.
- `toolkit/places.mjs` is the directory of town offices, state offices and hospitals, with the addresses and phone numbers in `toolkit/places-data.mjs`. Choosing a town and department, or a hospital, fills in the recipient. The official lists it came from are named at the top of the data file. Recheck it against them at least once a year, leave out anything the lists don't confirm, and never add staff names, emails or a volunteer's address.
- Nothing in `toolkit/` sends details anywhere, and there are no analytics on the page.

## Level 1 benefits discovery

The questionnaire is the main action on the homepage. Every length starts with the same five steps: urgent needs, town, what would help, household members, and income and housing costs. Quick stops there and shows results. Full and Deep continue into the topics someone chooses, up to five questions per page, and results stay available throughout. A running summary beside the questions updates with each answer. See the [questionnaire and eligibility mapping](docs/ELIGIBILITY_MAPPING.md) for coverage and policy sources.

- `benefits/state.mjs` decides which questions apply; `benefits/flow.mjs` arranges them into pages.
- `benefits/summary.mjs` groups results and formats estimates from the shared rules engine.
- `benefits/progress.mjs` handles the optional saved copy.
- `benefits/wizard.mjs` renders everything.

Answers stay in browser memory by default. **Save my place** is off until someone turns it on; it keeps a copy in that browser for 14 days, and turning it off, starting over or using Clear and exit deletes it. A visitor can print or download a results summary, or carry household details into the calculator. The questionnaire asks for no names, addresses or case numbers. Sharing a rounded summary for analytics is optional and off by default. See [CALCULATOR_ANALYTICS.md](docs/CALCULATOR_ANALYTICS.md).

Run `node scripts/build.mjs` to package the stable site with the questionnaire schema and first-party module in `dist/specs/`. Run `node --test tests/*.test.mjs` for unit and build checks. Serve `dist/` on port 8765 and run `node tests/benefits-browser.cjs` with Playwright and Chromium installed, or set `CHROMIUM_BIN` and `ASSESSMENT_TEST_ORIGIN` for a different setup. The existing Pages build command and output directory apply. No D1 migration or new binding is needed. In an authorized Pages release, check the response headers on both `/benefits` and `/benefits.html` and rerun the browser smoke test.

## Program pathway foundation

See [PROGRAM_MAP.md](PROGRAM_MAP.md) for the current intake-to-resource map and the review steps required before adding program-specific guidance or document autofill. The program matcher is a navigation aid: it does not decide eligibility, interpret a notice, or calculate a deadline.

### Opt-in use-case data

Apply the aggregate table to the remote database after deploying the code:

```sh
npx wrangler d1 execute liberty-ascent-analytics --remote --file=migrations/0002_use_case_counts.sql
```

Run the saved reports from the project root:

```sh
npx wrangler d1 execute liberty-ascent-analytics --remote --file=queries/use_case_totals.sql
npx wrangler d1 execute liberty-ascent-analytics --remote --file=queries/use_case_topics.sql
npx wrangler d1 execute liberty-ascent-analytics --remote --file=queries/resource_interest.sql
npx wrangler d1 execute liberty-ascent-analytics --remote --file=queries/document_upload_totals.sql
```

All use-case analytics are optional and unchecked by default. See [USE_CASE_ANALYTICS.md](USE_CASE_ANALYTICS.md) for the tracked categories, schema, consent behavior, and limits.

## Connect the aggregate database

The backend is prepared for Cloudflare Pages Functions. For a buildless static deployment, configure the Pages project with the repository root as its root, the build command below, and `dist` as the output directory. Keep `functions/` at the repository root so Pages can route `/api/interest`, `/api/use-cases`, and `/api/document-uploads` to their Functions. Create a D1 database, apply migrations `0001`, `0002`, `0003`, and `0004`, bind it to the Pages project as `DB`, and redeploy. Cloudflare’s Pages Functions documentation supports D1 bindings through Wrangler configuration or the dashboard: [D1 bindings](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases).

```sh
node scripts/build.mjs
```

The beta and main sites are built from the same files. See the [private beta runbook](docs/PRIVATE_BETA.md) for access and databases.

For example, after installing and authenticating Wrangler for the Cloudflare account, create the database and apply the schema:

```sh
npx wrangler d1 create liberty-ascent-analytics
npx wrangler d1 execute liberty-ascent-analytics --remote --file=migrations/0001_interest_counts.sql
```

Apply any pending database migrations:

```sh
npx wrangler d1 migrations apply liberty-ascent-analytics --remote
```

## Product guardrails

1. Never infer eligibility, a deadline, or the effect of an appeal from incomplete information.
2. Tie every rights statement to a current primary source and show when it was checked.
3. Keep a clear distinction between general legal information and advice about a person's case.
4. Keep sensitive notice content on-device unless a future feature has explicit consent, a clear retention policy, and a reviewed security design.
5. Make urgent or uncertain cases easy to hand off to the agency or qualified legal support.

## Small build-next roadmap

1. **Notice checklist (starter added):** Enter agency, program, notice date, action date, and response instructions copied from the notice. The app displays those entries as provided; it does not calculate or interpret deadlines.
2. **Response builder (starter added):** Generate a local DSS fair-hearing letter draft from user-entered details. Add more routes only after reviewing the official notice, correct form, accepted submission methods, and required content for that exact decision type.
3. **Connecticut source cards:** Add reviewed program pages for SNAP, HUSKY/Medicaid, cash assistance, and unemployment. Record source URL, owner, review date, and covered statement.
4. **Benefits navigator:** Ask a few optional, non-identifying questions and link to official screeners and applications. Do not label a person eligible.
5. **Language and access:** Add Spanish, keyboard checks, screen-reader review, and a print-friendly summary.
6. **Research before expansion:** Work with Connecticut residents and legal aid partners, then adapt state-specific sources for Maine, New Hampshire, Vermont, Massachusetts, and Rhode Island.

## Connecticut sources used for the starter

Pages checked November 24, 2026:

- [Connecticut DSS: Requesting a hearing](https://portal.ct.gov/dss/the-office-of-legal-counsel-regulations-and-administrative-hearings/office-of-legal-counsel-regulations-and-administrative-hearings---olcrah/requesting-a-hearing) — describes program-specific hearing request timelines and continuation-of-benefits rules. The actual notice remains essential because exceptions apply.
- [Connecticut DSS: W-0534FH hearing notice and request form](https://portal.ct.gov/-/media/departments-and-agencies/dss/olcrah/w-0534-fair-hearing-notice.pdf) — official form linked for people who want to ask DSS for a hearing.
- [Connecticut DOL: Filing a claimant appeal](https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online) — unemployment-specific online filing directions and stage-specific forms.
- [Cloudflare Pages Functions: D1 bindings](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases) — hosting guide for connecting the aggregate database to this API.
- [Connecticut DSS: Find benefits and support](https://portal.ct.gov/dss/find-benefits-and-support) — official program and application starting point.
- [Connecticut Legal Services: Get help](https://ctlegal.org/get-help/) — community legal support intake.
- [Connecticut DSS: Benefits Center](https://portal.ct.gov/dss/about-the-department-of-social-services/contact) — 1-855-626-6632.

Before turning any of these pages into automated guidance, re-check that the page is current and extract only claims it directly supports.
