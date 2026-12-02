// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const owner = "10000000-0000-4000-8000-000000000001";
const partner = "10000000-0000-4000-8000-000000000002";
const admin = "10000000-0000-4000-8000-000000000003";
const entry = "10000000-0000-4000-8000-000000000004";
const otherEntry = "10000000-0000-4000-8000-000000000005";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const user of [owner, partner, admin]) {
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,$2)", [
      user,
      `${user}@test.invalid`,
    ]);
  }
  await db.query(
    "INSERT INTO public.user_roles(user_id,role) VALUES ($1,'admin')",
    [admin],
  );
  await asUser(
    db,
    owner,
    "INSERT INTO member_personal_goals(goal) VALUES ('Build strength')",
  );
  await asUser(
    db,
    owner,
    `INSERT INTO member_workout_log(id,title) VALUES ('${entry}', 'Walk')`,
  );
}, 30_000);
afterAll(async () => {
  await db?.close();
});

it("keeps goals and workout rows visible only to their owner", async () => {
  for (const user of [partner, admin]) {
    expect(
      (await asUser(db, user, "SELECT goal FROM member_personal_goals")).rows,
    ).toEqual([]);
    expect(
      (await asUser(db, user, "SELECT title FROM member_workout_log")).rows,
    ).toEqual([]);
  }
  expect(
    (await asUser(db, owner, "SELECT goal FROM member_personal_goals")).rows,
  ).toEqual([{ goal: "Build strength" }]);
});

it("preserves independently appended entries and makes retries idempotent", async () => {
  await asUser(
    db,
    owner,
    `INSERT INTO member_workout_log(id,title) VALUES ('${otherEntry}', 'Yoga')`,
  );
  await asUser(
    db,
    owner,
    `
    INSERT INTO member_workout_log(id,title) VALUES ('${entry}', 'Walk')
    ON CONFLICT (user_id,id) DO NOTHING
  `,
  );
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT title FROM member_workout_log ORDER BY title",
      )
    ).rows,
  ).toEqual([{ title: "Walk" }, { title: "Yoga" }]);
  expect(
    (await asUser(db, owner, "SELECT day FROM account_activity_days")).rows,
  ).toEqual([]);
});

it("denies unauthenticated reads, cross-account writes and client-managed timestamps", async () => {
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('anon', 'public.member_workout_log', 'SELECT') AS allowed",
      )
    ).rows,
  ).toEqual([{ allowed: false }]);
  await expect(
    asUser(
      db,
      partner,
      `INSERT INTO member_workout_log(user_id,id,title) VALUES ('${owner}', '${otherEntry}', 'Walk')`,
    ),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(
      db,
      partner,
      `INSERT INTO member_personal_goals(user_id,goal) VALUES ('${owner}', 'Other goal')`,
    ),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(
      db,
      owner,
      `INSERT INTO member_workout_log(id,title,logged_at) VALUES ('${otherEntry}', 'Walk', now())`,
    ),
  ).rejects.toThrow("permission denied");
});
