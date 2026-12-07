// @vitest-environment node
import {readFile} from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const trainer = "99000000-0000-4000-8000-000000000001";
const outsider = "99000000-0000-4000-8000-000000000002";
const member = "99000000-0000-4000-8000-000000000010";
const metrics =
  "SELECT creator_business_metrics_with_viewers(now()-interval '20 days',now()) AS report";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0128_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'trainer@fixture.invalid'),($2,'outsider@fixture.invalid')",
    [trainer, outsider],
  );
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)", [
    trainer,
    outsider,
  ]);
  await db.query(
    "INSERT INTO creator_offers(trainer_id,title,price_cents) VALUES ($1,'Fixture membership',1500)",
    [trainer],
  );
  await db.query(
    "INSERT INTO creator_prices(trainer_id,revision,price_cents) VALUES ($1,1,1500)",
    [trainer],
  );

  await db.exec(`
    DO $$ DECLARE subscriber uuid; membership_id uuid; receipt_id uuid; BEGIN
      FOR i IN 10..33 LOOP
        subscriber := ('99000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
        INSERT INTO auth.users(id,email) VALUES (subscriber,'member'||i||'@fixture.invalid');
        INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,
          destination,subscription_id,state,cancel_at_period_end)
        VALUES (subscriber,'${trainer}',1,1500,1000,'fixture-terms','fixture-destination',
          'fixture-sub-'||i,'confirmed',i=10)
        RETURNING id INTO membership_id;
        IF i < 33 THEN
          INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,
            fee_cents,commission_bps,fulfillable,period_start,period_end,paid_at)
          VALUES (membership_id,'fixture-prev-'||i,'fixture-prev-intent-'||i,subscriber,'${trainer}',
            'fixture-destination',1500,50,1000,true,now()-interval '40 days',now()-interval '10 days',now()-interval '40 days');
        END IF;
        IF i IN (10,11,12,13,14,15,16,17,18,19,20,21,33) THEN
          INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,
            fee_cents,commission_bps,fulfillable,refunded_cents,period_start,period_end,paid_at)
          VALUES (membership_id,'fixture-new-'||i,'fixture-new-intent-'||i,subscriber,'${trainer}',
            'fixture-destination',1500,50,1000,true,CASE WHEN i=20 THEN 50 ELSE 0 END,
            now()-interval '10 days',now()+interval '20 days',now()-interval '10 days')
          RETURNING id INTO receipt_id;
          IF i=21 THEN
            INSERT INTO creator_disputes(id,order_id,status) VALUES ('fixture-open',receipt_id,'open');
          END IF;
        END IF;
        IF i=10 THEN
          INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,
            fee_cents,commission_bps,fulfillable,period_start,period_end,paid_at)
          SELECT membership_id,'fixture-dup-'||j,'fixture-dup-intent-'||j,subscriber,'${trainer}',
            'fixture-destination',1500,50,1000,true,now()-interval '10 days',now()+interval '20 days',now()-interval '10 days'
          FROM generate_series(1,11) AS j;
        END IF;
      END LOOP;
    END $$;
  `);
  await db.exec(await readFile(new URL("../../migrations/0170_creator_membership_growth.sql",import.meta.url),"utf8"));
}, 60_000);

afterAll(() => db?.close());

it("counts deduplicated successor renewals and valid paid starting-cohort coverage loss", async () => {
  expect((await asUser(db, trainer, metrics)).rows[0]).toMatchObject({
    report: {
      paidMembershipRenewals: 10,
      paidCoverageLossPercent: 50,
      trybePollBallots: null,
    },
  });
});

it("holds back small cohorts and prevents shared report access", async () => {
  const noActivityWindow =
    "SELECT creator_business_metrics_with_viewers(now()-interval '15 days',now()-interval '11 days') AS report";
  expect((await asUser(db, trainer, noActivityWindow)).rows[0]).toMatchObject({
    report: { paidMembershipRenewals: null, paidCoverageLossPercent: null },
  });
  const futureWindow =
    "SELECT creator_business_metrics_with_viewers(now()+interval '1 hour',now()+interval '2 hours') AS report";
  expect((await asUser(db, trainer, futureWindow)).rows[0]).toMatchObject({
    report: { paidMembershipRenewals: null, paidCoverageLossPercent: null },
  });
  expect((await asUser(db, outsider, metrics)).rows[0]).toMatchObject({
    report: { paidMembershipRenewals: null, paidCoverageLossPercent: null },
  });
  await expect(asUser(db, member, metrics)).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(
    asUser(
      db,
      trainer,
      "SELECT creator_business_metrics_with_viewers_v125(now()-interval '20 days',now())",
    ),
  ).rejects.toThrow(/permission denied/);
});

it("reports deduplicated retained paid coverage and hides small or foreign growth cohorts",async()=>{
 const query="SELECT creator_membership_growth($1,now()-interval '20 days',now()) AS report";
 expect((await asUser(db,trainer,query,[trainer])).rows).toMatchObject([{report:{startingMembers:20,endingMembers:10,firstRetainedPayers:null,coverageGained:null,coverageLost:10}}]);
 expect((await asUser(db,outsider,query,[outsider])).rows).toMatchObject([{report:{startingMembers:null,endingMembers:null,firstRetainedPayers:null,coverageGained:null,coverageLost:null}}]);
 await expect(asUser(db,outsider,query,[trainer])).rejects.toThrow(/Trainer and valid/);
 await expect(asUser(db,member,query,[member])).rejects.toThrow(/Trainer and valid/);
 await expect(asUser(db,trainer,"SELECT creator_membership_growth($1,now()-interval '367 days',now())",[trainer])).rejects.toThrow(/Trainer and valid/);
 expect((await asUser(db,trainer,"SELECT creator_membership_growth($1,now()+interval '1 day',now()+interval '2 days') AS report",[trainer])).rows).toMatchObject([{report:{startingMembers:null,endingMembers:null,firstRetainedPayers:null,coverageGained:null,coverageLost:null}}]);
});
