// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

// 15367b8's Founder HQ uses these direct table updates in TryumphSpotlight.
// A Worker rollback cannot restore these workflows after the migration.
it("keeps legacy Spotlight writes revoked and the PDF reviewer RPC server-only", async () => {
  const db = await createTestDatabase();
  const admin = crypto.randomUUID();
  try {
    await db.query("INSERT INTO auth.users(id) VALUES ($1)", [admin]);
    await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'admin')", [admin]);
    await expect(asUser(db, admin,
      "UPDATE spotlight_packages SET price_cents=500, inventory=1, available=false, updated_at=now() WHERE days=7",
    )).rejects.toMatchObject({ code: "42501" });
    await expect(asUser(db, admin,
      "UPDATE spotlight_campaigns SET admin_eligible=false, admin_note='', updated_at=now() WHERE status='draft'",
    )).rejects.toMatchObject({ code: "42501" });
    const permissions = await db.query(`
      SELECT role, has_function_privilege(role, 'public.program_pdf_review_path(uuid,uuid)', 'EXECUTE') AS can_review
      FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS roles(role)
      ORDER BY role
    `);
    expect(permissions.rows).toEqual([
      { role: "anon", can_review: false },
      { role: "authenticated", can_review: false },
      { role: "service_role", can_review: true },
    ]);
  } finally {
    await db.close();
  }
}, 90_000);
