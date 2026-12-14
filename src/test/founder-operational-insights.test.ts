// @vitest-environment node
import { expect,it } from "vitest";
import { asUser,createTestDatabase } from "./database";

it("reports support delivery status by fixed category without returning sensitive records",async()=>{
  const db=await createTestDatabase();
  const member="a1420000-0000-4000-8000-000000000001";
  const req="a1420000-0000-4000-8000-000000000002";
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'fixture@invalid.test')",[member]);
    const claim="SELECT claim_categorized_contact_delivery($1,$2,$3,$4) AS result";
    await expect(asUser(db,member,claim,[req,"a".repeat(64),"b".repeat(64),"Billing question"])).rejects.toThrow(/permission denied/);
    expect((await db.query(claim,[req,"a".repeat(64),"b".repeat(64),"Report safety or abuse"])).rows).toEqual([{result:"claimed"}]);
    expect((await db.query(claim,[req,"a".repeat(64),"b".repeat(64),"Report safety or abuse"])).rows).toEqual([{result:"processing"}]);
    await expect(db.query(claim,[req,"a".repeat(64),"b".repeat(64),"forged topic"])).rejects.toThrow(/Unsupported support topic/);
    await db.query("UPDATE contact_delivery_requests SET status='failed' WHERE request_id=$1",[req]);
    const query="SELECT founder_support_delivery_summary() AS result";
    expect((await db.query(query)).rows).toEqual([{result:{pending:0,failed:1,urgentUnconfirmed:1,stalePending:0,sentLast7Days:0,byTopic:[{topic:"Report safety or abuse",pending:0,failed:1}]}}]);
    await expect(asUser(db,member,query)).rejects.toThrow(/permission denied/);
  }finally{await db.close();}
},60000);

it("requires adequate cohorts and counts distinct repeated zero-supply days",async()=>{
  const db=await createTestDatabase();
  const member="a1430000-0000-4000-8000-000000000001";
  const topic=JSON.stringify({term:"pilates",tags:[],categories:[],equipment:[],minutes:0,difficulty:"",minMinutes:0,exact:false});
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'fixture@invalid.test')",[member]);
    const query="SELECT founder_demand_snapshot(30) AS result";
    for(let n=1;n<=20;n++){
      await db.query("INSERT INTO discovery_demand(member_key,day,source,topic,supply) VALUES($1,current_date-1,'workouts',$2::jsonb,0)",["fixture"+n,topic]);
      if(n<=10)await db.query("INSERT INTO discovery_demand(member_key,day,source,topic,supply) VALUES($1,current_date-2,'workouts',$2::jsonb,0)",["fixture"+n,topic]);
      if(n===19) expect((await db.query(query)).rows).toEqual([{result:{days:30,sufficient:false,rows:[]}}]);
    }
    const result=await db.query(query);
    expect(result.rows).toMatchObject([{result:{days:30,sufficient:true,rows:[{source:"workouts",members:20,zeroResults:20,lowResults:20,averageSupply:0,repeatUnmetMembers:10}]}}]);
    expect(JSON.stringify(result.rows)).not.toContain("fixture1");
    await expect(asUser(db,member,query)).rejects.toThrow(/permission denied/);
    await expect(db.query("SELECT founder_demand_snapshot(8)")).rejects.toThrow(/Unsupported reporting period/);
  }finally{await db.close();}
},60000);

it("prioritizes safety and payment before limiting the queue, and protects the RPC", async () => {
  const db = await createTestDatabase("0207_prioritize_support_delivery.sql");
  const member = crypto.randomUUID();
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'fixture@invalid.test')",[member]);
    await db.exec(`
      INSERT INTO contact_delivery_requests(request_id,requester_hash,payload_hash,topic,status,created_at,lease_until)
      SELECT gen_random_uuid(),repeat('a',64),repeat('b',64),'General question','failed',now()-interval '2 days',now()
      FROM generate_series(1,55);
      INSERT INTO contact_delivery_requests(request_id,requester_hash,payload_hash,topic,status,created_at,lease_until)
      VALUES (gen_random_uuid(),repeat('c',64),repeat('d',64),'Billing question','failed',now()-interval '1 day',now()),
        (gen_random_uuid(),repeat('e',64),repeat('f',64),'Report safety or abuse','pending',now(),now()-interval '1 hour'),
        (gen_random_uuid(),repeat('e',64),repeat('f',64),'Refund request','sent',now(),now());
    `);
    const query = "SELECT * FROM read_prioritized_support_delivery($1)";
    await expect(asUser(db,member,query,["all"])).rejects.toThrow(/permission denied/);
    await db.exec("SET ROLE service_role");
    const all = (await db.query(query,["all"])).rows;
    expect(all).toHaveLength(51);
    expect(all.slice(0,3)).toMatchObject([
      { topic:"Report safety or abuse", status:"pending" },
      { topic:"Billing question", status:"failed" },
      { topic:"General question", status:"failed" },
    ]);
    expect(Object.keys(all[0]!).sort()).toEqual([
      "attempts","created_at","lease_until","request_id","status","topic",
    ]);
    expect((await db.query(query,["urgent"])).rows).toHaveLength(2);
    expect((await db.query(query,["stale"])).rows).toMatchObject([{topic:"Report safety or abuse"}]);
    await expect(db.query(query,["unknown"])).rejects.toThrow(/Invalid support queue scope/);
  } finally { await db.close(); }
}, 90_000);
