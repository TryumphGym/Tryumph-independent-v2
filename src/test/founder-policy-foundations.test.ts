// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const trainer = "10000000-0000-4000-8000-000000000001";
const member = "10000000-0000-4000-8000-000000000002";
const editor = "10000000-0000-4000-8000-000000000003";
const event = "10000000-0000-4000-8000-000000000004";
const campaign = "10000000-0000-4000-8000-000000000005";
const breakId = "10000000-0000-4000-8000-000000000006";
const slot = "10000000-0000-4000-8000-000000000007";
const path = `${trainer}/insurance/10000000-0000-4000-8000-000000000008`;
let db: PGlite;

async function actor(id: string | null, sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT policy_actor");
  try {
    const role = id === "service_role" ? "service_role" : id ? "authenticated" : "anon";
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [role === "authenticated" ? id : ""]);
    await db.exec(`SET ROLE ${role}`);
    const result = await db.query<Record<string, unknown>>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT policy_actor");
    return result.rows;
  } catch (error) {
    await db.exec("ROLLBACK TO SAVEPOINT policy_actor; RELEASE SAVEPOINT policy_actor");
    throw error;
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [[trainer, "trainer"], [member, "member"], [editor, "member"]]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { name: "Synthetic", requested_role: role }]);
  }
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [editor]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),$2)",[trainer,editor]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_synthetic',true)",[trainer]);
  await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at) VALUES ($1,$2,'Synthetic','Fixture',now())",
    [event, trainer]);
}, 90_000);
afterAll(() => db?.close());
beforeEach(() => db.exec("BEGIN"));
afterEach(() => db.exec("ROLLBACK"));

it("reports proposed retention cutoffs without disclosing rows or removing data", async () => {
  await db.query(`INSERT INTO live_recordings(egress_id,session_id,trainer_id,status,object_key,updated_at,import_lease_until)
    VALUES ('fixture-old',$1,$2,'completed','private-fixture',now()-interval '31 days',NULL),
           ('fixture-leased',$1,$2,'completed','private-fixture-2',now()-interval '31 days',now()+interval '1 hour')`, [event, trainer]);
  await db.query(`INSERT INTO public_discovery_observations(source,trainer_id,item_id,day,member_key)
    VALUES ('live',$1,$2,current_date-91,'old'), ('live',$1,$2,current_date-10,'recent')`, [trainer, event]);
  await db.query(`INSERT INTO account_deletion_cases(case_id,requested_at,review_state,hold_reason)
    VALUES ($1,now()-interval '31 days','received',NULL), ($2,now()-interval '40 days','on_hold','retention')`, [breakId, slot]);
  await expect(actor(editor,"SELECT retention_review_preview()")).rejects.toThrow(/permission denied/);
  const result = await actor("service_role","SELECT retention_review_preview() report");
  expect(result).toEqual([{ report: {
    asOf: expect.any(String), unlinkedRecordingCandidates: 1, olderDiscoveryObservations: 1,
    deletionCasesAtTarget: 1, deletionCasesOnHold: 1,
  } }]);
  expect((await db.query("SELECT count(*)::int AS count FROM live_recordings")).rows).toEqual([{ count: 2 }]);
  expect((await db.query("SELECT count(*)::int AS count FROM public_discovery_observations")).rows).toEqual([{ count: 2 }]);
  expect((await db.query("SELECT count(*)::int AS count FROM account_deletion_cases")).rows).toEqual([{ count: 2 }]);
});

it("isolates insurance evidence, preserves existing eligibility and protects attached documents", async () => {
  const submit = "SELECT submit_trainer_insurance_evidence($1,'Synthetic insurer', current_date+30,$2) id";
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('trainer-certificates',$1)", [path]);
  const before = await db.query("SELECT trainer_is_eligible($1,false) eligible", [trainer]);
  await expect(actor(member,submit,[trainer,path])).rejects.toThrow("Trainer access");
  await expect(actor(trainer,submit,[trainer,path+"-absent"])).rejects.toThrow("private evidence");
  const [created] = await actor(trainer,submit,[trainer,path]);
  expect(await actor(trainer,submit,[trainer,path])).toEqual([created]);
  expect(await actor(member,"SELECT * FROM trainer_insurance_evidence")).toEqual([]);
  expect(await actor(trainer,"DELETE FROM storage.objects WHERE name=$1 RETURNING name",[path])).toEqual([]);
  await expect(actor(trainer,"SELECT review_trainer_insurance_evidence($1,$2,true)",[trainer,created!['id']])).rejects.toThrow("Administrator");
  await actor(editor,"SELECT review_trainer_insurance_evidence($1,$2,true)",[editor,created!['id']]);
  await expect(actor(editor,"SELECT review_trainer_insurance_evidence($1,$2,false)",[editor,created!['id']])).rejects.toThrow("pending evidence");
  expect(await actor(trainer,"SELECT status FROM trainer_insurance_evidence")).toEqual([{ status: "verified" }]);
  expect((await db.query("SELECT trainer_is_eligible($1,false) eligible", [trainer])).rows).toEqual(before.rows);
});

it("attributes sponsor receipts once, applies the fixed net split and corrects without touching earnings", async () => {
  await db.query("INSERT INTO water_break_campaigns(id,title,creative_url,destination_url,creative_type,active) VALUES($1,'Fixture','https://fixture.invalid/art.jpg','https://fixture.invalid','image',false)",[campaign]);
  await db.query(`INSERT INTO live_sponsor_campaigns(campaign_id,starts_at,ends_at,scope,max_impressions,viewer_daily_cap)
    VALUES($1,now()-interval '1 hour',now()+interval '1 hour','platform',20,2)`,[campaign]);
  await db.query("INSERT INTO live_class_water_breaks(session_id,id,started_at,ends_at) VALUES($1,$2,now(),now()+interval '60 seconds')",[event,breakId]);
  await db.query(`INSERT INTO live_sponsor_delivery_slots(id,session_id,break_id,campaign_id,trainer_id,viewer_key,creative_reference)
    VALUES($1,$2,$3,$4,$5,'fixture','synthetic-creative')`,[slot,event,breakId,campaign,trainer]);
  const submit = "SELECT record_live_sponsor_reconciliation('fixture','receipt-1',$1,$2,'synthetic evidence',$3,$4) id";
  await expect(actor(member,submit,[slot,1,1001,100])).rejects.toThrow(/permission denied/);
  await expect(actor("service_role",submit,[slot,1,1001,100])).rejects.toThrow("eligible impression");
  await db.query("UPDATE live_sponsor_delivery_slots SET impression_at=now() WHERE id=$1",[slot]);
  await expect(actor("service_role",submit,[slot,1,1001,100])).rejects.toThrow("trainer opt-in");
  await db.query("INSERT INTO trainer_live_sponsor_preferences(trainer_id,opted_out) VALUES($1,false)",[trainer]);
  const earningsBefore = await db.query("SELECT count(*) FROM trainer_earnings");
  const created = await actor("service_role",submit,[slot,1,1001,100]);
  expect(await actor("service_role",submit,[slot,1,1001,100])).toEqual(created);
  await expect(actor("service_role",submit,[slot,1,1000,100])).rejects.toThrow("replay conflicts");
  await expect(actor("service_role",submit,[slot,3,300,25])).rejects.toThrow("must follow");
  const summary = "SELECT live_sponsor_reconciliation_summary($1) report";
  expect(await actor("service_role",summary,[trainer])).toEqual([{ report: {
    receipts: 1, grossCents: 1001, feeCents: 100, trainerCents: 450, platformCents: 451,
  } }]);
  expect(await actor("service_role",summary,[member])).toEqual([{ report: {
    receipts: 0, grossCents: 0, feeCents: 0, trainerCents: 0, platformCents: 0,
  } }]);
  await db.query("UPDATE trainer_live_sponsor_preferences SET opted_out=true WHERE trainer_id=$1",[trainer]);
  await actor("service_role",submit,[slot,2,0,0]);
  expect(await actor("service_role",summary,[trainer])).toEqual([{ report: {
    receipts: 1, grossCents: 0, feeCents: 0, trainerCents: 0, platformCents: 0,
  } }]);
  expect((await db.query("SELECT count(*) FROM trainer_earnings")).rows).toEqual(earningsBefore.rows);
});

it("stores insurance rejection feedback only through independent review and leaves eligibility unchanged", async () => {
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('trainer-certificates',$1)", [path]);
  const [item] = await actor(trainer,
    "SELECT submit_trainer_insurance_evidence($1,'Synthetic insurer',current_date+30,$2) id", [trainer,path]);
  const id = item?.["id"];
  const reject = "SELECT review_trainer_insurance_evidence_with_feedback($1,$2,false,$3)";
  await expect(actor(editor,reject,[editor,id," "])).rejects.toThrow("reason");
  await expect(actor(trainer,reject,[trainer,id,"Reviewed fixture"])).rejects.toThrow("Administrator");
  await actor(editor,reject,[editor,id,"  Updated proof required  "]);
  expect(await actor(trainer,"SELECT status,review_note FROM trainer_insurance_evidence"))
    .toEqual([{ status: "rejected", review_note: "Updated proof required" }]);
  expect(await actor(member,"SELECT review_note FROM trainer_insurance_evidence")).toEqual([]);
  await expect(actor(editor,reject,[editor,id,"Conflicting review"])).rejects.toThrow("pending evidence");
  expect((await db.query("SELECT trainer_is_eligible($1,false) eligible", [trainer])).rows).toEqual([{ eligible: true }]);
});

it("limits deletion inventory to the exact case revision and returns counts without changing data", async () => {
  await db.query("INSERT INTO account_deletion_requests(account_id,case_id) VALUES ($1,$2),($3,$4)", [member,breakId,trainer,slot]);
  await db.query("INSERT INTO member_workout_log(user_id,id,title) VALUES ($1,$2,'private fixture'),($3,$4,'unrelated fixture')", [member,breakId,trainer,slot]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('trainer-certificates',$1)", [path]);
  const read = "SELECT preview_deletion_case_inventory($1,$2,$3) value";
  await expect(actor(editor,read,[editor,breakId,0])).rejects.toThrow(/permission denied/);
  await expect(actor("service_role",read,[member,breakId,0])).rejects.toThrow("access required");
  await expect(actor("service_role",read,[editor,breakId,1])).rejects.toThrow("changed");
  const inventory = await actor("service_role",read,[editor,breakId,0]);
  expect(inventory).toEqual([{ value: { linked: true, onHold: false, fitnessGoals: 0, progressEntries: 0,
    manualWorkouts: 1, knownPrivateObjects: 0, authoredPosts: 0, ownedTrybes: 0, privateBookings: 0,
    classPaymentReferences: 0 } }]);
  expect(JSON.stringify(inventory)).not.toContain(member);
  expect(await actor("service_role",read,[editor,slot,0])).toMatchObject([{ value: { knownPrivateObjects: 1 } }]);
  expect((await db.query("SELECT count(*)::int AS count FROM member_workout_log")).rows).toEqual([{ count: 2 }]);
});

it("removes direct Spotlight pricing and eligibility mutation privileges from all browser admins", async () => {
  await expect(actor(editor,"UPDATE spotlight_packages SET price_cents=500 WHERE days=7")).rejects.toThrow(/permission denied/);
  await expect(actor(editor,"UPDATE spotlight_campaigns SET admin_eligible=true")).rejects.toThrow(/permission denied/);
  expect(await actor(editor,"SELECT days FROM spotlight_packages WHERE days=7")).toEqual([{ days: 7 }]);
});
