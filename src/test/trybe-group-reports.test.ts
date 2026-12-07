// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("allows group reports only for visible Trybes and uses the existing private safety queue and review audit",async()=>{
 const db=await createTestDatabase();
 const owner="a1640000-0000-4000-8000-000000000001",member="a1640000-0000-4000-8000-000000000002",other="a1640000-0000-4000-8000-000000000003",admin="a1640000-0000-4000-8000-000000000004";
 try{
  for(const id of [owner,member,other,admin])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES('fixture-report-private','Private fixture',$1,'invitation')",[owner]);
  await db.query("INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,'fixture-report-private')",[member]);
  const report="SELECT report_trybe_for_account($1,$2,'harassment','Synthetic concern')";
  await expect(asUser(db,other,report,[other,"fixture-report-private"])).rejects.toThrow(/inaccessible/);
  await expect(asUser(db,other,report,[member,"fixture-report-private"])).rejects.toThrow(/Report unavailable/);
  await expect(asUser(db,member,report,[member,"missing-fixture"])).rejects.toThrow(/inaccessible/);
  await asUser(db,member,report,[member,"fixture-report-private"]);
  const read="SELECT id,trybe_id,target_type,evidence,status FROM content_reports WHERE trybe_id='fixture-report-private'";
  const rows=(await asUser(db,admin,read)).rows;
  expect(rows).toMatchObject([{trybe_id:"fixture-report-private",target_type:"trybe",evidence:"Trybe: Private fixture",status:"open"}]);
  expect((await asUser(db,other,read)).rows).toEqual([]);
  expect((await asUser(db,owner,read)).rows).toEqual([]);
  const id=(rows[0] as {id:string}).id;
  await expect(asUser(db,owner,"SELECT review_content_report($1,'resolved','Not authorized')",[id])).rejects.toThrow(/Invalid review/);
  await asUser(db,admin,"SELECT review_content_report($1,'reviewing','Review started')",[id]);
  expect((await asUser(db,admin,read)).rows).toMatchObject([{status:"reviewing"}]);
  expect((await db.query("SELECT action FROM moderation_actions WHERE target_type='report' AND target_id=$1",[id])).rows).toEqual([{action:"reviewing"}]);
  await db.query("DELETE FROM trybe_memberships WHERE user_id=$1 AND trybe_id='fixture-report-private'",[member]);
  await expect(asUser(db,member,report,[member,"fixture-report-private"])).rejects.toThrow(/inaccessible/);
  expect((await db.query("SELECT count(*)::int AS n FROM content_reports WHERE trybe_id='fixture-report-private'")).rows).toEqual([{n:1}]);
 }finally{await db.close();}
},60000);
