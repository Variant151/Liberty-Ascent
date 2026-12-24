"""Unit tests for sync_gdrive_to_proton.py."""

from __future__ import annotations

import base64
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import sync_gdrive_to_proton as psp  # noqa: E402


class TestSyncGDriveToProton(unittest.TestCase):
    def test_resolve_scheduled_slot_est_and_edt(self) -> None:
        # Winter (EST = UTC-5): 08:30 UTC -> 3:30 AM ET; 07:30 UTC -> 2:30 AM ET (skip)
        self.assertEqual(
            psp.resolve_scheduled_slot(
                datetime(2026, 12, 17, 8, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            ),
            "3:30 AM ET",
        )
        self.assertIsNone(
            psp.resolve_scheduled_slot(
                datetime(2026, 12, 17, 7, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            )
        )

        # Winter (EST = UTC-5): 03:30 UTC -> 10:30 PM ET; 02:30 UTC -> 9:30 PM ET (skip)
        self.assertEqual(
            psp.resolve_scheduled_slot(
                datetime(2026, 12, 18, 3, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            ),
            "10:30 PM ET",
        )
        self.assertIsNone(
            psp.resolve_scheduled_slot(
                datetime(2026, 12, 18, 2, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            )
        )

        # Summer (EDT = UTC-4): 07:30 UTC -> 3:30 AM ET; 08:30 UTC -> 4:30 AM ET (skip)
        self.assertEqual(
            psp.resolve_scheduled_slot(
                datetime(2026, 7, 15, 7, 45, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            ),
            "3:30 AM ET",
        )
        self.assertIsNone(
            psp.resolve_scheduled_slot(
                datetime(2026, 7, 15, 8, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            )
        )

        # Summer (EDT = UTC-4): 02:30 UTC -> 10:30 PM ET; 03:30 UTC -> 11:30 PM ET (skip)
        self.assertEqual(
            psp.resolve_scheduled_slot(
                datetime(2026, 7, 16, 2, 35, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            ),
            "10:30 PM ET",
        )
        self.assertIsNone(
            psp.resolve_scheduled_slot(
                datetime(2026, 7, 16, 3, 30, tzinfo=timezone.utc).astimezone(psp.ET_TZ)
            )
        )

    def test_build_rclone_command_defaults(self) -> None:
        cmd = psp.build_rclone_command(dry_run=True)
        self.assertEqual(cmd[:4], ["rclone", "copy", "gdrive:", "protondrive:Liberty Ascent"])
        self.assertIn("--drive-root-folder-id", cmd)
        self.assertIn(psp.DEFAULT_GDRIVE_FOLDER_ID, cmd)
        self.assertIn("--drive-export-formats", cmd)
        self.assertIn("--protondrive-replace-existing-draft=true", cmd)
        self.assertIn("--tpslimit=4", cmd)
        self.assertIn("--transfers=2", cmd)
        self.assertIn("--dry-run", cmd)

    def test_build_rclone_command_sync_mode_and_config(self) -> None:
        cfg = Path("/tmp/test-rclone.conf")
        cmd = psp.build_rclone_command(
            mode="sync",
            proton_dest_path="/Backups/Liberty Ascent/",
            config_path=cfg,
            dry_run=False,
        )
        self.assertEqual(cmd[1], "sync")
        self.assertEqual(cmd[3], "protondrive:Backups/Liberty Ascent")
        self.assertIn("--config", cmd)
        self.assertIn(str(cfg), cmd)
        self.assertNotIn("--dry-run", cmd)

    def test_build_rclone_command_rejects_invalid_mode(self) -> None:
        with self.assertRaises(ValueError):
            psp.build_rclone_command(mode="delete")

    def test_materialize_rclone_config_from_b64(self) -> None:
        sample = b"[gdrive]\ntype = drive\n\n[protondrive]\ntype = protondrive\n"
        encoded = base64.b64encode(sample).decode("ascii")
        with tempfile.TemporaryDirectory() as tmpdir:
            out = psp.materialize_rclone_config(None, encoded, Path(tmpdir))
            self.assertIsNotNone(out)
            assert out is not None
            self.assertEqual(out.read_bytes(), sample)
            # Verify 0600 permissions on config containing credentials
            self.assertEqual(out.stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
