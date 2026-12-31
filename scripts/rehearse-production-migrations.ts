// Source-only rehearsal in an in-memory PostgreSQL engine. No network or provider calls.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createPlatformDatabase } from "../src/test/database.ts";

const application = "f3c7f1c970ff272d15237873af0218abe2e3c2e0";
const baseline = "0078_creator_membership_tier_drafts.sql";
const pdfBoundary = "0084_program_pdf_scan_attestations.sql";
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--without-qa-fixtures"))
  throw new Error("Usage: rehearse-production-migrations.ts [--without-qa-fixtures]");
const productionSubset = args.length === 1;
const qaFixtures = [
  "0082_qa_livekit_attendance.sql",
  "0237_qa_membership_checkout.sql",
  "0238_qa_recording_harness.sql",
];
const applicationSources = execFileSync(
  "git", ["ls-tree", "-r", "--name-only", application, "--", "migrations"],
  { encoding: "utf-8" },
).trim().split("\n").filter((path) => /^migrations\/\d{4}[a-z]?_[^/]+\.sql$/.test(path)).sort();
const sources = applicationSources
  .filter((path) => !productionSubset || !qaFixtures.includes(path.slice("migrations/".length)))
  .map((path) => {
    const bytes = execFileSync("git", ["show", `${application}:${path}`]);
    return {
      name: path.slice("migrations/".length),
      sha256: createHash("sha256").update(bytes).digest("hex"),
      sql: bytes.toString("utf-8"),
    };
  });
if (!sources.some(({ name }) => name === baseline) || !sources.some(({ name }) => name === pdfBoundary))
  throw new Error("Expected source migration checkpoint is missing.");

const db = await createPlatformDatabase({ strictAuthSignup: true });
const checkpoints: string[] = [];
try {
  for (const { name, sql } of sources) {
    try {
      await db.exec(sql);
      if (name === baseline) {
        const result = await db.query<{ blocked: boolean }>(`
          SELECT to_regprocedure('public.program_pdf_review_path(uuid,uuid)') IS NULL
            AND to_regclass('public.member_personal_goals') IS NULL
            AND EXISTS (SELECT 1 FROM storage.buckets WHERE id='program-downloads' AND public=false)
          AS blocked`);
        if (result.rows[0]?.blocked !== true) throw new Error("Unexpected baseline PDF catalog.");
        checkpoints.push("0078 private program bucket and pre-review catalog");
      }
      if (name === pdfBoundary) {
        const result = await db.query<{ blocked: boolean }>(`
          SELECT has_function_privilege('service_role', 'public.program_pdf_review_path(uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.program_pdf_review_path(uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('anon', 'public.program_pdf_review_path(uuid,uuid)', 'EXECUTE')
            AND NOT has_table_privilege('authenticated', 'public.program_pdf_scans', 'SELECT')
          AS blocked`);
        if (result.rows[0]?.blocked !== true) throw new Error("Independent PDF review grant check failed.");
        checkpoints.push("0084 PDF reviewer RPC service-only and scan table private");
      }
    } catch (cause) {
      throw new Error(`Isolated production source rehearsal failed at ${name}`, { cause });
    }
  }
  const end = await db.query<{ closed: boolean }>(`
    SELECT NOT coalesce((SELECT bool_or(enabled) FROM public.creator_commerce), false)
      AND NOT coalesce((SELECT bool_or(enabled) FROM public.program_commerce), false)
      AND NOT has_function_privilege('authenticated', 'public.program_pdf_review_path(uuid,uuid)', 'EXECUTE')
    AS closed`);
  if (end.rows[0]?.closed !== true) throw new Error("Commerce or PDF review opened after replay.");
  checkpoints.push("Final database commerce gates closed and PDF review boundary preserved");
  if (productionSubset) {
    const fixtureCheck = await db.query<{ absent: boolean }>(`
      SELECT to_regclass('public.qa_livekit_attendance') IS NULL
        AND to_regclass('public.qa_membership_fixtures') IS NULL
        AND to_regclass('public.qa_recording_fixtures') IS NULL AS absent`);
    if (fixtureCheck.rows[0]?.absent !== true) throw new Error("QA-only fixture relations exist.");
    checkpoints.push("QA-only attendance, membership and recording relations absent");
  }
} finally {
  await db.close();
}

const pending = sources.filter(({ name }) => name > baseline)
  .map(({ name, sha256 }) => ({ name, sha256 }));
console.log(JSON.stringify({
  usage: "Source rehearsal only. Requires production catalog, backup and configuration reconciliation before any rollout.",
  application,
  baseline,
  ...(productionSubset ? { excludedQaFixtures: qaFixtures } : {}),
  replayed: sources.length,
  sourceAfterBaseline: pending.length,
  checkpoints,
  pending,
}, null, 2));
