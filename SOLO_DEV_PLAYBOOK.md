# Liberty Ascent: Solo-Dev Update & Deploy Playbook

Everything is set up so you can edit one file, verify everything in seconds, and push live with one command.

## 1. One-Time Setup (5 Minutes)

1. **Create your Calculator Analytics D1 database** (once):
   ```bash
   npx wrangler d1 create liberty-ascent-calculator-analytics
   ```
   Copy the returned `database_id` into `wrangler.toml` under `CALC_ANALYTICS_DB`.

2. **Apply database tables** (once):
   ```bash
   npm run db:migrate
   ```

3. **Let GitHub apply database migrations** (optional, once):
   In your GitHub repo go to **Settings > Secrets and variables > Actions** and add two secrets:
   - `CLOUDFLARE_API_TOKEN` (Cloudflare API token with D1 Edit)
   - `CLOUDFLARE_ACCOUNT_ID` (from your Cloudflare dashboard sidebar)

Cloudflare Pages also builds straight from GitHub: the `liberty-ascent-beta` project from `beta`, and `liberty-ascent-pages` from `main`. For the main site to follow `main`, the `libertyascent.org` domain must be attached to `liberty-ascent-pages`.

### Your admin page

Open **https://libertyascent.dev/admin** and sign in with the code emailed to you. It has three parts:

- **Previews:** a button for every open pull request that opens that change's own private copy of the site.
- **Site status:** the version running, whether the tests passed, what the main site is showing, and whether every database table is in place.
- **Reports:** screener, calculator, program, region and topic counts for the beta or main site over 7, 30 or 90 days, with a CSV download.
- **Advanced analytics** (a menu beside the reports): the same data in more depth. Filter by period, tool and region, compare with the period before, and see where people stop, how much of a raise they keep, income, household size, programs and regions.

To let someone else in, open Cloudflare **Zero Trust > Access > Applications > Liberty Ascent Admin** and add their email to its policy. Beta testers cannot open the admin page.

### Claude's key

Claude can open the beta and the admin page with its own Cloudflare service token, separate from your sign-in. The rules:

- The key is named **Claude beta key** and is switched off between visits.
- Claude asks you before every visit, naming the pages and the reason, and asks again before anything that submits, changes, exports or deletes. This is a rule Claude follows, not a lock.
- The site itself refuses the key on the admin CSV downloads.
- The key is allowed on `www.libertyascent.dev`, the beta's `pages.dev` addresses and `libertyascent.dev/admin`. It is not allowed on libertyascent.org.
- To stop it for good, open Cloudflare **Zero Trust > Access controls > Service credentials > Service Tokens** and delete **Claude beta key**. Your own sign-in stays the same.
- Never put the key's secret in chat, this repository or a pull request.

### Previews

Push any branch and open a pull request into `beta`. Cloudflare builds it in a minute or two, comments on the pull request with the link, and lists it on the admin page. Every preview page has a purple bar naming the branch, so it can't be mistaken for the real site. Previews need the same emailed code, and their analytics go to the beta databases.

## 2. Everyday Update Workflow (30 Seconds)

1. Edit any page, style, or question locally.
2. Preview locally anytime:
   - Static site + Cloudflare Functions: `npm run dev`
   - Full Python FastAPI + WeasyPrint PDF server: `npm run dev:api`
3. Check that everything passes before committing:
   ```bash
   npm run ship:check
   ```
4. Ship to the beta in one command:
   ```bash
   npm run ship -- "Short description of your update"
   ```

### How beta changes reach the main site

Make every change on `beta`, never directly on `main`. Both branches hold the same code.

- **Before launch** (`"main": "notice"` in `site-release.json`): when a push to `beta` passes the tests, the **Copy beta to main** workflow copies it to `main`. Visitors to the main site still see only the private beta notice. Preview that build with `npm run build:main && npm run preview`.
- **To launch:** set `"main": "live"` in `site-release.json` on `beta`, then open **GitHub > Actions > Copy beta to main > Run workflow**. Nothing goes public until you press that button.
- **After launch:** `beta` stops copying itself. Try changes on the beta, then press the same button to upgrade the main site.
- **To go back to the notice:** set `"main": "notice"` on `beta` and press the button.

## 3. Updating Annual Connecticut Benefit Numbers (Once a Year)

You only ever need to edit **one file**: `backend/ct_policy_2026.json` (FPL, CT SMI, SNAP allotments/utility allowances, Care 4 Kids rates, EITC limits, or official URLs).

Then run:
```bash
npm run sync:policy
npm run ship -- "Refresh annual CT benefit guidelines"
```
`sync:policy` automatically updates `benefits/ct-policy-2026.mjs` so Python and JavaScript stay 100% identical.

## 4. Pulling Analytics After Deployment

- View regional & cliff summary: `npm run analytics:summary`
- View program demand summary: `npm run analytics:programs`
- See everything in the browser, or download a CSV: https://libertyascent.dev/admin

## 5. Instant 1-Click Rollback

If a live change ever looks off, open **Cloudflare Dashboard > Workers & Pages > liberty-ascent > Deployments**, click the three dots on the previous green deployment, and click **Rollback to this deployment** (instant, zero downtime).
