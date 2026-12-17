import { CreatorDiscoveryObservations } from "./CreatorDiscoveryObservations";
import { CreatorCancellationHistory } from "./CreatorCancellationHistory";
import { CreatorWorkoutSearchStarts } from "./CreatorWorkoutSearchStarts";
import {z} from "zod";
import {businessMetricsSchema,membershipGrowthSchema,contentOutcomesSchema,sessionComparisonSchema,demandReportSchema} from "@/lib/creator-report-validation";
import { CATEGORIES } from "@/lib/data";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { TrainerWelcomeGuides, trainerWelcomeMatch } from "./TrainerWelcomeGuides";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { discoveryLabels } from "@/lib/discovery";
import { StorefrontClicksMetric } from "./StorefrontClicksMetric";
import { TrainerProfileVisitsMetric } from "./TrainerProfileVisitsMetric";
import { CreatorTrybeEngagement } from "./CreatorTrybeEngagement";
import { CreatorMembershipGrowth, type MembershipGrowth, CreatorMembershipMetrics } from "./CreatorMembershipMetrics";
import { CreatorSessionSummary, type SessionComparison } from "./CreatorSessionSummary";
import { CreatorWorkoutCompletionMetric } from "./CreatorWorkoutCompletionMetric";
import { CreatorContentOutcomes, type ContentOutcomes } from "./CreatorContentOutcomes";
import type { Tables } from "@/integrations/supabase/types";
const fail = (e: unknown) =>
  toast.error(e instanceof Error ? e.message : "Action unavailable");
const money = (n: number) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export function WorkWithMe({ trainerId }: { trainerId: string }) {
  const me = useUserId();
  return <PartnershipInquiry key={`${me ?? "public"}:${trainerId}`} me={me} trainerId={trainerId}/>;
}
function PartnershipInquiry({me,trainerId}:{me:string|null;trainerId:string}) {
  const [open,setOpen]=useState(false), [busy,setBusy]=useState(false);
  const locked=useRef(false), mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  return (
    <section className="card my-4 p-5">
      <h2 className="text-xl font-bold">Work With Me</h2>
      <p>
        For professional collaborations and partnerships. This inquiry stays
        separate from personal messages.
      </p>
      {!me ? (
        <Link to="/account" className="btn btn-outline mt-3">
          Sign in to inquire
        </Link>
      ) : (
        me !== trainerId && (
          <button
            className="btn btn-outline mt-3"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
          >
            Professional inquiry
          </button>
        )
      )}
      {open && me && me!==trainerId && (
        <form
          className="mt-4 grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (locked.current || !me || me===trainerId) return;
            locked.current=true;
            const form = new FormData(e.currentTarget);
            setBusy(true);
            try {
              const auth=await supabase.auth.getUser();
              if (!mounted.current) return;
              if (auth.error || auth.data.user?.id!==me) throw new Error("Account changed. Sign in again before sending.");
              const r = await supabase.rpc("submit_creator_partnership", {
                p_trainer: trainerId,
                p_name: String(form.get("name")),
                p_organization: String(form.get("organization")),
                p_email: String(form.get("email")),
                p_type: String(form.get("type")),
                p_description: String(form.get("description")),
                p_budget: String(form.get("budget")),
                p_timeline: String(form.get("timeline")),
              });
              if (!mounted.current) return;
              if (r.error) throw r.error;
              setOpen(false);
              toast.success("Inquiry sent privately to the trainer");
            } catch (e) {
              if(mounted.current) fail(e);
            } finally {
              locked.current=false;
              if(mounted.current) setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="grid gap-3">
            {[
              ["name", "Your name", 120],
              ["organization", "Business or organization", 160],
              ["email", "Contact email", 254],
              ["type", "Collaboration type", 80],
              ["budget", "Estimated budget (optional)", 160],
              ["timeline", "Proposed timeline (optional)", 160],
            ].map(([name, label, max]) => (
              <label key={name}>
                {" "}
                {label}
                <input
                  className="field"
                  name={String(name)}
                  type={name === "email" ? "email" : "text"}
                  required={!["budget", "timeline"].includes(String(name))}
                  maxLength={Number(max)}
                />
              </label>
            ))}
            <label>
              Project description
              <textarea
                name="description"
                className="field"
                minLength={20}
                maxLength={4000}
                required
              />
            </label>
            <p className="text-xs">
              Your contact details are shared with this trainer. Avoid sensitive
              personal information. Limited to five inquiries per day and one
              per trainer per hour.
            </p>
            <button className="btn btn-primary">
              {busy ? "Sending…" : "Send inquiry"}
            </button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
export function PartnershipInbox() {
  const me=useUserId();
  return me ? <PartnershipInboxContent key={me} me={me}/> : null;
}
function PartnershipInboxContent({me}:{me:string}) {
  const [rows, setRows] = useState<Tables<"creator_partnerships">[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false), [loading,setLoading]=useState(true), [attempt,setAttempt]=useState(0), [page,setPage]=useState(0), [hasMore,setHasMore]=useState(false);
  const locked=useRef(false), mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(() => {
    let active = true;
    const controller=new AbortController();
    setRows([]);
    setLoading(true);
    setError("");
    setHasMore(false);
    if (me)
      void supabase
        .from("creator_partnerships")
        .select("*")
        .eq("trainer_id", me)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page*25,page*25+25)
        .abortSignal(controller.signal)
        .then((r) => {
          if (active) {
            if (r.error || !Array.isArray(r.data) || r.data.some(row=>row.trainer_id!==me)) setError("Partnership inbox unavailable");
            else {
              setRows(r.data.slice(0,25));
              setHasMore(r.data.length>25);
            }
            setLoading(false);
          }
        },()=>{if(active){setError("Partnership inbox unavailable");setLoading(false);}});
    return () => {
      active = false;
      controller.abort();
    };
  }, [me,attempt,page]);
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-bold">Partnerships</h2>
      {error && <p role="alert">{error} <button type="button" className="underline" onClick={()=>setAttempt(n=>n+1)}>Retry inquiries</button></p>}
      {loading && <p role="status">Loading professional inquiries…</p>}
      {!loading && !error && !rows.length && <p>{page===0?"No professional inquiries yet.":"No further inquiries on this page."}</p>}
      {!loading && !error && rows.map((r) => (
        <article key={r.id} className="rounded border p-4 space-y-2">
          <h3 className="font-bold">
            {r.organization} · {r.collaboration}
          </h3>
          <p>
            {r.name} ·{" "}
            <a href={`mailto:${r.email}`} className="underline">
              {r.email}
            </a>
          </p>
          <p className="whitespace-pre-wrap">{r.description}</p>
          <p>
            {r.budget && `Budget: ${r.budget}`}{" "}
            {r.timeline && `Timeline: ${r.timeline}`}
          </p>
          <label>
            Inquiry status
            <select
              className="field"
              value={r.status}
              disabled={busy}
              onChange={async (e) => {
                const status = e.target.value;
                if(locked.current || r.trainer_id!==me || status===r.status)return;
                locked.current=true;
                setBusy(true);
                try {
                  const auth=await supabase.auth.getUser();
                  if(!mounted.current)return;
                  if(auth.error || auth.data.user?.id!==me)throw new Error("Account changed. Refresh your inbox.");
                  const result = await supabase.rpc(
                    "update_creator_partnership",
                    { p_id: r.id, p_status: status },
                  );
                  if(!mounted.current)return;
                  if (result.error) throw result.error;
                  setRows((v) =>
                    v.map((x) => (x.id === r.id ? { ...x, status } : x)),
                  );
                } catch (e) {
                  if(mounted.current)fail(e);
                } finally {
                  locked.current=false;
                  if(mounted.current)setBusy(false);
                }
              }}
            >
              {["new", "discussion", "accepted", "declined", "archived"].map(
                (v) => (
                  <option key={v} value={v}>
                    {v === "discussion" ? "In Discussion" : v}
                  </option>
                ),
              )}
            </select>
          </label>
          <time className="text-xs">
            {new Date(r.created_at).toLocaleString()}
          </time>
        </article>
      ))}
      {(page>0||hasMore)&&<nav aria-label="Partnership inbox pages" className="flex flex-wrap items-center gap-2"><button type="button" className="btn btn-outline" disabled={busy||loading||page===0} onClick={()=>setPage(n=>n-1)}>Previous inquiries</button><span role="status">Page {page+1}</span><button type="button" className="btn btn-outline" disabled={busy||loading||!!error||!hasMore} onClick={()=>setPage(n=>n+1)}>Next inquiries</button></nav>}
    </section>
  );
}
type BusinessMetrics=z.infer<typeof businessMetricsSchema>;
export function CreatorAnalytics() {
  const accountId = useUserId();
  return accountId ? <CreatorAnalyticsReport key={accountId} accountId={accountId} /> : null;
}

function CreatorAnalyticsReport({ accountId }: { accountId: string }) {
  const [growth,setGrowth]=useState<MembershipGrowth|"unavailable"|null>(null);
  const [contentOutcomes,setContentOutcomes]=useState<ContentOutcomes|"unavailable"|null>(null);
  const [sessionSummary, setSessionSummary] = useState<SessionComparison | "unavailable" | null>(null);
  const [period, setPeriod] = useState("30"),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [metrics, setMetrics] = useState<BusinessMetrics | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setMetrics(null);
    setSessionSummary(null);
    setContentOutcomes(null);
    setGrowth(null);
    setError("");
    const until =
      period === "custom" ? new Date(`${end}T00:00:00`) : new Date();
    if (period === "custom") until.setDate(until.getDate() + 1);
    const since =
      period === "custom"
        ? new Date(`${start}T00:00:00`)
        : new Date(until.getTime() - Number(period) * 86400000);
    if (
      !Number.isFinite(since.getTime()) ||
      !Number.isFinite(until.getTime()) ||
      since >= until || until.getTime()-since.getTime()>366*86400000
    ) {
      setError("Choose a valid start and end date.");
      return;
    }
    const range = { p_owner:accountId, p_start: since.toISOString(), p_end: until.toISOString() };
    void supabase
      .rpc("creator_business_report_for_account", range)
      .then((r) => {
        if (active) {
          if (r.error) setError(r.error.message);
          else {const parsed=businessMetricsSchema.safeParse(r.data);if(parsed.success)setMetrics(parsed.data);else setError("Business report unavailable: invalid or incomplete response.");}
        }
      },()=>{if(active)setError("Business report unavailable. Retry the report.");});
    void supabase.rpc("creator_membership_growth",range).then(result=>{if(active){const parsed=membershipGrowthSchema.safeParse(result.data);setGrowth(result.error||!parsed.success?"unavailable":parsed.data);}},()=>{if(active)setGrowth("unavailable");});
    void supabase.rpc("creator_content_outcomes",range).then(result=>{if(active){const parsed=contentOutcomesSchema.safeParse(result.data);setContentOutcomes(result.error||!parsed.success?"unavailable":parsed.data);}},()=>{if(active)setContentOutcomes("unavailable");});
    void supabase.rpc("creator_session_comparison", range).then((result) => {
      if(active){const parsed=sessionComparisonSchema.safeParse(result.data);setSessionSummary(result.error||!parsed.success?"unavailable":{...parsed.data,current:{...parsed.data.current,repeatPrivateClients:parsed.data.current.repeatPrivateClients??null},previous:{...parsed.data.previous,repeatPrivateClients:parsed.data.previous.repeatPrivateClients??null}});}
    },()=>{if(active)setSessionSummary("unavailable");});
    return () => {
      active = false;
    };
  }, [accountId, period, start, end, attempt]);
  const items = metrics
    ? [
        ["Total followers", metrics.followers],
        ["New follows", metrics.newFollowers],
        ["Unfollows", metrics.unfollows],
        ["Net follower growth", metrics.newFollowers - metrics.unfollows],
        ["Video playback starts since rollout", metrics.videoViews],
        ["Playback starts in period", metrics.periodViews],
        [
          "Unique signed-in viewers in period",
          metrics.uniqueSignedInViewers == null
            ? "Insufficient data"
            : `At least ${metrics.uniqueSignedInViewers}`,
        ],
        [
          "Average workout viewed in reported sessions",
          metrics.sampledWatchPercent == null
            ? "Insufficient data"
            : `About ${metrics.sampledWatchPercent}%`,
        ],
        ["Trybe members", metrics.trybeMembers],
        ["New Trybe members", metrics.newTrybeMembers],
        ["Active paying subscribers", metrics.subscribers],
        ["Unread messages", metrics.unreadMessages],
        ["New partnerships", metrics.newPartnerships],
      ]
    : [];
  const utcToday = new Date();
  const firstUtcDay = new Date(utcToday);
  if (period !== "custom") {
    firstUtcDay.setUTCDate(firstUtcDay.getUTCDate() - Number(period) + 1);
  }
  const reportingDays = {
    firstDay: period === "custom" ? start : firstUtcDay.toISOString().slice(0, 10),
    lastDay: period === "custom" ? end : utcToday.toISOString().slice(0, 10),
  };
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">Business analytics</h2>
      <label>
        Reporting period
        <select
          className="field"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {["7", "30", "90", "custom"].map((p) => (
            <option key={p} value={p}>
              {p === "custom" ? "Custom dates" : `Last ${p} days`}
            </option>
          ))}
        </select>
      </label>
      {period === "custom" && (
        <div className="flex flex-wrap gap-3">
          <label>
            From
            <input
              type="date"
              className="field"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              className="field"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Retry report
          </button>
        </p>
      )}
      {!metrics && !error && <p role="status">Loading your business…</p>}
      {metrics && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {items.map(([label, value]) => (
              <div className="card p-4" key={label}>
                <p className="text-sm">{label}</p>
                <strong className="text-2xl">{value}</strong>
              </div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <StorefrontClicksMetric accountId={accountId} {...reportingDays} />
            <TrainerProfileVisitsMetric accountId={accountId} {...reportingDays} />
          </div>
          <CreatorSessionSummary
            summary={sessionSummary === "unavailable" ? null : sessionSummary?.current??null}
            previous={sessionSummary === "unavailable" ? null : sessionSummary?.previous??null}
            previousRange={sessionSummary === "unavailable" || !sessionSummary ? "" : new Date(sessionSummary.previousStart).toLocaleString()+" to "+new Date(sessionSummary.previousEnd).toLocaleString()+" (exclusive)"}
            failed={sessionSummary === "unavailable"}
          />
          <CreatorCancellationHistory owner={accountId}/>
          <CreatorDiscoveryObservations owner={accountId}/>
          {metrics.trybeParticipants !== undefined && (
            <CreatorTrybeEngagement
              participants={metrics.trybeParticipants}
              comments={metrics.trybeComments ?? null}
              ballots={metrics.trybePollBallots ?? null}
            />
          )}
          {metrics.paidMembershipRenewals !== undefined && (
            <CreatorMembershipMetrics
              renewals={metrics.paidMembershipRenewals}
              coverageLoss={metrics.paidCoverageLossPercent ?? null}
            />
          )}
          <CreatorMembershipGrowth report={growth==="unavailable"?null:growth} failed={growth==="unavailable"}/>
          <CreatorContentOutcomes report={contentOutcomes==="unavailable"?null:contentOutcomes} failed={contentOutcomes==="unavailable"}/>
          <CreatorWorkoutCompletionMetric key={accountId} owner={accountId} />
          <h3 className="text-xl font-bold">Trainer earnings after fees</h3>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              ["Subscriptions", "subscription"],
              ["Live drop-ins", "live"],
              ["Private sessions", "oneonone"],
              ["Hosted programs", "program"],
              ["Eligible water-break ads", "ads"],
            ].map(([label, key]) => (
              <div className="card p-4" key={key}>
                {label}
                <p className="text-2xl font-bold">
                  {Object.hasOwn(metrics.earnings,key!)?money(metrics.earnings[key!]!):"No recorded earnings"}
                </p>
              </div>
            ))}
            <div className="card p-4">
              Total earnings
              <p className="text-2xl font-bold">{money(metrics.totalEarned)}</p>
            </div>
            <div className="card p-4">
              Pending net transfers<p>{money(metrics.pendingTransfers)}</p>
            </div>
            <div className="card p-4">
              Completed net transfers<p>{money(metrics.completedTransfers)}</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Views count authorized playback starts. Unique viewer and workout
            viewing reports exclude guests and require at least 10 viewers.
            Unique viewer counts are rounded down to a multiple of 10.
            Workout viewing uses player checkpoints, excludes sessions with no
            checkpoint, and rounds down to five percentage points. Earnings use
            dated receipts with current refunds and disputes. Transfers do not
            represent bank payouts.
          </p>
        </>
      )}
    </section>
  );
}
type DemandRow=z.infer<typeof demandReportSchema>["rows"][number];
export function AudienceDemandInsights() {
  const accountId = useUserId();
  return accountId ? <AudienceDemandInsightsReport key={accountId} accountId={accountId} /> : null;
}

function AudienceDemandInsightsReport({ accountId }: { accountId: string }) {
  const [days, setDays] = useState(30),
    [tab, setTab] = useState("Trending"),
    [report, setReport] = useState<{
      sufficient: boolean;
      rows: DemandRow[];
    } | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setReport(null);
    setError("");
    void supabase
      .rpc("creator_demand_insights", {
        p_days: days,
        p_audience: tab === "My Audience",
      })
      .then((r) => {
        if (active) {
          if (r.error) setError(r.error.message);
          else {const parsed=demandReportSchema.safeParse(r.data);if(parsed.success)setReport(parsed.data);else setError("Demand report unavailable: invalid or incomplete response.");}
        }
      },()=>{if(active)setError("Demand report unavailable. Retry the report.");});
    return () => {
      active = false;
    };
  }, [days, tab, attempt]);
  const rows =
    report?.sufficient?report.rows.filter(
      (r) =>
        tab !== "Content Gaps" ||
        r.lowResults !== null ||
        r.zeroResults !== null,
    ) : [];
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-2xl font-bold">What Members Are Looking For</h2>
      <p className="text-sm">
        Aggregated signed-in search and filter activity. Complete days only. At
        least 20 different members in the reporting group and 10 per topic are
        required. Sensitive searches are excluded. Counts reflect observed
        demand, not a promise of future sales.
      </p>
      <div
        role="tablist"
        aria-label="Audience demand"
        className="flex flex-wrap gap-2"
      >
        {["Trending", "Content Gaps", "My Audience"].map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`chip ${tab === t ? "chip-active" : ""}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <label>
        Reporting period
        <select
          className="field"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </select>
      </label>
      <CreatorWorkoutSearchStarts accountId={accountId} days={days} />
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Retry report
          </button>
        </p>
      )}
      {!error && !report && (
        <p role="status">Loading privacy-protected insights…</p>
      )}
      {report && (!report.sufficient || !rows.length) && (
        <p role="status">
          Insufficient data to show privacy-protected {tab.toLowerCase()}{" "}
          insights yet.
        </p>
      )}
      {rows.map((r, i) => (
        <article key={i} className="border rounded p-3">
          <h3 className="font-bold">
            {[
              r.topic.term,
              ...(r.topic.categories ??
                (r.topic.category ? [r.topic.category] : [])),
              ...discoveryLabels(r.topic.tags),
              ...r.topic.equipment,
              r.topic.minutes
                ? r.topic.minutes === 999
                  ? "45+ min"
                  : `${r.topic.exact ? "Exactly " : r.topic.minMinutes ? `${r.topic.minMinutes}–` : "Up to "}${r.topic.minutes} min`
                : "",
              r.topic.difficulty,
            ]
              .filter(Boolean)
              .join(" · ")}
          </h3>
          <p>
            {r.source} · {r.members} distinct members · average matching supply{" "}
            {r.averageSupply}
          </p>
          {r.zeroResults !== null && (
            <p>{r.zeroResults} members had at least one zero-supply search.</p>
          )}
          {r.lowResults !== null && (
            <p>{r.lowResults} members had three or fewer matching items.</p>
          )}
          {r.repeatUnmetMembers != null && <p>At least {r.repeatUnmetMembers} members searched this topic on two or more distinct days with zero matching supply.</p>}
          {(r.zeroResults !== null || r.lowResults !== null) && <p className="mt-2 text-sm text-muted-foreground">Opportunity to investigate: consider a relevant, appropriately qualified workout or program. These are catalog supply estimates, not actual page result impressions or conversion measurements.</p>}
        </article>
      ))}
    </section>
  );
}
export function SubscriberLive() {
  const [seatCapacity,setSeatCapacity]=useState("");
  const [category, setCategory] = useState("Strength"),
    [level, setLevel] = useState("All levels"),
    [tags, setTags] = useState<string[]>([]),
    [description, setDescription] = useState(""),
    [recording, setRecording] = useState(false);
  const [title, setTitle] = useState(""),
    [busy, setBusy] = useState(false),
    [session, setSession] = useState<string | null>(null);
  return (
    <section className="card space-y-3 p-5">
      <h2 className="text-xl font-bold">Go Live Now — subscribers only</h2>
      <p>
        Requires current verified credentials, CPR/AED and payout eligibility.
        No on-demand uploads are required. Subscribers enter without a charge or token.
        Opted-in subscribers are notified when you actually join the room.
      </p>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const capacity=seatCapacity.trim()===""?null:Number(seatCapacity);
            if(capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>10000))throw new Error("Enter a whole seat limit from 1 to 10,000.");
            const r = await supabase.rpc("start_subscriber_live_with_capacity", {
              p_title: title,
              p_minutes: 45,
              p_category: category,
              p_level: level,
              p_tags: tags,
              p_description: description,
              p_recording: recording,
              p_capacity: capacity,
            });
            if (r.error) throw r.error;
            setSession(r.data);
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Session title
          <input
            className="field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            required
          />
        </label>
        <label>
          Workout category
          <select
            className="field"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Experience level
          <select
            className="field"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            {["All levels", "Beginner", "Intermediate", "Advanced"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Description, equipment and modifications
          <textarea
            className="field"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={3000}
          />
        </label>
        <DiscoveryFilters value={tags} onChange={setTags} />
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={recording}
            onChange={(e) => setRecording(e.target.checked)}
          />
          Save a private recording for independent review. Subscribers will see
          the recording notice.
        </label>
        <label>Member seat limit (optional)<input className="field" type="number" min={1} max={10000} step={1} value={seatCapacity} onChange={e=>setSeatCapacity(e.target.value)}/></label>
        <button className="btn btn-primary" disabled={busy}>
          Create subscriber live
        </button>
      </form>
      {session && (
        <p>
          Session created. Use the live class listing to join as host; end it
          with your class controls.{" "}
          <Link to="/live" className="underline">
            Open Live Studio room
          </Link>
        </p>
      )}
    </section>
  );
}
export function CreatorPerks() {
  const owner = useUserId();
  return owner ? <CreatorPerksForOwner key={owner} owner={owner} /> : <p>Sign in to see Creator Perks.</p>;
}

function CreatorPerksForOwner({ owner }: { owner: string }) {
  const perks = useQuery({
    queryKey: ["creator-perks", owner], retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      const [offers, credentials] = await Promise.all([
        supabase.from("creator_perks").select("*").eq("published", true)
          .order("category").abortSignal(signal),
        supabase.from("certifications").select("*").eq("user_id", owner)
          .eq("status", "verified").abortSignal(signal),
      ]);
      if (offers.error || credentials.error || !Array.isArray(offers.data) || !Array.isArray(credentials.data))
        throw new Error("Creator Perks unavailable");
      return { items: offers.data, certs: credentials.data };
    },
  });
  const items = perks.isSuccess ? perks.data.items : [];
  const certs = perks.isSuccess ? perks.data.certs : [];
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">Creator Perks</h2>
      <p>
        Real partner benefits for verified trainers. Offers are subject to
        eligibility and expiration; no active discounts are assumed.
      </p>
      {perks.isPending && <p role="status">Loading perks and credentials…</p>}
      {perks.isError && <p role="alert">Could not load perks and credentials.{" "}
        <button type="button" className="underline" disabled={perks.isFetching}
          onClick={() => void perks.refetch()}>Retry Creator Perks</button>
      </p>}
      {perks.isSuccess && items.length === 0 && (
        <p>No published partner offers are available to your account.</p>
      )}
      {certs
        .filter((c) => {
          const days = Math.ceil(
            (Date.parse(c.expires) - Date.now()) / 86400000,
          );
          return (
            days <= 60 &&
            !certs.some(
              (n) =>
                n.id !== c.id &&
                n.name.toLowerCase() === c.name.toLowerCase() &&
                Date.parse(n.expires) > Date.parse(c.expires),
            )
          );
        })
        .map((c) => (
          <article key={c.id} className="card p-4">
            <strong>{c.name}</strong>
            <p>
              Expires {c.expires} ·{" "}
              {Math.ceil((Date.parse(c.expires) - Date.now()) / 86400000)} days
              remaining
            </p>
            <p>
              Renew with the issuer, then submit new evidence in Settings for
              independent review. Previous verification decisions are preserved.
            </p>
            {items
              .filter(
                (p) =>
                  p.credential_pattern &&
                  c.name
                    .toLowerCase()
                    .includes(p.credential_pattern.toLowerCase()),
              )
              .map((p) => (
                <p key={p.id}>
                  Related offer: {p.partner} · {p.benefit}
                </p>
              ))}
          </article>
        ))}
      {items.map((p) => (
        <article key={p.id} className="card space-y-2 p-5">
          <p className="text-sm">{p.category}</p>
          <h3 className="text-xl font-bold">{p.partner}</h3>
          <p>{p.description}</p>
          <p>{p.benefit}</p>
          <p>Eligibility: {p.eligibility}</p>
          <p>{p.redemption}</p>
          {p.expires_at && (
            <p>Expires {new Date(p.expires_at).toLocaleDateString()}</p>
          )}
          <p className="text-sm">{p.disclosure}</p>
          {p.url && (
            <a
              className="underline"
              href={p.url}
              target="_blank"
              rel="noopener noreferrer sponsored"
            >
              Partner redemption
            </a>
          )}
        </article>
      ))}
    </section>
  );
}
export function TryumphSchool({ trainerView = false }: { trainerView?: boolean } = {}) {
  const viewer = useUserId();
  return <SchoolForViewer key={viewer ?? "public"} viewer={viewer} trainerView={trainerView} />;
}

function SchoolForViewer({ viewer, trainerView }: { viewer: string | null; trainerView: boolean }) {
  const Heading = trainerView ? "h2" : "h1";
  const [search, setSearch] = useState("");
  const tutorials = useQuery({
    queryKey: ["published-school-tutorials", viewer], retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("school_tutorials").select("*").eq("published", true)
        .order("category").order("title").abortSignal(signal);
      if (result.error || !Array.isArray(result.data)) throw new Error("Tutorials unavailable");
      return result.data;
    },
  });
  const items = tutorials.isSuccess ? tutorials.data : [];
  const welcome = trainerView ? trainerWelcomeMatch(search) : null;
  const hasWelcomeMatch = Boolean(welcome && (welcome.introMatches || welcome.guides.length));
  const visible = items.filter((t) =>
    `${t.title} ${t.category} ${t.instructions}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <section className="space-y-4">
      <Heading className="text-2xl font-bold">Tryumph School</Heading>
      <label>
        Search tutorials
        <input
          className="field"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          type="search"
        />
      </label>
      {tutorials.isPending && <p role="status">Loading published tutorials…</p>}
      {tutorials.isError && <p role="alert">Could not load published tutorials.{" "}
        <button type="button" className="underline" disabled={tutorials.isFetching}
          onClick={() => void tutorials.refetch()}>Retry tutorials</button>
      </p>}
      {trainerView && <TrainerWelcomeGuides search={search} />}
      {tutorials.isSuccess && !visible.length && !hasWelcomeMatch && (
        <p>{search.trim() ? "No published tutorials match your search." : "No published tutorials yet."}</p>
      )}
      {visible.map((t) => (
        <details key={t.id} className="card p-5">
          <summary className="font-bold">
            {t.category} · {t.title}
          </summary>
          <p className="whitespace-pre-wrap mt-4">{t.instructions}</p>
          {(t.screenshots as { url: string; alt: string }[]).map((im, i) => (
            <img
              key={i}
              src={im.url}
              alt={im.alt}
              className="mt-3 max-w-full rounded"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ))}
          {t.video_id && (
            <Link
              to="/on-demand"
              search={{ v: t.video_id }}
              className="underline"
            >
              Watch the approved tutorial video
            </Link>
          )}
          <p className="text-xs mt-3">
            Updated {new Date(t.updated_at).toLocaleDateString()}
          </p>
        </details>
      ))}
    </section>
  );
}
const programEngagement = z.array(z.object({
  id: z.uuid(),
  title: z.string(),
  enrollments: z.number().int().nonnegative(),
  starts: z.number().int().nonnegative(),
  averageProgress: z.number().min(0).max(100),
  completionRate: z.number().min(0).max(100),
  lessons: z.array(z.object({
    title: z.string(),
    edition: z.number().int().positive(),
    completed: z.number().int().nonnegative(),
    started: z.number().int().nonnegative(),
  })),
}));

export function CreatorProgramAnalytics() {
  const owner = useUserId();
  return owner ? <ProgramEngagement key={owner} /> : null;
}

function ProgramEngagement() {
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<z.infer<typeof programEngagement> | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void supabase.rpc("creator_program_analytics").abortSignal(controller.signal).then(
      ({ data, error }) => {
        if (controller.signal.aborted) return;
        const parsed = programEngagement.safeParse(data);
        setReport(error || !parsed.success ? "error" : parsed.data);
      },
      () => { if (!controller.signal.aborted) setReport("error"); },
    );
    return () => controller.abort();
  }, [attempt]);
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-bold">Program engagement</h2>
      <p className="text-sm">
        Actual enrollment and progress records, including preserved historical
        editions. Starts require a recorded checkpoint or completion. Counts
        include subscription enrollments; no individual activity is exposed.
        Lower lesson completion can identify potential drop-off points, not
        their cause.
      </p>
      {report === null && <p role="status">Loading program engagement…</p>}
      {report === "error" && (
        <div>
          <p role="alert">Program engagement analytics unavailable.</p>
          <button type="button" className="btn btn-outline" onClick={() => {
            setReport(null);
            setAttempt((value) => value + 1);
          }}>Retry program engagement</button>
        </div>
      )}
      {report?.length === 0 && <p>No structured programs yet.</p>}
      {Array.isArray(report) && report.map((p) => (
        <details key={p.id}>
          <summary>
            {p.title} · {p.enrollments} enrollments · {p.starts} starts ·{" "}
            {p.averageProgress}% average progress · {p.completionRate}%
            completed
          </summary>
          {p.lessons.map((l, i) => (
            <p key={i}>
              Edition {l.edition} · {l.title}: {l.completed} completions /{" "}
              {l.started} recorded starts
            </p>
          ))}
        </details>
      ))}
    </section>
  );
}
export function CreatorComments() {
  const owner = useUserId();
  return owner ? <CommentDeskForOwner key={owner} owner={owner} /> :
    <p role="status">Sign in to manage your community comments.</p>;
}
function CommentDeskForOwner({ owner }: { owner: string }) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const discussion = useQuery({
    queryKey: ["creator-comment-desk", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const posts = await supabase.from("posts").select("id").eq("author_id", owner)
        .order("created_at", { ascending: false }).limit(100).abortSignal(signal);
      if (posts.error) throw posts.error;
      if (!posts.data.length) return { rows: [], holds: [] };
      const [comments, holds] = await Promise.all([
        supabase.from("post_comments").select("*").in("post_id", posts.data.map((post) => post.id))
          .order("created_at", { ascending: false }).limit(100).abortSignal(signal),
        supabase.from("creator_comment_holds").select("comment_id").eq("trainer_id", owner)
          .eq("hidden", true).abortSignal(signal),
      ]);
      if (comments.error || holds.error) throw new Error("Could not verify the comment desk");
      return { rows: comments.data, holds: holds.data.map((hold) => hold.comment_id) };
    },
  });
  const desk = discussion.isSuccess ? discussion.data : undefined;

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: (fields: FormData) => PromiseLike<{ error: unknown }>,
    success: string,
  ) {
    event.preventDefault();
    if (!desk || lock.current) return;
    lock.current = true;
    setSaving(true);
    setFeedback(undefined);
    const form = event.currentTarget;
    const fields = new FormData(form);
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || data.user?.id !== owner || !mounted.current) throw new Error("Account changed");
      const result = await action(fields);
      if (result.error) throw result.error;
      if (!mounted.current) return;
      form.reset();
      await discussion.refetch();
      if (mounted.current) setFeedback({ text: success, failed: false });
    } catch {
      if (mounted.current) setFeedback({ text: "Could not complete the comment action. Check your access and try again.", failed: true });
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <section className="card min-w-0 space-y-4 p-4 sm:p-5" aria-label="Recent community comments">
      <h2 className="text-xl font-bold">Recent community comments</h2>
      <p className="text-sm">
        Review the latest 100 comments across your 100 most recent posts.
        Hiding a comment retains its original text and audit trail.
      </p>
      {discussion.isPending && <p role="status">Loading community comments…</p>}
      {discussion.isError && <div role="alert" className="space-y-2">
        <p>Could not verify your community comments or moderation history.</p>
        <button type="button" className="btn btn-outline" disabled={discussion.isFetching}
          onClick={() => void discussion.refetch()}>Retry community comments</button>
      </div>}
      {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.text}</p>}
      {desk && !desk.rows.length && <p>No comments on your recent posts.</p>}
      {desk?.rows.map((comment) => {
        const hidden = desk.holds.includes(comment.id);
        return <article className="min-w-0 space-y-2 rounded border p-3" key={comment.id}>
          <strong className="break-words [overflow-wrap:anywhere]">{comment.author_name}{hidden ? " · hidden" : ""}</strong>
          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{comment.text}</p>
          <details className="space-y-3">
            <summary className="cursor-pointer font-medium">Comment actions</summary>
            <form className="space-y-2" onSubmit={(event) => void submit(event,
              (fields) => supabase.rpc("moderate_creator_comment", {
                p_id: comment.id, p_hidden: !hidden, p_reason: String(fields.get("reason")),
              }), hidden ? "Comment restored." : "Comment hidden.")}>
              <label className="block">Moderation reason
                <input name="reason" className="field" minLength={3} maxLength={500} required />
              </label>
              <button type="submit" className="btn btn-outline" disabled={saving}>{hidden ? "Restore comment" : "Hide comment"}</button>
            </form>
            <form className="space-y-2" onSubmit={(event) => void submit(event,
              (fields) => supabase.rpc("reply_creator_comment", { p_id: comment.id, p_text: String(fields.get("reply")) }),
              "Reply published.")}>
              <label className="block">Reply
                <input name="reply" className="field" minLength={1} maxLength={1000} required />
              </label>
              <button type="submit" className="btn btn-outline" disabled={saving}>Reply in discussion</button>
            </form>
          </details>
        </article>;
      })}
    </section>
  );
}
export function TrainerUpcomingLives({ trainerId }: { trainerId: string }) {
  return <UpcomingLives key={trainerId} trainerId={trainerId}/>;
}
function UpcomingLives({trainerId}:{trainerId:string}) {
  const [items,setItems]=useState<Tables<"discoverable_lives">[]>([]);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setItems([]);setError(false);setLoading(true);
    void supabase.from("discoverable_lives").select("*")
      .eq("trainer_id",trainerId)
      .gte("starts_at",new Date(Date.now()-3*3600000).toISOString())
      .order("starts_at").order("id").limit(24).abortSignal(controller.signal)
      .then(r=>{
        if(controller.signal.aborted)return;
        if(r.error)setError(true);
        else setItems((r.data??[]).filter(l=>l.starts_at&&l.minutes&&Date.parse(l.starts_at)+l.minutes*60000>Date.now()).slice(0,8));
        setLoading(false);
      },()=>{
        if(!controller.signal.aborted){setError(true);setLoading(false);}
      });
    return ()=>controller.abort();
  },[trainerId,attempt]);
  return <section className="card my-4 p-5 space-y-3" aria-label="Trainer live schedule">
    <h2 className="text-xl font-bold">Live with this trainer</h2>
    {loading?<p role="status">Loading live schedule…</p>:error?<p role="alert">Live schedule unavailable. <button type="button" className="underline" onClick={()=>setAttempt(n=>n+1)}>Retry schedule</button></p>:items.length?items.map(l=><article key={l.id}>
      <h3 className="font-semibold">{l.status==="live"?"Live now · ":""}{l.title}</h3>
      <p>{l.starts_at&&new Date(l.starts_at).toLocaleString()} · {l.session_type==="subscriber"?"Subscribers only":"$5 drop-in · included for eligible subscribers"}</p>
      {l.id&&l.session_type==="scheduled"&&<Link to="/live" search={{classId:l.id}} className="text-sm underline">View class details</Link>}
    </article>):<p>No upcoming live classes are currently listed.</p>}
    <p className="text-xs text-muted-foreground">The live class page confirms current availability and access requirements. A listing is not a reservation.</p>
    <Link to="/live" className="btn btn-outline">Browse live classes</Link>
  </section>;
}
