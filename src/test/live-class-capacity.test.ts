// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("enforces a shared seat limit across reservation and subscriber admission, releases cancelled or expired seats, preserves reconnects and prevents unsafe edits",async()=>{
 const db=await createTestDatabase();
 const a="a1940000-0000-4000-8000-000000000001",b="a1940000-0000-4000-8000-000000000002",c="a1940000-0000-4000-8000-000000000003",t="a1940000-0000-4000-8000-000000000004";
 try{
  for(const id of [a,b,c,t])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:id===t?"trainer":"member",name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[c]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,c]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_capacity',true)",[t]);
  const id=(await db.query<{id:string}>("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,session_type,minutes,seat_capacity) VALUES($1,'Fixture','Limited class',now()+interval '1 day','scheduled',30,1) RETURNING id",[t])).rows[0]!.id;
  await asUser(db,a,"SELECT set_live_reservation($1,true)",[id]);
  await asUser(db,a,"SELECT set_live_reservation($1,true)",[id]);
  await expect(asUser(db,b,"SELECT set_live_reservation($1,true)",[id])).rejects.toThrow(/Class is full/);
  await expect(db.query("INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,hold_until) VALUES($1,$2,$3,now()+interval '1 hour')",[id,b,t])).rejects.toThrow(/Class is full/);
  await db.query("INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,hold_until) VALUES($1,$2,$3,now()+interval '1 hour')",[id,a,t]);
  expect((await asUser(db,b,"SELECT \"full\" FROM live_capacity_status(ARRAY[$1::uuid])",[id])).rows).toEqual([{full:true}]);
  expect((await asUser(db,a,"SELECT \"full\" FROM live_capacity_status(ARRAY[$1::uuid])",[id])).rows).toEqual([{full:false}]);
  await asUser(db,a,"SELECT set_live_reservation($1,false)",[id]);
  await db.query("UPDATE subscriber_live_access SET hold_until=now()-interval '1 minute' WHERE session_id=$1 AND user_id=$2",[id,a]);
  await asUser(db,b,"SELECT set_live_reservation($1,true)",[id]);
  await db.query("UPDATE live_sessions SET seat_capacity=2 WHERE id=$1",[id]);
  await asUser(db,a,"SELECT set_live_reservation($1,true)",[id]);
  await expect(db.query("UPDATE live_sessions SET seat_capacity=1 WHERE id=$1",[id])).rejects.toThrow(/below existing/);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int AS n FROM wallet_redemptions")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
