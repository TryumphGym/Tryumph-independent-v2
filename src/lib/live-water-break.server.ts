import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { liveClassParticipantActive } from "./live-class-chat.server";
import { usesQaLiveKitIsolation } from "./qa-livekit.server";
import { runtimeEnv } from "./runtime-env.server";

export function liveWaterBreaksEnabled() {
  return (
    !usesQaLiveKitIsolation() &&
    runtimeEnv("LIVE_CLASS_WATER_BREAKS_ENABLED") === "true"
  );
}

export async function liveWaterBreakActor(userId: string, session: string) {
  if (!liveWaterBreaksEnabled())
    throw new Error("Classroom water breaks unavailable");
  if (!(await liveClassParticipantActive(userId, session)))
    throw new Error("Connect to the classroom to use water breaks");
  return {
    database: supabaseAdmin,
    scope: { p_actor: userId, p_session: session },
  };
}
