#!/usr/bin/env python3
"""
Liberty Ascent — Daily Google Drive -> Proton Drive Sync (via rclone)

Syncs the entire "Liberty Ascent" Google Drive folder (including brand assets,
Google Docs exported to .docx/.xlsx/.pptx, pitch kits, and every daily/timed
code snapshot folder) into a matching folder in Proton Drive using rclone's
native client-side encryption for Proton Drive.

Designed to run from:
  - GitHub Actions (.github/workflows/daily-proton-drive-sync.yml)
  - Local cron / systemd timer / macOS launchd / Windows Task Scheduler
  - On-demand CLI with --dry-run preview

Default Google Drive root folder ID:
  1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz ("Liberty Ascent")
"""

from __future__ import annotations

import argparse
import base64
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ET_TZ = ZoneInfo("America/New_York")

DEFAULT_GDRIVE_REMOTE = "gdrive"
DEFAULT_GDRIVE_FOLDER_ID = "1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz"
DEFAULT_PROTON_REMOTE = "protondrive"
DEFAULT_PROTON_DEST_PATH = "Liberty Ascent"
DEFAULT_EXPORT_FORMATS = "docx,xlsx,pptx,svg"


def resolve_scheduled_slot(dt_et: datetime) -> str | None:
    """
    Check whether dt_et is inside the 3:30 AM ET or 10:30 PM ET sync windows
    (30 minutes after the 3:00 AM ET and 10:00 PM ET GitHub->GDrive code syncs).

    GitHub Actions cron schedules run in UTC, so the workflow fires at both EST
    and EDT UTC equivalents. This function allows the active DST trigger to run
    (tolerating up to 55 minutes of GitHub Actions cron delay) and skips the
    off-DST UTC trigger cleanly.
    """
    minutes_since_midnight = dt_et.hour * 60 + dt_et.minute

    # 3:30 AM ET window: 03:25 - 04:25 ET
    if 3 * 60 + 25 <= minutes_since_midnight <= 4 * 60 + 25:
        return "3:30 AM ET"

    # 10:30 PM ET window: 22:25 - 23:25 ET
    if 22 * 60 + 25 <= minutes_since_midnight <= 23 * 60 + 25:
        return "10:30 PM ET"

    return None


def build_rclone_command(
    *,
    rclone_bin: str = "rclone",
    mode: str = "copy",
    gdrive_remote: str = DEFAULT_GDRIVE_REMOTE,
    gdrive_folder_id: str = DEFAULT_GDRIVE_FOLDER_ID,
    proton_remote: str = DEFAULT_PROTON_REMOTE,
    proton_dest_path: str = DEFAULT_PROTON_DEST_PATH,
    export_formats: str = DEFAULT_EXPORT_FORMATS,
    tpslimit: float = 4.0,
    transfers: int = 2,
    checkers: int = 3,
    retries: int = 5,
    low_level_retries: int = 10,
    config_path: Path | None = None,
    dry_run: bool = False,
    verbose: bool = True,
) -> list[str]:
    """
    Construct the tuned rclone command for Google Drive -> Proton Drive sync.

    Flags are tuned specifically for Proton Drive stability:
      - --drive-root-folder-id scopes Google Drive strictly to Liberty Ascent.
      - --drive-export-formats exports Google Docs/Sheets/Slides into portable files.
      - --protondrive-replace-existing-draft=true prevents stalled draft collisions.
      - --tpslimit / --transfers / --checkers prevent Proton API 429 rate limits.
    """
    if mode not in ("copy", "sync"):
        raise ValueError(f"Unsupported mode {mode!r}; expected 'copy' or 'sync'.")

    src = f"{gdrive_remote.rstrip(':')}:"
    dst_clean = proton_dest_path.strip("/")
    dst = f"{proton_remote.rstrip(':')}:{dst_clean}"

    cmd: list[str] = [rclone_bin, mode, src, dst]

    if config_path is not None:
        cmd.extend(["--config", str(config_path)])

    if gdrive_folder_id:
        cmd.extend(["--drive-root-folder-id", gdrive_folder_id])

    if export_formats:
        cmd.extend(["--drive-export-formats", export_formats])

    cmd.extend(
        [
            "--protondrive-replace-existing-draft=true",
            f"--tpslimit={tpslimit:g}",
            f"--tpslimit-burst={max(1, int(tpslimit))}",
            f"--transfers={transfers}",
            f"--checkers={checkers}",
            f"--retries={retries}",
            f"--low-level-retries={low_level_retries}",
            "--retries-sleep=10s",
            "--modify-window=2s",
            "--create-empty-src-dirs",
            "--stats=30s",
            "--stats-one-line",
        ]
    )

    if verbose:
        cmd.append("-v")

    if dry_run:
        cmd.append("--dry-run")

    return cmd


def materialize_rclone_config(
    explicit_config: Path | None,
    rclone_conf_b64: str | None,
    tmpdir: Path,
) -> Path | None:
    """
    Return the rclone config path to use.

    Priority:
      1. Explicit --config path if provided.
      2. RCLONE_CONF_B64 environment variable (decoded into a 0600 temp file).
      3. None (lets rclone use its default local config path).
    """
    if explicit_config is not None:
        return explicit_config

    if rclone_conf_b64 and rclone_conf_b64.strip():
        decoded = base64.b64decode(rclone_conf_b64.strip())
        cfg_file = tmpdir / "rclone.conf"
        cfg_file.write_bytes(decoded)
        os.chmod(cfg_file, 0o600)
        return cfg_file

    return None


def run_sync(args: argparse.Namespace, now_utc: datetime | None = None) -> int:
    current_utc = now_utc or datetime.now(timezone.utc)
    now_et = current_utc.astimezone(ET_TZ)

    if args.scheduled_only:
        slot = resolve_scheduled_slot(now_et)
        if slot is None:
            print(
                f"Skipping off-DST UTC trigger (current ET time: "
                f"{now_et.strftime('%Y-%m-%d %H:%M:%S %Z')})."
            )
            return 0
        print(f"Running scheduled Proton Drive sync for {slot} slot.")

    rclone_bin = shutil.which(args.rclone_bin) or args.rclone_bin
    if not args.print_command_only and shutil.which(rclone_bin) is None:
        print(
            f"Error: rclone binary '{args.rclone_bin}' was not found on PATH.\n"
            "Install rclone from https://rclone.org/install/ and run 'rclone config' "
            "to set up your 'gdrive' and 'protondrive' remotes.",
            file=sys.stderr,
        )
        return 127

    rclone_conf_b64 = os.environ.get("RCLONE_CONF_B64", "")

    with tempfile.TemporaryDirectory(prefix="liberty-proton-sync-") as tmp:
        cfg_path = materialize_rclone_config(
            explicit_config=args.config,
            rclone_conf_b64=rclone_conf_b64,
            tmpdir=Path(tmp),
        )

        cmd = build_rclone_command(
            rclone_bin=rclone_bin,
            mode=args.mode,
            gdrive_remote=args.gdrive_remote,
            gdrive_folder_id=args.gdrive_folder_id,
            proton_remote=args.proton_remote,
            proton_dest_path=args.proton_dest,
            export_formats=args.export_formats,
            tpslimit=args.tpslimit,
            transfers=args.transfers,
            checkers=args.checkers,
            config_path=cfg_path,
            dry_run=args.dry_run,
            verbose=not args.quiet,
        )

        # Avoid printing temp config path contents; command only shows path
        print("Executing:", " ".join(cmd))
        if args.print_command_only:
            return 0

        result = subprocess.run(cmd, check=False)
        if result.returncode == 0:
            print(
                f"Proton Drive sync complete ({args.mode}) at "
                f"{now_et.strftime('%Y-%m-%d %I:%M %p %Z')}."
            )
        else:
            print(
                f"Proton Drive sync exited with code {result.returncode}.",
                file=sys.stderr,
            )
        return result.returncode


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Sync the Google Drive 'Liberty Ascent' folder and all its contents "
            "to Proton Drive via rclone."
        )
    )
    parser.add_argument(
        "--mode",
        choices=("copy", "sync"),
        default=os.environ.get("PROTON_SYNC_MODE", "copy"),
        help=(
            "'copy' (default, safe): copies all new/updated files without deleting "
            "anything in Proton Drive. 'sync': exact mirror (deletes files in Proton "
            "Drive that were removed from Google Drive)."
        ),
    )
    parser.add_argument(
        "--gdrive-remote",
        default=os.environ.get("RCLONE_GDRIVE_REMOTE", DEFAULT_GDRIVE_REMOTE),
        help="Name of your Google Drive remote in rclone.conf (default: gdrive).",
    )
    parser.add_argument(
        "--gdrive-folder-id",
        default=os.environ.get("GOOGLE_DRIVE_FOLDER_ID", DEFAULT_GDRIVE_FOLDER_ID),
        help="Google Drive folder ID to sync (default: Liberty Ascent folder ID).",
    )
    parser.add_argument(
        "--proton-remote",
        default=os.environ.get("RCLONE_PROTON_REMOTE", DEFAULT_PROTON_REMOTE),
        help="Name of your Proton Drive remote in rclone.conf (default: protondrive).",
    )
    parser.add_argument(
        "--proton-dest",
        default=os.environ.get("PROTON_DEST_FOLDER", DEFAULT_PROTON_DEST_PATH),
        help="Destination folder path inside Proton Drive (default: 'Liberty Ascent').",
    )
    parser.add_argument(
        "--export-formats",
        default=DEFAULT_EXPORT_FORMATS,
        help="Export formats for native Google Docs/Sheets/Slides (default: docx,xlsx,pptx,svg).",
    )
    parser.add_argument(
        "--tpslimit",
        type=float,
        default=4.0,
        help="Max API transactions per second to avoid Proton 429 rate limits (default: 4).",
    )
    parser.add_argument(
        "--transfers",
        type=int,
        default=2,
        help="Parallel encrypted file transfers to Proton Drive (default: 2).",
    )
    parser.add_argument(
        "--checkers",
        type=int,
        default=3,
        help="Parallel file checkers (default: 3).",
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=None,
        help="Explicit path to rclone.conf (otherwise uses RCLONE_CONF_B64 or rclone default).",
    )
    parser.add_argument(
        "--rclone-bin",
        default="rclone",
        help="Path or name of the rclone executable (default: rclone).",
    )
    parser.add_argument(
        "--scheduled-only",
        action="store_true",
        help="Only run inside the 3:30 AM ET or 10:30 PM ET window (for DST-safe UTC crons).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Pass --dry-run to rclone to preview changes without transferring files.",
    )
    parser.add_argument(
        "--print-command-only",
        action="store_true",
        help="Print the resolved rclone command and exit without running rclone.",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Omit -v verbose logging from rclone.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    return run_sync(parse_args(argv))


if __name__ == "__main__":
    raise SystemExit(main())
