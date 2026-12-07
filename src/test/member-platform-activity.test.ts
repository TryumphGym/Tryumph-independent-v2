// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("reports distinct existing platform activity with no foreign member records", async () => {
  const db = await createTestDatabase();
  const a = "a1390000-0000-4000-8000-000000000001";
  const b = "a1390000-0000-4000-8000-000000000002";
  const t = "a1390000-0000-4000-8000-000000000003";
  const live = "a1390000-0000-4000-8000-000000000004";
  try {
    for (const id of [a,b,t]) await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1",[t]);
    await db.query("INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",[t,b]);
    await db.query("INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES($1,'acct_fixture_139',true)",[t]);
    await db.query("INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES($1,$2,'Trainer','Synthetic live',now()-interval '2 days','ended')",[live,t]);
    await db.query("INSERT INTO live_room_access(session_id,user_id,status,first_joined_at) VALUES($1,$2,'paid',now()-interval '2 days'),($1,$3,'pending',null)",[live,a,b]);
    await db.query("INSERT INTO subscriber_live_access(session_id,user_id,reserved_at,attended_at) VALUES($1,$2,now()-interval '3 days',now()-interval '2 days')",[live,a]);
    await db.query("INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status,delivered_at) VALUES('summary-delivered',$1,$2,current_date::text,'10:00',now()-interval '10 days','paid',now()-interval '10 days'),('summary-pending',$1,$3,current_date::text,'10:00',now(),'deposit_paid',null)",[t,a,b]);
    const query = "SELECT * FROM my_platform_activity_summary($1)";
    expect((await asUser(db,a,query,[a])).rows).toEqual([
      {kind:"live_attendance",week_count:1,month_count:1,lifetime_count:1},
      {kind:"private_delivery",week_count:0,month_count:1,lifetime_count:1},
      {kind:"program_completion",week_count:0,month_count:0,lifetime_count:0},
      {kind:"workout_viewing",week_count:0,month_count:0,lifetime_count:0},
    ]);
    expect((await asUser(db,b,query,[b])).rows).toEqual([
      {kind:"live_attendance",week_count:0,month_count:0,lifetime_count:0},
      {kind:"private_delivery",week_count:0,month_count:0,lifetime_count:0},
      {kind:"program_completion",week_count:0,month_count:0,lifetime_count:0},
      {kind:"workout_viewing",week_count:0,month_count:0,lifetime_count:0},
    ]);
    await expect(asUser(db,t,query,[t])).rejects.toThrow(/Member account required/);
    await expect(asUser(db,a,query,[b])).rejects.toThrow(/Member account required/);
    await expect(asUser(db,b,query,[a])).rejects.toThrow(/Member account required/);
    await expect(asUser(db,a,query,[null])).rejects.toThrow(/Member account required/);
    await db.exec("SET ROLE anon");
    try { await expect(db.query(query,[a])).rejects.toThrow(/permission denied/); }
    finally { await db.exec("RESET ROLE"); }
  } finally { await db.close(); }
},60_000);
