// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const owner = "81000000-0000-4000-8000-000000000001";
const other = "81000000-0000-4000-8000-000000000002";
let db: PGlite;
beforeAll(async () => {
  db = await createTestDatabase();
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'deletion-owner@test.invalid'),($2,'deletion-other@test.invalid')",
    [owner, other],
  );
}, 60_000);
afterAll(() => db?.close());

async function act(user: string | null, statement: string, args: unknown[] = []) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
  await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
  try {
    return (await db.query(statement, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

it("records only the confirmed caller's request and keeps retries on the original receipt", async () => {
  const request = "SELECT request_account_deletion($1,$2) AS receipt";
  await expect(act(null, request, [owner, "DELETE"])).rejects.toThrow(/permission denied/);
  await expect(act(other, request, [owner, "DELETE"])).rejects.toThrow(/confirmation required/);
  await expect(act(owner, request, [owner, "delete"])).rejects.toThrow(/confirmation required/);
  const receipt = await act(owner, request, [owner, "DELETE"]);
  expect(receipt).toHaveLength(1);
  expect(await act(owner, request, [owner, "DELETE"])).toEqual(receipt);
  expect(await act(owner, "SELECT account_id FROM account_deletion_requests")).toEqual([{ account_id: owner }]);
  expect(await act(other, "SELECT account_id FROM account_deletion_requests")).toEqual([]);
  await expect(act(owner, "DELETE FROM account_deletion_requests")).rejects.toThrow(/permission denied/);
  expect((await db.query("SELECT id FROM auth.users WHERE id=$1", [owner])).rows).toEqual([{ id: owner }]);
});
