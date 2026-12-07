// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("counts retained product actions by mature first-action cohort without exposing identities", async () => {
  const db = await createTestDatabase();
  const ids = Array.from(
    { length: 11 },
    (_, i) => `a1620000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  );
  const sql =
    "SELECT founder_trainer_product_retention(current_date) AS report";
  try {
    for (const [index, id] of ids.entries()) {
      await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
        id,
        `${id}@fixture.invalid`,
      ]);
      await db.query(
        "UPDATE profiles SET role='trainer', created_at=now()-interval '60 days' WHERE id=$1",
        [id],
      );
      await db.query(
        `INSERT INTO trainer_videos(user_id,title,path,minutes,review_status,reviewed_at)
         VALUES($1,'First approved',$2,20,'approved',current_date-30)`,
        [id, `synthetic/${index}/first.mp4`],
      );
      await db.query(
        `INSERT INTO trainer_videos(user_id,title,path,minutes,review_status,reviewed_at)
         VALUES($1,'Next workout',$2,20,$3,current_date-22)`,
        [id, `synthetic/${index}/next.mp4`, index < 4 ? "approved" : "pending"],
      );
      if (index === 8)
        expect((await db.query(sql)).rows).toMatchObject([
          { report: { cohort: null } },
        ]);
    }
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [
      ids[0],
    ]);
    await expect(asUser(db, ids[0]!, sql)).rejects.toThrow(/permission denied/);
    await db.exec("SET ROLE service_role");
    try {
      expect((await db.query(sql)).rows).toMatchObject([
        { report: { cohort: { activated: 10, returned: 3 } } },
      ]);
    } finally {
      await db.exec("RESET ROLE");
    }
  } finally {
    await db.close();
  }
}, 60_000);
