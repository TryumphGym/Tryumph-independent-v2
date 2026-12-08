// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("counts only recent owned public playback and keeps the complete-day trainer cohort private", async () => {
  const db = await createTestDatabase("0183_zz.sql");
  try {
    const trainer = "a8300000-0000-4000-8000-000000000001";
    const other = "a8300000-0000-4000-8000-000000000002";
    const member = "a8300000-0000-4000-8000-000000000010";
    const wrongOwner = "a8300000-0000-4000-8000-000000000011";
    const video = "a8310000-0000-4000-8000-000000000001";
    const privateVideo = "a8310000-0000-4000-8000-000000000002";
    const report =
      "SELECT creator_public_workout_search_starts(30)::int AS starts";
    const record = "SELECT record_public_workout_search_start($1)";
    await db.query(
      `INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
        ($1,'trainer@fixture.invalid','{"requested_role":"trainer"}'),
        ($2,'other@fixture.invalid','{"requested_role":"trainer"}'),
        ($3,'member@fixture.invalid','{}'),($4,'other-member@fixture.invalid','{}')`,
      [trainer, other, member, wrongOwner],
    );
    await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)", [
      trainer,
      other,
    ]);
    await db.query(
      "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',(current_date+365)::text,'verified',now(),$3),($2,'CPR/AED',(current_date+365)::text,'verified',now(),$3)",
      [trainer, other, wrongOwner],
    );
    await db.query(
      "INSERT INTO video_uploads(guid,user_id,library_id,access_scope) VALUES ($1,$2,'999','program')",
      [privateVideo, trainer],
    );
    await db.query(
      "INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status,access_scope) VALUES ($1,$3,'Public','fixture.mp4',12,'approved','public'),($2,$3,'Private','bunny:999:'||$2::uuid::text,12,'approved','program')",
      [video, privateVideo, trainer],
    );
    const playback = (
      await asUser(db, member, "SELECT start_creator_playback($1) AS id", [
        video,
      ])
    ).rows[0] as { id: string };
    await asUser(db, wrongOwner, record, [playback.id]);
    await asUser(db, member, record, [playback.id]);
    await asUser(db, member, record, [playback.id]);
    const privatePlayback = (
      await db.query<{ id: string }>(
        "INSERT INTO creator_playbacks(user_id,trainer_id,video_id) VALUES ($1,$2,$3) RETURNING id",
        [member, trainer, privateVideo],
      )
    ).rows[0]!;
    await asUser(db, member, record, [privatePlayback.id]);
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS rows FROM public_workout_search_starts",
        )
      ).rows,
    ).toEqual([{ rows: 1 }]);
    expect((await asUser(db, trainer, report)).rows).toEqual([
      { starts: null },
    ]);
    await expect(asUser(db, member, report)).rejects.toThrow(
      /Verified trainer/,
    );
    await expect(
      asUser(db, trainer, "SELECT * FROM public_workout_search_starts"),
    ).rejects.toThrow(/permission denied/);

    await db.query(
      `INSERT INTO public_workout_search_starts(trainer_id,day,member_key)
        SELECT $1, (now() AT TIME ZONE 'UTC')::date-1, 'fixture-member-'||i FROM generate_series(1,23) AS i`,
      [trainer],
    );
    expect((await asUser(db, trainer, report)).rows).toEqual([{ starts: 20 }]);
    expect((await asUser(db, other, report)).rows).toEqual([{ starts: null }]);
  } finally {
    await db.close();
  }
}, 60_000);
