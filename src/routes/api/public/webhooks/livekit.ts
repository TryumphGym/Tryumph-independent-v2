import { createFileRoute } from "@tanstack/react-router";
import {
  QA_PAYMENT_ROOM_PREFIX,
  qaSandboxPaymentRoom,
  recordQaLiveKitAttendance,
  usesQaLiveKitIsolation,
} from "@/lib/qa-livekit.server";
import { QA_RECORDING_PREFIX } from "@/lib/qa-recording-room";
import { QA_LIVEKIT_ROOM } from "@/lib/qa-livekit-room";
import { runtimeEnv } from "@/lib/runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { env } from "cloudflare:workers";

/** Signed LiveKit event; egress data is not trusted until room + recording are matched. */
export const Route = createFileRoute("/api/public/webhooks/livekit")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = runtimeEnv("LIVEKIT_API_KEY"),
          secret = runtimeEnv("LIVEKIT_API_SECRET");
        if (!key || !secret)
          return new Response("LiveKit not configured", { status: 503 });
        const signature = request.headers.get("Authorization");
        if (!signature)
          return new Response("Missing signature", { status: 401 });
        // Load the SDK on webhook requests. Eagerly pulling it into the router
        // chunk creates a circular dependency in the bundled Worker.
        const { WebhookReceiver } = await import("livekit-server-sdk");
        let event;
        try {
          event = await new WebhookReceiver(key, secret).receive(
            await request.text(),
            signature,
          );
        } catch {
          return new Response("Invalid signature", { status: 401 });
        }
        if (event.egressInfo?.roomName.startsWith(QA_RECORDING_PREFIX) ||
            event.room?.name.startsWith(QA_RECORDING_PREFIX)) {
          if (event.event === "egress_ended" && event.egressInfo && usesQaLiveKitIsolation()) {
            try {
              const { acceptQaRecordingCompletion } = await import("@/lib/qa-recording.server");
              await acceptQaRecordingCompletion(event.egressInfo);
            } catch {
              return new Response("Retry QA recording confirmation", { status: 503 });
            }
          }
          return new Response("ok");
        }
        if (usesQaLiveKitIsolation()) {
          if (
            event.event !== "participant_joined" ||
            !event.room?.name ||
            !event.participant?.identity
          )
            return new Response("ok");
          try {
            const room = event.room.name;
            const identity = event.participant.identity;
            if (room === QA_LIVEKIT_ROOM) {
              await recordQaLiveKitAttendance(room, identity);
            } else if (room.startsWith(QA_PAYMENT_ROOM_PREFIX)) {
              const logical = room.slice(QA_PAYMENT_ROOM_PREFIX.length);
              if (qaSandboxPaymentRoom(logical, identity)) {
                const { handleVerifiedAttendance } =
                  await import("@/lib/attendance.server");
                await handleVerifiedAttendance(logical, identity);
              }
            }
            return new Response("ok");
          } catch (error) {
            console.error("QA attendance will retry", error);
            return new Response("Retry attendance", { status: 500 });
          }
        }
        if (
          event.room?.name === QA_LIVEKIT_ROOM ||
          event.room?.name?.startsWith(QA_PAYMENT_ROOM_PREFIX)
        )
          return new Response("ok");
        if (
          event.event === "participant_joined" &&
          event.room?.name &&
          event.participant?.identity
        ) {
          try {
            const { handleVerifiedAttendance } =
              await import("@/lib/attendance.server");
            await handleVerifiedAttendance(
              event.room.name,
              event.participant.identity,
            );
          } catch (error) {
            console.error("Attendance will retry", error);
            return new Response("Retry attendance", { status: 500 });
          }
          return new Response("ok");
        }
        // Recording creation already marks the row as processing. Delayed
        // progress events cannot change the state of a finished recording.
        if (event.event !== "egress_ended") return new Response("ok");
        const info = event.egressInfo;
        if (!info?.egressId || !info.roomName) return new Response("ok");
        const match = /^live-([0-9a-f]{8}-[0-9a-f-]{27,})$/i.exec(
          info.roomName,
        );
        if (!match) return new Response("ok");
        const { data: row, error: readError } = await supabaseAdmin
          .from("live_recordings")
          .select("egress_id,session_id,trainer_id,object_key")
          .eq("egress_id", info.egressId)
          .maybeSingle();
        if (readError)
          return new Response("Database unavailable", { status: 500 });
        if (!row)
          return new Response("Recording not registered yet; retry", {
            status: 503,
          });
        if (row.session_id !== match[1]) return new Response("ok");
        const completed =
          Number(info.status) === 3 &&
          info.fileResults?.some(
            (file) =>
              file.filename === row.object_key && BigInt(file.size) > 0n,
          );
        const update = supabaseAdmin
          .from("live_recordings")
          .update({
            status: completed ? "completed" : "failed",
            updated_at: new Date().toISOString(),
          })
          .eq("egress_id", info.egressId);
        const { error } = await (completed
          ? update.neq("status", "completed")
          : update.eq("status", "processing"));
        if (error) return new Response("Retry webhook", { status: 500 });
        // A successful retry must still enqueue work if the first queue send failed.
        if (completed) {
          try {
            const queue = env["RECORDING_IMPORTS"] as
              | { send: (message: { egressId: string }) => Promise<void> }
              | undefined;
            if (!queue) throw new Error("Recording queue not configured");
            await queue.send({ egressId: info.egressId });
          } catch (e) {
            console.error("Recording import failed, available for retry", e);
            return new Response("Recording import retry required", {
              status: 500,
            });
          }
        }
        return new Response("ok");
      },
    },
  },
});
