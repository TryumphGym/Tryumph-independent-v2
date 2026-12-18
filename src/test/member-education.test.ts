// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const editor = "11111111-1111-4111-8111-111111111111";
const qualified = "22222222-2222-4222-8222-222222222222";
const learner = "33333333-3333-4333-8333-333333333333";
const clinician = "44444444-4444-4444-8444-444444444444";
const trainer = "55555555-5555-4555-8555-555555555555";
let db: PGlite;

async function withRole<T extends object>(
  id: string | "service_role" | null,
  sql: string,
  args: unknown[] = [],
) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      id === "service_role" ? "" : (id ?? ""),
    ]);
    await db.exec(
      id === "service_role"
        ? "SET ROLE service_role"
        : id
          ? "SET ROLE authenticated"
          : "SET ROLE anon",
    );
    const { rows } = await db.query<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT actor");
    return rows;
  } catch (error) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor; RESET ROLE; RELEASE SAVEPOINT actor",
    );
    throw error;
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const id of [editor, qualified, learner, clinician, trainer]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@fixture.invalid`,
        { requested_role: id === trainer ? "trainer" : "member", name: "Synthetic actor" },
      ],
    );
  }
  await db.query(
    "INSERT INTO user_roles(user_id,role) VALUES($1,'admin'),($2,'admin')",
    [editor, qualified],
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec("BEGIN");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});

async function qualify(who: string, scope: string) {
  const rows = await withRole<{ value: string }>(
    "service_role",
    "SELECT attest_member_education_reviewer($1,$2,'Trusted synthetic record',now()+interval '1 day') value",
    [who, scope],
  );
  return rows[0]!.value;
}

async function draft(
  opts: {
    id?: string;
    author?: string;
    topic?: string;
    scope?: string;
    sources?: string[];
    submit?: boolean;
    body?: string;
  } = {},
) {
  const rows = await withRole<{ value: string }>(
    opts.author ?? editor,
    "SELECT save_member_education_draft($1,$2,$3,'Synthetic title',$4,$5,$6) AS value",
    [
      opts.id ?? null,
      opts.topic ?? "consistency",
      opts.scope ?? "fitness_education",
      opts.body ?? "Synthetic infrastructure fixture",
      opts.sources ?? ["https://docs.fixture.invalid/entry"],
      opts.submit ?? true,
    ],
  );
  const id = rows[0]!.value;
  const found = await db.query<{ revision: string }>(
    "SELECT revision FROM member_education_articles WHERE id=$1",
    [id],
  );
  return { id, revision: found.rows[0]!.revision };
}
type Edition = Awaited<ReturnType<typeof draft>>;
function review(actor: string, item: Edition, approve = true) {
  return withRole(
    actor,
    "SELECT review_member_education($1,$2,$3,'Synthetic review evidence check')",
    [item.id, item.revision, approve],
  );
}
function publish(actor: string, item: Edition, value = true) {
  return withRole(actor, "SELECT set_member_education_publication($1,$2,$3)", [
    item.id,
    item.revision,
    value,
  ]);
}
function library(actor: string | null = learner, topic = "consistency") {
  return withRole(actor, "SELECT * FROM read_member_education($1)", [topic]);
}
async function desk(actor: string) {
  const result = await withRole<{
    value: { editor: boolean; reviewer: boolean; author_scopes: string[]; items: unknown[] };
  }>(actor, "SELECT read_member_education_desk() value");
  return result[0]!.value;
}

it("keeps drafts private and publishes an exact revision only after independent, qualified approval", async () => {
  await qualify(qualified, "fitness_education");
  await qualify(editor, "fitness_education");
  const saved = await draft({ submit: false });
  expect(await library()).toEqual([]);
  expect(await desk(learner)).toEqual({
    editor: false,
    reviewer: false,
    author_scopes: [],
    items: [],
  });
  expect((await desk(qualified)).items).toHaveLength(1); // Both are fixture admins.
  await expect(review(qualified, saved)).rejects.toThrow("Independent review");
  const submitted = await draft({ id: saved.id });
  expect(submitted.revision).not.toBe(saved.revision);
  await expect(review(editor, submitted)).rejects.toThrow("Independent review");
  await expect(review(qualified, saved)).rejects.toThrow(
    "current submitted text",
  );
  await expect(review(learner, submitted)).rejects.toThrow(
    "verified qualifications",
  );
  await expect(publish(editor, submitted)).rejects.toThrow(
    "Current qualified approval",
  );
  await review(qualified, submitted);
  expect(await library()).toEqual([]);
  await expect(publish(qualified, submitted)).rejects.toThrow(
    "separate editor",
  );
  await expect(publish(editor, saved)).rejects.toThrow("revision changed");
  await publish(editor, submitted);
  expect(await library()).toEqual([
    {
      id: submitted.id,
      title: "Synthetic title",
      body: "Synthetic infrastructure fixture",
      sources: ["https://docs.fixture.invalid/entry"],
      published_at: expect.any(Date),
    },
  ]);
  expect(await library(learner, "recovery")).toEqual([]);
  await expect(library(null)).rejects.toThrow(/permission denied/);
  await expect(draft({ id: submitted.id })).rejects.toThrow(
    "Only the author may revise",
  );
  await publish(editor, submitted, false);
  expect(await library()).toEqual([]);
  expect(
    (
      await db.query(
        "SELECT decision FROM member_education_audit ORDER BY decision",
      )
    ).rows,
  ).toEqual([
    { decision: "approved" },
    { decision: "published" },
    { decision: "withdrawn" },
  ]);
});

it("requires clinical qualifications for core resources and invalidates revoked approval", async () => {
  await qualify(qualified, "fitness_education");
  const verifiedRecord = await qualify(clinician, "clinical_education");
  await expect(draft({ topic: "core_observations" })).rejects.toThrow(
    "core_education_requires_clinical_review",
  );
  const submitted = await draft({
    topic: "core_observations",
    scope: "clinical_education",
  });
  await expect(review(qualified, submitted)).rejects.toThrow("subject-matched");
  expect((await desk(clinician)).items).toHaveLength(1);
  await review(clinician, submitted);
  await publish(editor, submitted);
  expect(await library(learner, "core_observations")).toHaveLength(1);
  await expect(
    withRole(learner, "SELECT revoke_member_education_reviewer($1)", [
      verifiedRecord,
    ]),
  ).rejects.toThrow(/permission denied/);
  await withRole(
    "service_role",
    "SELECT revoke_member_education_reviewer($1)",
    [verifiedRecord],
  );
  expect(await library(learner, "core_observations")).toEqual([]);
});

it("requires evidence URLs and prevents direct state or qualification mutations", async () => {
  await expect(draft({ author: learner })).rejects.toThrow("An editor");
  for (const sources of [
    ["javascript:alert(0)"],
    ["https://spoof.test@fixture.invalid"],
    ["https://fixture.invalid\\path"],
    ["https://fixture.invalid/x y"],
  ])
    await expect(draft({ sources })).rejects.toThrow(
      "valid HTTPS evidence links",
    );
  await expect(draft({ sources: [] })).rejects.toThrow(/check constraint/);
  await expect(
    withRole(editor, "SELECT * FROM member_education_articles"),
  ).rejects.toThrow(/permission denied/);
  await expect(
    withRole(
      editor,
      "SELECT attest_member_education_reviewer($1,'fitness_education','Unauthenticated provenance',now()+interval '1 day')",
      [editor],
    ),
  ).rejects.toThrow(/permission denied/);
  await expect(
    withRole(
      "service_role",
      "UPDATE member_education_articles SET state='published'",
    ),
  ).rejects.toThrow(/permission denied/);
});

it("clears changes-requested or approved state on content revision", async () => {
  await qualify(qualified, "fitness_education");
  const initial = await draft();
  await review(qualified, initial, false);
  const second = await draft({
    id: initial.id,
    body: "Revised synthetic fixture",
  });
  await review(qualified, second);
  const third = await draft({ id: initial.id, body: "Changed again" });
  await expect(publish(editor, second)).rejects.toThrow("revision changed");
  await expect(publish(editor, third)).rejects.toThrow(
    "Current qualified approval",
  );
  expect(await library()).toEqual([]);
});

it("scopes trainer authorship separately from review and holds revoked drafts and publications", async () => {
  const attest = "SELECT attest_member_education_author($1,'fitness_education','Synthetic qualification',now()+interval '1 day') value";
  await expect(withRole(trainer, attest, [trainer])).rejects.toThrow(/permission denied/);
  await expect(withRole("service_role", attest, [learner])).rejects.toThrow("trainer account");
  await expect(draft({ author: trainer })).rejects.toThrow("appropriately qualified trainer");
  const [author] = await withRole<{ value: string }>("service_role", attest, [trainer]);
  await qualify(qualified, "fitness_education");
  expect(await desk(trainer)).toMatchObject({ editor: false, reviewer: false, author_scopes: ["fitness_education"] });
  await expect(draft({ author: trainer, scope: "clinical_education" })).rejects.toThrow("appropriately qualified trainer");
  const published = await draft({ author: trainer });
  const queued = await draft({ author: trainer });
  expect((await desk(trainer)).items).toHaveLength(2);
  expect((await desk(learner)).items).toEqual([]);
  await expect(review(trainer, published)).rejects.toThrow("Independent review");
  await review(qualified, published);
  await review(qualified, queued);
  await expect(publish(trainer, published)).rejects.toThrow("Editor access required");
  await publish(editor, published);
  expect(await library()).toHaveLength(1);
  await withRole("service_role", "SELECT revoke_member_education_author($1)", [author!.value]);
  await expect(publish(editor, queued)).rejects.toThrow("Current trainer authorship qualification");
  expect(await library()).toEqual([]);
});

it("limits qualification operations to trusted independent administration and audits retries", async () => {
  const issue = "SELECT manage_education_qualification($1,$2,$3,'attest',$4,NULL,'fitness_education',$5,'2099-01-01') value";
  const revoke = "SELECT manage_education_qualification($1,$2,'author','revoke',$3,$4,NULL,NULL,NULL) value";
  const read = "SELECT read_education_qualification_desk($1,$2) value";
  const request = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const revocation = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const args = [editor, trainer, "author", request, "Synthetic verified record"];
  await expect(withRole(editor, issue, args)).rejects.toThrow(/permission denied/i);
  await expect(withRole("service_role", issue, [learner, ...args.slice(1)])).rejects.toThrow(/independent/i);
  await expect(withRole("service_role", issue, [editor, editor, "reviewer", request, args[4]])).rejects.toThrow(/independent/i);
  const [first] = await withRole<{ value: string }>("service_role", issue, args);
  expect(await withRole("service_role", issue, args)).toEqual([first]);
  await expect(withRole("service_role", issue, [...args.slice(0, 4), "different evidence"])).rejects.toThrow(/matches/i);
  const [inventory] = await withRole<{ value: { records: { id: string }[] } }>("service_role", read, [editor, trainer]);
  expect(inventory?.value.records).toMatchObject([{ id: first?.value, kind: "author", revokedAt: null }]);
  expect(JSON.stringify(inventory)).not.toContain("Synthetic verified record");
  await expect(withRole(learner, read, [editor, trainer])).rejects.toThrow(/permission denied/i);
  await expect(withRole("service_role", revoke, [editor, learner, revocation, first?.value])).rejects.toThrow(/unavailable/i);
  expect(await withRole("service_role", revoke, [editor, trainer, revocation, first?.value])).toEqual([first]);
  expect(await withRole("service_role", revoke, [editor, trainer, revocation, first?.value])).toEqual([first]);
  expect((await db.query("SELECT action FROM member_education_qualification_actions ORDER BY action")).rows)
    .toEqual([{ action: "attest" }, { action: "revoke" }]);
});
