// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

const owner = "a1600000-0000-4000-8000-000000000001";
const friend = "a1600000-0000-4000-8000-000000000002";
const outsider = "a1600000-0000-4000-8000-000000000003";
const trybeOwner = "a1600000-0000-4000-8000-000000000004";
const group = "group-synthetic-awards";

it("privately shares only an earned celebration and permanently removes revoked consent", async () => {
  const db = await createTestDatabase();
  const share = (
    actor: string,
    requestedOwner: string,
    audience: string,
    target: string,
    award = "first_goal",
  ) =>
    asUser(db, actor, "SELECT share_my_earned_tryumph($1,$2,$3,$4)", [
      requestedOwner,
      award,
      audience,
      target,
    ]);
  const options = async (actor: string, requestedOwner = actor) => {
    const result = await asUser(
      db,
      actor,
      "SELECT my_earned_tryumph_share_options($1) AS options",
      [requestedOwner],
    );
    return (result.rows[0] as { options: unknown }).options as {
      outgoing: { id: string; achievement: string; audience: string }[];
      incoming: { id: string; sender: string }[];
    };
  };
  const undo = (actor: string, requestedOwner: string, shareId: string) =>
    asUser(db, actor, "SELECT withdraw_my_earned_tryumph_share($1,$2)", [
      requestedOwner,
      shareId,
    ]);
  const postQuery =
    "SELECT text, author_id FROM posts WHERE trybe=$1 AND kind='Achievement'";

  try {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'owner@fixture.invalid','{\"name\":\"Synthetic owner\"}'),($2,'friend@fixture.invalid','{\"name\":\"Synthetic friend\"}'),($3,'outsider@fixture.invalid','{}'),($4,'trybe-owner@fixture.invalid','{}')",
      [owner, friend, outsider, trybeOwner],
    );
    await db.query(
      "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ($1,'Awards fixture',$2,'invitation')",
      [group, trybeOwner],
    );
    await db.query(
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES($1,$2),($1,$3)",
      [group, owner, friend],
    );
    await db.query(
      "INSERT INTO friendships(user_id,friend_id,friend_name,partner) VALUES($1,$2,'Friend',true),($2,$1,'Owner',true)",
      [owner, friend],
    );
    await db.query(
      "INSERT INTO member_earned_tryumphs(user_id,achievement) VALUES($1,'first_goal')",
      [owner],
    );

    expect((await options(friend)).incoming).toEqual([]);
    await expect(share(friend, owner, "friend", friend)).rejects.toThrow(
      /Earned member Tryumph required/,
    );
    await expect(
      share(owner, owner, "friend", friend, "first_step"),
    ).rejects.toThrow(/Earned member Tryumph required/);
    await expect(share(owner, owner, "friend", outsider)).rejects.toThrow(
      /Eligible friend or partner required/,
    );
    await expect(share(owner, owner, "trybe", "not-joined")).rejects.toThrow(
      /Joined Trybe required/,
    );
    await expect(
      asUser(db, friend, "SELECT * FROM member_earned_tryumph_shares"),
    ).rejects.toThrow(/permission denied/);
    await expect(options(friend, owner)).rejects.toThrow(/Account unavailable/);

    await share(owner, owner, "friend", friend);
    await share(owner, owner, "partner", friend);
    const [first] = (await options(owner)).outgoing.filter(
      (item) => item.audience === "friend",
    );
    if (!first) throw new Error("Synthetic friend share missing");
    expect((await options(friend)).incoming).toEqual(
      expect.arrayContaining([{ id: first.id, sender: "Synthetic owner" }]),
    );
    expect((await options(friend)).incoming).toHaveLength(2);
    expect((await options(outsider)).incoming).toEqual([]);
    await undo(friend, friend, first.id);
    expect((await options(friend)).incoming).toHaveLength(2);

    await asUser(
      db,
      friend,
      "UPDATE friendships SET partner=false WHERE user_id=$1 AND friend_id=$2",
      [friend, owner],
    );
    expect((await options(friend)).incoming).toEqual([
      { id: first.id, sender: "Synthetic owner" },
    ]);
    await asUser(
      db,
      friend,
      "UPDATE friendships SET partner=true WHERE user_id=$1 AND friend_id=$2",
      [friend, owner],
    );
    expect((await options(friend)).incoming).toHaveLength(1);
    await db.query(
      "INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",
      [friend, owner],
    );
    expect((await options(friend)).incoming).toEqual([]);
    await db.query(
      "UPDATE message_controls SET blocked=false WHERE user_id=$1 AND other_id=$2",
      [friend, owner],
    );
    expect((await options(friend)).incoming).toEqual([]);
    await share(owner, owner, "friend", friend);
    await asUser(db, friend, "SELECT unfriend_user($1)", [owner]);
    expect((await options(friend)).incoming).toEqual([]);

    await share(owner, owner, "trybe", group);
    await share(owner, owner, "trybe", group);
    expect((await asUser(db, friend, postQuery, [group])).rows).toEqual([
      { text: "I reached a personal fitness milestone!", author_id: owner },
    ]);
    expect((await asUser(db, outsider, postQuery, [group])).rows).toEqual([]);
    const groupShare = (await options(owner)).outgoing.find(
      (item) => item.audience === "trybe",
    );
    if (!groupShare) throw new Error("Synthetic group share missing");
    await undo(owner, owner, groupShare.id);
    expect((await asUser(db, friend, postQuery, [group])).rows).toEqual([]);

    await share(owner, owner, "trybe", group);
    await db.query(
      "DELETE FROM trybe_memberships WHERE trybe_id=$1 AND user_id=$2",
      [group, owner],
    );
    expect((await asUser(db, friend, postQuery, [group])).rows).toEqual([]);
    expect((await options(owner)).outgoing).toEqual([]);
    expect(
      (await db.query("SELECT count(*)::int AS n FROM trainer_earnings")).rows,
    ).toEqual([{ n: 0 }]);

    await db.exec("SET ROLE anon");
    try {
      await expect(
        db.query("SELECT my_earned_tryumph_share_options($1)", [owner]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
  } finally {
    await db.close();
  }
}, 60_000);
