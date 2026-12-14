// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { dispatchAccountNotificationEmail, sendAccountNotificationEmail } from "./account-notification-email.server";

const mocks = vi.hoisted(() => ({ env: vi.fn(), rpc: vi.fn() }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: mocks.env }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
const configuration = { key: "fixture-key", from: "notify@tryumphgym.com", origin: "https://tryumph.example.invalid" };
const notice = { recipient: "member@example.invalid", kind: "progress", quiet_start: null, quiet_end: null, quiet_timezone: null };
let send: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  mocks.env.mockReset();
  mocks.rpc.mockReset();
  send = vi.fn<typeof fetch>();
});

it("leaves the queue untouched while email sending is disabled", async () => {
  await dispatchAccountNotificationEmail();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("does not send during overnight quiet hours or for an unrecognized event", async () => {
  await expect(sendAccountNotificationEmail("fixture-id", {
    ...notice, quiet_start: 22 * 60, quiet_end: 7 * 60, quiet_timezone: "America/Chicago",
  }, configuration, send, new Date("2026-12-05T06:00:00Z"))).resolves.toBe("quiet");
  await expect(sendAccountNotificationEmail("fixture-id", {
    ...notice, kind: "unknown",
  }, configuration, send)).resolves.toBe("cancelled");
  expect(send).not.toHaveBeenCalled();
});

it("reuses the same provider key and submits generic email until a valid receipt is returned", async () => {
  send.mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ unexpected: true }))
    .mockResolvedValueOnce(Response.json({ id: "synthetic-receipt" }));
  await expect(sendAccountNotificationEmail("fixture-id", notice, configuration, send)).resolves.toBe("retry");
  await expect(sendAccountNotificationEmail("fixture-id", notice, configuration, send)).resolves.toBe("retry");
  await expect(sendAccountNotificationEmail("fixture-id", notice, configuration, send)).resolves.toBe("delivered");
  for (const [url, request] of send.mock.calls) {
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(request?.headers).get("Idempotency-Key")).toBe("account-notice:fixture-id");
    const body = JSON.parse(String(request?.body));
    expect(body).toEqual({
      from: "Tryumph Gym <notify@tryumphgym.com>",
      to: ["member@example.invalid"], subject: "You have an update on Tryumph Gym",
      text: "Your weekly activity summary is available.\n\nSign in to read the update or change your notification preferences: https://tryumph.example.invalid/account",
    });
  }
});
