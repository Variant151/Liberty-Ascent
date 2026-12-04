# Liberty Ascent — GitHub Commit & Deployment Guide (v2.0)

## 1. Pre-Commit Verification
```bash
npm run test:js
python3 -m unittest discover -s tests -v
npm run build
```

## 2. GitHub Commit & Push
```bash
git init   # skip if already initialized
git add .
git commit -m "Merge CT Benefits Cliff Calculator into Liberty Ascent with unified 2026-2027 rules engine and analytics D1 database"
git branch -M main
git push -u origin main
```

## 3. Provision the Dedicated Calculator Analytics D1 Database
```bash
# Create the dedicated analytics database
npx wrangler d1 create liberty-ascent-calculator-analytics

# Paste the returned database_id into wrangler.toml under [[d1_databases]] binding = "CALC_ANALYTICS_DB"

# Apply the new analytics schema & SQL views
npx wrangler d1 migrations apply liberty-ascent-calculator-analytics --remote
```

## 4. Deploy to Cloudflare Pages
```bash
npm run build
npx wrangler pages deploy dist --project-name liberty-ascent
```

## 5. Optional: Run the Python FastAPI + 1-Page Agency PDF Backend
```bash
pip install -r requirements.txt
uvicorn backend.api:app --host 0.0.0.0 --port 8000
```
Set `CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`, and `CF_API_TOKEN` to sync FastAPI directly to Cloudflare D1 (falls back to `local_calculator_analytics.db` SQLite automatically).

## 6. Query Analytics in Cloudflare D1
```bash
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_analytics_summary.sql
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_program_demand.sql
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_cliff_hotspots.sql
```
