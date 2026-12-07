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
    const result = await db.query<Record<string, unknown>>(sql, args);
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
    const privacy="SELECT set_my_live_reservation_private($1,$2,$3)";
    await expect(as(partner,privacy,[member,live!.id,true])).rejects.toThrow(/Own upcoming reservation/);
    await expect(as(outsider,privacy,[outsider,live!.id,true])).rejects.toThrow(/Own upcoming reservation/);
    await as(member,privacy,[member,live!.id,true]);
    expect(await calendar(partner)).toEqual([]);
    expect(await calendar(member)).toMatchObject([{kind:"live"},{kind:"private"}]);
    expect(await as(member,"SELECT * FROM my_live_privacy_overrides($1)",[member])).toEqual([{session_id:live!.id}]);
    expect(await as(partner,"SELECT * FROM my_live_privacy_overrides($1)",[member])).toEqual([]);
    await as(member,privacy,[member,live!.id,false]);
    expect(await calendar(partner)).toMatchObject([{kind:"partner_live"}]);
    await as(
      member,
      "UPDATE notification_preferences SET share_live_activity=false WHERE user_id=$1",
      [member],
    );
    expect(await calendar(partner)).toEqual([]);
  });
});

describe("asynchronous partner workout invitations", () => {
  const workout = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const protectedWorkout = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  beforeEach(async () => {
    await db.query(
      `INSERT INTO video_uploads(guid,user_id,library_id,access_scope) VALUES($1,$2,'999','program')`,
      [protectedWorkout, trainer],
    );
    await db.query(
      `INSERT INTO trainer_videos(id,user_id,title,category,path,access_scope,review_status,minutes)
       VALUES($1,$3,'Public strength','Strength','bunny:123:'||$1::uuid::text,'public','approved',20),
             ($2,$3,'Premium workout','Strength','bunny:999:'||$2::uuid::text,'program','approved',20)`,
      [workout, protectedWorkout, trainer],
    );
  });
  function inbox(user: string) {
    return as(user, "SELECT * FROM list_member_workout_invitations()");
  }
  function send(target = partner, video = workout) {
    return as(member, "SELECT send_member_workout_invitation($1,$2)", [
      target,
      video,
    ]);
  }
  async function accept(user: string, invite: unknown, days = 2) {
    return as(
      user,
      "SELECT respond_member_workout_invitation($1,true,now()+$2::int*interval '1 day')",
      [invite, days],
    );
  }

  it("requires a mutual partner and public content, then schedules only for the accepting member", async () => {
    await pair(partner, false);
    await expect(send()).rejects.toThrow("mutual accountability partner");
    await as(
      partner,
      "UPDATE friendships SET partner=true WHERE friend_id=$1",
      [member],
    );
    await expect(send(partner, protectedWorkout)).rejects.toThrow(
      "public workout",
    );
    await expect(send(outsider)).rejects.toThrow(
      "mutual accountability partner",
    );
    await send();
    await send();
    expect(await inbox(member)).toMatchObject([
      { incoming: false, state: "pending" },
    ]);
    const received = await inbox(partner);
    expect(received).toMatchObject([
      { incoming: true, state: "pending", workout_id: workout },
    ]);
    expect(await inbox(outsider)).toEqual([]);
    expect(await inbox(admin)).toEqual([]);
    expect(await calendar(partner)).toEqual([]);
    const id = received[0]?.["id"];
    await expect(accept(member, id)).rejects.toThrow("unavailable");
    await expect(accept(outsider, id)).rejects.toThrow("unavailable");
    await accept(partner, id);
    const scheduled = await calendar(partner);
    await accept(partner, id, 4);
    expect(await calendar(partner)).toEqual(scheduled);
    expect(scheduled).toMatchObject([
      {
        kind: "plan",
        title: "Public strength",
        workout_id: workout,
        shared_with: [],
      },
    ]);
    expect(await inbox(member)).toMatchObject([
      { incoming: false, state: "accepted" },
    ]);
    expect(await calendar(member)).toEqual([]);
    expect(JSON.stringify(await inbox(member))).not.toContain("starts_at");
    expect(
      (
        await db.query(`SELECT
      (SELECT count(*)::int FROM checkout_payment_state) payments,
      (SELECT count(*)::int FROM member_workout_log) workouts,
      (SELECT count(*)::int FROM creator_playbacks) playbacks`)
      ).rows,
    ).toEqual([{ payments: 0, workouts: 0, playbacks: 0 }]);
    await db.query(
      "UPDATE trainer_videos SET review_status='rejected' WHERE id=$1",
      [workout],
    );
    expect(await inbox(partner)).toEqual([]);
    expect(await calendar(partner)).toMatchObject([{ workout_id: null }]);
  });

  it("keeps declines, withdrawal, and block revocation separate from private planning", async () => {
    await pair();
    await send();
    const first = (await inbox(partner))[0]?.["id"];
    await as(partner, "SELECT respond_member_workout_invitation($1,false)", [
      first,
    ]);
    await as(partner, "SELECT respond_member_workout_invitation($1,false)", [
      first,
    ]);
    expect(await inbox(member)).toMatchObject([{ state: "declined" }]);
    await expect(accept(partner, first)).rejects.toThrow("already answered");
    expect(await calendar(partner)).toEqual([]);

    await send();
    const second = (await inbox(member)).find(
      (entry) => entry["state"] === "pending",
    )?.["id"];
    await as(outsider, "SELECT withdraw_member_workout_invitation($1)", [
      second,
    ]);
    expect(await inbox(partner)).toHaveLength(2);
    await as(member, "SELECT withdraw_member_workout_invitation($1)", [second]);
    await expect(accept(partner, second)).rejects.toThrow("unavailable");

    await send();
    const third = (await inbox(member)).find(
      (entry) => entry["state"] === "pending",
    )?.["id"];
    await as(
      partner,
      "INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",
      [partner, member],
    );
    expect(await inbox(partner)).toEqual([]);
    await as(
      partner,
      "UPDATE message_controls SET blocked=false WHERE other_id=$1",
      [member],
    );
    expect(await inbox(partner)).toEqual([]);
    await expect(accept(partner, third)).rejects.toThrow("unavailable");
    await send();
    const fresh = (await inbox(partner))[0]?.["id"];
    expect(fresh).not.toEqual(third);
    await as(member, "SELECT unfriend_user($1)", [partner]);
    expect(await inbox(partner)).toEqual([]);
    await expect(accept(partner, fresh)).rejects.toThrow("unavailable");
  });
});

it("creates weekly plans atomically without sharing, duplicates, or overwriting edits", async () => {
  const second = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const extra = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const series = "SELECT save_member_calendar_series($1,$2,$3)";
  const starts = [1, 8, 15].map((day) =>
    new Date(Date.now() + day * 86_400_000).toISOString(),
  );
  const args = [[plan, second], "Weekly private walk", starts.slice(0, 2)];
  await pair();
  await expect(as(null, series, args)).rejects.toThrow("permission");
  await expect(as(trainer, series, args)).rejects.toThrow("Member account required");
  await expect(as(member, series, [[plan, plan], args[1], args[2]])).rejects.toThrow(
    "two to twelve weekly occurrences",
  );
  await expect(as(member, series, [[plan, second], args[1], [starts[0], "infinity"]])).rejects.toThrow(
    "two to twelve weekly occurrences",
  );
  await as(member, series, args);
  await as(member, series, args);
  expect(await calendar(member)).toMatchObject([
    { id: plan, title: args[1], shared_with: [] },
    { id: second, title: args[1], shared_with: [] },
  ]);
  expect(await calendar(partner)).toEqual([]);
  await save("Updated first occurrence", 2);
  await expect(
    as(member, series, [[plan, second, extra], args[1], starts]),
  ).rejects.toThrow("already exists with different details");
  expect(await calendar(member)).toMatchObject([
    { id: plan, title: "Updated first occurrence" },
    { id: second, title: args[1] },
  ]);
  await as(member, "SELECT delete_member_calendar_plan($1)", [second]);
  expect(await calendar(member)).toMatchObject([
    { id: plan, title: "Updated first occurrence" },
  ]);
});


it("queues opted-in private plan notices once, honors quiet hours and stops after cancellation",async()=>{
  await pair();
  const reminder="SELECT set_member_calendar_reminder($1,$2,$3)";
  const queue="SELECT queue_private_calendar_reminders($1::timestamptz) AS n";
  await as(member,"SELECT save_member_calendar_plan($1,$2,now()+interval '1 hour')",[plan,"Sensitive plan title never in notice"]);
  const due=(await db.query<{due:string}>("SELECT (now()+interval '45 minutes')::text AS due")).rows[0]!.due;
  expect((await db.query(queue,[due])).rows).toEqual([{n:0}]);
  await expect(as(partner,reminder,[member,plan,30])).rejects.toThrow(/Member and valid reminder/);
  await as(member,reminder,[member,plan,30]);
  expect(await as(partner,"SELECT * FROM list_member_calendar_reminders($1)",[member])).toEqual([]);
  const minute=(await db.query<{minute:number}>("SELECT (extract(hour FROM $1::timestamptz AT TIME ZONE 'UTC')*60+extract(minute FROM $1::timestamptz AT TIME ZONE 'UTC'))::int AS minute",[due])).rows[0]!.minute;
  await db.query("INSERT INTO notification_preferences(user_id,quiet_start,quiet_end,quiet_timezone) VALUES($1,$2,$3,'UTC')",[member,minute,(minute+1)%1440]);
  expect((await db.query(queue,[due])).rows).toEqual([{n:0}]);
  await db.query("UPDATE notification_preferences SET quiet_start=null,quiet_end=null,quiet_timezone=null WHERE user_id=$1",[member]);
  expect((await db.query(queue,[due])).rows).toEqual([{n:1}]);
  expect((await db.query(queue,[due])).rows).toEqual([{n:0}]);
  const notices=await db.query("SELECT user_id,body FROM account_notifications WHERE event_key LIKE 'calendar-plan:%'");
  expect(notices.rows).toEqual([{user_id:member,body:"You have an upcoming personal fitness plan. Open your private calendar to review it."}]);
  await as(member,reminder,[member,plan,0]);
  expect(await as(member,"SELECT * FROM list_member_calendar_reminders($1)",[member])).toEqual([]);
  await as(member,reminder,[member,plan,15]);
  await as(member,"SELECT delete_member_calendar_plan($1)",[plan]);
  expect((await db.query("SELECT count(*)::int AS n FROM member_calendar_reminders")).rows).toEqual([{n:0}]);
  await expect(as(member,queue,[due])).rejects.toThrow(/permission denied/);
});


it("shares only a deliberately written goal summary with a mutual partner and does not revive it after revocation",async()=>{
  const write="SELECT set_member_partner_goal($1,$2,$3)";
  const read="SELECT partner_id,outgoing,summary FROM list_member_partner_goals($1)";
  await pair(partner,false);
  await expect(as(member,write,[member,partner,"Walk twice this week"])).rejects.toThrow(/Mutual accountability partner/);
  await as(partner,"UPDATE friendships SET partner=true WHERE friend_id=$1",[member]);
  await as(member,write,[member,partner,"Walk twice this week"]);
  expect(await as(member,read,[member])).toEqual([{partner_id:partner,outgoing:true,summary:"Walk twice this week"}]);
  expect(await as(partner,read,[partner])).toEqual([{partner_id:member,outgoing:false,summary:"Walk twice this week"}]);
  expect(await as(outsider,read,[outsider])).toEqual([]);
  expect(await as(partner,read,[member])).toEqual([]);
  await expect(as(partner,write,[member,partner,null])).rejects.toThrow(/Member and partner required/);
  await as(member,write,[member,partner,null]);
  expect(await as(partner,read,[partner])).toEqual([]);
  await as(member,write,[member,partner,"New summary"]);
  await as(partner,"UPDATE friendships SET partner=false WHERE friend_id=$1",[member]);
  await as(partner,"UPDATE friendships SET partner=true WHERE friend_id=$1",[member]);
  expect(await as(partner,read,[partner])).toEqual([]);
  await as(member,write,[member,partner,"New explicit share"]);
  await as(partner,"INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[partner,member]);
  await as(partner,"UPDATE message_controls SET blocked=false WHERE other_id=$1",[member]);
  expect(await as(partner,read,[partner])).toEqual([]);
  await expect(as(outsider,"SELECT * FROM member_partner_goal_shares")).rejects.toThrow(/permission denied/);
});


it("includes only the owner's new fitness data in the extended download",async()=>{
  await pair();
  await as(member,"SELECT save_member_matching_preferences($1,$2::jsonb)",[member,JSON.stringify({fitness_interests:"Walking"})]);
  await as(partner,"SELECT save_member_matching_preferences($1,$2::jsonb)",[partner,JSON.stringify({fitness_interests:"Partner private answers"})]);
  await as(member,"SELECT save_member_calendar_plan($1,$2,now()+interval '1 day')",[plan,"Own private plan"]);
  await as(member,"SELECT set_member_calendar_reminder($1,$2,30)",[member,plan]);
  await as(member,"SELECT set_member_partner_goal($1,$2,$3)",[member,partner,"My deliberately shared summary"]);
  await as(partner,"SELECT set_member_partner_goal($1,$2,$3)",[partner,member,"Partner incoming summary"]);
  const result=await as(member,"SELECT export_my_fitness_data($1) AS export",[member]);
  expect(result).toMatchObject([{export:{format_version:2,matching_preferences:{fitness_interests:"Walking"},calendar_plans:[{id:plan,title:"Own private plan",reminder_minutes:30}],own_shared_goal_summaries:[{summary:"My deliberately shared summary"}],workout_playback_progress:[],live_privacy_overrides:[]}}]);
  expect(JSON.stringify(result)).not.toContain("Partner private answers");
  expect(JSON.stringify(result)).not.toContain("Partner incoming summary");
  await expect(as(partner,"SELECT export_my_fitness_extensions($1)",[member])).rejects.toThrow(/Member account access required/);
  await expect(as(null,"SELECT export_my_fitness_extensions($1)",[member])).rejects.toThrow(/permission denied/);
  await expect(as(trainer,"SELECT export_my_fitness_extensions($1)",[trainer])).rejects.toThrow(/Member account access required/);
});
