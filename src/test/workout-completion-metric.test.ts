// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";
it("counts only opt-in current marks, suppresses small groups and rejects unauthorized trainer access", async () => {
  const db = await createTestDatabase();
  const trainer = "a1800000-0000-4000-8000-000000000021",
    admin = "a1800000-0000-4000-8000-000000000022";
  const members = Array.from(
    { length: 10 },
    (_, i) => "a1800000-0000-4000-8000-" + String(i + 30).padStart(12, "0"),
  );
  try {
    for (const id of [trainer, admin, ...members])
      await db.query(
        "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
        [
          id,
          id + "@fixture.invalid",
          JSON.stringify({
            requested_role: id === trainer ? "trainer" : "member",
            name: "Fixture",
          }),
        ],
      );
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [
      admin,
    ]);
    await db.query(
      "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",
      [trainer, admin],
    );
    const video = (
      await db.query<{ id: string }>(
        "INSERT INTO trainer_videos(user_id,title,path,minutes,review_status,access_scope) VALUES($1,'Fixture','fixture.mp4',10,'approved','public') RETURNING id",
        [trainer],
      )
    ).rows[0]!.id;
    const report =
      "SELECT creator_workout_completion_metric($1,(date_trunc('month',now() AT TIME ZONE 'UTC')-interval '1 month')::date) AS report";
    const backdate = () =>
      db.exec(
        "UPDATE workout_completion_metric_consent SET opted_in_at=(date_trunc('month',now() AT TIME ZONE 'UTC')-interval '1 month') AT TIME ZONE 'UTC'",
      );
    const share = "SELECT set_workout_completion_metric_consent($1,$2,$3)";
    for (const m of members)
      await db.query(
        "INSERT INTO member_workout_playback_progress(user_id,video_id,position_seconds,completed) VALUES($1,$2,600,true)",
        [m, video],
      );
    expect((await asUser(db, trainer, report, [trainer])).rows).toEqual([
      { report: { completions: null } },
    ]);
    await expect(
      asUser(db, members[0]!, share, [members[1], video, true]),
    ).rejects.toThrow(/Expected member/);
    for (const m of members) await asUser(db, m, share, [m, video, true]);
    expect((await asUser(db, trainer, report, [trainer])).rows).toEqual([
      { report: { completions: null } },
    ]);
    await backdate();
    expect((await asUser(db, trainer, report, [trainer])).rows).toEqual([
      { report: { completions: 10 } },
    ]);
    await expect(
      asUser(
        db,
        trainer,
        "SELECT creator_workout_completion_metric($1,date_trunc('month',now() AT TIME ZONE 'UTC')::date)",
        [trainer],
      ),
    ).rejects.toThrow(/closed UTC calendar month/);
    await expect(
      asUser(
        db,
        trainer,
        "SELECT creator_workout_completion_metric($1,'2020-01-02'::date)",
        [trainer],
      ),
    ).rejects.toThrow(/closed UTC calendar month/);
    expect(
      (
        await db.query(
          "SELECT to_regprocedure('public.creator_workout_completion_metric(uuid,timestamptz,timestamptz)') AS old",
        )
      ).rows,
    ).toEqual([{ old: null }]);
    await expect(asUser(db, admin, report, [trainer])).rejects.toThrow(
      /Trainer account required/,
    );
    await expect(
      asUser(db, trainer, "SELECT * FROM workout_completion_metric_consent"),
    ).rejects.toThrow(/permission denied/);
    await asUser(db, members[0]!, share, [members[0], video, false]);
    expect((await asUser(db, trainer, report, [trainer])).rows).toEqual([
      { report: { completions: null } },
    ]);
    await asUser(db, members[0]!, share, [members[0], video, true]);
    await backdate();
    await db.query(
      "DELETE FROM member_workout_playback_progress WHERE user_id=$1 AND video_id=$2",
      [members[0], video],
    );
    expect((await asUser(db, trainer, report, [trainer])).rows).toEqual([
      { report: { completions: null } },
    ]);
  } finally {
    await db.close();
  }
}, 60000);
