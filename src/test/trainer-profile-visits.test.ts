// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const trainer = "98000000-0000-4000-8000-000000000001";
const unverified = "98000000-0000-4000-8000-000000000002";
const visitor = "98000000-0000-4000-8000-000000000003";
const reviewer = "98000000-0000-4000-8000-000000000004";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0126_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'trainer@fixture.invalid'),($2,'unverified@fixture.invalid'),($3,'visitor@fixture.invalid'),($4,'reviewer@fixture.invalid')",
    [trainer, unverified, visitor, reviewer],
  );
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)", [
    trainer,
    unverified,
  ]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'admin')", [
    reviewer,
  ]);
  await db.query(
    "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",
    [trainer, reviewer],
  );
}, 60_000);
afterAll(() => db?.close());

it("accepts eligible signed-in profile views, aggregates by owner and day and suppresses low totals", async () => {
  const record = "SELECT record_trainer_profile_visit($1)";
  const report = `SELECT my_trainer_profile_visits(today,today)::int AS visits
    FROM (SELECT (now() AT TIME ZONE 'UTC')::date AS today) days`;

  await db.exec("SET ROLE anon");
  try {
    await expect(db.query(record, [trainer])).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.query(report)).rejects.toThrow(/permission denied/);
  } finally {
    await db.exec("RESET ROLE");
  }
  await asUser(db, trainer, record, [trainer]);
  await asUser(db, visitor, record, [unverified]);
  await asUser(db, visitor, record, [visitor]);
  await expect(asUser(db, visitor, report)).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(
    asUser(db, trainer, "SELECT * FROM trainer_profile_visit_days"),
  ).rejects.toThrow(/permission denied/);

  for (let i = 0; i < 9; i++) await asUser(db, visitor, record, [trainer]);
  expect((await asUser(db, trainer, report)).rows).toEqual([{ visits: null }]);
  for (let i = 0; i < 4; i++) await asUser(db, visitor, record, [trainer]);
  expect((await asUser(db, trainer, report)).rows).toEqual([{ visits: 10 }]);
  expect((await asUser(db, unverified, report)).rows).toEqual([
    { visits: null },
  ]);

  await db.query(
    "INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES ($1,'suspended','Synthetic fixture',$2)",
    [visitor, reviewer],
  );
  await asUser(db, visitor, record, [trainer]);
  expect(
    (
      await db.query(
        "SELECT trainer_id,visits::int FROM trainer_profile_visit_days",
      )
    ).rows,
  ).toEqual([{ trainer_id: trainer, visits: 13 }]);
  expect(
    (
      await db.query(
        "SELECT array_agg(column_name::text ORDER BY column_name) AS names FROM information_schema.columns WHERE table_schema='public' AND table_name='trainer_profile_visit_days'",
      )
    ).rows,
  ).toEqual([{ names: ["trainer_id", "visited_on", "visits"] }]);
  expect(
    (
      await asUser(
        db,
        trainer,
        "SELECT my_trainer_profile_visits('2024-01-01','2024-01-31') AS visits",
      )
    ).rows,
  ).toEqual([{ visits: null }]);
  await expect(
    asUser(
      db,
      trainer,
      "SELECT my_trainer_profile_visits('2024-01-01','2026-01-01')",
    ),
  ).rejects.toThrow(/Trainer and valid/);
});
