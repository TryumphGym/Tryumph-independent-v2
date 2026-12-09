// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("captures published listing evidence, restricts moderation and prevents republishing held listings",async()=>{
 const db=await createTestDatabase();
 const owner="a1850000-0000-4000-8000-000000000001",member="a1850000-0000-4000-8000-000000000002",admin="a1850000-0000-4000-8000-000000000003",other="a1850000-0000-4000-8000-000000000004";
 const item="a1850000-0000-4000-8000-000000000010",draft="a1850000-0000-4000-8000-000000000011";
 try{
  for(const id of [owner,member,admin,other])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("UPDATE profiles SET role='trainer' WHERE id=$1",[owner]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[owner,admin]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO trainer_store_items(id,trainer_id,title,description,external_url,published) VALUES($1,$2,'Fixture mat','Synthetic product','https://seller.example/mat',true),($3,$2,'Private fixture','Private','https://seller.example/draft',false)",[item,owner,draft]);
  const report="INSERT INTO content_reports(reporter_id,target_type,target_id,reason,details) VALUES($1,'store_listing',$2,'misrepresentation','Fixture concern')";
  await expect(asUser(db,member,report,[member,draft])).rejects.toThrow(/inaccessible/);
  await expect(asUser(db,owner,report,[owner,item])).rejects.toThrow(/inaccessible/);
  await asUser(db,member,report,[member,item]);
  const reports=(await asUser(db,admin,"SELECT id,evidence,target_id FROM content_reports WHERE target_type='store_listing'")).rows as {id:string;evidence:string;target_id:string}[];
  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatchObject({target_id:item,evidence:expect.stringContaining("Fixture mat")});
  expect((await asUser(db,other,"SELECT id FROM content_reports WHERE target_type='store_listing'")).rows).toEqual([]);
  const review="SELECT moderate_store_listing($1,$2,$3)";
  await expect(asUser(db,member,review,[reports[0]!.id,true,"Not allowed"])).rejects.toThrow(/Authorized listing review/);
  await expect(asUser(db,admin,review,[reports[0]!.id,false,"Unheld listing"])).rejects.toThrow(/already has requested moderation state/);
  expect((await db.query("SELECT published FROM trainer_store_items WHERE id=$1",[item])).rows).toEqual([{published:true}]);
  await asUser(db,admin,review,[reports[0]!.id,true,"Investigate synthetic concern"]);
  await expect(asUser(db,admin,review,[reports[0]!.id,true,"Duplicate hold"])).rejects.toThrow(/already has requested moderation state/);
  const read="SELECT published,moderation_held FROM trainer_store_items WHERE id=$1";
  expect((await db.query(read,[item])).rows).toEqual([{published:false,moderation_held:true}]);
  expect((await asUser(db,other,read,[item])).rows).toEqual([]);
  await expect(asUser(db,owner,"UPDATE trainer_store_items SET published=true WHERE id=$1",[item])).rejects.toThrow(/moderation|row-level|permission denied/i);
  await expect(asUser(db,owner,"UPDATE trainer_store_items SET moderation_held=false WHERE id=$1",[item])).rejects.toThrow(/moderation|row-level|permission denied/i);
  await expect(asUser(db,owner,"DELETE FROM trainer_store_items WHERE id=$1",[item])).rejects.toThrow(/moderation|row-level|permission denied/i);
  expect((await db.query(read,[item])).rows).toEqual([{published:false,moderation_held:true}]);
  await asUser(db,admin,review,[reports[0]!.id,false,"Synthetic review complete"]);
  expect((await db.query(read,[item])).rows).toEqual([{published:false,moderation_held:false}]);
  expect((await db.query("SELECT count(*)::int AS n FROM moderation_actions WHERE target_type='report' AND target_id=$1",[reports[0]!.id])).rows).toEqual([{n:2}]);
 }finally{await db.close();}
},60000);
