// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("binds coaching transitions to the expected account, deduplicates notices, respects preferences and permanently withdraws all older grants on block",async()=>{
 const db=await createTestDatabase();
 const m="a1770000-0000-4000-8000-000000000001",t="a1770000-0000-4000-8000-000000000002",a="a1770000-0000-4000-8000-000000000003";
 try{
  for(const [id,role] of [[m,"member"],[t,"trainer"],[a,"member"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[a]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,a]);
  const change=(actor:string,owner:string,other:string,action:string)=>asUser(db,actor,"SELECT change_coaching_relationship_for_account($1,$2,$3)",[owner,other,action]);
  await expect(change(a,m,t,"request")).rejects.toThrow(/Expected coaching account/);
  await expect(asUser(db,a,"SELECT * FROM list_coaching_permissions_for_account($1)",[m])).rejects.toThrow(/Expected coaching account/);
  await change(m,m,t,"request");await change(m,m,t,"request");await change(t,t,m,"accept");await change(t,t,m,"accept");
  const notices=await db.query("SELECT user_id,body FROM account_notifications WHERE event_key LIKE 'coaching-relationship:%' ORDER BY user_id");
  expect(notices.rows).toEqual([{user_id:m,body:"A trainer accepted your coaching relationship request. You decide what to share."},{user_id:t,body:"You have a new coaching relationship request."}]);
  const scopes=["goal","workout_history","fitness_goals","weight","body_measurement","strength","endurance"];
  for(const scope of scopes)await asUser(db,m,"SELECT set_coaching_permission_for_account($1,$2,$3,true)",[m,t,scope]);
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[m,t]);
  await db.query("UPDATE message_controls SET blocked=false WHERE user_id=$1 AND other_id=$2",[m,t]);
  expect((await asUser(db,t,"SELECT shared_scopes FROM list_coaching_permissions_for_account($1)",[t])).rows).toEqual([{shared_scopes:[]}]);
  for(const scope of scopes)await expect(asUser(db,t,"SELECT coaching_progress_for_account($1,$2,$3)",[t,m,scope])).rejects.toThrow(/access denied/);
  await change(m,m,t,"end");await change(m,m,t,"request");await change(t,t,m,"accept");
  expect((await db.query("SELECT count(*)::int AS n FROM account_notifications WHERE event_key LIKE 'coaching-relationship:%'")).rows).toEqual([{n:2}]);
  await change(m,m,t,"end");
  await db.query("DELETE FROM account_notifications WHERE event_key LIKE 'coaching-relationship:%'");
  await db.query("UPDATE message_controls SET muted=true WHERE user_id=$1 AND other_id=$2",[m,t]);
  await db.query("INSERT INTO notification_preferences(user_id,creator_updates) VALUES($1,false) ON CONFLICT(user_id) DO UPDATE SET creator_updates=false",[t]);
  await change(m,m,t,"request");await change(t,t,m,"accept");
  expect((await db.query("SELECT count(*)::int AS n FROM account_notifications WHERE event_key LIKE 'coaching-relationship:%'")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
