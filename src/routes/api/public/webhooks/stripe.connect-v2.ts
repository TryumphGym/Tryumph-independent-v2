import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe/connect-v2")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleStripeV2Webhook } =
          await import("@/lib/stripe-connect-v2-webhook.server");
        return handleStripeV2Webhook(request);
      },
    },
  },
});
