# Liberty Ascent — GitHub Commit, Portable Setup & Cloudflare Deployment Guide (v2.0)

## 0. Portable Computer or New VM Quickstart (Zero Dependencies)
Move or clone this repository to any Windows, macOS, or Linux laptop/VM with Node.js >= 18 and Python 3.10+:
```bash
npm run doctor      # Check Node, Python, optional backend PDF tools, and Wrangler
npm run build       # Build self-contained static bundle -> dist/
npm run preview     # Serve dist/ locally at http://127.0.0.1:8788 (zero npm install needed)
npm test            # Verify all JS, PDF, and Python rules tests
```

## 1. Pre-Commit Verification
```bash
npm run ship:check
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
The Python backend calculates and makes PDFs only. Analytics are written and read through the Cloudflare Pages Functions.

## 6. Query Analytics in Cloudflare D1

The commands below use your Wrangler sign-in. The web reports (`/api/calculator/analytics`, `/api/calculator/export`, and GET on `submissions` and `events`) answer 403 until Cloudflare Access is set up as described in [docs/CALCULATOR_ANALYTICS.md](docs/CALCULATOR_ANALYTICS.md).

```bash
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_analytics_summary.sql
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_program_demand.sql
npx wrangler d1 execute liberty-ascent-calculator-analytics --remote --file=queries/calculator_cliff_hotspots.sql
```
