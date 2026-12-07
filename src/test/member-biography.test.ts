// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const owner = "a1260000-0000-4000-8000-000000000001";
const friend = "a1260000-0000-4000-8000-000000000002";
const stranger = "a1260000-0000-4000-8000-000000000003";
const trainer = "a1260000-0000-4000-8000-000000000004";

it("defaults to private, shares with accepted friends only, and supports immediate revocation and removal", async () => {
  const db = await createTestDatabase("0124_zz.sql");
  try {
    await db.query(
      `INSERT INTO auth.users(id,email) VALUES ($1,'owner@fixture.invalid'),($2,'friend@fixture.invalid'),
       ($3,'stranger@fixture.invalid'),($4,'trainer@fixture.invalid')`,
      [owner, friend, stranger, trainer],
    );
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [trainer]);
    await db.query(
      `INSERT INTO friendships(user_id,friend_id,friend_name) VALUES
       ($1,$2,'Friend'),($2,$1,'Owner'),($3,$1,'Owner')`,
      [owner, friend, stranger],
    );
    const read = async (actor: string) =>
      (
        await asUser(db, actor, "SELECT read_member_biography($1) AS bio", [
          owner,
        ])
      ).rows[0];
    const save = (actor: string, text: string, shared: boolean | null) =>
      asUser(db, actor, "SELECT save_member_biography($1,$2)", [text, shared]);

    await save(owner, "  I enjoy walks.  ", null);
    expect(await read(owner)).toEqual({
      bio: { biography: "I enjoy walks.", shareWithFriends: false },
    });
    expect(await read(friend)).toEqual({ bio: null });
    await save(owner, "I enjoy walks.", true);
    expect(await read(friend)).toEqual({
      bio: { biography: "I enjoy walks.", shareWithFriends: null },
    });
    expect(await read(stranger)).toEqual({ bio: null });
    expect(await read(trainer)).toEqual({ bio: null });
    await expect(save(trainer, "Test", true)).rejects.toThrow(
      /Member account required/,
    );
    await expect(save(owner, "x".repeat(301), true)).rejects.toThrow(
      /violates check/,
    );
    await expect(
      asUser(db, friend, "SELECT * FROM member_biographies"),
    ).rejects.toThrow(/permission denied/);

    await db.query(
      "INSERT INTO message_controls(user_id,other_id,blocked) VALUES ($1,$2,true)",
      [friend, owner],
    );
    expect(await read(friend)).toEqual({ bio: null });
    await db.query(
      "DELETE FROM message_controls WHERE user_id=$1 AND other_id=$2",
      [friend, owner],
    );
    await save(owner, "I enjoy walks.", false);
    expect(await read(friend)).toEqual({ bio: null });

    await save(owner, "I enjoy walks.", true);
    await asUser(db, friend, "SELECT unfriend_user($1)", [owner]);
    expect(await read(friend)).toEqual({ bio: null });
    await save(owner, " ", true);
    expect(await read(owner)).toEqual({ bio: null });

    await db.exec("SET ROLE anon");
    try {
      await expect(
        db.query("SELECT read_member_biography($1)", [owner]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
  } finally {
    await db.close();
  }
}, 60_000);
