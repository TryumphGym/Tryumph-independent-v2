// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("binds reporting to the expected trainer and compares equal non-overlapping periods",async()=>{
 const db=await createTestDatabase();
 const a="a1560000-0000-4000-8000-000000000001",b="a1560000-0000-4000-8000-000000000002",m="a1560000-0000-4000-8000-000000000003";
 try{
  for(const id of [a,b,m])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)",[a,b]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$3),($2,'CPR/AED',(current_date+365)::text,'verified',now(),$3)",[a,b,m]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_compare_a',true),($2,'acct_compare_b',true)",[a,b]);
  await db.query("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,status) VALUES($1,'Trainer','Current cancellation',now()+interval '10 days','cancelled'),($1,'Trainer','Earlier cancellation',now()+interval '3 days','cancelled'),($2,'Other','Foreign cancellation',now()+interval '10 days','cancelled')",[a,b]);
  const range="now()+interval '7 days',now()+interval '14 days'";
  const query="SELECT creator_session_comparison($1,"+range+") AS report";
  expect((await asUser(db,a,query,[a])).rows).toMatchObject([{report:{current:{liveClassesCancelled:1},previous:{liveClassesCancelled:1}}}]);
  expect((await asUser(db,b,query,[b])).rows).toMatchObject([{report:{current:{liveClassesCancelled:1},previous:{liveClassesCancelled:0}}}]);
  await expect(asUser(db,b,query,[a])).rejects.toThrow(/Expected trainer/);
  await expect(asUser(db,a,query,[null])).rejects.toThrow(/Expected trainer/);
  await expect(asUser(db,m,query,[m])).rejects.toThrow(/Trainer and valid/);
  await expect(asUser(db,b,"SELECT creator_business_report_for_account($1,now()-interval '1 day',now())",[a])).rejects.toThrow(/Expected trainer/);
  await db.exec("SET ROLE anon");
  try{await expect(db.query(query,[a])).rejects.toThrow(/permission denied/);}finally{await db.exec("RESET ROLE");}
 }finally{await db.close();}
},60000);
