import type { EgressInfo, EncodedFileOutput } from "livekit-server-sdk";
import { usesQaLiveKitIsolation } from "./qa-livekit.server";
import { runtimeEnv } from "./runtime-env.server";

export function matchesTrainerRecording(
  recording: EgressInfo,
  roomName: string,
  identity: string,
  expected: EncodedFileOutput,
) {
  if (
    !recording.egressId ||
    recording.roomName !== roomName ||
    recording.request.case !== "participant"
  )
    return false;
  const request = recording.request.value;
  if (
    request.roomName !== roomName ||
    request.identity !== identity ||
    request.screenShare ||
    request.fileOutputs.length !== 1 ||
    request.streamOutputs.length ||
    request.segmentOutputs.length ||
    request.imageOutputs.length ||
    request.webhooks.length
  )
    return false;
  const file = request.fileOutputs[0];
  return (
    file?.filepath === expected.filepath &&
    file.fileType === expected.fileType &&
    file.output.case === "s3" &&
    expected.output.case === "s3" &&
    file.output.value.bucket === expected.output.value.bucket &&
    file.output.value.endpoint === expected.output.value.endpoint
  );
}

export async function startTrainerRecording(sessionId: string, userId: string) {
  if (usesQaLiveKitIsolation())
    throw new Error("Recording disabled for QA attendance");
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const { data: session, error } = await supabaseAdmin
    .from("live_sessions")
    .select("id,trainer_id,starts_at,status,recording_enabled")
    .eq("id", sessionId)
    .maybeSingle();
  if (
    error ||
    !session ||
    !session.recording_enabled ||
    !["scheduled", "live"].includes(session.status) ||
    session.trainer_id !== userId
  )
    throw new Error("Only the class trainer may record.");
  const start = new Date(session.starts_at).getTime();
  if (
    !Number.isFinite(start) ||
    Date.now() < start - 20 * 60000 ||
    Date.now() > start + 4 * 3600000
  )
    throw new Error("Outside the scheduled recording window");
  const eligibility = await supabaseAdmin.rpc("trainer_is_eligible", {
    p_user_id: userId,
    p_live: true,
  });
  if (eligibility.error || !eligibility.data)
    throw new Error("Trainer is no longer eligible");
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("live_recordings")
    .select("egress_id,status,object_key")
    .eq("session_id", sessionId)
    .eq("trainer_id", userId)
    .in("status", ["processing", "completed"])
    .limit(1)
    .maybeSingle();
  if (existingError) throw new Error("Recording status unavailable");
  const roomName = `live-${sessionId}`;
  const filepath = `live-recordings/${sessionId}/trainer.mp4`;
  // Keep previously completed recordings available. Legacy active room
  // composites cannot serve as proof of trainer-only capture.
  if (existing?.status === "completed")
    return { egressId: existing.egress_id, alreadyRecording: true };
  if (existing && existing.object_key !== filepath)
    throw new Error("An earlier recording is still being processed");
  const url = runtimeEnv("LIVEKIT_URL"),
    key = runtimeEnv("LIVEKIT_API_KEY"),
    secret = runtimeEnv("LIVEKIT_API_SECRET");
  const endpoint = runtimeEnv("R2_S3_ENDPOINT"),
    accessKey = runtimeEnv("R2_ACCESS_KEY_ID");
  const accessSecret = runtimeEnv("R2_SECRET_ACCESS_KEY"),
    bucket = runtimeEnv("R2_RECORDINGS_BUCKET");
  if (
    !url ||
    !key ||
    !secret ||
    !endpoint ||
    !accessKey ||
    !accessSecret ||
    !bucket
  )
    throw new Error(
      "LiveKit Egress / Cloudflare R2 recording is not configured",
    );
  const {
    EgressClient,
    EncodedFileOutput,
    S3Upload,
    EncodedFileType,
    ParticipantInfo_State,
    RoomServiceClient,
  } = await import("livekit-server-sdk");
  const base = url.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  const participant = await new RoomServiceClient(base, key, secret)
    .getParticipant(roomName, userId)
    .catch(() => null);
  if (
    participant?.identity !== userId ||
    participant.state !== ParticipantInfo_State.ACTIVE ||
    participant.permission?.canPublish !== true
  )
    throw new Error("Connect as the trainer before recording");
  const egressClient = new EgressClient(base, key, secret);
  if (!existing) {
    const reservation = await supabaseAdmin.rpc("reserve_class_recording", {
      p_session_id: sessionId,
    });
    if (reservation.error) throw reservation.error;
    if (!reservation.data) return { egressId: null, alreadyRecording: true };
  }
  const file = new EncodedFileOutput({
    fileType: EncodedFileType.MP4,
    filepath,
    output: {
      case: "s3",
      value: new S3Upload({
        accessKey,
        secret: accessSecret,
        bucket,
        region: "auto",
        endpoint,
        forcePathStyle: true,
      }),
    },
  });
  const active = await egressClient.listEgress({ roomName, active: true });
  const single = active.length === 1 ? active[0] : undefined;
  if (
    active.length > 1 ||
    (single && !matchesTrainerRecording(single, roomName, userId, file)) ||
    (single && existing && single.egressId !== existing.egress_id)
  )
    throw new Error("An unrecognized recording is active");
  if (existing) {
    if (!single) throw new Error("Recording status is awaiting confirmation");
    return { egressId: existing.egress_id, alreadyRecording: true };
  }

  const egress =
    single ??
    (await egressClient.startParticipantEgress(
      roomName,
      userId,
      { file },
      {
        screenShare: false,
      },
    ));
  if (!matchesTrainerRecording(egress, roomName, userId, file))
    throw new Error("LiveKit did not confirm trainer-only capture");
  const { error: saveError } = await supabaseAdmin
    .from("live_recordings")
    .upsert(
      {
        egress_id: egress.egressId,
        session_id: sessionId,
        trainer_id: userId,
        status: "processing",
        import_status: "pending",
        object_key: file.filepath,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "egress_id", ignoreDuplicates: true },
    );
  if (saveError) throw new Error(saveError.message);
  return { egressId: egress.egressId, alreadyRecording: Boolean(single) };
}
