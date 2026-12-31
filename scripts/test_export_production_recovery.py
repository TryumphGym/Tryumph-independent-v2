import importlib.util
import io
import json
import shutil
import subprocess
import tarfile
from types import SimpleNamespace
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location(
    "prod_export", Path(__file__).with_name("export-production-recovery.py"),
)
exporter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exporter)


class ExportTests(unittest.TestCase):
    def test_secure_environment_credentials_are_consumed_without_propagation(self):
        env = {
            exporter.RECOVERY_DB_PASSWORD: "synthetic-db-fixture",
            exporter.RECOVERY_STORAGE_KEY: "synthetic-storage-fixture",
        }
        with patch.dict(exporter.os.environ, env, clear=True):
            self.assertEqual(exporter.credentials("environment"), tuple(env.values()))
            self.assertEqual(dict(exporter.os.environ), {})

    def test_malformed_or_missing_environment_credentials_fail_closed(self):
        with patch.dict(exporter.os.environ, {
            exporter.RECOVERY_DB_PASSWORD: "synthetic-db-fixture\ninvalid",
            exporter.RECOVERY_STORAGE_KEY: "synthetic-storage-fixture",
        }, clear=True):
            with self.assertRaisesRegex(ValueError, "database credential"):
                exporter.credentials("environment")
            self.assertEqual(dict(exporter.os.environ), {})
        with patch.dict(exporter.os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, "database credential"):
                exporter.credentials("environment")

    @unittest.skipUnless(shutil.which("openssl"), "OpenSSL is required")
    def test_environment_export_produces_only_an_authenticated_encrypted_archive(self):
        actual_run = subprocess.run
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            certificate, private = root / "recipient.pem", root / "recipient.key"
            actual_run(
                ["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256",
                 "-nodes", "-days", "1", "-subj", "/CN=Synthetic recovery recipient",
                 "-keyout", str(private), "-out", str(certificate)],
                check=True, capture_output=True,
            )
            output = root / "backup.cms"

            def run(command, **kwargs):
                if command[0] == "pg_dump":
                    self.assertNotIn(exporter.RECOVERY_DB_PASSWORD, kwargs["env"])
                    self.assertNotIn(exporter.RECOVERY_STORAGE_KEY, kwargs["env"])
                    self.assertIn("default_transaction_read_only=on", kwargs["env"]["PGOPTIONS"])
                    Path(command[-1]).write_bytes(b"synthetic database")
                    return None
                return actual_run(command, **kwargs)

            def get_object(_opener, _token, _record, path):
                path.write_bytes(b"synthetic object")

            objects = [{"bucket": "private", "name": f"object-{i}", "size": "16"}
                       for i in range(exporter.OBJECT_COUNT)]
            snapshot = {
                "ledger_count": exporter.LEDGER_COUNT, "latest_migration": exporter.LATEST_MIGRATION,
                "extensions": [], "objects": objects,
            }
            args = SimpleNamespace(
                host=f"db.{exporter.PROJECT}.supabase.co", output=output, max_object_bytes=1024,
                recipient_certificate=certificate, credential_source="environment",
            )
            with (patch.dict(exporter.os.environ, {
                exporter.RECOVERY_DB_PASSWORD: "synthetic-db-secret",
                exporter.RECOVERY_STORAGE_KEY: "synthetic-storage-secret",
            }), patch.object(exporter.shutil, "which", return_value="/fixture/bin"),
                patch.object(exporter, "inventory", return_value=snapshot),
                patch.object(exporter, "download_object", side_effect=get_object),
                patch.object(exporter.subprocess, "run", side_effect=run)):
                exporter.export(args)

            self.assertEqual(output.stat().st_mode & 0o777, 0o600)
            self.assertEqual(sorted(p.name for p in root.iterdir()),
                             ["backup.cms", "recipient.key", "recipient.pem"])
            result = actual_run(
                ["openssl", "cms", "-decrypt", "-inform", "DER", "-in", str(output),
                 "-recip", str(certificate), "-inkey", str(private)], check=True, capture_output=True,
            )
            self.assertNotIn(b"synthetic-db-secret", result.stdout)
            self.assertNotIn(b"synthetic-storage-secret", result.stdout)
            with tarfile.open(fileobj=io.BytesIO(result.stdout)) as archive:
                manifest = json.load(archive.extractfile("source.json"))
                self.assertEqual(len(manifest["objects"]), exporter.OBJECT_COUNT)
                self.assertEqual(archive.extractfile("production.pgcustom").read(), b"synthetic database")

    def test_pins_database_user_to_production(self):
        self.assertEqual(exporter.connection_user(f"db.{exporter.PROJECT}.supabase.co"), "postgres")
        self.assertEqual(exporter.connection_user("aws-0-us-east-1.pooler.supabase.com"),
                         f"postgres.{exporter.PROJECT}")
        for host in ["db.nrnivekaxbmkkpvyuwyp.supabase.co",
                     "aws-0-us-east-1.pooler.supabase.com.evil.invalid"]:
            with self.assertRaises(ValueError):
                exporter.connection_user(host)

    def test_inventory_must_match_pinned_ledger_objects_and_egress(self):
        current = {
            "ledger_count": exporter.LEDGER_COUNT,
            "latest_migration": exporter.LATEST_MIGRATION,
            "objects": [{"size": "2"}] * exporter.OBJECT_COUNT,
        }
        with patch.object(exporter.subprocess, "check_output", return_value=exporter.json.dumps(current)):
            self.assertEqual(exporter.inventory({}, 16), current)
            with self.assertRaisesRegex(ValueError, "egress"):
                exporter.inventory({}, 15)
        current["ledger_count"] += 1
        with patch.object(exporter.subprocess, "check_output", return_value=exporter.json.dumps(current)):
            with self.assertRaisesRegex(ValueError, "inventory changed"):
                exporter.inventory({}, 16)

    def test_download_pins_project_destination_and_checks_exact_byte_count(self):
        record = {"bucket": "private-files", "name": "owner/space #.pdf", "size": "3"}
        opener = Mock()
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "bytes"
            opener.open.return_value = io.BytesIO(b"abc")
            exporter.download_object(opener, "sb_secret_fixture", record, file)
            request = opener.open.call_args.args[0]
            self.assertEqual(request.full_url, f"https://{exporter.PROJECT}.supabase.co"
                             "/storage/v1/object/authenticated/private-files/owner/space%20%23.pdf")
            self.assertEqual(request.headers["Apikey"], "sb_secret_fixture")
            self.assertNotIn("Authorization", request.headers)
            self.assertEqual(file.read_bytes(), b"abc")
            for name, content in [("larger", b"abcd"), ("shorter", b"ab")]:
                with self.assertRaisesRegex(ValueError, "verified size"):
                    opener.open.return_value = io.BytesIO(content)
                    exporter.download_object(opener, "sb_secret_fixture", record, file.with_name(name))

    def test_redirects_and_dot_paths_are_never_followed(self):
        self.assertIsNone(exporter.NoRedirect().redirect_request(
            None, None, 302, "", {}, "https://external.invalid",
        ))
        opener = Mock()
        with self.assertRaisesRegex(ValueError, "unsupported path"):
            exporter.download_object(opener, "fixture", {
                "bucket": "private", "name": "../object", "size": "1",
            }, Path("unused"))
        opener.open.assert_not_called()


if __name__ == "__main__":
    unittest.main()
