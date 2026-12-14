// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("uses stored follows and current invitation and subscriber rights on pages and focused reads", async () => {
  const db = await createTestDatabase("0199_authorized_trybe_feed.sql");
  const trainer = "11111111-1111-4111-8111-111111111111";
  const member = "22222222-2222-4222-8222-222222222222";
  const stranger = "33333333-3333-4333-8333-333333333333";
  const invite = "44444444-4444-4444-8444-444444444444";
  const coach = `coach-${trainer}`;
  try {
    for (const [id, role] of [
      [trainer, "trainer"],
      [member, "member"],
      [stranger, "member"],
    ]) {
      await db.query(
        "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
        [
          id,
          `${id}@fixture.invalid`,
          { name: "Fixture", requested_role: role },
        ],
      );
    }
    await db.query(
      "UPDATE profiles SET extra=jsonb_build_object('followed',jsonb_build_array($1::text)) WHERE id=$2",
      [trainer, member],
    );
    await db.exec(`
      INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
        VALUES('${trainer}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${stranger}');
      INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES('fixture-invite','Invite','${trainer}','invitation');
      INSERT INTO posts(id,author_id,author_name,trybe,text,visibility,audience) VALUES
        ('${invite}','${trainer}','Trainer','fixture-invite','Invitation only','private','community'),
        (gen_random_uuid(),'${trainer}','Trainer','${coach}','Public post','public','both'),
        (gen_random_uuid(),'${trainer}','Trainer','${coach}','Paid post','private','subscribers');
      INSERT INTO creator_offers(trainer_id,title,price_cents) VALUES('${trainer}','Fixture membership',1500);
      INSERT INTO creator_prices(trainer_id,revision,price_cents) VALUES('${trainer}',1,1500);
    `);
    const feed = async (
      actor: string,
      selection: string,
      opts: { audience?: string; focus?: string; account?: string } = {},
    ) => {
      const result = await asUser(
        db,
        actor,
        "SELECT text FROM read_trybe_feed($1,$2,0,$3,$4)",
        [
          opts.account ?? actor,
          selection,
          opts.audience ?? null,
          opts.focus ?? null,
        ],
      );
      return result.rows;
    };
    expect(await feed(member, "following")).toEqual([{ text: "Public post" }]);
    expect(await feed(stranger, "following")).toEqual([]);
    expect(await feed(member, "following", { focus: invite })).toEqual([]);
    expect(await feed(member, coach, { audience: "subscribers" })).toEqual([]);
    await expect(feed(member, "all", { account: stranger })).rejects.toThrow(
      "Trybe account changed",
    );
    await db.exec(`
      INSERT INTO trybe_memberships(user_id,trybe_id) VALUES('${member}','fixture-invite');
      WITH membership_order AS (
        INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,
          destination,subscription_id,state,billing_status)
        VALUES('${member}','${trainer}',1,1500,1000,'fixture','fixture-destination','fixture-sub','confirmed','active')
        RETURNING id
      )
      INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,
        fee_cents,commission_bps,fulfillable,period_start,period_end,paid_at)
      SELECT id,'fixture-invoice','fixture-intent','${member}','${trainer}','fixture-destination',1500,50,1000,true,
        now()-interval '10 days',now()+interval '20 days',now()-interval '10 days' FROM membership_order;
    `);
    expect(await feed(member, "all")).toEqual(
      expect.arrayContaining([
        { text: "Invitation only" },
        { text: "Paid post" },
      ]),
    );
    expect(await feed(member, coach, { audience: "subscribers" })).toEqual(
      expect.arrayContaining([{ text: "Public post" }, { text: "Paid post" }]),
    );
    expect(await feed(member, "discover")).toEqual([{ text: "Public post" }]);
    expect(await feed(member, "all", { focus: invite })).toEqual([
      { text: "Invitation only" },
    ]);
    await db.exec(`DELETE FROM trybe_memberships WHERE user_id='${member}';
      UPDATE creator_receipts SET refunded_cents=price_cents WHERE user_id='${member}'`);
    expect(await feed(member, "all", { focus: invite })).toEqual([]);
    expect(await feed(member, coach, { audience: "subscribers" })).toEqual([]);
    await db.exec(
      "SET ROLE anon; SELECT set_config('request.jwt.claim.sub','',false)",
    );
    expect(
      (await db.query("SELECT text FROM read_trybe_feed(NULL,'discover')"))
        .rows,
    ).toEqual([{ text: "Public post" }]);
  } finally {
    await db.close();
  }
}, 90_000);
