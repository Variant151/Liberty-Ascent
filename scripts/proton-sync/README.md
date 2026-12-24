# Liberty Ascent — Daily Google Drive → Proton Drive Sync

Automatically mirrors your entire **Liberty Ascent** Google Drive folder (`1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz`) — including Brand & Logo Resources, Pitch & Marketing Kit, Google Docs (exported to `.docx`/`.xlsx`/`.pptx`), and every dated/timed code snapshot folder — into a **Liberty Ascent** folder in **Proton Drive** with end-to-end encryption via [`rclone`](https://rclone.org/protondrive/).

## Schedule

Runs twice daily, 30 minutes after the GitHub → Google Drive code sync so each new snapshot is immediately backed up to Proton Drive:
- **3:30 AM ET** (handles EST/EDT automatically)
- **10:30 PM ET** (handles EST/EDT automatically)

## What Gets Synced & How

- **Scoped strictly to Liberty Ascent:** Uses `--drive-root-folder-id 1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz`, so `rclone` never touches any other folder in your Google Drive.
- **Google Workspace files preserved:** Native Google Docs, Sheets, and Slides are automatically exported as `.docx`, `.xlsx`, `.pptx`, and `.svg`.
- **Proton Drive rate-limit & draft protection:** Pre-tuned with `--protondrive-replace-existing-draft=true`, `--tpslimit=4`, `--transfers=2`, and `--checkers=3` to avoid Proton `429 Too Many Requests` errors.
- **Safe default (`copy` mode):** By default, new and updated files/folders are copied to Proton Drive without deleting anything already in Proton Drive. Pass `--mode sync` (or set repo variable `PROTON_SYNC_MODE=sync`) if you want deletions in Google Drive to also delete matching files in Proton Drive.

---

## Step 1: One-Time `rclone` Setup (On Your Computer)

Install `rclone` from [rclone.org/install](https://rclone.org/install/) (or `brew install rclone` on macOS, `winget install Rclone.Rclone` on Windows), then configure two remotes:

### 1A. Add your Google Drive remote (`gdrive`)
```bash
rclone config
```
1. Choose `n` (New remote) → name: **`gdrive`**
2. Storage type: **`drive`** (Google Drive)
3. Leave `client_id` and `client_secret` blank (press Enter) unless using your own OAuth app.
4. Scope: choose **`drive.readonly`** (`2`) — read-only is all this sync needs from Google Drive.
5. Leave `service_account_file` blank → choose `y` for **auto config** and sign in to `chandlermacknz@gmail.com`.

### 1B. Add your Proton Drive remote (`protondrive`)
In `rclone config`:
1. Choose `n` (New remote) → name: **`protondrive`**
2. Storage type: **`protondrive`**
3. Enter your Proton account **username**, **password**, **2FA code** (if enabled), and **mailbox password** (only if you use Proton's two-password mode; otherwise leave blank).

### 1C. Test with a Dry Run
```bash
python3 scripts/proton-sync/sync_gdrive_to_proton.py --dry-run
```
If everything looks right, run your first real sync:
```bash
python3 scripts/proton-sync/sync_gdrive_to_proton.py
```

---

## Step 2: Automate It Daily (Choose Cloud or Local)

### Option A: GitHub Actions (Cloud — No Machine Needs to Stay On)

1. Base64-encode your local `rclone.conf` file:
   - **macOS / Linux:**
     ```bash
     base64 -w 0 "$(rclone config file | tail -n 1)" 2>/dev/null || base64 -i "$(rclone config file | tail -n 1)" | tr -d '\n'
     ```
   - **Windows (PowerShell):**
     ```powershell
     $cfg = (rclone config file | Select-Object -Last 1).Trim()
     [Convert]::ToBase64String([IO.File]::ReadAllBytes($cfg)) | Set-Clipboard
     ```
2. In your GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: **`RCLONE_CONF_B64`**
   - Value: paste the base64 output.
3. *(Optional)* To test immediately, go to **Actions → Daily Google Drive to Proton Drive Sync → Run workflow** (you can toggle `dry_run: true` first).

> **Note on Proton sessions in GitHub Actions:** Because GitHub Actions runners use ephemeral IPs, Proton may occasionally ask for a fresh session after long periods or security checks. If that happens, re-run `rclone lsd protondrive:` locally to refresh your `rclone.conf` and update the `RCLONE_CONF_B64` secret—or use **Option B** on an always-on machine/NAS.

---

### Option B: Local / Always-On Computer (Most Reliable for Proton Drive Sessions)

Running on your own Mac, Linux PC, or Windows PC keeps a persistent `rclone.conf` on a consistent IP so Proton sessions stay valid automatically.

- **Linux (`crontab -e`)** — runs at 3:30 AM and 10:30 PM local time (set `CRON_TZ=America/New_York`):
  ```cron
  CRON_TZ=America/New_York
  30 3,22 * * * /usr/bin/python3 /path/to/Liberty-Ascent/scripts/proton-sync/sync_gdrive_to_proton.py >> ~/.local/share/liberty-proton-sync.log 2>&1
  ```

- **macOS (`launchd`)** — save as `~/Library/LaunchAgents/com.libertyascent.protonsync.plist` and load with `launchctl load -w ~/Library/LaunchAgents/com.libertyascent.protonsync.plist`:
  ```xml
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0">
  <dict>
    <key>Label</key>
    <string>com.libertyascent.protonsync</string>
    <key>ProgramArguments</key>
    <array>
      <string>/usr/bin/python3</string>
      <string>/path/to/Liberty-Ascent/scripts/proton-sync/sync_gdrive_to_proton.py</string>
    </array>
    <key>StartCalendarInterval</key>
    <array>
      <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>30</integer></dict>
      <dict><key>Hour</key><integer>22</integer><key>Minute</key><integer>30</integer></dict>
    </array>
    <key>StandardOutPath</key>
    <string>/tmp/liberty-proton-sync.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/liberty-proton-sync.err.log</string>
  </dict>
  </plist>
  ```

- **Windows (Task Scheduler via PowerShell):**
  ```powershell
  $action = New-ScheduledTaskAction -Execute "python.exe" -Argument "C:\path\to\Liberty-Ascent\scripts\proton-sync\sync_gdrive_to_proton.py"
  $t1 = New-ScheduledTaskTrigger -Daily -At 3:30AM
  $t2 = New-ScheduledTaskTrigger -Daily -At 10:30PM
  Register-ScheduledTask -TaskName "LibertyAscentProtonSync" -Action $action -Trigger $t1,$t2
  ```

---

## Testing

Run unit tests (no `rclone` or credentials required):

```bash
python3 -m unittest discover -s scripts/proton-sync -p "test_*.py" -v
```
