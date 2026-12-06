// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const otherTrainer = "12111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const session = "55555555-5555-4555-8555-555555555555";
let db: PGlite;

async function actor<T extends object>(
  id: string | null,
  sql: string,
  args: unknown[] = [],
) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      id ?? "",
    ]);
    await db.exec(id ? "SET ROLE authenticated" : "SET ROLE anon");
    const { rows } = await db.query<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT actor");
    return rows;
  } catch (error) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor; RESET ROLE; RELEASE SAVEPOINT actor",
    );
    throw error;
  }
}

async function feed(id: string | null, cursor?: string) {
  const rows = await actor<{
    value: {
      can_submit: boolean;
      has_more: boolean;
      reviews: { id: string; reply: string | null }[];
    };
  }>(id, "SELECT read_trainer_reviews($1,$2) AS value", [
    trainer,
    cursor ?? null,
  ]);
  return rows[0]!.value;
}

async function review(id: string, target = trainer) {
  const rows = await actor<{ value: string }>(
    id,
    "SELECT submit_trainer_review($1,4,'Synthetic review') AS value",
    [target],
  );
  return rows[0]!.value;
}
function reply(actorId: string, reviewId: string) {
  return actor(
    actorId,
    "SELECT reply_to_trainer_review($1,'Synthetic trainer response')",
    [reviewId],
  );
}
function verifiedLive() {
  return db.query(
    "UPDATE live_room_access SET first_joined_at=now() WHERE session_id=$1 AND user_id=$2",
    [session, member],
  );
}
function report(actorId: string, target: string) {
  return actor(
    actorId,
    `INSERT INTO content_reports(reporter_id,target_type,target_id,reason)
    VALUES($1,'trainer_review',$2,'other')`,
    [actorId, target],
  );
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [trainer, "trainer"],
    [otherTrainer, "trainer"],
    [member, "member"],
    [other, "member"],
    [admin, "member"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@fixture.invalid`,
        { requested_role: role, name: "Synthetic actor" },
      ],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES
      ('${trainer}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${admin}'),
      ('${otherTrainer}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${admin}');
    INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES('${trainer}','acct_synthetic',true);
  `);
}, 30000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec(`BEGIN;
    INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status)
      VALUES('${session}','${trainer}','Trainer','Synthetic class',now()+interval '1 minute','live');
    INSERT INTO live_room_access(session_id,user_id,status)
      VALUES('${session}','${member}','paid'),('${session}','${other}','pending');
    INSERT INTO reviews(trainer_id,author_id,author_name,text)
      VALUES('${trainer}','${member}','Legacy member name','Unverified legacy feedback');
  `);
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});

it("restricts submission to actual attendance for the reviewed trainer and blocks direct table/provenance access", async () => {
  await expect(
    actor(null, "SELECT submit_trainer_review($1,5,'Text')", [trainer]),
  ).rejects.toThrow(/permission denied/);
  await expect(review(trainer)).rejects.toThrow("Verified participation");
  await expect(review(other)).rejects.toThrow("Verified participation");
  await expect(review(member)).rejects.toThrow("Verified participation");
  await expect(
    actor(member, "SELECT trainer_review_participation($1,$2)", [
      other,
      trainer,
    ]),
  ).rejects.toThrow(/permission denied/);
  await expect(actor(member, "SELECT * FROM reviews")).rejects.toThrow(
    /permission denied/,
  );
  await expect(
    actor(
      member,
      "INSERT INTO reviews(trainer_id,author_id,author_name,text) VALUES($1,$2,'Fake','Fake')",
      [trainer, member],
    ),
  ).rejects.toThrow(/permission denied/);

  await verifiedLive();
  expect((await feed(member)).can_submit).toBe(true);
  expect((await feed(other)).can_submit).toBe(false);
  await expect(review(member, otherTrainer)).rejects.toThrow(
    "Verified participation",
  );
  const created = await review(member);
  await expect(review(member)).rejects.toThrow("one review per trainer");
  expect(await feed(null)).toEqual({
    can_submit: false,
    has_more: false,
    reviews: [
      {
        id: created,
        stars: 4,
        text: "Synthetic review",
        reply: null,
        created_at: expect.any(String),
        can_reply: false,
      },
    ],
  });
  expect(
    await db.query("SELECT count(*)::int AS total FROM trainer_earnings"),
  ).toMatchObject({ rows: [{ total: 0 }] });
});

it("distinguishes a subscriber reservation from attendance and a private booking from confirmed delivery", async () => {
  const subscriberSession = "65555555-5555-4555-8555-555555555555";
  await db.query(
    `INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status,session_type)
      VALUES($1,$2,'Trainer','Synthetic subscriber class',now()+interval '1 day','scheduled','subscriber')`,
    [subscriberSession, trainer],
  );
  await db.query(
    "INSERT INTO subscriber_live_access(session_id,user_id) VALUES($1,$2)",
    [subscriberSession, member],
  );
  await db.query(
    `INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status,payment_version,both_present_at)
    VALUES('synthetic',$1,$2,current_date,'09:00',now()-interval '2 hours','paid',2,now()-interval '2 hours')`,
    [trainer, other],
  );
  await expect(review(member)).rejects.toThrow("Verified participation");
  await expect(review(other)).rejects.toThrow("Verified participation");
  await db.query(
    "UPDATE subscriber_live_access SET attended_at=now() WHERE user_id=$1",
    [member],
  );
  await db.exec(
    "UPDATE private_session_access SET delivered_at=now() WHERE checkout_id='synthetic'",
  );
  await review(member);
  await review(other);
  expect(
    (
      await db.query(
        "SELECT participation_kind FROM reviews WHERE participation_kind IS NOT NULL ORDER BY 1",
      )
    ).rows,
  ).toEqual([
    { participation_kind: "private" },
    { participation_kind: "subscriber_live" },
  ]);
});

it("allows only the reviewed trainer to respond, snapshots report evidence, and restricts independent moderation", async () => {
  await verifiedLive();
  const reviewId = await review(member);
  expect((await feed(trainer)).reviews[0]).toMatchObject({ can_reply: true });
  await expect(reply(otherTrainer, reviewId)).rejects.toThrow(
    "Only the reviewed trainer",
  );
  await expect(reply(member, reviewId)).rejects.toThrow(
    "Current trainer eligibility",
  );
  await reply(trainer, reviewId);
  await expect(reply(trainer, reviewId)).rejects.toThrow("may respond once");
  await report(other, reviewId);
  const saved = (
    await db.query<{ id: string; evidence: string }>(
      "SELECT id,evidence FROM content_reports",
    )
  ).rows[0]!;
  expect(saved.evidence).toContain("Synthetic trainer response");
  expect(saved.evidence).toContain("Synthetic review");
  expect(saved.evidence).not.toContain(member);
  const moderate = (who: string, part: string, hide: boolean) =>
    actor(
      who,
      "SELECT moderate_trainer_review($1,$2,$3,'Synthetic moderation reason')",
      [saved.id, part, hide],
    );
  await expect(moderate(trainer, "review", true)).rejects.toThrow(
    "Admin moderation",
  );
  await moderate(admin, "reply", true);
  expect((await feed(null)).reviews[0]?.reply).toBeNull();
  expect((await feed(trainer)).reviews[0]).toMatchObject({ can_reply: false });
  await moderate(admin, "review", true);
  expect((await feed(null)).reviews).toEqual([]);
  await expect(report(other, reviewId)).rejects.toThrow(
    "Cannot report inaccessible content",
  );
  await moderate(admin, "review", false);
  await moderate(admin, "reply", false);
  expect((await feed(null)).reviews[0]?.reply).toBe(
    "Synthetic trainer response",
  );
  expect(
    (
      await db.query(
        "SELECT count(*)::int AS total FROM moderation_actions WHERE target_type='trainer_review'",
      )
    ).rows,
  ).toEqual([{ total: 4 }]);
});

it("respects account content restrictions and signed-in blocks", async () => {
  await verifiedLive();
  const reviewId = await review(member);
  await db.query(
    "INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",
    [member, other],
  );
  expect((await feed(other)).reviews).toEqual([]);
  await expect(report(other, reviewId)).rejects.toThrow(
    "Cannot report inaccessible content",
  );
  expect((await feed(null)).reviews).toHaveLength(1);

  await db.query(
    "UPDATE live_room_access SET first_joined_at=now() WHERE session_id=$1 AND user_id=$2",
    [session, other],
  );
  await db.query(
    "INSERT INTO account_restrictions(user_id,scope,reason,admin_id,active) VALUES($1,'content','Fixture',$2,true)",
    [other, admin],
  );
  await expect(review(other)).rejects.toThrow("Verified participation");
});
