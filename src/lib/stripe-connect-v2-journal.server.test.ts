// @vitest-environment node
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { STRIPE_API_VERSION } from "./stripe-client.server";
import { journalStripeV2AccountNotice } from "./stripe-connect-v2-journal.server";

const accountId = "acct_ThinFixture";
const eventId = "evt_test_ThinFixture";
const trainerId = "synthetic-trainer";
const secret = "whsec_sandbox_thin_fixture";
const f = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), claim: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: f.from, rpc: f.rpc },
}));
vi.mock("./stripe-reconciliation.server", () => ({
  processStripeEvent: f.claim,
}));

it("passes signed identity through a namespaced durable event lease and candidate-only observation", async () => {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: { user_id: trainerId },
    error: null,
  });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  f.from.mockReturnValue({ select });
  f.claim.mockImplementation(async (_event, dispatch) => dispatch());
  f.rpc.mockResolvedValue({ data: true, error: null });
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      object: "v2.core.account",
      id: accountId,
      livemode: false,
      applied_configurations: [],
    }),
  );
  const stripe = new Stripe("sk_test_never_sent", {
    apiVersion: STRIPE_API_VERSION,
    httpClient: Stripe.createFetchHttpClient(fetch),
    maxNetworkRetries: 0,
  });
  const body = JSON.stringify({
    object: "v2.core.event",
    id: eventId,
    type: "v2.core.account.updated",
    created: "2026-12-04T12:00:00Z",
    context: null,
    livemode: false,
    related_object: { id: accountId, type: "v2.core.account" },
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload: body,
    secret,
  });
  await expect(
    journalStripeV2AccountNotice(
      stripe,
      { body, signature },
      { signingSecret: secret, expectedContext: null },
    ),
  ).resolves.toBe("handled");

  expect(f.from).toHaveBeenCalledExactlyOnceWith("trainer_accounts");
  expect(eq).toHaveBeenCalledExactlyOnceWith("stripe_account_id", accountId);
  expect(f.claim).toHaveBeenCalledExactlyOnceWith(
    { id: `v2-account:${eventId}` },
    expect.any(Function),
  );
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("observe_stripe_v2_account", {
    p_account_id: accountId,
    p_trainer_id: trainerId,
    p_status: "restricted",
    p_observed_at: expect.any(String),
  });
});
