// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const first = "https://fcm.googleapis.com/fcm/send/fixture-first";
const second = "https://fcm.googleapis.com/fcm/send/fixture-second";
let db: PGlite;
type Claim = {
  reminder_id: string;
  endpoint: string;
  lease_token: string;
  body: string;
};
async function as<T>(
  role: "authenticated" | "service_role",
  sql: string,
  args: unknown[] = [],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    role === "authenticated" ? member : "",
  ]);
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}
const claim = () =>
  as<Claim>("service_role", "SELECT * FROM claim_due_live_push_deliveries(24)");
const finish = async (item: Claim, status: string) =>
  as(
    "service_role",
    "SELECT finish_live_push_delivery($1,$2,$3,$4,NULL,'key','auth') done",
    [item.reminder_id, item.endpoint, item.lease_token, status],
  );
const sent = async (id: string) =>
  (
    await db.query<{ sent: boolean }>(
      "SELECT sent FROM push_reminders WHERE id=$1",
      [id],
    )
  ).rows[0]?.sent;

async function fixture(delay: string, reserved = true) {
  // Independently exercise overlapping reminder deadlines without testing the calendar allocator here.
  await db.query("DELETE FROM trainer_busy WHERE trainer_id=$1", [trainer]);
  const session = (
    await db.query<{ id: string }>(
      "INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at) VALUES($1,'Coach','Fixture class',date_trunc('milliseconds',now())+$2::interval) RETURNING id",
      [trainer, delay],
    )
  ).rows[0]!.id;
  if (reserved)
    await db.query(
      "INSERT INTO live_room_access(session_id,user_id,status) VALUES($1,$2,'pending')",
      [session, member],
    );
  const reminder = (
    await db.query<{ id: string }>(
      "INSERT INTO push_reminders(user_id,live_id,body,fire_at) SELECT $1,id::text,'Client-supplied body',starts_at-interval '10 minutes' FROM live_sessions WHERE id=$2 RETURNING id",
      [member, session],
    )
  ).rows[0]!.id;
  return { session, reminder };
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [trainer, "trainer"],
    [member, "member"],
    [other, "member"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { requested_role: role, name: role }],
    );
  }
  await db.query(
    "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),$2)",
    [trainer, other],
  );
  await db.query(
    "INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES ($1,'acct_fixture_push',true)",
    [trainer],
  );
  await db.query(
    "INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES($1,$2,'key','auth'),($1,$3,'key','auth')",
    [member, first, second],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.query("DELETE FROM push_reminders WHERE user_id=$1", [member]);
});

it("leases each device once and retries only the transient device without losing the reminder", async () => {
  const { reminder } = await fixture("9 minutes");
  await expect(
    as("authenticated", "SELECT * FROM claim_due_live_push_deliveries()"),
  ).rejects.toThrow("permission");
  const items = (await claim()).sort((a, b) =>
    a.endpoint.localeCompare(b.endpoint),
  );
  expect(items.map((item) => item.endpoint)).toEqual([first, second]);
  expect(items.map((item) => item.body)).toEqual([
    "Fixture class starts soon.",
    "Fixture class starts soon.",
  ]);
  expect(await claim()).toEqual([]);
  await finish(items[0]!, "delivered");
  await finish(items[1]!, "retry");
  expect(await sent(reminder)).toBe(false);
  expect(await claim()).toEqual([]);
  await db.query(
    "UPDATE push_reminder_deliveries SET next_attempt_at=now()-interval '1 second' WHERE reminder_id=$1 AND endpoint=$2",
    [reminder, second],
  );
  const retried = await claim();
  expect(retried.map((item) => item.endpoint)).toEqual([second]);
  expect(retried[0]!.lease_token).not.toBe(items[1]!.lease_token);
  expect(await finish(items[1]!, "delivered")).toEqual([{ done: false }]);
  expect(await finish(retried[0]!, "delivered")).toEqual([{ done: true }]);
  expect(await sent(reminder)).toBe(true);
  expect(await claim()).toEqual([]);
});

it("recovers an abandoned lease and does not remove a replaced subscription key", async () => {
  const { reminder } = await fixture("9 minutes");
  const items = (await claim()).sort((a, b) =>
    a.endpoint.localeCompare(b.endpoint),
  );
  await finish(items[0]!, "delivered");
  await db.query(
    "UPDATE push_reminder_deliveries SET lease_expires_at=now()-interval '1 second' WHERE reminder_id=$1 AND endpoint=$2",
    [reminder, second],
  );
  const replacement = (await claim())[0]!;
  expect(replacement.lease_token).not.toBe(items[1]!.lease_token);
  await db.query(
    "UPDATE push_subscriptions SET p256dh='rotated' WHERE endpoint=$1",
    [second],
  );
  expect(await finish(replacement, "gone")).toEqual([{ done: true }]);
  expect(
    (
      await db.query(
        "SELECT p256dh FROM push_subscriptions WHERE endpoint=$1",
        [second],
      )
    ).rows,
  ).toEqual([{ p256dh: "rotated" }]);
});

it("never claims future, expired, cancelled, or unreserved reminders", async () => {
  const future = await fixture("15 minutes");
  const expired = await fixture("1 millisecond");
  const unreserved = await fixture("9 minutes", false);
  const canceled = await fixture("9 minutes");
  await db.query("UPDATE live_sessions SET status='cancelled' WHERE id=$1", [
    canceled.session,
  ]);
  const optedOut = await fixture("9 minutes");
  await db.query(
    "INSERT INTO notification_preferences(user_id,session_updates) VALUES($1,false)",
    [member],
  );
  expect(await claim()).toEqual([]);
  expect(await sent(future.reminder)).toBe(false);
  expect(await sent(expired.reminder)).toBe(true);
  expect(await sent(unreserved.reminder)).toBe(true);
  expect(await sent(canceled.reminder)).toBe(true);
  expect(await sent(optedOut.reminder)).toBe(true);
});

it("generates owned membership reminders from reservations, rechecking entitlement before delivery", async () => {
  await db.query(`INSERT INTO notification_preferences(user_id,session_updates) VALUES($1,true)
    ON CONFLICT(user_id) DO UPDATE SET session_updates=true`, [member]);
  const { session, reminder } = await fixture("9 minutes", false);
  await db.query("DELETE FROM push_reminders WHERE id=$1", [reminder]);
  await db.exec(`
    INSERT INTO creator_offers(trainer_id,title,price_cents) VALUES('${trainer}','Fixture membership',1500);
    INSERT INTO creator_prices(trainer_id,revision,price_cents) VALUES('${trainer}',1,1500);
    WITH booking AS (
      INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,
        destination,subscription_id,state,billing_status)
      VALUES('${member}','${trainer}',1,1500,1000,'fixture','fixture-destination','fixture-reminder-sub','confirmed','active')
      RETURNING id
    )
    INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,
      fee_cents,commission_bps,fulfillable,period_start,period_end,paid_at)
    SELECT id,'fixture-reminder-invoice','fixture-reminder-intent','${member}','${trainer}','fixture-destination',1500,
      50,1000,true,now()-interval '10 days',now()+interval '20 days',now()-interval '10 days' FROM booking;
    INSERT INTO subscriber_live_access(session_id,user_id,hold_until)
    VALUES('${session}','${member}',now()+interval '20 minutes');
  `);
  const classes = "SELECT id FROM my_live_reminder_classes($1) WHERE id=$2";
  expect(await as("authenticated", classes, [member, session])).toEqual([{ id: session }]);
  await expect(as("authenticated", classes, [other, session])).rejects.toThrow("Expected reminder account");
  await expect(as("authenticated",
    "INSERT INTO push_reminders(user_id,live_id,body,fire_at) VALUES($1,$2,'Forged reminder',now())",
    [member,session])).rejects.toThrow(/permission denied/);
  await as("service_role", "SELECT generate_live_session_reminders()");
  await as("service_role", "SELECT generate_live_session_reminders()");
  expect((await db.query("SELECT body FROM push_reminders WHERE live_id=$1", [session])).rows)
    .toEqual([{ body: "A live class you reserved starts soon." }]);
  expect((await db.query("SELECT body FROM account_notifications WHERE user_id=$1 AND href=$2", [member, "/live?classId="+session])).rows)
    .toEqual([{ body: "Fixture class starts within 10 minutes. Included with your eligible membership." }]);
  await db.query("UPDATE creator_receipts SET refunded_cents=price_cents WHERE invoice_id='fixture-reminder-invoice'");
  expect(await as("authenticated", classes, [member, session])).toEqual([]);
  await claim();
  expect((await db.query("SELECT sent FROM push_reminders WHERE live_id=$1", [session])).rows)
    .toEqual([{ sent: true }]);
});
