// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { approveCreatorTerms, getCreatorAdminReport, moderateCreatorOffer, requestCreatorRefund } from "./creator.functions";
import {
  approveProgramTerms, getProgramAdminReport, getProgramCommercialTerms, grantExternalProgram,
  moderateFitnessProgram, requestProgramRefund, reviewFitnessProgram, reviewProgramImage,
} from "./programs.functions";
import { reviewSpotlightDraft, updateSpotlightTestPackage } from "./spotlight-placement.functions";
import { getStripeConnectParity } from "./stripe-connect-parity.functions";

const mock = vi.hoisted(() => ({ privileged: vi.fn(), env: {} as Record<string, string> }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mock.privileged } }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (key: string) => mock.env[key] }));

const owner = "admin-owner";
beforeEach(() => {
  vi.resetAllMocks();
  mock.env = {
    PROGRAM_TERMS_OWNER_ID: owner,
    APP_ORIGIN: "https://tryumph-qa.mackenzie-anne-ryan.workers.dev",
    SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
    STRIPE_EXPECTED_MODE: "test",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
  };
});

it("rejects stale moderator and commerce intent before any read, privileged RPC, or action", async () => {
  const rpc = vi.fn();
  const context = { userId: owner, supabase: { rpc } };
  for (const handler of [approveCreatorTerms, getCreatorAdminReport, moderateCreatorOffer, requestCreatorRefund,
    approveProgramTerms, getProgramAdminReport, getProgramCommercialTerms, grantExternalProgram,
    moderateFitnessProgram, requestProgramRefund, reviewFitnessProgram, reviewProgramImage, getStripeConnectParity, reviewSpotlightDraft, updateSpotlightTestPackage]) {
    await expect(handler({ context, data: { owner: "old-admin" } } as never)).rejects.toThrow(/account changed|available to the owner/i);
  }
  expect(rpc).not.toHaveBeenCalled();
  expect(mock.privileged).not.toHaveBeenCalled();
});

it("requires the isolated QA owner and verified admin role before reading parity", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
  const request = { context: { userId: owner, supabase: { rpc } }, data: { owner } } as never;
  await expect(getStripeConnectParity(request)).rejects.toThrow("Administrator access");
  expect(mock.privileged).not.toHaveBeenCalled();

  rpc.mockResolvedValue({ data: true, error: null });
  mock.privileged.mockResolvedValue({ data: [], error: null });
  await expect(getStripeConnectParity(request)).resolves.toEqual([]);
  expect(mock.privileged).toHaveBeenCalledExactlyOnceWith("stripe_connect_candidate_parity");

  mock.env["STRIPE_EXPECTED_MODE"] = "live";
  await expect(getStripeConnectParity(request)).rejects.toThrow("isolated QA");
  expect(mock.privileged).toHaveBeenCalledTimes(1);
});

it("requires the designated active founder for Spotlight pricing and eligibility without touching commerce", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const other = "different-admin";
  for (const action of [updateSpotlightTestPackage, reviewSpotlightDraft]) {
    await expect(action({ context: { userId: other, supabase: { rpc } }, data: { owner: other } } as never))
      .rejects.toThrow("Founder-only access");
  }
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockImplementation(async (name: string) => ({ data: name === "has_role", error: null }));
  await expect(reviewSpotlightDraft({ context: { userId: owner, supabase: { rpc } }, data: { owner } } as never))
    .rejects.toThrow("Founder-only access");
  expect(rpc).toHaveBeenCalledWith("account_can_act", { p_id: owner, p_content: false });
  expect(mock.privileged).not.toHaveBeenCalled();
});
