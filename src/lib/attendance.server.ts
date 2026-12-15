import {
  qaSandboxRoomService,
  usesQaLiveKitIsolation,
} from "./qa-livekit.server";
import {
  RoomServiceClient,
  TrackSource,
  type UpdateParticipantOptions,
} from "livekit-server-sdk";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runtimeEnv } from "./runtime-env.server";
import { activeLiveKitParticipantIds } from "./livekit-presence.server";

export function roomService() {
  if (usesQaLiveKitIsolation()) throw new Error("QA permits attendance only");
  const url = runtimeEnv("LIVEKIT_URL"),
    key = runtimeEnv("LIVEKIT_API_KEY"),
    secret = runtimeEnv("LIVEKIT_API_SECRET");
  if (!url || !key || !secret) throw new Error("LiveKit is not configured");
  return new RoomServiceClient(url.replace(/^ws/, "http"), key, secret);
}

export type AttendanceRoomService = Pick<
  RoomServiceClient,
  "listParticipants" | "deleteRoom" | "removeParticipant"
> & {
  updateParticipant(
    room: string,
    identity: string,
    options: UpdateParticipantOptions,
  ): ReturnType<RoomServiceClient["updateParticipant"]>;
};

export async function roomServiceForAttendance(
  room: string,
  identity: string,
): Promise<AttendanceRoomService> {
  return usesQaLiveKitIsolation()
    ? qaSandboxRoomService(room, identity)
    : roomService();
}

const uuidPattern = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const participantId = new RegExp(`^${uuidPattern}$`, "i");
const liveRoom = new RegExp(`^live-(${uuidPattern})$`, "i");
const privateRoom = new RegExp(
  `^oneonone-${uuidPattern}-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{2}:[0-9]{2}$`, "i",
);

/** Called only after signing verification. Re-read provider presence before accepting attendance. */
export async function handleVerifiedAttendance(room: string, identity: string) {
  const live = liveRoom.exec(room);
  if ((!live && !privateRoom.test(room)) || !participantId.test(identity)) return;
  const service = await roomServiceForAttendance(room, identity);
  const participants = activeLiveKitParticipantIds(await service.listParticipants(room));
  if (!participants.includes(identity)) return;
  if (live) {
    const session = await supabaseAdmin
      .from("live_sessions")
      .select("trainer_id,status")
      .eq("id", live[1]!)
      .single();
    if (session.error) throw session.error;
    if (session.data.trainer_id === identity) {
      const eligible = await supabaseAdmin.rpc("trainer_is_eligible", {
        p_user_id: identity,
        p_live: true,
      });
      if (eligible.error || !eligible.data) {
        await service.deleteRoom(room);
        return;
      }
      if (session.data.status === "scheduled") {
        const result = await supabaseAdmin
          .from("live_sessions")
          .update({ status: "live" })
          .eq("id", live[1]!)
          .eq("status", "scheduled");
        if (result.error) throw result.error;
      }
      return;
    }
    const paid = await supabaseAdmin.rpc("consume_attended_live_token", {
      p_user_id: identity,
      p_session_id: live[1]!,
    });
    if (paid.error) {
      await service.removeParticipant(room, identity);
      throw paid.error;
    }
    await service.updateParticipant(room, identity, {
      permission: {
        canSubscribe: true,
        canPublish: false,
        canPublishData: false,
      },
    });
    return;
  }
  const { advancePrivateAttendance } = await import("./private-payments.server");
  await advancePrivateAttendance(room, participants, service);
}

export async function enablePrivateParticipants(
  room: string,
  member: string,
  trainer: string,
  service: AttendanceRoomService = roomService(),
) {
  const sources = [TrackSource.CAMERA, TrackSource.MICROPHONE];
  for (const identity of [member, trainer])
    await service.updateParticipant(room, identity, {
      permission: {
        canSubscribe: true,
        canPublish: true,
        canPublishData: false,
        canPublishSources: sources,
      },
    });
}
