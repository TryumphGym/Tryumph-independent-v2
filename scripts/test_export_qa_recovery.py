import argparse
import hashlib
import importlib.util
import json
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "qa_export", Path(__file__).with_name("export-qa-recovery.py")
)
qa_export = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa_export)


class QaRecoveryExportTest(unittest.TestCase):
    def test_connection_cannot_select_another_project(self):
        self.assertEqual(
            qa_export.connection("aws-0-us-west-2.pooler.supabase.com"),
            f"postgres.{qa_export.QA_REF}",
        )
        for host in (
            "db.ptdoswinanmsldyefsjs.supabase.co",
            "aws-0-us-west-2.pooler.supabase.com:6543",
            "aws-0-us-west-2.pooler.supabase.com.invalid",
        ):
            with self.assertRaises(ValueError):
                qa_export.connection(host)

    def test_export_envelope_contains_only_the_three_verified_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            key = root / "key.pem"
            certificate = root / "certificate.pem"
            subprocess.run([
                "openssl", "req", "-new", "-x509", "-newkey", "ec",
                "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1",
                "-subj", "/CN=Synthetic recovery", "-keyout", str(key), "-out", str(certificate),
            ], check=True, capture_output=True)
            obj = root / "fixture.pdf"
            obj.write_bytes(b"synthetic only")
            bundle = root / "backup.cms"
            facts = {
                "ledger_count": 57,
                "objects": [{"size": str(obj.stat().st_size), "key": "fixture.pdf"}],
            }
            execute = qa_export.execute

            def fake_dump(command, env=None, **options):
                if command[0] != "pg_dump":
                    return execute(command, env, **options)
                self.assertEqual(env["PGSSLMODE"], "verify-full")
                self.assertEqual(env["PGPORT"], "5432")
                self.assertIn("default_transaction_read_only=on", env["PGOPTIONS"])
                self.assertNotIn("synthetic-password", " ".join(command))
                Path(command[-1]).write_bytes(b"synthetic database")

            with (
                patch.object(qa_export, "RECIPIENT_CERTIFICATE", certificate.read_text()),
                patch.object(qa_export, "inspect", return_value=facts),
                patch.object(qa_export, "execute", side_effect=fake_dump),
                patch.object(qa_export.shutil, "which", return_value="/synthetic/tool"),
                patch.object(qa_export.sys.stdin, "isatty", return_value=True),
                patch.object(qa_export.getpass, "getpass", return_value="synthetic-password"),
            ):
                qa_export.export(argparse.Namespace(
                    object=obj, output=bundle, host=f"db.{qa_export.QA_REF}.supabase.co"
                ))
            restored = root / "decoded.tar"
            subprocess.run([
                "openssl", "cms", "-decrypt", "-binary", "-inform", "DER",
                "-in", str(bundle), "-recip", str(certificate), "-inkey", str(key),
                "-out", str(restored),
            ], check=True, capture_output=True)
            with tarfile.open(restored, "r") as tar:
                self.assertEqual(set(tar.getnames()), {"source.json", "qa.pgcustom", "object.bytes"})
                manifest = json.load(tar.extractfile("source.json"))
                data = tar.extractfile("qa.pgcustom").read()
                self.assertEqual(manifest["database_sha256"], hashlib.sha256(data).hexdigest())
                self.assertEqual(tar.extractfile("object.bytes").read(), obj.read_bytes())


if __name__ == "__main__":
    unittest.main()
