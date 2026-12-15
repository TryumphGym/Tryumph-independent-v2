// @vitest-environment node
import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  rpc: vi.fn(),
  calls: [] as { name: string; value: unknown }[],
  row: null as Record<string, unknown> | null,
  trainer: { user_id: "qa-trainer" } as { user_id: string } | null,
  cursor: null as Record<string, unknown> | null,
  earning: null as Record<string, unknown> | null,
  failSave: false,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: f.rpc,
    from: (name: string) => {
      let write: Record<string, unknown> | undefined;
      let upsert = false;
      const eq = new Map<string, unknown>();
      const execute = () => {
        if (write) {
          if (
            f.failSave &&
            Object.hasOwn(write, "provider_id") &&
            write["provider_id"]
          ) {
            f.failSave = false;
            return {
              data: null,
              error: new Error("simulated interrupted persistence"),
            };
          }
          f.calls.push({ name, value: write });
          if (name === "stripe_refund_operations") {
            if (upsert)
              f.row ??= { ...write, started_at: new Date().toISOString() };
            else if (f.row && [...eq].every(([k, v]) => f.row?.[k] === v))
              Object.assign(f.row, write);
          }
          if (name === "stripe_reconciliation_cursors") f.cursor = write;
          return { data: null, error: null };
        }
        return {
          data:
            name === "trainer_accounts"
              ? f.trainer
              : name === "stripe_reconciliation_cursors"
                ? f.cursor
                : name === "trainer_earnings"
                  ? f.earning
                  : f.row,
          error: null,
        };
      };
      const b = {
        select: () => b,
        eq: (k: string, v: unknown) => {
          eq.set(k, v);
          return b;
        },
        is: () => b,
        maybeSingle: async () => execute(),
        single: async () => execute(),
        update: (v: Record<string, unknown>) => {
          write = v;
          return b;
        },
        upsert: (v: Record<string, unknown>) => {
          write = v;
          upsert = true;
          return b;
        },
        then: (resolve: (x: unknown) => unknown) =>
          Promise.resolve(execute()).then(resolve),
      };
      return b;
    },
  },
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (key: string) =>
    ({
      STRIPE_SECRET_KEY: "sk_test_fixture",
      STRIPE_EXPECTED_MODE: "test",
      STRIPE_WEBHOOK_SECRET: "whsec_platform_fixture",
      STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect_fixture",
    })[key],
}));

import {
  requireStripeMode,
  STRIPE_API_VERSION,
  stripeEventScopeMatches,
} from "./stripe-client.server";
import {
  dispatchConnectEvent,
  observeStripeRefund,
  platformStripeEvents,
  processStripeEvent,
  scanStripePages,
} from "./stripe-reconciliation.server";
import { recoverStripeRefund } from "./stripe-refund-recovery.server";
import { reconcileStripeTransfer } from "./stripe-transfers.server";

import { dispatchPlatformStripeEvent } from "./stripe-platform-events.server";
import { replayPlatformStripeEvents } from "./stripe-maintenance.server";
import { Route as PlatformRoute } from "@/routes/api/public/webhooks/stripe";
import { Route as ConnectRoute } from "@/routes/api/public/webhooks/stripe.connect";
import { Route as ConnectV2Route } from "@/routes/api/public/webhooks/stripe.connect-v2";

const event = {
  id: "evt_test",
  type: "payout.paid",
  account: "acct_test",
  data: { object: { id: "po_test" } },
} as Stripe.Event;

beforeEach(() => {
  f.rpc.mockReset().mockResolvedValue({ data: true, error: null });
  f.calls = [];
  f.row = null;
  f.cursor = null;
  f.failSave = false;
  f.earning = null;
  f.trainer = { user_id: "qa-trainer" };
});

it("matches Stripe's 2026-11-18 snapshot version and protects QA from live credentials", () => {
  expect(Stripe.API_VERSION).toBe(STRIPE_API_VERSION);
  expect(STRIPE_API_VERSION).toBe("2026-11-18.endive");
  expect(requireStripeMode("sk_test_fixture", undefined, true)).toBe(false);
  expect(requireStripeMode("rk_live_fixture", "live", false)).toBe(true);
  expect(() => requireStripeMode("sk_live_fixture", "live", true)).toThrow(
    "runtime mode",
  );
  expect(() => requireStripeMode("sk_live_fixture", "test", false)).toThrow(
    "key does not match",
  );
});

it("uses the connected account to fetch a current payout when delivery is out of order", async () => {
  const retrieve = vi.fn().mockResolvedValue({
    id: "po_test",
    status: "failed",
    type: "bank_account",
    amount: 1200,
    currency: "usd",
  });
  const stripe = { payouts: { retrieve } } as unknown as Stripe;
  await dispatchConnectEvent(stripe, event);
  expect(retrieve).toHaveBeenCalledWith(
    "po_test",
    {},
    { stripeAccount: "acct_test" },
  );
  expect(f.rpc).toHaveBeenCalledWith(
    "observe_stripe_state",
    expect.objectContaining({
      p_scope: "acct_test",
      p_trainer_id: "qa-trainer",
      p_id: "po_test",
      p_status: "failed",
    }),
  );
});

it("acknowledges completed events but releases a failed handler for replay", async () => {
  const dispatch = vi
    .fn()
    .mockRejectedValueOnce(new Error("provider timeout"))
    .mockResolvedValue(undefined);
  f.rpc.mockResolvedValueOnce({ data: "done", error: null });
  await processStripeEvent(event, dispatch);
  expect(dispatch).not.toHaveBeenCalled();
  f.rpc.mockResolvedValueOnce({ data: "lease-one", error: null });
  await expect(processStripeEvent(event, dispatch)).rejects.toThrow(
    "provider timeout",
  );
  expect(f.calls.at(-1)?.value).toHaveProperty("lease_until");
  f.rpc.mockResolvedValueOnce({ data: "lease-two", error: null });
  await processStripeEvent(event, dispatch);
  expect(f.calls.at(-1)?.value).toHaveProperty("completed_at");
});

it("resumes a paginated backfill and keeps its cursor fixed on provider errors", async () => {
  await scanStripePages("platform", async () => "evt_cursor");
  const original = { ...f.cursor };
  await expect(
    scanStripePages("platform", async (_since, until, after) => {
      expect(until).toBe(original["until_epoch"]);
      expect(after).toBe("evt_cursor");
      throw new Error("unavailable");
    }),
  ).rejects.toThrow("unavailable");
  expect(f.cursor).toEqual(original);
  await scanStripePages("platform", async () => null);
  expect(f.cursor?.["after_id"]).toBeNull();
});

it("recovers a created refund after a database interruption and replaces a failed provider refund once", async () => {
  const provider: Stripe.Refund[] = [];
  const create = vi.fn(async (params: Stripe.RefundCreateParams) => {
    const refund = {
      id: `re_test${provider.length}`,
      status: "pending",
      payment_intent: "pi_test",
      amount: params.amount,
      metadata: params.metadata,
    } as Stripe.Refund;
    provider.push(refund);
    return refund;
  });
  const stripe = {
    refunds: {
      create,
      retrieve: vi.fn(async (id: string) => provider.find((r) => r.id === id)),
      list: vi.fn(async function* () {
        yield* provider;
      }),
    },
  } as unknown as Stripe;
  const input = { key: "qa_refund", intent: "pi_test", target: 2500 };
  f.failSave = true;
  await expect(recoverStripeRefund(stripe, input)).rejects.toThrow(
    "interrupted persistence",
  );
  expect(await recoverStripeRefund(stripe, input)).toMatchObject({
    id: "re_test0",
    status: "pending",
  });
  expect(create).toHaveBeenCalledTimes(1);
  provider[0]!.status = "failed";
  expect(await recoverStripeRefund(stripe, input)).toMatchObject({
    id: "re_test1",
    status: "pending",
  });
  expect(create).toHaveBeenLastCalledWith(
    expect.objectContaining({ amount: 2500 }),
    { idempotencyKey: "qa_refund:retry:re_test0" },
  );
  await recoverStripeRefund(stripe, input);
  expect(create).toHaveBeenCalledTimes(2);
});

it("reopens jobs for a currently failed refund and ignores superseded observations", async () => {
  const stripe = {
    refunds: {
      retrieve: vi.fn().mockResolvedValue({
        id: "re_failed",
        status: "failed",
        payment_intent: "pi_test",
        amount: 500,
        currency: "usd",
      }),
    },
  } as unknown as Stripe;
  await observeStripeRefund(stripe, "re_failed");
  expect(f.calls).toEqual(
    ["refund_jobs", "program_refund_requests", "creator_refund_jobs"].map(
      (name) => ({
        name,
        value: { completed_at: null },
      }),
    ),
  );
  f.calls = [];
  f.rpc.mockResolvedValue({ data: false, error: null });
  await observeStripeRefund(stripe, "re_failed");
  expect(f.calls).toEqual([]);
});

it("authenticates an Endive snapshot with the destination-specific secret and checks mode and scope", async () => {
  const stripe = new Stripe("sk_test_fixture", {
    apiVersion: STRIPE_API_VERSION,
  });
  const payload = JSON.stringify({
    ...event,
    livemode: false,
    api_version: STRIPE_API_VERSION,
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: "whsec_connect_fixture",
  });
  await expect(
    stripe.webhooks.constructEventAsync(
      payload,
      signature,
      "whsec_platform_fixture",
    ),
  ).rejects.toThrow();
  const decoded = await stripe.webhooks.constructEventAsync(
    payload,
    signature,
    "whsec_connect_fixture",
  );
  expect(decoded.api_version).toBe(STRIPE_API_VERSION);
  expect(stripeEventScopeMatches(decoded, false, true)).toBe(true);
  expect(stripeEventScopeMatches(decoded, true, true)).toBe(false);
  expect(stripeEventScopeMatches(decoded, false, false)).toBe(false);
});

it("adopts an exact interrupted transfer and flags an unexplained external reversal", async () => {
  const id = "10000000-0000-4000-8000-000000000081";
  f.earning = {
    id,
    trainer_slug: "qa-trainer",
    operation_kind: "transfer",
    operation_key: "earning:known",
    operation_amount: 225,
    transfer_id: null,
    transfer_reversed_cents: 0,
  };
  const retrieve = vi.fn().mockResolvedValue({
    id: "tr_test",
    destination: "acct_test",
    currency: "usd",
    amount: 225,
    amount_reversed: 0,
    metadata: { earning_id: id, tryumph_operation: "earning:known" },
  });
  const stripe = { transfers: { retrieve } } as unknown as Stripe;
  await reconcileStripeTransfer(stripe, "tr_test");
  expect(f.rpc).toHaveBeenCalledWith("finish_earning_operation", {
    p_id: id,
    p_key: "earning:known",
    p_provider_id: "tr_test",
  });
  f.earning = {
    ...f.earning,
    operation_kind: null,
    operation_key: null,
    transfer_id: "tr_test",
  };
  retrieve.mockResolvedValueOnce({
    id: "tr_test",
    destination: "acct_test",
    currency: "usd",
    amount: 225,
    amount_reversed: 25,
    metadata: { earning_id: id },
  });
  await reconcileStripeTransfer(stripe, "tr_test");
  expect(f.rpc).toHaveBeenLastCalledWith(
    "observe_stripe_state",
    expect.objectContaining({
      p_status: "manual_reversal_review",
      p_amount: 200,
    }),
  );
});

const unexpectedPlatformEvents = [
  "customer.bank_account.updated",
  "customer.card.updated",
  "transfer.canceled",
  "invoice.payment_succeeded",
  "customer.subscription.paused",
  "refund.unrecognized",
  "payout.paid",
];

function ignoredEvent(type: string, account?: string) {
  return {
    id: "evt_ignored",
    type,
    livemode: false,
    api_version: STRIPE_API_VERSION,
    ...(account && { account }),
    data: { object: { id: "fixture" } },
  } as Stripe.Event;
}

it("acknowledges signed non-allowlisted events without claiming them and still checks authentication", async () => {
  const stripe = new Stripe("sk_test_fixture");
  const destinations = [
    {
      route: PlatformRoute,
      secret: "whsec_platform_fixture",
      types: unexpectedPlatformEvents,
    },
    {
      route: ConnectRoute,
      secret: "whsec_connect_fixture",
      types: [
        "payout.unrecognized",
        "account.application.deauthorized",
        "transfer.reversed",
      ],
      account: "acct_fixture",
    },
  ];
  for (const { route, secret, types, account } of destinations) {
    const { POST } = route.options.server!.handlers as {
      POST(input: { request: Request }): Promise<Response>;
    };
    for (const type of types) {
      const payload = JSON.stringify(ignoredEvent(type, account));
      const header = stripe.webhooks.generateTestHeaderString({
        payload,
        secret,
      });
      const request = (signature: string) =>
        new Request("https://qa.example/webhook", {
          method: "POST",
          body: payload,
          headers: { "stripe-signature": signature },
        });
      expect((await POST({ request: request(header) })).status).toBe(200);
      expect((await POST({ request: request("invalid") })).status).toBe(401);
    }
  }
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.calls).toEqual([]);
});

it("skips unexpected events in direct dispatch and scheduled replay before touching Stripe or the ledger", async () => {
  const stripe = {} as Stripe;
  const events = unexpectedPlatformEvents.map((type) => ignoredEvent(type));
  for (const entry of events) await dispatchPlatformStripeEvent(stripe, entry);
  await dispatchConnectEvent(
    stripe,
    ignoredEvent("payout.unrecognized", "acct_fixture"),
  );
  await replayPlatformStripeEvents(stripe, false, platformStripeEvents, events);
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.calls).toEqual([]);

  f.rpc.mockResolvedValue({ data: "done", error: null });
  await replayPlatformStripeEvents(stripe, false, platformStripeEvents, [
    ...events,
    { ...ignoredEvent("transfer.reversed"), id: "evt_allowed" },
  ]);
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("claim_stripe_event", {
    p_id: "evt_allowed",
  });
});

it("keeps the signed snapshot route working when candidate Connect intake is closed", async () => {
  const candidatePost = (ConnectV2Route.options.server!.handlers as {
    POST(input: { request: Request }): Promise<Response>;
  }).POST;
  const snapshotPost = (ConnectRoute.options.server!.handlers as {
    POST(input: { request: Request }): Promise<Response>;
  }).POST;
  const origin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
  const candidate = new Request(`${origin}/api/public/webhooks/stripe/connect-v2`, {
    method: "POST", body: '{"id":"evt_candidate_closed"}',
  });
  expect((await candidatePost({ request: candidate })).status).toBe(404);
  expect(candidate.bodyUsed).toBe(false);
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.calls).toEqual([]);

  // A signed capability event for an unlinked synthetic account is acknowledged
  // by the snapshot route without calling a provider or financial ledger.
  f.trainer = null;
  f.rpc.mockResolvedValueOnce({ data: "snapshot-lease", error: null });
  const stripe = new Stripe("sk_test_fixture");
  const payload = JSON.stringify({
    ...ignoredEvent("capability.updated", "acct_fixture"), id: "evt_snapshot_after_close",
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload, secret: "whsec_connect_fixture",
  });
  const snapshot = new Request(`${origin}/api/public/webhooks/stripe/connect`, {
    method: "POST", body: payload, headers: { "stripe-signature": signature },
  });
  expect((await snapshotPost({ request: snapshot })).status).toBe(200);
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("claim_stripe_event", { p_id: "evt_snapshot_after_close" });
  expect(f.calls.map((call) => call.name)).toEqual(["stripe_event_processing"]);
});
