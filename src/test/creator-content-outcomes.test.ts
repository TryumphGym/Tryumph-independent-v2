// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("separates paid program orders and viewing outcomes, suppresses small cohorts, and enforces trainer ownership",async()=>{
 const db=await createTestDatabase();
 const t="a1580000-0000-4000-8000-000000000001",other="a1580000-0000-4000-8000-000000000002";
 const members=Array.from({length:10},(_,i)=>"a1580000-0000-4000-8000-"+String(i+10).padStart(12,"0"));
 const query="SELECT creator_content_outcomes($1,now()-interval '7 days',now()+interval '1 minute') AS report";
 try{
  for(const id of [t,other,...members])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)",[t,other]);
  const v=(await db.query<{id:string}>("INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) VALUES($1,'Fixture','owned/outcomes.mp4',10,'approved') RETURNING id",[t])).rows[0]!.id;
  for(const id of members.slice(0,9))await db.query("INSERT INTO creator_playbacks(user_id,video_id,trainer_id,reported_seconds,created_at) VALUES($1,$2,$3,600,now()-interval '1 day')",[id,v,t]);
  expect((await asUser(db,t,query,[t])).rows).toMatchObject([{report:{reportedWatchMinutes:null,nearEndPercent:null,paidProgramOrders:0}}]);
  await db.query("INSERT INTO creator_playbacks(user_id,video_id,trainer_id,reported_seconds,created_at) VALUES($1,$2,$3,300,now()-interval '1 day')",[members[9],v,t]);
  const p=(await db.query<{id:string}>("INSERT INTO trainer_programs(trainer_id,title,builder_version) VALUES($1,'Fixture program',2) RETURNING id",[t])).rows[0]!.id;
  const e=(await db.query<{id:string}>("INSERT INTO program_editions(program_id,version,document) VALUES($1,1,'{}') RETURNING id",[p])).rows[0]!.id;
  for(let i=0;i<5;i++){
    const state=i===1?"refunded":i===4?"pending":"paid";
    const order=(await db.query<{id:string}>("INSERT INTO program_orders(program_id,edition_id,user_id,trainer_id,price_cents,commission_bps,terms_version,destination,intent_id,status,refunded_cents,paid_at) VALUES($1,$2,$3,$4,1000,1000,'fixture','acct_fixture',$5,$6,$7,CASE WHEN $6='pending' THEN NULL ELSE now()-interval '1 day' END) RETURNING id",[p,e,members[i],t,"fixture-intent-"+i,state,i===1?1000:i===2?200:0])).rows[0]!.id;
    if(i===3)await db.query("INSERT INTO program_disputes(id,order_id,status) VALUES('fixture-open',$1,'open')",[order]);
  }
  expect((await asUser(db,t,query,[t])).rows).toMatchObject([{report:{reportedWatchMinutes:90,nearEndPercent:90,paidProgramOrders:4,fullyRefundedOrders:1,partlyRefundedOrders:1,flaggedOrders:1,retainedPaidOrders:2}}]);
  expect((await asUser(db,other,query,[other])).rows).toMatchObject([{report:{reportedWatchMinutes:null,paidProgramOrders:0}}]);
  await expect(asUser(db,other,query,[t])).rejects.toThrow(/Trainer and valid/);
  await expect(asUser(db,members[0]!,query,[members[0]])).rejects.toThrow(/Trainer and valid/);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
