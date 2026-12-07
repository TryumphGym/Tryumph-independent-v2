import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const count = z.number().int().nonnegative().safe();
const receiptSchema=z.object({from:z.string(),until:z.string(),rows:z.array(z.object({source:z.enum(["checkout","private","programs","memberships","live_checkout","legacy_booking","recognized_ads"]),receipts:count,gross:count,refunds:count,knownFees:count,missingFees:count}))});
const searchOutcomeSchema=z.object({days:count,rows:z.array(z.object({source:z.enum(["workouts","programs","live"]),members:count,zeroMembers:count.nullable(),sparseMembers:count.nullable(),manyMembers:count.nullable()}))});
const demandSchema = z.object({ days: count, sufficient:z.boolean(), rows:z.array(z.object({source:z.enum(["workouts","programs","live"]),topic:z.object({term:z.string(),tags:z.array(z.string()),categories:z.array(z.string()).optional(),equipment:z.array(z.string()),minutes:count,difficulty:z.string(),minMinutes:count.optional(),exact:z.boolean().optional()}),members:count,zeroResults:count.nullable(),lowResults:count.nullable(),averageSupply:count,repeatUnmetMembers:count.nullable()})) });
const supportSummarySchema = z.object({ pending: count, failed: count, urgentUnconfirmed: count, stalePending: count, sentLast7Days: count, byTopic: z.array(z.object({topic:z.string(),pending:count,failed:count})) });
const trainerActivitySchema = z.object({
  registeredTrainers: count,
  activeTrainers30d: count,
  cohortStart: z.string(),
  cohortEnd: z.string(),
  cohort: z.object({ signups: count, activated: count, returned: count.nullable() }).nullable(),
});
const trainerRetentionSchema = z.object({
  cohortStart: z.string(),
  cohortEnd: z.string(),
  cohort: z.object({ activated: count, returned: count }).nullable(),
});
const trainerReadinessSchema = z.object({
  registered:count, registeredLast30Days:count, credentialRecords:count,
  pendingCredentialReview:count, currentlyVerified:count, verifiedWithListings:count,
  verifiedRecentVisitors:count, verifiedListedRecentVisitors:count,
});
const acquisitionSchema=z.object({cohortStart:z.string(),cohortEnd:z.string(),signups:count.nullable(),attributed:count.nullable(),rows:z.array(z.object({source:z.enum(["trainer","friend_family","social","search","community","other"]),signups:count,activated:count.nullable()}))});
const memberActivationSchema=z.object({cohortStart:z.string(),cohortEnd:z.string(),cohort:z.object({signups:count,activated:count,returned:count.nullable(),visitedThenActivated:count}).nullable()});
const memberActivitySchema = z.object({
  registeredMembers: count,
  dailyActiveMembers: count,
  weeklyActiveMembers: count,
  monthlyActiveMembers: count,
  cohortStart: z.string(),
  cohortEnd: z.string(),
  cohort: z
    .object({ signups: count, activated: count, returned: count.nullable() })
    .nullable(),
});

/**
 * Owner-only, read-only operational overview. All privileged database reads
 * happen on the server. No private records, identities or email addresses are
 * returned to the browser.
 */
export const getFounderHQSnapshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || role.data !== true)
      throw new Error("Founder-only access required");

    const { runtimeEnv } = await import("./runtime-env.server");
    const ownerId = runtimeEnv("PROGRAM_TERMS_OWNER_ID");
    if (!ownerId)
      throw new Error(
        "Tryumph HQ needs the PROGRAM_TERMS_OWNER_ID server binding before it can show private metrics.",
      );
    if (ownerId !== context.userId)
      throw new Error("Founder-only access required");

    const { parseLaunchReadiness } = await import("./launch-readiness-summary");
    const { default: tracker } = await import("../../docs/launch/FEATURE_COMPLETION_TRACKER.md?raw");
    const launchReadiness=parseLaunchReadiness(tracker);
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const now = new Date();
    const memberActivityRequest = supabaseAdmin.rpc(
      "founder_member_activity_snapshot",
      {
        p_today: now.toISOString().slice(0, 10),
      },
    );
    const sevenDaysAgo = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const receiptUntil=now.toISOString();
    const receiptFrom=new Date(now.getTime()-30*86400000).toISOString();
    // Exact, server-side aggregate counts. Never download a person's data.
    const [memberActivity, trainerActivity, supportDelivery, demandSnapshot, trainerReadiness, memberActivation, trainerRetention, receipts, acquisition, searchOutcomes, ...queries] = await Promise.all([
      memberActivityRequest,
      supabaseAdmin.rpc("founder_trainer_activity_snapshot", { p_today: now.toISOString().slice(0, 10) }),
      supabaseAdmin.rpc("founder_support_delivery_summary"),
      supabaseAdmin.rpc("founder_demand_snapshot",{p_days:30}),
      supabaseAdmin.rpc("founder_trainer_readiness_snapshot"),
      supabaseAdmin.rpc("founder_member_activation_snapshot",{p_today:now.toISOString().slice(0,10)}),
      supabaseAdmin.rpc("founder_trainer_product_retention", { p_today: now.toISOString().slice(0, 10) }),
      supabaseAdmin.rpc("founder_marketplace_receipt_summary",{p_from:receiptFrom,p_until:receiptUntil}),
      supabaseAdmin.rpc("founder_member_acquisition_snapshot",{p_today:now.toISOString().slice(0,10)}),
      supabaseAdmin.rpc("founder_public_search_outcomes",{p_days:30}),
      supabaseAdmin
        .from("certifications")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabaseAdmin
        .from("trainer_videos")
        .select("id", { count: "exact", head: true })
        .eq("review_status", "pending"),
      supabaseAdmin
        .from("content_reports")
        .select("id", { count: "exact", head: true })
        .eq("status", "open"),
      supabaseAdmin
        .from("moderation_appeals")
        .select("id", { count: "exact", head: true })
        .eq("status", "open"),
      supabaseAdmin
        .from("refund_jobs")
        .select("checkout_id", { count: "exact", head: true })
        .is("completed_at", null),
      supabaseAdmin
        .from("creator_refund_jobs")
        .select("receipt_id", { count: "exact", head: true })
        .is("completed_at", null),
      supabaseAdmin
        .from("contact_delivery_requests")
        .select("request_id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabaseAdmin
        .from("waitlist_entries")
        .select("id", { count: "exact", head: true })
        .gte("created_at", sevenDaysAgo),
      supabaseAdmin
        .from("live_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "scheduled")
        .gte("starts_at", now.toISOString()),
      supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("trainer_videos")
        .select("id", { count: "exact", head: true })
        .eq("review_status", "approved"),
    ]);
    if (queries.some((result) => result.error || result.count === null))
      throw new Error("Tryumph HQ could not verify all operational counts");
    const counts = queries.map((result) => result.count as number);
    const activity = memberActivitySchema.safeParse(memberActivity.data);
    const retention = trainerRetentionSchema.safeParse(trainerRetention.data);
    const trainerVisits = trainerActivitySchema.safeParse(trainerActivity.data);
    const support = supportSummarySchema.safeParse(supportDelivery.data);
    const demand = demandSchema.safeParse(demandSnapshot.data);
    const outcomes=searchOutcomeSchema.safeParse(searchOutcomes.data);
    const readiness = trainerReadinessSchema.safeParse(trainerReadiness.data);
    const activation=memberActivationSchema.safeParse(memberActivation.data);
    const receiptReport=receiptSchema.safeParse(receipts.data);
    const acquisitionReport=acquisitionSchema.safeParse(acquisition.data);

    const settings = await Promise.all([
      supabaseAdmin
        .from("creator_commerce")
        .select("enabled")
        .eq("singleton", true)
        .single(),
      supabaseAdmin
        .from("program_commerce")
        .select("enabled")
        .eq("singleton", true)
        .single(),
      supabaseAdmin
        .from("community_media_config")
        .select("enabled")
        .eq("singleton", true)
        .single(),
      supabaseAdmin
        .from("community_ad_config")
        .select("enabled")
        .eq("singleton", true)
        .single(),
    ]);
    if (settings.some((result) => result.error || !result.data))
      throw new Error("Tryumph HQ could not verify feature settings");

    return {
      fetchedAt: now.toISOString(),
      launchReadiness,
      memberAcquisition:acquisition.error||!acquisitionReport.success?null:acquisitionReport.data,
      marketplaceReceipts:receipts.error||!receiptReport.success?null:receiptReport.data,
      pendingCredentials: counts[0]!,
      pendingVideos: counts[1]!,
      openReports: counts[2]!,
      openAppeals: counts[3]!,
      pendingRefunds: counts[4]! + counts[5]!,
      queuedContactRequests: counts[6]!,
      recentWaitlist: counts[7]!,
      upcomingLives: counts[8]!,
      registeredProfiles: counts[9]!,
      memberActivity:
        memberActivity.error || !activity.success ? null : activity.data,
      memberActivation: memberActivation.error || !activation.success ? null : activation.data,
      trainerRetention: trainerRetention.error || !retention.success ? null : retention.data,
      trainerReadiness: trainerReadiness.error || !readiness.success ? null : readiness.data,
      trainerActivity: trainerActivity.error || !trainerVisits.success ? null : trainerVisits.data,
      approvedVideos: counts[10]!,
      supportDelivery: supportDelivery.error || !support.success ? null : support.data,
      demand: demandSnapshot.error || !demand.success ? null : demand.data,
      searchOutcomes:searchOutcomes.error||!outcomes.success?null:outcomes.data,
      settings: {
        creatorMembershipsEnabled: settings[0]!.data!.enabled,
        nativeProgramPaymentsEnabled: settings[1]!.data!.enabled,
        communityPhotosEnabled: settings[2]!.data!.enabled,
        communityAdsEnabled: settings[3]!.data!.enabled,
      },
    };
  });
