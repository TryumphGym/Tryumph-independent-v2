import { createFileRoute } from "@tanstack/react-router";
import { runtimeEnv } from "@/lib/runtime-env.server";
import {
  createStripeClient,
  stripeEventScopeMatches,
} from "@/lib/stripe-client.server";
import {
  dispatchConnectEvent,
  isConnectStripeEvent,
  processStripeEvent,
} from "@/lib/stripe-reconciliation.server";

export const Route = createFileRoute("/api/public/webhooks/stripe/connect")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = runtimeEnv("STRIPE_CONNECT_WEBHOOK_SECRET");
        if (!secret || !runtimeEnv("STRIPE_SECRET_KEY"))
          return new Response("Stripe Connect not configured", { status: 503 });
        let client: ReturnType<typeof createStripeClient>;
        try {
          client = createStripeClient();
        } catch {
          return new Response("Stripe runtime mode invalid", { status: 503 });
        }
        const { stripe, live } = client;
        let event;
        try {
          event = await stripe.webhooks.constructEventAsync(
            await request.text(),
            request.headers.get("stripe-signature") ?? "",
            secret,
          );
        } catch {
          return new Response("Invalid signature", { status: 401 });
        }
        if (!stripeEventScopeMatches(event, live, true))
          return new Response("Unexpected Stripe event scope or mode", {
            status: 400,
          });
        if (!isConnectStripeEvent(event.type)) return new Response("ok");
        try {
          await processStripeEvent(event, () =>
            dispatchConnectEvent(stripe, event),
          );
          return new Response("ok");
        } catch (error) {
          console.error("Connect event reconciliation failed", event.id, error);
          return new Response("Reconciliation failed; retry event", {
            status: 500,
          });
        }
      },
    },
  },
});
