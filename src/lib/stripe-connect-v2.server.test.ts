// @vitest-environment node
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { STRIPE_API_VERSION } from "./stripe-client.server";
import { processStripeV2AccountNotice } from "./stripe-connect-v2.server";

const accountId = "acct_SyntheticRecipient1";
const trainerId = "synthetic-trainer";
const thinSecret = "whsec_synthetic_thin";
const active = {
  object: "v2.core.account",
  id: accountId,
  livemode: false,
  applied_configurations: ["recipient"],
  configuration: {
    recipient: {
      applied: true,
      capabilities: {
        stripe_balance: {
          stripe_transfers: { status: "active" },
          payouts: { status: "active" },
        },
      },
    },
  },
};

function fixture() {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const stripe = new Stripe("sk_test_never_sent", {
    apiVersion: STRIPE_API_VERSION,
    httpClient: Stripe.createFetchHttpClient(fetch),
    maxNetworkRetries: 0,
  });
  const completed = new Set<string>();
  const store = {
    trainerForAccount: vi.fn(
      async (_accountId: string) => trainerId as string | null,
    ),
    processEvent: vi.fn(async (id: string, run: () => Promise<void>) => {
      if (completed.has(id)) return;
      await run();
      completed.add(id);
    }),
    observeAccount: vi.fn(async () => {}),
  };
  const deliver = (overrides = {}, secret = thinSecret) => {
    const body = JSON.stringify({
      object: "v2.core.event",
      id: "evt_test_thin1",
      type: "v2.core.account.updated",
      created: "2026-12-04T12:00:00.000Z",
      context: null,
      livemode: false,
      related_object: {
        id: accountId,
        type: "v2.core.account",
        url: "https://invalid.example/never-follow",
      },
      ...overrides,
    });
    return processStripeV2AccountNotice(
      stripe,
      {
        body,
        signature: stripe.webhooks.generateTestHeaderString({
          payload: body,
          secret,
        }),
      },
      { signingSecret: thinSecret, expectedContext: null },
      store,
    );
  };
  return { fetch, store, deliver };
}

it("reconciles one fresh account observation across duplicate thin deliveries", async () => {
  const f = fixture();
  f.fetch.mockResolvedValueOnce(Response.json(active));
  await expect(f.deliver()).resolves.toBe("handled");
  await expect(f.deliver()).resolves.toBe("handled");
  expect(f.fetch).toHaveBeenCalledTimes(1);
  const url = new URL(String(f.fetch.mock.calls[0]![0]));
  expect(url.hostname).toBe("api.stripe.com");
  expect(url.pathname).toBe(`/v2/core/accounts/${accountId}`);
  expect([...url.searchParams]).toEqual([
    ["include[0]", "configuration.recipient"],
    ["include[1]", "requirements"],
  ]);
  expect(f.store.observeAccount).toHaveBeenCalledExactlyOnceWith({
    accountId,
    trainerId,
    status: "ready",
    observedAt: expect.any(String),
  });
});

it("does no lookup or state work for a foreign signature, context, mode, or event type", async () => {
  const f = fixture();
  await expect(f.deliver({}, "whsec_snapshot_fixture")).rejects.toThrow();
  await expect(f.deliver({ livemode: true })).rejects.toThrow(
    "mode or context",
  );
  await expect(f.deliver({ context: "acct_OtherPlatform" })).rejects.toThrow(
    "mode or context",
  );
  await expect(f.deliver({ type: "v1.payout.paid" })).resolves.toBe("ignored");
  await expect(
    f.deliver({
      related_object: { id: "acct_../wrong", type: "v2.core.account" },
    }),
  ).rejects.toThrow("identity");
  expect(f.store.trainerForAccount).not.toHaveBeenCalled();
  expect(f.store.processEvent).not.toHaveBeenCalled();
  expect(f.store.observeAccount).not.toHaveBeenCalled();
  expect(f.fetch).not.toHaveBeenCalled();
});

it("does not claim or fetch an account without a local trainer mapping", async () => {
  const f = fixture();
  f.store.trainerForAccount.mockResolvedValueOnce(null);
  await expect(f.deliver()).resolves.toBe("unmapped");
  expect(f.store.processEvent).not.toHaveBeenCalled();
  expect(f.fetch).not.toHaveBeenCalled();
});

it("retries a failed read and uses current restricted state even for an older signed event", async () => {
  const f = fixture();
  f.fetch
    .mockResolvedValueOnce(
      Response.json({ error: { message: "temporary" } }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json(active))
    .mockResolvedValueOnce(Response.json({ ...active, configuration: {} }));
  await expect(f.deliver()).rejects.toThrow();
  expect(f.store.observeAccount).not.toHaveBeenCalled();
  await expect(f.deliver()).resolves.toBe("handled");
  await expect(
    f.deliver({
      id: "evt_test_older",
      created: "2026-11-01T12:00:00.000Z",
      type: "v2.core.account[configuration.recipient].capability_status_updated",
    }),
  ).resolves.toBe("handled");
  expect(f.store.observeAccount).toHaveBeenLastCalledWith(
    expect.objectContaining({ status: "restricted" }),
  );
});

it("rejects a mismatched provider response and only revokes readiness on verified closure", async () => {
  const f = fixture();
  f.fetch
    .mockResolvedValueOnce(Response.json({ ...active, id: "acct_Foreign" }))
    .mockResolvedValueOnce(Response.json(active))
    .mockResolvedValueOnce(
      Response.json({ ...active, closed: true, configuration: {} }),
    );
  const closed = { type: "v2.core.account.closed" };
  await expect(f.deliver(closed)).rejects.toThrow("account response");
  await expect(f.deliver(closed)).rejects.toThrow("closure");
  expect(f.store.observeAccount).not.toHaveBeenCalled();
  await expect(f.deliver(closed)).resolves.toBe("handled");
  expect(f.store.observeAccount).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ status: "deleted" }),
  );
});
