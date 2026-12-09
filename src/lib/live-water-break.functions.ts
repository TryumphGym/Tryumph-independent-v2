import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const scope = z.object({ sessionId: z.uuid() });
const waterBreakState = z.object({
  isHost: z.boolean(),
  breakId: z.uuid().nullable(),
  endsAt: z.iso.datetime({ offset: true }).nullable(),
  serverTime: z.iso.datetime({ offset: true }),
});

export const getLiveWaterBreakState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { liveWaterBreakActor, liveWaterBreaksEnabled } =
      await import("./live-water-break.server");
    if (!liveWaterBreaksEnabled()) return null;
    const { database, scope } = await liveWaterBreakActor(
      context.userId,
      data.sessionId,
    );
    const result = await database.rpc("read_live_water_break", scope);
    if (result.error) throw new Error("Classroom water breaks unavailable");
    return waterBreakState.parse(result.data);
  });

export const setLiveWaterBreakState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({ breakId: z.uuid(), action: z.enum(["start", "resume"]) }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { liveWaterBreakActor } = await import("./live-water-break.server");
    const { database, scope } = await liveWaterBreakActor(
      context.userId,
      data.sessionId,
    );
    const result = await database.rpc("set_live_water_break", {
      ...scope,
      p_break: data.breakId,
      p_action: data.action,
    });
    if (result.error)
      throw new Error("Could not change the classroom water break");
    return waterBreakState.parse(result.data);
  });
