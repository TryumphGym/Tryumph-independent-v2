// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("keeps playback positions and self-reported completion private and enforces current video access", async () => {
  const db = await createTestDatabase();
  const a = "a1400000-0000-4000-8000-000000000001";
  const b = "a1400000-0000-4000-8000-000000000002";
  const t = "a1400000-0000-4000-8000-000000000003";
  try {
    for (const [id,role] of [[a,"member"],[b,"member"],[t,"trainer"]]) {
      await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Fixture"})]);
    }
    const v=(await db.query<{id:string}>("INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) VALUES($1,'Public fixture','owned/workout.mp4',10,'approved') RETURNING id",[t])).rows[0]!.id;
    const read=(actor:string,owner:string)=>asUser(db,actor,"SELECT read_member_workout_playback($1,$2) AS progress",[owner,v]);
    const save=(actor:string,owner:string,seconds:number,completed=false)=>asUser(db,actor,"SELECT save_member_workout_playback($1,$2,$3,$4)",[owner,v,seconds,completed]);
    expect((await read(a,a)).rows).toEqual([{progress:null}]);
    await save(a,a,123);
    expect((await read(a,a)).rows).toEqual([{progress:{position:123,completed:false}}]);
    expect((await read(b,b)).rows).toEqual([{progress:null}]);
    await expect(read(b,a)).rejects.toThrow(/Workout progress unavailable/);
    await expect(save(b,a,50)).rejects.toThrow(/Workout progress unavailable/);
    await expect(save(t,t,50)).rejects.toThrow(/Workout progress unavailable/);
    await expect(save(a,a,601)).rejects.toThrow(/Invalid playback progress/);
    await expect(save(a,a,-1)).rejects.toThrow(/Invalid playback progress/);
    await expect(asUser(db,b,"SELECT * FROM member_workout_playback_progress")).rejects.toThrow(/permission denied/);
    await save(a,a,543,true);
    expect((await read(a,a)).rows).toEqual([{progress:{position:543,completed:true}}]);
    await db.query("UPDATE trainer_videos SET review_status='rejected' WHERE id=$1",[v]);
    await expect(read(a,a)).rejects.toThrow(/Workout progress unavailable/);
    await expect(save(a,a,2)).rejects.toThrow(/Workout progress unavailable/);
    await expect(asUser(db,b,"SELECT clear_member_workout_playback($1,$2)",[a,v])).rejects.toThrow(/Workout progress unavailable/);
    await asUser(db,a,"SELECT clear_member_workout_playback($1,$2)",[a,v]);
    expect((await db.query("SELECT count(*)::int n FROM member_workout_playback_progress")).rows).toEqual([{n:0}]);
    await db.exec("SET ROLE anon");
    try {await expect(db.query("SELECT read_member_workout_playback($1,$2)",[a,v])).rejects.toThrow(/permission denied/);}
    finally {await db.exec("RESET ROLE");}
  } finally { await db.close(); }
},60_000);
