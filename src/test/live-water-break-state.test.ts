// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const host = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const session = "55555555-5555-4555-8555-555555555555";
const first = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
let db: PGlite;

async function actor(
  role: "authenticated" | "service_role",
  id: string,
  sql: string,
  args: unknown[] = [],
) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec(
      role === "authenticated"
        ? "SET ROLE authenticated"
        : "SET ROLE service_role",
    );
    const output = (await db.query<Record<string, unknown>>(sql, args)).rows;
    await db.exec("RESET ROLE; RELEASE SAVEPOINT actor");
    return output;
  } catch (error) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor; RESET ROLE; RELEASE SAVEPOINT actor",
    );
    throw error;
  }
}
function service(sql: string, args: unknown[] = []) {
  return actor("service_role", "", sql, args);
}
async function read(id: string) {
  const rows = await service("SELECT read_live_water_break($1,$2) value", [
    id,
    session,
  ]);
  return rows[0]?.["value"];
}

async function command(actorId: string, breakId: string, action: string) {
  const rows = await service("SELECT set_live_water_break($1,$2,$3,$4) value", [
    actorId,
    session,
    breakId,
    action,
  ]);
  return rows[0]?.["value"];
}

beforeAll(async () => {
  db = await createTestDatabase("0192_live_sponsor_reporting.sql");
  for (const [id, role, name] of [
    [host, "trainer", "Host fixture"],
    [member, "member", "Member fixture"],
    [other, "member", "Other fixture"],
    [admin, "member", "Safety fixture"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { requested_role: role, name }],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES
      ('${host}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${admin}');
    INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES('${host}','acct_synthetic',true);
  `);
}, 90_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec(`BEGIN;
    INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status)
      VALUES('${session}','${host}','Host','Synthetic class',now()+interval '1 minute','live');
    INSERT INTO live_room_access(session_id,user_id,status)
      VALUES('${session}','${member}','paid'),('${session}','${other}','pending');
  `);
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
async function verifyAttendance() {
  await db.query(
    "UPDATE live_room_access SET first_joined_at=now() WHERE session_id=$1 AND user_id=$2",
    [session, member],
  );
}

it("requires verified admission and reserves writes for the eligible host", async () => {
  await expect(read(member)).rejects.toThrow("Verified classroom attendance");
  await expect(read(other)).rejects.toThrow("Verified classroom attendance");
  await expect(read(admin)).rejects.toThrow("Verified classroom attendance");
  await expect(
    actor("authenticated", member, "SELECT * FROM live_class_water_breaks"),
  ).rejects.toThrow("permission");
  await expect(
    actor(
      "authenticated",
      host,
      "SELECT set_live_water_break($1,$2,$3,'start')",
      [host, session, first],
    ),
  ).rejects.toThrow("permission");
  await expect(
    service("SELECT * FROM live_class_water_breaks"),
  ).rejects.toThrow("permission");
  await verifyAttendance();
  await expect(command(member, first, "start")).rejects.toThrow(
    "hosting trainer",
  );
  await expect(read(member)).resolves.toMatchObject({
    isHost: false,
    breakId: null,
  });
  await expect(command(host, first, "start")).resolves.toMatchObject({
    isHost: true,
    breakId: first,
  });
  await expect(read(member)).resolves.toMatchObject({
    isHost: false,
    breakId: first,
  });
  await expect(command(member, first, "resume")).rejects.toThrow(
    "hosting trainer",
  );
  await db.exec(
    `UPDATE live_room_access SET first_joined_at=NULL WHERE session_id='${session}'`,
  );
  await expect(read(member)).rejects.toThrow();
});

it("ends immediately and makes delayed and competing commands idempotent", async () => {
  await expect(command(host, first, "start")).resolves.toMatchObject({
    breakId: first,
  });
  const active = (await read(host)) as { endsAt: string };
  await expect(command(host, first, "start")).resolves.toMatchObject({
    endsAt: active.endsAt,
  });
  await expect(command(host, second, "start")).resolves.toMatchObject({
    breakId: first,
  });
  await expect(command(host, first, "resume")).resolves.toMatchObject({
    breakId: null,
    endsAt: null,
  });
  await expect(command(host, first, "start")).resolves.toMatchObject({
    breakId: null,
  });
  await expect(command(host, second, "start")).resolves.toMatchObject({
    breakId: null,
  });
  const next = crypto.randomUUID();
  await expect(command(host, next, "start")).resolves.toMatchObject({
    breakId: next,
  });
  await expect(command(host, first, "resume")).resolves.toMatchObject({
    breakId: next,
  });
});

it("automatically expires and leaves attendance, access and admission earnings untouched", async () => {
  await verifyAttendance();
  const snapshot = () =>
    db.query(`
    SELECT row_to_json(a) AS access FROM live_room_access a ORDER BY a.user_id
  `);
  const before = await snapshot();
  await command(host, first, "start");
  await db.exec(`UPDATE live_class_water_breaks
    SET started_at=now()-interval '120 seconds', ends_at=now()-interval '60 seconds'
    WHERE id='${first}'`);
  await expect(read(member)).resolves.toMatchObject({
    breakId: null,
    endsAt: null,
  });
  await expect(command(host, first, "start")).resolves.toMatchObject({
    breakId: null,
  });
  expect(await snapshot()).toEqual(before);
  expect(
    (await db.query("SELECT count(*)::int AS count FROM trainer_earnings"))
      .rows,
  ).toEqual([{ count: 0 }]);
});

const campaign = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

async function sponsorFixture() {
  await verifyAttendance();
  await command(host, first, "start");
  await db.exec(`
    INSERT INTO water_break_campaigns(id,title,creative_url,destination_url)
      VALUES('${campaign}','Fixture sponsor','https://assets.example.invalid/image.png','https://example.invalid');
    INSERT INTO live_sponsor_campaigns(campaign_id,enabled,creative_approved,sponsor_eligible,
      starts_at,ends_at,scope,max_impressions,viewer_daily_cap)
      VALUES('${campaign}',true,true,true,now()-interval '1 hour',now()+interval '1 hour','platform',1,1);
  `);
}

async function issue(userId: string, breakId = first, sessionId = session) {
  return (
    await service("SELECT issue_live_sponsor_slot($1,$2,$3) value", [
      userId,
      sessionId,
      breakId,
    ])
  )[0]?.["value"] as { id: string; kind: string } | null;
}

async function record(slotId: string, event: string, userId = member) {
  return (
    await service("SELECT record_live_sponsor_delivery($1,$2,$3,$4,$5) value", [
      userId,
      session,
      first,
      slotId,
      event,
    ])
  )[0]?.["value"];
}

it("deduplicates sponsor delivery, applies inventory limits, and leaves all billing untouched", async () => {
  await sponsorFixture();
  expect(await issue(member)).toBeNull();
  await db.exec(
    `INSERT INTO trainer_live_sponsor_preferences VALUES('${host}',false)`,
  );
  expect(await issue(host)).toBeNull();
  await expect(issue(other)).rejects.toThrow("Verified classroom attendance");
  const access = () =>
    db.query("SELECT row_to_json(a) FROM live_room_access a ORDER BY user_id");
  const before = await access();
  const slot = await issue(member);
  expect(slot).toMatchObject({ kind: "image" });
  expect(await issue(member)).toEqual(slot);
  expect(await record(slot!.id, "complete")).toBe(false);
  expect(await record(slot!.id, "impression")).toBe(false);
  await db.exec(
    "UPDATE live_sponsor_delivery_slots SET issued_at=clock_timestamp()-interval '6 seconds'",
  );
  expect(await record(slot!.id, "impression")).toBe(true);
  expect(await record(slot!.id, "impression")).toBe(true);
  expect(await record(slot!.id, "complete")).toBe(true);
  expect(await record(slot!.id, "complete")).toBe(true);
  expect(
    (
      await db.query(
        "SELECT count(*)::int AS count FROM live_sponsor_delivery_slots WHERE completed_at IS NOT NULL",
      )
    ).rows,
  ).toEqual([{ count: 1 }]);
  expect(await access()).toEqual(before);
  await db.exec(
    `UPDATE live_room_access SET status='paid',first_joined_at=now() WHERE user_id='${other}'`,
  );
  expect(await issue(other)).toBeNull();
  expect(await record(slot!.id, "impression", other)).toBe(false);
  await expect(
    actor("authenticated", member, "SELECT * FROM live_sponsor_delivery_slots"),
  ).rejects.toThrow("permission");
  await command(host, first, "resume");
  expect(await issue(member)).toBeNull();
  expect(await record(slot!.id, "complete")).toBe(false);
  await command(host, second, "start");
  await db.exec("UPDATE live_sponsor_campaigns SET max_impressions=10");
  expect(await issue(member, second)).toBeNull();
  expect(await issue(other, second)).toMatchObject({ kind: "image" });
  expect(
    (await db.query("SELECT count(*)::int AS count FROM trainer_earnings"))
      .rows,
  ).toEqual([{ count: 0 }]);
});

it("suppresses sponsorship after creative edits and for subscriber classrooms", async () => {
  await sponsorFixture();
  await db.exec(
    `INSERT INTO trainer_live_sponsor_preferences VALUES('${host}',false)`,
  );
  const slot = await issue(member);
  expect(slot?.id).toBeTruthy();
  await db.exec(
    `UPDATE water_break_campaigns SET title='Unapproved creative' WHERE id='${campaign}'`,
  );
  expect(await issue(member)).toBeNull();
  expect(await record(slot!.id, "impression")).toBe(false);
  const subscribers = crypto.randomUUID();
  await db.exec(`UPDATE live_sponsor_campaigns SET enabled=true,creative_approved=true,sponsor_eligible=true;
    INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status,session_type)
      VALUES('${subscribers}','${host}','Host','Subscriber class',now(),'live','subscriber');
    INSERT INTO live_room_access(session_id,user_id,status,first_joined_at)
      VALUES('${subscribers}','${member}','paid',now());`);
  await service("SELECT set_live_water_break($1,$2,$3,'start')", [host, subscribers, second]);
  expect(await issue(member, second, subscribers)).toBeNull();
});

it("keeps subscriber admission ad-free in a public drop-in class", async () => {
  await sponsorFixture();
  await db.exec(`
    INSERT INTO trainer_live_sponsor_preferences VALUES('${host}',false);
    INSERT INTO subscriber_live_access(session_id,user_id,attended_at)
      VALUES('${session}','${member}',now());
    UPDATE live_room_access SET status='paid',first_joined_at=now()
      WHERE user_id='${other}';
  `);
  expect(await issue(member)).toBeNull();
  expect(await issue(other)).toMatchObject({ kind: "image" });
});
