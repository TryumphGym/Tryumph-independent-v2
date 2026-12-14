// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("lists only the verified trainer's classes inside their real entry window", async () => {
  const db = await createTestDatabase("0216_owned_open_classrooms.sql");
  const trainer = crypto.randomUUID();
  const other = crypto.randomUUID();
  try {
    await db.query(`INSERT INTO auth.users(id,email,raw_user_meta_data)
      VALUES ($1,'trainer@invalid.test','{"requested_role":"trainer"}'),
             ($2,'other-trainer@invalid.test','{"requested_role":"trainer"}')`, [trainer, other]);
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [other]);
    await db.query(`INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
      VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2),
            ($2,'CPR/AED',(current_date+365)::text,'verified',now(),$1)`, [trainer, other]);
    await db.query(`INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
      VALUES($1,'acct_fixture_host',true),($2,'acct_other_host',true)`, [trainer,other]);
    await db.query(`INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,status)
      VALUES($1,'Trainer','In window',now()+interval '3 minutes',45,'scheduled'),
            ($1,'Trainer','Too early',now()+interval '45 minutes',45,'scheduled'),
            ($1,'Trainer','Cancelled',now()+interval '5 minutes',45,'cancelled'),
            ($2,'Other','Foreign classroom',now()+interval '4 minutes',45,'scheduled')`, [trainer,other]);
    const rooms = "SELECT title FROM my_open_classrooms($1)";
    expect((await asUser(db,trainer,rooms,[trainer])).rows).toEqual([{title:"In window"}]);
    await expect(asUser(db,trainer,rooms,[other])).rejects.toThrow(/Eligible trainer account/);
    await db.query("UPDATE certifications SET expires='2000-01-01' WHERE user_id=$1", [trainer]);
    await expect(asUser(db,trainer,rooms,[trainer])).rejects.toThrow(/Eligible trainer account/);
  } finally { await db.close(); }
}, 90_000);

it("does not let a signed anonymous identity act as the registered account", async () => {
  const db = await createTestDatabase("0217_require_registered_participants.sql");
  const member = crypto.randomUUID();
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,'fixture@invalid.test')", [member]);
    const check = "SELECT account_can_act($1,false) AS allowed";
    const claims = (is_anonymous: boolean) =>
      db.query("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({is_anonymous})]);
    await claims(true);
    expect((await asUser(db,member,check,[member])).rows).toEqual([{allowed:false}]);
    await claims(false);
    expect((await asUser(db,member,check,[member])).rows).toEqual([{allowed:true}]);
  } finally { await db.close(); }
}, 90_000);
