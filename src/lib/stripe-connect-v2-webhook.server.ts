import { runtimeEnv } from "./runtime-env.server";
import { createStripeClient } from "./stripe-client.server";
import { journalStripeV2AccountNotice } from "./stripe-connect-v2-journal.server";
import { StripeV2NoticeError } from "./stripe-connect-v2.server";

const maxNoticeBytes = 65_536;
const qaOrigin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";

function reply(message: string, status = 200) {
  return new Response(message, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readThinNotice(request: Request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const text = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return body + text.decode();
      bytes += chunk.value.byteLength;
      if (bytes > maxNoticeBytes) {
        await reader.cancel();
        return null;
      }
      body += text.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function handleStripeV2Webhook(request: Request) {
  if (
    runtimeEnv("STRIPE_CONNECT_V2_QA_WEBHOOK_ENABLED") !== "true" ||
    runtimeEnv("APP_ORIGIN") !== qaOrigin ||
    new URL(request.url).origin !== qaOrigin ||
    runtimeEnv("SUPABASE_URL") !== "https://nrnivekaxbmkkpvyuwyp.supabase.co" ||
    runtimeEnv("STRIPE_EXPECTED_MODE") !== "test" ||
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") !== "false"
  )
    return reply("Not found", 404);

  const secret = runtimeEnv("STRIPE_CONNECT_V2_WEBHOOK_SECRET");
  if (
    !secret ||
    secret === runtimeEnv("STRIPE_CONNECT_WEBHOOK_SECRET") ||
    secret === runtimeEnv("STRIPE_WEBHOOK_SECRET")
  )
    return reply("Stripe thin event endpoint unavailable", 503);

  const signature = request.headers.get("stripe-signature");
  if (!signature) return reply("Missing signature", 401);

  let client: ReturnType<typeof createStripeClient>;
  try {
    client = createStripeClient();
  } catch {
    return reply("Stripe test runtime unavailable", 503);
  }
  if (client.live) return reply("Stripe test runtime unavailable", 503);

  let body: string | null;
  try {
    body = await readThinNotice(request);
  } catch {
    return reply("Invalid thin event body", 400);
  }
  if (body === null) return reply("Thin event exceeds maximum size", 413);

  try {
    const outcome = await journalStripeV2AccountNotice(
      client.stripe,
      { body, signature },
      {
        signingSecret: secret,
        expectedContext:
          runtimeEnv("STRIPE_CONNECT_V2_EXPECTED_CONTEXT") || null,
      },
    );
    if (outcome === "unmapped")
      return reply("Connect account linkage unavailable; retry event", 503);
    return reply("ok");
  } catch (error) {
    if (error instanceof StripeV2NoticeError)
      return reply(error.message, error.status);
    console.error("Stripe v2 account reconciliation failed");
    return reply("Reconciliation failed; retry event", 500);
  }
}
