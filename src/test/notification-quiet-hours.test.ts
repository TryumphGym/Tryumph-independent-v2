// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const member = "510783a1-c2c9-4bee-be36-18d8c3eff513";
const outsider = "925d3de1-a1a2-41ac-9fbc-0fa9d36cbc2b";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'quiet-owner@test.invalid'),($2,'quiet-other@test.invalid')",
    [member, outsider],
  );
}, 60_000);
afterAll(() => db?.close());

async function as(user: string, sql: string, args: unknown[] = []) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("SET ROLE authenticated");
  try {
    return (await db.query(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

it("allows only the owner to save a complete, valid quiet interval", async () => {
  const insert =
    "INSERT INTO notification_preferences(user_id,quiet_start,quiet_end,quiet_timezone) VALUES($1,$2,$3,$4)";
  await expect(as(member, insert, [member, 1320, null, "UTC"])).rejects.toThrow(
    /check constraint/,
  );
  await expect(
    as(member, insert, [member, 1320, 420, "invalid"]),
  ).rejects.toThrow(/Invalid quiet hours/);
  await as(member, insert, [member, 1320, 420, "America/Chicago"]);
  expect(
    await as(
      outsider,
      "SELECT quiet_start FROM notification_preferences WHERE user_id=$1",
      [member],
    ),
  ).toEqual([]);
  expect(
    await as(
      outsider,
      "UPDATE notification_preferences SET quiet_start=500 WHERE user_id=$1 RETURNING user_id",
      [member],
    ),
  ).toEqual([]);
  expect(
    await as(
      member,
      "SELECT quiet_start FROM notification_preferences WHERE user_id=$1",
      [member],
    ),
  ).toEqual([{ quiet_start: 1320 }]);
});
