// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("records observed cancellation transitions without reconstructing old records and scopes report access",async()=>{
 const db=await createTestDatabase();
 const a="a1860000-0000-4000-8000-000000000001",b="a1860000-0000-4000-8000-000000000002",m="a1860000-0000-4000-8000-000000000003",live="a1860000-0000-4000-8000-000000000010";
 const report="SELECT creator_cancellation_report($1,30) AS report";
 try{
  for(const id of [a,b,m])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)",[a,b]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$3),($2,'CPR/AED',(current_date+365)::text,'verified',now(),$3)",[a,b,m]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_cancel_a',true),($2,'acct_cancel_b',true)",[a,b]);
  await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Trainer','Fixture class',now()+interval '10 days','scheduled')",[live,a]);
  await db.query("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,status) VALUES($1,'Trainer','Old cancelled fixture',now()+interval '11 days','cancelled')",[a]);
  await db.query("UPDATE live_sessions SET status='cancelled' WHERE id=$1",[live]);
  await db.query("UPDATE live_sessions SET status='cancelled' WHERE id=$1",[live]);
  expect((await db.query("SELECT kind,events::int AS events FROM creator_cancellation_days WHERE trainer_id=$1",[a])).rows).toEqual([{kind:"live_class",events:1}]);
  await db.query("INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status) VALUES('fixture-history-cancel',$1,$2,'2038-01-01','10:00','2038-01-01','deposit_paid')",[a,m]);
  await db.query("UPDATE private_session_access SET status='cancelled' WHERE checkout_id='fixture-history-cancel'");
  await db.query("INSERT INTO creator_offers(trainer_id,title,price_cents) VALUES($1,'Fixture membership',1500)",[a]);
  await db.query("INSERT INTO creator_prices(trainer_id,revision,price_cents) VALUES($1,1,1500)",[a]);
  await db.query("INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,destination,subscription_id,state,billing_status) VALUES($1,$2,1,1500,1000,'fixture-terms','fixture-destination','fixture-sub','confirmed','active')",[m,a]);
  await db.query("UPDATE creator_orders SET cancel_at_period_end=true WHERE trainer_id=$1",[a]);
  await db.query("UPDATE creator_orders SET renewal_stop_requested=true WHERE trainer_id=$1",[a]);
  await db.query("UPDATE creator_orders SET billing_status='canceled' WHERE trainer_id=$1",[a]);
  expect((await db.query("SELECT kind,events::int AS events FROM creator_cancellation_days WHERE trainer_id=$1 ORDER BY kind",[a])).rows).toEqual([{kind:"live_class",events:1},{kind:"membership_cancelled",events:1},{kind:"membership_stop_requested",events:1},{kind:"private_booking",events:1}]);
  const future="a1860000-0000-4000-8000-000000000011";
  await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Trainer','Future withdrawal',now()+interval '3 days','scheduled')",[future,a]);
  await db.query("INSERT INTO live_room_access(session_id,user_id,status) VALUES($1,$2,'pending')",[future,m]);
  await asUser(db,m,"SELECT set_live_reservation($1,false)",[future]);
  expect((await db.query("SELECT kind,events::int AS events FROM creator_cancellation_days WHERE trainer_id=$1 AND kind='member_live_withdrawal'",[a])).rows).toEqual([{kind:"member_live_withdrawal",events:1}]);
  await asUser(db,m,"SELECT set_live_reservation($1,false)",[future]);
  expect((await db.query("SELECT events::int AS events FROM creator_cancellation_days WHERE trainer_id=$1 AND kind='member_live_withdrawal'",[a])).rows).toEqual([{events:1}]);
  expect((await asUser(db,a,report,[a])).rows).toMatchObject([{report:{liveClasses:null,privateBookings:null}}]);
  await db.query("UPDATE creator_cancellation_coverage SET started_at=now()-interval '10 days'");
  await db.query("UPDATE creator_cancellation_days SET day=(now() AT TIME ZONE 'UTC')::date-1 WHERE trainer_id=$1",[a]);
  expect((await asUser(db,a,report,[a])).rows).toMatchObject([{report:{liveClasses:1,privateBookings:null,renewalStops:null,membershipCancellations:null}}]);
  await db.query("UPDATE creator_cancellation_days SET events=13 WHERE trainer_id=$1 AND kind='private_booking'",[a]);
  expect((await asUser(db,a,report,[a])).rows).toMatchObject([{report:{liveClasses:1,privateBookings:10}}]);
  expect((await asUser(db,b,report,[b])).rows).toMatchObject([{report:{liveClasses:0,privateBookings:null}}]);
  await expect(asUser(db,b,report,[a])).rejects.toThrow(/Trainer and valid/);
  await expect(asUser(db,m,report,[m])).rejects.toThrow(/Trainer and valid/);
  await expect(asUser(db,a,"SELECT * FROM creator_cancellation_days")).rejects.toThrow(/permission denied/);
  await db.query("INSERT INTO creator_cancellation_days(trainer_id,day,kind,events) VALUES($1,(now() AT TIME ZONE 'UTC')::date-91,'live_class',1)",[a]);
  await db.exec("SET ROLE service_role");
  try{await db.query("SELECT purge_discovery_demand()");}finally{await db.exec("RESET ROLE");}
  expect((await db.query("SELECT count(*)::int AS n FROM creator_cancellation_days WHERE day<(now() AT TIME ZONE 'UTC')::date-90")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
