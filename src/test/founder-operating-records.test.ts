// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("keeps manual operating records owner-only, separates forecasts, and never invokes provider or payment operations",async()=>{
 const db=await createTestDatabase();
 const a="a1540000-0000-4000-8000-000000000001",b="a1540000-0000-4000-8000-000000000002",m="a1540000-0000-4000-8000-000000000003",id="a1540000-0000-4000-8000-000000000004",other="a1540000-0000-4000-8000-000000000005";
 try{
  for(const user of [a,b,m])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[user,user+"@fixture.invalid"]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin'),($2,'admin')",[a,b]);
  const query="SELECT founder_operating_snapshot($1,'2020-01-01') AS data";
  const save="SELECT save_founder_operating_cost($1,$2,'2020-01-01','hosting','Fixture',$3,$4)";
  await expect(asUser(db,a,query,[a])).rejects.toThrow(/permission denied/);
  await expect(asUser(db,m,query,[a])).rejects.toThrow(/permission denied/);
  await expect(db.query(query,[m])).rejects.toThrow(/Founder/);
  await db.query(save,[a,id,"reported",1234]);await db.query(save,[a,id,"reported",1234]);
  await db.query(save,[a,other,"estimate",9900]);
  await expect(db.query(save,[b,id,"reported",5])).rejects.toThrow(/unavailable/);
  await db.query("SELECT save_founder_provider_observation($1,'LiveKit','2020-01-01',80,100,'minutes',5000,'2027-01-01')",[a]);
  await expect(db.query("SELECT save_founder_provider_observation($1,'LiveKit','2019-01-01',80,100,'minutes',5000,NULL)",[a])).rejects.toThrow(/older/);
  await db.exec("SET ROLE service_role");
  try{
   expect((await db.query(query,[a])).rows).toMatchObject([{data:{costCount:2,totals:{reportedHosting:1234,estimatedHosting:9900,reportedOperating:0,estimatedOperating:0,reportedCount:1,estimateCount:1},providers:[{provider:"LiveKit",usage_amount:80,usage_limit:100,credit_cents:5000}]}}]);
   expect((await db.query(query,[b])).rows).toMatchObject([{data:{costCount:0,costs:[],providers:[]}}]);
  }finally{await db.exec("RESET ROLE");}
  await db.query("SELECT remove_founder_operating_cost($1,$2)",[b,id]);
  expect((await db.query(query,[a])).rows).toMatchObject([{data:{costCount:2}}]);
  await db.query("SELECT remove_founder_operating_cost($1,$2)",[a,id]);
  expect((await db.query(query,[a])).rows).toMatchObject([{data:{costCount:1,totals:{reportedCount:0,estimateCount:1}}}]);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
