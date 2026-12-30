// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createQaForwardRecovery } from "../../scripts/qa-forward-recovery.mjs";

const origin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const bindings = {
  APP_ORIGIN: origin,
  SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
  STRIPE_EXPECTED_MODE: "test",
  STRIPE_NEW_COLLECTION_PAUSED: "true",
  LIVEKIT_QA_ATTENDANCE_ONLY: "true",
};
const withBindings = (_env: unknown, operation: () => Response | Promise<Response>) => operation();

describe("QA forward recovery Worker", () => {
  it("delegates ordinary pages and server actions to the compatible application", async () => {
    const fetch = vi.fn<(request: Request, env: unknown, context: unknown) => Response>(
      () => new Response("compatible application"),
    );
    const worker = createQaForwardRecovery({ fetch }, withBindings);
    const installed = { ...bindings, STRIPE_SECRET_KEY: "synthetic", SUPABASE_SERVICE_ROLE_KEY: "local" };
    for (const path of ["/", "/admin", "/_serverFn/opaque", "/api/public/trainers"]) {
      const request = new Request(origin + path);
      const context = {};
      expect(await (await worker.fetch(request, installed, context)).text()).toBe("compatible application");
      expect(fetch).toHaveBeenLastCalledWith(request, expect.objectContaining({
        SUPABASE_SERVICE_ROLE_KEY: "local",
      }), context);
      expect(fetch.mock.calls.at(-1)?.[1]).not.toHaveProperty("STRIPE_SECRET_KEY");
    }
  });

  it("fails closed on wrong origin, unsafe binding values and provider ingress", async () => {
    const fetch = vi.fn();
    const worker = createQaForwardRecovery({ fetch }, withBindings);
    for (const [url, env] of [
      ["https://wrong.invalid", bindings],
      [origin, { ...bindings, STRIPE_NEW_COLLECTION_PAUSED: "false" }],
      [origin, { ...bindings, STRIPE_RECONCILIATION_ENABLED: "true" }],
      [origin, { ...bindings, SUPABASE_URL: "https://wrong.invalid" }],
      [origin, { ...bindings, RECORDING_IMPORTS: {} }],
      [origin + "/api/public/webhooks/stripe", bindings],
      [origin + "/%61pi/public/webhooks/livekit", bindings],
      [origin + "/api/bunny-upload", bindings],
    ] as const) {
      const response = await worker.fetch(new Request(url), env, {});
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("300");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("holds background work without acknowledging it", () => {
    const application = { fetch: vi.fn(), scheduled: vi.fn(), queue: vi.fn() };
    const worker = createQaForwardRecovery(application, withBindings);
    const retryAll = vi.fn();
    worker.scheduled();
    worker.queue({ retryAll });
    expect(retryAll).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(application.scheduled).not.toHaveBeenCalled();
    expect(application.queue).not.toHaveBeenCalled();
  });
});
