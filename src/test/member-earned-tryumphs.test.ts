// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("earns private durable milestones from real records, not ranking or financial events",async()=>{
 const db=await createTestDatabase();
 const a="a1550000-0000-4000-8000-000000000001",b="a1550000-0000-4000-8000-000000000002",g="a1550000-0000-4000-8000-000000000003",w="a1550000-0000-4000-8000-000000000004";
 try{
  for(const id of [a,b])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  const query="SELECT achievement FROM my_earned_tryumphs($1) ORDER BY achievement";
  const own=()=>asUser(db,a,query,[a]);
  expect((await own()).rows).toEqual([]);
  await expect(asUser(db,b,query,[a])).rejects.toThrow(/Member account required/);
  await expect(asUser(db,a,"SELECT recognize_member_tryumph($1,'first_goal')",[a])).rejects.toThrow(/permission denied/);
  await expect(asUser(db,a,"SELECT * FROM member_earned_tryumphs")).rejects.toThrow(/permission denied/);
  await asUser(db,a,"INSERT INTO member_workout_log(id,title,activity_on,duration_minutes) VALUES($1,'Private walk',(now() AT TIME ZONE 'UTC')::date+2,60)",[w]);
  expect((await own()).rows).toEqual([]);
  await asUser(db,a,"UPDATE member_workout_log SET activity_on=(now() AT TIME ZONE 'UTC')::date WHERE id=$1",[w]);
  await asUser(db,a,"INSERT INTO member_fitness_goals(id,title) VALUES($1,'Private goal')",[g]);
  await asUser(db,a,"UPDATE member_fitness_goals SET completed=true WHERE id=$1",[g]);
  await db.query("INSERT INTO account_activity_days(user_id,day,time_zone) SELECT $1,current_date-n,'UTC' FROM generate_series(20,14,-1) n",[a]);
  await db.query("INSERT INTO account_activity_days(user_id,day,time_zone) VALUES($1,current_date,'UTC')",[a]);
  const expected=["first_goal","first_step","fresh_start","making_time","showing_up"].map(achievement=>({achievement}));
  expect((await own()).rows).toEqual(expected);
  const before=(await asUser(db,a,"SELECT * FROM my_earned_tryumphs($1)",[a])).rows;
  await asUser(db,a,"UPDATE member_fitness_goals SET completed=false WHERE id=$1",[g]);
  await asUser(db,a,"DELETE FROM member_workout_log WHERE id=$1",[w]);
  await db.query("DELETE FROM account_activity_days WHERE user_id=$1",[a]);
  expect((await own()).rows).toEqual(expected);
  expect((await asUser(db,a,"SELECT * FROM my_earned_tryumphs($1)",[a])).rows).toEqual(before);
  expect((await asUser(db,b,query,[b])).rows).toEqual([]);
  const exported=(await asUser(db,a,"SELECT export_my_fitness_data($1) AS data",[a])).rows;
  expect(exported).toMatchObject([{data:{earned_tryumphs:expect.arrayContaining([expect.objectContaining({achievement:"first_goal"})])}}]);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
