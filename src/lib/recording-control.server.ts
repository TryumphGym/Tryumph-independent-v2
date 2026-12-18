import { usesQaLiveKitIsolation } from "./qa-livekit.server";
import { runtimeEnv } from "./runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
export async function completeClassShutdown(sessionId: string, userId: string) {
  if (usesQaLiveKitIsolation()) return false;
  const session = await supabaseAdmin
    .from("live_sessions")
    .select("trainer_id,status")
    .eq("id", sessionId)
    .single();
  if (session.error || session.data.trainer_id !== userId)
    throw new Error("Only the class owner can stop recording");
  if (!["ended", "cancelled"].includes(session.data.status))
    throw new Error("End the class before closing its room");
  const job = await supabaseAdmin.from("room_shutdown_jobs").select("completed_at")
    .eq("session_id", sessionId).maybeSingle();
  if (job.error || !job.data) throw new Error("Class shutdown has not been queued");
  if (job.data.completed_at) return true;
  const url = runtimeEnv("LIVEKIT_URL"),
    key = runtimeEnv("LIVEKIT_API_KEY"),
    secret = runtimeEnv("LIVEKIT_API_SECRET");
  if (!url || !key || !secret)
    throw new Error("LiveKit not configured; shutdown remains queued");
  const { EgressClient, RoomServiceClient } =
    await import("livekit-server-sdk");
  const base = url.replace(/^wss:/, "https:");
  const client = new EgressClient(base, key, secret);
  const recordings = await client.listEgress({
    roomName: `live-${sessionId}`,
    active: true,
  });
  for (const recording of recordings)
    await client.stopEgress(recording.egressId);
  // Room deletion is performed server-side, never via an attendee token.
  try {
    await new RoomServiceClient(base, key, secret).deleteRoom(
      `live-${sessionId}`,
    );
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.toLowerCase().includes("not found")
    )
      throw error;
  }
  const saved = await supabaseAdmin.from("room_shutdown_jobs")
    .update({ completed_at: new Date().toISOString() })
    .eq("session_id", sessionId).is("completed_at", null);
  if (saved.error) throw saved.error;
  return true;
}
