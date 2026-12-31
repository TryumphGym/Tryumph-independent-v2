// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { getPayoutStatus, startPayoutOnboarding } from "./payouts.functions";

const mock = vi.hoisted(() => ({
  from: vi.fn(), profile: vi.fn(), lookup: vi.fn(), create: vi.fn(), link: vi.fn(), connect: vi.fn(),
  env: {} as Record<string, string>,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mock.from } }));
vi.mock("./app-origin.server", () => ({ appOrigin: () => "https://qa.example.invalid" }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (name: string) => mock.env[name] }));
vi.mock("./stripe-client.server", () => ({ createStripeClient: mock.connect }));

const owner = "synthetic-trainer";
const request = { data: { owner }, context: { userId: owner, claims: {} } } as never;
beforeEach(() => {
  vi.resetAllMocks();
  mock.env = { STRIPE_SECRET_KEY: "sk_test_fixture" };
  mock.profile.mockResolvedValue({ data: { role: "trainer" }, error: null });
  mock.lookup.mockResolvedValue({ data: { stripe_account_id: "acct_existing" }, error: null });
  mock.from.mockImplementation((table: string) => ({
    select: () => ({ eq: () => table === "profiles"
      ? { single: mock.profile } : { maybeSingle: mock.lookup } }),
  }));
  mock.connect.mockReturnValue({ stripe: { accounts: { create: mock.create }, accountLinks: { create: mock.link } } });
  mock.link.mockResolvedValue({ url: "https://connect.stripe.com/setup/s/fixture" });
});

it("blocks live onboarding before Stripe or database work until explicitly enabled", async () => {
  mock.env["APP_ORIGIN"] = "https://tryumphgym.com";
  mock.env["STRIPE_SECRET_KEY"] = "sk_live_fixture";
  await expect(startPayoutOnboarding(request)).rejects.toThrow("Stripe payout onboarding is currently unavailable.");
  expect(mock.from).not.toHaveBeenCalled();
  expect(mock.connect).not.toHaveBeenCalled();
});

it("rejects stale accounts before any database or Stripe operation and withholds payout reports from members", async () => {
  for (const handler of [getPayoutStatus, startPayoutOnboarding]) {
    await expect(handler({ data: { owner: "other" }, context: { userId: owner } } as never)).rejects.toThrow("account changed");
  }
  expect(mock.from).not.toHaveBeenCalled();
  mock.profile.mockResolvedValue({ data: { role: "member" }, error: null });
  await expect(getPayoutStatus(request)).rejects.toThrow("Trainer payout report access required");
  await expect(startPayoutOnboarding(request)).rejects.toThrow("Only trainers");
  expect(mock.connect).not.toHaveBeenCalled();
});

it("does not create an account if the current mapping cannot be read", async () => {
  mock.lookup.mockResolvedValue({ data: null, error: { message: "offline" } });
  await expect(startPayoutOnboarding(request)).rejects.toThrow("Could not verify your linked payout account");
  expect(mock.connect).not.toHaveBeenCalled();
});

it("preserves the existing account and routes both Stripe onboarding outcomes back to earnings", async () => {
  await expect(startPayoutOnboarding(request)).resolves.toEqual({ url: "https://connect.stripe.com/setup/s/fixture" });
  expect(mock.create).not.toHaveBeenCalled();
  expect(mock.link).toHaveBeenCalledExactlyOnceWith({
    account: "acct_existing",
    type: "account_onboarding",
    refresh_url: "https://qa.example.invalid/studio?section=earnings-payouts&payouts=retry",
    return_url: "https://qa.example.invalid/studio?section=earnings-payouts&payouts=done",
  });
});

it("uses the canonical mapping if another request linked an account during setup", async () => {
  const save = vi.fn().mockResolvedValue({ error: null });
  const current = vi.fn().mockResolvedValue({ data: { stripe_account_id: "acct_canonical" }, error: null });
  mock.lookup.mockResolvedValue({ data: null, error: null });
  mock.create.mockResolvedValue({ id: "acct_created" });
  mock.from.mockImplementation((table: string) => ({
    select: () => ({ eq: () => table === "profiles"
      ? { single: mock.profile } : { maybeSingle: mock.lookup, single: current } }),
    upsert: save,
  }));
  await startPayoutOnboarding(request);
  expect(save).toHaveBeenCalledExactlyOnceWith(
    { user_id: owner, stripe_account_id: "acct_created" },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
  expect(mock.link).toHaveBeenCalledWith(expect.objectContaining({ account: "acct_canonical" }));
});

it("allows retrying an unavailable Account Link without replacing a mature v1 account", async () => {
  mock.link.mockRejectedValueOnce(new Error("Synthetic Account Link failure"));

  await expect(startPayoutOnboarding(request)).rejects.toThrow("Synthetic Account Link failure");
  await expect(startPayoutOnboarding(request)).resolves.toEqual({
    url: "https://connect.stripe.com/setup/s/fixture",
  });

  expect(mock.create).not.toHaveBeenCalled();
  expect(mock.link.mock.calls.map(([options]) => options.account)).toEqual([
    "acct_existing",
    "acct_existing",
  ]);
});
