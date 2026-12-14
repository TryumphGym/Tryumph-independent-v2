// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), env: vi.fn() }));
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
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mock.rpc },
}));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: mock.env }));

import {
  getSpotlightPlacement,
  recordSpotlightDelivery,
  getSpotlightPlacementReport,
  saveSpotlightPlacement,
} from "./spotlight-placement.functions";

function invoke(fn: unknown, userId: string, data: Record<string, unknown>) {
  return (
    fn as (input: {
      context: { userId: string };
      data: Record<string, unknown>;
    }) => Promise<unknown>
  )({
    context: { userId },
    data,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.env.mockImplementation((name: string) =>
    name === "PROGRAM_TERMS_OWNER_ID" ? "founder" : undefined,
  );
  mock.rpc.mockResolvedValue({ data: null, error: null });
});

it("exits before delivery calls if either the gate or expected account fails", async () => {
  await expect(
    invoke(getSpotlightPlacement, "member", { owner: "member" }),
  ).resolves.toBeNull();
  await expect(
    invoke(recordSpotlightDelivery, "member", { owner: "member" }),
  ).resolves.toBe(false);
  mock.env.mockReturnValue("true");
  await expect(
    invoke(getSpotlightPlacement, "wrong", { owner: "member" }),
  ).resolves.toBeNull();
  await expect(
    invoke(recordSpotlightDelivery, "wrong", { owner: "member" }),
  ).resolves.toBe(false);
  expect(mock.rpc).not.toHaveBeenCalled();
  await expect(
    invoke(getSpotlightPlacement, "member", {
      owner: "member",
      audience: "ignored",
    }),
  ).resolves.toBeNull();
  expect(mock.rpc).toHaveBeenCalledExactlyOnceWith(
    "issue_spotlight_placement",
    { p_actor: "member", p_surface: "trainers" },
  );
});

it("binds reporting to the authenticated trainer and requires founder identity plus an admin role for scheduling", async () => {
  const campaign = {
    owner: "member",
    campaignId: "campaign",
    trainerId: "outsider",
  };
  await expect(
    invoke(getSpotlightPlacementReport, "member", campaign),
  ).resolves.toBeNull();
  expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("read_spotlight_placement", {
    p_campaign: "campaign",
    p_trainer: "member",
  });
  mock.rpc.mockClear();
  await expect(
    invoke(saveSpotlightPlacement, "other-admin", {
      ...campaign,
      owner: "other-admin",
    }),
  ).rejects.toThrow("Founder access");
  expect(mock.rpc).not.toHaveBeenCalled();
  await expect(
    invoke(saveSpotlightPlacement, "founder", {
      ...campaign,
      owner: "founder",
    }),
  ).rejects.toThrow("Founder access");
  expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("has_role", {
    _user_id: "founder",
    _role: "admin",
  });
});
