// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { verifyQaRestoreFiles, verifyQaRestoreManifest } from "../../scripts/verify-qa-restore";

function fixture() {
  const source = {
    scope: "qa", projectRef: "tryumph-qa", syntheticOnly: true,
    migrations: [{ version: "0001", sha256: "a".repeat(64) }, { version: "0002", sha256: "b".repeat(64) }],
    objects: [{ bucket: "private-fixture", key: "object-1", private: true, bytes: 15, sha256: "c".repeat(64) }],
    financialDigest: "d".repeat(64),
  };
  const target = {
    ...structuredClone(source), scope: "disposable", projectRef: "restore-fixture",
    authorization: { ownerAllowed: true, anonymousDenied: true, unrelatedMemberDenied: true },
  };
  return { source, target, verify: () => verifyQaRestoreManifest(source, target, "tryumph-qa", "restore-fixture") };
}

it("compares only the expected local evidence without printing object keys", () => {
  expect(fixture().verify()).toEqual({ migrations: 2, privateObjects: 1 });
});

it("requires the distinct approved target, ordered migration chain, exact private bytes and permission probes", () => {
  const changedId = fixture();
  changedId.target.projectRef = changedId.source.projectRef;
  expect(changedId.verify).toThrow("approved targets");
  const reordered = fixture();
  reordered.target.migrations.reverse();
  expect(reordered.verify).toThrow("migration inventory");
  const changedObject = fixture();
  changedObject.target.objects[0]!.sha256 = "a".repeat(64);
  expect(changedObject.verify).toThrow("Private object bytes");
  const duplicatedObject = fixture();
  duplicatedObject.target.objects.push(duplicatedObject.target.objects[0]!);
  expect(duplicatedObject.verify).toThrow("Duplicate private object");
  const changedAccess = fixture();
  changedAccess.target.authorization.anonymousDenied = false;
  expect(changedAccess.verify).toThrow("Invalid or incomplete");
  const changedFinancial = fixture();
  changedFinancial.target.financialDigest = "f".repeat(64);
  expect(changedFinancial.verify).toThrow("Financial record digest");
});

it("verifies exported private bytes and rejects a same-length change", async () => {
  const root = await mkdtemp(join(tmpdir(), "synthetic-restore-"));
  try {
    const { source } = fixture();
    const record = source.objects[0]!;
    const bytes = Buffer.from("synthetic private object");
    record.bytes = bytes.length;
    record.sha256 = createHash("sha256").update(bytes).digest("hex");
    await mkdir(join(root, record.bucket));
    const path = join(root, record.bucket, record.key);
    await writeFile(path, bytes);
    await expect(verifyQaRestoreFiles(source, root)).resolves.toBeUndefined();
    await writeFile(path, Buffer.alloc(bytes.length));
    await expect(verifyQaRestoreFiles(source, root)).rejects.toThrow("Private object verification failed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("requires two separate exports before printing successful restore evidence", async () => {
  const root = await mkdtemp(join(tmpdir(), "restore-cli-"));
  try {
    const { source, target } = fixture();
    const bytes = Buffer.from("synthetic private copy");
    const roots = [join(root, "source"), join(root, "restored")];
    const manifests = await Promise.all([source, target].map(async (manifest, idx) => {
      const object = manifest.objects[0]!;
      object.bytes = bytes.length;
      object.sha256 = createHash("sha256").update(bytes).digest("hex");
      const objectRoot = join(roots[idx]!, object.bucket);
      await mkdir(objectRoot, { recursive: true });
      await writeFile(join(objectRoot, object.key), bytes);
      const manifestPath = join(roots[idx]!, "manifest.json");
      await writeFile(manifestPath, JSON.stringify(manifest));
      return manifestPath;
    }));
    const script = fileURLToPath(new URL("../../scripts/verify-qa-restore.ts", import.meta.url));
    const run = (...objectRoots: string[]) => spawnSync(process.execPath, [
      script, ...manifests, source.projectRef, target.projectRef, ...objectRoots,
    ], { encoding: "utf8" });
    const withoutExports = run();
    expect(withoutExports.status).toBe(1);
    expect(withoutExports.stdout).toBe("");
    expect(run(roots[0]!, roots[0]!).status).toBe(1);
    const verified = run(...roots);
    expect(verified.status).toBe(0);
    expect(JSON.parse(verified.stdout)).toEqual({
      migrations: 2, privateObjects: 1, objectBytesVerified: true,
    });
    expect(verified.stdout).not.toContain(source.objects[0]!.key);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
