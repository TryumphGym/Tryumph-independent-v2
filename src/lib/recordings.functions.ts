import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Only the verified class trainer can start the recording. */
export const startClassRecording = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { startTrainerRecording } =
      await import("./recording-capture.server");
    return startTrainerRecording(data.sessionId, context.userId);
  });

/** Retry an interrupted upload without republishing an unapproved recording. */
export const retryRecordingImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ egressId: z.string().min(1).max(150) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const { data: recording } = await supabaseAdmin
      .from("live_recordings")
      .select("trainer_id")
      .eq("egress_id", data.egressId)
      .maybeSingle();
    if (!recording || recording.trainer_id !== context.userId)
      throw new Error("Not your recording");
    const { finishRecordedClass } = await import("@/lib/recordings.server");
    return finishRecordedClass(data.egressId);
  });
