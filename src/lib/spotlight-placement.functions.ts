import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const date = z.iso.datetime({ offset: true });
const campaign = z.object({
  campaignId: z.uuid(),
  founder: z.boolean().default(false),
});
const actor = z.object({ owner: z.uuid() });
const surface = z.enum(["trainers", "programs", "live"]);
export type SpotlightSurface = z.infer<typeof surface>;
const placement = z.object({
  id: z.uuid(),
  title: z.string(),
  type: z.enum(["profile", "program", "workout", "live"]),
  targetId: z.uuid(),
  expiresAt: date,
});
const report = z.object({
  startsAt: date,
  endsAt: date,
  enabled: z.boolean(),
  limit: z.number().int().positive(),
  issued: z.number().int().nonnegative(),
  impressions: z.number().int().nonnegative(),
  clicks: z.number().int().nonnegative(),
  enrollments: z.number().int().nonnegative(),
  verifiedEntries: z.number().int().nonnegative(),
});

async function deliveryEnabled() {
  const { runtimeEnv } = await import("./runtime-env.server");
  return runtimeEnv("SPOTLIGHT_PLACEMENT_ENABLED") === "true";
}

async function requireFounder(userId: string) {
  const { runtimeEnv } = await import("./runtime-env.server");
  if (runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== userId)
    throw new Error("Founder access required");
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const role = await supabaseAdmin.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (role.error || role.data !== true)
    throw new Error("Founder access required");
}

export const getSpotlightPlacement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(actor.extend({ surface: surface.default("trainers") }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner || !(await deliveryEnabled()))
      return null;
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("issue_spotlight_placement", {
      p_actor: context.userId,
      p_surface: data.surface ?? "trainers",
    });
    return result.error
      ? null
      : (placement.safeParse(result.data).data ?? null);
  });

export const recordSpotlightDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    actor.extend({ slotId: z.uuid(), event: z.enum(["impression", "click"]) }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner || !(await deliveryEnabled()))
      return false;
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("record_spotlight_delivery", {
      p_actor: context.userId,
      p_slot: data.slotId,
      p_event: data.event,
    });
    return !result.error && result.data === true;
  });

export const getSpotlightPlacementReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(campaign.extend(actor.shape))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (data.owner !== context.userId) throw new Error("Account changed");
    if (data.founder) await requireFounder(context.userId);
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("read_spotlight_placement", {
      p_campaign: data.campaignId,
      p_trainer: data.founder ? null : context.userId,
    });
    if (result.error) throw new Error("Could not load Spotlight delivery");
    return result.data === null ? null : report.parse(result.data);
  });

export const saveSpotlightPlacement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    actor.extend({
      campaignId: z.uuid(),
      reviewedAt: date,
      startsAt: date,
      endsAt: date,
      limit: z.number().int().min(1).max(1_000_000),
      enabled: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (data.owner !== context.userId) throw new Error("Account changed");
    await requireFounder(context.userId);
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("configure_spotlight_placement", {
      p_campaign: data.campaignId,
      p_reviewed_at: data.reviewedAt,
      p_start: data.startsAt,
      p_end: data.endsAt,
      p_limit: data.limit,
      p_enabled: data.enabled,
    });
    if (result.error)
      throw new Error(
        "Campaign changed or its schedule or target is ineligible. Refresh and review.",
      );
    return true;
  });

export const canManageSpotlightPackages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(actor)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { runtimeEnv } = await import("./runtime-env.server");
    if (context.userId !== data.owner || runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== data.owner)
      return false;
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    return true;
  });

export const updateSpotlightTestPackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(actor.extend({
    packageId: z.uuid(),
    updatedAt: date,
    priceCents: z.number().int().min(50).max(1_000_000),
    inventory: z.number().int().min(0).max(2_147_483_647),
    available: z.boolean(),
  }))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Account changed");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.from("spotlight_packages").update({
      price_cents: data.priceCents, inventory: data.inventory, available: data.available, updated_at: new Date().toISOString(),
    }).eq("id", data.packageId).eq("updated_at", data.updatedAt).select("id");
    if (result.error || result.data.length !== 1)
      throw new Error("Package changed or could not be saved. Review the refreshed configuration.");
    return true;
  });

export const reviewSpotlightDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(actor.extend({
    campaignId: z.uuid(),
    updatedAt: date,
    eligible: z.boolean(),
    note: z.string().trim().max(1000),
  }))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Account changed");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.from("spotlight_campaigns").update({
      admin_eligible: data.eligible, admin_note: data.note, updated_at: new Date().toISOString(),
    }).eq("id", data.campaignId).eq("status", "draft").eq("updated_at", data.updatedAt).select("id");
    if (result.error || result.data.length !== 1)
      throw new Error("Campaign changed or is no longer a draft. Review the refreshed details.");
    return true;
  });
