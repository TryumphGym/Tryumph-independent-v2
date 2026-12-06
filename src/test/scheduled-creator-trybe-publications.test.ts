// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const success = "33333333-3333-4333-8333-333333333333";
const canceled = "44444444-4444-4444-8444-444444444444";
const failed = "55555555-5555-4555-8555-555555555555";
let db: PGlite;
const targets = [
  { trybe: "schedule-public", audience: "public" },
  { trybe: "schedule-private", audience: "community" },
];
async function runAs<T>(
  role: "anon" | "authenticated" | "service_role",
  user: string | null,
  sql: string,
  args: unknown[] = [],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}
const asTrainer = <T>(sql: string, args: unknown[] = []) =>
  runAs<T>("authenticated", trainer, sql, args);
const schedule = (
  id: string,
  confirm: boolean,
  offset: string | null = "1 hour",
) =>
  asTrainer(
    "SELECT schedule_creator_trybe_publication($1,'New class plan',$2,$3,clock_timestamp()+$4::interval) id",
    [id, targets, confirm, offset],
  );
const due = () =>
  runAs(
    "service_role",
    null,
    "SELECT publish_next_creator_trybe_publication() processed",
  );

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name, role] of [
    [trainer, "Trainer", "trainer"],
    [member, "Member", "member"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { name, requested_role: role }],
    );
  }
  await db.query(
    "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',(now() AT TIME ZONE 'America/Chicago')::date::text,'verified',now(),$2)",
    [trainer, member],
  );
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('schedule-public','Public',$1,'public'),('schedule-private','Private',$1,'approval')",
    [trainer],
  );
  await db.query(
    "INSERT INTO trybe_memberships(user_id,trybe_id) VALUES ($1,'schedule-private')",
    [member],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});

it("keeps scheduled posts private until due and publishes each authorized placement once", async () => {
  await expect(schedule(success, false)).rejects.toThrow("Confirm");
  await expect(schedule(success, true, null)).rejects.toThrow("future");
  await expect(schedule(success, true, "-1 hour")).rejects.toThrow("future");
  expect(await schedule(success, true)).toEqual([{ id: success }]);
  expect(
    await asTrainer(
      "SELECT id FROM list_creator_trybe_publications() WHERE scheduled_at IS NOT NULL",
    ),
  ).toEqual([{ id: success }]);
  expect(
    await runAs(
      "authenticated",
      member,
      "SELECT id FROM list_creator_trybe_publications()",
    ),
  ).toEqual([]);
  expect(
    await runAs(
      "anon",
      null,
      "SELECT id FROM posts WHERE creator_publication_id=$1",
      [success],
    ),
  ).toEqual([]);
  expect(await due()).toEqual([{ processed: false }]);
  await expect(
    asTrainer("SELECT publish_next_creator_trybe_publication()"),
  ).rejects.toThrow("permission");
  await db.query(
    "UPDATE creator_trybe_publications SET scheduled_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [success],
  );
  expect(await due()).toEqual([{ processed: true }]);
  expect(await due()).toEqual([{ processed: false }]);
  expect(
    await runAs(
      "anon",
      null,
      "SELECT trybe FROM posts WHERE creator_publication_id=$1",
      [success],
    ),
  ).toEqual([{ trybe: "schedule-public" }]);
  expect(
    await runAs(
      "authenticated",
      member,
      "SELECT trybe FROM posts WHERE creator_publication_id=$1 ORDER BY trybe",
      [success],
    ),
  ).toEqual([{ trybe: "schedule-private" }, { trybe: "schedule-public" }]);
});

it("keeps a canceled schedule in drafts and supports a retry without publishing", async () => {
  expect(await schedule(canceled, true)).toEqual([{ id: canceled }]);
  await expect(
    runAs("authenticated", member, "SELECT cancel_creator_trybe_schedule($1)", [
      canceled,
    ]),
  ).rejects.toThrow("unavailable");
  await asTrainer("SELECT cancel_creator_trybe_schedule($1)", [canceled]);
  await asTrainer("SELECT cancel_creator_trybe_schedule($1)", [canceled]);
  expect(
    await asTrainer(
      "SELECT body,scheduled_at,published_at FROM list_creator_trybe_publications() WHERE id=$1",
      [canceled],
    ),
  ).toEqual([
    { body: "New class plan", scheduled_at: null, published_at: null },
  ]);
  expect(await due()).toEqual([{ processed: false }]);
});

it("moves a due schedule with changed authorization to drafts with zero partial placements", async () => {
  expect(await schedule(failed, true)).toEqual([{ id: failed }]);
  await db.query("UPDATE trybes SET owner_id=$1 WHERE id='schedule-private'", [
    member,
  ]);
  await db.query(
    "UPDATE creator_trybe_publications SET scheduled_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [failed],
  );
  expect(await due()).toEqual([{ processed: true }]);
  expect(await due()).toEqual([{ processed: false }]);
  expect(
    await asTrainer(
      "SELECT scheduled_at,published_at,schedule_error FROM list_creator_trybe_publications() WHERE id=$1",
      [failed],
    ),
  ).toEqual([
    { scheduled_at: null, published_at: null, schedule_error: "eligibility" },
  ]);
  expect(
    await asTrainer("SELECT id FROM posts WHERE creator_publication_id=$1", [
      failed,
    ]),
  ).toEqual([]);
});

it("returns the schedule to drafts if the daily posting limit changed before release", async () => {
  const limited = "66666666-6666-4666-8666-666666666666";
  await asTrainer(
    "SELECT schedule_creator_trybe_publication($1,'Limit test',$2,true,clock_timestamp()+interval '1 hour')",
    [limited, [targets[0]]],
  );
  await db.query(
    `INSERT INTO posts(author_id,author_name,trybe,kind,text,visibility)
      SELECT $1,'Trainer','schedule-public','Post','Prior daily fixture ' || n,'private'
      FROM generate_series(1,100) AS n`,
    [trainer],
  );
  await db.query(
    "UPDATE creator_trybe_publications SET scheduled_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [limited],
  );
  expect(await due()).toEqual([{ processed: true }]);
  expect(
    await asTrainer(
      "SELECT schedule_error FROM list_creator_trybe_publications() WHERE id=$1",
      [limited],
    ),
  ).toEqual([{ schedule_error: "daily_limit" }]);
  expect(
    await asTrainer("SELECT id FROM posts WHERE creator_publication_id=$1", [
      limited,
    ]),
  ).toEqual([]);
  expect(await due()).toEqual([{ processed: false }]);
});
