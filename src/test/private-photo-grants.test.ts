// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("requires exact explicit grants, denies browser bypass, audits reads and permanently revokes on relationship end",async()=>{
 const db=await createTestDatabase();
 const member="a1760000-0000-4000-8000-000000000001",trainer="a1760000-0000-4000-8000-000000000002",admin="a1760000-0000-4000-8000-000000000003";
 const key="2026-12-05_front_a1760000-0000-4000-8000-000000000004.webp";
 try{
  for(const [id,role] of [[member,"member"],[trainer,"trainer"],[admin,"member"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",{requested_role:role}]);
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
  await db.query(grant,[member,trainer,key,false]);await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
  await db.query(grant,[member,trainer,key,true]);await asUser(db,member,"SELECT end_coaching_relationship($1)",[trainer]);
  expect((await db.query("SELECT * FROM member_progress_photo_grants")).rows).toEqual([]);
  await expect(db.query(read,[trainer,member,key,true])).rejects.toThrow(/access denied/);
 }finally{await db.close();}
},60000);
