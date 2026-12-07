// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";
import { parseTrybeContentLink } from "@/lib/trybe-content-reference";

const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const workout = "44444444-4444-4444-8444-444444444444";
const protectedWorkout = "55555555-5555-4555-8555-555555555555";
const program = "66666666-6666-4666-8666-666666666666";
const unknown = "77777777-7777-4777-8777-777777777777";
const live = "88888888-8888-4888-8888-888888888888";
const subscriberLive = "99999999-9999-4999-8999-999999999999";
const edition = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const id of [trainer, member, outsider]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { name: "Synthetic", requested_role: id === trainer ? "trainer" : "member" }]);
  }
  await db.exec(`
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
      VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${outsider}');
    INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES('${trainer}','acct_fixture_trybe_ref',true);
    INSERT INTO video_uploads(guid,user_id,library_id,access_scope)
      VALUES('${protectedWorkout}','${trainer}','999','program');
    INSERT INTO trainer_videos(id,user_id,title,category,path,access_scope,review_status,minutes)
      VALUES('${workout}','${trainer}','Public workout','Strength','bunny:123:${workout}','public','approved',20),
            ('${protectedWorkout}','${trainer}','Protected workout','Strength','bunny:999:${protectedWorkout}','program','approved',20);
    INSERT INTO trainer_programs(id,trainer_id,title,builder_version) VALUES ('${program}','${trainer}','Paid guide',2);
    INSERT INTO program_editions(id,program_id,version,document,review_status)
      VALUES ('${edition}','${program}',1,'{}','approved');
    UPDATE trainer_programs SET current_edition='${edition}',published=true,summary='{"mode":"native","price_cents":1500}' WHERE id='${program}';
    INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,session_type)
      VALUES ('${live}','${trainer}','Synthetic','Public live',now()+interval '15 minutes','scheduled'),
             ('${subscriberLive}','${trainer}','Synthetic','Subscriber live',now()+interval '1 hour','subscriber');
    INSERT INTO trybe_memberships(user_id,trybe_id) VALUES ('${member}','coach-${trainer}');
  `);
}, 60_000);

afterAll(async () => db?.close());

async function attach(actor: string, kind: string, id: string) {
  return asUser(db, actor, `INSERT INTO posts(author_id,author_name,trybe,text,visibility,shared_content_kind,shared_content_id)
    VALUES ($1,'Synthetic',$2,'A shared fixture','private',$3,$4) RETURNING shared_content_id`,
    [actor, `coach-${trainer}`, kind, id]);
}

it("admits public references without exposing posts, issuing access, or creating financial activity", async () => {
  for (const [kind, id] of [["workout", workout], ["program", program], ["live", live], ["trainer",trainer]]) {
    expect((await attach(trainer, kind!, id!)).rows).toEqual([{ shared_content_id: id }]);
  }
  expect((await asUser(db, member, "SELECT shared_content_id FROM posts WHERE shared_content_id IS NOT NULL")).rows).toHaveLength(4);
  expect((await asUser(db, outsider, "SELECT shared_content_id FROM posts WHERE shared_content_id IS NOT NULL")).rows).toEqual([]);
  expect((await asUser(db, member, "SELECT id FROM program_editions WHERE id=$1", [edition])).rows).toEqual([]);
  expect((await db.query("SELECT (SELECT count(*)::int FROM live_room_access) live, (SELECT count(*)::int FROM program_orders) orders, (SELECT count(*)::int FROM program_enrollments) enrollments")).rows)
    .toEqual([{ live: 0, orders: 0, enrollments: 0 }]);
});

it("rejects unauthorized audiences, unavailable content and protected items at insertion", async () => {
  for (const [kind, id] of [["workout", protectedWorkout], ["program", unknown], ["live", subscriberLive],["trainer",member]]) {
    await expect(attach(trainer, kind!, id!)).rejects.toThrow("Content is unavailable");
  }
  await expect(attach(outsider, "workout", workout)).rejects.toThrow("row-level security");
  await expect(asUser(db, trainer, "UPDATE posts SET shared_content_id=$1 WHERE shared_content_kind='workout'", [unknown]))
    .rejects.toThrow("permission denied");
  await expect(db.query("UPDATE posts SET shared_content_id=$1 WHERE shared_content_kind='workout'", [unknown]))
    .rejects.toThrow("cannot be edited");
});

it("only accepts exact same-origin catalog references without external links or permission parameters", () => {
  const origin = "https://qa.example.invalid";
  expect(parseTrybeContentLink(`/on-demand?v=${workout}`, origin)).toEqual({ kind: "workout", id: workout });
  expect(parseTrybeContentLink(`${origin}/programs/${program}`, origin)).toEqual({ kind: "program", id: program });
  expect(parseTrybeContentLink(`/live?classId=${live}`, origin)).toEqual({ kind: "live", id: live });
  expect(parseTrybeContentLink(`/trainers/${trainer}`,origin)).toEqual({kind:"trainer",id:trainer});
  for (const value of [`/trainers/${trainer}?preview=private`, `https://evil.invalid/live?classId=${live}`, `/programs/${program}?payment=received`, `/live?classId=${live}&classId=${live}`, `/live?classId=${live}#another`, "/api/private/asset"]) {
    expect(parseTrybeContentLink(value, origin)).toBeNull();
  }
});
