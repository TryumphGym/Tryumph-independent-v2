import { buildPushHTTPRequest } from "@pushforge/builder";
import type { Database } from "@/integrations/supabase/types";
import { isNotificationQuiet } from "./notification-quiet-hours";

export type LivePushDelivery =
  Database["public"]["Functions"]["claim_due_live_push_deliveries"]["Returns"][number];
type DeliveryResult =
  | { outcome: "delivered" | "skipped" | "gone" }
  | { outcome: "retry"; retryAt?: string };

const exactPushHosts = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
  "notify.windows.com",
]);
function knownPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (exactPushHosts.has(url.hostname) ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}

function parseRetryAfter(value: string | null, now: Date) {
  if (!value) return undefined;
  const delay = /^\d{1,7}$/.test(value)
    ? now.getTime() + Number(value) * 1000
    : Date.parse(value);
  return Number.isFinite(delay) && delay > now.getTime()
    ? new Date(delay).toISOString()
    : undefined;
}

export async function deliverLivePush(
  delivery: LivePushDelivery,
  privateJWK: JsonWebKey,
  send = fetch,
  now = new Date(),
): Promise<DeliveryResult> {
  const ttl = Math.min(
    300,
    Math.floor((Date.parse(delivery.cutoff) - now.getTime()) / 1000),
  );
  if (
    !Number.isFinite(ttl) ||
    ttl <= 0 ||
    !knownPushEndpoint(delivery.endpoint) ||
    isNotificationQuiet(delivery, now) ||
    isNotificationQuiet(delivery, new Date(delivery.fire_at))
  ) {
    return { outcome: "skipped" };
  }

  try {
    const tag = delivery.reminder_id.replaceAll("-", "");
    const req = await buildPushHTTPRequest({
      privateJWK,
      subscription: {
        endpoint: delivery.endpoint,
        keys: { p256dh: delivery.p256dh, auth: delivery.auth_key },
      },
      message: {
        payload: {
          title: "Tryumph Gym",
          body: "A live class you reserved starts soon.",
          url: "/live",
          tag,
        },
        adminContact: "mailto:mackenzie@tryumphgym.com",
        options: { ttl, topic: tag },
      },
    });
    const result = await send(req.endpoint, {
      method: "POST",
      headers: req.headers,
      body: req.body,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (result.ok) return { outcome: "delivered" };
    if (result.status === 404 || result.status === 410)
      return { outcome: "gone" };
    if ([401, 403, 408, 429].includes(result.status) || result.status >= 500) {
      const retryAt = parseRetryAfter(result.headers.get("Retry-After"), now);
      return retryAt ? { outcome: "retry", retryAt } : { outcome: "retry" };
    }
    return { outcome: "skipped" };
  } catch {
    return { outcome: "retry" };
  }
}

export async function dispatchLivePushReminders(configured: string) {
  let privateKey: JsonWebKey;
  try {
    privateKey = JSON.parse(configured) as JsonWebKey;
    if (!privateKey?.d || privateKey.kty !== "EC" || privateKey.crv !== "P-256")
      throw new Error("Invalid configuration");
  } catch {
    throw new Error("Push not configured");
  }
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const pending = await supabaseAdmin.rpc("claim_due_live_push_deliveries", {
    p_limit: 24,
  });
  if (pending.error) throw new Error("Reminder queue unavailable");

  let sent = 0;
  let failures = 0;
  for (let index = 0; index < pending.data.length; index += 6) {
    const results = await Promise.allSettled(
      pending.data.slice(index, index + 6).map(async (delivery) => {
        const result = await deliverLivePush(delivery, privateKey);
        const completed = await supabaseAdmin.rpc("finish_live_push_delivery", {
          p_reminder: delivery.reminder_id,
          p_endpoint: delivery.endpoint,
          p_lease: delivery.lease_token,
          p_outcome: result.outcome,
          ...(result.outcome === "retry" && result.retryAt
            ? { p_retry_at: result.retryAt }
            : {}),
          ...(result.outcome === "gone"
            ? { p_key: delivery.p256dh, p_auth: delivery.auth_key }
            : {}),
        });
        if (completed.error)
          throw new Error("Reminder result could not be saved");
        return completed.data && result.outcome === "delivered";
      }),
    );
    for (const result of results) {
      if (result.status === "rejected") failures++;
      else if (result.value) sent++;
    }
  }
  return { sent, failures };
}
