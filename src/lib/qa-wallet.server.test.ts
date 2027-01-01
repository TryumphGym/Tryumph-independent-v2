// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QA_DATABASE, QA_ORIGIN } from "./qa-fixture-scope.server";
import { qaWalletCheckoutScope } from "./qa-wallet.server";
import { createTokenCheckout } from "./stripe.functions";

const mock = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("cloudflare:workers", () => ({ env: {} }));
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
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./stripe-client.server", () => ({
  createStripeClient: () => ({ stripe: { checkout: { sessions: { create: mock.create } } } }),
}));

const buyer = "10000000-0000-4000-8000-000000000001";
const stranger = "10000000-0000-4000-8000-000000000002";
const start = Date.parse("2027-01-01T12:00:00Z");
const until = "2027-01-01T13:00:00Z";

beforeEach(() => {
  vi.setSystemTime(start);
  mock.create.mockReset().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_test_fixture" });
  for (const [key, value] of Object.entries({
    APP_ORIGIN: QA_ORIGIN,
    SUPABASE_URL: QA_DATABASE,
    STRIPE_EXPECTED_MODE: "test",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_NEW_COLLECTION_PAUSED: "true",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
    STRIPE_RECONCILIATION_ENABLED: "false",
    CREATOR_MEMBERSHIPS_ENABLED: "false",
    LIVEKIT_QA_ATTENDANCE_ONLY: "true",
    LIVEKIT_QA_SANDBOX_PAYMENTS: "false",
    QA_WALLET_CHECKOUT_BUYER: buyer,
    QA_WALLET_CHECKOUT_UNTIL: until,
  })) vi.stubEnv(key, value);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it.each([
  ["APP_ORIGIN", "https://tryumphgym.com"],
  ["SUPABASE_URL", "https://ptdoswinanmsldyefsjs.supabase.co"],
  ["STRIPE_SECRET_KEY", "sk_live_fixture"],
  ["STRIPE_EXPECTED_MODE", "live"],
  ["QA_WALLET_CHECKOUT_UNTIL", ""],
  ["QA_WALLET_CHECKOUT_UNTIL", "2027-01-01T12:30:00Z"],
  ["QA_WALLET_CHECKOUT_UNTIL", "2027-01-01T13:00:01Z"],
  ["CREATOR_MEMBERSHIPS_ENABLED", "true"],
  ["LIVEKIT_QA_SANDBOX_PAYMENTS", "true"],
  ["STRIPE_AUTO_RECONCILE_TRANSFERS", "true"],
])("keeps the fixture closed when %s is outside the scope", (name, value) => {
  vi.stubEnv(name, value);
  expect(qaWalletCheckoutScope(buyer)).toBeNull();
});

it("limits authentic Tryumph checkout to one buyer, one $5 token, and one idempotent session", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const checkout = (userId: string, tokens: number) => createTokenCheckout({
    data: { owner: userId, tokens }, context: { userId, supabase: { rpc } },
  } as never);

  await expect(checkout(stranger, 1)).rejects.toThrow("currently unavailable");
  await expect(checkout(buyer, 5)).rejects.toThrow("exactly one $5 token");
  expect(rpc).not.toHaveBeenCalled();
  expect(mock.create).not.toHaveBeenCalled();
  await expect(checkout(buyer, 1)).resolves.toMatchObject({ url: expect.stringContaining("cs_test_") });
  await checkout(buyer, 1);
  expect(mock.create.mock.calls[0]).toEqual(mock.create.mock.calls[1]);
  expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({
    allowed_payment_method_types: ["card"], expires_at: Date.parse(until) / 1000,
    line_items: [{ quantity: 1, price_data: expect.objectContaining({ unit_amount: 500 }) }],
    metadata: { type: "tokens", userId: buyer, tokens: "1" },
  }), { idempotencyKey: `qa-wallet:${buyer}:${Date.parse(until) / 1000}` });
});
