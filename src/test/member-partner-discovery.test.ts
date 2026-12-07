// @vitest-environment node
import { expect,it } from "vitest";
import { asUser,createTestDatabase } from "./database";

it("lists only volunteers, ranks explicitly shared interests, and hides private data and blocked or withdrawn members",async()=>{
  const db=await createTestDatabase();
  const a="a1470000-0000-4000-8000-000000000001";
  const b="a1470000-0000-4000-8000-000000000002";
  const c="a1470000-0000-4000-8000-000000000003";
  const t="a1470000-0000-4000-8000-000000000004";
  try{
    for(const [id,name,role] of [[a,"A","member"],[b,"B","member"],[c,"C","member"],[t,"Trainer","trainer"]]){
      await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name})]);
    }
    const toggle="SELECT set_member_partner_discovery($1,$2,$3)";
    const join=(id:string,interest:string)=>asUser(db,id,toggle,[id,true,interest]);
    const list=(id:string)=>asUser(db,id,"SELECT * FROM list_member_partner_candidates($1)",[id]);
    await join(b,"strength");
    await join(c,"wellness");
    expect((await list(a)).rows).toEqual([]);
    await expect(join(t,"strength")).rejects.toThrow(/Member account required/);
    // A stale listing after a role transition must not grant directory access.
    await db.query("INSERT INTO member_partner_discovery(user_id,interest) VALUES($1,'strength')",[t]);
    expect((await asUser(db,t,"SELECT read_member_partner_discovery($1) AS result",[t])).rows).toEqual([{result:null}]);
    await expect(list(t)).rejects.toThrow(/Member account required/);
    // Withdrawal remains possible even after a role change.
    await asUser(db,t,toggle,[t,false,""]);
    expect((await db.query("SELECT user_id FROM member_partner_discovery WHERE user_id=$1",[t])).rows).toEqual([]);

    await expect(join(a,"postpartum")).rejects.toThrow(/general fitness interest/);
    await join(a,"strength");
    for(const filter of ["p_page=>NULL","p_page=>-1","p_page=>1001","p_query=>NULL","p_query=>repeat('a',81)"]){
      await expect(asUser(db,a,`SELECT * FROM list_member_partner_candidates($1,${filter})`,[a])).rejects.toThrow(/Invalid directory filters/);
    }

    await asUser(db,b,"SELECT save_member_matching_preferences($1,$2::jsonb)",[b,JSON.stringify({fitness_goals:"Private sensitive detail",gender:"Private demographic"})]);
    expect((await list(a)).rows).toEqual([{member_id:b,display_name:"B",interest:"strength"},{member_id:c,display_name:"C",interest:"wellness"}]);
    await expect(asUser(db,a,toggle,[b,false,""])).rejects.toThrow(/Member account required/);
    await expect(asUser(db,a,"SELECT * FROM member_partner_discovery")).rejects.toThrow(/permission denied/);
    expect((await asUser(db,a,"SELECT read_member_partner_discovery($1) AS result",[b])).rows).toEqual([{result:null}]);
    await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[b,a]);
    expect((await list(a)).rows).toEqual([{member_id:c,display_name:"C",interest:"wellness"}]);
    await asUser(db,c,toggle,[c,false,""]);
    expect((await list(a)).rows).toEqual([]);
    await asUser(db,a,toggle,[a,false,""]);
    expect((await list(a)).rows).toEqual([]);
    await db.exec("SET ROLE anon");
    try{await expect(db.query("SELECT * FROM list_member_partner_candidates($1)",[a])).rejects.toThrow(/permission denied/);}
    finally{await db.exec("RESET ROLE");}
  }finally{await db.close();}
},60000);
