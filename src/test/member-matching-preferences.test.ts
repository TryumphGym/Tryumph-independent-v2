// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("stores only allowed voluntary answers and never exposes another member's preferences", async () => {
  const db = await createTestDatabase();
  const a = "a1330000-0000-4000-8000-000000000001";
  const b = "a1330000-0000-4000-8000-000000000002";
  const trainer = "a1330000-0000-4000-8000-000000000003";
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'a@fixture.invalid'),($2,'b@fixture.invalid'),($3,'t@fixture.invalid')", [a,b,trainer]);
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [trainer]);
    const save = (id: string, value: unknown) => asUser(db,id,"SELECT save_member_matching_preferences($1,$2::jsonb)",[id,JSON.stringify(value)]);
    const read = async (id: string) => (await asUser(db,id,"SELECT read_member_matching_preferences($1) AS result",[id])).rows;
    expect(await read(a)).toEqual([{result:null}]);
    await save(a,{fitness_interests:" Walking ",gender:"",availability:"Evenings"});
    expect(await read(a)).toEqual([{result:{fitness_interests:"Walking",availability:"Evenings"}}]);
    expect(await read(b)).toEqual([{result:null}]);
    expect((await asUser(db,b,"SELECT read_member_matching_preferences($1) AS result",[a])).rows).toEqual([{result:null}]);
    await expect(asUser(db,b,"SELECT save_member_matching_preferences($1,$2::jsonb)",[a,"{}"])).rejects.toThrow(/Member account required/);
    await expect(asUser(db,b,"SELECT * FROM member_matching_preferences")).rejects.toThrow(/permission denied/);
    await expect(save(b,{user_id:a})).rejects.toThrow(/Invalid preference/);
    await expect(save(b,{lifestyle:42})).rejects.toThrow(/Invalid preference/);
    await expect(save(b,{fitness_ability:"x".repeat(161)})).rejects.toThrow(/Invalid preference/);
    await expect(save(trainer,{fitness_interests:"Walking"})).rejects.toThrow(/Member account required/);
    await save(a,{});
    expect(await read(a)).toEqual([{result:null}]);
    await db.exec("SET ROLE anon");
    try {
      await expect(db.query("SELECT read_member_matching_preferences($1)",[a])).rejects.toThrow(/permission denied/);
    } finally { await db.exec("RESET ROLE"); }
  } finally { await db.close(); }
}, 60_000);
