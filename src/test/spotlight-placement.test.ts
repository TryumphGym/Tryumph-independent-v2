// @vitest-environment node
import { expect, it } from "vitest";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const reviewer = "44444444-4444-4444-8444-444444444444";
const campaign = "99999999-9999-4999-8999-999999999999";

it("schedules reviewed content, limits offers, records idempotently, and revokes stale reviewed content", async () => {
  const db = await createTestDatabase("0193_spotlight_placement_delivery.sql");
  try {
    for (const [id, role] of [
      [trainer, "trainer"],
      [member, "member"],
      [outsider, "member"],
      [reviewer, "member"],
    ]) {
      await db.query(
        "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
        [
          id,
          `${id}@fixture.invalid`,
          { requested_role: role, name: `Fixture ${role}` },
        ],
      );
    }
    await db.exec(`
      INSERT INTO user_roles(user_id,role) VALUES('${reviewer}','admin');
      INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
        VALUES('${trainer}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${reviewer}');
      INSERT INTO spotlight_campaigns(id,trainer_id,target_type,target_id,package_id,budget_cents)
        SELECT '${campaign}','${trainer}','profile','${trainer}',id,500 FROM spotlight_packages WHERE days=3;
    `);
    const call = async <T>(sql: string, args: unknown[] = []) => {
      await db.exec("SET ROLE service_role");
      try {
        return (await db.query<{ value: T }>(sql, args)).rows[0]?.value;
      } finally {
        await db.exec("RESET ROLE");
      }
    };
    const issue = (user: string) =>
      call<{ id: string } | null>(
        "SELECT issue_spotlight_placement($1) value",
        [user],
      );
    const configure = async (limit = 1) => {
      const result = await db.query<{ reviewed: string }>(
        "SELECT updated_at::text AS reviewed FROM spotlight_campaigns WHERE id=$1",
        [campaign],
      );
      await call(
        "SELECT configure_spotlight_placement($1,$2,now()-interval '1 hour',now()+interval '1 hour',$3,true) value",
        [campaign, result.rows[0]?.reviewed, limit],
      );
    };
    await expect(configure()).rejects.toThrow("ineligible");
    await db.query(
      "UPDATE spotlight_campaigns SET admin_eligible=true WHERE id=$1",
      [campaign],
    );
    await configure();
    const first = await issue(member);
    expect(first).toMatchObject({
      title: "Fixture trainer",
      type: "profile",
      targetId: trainer,
    });
    expect(await issue(member)).toEqual(first);
    expect(await issue(outsider)).toBeNull();
    expect(await issue(trainer)).toBeNull();
    const record = (user: string, event: string) =>
      call("SELECT record_spotlight_delivery($1,$2,$3) value", [
        user,
        first?.id,
        event,
      ]);
    expect(await record(outsider, "click")).toBe(false);
    expect(await record(member, "impression")).toBe(false);
    await db.exec(
      "UPDATE spotlight_exposures SET issued_at=clock_timestamp()-interval '3 seconds'",
    );
    expect(await record(member, "impression")).toBe(true);
    expect(await record(member, "impression")).toBe(true);
    expect(await record(member, "click")).toBe(true);
    expect(await record(member, "click")).toBe(true);
    expect(await issue(member)).toBeNull();
    expect(
      await call("SELECT read_spotlight_placement($1,$2) value", [
        campaign,
        outsider,
      ]),
    ).toBeNull();
    expect(
      await call("SELECT read_spotlight_placement($1,$2) value", [
        campaign,
        trainer,
      ]),
    ).toMatchObject({ issued: 1, impressions: 1, clicks: 1, enabled: true });
    await db.query(
      "UPDATE spotlight_campaigns SET updated_at=now()+interval '1 second' WHERE id=$1",
      [campaign],
    );
    expect(await issue(outsider)).toBeNull();
    await configure(3);
    expect(await record(member, "click")).toBe(false);
    expect(await issue(member)).toBeNull();
    expect(await issue(outsider)).not.toBeNull();
    await db.exec(
      "UPDATE spotlight_exposures SET utc_day=(now() AT TIME ZONE 'UTC')::date-3",
    );
    await call("SELECT purge_discovery_demand() value");
    expect(
      (await db.query("SELECT count(*)::int AS total FROM spotlight_exposures"))
        .rows,
    ).toEqual([{ total: 0 }]);
    expect(
      await call("SELECT read_spotlight_placement($1,$2) value", [
        campaign,
        trainer,
      ]),
    ).toMatchObject({ issued: 2, impressions: 1, clicks: 1 });
    expect(
      (await db.query("SELECT count(*)::int AS total FROM trainer_earnings"))
        .rows,
    ).toEqual([{ total: 0 }]);
    const video = "55555555-5555-4555-8555-555555555555";
    await db.query(
      "INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status,access_scope) VALUES($1,$2,'Spotlight workout',$3,20,'approved','public')",
      [video, trainer, `bunny:123:${video}`],
    );
    await db.query(
      "UPDATE spotlight_campaigns SET target_type='workout',target_id=$1 WHERE id=$2",
      [video, campaign],
    );
    await configure(5);
    const workout = await issue(member);
    expect(workout).toMatchObject({
      title: "Spotlight workout",
      type: "workout",
      targetId: video,
    });
    await db.query(
      "UPDATE trainer_videos SET review_status='rejected' WHERE id=$1",
      [video],
    );
    expect(await issue(outsider)).toBeNull();
    expect(
      await call("SELECT record_spotlight_delivery($1,$2,'click') value", [
        member,
        workout?.id,
      ]),
    ).toBe(false);
    await db.exec("SET ROLE authenticated");
    await expect(
      db.query("SELECT issue_spotlight_placement($1)", [member]),
    ).rejects.toThrow("permission");
    await expect(db.query("SELECT * FROM spotlight_exposures")).rejects.toThrow(
      "permission",
    );
  } finally {
    await db.close();
  }
}, 90_000);
