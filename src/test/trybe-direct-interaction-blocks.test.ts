// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("denies new Trybe comments and reactions in both block directions", async () => {
  const db = await createTestDatabase();
  const author = "a1840000-0000-4000-8000-000000000001";
  const member = "a1840000-0000-4000-8000-000000000002";
  const reader = "a1840000-0000-4000-8000-000000000003";
  const post = "a1840000-0000-4000-8000-000000000004";
  const group = "qa-interaction-block";
  try {
    for (const id of [author, member, reader])
      await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
        id,
        `${id}@fixture.invalid`,
      ]);
    await db.query(
      "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES($1,'Synthetic group',$2,'invitation')",
      [group, author],
    );
    await db.query(
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES($1,$2),($1,$3)",
      [group, member, reader],
    );
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [author]);
    await db.query(
      "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES($1,'CPR/AED',(current_date+365)::text,'verified',now(),$2)",
      [author, reader],
    );
    await asUser(
      db,
      author,
      "INSERT INTO posts(id,author_id,author_name,trybe,text,kind,visibility) VALUES($1,$2,'Owner',$3,'Fixture','Goal','private')",
      [post, author, group],
    );
    const comment = (actor: string) =>
      asUser(
        db,
        actor,
        "INSERT INTO post_comments(post_id,author_id,author_name,text) VALUES($1,$2,'Member','Fixture comment')",
        [post, actor],
      );
    const react = (actor: string) =>
      asUser(
        db,
        actor,
        "INSERT INTO post_likes(post_id,user_id) VALUES($1,$2)",
        [post, actor],
      );
    await comment(member);
    const first = (
      await db.query<{ id: string }>(
        "SELECT id FROM post_comments WHERE post_id=$1",
        [post],
      )
    ).rows[0]!;
    const reply = () =>
      asUser(db, author, "SELECT reply_creator_comment($1,'Fixture reply')", [
        first.id,
      ]);
    for (const [from, to] of [
      [author, member],
      [member, author],
    ]) {
      await db.query(
        "INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",
        [from, to],
      );
      await expect(comment(member)).rejects.toThrow(/row-level security/);
      await expect(react(member)).rejects.toThrow(/row-level security/);
      await expect(reply()).rejects.toThrow(/interaction is unavailable/);
      await db.query(
        "DELETE FROM message_controls WHERE user_id=$1 AND other_id=$2",
        [from, to],
      );
    }
    await comment(reader);
    await react(reader);
    await comment(member);
    await react(member);
    await reply();
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM post_comments WHERE post_id=$1",
          [post],
        )
      ).rows,
    ).toEqual([{ count: 4 }]);
  } finally {
    await db.close();
  }
}, 60_000);
