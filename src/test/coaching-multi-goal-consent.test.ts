// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("requires a separate revocable grant for multi-goal titles and completion marks",async()=>{
 const db=await createTestDatabase();
 const m="a1650000-0000-4000-8000-000000000001",t="a1650000-0000-4000-8000-000000000002",a="a1650000-0000-4000-8000-000000000003",g="a1650000-0000-4000-8000-000000000004";
 try{
  for(const [id,role] of [[m,"member"],[t,"trainer"],[a,"member"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[a]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,a]);
  await asUser(db,m,"INSERT INTO member_fitness_goals(id,title) VALUES($1,'Synthetic private goal')",[g]);
  const grant=(enabled:boolean)=>asUser(db,m,"SELECT set_coaching_permission_for_account($1,$2,'fitness_goals',$3)",[m,t,enabled]);
  const read=()=>asUser(db,t,"SELECT coaching_progress_for_account($1,$2,'fitness_goals') AS data",[t,m]);
  await expect(grant(true)).rejects.toThrow(/Active coaching relationship/);
  await asUser(db,m,"SELECT request_coaching_relationship($1)",[t]);await asUser(db,t,"SELECT accept_coaching_relationship($1)",[m]);
  await asUser(db,m,"SELECT set_coaching_progress_permission($1,'goal',true)",[t]);
  await expect(read()).rejects.toThrow(/access denied/);
  await grant(true);
  expect((await read()).rows).toEqual([{data:{goals:[{title:"Synthetic private goal",completed:false}]}}]);
  expect((await asUser(db,t,"SELECT shared_scopes FROM list_coaching_permissions()")).rows).toEqual([{shared_scopes:["goal","fitness_goals"]}]);
  expect((await asUser(db,t,"SELECT * FROM member_fitness_goals")).rows).toEqual([]);
  await expect(asUser(db,a,"SELECT coaching_progress_for_account($1,$2,'fitness_goals')",[t,m])).rejects.toThrow(/Expected trainer/);
  expect((await asUser(db,m,"SELECT scope FROM coaching_progress_access_log")).rows).toEqual([{scope:"fitness_goals"}]);
  await grant(false);await expect(read()).rejects.toThrow(/access denied/);await grant(true);
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[m,t]);
  await expect(read()).rejects.toThrow(/access denied/);
  await db.query("UPDATE message_controls SET blocked=false WHERE user_id=$1 AND other_id=$2",[m,t]);
  await expect(read()).rejects.toThrow(/access denied/);await grant(true);
  await asUser(db,m,"SELECT end_coaching_relationship($1)",[t]);await expect(read()).rejects.toThrow(/access denied/);
 }finally{await db.close();}
},60000);
