// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const recipient = "22222222-2222-4222-8222-222222222222";
const another = "33333333-3333-4333-8333-333333333333";
const trybe = "ownership-block-fixture";
let db: PGlite;

const offer = (user: string) =>
  asUser(db, owner, "SELECT offer_trybe_ownership($1,$2) id", [trybe, user]);
const inbox = (user: string) =>
  asUser(db, user, "SELECT id FROM list_my_trybe_ownership_offers()");
const block = (actor: string, target: string, blocked: boolean) =>
  asUser(db, actor, `INSERT INTO message_controls(user_id,other_id,blocked) VALUES ($1,$2,$3)
    ON CONFLICT(user_id,other_id) DO UPDATE SET blocked=EXCLUDED.blocked`, [actor, target, blocked]);

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [[owner, "Owner"], [recipient, "Recipient"], [another, "Another"]]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${id}@fixture.invalid`, { name }]);
  }
  await db.query("INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ($1,'Block fixture',$2,'invitation')", [trybe, owner]);
  await db.query("INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ($1,$2),($1,$3)", [trybe, recipient, another]);
}, 60_000);
afterAll(async () => db?.close());

it("rejects send in either block direction and withdraws an existing offer until explicitly reissued", async () => {
  await block(owner, recipient, true);
  await expect(offer(recipient)).rejects.toThrow("Trybe ownership offer unavailable");
  await block(owner, recipient, false);
  const created = (await offer(recipient)).rows;
  expect(created).toHaveLength(1);
  const oldOffer = (created[0] as { id: string }).id;
  expect((await inbox(recipient)).rows).toEqual([{ id: oldOffer }]);

  await block(recipient, owner, true);
  expect((await inbox(recipient)).rows).toEqual([]);
  expect((await asUser(db, owner, "SELECT id FROM my_outgoing_trybe_ownership_offer($1)", [trybe])).rows).toEqual([]);
  await expect(offer(recipient)).rejects.toThrow("Trybe ownership offer unavailable");
  await expect(asUser(db, recipient, "SELECT decide_trybe_ownership_offer($1,true)", [oldOffer]))
    .rejects.toThrow("Trybe ownership offer unavailable");
  expect((await db.query("SELECT owner_id FROM trybes WHERE id=$1", [trybe])).rows).toEqual([{ owner_id: owner }]);
  expect((await db.query("SELECT status FROM trybe_ownership_offers WHERE id=$1", [oldOffer])).rows).toEqual([{ status: "withdrawn" }]);

  await block(recipient, owner, false);
  expect((await inbox(recipient)).rows).toEqual([]);
  const replacement = (await offer(recipient)).rows[0] as { id: string };
  expect(replacement.id).not.toBe(oldOffer);
  await block(another, owner, true);
  expect((await inbox(recipient)).rows).toEqual([replacement]);
  expect((await asUser(db, recipient, "SELECT decide_trybe_ownership_offer($1,true) status", [replacement.id])).rows)
    .toEqual([{ status: "accepted" }]);
  expect((await db.query("SELECT owner_id FROM trybes WHERE id=$1", [trybe])).rows).toEqual([{ owner_id: recipient }]);
});
