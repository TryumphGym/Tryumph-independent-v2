// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("exports bounded owner records while excluding incoming messages, moderated posts and raw profile data", async () => {
  const db = await createTestDatabase("0198_member_account_record_export.sql");
  const owner = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  try {
    await db.query(
      "INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,'owner@fixture.invalid',$3),($2,'other@fixture.invalid',$3)",
      [owner, other, { requested_role: "member", name: "Fixture" }],
    );
    await db.query(
      `
      INSERT INTO messages(sender_id,recipient_id,sender_name,text)
      SELECT $1::uuid,$2::uuid,'Fixture','Owner message '||i FROM generate_series(1,101) i
      UNION ALL SELECT $2::uuid,$1::uuid,'Other','Incoming text';
    `,
      [owner, other],
    );
    await db.query(
      `INSERT INTO posts(author_id,author_name,trybe,text,is_hidden)
      VALUES($1,'Owner','fixture','Visible text',false),($1,'Owner','fixture','Hidden text',true),
            ($2,'Other','fixture','Foreign text',false)`,
      [owner, other],
    );
    async function page(
      actor: string,
      section: string,
      cursor: string | null = null,
    ) {
      const rows = await asUser(
        db,
        actor,
        "SELECT export_my_account_records($1,$2,$3) AS bundle",
        [owner, section, cursor],
      );
      return (
        rows.rows[0] as {
          bundle: {
            records: { id?: string; text?: string }[];
            next_cursor: string | null;
          };
        }
      ).bundle;
    }
    const profile = await page(owner, "profile");
    expect(profile.records).toEqual([
      {
        name: "Fixture",
        role: "member",
        email: "owner@fixture.invalid",
        created_at: expect.any(String),
      },
    ]);
    await expect(page(other, "profile")).rejects.toThrow(
      "Account access required",
    );
    await expect(page(owner, "arbitrary_table")).rejects.toThrow(
      "Unknown account export section",
    );
    const first = await page(owner, "sent_messages");
    expect(first.records).toHaveLength(100);
    const second = await page(owner, "sent_messages", first.next_cursor);
    expect(second.records).toHaveLength(1);
    expect(second.next_cursor).toBeNull();
    expect(
      new Set([...first.records, ...second.records].map((row) => row.id)).size,
    ).toBe(101);
    expect(
      first.records.every((row) => row.text?.startsWith("Owner message")),
    ).toBe(true);
    expect(
      first.records.every(
        (row) => Object.keys(row).sort().join(",") === "created_at,id,text",
      ),
    ).toBe(true);
    expect((await page(owner, "posts")).records.map((row) => row.text)).toEqual(
      ["Visible text"],
    );
    expect((await page(owner, "program_purchases")).records).toEqual([]);
    await db.exec("SET ROLE anon");
    await expect(
      db.query("SELECT export_my_account_records($1,'profile')", [owner]),
    ).rejects.toThrow("permission");
  } finally {
    await db.close();
  }
}, 90_000);
