// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const trainer = "44444444-4444-4444-8444-444444444444";
const open = "qa-public-announcements";
const restricted = "qa-invitation-announcements";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const id of [owner, member, outsider, trainer]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { name: "Synthetic", requested_role: id === trainer ? "trainer" : "member" }]);
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${outsider}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
      VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${outsider}');
    INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES
      ('${open}','Open synthetic','${owner}','public'),
      ('${restricted}','Invitation synthetic','${owner}','invitation');
    INSERT INTO trybe_memberships(trybe_id,user_id) VALUES
      ('${open}','${member}'),('${restricted}','${member}'),('coach-${trainer}','${member}');
  `);
}, 60_000);
afterAll(async () => db?.close());

const announce = (
  actor: string,
  group: string,
  visibility = "private",
  body = "Synthetic announcement",
) => asUser(db, actor, `INSERT INTO posts(author_id,author_name,trybe,text,kind,visibility)
  VALUES ($1,'Forged name',$2,$3,'Trybe announcement',$4) RETURNING kind, author_name, official`,
  [actor, group, body, visibility]);

it("lets standalone and verified trainer owners publish member-scoped announcements", async () => {
  for (const [actor, group] of [[owner, open], [owner, restricted], [trainer, `coach-${trainer}`]] as const) {
    expect((await announce(actor, group)).rows)
      .toEqual([{ kind: "Trybe announcement", author_name: "Synthetic", official: false }]);
  }
  expect((await asUser(db, member, "SELECT id FROM posts WHERE kind='Trybe announcement'")).rows).toHaveLength(3);
  expect((await asUser(db, trainer, "SELECT trybe FROM posts WHERE kind='Trybe announcement'")).rows)
    .toEqual([{ trybe: `coach-${trainer}` }]);
  expect((await db.query("SELECT count(*)::int n FROM account_notifications")).rows).toEqual([{ n: 0 }]);
  await db.query("SELECT set_config('request.jwt.claim.sub','',false)");
  await db.exec("SET ROLE anon");
  try {
    expect((await db.query("SELECT id FROM posts WHERE kind='Trybe announcement'")).rows).toEqual([]);
  } finally {
    await db.exec("RESET ROLE");
  }
});

it("denies member, non-owner, audience and content restriction bypasses", async () => {
  await expect(announce(member, open)).rejects.toThrow("Only the Trybe owner");
  await expect(announce(trainer, restricted)).rejects.toThrow("Only the Trybe owner");
  await expect(announce(owner, open, "public")).rejects.toThrow(/Only leaders|message for members/);
  await expect(announce(owner, open, "private", " ")).rejects.toThrow("message for members");
  await db.query("INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES ($1,'content','Synthetic test',$2)", [owner, outsider]);
  await expect(announce(owner, open)).rejects.toThrow("Only the Trybe owner");
});

it("preserves the independent platform official announcement workflow", async () => {
  await expect(asUser(db, member, "SELECT publish_official_announcement('Spoofed')")).rejects.toThrow(/Admin|admin/);
  await asUser(db, outsider, "SELECT publish_official_announcement('Official fixture')");
  expect((await asUser(db, member, "SELECT kind,official FROM posts WHERE text='Official fixture'")).rows)
    .toEqual([{ kind: "Announcement", official: true }]);
});
