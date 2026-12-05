// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { handleStripeV2Webhook } from "./stripe-connect-v2-webhook.server";
import { StripeV2NoticeError } from "./stripe-connect-v2.server";

const qa = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const f = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  create: vi.fn(),
  journal: vi.fn(),
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (key: string) => f.env[key],
}));
vi.mock("./stripe-client.server", () => ({ createStripeClient: f.create }));
vi.mock("./stripe-connect-v2-journal.server", () => ({
  journalStripeV2AccountNotice: f.journal,
}));

function post(body = '{"fixture":true}', signature = "signed", origin = qa) {
  return new Request(`${origin}/api/public/webhooks/stripe/connect-v2`, {
    method: "POST",
    body,
    headers: signature ? { "stripe-signature": signature } : {},
  });
}

beforeEach(() => {
  f.env = {
    STRIPE_CONNECT_V2_QA_WEBHOOK_ENABLED: "true",
    STRIPE_CONNECT_V2_WEBHOOK_SECRET: "thin-fixture",
    STRIPE_CONNECT_WEBHOOK_SECRET: "connect-fixture",
    STRIPE_WEBHOOK_SECRET: "platform-fixture",
    STRIPE_EXPECTED_MODE: "test",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
    APP_ORIGIN: qa,
    SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
  };
  f.create
    .mockReset()
    .mockReturnValue({ stripe: "stripe-fixture", live: false });
  f.journal.mockReset().mockResolvedValue("handled");
});

it("leaves the body untouched and returns 404 whenever the QA-only opt-in is absent or modified", async () => {
  const original = { ...f.env };
  for (const [key, value] of Object.entries({
    STRIPE_CONNECT_V2_QA_WEBHOOK_ENABLED: "",
    STRIPE_EXPECTED_MODE: "live",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "true",
    APP_ORIGIN: "https://tryumphgym.com",
    SUPABASE_URL: "https://other.supabase.co",
  })) {
    f.env = { ...original, [key]: value };
    const request = post();
    expect((await handleStripeV2Webhook(request)).status).toBe(404);
    expect(request.bodyUsed).toBe(false);
  }
  f.env = original;
  expect(
    (
      await handleStripeV2Webhook(
        post("", "signed", "https://some-other-origin.invalid"),
      )
    ).status,
  ).toBe(404);
  expect(f.create).not.toHaveBeenCalled();
  expect(f.journal).not.toHaveBeenCalled();
});

it("requires a separate signing secret and verified sandbox client before processing", async () => {
  for (const secret of ["", "connect-fixture", "platform-fixture"]) {
    f.env["STRIPE_CONNECT_V2_WEBHOOK_SECRET"] = secret;
    expect((await handleStripeV2Webhook(post())).status).toBe(503);
  }
  f.env["STRIPE_CONNECT_V2_WEBHOOK_SECRET"] = "thin-fixture";
  const unsigned = post("{}", "");
  expect((await handleStripeV2Webhook(unsigned)).status).toBe(401);
  expect(unsigned.bodyUsed).toBe(false);
  expect(f.create).not.toHaveBeenCalled();
  f.create.mockReturnValueOnce({ stripe: "wrong-client", live: true });
  expect((await handleStripeV2Webhook(post())).status).toBe(503);
  expect(f.journal).not.toHaveBeenCalled();
});

it("preserves the signature and body verbatim and enforces a byte limit before dispatch", async () => {
  f.env["STRIPE_CONNECT_V2_EXPECTED_CONTEXT"] = "acct_Fixture";
  const body = ' { "title": "Entrenamiento físico" }\n';
  const result = await handleStripeV2Webhook(post(body));
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(f.journal).toHaveBeenCalledExactlyOnceWith(
    "stripe-fixture",
    { body, signature: "signed" },
    { signingSecret: "thin-fixture", expectedContext: "acct_Fixture" },
  );
  expect((await handleStripeV2Webhook(post("é".repeat(32_769)))).status).toBe(
    413,
  );
  expect(f.journal).toHaveBeenCalledTimes(1);
});

it("separates malformed notifications, ignored events and retryable reconciliation", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    f.journal
      .mockRejectedValueOnce(
        new StripeV2NoticeError(401, "Invalid thin event signature"),
      )
      .mockRejectedValueOnce(
        new StripeV2NoticeError(400, "Unexpected thin event mode or context"),
      )
      .mockResolvedValueOnce("ignored")
      .mockResolvedValueOnce("unmapped")
      .mockRejectedValueOnce(new Error("private provider details"));
    for (const status of [401, 400, 200, 503, 500]) {
      const result = await handleStripeV2Webhook(post());
      expect(result.status).toBe(status);
      expect(await result.text()).not.toContain("private provider details");
    }
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Stripe v2 account reconciliation failed",
    );
  } finally {
    consoleError.mockRestore();
  }
});
