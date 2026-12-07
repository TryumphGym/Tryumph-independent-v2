// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";

it("rejects mismatched accounts before delegating private workflows and keeps deletion receipts owner-only",async()=>{
 const db=await createTestDatabase();
 const a="a1510000-0000-4000-8000-000000000001";
 const b="a1510000-0000-4000-8000-000000000002";
 try{
  for(const id of [a,b])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await asUser(db,a,"SELECT request_account_deletion($1,'DELETE')",[a]);
  const own=await asUser(db,a,"SELECT * FROM account_deletion_receipt($1)",[a]);
  expect(own.rows).toHaveLength(1);
  expect(own.rows[0]).toMatchObject({review_state:"received"});
  expect((await asUser(db,b,"SELECT * FROM account_deletion_receipt($1)",[b])).rows).toEqual([]);
  expect((await asUser(db,a,"SELECT * FROM member_workout_invitation_inbox($1)",[a])).rows).toEqual([]);
  for(const sql of [
   "SELECT * FROM account_deletion_receipt($1)",
   "SELECT * FROM member_workout_invitation_inbox($1)",
   "SELECT member_workout_invitation_send($1,$1,$1)",
   "SELECT member_workout_invitation_respond($1,$1,true,now())",
   "SELECT member_workout_invitation_withdraw($1,$1)",
  ]){
   await expect(asUser(db,b,sql,[a])).rejects.toThrow(/Expected account required/);
   await expect(asUser(db,a,sql,[null])).rejects.toThrow(/Expected account required/);
  }
  expect((await db.query("SELECT count(*)::int AS n FROM member_workout_invitations")).rows).toEqual([{n:0}]);
  await db.exec("SET ROLE anon");
  try{await expect(db.query("SELECT * FROM account_deletion_receipt($1)",[a])).rejects.toThrow(/permission denied/);}
  finally{await db.exec("RESET ROLE");}
 }finally{await db.close();}
},60000);
