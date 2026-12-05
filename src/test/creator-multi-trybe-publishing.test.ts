// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const trainer = "11111111-1111-4111-8111-111111111111";
const both = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const otherOwner = "44444444-4444-4444-8444-444444444444";
const publication = "55555555-5555-4555-8555-555555555555";
const draft = "66666666-6666-4666-8666-666666666666";
let db: PGlite;
let published: { id: string; trybe: string }[];

async function asUser<T>(
  user: string | null,
  sql: string,
  args: unknown[] = [],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
  await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}
const targets = [
  { trybe: "multitest-public", audience: "public" },
  { trybe: "multitest-invite", audience: "community" },
];
const save = (
  id: string,
  selected: unknown,
  publish: boolean,
  confirm: boolean,
  user = trainer,
) =>
  asUser(
    user,
    "SELECT save_creator_trybe_publication($1,'Synthetic workout announcement',$2,$3,$4) id",
    [id, selected, publish, confirm],
  );
const visible = (user: string | null, id: string) =>
  asUser<{ id: string; trybe: string; text: string }>(
    user,
    "SELECT id,trybe,text FROM posts WHERE creator_publication_id=$1 ORDER BY trybe",
    [id],
  );
const edit = (
  id: string | null,
  body: string,
  confirm: boolean,
  user = trainer,
) =>
  asUser(user, "SELECT edit_creator_trybe_placements($1,$2,$3,$4) changed", [
    publication,
    id,
    body,
    confirm,
  ]);

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [
    [trainer, "Trainer"],
    [both, "Both groups"],
    [outsider, "Outsider"],
    [otherOwner, "Other owner"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [
        id,
        `${id}@fixture.invalid`,
        { name, requested_role: id === trainer ? "trainer" : "member" },
      ],
    );
  }
  await db.query(
    "INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by) VALUES ($1,'CPR/AED',(now() AT TIME ZONE 'America/Chicago')::date::text,'verified',now(),$2)",
    [trainer, otherOwner],
  );
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('multitest-public','Public',$1,'public'),('multitest-invite','Invite only',$1,'invitation'),('multitest-other','Another public group',$2,'public')",
    [trainer, otherOwner],
  );
  await db.query(
    "INSERT INTO trybe_memberships(user_id,trybe_id) VALUES ($1,'multitest-public'),($1,'multitest-invite'),($2,'multitest-other')",
    [both, trainer],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});

it("keeps drafts private and publishes all authorized placements atomically after public confirmation", async () => {
  expect(await save(draft, targets, false, false)).toEqual([{ id: draft }]);
  expect(
    await asUser(trainer, "SELECT id FROM list_creator_trybe_publications()"),
  ).toEqual([{ id: draft }]);
  expect(
    await asUser(outsider, "SELECT id FROM list_creator_trybe_publications()"),
  ).toEqual([]);
  await expect(
    asUser(trainer, "SELECT id FROM creator_trybe_publications"),
  ).rejects.toThrow("permission");
  expect(await visible(null, draft)).toEqual([]);
  expect(await visible(both, draft)).toEqual([]);

  await expect(save(publication, targets, true, false)).rejects.toThrow(
    "Confirm",
  );
  await expect(
    save(
      publication,
      [...targets, { trybe: "multitest-other", audience: "public" }],
      true,
      true,
    ),
  ).rejects.toThrow("audience");
  await expect(
    save(
      publication,
      [...targets, { trybe: "multitest-invite", audience: "subscribers" }],
      true,
      true,
    ),
  ).rejects.toThrow("distinct");
  await expect(
    save(
      publication,
      [{ trybe: "multitest-invite", audience: "public" }],
      true,
      true,
    ),
  ).rejects.toThrow("audience");
  await expect(
    save(
      publication,
      [{ trybe: "multitest-invite", audience: "subscribers" }],
      true,
      true,
    ),
  ).rejects.toThrow("audience");
  expect(await visible(both, publication)).toEqual([]);
  expect(await save(publication, targets, true, true)).toEqual([
    { id: publication },
  ]);
  expect(await save(publication, [...targets].reverse(), true, true)).toEqual([
    { id: publication },
  ]);
  const bothViews = await visible(both, publication);
  expect(bothViews.map((row) => row.trybe)).toEqual([
    "multitest-invite",
    "multitest-public",
  ]);
  expect(new Set(bothViews.map((row) => row.id)).size).toBe(2);
  expect((await visible(null, publication)).map((row) => row.trybe)).toEqual([
    "multitest-public",
  ]);
  expect(
    (await visible(outsider, publication)).map((row) => row.trybe),
  ).toEqual(["multitest-public"]);
  published = bothViews;
});

it("keeps reactions and comments independent for each authorized placement", async () => {
  for (const row of published) {
    await asUser(
      both,
      "INSERT INTO post_likes(post_id,user_id) VALUES ($1,$2)",
      [row.id, both],
    );
    await asUser(
      both,
      "INSERT INTO post_comments(post_id,author_id,author_name,text) VALUES ($1,$2,'Member',$3)",
      [row.id, both, row.trybe],
    );
  }
  for (const row of published) {
    expect(
      await asUser(both, "SELECT text FROM post_comments WHERE post_id=$1", [
        row.id,
      ]),
    ).toEqual([{ text: row.trybe }]);
    expect(
      await asUser(both, "SELECT user_id FROM post_likes WHERE post_id=$1", [
        row.id,
      ]),
    ).toEqual([{ user_id: both }]);
  }
  const protectedPost = published[0]!.id;
  expect(
    await asUser(outsider, "SELECT text FROM post_comments WHERE post_id=$1", [
      protectedPost,
    ]),
  ).toEqual([]);
  await expect(
    asUser(outsider, "INSERT INTO post_likes(post_id,user_id) VALUES ($1,$2)", [
      protectedPost,
      outsider,
    ]),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(
      trainer,
      "INSERT INTO posts(author_id,author_name,trybe,kind,text,creator_publication_id) VALUES ($1,'Trainer','multitest-invite','Post','Forged placement',$2)",
      [trainer, publication],
    ),
  ).rejects.toThrow("server managed");
});

it("edits one or all current placements without broadening access", async () => {
  const protectedPost = published[0]!.id;
  await expect(
    edit(protectedPost, "Unauthorized edit", false, outsider),
  ).rejects.toThrow("Verified trainer");
  expect(await edit(protectedPost, "Private edited placement", false)).toEqual([
    { changed: 1 },
  ]);
  expect((await visible(both, publication)).map((row) => row.text)).toEqual([
    "Private edited placement",
    "Synthetic workout announcement",
  ]);
  await expect(edit(null, "All updated", false)).rejects.toThrow("Confirm");
  expect(await edit(null, "All updated", true)).toEqual([{ changed: 2 }]);

  await db.query("UPDATE trybes SET owner_id=$1 WHERE id='multitest-invite'", [
    otherOwner,
  ]);
  await expect(
    edit(protectedPost, "Try to edit after transfer", false),
  ).rejects.toThrow("No authorized");
  expect(await edit(null, "Only my public placement", true)).toEqual([
    { changed: 1 },
  ]);
  expect((await visible(both, publication)).map((row) => row.text)).toEqual([
    "All updated",
    "Only my public placement",
  ]);
});
