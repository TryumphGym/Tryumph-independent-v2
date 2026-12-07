// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("supports voluntary username lookup, shared links and consent-bound mutual and public Trybe suggestions",async()=>{
 const db=await createTestDatabase();
 const a="a1780000-0000-4000-8000-000000000001",b="a1780000-0000-4000-8000-000000000002",c="a1780000-0000-4000-8000-000000000003",g="a1780000-0000-4000-8000-000000000004";
 try{
  for(const [id,name] of [[a,"Fixture A"],[b,"Fixture B"],[c,"Fixture C"]])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:"member",name})]);
  const save=(actor:string,owner:string,enabled:boolean,handle:string,connections:boolean)=>asUser(db,actor,"SELECT save_friend_discovery_profile($1,$2,'strength',$3,$4)",[owner,enabled,handle,connections]);
  const list=(actor:string,query="",target:string|null=null)=>asUser(db,actor,"SELECT * FROM list_friend_discovery_candidates($1,$2,0,$3)",[actor,query,target]);
  await save(b,b,true,"fixture_b",true);expect((await list(a)).rows).toEqual([]);
  await save(a,a,true,"fixture_a",true);
  await expect(save(a,b,true,"foreign",true)).rejects.toThrow(/Member account required/);
  await expect(save(c,c,true,"FIXTURE_B",true)).rejects.toThrow(/duplicate key/);
  const candidate={member_id:b,display_name:"Fixture B",interest:"strength",username:"fixture_b",shared_public_trybe:false,mutual_connection:false};
  expect((await list(a,"@fixture_b")).rows).toEqual([candidate]);
  expect((await list(a,"Fixture B")).rows).toEqual([candidate]);
  expect((await list(a,"",b)).rows).toEqual([candidate]);
  await save(c,c,true,"fixture_c",false);
  await db.query("INSERT INTO friendships(user_id,friend_id,friend_name) VALUES($1,$3,'C'),($3,$1,'A'),($2,$3,'C'),($3,$2,'B')",[a,b,c]);
  expect((await list(a,"",b)).rows).toEqual([candidate]);
  await save(c,c,true,"fixture_c",true);
  expect((await list(a,"",b)).rows).toEqual([{...candidate,mutual_connection:true}]);
  await asUser(db,a,"SELECT create_member_trybe('Public fixture','Fixture','public',$1)",[g]);
  await db.query("INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[b,"group-"+g]);
  expect((await list(a,"",b)).rows).toEqual([{...candidate,mutual_connection:true,shared_public_trybe:true}]);
  await db.query("UPDATE trybes SET admission_mode='approval' WHERE id=$1",["group-"+g]);
  expect((await list(a,"",b)).rows).toEqual([{...candidate,mutual_connection:true}]);
  await save(b,b,true,"fixture_b",false);
  expect((await list(a,"",b)).rows).toEqual([candidate]);
  await db.query("INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[b,a]);
  expect((await list(a,"",b)).rows).toEqual([]);
  await save(b,b,false,"",false);
  expect((await list(a,"@fixture_b")).rows).toEqual([]);
  await expect(asUser(db,a,"SELECT * FROM member_partner_discovery")).rejects.toThrow(/permission denied/);
 }finally{await db.close();}
},60000);
