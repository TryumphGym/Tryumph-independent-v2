// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const otherOwner = "33333333-3333-4333-8333-333333333333";
let db: PGlite;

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

const change = (
  actor: string | null,
  group: string,
  remove: boolean,
  target = member,
) =>
  asUser(actor, "SELECT set_trybe_member_removal($1,$2,$3) removed", [
    group,
    target,
    remove,
  ]);
const roster = (actor: string | null, group: string) =>
  asUser(
    actor,
    "SELECT user_id,display_name,removed FROM list_my_trybe_member_roster($1)",
    [group],
  );
const visible = (actor: string, group: string) =>
  asUser(actor, "SELECT text FROM posts WHERE trybe=$1", [group]);
const issue = async () =>
  (
    await asUser<{ id: string }>(
      otherOwner,
      "SELECT issue_trybe_invitation('removal-invite',$1) id",
      [member],
    )
  )[0]!.id;
const accept = (invite: string) =>
  asUser(member, "SELECT decide_trybe_invitation($1,true) decision", [invite]);

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [
    [owner, "Owner"],
    [member, "Member"],
    [otherOwner, "Other owner"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [
        id,
        `${name.replaceAll(" ", "-")}@fixture.invalid`,
        { name, requested_role: id === owner ? "trainer" : "member" },
      ],
    );
  }
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('removal-public','Public',$1,'public'),('removal-approval','Approval',$1,'approval'),('removal-invite','Invite only',$2,'invitation')",
    [owner, otherOwner],
  );
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('removal-public',$1),('coach-'||$2::text,$1)",
    [member, owner],
  );
  await db.query(
    "INSERT INTO friendships(user_id,friend_id,friend_name) VALUES ($1,$2,'Member'),($2,$1,'Other owner')",
    [otherOwner, member],
  );
  await db.query(
    "INSERT INTO posts(trybe,author_id,author_name,kind,visibility,text) VALUES ('removal-public',$1,'Owner','Post','private','Public group members only'),('removal-approval',$1,'Owner','Post','private','Approved members only'),('removal-invite',$2,'Other owner','Post','private','Invited members only')",
    [owner, otherOwner],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});

it("lets only a standalone Trybe owner manage its roster and blocks direct rejoining until allowed", async () => {
  await expect(roster(null, "removal-public")).rejects.toThrow("permission");
  expect(await roster(member, "removal-public")).toEqual([]);
  expect(await roster(otherOwner, "removal-public")).toEqual([]);
  expect(await roster(owner, "removal-public")).toEqual([
    { user_id: member, display_name: "Member", removed: false },
  ]);
  await expect(change(member, "removal-public", true, owner)).rejects.toThrow(
    "Only this Trybe owner",
  );
  await expect(change(owner, "removal-public", true, owner)).rejects.toThrow(
    "unavailable",
  );
  await expect(change(otherOwner, "removal-public", true)).rejects.toThrow(
    "Only this Trybe owner",
  );
  await expect(change(owner, `coach-${owner}`, true)).rejects.toThrow(
    "Only this Trybe owner",
  );
  expect(await visible(member, "removal-public")).toEqual([
    { text: "Public group members only" },
  ]);

  expect(await change(owner, "removal-public", true)).toEqual([
    { removed: true },
  ]);
  expect(await change(owner, "removal-public", true)).toEqual([
    { removed: true },
  ]);
  expect(await visible(member, "removal-public")).toEqual([]);
  expect(await roster(owner, "removal-public")).toEqual([
    { user_id: member, display_name: "Member", removed: true },
  ]);
  expect(
    await asUser(
      member,
      "SELECT status FROM trybe_join_state('removal-public')",
    ),
  ).toEqual([{ status: "removed" }]);
  await expect(
    asUser(
      member,
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('removal-public',$1)",
      [member],
    ),
  ).rejects.toThrow("unavailable");
  await expect(
    asUser(member, "SELECT * FROM trybe_member_removals"),
  ).rejects.toThrow("permission");

  expect(await change(owner, "removal-public", false)).toEqual([
    { removed: false },
  ]);
  expect(await visible(member, "removal-public")).toEqual([]);
  await asUser(
    member,
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('removal-public',$1)",
    [member],
  );
  expect(await visible(member, "removal-public")).toEqual([
    { text: "Public group members only" },
  ]);
  expect(
    (
      await db.query(
        "SELECT action FROM moderation_actions WHERE target_type='trybe_member' AND note='removal-public' ORDER BY created_at",
      )
    ).rows,
  ).toEqual([{ action: "removed" }, { action: "rejoin_allowed" }]);
});

it("requires fresh approval after an owner permits a previously approved member to rejoin", async () => {
  const request = () =>
    asUser(member, "SELECT request_trybe_join('removal-approval') state");
  const decide = (approve: boolean) =>
    asUser(
      owner,
      "SELECT review_trybe_join_request('removal-approval',$1,$2) state",
      [member, approve],
    );
  expect(await request()).toEqual([{ state: "pending" }]);
  expect(await decide(true)).toEqual([{ state: "approved" }]);
  expect(await visible(member, "removal-approval")).toEqual([
    { text: "Approved members only" },
  ]);
  await change(owner, "removal-approval", true);
  await expect(request()).rejects.toThrow("does not accept");
  expect(await visible(member, "removal-approval")).toEqual([]);
  await change(owner, "removal-approval", false);
  expect(
    await asUser(
      member,
      "SELECT status FROM trybe_join_state('removal-approval')",
    ),
  ).toEqual([{ status: null }]);
  expect(await visible(member, "removal-approval")).toEqual([]);
  expect(await request()).toEqual([{ state: "pending" }]);
  expect(await decide(false)).toEqual([{ state: "denied" }]);
  expect(await request()).toEqual([{ state: "denied" }]);
  expect(await visible(member, "removal-approval")).toEqual([]);
});

it("revokes stale invitations and requires a new invitation after removal is lifted", async () => {
  const stale = await issue();
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('removal-invite',$1)",
    [member],
  );
  expect(await visible(member, "removal-invite")).toEqual([
    { text: "Invited members only" },
  ]);
  await change(otherOwner, "removal-invite", true);
  expect(await visible(member, "removal-invite")).toEqual([]);
  expect(
    await asUser(member, "SELECT * FROM list_my_trybe_invitations()"),
  ).toEqual([]);
  expect(
    await asUser(member, "SELECT id FROM trybes WHERE id='removal-invite'"),
  ).toEqual([]);
  await expect(accept(stale)).rejects.toThrow("unavailable");
  await expect(issue()).rejects.toThrow("unavailable");

  await change(otherOwner, "removal-invite", false);
  await expect(accept(stale)).rejects.toThrow("unavailable");
  const fresh = await issue();
  expect(fresh).not.toBe(stale);
  expect(await accept(fresh)).toEqual([{ decision: "accepted" }]);
  expect(await accept(fresh)).toEqual([{ decision: "accepted" }]);
  expect(await visible(member, "removal-invite")).toEqual([
    { text: "Invited members only" },
  ]);
  await change(otherOwner, "removal-invite", true);
  await expect(accept(fresh)).rejects.toThrow("unavailable");
  expect(await visible(member, "removal-invite")).toEqual([]);
});
