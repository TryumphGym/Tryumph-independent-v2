// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { qaRefundDispatchPaused, processRefundJobs } from "./refunds.server";
import { qaTransferDispatchPaused } from "./stripe-client.server";
import { reconcilePendingTrainerTransfers } from "./transfer-reconciliation.server";
import { reconcileProgramTransfers } from "./program-payments.server";
import { reconcileCreatorTransfers } from "./creator-payments.server";
import { payOutPending } from "./payouts.functions";
import { getOperations } from "./admin-operations.functions";
import { retryPendingRefunds } from "./session-management.functions";

const fixture = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  table: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (name: string) => fixture.env[name] }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: fixture.table } }));
beforeEach(() => {
  vi.clearAllMocks();
  fixture.env = {
    APP_ORIGIN: "https://tryumph-qa.example.invalid",
    STRIPE_EXPECTED_MODE: "test",
    STRIPE_SECRET_KEY: "sk_test_fixture",
  };
  vi.stubGlobal("fetch", fixture.fetch);
});
afterEach(vi.unstubAllGlobals);

it.each([
  ["when approval is absent", {}],
  ["when the test mode is absent", { STRIPE_QA_REFUNDS_ENABLED: "true", STRIPE_EXPECTED_MODE: undefined }],
  ["when a live key is present", { STRIPE_QA_REFUNDS_ENABLED: "true", STRIPE_SECRET_KEY: "sk_live_fixture" }],
  ["when the QA database is bound to a different origin", {
    APP_ORIGIN: "https://preview.example.invalid",
    SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
  }],
])("pauses refund processing before database or Stripe work %s", async (_description, overrides) => {
  Object.assign(fixture.env, overrides);
  expect(await processRefundJobs()).toEqual({ paused: true, completed: 0, failed: 0 });
  expect(fixture.table).not.toHaveBeenCalled();
  expect(fixture.fetch).not.toHaveBeenCalled();
});

it("allows the existing live mode policy and recognizes explicit QA test-only dispatch permission", () => {
  fixture.env["STRIPE_QA_REFUNDS_ENABLED"] = "true";
  expect(qaRefundDispatchPaused()).toBe(false);
  fixture.env = { APP_ORIGIN: "https://example.invalid", STRIPE_EXPECTED_MODE: "live" };
  expect(qaRefundDispatchPaused()).toBe(false);
  expect(fixture.table).not.toHaveBeenCalled();
  expect(fixture.fetch).not.toHaveBeenCalled();
});

it("rejects stale and unauthorized operational requests before reading private records or dispatching refunds", async () => {
  const rpc = vi.fn(async () => ({ data: false, error: null }));
  const context = { userId: "admin-b", supabase: { rpc } };
  for (const handler of [getOperations, retryPendingRefunds, payOutPending]) {
    await expect(handler({ data: { owner: "admin-a" }, context } as never)).rejects.toThrow("account changed");
  }
  expect(rpc).not.toHaveBeenCalled();
  for (const handler of [getOperations, retryPendingRefunds, payOutPending]) {
    await expect(handler({ data: { owner: "admin-b" }, context } as never)).rejects.toThrow("Admins only");
  }
  expect(fixture.table).not.toHaveBeenCalled();
  expect(fixture.fetch).not.toHaveBeenCalled();
});

const transferSandbox = {
  APP_ORIGIN: "https://tryumph-qa.mackenzie-anne-ryan.workers.dev",
  SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
  STRIPE_EXPECTED_MODE: "test",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
  STRIPE_QA_TRANSFERS_ENABLED: "true",
};

it.each([
  { STRIPE_QA_TRANSFERS_ENABLED: undefined },
  { STRIPE_SECRET_KEY: "sk_live_fixture" },
  { STRIPE_EXPECTED_MODE: undefined },
  { STRIPE_AUTO_RECONCILE_TRANSFERS: "true" },
  { APP_ORIGIN: "https://tryumph-qa.other.invalid" },
  { SUPABASE_URL: "https://another-project.supabase.co" },
])("blocks every QA transfer dispatcher before provider or ledger work under unsafe configuration %j", async (overrides) => {
  fixture.env = { ...transferSandbox, ...overrides };
  for (const dispatch of [reconcilePendingTrainerTransfers, reconcileProgramTransfers, reconcileCreatorTransfers]) {
    await expect(dispatch()).rejects.toThrow("paused in QA");
  }
  expect(fixture.table).not.toHaveBeenCalled();
  expect(fixture.fetch).not.toHaveBeenCalled();
});

it("recognizes the isolated manual sandbox opt-in without initiating any transfers", () => {
  fixture.env = { ...transferSandbox };
  expect(qaTransferDispatchPaused()).toBe(false);
  expect(fixture.table).not.toHaveBeenCalled();
  expect(fixture.fetch).not.toHaveBeenCalled();
});
