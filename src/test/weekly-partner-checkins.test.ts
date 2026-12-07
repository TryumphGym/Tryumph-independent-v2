// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("queues only opted-in mutual partners outside quiet hours once per week", async () => {
  const db = await createTestDatabase();
  const a = "a1380000-0000-4000-8000-000000000001";
  const b = "a1380000-0000-4000-8000-000000000002";
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'a@fixture.invalid'),($2,'b@fixture.invalid')",[a,b]);
    await db.query("INSERT INTO friendships(user_id,friend_id,friend_name,partner) VALUES($1,$2,'B',true),($2,$1,'A',true)",[a,b]);
    await db.query("INSERT INTO notification_preferences(user_id) VALUES($1),($2)",[a,b]);
    const queue = async (now: string) => (await db.query("SELECT queue_optional_member_notices($1) AS n",[now])).rows;
    expect(await queue("2026-12-09T16:00:00Z")).toEqual([{n:0}]);
    await db.query("UPDATE notification_preferences SET weekly_partner_checkin=true,quiet_start=600,quiet_end=720,quiet_timezone='America/Chicago' WHERE user_id=$1",[a]);
    expect(await queue("2026-12-09T16:00:00Z")).toEqual([{n:0}]);
    expect(await queue("2026-12-09T18:00:00Z")).toEqual([{n:1}]);
    expect(await queue("2026-12-10T18:00:00Z")).toEqual([{n:0}]);
    expect((await asUser(db,b,"SELECT * FROM account_notifications")).rows).toEqual([]);
    await db.query("UPDATE friendships SET partner=false WHERE user_id=$1 AND friend_id=$2",[b,a]);
    expect(await queue("2026-12-16T18:00:00Z")).toEqual([{n:0}]);
    await db.query("UPDATE friendships SET partner=true WHERE user_id=$1 AND friend_id=$2",[b,a]);
    await db.query("UPDATE notification_preferences SET weekly_partner_checkin=false WHERE user_id=$1",[a]);
    expect(await queue("2026-12-16T18:00:00Z")).toEqual([{n:0}]);
    await expect(asUser(db,a,"SELECT queue_optional_member_notices(now())")).rejects.toThrow(/permission denied/);
  } finally { await db.close(); }
},60_000);
