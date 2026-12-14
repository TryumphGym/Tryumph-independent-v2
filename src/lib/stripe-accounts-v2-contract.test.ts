// @vitest-environment node
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { STRIPE_API_VERSION } from "./stripe-client.server";

const accountId = "acct_v2_synthetic";
const refreshUrl = "https://staging.tryumph.invalid/studio?payouts=retry";
const returnUrl = "https://staging.tryumph.invalid/studio?payouts=done";
const date = "2026-12-04T12:00:00.000Z";

function clientWithResponses(...replies: object[]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("Unexpected offline Stripe request");
    return Response.json(reply);
  });
  const stripe = new Stripe("sk_test_fixture_never_used", {
    apiVersion: STRIPE_API_VERSION,
    httpClient: Stripe.createFetchHttpClient(fetch),
    maxNetworkRetries: 0,
  });
  const request = (index: number) => {
    const [url, options] = fetch.mock.calls[index]!;
    return {
      url: new URL(String(url)),
      options,
      headers: new Headers(options?.headers),
    };
  };
  return { stripe, fetch, request };
}

it("serializes the proposed v2 recipient creation and hosted onboarding link with the pinned SDK", async () => {
  const { stripe, request, fetch } = clientWithResponses(
    { id: accountId, livemode: false },
    {
      object: "v2.core.account_link",
      account: accountId,
      livemode: false,
      created: date,
      expires_at: "2026-12-04T12:10:00.000Z",
      url: "https://accounts.stripe.com/mock",
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          configurations: ["recipient"],
          refresh_url: refreshUrl,
          return_url: returnUrl,
        },
      },
    },
  );
  const account = await stripe.v2.core.accounts.create(
    {
      contact_email: "trainer@example.invalid",
      dashboard: "express",
      defaults: {
        responsibilities: {
          fees_collector: "application",
          losses_collector: "application",
        },
      },
      identity: { country: "US" },
      configuration: {
        recipient: {
          capabilities: {
            stripe_balance: { stripe_transfers: { requested: true } },
          },
        },
      },
      include: ["configuration.recipient", "defaults", "requirements"],
      metadata: { user_id: "local_fixture" },
    },
    { idempotencyKey: "connect-v2:local_fixture" },
  );
  const createdLink = await stripe.v2.core.accountLinks.create({
    account: account.id,
    use_case: {
      type: "account_onboarding",
      account_onboarding: { refresh_url: refreshUrl, return_url: returnUrl },
    },
  });

  const creation = request(0);
  expect(creation.url.pathname).toBe("/v2/core/accounts");
  expect(creation.headers.get("stripe-version")).toBe(STRIPE_API_VERSION);
  expect(creation.headers.get("idempotency-key")).toBe(
    "connect-v2:local_fixture",
  );
  expect(JSON.parse(String(creation.options?.body))).toMatchObject({
    dashboard: "express",
    contact_email: "trainer@example.invalid",
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: { stripe_transfers: { requested: true } },
        },
      },
    },
  });
  const link = request(1);
  expect(link.url.pathname).toBe("/v2/core/account_links");
  expect(link.headers.get("stripe-version")).toBe("2026-11-18.endive");
  expect(JSON.parse(String(link.options?.body))).toEqual({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: { refresh_url: refreshUrl, return_url: returnUrl },
    },
  });
  expect(createdLink).toMatchObject({
    object: "v2.core.account_link",
    account: accountId,
    livemode: false,
    use_case: { account_onboarding: { configurations: ["recipient"] } },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("uses the same synthetic account ID in v2 retrieval and existing v1 ledger operations", async () => {
  const { stripe, request } = clientWithResponses(
    { id: accountId, livemode: false },
    {
      id: accountId,
      capabilities: { transfers: "active" },
      payouts_enabled: true,
    },
    { id: "tr_synthetic", destination: accountId },
    { id: "trr_synthetic", transfer: "tr_synthetic" },
    { id: "po_synthetic", status: "paid" },
  );
  await stripe.v2.core.accounts.retrieve(accountId, {
    include: ["configuration.recipient", "requirements"],
  });
  await stripe.accounts.retrieve(accountId);
  await stripe.transfers.create(
    { amount: 500, currency: "usd", destination: accountId },
    { idempotencyKey: "local:transfer" },
  );
  await stripe.transfers.createReversal(
    "tr_synthetic",
    { amount: 500 },
    { idempotencyKey: "local:reversal" },
  );
  await stripe.payouts.retrieve(
    "po_synthetic",
    {},
    { stripeAccount: accountId },
  );

  expect(request(0).url.pathname).toBe(`/v2/core/accounts/${accountId}`);
  expect([...request(0).url.searchParams]).toEqual([
    ["include[0]", "configuration.recipient"],
    ["include[1]", "requirements"],
  ]);
  expect(request(1).url.pathname).toBe(`/v1/accounts/${accountId}`);
  expect(request(2).url.pathname).toBe("/v1/transfers");
  expect(
    new URLSearchParams(String(request(2).options?.body)).get("destination"),
  ).toBe(accountId);
  expect(request(2).headers.get("idempotency-key")).toBe("local:transfer");
  expect(request(3).url.pathname).toBe("/v1/transfers/tr_synthetic/reversals");
  expect(request(3).headers.get("idempotency-key")).toBe("local:reversal");
  expect(request(4).url.pathname).toBe("/v1/payouts/po_synthetic");
  expect(request(4).headers.get("stripe-account")).toBe(accountId);
});

it("authenticates a v2 thin event with the separate secret and rejects snapshot parsing", async () => {
  const { stripe, fetch } = clientWithResponses();
  const type =
    "v2.core.account[configuration.recipient].capability_status_updated";
  const payload = JSON.stringify({
    id: "evt_thin_fixture",
    object: "v2.core.event",
    type,
    created: date,
    livemode: false,
    related_object: {
      id: accountId,
      type: "v2.core.account",
      url: `/v2/core/accounts/${accountId}`,
    },
  });
  const secret = "whsec_thin_fixture";
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const event = await stripe.parseEventNotificationAsync(
    payload,
    header,
    secret,
  );
  expect(event).toMatchObject({
    type,
    livemode: false,
    related_object: { id: accountId },
  });
  await expect(
    stripe.parseEventNotificationAsync(
      payload,
      header,
      "whsec_snapshot_fixture",
    ),
  ).rejects.toThrow();
  await expect(
    stripe.webhooks.constructEventAsync(payload, header, secret),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
