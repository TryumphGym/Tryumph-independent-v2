import { createFileRoute } from "@tanstack/react-router";
import { dispatchLivePushReminders } from "@/lib/live-push-delivery.server";
import { usesQaLiveKitIsolation } from "@/lib/qa-livekit.server";
import { runtimeEnv } from "@/lib/runtime-env.server";

export const Route = createFileRoute("/api/public/hooks/push-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (usesQaLiveKitIsolation())
          return new Response("Not found", { status: 404 });
        const token = request.headers.get("x-cron-token");
        if (!token) return new Response("Unauthorized", { status: 401 });
        const { supabaseAdmin } =
          await import("@/integrations/supabase/client.server");
        const expected = await supabaseAdmin
          .from("cron_tokens")
          .select("token")
          .eq("name", "push")
          .single();
        if (expected.error)
          return new Response("Scheduler unavailable", { status: 503 });
        if (token !== expected.data.token)
          return new Response("Unauthorized", { status: 401 });

        const configured = runtimeEnv("VAPID_PRIVATE_JWK");
        if (!configured)
          return new Response("Push not configured", { status: 503 });
        try {
          const { sent, failures } =
            await dispatchLivePushReminders(configured);
          return Response.json({ sent }, { status: failures ? 503 : 200 });
        } catch {
          return new Response("Reminder delivery unavailable", { status: 503 });
        }
      },
    },
  },
});
