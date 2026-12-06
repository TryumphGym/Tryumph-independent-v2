import { beforeEach, expect, it, vi } from "vitest";
import {
  deliverLivePush,
  type LivePushDelivery,
} from "./live-push-delivery.server";

const provider = vi.hoisted(() => ({ build: vi.fn() }));
vi.mock("@pushforge/builder", () => ({ buildPushHTTPRequest: provider.build }));
const now = new Date("2026-12-05T18:00:00.000Z");
const item: LivePushDelivery = {
  reminder_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  endpoint: "https://fcm.googleapis.com/fcm/send/synthetic",
  p256dh: "fixture-key",
  auth_key: "fixture-auth",
  lease_token: "lease",
  body: "Synthetic class starts soon.",
  fire_at: now.toISOString(),
  cutoff: "2026-12-05T18:00:57.000Z",
  quiet_start: null,
  quiet_end: null,
  quiet_timezone: null,
};
const key: JsonWebKey = {};
beforeEach(() => {
  provider.build.mockReset().mockResolvedValue({
    endpoint: item.endpoint,
    headers: {},
    body: new ArrayBuffer(0),
  });
});

it("sets a stable collapse topic and notification tag and keeps TTL before the cutoff", async () => {
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
  await expect(deliverLivePush(item, key, send, now)).resolves.toEqual({
    outcome: "delivered",
  });
  expect(provider.build).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.objectContaining({
        payload: expect.objectContaining({
          tag: "aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa",
        }),
        options: { ttl: 57, topic: "aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa" },
      }),
    }),
  );
  expect(send).toHaveBeenCalledWith(
    item.endpoint,
    expect.objectContaining({ redirect: "error", method: "POST" }),
  );
});

it("retries transient provider status and timeouts but classifies expired endpoint responses separately", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "20" } }),
    )
    .mockRejectedValueOnce(new Error("timed out"))
    .mockResolvedValueOnce(new Response(null, { status: 410 }));
  expect(await deliverLivePush(item, key, send, now)).toEqual({
    outcome: "retry",
    retryAt: "2026-12-05T18:00:20.000Z",
  });
  expect(await deliverLivePush(item, key, send, now)).toEqual({
    outcome: "retry",
  });
  expect(await deliverLivePush(item, key, send, now)).toEqual({
    outcome: "gone",
  });
});

it("does not contact any push provider for quiet, late or untrusted destinations", async () => {
  const send = vi.fn();
  expect(
    await deliverLivePush(
      {
        ...item,
        quiet_start: 720,
        quiet_end: 780,
        quiet_timezone: "America/Chicago",
      },
      key,
      send,
      now,
    ),
  ).toEqual({ outcome: "skipped" });
  expect(
    await deliverLivePush(
      { ...item, cutoff: now.toISOString() },
      key,
      send,
      now,
    ),
  ).toEqual({ outcome: "skipped" });
  expect(
    await deliverLivePush(
      { ...item, endpoint: "https://unknown.example.test/" },
      key,
      send,
      now,
    ),
  ).toEqual({ outcome: "skipped" });
  expect(send).not.toHaveBeenCalled();
  expect(provider.build).not.toHaveBeenCalled();
});
