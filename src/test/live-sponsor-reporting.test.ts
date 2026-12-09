// @vitest-environment node
import { expect, it } from "vitest";
import { createTestDatabase } from "./database";

it("isolates live delivery reporting and draft sharing policy from authenticated access", async () => {
  const db = await createTestDatabase("0192_live_sponsor_reporting.sql");
  try {
    const grants = await db.query(
      `select
        has_function_privilege('authenticated', 'public.live_sponsor_delivery_summary(uuid,timestamptz)', 'EXECUTE') as authenticated_reports,
        has_function_privilege('anon', 'public.live_sponsor_delivery_summary(uuid,timestamptz)', 'EXECUTE') as anon_reports,
        has_table_privilege('authenticated', 'public.live_sponsor_draft_policy', 'UPDATE') as authenticated_policy,
        has_table_privilege('service_role', 'public.live_sponsor_delivery_slots', 'SELECT') as service_raw_delivery`,
    );
    expect(grants.rows).toEqual([
      {
        authenticated_reports: false,
        anon_reports: false,
        authenticated_policy: false,
        service_raw_delivery: false,
      },
    ]);
    await db.exec("SET ROLE service_role");
    const report = await db.query(
      "select live_sponsor_delivery_summary(null, now()) as report",
    );
    expect(report.rows).toEqual([
      {
        report: {
          issued: 0,
          impressions: 0,
          completions: 0,
          campaigns: [],
        },
      },
    ]);
    const policy = await db.query(
      "select trainer_share_bps from live_sponsor_draft_policy",
    );
    expect(policy.rows).toEqual([{ trainer_share_bps: 5000 }]);
  } finally {
    await db.close();
  }
}, 90_000);
