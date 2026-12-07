// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";

it("filters eligible live listings before pagination, keeps guest visibility and rejects malformed filters",async()=>{
 const db=await createTestDatabase();
 const trainer="a1520000-0000-4000-8000-000000000001";
 const admin="a1520000-0000-4000-8000-000000000002";
 try{
  for(const id of [trainer,admin])await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",[id,id+"@fixture.invalid",JSON.stringify({requested_role:id===trainer?"trainer":"member",name:"Fixture"})]);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
  await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[trainer,admin]);
  await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_directory_fixture',true)",[trainer]);
  await db.query("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,status) SELECT $1,'Fixture Trainer','General class '||n,now()+make_interval(hours=>n),45,'scheduled' FROM generate_series(1,52) n",[trainer]);
  await db.query("INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,status) VALUES($1,'Fixture Trainer','Unique short walk',now()+interval '60 hours',15,'scheduled'),($1,'Fixture Trainer','Unique long walk',now()+interval '61 hours',45,'scheduled'),($1,'Fixture Trainer','Cancelled unique walk',now()+interval '62 hours',15,'cancelled')",[trainer]);
  await db.query("SELECT set_config('request.jwt.claim.sub','',false)");
  await db.exec("SET ROLE anon");
  try{
   const result=await db.query("SELECT title FROM search_live_directory(p_query=>'unique',p_max_minutes=>15)");
   expect(result.rows).toEqual([{title:"Unique short walk"}]);
   expect((await db.query("SELECT id FROM search_live_directory(p_page=>0)")).rows).toHaveLength(25);
   expect((await db.query("SELECT id FROM search_live_directory(p_page=>1)")).rows).toHaveLength(25);
   expect((await db.query("SELECT title FROM search_live_directory(p_query=>'unique',p_state=>'live')")).rows).toEqual([]);
   expect((await db.query("SELECT title FROM search_live_directory(p_query=>'unique',p_from=>now()+interval '59 hours',p_until=>now()+interval '60.5 hours')")).rows).toEqual([{title:"Unique short walk"}]);
   for(const filter of ["p_query=>NULL","p_page=>-1","p_state=>'invalid'","p_max_minutes=>17","p_from=>now()","p_tags=>ARRAY[NULL]::text[]"]){
    await expect(db.query(`SELECT * FROM search_live_directory(${filter})`)).rejects.toThrow(/Invalid live directory filters/);
   }
  }finally{await db.exec("RESET ROLE");}
  expect((await asUser(db,admin,"SELECT title FROM search_live_directory(p_query=>'unique',p_max_minutes=>15)")).rows).toEqual([{title:"Unique short walk"}]);
  expect((await db.query("SELECT count(*)::int AS n FROM live_room_access")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
