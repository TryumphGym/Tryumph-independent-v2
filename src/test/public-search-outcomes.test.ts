// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("records at most one source/outcome/member/day, rejects foreign identities and suppresses small cohorts",async()=>{
 const db=await createTestDatabase();
 const member="a1790000-0000-4000-8000-000000000001",other="a1790000-0000-4000-8000-000000000002";
 try{
  for(const id of [member,other])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:"member",name:"Fixture"})]);
  const record="SELECT record_public_search_outcome($1,'programs',$2)";
  await asUser(db,member,record,[other,"zero"]);
  await asUser(db,member,record,[member,"private-note"]);
  await asUser(db,member,record,[member,"zero"]);await asUser(db,member,record,[member,"zero"]);
  expect((await db.query("SELECT count(*)::int AS n FROM public_search_outcomes")).rows).toEqual([{n:1}]);
  await expect(asUser(db,member,"SELECT * FROM public_search_outcomes")).rejects.toThrow(/permission denied/);
  await expect(asUser(db,member,"SELECT founder_public_search_outcomes(30)")).rejects.toThrow(/permission denied/);
  await db.query("UPDATE public_search_outcomes SET day=current_date-1");
  expect((await db.query("SELECT founder_public_search_outcomes(30) AS report")).rows).toEqual([{report:{days:30,rows:[]}}]);
  await db.exec("INSERT INTO public_search_outcomes(member_key,day,source,outcome) SELECT 'fixture-'||i,current_date-1,'programs',CASE WHEN i<=11 THEN 'zero' WHEN i<=18 THEN 'sparse' ELSE 'many' END FROM generate_series(1,20) i");
  expect((await db.query("SELECT founder_public_search_outcomes(30) AS report")).rows).toEqual([{report:{days:30,rows:[{source:"programs",members:20,zeroMembers:10,sparseMembers:null,manyMembers:null}]}}]);
  await db.exec("INSERT INTO public_search_outcomes(member_key,day,source,outcome) VALUES('old',current_date-91,'live','zero')");
  await db.query("SELECT purge_discovery_demand()");
  expect((await db.query("SELECT count(*)::int AS n FROM public_search_outcomes WHERE member_key='old'")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
