// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const member = "69517a34-5d71-4aeb-b124-7024cd09650d";
const other = "c2a1fc95-01e3-421d-abf2-cce722d57c5e";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'summary@test.invalid'),($2,'other@test.invalid')",
    [member, other],
  );
  await db.query(
    "INSERT INTO notification_preferences(user_id,weekly_progress_summary,weekly_motivation) VALUES($1,true,true),($2,false,false)",
    [member, other],
  );
  await db.query(
    "INSERT INTO member_workout_log(user_id,id,title,logged_at) VALUES($1,gen_random_uuid(),'Private title','2026-12-03 16:00Z'),($2,gen_random_uuid(),'Foreign title','2026-12-03 16:00Z')",
    [member, other],
  );
}, 60_000);
afterAll(() => db?.close());

it("creates each opted-in private notice once, excluding foreign activity and titles", async () => {
  const queue = async (now: string) =>
    (await db.query("SELECT queue_optional_member_notices($1) count", [now]))
      .rows;
  expect(await queue("2026-12-07 15:59Z")).toEqual([{ count: 0 }]);
  expect(await queue("2026-12-07 16:00Z")).toEqual([{ count: 1 }]);
  expect(await queue("2026-12-08 16:00Z")).toEqual([{ count: 0 }]);
  expect(await queue("2026-12-10 16:00Z")).toEqual([{ count: 1 }]);
  expect(await queue("2026-12-11 16:00Z")).toEqual([{ count: 0 }]);
  const notices = (
    await db.query<{ user_id: string; body: string }>(
      "SELECT user_id,body FROM account_notifications ORDER BY event_key",
    )
  ).rows;
  expect(notices.map((notice) => notice.user_id)).toEqual([member, member]);
  expect(notices[1]?.body).toMatch(/logged 1 workout/);
  expect(JSON.stringify(notices)).not.toMatch(/Private title|Foreign title/);

  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    other,
  ]);
  await db.exec("SET ROLE authenticated");
  try {
    expect(
      (await db.query("SELECT body FROM account_notifications")).rows,
    ).toEqual([]);
    await expect(queue("2026-12-14 16:00Z")).rejects.toThrow(
      /permission denied/,
    );
  } finally {
    await db.exec("RESET ROLE");
  }
});
