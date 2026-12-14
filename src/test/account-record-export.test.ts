// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("exports bounded owner records while excluding incoming messages, moderated posts and raw profile data", async () => {
  const db = await createTestDatabase("0210_private_coaching_access_export.sql");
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
    const program = crypto.randomUUID();
    const edition = crypto.randomUUID();
    const refunded = crypto.randomUUID();
    await db.query(
      "INSERT INTO trainer_programs(id,trainer_id,title,builder_version) VALUES($1,$2,'Fixture program',2)",
      [program, other],
    );
    await db.query(
      "INSERT INTO program_editions(id,program_id,version,document) VALUES($1,$2,1,'{}')",
      [edition, program],
    );
    await db.query(
      `
      INSERT INTO program_orders(id,program_id,edition_id,user_id,trainer_id,price_cents,
        commission_bps,terms_version,destination,checkout_id,intent_id,refunded_cents,status,paid_at)
      VALUES($1,$2,$3,$4,$5,5000,1000,'fixture','acct_private_fixture','cs_private_fixture','pi_private_fixture',5000,'refunded',now()),
        (gen_random_uuid(),$2,$3,$4,$5,5000,1000,'fixture','acct_private_fixture','cs_pending_fixture',NULL,0,'pending',NULL)
    `,
      [refunded, program, edition, owner, other],
    );
    const purchases = await page(owner, "program_purchases");
    expect(purchases.records).toEqual([
      {
        id: refunded,
        program_id: program,
        price_cents: 5000,
        refunded_cents: 5000,
        status: "refunded",
        paid_at: expect.any(String),
      },
    ]);
    await expect(page(other, "program_purchases")).rejects.toThrow(
      "Account access required",
    );
    await db.query(
      `INSERT INTO checkout_payment_state(checkout_id,kind,user_id,gross_cents,fee_cents,refunded_cents)
        VALUES ('cs_receipt_fixture','live',$1,500,50,100),('cs_free_fixture','live',$1,0,0,0),
               ('payment_fixture','booking',$1,250,30,0)`,
      [owner],
    );
    await db.query(
      `INSERT INTO private_session_access(checkout_id,trainer_id,member_id,day,time,starts_at,status)
        VALUES ('cs_booking_fixture',$2,$1,current_date,'16:00',now(),'paid')`,
      [owner, other],
    );
    await db.exec(`INSERT INTO private_booking_payments(payment_id,booking_id,stage,intent_id,gross_cents,fee_cents,refunded_cents)
      VALUES ('payment_fixture','cs_booking_fixture','deposit','pi_fixture',250,30,0)`);
    for (const [section, kind, price, refund] of [
      ["checkout_receipts", "live", 500, 100],
      ["private_receipts", "deposit", 250, 0],
    ] as const) {
      const receipts = await page(owner, section);
      expect(receipts.records).toEqual([{
        id: expect.stringMatching(/^[a-f0-9-]{36}$/), kind, price_cents: price,
        refunded_cents: refund, recorded_at: expect.any(String),
      }]);
      await expect(page(other, section)).rejects.toThrow("Account access required");
      const ownEmpty = await asUser(
        db, other, "SELECT export_my_account_records($1,$2)->'records' AS records", [other, section],
      );
      expect(ownEmpty.rows).toEqual([{ records: [] }]);
    }
    await db.query(
      "INSERT INTO coaching_progress_access_log(member_id,trainer_id,scope) VALUES($1,$2,'core_observations')",
      [owner, other],
    );
    expect((await page(owner, "coaching_access")).records).toEqual([
      { id: expect.any(String), scope: "core_observations", accessed_at: expect.any(String) },
    ]);
    await expect(page(other, "coaching_access")).rejects.toThrow("Account access required");
    await db.exec("SET ROLE anon");
    await expect(
      db.query("SELECT export_my_account_records($1,'profile')", [owner]),
    ).rejects.toThrow("permission");
  } finally {
    await db.close();
  }
}, 90_000);
