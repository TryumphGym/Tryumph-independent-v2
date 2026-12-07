// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("restricts challenge and achievement posts to eligible Trybe audiences", async () => {
  const db = await createTestDatabase();
  const owner = "a1340000-0000-4000-8000-000000000001";
  const member = "a1340000-0000-4000-8000-000000000002";
  const outsider = "a1340000-0000-4000-8000-000000000003";
  const message = "I reached a personal fitness milestone!";
  try {
    for (const id of [owner,member,outsider]) await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,id+"@fixture.invalid"]);
    await db.query("INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES('qa-celebrations','Private fixture',$1,'invitation')",[owner]);
    await db.query("INSERT INTO trybe_memberships(trybe_id,user_id) VALUES('qa-celebrations',$1)",[member]);
    const post = (actor: string,kind: string,body: string,visibility="private") =>
      asUser(db,actor,"INSERT INTO posts(author_id,author_name,trybe,kind,text,visibility) VALUES($1,'Fixture','qa-celebrations',$2,$3,$4) RETURNING kind",[actor,kind,body,visibility]);
    expect((await post(member,"Achievement",message)).rows).toEqual([{kind:"Achievement"}]);
    expect((await post(member,"Challenge","Walk for ten minutes this week.")).rows).toEqual([{kind:"Challenge"}]);
    await expect(post(member,"Achievement","Private weight")).rejects.toThrow(/generic achievement/);
    await expect(post(member,"Challenge"," ")).rejects.toThrow(/challenge/i);
    await expect(post(member,"Achievement",message,"public")).rejects.toThrow();
    await expect(post(outsider,"Achievement",message)).rejects.toThrow();
    expect((await asUser(db,outsider,"SELECT id FROM posts WHERE trybe='qa-celebrations'")).rows).toEqual([]);
    expect((await asUser(db,member,"SELECT id FROM posts WHERE trybe='qa-celebrations'")).rows).toHaveLength(2);
    await expect(asUser(db,member,"UPDATE posts SET text='Private weight' WHERE kind='Achievement' AND author_id=$1",[member])).rejects.toThrow(/permission denied for table posts/);
    expect((await asUser(db,member,"SELECT text FROM posts WHERE kind='Achievement' AND author_id=$1",[member])).rows).toEqual([{text:message}]);
  } finally { await db.close(); }
},60_000);
