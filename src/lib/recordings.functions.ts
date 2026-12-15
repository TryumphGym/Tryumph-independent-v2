import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Only the verified class trainer can start the recording. */
export const startClassRecording = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid(), owner: z.uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the room again.");
    const { startTrainerRecording } =
      await import("./recording-capture.server");
    return startTrainerRecording(data.sessionId, context.userId);
  });

/** Retry an interrupted upload without republishing an unapproved recording. */
export const retryRecordingImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ egressId: z.string().min(1).max(150), owner: z.string().uuid() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { finishRecordedClass } = await import("@/lib/recordings.server");
    return finishRecordedClass(data.egressId, context.userId);
  });
