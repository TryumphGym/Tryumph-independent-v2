import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const counts = z.object({
  issued: z.number().int().safe().nonnegative(),
  impressions: z.number().int().safe().nonnegative(),
  completions: z.number().int().safe().nonnegative(),
});
const summary = counts.extend({
  campaigns: z.array(
    counts.extend({ id: z.string().uuid(), title: z.string() }),
  ),
});
const basisPoints = z.number().int().min(0).max(10000);

async function reportingDb() {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

async function requireFounder(userId: string, isAdmin: boolean) {
  const { runtimeEnv } = await import("./runtime-env.server");
  if (!isAdmin || runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== userId) {
    throw new Error("Founder-only access required");
  }
}

export const getLiveSponsorReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ view: z.enum(["trainer", "founder"]) }))
  .handler(async ({ context, data }) => {
    const founder = data.view === "founder";
    if (founder) {
      const role = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      await requireFounder(context.userId, !role.error && role.data === true);
    } else {
      const profile = await context.supabase
        .from("profiles")
        .select("role")
        .eq("id", context.userId)
        .single();
      if (profile.error || profile.data.role !== "trainer") {
        throw new Error("Trainer-only access required");
      }
    }

    const db = await reportingDb();
    const report = await db.rpc("live_sponsor_delivery_summary", {
      p_trainer: founder ? null : context.userId,
      p_since: new Date(Date.now() - 30 * 86400000).toISOString(),
    });
    if (report.error)
      throw new Error("Live sponsorship delivery report unavailable");

    let trainerShareBps: number | null = null;
    if (founder) {
      const policy = await db
        .from("live_sponsor_draft_policy")
        .select("trainer_share_bps")
        .eq("singleton", true)
        .single();
      if (policy.error)
        throw new Error("Live sponsorship draft policy unavailable");
      trainerShareBps = basisPoints.parse(policy.data.trainer_share_bps);
    }
    return { ...summary.parse(report.data), trainerShareBps };
  });

export const saveLiveSponsorDraftShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ trainerShareBps: basisPoints }))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    await requireFounder(context.userId, !role.error && role.data === true);
    const db = await reportingDb();
    const policy = await db
      .from("live_sponsor_draft_policy")
      .update({ trainer_share_bps: data.trainerShareBps })
      .eq("singleton", true)
      .select("trainer_share_bps")
      .single();
    if (policy.error) throw new Error("Could not save the draft policy");
    return {
      trainerShareBps: basisPoints.parse(policy.data.trainer_share_bps),
    };
  });
