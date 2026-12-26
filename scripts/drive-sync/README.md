# Liberty Ascent — Daily Google Drive Code Sync

Automated nightly snapshots of `Variant151/Liberty-Ascent` into your **Liberty Ascent** Google Drive folder at **3:00 AM ET** and **10:00 PM ET** every day (with automatic EST/EDT Daylight Saving Time handling).

## Google Drive Folder Structure

Each run gets or creates today's dated folder (matching your existing `December 3, 2026` / `December 7, 2026` convention) and creates a timed subfolder inside it containing both a `.zip` archive and the extracted repository files:

```text
Liberty Ascent/
├── December 17, 2026/
│   ├── 3:00 AM ET/
│   │   ├── Liberty-Ascent-2026-12-17-0300-ET.zip
│   │   ├── Liberty-Ascent-main/
│   │   │   └── <mirrored repository files & subfolders>
│   │   └── snapshot-info.json
│   └── 10:00 PM ET/
│       ├── Liberty-Ascent-2026-12-17-2200-ET.zip
│       ├── Liberty-Ascent-main/
│       │   └── <mirrored repository files & subfolders>
│       └── snapshot-info.json
```

> **Note:** If a manual run happens for a timed folder name that already exists, a timestamp suffix like `(22-05-12)` is appended so previous snapshots are never overwritten.

---

## Option 1: Google Apps Script (Recommended — No API Keys Required)

Because `Variant151/Liberty-Ascent` is public and Google Apps Script runs natively under your Google account, this takes about 2 minutes with zero OAuth or secret setup.

1. Open [script.google.com](https://script.google.com) while signed in to `chandlermacknz@gmail.com`.
2. Click **New project** and name it **Liberty Ascent Daily Sync**.
3. Replace the default contents of `Code.gs` with [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) and click **Save**.
4. Open **Project Settings** (gear icon on the left) and set **Time zone** to **`(GMT-05:00) Eastern Time - New York`**.
5. Return to the **Editor**, select **`setupTriggers`** from the function dropdown, and click **Run**.
   - Approve the Google Drive and external URL permissions prompt on the first run.
   - This creates two daily triggers in `America/New_York`: **`run3amSync`** (3:00 AM ET) and **`run10pmSync`** (10:00 PM ET).
6. *(Optional)* Select **`runManualSync`** and click **Run** to verify an immediate snapshot in your `Liberty Ascent` Drive folder.

> **If the repository is ever made private:** In Apps Script **Project Settings → Script Properties**, add a property named `GITHUB_TOKEN` with a GitHub Personal Access Token (`repo` read scope).

---

## Option 2: GitHub Actions + Python Script

Runs directly from [`.github/workflows/daily-drive-sync.yml`](../../.github/workflows/daily-drive-sync.yml) using [`python/sync_to_drive.py`](./python/sync_to_drive.py).

> **Why OAuth2 instead of a Service Account?** Google Drive does not grant personal storage quota to Service Accounts, so uploads to personal `My Drive` folders require OAuth2 user credentials.

### Setup Steps

1. In [Google Cloud Console](https://console.cloud.google.com/):
   - Create or select a project and enable the **Google Drive API**.
   - Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID** (Application type: **Desktop app**).
   - Download the JSON file as `client_secret.json`.
   - Under **OAuth consent screen → Test users**, add `chandlermacknz@gmail.com` (if the app is in Testing mode).
2. Generate a refresh token locally:
   ```bash
   pip install -r scripts/drive-sync/python/requirements.txt
   python3 scripts/drive-sync/python/get_refresh_token.py client_secret.json
   ```
3. In your GitHub repository (**Settings → Secrets and variables → Actions → New repository secret**), add:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REFRESH_TOKEN`
4. *(Optional)* To test immediately, open the **Actions** tab → **Daily Google Drive Code Sync** → **Run workflow**.

> **Note:** Until those three GitHub secrets are added, the GitHub Actions workflow exits cleanly without failing so it won't send failure emails while you use Option 1.

### How Daylight Saving Time (EST/EDT) Is Handled

GitHub Actions `cron` triggers run in UTC. The workflow schedules both EST and EDT UTC equivalents (`07:00`/`08:00 UTC` for 3:00 AM ET, and `02:00`/`03:00 UTC` for 10:00 PM ET) and passes `--scheduled-only` to `sync_to_drive.py`. The script checks the live `America/New_York` clock and runs only during the active ET window, skipping the off-DST UTC trigger automatically.

---

## Local / Dry-Run Usage

Preview the exact Drive path, zip size, and metadata locally without uploading:

```bash
python3 scripts/drive-sync/python/sync_to_drive.py --dry-run
```

Run the unit tests:

```bash
python3 -m unittest discover -s scripts/drive-sync/python -p "test_*.py" -v
```
