// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "./database";

const owner = "11111111-1111-4111-8111-111111111111";
const applicant = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const secondOwner = "55555555-5555-4555-8555-555555555555";
let db: PGlite;

async function asUser<T>(id: string | null, sql: string, args: unknown[] = []) {
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [
    id ?? "",
  ]);
  await db.exec(id ? "SET ROLE authenticated" : "SET ROLE anon");
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [id, name] of [
    [owner, "Owner"],
    [applicant, "Applicant"],
    [outsider, "Outsider"],
    [admin, "Admin"],
    [secondOwner, "Second owner"],
  ] as const) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)",
      [id, `${name.replaceAll(" ", "")}@fixture.invalid`, { name }],
    );
  }
  await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'admin')", [
    admin,
  ]);
  await db.query(
    "INSERT INTO trybes(id,name,owner_id,admission_mode) VALUES ('qa-private','Private',$1,'approval'),('qa-invite','Invite only',$2,'invitation')",
    [owner, secondOwner],
  );
  await db.query(
    "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('qa-private',$1)",
    [owner],
  );
  await db.query(
    "INSERT INTO posts(author_id,author_name,trybe,text,visibility) VALUES ($1,'Owner','qa-private','Restricted fixture','private')",
    [owner],
  );
}, 60000);

afterAll(async () => {
  await db?.close();
});

it("requires approval and discloses requests only to the authorized reviewer", async () => {
  await expect(
    asUser(null, "SELECT request_trybe_join('qa-private')"),
  ).rejects.toThrow("permission");
  await expect(
    asUser(
      applicant,
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('qa-private',$1)",
      [applicant],
    ),
  ).rejects.toThrow("row-level security");
  await expect(
    asUser(applicant, "SELECT * FROM trybe_join_requests"),
  ).rejects.toThrow("permission");
  expect(
    await asUser(applicant, "SELECT request_trybe_join('qa-private') state"),
  ).toEqual([{ state: "pending" }]);
  expect(
    await asUser(applicant, "SELECT request_trybe_join('qa-private') state"),
  ).toEqual([{ state: "pending" }]);
  expect(
    await asUser(applicant, "SELECT text FROM posts WHERE trybe='qa-private'"),
  ).toEqual([]);
  await expect(
    asUser(outsider, "SELECT * FROM list_trybe_join_requests('qa-private')"),
  ).rejects.toThrow("authorized reviewer");
  await expect(
    asUser(
      secondOwner,
      "SELECT review_trybe_join_request('qa-private',$1,true)",
      [applicant],
    ),
  ).rejects.toThrow("authorized reviewer");
  expect(
    await asUser(
      owner,
      "SELECT applicant_id,applicant_name FROM list_trybe_join_requests('qa-private')",
    ),
  ).toEqual([{ applicant_id: applicant, applicant_name: "Applicant" }]);
  expect(
    await asUser(
      owner,
      "SELECT review_trybe_join_request('qa-private',$1,true) state",
      [applicant],
    ),
  ).toEqual([{ state: "approved" }]);
  expect(
    await asUser(
      owner,
      "SELECT review_trybe_join_request('qa-private',$1,true) state",
      [applicant],
    ),
  ).toEqual([{ state: "approved" }]);
  await expect(
    asUser(owner, "SELECT review_trybe_join_request('qa-private',$1,false)", [
      applicant,
    ]),
  ).rejects.toThrow("already decided");
  expect(
    await asUser(applicant, "SELECT text FROM posts WHERE trybe='qa-private'"),
  ).toEqual([{ text: "Restricted fixture" }]);
  expect(
    await asUser(outsider, "SELECT text FROM posts WHERE trybe='qa-private'"),
  ).toEqual([]);
  expect(
    await asUser(owner, "SELECT * FROM list_trybe_join_requests('qa-private')"),
  ).toEqual([]);
});

it("requires a separate administrator for the existing private postpartum group and preserves public open joins", async () => {
  await expect(
    asUser(
      outsider,
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('g-postpartum',$1)",
      [outsider],
    ),
  ).rejects.toThrow("row-level security");
  expect(
    await asUser(outsider, "SELECT request_trybe_join('g-postpartum') state"),
  ).toEqual([{ state: "pending" }]);
  await expect(
    asUser(owner, "SELECT review_trybe_join_request('g-postpartum',$1,true)", [
      outsider,
    ]),
  ).rejects.toThrow("authorized reviewer");
  expect(
    await asUser(
      admin,
      "SELECT review_trybe_join_request('g-postpartum',$1,false) state",
      [outsider],
    ),
  ).toEqual([{ state: "denied" }]);
  expect(
    await asUser(
      outsider,
      "SELECT status FROM trybe_join_state('g-postpartum')",
    ),
  ).toEqual([{ status: "denied" }]);
  expect(
    await asUser(
      outsider,
      "SELECT trybe_id FROM trybe_memberships WHERE trybe_id='g-postpartum'",
    ),
  ).toEqual([]);
  expect(
    await asUser(
      outsider,
      "INSERT INTO trybe_memberships(trybe_id,user_id) VALUES ('g-beginner',$1) RETURNING trybe_id",
      [outsider],
    ),
  ).toEqual([{ trybe_id: "g-beginner" }]);
});

it("conceals invitation-only groups from outsiders and prevents public content in restricted groups", async () => {
  for (const viewer of [null, outsider]) {
    expect(
      await asUser(viewer, "SELECT id FROM trybes WHERE id='qa-invite'"),
    ).toEqual([]);
  }
  expect(
    await asUser(outsider, "SELECT * FROM trybe_join_state('qa-invite')"),
  ).toEqual([]);
  expect(
    await asUser(secondOwner, "SELECT mode FROM trybe_join_state('qa-invite')"),
  ).toEqual([{ mode: "invitation" }]);
  await expect(
    asUser(outsider, "SELECT request_trybe_join('qa-invite')"),
  ).rejects.toThrow("does not accept");
  await expect(
    db.query(
      "INSERT INTO posts(author_id,author_name,trybe,text,visibility) VALUES ($1,'Owner','qa-private','Must not become public','public')",
      [owner],
    ),
  ).rejects.toThrow("cannot publish public");
});
