// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("keeps exact-photo annotations service-only and deletes them with the photo",async()=>{
 const db=await createTestDatabase();
 const owner="a1750000-0000-4000-8000-000000000001",other="a1750000-0000-4000-8000-000000000002";
 const key="2026-12-05_front_a1750000-0000-4000-8000-000000000003.webp";
 try{
  for(const id of [owner,other])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",{requested_role:"member"}]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('member-progress-photos',$1)",[owner+"/"+key]);
  const save="SELECT save_private_progress_photo_annotation($1,$2,$3,$4,$5)";
  await db.query(save,[owner,key,"Synthetic note","waist_cm",81.25]);
  expect((await db.query("SELECT note,measurement_kind,measurement_value FROM member_progress_photo_annotations")).rows).toEqual([{note:"Synthetic note",measurement_kind:"waist_cm",measurement_value:"81.25"}]);
  await expect(asUser(db,owner,"SELECT * FROM member_progress_photo_annotations")).rejects.toThrow(/permission denied/);
  await expect(asUser(db,other,save,[owner,key,"Foreign",null,null])).rejects.toThrow(/permission denied/);
  await expect(db.query(save,[other,key,"Foreign",null,null])).rejects.toThrow(/Private photo unavailable/);
  await expect(db.query(save,[owner,key,"Invalid","weight_lb",-1])).rejects.toThrow(/Invalid photo annotation/);
  await db.query(save,[owner,key,"",null,null]);
  expect((await db.query("SELECT * FROM member_progress_photo_annotations")).rows).toEqual([]);
  await db.query(save,[owner,key,"New note",null,null]);
  await db.query("DELETE FROM storage.objects WHERE name=$1",[owner+"/"+key]);
  expect((await db.query("SELECT * FROM member_progress_photo_annotations")).rows).toEqual([]);
 }finally{await db.close();}
},60000);
