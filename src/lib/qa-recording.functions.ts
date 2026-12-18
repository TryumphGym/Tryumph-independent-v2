import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const manageQaRecording = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid(), action: z.enum(["read", "start", "close", "import", "cleanup"]) }))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner) throw new Error("Account changed");
    const { qaRecordingAction } = await import("./qa-recording.server");
    return qaRecordingAction(context.userId, data.action);
  });
