// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("restricts thumbnail publication to an owned, independently reviewed image on a discoverable workout", async () => {
  const db = await createTestDatabase("0197_reviewed_workout_thumbnails.sql");
  const trainer = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const admin = "33333333-3333-4333-8333-333333333333";
  const video = "44444444-4444-4444-8444-444444444444";
  const image = "55555555-5555-4555-8555-555555555555";
  try {
    for (const [id, role] of [
      [trainer, "trainer"],
      [other, "trainer"],
      [admin, "member"],
    ]) {
      await db.query(
        "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
        [
          id,
          `${id}@fixture.invalid`,
          { requested_role: role, name: "Fixture" },
        ],
      );
    }
    await db.exec(`
      INSERT INTO user_roles(user_id,role) VALUES('${admin}','admin');
      INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
        VALUES('${trainer}','CPR/AED',((now() AT TIME ZONE 'America/Chicago')::date+365)::text,'verified',now(),'${admin}');
      INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status,access_scope)
        VALUES('${video}','${trainer}','Workout','fixture.mp4',20,'approved','public');
      INSERT INTO program_images(id,trainer_id,object_path) VALUES('${image}','${trainer}','${trainer}/fixture.png');
    `);
    const set = (id: string, choice: string | null) =>
      asUser(db, id, "SELECT set_workout_thumbnail($1,$2,$3)", [
        trainer,
        video,
        choice,
      ]);
    const path = async () =>
      (
        await db.query<{ value: string | null }>(
          "SELECT public_workout_thumbnail_path($1) AS value",
          [video],
        )
      ).rows[0]?.value;
    await expect(set(trainer, image)).rejects.toThrow("Independently approved");
    await asUser(db, admin, "SELECT review_program_image($1,'approved')", [
      image,
    ]);
    await expect(set(other, image)).rejects.toThrow("Workout owner required");
    await set(trainer, image);
    expect(await path()).toBe(`${trainer}/fixture.png`);
    await expect(
      asUser(db, other, "SELECT public_workout_thumbnail_path($1)", [video]),
    ).rejects.toThrow("permission denied");
    expect(
      (await asUser(db, other, "SELECT * FROM workout_thumbnails")).rows,
    ).toEqual([]);
    await db.query(
      "UPDATE trainer_videos SET review_status='rejected' WHERE id=$1",
      [video],
    );
    expect(await path()).toBeNull();
    await db.query(
      "UPDATE trainer_videos SET review_status='approved' WHERE id=$1",
      [video],
    );
    await asUser(db, admin, "SELECT review_program_image($1,'rejected')", [
      image,
    ]);
    expect(await path()).toBeNull();
    await set(trainer, null);
    expect(
      (await asUser(db, trainer, "SELECT * FROM workout_thumbnails")).rows,
    ).toEqual([]);
  } finally {
    await db.close();
  }
}, 90_000);
