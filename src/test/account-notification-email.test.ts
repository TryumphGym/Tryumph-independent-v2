// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const member = "a2200000-0000-4000-8000-000000000001";
const other = "a2200000-0000-4000-8000-000000000002";
const unconfirmed = "a2200000-0000-4000-8000-000000000003";
const trainer = "a2200000-0000-4000-8000-000000000004";
const live = "a2200000-0000-4000-8000-000000000005";

it("queues opted-in events once, rechecks recipients and preference changes, and excludes stale live reminders", async () => {
  const db = await createTestDatabase();
  async function service(sql: string, args: unknown[] = []) {
    await db.exec("SET ROLE service_role");
    try { return await db.query(sql, args); }
    finally { await db.exec("RESET ROLE"); }
  }
  function createNotice(owner: string, key: string, category = "session") {
    return db.query(
      "INSERT INTO account_notifications(user_id,event_key,category,body,href) VALUES($1,$2,$3,'Private notice details','/account') ON CONFLICT DO NOTHING",
      [owner, key, category],
    );
  }
  type Claim = { notice_id: string; lease_token: string };
  const claims = async () => (await service("SELECT * FROM claim_account_notification_email()")).rows as Claim[];
  const prepare = (job: Claim) => service(
    "SELECT * FROM prepare_account_notification_email($1,$2)", [job.notice_id, job.lease_token]);
  const finish = (job: Claim, outcome: string) => service(
    "SELECT finish_account_notification_email($1,$2,$3) ok", [job.notice_id, job.lease_token, outcome]);
  try {
    for (const id of [member, other, unconfirmed, trainer]) {
      await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,CASE WHEN $3 THEN now() ELSE NULL END)",
        [id, id + "@fixture.invalid", id !== unconfirmed]);
    }
    await db.query("INSERT INTO notification_preferences(user_id,email_updates,quiet_start,quiet_end,quiet_timezone) VALUES($1,true,1260,420,'UTC'),($2,true,NULL,NULL,NULL)", [member, unconfirmed]);
    await createNotice(member, "reserved:one");
    await createNotice(member, "reserved:one");
    await createNotice(other, "reserved:two");
    await createNotice(member, "progress:opted-out", "milestone");
    await createNotice(member, "friend:private", "friend");
    await createNotice(unconfirmed, "reserved:unverified");
    const queued = await claims();
    expect(queued).toHaveLength(2);
    expect(await claims()).toEqual([]);
    const results = [];
    for (const job of queued) results.push({ job, rows: (await prepare(job)).rows });
    const booking = results.find((entry) => entry.rows.length)!;
    expect(booking.rows).toEqual([{
      recipient: member + "@fixture.invalid", kind: "booking", quiet_start: 1260, quiet_end: 420, quiet_timezone: "UTC",
    }]);
    expect(results.find((entry) => !entry.rows.length)?.rows).toEqual([]);
    await expect(asUser(db, member, "SELECT * FROM claim_account_notification_email()")).rejects.toThrow(/permission denied/);
    expect((await finish({ ...booking.job, lease_token: trainer }, "delivered")).rows).toEqual([{ ok: false }]);
    expect((await finish(booking.job, "quiet")).rows).toEqual([{ ok: true }]);
    expect(await claims()).toEqual([]);
    await db.exec("UPDATE account_notification_email SET next_attempt_at=now()");
    const retry = (await claims()).find((row) => row.notice_id === booking.job.notice_id)!;
    expect(retry.lease_token).not.toBe(booking.job.lease_token);
    await db.query("UPDATE auth.users SET email='different@fixture.invalid' WHERE id=$1", [member]);
    expect((await prepare(retry)).rows).toEqual([]);
    await finish(retry, "cancelled");
    await createNotice(member, "reserved:another");
    const [beforeOptOut] = await claims();
    await db.query("UPDATE notification_preferences SET session_updates=false WHERE user_id=$1", [member]);
    expect((await prepare(beforeOptOut!)).rows).toEqual([]);
    expect((await finish(beforeOptOut!, "delivered")).rows).toEqual([{ ok: false }]);

    await db.query("UPDATE notification_preferences SET session_updates=true WHERE user_id=$1", [member]);
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [trainer]);
    await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)", [trainer, other]);
    await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_email',true)", [trainer]);
    await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at) VALUES($1,$2,'Fixture trainer','Fixture live',now()+interval '5 minutes')", [live, trainer]);
    await db.query("INSERT INTO live_room_access(session_id,user_id,status) VALUES($1,$2,'pending')", [live, member]);
    await service("SELECT generate_live_session_reminders()");
    const [reminder] = await claims();
    expect((await prepare(reminder!)).rows[0]).toMatchObject({ kind: "class_reminder" });
    await db.query("DELETE FROM live_room_access WHERE session_id=$1 AND user_id=$2", [live, member]);
    expect((await prepare(reminder!)).rows).toEqual([]);
  } finally { await db.close(); }
}, 60_000);
