// @vitest-environment node
import {
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  it,
  expect,
  describe,
} from "vitest";
import { attestProgramPdfFixture, createTestDatabase } from "./database";
import type { PGlite } from "@electric-sql/pglite";
import { newProgram } from "../lib/programs";
const trainer = "11111111-1111-4111-8111-111111111111",
  member = "22222222-2222-4222-8222-222222222222",
  other = "33333333-3333-4333-8333-333333333333",
  admin = "44444444-4444-4444-8444-444444444444",
  video = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;
async function q(sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT q");
  try {
    const r = await db.query<Record<string, unknown>>(sql, args);
    await db.exec("RELEASE SAVEPOINT q");
    return r.rows;
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT q;RELEASE SAVEPOINT q");
    throw e;
  }
}
async function as(user: string | null, sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT actor");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      user === "service_role" ? "" : user ?? "",
    ]);
    await db.exec(user === "service_role" ? "SET ROLE service_role" : user ? "SET ROLE authenticated" : "SET ROLE anon");
    const r = await db.query<Record<string, unknown>>(sql, args);
    await db.exec("RESET ROLE;RELEASE SAVEPOINT actor");
    return r.rows;
  } catch (e) {
    await db.exec(
      "ROLLBACK TO SAVEPOINT actor;RESET ROLE;RELEASE SAVEPOINT actor",
    );
    throw e;
  }
}
async function paidPeriod() {
  await as(
    trainer,
    "SELECT save_creator_offer('Optional membership','Real fixture benefits',2999,true)",
  );
  await q("SELECT approve_creator_terms($1,true,1000,'studio-approved')", [
    admin,
  ]);
  const order = (
    await q("SELECT id FROM begin_creator_order($1,$2)", [member, trainer])
  )[0]!["id"];
  await q(
    "SELECT attach_creator_subscription($1,'cs_studio','sub_studio','cus_studio','active',false)",
    [order],
  );
  return (
    await q(
      "SELECT record_creator_invoice($1,'in_studio','pi_studio',2999,117,0,now()-interval '1 minute',now()+interval '30 days',now()) id",
      [order],
    )
  )[0]!["id"];
}
async function program(
  mode: "free" | "members" | "native" = "members",
  included = false,
  format: "video" | "pdf" | "mixed" = "video",
  pdfMinutes?: number,
) {
  const doc = newProgram();
  doc.title = "Fixture program";
  doc.mode = mode;
  doc.price_cents = mode === "native" ? 5000 : 0;
  doc.subscription_access = included;
  doc.weeks[0]!.days[0]!.workouts = [
    {
      id: crypto.randomUUID(),
      video_id: video,
      instructions: "Follow your trainer modifications.",
    },
  ];
  if (format !== "video") {
    const asset = crypto.randomUUID();
    const path = trainer + "/" + asset + ".pdf";
    await q(
      "INSERT INTO storage.objects(bucket_id,name) VALUES('program-downloads',$1)",
      [path],
    );
    await q(
      "INSERT INTO program_assets(id,trainer_id,path,title) VALUES($1,$2,$3,'Fixture PDF')",
      [asset, trainer, path],
    );
    await attestProgramPdfFixture(db, asset, path);
    await as(admin, "SELECT review_program_asset($1,'approved')", [asset]);
    doc.downloads = [asset];
    if (format === "pdf") {
      doc.product_type = "download";
      if(pdfMinutes!==undefined)doc.pdf_daily_minutes=pdfMinutes;
      doc.weeks[0]!.days[0]!.workouts = [];
    }
  }
  const id = (
    await as(trainer, "SELECT save_fitness_program($1) id", [
      JSON.stringify(doc),
    ])
  )[0]!["id"];
  const edition = (
    await as(trainer, "SELECT submit_fitness_program($1) id", [id])
  )[0]!["id"];
  await as(
    admin,
    "SELECT review_fitness_program($1,'approved','Reviewed fixture')",
    [edition],
  );
  return {
    id,
    edition,
    doc,
    step: doc.weeks[0]!.days[0]!.workouts[0]?.id ?? "",
  };
}
async function live(type = "scheduled") {
  return (
    await q(
      "INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,session_type) VALUES($1,'Trainer','Fixture class',now()+interval '1 minute',45,$2) RETURNING id",
      [trainer, type],
    )
  )[0]!["id"];
}
beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [trainer, "trainer"],
    [member, "member"],
    [other, "trainer"],
    [admin, "member"],
  ])
    await db.query(
      "INSERT INTO auth.users(id,raw_user_meta_data) VALUES($1,$2)",
      [id, JSON.stringify({ requested_role: role, name: role })],
    );
  await db.exec(
    `INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}'),('${other}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled) VALUES('${trainer}','acct_studio',true),('${other}','acct_other',true);INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status) VALUES('${video}','${trainer}','Strength fixture','bunny:123:${video}',20,'approved');INSERT INTO trainer_videos(user_id,title,path,minutes,review_status) SELECT '${trainer}','Approved fixture','bunny:123:'||gen_random_uuid(),20,'approved' FROM generate_series(1,4);`,
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec("BEGIN");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
describe("Creator Studio authorization, commercial terms and benefits", () => {
  it("keeps roles server-authoritative and allows live hosting without a video quota", async () => {
    await expect(
      as(member, "UPDATE profiles SET role='trainer' WHERE id=$1", [member]),
    ).rejects.toThrow("role changes require support");
    expect(
      (await q("SELECT trainer_is_eligible($1,true) ok", [trainer]))[0]!["ok"],
    ).toBe(true);
    await q("UPDATE trainer_videos SET review_status='pending' WHERE id=$1", [
      video,
    ]);
    expect(
      (
        await q(
          "SELECT trainer_is_eligible($1,true) ok,trainer_is_eligible($1,false) credentials",
          [trainer],
        )
      )[0],
    ).toEqual({ ok: true, credentials: true });
    await q(
      "UPDATE certifications SET expires=((now() AT TIME ZONE 'America/Chicago')::date-1)::text WHERE user_id=$1",
      [trainer],
    );
    expect(
      (await q("SELECT trainer_is_eligible($1,true) ok", [trainer]))[0]!["ok"],
    ).toBe(false);
    await expect(
      as(trainer, "SELECT start_subscriber_live('Subscriber live',45)"),
    ).rejects.toThrow("eligibility");
  });
  it("grants included scheduled and subscriber attendance without tokens or separate earnings, and rejects other trainers", async () => {
    await paidPeriod();
    const id = await live();
    await q("SELECT reserve_live_class($1,$2)", [member, id]);
    await q("SELECT consume_attended_live_token($1,$2)", [member, id]);
    await q("SELECT consume_attended_live_token($1,$2)", [member, id]);
    expect(
      await q(
        "SELECT count(*)::int n FROM subscriber_live_access WHERE attended_at IS NOT NULL",
      ),
    ).toEqual([{ n: 1 }]);
    for (const table of ["wallet_redemptions", "trainer_earnings"])
      expect(await q(`SELECT count(*)::int n FROM ${table}`)).toEqual([
        { n: 0 },
      ]);
    await q("UPDATE live_sessions SET status='cancelled' WHERE id=$1", [id]);
    const exclusive = await live("subscriber");
    await expect(
      q("SELECT reserve_live_class($1,$2)", [other, exclusive]),
    ).rejects.toThrow("subscription");
    expect(
      (
        await q("SELECT live_subscription_deadline($1,$2) deadline", [
          other,
          id,
        ])
      )[0]!["deadline"],
    ).toBeNull();
  });
  it("refunds and paid-period expiry revoke live benefits without silently switching to wallet debit", async () => {
    const r = await paidPeriod(),
      id = await live();
    await q("SELECT consume_attended_live_token($1,$2)", [member, id]);
    await q("SELECT adjust_creator_receipt($1,2999,'','')", [r]);
    expect(
      (
        await q("SELECT live_subscription_deadline($1,$2) deadline", [
          member,
          id,
        ])
      )[0]!["deadline"],
    ).toBeNull();
    await expect(
      q("SELECT consume_attended_live_token($1,$2)", [member, id]),
    ).rejects.toThrow("rebook");
  });
  it("starts a real spontaneous session, enforces owner eligibility and notifies only opted-in subscribers once", async () => {
    await paidPeriod();
    await as(
      member,
      "INSERT INTO notification_preferences(user_id,subscriber_lives) VALUES($1,true)",
      [member],
    );
    const id = (
      await as(
        trainer,
        "SELECT start_subscriber_live('Real subscriber session',45) id",
      )
    )[0]!["id"];
    await q("UPDATE live_sessions SET status='live' WHERE id=$1", [id]);
    await q("UPDATE live_sessions SET status='live' WHERE id=$1", [id]);
    expect(
      await as(
        member,
        "SELECT count(*)::int n FROM account_notifications WHERE event_key=$1",
        ["subscriber-live:" + id],
      ),
    ).toEqual([{ n: 1 }]);
    // A trainer with zero on-demand uploads can still start a subscriber live.
    const liveOnlyHost = await as(
      other,
      "SELECT start_subscriber_live('Live-only host',45) id",
    );
    expect(liveOnlyHost[0]?.["id"]).toBeTruthy();
  });
  it("enforces trainer-specific members-only access, edition pinning, progress and refund revocation", async () => {
    const r = await paidPeriod(),
      p = await program();
    await expect(
      q("SELECT * FROM program_media_access($1,$2,$3)", [
        member,
        p.edition,
        p.step,
      ]),
    ).rejects.toThrow("access denied");
    await as(member, "SELECT enroll_fitness_program($1)", [p.id]);
    expect(
      (await as(member, "SELECT program_access($1) ok", [p.edition]))[0]!["ok"],
    ).toBe(true);
    expect(
      await as(
        other,
        "SELECT creator_program_access($1,$2) allowed,creator_program_deadline($1,$2) deadline",
        [member, p.edition],
      ),
    ).toEqual([{ allowed: false, deadline: null }]);
    await as(member, "SELECT set_program_progress($1,$2,true)", [
      p.edition,
      p.step,
    ]);
    await as(member, "SELECT set_program_progress($1,$2,true)", [
      p.edition,
      p.step,
    ]);
    expect(
      await as(member, "SELECT count(*)::int n FROM program_progress"),
    ).toEqual([{ n: 1 }]);
    await expect(
      q("SELECT * FROM program_media_access($1,$2,$3)", [
        other,
        p.edition,
        p.step,
      ]),
    ).rejects.toThrow("access denied");
    const media = await q("SELECT * FROM program_media_access($1,$2,$3)", [
      member,
      p.edition,
      p.step,
    ]);
    expect(media[0]!["access_expires_at"]).not.toBeNull();
    expect(media[0]!["ads_allowed"]).toBe(false);
    await q("SELECT adjust_creator_receipt($1,2999,'','')", [r]);
    expect(
      (await as(member, "SELECT program_access($1) ok", [p.edition]))[0]!["ok"],
    ).toBe(false);
    await expect(
      as(member, "SELECT set_program_progress($1,$2,true)", [
        p.edition,
        p.step,
      ]),
    ).rejects.toThrow("Enrollment");
    expect(
      await as(member, "SELECT count(*)::int n FROM program_progress"),
    ).toEqual([{ n: 1 }]);
  });
  it("includes paid programs only by explicit configuration and prevents included members starting a second purchase", async () => {
    await paidPeriod();
    const paid = await program("native"),
      included = await program("native", true);
    expect(
      (
        await as(member, "SELECT program_subscription_benefit($1) ok", [
          paid.id,
        ])
      )[0]!["ok"],
    ).toBe(false);
    await expect(
      as(member, "SELECT enroll_fitness_program($1)", [paid.id]),
    ).rejects.toThrow("purchases require");
    await as(member, "SELECT enroll_fitness_program($1)", [included.id]);
    await q("SELECT approve_program_terms($1,true,1000,'program-90-10')", [
      admin,
    ]);
    await expect(
      q("SELECT * FROM begin_program_order($1,$2)", [member, included.id]),
    ).rejects.toThrow("Included with");
  });
  it("allocates all new native formats 90/10 after real fees, holds refunds, and keeps an independent purchase after subscription expiration", async () => {
    const r = await paidPeriod(),
      p = await program("native");
    await q("SELECT approve_program_terms($1,true,1000,'program-90-10')", [
      admin,
    ]);
    await expect(
      q("SELECT approve_program_terms($1,true,500,'obsolete')", [admin]),
    ).rejects.toThrow("90/10");
    const order = (
      await q("SELECT id FROM begin_program_order($1,$2)", [member, p.id])
    )[0]!["id"];
    await q("SELECT attach_program_checkout($1,'cs_program','pi_program')", [
      order,
    ]);
    await q(
      "SELECT confirm_program_order($1,'cs_program','pi_program',5000,175,0)",
      [order],
    );
    expect(
      (await q("SELECT * FROM claim_program_payout($1)", [order]))[0],
    ).toMatchObject({ amount: 4342, kind: "transfer" });
    await q("SELECT adjust_creator_receipt($1,2999,'','')", [r]);
    expect(
      (await as(member, "SELECT program_access($1) ok", [p.edition]))[0]!["ok"],
    ).toBe(true);
  });
  it("keeps free enrollment available independently of subscriptions", async () => {
    const p = await program("free");
    await as(member, "SELECT enroll_fitness_program($1)", [p.id]);
    expect(
      (await as(member, "SELECT program_access($1) ok", [p.edition]))[0]!["ok"],
    ).toBe(true);
  });
});
describe("business tools and privacy", () => {
  it("keeps partnership inquiries private, rate-limited and independent of friendship/messages", async () => {
    const params = [
      trainer,
      "Member",
      "Organization",
      "contact@fixture.invalid",
      "Collaboration",
      "A genuine fixture project description with enough detail.",
    ];
    const id = (
      await as(
        member,
        "SELECT submit_creator_partnership($1,$2,$3,$4,$5,$6) id",
        params,
      )
    )[0]!["id"];
    expect(
      await as(
        trainer,
        "SELECT href FROM account_notifications WHERE event_key=$1",
        ["partnership:" + id],
      ),
    ).toEqual([{ href: "/studio?section=messages-partnerships" }]);
    await expect(
      as(
        member,
        "SELECT submit_creator_partnership($1,$2,$3,$4,$5,$6)",
        params,
      ),
    ).rejects.toThrow("limit");
    expect(
      await as(other, "SELECT count(*)::int n FROM creator_partnerships"),
    ).toEqual([{ n: 0 }]);
    await expect(
      as(other, "SELECT update_creator_partnership($1,'accepted')", [id]),
    ).rejects.toThrow("Not your");
    await as(trainer, "SELECT update_creator_partnership($1,'discussion')", [
      id,
    ]);
    for (const table of ["messages", "friend_requests"])
      expect(await q(`SELECT count(*)::int n FROM ${table}`)).toEqual([
        { n: 0 },
      ]);
  });
  it("enforces configurable subscription bounds without mandatory subscriptions", async () => {
    await expect(
      as(member, "SELECT configure_creator_prices(100,10000,2999)"),
    ).rejects.toThrow("Admins");
    await as(admin, "SELECT configure_creator_prices(1000,10000,2999)");
    await expect(
      as(trainer, "SELECT save_creator_offer('Offer','Description',999,true)"),
    ).rejects.toThrow("bounds");
    await as(
      trainer,
      "SELECT save_creator_offer('Offer','Description',2999,false)",
    );
  });
  it("scopes financial/follower analytics to the current trainer and exposes actual totals only", async () => {
    await paidPeriod();
    await as(
      member,
      "UPDATE profiles SET extra=jsonb_set(extra,'{followed}',to_jsonb(ARRAY[$1]::text[])) WHERE id=$2",
      [trainer, member],
    );
    const data = (
      await as(
        trainer,
        "SELECT creator_business_metrics(now()-interval '7 days',now()+interval '1 second') r",
      )
    )[0]!["r"] as Record<string, unknown>;
    expect(data["followers"]).toBe(1);
    expect(data["newFollowers"]).toBe(1);
    expect(data["subscribers"]).toBe(1);
    expect(data["totalEarned"]).toBe(2593);
    const otherData = (
      await as(
        other,
        "SELECT creator_business_metrics(now()-interval '7 days',now()+interval '1 second') r",
      )
    )[0]!["r"] as Record<string, unknown>;
    expect(otherData["totalEarned"]).toBe(0);
    await expect(
      as(
        member,
        "SELECT creator_business_metrics(now()-interval '7 days',now())",
      ),
    ).rejects.toThrow("Trainer");
    const analytics = (
      await as(trainer, "SELECT creator_program_analytics() r")
    )[0]!["r"];
    expect(analytics).toEqual([]);
  });
  it("counts distinct trainer-scoped workout viewers and suppresses small cohorts", async () => {
    const metric = "SELECT creator_business_metrics_with_viewers(now()-interval '7 days',now()+interval '1 second')AS report";
    const read = async (actor: string) => (await as(actor, metric))[0]?.["report"];
    const viewers = Array.from({ length: 12 }, () => crypto.randomUUID());
    for (const viewer of viewers) {
      await q("INSERT INTO auth.users(id,raw_user_meta_data) VALUES($1,$2)",
        [viewer, JSON.stringify({ requested_role: "member", name: "Synthetic viewer" })]);
    }
    await q("INSERT INTO creator_playbacks(user_id,video_id,trainer_id) SELECT $1,$2,$3 FROM generate_series(1,12)", [viewers[0],video,trainer]);
    expect(await read(trainer)).toMatchObject({uniqueSignedInViewers: null, sampledWatchPercent: null});
    await q("INSERT INTO creator_playbacks(user_id,video_id,trainer_id) SELECT viewer,$2,$3 FROM unnest($1::uuid[]) viewer", [viewers,video,trainer]);
    expect(await read(trainer)).toMatchObject({uniqueSignedInViewers: 10, sampledWatchPercent: null});
    await q("UPDATE creator_playbacks SET reported_seconds=600 WHERE user_id=ANY($1::uuid[])", [viewers.slice(0, 9)]);
    expect(await read(trainer)).toMatchObject({sampledWatchPercent: null});
    await q("UPDATE creator_playbacks SET reported_seconds=600 WHERE user_id=$1", [viewers[9]]);
    expect(await read(trainer)).toMatchObject({sampledWatchPercent: 50});
    expect(await read(other)).toMatchObject({uniqueSignedInViewers: null, sampledWatchPercent: null});
    await expect(as(member, metric)).rejects.toThrow("Trainer");
    await expect(as(null, metric)).rejects.toThrow("permission denied");
  });
  it("keeps School drafts private, perks verified-only, and resource publication admin-controlled", async () => {
    expect(
      await as(member, "SELECT count(*)::int n FROM school_tutorials"),
    ).toEqual([{ n: 0 }]);
    expect(
      (await as(admin, "SELECT count(*)::int n FROM school_tutorials"))[0]![
        "n"
      ],
    ).toBe(24);
    await expect(
      as(
        member,
        "INSERT INTO school_tutorials(audience,category,title) VALUES('both','Help','Forged')",
      ),
    ).rejects.toThrow("row-level");
    await expect(
      as(admin, "UPDATE school_tutorials SET published=true"),
    ).rejects.toThrow("check constraint");
  });
  it("collects normalized allowlisted demand once per member/day and never exposes raw searches", async () => {
    await as(
      member,
      "SELECT record_discovery_demand('workouts','  STRENGTH  ',ARRAY['strength'])",
    );
    await as(
      member,
      "SELECT record_discovery_demand('workouts','strength',ARRAY['strength'])",
    );
    expect(await q("SELECT count(*)::int n FROM discovery_demand")).toEqual([
      { n: 1 },
    ]);
    await as(
      member,
      "SELECT record_discovery_demand('workouts','my email name@fixture.invalid cancer')",
    );
    await as(
      member,
      "SELECT record_discovery_demand('workouts','',ARRAY['postpartum'])",
    );
    expect(await q("SELECT count(*)::int n FROM discovery_demand")).toEqual([
      { n: 1 },
    ]);
    await expect(as(trainer, "SELECT * FROM discovery_demand")).rejects.toThrow(
      "permission",
    );
    expect(
      (await as(trainer, "SELECT creator_demand_insights(7,false) r"))[0]!["r"],
    ).toEqual({ sufficient: false, rows: [] });
  });
  it("suppresses small cohorts and reports real content gaps only after thresholds, with retention", async () => {
    for (let i = 0; i < 20; i++) {
      const id = crypto.randomUUID();
      await q(
        `INSERT INTO auth.users(id,raw_user_meta_data) VALUES($1,'{"name":"Fixture member"}')`,
        [id],
      );
      await as(id, "SELECT record_discovery_demand('workouts','pilates')");
    }
    await q("UPDATE discovery_demand SET day=current_date-1");
    const report = (
      await as(trainer, "SELECT creator_demand_insights(30,false) r")
    )[0]!["r"] as {
      sufficient: boolean;
      rows: { members: number; zeroResults: number }[];
    };
    expect(report.sufficient).toBe(true);
    expect(report.rows[0]).toMatchObject({ members: 20, zeroResults: 20 });
    expect(
      (await as(trainer, "SELECT creator_demand_insights(30,true) r"))[0]!["r"],
    ).toEqual({ sufficient: false, rows: [] });
    await q("UPDATE discovery_demand SET day=current_date-91");
    await q("SELECT purge_discovery_demand()");
    expect(await q("SELECT count(*)::int n FROM discovery_demand")).toEqual([
      { n: 0 },
    ]);
  });
  it("keeps Spotlight drafts owned and incapable of activating or charging", async () => {
    const pkg = (
      await as(trainer, "SELECT id FROM spotlight_packages ORDER BY days")
    )[0]!["id"];
    const id = (
      await as(
        trainer,
        "SELECT save_spotlight_draft_for_account($1,'profile',$1,$2,500,ARRAY['strength']) id",
        [trainer, pkg],
      )
    )[0]!["id"];
    await expect(
      as(member, "SELECT save_spotlight_draft_for_account($1,'profile',$1,$2,500,'{}')", [
        member,
        pkg,
      ]),
    ).rejects.toThrow("Verified");
    await expect(
      as(other, "SELECT save_spotlight_draft_for_account($1,'profile',$1,$2,500,'{}',$3)", [
        other,
        pkg,
        id,
      ]),
    ).rejects.toThrow("Draft changed or is unavailable");
    expect(
      await as(other, "SELECT count(*)::int n FROM spotlight_campaigns"),
    ).toEqual([{ n: 0 }]);
    await expect(
      as(admin, "UPDATE spotlight_campaigns SET status='active'"),
    ).rejects.toThrow(/permission denied/);
  });
});

it("authorizes free PDF access only after enrollment and denies it after asset rejection", async () => {
  const p = await program("free", false, "pdf");
  const asset = p.doc.downloads[0];
  const access = (user: string) =>
    q("SELECT path FROM program_asset_access($1,$2,$3)", [
      user,
      p.edition,
      asset,
    ]);
  await expect(access(member)).rejects.toThrow("Purchased file access denied");
  await as(member, "SELECT enroll_fitness_program($1)", [p.id]);
  expect(await access(member)).toEqual([
    { path: trainer + "/" + asset + ".pdf" },
  ]);
  await expect(access(other)).rejects.toThrow("Purchased file access denied");
  await as(admin, "SELECT review_program_asset($1,'rejected')", [asset]);
  await expect(access(member)).rejects.toThrow("Purchased file access denied");
});

it("limits member-only PDF access to active enrolled subscribers", async () => {
  const receipt = await paidPeriod();
  const p = await program("members", false, "pdf");
  const access = (user: string) =>
    q("SELECT deadline FROM program_asset_access($1,$2,$3)", [
      user,
      p.edition,
      p.doc.downloads[0],
    ]);
  await expect(access(member)).rejects.toThrow("Purchased file access denied");
  await as(member, "SELECT enroll_fitness_program($1)", [p.id]);
  expect((await access(member))[0]?.["deadline"]).toBeTruthy();
  await expect(access(other)).rejects.toThrow("Purchased file access denied");
  await q("SELECT adjust_creator_receipt($1,2999,'','')", [receipt]);
  await expect(access(member)).rejects.toThrow("Purchased file access denied");
});

it.each(["pdf", "mixed"] as const)(
  "settles hosted %s at 90/10 and records authorized offline completion",
  async (format) => {
    const p = await program("native", false, format);
    await q("SELECT approve_program_terms($1,true,1000,'pdf-mixed-90-10')", [
      admin,
    ]);
    const o = (
      await q("SELECT id FROM begin_program_order($1,$2)", [member, p.id])
    )[0]!["id"];
    const fileAccess = (user: string) =>
      q("SELECT path FROM program_asset_access($1,$2,$3)", [
        user,
        p.edition,
        p.doc.downloads[0],
      ]);
    await expect(fileAccess(member)).rejects.toThrow(
      "Purchased file access denied",
    );
    await q("SELECT attach_program_checkout($1,'cs_pdf','pi_pdf')", [o]);
    await q("SELECT confirm_program_order($1,'cs_pdf','pi_pdf',5000,175,0)", [
      o,
    ]);
    expect(await fileAccess(member)).toHaveLength(1);
    await expect(fileAccess(other)).rejects.toThrow(
      "Purchased file access denied",
    );
    expect(
      (await q("SELECT * FROM claim_program_payout($1)", [o]))[0],
    ).toMatchObject({ amount: 4342 });
    await as(member, "SELECT complete_program_download($1,$2,true)", [
      p.edition,
      p.doc.downloads[0],
    ]);
    await as(member, "SELECT complete_program_download($1,$2,true)", [
      p.edition,
      p.doc.downloads[0],
    ]);
    expect(
      await as(member, "SELECT count(*)::int n FROM program_download_progress"),
    ).toEqual([{ n: 1 }]);
    await expect(
      as(other, "SELECT complete_program_download($1,$2,true)", [
        p.edition,
        p.doc.downloads[0],
      ]),
    ).rejects.toThrow("enrollment");
    const report = (
      await as(trainer, "SELECT creator_program_analytics() r")
    )[0]!["r"] as { starts: number; averageProgress: number }[];
    expect(report[0]).toMatchObject({
      starts: 1,
      averageProgress: format === "pdf" ? 100 : 50,
    });
  },
);
it("retains a settled historical 95/5 order across the additive rate upgrade", async () => {
  const historical = await createTestDatabase("0065_creator_studio_core.sql");
  try {
    await historical.exec(
      `INSERT INTO auth.users(id,raw_user_meta_data) VALUES('${trainer}','{"name":"Historical trainer","requested_role":"trainer"}'),('${member}','{"name":"Historical member"}');INSERT INTO trainer_programs(id,trainer_id,title,builder_version) VALUES('${video}','${trainer}','Historical program',2);`,
    );
    const e = crypto.randomUUID(),
      o = crypto.randomUUID();
    await historical.query(
      "INSERT INTO program_editions(id,program_id,version,document) VALUES($1,$2,1,'{}')",
      [e, video],
    );
    await historical.query(
      "INSERT INTO program_orders(id,program_id,edition_id,user_id,trainer_id,price_cents,commission_bps,terms_version,destination,fee_cents,paid_at) VALUES($1,$2,$3,$4,$5,10000,500,'historic-95-5','acct_historical',300,now())",
      [o, video, e, member, trainer],
    );
    const { readFile } = await import("node:fs/promises");
    await historical.exec(
      await readFile(
        new URL(
          "../../migrations/0066_creator_studio_access.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect(
      (
        await historical.query(
          "SELECT commission_bps FROM program_orders WHERE id=$1",
          [o],
        )
      ).rows,
    ).toEqual([{ commission_bps: 500 }]);
    expect(
      (
        await historical.query("SELECT amount FROM claim_program_payout($1)", [
          o,
        ])
      ).rows,
    ).toEqual([{ amount: 9215 }]);
  } finally {
    await historical.close();
  }
}, 30000);
it("preserves original comments while restricting trainer moderation and replies to owned posts", async () => {
  const post = (
    await as(
      trainer,
      "SELECT save_creator_post('Fixture community discussion','public') id",
    )
  )[0]!["id"];
  await q(
    "INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
    [member, "coach-" + trainer],
  );
  const comment = (
    await as(
      member,
      "INSERT INTO post_comments(post_id,author_id,author_name,text) VALUES($1,$2,'Member','A real fixture comment') RETURNING id",
      [post, member],
    )
  )[0]!["id"];
  await expect(
    as(other, "SELECT moderate_creator_comment($1,true,'Not my post')", [
      comment,
    ]),
  ).rejects.toThrow("owns this post");
  await as(
    trainer,
    "SELECT moderate_creator_comment($1,true,'Discussion moderation')",
    [comment],
  );
  expect(
    await as(member, "SELECT count(*)::int n FROM post_comments WHERE id=$1", [
      comment,
    ]),
  ).toEqual([{ n: 0 }]);
  expect(
    (await q("SELECT text FROM post_comments WHERE id=$1", [comment]))[0]![
      "text"
    ],
  ).toBe("A real fixture comment");
  await as(
    trainer,
    "SELECT moderate_creator_comment($1,false,'Restored after review')",
    [comment],
  );
  expect(
    await as(member, "SELECT count(*)::int n FROM post_comments WHERE id=$1", [
      comment,
    ]),
  ).toEqual([{ n: 1 }]);
  await as(
    trainer,
    "SELECT reply_creator_comment($1,'Thank you for sharing your experience.')",
    [comment],
  );
  expect(
    await as(
      member,
      "SELECT count(*)::int n FROM post_comments WHERE post_id=$1",
      [post],
    ),
  ).toEqual([{ n: 2 }]);
});
it("requires authorized Trybe membership for workout discussions and protects cross-trainer moderation", async () => {
  await expect(
    as(member, "SELECT save_workout_comment($1,'Before joining')", [video]),
  ).rejects.toThrow("Join");
  await q("INSERT INTO trybe_memberships(user_id,trybe_id) VALUES($1,$2)", [
    member,
    "coach-" + trainer,
  ]);
  const c = (
    await as(
      member,
      "SELECT save_workout_comment($1,'A real workout comment') id",
      [video],
    )
  )[0]!["id"];
  await expect(
    as(other, "SELECT moderate_workout_comment($1,true,'Not owned')", [c]),
  ).rejects.toThrow("owner");
  await as(trainer, "SELECT save_workout_comment($1,'Trainer reply',$2)", [
    video,
    c,
  ]);
  await as(
    trainer,
    "SELECT moderate_workout_comment($1,true,'Reviewed moderation')",
    [c],
  );
  expect(
    (await q("SELECT text,hidden FROM workout_comments WHERE id=$1", [c]))[0],
  ).toEqual({ text: "A real workout comment", hidden: true });
  expect(
    await as(other, "SELECT count(*)::int n FROM workout_comments"),
  ).toEqual([{ n: 0 }]);
});
it("counts exact/ranged length and combined category filters against actual approved supply", async () => {
  await q("UPDATE trainer_videos SET category='Strength' WHERE user_id=$1", [
    trainer,
  ]);
  await as(
    member,
    "SELECT record_discovery_demand('workouts','',p_length=>30,p_min_length=>15,p_categories=>ARRAY['Strength','Yoga'])",
  );
  const first = (await q("SELECT supply,topic FROM discovery_demand"))[0]!;
  expect(first["supply"]).toBe(5);
  await as(
    member,
    "SELECT record_discovery_demand('workouts','',p_length=>15,p_exact=>true,p_categories=>ARRAY['Strength','Yoga'])",
  );
  expect(
    await q("SELECT supply FROM discovery_demand ORDER BY supply"),
  ).toEqual([{ supply: 0 }, { supply: 5 }]);
});
it.each(["membership-first", "topup-first"] as const)(
  "reconciles overlapping class top-ups without token earnings or invented refund confirmation: %s",
  async (order) => {
    const id = await live();
    if (order === "membership-first") await paidPeriod();
    const args = {
      p_checkout_id: "cs_overlap",
      p_user_id: member,
      p_session_id: id,
      p_tokens: 1,
      p_gross_cents: 500,
      p_fee_cents: 45,
    };
    await q("SELECT settle_paid_checkout('tokens',$1,0)", [
      JSON.stringify(args),
    ]);
    if (order === "topup-first") await paidPeriod();
    await q("SELECT settle_paid_checkout('tokens',$1,0)", [
      JSON.stringify(args),
    ]);
    expect(
      await q("SELECT state FROM wallet_token_units WHERE lot_id='cs_overlap'"),
    ).toEqual([{ state: "held" }]);
    expect(
      await q(
        "SELECT refunded_cents FROM checkout_payment_state WHERE checkout_id='cs_overlap'",
      ),
    ).toEqual([{ refunded_cents: 0 }]);
    expect(
      await q(
        "SELECT reason,target_cents,completed_at FROM refund_jobs WHERE checkout_id='cs_overlap'",
      ),
    ).toEqual([
      {
        reason: "subscription_included_live",
        target_cents: 500,
        completed_at: null,
      },
    ]);
    await q("SELECT consume_attended_live_token($1,$2)", [member, id]);
    expect(await q("SELECT count(*)::int n FROM trainer_earnings")).toEqual([
      { n: 0 },
    ]);
    await q("SELECT apply_checkout_refund('cs_overlap',500,true)");
    expect(
      await q("SELECT state FROM wallet_token_units WHERE lot_id='cs_overlap'"),
    ).toEqual([{ state: "refunded" }]);
  },
);
it("enforces tier drafts, price floors and access independently of active offers", async () => {
  const benefits = {
    scheduledLives: true,
    memberOnlyLives: false,
    liveClassesPerMonth: 4,
    programAccess: "none",
    selectedProgramIds: [],
    memberVideos: false,
    earlyAccess: false,
    trybePosts: false,
    autoIncludeNewPrograms: false,
  };
  const save = (actor: string, tier: number, price: number, config: unknown) =>
    as(
      actor,
      "SELECT save_creator_tier_draft($1::smallint, 'Starter', '', $2, $3)",
      [tier, price, JSON.stringify(config)],
    );
  await expect(save(member, 1, 999, benefits)).rejects.toThrow(
    "Trainer sign-in required",
  );
  await expect(save(trainer, 4, 999, benefits)).rejects.toThrow(
    "Invalid membership tier",
  );
  await expect(save(trainer, 1, 998, benefits)).rejects.toThrow(
    "at least 999 cents",
  );
  await expect(
    save(trainer, 1, 999, { ...benefits, memberVideos: undefined }),
  ).rejects.toThrow("explicitly configured");
  await save(trainer, 1, 999, benefits);
  await save(trainer, 2, 500, {
    ...benefits,
    scheduledLives: false,
    liveClassesPerMonth: 0,
  });
  expect(
    await as(
      trainer,
      "SELECT tier_no,commission_bps FROM creator_tier_drafts ORDER BY tier_no",
    ),
  ).toEqual([
    { tier_no: 1, commission_bps: 2000 },
    { tier_no: 2, commission_bps: 1000 },
  ]);
  expect(await as(other, "SELECT tier_no FROM creator_tier_drafts")).toEqual(
    [],
  );
  expect(
    await q("SELECT trainer_id FROM creator_offers WHERE trainer_id=$1", [
      trainer,
    ]),
  ).toEqual([]);
});

const tierConfig = (limit: 0 | 4 | 8 | -1) => ({
  scheduledLives: limit !== 0,
  memberOnlyLives: limit === -1,
  liveClassesPerMonth: limit,
  programAccess: "none",
  selectedProgramIds: [],
  memberVideos: false,
  earlyAccess: false,
  trybePosts: false,
  autoIncludeNewPrograms: false,
});

async function draftTier(tier: number, price: number, limit: 0 | 4 | 8 | -1) {
  await as(
    trainer,
    "SELECT save_creator_tier_draft($1::smallint,'Tier fixture','',$2,$3)",
    [tier, price, JSON.stringify(tierConfig(limit))],
  );
}

async function publishTier(tier: number) {
  await as(trainer, "SELECT publish_creator_tier($1::smallint,true)", [tier]);
  return (
    await q(
      "SELECT revision FROM creator_published_tiers WHERE trainer_id=$1 AND tier_no=$2",
      [trainer, tier],
    )
  )[0]!["revision"];
}

async function tierPayment(buyer: string, tier: number, revision: unknown) {
  const [order] = await q(
    "SELECT id, price_cents, commission_bps FROM begin_creator_tier_order($1,$2,$3::smallint,$4)",
    [buyer, trainer, tier, revision],
  );
  const orderId = order!["id"];
  await q("SELECT attach_creator_subscription($1,$2,$3,$4,'active',false)", [
    orderId,
    `cs_${buyer}`,
    `sub_${buyer}`,
    `cus_${buyer}`,
  ]);
  const [receipt] = await q(
    "SELECT record_creator_invoice($1,$2,$3,$4,101,0,now()-interval '1 minute',now()+interval '1 month',now()) AS id",
    [orderId, `in_${buyer}`, `pi_${buyer}`, order!["price_cents"]],
  );
  return { order, receiptId: receipt!["id"] };
}

it("publishes three tiers, guards prices at publish and checkout, and freezes both fee splits", async () => {
  await q("SELECT approve_creator_terms($1,true,1000,'tier-approved')", [
    admin,
  ]);
  await draftTier(1, 999, 0);
  await draftTier(2, 1499, 4);
  await draftTier(3, 2999, -1);
  const standard = await publishTier(1);
  const liveTier = await publishTier(2);
  await publishTier(3);
  const catalog = await as(
    null,
    "SELECT creator_membership_tiers($1) AS tiers",
    [trainer],
  );
  expect(catalog[0]!["tiers"]).toMatchObject([
    { tierNo: 1 },
    { tierNo: 2 },
    { tierNo: 3 },
  ]);
  await as(admin, "SELECT update_creator_tier_policy(1500,1800,2999)");
  await expect(publishTier(2)).rejects.toThrow("current policy");
  await expect(
    q("SELECT begin_creator_tier_order($1,$2,2::smallint,$3)", [
      member,
      trainer,
      liveTier,
    ]),
  ).rejects.toThrow("price changed");
  await as(admin, "SELECT update_creator_tier_policy(999,1499,2999)");

  const first = await tierPayment(member, 1, standard);
  const second = await tierPayment(other, 2, liveTier);
  expect(first.order).toMatchObject({ commission_bps: 1000, price_cents: 999 });
  expect(second.order).toMatchObject({
    commission_bps: 2000,
    price_cents: 1499,
  });
  expect(
    await q("SELECT amount FROM claim_creator_payout($1)", [first.receiptId]),
  ).toEqual([{ amount: 808 }]);
  expect(
    await q("SELECT amount FROM claim_creator_payout($1)", [second.receiptId]),
  ).toEqual([{ amount: 1118 }]);
  await draftTier(2, 3199, 0);
  await as(admin, "SELECT configure_creator_prices(50,3000,2999)");
  await expect(publishTier(2)).rejects.toThrow("current policy");
  await as(admin, "SELECT configure_creator_prices(50,1000000,2999)");
  const replacement = await publishTier(2);
  expect(replacement).not.toEqual(liveTier);
  expect(
    await q("SELECT creator_order_offer_active($1,$2) AS active", [
      trainer,
      liveTier,
    ]),
  ).toEqual([{ active: true }]);
  expect(
    await q(
      "SELECT price_cents,commission_bps FROM creator_receipts WHERE id=$1",
      [second.receiptId],
    ),
  ).toEqual([{ price_cents: 1499, commission_bps: 2000 }]);
  expect(
    await q(
      "SELECT revision FROM begin_creator_tier_order($1,$2,2::smallint,$3)",
      [other, trainer, replacement],
    ),
  ).toEqual([{ revision: liveTier }]);
  await as(trainer, "SELECT publish_creator_tier(2::smallint,false)");
  expect(
    await q("SELECT creator_order_offer_active($1,$2) AS active", [
      trainer,
      liveTier,
    ]),
  ).toEqual([{ active: false }]);
  expect(
    await q("SELECT creator_has_access($1,$2) AS access", [other, trainer]),
  ).toEqual([{ access: true }]);
});

it("holds the last of 31 shared live slots and keeps reconnects idempotent", async () => {
  await q("SELECT approve_creator_terms($1,true,1000,'tier-approved')", [
    admin,
  ]);
  await draftTier(3, 2999, -1);
  await tierPayment(member, 3, await publishTier(3));
  const [scheduled, subscriber, blocked] = await q(
    `INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,session_type)
     SELECT $1,'Trainer','Cap fixture',now()+position*interval '1 minute',45,kind
     FROM unnest(ARRAY['scheduled','subscriber','scheduled']) WITH ORDINALITY AS rooms(kind,position) RETURNING id`,
    [trainer],
  );
  await q(
    `WITH added AS (
       INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes)
       SELECT $1,'Trainer','Past allocation',now()+(n+5)*interval '1 minute',45 FROM generate_series(1,30) n RETURNING id
     )
     INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,allowance_month,attended_at)
     SELECT id,$2,$1,(SELECT date_trunc('month',starts_at AT TIME ZONE 'America/Chicago')::date FROM live_sessions WHERE id=$3),now() FROM added`,
    [trainer, member, scheduled!["id"]],
  );
  const access = "SELECT admit_creator_live($1,$2) IS NOT NULL AS allowed";
  expect(await q(access, [member, scheduled!["id"]])).toEqual([
    { allowed: true },
  ]);
  expect(await q(access, [member, subscriber!["id"]])).toEqual([
    { allowed: false },
  ]);
  await q(
    "UPDATE subscriber_live_access SET hold_until=now()-interval '1 second' WHERE session_id=$1",
    [scheduled!["id"]],
  );
  expect(await q(access, [member, subscriber!["id"]])).toEqual([
    { allowed: true },
  ]);
  await q(
    "UPDATE subscriber_live_access SET hold_until=now()-interval '1 second' WHERE session_id=$1",
    [subscriber!["id"]],
  );
  await q("SELECT consume_attended_live_token($1,$2)", [
    member,
    scheduled!["id"],
  ]);
  await q("SELECT consume_attended_live_token($1,$2)", [
    member,
    scheduled!["id"],
  ]);
  expect(await q(access, [member, scheduled!["id"]])).toEqual([
    { allowed: true },
  ]);
  expect(await q(access, [member, blocked!["id"]])).toEqual([
    { allowed: false },
  ]);
  expect(
    await q(
      "SELECT count(*)::integer AS attended FROM subscriber_live_access WHERE user_id=$1 AND attended_at IS NOT NULL",
      [member],
    ),
  ).toEqual([{ attended: 31 }]);
  await expect(as(member, access, [member, blocked!["id"]])).rejects.toThrow(
    "permission denied",
  );
});

it("denies unpurchased live and content benefits and enforces the lower four-class tier", async () => {
  await q("SELECT approve_creator_terms($1,true,1000,'tier-approved')", [
    admin,
  ]);
  await draftTier(1, 999, 0);
  await draftTier(2, 999, 4);
  await tierPayment(member, 1, await publishTier(1));
  await tierPayment(other, 2, await publishTier(2));
  const [scheduled, subscriber] = await q(
    `INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes,session_type)
     SELECT $1,'Trainer','Selected benefit fixture',now()+position*interval '1 minute',45,kind
     FROM unnest(ARRAY['scheduled','subscriber']) WITH ORDINALITY AS rooms(kind,position) RETURNING id`,
    [trainer],
  );
  const access =
    "SELECT live_subscription_deadline($1,$2) IS NOT NULL AS allowed";
  expect(await q(access, [member, scheduled!["id"]])).toEqual([
    { allowed: false },
  ]);
  expect(await q(access, [other, subscriber!["id"]])).toEqual([
    { allowed: false },
  ]);
  expect(await q(access, [other, scheduled!["id"]])).toEqual([
    { allowed: true },
  ]);
  expect(
    await q(
      "SELECT creator_membership_benefit($1,$2,'trybePosts') AS posts, creator_membership_benefit($1,$2,'memberVideos') AS videos",
      [member, trainer],
    ),
  ).toEqual([{ posts: false, videos: false }]);
  await q(
    `WITH added AS (
       INSERT INTO live_sessions(trainer_id,trainer_name,title,starts_at,minutes)
       SELECT $1,'Trainer','Four allocations',now()+(n+5)*interval '1 minute',45 FROM generate_series(1,4) n RETURNING id
     )
     INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,allowance_month,attended_at)
     SELECT id,$2,$1,(SELECT date_trunc('month',starts_at AT TIME ZONE 'America/Chicago')::date FROM live_sessions WHERE id=$3),now() FROM added`,
    [trainer, other, scheduled!["id"]],
  );
  expect(await q(access, [other, scheduled!["id"]])).toEqual([
    { allowed: false },
  ]);
  await q(
    "UPDATE subscriber_live_access SET allowance_month=(allowance_month - interval '1 month')::date WHERE user_id=$1",
    [other],
  );
  expect(await q(access, [other, scheduled!["id"]])).toEqual([
    { allowed: true },
  ]);
});

it("exposes no-jumping only when the published workout is explicitly tagged", async () => {
  const read = () =>
    as(null, "SELECT discovery_focus_tags AS tags FROM public_workout_catalog WHERE id=$1", [video]);

  await q("UPDATE trainer_videos SET discovery_tags=ARRAY['low_impact'] WHERE id=$1", [video]);
  expect((await read())[0]?.["tags"]).not.toContain("no_jumping");

  await q("UPDATE trainer_videos SET discovery_tags=ARRAY['no_jumping'] WHERE id=$1", [video]);
  expect((await read())[0]?.["tags"]).toContain("no_jumping");
});

it("uses the approved trainer's explicit body area tags without inferring from workout text", async () => {
  const read = () =>
    as(null, "SELECT discovery_focus_tags AS tags FROM public_workout_catalog WHERE id=$1", [video]);
  await q("UPDATE trainer_videos SET title='Lower body fixture', discovery_tags=ARRAY[]::text[] WHERE id=$1", [video]);
  expect((await read())[0]?.["tags"]).not.toContain("body_lower");
  await q("UPDATE trainer_videos SET discovery_tags=ARRAY['body_upper'] WHERE id=$1", [video]);
  expect((await read())[0]?.["tags"]).toContain("body_upper");
  expect((await read())[0]?.["tags"]).not.toContain("body_lower");
});


it("distinguishes PDF, video and mixed listings without granting media access or revealing protected files",async()=>{
  const pdf=await program("free",false,"pdf",15);
  const mixed=await program("native",false,"mixed");
  const exclusive=await program("members",false,"video");
  expect(await as(null,"SELECT id,media_format,daily_minutes FROM search_program_directory(p_format=>'pdf',p_max_daily_minutes=>15)")).toEqual([{id:pdf.id,media_format:"pdf",daily_minutes:15}]);
  expect(await as(null,"SELECT id FROM search_program_directory(p_format=>'mixed',p_access=>'paid')")).toEqual([{id:mixed.id}]);
  expect(await as(null,"SELECT id FROM search_program_directory(p_format=>'video',p_access=>'members')")).toEqual([{id:exclusive.id}]);
  expect(await as(null,"SELECT id FROM search_program_directory(p_format=>'pdf',p_max_daily_minutes=>14)")).toEqual([]);
  const cards=await as(null,"SELECT * FROM search_program_directory()");
  expect(JSON.stringify(cards)).not.toContain(pdf.doc.downloads[0]);
  expect(JSON.stringify(cards)).not.toContain("bunny:");
  await expect(q("SELECT path FROM program_asset_access($1,$2,$3)",[member,pdf.edition,pdf.doc.downloads[0]])).rejects.toThrow(/access denied/i);
  await as(admin,"SELECT review_program_asset($1,'rejected')",[pdf.doc.downloads[0]]);
  expect(await as(null,"SELECT id FROM search_program_directory(p_format=>'pdf')")).toEqual([]);
});

it("restricts Spotlight workout drafts to currently discoverable owned content and allows safe cancellation after expiry",async()=>{
 const pkg=(await as(trainer,"SELECT id FROM spotlight_packages ORDER BY days"))[0]!["id"];
 const draft=(await as(trainer,"SELECT save_spotlight_draft_for_account($1,'workout',$2,$3,500,ARRAY['strength']) AS id",[trainer,video,pkg]))[0]!["id"];
 await expect(as(other,"SELECT save_spotlight_draft_for_account($1,'workout',$2,$3,500,ARRAY['strength'])",[trainer,video,pkg])).rejects.toThrow(/Expected trainer account/);
 await expect(as(trainer,"SELECT save_spotlight_draft_for_account($1,'workout',$2,$3,500,ARRAY['postpartum'])",[trainer,video,pkg])).rejects.toThrow(/eligible/);
 await expect(as(admin,"UPDATE spotlight_campaigns SET budget_cents=999 WHERE id=$1",[draft])).rejects.toThrow(/permission denied/);
 const revision=(await q("SELECT updated_at::text AS revision FROM spotlight_campaigns WHERE id=$1",[draft]))[0]!["revision"];
 await expect(as(admin,"UPDATE spotlight_campaigns SET admin_eligible=true WHERE id=$1",[draft])).rejects.toThrow(/permission denied/);
 expect(await as("service_role","UPDATE spotlight_campaigns SET admin_eligible=true WHERE id=$1 AND status='draft' AND updated_at=$2 RETURNING id",[draft,revision])).toEqual([{id:draft}]);
 const freshRevision=(await q("SELECT updated_at::text AS revision FROM spotlight_campaigns WHERE id=$1",[draft]))[0]!["revision"];
 const write="SELECT save_spotlight_draft_for_account($1,'workout',$2,$3,500,ARRAY['strength'],$4,$5,$6)";
 await expect(as(trainer,write,[trainer,video,pkg,draft,false,revision])).rejects.toThrow(/Draft changed/);
 await expect(as(trainer,write,[trainer,video,pkg,draft,true,revision])).rejects.toThrow(/Draft changed/);
 await expect(as(trainer,"SELECT save_spotlight_draft('workout',$1,$2,500,ARRAY['strength'],$3,true)",[video,pkg,draft])).rejects.toThrow(/permission denied/);
 expect(await q("SELECT status,admin_eligible FROM spotlight_campaigns WHERE id=$1",[draft])).toEqual([{status:"draft",admin_eligible:true}]);
 await q("UPDATE certifications SET expires=((now() AT TIME ZONE 'America/Chicago')::date-1)::text WHERE user_id=$1",[trainer]);
 await expect(as(trainer,write,[trainer,video,pkg,draft,false,freshRevision])).rejects.toThrow(/eligible/);
 await as(trainer,write,[trainer,video,pkg,draft,true,freshRevision]);
 expect(await q("SELECT status,admin_eligible FROM spotlight_campaigns WHERE id=$1",[draft])).toEqual([{status:"cancelled",admin_eligible:false}]);
 expect(await q("SELECT count(*)::int AS n FROM trainer_earnings")).toEqual([{n:0}]);
});

it("runs a fixture tier against the normal receipt and entitlement rules while public checkout and payouts stay closed", async () => {
  const fixture = "153e3852-7ce8-4581-a426-9bb82d4f4522";
  await draftTier(2, 1499, 4);
  const [prepared] = await as("service_role",`SELECT prepare_qa_membership_fixture($1,$2,$3,2::smallint,
    'cus_QAMembership',now()-interval '1 minute',now()+interval '45 minutes') revision`,[fixture,member,trainer]);
  const revision = prepared!["revision"];
  const args = [member, trainer, revision, fixture];
  const open = "SELECT id,qa_fixture_id,price_cents,commission_bps FROM begin_qa_creator_tier_order($1,$2,2::smallint,$3,$4)";
  await expect(as(member,open,args)).rejects.toThrow(/permission denied/);
  await expect(as("service_role",open,[other,...args.slice(1)])).rejects.toThrow(/fixture is closed/);
  await expect(as("service_role","SELECT begin_creator_tier_order($1,$2,2::smallint,$3)",args.slice(0,3)))
    .rejects.toThrow(/checkout disabled/);
  const result = await as("service_role",open,args);
  expect(result).toMatchObject([{ qa_fixture_id: fixture, price_cents: 1499, commission_bps: 2000 }]);
  expect(await as("service_role",open,args)).toEqual(result);
  const order = result[0]!["id"];
  const access = "SELECT creator_has_access($1,$2) AS access";
  await q("SELECT attach_creator_subscription($1,'cs_test_qa','sub_qa','cus_QAMembership','incomplete',false)", [order]);
  expect(await q(access,[member,trainer])).toEqual([{ access: false }]);
  await q(`SELECT record_creator_invoice($1,'in_qa_first','pi_qa_first',1499,101,0,
    now()-interval '31 days',now()-interval '1 day',now()-interval '31 days')`,[order]);
  const renewal = `SELECT record_creator_invoice($1,'in_qa_renewal','pi_qa_renewal',1499,101,0,
    now()-interval '1 day',now()+interval '29 days',now()-interval '1 day') AS id`;
  const [receipt] = await q(renewal,[order]);
  expect(await q(renewal,[order])).toEqual([receipt]);
  expect(await q(access,[member,trainer])).toEqual([{ access: true }]);
  expect(await q(access,[other,trainer])).toEqual([{ access: false }]);
  await q("SELECT attach_creator_subscription($1,'cs_test_qa','sub_qa','cus_QAMembership','past_due',true)",[order]);
  expect(await q(access,[member,trainer])).toEqual([{ access: true }]);
  expect(await q("SELECT amount FROM claim_creator_payout($1)",[receipt!["id"]])).toEqual([]);
  await q("SELECT adjust_creator_receipt($1,1499,'','open')",[receipt!["id"]]);
  expect(await q(access,[member,trainer])).toEqual([{ access: false }]);
  await q(`SELECT record_creator_invoice($1,'in_qa_future','pi_qa_future',1499,101,0,
    now()+interval '29 days',now()+interval '59 days',now()+interval '29 days')`,[order]);
  expect(await q(access,[member,trainer])).toEqual([{ access: false }]);
  const atClock = "SELECT qa_membership_access_at($1,$2,now()+interval '30 days') AS access";
  expect(await q(atClock,[order,member])).toEqual([{ access: true }]);
  expect(await q(atClock,[order,other])).toEqual([{ access: false }]);
  expect(await q("SELECT enabled FROM creator_commerce")).toEqual([{ enabled: false }]);
});
