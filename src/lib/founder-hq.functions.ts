import { setResponseHeader } from "@tanstack/react-start/server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { readableResult, measuredCount, sumMeasuredCounts, reportedGate } from "./founder-panel-status";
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
  .inputValidator(z.object({ owner: z.uuid() }))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(data.owner, context.userId, context.supabase);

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
    const [memberActivity, trainerActivity, supportDelivery, demandSnapshot, trainerReadiness, memberActivation, trainerRetention, receipts, acquisition, searchOutcomes, ...queries] = await Promise.allSettled([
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
    const counts = queries.map(measuredCount);
    const activity = memberActivitySchema.safeParse(readableResult(memberActivity)?.data);
    const retention = trainerRetentionSchema.safeParse(readableResult(trainerRetention)?.data);
    const trainerVisits = trainerActivitySchema.safeParse(readableResult(trainerActivity)?.data);
    const support = supportSummarySchema.safeParse(readableResult(supportDelivery)?.data);
    const demand = demandSchema.safeParse(readableResult(demandSnapshot)?.data);
    const outcomes=searchOutcomeSchema.safeParse(readableResult(searchOutcomes)?.data);
    const readiness = trainerReadinessSchema.safeParse(readableResult(trainerReadiness)?.data);
    const activation=memberActivationSchema.safeParse(readableResult(memberActivation)?.data);
    const receiptReport=receiptSchema.safeParse(readableResult(receipts)?.data);
    const acquisitionReport=acquisitionSchema.safeParse(readableResult(acquisition)?.data);

    const settings = await Promise.allSettled([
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

    return {
      fetchedAt: now.toISOString(),
      launchReadiness,
      memberAcquisition:!acquisitionReport.success?null:acquisitionReport.data,
      marketplaceReceipts:!receiptReport.success?null:receiptReport.data,
      pendingCredentials: counts[0] ?? null,
      pendingVideos: counts[1] ?? null,
      openReports: counts[2] ?? null,
      openAppeals: counts[3] ?? null,
      pendingRefunds: sumMeasuredCounts(counts[4] ?? null, counts[5] ?? null),
      queuedContactRequests: counts[6] ?? null,
      recentWaitlist: counts[7] ?? null,
      upcomingLives: counts[8] ?? null,
      registeredProfiles: counts[9] ?? null,
      memberActivity:
        !activity.success ? null : activity.data,
      memberActivation: !activation.success ? null : activation.data,
      trainerRetention: !retention.success ? null : retention.data,
      trainerReadiness: !readiness.success ? null : readiness.data,
      trainerActivity: !trainerVisits.success ? null : trainerVisits.data,
      approvedVideos: counts[10] ?? null,
      supportDelivery: !support.success ? null : support.data,
      demand: !demand.success ? null : demand.data,
      searchOutcomes:!outcomes.success?null:outcomes.data,
      settings: {
        creatorMembershipsEnabled: reportedGate(settings[0]!),
        nativeProgramPaymentsEnabled: reportedGate(settings[1]!),
        communityPhotosEnabled: reportedGate(settings[2]!),
        communityAdsEnabled: reportedGate(settings[3]!),
      },
    };
  });
