// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QA_DATABASE, QA_ORIGIN } from "./qa-fixture-scope.server";
import { qaWalletCheckoutScope } from "./qa-wallet.server";
import { createBookingCheckout, createTokenCheckout } from "./stripe.functions";

const mock = vi.hoisted(() => ({ create: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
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
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("./creator-payments.server", () => ({ checkCreatorConnect: vi.fn() }));
vi.mock("./stripe-client.server", () => ({
  createStripeClient: () => ({ stripe: { checkout: { sessions: { create: mock.create } } } }),
}));

const buyer = "10000000-0000-4000-8000-000000000001";
const stranger = "10000000-0000-4000-8000-000000000002";
const start = Date.parse("2027-01-01T12:00:00Z");
const until = "2027-01-01T13:00:00Z";

beforeEach(() => {
  vi.setSystemTime(start);
  mock.from.mockReset();
  mock.rpc.mockReset();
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

it("opens a $5 deposit only for the frozen $20 QA hold in the exact live payment window", async () => {
  const member = "454d3acf-8878-4590-8f12-87c3dd908ef5";
  const trainer = "aef066d4-3bd6-4c22-905d-64dd13fbe162";
  const day = "2027-01-01";
  const time = "06:45";
  vi.stubEnv("LIVEKIT_QA_SANDBOX_PAYMENTS", "true");
  vi.stubEnv("LIVEKIT_QA_SANDBOX_ROOM", `oneonone-${trainer}-${day}-${time}`);
  vi.stubEnv("LIVEKIT_QA_SANDBOX_UNTIL", until);
  let price = 2100;
  mock.from.mockImplementation((table: string) => {
    const row = table === "profiles"
      ? { name: "QA", extra: { trainer: { rate: 20, services: ["coaching"] } } }
      : { total_cents: price, expires_at: "2027-01-01T12:40:00Z" };
    const read = async () => ({ data: row });
    const query = { select: () => query, eq: () => query, single: read, maybeSingle: read };
    return query;
  });
  mock.rpc.mockImplementation(async (name: string) => ({
    data: name === "prepare_deposit_booking" ? "qa-hold" : true,
  }));
  const slotQuery = {
    select: () => slotQuery,
    eq: () => slotQuery,
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [] }).then(resolve),
  };
  const book = (userId: string) => createBookingCheckout({
    data: { trainerId: trainer, date: day, time, terms: "private-deposit-v1" },
    context: { userId, supabase: { from: () => slotQuery } },
  } as never);

  await expect(book(stranger)).rejects.toThrow("currently unavailable");
  expect(mock.rpc).not.toHaveBeenCalled();
  await expect(book(member)).rejects.toThrow("approved $20 price");
  expect(mock.rpc).toHaveBeenCalledWith("release_private_hold", { p_id: "qa-hold", p_member_id: member });
  expect(mock.create).not.toHaveBeenCalled();
  price = 2000;
  await book(member);
  expect(mock.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    expires_at: Date.parse("2027-01-01T12:35:00Z") / 1000,
    line_items: [{ quantity: 1, price_data: expect.objectContaining({ unit_amount: 500 }) }],
  }), { idempotencyKey: "private:qa-hold" });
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
