// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { createTestDatabase } from "./database";

const owner = "81000000-0000-4000-8000-000000000001";
const other = "81000000-0000-4000-8000-000000000002";
const admin = "81000000-0000-4000-8000-000000000003";
const legacy = "81000000-0000-4000-8000-000000000004";
let db: PGlite;
beforeAll(async () => {
  db = await createTestDatabase("0113_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'deletion-owner@test.invalid'),($2,'deletion-other@test.invalid'),($3,'deletion-admin@test.invalid'),($4,'deletion-legacy@test.invalid')",
    [owner, other, admin, legacy],
  );
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [
    admin,
  ]);
  await db.query(
    "INSERT INTO account_deletion_requests(account_id,requested_at) VALUES($1,'2026-12-03T12:00:00Z')",
    [legacy],
  );
  await db.exec(
    await readFile(
      new URL(
        "../../migrations/0114_account_deletion_review_queue.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 60_000);
afterAll(() => db?.close());

async function act(
  user: string | null,
  statement: string,
  args: unknown[] = [],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
  await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
  try {
    return (await db.query(statement, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

it("records only the confirmed caller's request and keeps retries on the original receipt", async () => {
  const request = "SELECT request_account_deletion($1,$2) AS receipt";
  await expect(act(null, request, [owner, "DELETE"])).rejects.toThrow(
    /permission denied/,
  );
  await expect(act(other, request, [owner, "DELETE"])).rejects.toThrow(
    /confirmation required/,
  );
  await expect(act(owner, request, [owner, "delete"])).rejects.toThrow(
    /confirmation required/,
  );
  const receipt = await act(owner, request, [owner, "DELETE"]);
  expect(receipt).toHaveLength(1);
  expect(await act(owner, request, [owner, "DELETE"])).toEqual(receipt);
  expect(
    await act(owner, "SELECT account_id FROM account_deletion_requests"),
  ).toEqual([{ account_id: owner }]);
  expect(
    await act(other, "SELECT account_id FROM account_deletion_requests"),
  ).toEqual([]);
  await expect(
    act(owner, "DELETE FROM account_deletion_requests"),
  ).rejects.toThrow(/permission denied/);
  expect(
    (await db.query("SELECT id FROM auth.users WHERE id=$1", [owner])).rows,
  ).toEqual([{ id: owner }]);
});

it("backfills a durable case and audits only authorized, current review changes", async () => {
  const receiptSql = "SELECT * FROM my_account_deletion_case()";
  const [receipt] = (await act(legacy, receiptSql)) as {
    case_id: string;
    requested_at: Date;
    review_state: string;
  }[];
  expect(receipt?.requested_at.toISOString()).toBe("2026-12-03T12:00:00.000Z");
  expect(receipt?.review_state).toBe("received");
  const caseId = receipt!.case_id;
  expect(await act(other, receiptSql)).toEqual([]);
  const request = "SELECT request_account_deletion($1,'DELETE')";
  await act(legacy, request, [legacy]);
  const caseCount = await db.query(
    "SELECT count(*)::int AS n FROM account_deletion_cases WHERE case_id=$1",
    [caseId],
  );
  expect(caseCount.rows).toEqual([{ n: 1 }]);
  await expect(
    act(admin, "SELECT * FROM account_deletion_cases"),
  ).rejects.toThrow("permission denied");
  await expect(
    act(admin, "SELECT * FROM account_deletion_case_events"),
  ).rejects.toThrow("permission denied");

  const review =
    "SELECT review_account_deletion_case($1,$2,$3,$4,$5) AS revision";
  await expect(
    act(admin, review, [admin, caseId, 0, "reviewing", null]),
  ).rejects.toThrow("permission denied");
  async function service(
    actor: string,
    revision: number,
    state: string,
    reason: string | null = null,
  ) {
    await db.exec("SET ROLE service_role");
    try {
      return (
        await db.query<{ revision: number }>(review, [
          actor,
          caseId,
          revision,
          state,
          reason,
        ])
      ).rows[0]?.revision;
    } finally {
      await db.exec("RESET ROLE");
    }
  }
  await expect(service(other, 0, "reviewing")).rejects.toThrow(
    "Authorized review operator required",
  );
  await expect(service(admin, 0, "completed")).rejects.toThrow(
    "Invalid account deletion review action",
  );
  expect(await service(admin, 0, "reviewing")).toBe(1);
  expect(await service(admin, 0, "reviewing")).toBe(1);
  await expect(service(admin, 0, "on_hold", "financial")).rejects.toThrow(
    "case changed",
  );
  expect(await service(admin, 1, "on_hold", "financial")).toBe(2);
  expect(await act(legacy, receiptSql)).toEqual([
    {
      case_id: caseId,
      requested_at: receipt!.requested_at,
      review_state: "on_hold",
    },
  ]);
  expect(await service(admin, 2, "reviewing")).toBe(3);
  const journal = await db.query(
    "SELECT from_state,to_state,hold_reason FROM account_deletion_case_events WHERE case_id=$1 ORDER BY review_revision",
    [caseId],
  );
  expect(journal.rows).toEqual([
    { from_state: "received", to_state: "reviewing", hold_reason: null },
    { from_state: "reviewing", to_state: "on_hold", hold_reason: "financial" },
    { from_state: "on_hold", to_state: "reviewing", hold_reason: null },
  ]);
  await db.query("DELETE FROM account_deletion_requests WHERE account_id=$1", [
    legacy,
  ]);
  expect(
    (
      await db.query(
        "SELECT case_id FROM account_deletion_cases WHERE case_id=$1",
        [caseId],
      )
    ).rows,
  ).toEqual([{ case_id: caseId }]);
  expect(
    (await db.query("SELECT 1 FROM auth.users WHERE id=$1", [legacy])).rows,
  ).toHaveLength(1);
});
