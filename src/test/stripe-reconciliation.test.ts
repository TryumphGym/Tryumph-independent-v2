// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

let db: PGlite;
const trainer = "10000000-0000-4000-8000-000000000081";

beforeAll(async () => {
  db = await createTestDatabase();
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES($1,'stripe-qa@example.com')",
    [trainer],
  );
  await db.query(
    "INSERT INTO trainer_accounts(user_id,stripe_account_id) VALUES($1,'acct_qa')",
    [trainer],
  );
}, 30_000);

afterAll(async () => {
  await db?.close();
});

it("journals candidate v2 account observations without projecting into trainer payout readiness", async () => {
  const sql =
    "SELECT observe_stripe_v2_account('acct_qa', $1, $2, $3) AS applied";
  const observe = async (status: string, observed: string, user = trainer) => {
    await db.exec("SET ROLE service_role");
    try {
      return (
        await db.query<{ applied: boolean }>(sql, [user, status, observed])
      ).rows[0]?.applied;
    } finally {
      await db.exec("RESET ROLE");
    }
  };
  const initial = (
    await db.query(
      "SELECT payouts_enabled FROM trainer_accounts WHERE user_id=$1",
      [trainer],
    )
  ).rows;
  const earlier = "2026-12-04T12:00:00Z";
  const latest = "2026-12-04T12:01:00Z";
  expect(await observe("ready", latest)).toBe(true);
  expect(await observe("restricted", earlier)).toBe(false);
  expect(await observe("restricted", latest)).toBe(true);
  expect(await observe("ready", latest)).toBe(false);
  expect(await observe("deleted", latest)).toBe(true);
  expect(await observe("ready", "2026-12-04T12:02:00Z")).toBe(false);
  await expect(
    observe("ready", latest, "99999999-0000-4000-8000-000000000001"),
  ).rejects.toThrow("mapping changed");
  await expect(observe("ready", "infinity")).rejects.toThrow(
    "Invalid Stripe v2 observation timestamp",
  );
  expect(
    (await db.query("SELECT status FROM stripe_v2_account_observations")).rows,
  ).toEqual([{ status: "deleted" }]);
  expect(
    (
      await db.query(
        "SELECT payouts_enabled FROM trainer_accounts WHERE user_id=$1",
        [trainer],
      )
    ).rows,
  ).toEqual(initial);
  expect(
    (
      await db.query(
        "SELECT count(*)::int AS rows FROM stripe_provider_state WHERE kind='account' AND id='acct_qa'",
      )
    ).rows,
  ).toEqual([{ rows: 0 }]);
  await expect(
    asUser(db, trainer, "SELECT * FROM stripe_v2_account_observations"),
  ).rejects.toThrow("permission denied");
  await expect(
    asUser(
      db,
      trainer,
      `SELECT observe_stripe_v2_account('acct_qa','${trainer}','ready',now())`,
    ),
  ).rejects.toThrow("permission denied");
});

it("leases a duplicate event, recovers interrupted processing, and skips completed deliveries", async () => {
  const claim = async () =>
    (
      await db.query<{ lease: string }>(
        "SELECT claim_stripe_event('evt_qa') AS lease",
      )
    ).rows[0]?.lease;
  expect(await claim()).not.toMatch(/busy|done/);
  expect(await claim()).toBe("busy");
  await db.exec(
    "UPDATE stripe_event_processing SET lease_until=now()-interval '1 minute' WHERE id='evt_qa'",
  );
  expect(await claim()).not.toMatch(/busy|done/);
  await db.exec(
    "UPDATE stripe_event_processing SET completed_at=now() WHERE id='evt_qa'",
  );
  expect(await claim()).toBe("done");
});

it("ignores an older payout observation and separates confirmed bank amounts from transfers", async () => {
  const payout = async (status: string, observed: string) =>
    (
      await db.query<{ applied: boolean }>(
        "SELECT observe_stripe_state('acct_qa','po_qa','payout',$1,$2,1250,'usd','bank_account',$3) AS applied",
        [status, observed, trainer],
      )
    ).rows[0]?.applied;
  expect(await payout("paid", "2026-12-02T12:00:00Z")).toBe(true);
  expect(await payout("pending", "2026-12-02T11:59:00Z")).toBe(false);
  const summary = async () =>
    (
      await db.query<{ summary: unknown }>(
        "SELECT stripe_trainer_financial_summary($1) AS summary",
        [trainer],
      )
    ).rows[0]?.summary;
  expect(await summary()).toMatchObject({
    transferredCents: 0,
    bankPayouts: [{ currency: "usd", amount: 1250 }],
  });
  expect(await payout("failed", "2026-12-02T12:01:00Z")).toBe(true);
  expect(await summary()).toMatchObject({
    transferredCents: 0,
    bankPayouts: [],
    bankPayoutsTracked: true,
  });
});

it("blocks retry of an ambiguous legacy transfer after the provider idempotency window", async () => {
  const row = await db.query<{ id: string }>(
    "INSERT INTO trainer_earnings(trainer_slug,source,ref,gross_cents,fee_cents,net_cents,share_pct,payout_cents) VALUES($1,'live','stripe-reliability-fixture',500,50,450,50,225) RETURNING id",
    [trainer],
  );
  const id = row.rows[0]?.id;
  const first = await db.query(
    "SELECT operation_started_at FROM claim_earning_operation($1)",
    [id],
  );
  expect(first.rows[0]).toMatchObject({
    operation_started_at: expect.any(Date),
  });
  await db.query(
    "UPDATE trainer_earnings SET operation_lease_until=now()-interval '1 minute',operation_started_at=now()-interval '24 hours' WHERE id=$1",
    [id],
  );
  await expect(
    db.query("SELECT claim_earning_operation($1)", [id]),
  ).rejects.toThrow("Ambiguous transfer");
});

it("denies browser access to provider journals and accounts-only earnings summaries", async () => {
  const r = await db.query<{ allowed: boolean }>(
    "SELECT has_table_privilege('authenticated','stripe_provider_state','SELECT') OR has_function_privilege('authenticated','stripe_trainer_financial_summary(uuid)','EXECUTE') AS allowed",
  );
  expect(r.rows[0]?.allowed).toBe(false);
});

it("keeps the existing transfer and bank ledger intact across candidate transitions and orders active snapshots independently", async () => {
  const owner = "10000000-0000-4000-8000-000000000223";
  const account = "acct_SnapshotFixture";
  const first = "2026-12-05T12:00:00Z";
  const next = "2026-12-05T12:01:00Z";
  const last = "2026-12-05T12:02:00Z";
  await db.query("INSERT INTO auth.users(id,email) VALUES($1,'connect-order@example.invalid')", [owner]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id) VALUES($1,$2)", [owner, account]);
  const observe = async (status: string, at: string) =>
    (await db.query<{ applied: boolean }>(
      "SELECT observe_stripe_state($1,$1,'account',$2,$3,NULL,NULL,NULL,$4) AS applied",
      [account, status, at, owner],
    )).rows[0]?.applied;
  expect(await observe("ready", first)).toBe(true);
  const earning = (await db.query<{ id: string }>(
    "INSERT INTO trainer_earnings(trainer_slug,source,ref,gross_cents,fee_cents,net_cents,share_pct,payout_cents) VALUES($1,'live','connect-snapshot-order',500,50,450,50,225) RETURNING id",
    [owner],
  )).rows[0]!;
  const claim = (await db.query<{ operation_key: string }>(
    "SELECT operation_key FROM claim_earning_operation($1)", [earning.id],
  )).rows[0]!;
  await db.query("SELECT finish_earning_operation($1,$2,'tr_SnapshotFixture')", [earning.id, claim.operation_key]);
  await db.query(
    "SELECT observe_stripe_state($1,'po_SnapshotFixture','payout','paid',$2,225,'usd','bank_account',$3)",
    [account, next, owner],
  );
  const summary = async () => (await db.query<{ entries: unknown }>(
    "SELECT stripe_trainer_financial_summary($1) AS entries", [owner],
  )).rows[0]?.entries;
  const initial = await summary();
  expect(initial).toMatchObject({ transferredCents: 225, bankPayouts: [{ currency: "usd", amount: 225 }] });

  await db.query("SELECT observe_stripe_v2_account($1,$2,'restricted',$3)", [account, owner, next]);
  await db.query("SELECT observe_stripe_v2_account($1,$2,'deleted',$3)", [account, owner, last]);
  expect(await summary()).toEqual(initial);

  expect(await observe("restricted", first)).toBe(true);
  expect(await observe("ready", first)).toBe(false);
  expect(await observe("ready", next)).toBe(true);
  expect(await observe("deleted", next)).toBe(true);
  expect(await observe("ready", last)).toBe(false);
  expect((await db.query("SELECT payouts_enabled FROM trainer_accounts WHERE user_id=$1", [owner])).rows)
    .toEqual([{ payouts_enabled: false }]);
  expect(await summary()).toMatchObject({ transferredCents: 225, bankPayouts: [{ currency: "usd", amount: 225 }] });

  await db.query("UPDATE trainer_accounts SET stripe_account_id='acct_NewMapping' WHERE user_id=$1", [owner]);
  expect(await observe("ready", "2026-12-05T12:03:00Z")).toBe(false);
  expect((await db.query("SELECT payouts_enabled FROM trainer_accounts WHERE user_id=$1", [owner])).rows)
    .toEqual([{ payouts_enabled: false }]);
});
