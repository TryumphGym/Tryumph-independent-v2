// @vitest-environment node
import {expect,it} from "vitest";
import {asUser,createTestDatabase} from "./database";
it("reports only bounded source-specific receipt sums and denies browser roles",async()=>{
 const db=await createTestDatabase();
 const member="a1660000-0000-4000-8000-000000000001";
 const q="SELECT founder_marketplace_receipt_summary(now()-interval '30 days',now()+interval '1 minute') AS data";
 try{
  await db.query("INSERT INTO auth.users(id,email) VALUES($1,'synthetic@fixture.invalid')",[member]);
  await db.query("INSERT INTO checkout_payment_state(checkout_id,kind,user_id,gross_cents,fee_cents,refunded_cents,quantity,created_at) VALUES('fixture-current','tokens',$1,1000,60,200,2,now()-interval '1 day'),('fixture-older','tokens',$1,500,30,0,1,now()-interval '31 days')",[member]);
  const result=await db.query(q);
  expect(result.rows).toMatchObject([{data:{rows:[
   {source:"checkout",receipts:1,gross:1000,refunds:200,knownFees:60,missingFees:0},
   {source:"legacy_booking",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
   {source:"live_checkout",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
   {source:"memberships",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
   {source:"private",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
   {source:"programs",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
   {source:"recognized_ads",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0},
  ]}}]);
  expect(JSON.stringify(result.rows)).not.toContain(member);
  await expect(asUser(db,member,q)).rejects.toThrow(/permission denied/);
  await expect(db.query("SELECT founder_marketplace_receipt_summary(now()-interval '367 days',now())")).rejects.toThrow(/bounded receipt/);
  expect((await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows).toEqual([{n:0}]);
 }finally{await db.close();}
},60000);
