#!/usr/bin/env python3
"""
One-time helper to generate a Google OAuth2 refresh token for GitHub Actions
or local runs of sync_to_drive.py.

Usage:
  1. In Google Cloud Console -> APIs & Services -> Credentials:
     Create an OAuth 2.0 Client ID (Application type: Desktop app) and download
     the JSON file as `client_secret.json`.
  2. Enable the Google Drive API in that same Google Cloud project.
  3. Run:
       python3 scripts/drive-sync/python/get_refresh_token.py client_secret.json
  4. Add the printed GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and
     GOOGLE_REFRESH_TOKEN as GitHub Actions repository secrets.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/drive"]


def main() -> int:
    if len(sys.argv) != 2:
        print(
            "Usage: python3 get_refresh_token.py /path/to/client_secret.json",
            file=sys.stderr,
        )
        return 1

    secret_path = Path(sys.argv[1])
    if not secret_path.is_file():
        print(f"File not found: {secret_path}", file=sys.stderr)
        return 1

    flow = InstalledAppFlow.from_client_secrets_file(str(secret_path), SCOPES)
    creds = flow.run_local_server(port=0, access_type="offline", prompt="consent")

    raw = json.loads(secret_path.read_text(encoding="utf-8"))
    client_cfg = raw.get("installed") or raw.get("web") or {}

    print("\nAdd these three secrets to GitHub (Settings -> Secrets and variables -> Actions):\n")
    print(f"GOOGLE_CLIENT_ID={client_cfg.get('client_id', '')}")
    print(f"GOOGLE_CLIENT_SECRET={client_cfg.get('client_secret', '')}")
    print(f"GOOGLE_REFRESH_TOKEN={creds.refresh_token}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
