import { SpotlightDirectoryPlacement } from "@/components/SpotlightPlacement";
import { DiscoveryResultState } from "@/components/DiscoveryResultState";
import { DiscoveryObservationCard } from "@/components/DiscoveryObservationCard";
import { QuickDiscoveryFilters } from "@/components/QuickDiscoveryFilters";
import { ActiveDiscoveryFilters, activeFocusFilters } from "@/components/ActiveDiscoveryFilters";
import { z } from "zod";
import { contentId } from "@/lib/trybe-content-reference";
import { useUserId } from "@/lib/community";
import { isPublicWorkoutAttributionTerm, trackDiscoveryDemand } from "@/lib/demand";
import { TrainerDiscoveryFilter } from "@/components/TrainerDiscoveryFilter";
import { DiscoveryFilters } from "@/components/DiscoveryFilters";
import {
  ClientOnly,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";
import { Bell, BellRing, Coins, Users } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { type LiveClass } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Avatar, PageHeader } from "@/components/Avatar";
import {
  createLiveClassCheckout,
  redeemLiveClassToken,
} from "@/lib/live-booking.functions";

const LiveRoom = lazy(() => import("@/components/LiveRoom"));

export const Route = createFileRoute("/live")({
  validateSearch: z.object({ classId: contentId.optional().catch(undefined), trainer: z.string().uuid().optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Live Classes — Tryumph Gym" },
      {
        name: "description",
        content:
          "Reserve live classes to get reminders. Book a $5 drop-in to join a live class.",
      },
      { property: "og:title", content: "Live Classes — Tryumph Gym" },
      {
        property: "og:description",
        content: "Live online group workouts with verified trainers.",
      },
    ],
  }),
  component: Live,
});

function Live() {
  const me = useUserId();
  const { classId,trainer } = Route.useSearch();
  return <LiveForIdentity key={`${me ?? "signed-out"}:${classId ?? ""}:${trainer??""}`} classId={classId} initialTrainer={classId?undefined:trainer} />;
}
function LiveForIdentity({ classId,initialTrainer }: { classId: string | undefined;initialTrainer:string|undefined }) {
  const { s, reserve } = useStore();
  const navigate = useNavigate();
  const [room, setRoom] = useState<
    | (LiveClass & {
        hostName?: string;
        session_type?: string;
        discovery_tags?: string[];
        equipment_notes?: string;
        modification_notes?: string;
      })
    | null
  >(null);
  const [subscribed, setSubscribed] = useState<Set<string>>(new Set());
  const [capacityByClass,setCapacityByClass]=useState<Record<string,{capacity:number|null;full:boolean}>>({});
  const [focus, setFocus] = useState<string[]>([]);
  const [selectedTrainer, setSelectedTrainer] = useState(initialTrainer??"");
  const [search, setSearch] = useState("");
  const [classDay, setClassDay] = useState("");
  const [classState,setClassState]=useState("all");
  const clearFilters = () => {setPage(0);setClassState("all");setMaxMinutes(0);setSearch("");setClassDay("");setSelectedTrainer("");setFocus([]);};
  const [maxMinutes,setMaxMinutes]=useState(0);
  const [page,setPage]=useState(0);
  const [attempt,setAttempt]=useState(0);
  const [loadedKey,setLoadedKey]=useState("");
  const [failedKey,setFailedKey]=useState("");
  const [hasNext,setHasNext]=useState(false);
  const requestKey=JSON.stringify([classId,search.trim(),classDay,classState,maxMinutes,selectedTrainer,focus,page,attempt,s.signedIn]);

  const [needTokens, setNeedTokens] = useState<LiveClass | null>(null);
  const [access, setAccess] = useState<Set<string>>(new Set());
  const [busyCheckout, setBusyCheckout] = useState<string | null>(null);
  useEffect(() => {
    if (!s.signedIn) return;
    void supabase
      .from("live_room_access")
      .select("session_id")
      .eq("status", "paid")
      .then(({ data }) =>
        setAccess(new Set((data ?? []).map((row) => row.session_id))),
      );
  }, [s.signedIn]);
  const join = async (l: LiveClass & {priceCents?:number}) => {
    if (!s.signedIn) {
      toast.error("Sign in to join live classes.");
      navigate({ to: "/account" });
      return;
    }
    if (busyCheckout) return;
    // Access is checked again on the server before LiveKit issues a token.
    const { data: auth } = await supabase.auth.getUser();
    if (access.has(l.id) || (auth.user && l.trainerId === auth.user.id)) {
      setRoom(l);
      return;
    }
    try {
      setBusyCheckout(l.id);
      if (s.tokens > 0 && l.priceCents!==0) {
        await redeemLiveClassToken({ data: { sessionId: l.id } });
        setAccess((old) => new Set(old).add(l.id));
        setRoom(l);
        return;
      }
      const result = await createLiveClassCheckout({
        data: { sessionId: l.id },
      });
      if (result.alreadyBooked) {
        if(l.priceCents!==0)setAccess((old) => new Set(old).add(l.id));
        setRoom(l);
        return;
      }
      if (!result.url) throw new Error("Checkout unavailable");
      window.location.assign(result.url);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to book this class",
      );
    } finally {
      setBusyCheckout(null);
    }
  };
  const [coachLives, setCoachLives] = useState<
    (LiveClass & {
      hostName: string;
      startsAt: string;
      priceCents?: number;
      session_type?: string;
      discovery_tags?: string[];
      equipment_notes?: string;
      modification_notes?: string;
    })[]
  >([]);
  useEffect(() => {
    const controller=new AbortController();
    setLoadedKey("");setFailedKey("");setHasNext(false);setCapacityByClass({});
    const args = {p_query:search.trim(),p_state:classState,p_max_minutes:maxMinutes,p_tags:focus,p_page:page,
      ...(selectedTrainer?{p_trainer:selectedTrainer}:{}),...(classId?{p_class:classId}:{})};
    const start=classDay?new Date(classDay+"T00:00:00"):null;
    const end=start?new Date(start):null;
    if(end)end.setDate(end.getDate()+1);
    const range=start&&end&&Number.isFinite(start.getTime())?{p_from:start.toISOString(),p_until:end.toISOString()}:{};
    const timer=window.setTimeout(()=>{
    void (async()=>{
      const {data,error}=await supabase.rpc("search_live_directory",{...args,...range}).abortSignal(controller.signal);
      if(controller.signal.aborted)return;
      if(error)throw error;
      setHasNext((data??[]).length>24);
      const candidates = (data ?? []).slice(0,24).filter(
        (
          r,
        ): r is typeof r & {
          id: string;
          trainer_id: string;
          trainer_name: string;
          title: string;
          category: string;
          level: string;
          starts_at: string;
          minutes: number;
          description: string;
          discovery_tags: string[];
          equipment_notes: string;
          modification_notes: string;
        } =>
          r.id !== null &&
          r.trainer_id !== null &&
          r.trainer_name !== null &&
          r.title !== null &&
          r.category !== null &&
          r.level !== null &&
          r.starts_at !== null &&
          r.minutes !== null &&
          (!classId || Date.parse(r.starts_at) + r.minutes * 60_000 > Date.now()) &&
          r.description !== null &&
          r.discovery_tags !== null &&
          r.equipment_notes !== null &&
          r.modification_notes !== null,
      );
      const capacityResult=await supabase.rpc("live_capacity_status",{p_sessions:candidates.map(r=>r.id)}).abortSignal(controller.signal);
      if(controller.signal.aborted)return;
      if(!capacityResult.error&&Array.isArray(capacityResult.data))setCapacityByClass(Object.fromEntries(capacityResult.data.map(r=>[r.session_id,{capacity:r.capacity,full:r.full}])));
      const trainerIds = [...new Set(candidates.map((r) => r.trainer_id))];
      const checks = await Promise.all(
        trainerIds.map(async (id) => {
          const result = await supabase.rpc("trainer_is_eligible", {
            p_user_id: id,
            p_live: true,
          });
          return [id, !result.error && result.data === true, !result.error] as const;
        }),
      );
      const subscriberIds = await Promise.all(
        trainerIds.map(async (id) => {
          const r = await supabase.rpc("is_creator_subscriber", {
            p_trainer: id,
          });
          return !r.error && r.data ? id : null;
        }),
      );
      if (controller.signal.aborted) return;
      setSubscribed(new Set(subscriberIds.filter((id): id is string => !!id)));

      const eligibleIds = new Set(
        checks.filter(([, eligible]) => eligible).map(([id]) => id),
      );
      if(s.signedIn&&!classId&&!selectedTrainer&&page===0)trackDiscoveryDemand({source:"live",query:search,tags:focus,minutes:maxMinutes,...(s.accountId&&checks.every(([,eligible,ok])=>eligible&&ok)&&candidates.length===Math.min((data??[]).length,24)?{observed:{owner:s.accountId,resultCount:(data??[]).length}}:{})});
      setCoachLives(
        candidates
          .filter((r) => eligibleIds.has(r.trainer_id))
          .map((r) => ({
            priceCents: r.price_cents===0?0:500,
            session_type: r.session_type ?? "scheduled",
            discovery_tags: r.discovery_tags,
            equipment_notes: r.equipment_notes,
            modification_notes: r.modification_notes,
            id: r.id,
            title: r.title,
            trainerId: r.trainer_id,
            hostName: r.trainer_name,
            startsAt: r.starts_at,
            category: r.category as LiveClass["category"],
            level: r.level,
            minutes: r.minutes,
            attendees: 0,
            description: r.description,
            when: new Date(r.starts_at).toLocaleString([], {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            }),
          })),
      );
      setFailedKey("");
      setLoadedKey(requestKey);
    })().catch(()=>{
      if(!controller.signal.aborted)setFailedKey(requestKey);
    });
    },200);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  }, [requestKey,focus,classId,classDay,classState,maxMinutes,selectedTrainer,search,page,s.signedIn,s.accountId]);
  const listError=failedKey===requestKey;
  const listLoading=loadedKey!==requestKey&&!listError;
  const visibleLives=listLoading||listError?[]:coachLives;
  if (room) return <Room live={room} onLeave={() => setRoom(null)} />;
  const modal = needTokens && (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4"
      onClick={() => setNeedTokens(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="card w-full max-w-sm p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <Coins className="mx-auto h-10 w-10 text-primary" />
        <h2 className="mt-3 text-2xl font-bold">Join this live class</h2>
        <p className="mt-2 text-muted-foreground">
          {needTokens.title} requires 1 token to join. Grab a token to hop in —
          no subscription, tokens never expire.
        </p>
        <div className="mt-6 grid gap-2">
          <button
            className="btn btn-primary"
            onClick={() => navigate({ to: "/wallet" })}
          >
            Get tokens
          </button>
          <button className="btn btn-ghost" onClick={() => setNeedTokens(null)}>
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
  return (
    <div>
      {modal}
      <PageHeader
        eyebrow="Live group workouts"
        title="Live Classes"
        sub="Reserve reminders for free. Classes may be free, $5 drop-ins, or included with an eligible membership. Paid access is verified before entry."
      />
      {!classId && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Search live classes
              <input type="search" className="field" maxLength={100} value={search} onChange={(event) => {setPage(0);setSearch(event.target.value);}} />
            </label>
            <label>
              Class date
              <input type="date" className="field" value={classDay} onChange={(event) => {setPage(0);setClassDay(event.target.value);}} />
            </label>
          </div>
          <QuickDiscoveryFilters label="Quick live filters" value={classState} options={[["all","All classes"],["scheduled","Scheduled"],["live","Live now"]]} onChange={value=>{setPage(0);setClassState(value);}}/>
          <details className="card p-3"><summary className="cursor-pointer font-semibold">More live filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2"><label>Class status<select className="field" value={classState} onChange={event=>{setPage(0);setClassState(event.target.value);}}><option value="all">Upcoming and live now</option><option value="scheduled">Scheduled</option><option value="live">Live now</option></select></label><label>Maximum duration<select className="field" value={maxMinutes} onChange={event=>{setPage(0);setMaxMinutes(Number(event.target.value));}}><option value={0}>Any duration</option>{[15,30,45,60].map(minutes=><option key={minutes} value={minutes}>{minutes} minutes or less</option>)}</select></label></div>
          <TrainerDiscoveryFilter value={selectedTrainer} onChange={value=>{setPage(0);setSelectedTrainer(value);}} />
          <DiscoveryFilters value={focus} onChange={value=>{setPage(0);setFocus(value);}} showActive={false} />
          </details>
          <p className="text-xs text-muted-foreground">Sorted by scheduled start time.</p>
          <ActiveDiscoveryFilters clearLabel="Clear live class filters" label="Active live class filters" clear={clearFilters} filters={[
            ...(search.trim()?[{id:"search",label:"Search: "+search,remove:()=>{setPage(0);setSearch("");}}]:[]),
            ...(classDay?[{id:"date",label:"Date: "+classDay,remove:()=>{setPage(0);setClassDay("");}}]:[]),
            ...(classState!=="all"?[{id:"status",label:classState==="live"?"Live now":"Scheduled",remove:()=>{setPage(0);setClassState("all");}}]:[]),
            ...(maxMinutes?[{id:"duration",label:"Up to "+maxMinutes+" minutes",remove:()=>{setPage(0);setMaxMinutes(0);}}]:[]),
            ...(selectedTrainer?[{id:"trainer",label:"Selected trainer",remove:()=>{setPage(0);setSelectedTrainer("");}}]:[]),
            ...activeFocusFilters(focus, id => { setPage(0); setFocus(old => old.filter(value => value !== id)); })
          ]}/>
        </>
      )}
      {s.signedIn && s.extra.alerts.length > 0 && (
        <div className="card mb-6 p-5">
          <p className="eyebrow">Your reminders</p>
          <ul className="mt-2 space-y-1 text-sm">
            {s.extra.alerts.slice(0, 5).map((a) => (
              <li key={a.id} className="flex justify-between gap-3">
                <span>🔔 {a.text}</span>
                <span className="text-muted-foreground">{a.date}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {classId && <Link className="mb-3 inline-block text-primary underline" to="/live">Browse all live classes</Link>}
      {s.signedIn && s.accountId && !classId && !search.trim() && !classDay && !maxMinutes &&
        classState === "all" && !selectedTrainer && !focus.length && page === 0 && !listLoading && !listError &&
        <SpotlightDirectoryPlacement owner={s.accountId} surface="live" />}
      <DiscoveryResultState label="Live class results" pending={listLoading} error={listError} count={visibleLives.length}
        loadingText="Loading live classes…" errorText="Live classes unavailable."
        emptyText={classId ? "This class is not currently listed or available." : "No live classes match these filters."}
        resultText={`${visibleLives.length} matching live classes on this page${hasNext ? "; more results available" : ""}.`}
        onRetry={() => setAttempt(n => n + 1)} retryLabel="Retry classes"
        onReset={classId ? undefined : clearFilters} resetLabel="Reset live class filters" />
      <div className="grid gap-4 md:grid-cols-2" aria-busy={listLoading}>
        {visibleLives.map((l) => {
          const free = l.priceCents===0;
          const sponsorDisclosure = !free && l.session_type !== "subscriber" && !subscribed.has(l.trainerId)
            ? `live-sponsor-disclosure-${l.id}` : undefined;
            const t = {
              name: l.hostName || "Verified trainer",
              initials: (l.hostName || "VT").slice(0, 2).toUpperCase(),
            };
            const reserved = s.reservations.includes(l.id);
            const paid = access.has(l.id);
            const seat=capacityByClass[l.id];
            return (
              <DiscoveryObservationCard key={l.id} className="card min-w-0 break-words flex flex-col p-6" item={l.id} source="live" owner={s.signedIn&&s.role==="member"&&!classId&&!selectedTrainer&&!classDay&&classState==="all"&&!focus.length&&!maxMinutes&&l.session_type==="scheduled"&&(!search.trim()||isPublicWorkoutAttributionTerm(search))?s.accountId??null:null}>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar initials={t.initials} />
                  <div className="min-w-0 break-words">
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {l.when} · {l.minutes} min
                    </p>
                  </div>
                  <span className="chip ml-auto">{l.category}</span>
                </div>
                <h3 className="mt-4 text-xl font-bold">
                  {!classId && l.session_type === "scheduled"
                    ? <Link data-discovery-open="" to="/live" search={{ classId: l.id }} className="hover:underline">{l.title}</Link>
                    : l.title}
                </h3>
                <p className="mt-1 flex-1 text-sm text-muted-foreground">
                  {l.description}
                </p>
                <Link to="/programs" search={{trainer:l.trainerId}} className="mt-2 text-sm text-primary underline">Programs by this trainer</Link>
                <p className="mt-3 flex items-center gap-1 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  {l.level} ·{" "}
                  {free ? "Free community class — no token or subscription" : l.session_type === "subscriber"
                    ? "Subscriber live — no entry charge"
                    : subscribed.has(l.trainerId)
                      ? "Included with your subscription — no token"
                      : "$5 drop-in · included for this trainer’s subscribers"}
                </p>
                <p className="text-sm">
                  Equipment: {l.equipment_notes || "See trainer instructions"}
                </p>
                <p className="whitespace-pre-wrap text-sm">
                  {l.modification_notes}
                </p>
                {seat?.capacity!=null&&<p className="text-sm font-medium">{seat.full?"Class full — no new seats available":`Member seat limit: ${seat.capacity}`}</p>}
                {sponsorDisclosure && (
                  <p id={sponsorDisclosure} className="mt-2 text-sm text-muted-foreground">
                    Eligible drop-ins may show sponsored content during trainer-led water breaks.
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    className="btn btn-ghost"
                    aria-describedby={sponsorDisclosure}
                    aria-pressed={reserved}
                    disabled={!!seat?.full&&!reserved}
                    aria-label={`${reserved?"Remove reservation for":"Reserve"} ${l.title}`}
                    onClick={() => {
                      if (!s.signedIn) {
                        toast.error("Sign in to reserve and get reminders.");
                        navigate({ to: "/account" });
                        return;
                      }
                      void reserve(l.id)
                        .then(() => {setAttempt(n=>n+1);return toast.success(
                            reserved
                              ? "Reservation removed"
                              : free ? "Free class reserved. No payment or token required." : subscribed.has(l.trainerId)
                                ? "Reserved with your subscription. No token is spent."
                                : "Reserved free. One token will be spent only on verified entry.",
                          );})
                        .catch((error) => toast.error(error.message));
                    }}
                  >
                    {reserved ? (
                      <BellRing className="h-4 w-4 text-primary" />
                    ) : (
                      <Bell className="h-4 w-4" />
                    )}
                    {reserved ? "Reserved" : "Reserve"}
                  </button>
                  <button
                    className="btn btn-primary"
                    aria-describedby={sponsorDisclosure}
                    onClick={() => {
                      void join(l);
                    }}
                    disabled={
                      busyCheckout === l.id || !!seat?.full ||
                      (l.session_type === "subscriber" &&
                        !subscribed.has(l.trainerId) &&
                        s.role !== "trainer")
                    }
                  >
                    {busyCheckout === l.id
                      ? (free?"Opening class…":"Opening checkout…")
                      : free ? "Join free class" : paid
                        ? "Join paid room"
                        : subscribed.has(l.trainerId)
                          ? "Join with subscription"
                          : l.session_type === "subscriber"
                            ? "Subscription required"
                            : "Book class · $5"}
                  </button>
                </div>
              </DiscoveryObservationCard>
            );
          })}
      </div>
      {!classId&&(page>0||(!listLoading&&!listError&&hasNext))&&<nav className="mt-4 flex flex-wrap items-center gap-2" aria-label="Live class pages"><button type="button" className="btn btn-outline" disabled={page===0||listLoading||listError} onClick={()=>setPage(n=>n-1)}>Previous classes</button><span>Page {page+1}</span><button type="button" className="btn btn-outline" disabled={listLoading||listError||!hasNext||page>=1000} onClick={()=>setPage(n=>n+1)}>Next classes</button></nav>}
    </div>
  );
}

function Room({
  live,
  onLeave,
}: {
  live: LiveClass & {
    hostName?: string;
    session_type?: string;
    discovery_tags?: string[];
    equipment_notes?: string;
    modification_notes?: string;
  };
  onLeave: () => void;
}) {
  const t = { name: live.hostName || "Verified trainer" };
  const [isHost, setIsHost] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setIsHost(data.user?.id === live.trainerId);
    });
    return () => {
      active = false;
    };
  }, [live.trainerId]);
  return (
    <ClientOnly
      fallback={
        <div className="card grid aspect-video place-items-center">
          <p className="text-muted-foreground">Loading the room…</p>
        </div>
      }
    >
      <Suspense
        fallback={
          <div className="card grid aspect-video place-items-center">
            <p className="text-muted-foreground">Loading the room…</p>
          </div>
        }
      >
        <LiveRoom
          roomId={`live-${live.id}`}
          title={live.title}
          hostName={t.name}
          onLeave={onLeave}
          isHost={isHost}
        />
      </Suspense>
    </ClientOnly>
  );
}
