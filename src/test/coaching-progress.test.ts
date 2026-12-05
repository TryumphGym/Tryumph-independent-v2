// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const member = "10000000-0000-4000-8000-000000000001";
const trainer = "10000000-0000-4000-8000-000000000002";
const admin = "10000000-0000-4000-8000-000000000003";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, role] of [
    [member, "member"],
    [trainer, "trainer"],
    [admin, "member"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@test.invalid`,
        JSON.stringify({ requested_role: role, name: role }),
      ],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
    VALUES('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');
  `);
  await asUser(
    db,
    member,
    "INSERT INTO member_personal_goals(goal) VALUES ('Synthetic goal')",
  );
  await asUser(
    db,
    member,
    "INSERT INTO member_workout_log(id,title) VALUES ('10000000-0000-4000-8000-000000000004','Synthetic activity')",
  );
}, 30_000);
afterAll(async () => {
  await db?.close();
});

it("requires mutual acceptance and separate grants, audits successful reads, and revokes access", async () => {
  const accept = `SELECT accept_coaching_relationship('${member}')`;
  const goal = `SELECT read_coaching_progress('${member}','goal') AS progress`;
  const history = `SELECT read_coaching_progress('${member}','workout_history') AS progress`;
  const grant = (scope: string, enabled: boolean) =>
    `SELECT set_coaching_progress_permission('${trainer}','${scope}',${enabled})`;
  await expect(asUser(db, trainer, accept)).rejects.toThrow(
    "Pending coaching request",
  );
  await asUser(
    db,
    member,
    `SELECT request_coaching_relationship('${trainer}')`,
  );
  await expect(asUser(db, member, grant("goal", true))).rejects.toThrow(
    "Active coaching relationship",
  );
  await asUser(db, trainer, accept);
  await asUser(db, trainer, accept);
  await expect(asUser(db, trainer, goal)).rejects.toThrow("access denied");
  await asUser(db, member, grant("goal", true));
  expect((await asUser(db, trainer, goal)).rows).toEqual([
    { progress: { goal: "Synthetic goal" } },
  ]);
  await expect(asUser(db, trainer, history)).rejects.toThrow("access denied");
  await expect(asUser(db, admin, goal)).rejects.toThrow("access denied");
  expect(
    (await asUser(db, admin, "SELECT * FROM coaching_relationships")).rows,
  ).toEqual([]);
  expect(
    (await asUser(db, trainer, "SELECT * FROM member_personal_goals")).rows,
  ).toEqual([]);
  await asUser(db, member, grant("workout_history", true));
  expect((await asUser(db, trainer, history)).rows).toEqual([
    {
      progress: {
        workouts: [
          { title: "Synthetic activity", logged_at: expect.any(String) },
        ],
      },
    },
  ]);
  expect(
    (
      await asUser(
        db,
        member,
        "SELECT scope FROM coaching_progress_access_log ORDER BY scope",
      )
    ).rows,
  ).toEqual([{ scope: "goal" }, { scope: "workout_history" }]);
  for (const nonOwner of [trainer, admin]) {
    expect(
      (
        await asUser(
          db,
          nonOwner,
          "SELECT scope FROM coaching_progress_access_log",
        )
      ).rows,
    ).toEqual([]);
  }
  await asUser(db, member, grant("goal", false));
  await expect(asUser(db, trainer, goal)).rejects.toThrow("access denied");
  await asUser(db, trainer, `SELECT end_coaching_relationship('${member}')`);
  await expect(asUser(db, trainer, history)).rejects.toThrow("access denied");
  expect(
    (await asUser(db, member, "SELECT * FROM list_coaching_relationships()"))
      .rows,
  ).toEqual([]);
});

it("shares one journal scope at a time and clears it on revoke or relationship end", async () => {
  const entry = "10000000-0000-4000-8000-000000000009";
  await asUser(
    db,
    member,
    "SELECT save_member_progress_entry($1,'weight',current_date,'',65)",
    [entry],
  );
  await asUser(db, member, "SELECT request_coaching_relationship($1)", [
    trainer,
  ]);
  await asUser(db, trainer, "SELECT accept_coaching_relationship($1)", [
    member,
  ]);
  const read = (viewer: string, scope: string) =>
    asUser(db, viewer, "SELECT read_coaching_progress($1,$2) AS progress", [
      member,
      scope,
    ]);
  const grant = (enabled: boolean) =>
    asUser(
      db,
      member,
      "SELECT set_coaching_progress_permission($1,'weight',$2)",
      [trainer, enabled],
    );
  await expect(read(trainer, "weight")).rejects.toThrow("access denied");
  await grant(true);
  expect(
    (
      await asUser(
        db,
        trainer,
        "SELECT shared_scopes FROM list_coaching_permissions()",
      )
    ).rows,
  ).toEqual([{ shared_scopes: ["weight"] }]);
  expect((await read(trainer, "weight")).rows).toEqual([
    {
      progress: {
        entries: [
          {
            measured_on: expect.any(String),
            label: "",
            value: 65,
            repetitions: null,
            minutes: null,
          },
        ],
      },
    },
  ]);
  await expect(read(trainer, "body_measurement")).rejects.toThrow(
    "access denied",
  );
  await expect(read(admin, "weight")).rejects.toThrow("access denied");
  expect(
    (await asUser(db, trainer, "SELECT * FROM member_progress_entries")).rows,
  ).toEqual([]);
  expect(
    (
      await asUser(
        db,
        member,
        "SELECT scope FROM coaching_progress_access_log WHERE scope='weight'",
      )
    ).rows,
  ).toEqual([{ scope: "weight" }]);
  await grant(false);
  await expect(read(trainer, "weight")).rejects.toThrow("access denied");
  await grant(true);
  await asUser(db, member, "SELECT end_coaching_relationship($1)", [trainer]);
  await expect(read(trainer, "weight")).rejects.toThrow("access denied");
  expect(
    (await db.query("SELECT journal_scopes FROM coaching_relationships")).rows,
  ).toEqual([{ journal_scopes: [] }]);
});
