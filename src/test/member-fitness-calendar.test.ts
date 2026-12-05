// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createTestDatabase } from "./database";

const member = "11111111-1111-4111-8111-111111111111";
const partner = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const trainer = "44444444-4444-4444-8444-444444444444";
const admin = "55555555-5555-4555-8555-555555555555";
const plan = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;

async function as(user: string | null, sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
    const result = await db.query(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT actor");
    return result.rows;
  } catch (error) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor; RESET ROLE; RELEASE SAVEPOINT actor",
    );
    throw error;
  }
}
function calendar(user: string) {
  return as(
    user,
    "SELECT * FROM list_member_calendar(now()-interval '1 day',now()+interval '1 month')",
  );
}
async function pair(other = partner, mutual = true) {
  await db.query(
    `INSERT INTO friendships(user_id,friend_id,friend_name,partner)
     VALUES($1,$2,'Partner',true),($2,$1,'Member',$3)`,
    [member, other, mutual],
  );
}
async function save(title = "Private walk", day = 1) {
  await as(
    member,
    "SELECT save_member_calendar_plan($1,$2,now()+$3::int*interval '1 day')",
    [plan, title, day],
  );
}
function share(other = partner, enabled = true) {
  return as(member, "SELECT share_member_calendar_plan($1,$2,$3)", [
    plan,
    other,
    enabled,
  ]);
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [member, "member"],
    [partner, "member"],
    [outsider, "member"],
    [trainer, "trainer"],
    [admin, "member"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@fixture.invalid`,
        { requested_role: role, name: id === member ? "Member" : role },
      ],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
      VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');
    INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES('${trainer}','acct_training_fixture',true);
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

describe("member calendar privacy boundary", () => {
  it("defaults to a private plan, allows idempotent edits, and never creates financial or completion activity", async () => {
    await pair();
    await save();
    await save("Updated private walk", 2);
    expect(await calendar(member)).toMatchObject([
      {
        id: plan,
        kind: "plan",
        title: "Updated private walk",
        shared_with: [],
      },
    ]);
    expect(await calendar(partner)).toEqual([]);
    expect(await calendar(admin)).toEqual([]);
    await expect(
      as(outsider, "SELECT * FROM member_calendar_plans"),
    ).rejects.toThrow("permission");
    await expect(
      as(
        null,
        "SELECT * FROM list_member_calendar(now(),now()+interval '1 day')",
      ),
    ).rejects.toThrow("permission");
    await expect(
      as(
        member,
        "SELECT * FROM list_member_calendar(now(),now()+interval '94 days')",
      ),
    ).rejects.toThrow("bounded calendar");
    await as(partner, "SELECT delete_member_calendar_plan($1)", [plan]);
    expect(await calendar(member)).toHaveLength(1);
    const counts = await db.query(`SELECT
      (SELECT count(*)::int FROM live_room_access) live_access,
      (SELECT count(*)::int FROM checkout_payment_state) payments,
      (SELECT count(*)::int FROM member_workout_log) workout_logs,
      (SELECT count(*)::int FROM program_progress) program_progress`);
    expect(counts.rows).toEqual([
      { live_access: 0, payments: 0, workout_logs: 0, program_progress: 0 },
    ]);
  });

  it("shares only a selected plan with a chosen mutual partner and revokes on consent withdrawal", async () => {
    await save();
    await pair(partner, false);
    await expect(share()).rejects.toThrow("mutual accountability partner");
    await as(
      partner,
      "UPDATE friendships SET partner=true WHERE friend_id=$1",
      [member],
    );
    await share();
    await share();
    expect(
      await as(member, "SELECT partner_id FROM member_calendar_partners()"),
    ).toEqual([{ partner_id: partner }]);
    expect(await calendar(partner)).toMatchObject([
      { kind: "partner_plan", title: "Private walk", shared_with: [] },
    ]);
    expect(await calendar(outsider)).toEqual([]);
    expect(await calendar(admin)).toEqual([]);
    await share(partner, false);
    expect(await calendar(partner)).toEqual([]);
    expect(await calendar(member)).toMatchObject([{ shared_with: [] }]);
  });

  it("does not re-share an old plan when a partnership or block is later reversed", async () => {
    await pair();
    await save();
    await share();
    await as(
      partner,
      "UPDATE friendships SET partner=false WHERE friend_id=$1",
      [member],
    );
    expect(await calendar(partner)).toEqual([]);
    await as(
      partner,
      "UPDATE friendships SET partner=true WHERE friend_id=$1",
      [member],
    );
    expect(await calendar(partner)).toEqual([]);
    await share();
    await as(
      partner,
      "INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",
      [partner, member],
    );
    expect(await calendar(partner)).toEqual([]);
    await as(
      partner,
      "UPDATE message_controls SET blocked=false WHERE other_id=$1",
      [member],
    );
    expect(await calendar(partner)).toEqual([]);
    await share();
    await as(member, "SELECT unfriend_user($1)", [partner]);
    expect(await calendar(partner)).toEqual([]);
    expect(await calendar(member)).toMatchObject([{ shared_with: [] }]);
  });

  it("shows only the member’s own private appointment and consented partner live reservations", async () => {
    await pair();
    const {
      rows: [live],
    } = await db.query<{ id: string }>(
      "INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at) VALUES($1,'Trainer','Live workout',now()+interval '5 minutes') RETURNING id",
      [trainer],
    );
    await db.query(
      "INSERT INTO live_room_access(session_id,user_id,status) VALUES($1,$2,'paid')",
      [live!.id, member],
    );
    await db.query(
      `INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status)
       VALUES('sensitive_checkout_never_expose',$1,$2,current_date+1,'09:00',now()+interval '1 day','paid')`,
      [trainer, member],
    );
    expect(await calendar(member)).toMatchObject([
      { kind: "live", title: "Live workout" },
      {
        kind: "private",
        title: "Private training appointment",
        status: "scheduled",
      },
    ]);
    expect(JSON.stringify(await calendar(member))).not.toContain(
      "sensitive_checkout_never_expose",
    );
    expect(await calendar(partner)).toEqual([]);
    await as(
      member,
      "INSERT INTO notification_preferences(user_id,share_live_activity) VALUES($1,true)",
      [member],
    );
    await as(
      partner,
      "INSERT INTO notification_preferences(user_id,friend_activity) VALUES($1,true)",
      [partner],
    );
    expect(await calendar(partner)).toMatchObject([
      { kind: "partner_live", title: "Live workout" },
    ]);
    expect(await calendar(admin)).toEqual([]);
    await as(
      member,
      "UPDATE notification_preferences SET share_live_activity=false WHERE user_id=$1",
      [member],
    );
    expect(await calendar(partner)).toEqual([]);
  });
});
