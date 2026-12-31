"""Create an encrypted, read-only production database and private-object handoff."""
import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

PROJECT = "ptdoswinanmsldyefsjs"
RECOVERY_DB_PASSWORD = "TRYUMPH_RECOVERY_DB_PASSWORD"
RECOVERY_STORAGE_KEY = "TRYUMPH_RECOVERY_STORAGE_KEY"
OBJECT_COUNT = 8
LEDGER_COUNT = 23
LATEST_MIGRATION = "tryumph_launch_0078_creator_membership_tier_drafts"
DUMP_SCHEMAS = ("public", "auth", "storage", "supabase_migrations", "tryumph_internal", "extensions")
INVENTORY = """
SELECT json_build_object(
  'ledger_count', (SELECT count(*) FROM supabase_migrations.schema_migrations),
  'latest_migration', (SELECT name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 1),
  'extensions', (SELECT json_agg(json_build_object(
    'name', e.extname, 'version', e.extversion, 'schema', n.nspname
  ) ORDER BY e.extname) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace),
  'objects', coalesce((SELECT json_agg(json_build_object(
      'bucket', o.bucket_id, 'name', o.name, 'version', o.version,
      'size', o.metadata->>'size', 'updated_at', o.updated_at
    ) ORDER BY o.bucket_id, o.name)
    FROM storage.objects o JOIN storage.buckets b ON b.id=o.bucket_id
    WHERE NOT b.public), '[]'::json)
)
"""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def connection_user(host):
    if host == f"db.{PROJECT}.supabase.co":
        return "postgres"
    if re.fullmatch(r"aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com", host):
        return f"postgres.{PROJECT}"
    raise ValueError("Use the production Connect panel's direct or session pooler hostname.")


def inventory(env, max_bytes):
    result = subprocess.check_output(
        ["psql", "-XAtw", "-v", "ON_ERROR_STOP=1", "-c", INVENTORY],
        env=env, text=True, stderr=subprocess.DEVNULL,
    )
    snapshot = json.loads(result)
    if (snapshot["ledger_count"], snapshot["latest_migration"], len(snapshot["objects"])) != (
        LEDGER_COUNT, LATEST_MIGRATION, OBJECT_COUNT,
    ):
        raise ValueError("Production migration or private-object inventory changed. Reconcile before exporting.")
    sizes = [str(row["size"]) for row in snapshot["objects"]]
    if not all(re.fullmatch(r"[0-9]{1,18}", size) for size in sizes):
        raise ValueError("Private object sizes could not be verified.")
    if sum(map(int, sizes)) > max_bytes:
        raise ValueError("The private objects exceed the approved egress budget.")
    return snapshot


def download_object(opener, token, record, destination):
    bucket = quote(record["bucket"], safe="")
    parts = record["name"].split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError("A private object has an unsupported path. Stop for manual recovery review.")
    name = "/".join(quote(part, safe="") for part in parts)
    headers = {"Accept-Encoding": "identity", "apikey": token}
    if not token.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {token}"
    url = f"https://{PROJECT}.supabase.co/storage/v1/object/authenticated/{bucket}/{name}"
    remaining = int(record["size"])
    with opener.open(Request(url, headers=headers), timeout=60) as response, destination.open("xb") as target:
        for chunk in iter(lambda: response.read(64 * 1024), b""):
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError("Downloaded object exceeded its verified size.")
            target.write(chunk)
    if remaining:
        raise ValueError("Downloaded object did not match its verified size.")


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def credentials(source):
    if source == "environment":
        # Remove both bindings before any subprocess receives its environment.
        db_password = os.environ.pop(RECOVERY_DB_PASSWORD, "")
        storage_key = os.environ.pop(RECOVERY_STORAGE_KEY, "")
    else:
        if not sys.stdin.isatty():
            raise ValueError("Use a private interactive terminal. Credentials are entered at hidden prompts.")
        db_password = getpass.getpass("Existing production database password: ")
        storage_key = getpass.getpass("Existing production Storage server credential: ")
    if not db_password or any(c in db_password for c in "\n\r"):
        raise ValueError("Production database credential is missing or invalid.")
    if not storage_key or any(c in storage_key for c in "\n\r"):
        raise ValueError("Production Storage credential is missing or invalid.")
    return db_password, storage_key


def export(args):
    user = connection_user(args.host)
    if args.max_object_bytes < 1 or args.output.is_symlink() or args.output.exists():
        raise ValueError("Choose a positive approved egress cap and a new output path.")
    parent = args.output.parent.absolute()
    if parent.resolve() != parent or parent.stat().st_uid != os.getuid() or parent.stat().st_mode & 0o077:
        raise ValueError("The target directory must be owner-only and free of symlinks.")
    if not all(shutil.which(tool) for tool in ("psql", "pg_dump", "openssl")):
        raise ValueError("PostgreSQL 17 client tools and OpenSSL are required.")
    certificate = args.recipient_certificate.resolve(strict=True)

    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="export-", dir=parent) as tmp:
        root = Path(tmp)
        passfile = root / "pgpass"
        db_password, token = credentials(args.credential_source)
        escaped = db_password.replace("\\", "\\\\").replace(":", "\\:")
        passfile.write_text(f"{args.host}:5432:postgres:{user}:{escaped}\n")
        del db_password, escaped
        env = {k: v for k, v in os.environ.items()
               if not k.startswith("PG") and k not in (RECOVERY_DB_PASSWORD, RECOVERY_STORAGE_KEY)}
        env.update(PGHOST=args.host, PGPORT="5432", PGUSER=user, PGDATABASE="postgres",
                   PGSSLMODE="verify-full", PGSSLROOTCERT="system", PGPASSFILE=str(passfile),
                   PGCONNECT_TIMEOUT="12", PGOPTIONS="-c default_transaction_read_only=on")
        before = inventory(env, args.max_object_bytes)
        objects = []
        opener = build_opener(NoRedirect)
        for index, record in enumerate(before["objects"], start=1):
            path = root / f"object-{index}.bytes"
            download_object(opener, token, record, path)
            objects.append({**record, "file": path.name, "sha256": digest(path)})
        del token
        dump = root / "production.pgcustom"
        subprocess.run(
            ["pg_dump", "-w", "--format=custom", "--serializable-deferrable",
             *(f"--schema={schema}" for schema in DUMP_SCHEMAS), "--file", str(dump)],
            env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if inventory(env, args.max_object_bytes) != before:
            raise ValueError("Private object metadata or migration inventory changed during export.")
        passfile.unlink()
        manifest = root / "source.json"
        manifest.write_text(json.dumps({
            "project": PROJECT, "ledger_count": before["ledger_count"],
            "latest_migration": before["latest_migration"], "objects": objects,
            "dump_schemas": DUMP_SCHEMAS, "extensions": before["extensions"],
            "database_sha256": digest(dump),
        }))
        archive = root / "handoff.tar"
        with tarfile.open(archive, "w") as tar:
            for path in [dump, manifest, *(root / row["file"] for row in objects)]:
                tar.add(path, arcname=path.name)
        with args.output.open("xb") as encrypted:
            try:
                subprocess.run(
                    ["openssl", "cms", "-encrypt", "-binary", "-aes-256-gcm",
                     "-in", str(archive), "-outform", "DER", str(certificate)],
                    stdout=encrypted, stderr=subprocess.DEVNULL, check=True,
                )
            except BaseException:
                encrypted.close()
                args.output.unlink()
                raise
    print("Encrypted production handoff created. Transfer only the encrypted output.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True)
    parser.add_argument("--credential-source", choices=("prompt", "environment"), default="prompt")
    parser.add_argument("--recipient-certificate", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--max-object-bytes", required=True, type=int)
    try:
        export(parser.parse_args())
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    except (OSError, subprocess.CalledProcessError):
        parser.exit(1, "Export failed. Verify the production connection, grants and local target.\n")
