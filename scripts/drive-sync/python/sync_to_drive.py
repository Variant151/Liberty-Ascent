#!/usr/bin/env python3
"""
Liberty Ascent — Daily Scheduled Code Sync to Google Drive (Python / GitHub Actions)

Uploads a dated + timed snapshot of the repository into your "Liberty Ascent"
Google Drive folder:

    Liberty Ascent/
      December 17, 2026/
        3:00 AM ET/
          Liberty-Ascent-2026-12-17-0300-ET.zip
          Liberty-Ascent-main/
            <mirrored repository files & subfolders>
          snapshot-info.json
        10:00 PM ET/
          ...

Designed to run from GitHub Actions (handling EST/EDT Daylight Saving Time
automatically via --scheduled-only) or locally on demand.
"""

from __future__ import annotations

import argparse
import io
import json
import mimetypes
import os
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from zoneinfo import ZoneInfo

ET_TZ = ZoneInfo("America/New_York")
DEFAULT_ROOT_FOLDER_ID = "1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz"
DEFAULT_ROOT_FOLDER_NAME = "Liberty Ascent"
DEFAULT_REPO_NAME = "Liberty-Ascent"
DEFAULT_BRANCH = "main"
FOLDER_MIME = "application/vnd.google-apps.folder"
OAUTH_TOKEN_URI = "https://oauth2.googleapis.com/token"
DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]

EXCLUDED_DIRS = {
    ".git",
    "__pycache__",
    ".venv",
    "venv",
    "node_modules",
    ".wrangler",
    ".pytest_cache",
    ".mypy_cache",
}
EXCLUDED_FILES = {
    ".DS_Store",
    "Thumbs.db",
}
EXCLUDED_SUFFIXES = (".pyc", ".pyo")


def format_day_folder_name(dt_et: datetime) -> str:
    """Format a date as 'December 17, 2026' (matches existing Drive folders)."""
    return f"{dt_et.strftime('%B')} {dt_et.day}, {dt_et.year}"


def format_time_label(dt_et: datetime) -> str:
    """Format an ET time as '5:55 PM ET' (no leading zero on hour)."""
    hour_12 = dt_et.hour % 12 or 12
    am_pm = "AM" if dt_et.hour < 12 else "PM"
    return f"{hour_12}:{dt_et.minute:02d} {am_pm} ET"


def resolve_scheduled_slot(dt_et: datetime) -> str | None:
    """
    Determine whether dt_et falls in the 3:00 AM ET or 10:00 PM ET scheduled window.

    GitHub Actions cron schedules run in UTC, so the workflow fires at both EST
    and EDT UTC equivalents. This function lets the active DST run proceed and
    skips the off-DST run cleanly. It also tolerates up to 59 minutes of GitHub
    Actions cron startup delay (and 5 minutes early).
    """
    minutes_since_midnight = dt_et.hour * 60 + dt_et.minute

    # 3:00 AM ET window: 02:55 - 03:59 ET
    if 2 * 60 + 55 <= minutes_since_midnight <= 3 * 60 + 59:
        return "3:00 AM ET"

    # 10:00 PM ET window: 21:55 - 22:59 ET
    if 21 * 60 + 55 <= minutes_since_midnight <= 22 * 60 + 59:
        return "10:00 PM ET"

    return None


def iter_repo_files(repo_root: Path) -> list[Path]:
    """Return sorted relative file paths in repo_root, excluding build/VCS noise."""
    collected: list[Path] = []
    for root, dirs, files in os.walk(repo_root):
        # Prune excluded directories in place
        dirs[:] = sorted(d for d in dirs if d not in EXCLUDED_DIRS)
        root_path = Path(root)
        for filename in sorted(files):
            if filename in EXCLUDED_FILES or filename.endswith(EXCLUDED_SUFFIXES):
                continue
            file_path = root_path / filename
            if file_path.is_symlink():
                continue
            collected.append(file_path.relative_to(repo_root))
    return collected


def build_zip_archive(
    repo_root: Path,
    relative_files: Iterable[Path],
    zip_path: Path,
    archive_prefix: str,
) -> int:
    """Create a zip archive containing all relative_files under archive_prefix/."""
    count = 0
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel_path in relative_files:
            arcname = f"{archive_prefix}/{rel_path.as_posix()}"
            zf.write(repo_root / rel_path, arcname=arcname)
            count += 1
    return count


def get_git_metadata(repo_root: Path, fallback_branch: str) -> dict[str, str]:
    """Read current commit metadata from git if available."""

    def _run_git(args: list[str]) -> str:
        try:
            res = subprocess.run(
                ["git", *args],
                cwd=repo_root,
                capture_output=True,
                text=True,
                check=True,
            )
            return res.stdout.strip()
        except Exception:
            return ""

    sha = _run_git(["rev-parse", "HEAD"])
    branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"]) or fallback_branch
    if branch == "HEAD":
        branch = os.environ.get("GITHUB_REF_NAME", fallback_branch)
    return {
        "branch": branch,
        "commitSha": sha,
        "commitShortSha": sha[:7] if sha else "",
        "commitMessage": _run_git(["log", "-1", "--pretty=%B"]),
        "commitAuthor": _run_git(["log", "-1", "--pretty=%an"]),
        "commitDate": _run_git(["log", "-1", "--pretty=%cI"]),
    }


def _escape_drive_query(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


class DriveClient:
    """Thin wrapper around Google Drive API v3 for folder/file uploads."""

    def __init__(self, service: Any) -> None:
        self.service = service
        self._folder_cache: dict[tuple[str, str], str] = {}

    @classmethod
    def from_env(cls) -> "DriveClient":
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build

        client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
        client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
        refresh_token = os.environ.get("GOOGLE_REFRESH_TOKEN", "").strip()

        missing = [
            name
            for name, val in [
                ("GOOGLE_CLIENT_ID", client_id),
                ("GOOGLE_CLIENT_SECRET", client_secret),
                ("GOOGLE_REFRESH_TOKEN", refresh_token),
            ]
            if not val
        ]
        if missing:
            raise RuntimeError(
                "Missing required Google Drive OAuth environment variables: "
                + ", ".join(missing)
            )

        creds = Credentials(
            token=None,
            refresh_token=refresh_token,
            token_uri=OAUTH_TOKEN_URI,
            client_id=client_id,
            client_secret=client_secret,
            scopes=DRIVE_SCOPES,
        )
        creds.refresh(Request())
        service = build("drive", "v3", credentials=creds, cache_discovery=False)
        return cls(service)

    def find_folder(self, parent_id: str, name: str) -> str | None:
        cache_key = (parent_id, name)
        if cache_key in self._folder_cache:
            return self._folder_cache[cache_key]

        escaped = _escape_drive_query(name)
        query = (
            f"'{parent_id}' in parents "
            f"and name = '{escaped}' "
            f"and mimeType = '{FOLDER_MIME}' "
            f"and trashed = false"
        )
        resp = (
            self.service.files()
            .list(q=query, spaces="drive", fields="files(id, name)", pageSize=1)
            .execute()
        )
        files = resp.get("files", [])
        if files:
            folder_id = files[0]["id"]
            self._folder_cache[cache_key] = folder_id
            return folder_id
        return None

    def create_folder(self, parent_id: str, name: str) -> str:
        body = {
            "name": name,
            "mimeType": FOLDER_MIME,
            "parents": [parent_id],
        }
        created = (
            self.service.files()
            .create(body=body, fields="id, name")
            .execute()
        )
        folder_id = created["id"]
        self._folder_cache[(parent_id, name)] = folder_id
        return folder_id

    def get_or_create_folder(self, parent_id: str, name: str) -> str:
        existing = self.find_folder(parent_id, name)
        if existing:
            return existing
        return self.create_folder(parent_id, name)

    def resolve_root_folder(self, folder_id: str, folder_name: str) -> str:
        if folder_id:
            try:
                info = (
                    self.service.files()
                    .get(fileId=folder_id, fields="id, name, trashed")
                    .execute()
                )
                if not info.get("trashed"):
                    return info["id"]
            except Exception as exc:
                print(
                    f"Warning: could not access folder ID {folder_id} ({exc}); "
                    f"falling back to My Drive / {folder_name}",
                    file=sys.stderr,
                )
        return self.get_or_create_folder("root", folder_name)

    def upload_file(
        self,
        parent_id: str,
        file_path: Path,
        drive_name: str | None = None,
        mime_type: str | None = None,
    ) -> str:
        from googleapiclient.http import MediaFileUpload

        resolved_mime = (
            mime_type
            or mimetypes.guess_type(str(file_path))[0]
            or "application/octet-stream"
        )
        media = MediaFileUpload(str(file_path), mimetype=resolved_mime, resumable=True)
        body = {
            "name": drive_name or file_path.name,
            "parents": [parent_id],
        }
        created = (
            self.service.files()
            .create(body=body, media_body=media, fields="id, name")
            .execute()
        )
        return created["id"]

    def upload_bytes(
        self,
        parent_id: str,
        drive_name: str,
        data: bytes,
        mime_type: str = "application/json",
    ) -> str:
        from googleapiclient.http import MediaIoBaseUpload

        media = MediaIoBaseUpload(io.BytesIO(data), mimetype=mime_type, resumable=False)
        body = {
            "name": drive_name,
            "parents": [parent_id],
        }
        created = (
            self.service.files()
            .create(body=body, media_body=media, fields="id, name")
            .execute()
        )
        return created["id"]


def sync_repository(
    repo_root: Path,
    root_folder_id: str,
    root_folder_name: str,
    repo_name: str,
    branch: str,
    slot_label: str | None = None,
    scheduled_only: bool = False,
    dry_run: bool = False,
    now_utc: datetime | None = None,
    drive_client: DriveClient | None = None,
) -> dict[str, Any] | None:
    """Execute a full Liberty Ascent snapshot upload to Google Drive."""
    current_utc = now_utc or datetime.now(timezone.utc)
    now_et = current_utc.astimezone(ET_TZ)

    resolved_slot = slot_label
    if scheduled_only and not resolved_slot:
        resolved_slot = resolve_scheduled_slot(now_et)
        if resolved_slot is None:
            print(
                f"Skipping off-DST UTC trigger (current ET time: "
                f"{now_et.strftime('%Y-%m-%d %H:%M:%S %Z')})."
            )
            return None

    day_folder_name = format_day_folder_name(now_et)
    timed_folder_name = resolved_slot or format_time_label(now_et)
    file_stamp = now_et.strftime("%Y-%m-%d-%H%M")

    git_meta = get_git_metadata(repo_root, fallback_branch=branch)
    active_branch = git_meta["branch"] or branch
    extracted_folder_name = f"{repo_name}-{active_branch}"
    zip_filename = f"{repo_name}-{file_stamp}-ET.zip"

    relative_files = iter_repo_files(repo_root)

    metadata = {
        "repository": os.environ.get("GITHUB_REPOSITORY", f"Variant151/{repo_name}"),
        "branch": active_branch,
        "commitSha": git_meta["commitSha"],
        "commitShortSha": git_meta["commitShortSha"],
        "commitMessage": git_meta["commitMessage"],
        "commitAuthor": git_meta["commitAuthor"],
        "commitDate": git_meta["commitDate"],
        "syncedAtET": now_et.isoformat(),
        "syncedAtUTC": current_utc.isoformat(),
        "dayFolder": day_folder_name,
        "timedFolder": timed_folder_name,
        "zipFileName": zip_filename,
        "extractedFolder": extracted_folder_name,
        "extractedFileCount": len(relative_files),
    }

    if dry_run:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_zip = Path(tmpdir) / zip_filename
            zipped_count = build_zip_archive(
                repo_root, relative_files, tmp_zip, extracted_folder_name
            )
            metadata["zipSizeBytes"] = tmp_zip.stat().st_size
            metadata["zippedFileCount"] = zipped_count
        print("[DRY RUN] Would upload snapshot to Google Drive:")
        print(f"  Path: {root_folder_name} / {day_folder_name} / {timed_folder_name}")
        print(f"  Zip:  {zip_filename} ({metadata['zipSizeBytes']} bytes)")
        print(f"  Tree: {extracted_folder_name}/ ({len(relative_files)} files)")
        print(json.dumps(metadata, indent=2))
        return metadata

    client = drive_client or DriveClient.from_env()
    target_root_id = client.resolve_root_folder(root_folder_id, root_folder_name)
    day_folder_id = client.get_or_create_folder(target_root_id, day_folder_name)

    # Avoid overwriting an existing timed folder if run more than once in the same slot
    if client.find_folder(day_folder_id, timed_folder_name) is not None:
        timed_folder_name = f"{timed_folder_name} ({now_et.strftime('%H-%M-%S')})"
        metadata["timedFolder"] = timed_folder_name

    timed_folder_id = client.create_folder(day_folder_id, timed_folder_name)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_zip = Path(tmpdir) / zip_filename
        build_zip_archive(repo_root, relative_files, tmp_zip, extracted_folder_name)
        client.upload_file(
            timed_folder_id,
            tmp_zip,
            drive_name=zip_filename,
            mime_type="application/zip",
        )

    extracted_root_id = client.create_folder(timed_folder_id, extracted_folder_name)
    nested_folders: dict[tuple[str, ...], str] = {(): extracted_root_id}

    for rel_path in relative_files:
        parts = rel_path.parts[:-1]
        parent_id = extracted_root_id
        current_key: tuple[str, ...] = ()
        for segment in parts:
            current_key = (*current_key, segment)
            if current_key not in nested_folders:
                nested_folders[current_key] = client.get_or_create_folder(
                    parent_id, segment
                )
            parent_id = nested_folders[current_key]

        client.upload_file(parent_id, repo_root / rel_path, drive_name=rel_path.name)

    client.upload_bytes(
        timed_folder_id,
        "snapshot-info.json",
        json.dumps(metadata, indent=2).encode("utf-8"),
        mime_type="application/json",
    )

    print(
        f"Sync complete: {root_folder_name} / {day_folder_name} / {timed_folder_name} "
        f"({len(relative_files)} files, commit {git_meta['commitShortSha'] or 'n/a'})"
    )
    return metadata


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Sync Liberty Ascent repository to dated/timed folders in Google Drive."
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[3],
        help="Path to the repository root (default: auto-detected).",
    )
    parser.add_argument(
        "--root-folder-id",
        default=os.environ.get("GOOGLE_DRIVE_FOLDER_ID", DEFAULT_ROOT_FOLDER_ID),
        help="Target 'Liberty Ascent' Google Drive folder ID.",
    )
    parser.add_argument(
        "--root-folder-name",
        default=DEFAULT_ROOT_FOLDER_NAME,
        help="Fallback root folder name in My Drive.",
    )
    parser.add_argument(
        "--repo-name",
        default=DEFAULT_REPO_NAME,
        help="Repository name prefix for zip and extracted folder.",
    )
    parser.add_argument(
        "--branch",
        default=DEFAULT_BRANCH,
        help="Fallback branch name if git metadata is unavailable.",
    )
    parser.add_argument(
        "--slot",
        default=None,
        help="Explicit timed folder label (e.g. '3:00 AM ET' or '10:00 PM ET').",
    )
    parser.add_argument(
        "--scheduled-only",
        action="store_true",
        help="Only run if current ET time is inside the 3:00 AM ET or 10:00 PM ET window (for DST-safe UTC crons).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Build zip and print planned Drive paths/metadata without uploading.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    sync_repository(
        repo_root=args.repo_root.resolve(),
        root_folder_id=args.root_folder_id,
        root_folder_name=args.root_folder_name,
        repo_name=args.repo_name,
        branch=args.branch,
        slot_label=args.slot or None,
        scheduled_only=args.scheduled_only,
        dry_run=args.dry_run,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
