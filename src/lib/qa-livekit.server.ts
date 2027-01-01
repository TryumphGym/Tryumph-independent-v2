import type { UpdateParticipantOptions } from "livekit-server-sdk";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { QA_LIVEKIT_ROOM } from "./qa-livekit-room";
import { runtimeEnv } from "./runtime-env.server";
import { activeLiveKitParticipantIds } from "./livekit-presence.server";

const qaOrigin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const qaDatabase = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
const qaIdentities = new Set([
  "454d3acf-8878-4590-8f12-87c3dd908ef5",
  "aef066d4-3bd6-4c22-905d-64dd13fbe162",
]);

function isQaAttendanceIdentity(userId: string) {
  if (qaIdentities.has(userId)) return true;
  const member = runtimeEnv("LIVEKIT_QA_ATTENDANCE_MEMBER_ID");
  return (
    !!member &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(member) &&
    userId === member
  );
}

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

// The provider room name is never used as a database booking or session key.
export const QA_PAYMENT_ROOM_PREFIX = "tryumph-qa-nrnivekaxbmkkpvyuwyp-pay-";
const logicalPaymentRoom =
  /^(?:live-[0-9a-f-]{36}|oneonone-[0-9a-f-]{36}-\d{4}-\d{2}-\d{2}-\d{2}:\d{2})$/i;

export function qaSandboxPaymentRoom(room: string, userId: string) {
  const deadline = Date.parse(runtimeEnv("LIVEKIT_QA_SANDBOX_UNTIL") ?? "");
  const remaining = deadline - Date.now();
  const stripeKey = runtimeEnv("STRIPE_SECRET_KEY") ?? "";
  if (
    !qaAttendanceEnabled() ||
    runtimeEnv("LIVEKIT_QA_SANDBOX_PAYMENTS") !== "true" ||
    !(remaining > 0 && remaining <= 3600_000) ||
    !/^(sk|rk)_test_/.test(stripeKey) ||
    !qaIdentities.has(userId) ||
    !logicalPaymentRoom.test(room) ||
    runtimeEnv("LIVEKIT_QA_SANDBOX_ROOM") !== room
  )
    return null;
  return { providerRoom: QA_PAYMENT_ROOM_PREFIX + room, expiresAt: deadline };
}

export const QA_PRIVATE_SESSION_PRICE_CENTS = 2000;

export function qaPrivatePaymentRoom(room: string, memberId: string, trainerId: string) {
  if (runtimeEnv("STRIPE_NEW_COLLECTION_PAUSED") !== "true" ||
    !room.startsWith(`oneonone-${trainerId}-`) || memberId === trainerId ||
    !qaSandboxPaymentRoom(room, trainerId)) return null;
  return qaSandboxPaymentRoom(room, memberId);
}

export async function qaSandboxRoomService(room: string, userId: string) {
  const scope = qaSandboxPaymentRoom(room, userId);
  if (!scope) throw new Error("QA sandbox room is closed");
  const { url, key, secret } = qaLiveKitCredentials();
  const { RoomServiceClient } = await import("livekit-server-sdk");
  const service = new RoomServiceClient(
    url.replace(/^ws/, "http"),
    key,
    secret,
  );
  const providerRoom = (logical: string) => {
    if (logical !== room || !qaSandboxPaymentRoom(room, userId))
      throw new Error("QA sandbox room is closed");
    return scope.providerRoom;
  };
  return {
    listParticipants: (logical: string) =>
      service.listParticipants(providerRoom(logical)),
    deleteRoom: (logical: string) => service.deleteRoom(providerRoom(logical)),
    removeParticipant: (logical: string, identity: string) =>
      service.removeParticipant(providerRoom(logical), identity),
    updateParticipant: (
      logical: string,
      identity: string,
      options: UpdateParticipantOptions,
    ) => service.updateParticipant(providerRoom(logical), identity, options),
  };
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
    !isQaAttendanceIdentity(userId)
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
    !isQaAttendanceIdentity(identity)
  )
    return;

  const { url, key, secret } = qaLiveKitCredentials();
  const { RoomServiceClient } = await import("livekit-server-sdk");
  const participants = await new RoomServiceClient(
    url.replace(/^ws/, "http"),
    key,
    secret,
  ).listParticipants(QA_LIVEKIT_ROOM);
  if (!activeLiveKitParticipantIds(participants).includes(identity))
    return;

  const { error } = await supabaseAdmin
    .from("qa_livekit_attendance")
    .upsert(
      { room_name: QA_LIVEKIT_ROOM, user_id: identity },
      { onConflict: "room_name,user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}
