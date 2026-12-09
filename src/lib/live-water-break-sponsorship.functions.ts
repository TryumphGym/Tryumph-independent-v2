import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const placement = z.object({ sessionId: z.uuid(), breakId: z.uuid() });

export const getLiveBreakSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(placement)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { liveSponsorship } =
      await import("./live-water-break-sponsorship.server");
    try {
      const provider = await liveSponsorship(context.userId, data);
      return (await provider?.issue()) ?? null;
    } catch {
      return null;
    }
  });

export const recordLiveBreakSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    placement.extend({
      slotId: z.uuid(),
      event: z.enum(["impression", "complete"]),
    }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { liveSponsorship } =
      await import("./live-water-break-sponsorship.server");
    try {
      const provider = await liveSponsorship(context.userId, data);
      return (await provider?.record(data.slotId, data.event)) ?? false;
    } catch {
      return false;
    }
  });
