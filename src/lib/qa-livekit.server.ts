import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { QA_LIVEKIT_ROOM } from "./qa-livekit-room";
import { runtimeEnv } from "./runtime-env.server";

const qaOrigin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const qaDatabase = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
const qaIdentities = new Set([
  "454d3acf-8878-4590-8f12-87c3dd908ef5",
  "aef066d4-3bd6-4c22-905d-64dd13fbe162",
]);

export function usesQaLiveKitIsolation() {
  return (
    runtimeEnv("LIVEKIT_QA_ATTENDANCE_ONLY") === "true" ||
    runtimeEnv("APP_ORIGIN") === qaOrigin ||
    runtimeEnv("SUPABASE_URL") === qaDatabase
  );
}

function qaAttendanceEnabled() {
  return (
    runtimeEnv("LIVEKIT_QA_ATTENDANCE_ONLY") === "true" &&
    runtimeEnv("APP_ORIGIN") === qaOrigin &&
    runtimeEnv("SUPABASE_URL") === qaDatabase &&
    runtimeEnv("STRIPE_EXPECTED_MODE") === "test" &&
    runtimeEnv("CREATOR_MEMBERSHIPS_ENABLED") === "false" &&
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") === "false" &&
    runtimeEnv("STRIPE_RECONCILIATION_ENABLED") === "false"
  );
}

function qaLiveKitCredentials() {
  const url = runtimeEnv("LIVEKIT_URL");
  const key = runtimeEnv("LIVEKIT_API_KEY");
  const secret = runtimeEnv("LIVEKIT_API_SECRET");
  if (!url || !key || !secret) throw new Error("LiveKit is not configured");
  return { url, key, secret };
}

export async function issueQaLiveKitToken(userId: string, room: string) {
  if (
    !qaAttendanceEnabled() ||
    room !== QA_LIVEKIT_ROOM ||
    !qaIdentities.has(userId)
  )
    throw new Error("QA attendance room access denied");

  const { url, key, secret } = qaLiveKitCredentials();
  const { AccessToken } = await import("livekit-server-sdk");
  const token = new AccessToken(key, secret, { identity: userId, ttl: 120 });
  token.addGrant({
    room: QA_LIVEKIT_ROOM,
    roomJoin: true,
    canPublish: false,
    canPublishData: false,
    canSubscribe: false,
    roomAdmin: false,
    roomRecord: false,
  });
  return {
    token: await token.toJwt(),
    url,
    isHost: false,
    isPrivate: false,
    waiting: false,
  };
}

export async function recordQaLiveKitAttendance(
  room: string,
  identity: string,
) {
  if (
    !qaAttendanceEnabled() ||
    room !== QA_LIVEKIT_ROOM ||
    !qaIdentities.has(identity)
  )
    return;

  const { url, key, secret } = qaLiveKitCredentials();
  const { RoomServiceClient } = await import("livekit-server-sdk");
  const participants = await new RoomServiceClient(
    url.replace(/^ws/, "http"),
    key,
    secret,
  ).listParticipants(QA_LIVEKIT_ROOM);
  if (!participants.some((participant) => participant.identity === identity))
    return;

  const { error } = await supabaseAdmin
    .from("qa_livekit_attendance")
    .upsert(
      { room_name: QA_LIVEKIT_ROOM, user_id: identity },
      { onConflict: "room_name,user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}
