import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  update: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  eq: vi.fn(),
  or: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));

import { writeMessageControl } from "./message-controls";

beforeEach(() => {
  vi.resetAllMocks();
  db.from.mockReturnValue({ update: db.update, insert: db.insert });
  const filters = { eq: db.eq, or: db.or, select: db.select };
  db.update.mockReturnValue(filters);
  db.eq.mockReturnValue(filters);
  db.or.mockReturnValue(filters);
});

it("writes only the intended block flag and keeps unrelated controls out of the payload", async () => {
  db.select.mockResolvedValue({
    data: [{ other_id: "recipient" }],
    error: null,
  });
  await writeMessageControl("sender", "recipient", {
    field: "blocked",
    value: true,
  });
  expect(db.update).toHaveBeenCalledExactlyOnceWith({ blocked: true });
  expect(db.eq.mock.calls).toEqual([
    ["user_id", "sender"],
    ["other_id", "recipient"],
  ]);
  expect(db.insert).not.toHaveBeenCalled();
});

it("keeps a concurrent first mute from being overwritten by a block", async () => {
  db.select
    .mockResolvedValueOnce({ data: [], error: null })
    .mockResolvedValueOnce({ data: [{ other_id: "recipient" }], error: null });
  db.insert.mockResolvedValue({ error: { code: "23505" } });
  await writeMessageControl("sender", "recipient", {
    field: "blocked",
    value: true,
  });
  expect(db.insert).toHaveBeenCalledExactlyOnceWith({
    user_id: "sender",
    other_id: "recipient",
    blocked: true,
  });
  expect(db.update.mock.calls).toEqual([
    [{ blocked: true }],
    [{ blocked: true }],
  ]);
});

it("leaves newer read timestamps untouched and never updates mute or block to acknowledge a message", async () => {
  const observed = "2026-12-04T12:31:01.123456+00:00";
  db.select.mockResolvedValue({ data: [], error: null });
  db.insert.mockResolvedValue({ error: { code: "23505" } });
  await writeMessageControl("sender", "recipient", {
    field: "read_at",
    value: observed,
  });
  expect(db.update.mock.calls).toEqual([
    [{ read_at: observed }],
    [{ read_at: observed }],
  ]);
  expect(db.or.mock.calls).toEqual([
    [`read_at.is.null,read_at.lt.${observed}`],
    [`read_at.is.null,read_at.lt.${observed}`],
  ]);
});

it("does not retry an unauthorized control write", async () => {
  const denied = { code: "42501" };
  db.select.mockResolvedValue({ data: null, error: denied });
  await expect(
    writeMessageControl("sender", "recipient", { field: "muted", value: true }),
  ).rejects.toBe(denied);
  expect(db.insert).not.toHaveBeenCalled();
});
