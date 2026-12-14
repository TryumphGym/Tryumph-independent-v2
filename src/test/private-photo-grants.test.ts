// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("requires exact explicit grants, denies browser bypass, audits reads and permanently revokes on relationship end",async()=>{
 const db=await createTestDatabase();
 const member="a1760000-0000-4000-8000-000000000001",trainer="a1760000-0000-4000-8000-000000000002",admin="a1760000-0000-4000-8000-000000000003";
 const key="2026-12-05_front_a1760000-0000-4000-8000-000000000004.webp";
 try{
  for(const [id,role] of [[member,"member"],[trainer,"trainer"],[admin,"member"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Fixture"})]);
  await db.exec(`INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin'); INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');`);
  await asUser(db,member,"SELECT request_coaching_relationship($1)",[trainer]);await asUser(db,trainer,"SELECT accept_coaching_relationship($1)",[member]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('member-progress-photos',$1)",[member+"/"+key]);
  const grant="SELECT set_private_photo_grant($1,$2,$3,$4)",read="SELECT authorize_coach_private_photo($1,$2,$3,$4)";
  await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
  await expect(asUser(db,member,grant,[member,trainer,key,true])).rejects.toThrow(/permission denied/);
  await db.query(grant,[member,trainer,key,true]);
  expect((await db.query("SELECT * FROM list_coach_private_photos($1,$2)",[trainer,member])).rows).toEqual([{photo_key:key}]);
  await db.query(read,[trainer,member,key,true]);
  expect((await db.query("SELECT scope FROM coaching_progress_access_log")).rows).toEqual([{scope:"progress_photo"}]);
  const report="SELECT report_shared_progress_photo($1,$2,$3,'other')";
  await expect(asUser(db,trainer,report,[trainer,member,key])).rejects.toThrow(/permission denied/);
  await db.exec("SET ROLE service_role");
  try {
    await db.query(report,[trainer,member,key]);
    await db.query(report,[trainer,member,key]);
  } finally { await db.exec("RESET ROLE"); }
  const reports=(await db.query("SELECT target_type,evidence,details FROM content_reports WHERE reporter_id=$1",[trainer])).rows;
  expect(reports).toEqual([{target_type:"progress_photo",evidence:"Shared progress photo flagged. No image or private notes attached.",details:""}]);
  await db.query(grant,[member,trainer,key,false]);await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
  await db.exec("SET ROLE service_role");
  try {
    await expect(db.query(report,[trainer,member,key])).rejects.toThrow(/access denied/);
  } finally { await db.exec("RESET ROLE"); }
  await db.query(grant,[member,trainer,key,true]);
  await db.query("UPDATE storage.objects SET version=gen_random_uuid()::text WHERE name=$1",[member+"/"+key]);
  await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
  await db.query(grant,[member,trainer,key,true]);
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[member,trainer]);
  await db.query("UPDATE message_controls SET blocked=false WHERE user_id=$1 AND other_id=$2",[member,trainer]);
  await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
  await db.query(grant,[member,trainer,key,true]);await asUser(db,member,"SELECT end_coaching_relationship($1)",[trainer]);
  expect((await db.query("SELECT * FROM member_progress_photo_grants")).rows).toEqual([]);
  await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
 }finally{await db.close();}
},60000);
