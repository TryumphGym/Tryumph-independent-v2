"""Local transport and scanner integration checks. No external calls or malware."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import stat
import sys
import unittest

SCRIPT = Path(__file__).with_name("attest-program-pdf.py")
SPEC = importlib.util.spec_from_file_location("program_pdf_attest", SCRIPT)
app = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = app
SPEC.loader.exec_module(app)

ASSET = "11111111-1111-4111-8111-111111111111"
OBJECT = "22222222-2222-4222-8222-222222222222"
SAFE_BYTES = b"%PDF-1.4\nHarmless transport fixture for the mocked scanner\n%%EOF\n"
DIGEST = hashlib.sha256(SAFE_BYTES).hexdigest()
SOURCE = {
    "object_id": OBJECT,
    "object_version": "storage-version-one",
    "path": f"{ASSET}/fixture guide.pdf",
}
CLEAN = {
    "decision": "clean",
    "sha256": DIGEST,
    "scanned_at": "2026-12-06T11:03:00+00:00",
    "clamav_version": "fixture",
    "definition_version": "1",
    "definition_built_at": "2026-12-06T05:00:00+00:00",
    "qpdf_version": "fixture",
}


class Response(io.BytesIO):
    def __init__(self, body, headers=None):
        super().__init__(body)
        self.headers = headers or {}


class LocalTransport:
    def __init__(self, sources=None, media=SAFE_BYTES, expected_bytes=None):
        self.sources = iter(sources or [SOURCE, SOURCE, SOURCE])
        self.media = media
        self.expected_bytes = len(media) if expected_bytes is None else expected_bytes
        self.requests = []

    def open(self, request, timeout):
        self.requests.append(request)
        assert timeout == 15
        assert request.full_url.startswith(f"https://{app.QA_PROJECT}.supabase.co/")
        assert request.get_header("Apikey") == "synthetic-test-service-key"
        assert request.get_header("Authorization") == "Bearer synthetic-test-service-key"
        if request.full_url.endswith("/program_pdf_scan_source"):
            return Response(json.dumps([next(self.sources)]).encode())
        if "/storage/v1/object/authenticated/program-downloads/" in request.full_url:
            assert request.full_url.endswith(f"/{ASSET}/fixture%20guide.pdf")
            return Response(self.media, {"Content-Length": str(self.expected_bytes)})
        if request.full_url.endswith("/record_program_pdf_scan"):
            return Response(b"")
        raise AssertionError("Unexpected request")


class AttestationTests(unittest.TestCase):
    def setUp(self):
        self.temporary_pdf = None

    def scan(self, pdf, definitions):
        self.temporary_pdf = pdf
        self.assertEqual(stat.S_IMODE(pdf.parent.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(pdf.stat().st_mode), 0o400)
        self.assertEqual(pdf.read_bytes(), SAFE_BYTES)
        self.assertEqual(definitions, Path("/local/definitions-fixture"))
        return 0, CLEAN.copy()

    def run_bridge(self, transport, write=False, scanner=None):
        client = app.PrivateSupabase(app.QA_PROJECT, "synthetic-test-service-key", transport)
        return app.attest(client, ASSET, Path("/local/definitions-fixture"), write, scanner or self.scan)

    def test_dry_run_checks_before_and_after_and_removes_private_copy(self):
        transport = LocalTransport()
        code, output = self.run_bridge(transport)
        self.assertEqual((code, output), (0, {"decision": "clean", "submitted": False}))
        self.assertEqual(len(transport.requests), 4)
        self.assertFalse(self.temporary_pdf.exists())
        self.assertFalse(self.temporary_pdf.parent.exists())

    def test_record_passes_the_exact_object_version_and_unchanged_report(self):
        transport = LocalTransport()
        code, output = self.run_bridge(transport, write=True)
        self.assertEqual((code, output), (0, {"decision": "clean", "submitted": True}))
        self.assertEqual(len(transport.requests), 5)
        self.assertEqual(json.loads(transport.requests[-1].data), {
            "p_asset": ASSET, "p_object_id": OBJECT, "p_object_version": SOURCE["object_version"],
            "p_report": CLEAN,
        })

    def test_version_conflict_cannot_submit_a_clean_result(self):
        changed = {**SOURCE, "object_version": "storage-version-two"}
        for sources, expected_requests in [
            ([SOURCE, changed], 3),
            ([SOURCE, SOURCE, changed], 4),
        ]:
            with self.subTest(expected_requests=expected_requests):
                transport = LocalTransport(sources)
                with self.assertRaisesRegex(app.Hold, "storage_object_changed"):
                    self.run_bridge(transport, write=True)
                self.assertEqual(len(transport.requests), expected_requests)

    def test_wrong_digest_and_invalid_exit_code_never_submit(self):
        for code, report, reason in [
            (0, {**CLEAN, "sha256": "0" * 64}, "scanner_digest_mismatch"),
            (99, {"scanned_at": CLEAN["scanned_at"]}, "scanner_report_unavailable"),
            (0, {**CLEAN, "clamav_version": ""}, "scanner_report_unavailable"),
        ]:
            with self.subTest(code=code, reason=reason):
                transport = LocalTransport()
                with self.assertRaisesRegex(app.Hold, reason):
                    self.run_bridge(transport, True, lambda *_: (code, report))
                self.assertEqual(len(transport.requests), 3)

    def test_operational_failure_forwarded_as_failure_and_not_clean(self):
        transport = LocalTransport()
        report = {"decision": "error", "scanned_at": CLEAN["scanned_at"]}
        code, output = self.run_bridge(transport, True, lambda *_: (2, report))
        self.assertEqual((code, output), (2, {"decision": "error", "submitted": True}))
        self.assertEqual(json.loads(transport.requests[-1].data)["p_report"], report)

    def test_truncated_and_oversized_downloads_never_reach_scanner(self):
        for declared, reason in [
            (len(SAFE_BYTES) + 20, "private_download_incomplete"),
            (app.MAX_PDF_BYTES + 1, "private_download_limit_exceeded"),
        ]:
            with self.subTest(declared=declared):
                transport = LocalTransport(expected_bytes=declared)
                with self.assertRaisesRegex(app.Hold, reason):
                    self.run_bridge(transport, True)
                self.assertIsNone(self.temporary_pdf)
                self.assertEqual(len(transport.requests), 2)

    def test_source_path_traversal_is_rejected_and_redirects_are_blocked(self):
        with self.assertRaisesRegex(app.Hold, "asset_or_storage_version_unavailable"):
            app.parse_source([{**SOURCE, "path": f"{ASSET}/../wrong.pdf"}])
        with self.assertRaisesRegex(app.Hold, "unexpected_provider_redirect"):
            app.NoRedirects().redirect_request(None, None, 302, None, None, "https://unrelated.invalid")


if __name__ == "__main__":
    unittest.main()
