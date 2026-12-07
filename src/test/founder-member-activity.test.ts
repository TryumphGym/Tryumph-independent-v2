// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const member = "01000000-0000-4000-8000-000000000001";
const admin = "01000000-0000-4000-8000-000000000015";
const snapshot =
  "SELECT public.founder_member_activity_snapshot($1) AS snapshot";
let db: PGlite;

async function ownerSnapshot(day: string) {
  await db.exec("SET ROLE service_role");
  try {
    return (await db.query<{ snapshot: unknown }>(snapshot, [day])).rows[0]
      ?.snapshot;
  } finally {
    await db.exec("RESET ROLE");
  }
}

beforeAll(async () => {
  db = await createTestDatabase("0130_zz.sql");
  await db.exec(`
    INSERT INTO auth.users(id, email)
    SELECT ('01000000-0000-4000-8000-0000000000' || lpad(i::text,2,'0'))::uuid,
      'founder-activity-' || i || '@fixture.invalid'
    FROM generate_series(1,16) i;

    UPDATE profiles SET created_at = CASE
      WHEN right(id::text,2) = '12' THEN '2030-05-01'::timestamptz
      WHEN right(id::text,2) = '13' THEN '2030-07-19'::timestamptz
      WHEN right(id::text,2) = '16' THEN '2030-07-21'::timestamptz
      ELSE '2030-06-20'::timestamptz
    END;
    UPDATE profiles SET role='trainer' WHERE right(id::text,2)='14';
    INSERT INTO user_roles(user_id, role) VALUES ('${admin}', 'admin');

    INSERT INTO account_activity_days(user_id, day, time_zone, created_at)
    SELECT id, '2030-06-25', 'UTC', '2030-06-25T12:00:00Z'
    FROM profiles WHERE right(id::text,2) BETWEEN '01' AND '10';
    INSERT INTO account_activity_days(user_id, day, time_zone, created_at)
    SELECT id, '2030-06-28', 'UTC', '2030-06-28T12:00:00Z'
    FROM profiles WHERE right(id::text,2) BETWEEN '01' AND '04' OR right(id::text,2)='11';
    INSERT INTO account_activity_days(user_id, day, time_zone, created_at)
    SELECT id, '2030-07-20', 'UTC', '2030-07-20T00:00:00Z'
    FROM profiles WHERE right(id::text,2) BETWEEN '12' AND '16';

    INSERT INTO account_activity_days(user_id, day, time_zone, created_at)
    SELECT id, '2030-07-19', 'America/Chicago', '2030-07-20T00:00:01Z'
    FROM profiles WHERE right(id::text,2)='12';
    INSERT INTO account_activity_days(user_id, day, time_zone, created_at)
    SELECT id, '2030-07-14', 'UTC', '2030-07-14T12:00:00Z'
    FROM profiles WHERE right(id::text,2)='11';
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("founder member activity", () => {
  it("deduplicates current-member visits, excludes other roles, and uses mature UTC cohorts", async () => {
    expect(await ownerSnapshot("2030-07-20")).toEqual({
      registeredMembers: 13,
      dailyActiveMembers: 2,
      weeklyActiveMembers: 3,
      monthlyActiveMembers: 13,
      cohortStart: "2030-06-07",
      cohortEnd: "2030-07-06",
      cohort: { signups: 11, activated: 10, returned: 4 },
    });
  });

  it("distinguishes real zero activity from a suppressed small cohort", async () => {
    expect(await ownerSnapshot("2030-10-20")).toMatchObject({
      registeredMembers: 14,
      dailyActiveMembers: 0,
      weeklyActiveMembers: 0,
      monthlyActiveMembers: 0,
      cohort: null,
    });
  });

  it("denies direct access to members, ordinary admins, and anonymous callers", async () => {
    await expect(asUser(db, member, snapshot, ["2030-07-20"])).rejects.toThrow(
      /permission denied/i,
    );
    await expect(asUser(db, admin, snapshot, ["2030-07-20"])).rejects.toThrow(
      /permission denied/i,
    );
    await db.exec("SET ROLE anon");
    try {
      await expect(db.query(snapshot, ["2030-07-20"])).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});
