// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";

it("keeps private fitness records private across overlapping friend, partner, coach and Trybe relationships",async()=>{
 const db=await createTestDatabase();
 const owner="a1800000-0000-4000-8000-000000000001",friend="a1800000-0000-4000-8000-000000000002",coach="a1800000-0000-4000-8000-000000000003",admin="a1800000-0000-4000-8000-000000000004";
 const goal="a1800000-0000-4000-8000-000000000005",photo="2026-12-05_front_a1800000-0000-4000-8000-000000000006.webp",group="a1800000-0000-4000-8000-000000000007";
 try{
  for(const [id,role] of [[owner,"member"],[friend,"member"],[coach,"trainer"],[admin,"member"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:role,name:"Privacy fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[coach,admin]);
  await db.query("UPDATE profiles SET goal='private goal',weight=65,dr_gap='private observation',history='[\"private workout\"]',extra=jsonb_build_object('private_note','private fixture') WHERE id=$1",[owner]);
  await db.query("INSERT INTO member_personal_goals(user_id,goal) VALUES($1,'private goal')",[owner]);
  await db.query("INSERT INTO member_fitness_goals(user_id,id,title) VALUES($1,$2,'private goal')",[owner,goal]);
  await db.query("INSERT INTO member_workout_log(user_id,id,title) VALUES($1,$2,'private workout')",[owner,goal]);
  await db.query("INSERT INTO member_progress_entries(user_id,id,metric,measured_on,value) VALUES($1,$2,'weight',current_date,65)",[owner,goal]);
  await db.query("INSERT INTO member_core_observations(user_id,id,observed_on,method,notes) VALUES($1,$2,current_date,'Self observation','private note')",[owner,goal]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('member-progress-photos',$1)",[owner+"/"+photo]);
  await db.query("INSERT INTO checkout_payment_state(checkout_id,kind,user_id,gross_cents,fee_cents) VALUES('privacy-fixture','tokens',$1,500,50)",[owner]);
  await db.query("INSERT INTO friendships(user_id,friend_id,friend_name,partner) VALUES($1,$2,'Friend',true),($2,$1,'Owner',true)",[owner,friend]);
  await asUser(db,owner,"SELECT create_member_trybe('Privacy fixture','Fixture','public',$1)",[group]);
  await db.query("INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[friend,"group-"+group]);
  await asUser(db,owner,"SELECT request_coaching_relationship($1)",[coach]);
  await asUser(db,coach,"SELECT accept_coaching_relationship($1)",[owner]);
  const queries=["SELECT id FROM profiles WHERE id=$1","SELECT user_id FROM member_personal_goals WHERE user_id=$1","SELECT user_id FROM member_fitness_goals WHERE user_id=$1","SELECT user_id FROM member_workout_log WHERE user_id=$1","SELECT user_id FROM member_progress_entries WHERE user_id=$1","SELECT user_id FROM member_core_observations WHERE user_id=$1"];
  for(const sql of queries){
   expect((await asUser(db,owner,sql,[owner])).rows).toHaveLength(1);
   for(const actor of [friend,coach,admin])expect((await asUser(db,actor,sql,[owner])).rows).toEqual([]);
  }
  for(const actor of [owner,friend,coach,admin]){
   expect((await asUser(db,actor,"SELECT name FROM storage.objects WHERE bucket_id='member-progress-photos' AND name=$1",[owner+"/"+photo])).rows).toEqual([]);
   for(const sql of ["SELECT email FROM auth.users WHERE id=$1","SELECT checkout_id FROM checkout_payment_state WHERE user_id=$1","SELECT note FROM member_progress_photo_annotations WHERE owner_id=$1","SELECT photo_key FROM member_progress_photo_grants WHERE member_id=$1"]){
    await expect(asUser(db,actor,sql,[owner])).rejects.toThrow(/permission denied/);
   }
  }
  await expect(asUser(db,coach,"SELECT read_coaching_progress($1,'weight')",[owner])).rejects.toThrow(/access denied/);
  await expect(db.query("SELECT authorize_coach_private_photo($1,$2,$3,true)",[coach,owner,photo])).rejects.toThrow(/access denied/);
  await asUser(db,owner,"SELECT set_coaching_permission_for_account($1,$2,'weight',true)",[owner,coach]);
  await asUser(db,coach,"SELECT coaching_progress_for_account($1,$2,'weight')",[coach,owner]);
  expect((await asUser(db,coach,"SELECT user_id FROM member_core_observations WHERE user_id=$1",[owner])).rows).toEqual([]);
  await asUser(db,owner,"SELECT set_coaching_permission_for_account($1,$2,'weight',false)",[owner,coach]);
  await expect(asUser(db,coach,"SELECT coaching_progress_for_account($1,$2,'weight')",[coach,owner])).rejects.toThrow(/access denied/);
 }finally{await db.close();}
},60000);
