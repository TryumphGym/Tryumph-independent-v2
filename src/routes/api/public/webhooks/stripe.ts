import type Stripe from "stripe";
import { createFileRoute } from "@tanstack/react-router";
import { runtimeEnv } from "@/lib/runtime-env.server";
import {
  createStripeClient,
  stripeEventScopeMatches,
} from "@/lib/stripe-client.server";
import {
  isPlatformStripeEvent,
  processStripeEvent,
} from "@/lib/stripe-reconciliation.server";
import { dispatchPlatformStripeEvent } from "@/lib/stripe-platform-events.server";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = runtimeEnv("STRIPE_WEBHOOK_SECRET");
        if (!runtimeEnv("STRIPE_SECRET_KEY") || !secret)
          return new Response("Stripe not configured", { status: 503 });
        let client: ReturnType<typeof createStripeClient>;
        try {
          client = createStripeClient();
        } catch {
          return new Response("Stripe runtime mode invalid", { status: 503 });
        }
        const { stripe, live } = client;
        let event: Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(
            await request.text(),
            request.headers.get("stripe-signature") ?? "",
            secret,
          );
        } catch {
          return new Response("Invalid signature", { status: 401 });
        }
        if (!stripeEventScopeMatches(event, live, false))
          return new Response("Unexpected Stripe event scope or mode", {
            status: 400,
          });
        if (!isPlatformStripeEvent(event.type)) return new Response("ok");
        try {
          await processStripeEvent(event, () =>
            dispatchPlatformStripeEvent(stripe, event),
          );
          return new Response("ok", { status: 200 });
        } catch (error) {
          console.error("Stripe event settlement failed", event.id, error);
          return new Response("Settlement failed; retry event", {
            status: 500,
          });
        }
      },
    },
  },
});
