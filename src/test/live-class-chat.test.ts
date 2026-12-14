// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const host = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const session = "55555555-5555-4555-8555-555555555555";
const message = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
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
async function chat(id: string) {
  const rows = await service("SELECT read_live_class_chat($1,$2) value", [
    id,
    session,
  ]);
  return rows[0]?.["value"];
}
function send(id: string, value: string, key = message) {
  return service("SELECT send_live_class_chat($1,$2,$3,$4)", [
    id,
    session,
    key,
    value,
  ]);
}

beforeAll(async () => {
  db = await createTestDatabase();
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
}, 30000);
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

it("requires verified admission without creating wallet, attendance, or earnings state", async () => {
  await expect(chat(member)).rejects.toThrow("Verified classroom attendance");
  await expect(chat(other)).rejects.toThrow("Verified classroom attendance");
  await expect(chat(admin)).rejects.toThrow("Verified classroom attendance");
  await expect(
    actor("authenticated", member, "SELECT * FROM live_class_chat_messages"),
  ).rejects.toThrow("permission");
  await expect(
    actor("authenticated", member, "SELECT read_live_class_chat($1,$2)", [
      member,
      session,
    ]),
  ).rejects.toThrow("permission");
  await verifyAttendance();
  await send(member, "  A synthetic class question. ");
  await send(member, "A synthetic class question.");
  expect(await chat(host)).toMatchObject({
    isHost: true,
    paused: false,
    messages: [
      {
        id: message,
        name: "Member fixture",
        text: "A synthetic class question.",
        mine: false,
      },
    ],
  });
  expect(await chat(member)).toMatchObject({
    isHost: false,
    messages: [{ mine: true }],
  });
  await expect(send(member, "Different content")).rejects.toThrow(
    "identity conflict",
  );
  await expect(send(member, "a\nb", crypto.randomUUID())).rejects.toThrow(
    "Invalid classroom",
  );
  for (let index = 0; index < 4; index++)
    await send(member, `Message ${index}`, crypto.randomUUID());
  await expect(
    send(member, "Rate limited", crypto.randomUUID()),
  ).rejects.toThrow("Slow down");
  expect(
    (
      await db.query(`SELECT
    (SELECT count(*)::int FROM wallet_redemptions) AS payments,
    (SELECT count(*)::int FROM trainer_earnings) AS earnings,
    (SELECT count(*)::int FROM subscriber_live_access) AS allowances,
    (SELECT count(*)::int FROM live_recordings) AS recordings`)
    ).rows,
  ).toEqual([{ payments: 0, earnings: 0, allowances: 0, recordings: 0 }]);
  await db.query("UPDATE live_sessions SET status='cancelled' WHERE id=$1", [
    session,
  ]);
  await expect(chat(host)).rejects.toThrow("Verified classroom attendance");
});

it("supports host pause/hide and authorized reports without exposing unrelated message content", async () => {
  await verifyAttendance();
  await expect(
    service("SELECT moderate_live_class_chat($1,$2,'pause',true)", [
      member,
      session,
    ]),
  ).rejects.toThrow("Only the trainer");
  await service("SELECT moderate_live_class_chat($1,$2,'pause',true)", [
    host,
    session,
  ]);
  await expect(send(member, "Cannot post")).rejects.toThrow("paused chat");
  await service("SELECT moderate_live_class_chat($1,$2,'pause',false)", [
    host,
    session,
  ]);
  await send(member, "Moderated class discussion");
  await expect(
    actor(
      "authenticated",
      member,
      "INSERT INTO content_reports(reporter_id,target_type,target_id,reason) VALUES($1,'live_chat',$2,'spam')",
      [member, message],
    ),
  ).rejects.toThrow("Verified classroom report");
  await expect(
    service("SELECT report_live_class_chat($1,$2,$3,'spam','')", [
      other,
      session,
      message,
    ]),
  ).rejects.toThrow("Verified classroom");
  await service(
    "SELECT report_live_class_chat($1,$2,$3,'spam','Synthetic safety evidence')",
    [host, session, message],
  );
  await service(
    "SELECT report_live_class_chat($1,$2,$3,'spam','Synthetic duplicate')",
    [host, session, message],
  );
  await service("SELECT moderate_live_class_chat($1,$2,'hide',true,$3)", [
    host,
    session,
    message,
  ]);
  expect(await chat(member)).toMatchObject({ messages: [] });
  expect(
    await actor(
      "authenticated",
      admin,
      "SELECT evidence FROM content_reports WHERE target_type='live_chat'",
    ),
  ).toEqual([{ evidence: "Moderated class discussion" }]);
  await db.query(
    "UPDATE live_class_chat_messages SET sent_at=now()-interval '25 hours' WHERE id=$1",
    [message],
  );
  await service("SELECT purge_live_class_chat()");
  expect(
    (await db.query("SELECT id FROM live_class_chat_messages")).rows,
  ).toEqual([]);
  expect(
    await actor(
      "authenticated",
      admin,
      "SELECT evidence FROM content_reports WHERE target_type='live_chat'",
    ),
  ).toEqual([{ evidence: "Moderated class discussion" }]);
});


it("lets only the current host mute a verified attendee, preserves attendance and allows reversal", async () => {
  const mutate = (by: string, participant: string, mute: boolean) =>
    service("SELECT set_live_class_chat_mute($1,$2,$3,$4)", [by, session, participant, mute]);
  await verifyAttendance();
  await expect(mutate(member, host, true)).rejects.toThrow("Only the trainer");
  await expect(mutate(host, other, true)).rejects.toThrow("Verified classroom attendance");
  await expect(actor("authenticated", host, "SELECT set_live_class_chat_mute($1,$2,$3,true)", [
    host, session, member,
  ])).rejects.toThrow("permission");
  await mutate(host, member, true);
  await mutate(host, member, true);
  expect(await chat(host)).toMatchObject({ canSend: true, mutedParticipants: [member] });
  expect(await chat(member)).toMatchObject({ canSend: false, muted: true, mutedParticipants: [] });
  await expect(send(member, "Blocked while muted")).rejects.toThrow("muted");
  await send(host, "Class guidance remains available");
  expect(await chat(member)).toMatchObject({ messages: [{ text: "Class guidance remains available" }] });
  expect((await db.query("SELECT status, first_joined_at IS NOT NULL AS present FROM live_room_access WHERE session_id=$1 AND user_id=$2", [session, member])).rows).toEqual([{ status: "paid", present: true }]);
  await mutate(host, member, false);
  expect(await chat(member)).toMatchObject({ canSend: true, muted: false });
  await send(member, "Posting restored", crypto.randomUUID());
  expect((await db.query("SELECT action FROM moderation_actions WHERE target_id=$1 ORDER BY action", [session])).rows)
    .toEqual([{ action: `mute:${member}` }, { action: `unmute:${member}` }]);
});
