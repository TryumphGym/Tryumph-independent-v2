// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("keeps the deployment default off and enforces verified MFA on existing privileged paths when enabled locally", async () => {
  const db = await createTestDatabase("0211_privileged_mfa_policy.sql");
  const admin = crypto.randomUUID();
  const member = crypto.randomUUID();
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'admin@fixture.invalid'),($2,'member@fixture.invalid')", [admin,member]);
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [admin]);
    const status = "SELECT has_role($1,'admin') AS allowed, privileged_mfa_required() AS step_up";
    const read = (who: string) => asUser(db,who,status,[who]);
    const claims = (aal: string) => db.query("SELECT set_config('request.jwt.claims',$1,false)", [JSON.stringify({aal})]);
    await claims("aal1");
    expect((await read(admin)).rows).toEqual([{allowed:true,step_up:false}]);
    await expect(asUser(db,admin,"UPDATE tryumph_internal.privileged_auth_policy SET require_admin_mfa=true"))
      .rejects.toThrow(/permission denied/);
    await db.exec("UPDATE tryumph_internal.privileged_auth_policy SET require_admin_mfa=true");
    expect((await read(admin)).rows).toEqual([{allowed:false,step_up:true}]);
    expect((await read(member)).rows).toEqual([{allowed:false,step_up:false}]);
    await expect(asUser(db,admin,"SELECT configure_creator_prices(100,10000,500)"))
      .rejects.toThrow(/Admins only/);
    await claims("aal2");
    expect((await read(member)).rows).toEqual([{allowed:false,step_up:false}]);
    expect((await read(admin)).rows).toEqual([{allowed:true,step_up:false}]);
    await asUser(db,admin,"SELECT configure_creator_prices(100,10000,500)");
    await db.query("INSERT INTO account_restrictions(user_id,scope,reason,admin_id) VALUES($1,'suspended','Synthetic restriction',$2)", [admin,member]);
    expect((await read(admin)).rows).toEqual([{allowed:false,step_up:false}]);
    await db.exec("SET ROLE service_role");
    expect((await db.query("SELECT has_role($1,'admin') AS allowed",[admin])).rows)
      .toEqual([{allowed:true}]);
  } finally { await db.close(); }
}, 90_000);
