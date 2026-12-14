// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const member = "a2180000-0000-4000-8000-000000000001";
const other = "a2180000-0000-4000-8000-000000000002";
const trainer = "a2180000-0000-4000-8000-000000000003";
const closed = "a2180000-0000-4000-8000-000000000004";
const active = "a2180000-0000-4000-8000-000000000005";
const cancelled = "a2180000-0000-4000-8000-000000000006";
const subscriber = "a2180000-0000-4000-8000-000000000007";
const trainer2 = "a2180000-0000-4000-8000-000000000008";
const trainer3 = "a2180000-0000-4000-8000-000000000009";
const trainer4 = "a2180000-0000-4000-8000-000000000010";

it("records one private completion per attended closed class without affecting billing or attendance", async () => {
  const db = await createTestDatabase();
  try {
    for (const id of [member, other, trainer, trainer2, trainer3, trainer4])
      await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [id, id + "@fixture.invalid"]);
    for (const [id, status, host] of [
      [closed, "ended", trainer], [subscriber, "ended", trainer2],
      [cancelled, "cancelled", trainer3], [active, "live", trainer4],
    ]) {
      await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [host]);
      await db.query(
        "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",
        [host, other],
      );
      await db.query(
        "INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,$2,true)",
        [host, "acct_isolated_completion_" + host],
      );
      await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Synthetic trainer','Fixture live',now(),$3)", [id, host, status]);
    }
    await db.query(
      "INSERT INTO live_room_access(session_id,user_id,status,first_joined_at) VALUES($1,$4,'paid',now()),($1,$5,'pending',NULL),($2,$4,'paid',now()),($3,$4,'paid',now())",
      [closed, active, cancelled, member, other],
    );
    await db.query("INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,attended_at) VALUES($1,$3,$4,now()),($2,$3,$5,now())",
      [closed, subscriber, member, trainer, trainer2]);
    const list = (actor: string, owner = actor) =>
      asUser(db, actor, "SELECT session_id,completed_at FROM my_live_completion_choices($1)", [owner]);
    const mark = (actor: string, owner: string, id: string, complete = true) =>
      asUser(db, actor, "SELECT set_my_live_completion($1,$2,$3) marked", [owner, id, complete]);
    const snapshot = () => db.query(
      "SELECT (SELECT count(*)::int FROM trainer_earnings) AS earnings," +
      " (SELECT count(*)::int FROM wallet_redemptions) AS payments," +
      " (SELECT count(*)::int FROM member_workout_log) AS manual," +
      " (SELECT count(*)::int FROM live_room_access WHERE first_joined_at IS NOT NULL) AS entries," +
      " (SELECT count(*)::int FROM subscriber_live_access WHERE attended_at IS NOT NULL) AS membership_entries",
    );
    const before = (await snapshot()).rows;
    const choices = (await list(member)).rows;
    expect(choices).toHaveLength(2);
    expect(choices).toEqual(expect.arrayContaining([
      { session_id: closed, completed_at: null },
      { session_id: subscriber, completed_at: null },
    ]));
    expect((await list(other)).rows).toEqual([]);
    await expect(list(other, member)).rejects.toThrow(/Member account required/);
    await expect(list(trainer)).rejects.toThrow(/Member account required/);
    await expect(mark(other, member, closed)).rejects.toThrow(/Member account required/);
    for (const [actor, id] of [[other, closed], [member, active], [member, cancelled]] as const)
      await expect(mark(actor, actor, id)).rejects.toThrow(/recorded entry/);
    await expect(asUser(db, member, "SELECT * FROM member_live_completion_marks")).rejects.toThrow(/permission denied/);
    const recorded = (await mark(member, member, closed)).rows;
    expect(recorded).toEqual([{ marked: expect.any(Date) }]);
    expect((await mark(member, member, closed)).rows).toEqual(recorded);
    expect((await mark(member, member, subscriber)).rows).toEqual([{ marked: expect.any(Date) }]);
    const { rows: exported } = await asUser(db, member, "SELECT export_my_account_records($1,'live_completion_marks') result", [member]);
    expect(exported).toEqual([{ result: { section: "live_completion_marks", next_cursor: null, records: [
      { session_id: closed, completed_at: expect.any(String) },
      { session_id: subscriber, completed_at: expect.any(String) },
    ] } }]);
    await expect(asUser(db, other, "SELECT export_my_account_records($1,'live_completion_marks')", [member]))
      .rejects.toThrow(/Member account required/);
    expect((await mark(member, member, closed, false)).rows).toEqual([{ marked: null }]);
    expect((await list(member)).rows).toContainEqual({ session_id: closed, completed_at: null });
    await db.query("SELECT set_config('request.jwt.claims','{\"is_anonymous\":true}',false)");
    await expect(list(member)).rejects.toThrow(/Member account required/);
    await expect(mark(member, member, closed)).rejects.toThrow(/Member account required/);
    expect((await snapshot()).rows).toEqual(before);
  } finally {
    await db.close();
  }
}, 60_000);
