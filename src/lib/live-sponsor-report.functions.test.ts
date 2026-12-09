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

import {
  getLiveSponsorReport,
  saveLiveSponsorDraftShare,
} from "./live-sponsor-report.functions";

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
}) => Promise<{ trainerShareBps: number | null }>;
const write = saveLiveSponsorDraftShare as unknown as (input: {
  context: Context;
  data: { trainerShareBps: number };
}) => Promise<{ trainerShareBps: number }>;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runtimeEnv.mockReturnValue("founder-id");
  mocks.rpc.mockResolvedValue({
    data: { issued: 2, impressions: 1, completions: 0, campaigns: [] },
  });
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
  expect(report.trainerShareBps).toBeNull();
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
    "live_sponsor_delivery_summary",
    {
      p_trainer: "own-trainer-id",
      p_since: expect.any(String),
    },
  );
  expect(mocks.from).not.toHaveBeenCalled();
});

it("requires matching founder identity and admin status before reading reports or changing a draft", async () => {
  const wrongAdmin = actor("other-admin", "member", true);
  const demotedFounder = actor("founder-id", "member");
  for (const context of [wrongAdmin, demotedFounder]) {
    await expect(read({ context, data: { view: "founder" } })).rejects.toThrow(
      "Founder-only",
    );
    await expect(
      write({ context, data: { trainerShareBps: 4500 } }),
    ).rejects.toThrow("Founder-only");
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.from).not.toHaveBeenCalled();
});
