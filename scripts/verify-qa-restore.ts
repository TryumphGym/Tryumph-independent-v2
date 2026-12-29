import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const index = z.object({
  scope: z.enum(["qa", "disposable"]),
  projectRef: z.string().regex(/^[a-z0-9-]{6,64}$/),
  syntheticOnly: z.literal(true),
  migrations: z.array(z.object({ version: z.string().min(1), sha256: digest })).min(1),
  objects: z.array(z.object({
    bucket: z.string().min(1),
    key: z.string().min(1),
    private: z.literal(true),
    bytes: z.number().int().nonnegative().safe(),
    sha256: digest,
  })).min(1),
  financialDigest: digest,
}).strict();
const restore = index.extend({
  authorization: z.object({
    ownerAllowed: z.literal(true),
    anonymousDenied: z.literal(true),
    unrelatedMemberDenied: z.literal(true),
  }).strict(),
});
type Inventory = z.infer<typeof index>;

function objectMap(objects: Inventory["objects"]) {
  const map = new Map<string, string>();
  for (const item of objects) {
    const key = JSON.stringify([item.bucket, item.key]);
    if (map.has(key)) throw new Error("Duplicate private object in restore inventory");
    map.set(key, JSON.stringify([item.bytes, item.sha256]));
  }
  return map;
}

export function verifyQaRestoreManifest(
  sourceValue: unknown, restoredValue: unknown, expectedQaRef: string, expectedRestoreRef: string,
) {
  const source = index.safeParse(sourceValue);
  const target = restore.safeParse(restoredValue);
  if (!source.success || !target.success) throw new Error("Invalid or incomplete synthetic restore inventory");
  if (source.data.scope !== "qa" || target.data.scope !== "disposable" ||
    source.data.projectRef !== expectedQaRef || target.data.projectRef !== expectedRestoreRef ||
    expectedQaRef === expectedRestoreRef) throw new Error("QA backup and disposable restore identities differ from approved targets");
  const sourceMigrations = source.data.migrations;
  const restoredMigrations = target.data.migrations;
  if (new Set(sourceMigrations.map((entry) => entry.version)).size !== sourceMigrations.length ||
    restoredMigrations.length !== sourceMigrations.length ||
    sourceMigrations.some((entry, idx) =>
      entry.version !== restoredMigrations[idx]?.version || entry.sha256 !== restoredMigrations[idx]?.sha256)) {
    throw new Error("Ordered migration inventory differs");
  }
  const expectedObjects = objectMap(source.data.objects);
  const restoredObjects = objectMap(target.data.objects);
  if (restoredObjects.size !== expectedObjects.size ||
    [...expectedObjects].some(([key, value]) => restoredObjects.get(key) !== value)) {
    throw new Error("Private object bytes or inventory differ");
  }
  if (source.data.financialDigest !== target.data.financialDigest) {
    throw new Error("Financial record digest differs");
  }
  return { migrations: sourceMigrations.length, privateObjects: expectedObjects.size };
}

export async function verifyQaRestoreFiles(manifest: unknown, objectRoot: string) {
  const parsed = index.passthrough().safeParse(manifest);
  if (!parsed.success || !isAbsolute(objectRoot)) throw new Error("Invalid private object manifest or root");
  try {
    const root = await realpath(objectRoot);
    for (const object of parsed.data.objects) {
      const parts = [object.bucket, ...object.key.split("/")];
      if (parts.some((part) => !part || part === "." || part === ".." || /[\\/]/.test(part)))
        throw new Error("Invalid object path");
      const target = await realpath(resolve(root, ...parts));
      const inside = relative(root, target);
      if (!inside || inside === ".." || inside.startsWith(".." + sep) || isAbsolute(inside))
        throw new Error("Object outside supplied root");
      const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size !== object.bytes) throw new Error("Unexpected private object size");
        const hash = createHash("sha256");
        for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
        if (hash.digest("hex") !== object.sha256) throw new Error("Unexpected private object hash");
      } finally {
        await handle.close();
      }
    }
  } catch {
    // An operator report never contains private path names or raw file bytes.
    throw new Error("Private object verification failed");
  }
}

async function main() {
  const [source, target, expectedQaRef, expectedRestoreRef, sourceRoot, restoreRoot, ...extra] = process.argv.slice(2);
  if (!source || !target || !expectedQaRef || !expectedRestoreRef || !isAbsolute(source) || !isAbsolute(target)) {
    throw new Error("Pass two absolute local manifest paths, followed by approved QA and disposable target references");
  }
  if (extra.length || !sourceRoot || !restoreRoot || !isAbsolute(sourceRoot) || !isAbsolute(restoreRoot))
    throw new Error("Supply both absolute private object roots. Manifests alone cannot verify a recovery.");
  let inputs: unknown[];
  try {
    inputs = await Promise.all([source, target].map(async (path) => JSON.parse(await readFile(path, "utf8")) as unknown));
  } catch {
    throw new Error("Could not read the two local manifest files");
  }
  const summary = verifyQaRestoreManifest(inputs[0], inputs[1], expectedQaRef, expectedRestoreRef);
  const roots = await Promise.all([realpath(sourceRoot), realpath(restoreRoot)]).catch(() => {
    throw new Error("Could not resolve the two private object roots");
  });
  if (roots[0] === roots[1]) throw new Error("Source and restore object roots must be separate");
  await Promise.all([verifyQaRestoreFiles(inputs[0], roots[0]), verifyQaRestoreFiles(inputs[1], roots[1])]);
  process.stdout.write(JSON.stringify({ ...summary, objectBytesVerified: true }) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write((error instanceof Error ? error.message : "Could not verify restore inventories") + "\n");
    process.exitCode = 1;
  });
}
