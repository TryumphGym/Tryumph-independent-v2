import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

export const getWorkoutThumbnail = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { runtimeEnv } = await import("./runtime-env.server");
    if (!runtimeEnv("SUPABASE_SERVICE_ROLE_KEY")) return null;
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("public_workout_thumbnail_path", {
      p_video: data.id,
    });
    if (result.error || !result.data) return null;
    const image = await supabaseAdmin.storage
      .from("program-demonstrations")
      .createSignedUrl(result.data, 60);
    return image.error ? null : image.data.signedUrl;
  });
