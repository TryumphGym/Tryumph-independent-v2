// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDatabase } from "./database";

const member = "10940000-0000-4000-8000-000000000001";
const trainer = "10940000-0000-4000-8000-000000000002";
const outsider = "10940000-0000-4000-8000-000000000003";
const admin = "10940000-0000-4000-8000-000000000004";
const workout = "10940000-0000-4000-8000-000000000005";
const pending = "10940000-0000-4000-8000-000000000006";
const program = "10940000-0000-4000-8000-000000000007";
const edition = "10940000-0000-4000-8000-000000000008";
const note = (n: number) =>
  `10940000-0000-4000-8000-${String(n + 10).padStart(12, "0")}`;
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase("0094_coaching_feedback.sql");
  for (const [id, role, name] of [
    [member, "member", "QA Client"],
    [trainer, "trainer", "QA Trainer"],
    [outsider, "trainer", "Other Trainer"],
    [admin, "member", "QA Admin"],
  ]) {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)",
      [
        id,
        `${id}@test.invalid`,
        JSON.stringify({ requested_role: role, name }),
      ],
    );
  }
  await db.exec(`
    INSERT INTO user_roles(user_id,role) VALUES ('${admin}','admin');
    INSERT INTO certifications(user_id,name,expires,status,verified_at,verified_by)
    VALUES ('${trainer}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}'),
           ('${outsider}','CPR/AED',(current_date+365)::text,'verified',now(),'${admin}');
    INSERT INTO trainer_accounts(user_id,stripe_account_id,payouts_enabled)
    VALUES ('${trainer}','acct_local_fixture',true);
    INSERT INTO trainer_videos(id,user_id,title,path,minutes,review_status,access_scope)
    VALUES ('${workout}','${trainer}','Approved workout','fixtures/public.mp4',20,'approved','public'),
           ('${pending}','${trainer}','Pending workout','fixtures/pending.mp4',20,'pending','public');
    INSERT INTO trainer_programs(id,trainer_id,title,builder_version)
    VALUES ('${program}','${trainer}','Approved program',2);
    INSERT INTO program_editions(id,program_id,version,document,review_status)
    VALUES ('${edition}','${program}',1,'{"title":"Approved program","mode":"native","weeks":[]}', 'approved');
    UPDATE trainer_programs SET current_edition='${edition}',published=true WHERE id='${program}';
  `);
}, 30_000);

afterAll(async () => {
  await db?.close();
});

it("gates coaching notes and recommendations behind mutual acceptance and keeps the inbox private", async () => {
  const send = (n: number, kind: string, body: string, target?: string) =>
    `SELECT send_coaching_feedback('${note(n)}','${member}','${kind}','${body}'${target ? `,'${target}'` : ""}) AS note`;
  const request = `SELECT request_coaching_relationship('${trainer}')`;
  const inbox = "SELECT * FROM coaching_feedback_inbox() ORDER BY id";

  await expect(
    asUser(db, trainer, send(1, "goal", "Private goal suggestion")),
  ).rejects.toThrow("unavailable");
  await asUser(db, member, request);
  await expect(
    asUser(db, trainer, send(1, "goal", "Private goal suggestion")),
  ).rejects.toThrow("unavailable");
  await asUser(db, trainer, `SELECT accept_coaching_relationship('${member}')`);
  await expect(
    asUser(db, outsider, send(1, "feedback", "Unauthorized note")),
  ).rejects.toThrow("unavailable");
  await expect(
    asUser(db, member, send(1, "feedback", "Forged sender")),
  ).rejects.toThrow("unavailable");
  await expect(
    asUser(db, trainer, send(1, "workout", "Private media", pending)),
  ).rejects.toThrow("available workout");

  const goal = send(1, "goal", "Private goal suggestion");
  await expect(asUser(db, trainer, goal)).resolves.toMatchObject({
    rows: [{ note: note(1) }],
  });
  await expect(asUser(db, trainer, goal)).resolves.toMatchObject({
    rows: [{ note: note(1) }],
  });
  await expect(
    asUser(db, trainer, send(1, "goal", "Changed text")),
  ).rejects.toThrow("new coaching feedback request");
  await asUser(db, trainer, send(2, "workout", "Try an easier pace", workout));
  await asUser(db, trainer, send(3, "program", "Consider this plan", program));

  await expect(
    asUser(db, trainer, `SELECT read_coaching_progress('${member}','goal')`),
  ).rejects.toThrow("access denied");
  expect(
    (await asUser(db, member, "SELECT * FROM program_enrollments")).rows,
  ).toEqual([]);
  expect((await asUser(db, member, inbox)).rows).toEqual([
    expect.objectContaining({
      id: note(1),
      trainer_name: "QA Trainer",
      kind: "goal",
      body: "Private goal suggestion",
      target_id: null,
    }),
    expect.objectContaining({
      id: note(2),
      kind: "workout",
      target_id: workout,
      target_title: "Approved workout",
    }),
    expect.objectContaining({
      id: note(3),
      kind: "program",
      target_id: program,
      target_title: "Approved program",
    }),
  ]);
  for (const actor of [trainer, outsider, admin]) {
    expect((await asUser(db, actor, inbox)).rows).toEqual([]);
    await expect(
      asUser(db, actor, "SELECT * FROM coaching_feedback"),
    ).rejects.toThrow("permission denied");
  }
  const notices = await asUser(
    db,
    member,
    "SELECT body,href FROM account_notifications WHERE event_key LIKE 'coaching-feedback:%'",
  );
  expect(notices.rows).toHaveLength(3);
  expect(notices.rows).toEqual(
    Array(3).fill({
      body: "You have new coaching feedback.",
      href: "/account#coaching-feedback",
    }),
  );

  await asUser(
    db,
    member,
    `INSERT INTO message_controls(user_id,other_id,muted) VALUES('${member}','${trainer}',true)`,
  );
  await asUser(db, trainer, send(4, "feedback", "Silent inbox feedback"));
  expect((await asUser(db, member, inbox)).rows).toHaveLength(4);
  expect(
    (
      await asUser(
        db,
        member,
        "SELECT body FROM account_notifications WHERE event_key LIKE 'coaching-feedback:%'",
      )
    ).rows,
  ).toHaveLength(3);
  await asUser(
    db,
    member,
    `UPDATE message_controls SET blocked=true WHERE user_id='${member}' AND other_id='${trainer}'`,
  );
  await expect(
    asUser(db, trainer, send(5, "feedback", "Blocked feedback")),
  ).rejects.toThrow("unavailable");

  await db.exec(
    `UPDATE trainer_programs SET published=false WHERE id='${program}'`,
  );
  expect((await asUser(db, member, inbox)).rows).toContainEqual(
    expect.objectContaining({
      id: note(3),
      target_id: null,
      target_title: null,
    }),
  );
  await asUser(
    db,
    member,
    `UPDATE message_controls SET blocked=false WHERE user_id='${member}' AND other_id='${trainer}'`,
  );
  await asUser(db, member, `SELECT end_coaching_relationship('${trainer}')`);
  await expect(
    asUser(db, trainer, send(5, "feedback", "Ended feedback")),
  ).rejects.toThrow("unavailable");
  expect((await asUser(db, member, inbox)).rows).toHaveLength(4);
});
