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

3. **Connect GitHub Auto-Deploy** (once):
   In your GitHub repo go to **Settings > Secrets and variables > Actions** and add two secrets:
   - `CLOUDFLARE_API_TOKEN` (Cloudflare API token with Pages Edit + D1 Edit)
   - `CLOUDFLARE_ACCOUNT_ID` (from your Cloudflare dashboard sidebar)

From then on, every push to `main` automatically runs all tests, applies any new D1 migrations, and deploys live to Cloudflare Pages.

## 2. Everyday Update Workflow (30 Seconds)

1. Edit any page, style, or question locally.
2. Preview locally anytime:
   - Static site + Cloudflare Functions: `npm run dev`
   - Full Python FastAPI + WeasyPrint PDF server: `npm run dev:api`
3. Check that everything passes before committing:
   ```bash
   npm run ship:check
   ```
4. Ship live to GitHub + Cloudflare Pages in one command:
   ```bash
   npm run ship -- "Short description of your update"
   ```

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
- Download full CSV or JSON export (protect `/api/calculator/export` behind Cloudflare Access):
  `GET /api/calculator/export?format=csv` or `GET /api/calculator/export?format=json`

## 5. Instant 1-Click Rollback

If a live change ever looks off, open **Cloudflare Dashboard > Workers & Pages > liberty-ascent > Deployments**, click the three dots on the previous green deployment, and click **Rollback to this deployment** (instant, zero downtime).
