// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
