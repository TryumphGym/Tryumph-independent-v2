import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const scope = z.enum(["platform", "class", "trainer", "category"]);
const input = z.object({
  owner: z.uuid(),
  campaignId: z.string().uuid(),
  creative: z.object({
    title: z.string(),
    creativeUrl: z.string().url().startsWith("https://"),
    destinationUrl: z.string().url().startsWith("https://"),
    creativeType: z.enum(["image", "video"]),
  }),
  config: z.object({
    enabled: z.boolean(),
    creative_approved: z.boolean(),
    sponsor_eligible: z.boolean(),
    video_seconds: z.number().int().min(1).max(15).nullable(),
    starts_at: z.string().datetime(),
    ends_at: z.string().datetime(),
    scope,
    class_id: z.string().uuid().nullable(),
    trainer_id: z.string().uuid().nullable(),
    category: z.string().trim().min(1).max(60).nullable(),
    max_impressions: z.number().int().min(1).max(1000000),
    viewer_daily_cap: z.number().int().min(1).max(10),
  }),
});

async function founderDatabase(userId: string) {
  const { runtimeEnv } = await import("./runtime-env.server");
  if (runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== userId)
    throw new Error("Founder-only access required");
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Founder-only access required");
  return supabaseAdmin;
}

export const listLiveSponsorConfiguration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ owner: z.uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Reopen Live sponsorship.");
    const db = await founderDatabase(context.userId);
    const [campaigns, config] = await Promise.all([
      db
        .from("water_break_campaigns")
        .select("id,title,creative_url,destination_url,creative_type")
        .order("created_at", { ascending: false })
        .limit(100),
      db.from("live_sponsor_campaigns").select("*"),
    ]);
    if (campaigns.error || config.error)
      throw new Error("Could not load live sponsorship configuration.");
    return {
      campaigns: campaigns.data.filter(
        (row): row is typeof row & { creative_type: "image" | "video" } =>
          (row.creative_type === "image" || row.creative_type === "video") &&
          row.creative_url.startsWith("https://") &&
          row.destination_url.startsWith("https://"),
      ),
      configurations: config.data,
    };
  });

export const saveLiveSponsorConfiguration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => input.parse(value))
  .handler(async ({ context, data }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Reopen Live sponsorship.");
    const db = await founderDatabase(context.userId);
    const { error } = await db.rpc("save_live_sponsor_campaign", {
      p_campaign: data.campaignId,
      p_creative: data.creative,
      p_config: data.config,
    });
    if (error)
      throw new Error(
        error.code === "P0001"
          ? error.message
          : "Could not save. Check the schedule, target and limits.",
      );
    return { ok: true };
  });
