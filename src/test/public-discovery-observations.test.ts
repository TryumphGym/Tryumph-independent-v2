// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("records only eligible public impressions and matches subsequent opens without exposing member keys",async()=>{
 const db=await createTestDatabase();
 const trainer="a1870000-0000-4000-8000-000000000001",other="a1870000-0000-4000-8000-000000000002",member="a1870000-0000-4000-8000-000000000003",video="a1870000-0000-4000-8000-000000000010",privateVideo="a1870000-0000-4000-8000-000000000011";
 const observe="SELECT observe_public_discovery($1,'workouts',$2,$3)";
 const report="SELECT creator_public_discovery_report($1,30) AS report";
 try{
  for(const id of [trainer,other,member])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)",[trainer,other]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$3),($2,'CPR/AED',(current_date+365)::text,'verified',now(),$3)",[trainer,other,member]);
  await db.query("INSERT INTO video_uploads(guid,user_id,library_id,access_scope) VALUES($1,$2,'999','program')",[privateVideo,trainer]);
  await db.query("INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status,access_scope) VALUES($1,$3,'Public','fixture.mp4',12,'approved','public'),($2,$3,'Private','bunny:999:'||$2::uuid::text,12,'approved','program')",[video,privateVideo,trainer]);
  await asUser(db,member,observe,[member,video,true]);
  await asUser(db,member,observe,[member,privateVideo,false]);
  await asUser(db,member,observe,[other,video,false]);
  expect((await db.query("SELECT count(*)::int AS n FROM public_discovery_observations")).rows).toEqual([{n:0}]);
  await asUser(db,member,observe,[member,video,false]);
  await asUser(db,member,observe,[member,video,false]);
  await asUser(db,member,observe,[member,video,true]);
  expect((await db.query("SELECT opened,acted FROM public_discovery_observations")).rows).toEqual([{opened:true,acted:false}]);
  await asUser(db,member,"SELECT start_creator_playback($1)",[video]);
  expect((await db.query("SELECT opened,acted FROM public_discovery_observations")).rows).toEqual([{opened:true,acted:true}]);
  const live="a1870000-0000-4000-8000-000000000012";
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_discovery_a',true)",[trainer]);
  await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Trainer','Public fixture',now()+interval '3 days','scheduled')",[live,trainer]);
  await asUser(db,member,"SELECT observe_public_discovery($1,'live',$2,false)",[member,live]);
  await asUser(db,member,"SELECT set_live_reservation($1,true)",[live]);
  expect((await db.query("SELECT acted FROM public_discovery_observations WHERE source='live'")).rows).toEqual([{acted:true}]);
  const suppressed={source:"workouts",impressedMembers:null,openingMembers:null,openRateFloor:null};
  expect((await asUser(db,trainer,report,[trainer])).rows).toMatchObject([{report:{rows:expect.arrayContaining([expect.objectContaining(suppressed)])}}]);
  await db.query("INSERT INTO public_discovery_observations(trainer_id,source,item_id,day,member_key,opened,acted) SELECT $1,'workouts',$2,(now() AT TIME ZONE 'UTC')::date-1,'synthetic-'||i,i<=23,i<=21 FROM generate_series(1,53) i",[trainer,video]);
  expect((await asUser(db,trainer,report,[trainer])).rows).toMatchObject([{report:{rows:expect.arrayContaining([expect.objectContaining({source:"workouts",impressedMembers:50,impressionDays:50,openingMembers:20,openRateFloor:40,actingMembers:20,actionRateFloor:30})])}}]);
  expect((await asUser(db,other,report,[other])).rows).toMatchObject([{report:{rows:expect.arrayContaining([expect.objectContaining(suppressed)])}}]);
  await expect(asUser(db,other,report,[trainer])).rejects.toThrow(/Verified trainer/);
  await expect(asUser(db,member,report,[member])).rejects.toThrow(/Verified trainer/);
  await expect(asUser(db,trainer,"SELECT * FROM public_discovery_observations")).rejects.toThrow(/permission denied/);
  await db.query("INSERT INTO public_discovery_observations(trainer_id,source,item_id,day,member_key) VALUES($1,'workouts',$2,(now() AT TIME ZONE 'UTC')::date-91,'old-synthetic')",[trainer,video]);
  await db.exec("SET ROLE service_role");
  try{await db.query("SELECT purge_discovery_demand()");}finally{await db.exec("RESET ROLE");}
  expect((await db.query("SELECT count(*)::int AS n FROM public_discovery_observations WHERE member_key='old-synthetic'")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
