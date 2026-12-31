import { createFileRoute } from "@tanstack/react-router";
import { handleLiveSponsorReceipt } from "@/lib/live-sponsor-receipt.server";

export const Route = createFileRoute("/api/public/webhooks/ads/live-sponsor")({
  server: {
    handlers: {
      POST: ({ request }) => handleLiveSponsorReceipt(request),
    },
  },
});
