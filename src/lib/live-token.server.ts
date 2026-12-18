import { AccessToken, TrackSource } from "livekit-server-sdk";
import {
  issueQaLiveKitToken,
  qaSandboxPaymentRoom,
  usesQaLiveKitIsolation,
} from "./qa-livekit.server";
import { authorizeLiveRoom } from "./live-access.server";
import { runtimeEnv } from "./runtime-env.server";
import { classroomCamerasEnabled } from "./classroom-camera.server";
import { QA_RECORDING_ROOM } from "./qa-recording-room";
import { classroomChatEnabled } from "./live-class-chat.server";
export async function issueLiveRoomToken(
  userId: string,
  room: string,
  name: string,
) {
  if (room === QA_RECORDING_ROOM) {
    const { issueQaRecordingToken } = await import("./qa-recording.server");
    return issueQaRecordingToken(userId, name);
  }
  const qa = usesQaLiveKitIsolation();
  const scoped = qa ? qaSandboxPaymentRoom(room, userId) : null;
  if (qa && !scoped)
    return {
      ...(await issueQaLiveKitToken(userId, room)),
      classroomChat: false,
      classroomCameras: false,
      hostIdentity: null,
    };
  const access = await authorizeLiveRoom(
    userId,
    room,
  );
  const {isHost,isPrivate,waiting,expiresAt}=access;
  const key = runtimeEnv("LIVEKIT_API_KEY"),
    secret = runtimeEnv("LIVEKIT_API_SECRET"),
    url = runtimeEnv("LIVEKIT_URL");
  if (!key || !secret || !url) throw new Error("LiveKit is not configured");
  const token = new AccessToken(key, secret, {
    identity: userId,
    name: name.slice(0, 80) || "Member",
    ttl: Math.max(
      1,
      Math.min(
        900,
        Math.floor(
          (Math.min(expiresAt, scoped?.expiresAt ?? expiresAt) - Date.now()) /
            1000,
        ),
      ),
    ),
  });
  token.addGrant({
    room: scoped?.providerRoom ?? room,
    roomJoin: true,
    canPublish: !waiting && (isHost || isPrivate),
    canSubscribe: !waiting,
    canPublishData: !waiting && !isPrivate && isHost,
    roomAdmin: !scoped && isHost && !isPrivate,
    roomRecord: false,
    ...(isPrivate
      ? { canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE] }
      : {}),
  });
  return {
    token: await token.toJwt(),
    url,
    isHost,
    isPrivate,
    waiting,
    classroomChat: !qa && !isPrivate && classroomChatEnabled(),
    classroomCameras: !qa && !isPrivate && classroomCamerasEnabled(),
    hostIdentity: !isPrivate && 'hostIdentity' in access ? access.hostIdentity??null : null,
  };
}
