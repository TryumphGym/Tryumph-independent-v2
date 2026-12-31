// @vitest-environment node
import { createHmac } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { handleLiveSponsorReceipt } from "./live-sponsor-receipt.server";

const { rpc, bindings } = vi.hoisted(() => ({
  rpc: vi.fn(),
  bindings: new Map<string, string>(),
}));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (name: string) => bindings.get(name) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));

const secret = "private-fixture-live-sponsor-signing-key";
const slot = "10000000-0000-4000-8000-000000000007";
const event = () => ({
  source: "test-sponsor",
  receiptReference: "receipt-100",
  deliverySlot: slot,
  revision: 1,
  evidenceReference: "provider-batch/123",
  grossCents: 1001,
  feeCents: 100,
  timestamp: Date.now(),
});

function sign(body: string, key = secret) {
  return createHmac("sha256", key).update(body).digest("hex");
}

function request(body: string, signature = sign(body)) {
  return new Request("https://fixture.invalid/api/public/webhooks/ads/live-sponsor", {
    method: "POST",
    body,
    headers: { "x-tryumph-signature": signature },
  });
}

beforeEach(() => {
  bindings.clear();
  bindings.set("LIVE_SPONSOR_RECEIPTS_ENABLED", "true");
  bindings.set("LIVE_SPONSOR_RECEIPT_SOURCE", "test-sponsor");
  bindings.set("LIVE_SPONSOR_RECEIPT_SECRET", secret);
  rpc.mockReset().mockResolvedValue({ data: slot, error: null });
});

it("fails closed when disabled, unconfigured or sharing the on-demand signing key", async () => {
  const body = JSON.stringify(event());
  bindings.delete("LIVE_SPONSOR_RECEIPTS_ENABLED");
  expect((await handleLiveSponsorReceipt(request(body))).status).toBe(404);
  bindings.set("LIVE_SPONSOR_RECEIPTS_ENABLED", "true");
  bindings.set("AD_SETTLEMENT_WEBHOOK_SECRET", secret);
  expect((await handleLiveSponsorReceipt(request(body))).status).toBe(503);
  bindings.delete("AD_SETTLEMENT_WEBHOOK_SECRET");
  bindings.delete("LIVE_SPONSOR_RECEIPT_SOURCE");
  expect((await handleLiveSponsorReceipt(request(body))).status).toBe(503);
  expect(rpc).not.toHaveBeenCalled();
});

it("rejects changed bytes, oversized payloads, expired receipts and unrelated provider sources", async () => {
  const body = JSON.stringify(event());
  expect((await handleLiveSponsorReceipt(request(body + " ", sign(body)))).status).toBe(401);
  expect((await handleLiveSponsorReceipt(request("x".repeat(8193)))).status).toBe(413);
  for (const invalid of [
    { timestamp: Date.now() - 301_000 }, { source: "different-network" },
    { feeCents: 1002 }, { grossCents: "1001" }, { trainerId: slot },
  ]) {
    expect((await handleLiveSponsorReceipt(request(JSON.stringify({ ...event(), ...invalid })))).status).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
});

it("sends receipt identity, actual fees and each revision to the existing ledger", async () => {
  const first = JSON.stringify(event());
  for (let retry = 0; retry < 2; retry++) {
    const result = await handleLiveSponsorReceipt(request(first));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ accepted: true });
  }
  const correction = JSON.stringify({ ...event(), revision: 2, grossCents: 0, feeCents: 0 });
  expect((await handleLiveSponsorReceipt(request(correction))).status).toBe(200);
  expect(rpc.mock.calls).toEqual([1, 1, 2].map((revision) => [
    "record_live_sponsor_reconciliation",
    {
      p_source: "test-sponsor", p_receipt: "receipt-100", p_slot: slot,
      p_revision: revision, p_evidence: "provider-batch/123",
      p_gross: revision === 1 ? 1001 : 0, p_fee: revision === 1 ? 100 : 0,
    },
  ]));
});

it("returns a retryable failure without acknowledging an uncommitted receipt", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "private ledger detail" } });
  const result = await handleLiveSponsorReceipt(request(JSON.stringify(event())));
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("private ledger detail");
});
