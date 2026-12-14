// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("keeps blocked community activity out of raw reads, focused feeds and protected helpers", async () => {
  const db = await createTestDatabase("0213_bind_reports_to_community_visibility.sql");
  const [author, viewer, other, admin, post, publicThread] =
    [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(),
      crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  try {
    for (const account of [author,viewer,other,admin]) {
      await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [account, account+"@fixture.invalid"]);
      await db.query("INSERT INTO trybe_memberships(trybe_id,user_id) VALUES('privacy-fixture',$1)",[account]);
    }
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin]);
    await db.query(`INSERT INTO posts(id,author_id,author_name,trybe,text,visibility)
      VALUES($1,$2,'Author','privacy-fixture','Synthetic post','public'),
        ($3,$4,'Other','privacy-fixture','Other thread','public')`,[post,author,publicThread,other]);
    await db.query(`INSERT INTO post_comments(id,post_id,author_id,author_name,text)
      VALUES(gen_random_uuid(),$1,$2,'Other','Reply to hidden parent'),
        (gen_random_uuid(),$3,$4,'Author','Hidden reply'),(gen_random_uuid(),$3,$2,'Other','Visible reply')`,
      [post,other,publicThread,author]);
    await db.query("INSERT INTO post_likes(post_id,user_id) VALUES($1,$2),($3,$4)",
      [post,other,publicThread,author]);
    expect((await asUser(db,viewer,"SELECT id FROM posts WHERE id=$1",[post])).rows).toHaveLength(1);
    // The viewer cannot read this other user's control row.
    await asUser(db,author,"INSERT INTO message_controls(user_id,other_id,blocked) VALUES($1,$2,true)",[author,viewer]);
    expect((await asUser(db,viewer,"SELECT id FROM posts WHERE id=$1",[post])).rows).toEqual([]);
    expect((await asUser(db,viewer,"SELECT id FROM read_trybe_feed($1,'discover',0,NULL,$2)",[viewer,post])).rows).toEqual([]);
    expect((await asUser(db,viewer,"SELECT text FROM post_comments ORDER BY text")).rows).toEqual([{text:"Visible reply"}]);
    expect((await asUser(db,viewer,"SELECT user_id FROM post_likes")).rows).toEqual([]);
    await expect(asUser(db,viewer,"INSERT INTO post_likes(post_id,user_id) VALUES($1,$2)",[post,viewer]))
      .rejects.toThrow(/row-level security/);
    await expect(asUser(db,viewer,`INSERT INTO post_comments(id,post_id,author_id,author_name,text)
      VALUES(gen_random_uuid(),$1,$2,'Viewer','Unauthorized comment')`,[post,viewer]))
      .rejects.toThrow(/row-level security/);
    const reference = (await db.query<{id:string}>("SELECT id FROM post_comments WHERE text='Hidden reply'")).rows[0]!.id;
    const report = "INSERT INTO content_reports(reporter_id,target_type,target_id,reason) VALUES($1,$2,$3,'other')";
    await expect(asUser(db,viewer,report,[viewer,"post",post])).rejects.toThrow(/Cannot report inaccessible/);
    await expect(asUser(db,viewer,report,[viewer,"comment",reference])).rejects.toThrow(/Cannot report inaccessible/);
    await asUser(db,viewer,report,[viewer,"post",publicThread]);
    expect((await db.query("SELECT evidence FROM content_reports")).rows).toEqual([{ evidence:"Other thread" }]);
    expect((await db.query("SELECT creator_can_read_post($1,$2) AS allowed",[viewer,post])).rows).toEqual([{allowed:false}]);
    expect((await db.query("SELECT creator_can_read_post(NULL,$1) AS allowed",[post])).rows).toEqual([{allowed:true}]);
    expect((await asUser(db,admin,"SELECT id FROM posts WHERE id=$1",[post])).rows).toHaveLength(1);
  } finally { await db.close(); }
},90_000);
