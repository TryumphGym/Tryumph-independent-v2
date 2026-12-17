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
const cents = z.number().int().safe().nonnegative();
const reconciliation = z.object({
  receipts: cents, grossCents: cents, feeCents: cents, trainerCents: cents, platformCents: cents,
});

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

    const reconciled = await db.rpc("live_sponsor_reconciliation_summary", {
      p_trainer: founder ? null : context.userId,
    });
    if (reconciled.error) throw new Error("Live sponsorship reconciliation unavailable");
    return { ...summary.parse(report.data), reconciliation: reconciliation.parse(reconciled.data) };
  });
