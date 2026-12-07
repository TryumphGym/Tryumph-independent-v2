// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("reports mature member action cohorts without identities or private data",async()=>{
 const db=await createTestDatabase();
 const ids=Array.from({length:12},(_,i)=>"a1570000-0000-4000-8000-"+String(i+1).padStart(12,"0"));
 const t="a1570000-0000-4000-8000-000000000020";
 const query="SELECT founder_member_activation_snapshot((now() AT TIME ZONE 'UTC')::date) AS result";
 try{
  for(const id of [...ids,t])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET created_at=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' -interval '20 days' WHERE id=ANY($1::uuid[])",[ids]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id=$1",[t]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[ids[11]]);
  const v=(await db.query<{id:string}>("INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) VALUES($1,'Fixture','owned/activation.mp4',20,'approved') RETURNING id",[t])).rows[0]!.id;
  for(const id of ids.slice(0,10)){
    await db.query("INSERT INTO creator_playbacks(user_id,video_id,trainer_id,created_at,updated_at) VALUES($1,$2,$3,now()-interval '18 days',now()-interval '18 days')",[id,v,t]);
    await db.query("INSERT INTO account_activity_days(user_id,day,time_zone,created_at) VALUES($1,current_date-19,'UTC',now()-interval '19 days')",[id]);
  }
  for(const id of ids.slice(0,4))await db.query("INSERT INTO creator_playbacks(user_id,video_id,trainer_id,created_at,updated_at) VALUES($1,$2,$3,now()-interval '10 days',now()-interval '10 days')",[id,v,t]);
  await db.query("INSERT INTO creator_playbacks(user_id,video_id,trainer_id,created_at,updated_at) VALUES($1,$2,$3,now()-interval '21 days',now()-interval '21 days')",[ids[10],v,t]);
  await db.exec("SET ROLE service_role");
  try{expect((await db.query(query)).rows).toMatchObject([{result:{cohort:{signups:11,activated:10,returned:4,visitedThenActivated:10}}}]);}
  finally{await db.exec("RESET ROLE");}
  await expect(asUser(db,ids[0]!,query)).rejects.toThrow(/permission denied/);
  await expect(asUser(db,ids[11]!,query)).rejects.toThrow(/permission denied/);
  await db.query("UPDATE profiles SET created_at=now() WHERE id=$1",[ids[0]]);
  expect((await db.query(query)).rows).toMatchObject([{result:{cohort:{signups:10,activated:9,returned:null}}}]);
  await db.query("UPDATE profiles SET created_at=now() WHERE id=$1",[ids[1]]);
  expect((await db.query(query)).rows).toMatchObject([{result:{cohort:null}}]);
 }finally{await db.close();}
},60000);
