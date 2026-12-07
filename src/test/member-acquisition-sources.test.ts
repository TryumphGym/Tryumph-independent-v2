// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("aggregates voluntary acquisition sources without exposing answers or reporting undersized cohorts",async()=>{
 const db=await createTestDatabase();
 const actor="a1740000-0000-4000-8000-000000000001",other="a1740000-0000-4000-8000-000000000002";
 const read="SELECT my_member_acquisition_source($1) AS source",save="SELECT set_my_member_acquisition_source($1,$2)",report="SELECT founder_member_acquisition_snapshot((now() AT TIME ZONE 'UTC')::date) AS data";
 try{
  for(let i=1;i<=20;i++){
   const id="a1740000-0000-4000-8000-"+String(i).padStart(12,"0");
   await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
   await db.query("UPDATE profiles SET created_at=now()-interval '20 days' WHERE id=$1",[id]);
   if(i<=10)await asUser(db,id,save,[id,"trainer"]);
  }
  expect((await asUser(db,actor,read,[actor])).rows).toEqual([{source:"trainer"}]);
  await expect(asUser(db,other,read,[actor])).rejects.toThrow(/Member account required/);
  await expect(asUser(db,other,save,[actor,"social"])).rejects.toThrow(/Member account required/);
  await expect(asUser(db,actor,save,[actor,"my private referrer URL"])).rejects.toThrow(/Unsupported acquisition category/);
  await expect(asUser(db,actor,"SELECT * FROM member_acquisition_sources")).rejects.toThrow(/permission denied/);
  await expect(asUser(db,actor,report)).rejects.toThrow(/permission denied/);
  expect((await db.query(report)).rows).toMatchObject([{data:{signups:20,attributed:10,rows:[{source:"trainer",signups:10,activated:null}]}}]);
  expect(JSON.stringify((await db.query(report)).rows)).not.toContain(actor);
  await asUser(db,actor,save,[actor,""]);
  expect((await asUser(db,actor,read,[actor])).rows).toEqual([{source:null}]);
  expect((await db.query(report)).rows).toMatchObject([{data:{signups:20,attributed:null,rows:[]}}]);
 }finally{await db.close();}
},60000);
