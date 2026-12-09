// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const campaign = "33333333-3333-4333-8333-333333333333";
const creative = {
  title: "Synthetic creative",
  creativeUrl: "https://cdn.example/sponsor.png",
  destinationUrl: "https://sponsor.example",
  creativeType: "image",
};
const configuration = {
  enabled: true,
  creative_approved: true,
  sponsor_eligible: true,
  starts_at: "2027-01-01T00:00:00Z",
  ends_at: "2027-01-02T00:00:00Z",
  scope: "platform",
  class_id: null,
  trainer_id: null,
  category: null,
  video_seconds: null,
  max_impressions: 200,
  viewer_daily_cap: 1,
};
let db: PGlite;

async function executeAs(
  role: "anon" | "authenticated" | "service_role",
  id: string,
  sql: string,
  params: unknown[] = [],
) {
  await db.exec("SAVEPOINT sponsor_actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [id]);
    await db.exec(`SET LOCAL ROLE '${role}'`);
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec(
      "ROLLBACK TO SAVEPOINT sponsor_actor; RELEASE SAVEPOINT sponsor_actor",
    );
  }
}

beforeAll(async () => {
  db = await createTestDatabase("0190_live_sponsor_campaigns.sql");
  for (const [id, role] of [
    [trainer, "trainer"],
    [member, "member"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@fixture.invalid`,
        { requested_role: role, name: "Synthetic account" },
      ],
    );
  }
}, 90_000);
afterAll(() => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN");
  await db.query(
    "INSERT INTO water_break_campaigns(id,title,creative_url,destination_url,creative_type,active) VALUES($1,$2,$3,$4,$5,false)",
    [
      campaign,
      creative.title,
      creative.creativeUrl,
      creative.destinationUrl,
      creative.creativeType,
    ],
  );
});
afterEach(() => db.exec("ROLLBACK"));

it("restricts writing campaign configuration to the service role and keeps the on-demand switch independent", async () => {
  const save = "SELECT save_live_sponsor_campaign($1,$2,$3)";
  const args = [campaign, creative, configuration];
  await expect(executeAs("authenticated", trainer, save, args)).rejects.toThrow(
    "permission denied",
  );
  await expect(
    executeAs("anon", "", "SELECT * FROM live_sponsor_campaigns"),
  ).rejects.toThrow("permission denied");
  await expect(
    executeAs(
      "service_role",
      "",
      "UPDATE live_sponsor_campaigns SET enabled=false",
    ),
  ).rejects.toThrow("permission denied");
  await db.query(save, args);
  expect(
    (
      await executeAs(
        "service_role",
        "",
        "SELECT enabled FROM live_sponsor_campaigns",
      )
    ).map((row) => row),
  ).toEqual([{ enabled: true }]);
  expect(
    (
      await db.query("SELECT active FROM water_break_campaigns WHERE id=$1", [
        campaign,
      ])
    ).rows,
  ).toEqual([{ active: false }]);
});

it("revokes live eligibility on reviewed creative changes and rejects stale review snapshots", async () => {
  await db.query("SELECT save_live_sponsor_campaign($1,$2,$3)", [
    campaign,
    creative,
    configuration,
  ]);
  await db.query(
    "UPDATE water_break_campaigns SET destination_url='https://changed.example' WHERE id=$1",
    [campaign],
  );
  expect(
    (
      await db.query(
        "SELECT enabled,creative_approved,sponsor_eligible FROM live_sponsor_campaigns",
      )
    ).rows,
  ).toEqual([
    { enabled: false, creative_approved: false, sponsor_eligible: false },
  ]);
  await expect(
    executeAs(
      "service_role",
      "",
      "SELECT save_live_sponsor_campaign($1,$2,$3)",
      [campaign, creative, configuration],
    ),
  ).rejects.toThrow("creative changed");
  await expect(
    executeAs(
      "service_role",
      "",
      "SELECT save_live_sponsor_campaign($1,$2,$3)",
      [
        campaign,
        { ...creative, destinationUrl: "https://changed.example" },
        { ...configuration, video_seconds: 10 },
      ],
    ),
  ).rejects.toThrow("Invalid sponsorship creative");
});

it("defaults every trainer to opted out and prevents members reading or writing their preference", async () => {
  const get = "SELECT get_my_live_sponsor_opt_out() AS opted_out";
  expect(await executeAs("authenticated", trainer, get)).toEqual([
    { opted_out: true },
  ]);
  expect(
    await executeAs(
      "authenticated",
      trainer,
      "SELECT set_my_live_sponsor_opt_out($1,false) AS opted_out",
      [trainer],
    ),
  ).toEqual([{ opted_out: false }]);
  await db.query(
    "INSERT INTO trainer_live_sponsor_preferences(trainer_id,opted_out) VALUES($1,false)",
    [trainer],
  );
  expect(await executeAs("authenticated", trainer, get)).toEqual([
    { opted_out: false },
  ]);
  expect(await executeAs("authenticated", member, get)).toEqual([
    { opted_out: true },
  ]);
  await expect(
    executeAs(
      "authenticated",
      member,
      "SELECT set_my_live_sponsor_opt_out($1,false)",
      [member],
    ),
  ).rejects.toThrow("Trainer sponsorship preference unavailable");
  await expect(
    executeAs(
      "authenticated",
      trainer,
      "SELECT set_my_live_sponsor_opt_out($1,false)",
      [member],
    ),
  ).rejects.toThrow("Trainer sponsorship preference unavailable");
  await expect(
    executeAs(
      "authenticated",
      member,
      "SELECT * FROM trainer_live_sponsor_preferences",
    ),
  ).rejects.toThrow("permission denied");
});
