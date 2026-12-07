// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("shares only individually opted-in public affiliations with mutual unblocked friends and revokes on leaving",async()=>{
 const db=await createTestDatabase();
 const a="a1690000-0000-4000-8000-000000000001",b="a1690000-0000-4000-8000-000000000002",c="a1690000-0000-4000-8000-000000000003";
 const pub="a1690000-0000-4000-8000-000000000004",priv="a1690000-0000-4000-8000-000000000005";
 try{
  for(const id of [a,b,c])await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
  await asUser(db,a,"SELECT create_member_trybe('Public fixture','Fixture','public',$1)",[pub]);
  await asUser(db,a,"SELECT create_member_trybe('Private fixture','Fixture','approval',$1)",[priv]);
  const group="group-"+pub,hidden="group-"+priv;
  await db.query("INSERT INTO friendships(user_id,friend_id,friend_name,partner) VALUES($1,$2,'Friend',false),($2,$1,'Owner',false)",[a,b]);
  const list="SELECT * FROM list_my_trybe_visibility($1)",read="SELECT * FROM read_friend_shared_trybes($1,$2)",save="SELECT set_my_trybe_visibility($1,$2,$3)";
  expect((await asUser(db,a,list,[a])).rows).toEqual([{trybe_id:group,name:"Public fixture",shared:false}]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([]);
  await expect(asUser(db,b,save,[a,group,true])).rejects.toThrow(/Member account required/);
  await expect(asUser(db,a,save,[a,hidden,true])).rejects.toThrow(/Public member Trybe membership/);
  await asUser(db,a,save,[a,group,true]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([{trybe_id:group,name:"Public fixture"}]);
  expect((await asUser(db,c,read,[c,a])).rows).toEqual([]);
  expect((await asUser(db,c,read,[b,a])).rows).toEqual([]);
  await expect(asUser(db,b,"SELECT * FROM member_trybe_visibility")).rejects.toThrow(/permission denied/);
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[b,a]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([]);
  await db.query("DELETE FROM message_controls WHERE user_id=$1 AND other_id=$2",[b,a]);
  await asUser(db,a,save,[a,group,false]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([]);
  await asUser(db,a,save,[a,group,true]);
  await db.query("UPDATE trybes SET admission_mode='approval' WHERE id=$1",[group]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([]);
  await db.query("UPDATE trybes SET admission_mode='public' WHERE id=$1",[group]);
  expect((await asUser(db,b,read,[b,a])).rows).toEqual([]);
 }finally{await db.close();}
},60000);
