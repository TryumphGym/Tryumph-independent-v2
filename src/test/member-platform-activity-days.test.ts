// @vitest-environment node
import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("derives private daily activity, deduplicates live entries and pages without exposing foreign records",async()=>{
 const db=await createTestDatabase("0159_zz.sql");
 const a="a1590000-0000-4000-8000-000000000001",b="a1590000-0000-4000-8000-000000000002",t="a1590000-0000-4000-8000-000000000003",l="a1590000-0000-4000-8000-000000000004";
 try{
  for(const id of [a,b,t])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id=$1",[t]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,b]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_159',true)",[t]);
  await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Fixture trainer','Fixture live',now(),'ended')",[l,t]);
  await db.query("INSERT INTO live_room_access(session_id,user_id,status,first_joined_at) VALUES($1,$2,'paid',now()),($1,$3,'pending',NULL)",[l,a,b]);
  await db.query("INSERT INTO subscriber_live_access(session_id,user_id,reserved_at,attended_at) VALUES($1,$2,now()-interval '1 day',now())",[l,a]);
  const v=(await db.query<{id:string}>("INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) VALUES($1,'Fixture','owned/history.mp4',20,'approved') RETURNING id",[t])).rows[0]!.id;
  await db.query("INSERT INTO member_workout_playback_progress(user_id,video_id,position_seconds,completed) VALUES($1,$3,1200,true),($2,$3,100,false)",[a,b,v]);
  const p=(await db.query<{id:string}>("INSERT INTO trainer_programs(trainer_id,title,builder_version) VALUES($1,'Fixture program',2) RETURNING id",[t])).rows[0]!.id;
  const e=(await db.query<{id:string}>("INSERT INTO program_editions(program_id,version,document) VALUES($1,1,'{}') RETURNING id",[p])).rows[0]!.id;
  await db.query("INSERT INTO program_progress(user_id,edition_id,step_id,completed,resumed_at) SELECT $1,$2,gen_random_uuid(),true,now()-n*interval '1 day' FROM generate_series(1,31) n",[a,e]);
  await db.exec(await readFile(new URL("../../migrations/0163_stable_platform_completion_dates.sql", import.meta.url), "utf8"));
  const dates = await db.query(
    "SELECT completion_marked_at, legacy_completion_activity_at FROM program_progress WHERE user_id=$1 ORDER BY legacy_completion_activity_at",
    [a],
  );
  expect(dates.rows).toHaveLength(31);
  expect(dates.rows[0]).toMatchObject({ completion_marked_at: null, legacy_completion_activity_at: expect.any(Date) });
  await db.query("UPDATE program_progress SET resumed_at=now() WHERE user_id=$1", [a]);
  expect((await db.query(
    "SELECT completion_marked_at, legacy_completion_activity_at FROM program_progress WHERE user_id=$1 ORDER BY legacy_completion_activity_at",
    [a],
  )).rows).toEqual(dates.rows);
  const query="SELECT * FROM my_platform_activity_days($1)";
  const report=(await asUser(db,a,query,[a])).rows;
  expect(report).toHaveLength(31);
  expect(report[0]).toMatchObject({workouts:1,live_entries:1,private_deliveries:0,program_steps:0,program_downloads:0});
  expect(report[1]).toMatchObject({workouts:0,live_entries:0,program_steps:1});
  const older=(await asUser(db,a,"SELECT * FROM my_platform_activity_days($1,(now() AT TIME ZONE 'UTC')::date-29)",[a])).rows;
  expect(older).toHaveLength(2);
  expect((await asUser(db,b,query,[b])).rows).toEqual([]);
  await expect(asUser(db,b,query,[a])).rejects.toThrow(/Member account required/);
  await expect(asUser(db,a,"SELECT * FROM my_platform_activity_days($1,'infinity')",[a])).rejects.toThrow(/Invalid history cursor/);
  await db.query("UPDATE member_workout_playback_progress SET completed=false WHERE user_id=$1",[a]);
  expect((await asUser(db,a,query,[a])).rows[0]).toMatchObject({workouts:0,live_entries:1});
  const save = (completed: boolean) => asUser(db,a,
    "SELECT save_member_workout_playback($1,$2,1200,$3)", [a,v,completed]);
  const readMark = () => db.query(
    "SELECT completion_marked_at, legacy_completion_activity_at FROM member_workout_playback_progress WHERE user_id=$1",
    [a],
  );
  await save(true);
  const newDate = (await readMark()).rows;
  expect(newDate).toEqual([{ completion_marked_at: expect.any(Date), legacy_completion_activity_at: null }]);
  await save(true);
  await db.query("UPDATE member_workout_playback_progress SET updated_at=now()-interval '3 days' WHERE user_id=$1",[a]);
  expect((await readMark()).rows).toEqual(newDate);
  expect((await asUser(db,a,query,[a])).rows[0]).toMatchObject({workouts:1,live_entries:1});
  await save(false);
  expect((await readMark()).rows).toEqual([{ completion_marked_at: null, legacy_completion_activity_at: null }]);
  expect((await asUser(db,b,query,[b])).rows).toEqual([]);
  expect((await db.query("SELECT count(*)::int AS n FROM member_workout_log")).rows).toEqual([{n:0}]);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
