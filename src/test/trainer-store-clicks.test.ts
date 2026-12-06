// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const owner = "83100000-0000-4000-8000-000000000001";
const otherOwner = "83100000-0000-4000-8000-000000000002";
const visitor = "83100000-0000-4000-8000-000000000003";
const item = "83200000-0000-4000-8000-000000000001";
const otherItem = "83200000-0000-4000-8000-000000000002";
const privateItem = "83200000-0000-4000-8000-000000000003";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0116_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'owner@fixture.invalid'),($2,'other@fixture.invalid'),($3,'visitor@fixture.invalid')",
    [owner, otherOwner, visitor],
  );
  await db.query(
    "INSERT INTO profiles(id,role,name) VALUES ($1,'trainer','One'),($2,'trainer','Two'),($3,'member','Visitor') ON CONFLICT (id) DO UPDATE SET role=excluded.role",
    [owner, otherOwner, visitor],
  );
  await db.query(
    "INSERT INTO trainer_store_items(id,trainer_id,title,external_url,published) VALUES ($1,$2,'One','https://seller.invalid',true),($3,$4,'Two','https://seller.invalid',true),($5,$2,'Private','https://seller.invalid',false)",
    [item, owner, otherItem, otherOwner, privateItem],
  );
}, 60_000);

afterAll(() => db?.close());

it("only counts active signed-in nonowners clicking published items and only stores trainer-day totals", async () => {
  const record = "SELECT record_trainer_store_click($1)";
  const report =
    "SELECT my_trainer_store_clicks(today,today)::int AS clicks FROM (SELECT (now() AT TIME ZONE 'UTC')::date AS today) days";
  await db.exec("SET ROLE anon");
  try {
    await expect(db.query(record, [item])).rejects.toThrow(/permission denied/);
  } finally {
    await db.exec("RESET ROLE");
  }
  await expect(asUser(db, visitor, report)).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(
    asUser(db, visitor, "SELECT * FROM trainer_store_click_days"),
  ).rejects.toThrow(/permission denied/);
  await expect(
    asUser(db, owner, "SELECT * FROM trainer_store_click_days"),
  ).rejects.toThrow(/permission denied/);

  await asUser(db, owner, record, [item]);
  await asUser(db, visitor, record, [privateItem]);
  await asUser(db, visitor, record, ["83200000-0000-4000-8000-999999999999"]);
  await asUser(db, visitor, record, [item]);
  await asUser(db, visitor, record, [item]);
  await asUser(db, visitor, record, [otherItem]);
  expect((await asUser(db, owner, report)).rows).toEqual([{ clicks: 2 }]);
  expect((await asUser(db, otherOwner, report)).rows).toEqual([{ clicks: 1 }]);
  expect(
    (
      await db.query(
        "SELECT array_agg(column_name::text ORDER BY column_name) AS fields FROM information_schema.columns WHERE table_schema='public' AND table_name='trainer_store_click_days'",
      )
    ).rows,
  ).toEqual([{ fields: ["clicked_on", "clicks", "trainer_id"] }]);
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT my_trainer_store_clicks('2025-01-01','2025-01-02')::int AS clicks",
      )
    ).rows,
  ).toEqual([{ clicks: 0 }]);
  await expect(
    asUser(
      db,
      owner,
      "SELECT my_trainer_store_clicks('2025-01-01','2026-01-03')",
    ),
  ).rejects.toThrow(/Trainer and valid/);

  await db.query("UPDATE trainer_store_items SET published=false WHERE id=$1", [
    item,
  ]);
  await asUser(db, visitor, record, [item]);
  expect((await asUser(db, owner, report)).rows).toEqual([{ clicks: 2 }]);
  await db.query(
    "INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES ($1,'suspended','Synthetic fixture',$2)",
    [visitor, owner],
  );
  await asUser(db, visitor, record, [otherItem]);
  expect((await asUser(db, otherOwner, report)).rows).toEqual([{ clicks: 1 }]);
});
