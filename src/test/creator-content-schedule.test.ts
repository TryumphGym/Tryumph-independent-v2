// @vitest-environment node
import { expect,it } from "vitest";
import { asUser,createTestDatabase } from "./database";

it("only lists a trainer's own scheduled content within the chosen bounded window",async()=>{
  const db=await createTestDatabase();
  const a="a1440000-0000-4000-8000-000000000001";
  const b="a1440000-0000-4000-8000-000000000002";
  const member="a1440000-0000-4000-8000-000000000003";
  const post="a1440000-0000-4000-8000-000000000004";
  const other="a1440000-0000-4000-8000-000000000005";
  try {
    for(const [id,role] of [[a,"trainer"],[b,"trainer"],[member,"member"]])
      await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Fixture"})]);
    await db.query("INSERT INTO creator_trybe_publications(id,author_id,body,targets,scheduled_at) VALUES($1,$2,'Synthetic scheduled post','[]'::jsonb,now()+interval '1 day'),($3,$4,'Other private draft','[]'::jsonb,now()+interval '1 day')",[post,a,other,b]);
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[member]);
    await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[a,member]);
    await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_schedule_fixture',true)",[a]);
    const live="a1440000-0000-4000-8000-000000000006",video="a1440000-0000-4000-8000-000000000007";
    await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status,minutes) VALUES($1,$2,'Fixture','Synthetic live',now()+interval '12 hours','scheduled',30)",[live,a]);
    await db.query("INSERT INTO video_uploads(guid,user_id,library_id,access_scope) VALUES($1::uuid,$2,'999','program')",[video,a]);
    await db.query("INSERT INTO trainer_videos(id,user_id,title,path,review_status,access_scope,minutes) VALUES($1,$2,'Synthetic early release','bunny:999:'||$1::uuid::text,'approved','program',20)",[video,a]);
    await db.query("INSERT INTO creator_video_access(video_id,trainer_id,audience,public_at) VALUES($1,$2,'early',now()+interval '18 hours')",[video,a]);
    const query="SELECT * FROM my_creator_content_schedule($1,now(),now()+interval '30 days')";
    expect((await asUser(db,a,query,[a])).rows).toMatchObject([{kind:"live",item_id:live,title:"Synthetic live",state:"scheduled"},{kind:"workout_release",item_id:video,title:"Synthetic early release",state:"approved"},{kind:"trybe_post",item_id:post,title:"Synthetic scheduled post",state:"scheduled"}]);
    expect((await asUser(db,b,query,[b])).rows).toMatchObject([{kind:"trybe_post",item_id:other,title:"Other private draft",state:"scheduled"}]);
    await expect(asUser(db,b,query,[a])).rejects.toThrow(/Trainer account required/);
    await expect(asUser(db,member,query,[member])).rejects.toThrow(/Trainer account required/);
    await expect(asUser(db,a,"SELECT * FROM my_creator_content_schedule($1,now(),now()+interval '94 days')",[a])).rejects.toThrow(/bounded schedule/);
    expect((await asUser(db,a,"SELECT * FROM my_creator_content_schedule($1,now()+interval '2 days',now()+interval '30 days')",[a])).rows).toEqual([]);
  }finally{await db.close();}
},60000);
