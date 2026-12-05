#!/usr/bin/env python3
"""Scan one private program PDF and optionally record evidence on the selected project."""
import argparse
from dataclasses import dataclass
from datetime import datetime
import hashlib
import hmac
from http.client import HTTPException
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

MAX_PDF_BYTES = 10 * 1024 * 1024
MAX_REPORT_BYTES = 16 * 1024
QA_PROJECT = "nrnivekaxbmkkpvyuwyp"
DECISIONS = {0: "clean", 1: "rejected", 2: "error"}


class Hold(Exception):
    """A failure with a safe reason that can be printed without provider details."""


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        # Never forward a service credential to a redirect target.
        raise Hold("unexpected_provider_redirect")


@dataclass(frozen=True)
class ScanSource:
    object_id: str
    version: str
    path: str


def parse_source(raw):
    try:
        if not isinstance(raw, list) or len(raw) != 1:
            raise ValueError
        row = raw[0]
        object_id = str(UUID(row["object_id"]))
        path = row["path"]
        version = row["object_version"]
        if not isinstance(path, str) or not isinstance(version, str):
            raise ValueError
        segments = path.split("/")
        UUID(segments[0])
        if (
            not 1 <= len(version) <= 200
            or not 1 <= len(path) <= 300
            or len(segments) < 2
            or any(part in {"", ".", ".."} for part in segments)
            or "\\" in path
            or any(ord(char) < 32 or ord(char) == 127 for char in path)
        ):
            raise ValueError
        return ScanSource(object_id, version, path)
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise Hold("asset_or_storage_version_unavailable") from error


class PrivateSupabase:
    def __init__(self, project_ref, key, opener=None):
        if not re.fullmatch(r"[a-z0-9]{20}", project_ref):
            raise Hold("invalid_project_reference")
        self.origin = f"https://{project_ref}.supabase.co"
        self.key = key
        self.opener = opener or build_opener(NoRedirects())

    def open(self, path, payload=None):
        headers = {
            "apikey": self.key,
            "Authorization": "Bearer " + self.key,
            "Accept-Encoding": "identity",
        }
        body = None
        if payload is not None:
            body = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = Request(self.origin + path, data=body, headers=headers)
        try:
            return self.opener.open(request, timeout=15)
        except (OSError, URLError, ValueError, HTTPException) as error:
            raise Hold("provider_request_failed") from error

    def rpc(self, name, payload):
        with self.open(f"/rest/v1/rpc/{name}", payload) as response:
            try:
                content = response.read(MAX_REPORT_BYTES + 1)
                if len(content) > MAX_REPORT_BYTES:
                    raise ValueError
                return json.loads(content) if content else None
            except (OSError, ValueError, HTTPException) as error:
                raise Hold("provider_response_unavailable") from error

    def source(self, asset):
        return parse_source(self.rpc("program_pdf_scan_source", {"p_asset": asset}))

    def download(self, source, output):
        digest = hashlib.sha256()
        length = 0
        started = time.monotonic()
        private_path = quote(source.path, safe="/")
        with self.open(f"/storage/v1/object/authenticated/program-downloads/{private_path}") as response:
            try:
                declared = response.headers.get("Content-Length")
                expected = int(declared) if declared is not None else None
                encoding = response.headers.get("Content-Encoding", "identity")
                if encoding.lower() != "identity" or (expected is not None and not 0 < expected <= MAX_PDF_BYTES):
                    raise Hold("private_download_limit_exceeded")
                descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with os.fdopen(descriptor, "wb") as target:
                    while chunk := response.read(65536):
                        length += len(chunk)
                        if length > MAX_PDF_BYTES or time.monotonic() - started > 60:
                            raise Hold("private_download_limit_exceeded")
                        digest.update(chunk)
                        target.write(chunk)
                if not length or (expected is not None and expected != length):
                    raise Hold("private_download_incomplete")
                output.chmod(0o400)
                return digest.hexdigest()
            except (OSError, ValueError, HTTPException) as error:
                raise Hold("private_download_failed") from error

    def record(self, asset, source, report):
        self.rpc("record_program_pdf_scan", {
            "p_asset": asset,
            "p_object_id": source.object_id,
            "p_object_version": source.version,
            "p_report": report,
        })


def run_scanner(pdf, definitions):
    scanner = Path(__file__).with_name("scan-program-pdf.py").resolve()
    # Keep service credentials out of the PDF parser subprocess environment.
    env = {
        "PATH": os.environ.get("PATH", os.defpath),
        "LD_LIBRARY_PATH": os.environ.get("LD_LIBRARY_PATH", ""),
        "LC_ALL": "C",
        "TZ": "UTC",
        "TMPDIR": str(pdf.parent),
    }
    try:
        result = subprocess.run(
            [sys.executable, "-I", str(scanner), str(pdf), "--database-dir", str(definitions)],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=env, cwd=pdf.parent, timeout=240, check=False,
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise Hold("scanner_unavailable_or_timed_out") from error
    if len(result.stdout) > MAX_REPORT_BYTES:
        raise Hold("scanner_report_unavailable")
    try:
        return result.returncode, json.loads(result.stdout)
    except (ValueError, UnicodeDecodeError) as error:
        raise Hold("scanner_report_unavailable") from error


def verify_report(exit_code, report, digest):
    if exit_code not in DECISIONS or not isinstance(report, dict) or DECISIONS[exit_code] != report.get("decision"):
        raise Hold("scanner_report_unavailable")
    scanned = report.get("scanned_at")
    try:
        if not isinstance(scanned, str) or datetime.fromisoformat(scanned).tzinfo is None:
            raise ValueError
    except ValueError as error:
        raise Hold("scanner_report_unavailable") from error
    reported_digest = report.get("sha256")
    if reported_digest is not None and (
        not isinstance(reported_digest, str)
        or not re.fullmatch(r"[0-9a-f]{64}", reported_digest)
        or not hmac.compare_digest(reported_digest, digest)
    ):
        raise Hold("scanner_digest_mismatch")
    if exit_code == 0 and (
        reported_digest is None or not all(
            isinstance(report.get(field), str) and report[field]
            for field in ("clamav_version", "definition_version", "definition_built_at", "qpdf_version")
        )
    ):
        raise Hold("scanner_report_unavailable")


def attest(client, asset, definitions, write=False, scanner=run_scanner):
    source = client.source(asset)
    with tempfile.TemporaryDirectory(prefix="tryumph-pdf-attest-") as directory:
        pdf = Path(directory) / "asset.pdf"
        digest = client.download(source, pdf)
        if client.source(asset) != source:
            raise Hold("storage_object_changed")
        exit_code, report = scanner(pdf, definitions)
        verify_report(exit_code, report, digest)
        if client.source(asset) != source:
            raise Hold("storage_object_changed")
        if write:
            client.record(asset, source, report)
    return exit_code, {"decision": report["decision"], "submitted": write}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asset_id")
    parser.add_argument("--database-dir", type=Path, required=True)
    parser.add_argument("--project-ref", default=QA_PROJECT)
    parser.add_argument("--record", action="store_true")
    parser.add_argument("--confirm-project")
    args = parser.parse_args()
    try:
        asset = str(UUID(args.asset_id))
        if args.record and args.confirm_project != args.project_ref:
            raise Hold("target_project_confirmation_required")
        key = os.environ.get("TRYUMPH_PDF_SCAN_SERVICE_KEY", "").strip()
        if not key:
            raise Hold("trusted_service_key_unavailable")
        code, result = attest(
            PrivateSupabase(args.project_ref, key), asset, args.database_dir.resolve(), args.record
        )
        print(json.dumps(result, sort_keys=True))
        return code
    except (Hold, OSError, ValueError) as error:
        reason = str(error) if isinstance(error, Hold) else "input_or_workspace_unavailable"
        print(json.dumps({"decision": "hold", "reason": reason, "submitted": False}, sort_keys=True))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
