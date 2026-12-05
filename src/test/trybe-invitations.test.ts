// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const users = {
  owner: "11111111-1111-4111-8111-111111111111",
  recipient: "22222222-2222-4222-8222-222222222222",
  other: "33333333-3333-4333-8333-333333333333",
  invitee: "44444444-4444-4444-8444-444444444444",
};
let db: PGlite;
async function as<T>(user: string | null, sql: string, args: unknown[] = []) {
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
const issue = async (user: string, recipient: string) =>
  (
    await as<{ id: string }>(
      user,
      "SELECT issue_trybe_invitation('qa-invite',$1) id",
      [recipient],
    )
  )[0]!.id;
const decide = (user: string, id: string, accept: boolean) =>
  as(user, "SELECT decide_trybe_invitation($1,$2) status", [id, accept]);

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [name, id] of Object.entries(users)) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${name}@fixture.invalid`, { name }],
    );
  }
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('qa-invite','Hidden QA Trybe',$1,'invitation')",
    [users.owner],
  );
  await db.query(
    "INSERT INTO posts(author_id,author_name,trybe,text,visibility) VALUES ($1,'Owner','qa-invite','Members-only fixture','private')",
    [users.owner],
  );
  await db.query(
    "INSERT INTO friendships(user_id,friend_id,friend_name) VALUES ($1,$2,'Recipient'),($2,$1,'Owner'),($1,$3,'Invitee'),($3,$1,'Owner')",
    [users.owner, users.recipient, users.invitee],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});

it("keeps the invitation exclusive to the exact recipient, and acceptance grants content access once", async () => {
  await expect(
    as(null, "SELECT * FROM list_my_trybe_invitations()"),
  ).rejects.toThrow("permission");
  await expect(issue(users.other, users.recipient)).rejects.toThrow(
    "unavailable",
  );
  await expect(issue(users.owner, users.other)).rejects.toThrow("unavailable");
  const id = await issue(users.owner, users.recipient);
  expect(await issue(users.owner, users.recipient)).toBe(id);
  await expect(
    as(users.recipient, "SELECT id FROM trybe_invitations"),
  ).rejects.toThrow("permission");
  expect(
    await as(users.other, "SELECT * FROM list_my_trybe_invitations()"),
  ).toEqual([]);
  expect(
    await as(
      users.recipient,
      "SELECT id,trybe_name FROM list_my_trybe_invitations()",
    ),
  ).toEqual([{ id, trybe_name: "Hidden QA Trybe" }]);
  expect(
    await as(users.recipient, "SELECT id FROM trybes WHERE id='qa-invite'"),
  ).toEqual([]);
  expect(
    await as(users.recipient, "SELECT text FROM posts WHERE trybe='qa-invite'"),
  ).toEqual([]);
  await expect(decide(users.other, id, true)).rejects.toThrow("unavailable");
  await expect(
    as(users.recipient, "SELECT revoke_trybe_invitation($1)", [id]),
  ).rejects.toThrow("unavailable");
  expect(await decide(users.recipient, id, true)).toEqual([
    { status: "accepted" },
  ]);
  expect(await decide(users.recipient, id, true)).toEqual([
    { status: "accepted" },
  ]);
  expect(
    await as(users.recipient, "SELECT id FROM trybes WHERE id='qa-invite'"),
  ).toEqual([{ id: "qa-invite" }]);
  expect(
    await as(users.recipient, "SELECT text FROM posts WHERE trybe='qa-invite'"),
  ).toEqual([{ text: "Members-only fixture" }]);
  expect(
    await as(users.other, "SELECT text FROM posts WHERE trybe='qa-invite'"),
  ).toEqual([]);
  expect(
    await as(users.recipient, "SELECT * FROM list_my_trybe_invitations()"),
  ).toEqual([]);
});

it("prevents accepting revoked, expired, blocked, declined and no-longer-valid invitations", async () => {
  const revoked = await issue(users.owner, users.invitee);
  expect(
    await as(users.owner, "SELECT revoke_trybe_invitation($1) status", [
      revoked,
    ]),
  ).toEqual([{ status: "revoked" }]);
  await expect(decide(users.invitee, revoked, true)).rejects.toThrow(
    "unavailable",
  );
  const expired = await issue(users.owner, users.invitee);
  await db.query(
    "UPDATE trybe_invitations SET expires_at=now()-interval '1 second' WHERE id=$1",
    [expired],
  );
  await expect(decide(users.invitee, expired, true)).rejects.toThrow(
    "unavailable",
  );
  expect(
    await as(users.invitee, "SELECT * FROM list_my_trybe_invitations()"),
  ).toEqual([]);
  const current = await issue(users.owner, users.invitee);
  await as(
    users.invitee,
    "INSERT INTO message_controls(user_id,other_id,blocked) VALUES ($1,$2,true)",
    [users.invitee, users.owner],
  );
  await expect(decide(users.invitee, current, true)).rejects.toThrow(
    "unavailable",
  );
  expect(
    await as(users.invitee, "SELECT * FROM list_my_trybe_invitations()"),
  ).toEqual([]);
  await as(
    users.invitee,
    "UPDATE message_controls SET blocked=false WHERE user_id=$1 AND other_id=$2",
    [users.invitee, users.owner],
  );
  await db.exec(
    "UPDATE trybes SET admission_mode='approval' WHERE id='qa-invite'",
  );
  await expect(decide(users.invitee, current, true)).rejects.toThrow(
    "unavailable",
  );
  await db.exec(
    "UPDATE trybes SET admission_mode='invitation' WHERE id='qa-invite'",
  );
  await expect(decide(users.invitee, current, true)).rejects.toThrow(
    "unavailable",
  );
  const replacement = await issue(users.owner, users.invitee);
  expect(await decide(users.invitee, replacement, false)).toEqual([
    { status: "declined" },
  ]);
  await expect(decide(users.invitee, replacement, true)).rejects.toThrow(
    "unavailable",
  );
  await expect(issue(users.owner, users.invitee)).rejects.toThrow(
    "unavailable",
  );
  expect(
    await as(users.invitee, "SELECT text FROM posts WHERE trybe='qa-invite'"),
  ).toEqual([]);
});

it("creates and joins an invitation-only Trybe through the member interface and enforces the ownership cap", async () => {
  const requestId = "99999999-9999-4999-8999-999999999999";
  const create = (name: string, mode: string, request?: string) =>
    as<{ id: string }>(
      users.other,
      "SELECT create_member_trybe($1,'Synthetic description',$2,coalesce($3,gen_random_uuid())) id",
      [name, mode, request ?? null],
    );
  await expect(
    as(
      null,
      "SELECT create_member_trybe('Anonymous','','invitation',gen_random_uuid())",
    ),
  ).rejects.toThrow("permission");
  await expect(
    as(
      users.other,
      "INSERT INTO trybes(id,name,owner_id) VALUES ('forged','Forged',$1)",
      [users.other],
    ),
  ).rejects.toThrow("permission");
  const privateGroup = (
    await create("New protected Trybe", "invitation", requestId)
  )[0]!.id;
  await create("Public Trybe", "public");
  expect(await create("New protected Trybe", "invitation", requestId)).toEqual([
    { id: privateGroup },
  ]);
  await expect(create("Third Trybe", "approval")).rejects.toThrow("up to two");
  expect(
    await as(
      users.other,
      "SELECT name,is_owner FROM my_trybe_groups() ORDER BY name",
    ),
  ).toEqual([
    { name: "New protected Trybe", is_owner: true },
    { name: "Public Trybe", is_owner: true },
  ]);
  expect(
    await as(users.recipient, "SELECT id FROM trybes WHERE id=$1", [
      privateGroup,
    ]),
  ).toEqual([]);
  await db.query(
    "INSERT INTO friendships(user_id,friend_id,friend_name) VALUES ($1,$2,'Recipient'),($2,$1,'New owner')",
    [users.other, users.recipient],
  );
  const invitation = (
    await as<{ id: string }>(
      users.other,
      "SELECT issue_trybe_invitation($1,$2) id",
      [privateGroup, users.recipient],
    )
  )[0]!.id;
  expect(await decide(users.recipient, invitation, true)).toEqual([
    { status: "accepted" },
  ]);
  expect(
    await as(
      users.recipient,
      "SELECT name,is_owner FROM my_trybe_groups() WHERE id=$1",
      [privateGroup],
    ),
  ).toEqual([{ name: "New protected Trybe", is_owner: false }]);
});

it("allows verified trainers more than two owned groups, with a creation rate limit", async () => {
  const trainer = "55555555-5555-4555-8555-555555555555";
  await db.query(
    "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'trainer@fixture.invalid',$2)",
    [trainer, { name: "Trainer", requested_role: "trainer" }],
  );
  await db.query(
    "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",
    [trainer, users.owner],
  );
  const create = (name: string) =>
    as(
      trainer,
      "SELECT create_member_trybe($1,'','invitation',gen_random_uuid())",
      [name],
    );
  for (let index = 1; index <= 5; index++)
    await create(`Trainer QA Trybe ${index}`);
  expect(
    await as(trainer, "SELECT count(*)::int AS total FROM my_trybe_groups()"),
  ).toEqual([{ total: 5 }]);
  await expect(create("Too many today")).rejects.toThrow(
    "Daily Trybe creation limit",
  );
  await db.query(
    "UPDATE trybes SET created_at=now()-interval '2 days' WHERE owner_id=$1",
    [trainer],
  );
  await create("Another day");
  await db.query(
    "INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES ($1,'content','QA fixture',$2)",
    [trainer, users.owner],
  );
  await expect(create("Abuse restriction")).rejects.toThrow("unavailable");
});

it("requires recipient consent and revokes the old owner's and delegates' authority after transfer", async () => {
  const group = "qa-ownership-transfer";
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ($1,'Transfer fixture',$2,'invitation')",
    [group, users.invitee],
  );
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES($1,$2),($1,$3)",
    [group, users.recipient, users.owner],
  );
  await as(users.invitee, "SELECT set_trybe_post_moderator($1,$2,true)", [
    group,
    users.owner,
  ]);
  const [offer] = await as<{ id: string }>(
    users.invitee,
    "SELECT offer_trybe_ownership($1,$2) id",
    [group, users.recipient],
  );
  const id = offer!.id;
  expect(
    await as(users.other, "SELECT id FROM list_my_trybe_ownership_offers()"),
  ).toEqual([]);
  await expect(
    as(users.other, "SELECT decide_trybe_ownership_offer($1,true)", [id]),
  ).rejects.toThrow(/unavailable/);
  expect(
    await as(
      users.recipient,
      "SELECT is_owner FROM my_trybe_groups() WHERE id=$1",
      [group],
    ),
  ).toEqual([{ is_owner: false }]);
  expect(
    await as(
      users.recipient,
      "SELECT decide_trybe_ownership_offer($1,true) status",
      [id],
    ),
  ).toEqual([{ status: "accepted" }]);
  expect(
    await as(
      users.recipient,
      "SELECT decide_trybe_ownership_offer($1,true) status",
      [id],
    ),
  ).toEqual([{ status: "accepted" }]);
  expect(
    await as(
      users.recipient,
      "SELECT is_owner FROM my_trybe_groups() WHERE id=$1",
      [group],
    ),
  ).toEqual([{ is_owner: true }]);
  expect(
    await as(users.owner, "SELECT id FROM my_moderated_trybes() WHERE id=$1", [
      group,
    ]),
  ).toEqual([]);
  await expect(
    as(users.invitee, "SELECT offer_trybe_ownership($1,$2)", [
      group,
      users.owner,
    ]),
  ).rejects.toThrow(/unavailable/);
});

it("keeps an ownership offer pending when the recipient is at the group limit", async () => {
  const owner = "66666666-6666-4666-8666-666666666666";
  const recipient = "77777777-7777-4777-8777-777777777777";
  for (const [id, name] of [[owner, "cap-owner"], [recipient, "cap-recipient"]]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${name}@fixture.invalid`, { name }],
    );
  }
  await db.query(
    `INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES
      ('qa-cap-source','Source',$1,'invitation'),
      ('qa-cap-one','First',$2,'invitation'),
      ('qa-cap-two','Second',$2,'invitation')`,
    [owner, recipient],
  );
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('qa-cap-source',$1)",
    [recipient],
  );
  const [offer] = await as<{ id: string }>(
    owner,
    "SELECT offer_trybe_ownership('qa-cap-source',$1) id",
    [recipient],
  );

  await expect(
    as(recipient, "SELECT decide_trybe_ownership_offer($1,true)", [offer!.id]),
  ).rejects.toThrow("Members may own up to two Trybes");
  expect(
    (await db.query("SELECT status FROM trybe_ownership_offers WHERE id=$1", [offer!.id])).rows,
  ).toEqual([{ status: "pending" }]);
  expect(
    (await db.query("SELECT owner_id FROM trybes WHERE id='qa-cap-source'")).rows,
  ).toEqual([{ owner_id: owner }]);
});
