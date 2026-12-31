import importlib.util
import io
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
