"""Local scanner unit tests with simulated tool calls and no provider access."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

IMPORT = importlib.util.spec_from_file_location(
    "scan_program_pdf", Path(__file__).with_name("scan-program-pdf.py")
)
SCANNER = importlib.util.module_from_spec(IMPORT)
IMPORT.loader.exec_module(SCANNER)


class ScannerTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.source = self.directory / "source.pdf"
        self.source.write_bytes(b"%PDF-1.4\n%%EOF\n")

    def test_copies_exact_bytes_to_read_only_snapshot(self):
        copy = self.directory / "copy.pdf"
        result = SCANNER.copy_pdf(self.source, copy)
        self.assertEqual(result, SCANNER.hashlib.sha256(self.source.read_bytes()).hexdigest())
        self.assertEqual(copy.read_bytes(), self.source.read_bytes())
        self.assertEqual(copy.stat().st_mode & 0o777, 0o400)

    def test_refuses_symlinks_and_nonregular_sources(self):
        link = self.directory / "link.pdf"
        link.symlink_to(self.source)
        with self.assertRaises(OSError):
            SCANNER.copy_pdf(link, self.directory / "copy.pdf")
        with self.assertRaises(SCANNER.Rejected):
            SCANNER.copy_pdf(self.directory, self.directory / "copy.pdf")

    def qpdf_responses(self, objects, encrypted=False):
        payload = {
            "encrypt": {"encrypted": encrypted},
            "pages": [{"object": "1 0 R"}],
            "qpdf": objects,
        }
        return [(0, b"qpdf version 12.2.0"), (0, b""), (0, json.dumps(payload).encode())]

    def test_clean_structured_pdf(self):
        report = {}
        with patch.object(SCANNER, "run_tool", side_effect=self.qpdf_responses([{}])):
            SCANNER.validate_pdf_structure(self.directory, self.source, report)
        self.assertEqual(report["qpdf_version"], "12.2.0")

    def test_rejects_encrypted_pdf_even_if_qpdf_can_open_it(self):
        with patch.object(SCANNER, "run_tool", side_effect=self.qpdf_responses([{}], encrypted=True)):
            with self.assertRaisesRegex(SCANNER.Rejected, "pdf_encrypted"):
                SCANNER.validate_pdf_structure(self.directory, self.source, {})

    def test_rejects_active_content_in_parsed_objects(self):
        hazardous = [
            {"value": {"/OpenAction": {"/S": "/JavaScript", "/JS": "u:void(0)"}}},
            {"value": {"/Type": "/Filespec"}},
            {"stream": {"dict": {"/F": "u:external-source"}, "data": None}},
        ]
        for object_data in hazardous:
            with (
                self.subTest(object_data=object_data),
                patch.object(SCANNER, "run_tool", side_effect=self.qpdf_responses([object_data])),
                self.assertRaisesRegex(SCANNER.Rejected, "pdf_active_or_external_content"),
            ):
                SCANNER.validate_pdf_structure(self.directory, self.source, {})

    def test_rejects_malformed_pdf_when_parser_returns_recovery_warning(self):
        with patch.object(SCANNER, "run_tool", side_effect=[(0, b"qpdf version 12.2.0"), (3, b"")]):
            with self.assertRaisesRegex(SCANNER.Rejected, "pdf_malformed"):
                SCANNER.validate_pdf_structure(self.directory, self.source, {})

    def test_fails_closed_when_definitions_are_stale(self):
        self.make_definitions()
        info = b"Build time: 01 Jan 2020 00:00 +0000\nVersion: 1\nVerification OK.\n"
        with patch.object(SCANNER, "run_tool", return_value=(0, info)):
            with self.assertRaisesRegex(SCANNER.ScanError, "definitions_stale_or_future"):
                SCANNER.trusted_database(self.directory, self.directory, {})

    def test_fails_closed_when_definitions_are_not_verified(self):
        self.make_definitions()
        with patch.object(SCANNER, "run_tool", return_value=(0, b"Verification failed")):
            with self.assertRaisesRegex(SCANNER.ScanError, "definitions_unverified"):
                SCANNER.trusted_database(self.directory, self.directory, {})

    def test_never_approves_an_alert_or_an_operational_scan_error(self):
        for code, error, reason in (
            (1, SCANNER.Rejected, "clamav_alert"),
            (2, SCANNER.ScanError, "clamav_scan_failed"),
        ):
            with (
                self.subTest(code=code),
                patch.object(SCANNER, "trusted_database", return_value=self.directory),
                patch.object(
                    SCANNER, "run_tool",
                    side_effect=[(0, b"ClamAV 1.4.6/28201"), (code, b"")],
                ),
                patch.object(SCANNER, "validate_pdf_structure") as validate,
                self.assertRaisesRegex(error, reason),
            ):
                with tempfile.TemporaryDirectory(dir=self.directory) as workspace:
                    SCANNER.inspect(Path(workspace), self.source, self.directory, {})
            validate.assert_not_called()

    def make_definitions(self):
        for name in ("main", "daily", "bytecode"):
            (self.directory / f"{name}.cvd").write_bytes(b"definition-fixture")


if __name__ == "__main__":
    unittest.main()
