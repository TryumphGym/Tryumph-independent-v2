// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("counts current trainer readiness separately from signed-in visits and excludes ordinary members and admins",async()=>{
 const db=await createTestDatabase();
 const ids=Array.from({length:5},(_,i)=>"a1530000-0000-4000-8000-"+String(i+1).padStart(12,"0"));
 const [listed,unlisted,pending,admin,member]=ids as [string,string,string,string,string];
 const query="SELECT founder_trainer_readiness_snapshot() AS result";
 try{
  for(const id of ids)await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id=ANY($1::uuid[])",[ids.slice(0,4)]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  for(const id of [listed,unlisted,admin])await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[id,member]);
  await db.query("INSERT INTO certifications(user_id,name,status) VALUES($1,'CPR/AED','pending')",[pending]);
  await db.query("INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) VALUES($1,'Fixture workout','owned/fixture.mp4',20,'approved')",[listed]);
  await db.query("INSERT INTO account_activity_days(user_id,day,time_zone,created_at) VALUES($1,current_date,'UTC',now()),($2,current_date,'UTC',now()),($3,current_date,'UTC',now())",[listed,pending,admin]);
  await db.exec("SET ROLE service_role");
  try{expect((await db.query(query)).rows).toEqual([{result:{registered:3,registeredLast30Days:3,credentialRecords:3,pendingCredentialReview:1,currentlyVerified:2,verifiedWithListings:1,verifiedRecentVisitors:1,verifiedListedRecentVisitors:1}}]);}
  finally{await db.exec("RESET ROLE");}
  for(const id of [listed,member,admin])await expect(asUser(db,id,query)).rejects.toThrow(/permission denied/);
  await db.exec("SET ROLE anon");
  try{await expect(db.query(query)).rejects.toThrow(/permission denied/);}
  finally{await db.exec("RESET ROLE");}
  await db.query("UPDATE certifications SET expires=((now() AT TIME ZONE 'America/Chicago')::date-1)::text WHERE user_id=$1",[listed]);
  expect((await db.query(query)).rows).toMatchObject([{result:{currentlyVerified:1,verifiedWithListings:0,verifiedRecentVisitors:0}}]);
 }finally{await db.close();}
},60000);
