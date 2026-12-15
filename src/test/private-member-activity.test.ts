// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const owner = "10000000-0000-4000-8000-000000000001";
const partner = "10000000-0000-4000-8000-000000000002";
const admin = "10000000-0000-4000-8000-000000000003";
const entry = "10000000-0000-4000-8000-000000000004";
const otherEntry = "10000000-0000-4000-8000-000000000005";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const user of [owner, partner, admin]) {
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,$2)", [
      user,
      `${user}@test.invalid`,
    ]);
  }
  await db.query(
    "INSERT INTO public.user_roles(user_id,role) VALUES ($1,'admin')",
    [admin],
  );
  await asUser(
    db,
    owner,
    "INSERT INTO member_personal_goals(goal) VALUES ('Build strength')",
  );
  await asUser(
    db,
    owner,
    `INSERT INTO member_workout_log(id,title) VALUES ('${entry}', 'Walk')`,
  );
}, 30_000);
afterAll(async () => {
  await db?.close();
});

it("keeps goals and workout rows visible only to their owner", async () => {
  for (const user of [partner, admin]) {
    expect(
      (await asUser(db, user, "SELECT goal FROM member_personal_goals")).rows,
    ).toEqual([]);
    expect(
      (await asUser(db, user, "SELECT title FROM member_workout_log")).rows,
    ).toEqual([]);
  }
  expect(
    (await asUser(db, owner, "SELECT goal FROM member_personal_goals")).rows,
  ).toEqual([{ goal: "Build strength" }]);
});

it("preserves independently appended entries and makes retries idempotent", async () => {
  await asUser(
    db,
    owner,
    `INSERT INTO member_workout_log(id,title) VALUES ('${otherEntry}', 'Yoga')`,
  );
  await asUser(
    db,
    owner,
    `
    INSERT INTO member_workout_log(id,title) VALUES ('${entry}', 'Walk')
    ON CONFLICT (user_id,id) DO NOTHING
  `,
  );
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT title FROM member_workout_log ORDER BY title",
      )
    ).rows,
  ).toEqual([{ title: "Walk" }, { title: "Yoga" }]);
  expect(
    (await asUser(db, owner, "SELECT day FROM account_activity_days")).rows,
  ).toEqual([]);
});

it("denies unauthenticated reads, cross-account writes and client-managed timestamps", async () => {
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('anon', 'public.member_workout_log', 'SELECT') AS allowed",
      )
    ).rows,
  ).toEqual([{ allowed: false }]);
  await expect(
    asUser(
      db,
      partner,
      `INSERT INTO member_workout_log(user_id,id,title) VALUES ('${owner}', '${otherEntry}', 'Walk')`,
    ),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(
      db,
      partner,
      `INSERT INTO member_personal_goals(user_id,goal) VALUES ('${owner}', 'Other goal')`,
    ),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(
      db,
      owner,
      `INSERT INTO member_workout_log(id,title,logged_at) VALUES ('${otherEntry}', 'Walk', now())`,
    ),
  ).rejects.toThrow("permission denied");
});

it("lets a member manage multiple goals and enforces owner-only writes and reads", async () => {
  await asUser(
    db,
    owner,
    "INSERT INTO member_fitness_goals(id,title) VALUES ($1,'Walk with family'),($2,'Build strength')",
    [entry, otherEntry],
  );
  await asUser(
    db,
    owner,
    "INSERT INTO member_fitness_goals(id,title) VALUES ($1,'Retry') ON CONFLICT (user_id,id) DO NOTHING",
    [entry],
  );
  await asUser(
    db,
    owner,
    "UPDATE member_fitness_goals SET title='Daily walk',completed=true WHERE id=$1",
    [entry],
  );
  for (const user of [partner, admin]) {
    expect(
      (await asUser(db, user, "SELECT * FROM member_fitness_goals")).rows,
    ).toEqual([]);
    expect(
      (await asUser(db, user, "DELETE FROM member_fitness_goals RETURNING id"))
        .rows,
    ).toEqual([]);
    await expect(
      asUser(
        db,
        user,
        "INSERT INTO member_fitness_goals(user_id,id,title) VALUES ($1,$2,'Other account')",
        [owner, entry],
      ),
    ).rejects.toThrow(/row-level security/);
  }
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT title,completed FROM member_fitness_goals ORDER BY id",
      )
    ).rows,
  ).toEqual([
    { title: "Daily walk", completed: true },
    { title: "Build strength", completed: false },
  ]);
  await asUser(
    db,
    owner,
    "UPDATE member_fitness_goals SET completed=false WHERE id=$1",
    [entry],
  );
  await asUser(db, owner, "DELETE FROM member_fitness_goals WHERE id=$1", [
    otherEntry,
  ]);
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT title,completed FROM member_fitness_goals",
      )
    ).rows,
  ).toEqual([{ title: "Daily walk", completed: false }]);
});

it("keeps metric assignments owner-scoped and rejects unrecognized metrics", async () => {
  await asUser(
    db,
    owner,
    "UPDATE member_fitness_goals SET metrics=ARRAY['strength','energy']",
  );
  expect(
    (
      await asUser(
        db,
        partner,
        "UPDATE member_fitness_goals SET metrics=ARRAY['weight'] RETURNING id",
      )
    ).rows,
  ).toEqual([]);
  await expect(
    asUser(
      db,
      owner,
      "UPDATE member_fitness_goals SET metrics=ARRAY['unrecognized']",
    ),
  ).rejects.toThrow(/member_fitness_goal_metrics_valid/);
  expect(
    (await asUser(db, owner, "SELECT metrics FROM member_fitness_goals")).rows,
  ).toEqual([{ metrics: ["strength", "energy"] }]);
});

it("keeps goal-linked journal entries isolated, validates metrics and retains entries after goal deletion", async () => {
  const goalId = "10000000-0000-4000-8000-000000000031";
  const secondGoal = "10000000-0000-4000-8000-000000000032";
  const progressId = "10000000-0000-4000-8000-000000000033";
  await asUser(
    db,
    owner,
    "INSERT INTO member_fitness_goals(id,title,metrics) VALUES($1,'Everyday energy',ARRAY['energy']),($2,'Other goal',ARRAY['energy'])",
    [goalId, secondGoal],
  );
  const save =
    "SELECT save_member_goal_progress_entry($1,$2,$3,current_date,p_value=>$4)";
  await expect(
    asUser(db, partner, save, [goalId, progressId, "energy", 3]),
  ).rejects.toThrow(/Goal or progress type unavailable/);
  await expect(
    asUser(db, owner, save, [goalId, progressId, "weight", 30]),
  ).rejects.toThrow(/Goal or progress type unavailable/);
  await asUser(db, owner, save, [goalId, progressId, "energy", 3]);
  await asUser(db, owner, save, [goalId, progressId, "energy", 4]);
  await expect(
    asUser(db, owner, save, [secondGoal, progressId, "energy", 5]),
  ).rejects.toThrow(/different journal/);
  await expect(
    asUser(
      db,
      owner,
      "SELECT save_member_progress_entry($1,'energy',current_date,p_value=>5)",
      [progressId],
    ),
  ).rejects.toThrow(/different journal/);
  const read = "SELECT value,goal_id FROM member_progress_entries WHERE id=$1";
  expect((await asUser(db, owner, read, [progressId])).rows).toEqual([
    { value: "4.000", goal_id: goalId },
  ]);
  expect((await asUser(db, partner, read, [progressId])).rows).toEqual([]);
  const milestoneId = "10000000-0000-4000-8000-000000000034";
  const addMilestone =
    "INSERT INTO member_goal_milestones(user_id,goal_id,id,title) VALUES ($1,$2,$3,'First basket of groceries')";
  await asUser(db, owner, addMilestone, [owner, goalId, milestoneId]);
  await expect(
    asUser(db, partner, addMilestone, [owner, goalId, milestoneId]),
  ).rejects.toThrow(/row-level security/);
  await expect(
    asUser(db, partner, addMilestone, [partner, goalId, milestoneId]),
  ).rejects.toThrow(/foreign key/);
  const changeMilestone =
    "UPDATE member_goal_milestones SET completed=true WHERE id=$1 RETURNING completed";
  expect(
    (await asUser(db, partner, changeMilestone, [milestoneId])).rows,
  ).toEqual([]);
  expect(
    (await asUser(db, owner, changeMilestone, [milestoneId])).rows,
  ).toEqual([{ completed: true }]);
  expect(
    (await asUser(db, admin, "SELECT id FROM member_goal_milestones")).rows,
  ).toEqual([]);
  const exported = await asUser(
    db,
    owner,
    "SELECT export_my_fitness_data($1) AS data",
    [owner],
  );
  expect(exported.rows).toEqual([
    {
      data: expect.objectContaining({
        milestones: [
          expect.objectContaining({
            id: milestoneId,
            goal_id: goalId,
            completed: true,
          }),
        ],
        progress: expect.arrayContaining([
          expect.objectContaining({ id: progressId, goal_id: goalId }),
        ]),
      }),
    },
  ]);
  await asUser(
    db,
    owner,
    "DELETE FROM member_fitness_goals WHERE id IN ($1,$2)",
    [goalId, secondGoal],
  );
  expect((await asUser(db, owner, read, [progressId])).rows).toEqual([
    { value: "4.000", goal_id: null },
  ]);
  expect(
    (
      await asUser(
        db,
        owner,
        "SELECT id FROM member_goal_milestones WHERE id=$1",
        [milestoneId],
      )
    ).rows,
  ).toEqual([]);
  await asUser(db, owner, "SELECT delete_member_progress_entry($1)", [
    progressId,
  ]);
});

it("keeps dated core observations owner-only, bounds measurements and supports deletion", async () => {
  const insert =
    "INSERT INTO member_core_observations(user_id,id,observed_on,method,above_cm,notes) VALUES ($1,$2,current_date,'Self-reported', $3,'Private observation')";
  await asUser(db, owner, insert, [owner, entry, 1.25]);
  await expect(
    asUser(db, partner, insert, [owner, otherEntry, 2]),
  ).rejects.toThrow(/row-level security/);
  await expect(
    asUser(db, owner, insert, [owner, otherEntry, -1]),
  ).rejects.toThrow(/above_cm_check/);
  for (const user of [partner, admin]) {
    expect(
      (await asUser(db, user, "SELECT * FROM member_core_observations")).rows,
    ).toEqual([]);
    expect(
      (
        await asUser(
          db,
          user,
          "DELETE FROM member_core_observations RETURNING id",
        )
      ).rows,
    ).toEqual([]);
  }
  expect(
    (await asUser(db, owner, "SELECT notes FROM member_core_observations"))
      .rows,
  ).toEqual([{ notes: "Private observation" }]);
  await asUser(db, owner, "DELETE FROM member_core_observations WHERE id=$1", [
    entry,
  ]);
  expect(
    (await asUser(db, owner, "SELECT * FROM member_core_observations")).rows,
  ).toEqual([]);
});

it("keeps separately entered core observations optional, bounded and private in export", async () => {
  const fields = {
    symptoms_discomfort: "Comfort changed during daily activity",
    strength_stability: "Noticed changes in stability",
    doming_coning: "Noticed doming",
    breathing_exercise_progress: "Recorded breathing practice",
    healthcare_professional_notes: "Voluntarily transcribed personal notes",
  };
  const keys = Object.keys(fields).join(", ");
  await asUser(
    db,
    owner,
    `INSERT INTO member_core_observations(user_id,id,observed_on,method,${keys})
     VALUES ($1,$2,current_date,'Self-reported',$3,$4,$5,$6,$7)`,
    [owner, entry, ...Object.values(fields)],
  );
  const exported = await asUser(
    db,
    owner,
    "SELECT export_my_fitness_data($1) AS data",
    [owner],
  );
  expect(exported.rows).toEqual([
    {
      data: expect.objectContaining({
        core_observations: [expect.objectContaining(fields)],
      }),
    },
  ]);
  expect(
    (await asUser(db, admin, `SELECT ${keys} FROM member_core_observations`))
      .rows,
  ).toEqual([]);
  await expect(
    asUser(
      db,
      owner,
      "INSERT INTO member_core_observations(user_id,id,observed_on,method,healthcare_professional_notes) VALUES ($1,$2,current_date,'Self-reported',repeat('a',1201))",
      [owner, otherEntry],
    ),
  ).rejects.toThrow(/healthcare_professional_notes/);
  await asUser(db, owner, "DELETE FROM member_core_observations WHERE id=$1", [
    entry,
  ]);
});

it("denies direct private photo Storage access to the owner and ordinary admin", async () => {
  const key = `${owner}/2026-12-05_front_10000000-0000-4000-8000-000000000007.webp`;
  await db.query(
    "INSERT INTO storage.objects(bucket_id,name) VALUES ('member-progress-photos',$1)",
    [key],
  );
  for (const user of [owner, partner, admin]) {
    expect(
      (
        await asUser(
          db,
          user,
          "SELECT name FROM storage.objects WHERE bucket_id='member-progress-photos'",
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await asUser(
          db,
          user,
          "DELETE FROM storage.objects WHERE bucket_id='member-progress-photos' RETURNING name",
        )
      ).rows,
    ).toEqual([]);
  }
  expect(
    (
      await db.query(
        "SELECT name FROM storage.objects WHERE bucket_id='member-progress-photos'",
      )
    ).rows,
  ).toEqual([{ name: key }]);
});

it("exports selected fitness records for the authenticated member only", async () => {
  const openExport = (actor: string, requested: string) =>
    asUser(db, actor, "SELECT export_my_fitness_data($1) AS data", [requested]);
  const result = (await openExport(owner, owner)).rows[0];
  expect(result).toMatchObject({
    data: {
      format_version: 2,
      current_goal: "Build strength",
      goals: [{ title: "Daily walk", metrics: ["strength", "energy"] }],
      workout_log: expect.arrayContaining([
        expect.objectContaining({
          id: entry,
          title: "Walk",
          logged_at: expect.any(String),
          activity_on: null,
        }),
      ]),
    },
  });
  await expect(openExport(partner, owner)).rejects.toThrow(
    "Member account access required",
  );
  await expect(openExport(admin, owner)).rejects.toThrow(
    "Member account access required",
  );
  expect((await openExport(partner, partner)).rows[0]).toMatchObject({
    data: {
      goals: [],
      workout_log: [],
      progress: [],
      core_observations: [],
    },
  });
});

it("keeps manual workout details and mutations owner-only", async () => {
  const id = "18e907c5-8167-484c-897d-7f254664a7ef";
  await asUser(
    db,
    owner,
    `INSERT INTO member_workout_log(id,title,activity_on,duration_minutes,intensity,notes)
      VALUES ('${id}','Synthetic session','2026-11-29',25,'moderate','Private synthetic note')`,
  );
  const edit =
    "UPDATE member_workout_log SET duration_minutes=$2 WHERE id=$1 RETURNING duration_minutes";
  expect((await asUser(db, partner, edit, [id, 10])).rows).toEqual([]);
  expect((await asUser(db, owner, edit, [id, 30])).rows).toEqual([
    { duration_minutes: 30 },
  ]);
  await expect(asUser(db, owner, edit, [id, 0])).rejects.toThrow(
    /check constraint/,
  );
  const exported = (
    await asUser(db, owner, "SELECT export_my_fitness_data($1) data", [owner])
  ).rows;
  expect(exported).toMatchObject([
    {
      data: {
        workout_log: expect.arrayContaining([
          expect.objectContaining({
            id,
            duration_minutes: 30,
            notes: "Private synthetic note",
          }),
        ]),
      },
    },
  ]);
  const remove = "DELETE FROM member_workout_log WHERE id=$1 RETURNING id";
  expect((await asUser(db, partner, remove, [id])).rows).toEqual([]);
  expect((await asUser(db, owner, remove, [id])).rows).toEqual([{ id }]);
});

it("counts only completed-date manual workouts while preserving owner isolation", async () => {
  const query = "SELECT * FROM my_manual_workout_summary()";
  const prior = (await asUser(db, owner, query)).rows[0] as {
    week_workouts: number;
    month_workouts: number;
    lifetime_workouts: number;
  };
  await asUser(
    db,
    owner,
    `
    INSERT INTO member_workout_log(id,title,activity_on) SELECT gen_random_uuid(),title,(now() AT TIME ZONE 'UTC')::date + day_offset
    FROM (VALUES ('Summary this week',-2),('Summary this month',-15),('Summary older',-45),('Summary future',5)) entries(title,day_offset)
  `,
  );
  expect((await asUser(db, owner, query)).rows).toEqual([
    {
      week_workouts: prior.week_workouts + 1,
      month_workouts: prior.month_workouts + 2,
      lifetime_workouts: prior.lifetime_workouts + 3,
    },
  ]);
  const bound = "SELECT * FROM manual_workout_summary_for_account($1)";
  expect((await asUser(db, owner, bound, [owner])).rows).toEqual((await asUser(db, owner, query)).rows);
  await expect(asUser(db, owner, bound, [partner])).rejects.toThrow(/Expected member account/);
  await expect(asUser(db, partner, bound, [owner])).rejects.toThrow(/Expected member account/);
  await expect(asUser(db, admin, bound, [owner])).rejects.toThrow(/Expected member account/);
  for (const actor of [partner, admin]) {
    expect((await asUser(db, actor, query)).rows).toEqual([
      {
        week_workouts: 0,
        month_workouts: 0,
        lifetime_workouts: 0,
      },
    ]);
  }
});
