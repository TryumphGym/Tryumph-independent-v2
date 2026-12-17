// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  runtimeEnv: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: mocks.runtimeEnv }));

import { getLiveSponsorReport } from "./live-sponsor-report.functions";

function actor(userId: string, role: string, admin = false) {
  return {
    userId,
    supabase: {
      rpc: vi.fn().mockResolvedValue({ data: admin }),
      from: vi.fn().mockReturnValue({
        select: () => ({
          eq: () => ({ single: async () => ({ data: { role } }) }),
        }),
      }),
    },
  };
}
type Context = ReturnType<typeof actor>;
const read = getLiveSponsorReport as unknown as (input: {
  context: Context;
  data: { view: "trainer" | "founder"; trainerId?: string };
}) => Promise<{ reconciliation: { receipts: number } }>;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runtimeEnv.mockReturnValue("founder-id");
  mocks.rpc.mockImplementation((name: string) => Promise.resolve({
    data: name === "live_sponsor_delivery_summary"
      ? { issued: 2, impressions: 1, completions: 0, campaigns: [] }
      : { receipts: 0, grossCents: 0, feeCents: 0, trainerCents: 0, platformCents: 0 },
  }));
});

it("rejects member reports and ignores submitted trainer identity in favor of the authenticated trainer", async () => {
  await expect(
    read({ context: actor("member-id", "member"), data: { view: "trainer" } }),
  ).rejects.toThrow("Trainer-only access required");
  expect(mocks.rpc).not.toHaveBeenCalled();
  const report = await read({
    context: actor("own-trainer-id", "trainer"),
    data: { view: "trainer", trainerId: "other-trainer-id" },
  });
  expect(report.reconciliation.receipts).toBe(0);
  expect(mocks.rpc).toHaveBeenCalledWith(
    "live_sponsor_delivery_summary",
    {
      p_trainer: "own-trainer-id",
      p_since: expect.any(String),
    },
  );
  expect(mocks.rpc).toHaveBeenCalledWith("live_sponsor_reconciliation_summary", { p_trainer: "own-trainer-id" });
  expect(mocks.from).not.toHaveBeenCalled();
});

it("requires matching founder identity and admin status before reading reports", async () => {
  const wrongAdmin = actor("other-admin", "member", true);
  const demotedFounder = actor("founder-id", "member");
  for (const context of [wrongAdmin, demotedFounder]) {
    await expect(read({ context, data: { view: "founder" } })).rejects.toThrow(
      "Founder-only",
    );
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.from).not.toHaveBeenCalled();
});
