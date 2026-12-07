// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("shares upcoming public reservations only with selected friends and joined member Trybes, and withdraws on private veto or cancellation",async()=>{
 const db=await createTestDatabase();
 const a="a1720000-0000-4000-8000-000000000001",b="a1720000-0000-4000-8000-000000000002",c="a1720000-0000-4000-8000-000000000003",t="a1720000-0000-4000-8000-000000000004";
 const request="a1720000-0000-4000-8000-000000000005",group="group-"+request;
 try{
  for(const id of [a,b,c,t])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:id===t?"trainer":"member",name:"Fixture"})]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,c]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_live_share',true)",[t]);
  const id=(await db.query<{id:string}>("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,session_type,minutes) VALUES($1,'Fixture','Public class',now()+interval '1 day','scheduled',30) RETURNING id",[t])).rows[0]!.id;
  await db.query("INSERT INTO live_room_access(user_id,session_id,status) VALUES($1,$2,'pending')",[a,id]);
  await db.query("INSERT INTO friendships(user_id,friend_id,friend_name) VALUES($1,$2,'Friend'),($2,$1,'Owner')",[a,b]);
  await asUser(db,a,"SELECT create_member_trybe('Shared fixture','Fixture','public',$1)",[request]);
  await asUser(db,b,"INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,$2)",[b,group]);
  const save="SELECT set_my_live_share($1,$2,$3,$4,$5)",read="SELECT * FROM read_shared_live_reservations($1,$2)";
  expect((await asUser(db,b,read,[b,null])).rows).toEqual([]);
  await expect(asUser(db,b,save,[a,id,"friend",b,true])).rejects.toThrow(/Own reservation/);
  await expect(asUser(db,a,save,[a,id,"friend",c,true])).rejects.toThrow(/Accepted unblocked/);
  await asUser(db,a,save,[a,id,"friend",b,true]);
  await asUser(db,a,save,[a,id,"trybe",group,true]);
  expect((await asUser(db,b,read,[b,null])).rows).toMatchObject([{session_id:id,title:"Public class"}]);
  expect((await asUser(db,b,read,[b,group])).rows).toMatchObject([{session_id:id}]);
  expect((await asUser(db,c,read,[c,group])).rows).toEqual([]);
  expect((await asUser(db,c,read,[b,group])).rows).toEqual([]);
  await expect(asUser(db,b,"SELECT * FROM member_live_friend_shares")).rejects.toThrow(/permission denied/);
  await asUser(db,a,"SELECT set_my_live_reservation_private($1,$2,true)",[a,id]);
  expect((await asUser(db,b,read,[b,null])).rows).toEqual([]);
  expect((await asUser(db,b,read,[b,group])).rows).toEqual([]);
  await asUser(db,a,"SELECT set_my_live_reservation_private($1,$2,false)",[a,id]);
  expect((await asUser(db,b,read,[b,null])).rows).toEqual([]);
  await asUser(db,a,save,[a,id,"friend",b,true]);
  await db.query("UPDATE live_room_access SET status='cancelled' WHERE user_id=$1 AND session_id=$2",[a,id]);
  expect((await asUser(db,b,read,[b,null])).rows).toEqual([]);
  expect((await db.query("SELECT count(*)::int AS n FROM live_room_access")).rows).toEqual([{n:1}]);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
