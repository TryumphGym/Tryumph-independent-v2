// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const owner = "97000000-0000-4000-8000-000000000001";
const outsider = "97000000-0000-4000-8000-000000000002";
const firstMember = "97000000-0000-4000-8000-000000000010";
const post = "97100000-0000-4000-8000-000000000001";
const hidden = "97100000-0000-4000-8000-000000000002";
const foreign = "97100000-0000-4000-8000-000000000003";
const range = ["2026-11-01", "2026-12-01"];
const metrics = "SELECT creator_business_metrics_with_viewers($1,$2) AS report";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0125_zz.sql");
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'owner@fixture.invalid'),($2,'outsider@fixture.invalid'),($3,'first@fixture.invalid')",
    [owner, outsider, firstMember],
  );
  await db.query("UPDATE profiles SET role='trainer' WHERE id IN ($1,$2)", [
    owner,
    outsider,
  ]);
  await db.query(
    `INSERT INTO posts(id,author_id,author_name,trybe,kind,text,visibility,is_hidden)
      VALUES ($1,$4,'Trainer','coach-' || $4::uuid::text,'Poll','Fixture poll','private',false),
      ($2,$4,'Trainer','coach-' || $4::uuid::text,'Poll','Hidden fixture poll','private',true),
      ($3,$5,'Another trainer','coach-' || $5::uuid::text,'Poll','Other fixture poll','private',false)`,
    [post, hidden, foreign, owner, outsider],
  );
  await db.query(
    "INSERT INTO trybe_polls(post_id,question) VALUES ($1,'One'),($2,'Two'),($3,'Three')",
    [post, hidden, foreign],
  );
  for (let i = 0; i < 10; i++) await comment(post, firstMember, "2026-11-02");
  await db.query(
    "INSERT INTO trybe_poll_ballots(poll_id,user_id,updated_at) VALUES ($1,$2,'2026-11-03')",
    [post, firstMember],
  );
}, 60_000);
afterAll(() => db?.close());

async function comment(
  postId: string,
  member: string,
  createdAt: string,
  hidden = false,
) {
  return db.query<{ id: string }>(
    "INSERT INTO post_comments(post_id,author_id,author_name,text,created_at,is_hidden) VALUES ($1,$2,'Fixture member','Private test comment',$3,$4) RETURNING id",
    [postId, member, createdAt, hidden],
  );
}

it("suppresses person-level activity and preserves authorization on the existing analytics RPC", async () => {
  expect((await asUser(db, owner, metrics, range)).rows[0]).toMatchObject({
    report: {
      trybeParticipants: null,
      trybeComments: null,
      trybePollBallots: null,
      followers: 0,
    },
  });
  await expect(asUser(db, firstMember, metrics, range)).rejects.toThrow(
    /Trainer and valid/,
  );
  await expect(
    asUser(
      db,
      owner,
      "SELECT creator_business_metrics_with_viewers_v118($1,$2)",
      range,
    ),
  ).rejects.toThrow(/permission denied/);
});

it("counts only visible trainer Trybe engagement in the selected period and suppresses other trainers", async () => {
  for (let index = 0; index < 10; index++) {
    const member = `97000000-0000-4000-8000-${String(index + 20).padStart(12, "0")}`;
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,$2)", [
      member,
      `member${index}@fixture.invalid`,
    ]);
    await comment(post, member, "2026-11-05");
    await comment(post, member, "2026-11-05", true);
    const [held] = (await comment(post, member, "2026-11-05")).rows;
    await db.query(
      "INSERT INTO creator_comment_holds(comment_id,trainer_id,hidden,reason) VALUES ($1,$2,true,'Synthetic fixture')",
      [held!.id, owner],
    );
    await comment(hidden, member, "2026-11-05");
    await comment(post, member, "2026-12-01");
    await db.query(
      `INSERT INTO trybe_poll_ballots(poll_id,user_id,updated_at)
        VALUES ($1,$4,'2026-11-05'),($2,$4,'2026-11-05'),($3,$4,'2026-11-05')`,
      [post, hidden, foreign, member],
    );
  }
  expect((await asUser(db, owner, metrics, range)).rows[0]).toMatchObject({
    report: { trybeParticipants: 10, trybeComments: 20, trybePollBallots: 10 },
  });
  expect((await asUser(db, outsider, metrics, range)).rows[0]).toMatchObject({
    report: {
      trybeParticipants: 10,
      trybeComments: null,
      trybePollBallots: 10,
    },
  });
});
