"""Export the pinned QA project into an encrypted local recovery handoff."""

import argparse
import getpass
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path


QA_REF = "nrnivekaxbmkkpvyuwyp"
BUCKET = "program-downloads"
RECIPIENT_CERTIFICATE = """-----BEGIN CERTIFICATE-----
MIIBojCCAUegAwIBAgIUQIeRf3M5Apf2SRYYQ+NAUwUXOMEwCgYIKoZIzj0EAwIw
JjEkMCIGA1UEAwwbVHJ5dW1waCBRQSBSZWNvdmVyeSAyOTdmYWM2MB4XDTI2MTIy
OTIwMzgxOVoXDTI3MDExMjIwMzgxOVowJjEkMCIGA1UEAwwbVHJ5dW1waCBRQSBS
ZWNvdmVyeSAyOTdmYWM2MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMgt1AJmR
bKedB+xKmvFgnYulmwuzhRS1BDupex+2gWGEKV5UpP1otTauCFNPn+m/GjOU8JK4
M/teD8ddPy/olaNTMFEwHQYDVR0OBBYEFPaSIiD9ZJfpxOVK1VpXI5dS0N8+MB8G
A1UdIwQYMBaAFPaSIiD9ZJfpxOVK1VpXI5dS0N8+MA8GA1UdEwEB/wQFMAMBAf8w
CgYIKoZIzj0EAwIDSQAwRgIhAK4FuPU+5vnwE2ZjtSQKW9DcJq2d17btUNrV/1H/
PAksAiEAyPhkDz07lvni0n4NHefL9G5k2iwZmprZX76JHGPXXmk=
-----END CERTIFICATE-----
"""
INSPECT_SQL = """
SELECT json_build_object(
  'ledger_count', (SELECT count(*) FROM supabase_migrations.schema_migrations),
  'through_0126', EXISTS (
    SELECT FROM supabase_migrations.schema_migrations
    WHERE name LIKE '%0126_trainer_profile_visits%'
  ),
  'objects', coalesce((
    SELECT json_agg(json_build_object(
      'id', o.id, 'key', o.name, 'version', o.version,
      'size', o.metadata->>'size', 'updated_at', o.updated_at
    ) ORDER BY o.id)
    FROM storage.objects o JOIN storage.buckets b ON b.id = o.bucket_id
    WHERE b.id = 'program-downloads' AND NOT b.public
  ), '[]'::json),
  'total_objects', (SELECT count(*) FROM storage.objects)
);
"""


def connection(host):
    if host == f"db.{QA_REF}.supabase.co":
        return "postgres"
    if re.fullmatch(r"aws-[a-z0-9-]+\.pooler\.supabase\.com", host):
        return f"postgres.{QA_REF}"
    raise ValueError("Use the hostname from the Tryumph-QA Connect panel.")


def execute(command, env=None, **options):
    try:
        return subprocess.run(
            command, env=env, check=True, stderr=subprocess.DEVNULL, **options
        )
    except subprocess.CalledProcessError:
        raise ValueError(f"{command[0]} could not complete the QA export.") from None


def inspect(env):
    result = execute(
        ["psql", "-XAtw", "-v", "ON_ERROR_STOP=1", "-c", INSPECT_SQL],
        env,
        stdout=subprocess.PIPE,
        text=True,
    )
    facts = json.loads(result.stdout)
    if (facts["ledger_count"] != 57 or not facts["through_0126"] or
            facts["total_objects"] != 1 or len(facts["objects"]) != 1):
        raise ValueError("The QA ledger or private object count changed. Stop and ask Codex to recheck it.")
    return facts


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def export(args):
    username = connection(args.host)
    if not sys.stdin.isatty():
        raise ValueError("Run the exporter in an interactive terminal so the database password stays hidden.")
    for program in ("pg_dump", "psql", "openssl"):
        if not shutil.which(program):
            raise ValueError(f"Install {program} and make it available on PATH before continuing.")
    if args.output.exists():
        raise ValueError("Choose a new output file so an earlier export is preserved.")
    if not args.object.is_file():
        raise ValueError("The downloaded QA object is required.")

    with tempfile.TemporaryDirectory(prefix="tryumph-qa-export-") as directory:
        root = Path(directory)
        passfile = root / "pgpass"
        descriptor = os.open(passfile, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
            password = getpass.getpass("Existing Tryumph-QA database password (hidden): ")
            escaped = password.replace("\\", "\\\\").replace(":", "\\:")
            stream.write(f"{args.host}:5432:postgres:{username}:{escaped}\n")
        env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
        env.update(
            PGHOST=args.host, PGPORT="5432", PGUSER=username, PGDATABASE="postgres",
            PGSSLMODE="verify-full", PGSSLROOTCERT="system", PGPASSFILE=str(passfile),
            PGCONNECT_TIMEOUT="12", PGOPTIONS="-c default_transaction_read_only=on",
        )
        try:
            before = inspect(env)
            record = before["objects"][0]
            downloaded = root / "object.bytes"
            shutil.copyfile(args.object, downloaded)
            if record["size"] is None or downloaded.stat().st_size != int(record["size"]):
                raise ValueError("The selected file size does not match the private QA object.")
            dump = root / "qa.pgcustom"
            execute([
                "pg_dump", "-w", "--format=custom", "--serializable-deferrable",
                "--schema=public", "--schema=auth", "--schema=storage",
                "--schema=supabase_migrations", "--file", str(dump),
            ], env, stdout=subprocess.DEVNULL)
            if inspect(env) != before:
                raise ValueError("The QA ledger or object changed during export. Retry after Codex checks it.")
        finally:
            passfile.unlink()

        manifest = root / "source.json"
        manifest.write_text(json.dumps({
            "project": QA_REF, "bucket": BUCKET, "ledger_count": before["ledger_count"],
            "object": {**record, "sha256": file_digest(downloaded)},
            "database_sha256": file_digest(dump),
        }), encoding="utf-8")
        certificate = root / "recipient.pem"
        certificate.write_text(RECIPIENT_CERTIFICATE, encoding="ascii")
        archive = root / "handoff.tar"
        with tarfile.open(archive, "w") as tar:
            for path in (manifest, dump, downloaded):
                tar.add(path, arcname=path.name)
        with args.output.open("xb") as encrypted:
            try:
                execute([
                    "openssl", "cms", "-encrypt", "-binary", "-aes-256-gcm",
                    "-in", str(archive), "-outform", "DER", str(certificate),
                ], stdout=encrypted)
            except ValueError:
                encrypted.close()
                args.output.unlink()
                raise
    print("Encrypted QA handoff created. Share only the encrypted output.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, help="Tryumph-QA session pooler or direct hostname")
    parser.add_argument("--object", type=Path, required=True, help="private object downloaded from Tryumph-QA")
    parser.add_argument("--output", type=Path, required=True, help="new encrypted handoff file")
    try:
        export(parser.parse_args())
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    except OSError:
        parser.exit(1, "The local export could not read or write the supplied files.\n")


if __name__ == "__main__":
    main()
