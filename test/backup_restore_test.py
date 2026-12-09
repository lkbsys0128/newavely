import importlib.util
import io
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("rehearsal", Path(__file__).parents[1] / "scripts/verify-backup-restore.py")
rehearsal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rehearsal)


class RestoreTests(unittest.TestCase):
    def test_workflow_passphrase_never_appears_in_process_arguments(self):
        workflow = (Path(__file__).parents[1] / ".github/workflows/database-backup.yml").read_text()
        self.assertNotIn('--passphrase "$BACKUP_GPG_PASSPHRASE"', workflow)
        self.assertEqual(workflow.count("--passphrase-fd 0"), 2)
        self.assertEqual(workflow.count('<<< "$BACKUP_GPG_PASSPHRASE"'), 2)

    def test_extension_toc(self):
        listing = b"; comment\n2; 3079 16384 EXTENSION - pgcrypto \n3; 3079 16385 EXTENSION - uuid-ossp \n4; 0 0 COMMENT - EXTENSION pgcrypto postgres\n"
        self.assertEqual(rehearsal.required_extensions(listing), {"pgcrypto", "uuid-ossp"})
        with self.assertRaisesRegex(RuntimeError, "Unrecognized extension"):
            rehearsal.required_extensions(b'3; 3079 123 EXTENSION - "unexpected name" ')

    def test_errors_and_timeout_do_not_expose_private_output(self):
        with patch.object(rehearsal.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, b"private row", b"private row")):
            with self.assertRaisesRegex(RuntimeError, "private output withheld") as caught:
                rehearsal.run(["fixture"])
            self.assertNotIn("private row", str(caught.exception))
        with patch.object(rehearsal.subprocess, "run", side_effect=subprocess.TimeoutExpired("fixture", 1, output=b"private row")):
            with self.assertRaisesRegex(RuntimeError, "timed out; private output withheld"):
                rehearsal.run(["fixture"])

    def test_archive_accepts_only_expected_regular_files(self):
        for bad in (None, "traversal", "duplicate", "symlink"):
            with self.subTest(bad=bad), tempfile.TemporaryDirectory() as folder:
                root = Path(folder); archive = root / "backup.tgz"; name = "newavely-db-backup-2026-12-08T00-00-00Z"
                with tarfile.open(archive, "w:gz") as tar:
                    for filename in ("schema.sql", "full.dump", "manifest.txt"):
                        item = tarfile.TarInfo(f"{name}/{filename}"); item.size = 7
                        tar.addfile(item, io.BytesIO(b"fixture"))
                    if bad:
                        item = tarfile.TarInfo(f"{name}/schema.sql" if bad == "duplicate" else "../escape")
                        if bad == "symlink": item.type = tarfile.SYMTYPE; item.linkname = "/tmp/escape"
                        tar.addfile(item)
                if bad:
                    with self.assertRaises(RuntimeError): rehearsal.extract_archive(archive, root, name)
                    self.assertFalse((root / "schema.sql").exists())
                else:
                    rehearsal.extract_archive(archive, root, name)
                    self.assertEqual((root / "full.dump").read_bytes(), b"fixture")

    def test_cleanup_is_scoped_and_repeatable(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / "backup-rehearsal"; root.mkdir()
            cid = "a" * 64; (root / "container.cid").write_text(cid)
            (root / "full.dump").write_bytes(b"fixture")
            with patch.object(rehearsal, "run", side_effect=[(cid + "\n").encode(), b"true\n", b""]) as run:
                rehearsal.cleanup(root)
                self.assertEqual(run.call_args_list[-1].args[0], ["docker", "rm", "--force", "--volumes", cid])
            self.assertFalse(root.exists())
            rehearsal.cleanup(root)

    def test_cleanup_handles_already_removed_container(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / "backup-rehearsal"; root.mkdir()
            (root / "container.cid").write_text("a" * 64)
            with patch.object(rehearsal, "run", return_value=b"") as run:
                rehearsal.cleanup(root)
                self.assertEqual(run.call_count, 1)
            self.assertFalse(root.exists())

    def test_cleanup_rejects_unowned_container_or_invalid_id(self):
        for cid in ("user-container", "a" * 64):
            with self.subTest(cid=cid), tempfile.TemporaryDirectory() as folder:
                root = Path(folder); (root / "container.cid").write_text(cid)
                with patch.object(rehearsal, "run", side_effect=[(cid + "\n").encode(), b"false"]) as run:
                    with self.assertRaises(RuntimeError): rehearsal.cleanup(root)
                    self.assertTrue(all("rm" not in call.args[0] for call in run.call_args_list))

    def test_missing_extensions_prevent_any_restore(self):
        calls = []
        def run(args, **kwargs):
            calls.append(args)
            if args[0] == "pg_restore": return b"2; 3079 123 EXTENSION - supabase_vault \n"
            if "psql" in args: return b'["plpgsql"]'
            return b""
        with tempfile.TemporaryDirectory() as folder, patch.object(rehearsal, "run", side_effect=run), patch.object(rehearsal.subprocess, "run", return_value=subprocess.CompletedProcess([], 0)):
            with self.assertRaisesRegex(RuntimeError, "Missing restore extensions: supabase_vault"):
                rehearsal.restore_dump(Path(folder) / "full.dump", Path(folder))
        self.assertFalse(any("--single-transaction" in args for args in calls))
        create = next(args for args in calls if "create" in args)
        self.assertIn("none", create); self.assertIn("--tmpfs", create); self.assertIn("--memory", create)

    def test_main_failure_always_cleans_plaintext_directory(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {"RUNNER_TEMP": folder, "BACKUP_DIR": "../invalid"}), patch.object(rehearsal.sys, "argv", ["verify"]):
            with self.assertRaisesRegex(RuntimeError, "Invalid backup directory"): rehearsal.main()
            self.assertFalse((Path(folder) / "backup-rehearsal").exists())

    def test_main_restore_failure_removes_extracted_dump(self):
        def extract(archive, root, name):
            (root / "full.dump").write_bytes(b"synthetic private dump")
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {
            "RUNNER_TEMP": folder, "BACKUP_DIR": "newavely-db-backup-2026-12-08T00-00-00Z", "BACKUP_GPG_PASSPHRASE": "fixture-only",
        }), patch.object(rehearsal.sys, "argv", ["verify"]), patch.object(rehearsal, "digest", return_value=b"same"), patch.object(rehearsal, "run", return_value=b""), patch.object(rehearsal, "extract_archive", side_effect=extract), patch.object(rehearsal, "restore_dump", side_effect=RuntimeError("Missing restore extensions: fixture")):
            with self.assertRaisesRegex(RuntimeError, "Missing restore extensions"): rehearsal.main()
            self.assertFalse((Path(folder) / "backup-rehearsal").exists())

    def test_cleanup_rejects_symlink_root_without_touching_target(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); target = root / "keep"; target.mkdir()
            (target / "data").write_text("fixture")
            link = root / "backup-rehearsal"; link.symlink_to(target, target_is_directory=True)
            with self.assertRaisesRegex(RuntimeError, "Unsafe rehearsal directory"): rehearsal.cleanup(link)
            self.assertEqual((target / "data").read_text(), "fixture")


if __name__ == "__main__":
    unittest.main()
