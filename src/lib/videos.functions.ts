import { setResponseHeader } from "@tanstack/react-start/server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const schema = z.object({ id: z.string().uuid() });
export const getVideoUrl = createServerFn({ method: "POST" })
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin
      .from("trainer_videos")
      .select("path,access_scope,registration_required,category")
      .eq("id", data.id)
      .eq("review_status", "approved")
      .maybeSingle();
    if (result.error || !result.data)
      throw new Error("Approved workout not found");
    const { assertWorkoutPlaybackAllowed } =
      await import("./workout-registration.server");
    await assertWorkoutPlaybackAllowed(result.data);
    if (result.data.access_scope !== "public") {
      const allowed = await supabaseAdmin.rpc("creator_video_token", {
        p_user: "00000000-0000-0000-0000-000000000000",
        p_video: data.id,
      });
      if (allowed.error || !allowed.data[0]?.is_public)
        throw new Error("Approved public workout not found");
      const { signProgramPath } = await import("./program-media.server");
      return signProgramPath(allowed.data[0].path, "program", 300);
    }
    const { signVideoPath } = await import("./video-playback.server");
    return signVideoPath(
      result.data.path,
      result.data.registration_required ? 300 : 3600,
    );
  });
export const getPrivateVideoUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.extend({ owner: z.uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner || context.claims.is_anonymous === true)
      throw new Error("Workout preview access required");
    const active = await context.supabase.rpc("account_can_act", {
      p_id: context.userId, p_content: false,
    });
    if (active.error || active.data !== true)
      throw new Error("Workout preview access required");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin
      .from("trainer_videos")
      .select("path,user_id,access_scope")
      .eq("id", data.id)
      .single();
    if (result.error) throw new Error("Workout not found");
    if (result.data.user_id !== context.userId) {
      const admin = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      if (admin.error || !admin.data)
        throw new Error("Not your private workout");
    }
    const { signProgramPath } = await import("./program-media.server");
    return signProgramPath(result.data.path, result.data.access_scope, 300);
  });
