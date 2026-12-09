// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("supports opt-in paid written coaching without granting free bookings, enforces quotas, isolation and revocation",async()=>{
 const db=await createTestDatabase();
 const m="a1950000-0000-4000-8000-000000000001",t="a1950000-0000-4000-8000-000000000002",x="a1950000-0000-4000-8000-000000000003",admin="a1950000-0000-4000-8000-000000000004",a="a1950000-0000-4000-8000-000000000005",b="a1950000-0000-4000-8000-000000000006",c="a1950000-0000-4000-8000-000000000007";
 const benefits={scheduledLives:false,memberOnlyLives:false,liveClassesPerMonth:0,programAccess:"none",selectedProgramIds:[],memberVideos:false,earlyAccess:false,trybePosts:true,autoIncludeNewPrograms:false,coachingCheckIns:2};
 try{
  for(const id of [m,t,x,admin])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:id===t?"trainer":"member",name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,admin]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_coaching',true)",[t]);
  await db.query("SELECT approve_creator_terms($1,true,1000,'fixture-v1')",[admin]);
  await asUser(db,t,"SELECT save_creator_tier_draft(1::smallint,'Written coaching','Two written check-ins',2000,$1::jsonb)",[JSON.stringify(benefits)]);
  await expect(asUser(db,t,"SELECT publish_creator_tier(1::smallint,true)")).rejects.toThrow(/price within current policy/);
  await db.query("UPDATE creator_tier_policy SET coaching_benefits_enabled=true");
  await asUser(db,t,"SELECT publish_creator_tier(1::smallint,true)");
  const order=(await db.query<{id:string}>("SELECT o.id FROM creator_published_tiers p CROSS JOIN LATERAL begin_creator_tier_order($1,$2,p.tier_no,p.revision) o WHERE p.trainer_id=$2",[m,t])).rows[0]!.id;
  await db.query("SELECT attach_creator_subscription($1,'cs_fixture_checkin','sub_fixture_checkin','cus_fixture_checkin','active',false)",[order]);
  const status="SELECT allowance,remaining,relationship_active FROM my_membership_coaching_status($1,$2)";
  expect((await asUser(db,m,status,[m,t])).rows).toEqual([]);
  const receipt=(await db.query<{id:string}>("SELECT record_creator_invoice($1,'in_fixture_checkin','pi_fixture_checkin',2000,88,0,now()-interval '1 minute',now()+interval '30 days',now()) id",[order])).rows[0]!.id;
  expect((await asUser(db,m,status,[m,t])).rows).toEqual([{allowance:2,remaining:2,relationship_active:false}]);
  const request="SELECT request_membership_coaching($1,$2,$3,$4)";
  await expect(asUser(db,m,request,[m,t,a,"Private question"])).rejects.toThrow(/active coaching relationship/);
  await asUser(db,m,"SELECT request_coaching_relationship($1)",[t]);await asUser(db,t,"SELECT accept_coaching_relationship($1)",[m]);
  await asUser(db,m,request,[m,t,a,"Private question"]);
  await asUser(db,m,request,[m,t,a,"Private question"]);
  await asUser(db,m,request,[m,t,b,"Second question"]);
  await expect(asUser(db,m,request,[m,t,c,"Over quota"])).rejects.toThrow(/No remaining/);
  expect((await asUser(db,x,"SELECT * FROM list_membership_coaching($1,0)",[x])).rows).toEqual([]);
  await expect(asUser(db,x,"SELECT * FROM list_membership_coaching($1,0)",[m])).rejects.toThrow(/Expected account/);
  await expect(asUser(db,x,"SELECT fulfill_membership_coaching($1,$2,'Forged reply')",[x,a])).rejects.toThrow(/unavailable/);
  await asUser(db,t,"SELECT fulfill_membership_coaching($1,$2,'Private response')",[t,a]);
  await asUser(db,t,"SELECT fulfill_membership_coaching($1,$2,'Private response')",[t,a]);
  expect((await asUser(db,m,"SELECT body FROM coaching_feedback_inbox() WHERE id=$1",[a])).rows).toEqual([{body:"Private response"}]);
  await asUser(db,m,"SELECT withdraw_membership_coaching($1,$2)",[m,b]);
  expect((await asUser(db,m,status,[m,t])).rows).toEqual([{allowance:2,remaining:1,relationship_active:true}]);
  await asUser(db,m,request,[m,t,c,"Final question"]);
  await db.query("UPDATE creator_receipts SET refunded_cents=2000 WHERE id=$1",[receipt]);
  expect((await asUser(db,m,status,[m,t])).rows).toEqual([]);
  await expect(asUser(db,t,"SELECT fulfill_membership_coaching($1,$2,'Refunded reply')",[t,c])).rejects.toThrow(/benefit unavailable/);
  await asUser(db,m,"SELECT end_coaching_relationship($1)",[t]);
  expect((await asUser(db,m,"SELECT state,question FROM list_membership_coaching($1,0) WHERE id=$2",[m,c])).rows).toEqual([{state:"withdrawn",question:null}]);
  expect((await db.query("SELECT count(*)::int n FROM private_session_access")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int n FROM wallet_redemptions")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
