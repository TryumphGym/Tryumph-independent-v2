// @vitest-environment node
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("removes historical weight goals and rejects both new RPC collection and bypass writes", async () => {
  const db = await createTestDatabase("0207_prioritize_support_delivery.sql");
  const owner = crypto.randomUUID();
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'fixture@invalid.test')", [owner]);
    const insert = "INSERT INTO discovery_demand(member_key,day,source,topic,supply) VALUES ('fixture',current_date-1,'workouts',$1,0)";
    await db.query(insert, [{ term: "weight loss", tags: [] }]);
    await db.query(insert, [{ term: "", tags: ["weight_loss"] }]);
    await db.query(insert, [{ term: "strength", tags: [] }]);
    await db.exec(await readFile(new URL("../../migrations/0208_exclude_weight_goals_from_demand.sql", import.meta.url), "utf8"));
    const ingest = "SELECT record_discovery_demand('workouts',$1,$2)";
    await asUser(db, owner, ingest, ["  Weight    LOSS  ", []]);
    await asUser(db, owner, ingest, ["", ["strength", "weight_loss"]]);
    await asUser(db, owner, ingest, ["private diagnosis fixture", []]);
    await asUser(db, owner, ingest, ["pilates", []]);
    expect((await db.query("SELECT topic->>'term' AS term FROM discovery_demand ORDER BY day")).rows)
      .toEqual([{ term:"strength" }, { term:"pilates" }]);
    await expect(asUser(db, owner, "SELECT record_discovery_demand_v68('workouts','weight loss')"))
      .rejects.toThrow(/permission denied/);
    await expect(db.query(insert, [{ term: "", tags:["weight_loss"] }]))
      .rejects.toThrow(/discovery_demand_excludes_weight_goals/);
  } finally { await db.close(); }
}, 90_000);
