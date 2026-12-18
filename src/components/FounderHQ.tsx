import {FounderSupportDeliveryQueue} from "./FounderSupportDeliveryQueue";
import {FounderMemberAcquisition} from "./FounderMemberAcquisition";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  ClipboardList,
  RefreshCw,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { getFounderHQSnapshot } from "@/lib/founder-hq.functions";
import { FounderEducationQualifications } from "./FounderEducationQualifications";
import { FounderRetentionReview } from "./FounderRetentionReview";
import { FounderDeletionReview } from "./FounderDeletionReview";
import { FounderLaunchReadiness } from "./FounderLaunchReadiness";
import { FounderReconciledStreams } from "./FounderReconciledStreams";
import { FounderCohortEconomics } from "./FounderCohortEconomics";
import { LiveSponsorReport } from "./LiveSponsorReport";
import { FounderMarketplaceReceipts } from "./FounderMarketplaceReceipts";
import { FounderOperatingRecords } from "./FounderOperatingRecords";
import { discoveryLabels } from "@/lib/discovery";
import { FounderMemberActivity } from "./FounderMemberActivity";
import { FounderMemberActivation } from "./FounderMemberActivation";
import { sumMeasuredCounts } from "@/lib/founder-panel-status";
import { FounderOperationalAlerts } from "./FounderOperationalAlerts";
import { WorkspaceJumpNav } from "./WorkspaceJumpNav";

type Snapshot = Awaited<ReturnType<typeof getFounderHQSnapshot>>;

export function FounderHQ({ owner, onOpenSection }: { owner: string; onOpenSection?: (destination: string) => void }) {
  return <FounderOverview key={owner} owner={owner} onOpenSection={onOpenSection} />;
}

function FounderOverview({ owner, onOpenSection }: { owner: string; onOpenSection: ((destination: string) => void) | undefined }) {
  const overview = useQuery<Snapshot>({
    queryKey: ["founder-overview", owner],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => getFounderHQSnapshot({ data: { owner }, signal }),
  });
  const snapshot = overview.isSuccess ? overview.data : null;
  const loading = overview.isFetching;

  const reviews = snapshot
    ? [
        {
          name: "Credential applications",
          count: snapshot.pendingCredentials,
          destination: "hq-certifications",
          detail: "Review uploaded proof before verifying trainers",
        },
        {
          name: "Workout videos",
          count: snapshot.pendingVideos,
          destination: "hq-videos",
          detail: "Check Bunny playback and credentials before approval",
        },
        {
          name: "Safety reports",
          count: sumMeasuredCounts(snapshot.openReports, snapshot.openAppeals),
          destination: "hq-safety",
          detail: "Open reports and moderation appeals",
        },
        {
          name: "Refund operations",
          count: snapshot.pendingRefunds,
          destination: "hq-operations",
          detail: "Review queued refunds, never trigger payouts automatically",
        },
      ]
    : [];

  const stats = snapshot
    ? [
        {
          label: "Registered profiles",
          value: snapshot.registeredProfiles,
          icon: Users,
        },
        {
          label: "Approved workouts",
          value: snapshot.approvedVideos,
          icon: Video,
        },
        {
          label: "Waitlist signups · 7 days",
          value: snapshot.recentWaitlist,
          icon: ClipboardList,
        },
        {
          label: "Scheduled future lives",
          value: snapshot.upcomingLives,
          icon: CalendarDays,
        },
      ]
    : [];

  return (
    <section
      aria-labelledby="founder-hq-title"
      className="card space-y-5 border-primary/40 p-5 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Owner-only overview · read-only</p>
          <h2 id="founder-hq-title" className="text-2xl font-bold">
            Tryumph HQ
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Operational records, review queues, and explicitly labeled financial and readiness reports.
          </p>
        </div>
        <button
          className="btn btn-outline"
          disabled={loading}
          type="button"
          onClick={() => void overview.refetch()}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {loading ? "Checking…" : overview.isError ? "Retry overview" : "Refresh"}
        </button>
      </div>

      {overview.isError && (
        <p role="alert" className="rounded-lg border p-3 text-sm">
          Could not load the owner overview. Verify that you are using the founder account, then try again.
        </p>
      )}
      {loading && !snapshot && (
        <p role="status" className="text-sm text-muted-foreground">
          Checking your operational queues…
        </p>
      )}
      {snapshot && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(({ label, value, icon: Icon }) => (
              <div key={label} className="min-w-0 break-words rounded-lg bg-secondary p-3 sm:p-4">
                <Icon
                  className="mb-2 h-4 w-4 text-primary"
                  aria-hidden="true"
                />
                <div className="text-2xl font-bold tabular-nums">{value ?? "Unavailable"}</div>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>

          <WorkspaceJumpNav label="Jump to a Founder report" targets={[
            ["hq-overview-activity", "Member growth"], ["hq-overview-trainers", "Trainer business"],
            ["hq-overview-reviews", "Review queues"], ["hq-overview-demand", "Demand and search"],
            ["hq-support-delivery", "Support delivery"], ["hq-overview-readiness", "Launch readiness"],
            ["hq-overview-finances", "Financial reports"], ["hq-overview-deletion", "Deletion review"],
          ]} />
          <p className="text-sm text-muted-foreground">Live operational records, privacy-protected cohort reports, bundled implementation evidence and manually reconciled financial reports are separate sources. Missing reports are not zero activity.</p>
          <FounderOperationalAlerts counts={snapshot} onOpenSection={(destination) => {
            if (destination === "hq-support-delivery") {
              document.getElementById(destination)?.focus();
            } else if (onOpenSection) {
              onOpenSection(destination);
            } else {
              document.getElementById(destination)?.scrollIntoView();
            }
          }} />
          <div id="hq-overview-activity" tabIndex={-1} className="space-y-3 scroll-m-4" role="group" aria-label="Member growth">
          <FounderMemberActivity activity={snapshot.memberActivity} />
          <FounderMemberActivation activity={snapshot.memberActivation} />
          <FounderMemberAcquisition report={snapshot.memberAcquisition}/>
          </div>
          <div id="hq-overview-trainers" tabIndex={-1} className="space-y-3 scroll-m-4" role="group" aria-label="Trainer business">
          <section className="rounded-lg border p-4 space-y-2" aria-label="Trainer recruitment and readiness">
            <h3 className="font-semibold">Trainer recruitment and readiness</h3>
            {snapshot.trainerReadiness ? (
              <>
                <dl className="grid gap-3 sm:grid-cols-2">
                  {([
                    ["Current trainer profiles",snapshot.trainerReadiness.registered],
                    ["New trainer profiles · last 30 days",snapshot.trainerReadiness.registeredLast30Days],
                    ["Trainers with credential records",snapshot.trainerReadiness.credentialRecords],
                    ["Trainers with pending credential review",snapshot.trainerReadiness.pendingCredentialReview],
                    ["Currently verified trainers",snapshot.trainerReadiness.currentlyVerified],
                    ["Verified trainers with discoverable listings",snapshot.trainerReadiness.verifiedWithListings],
                    ["Verified trainers visiting · last 30 days",snapshot.trainerReadiness.verifiedRecentVisitors],
                    ["Verified trainers with listings and recent visits",snapshot.trainerReadiness.verifiedListedRecentVisitors],
                  ] as const).map(([label,value])=><div key={label} className="rounded border p-3"><dt className="text-sm">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
                </dl>
                <p className="text-xs text-muted-foreground">Current status counts, not historical conversions. A visit does not mean a class was delivered or a sale occurred. Recruitment source attribution is not available here.</p>
              </>
            ) : <p role="status">Trainer readiness metrics unavailable. Refresh to try again.</p>}
          </section>
          <section className="rounded-lg border p-4 space-y-2" aria-label="Trainer visit retention">
            <h3 className="font-semibold">Trainer visit retention</h3>
            {snapshot.trainerActivity ? (
              <>
                <p>{snapshot.trainerActivity.registeredTrainers} current trainer profiles · {snapshot.trainerActivity.activeTrainers30d} visited in the last 30 UTC days.</p>
                <p className="text-sm">Signup cohort: {snapshot.trainerActivity.cohortStart} through {snapshot.trainerActivity.cohortEnd} UTC.</p>
                {snapshot.trainerActivity.cohort ? (
                  <dl className="grid gap-2 sm:grid-cols-2">
                    <div><dt>Visited in first week</dt><dd>{snapshot.trainerActivity.cohort.activated} of {snapshot.trainerActivity.cohort.signups}</dd></div>
                    <div><dt>Returned in second week</dt><dd>{snapshot.trainerActivity.cohort.returned === null ? "Insufficient data" : `${snapshot.trainerActivity.cohort.returned} of ${snapshot.trainerActivity.cohort.activated} first-week visitors`}</dd></div>
                  </dl>
                ) : <p>At least 10 signups are required for cohort reporting.</p>}
                <p className="text-xs text-muted-foreground">Signed-in visits only, not trainer verification, workout publication or revenue retention. Current role is used; historical role changes are not tracked here.</p>
              </>
            ) : <p role="status">Trainer activity unavailable. Refresh to try again.</p>}
          </section>

          <section className="space-y-2 rounded-lg border p-4" aria-label="Trainer product retention">
            <h3 className="font-semibold">Trainer product retention</h3>
            {snapshot.trainerRetention ? (
              <>
                <p className="text-sm">First recorded actions from {snapshot.trainerRetention.cohortStart} through {snapshot.trainerRetention.cohortEnd} UTC.</p>
                {snapshot.trainerRetention.cohort ? (
                  <p>
                    {snapshot.trainerRetention.cohort.returned} of {snapshot.trainerRetention.cohort.activated} trainers recorded another qualifying action in their second week.
                  </p>
                ) : <p>At least 10 first-time trainers are required for this report.</p>}
                <p className="text-xs text-muted-foreground">
                  Counts retained approvals for public workouts and program editions, documented member entry to ended live classes, and verified private deliveries. Removed records or changed review states can affect historical counts.
                </p>
              </>
            ) : <p role="status">Trainer product retention unavailable. Refresh to try again.</p>}
          </section>

          </div>
          <div id="hq-overview-reviews" tabIndex={-1} className="scroll-m-4">
            <div className="mb-3 flex items-center gap-2">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-lg font-semibold">Needs your review</h3>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {reviews.map((item) => (
                <div key={item.name} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="font-semibold">{item.name}</h4>
                    <span className="chip tabular-nums">
                      {item.count === null ? "Unavailable" : `${item.count} pending`}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {item.detail}
                  </p>
                  <button
                    className="btn btn-outline mt-3"
                    onClick={() => {
                      if (onOpenSection) onOpenSection(item.destination);
                      else document.getElementById(item.destination)?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    Open review section
                  </button>
                </div>
              ))}
            </div>
            {reviews.every((item) => item.count === 0) && (
              <p className="mt-3 text-sm text-muted-foreground">
                Nothing pending in the four review queues right now.
              </p>
            )}
          </div>

          <div className="rounded-lg border p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-semibold">Feature gates</h3>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Database switches only. An enabled switch does not prove payment,
              media moderation or other external services have been tested.
            </p>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              {(
                [
                  ["Creator memberships", snapshot.settings.creatorMembershipsEnabled],
                  ["Native program payments", snapshot.settings.nativeProgramPaymentsEnabled],
                  ["Community photos", snapshot.settings.communityPhotosEnabled],
                  ["Community feed ads", snapshot.settings.communityAdsEnabled],
                ] as const
              ).map(([label, enabled]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-2 rounded-md bg-secondary px-3 py-2"
                >
                  <span>{label}</span>
                  <span className={enabled ? "font-medium" : "text-muted-foreground"}>
                    {enabled === null ? "Unavailable" : enabled ? "Enabled in database" : "Disabled"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {snapshot.queuedContactRequests !== null && snapshot.queuedContactRequests > 0 && (
            <p role="status" className="text-sm">
              {snapshot.queuedContactRequests} contact delivery request(s)
              are waiting for processing. Check Resend and server logs before
              retrying anything.
            </p>
          )}
          <div id="hq-overview-demand" tabIndex={-1} className="space-y-3 scroll-m-4" role="group" aria-label="Demand and search">
          <section className="rounded-lg border p-4 space-y-3" aria-label="Observed public search outcomes">
            <h3 className="font-semibold">Observed public search outcomes</h3>
            <p className="text-xs text-muted-foreground">Last 30 complete UTC days. Successful allowlisted, explicit public search observations; excludes private safety-filtered workouts and personalized program ranking. Source-level member counts are rounded down and may overlap. These are browser-reported outcome buckets, not independently verified search totals.</p>
            {!snapshot.searchOutcomes?<p>Search outcomes unavailable. Refresh to retry.</p>:!snapshot.searchOutcomes.rows.length?<p>Insufficient data for privacy-protected search outcomes.</p>:<div className="space-y-2">{snapshot.searchOutcomes.rows.map(row=><article key={row.source} className="rounded border p-3">
              <h4 className="font-semibold capitalize">{row.source}</h4><p>At least {row.members} members with recorded searches.</p>
              <p>Zero results: {row.zeroMembers===null?"Not reportable":`At least ${row.zeroMembers} members`}</p>
              <p>1–3 results: {row.sparseMembers===null?"Not reportable":`At least ${row.sparseMembers} members`}</p>
              <p>4+ results: {row.manyMembers===null?"Not reportable":`At least ${row.manyMembers} members`}</p>
            </article>)}</div>}
          </section>
          <section className="rounded-lg border p-4 space-y-3" aria-label="Marketplace demand gaps">
            <h3 className="font-semibold">Marketplace demand gaps</h3>
            <p className="text-xs text-muted-foreground">Last 30 complete UTC days of allowlisted, signed-in discovery activity. Only sufficiently large groups are displayed. Counts are rounded down; no private searches or member identities are shown.</p>
            {!snapshot.demand ? <p>Demand insights unavailable. Refresh to retry.</p> : !snapshot.demand.sufficient || !snapshot.demand.rows.length ? <p>Insufficient data for privacy-protected marketplace insights.</p> : <div className="space-y-2">{snapshot.demand.rows.map((row,index)=><article key={index} className="rounded border p-3 text-sm">
              <h4 className="font-semibold break-words">{[row.topic.term,...(row.topic.categories??[]),...discoveryLabels(row.topic.tags),...row.topic.equipment,row.topic.minutes?`${row.topic.minutes} minute limit`:"",row.topic.difficulty].filter(Boolean).join(" · ")||"Fitness discovery"}</h4>
              <p>{row.source} · At least {row.members} members · Average matching supply: {row.averageSupply}</p>
              {row.zeroResults!==null&&<p>At least {row.zeroResults} members with zero matching supply.</p>}
              {row.lowResults!==null&&<p>At least {row.lowResults} members with three or fewer matching items.</p>}
              {row.repeatUnmetMembers!==null&&<p>At least {row.repeatUnmetMembers} members with zero matching supply on multiple distinct days.</p>}
            </article>)}</div>}
            <p className="text-xs text-muted-foreground">These are matching-supply estimates, not tracked impressions, sales forecasts or actual search-to-purchase conversion. Use them to investigate content gaps.</p>
          </section>
          </div>
          <section id="hq-support-delivery" tabIndex={-1} className="scroll-m-4 rounded-lg border p-4 space-y-3" aria-label="Support delivery operations">
            <h3 className="font-semibold">Support delivery operations</h3>
            {snapshot.supportDelivery ? <>
              <p className="text-xs text-muted-foreground">Delivery metadata only, not a count of unresolved support cases. A sent message may still need a response.</p>
              {snapshot.supportDelivery.urgentUnconfirmed > 0 && <p role="status" className="rounded border border-destructive p-3">{snapshot.supportDelivery.urgentUnconfirmed} safety or payment-related requests have unconfirmed email delivery. Review these first.</p>}
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt>Pending delivery</dt><dd>{snapshot.supportDelivery.pending}</dd></div>
                <div><dt>Failed delivery</dt><dd>{snapshot.supportDelivery.failed}</dd></div>
                <div><dt>Pending past lease</dt><dd>{snapshot.supportDelivery.stalePending}</dd></div>
                <div><dt>Sent requests created in last 7 days</dt><dd>{snapshot.supportDelivery.sentLast7Days}</dd></div>
              </dl>
              {snapshot.supportDelivery.byTopic.length ? <ul className="space-y-2">{snapshot.supportDelivery.byTopic.map(row=><li key={row.topic} className="flex flex-wrap justify-between gap-2 border-b py-2"><span>{row.topic}</span><span className="text-sm">{row.pending} pending · {row.failed} failed</span></li>)}</ul> : <p>No unconfirmed delivery requests.</p>}
              <p className="text-xs text-muted-foreground">No message content or contact details are stored in these metrics. No email is retried automatically from this panel.</p>
            </> : <p>Support delivery details unavailable. Refresh to retry.</p>}
            <FounderSupportDeliveryQueue/>
          </section>
          <div id="hq-overview-readiness" tabIndex={-1} className="scroll-m-4"><FounderLaunchReadiness report={snapshot.launchReadiness} /></div>
          <div id="hq-overview-finances" tabIndex={-1} className="space-y-3 scroll-m-4" role="group" aria-label="Financial reports">
          <FounderMarketplaceReceipts report={snapshot.marketplaceReceipts} />
          <FounderCohortEconomics />
          <FounderReconciledStreams />
          <LiveSponsorReport view="founder" />
          <FounderOperatingRecords />
          </div>
          <div id="hq-overview-deletion" tabIndex={-1} className="scroll-m-4"><FounderDeletionReview /><FounderRetentionReview owner={owner} /><FounderEducationQualifications owner={owner} /></div>
          <p className="text-xs text-muted-foreground">
            Last checked: {new Date(snapshot.fetchedAt).toLocaleString()}.
            Deployment health, outreach, scheduled social posts, and external
            provider readiness are not connected yet. No automatic action is
            taken from this panel.
          </p>
        </>
      )}
    </section>
  );
}
