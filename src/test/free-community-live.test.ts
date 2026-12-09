// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("keeps free class creation gated and verified attendance separate from paid access and membership allowances",async()=>{
 const db=await createTestDatabase();
 const m="a1960000-0000-4000-8000-000000000001",t="a1960000-0000-4000-8000-000000000002",other="a1960000-0000-4000-8000-000000000003",admin="a1960000-0000-4000-8000-000000000004";
 try{
  for(const id of [m,t,other,admin])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:id===t?"trainer":"member",name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,admin]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_free',true)",[t]);
  const create="INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,price_cents,seat_capacity) VALUES($1,'Fixture','Free community',now()+interval '5 minutes',0,1) RETURNING id";
  await expect(asUser(db,t,create,[t])).rejects.toThrow(/creation is not enabled/);
  await db.query("UPDATE free_community_live_policy SET creation_enabled=true");
  const id=(await asUser<{id:string}>(db,t,create,[t])).rows[0]!.id;
  await db.query("UPDATE free_community_live_policy SET creation_enabled=false");
  await expect(asUser(db,t,"UPDATE live_sessions SET price_cents=500 WHERE id=$1",[id])).rejects.toThrow(/immutable/);
  await expect(db.query("SELECT get_live_checkout_intent($1,$2)",[m,id])).rejects.toThrow(/no checkout/);
  await expect(db.query("SELECT authorize_free_live_member($1,$2)",[m,id])).rejects.toThrow(/reservation required/);
  await asUser(db,m,"SELECT set_live_reservation($1,true)",[id]);
  await expect(asUser(db,other,"SELECT set_live_reservation($1,true)",[id])).rejects.toThrow(/Class is full/);
  await expect(asUser(db,m,"SELECT consume_attended_live_token($1,$2)",[m,id])).rejects.toThrow(/permission denied/);
  expect((await db.query("SELECT authorize_free_live_member($1,$2) ok",[m,id])).rows).toEqual([{ok:true}]);
  await db.query("UPDATE live_sessions SET status='live' WHERE id=$1",[id]);
  await db.query("SELECT consume_attended_live_token($1,$2)",[m,id]);
  const first=(await db.query("SELECT status,first_joined_at FROM live_room_access WHERE session_id=$1 AND user_id=$2",[id,m])).rows[0];
  expect(first).toMatchObject({status:"pending",first_joined_at:expect.anything()});
  await db.query("SELECT consume_attended_live_token($1,$2)",[m,id]);
  await asUser(db,m,"SELECT set_live_reservation($1,false)",[id]);
  expect((await db.query("SELECT status,first_joined_at FROM live_room_access WHERE session_id=$1 AND user_id=$2",[id,m])).rows[0]).toEqual(first);
  await expect(db.query("UPDATE live_room_access SET status='paid' WHERE session_id=$1",[id])).rejects.toThrow(/Free classes cannot/);
  expect((await db.query("SELECT count(*)::int n FROM wallet_redemptions")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int n FROM trainer_earnings")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int n FROM subscriber_live_access")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int n FROM live_checkout_intents")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
