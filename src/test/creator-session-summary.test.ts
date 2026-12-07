// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const trainer = "90000000-0000-4000-8000-000000000001";
const otherTrainer = "90000000-0000-4000-8000-000000000002";
const member = "90000000-0000-4000-8000-000000000010";
const firstClass = "91000000-0000-4000-8000-000000000001";
const secondClass = "91000000-0000-4000-8000-000000000002";
const cancelledClass = "91000000-0000-4000-8000-000000000003";
const foreignClass = "91000000-0000-4000-8000-000000000004";
const boundaryClass = "91000000-0000-4000-8000-000000000005";
const start = "2037-11-01T00:00:00Z";
const end = "2037-12-01T00:00:00Z";
const query = "SELECT creator_session_summary($1,$2) AS report";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0135_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'trainer@fixture.invalid'),($2,'other@fixture.invalid'),($3,'member@fixture.invalid')",
    [trainer, otherTrainer, member],
  );
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)", [
    trainer,
    otherTrainer,
  ]);
  await db.query(
    `INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
       VALUES ($1,'CPR/AED',(current_date+365)::text,'verified',now(),$3),
              ($2,'CPR/AED',(current_date+365)::text,'verified',now(),$3);
    `.trim(),
    [trainer, otherTrainer, member],
  );
  await db.query(
    "INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES ($1,'acct_summary_one',true),($2,'acct_summary_two',true)",
    [trainer, otherTrainer],
  );
  await db.query(
    `INSERT INTO live_sessions(id,trainer_id,trainer_name,title,starts_at,status) VALUES
      ($1,$6,'Trainer','First','2037-11-10','ended'),
      ($2,$6,'Trainer','Second','2037-11-11','ended'),
      ($3,$6,'Trainer','Cancelled','2037-11-12','cancelled'),
      ($4,$7,'Other','Foreign','2037-11-12','ended'),
      ($5,$6,'Trainer','Boundary','2037-12-01','cancelled')`,
    [
      firstClass,
      secondClass,
      cancelledClass,
      foreignClass,
      boundaryClass,
      trainer,
      otherTrainer,
    ],
  );
  await db.query(
    `INSERT INTO live_room_access(session_id,user_id,status,first_joined_at) VALUES
      ($1,$5,'paid','2037-11-10'),($3,$5,'pending',null),($4,$5,'paid','2037-11-12'),
      ($2,$6,'paid','2037-11-11')`,
    [firstClass, secondClass, cancelledClass, foreignClass, member, trainer],
  );
  await db.query(
    `INSERT INTO subscriber_live_access(session_id,user_id,reserved_at,attended_at) VALUES
      ($1,$3,'2037-11-08','2037-11-10'),($2,$3,'2037-11-08','2037-11-11')`,
    [firstClass, secondClass, member],
  );
  await db.query(
    `INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status,delivered_at) VALUES
      ('fixture-deposit',$1,$3,'2037-11-10','10:00','2037-11-10','deposit_paid',null),
      ('fixture-delivered',$1,$3,'2037-11-11','10:00','2037-11-11','paid','2037-11-11'),
      ('fixture-cancel',$1,$3,'2037-11-12','10:00','2037-11-12','cancelled',null),
      ('fixture-refund',$1,$3,'2037-11-13','10:00','2037-11-13','refunded',null),
      ('fixture-rescheduled',$1,$3,'2037-11-14','10:00','2037-11-14','transferred',null),
      ('fixture-foreign',$2,$3,'2037-11-10','10:00','2037-11-10','deposit_paid',null)`,
    [trainer, otherTrainer, member],
  );
}, 60_000);

afterAll(() => db?.close());

it("reports owned scheduled periods and separates registration, attendance, cancellation and private lifecycle states", async () => {
  expect((await asUser(db, trainer, query, [start, end])).rows).toEqual([
    {
      report: {
        liveRegistrations: 2,
        liveAttendances: 2,
        liveClassesCancelled: 1,
        repeatLiveAttendees: null,
        repeatPrivateClients: null,
        privateBooked: 2,
        privateDelivered: 1,
        privateCancelled: 1,
        privateRefunded: 1,
      },
    },
  ]);
  expect((await asUser(db, otherTrainer, query, [start, end])).rows).toEqual([
    {
      report: {
        liveRegistrations: 1,
        liveAttendances: 1,
        liveClassesCancelled: 0,
        repeatLiveAttendees: null,
        repeatPrivateClients: null,
        privateBooked: 1,
        privateDelivered: 0,
        privateCancelled: 0,
        privateRefunded: 0,
      },
    },
  ]);
  await expect(asUser(db, member, query, [start, end])).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(asUser(db, trainer, query, [end, start])).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(asUser(db, trainer, query, ["-infinity", end])).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(asUser(db, trainer, query, ["2036-01-01", end])).rejects.toThrow(
    /Trainer and valid/,
  );
  await db.exec("SET ROLE anon");
  try {
    await expect(db.query(query, [start, end])).rejects.toThrow(
      /permission denied/,
    );
  } finally {
    await db.exec("RESET ROLE");
  }
});

it("suppresses a small repeat cohort and only counts distinct verified class visits", async () => {
  const ids = Array.from(
    { length: 11 },
    (_, i) => `90000000-0000-4000-8000-${String(i + 20).padStart(12, "0")}`,
  );
  for (const [index, id] of ids.entries()) {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
      id,
      `member${index}@fixture.invalid`,
    ]);
    await db.query(
      "INSERT INTO live_room_access(session_id,user_id,status,first_joined_at) VALUES ($1,$3,'paid','2037-11-10'),($2,$3,'paid','2037-11-11')",
      [firstClass, secondClass, id],
    );
  }
  expect(
    (await asUser(db, trainer, query, [start, end])).rows[0],
  ).toMatchObject({
    report: { liveAttendances: 24, repeatLiveAttendees: 10 },
  });
});

it("counts distinct delivered private appointments only and suppresses small repeat cohorts", async () => {
  for(let i=0;i<10;i++) {
    const id = "a1350000-0000-4000-8000-"+String(i+1).padStart(12,"0");
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
    // Respect the real unique trainer/day/time booking constraint.
    const date="2037-11-"+(15+i);
    for (const time of ["10:00","11:00"]) {
      await db.query("INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status,delivered_at) VALUES($1,$2,$3,$4::date,$5::text,($4::date+($5::text)::time) AT TIME ZONE 'UTC','paid',($4::date+($5::text)::time) AT TIME ZONE 'UTC')",["repeat-"+id+"-"+time,trainer,id,date,time]);
    }
  }
  expect((await asUser(db,trainer,query,[start,end])).rows[0]).toMatchObject({report:{repeatPrivateClients:10}});
  expect((await asUser(db,otherTrainer,query,[start,end])).rows[0]).toMatchObject({report:{repeatPrivateClients:null}});
});
