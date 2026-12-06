import { ParticipantInfo_State } from "livekit-server-sdk";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { roomService } from "./attendance.server";
import { usesQaLiveKitIsolation } from "./qa-livekit.server";
import { runtimeEnv } from "./runtime-env.server";

export function classroomChatEnabled() {
  return (
    !usesQaLiveKitIsolation() &&
    runtimeEnv("LIVE_CLASS_CHAT_ENABLED") === "true"
  );
}

/** Read-only provider presence plus the separate SQL attendance check. */
export async function classroomChatActor(userId: string, session: string) {
  if (
    !classroomChatEnabled() ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(session)
  )
    throw new Error("Classroom chat unavailable");
  const participant = await roomService()
    .getParticipant(`live-${session}`, userId)
    .catch(() => null);
  if (
    participant?.identity !== userId ||
    participant.state !== ParticipantInfo_State.ACTIVE ||
    participant.permission?.canSubscribe !== true
  )
    throw new Error("Connect to the classroom to use chat");
  return {
    database: supabaseAdmin,
    scope: { p_actor: userId, p_session: session },
  };
}
