// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("restores synthetic private content and its access boundaries into a separate database", async () => {
  const source = await createTestDatabase();
  const owner = crypto.randomUUID();
  const outsider = crypto.randomUUID();
  let restored: PGlite | undefined;
  try {
    await source.query("INSERT INTO auth.users(id,email) VALUES ($1,'restore-owner@invalid.test'),($2,'restore-outsider@invalid.test')", [owner, outsider]);
    await asUser(source, owner,
      "INSERT INTO member_core_observations(user_id,id,observed_on,method,at_cm) VALUES($1,gen_random_uuid(),date '2026-01-01','synthetic',1.5)",
      [owner],
    );
    const snapshot = await source.dumpDataDir();
    restored = new PGlite({ loadDataDir: snapshot });
    const records = "SELECT at_cm::float8 AS amount FROM member_core_observations";
    expect((await asUser(restored, owner, records)).rows).toEqual([{ amount: 1.5 }]);
    expect((await asUser(restored, outsider, records)).rows).toEqual([]);
    expect((await restored.query("SELECT public FROM storage.buckets WHERE id='member-progress-photos'")).rows)
      .toEqual([{ public: false }]);
    await asUser(restored, owner, "DELETE FROM member_core_observations");
    expect((await asUser(restored, owner, records)).rows).toEqual([]);
    expect((await asUser(source, owner, records)).rows).toEqual([{ amount: 1.5 }]);
  } finally {
    await restored?.close();
    await source.close();
  }
}, 90_000);
