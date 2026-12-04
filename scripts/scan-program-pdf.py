#!/usr/bin/env python3
"""Scan a single quarantined PDF locally and print one redacted JSON report."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import stat
import subprocess
import tempfile

MAX_PDF_BYTES = 10 * 1024 * 1024
MAX_TOOL_OUTPUT = 12 * 1024 * 1024
BLOCKED_NAMES = {
    "/AA", "/AcroForm", "/EmbeddedFile", "/EmbeddedFiles", "/FileAttachment",
    "/Filespec", "/GoToE", "/GoToR", "/ImportData", "/JavaScript", "/JS",
    "/Launch", "/Movie", "/OpenAction", "/RichMedia", "/Rendition",
    "/Sound", "/SubmitForm", "/URI", "/XFA", "/3D",
}


class Rejected(Exception):
    pass


class ScanError(Exception):
    pass


def utc_now():
    return datetime.now(timezone.utc)


def set_limits():
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_TOOL_OUTPUT, MAX_TOOL_OUTPUT))
    resource.setrlimit(resource.RLIMIT_AS, (1536 * 1024**2, 1536 * 1024**2))
    resource.setrlimit(resource.RLIMIT_CPU, (60, 60))


def run_tool(workspace, command, timeout=15):
    # Child output is private and bounded. Never print filenames or tool diagnostics.
    with tempfile.TemporaryFile(dir=workspace) as output:
        try:
            result = subprocess.run(
                command, stdin=subprocess.DEVNULL, stdout=output,
                stderr=subprocess.STDOUT, cwd=workspace, timeout=timeout,
                preexec_fn=set_limits, check=False,
                env={
                    "PATH": os.environ.get("PATH", os.defpath),
                    "LD_LIBRARY_PATH": os.environ.get("LD_LIBRARY_PATH", ""),
                    "LC_ALL": "C",
                    "TZ": "UTC",
                },
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise ScanError("tool_unavailable_or_timed_out") from error
        if result.returncode < 0 or output.tell() >= MAX_TOOL_OUTPUT:
            raise ScanError("tool_resource_limit")
        output.seek(0)
        return result.returncode, output.read()


def copy_pdf(source, destination):
    digest = hashlib.sha256()
    descriptor = os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= MAX_PDF_BYTES:
            raise Rejected("invalid_pdf_size_or_type")
    except (OSError, Rejected):
        os.close(descriptor)
        raise
    with os.fdopen(descriptor, "rb") as pdf, destination.open("xb") as copy:
        byte_count = 0
        while chunk := pdf.read(65536):
            byte_count += len(chunk)
            if byte_count > MAX_PDF_BYTES:
                raise Rejected("invalid_pdf_size_or_type")
            digest.update(chunk)
            copy.write(chunk)
        end = os.fstat(pdf.fileno())
        if (info.st_size, info.st_mtime_ns, info.st_ctime_ns) != (
            end.st_size, end.st_mtime_ns, end.st_ctime_ns
        ) or byte_count != end.st_size:
            raise ScanError("input_changed")
    destination.chmod(0o400)
    return digest.hexdigest()


def trusted_database(workspace, location, report):
    definitions = workspace / "definitions"
    definitions.mkdir()
    for name in ("main", "daily", "bytecode"):
        sources = [p for ext in ("cvd", "cld") if (p := location / f"{name}.{ext}").exists()]
        if len(sources) != 1 or not sources[0].is_file():
            raise ScanError("definitions_missing_or_ambiguous")
        source = sources[0]
        target = definitions / source.name
        try:
            os.link(source, target)
        except OSError:
            shutil.copyfile(source, target)
        code, output = run_tool(workspace, ["sigtool", "--info", str(target)], timeout=35)
        info = output.decode("ascii", errors="replace")
        if code != 0 or "Verification OK." not in info:
            raise ScanError("definitions_unverified")
        if name == "daily":
            version = re.search(r"^Version: (\d+)$", info, re.MULTILINE)
            built = re.search(r"^Build time: (.+)$", info, re.MULTILINE)
            if not version or not built:
                raise ScanError("definitions_unverified")
            timestamp = datetime.strptime(built[1], "%d %b %Y %H:%M %z")
            age = utc_now() - timestamp
            if age < -timedelta(minutes=5) or age > timedelta(hours=48):
                raise ScanError("definitions_stale_or_future")
            report.update(definition_version=version[1], definition_built_at=timestamp.isoformat())
    return definitions


def validate_pdf_structure(workspace, pdf, report):
    code, version = run_tool(workspace, ["qpdf", "--version"])
    match = re.search(rb"^qpdf version ([0-9]+(?:\.[0-9]+)+)", version)
    if code or not match:
        raise ScanError("qpdf_version_unavailable")
    report["qpdf_version"] = match[1].decode("ascii")
    code, _ = run_tool(workspace, ["qpdf", "--suppress-recovery", "--check", str(pdf)])
    if code in (2, 3):
        raise Rejected("pdf_malformed_or_password_protected")
    if code:
        raise ScanError("pdf_inspection_failed")
    code, output = run_tool(workspace, [
        "qpdf", "--suppress-recovery", "--json", "--json-stream-data=none", str(pdf),
    ])
    if code:
        raise ScanError("pdf_inspection_failed")
    structure = json.loads(output)
    if structure.get("encrypt", {}).get("encrypted") is not False:
        raise Rejected("pdf_encrypted")
    if not structure.get("pages") or not structure.get("qpdf"):
        raise Rejected("pdf_missing_pages_or_objects")
    pending = [structure["qpdf"]]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            if BLOCKED_NAMES.intersection(value) or "/F" in value.get("stream", {}).get("dict", {}):
                raise Rejected("pdf_active_or_external_content")
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)
        elif isinstance(value, str) and value in BLOCKED_NAMES:
            raise Rejected("pdf_active_or_external_content")


def inspect(workspace, source, database, report):
    pdf = workspace / "asset.pdf"
    report["sha256"] = copy_pdf(source, pdf)
    with pdf.open("rb") as source_bytes:
        if not re.fullmatch(rb"%PDF-\d\.\d", source_bytes.read(8)):
            raise Rejected("pdf_header_invalid")
        source_bytes.seek(max(0, pdf.stat().st_size - 1024))
        if not source_bytes.read().rstrip(b"\x00\t\n\x0c\r ").endswith(b"%%EOF"):
            raise Rejected("pdf_end_marker_invalid")
    definitions = trusted_database(workspace, database, report)
    code, version = run_tool(workspace, ["clamscan", f"--database={definitions}", "--version"])
    match = re.search(rb"^ClamAV ([0-9][0-9A-Za-z.-]*)/", version)
    if code or not match:
        raise ScanError("clamav_version_unavailable")
    report["clamav_version"] = match[1].decode("ascii")
    code, _ = run_tool(workspace, [
        "clamscan", f"--database={definitions}", "--no-summary",
        "--fail-if-cvd-older-than=2", "--alert-exceeds-max=yes",
        "--alert-encrypted=yes", "--max-filesize=20M", "--max-scansize=80M",
        "--max-recursion=16", "--max-scantime=120000", str(pdf),
    ], timeout=60)
    if code == 1:
        raise Rejected("clamav_alert")
    if code:
        raise ScanError("clamav_scan_failed")
    validate_pdf_structure(workspace, pdf, report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path, help="Local copy of the private PDF")
    parser.add_argument("--database-dir", type=Path, required=True, help="Trusted freshclam directory")
    args = parser.parse_args()
    report = {}
    try:
        with tempfile.TemporaryDirectory(prefix="tryumph-pdf-scan-") as directory:
            inspect(Path(directory), args.pdf.absolute(), args.database_dir.resolve(), report)
        report.update(decision="clean", reason="passed")
        result = 0
    except Rejected as error:
        report.update(decision="rejected", reason=str(error))
        result = 1
    except ScanError as error:
        report.update(decision="error", reason=str(error))
        result = 2
    except (OSError, ValueError, TypeError, AttributeError, RecursionError):
        report.update(decision="error", reason="input_or_tool_output_unavailable")
        result = 2
    report["scanned_at"] = utc_now().isoformat()
    print(json.dumps(report, sort_keys=True))
    return result


if __name__ == "__main__":
    raise SystemExit(main())
