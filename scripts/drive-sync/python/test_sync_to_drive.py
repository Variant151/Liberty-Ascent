"""Unit tests for sync_to_drive.py."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
import zipfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import sync_to_drive as std  # noqa: E402


class FakeDriveClient:
    """In-memory mock of DriveClient for testing folder/file creation."""

    def __init__(self) -> None:
        self._next_id = 1
        self.folders: dict[tuple[str, str], str] = {}
        self.created_folders: list[tuple[str, str, str]] = []
        self.uploaded_files: list[tuple[str, str, str | None]] = []
        self.uploaded_bytes: list[tuple[str, str, bytes]] = []

    def _alloc(self) -> str:
        val = f"id-{self._next_id}"
        self._next_id += 1
        return val

    def resolve_root_folder(self, folder_id: str, folder_name: str) -> str:
        return folder_id or "root-folder-id"

    def find_folder(self, parent_id: str, name: str) -> str | None:
        return self.folders.get((parent_id, name))

    def create_folder(self, parent_id: str, name: str) -> str:
        fid = self._alloc()
        self.folders[(parent_id, name)] = fid
        self.created_folders.append((parent_id, name, fid))
        return fid

    def get_or_create_folder(self, parent_id: str, name: str) -> str:
        existing = self.find_folder(parent_id, name)
        if existing:
            return existing
        return self.create_folder(parent_id, name)

    def upload_file(
        self,
        parent_id: str,
        file_path: Path,
        drive_name: str | None = None,
        mime_type: str | None = None,
    ) -> str:
        self.uploaded_files.append((parent_id, drive_name or file_path.name, mime_type))
        return self._alloc()

    def upload_bytes(
        self,
        parent_id: str,
        drive_name: str,
        data: bytes,
        mime_type: str = "application/json",
    ) -> str:
        self.uploaded_bytes.append((parent_id, drive_name, data))
        return self._alloc()


class TestSyncToDrive(unittest.TestCase):
    def test_format_day_folder_name_no_leading_zero(self) -> None:
        dt_single = datetime(2026, 12, 3, 3, 0, tzinfo=std.ET_TZ)
        dt_double = datetime(2026, 12, 17, 22, 0, tzinfo=std.ET_TZ)
        self.assertEqual(std.format_day_folder_name(dt_single), "December 3, 2026")
        self.assertEqual(std.format_day_folder_name(dt_double), "December 17, 2026")

    def test_format_time_label(self) -> None:
        self.assertEqual(
            std.format_time_label(datetime(2026, 12, 17, 3, 0, tzinfo=std.ET_TZ)),
            "3:00 AM ET",
        )
        self.assertEqual(
            std.format_time_label(datetime(2026, 12, 17, 22, 0, tzinfo=std.ET_TZ)),
            "10:00 PM ET",
        )
        self.assertEqual(
            std.format_time_label(datetime(2026, 12, 17, 0, 15, tzinfo=std.ET_TZ)),
            "12:15 AM ET",
        )

    def test_resolve_scheduled_slot_est_and_edt(self) -> None:
        # Winter (EST = UTC-5): 08:00 UTC -> 3:00 AM ET, 07:00 UTC -> 2:00 AM ET (skip)
        self.assertEqual(
            std.resolve_scheduled_slot(
                datetime(2026, 12, 17, 8, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            ),
            "3:00 AM ET",
        )
        self.assertIsNone(
            std.resolve_scheduled_slot(
                datetime(2026, 12, 17, 7, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            )
        )

        # Winter (EST = UTC-5): 03:00 UTC -> 10:00 PM ET, 02:00 UTC -> 9:00 PM ET (skip)
        self.assertEqual(
            std.resolve_scheduled_slot(
                datetime(2026, 12, 18, 3, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            ),
            "10:00 PM ET",
        )
        self.assertIsNone(
            std.resolve_scheduled_slot(
                datetime(2026, 12, 18, 2, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            )
        )

        # Summer (EDT = UTC-4): 07:00 UTC -> 3:00 AM ET, 08:00 UTC -> 4:00 AM ET (skip)
        self.assertEqual(
            std.resolve_scheduled_slot(
                datetime(2026, 7, 15, 7, 12, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            ),
            "3:00 AM ET",
        )
        self.assertIsNone(
            std.resolve_scheduled_slot(
                datetime(2026, 7, 15, 8, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            )
        )

        # Summer (EDT = UTC-4): 02:00 UTC -> 10:00 PM ET, 03:00 UTC -> 11:00 PM ET (skip)
        self.assertEqual(
            std.resolve_scheduled_slot(
                datetime(2026, 7, 16, 2, 25, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            ),
            "10:00 PM ET",
        )
        self.assertIsNone(
            std.resolve_scheduled_slot(
                datetime(2026, 7, 16, 3, 0, tzinfo=timezone.utc).astimezone(std.ET_TZ)
            )
        )

    def test_sync_repository_creates_dated_and_timed_folders_and_uploads(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            repo = Path(tmpdir)
            (repo / "index.html").write_text("<h1>Liberty Ascent</h1>", encoding="utf-8")
            (repo / "src").mkdir()
            (repo / "src" / "app.js").write_text("console.log('ok');", encoding="utf-8")
            # Excluded directories should not be uploaded
            (repo / ".git").mkdir()
            (repo / ".git" / "config").write_text("[core]", encoding="utf-8")

            fake_drive = FakeDriveClient()
            # 2026-12-18 03:00 UTC == 2026-12-17 10:00 PM EST
            now_utc = datetime(2026, 12, 18, 3, 0, tzinfo=timezone.utc)

            meta = std.sync_repository(
                repo_root=repo,
                root_folder_id="root-liberty-id",
                root_folder_name="Liberty Ascent",
                repo_name="Liberty-Ascent",
                branch="main",
                scheduled_only=True,
                dry_run=False,
                now_utc=now_utc,
                drive_client=fake_drive,
            )

            self.assertIsNotNone(meta)
            assert meta is not None
            self.assertEqual(meta["dayFolder"], "December 17, 2026")
            self.assertEqual(meta["timedFolder"], "10:00 PM ET")
            self.assertEqual(meta["zipFileName"], "Liberty-Ascent-2026-12-17-2200-ET.zip")
            self.assertEqual(meta["extractedFileCount"], 2)

            folder_names = [name for _, name, _ in fake_drive.created_folders]
            self.assertEqual(
                folder_names,
                ["December 17, 2026", "10:00 PM ET", "Liberty-Ascent-main", "src"],
            )

            uploaded_names = [name for _, name, _ in fake_drive.uploaded_files]
            self.assertIn("Liberty-Ascent-2026-12-17-2200-ET.zip", uploaded_names)
            self.assertIn("index.html", uploaded_names)
            self.assertIn("app.js", uploaded_names)
            self.assertNotIn("config", uploaded_names)

            self.assertEqual(len(fake_drive.uploaded_bytes), 1)
            _, info_name, info_bytes = fake_drive.uploaded_bytes[0]
            self.assertEqual(info_name, "snapshot-info.json")
            parsed = json.loads(info_bytes.decode("utf-8"))
            self.assertEqual(parsed["timedFolder"], "10:00 PM ET")

    def test_zip_excludes_git_and_preserves_structure(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            repo = Path(tmpdir) / "repo"
            repo.mkdir()
            (repo / "index.html").write_text("hi", encoding="utf-8")
            (repo / ".git").mkdir()
            (repo / ".git" / "HEAD").write_text("ref: refs/heads/main", encoding="utf-8")

            files = std.iter_repo_files(repo)
            zip_path = Path(tmpdir) / "out.zip"
            count = std.build_zip_archive(repo, files, zip_path, "Liberty-Ascent-main")

            self.assertEqual(count, 1)
            with zipfile.ZipFile(zip_path, "r") as zf:
                self.assertEqual(zf.namelist(), ["Liberty-Ascent-main/index.html"])


if __name__ == "__main__":
    unittest.main()
