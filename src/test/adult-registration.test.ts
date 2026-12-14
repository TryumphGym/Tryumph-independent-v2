// @vitest-environment node
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { createTestDatabase } from "./database";

it("blocks unconfirmed new Auth users before profile creation and preserves existing email and OAuth accounts", async () => {
  const db = await createTestDatabase("0218_zz.sql", { strictAuthSignup: true });
  const oldEmail = "a2190000-0000-4000-8000-000000000001";
  const oldGoogle = "a2190000-0000-4000-8000-000000000002";
  const newAccount = "a2190000-0000-4000-8000-000000000003";
  const insert = (id: string, email: string | null, provider: string, metadata: object, anonymous = false) =>
    db.query("INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data,is_anonymous) VALUES($1,$2,$3,$4,$5)",
      [id, email, { provider }, metadata, anonymous]);
  try {
    await insert(oldEmail, "older@example.invalid", "email", { name: "Existing member" });
    await insert(oldGoogle, "trainer@example.invalid", "google", { name: "Existing trainer", requested_role: "trainer" });
    await db.exec(await readFile(new URL("../../migrations/0219_adult_registration_guard.sql", import.meta.url), "utf8"));
    await db.exec("CREATE ROLE supabase_auth_admin; GRANT USAGE ON SCHEMA auth TO supabase_auth_admin; GRANT INSERT ON auth.users TO supabase_auth_admin; SET ROLE supabase_auth_admin");
    const fixture = "member@example.invalid";
    await expect(insert(newAccount, fixture, "email", {})).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, fixture, "email", { adult_confirmed: false })).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, fixture, "email", { adult_confirmed: "true" })).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, fixture, "google", { adult_confirmed: true, provider: "email" })).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, fixture, "phone", { adult_confirmed: true })).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, null, "email", { adult_confirmed: true })).rejects.toThrow(/Create an adult account/);
    await expect(insert(newAccount, fixture, "email", { adult_confirmed: true }, true)).rejects.toThrow(/Create an adult account/);
    await db.exec("RESET ROLE");
    expect((await db.query("SELECT id FROM auth.users WHERE id=$1", [newAccount])).rows).toEqual([]);
    expect((await db.query("SELECT id FROM profiles WHERE id=$1", [newAccount])).rows).toEqual([]);
    await db.exec("SET ROLE supabase_auth_admin");
    await insert(newAccount, fixture, "email", { adult_confirmed: true, name: "Attested member" });
    await db.exec("RESET ROLE");
    // An existing identity is updated, not re-created, when it signs in or links.
    await db.query("UPDATE auth.users SET raw_app_meta_data=$1 WHERE id=$2", [
      { provider: "email", providers: ["email", "google"] }, newAccount,
    ]);
    expect((await db.query("SELECT id,name,role FROM profiles ORDER BY id")).rows).toEqual([
      { id: oldEmail, name: "Existing member", role: "member" },
      { id: oldGoogle, name: "Existing trainer", role: "trainer" },
      { id: newAccount, name: "Attested member", role: "member" },
    ]);
  } finally {
    await db.close();
  }
}, 60_000);
