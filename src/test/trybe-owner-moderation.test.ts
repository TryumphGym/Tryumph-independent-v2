// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const otherOwner = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
let db: PGlite;
let posts: string[];

async function asUser<T>(
  user: string | null,
  sql: string,
  args: unknown[] = [],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
  await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}
const moderate = (
  user: string | null,
  id: string,
  action: string,
  value: boolean,
) => asUser(user, "SELECT moderate_trybe_post($1,$2,$3)", [id, action, value]);
const visible = (user: string, id: string) =>
  asUser(user, "SELECT id,is_pinned FROM posts WHERE id=$1", [id]);
const hidden = (user: string) =>
  asUser(
    user,
    "SELECT id, author_name FROM list_my_hidden_trybe_posts('qa-owner-posts')",
  );

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [
    [owner, "Owner"],
    [member, "Member"],
    [otherOwner, "Other"],
    [admin, "Admin"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${name}@fixture.invalid`, { name }],
    );
  }
  await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'admin')", [
    admin,
  ]);
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('qa-owner-posts','Owner’s group',$1,'invitation'),('qa-other-posts','Other group',$2,'public')",
    [owner, otherOwner],
  );
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('qa-owner-posts',$1),('qa-owner-posts',$2)",
    [owner, member],
  );
  const found = await db.query<{ id: string }>(
    "INSERT INTO posts(trybe,author_id,author_name,kind,visibility,text) SELECT 'qa-owner-posts',$1,'Member','Post','private', 'Fixture ' || seq FROM generate_series(1,4) seq RETURNING id",
    [member],
  );
  posts = found.rows.map((post) => post.id);
}, 60000);

afterAll(async () => {
  await db?.close();
});

it("lets only the actual owner pin, hide and restore a member post inside their Trybe", async () => {
  const post = posts[0]!;
  await expect(moderate(null, post, "hide", true)).rejects.toThrow(
    "permission",
  );
  await expect(moderate(member, post, "hide", true)).rejects.toThrow(
    "Only leader or admin",
  );
  await expect(moderate(otherOwner, post, "hide", true)).rejects.toThrow(
    "Only leader or admin",
  );
  await moderate(owner, post, "pin", true);
  await moderate(owner, post, "pin", true);
  expect(await visible(member, post)).toEqual([{ id: post, is_pinned: true }]);
  await moderate(owner, post, "hide", true);
  expect(await visible(member, post)).toEqual([]);
  expect(await hidden(otherOwner)).toEqual([]);
  expect(await hidden(member)).toEqual([]);
  expect(await hidden(owner)).toEqual([{ id: post, author_name: "Member" }]);
  await moderate(owner, post, "hide", false);
  expect(await hidden(owner)).toEqual([]);
  expect(await visible(member, post)).toEqual([{ id: post, is_pinned: true }]);
  expect(
    (
      await db.query(
        "SELECT action,count(*)::int AS total FROM moderation_actions WHERE target_id=$1 GROUP BY action ORDER BY action",
        [post],
      )
    ).rows,
  ).toEqual([
    { action: "hide:false", total: 1 },
    { action: "hide:true", total: 1 },
    { action: "pin:true", total: 1 },
  ]);
});

it("keeps administrator holds and author removals out of owner restoration", async () => {
  const post = posts[1]!;
  await moderate(owner, post, "hide", true);
  await moderate(admin, post, "hide", true);
  expect(await hidden(owner)).toEqual([]);
  await expect(moderate(owner, post, "hide", false)).rejects.toThrow(
    "administrator review",
  );
  await moderate(admin, post, "hide", false);
  expect(await visible(member, post)).toEqual([{ id: post, is_pinned: false }]);

  const removed = posts[2]!;
  await moderate(owner, removed, "hide", true);
  await asUser(member, "SELECT delete_community_post($1)", [removed]);
  expect(await hidden(owner)).toEqual([]);
  await expect(moderate(owner, removed, "hide", false)).rejects.toThrow(
    "author removed",
  );
  await expect(moderate(admin, removed, "hide", false)).rejects.toThrow(
    "author removed",
  );
  expect(await visible(member, removed)).toEqual([]);
});

it("denies removed-owner and restricted-account actions and preserves administrator moderation", async () => {
  const post = posts[3]!;
  await db.query(
    "INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES ($1,'content','Synthetic restriction',$2)",
    [owner, admin],
  );
  await expect(moderate(owner, post, "hide", true)).rejects.toThrow(
    "Only leader or admin",
  );
  await db.query("DELETE FROM account_restrictions WHERE user_id=$1", [owner]);
  await moderate(owner, post, "hide", true);
  await db.query("UPDATE trybes SET owner_id=$1 WHERE id='qa-owner-posts'", [
    otherOwner,
  ]);
  expect(await hidden(owner)).toEqual([]);
  expect(await hidden(otherOwner)).toEqual([]);
  await expect(moderate(owner, post, "hide", false)).rejects.toThrow(
    "Only leader or admin",
  );
  await expect(moderate(otherOwner, post, "hide", false)).rejects.toThrow(
    "administrator review",
  );
  await moderate(admin, post, "hide", false);
  expect(await visible(member, post)).toEqual([{ id: post, is_pinned: false }]);
});

it("limits delegated moderation to the assigned group and revokes it promptly", async () => {
  await db.query("UPDATE trybes SET owner_id=$1 WHERE id='qa-owner-posts'", [
    owner,
  ]);
  const assign = (actor: string, target: string, enabled: boolean) =>
    asUser(actor, "SELECT set_trybe_post_moderator('qa-owner-posts',$1,$2)", [
      target,
      enabled,
    ]);
  await expect(assign(otherOwner, member, true)).rejects.toThrow(
    /Only this Trybe owner/,
  );
  await expect(assign(owner, otherOwner, true)).rejects.toThrow(
    /current, eligible/,
  );
  const result = await db.query<{ id: string }>(
    "INSERT INTO posts(trybe,author_id,author_name,kind,visibility,text) VALUES ('qa-owner-posts',$1,'Owner','Post','private','Delegated fixture') RETURNING id",
    [owner],
  );
  const id = result.rows[0]!.id;
  await assign(owner, member, true);
  expect(await asUser(member, "SELECT * FROM my_moderated_trybes()")).toEqual([
    { id: "qa-owner-posts" },
  ]);
  await moderate(member, id, "pin", true);
  await moderate(member, id, "hide", true);
  await expect(
    asUser(
      member,
      "SELECT set_trybe_member_removal('qa-owner-posts',$1,true)",
      [otherOwner],
    ),
  ).rejects.toThrow(/Only this Trybe owner/);
  await moderate(owner, id, "hide", false);
  await assign(owner, member, false);
  await expect(moderate(member, id, "hide", true)).rejects.toThrow();
  await assign(owner, member, true);
  await asUser(
    owner,
    "SELECT set_trybe_member_removal('qa-owner-posts',$1,true)",
    [member],
  );
  expect(await asUser(member, "SELECT * FROM my_moderated_trybes()")).toEqual(
    [],
  );
  await expect(moderate(member, id, "hide", true)).rejects.toThrow();
});
