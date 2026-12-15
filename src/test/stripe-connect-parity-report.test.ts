// @vitest-environment node
import { expect, it } from "vitest";
import { createTestDatabase, asUser } from "./database";

it("compares current mappings with candidate observations without returning trainer or account IDs", async () => {
  const db = await createTestDatabase();
  const trainers = [
    "dd220000-0000-4000-8000-000000000001", "dd220000-0000-4000-8000-000000000002",
    "dd220000-0000-4000-8000-000000000003",
  ];
  const report = "SELECT * FROM stripe_connect_candidate_parity()";
  try {
    for (const trainer of trainers)
      await db.query("INSERT INTO auth.users(id,email) VALUES ($1,$2)", [trainer, `${trainer}@fixture.invalid`]);
    await db.query(`INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES ($1,'acct_Observed',true),($2,'acct_Remapped',false),($3,'acct_Closed',false)`, trainers);
    await db.query("SELECT observe_stripe_v2_account('acct_Observed',$1,'restricted',now())", [trainers[0]]);
    await db.query("SELECT observe_stripe_v2_account('acct_Remapped',$1,'ready',now())", [trainers[1]]);
    await db.query("SELECT observe_stripe_v2_account('acct_Closed',$1,'deleted',now())", [trainers[2]]);
    await db.query("UPDATE trainer_accounts SET stripe_account_id='acct_Replacement' WHERE user_id=$1", [trainers[1]]);
    await expect(asUser(db, trainers[0]!, report)).rejects.toThrow(/permission denied/);
    await db.exec("SET ROLE service_role");
    const result = await db.query(report);
    await db.exec("RESET ROLE");
    expect(result.rows).toEqual([
      { snapshot_payout_ready: true, candidate_state: "restricted", trainer_count: 1, last_observed_at: expect.any(Date) },
      { snapshot_payout_ready: false, candidate_state: "deleted", trainer_count: 1, last_observed_at: expect.any(Date) },
      { snapshot_payout_ready: false, candidate_state: "unobserved", trainer_count: 1, last_observed_at: null },
    ]);
    expect((await db.query("SELECT payouts_enabled FROM trainer_accounts WHERE user_id=$1", [trainers[0]])).rows)
      .toEqual([{ payouts_enabled: true }]);
    expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{ n: 0 }]);
  } finally {
    await db.close();
  }
}, 60000);
