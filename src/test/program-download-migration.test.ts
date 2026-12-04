// @vitest-environment node
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { createTestDatabase } from "./database";

it("repairs repeated guide IDs without changing edition identity or linked assets", async () => {
  const db = await createTestDatabase("0082_qa_livekit_attendance.sql");
  const trainer = "11111111-1111-4111-8111-111111111111";
  const first = "fdba6a6a-567e-424c-9f9d-287865a55a45";
  const second = "a1085186-8b88-4fcf-99d9-b0b2f835e464";
  const prior = JSON.stringify({
    title: "Historic hybrid training plan",
    downloads: [first.toUpperCase(), second, first, second],
  });
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
      trainer,
      "trainer@fixture.invalid",
    ]);
    await db.query(
      "INSERT INTO program_assets(id,trainer_id,path,title) VALUES($1,$3::uuid,$3::uuid::text || '/first.pdf','First guide'),($2,$3::uuid,$3::uuid::text || '/second.pdf','Second guide')",
      [first, second, trainer],
    );
    const {
      rows: [program],
    } = await db.query<{ id: string }>(
      "INSERT INTO trainer_programs(trainer_id,title,description,builder_version) VALUES($1,'Historic training plan','Guide set',2) RETURNING id",
      [trainer],
    );
    await db.query(
      "INSERT INTO program_drafts(program_id,document) VALUES($1,$2)",
      [program!.id, prior],
    );
    const {
      rows: [edition],
    } = await db.query<{ id: string }>(
      "INSERT INTO program_editions(program_id,version,document,review_status) VALUES($1,1,$2,'approved') RETURNING id",
      [program!.id, prior],
    );
    const links = await db.query(
      "SELECT asset_id FROM program_edition_assets WHERE edition_id=$1 ORDER BY asset_id",
      [edition!.id],
    );

    await db.exec(
      await readFile(
        new URL(
          "../../migrations/0083_program_download_uniqueness.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const result = await db.query(
      "SELECT d.document,e.document edition_document,e.id,e.review_status FROM program_drafts d JOIN program_editions e ON e.program_id=d.program_id WHERE e.id=$1",
      [edition!.id],
    );
    const normalized = {
      title: "Historic hybrid training plan",
      downloads: [first, second],
    };
    expect(result.rows).toEqual([
      {
        document: normalized,
        edition_document: normalized,
        id: edition!.id,
        review_status: "approved",
      },
    ]);
    expect(links.rows).toEqual([{ asset_id: second }, { asset_id: first }]);
    expect(
      (
        await db.query(
          "SELECT asset_id FROM program_edition_assets WHERE edition_id=$1 ORDER BY asset_id",
          [edition!.id],
        )
      ).rows,
    ).toEqual(links.rows);
    await expect(
      db.query("UPDATE program_drafts SET document=$1 WHERE program_id=$2", [
        prior,
        program!.id,
      ]),
    ).rejects.toThrow("program_draft_unique_downloads");
    await expect(
      db.query("UPDATE program_editions SET document=$1 WHERE id=$2", [
        prior,
        edition!.id,
      ]),
    ).rejects.toThrow("program_edition_unique_downloads");
  } finally {
    await db.close();
  }
}, 30000);
