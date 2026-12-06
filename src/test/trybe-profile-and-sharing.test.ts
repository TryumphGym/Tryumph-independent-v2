// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const friend = "22222222-2222-4222-8222-222222222222";
const stranger = "33333333-3333-4333-8333-333333333333";
let db: PGlite;

async function group(mode: string) {
  const request = crypto.randomUUID();
  await asUser(db, owner, "SELECT create_member_trybe($1,'Synthetic description',$2,$3)",
    [`Synthetic ${mode}`, mode, request]);
  return `group-${request}`;
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [[owner, "Owner"], [friend, "Friend"], [stranger, "Stranger"]]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${name}@fixture.invalid`, { name }]);
  }
  await db.query("INSERT INTO friendships(user_id,friend_id,friend_name,partner) VALUES ($1,$2,'Friend',true),($2,$1,'Owner',true)",
    [owner, friend]);
}, 60_000);
afterAll(async () => db?.close());

it("lets the owner edit rules and approved covers and keeps private profile details behind admission", async () => {
  const id = await group("approval");
  await asUser(db, owner, "SELECT save_trybe_profile($1,'  Encourage others  ','yoga')", [id]);
  expect((await asUser(db, owner, "SELECT * FROM read_trybe_profile($1)", [id])).rows)
    .toEqual([{ rules: "Encourage others", cover: "yoga", can_share: true }]);
  expect((await asUser(db, friend, "SELECT * FROM read_trybe_profile($1)", [id])).rows).toEqual([]);
  await expect(asUser(db, friend, "SELECT save_trybe_profile($1,'Other','family')", [id]))
    .rejects.toThrow("unavailable");
  await expect(asUser(db, owner, "SELECT save_trybe_profile($1,'Other','https://external.invalid')", [id]))
    .rejects.toThrow("check constraint");
  await expect(asUser(db, friend, "SELECT * FROM trybe_profiles")).rejects.toThrow("permission denied");

  await asUser(db, owner, "SELECT share_trybe_message($1,$2)", [id, friend]);
  expect((await asUser(db, friend, "SELECT text FROM messages WHERE sender_id=$1", [owner])).rows)
    .toEqual([{ text: `/trybes?t=${id}` }]);
  expect((await asUser(db, stranger, "SELECT text FROM messages WHERE sender_id=$1", [owner])).rows).toEqual([]);
  expect((await asUser(db, friend, "SELECT * FROM read_trybe_profile($1)", [id])).rows).toEqual([]);
  expect((await asUser(db, friend, "SELECT mode,status FROM trybe_join_state($1)", [id])).rows)
    .toEqual([{ mode: "approval", status: null }]);

  await expect(asUser(db, owner, "SELECT share_trybe_message($1,$2)", [id, stranger]))
    .rejects.toThrow("Messaging unavailable");
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES ($1,$2,true)", [friend, owner]);
  await expect(asUser(db, owner, "SELECT share_trybe_message($1,$2)", [id, friend]))
    .rejects.toThrow("Messaging unavailable");
  await db.query("DELETE FROM message_controls WHERE user_id=$1 AND other_id=$2", [friend, owner]);
});

it("keeps an invitation-only Trybe unpublished even when the owner tries to share it", async () => {
  const id = await group("invitation");
  await asUser(db, owner, "SELECT save_trybe_profile($1,'Hidden rules','strength')", [id]);
  expect((await asUser(db, owner, "SELECT * FROM read_trybe_profile($1)", [id])).rows)
    .toEqual([{ rules: "Hidden rules", cover: "strength", can_share: false }]);
  expect((await asUser(db, friend, "SELECT * FROM read_trybe_profile($1)", [id])).rows).toEqual([]);
  await expect(asUser(db, owner, "SELECT share_trybe_message($1,$2)", [id, friend]))
    .rejects.toThrow("cannot be shared");
  expect((await asUser(db, friend, "SELECT text FROM messages WHERE text=$1", [`/trybes?t=${id}`])).rows)
    .toEqual([]);
});
