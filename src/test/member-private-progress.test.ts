// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const member = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const coach = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const first = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;

async function as(user: string | null, sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
    const result = await db.query<Record<string, unknown>>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT actor");
    return result.rows;
  } catch (error) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor; RESET ROLE; RELEASE SAVEPOINT actor",
    );
    throw error;
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [member, "member"],
    [other, "member"],
    [coach, "trainer"],
    [admin, "member"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { requested_role: role, name: role }],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
      VALUES('${coach}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');
  `);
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

const save = (
  user: string | null,
  id: string,
  metric: string,
  label: string,
  value: number | null,
  repetitions: number | null = null,
  minutes: number | null = null,
) =>
  as(
    user,
    "SELECT save_member_progress_entry($1,$2,current_date,$3,$4,$5,$6)",
    [id, metric, label, value, repetitions, minutes],
  );

it("keeps metrics owner-only even after coaching consent and binds retry IDs to the owner", async () => {
  await save(member, first, "weight", "", 64.125);
  await save(member, first, "weight", "", 64.125);
  expect(
    await as(member, "SELECT id,value FROM member_progress_entries"),
  ).toEqual([{ id: first, value: "64.125" }]);
  await as(member, "SELECT request_coaching_relationship($1)", [coach]);
  await as(coach, "SELECT accept_coaching_relationship($1)", [member]);
  await as(member, "SELECT set_coaching_progress_permission($1,'goal',true)", [
    coach,
  ]);
  await as(
    member,
    "SELECT set_coaching_progress_permission($1,'workout_history',true)",
    [coach],
  );
  expect(await as(coach, "SELECT * FROM member_progress_entries")).toEqual([]);
  expect(await as(admin, "SELECT * FROM member_progress_entries")).toEqual([]);
  await expect(
    as(coach, "SELECT read_coaching_progress($1,'weight')", [member]),
  ).rejects.toThrow("access denied");
  await expect(
    as(null, "SELECT * FROM member_progress_entries"),
  ).rejects.toThrow("permission");
  await expect(save(coach, first, "energy", "", 4)).rejects.toThrow(
    "Member account",
  );
  await expect(
    as(other, "UPDATE member_progress_entries SET value=20"),
  ).rejects.toThrow("permission");
  await as(other, "SELECT delete_member_progress_entry($1)", [first]);
  await save(other, first, "energy", "", 5);
  expect(
    await as(member, "SELECT metric,value FROM member_progress_entries"),
  ).toEqual([{ metric: "weight", value: "64.125" }]);
  expect(
    await as(other, "SELECT metric,value FROM member_progress_entries"),
  ).toEqual([{ metric: "energy", value: "5.000" }]);
  await as(member, "SELECT delete_member_progress_entry($1)", [first]);
  expect(await as(member, "SELECT * FROM member_progress_entries")).toEqual([]);
  expect(await as(other, "SELECT * FROM member_progress_entries")).toHaveLength(
    1,
  );
});

it("validates each track in SQL and keeps journal entries separate from activity and payments", async () => {
  await save(member, crypto.randomUUID(), "body_measurement", "waist", 82);
  await save(member, crypto.randomUUID(), "strength", "  Squat  ", 25, 12);
  await save(member, crypto.randomUUID(), "endurance", "", 5.1, null, 28);
  await save(member, crypto.randomUUID(), "energy", "", 4);
  await save(
    member,
    crypto.randomUUID(),
    "victory",
    " Took a walk after lunch ",
    null,
  );
  expect(
    await as(
      member,
      "SELECT metric,label,repetitions,minutes FROM member_progress_entries ORDER BY metric",
    ),
  ).toEqual([
    {
      metric: "body_measurement",
      label: "waist",
      repetitions: null,
      minutes: null,
    },
    { metric: "endurance", label: "", repetitions: null, minutes: "28.00" },
    { metric: "energy", label: "", repetitions: null, minutes: null },
    { metric: "strength", label: "Squat", repetitions: 12, minutes: null },
    {
      metric: "victory",
      label: "Took a walk after lunch",
      repetitions: null,
      minutes: null,
    },
  ]);
  for (const invalid of [
    () =>
      save(member, crypto.randomUUID(), "body_measurement", "unspecified", 90),
    () => save(member, crypto.randomUUID(), "strength", "Squat", 12),
    () => save(member, crypto.randomUUID(), "endurance", "", 10, null, 0),
    () => save(member, crypto.randomUUID(), "energy", "", 4.5),
    () => save(member, crypto.randomUUID(), "victory", "Note", 1),
    () => save(member, crypto.randomUUID(), "arbitrary", "", 1),
  ]) {
    await expect(invalid()).rejects.toThrow("check constraint");
  }
  await expect(
    as(
      member,
      "SELECT save_member_progress_entry($1,'energy',current_date+3,'',3)",
      [first],
    ),
  ).rejects.toThrow("future");
  expect(
    (
      await db.query(`SELECT
    (SELECT count(*)::int FROM member_workout_log) workout_logs,
    (SELECT count(*)::int FROM account_activity_days) visited_days,
    (SELECT count(*)::int FROM checkout_payment_state) payments`)
    ).rows,
  ).toEqual([{ workout_logs: 0, visited_days: 0, payments: 0 }]);
});
