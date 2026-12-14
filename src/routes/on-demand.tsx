import { DiscoveryResultState } from "@/components/DiscoveryResultState";
import { WorkoutThumbnail } from "@/components/WorkoutThumbnail";
import { DiscoveryObservationCard } from "@/components/DiscoveryObservationCard";
import { WorkoutEquipmentStore, WorkoutEquipmentSummary } from "@/components/TrainerStorefront";
import { QuickDiscoveryFilters } from "@/components/QuickDiscoveryFilters";
import { sortWorkoutResults } from "@/lib/discovery-sort";
import { ActiveDiscoveryFilters, activeFocusFilters } from "@/components/ActiveDiscoveryFilters";
import { eligibleWaterBreakCount } from "@/lib/adBreaks";
import { useUserId } from "@/lib/community";
import { contentId } from "@/lib/trybe-content-reference";
import { isPublicWorkoutAttributionTerm, trackDiscoveryDemand } from "@/lib/demand";
import { PickForMe } from "@/components/PickForMe";
import { EverydayTryumphs } from "@/components/EverydayTryumphs";
import { CommunityTagBadges } from "@/components/WorkoutFeedback";
import type { CommunityTags } from "@/lib/workout-feedback";
import { TrainerDiscoveryFilter } from "@/components/TrainerDiscoveryFilter";
import { DiscoveryFilters } from "@/components/DiscoveryFilters";
import { matchesDiscovery } from "@/lib/discovery";
import { OnDemandPlayer } from "@/components/OnDemandPlayer";
import { goalScore } from "@/lib/fitness-goals";
import { isLaunchWorkout } from "@/lib/launch";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { z } from "zod";
import { CATEGORIES, LEVELS, EQUIPMENT, DURATIONS, gearOf } from "@/lib/data";
import { useStore } from "@/lib/store";
import { PageHeader } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { ChoiceDropdown, MultiDropdown } from "@/components/WorkoutFilters";
import {
  matchesWorkout,
  matchesWorkoutBrowseFilters,
  SAFETY_OPTIONS,
  type WorkoutMatch,
  type WorkoutPreferences,
} from "@/lib/workout-preferences";

const workoutColumns = "description,spotify_url,id,user_id,title,category,level,path,minutes,breaks,equipment,pregnancy_safe,access_scope,playlist,break_seconds,required_equipment,optional_equipment,discovery_tags,intensity,modification_notes";

export const Route = createFileRoute("/on-demand")({
  validateSearch: z.object({ v: z.string().optional(), trainer:z.string().uuid().optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "On-Demand Workouts — Tryumph Gym" },
      {
        name: "description",
        content:
          "Free approved workouts with advertising only during trainer-marked water breaks.",
      },
    ],
  }),
  component: OnDemand,
});

type Uploaded = {
  access_scope?: string | null;
  discovery_tags?: string[];
  intensity?: string;
  modification_notes?: string;
  description: string;
  spotify_url: string | null;
  id: string;
  user_id?: string;
  title: string;
  category: string;
  level: string;
  path: string;
  minutes: number;
  breaks: number[];
  equipment: string;
  pregnancy_safe: boolean;
  playlist: string;
  break_seconds: number;
  required_equipment?: string[];
  optional_equipment?: string[];
};
type Tab = "all" | "later" | "history" | "programs";
const emptyWorkouts: Uploaded[] = [];
const emptyWorkoutIds: string[] = [];
function OnDemand() {
  const viewer = useUserId();
  const {trainer}=Route.useSearch();
  return <OnDemandForViewer key={`${viewer??"signed-out"}:${trainer??""}`} viewer={viewer} initialTrainer={trainer} />;
}
function OnDemandForViewer({viewer,initialTrainer}:{viewer:string|null;initialTrainer:string|undefined}) {
  const { v } = Route.useSearch();
  const { s, toggleWatchLater, watch } = useStore();
  const accountReady = viewer !== null && s.signedIn && s.accountId === viewer;
  const saved = accountReady ? s.watchLater : emptyWorkoutIds;
  const recent = accountReady ? s.history : emptyWorkoutIds;
  const [focus, setFocus] = useState<string[]>([]);
  const [selectedTrainer, setSelectedTrainer] = useState(initialTrainer??"");
  const [query, setQuery] = useState("");
  const [sort,setSort]=useState("recommended");
  const [cat, setCat] = useState<string[]>([]),
    [lvl, setLvl] = useState("All levels");
  const [eq, setEq] = useState<string[]>([]),
    [needs, setNeeds] = useState<string[]>([]);
  const [dur, setDur] = useState("Any length"),
    [tab, setTab] = useState<Tab>("all");
  const [communityTags, setCommunityTags] = useState<CommunityTags>({});
  const [open, setOpen] = useState<{
    video: Uploaded;
    fromPublicWorkoutSearch: boolean;
  } | null>(null);
  const preferences: WorkoutPreferences = accountReady
    ? {
        goals: s.extra.goals,
        level: s.profile.level,
        styles: s.extra.styles ?? [],
        gear: s.extra.gear ?? [],
        needs: s.extra.conditions,
        quiet: s.extra.quiet ?? false,
        pregnant: s.extra.pregnant ?? false,
        postpartum: s.profile.postpartum,
        equipmentChosen: true,
      }
    : {
        level: lvl,
        styles: cat,
        gear: eq,
        needs,
        quiet: false,
        equipmentChosen: eq.length > 0,
      };
  const catalog = useQuery({
    queryKey: ["on-demand-workout-catalog", focus, selectedTrainer],
    retry: false,
    queryFn: async ({ signal }) => {
      let request = supabase
        .from("public_workout_catalog")
        .select(workoutColumns)
        .eq("review_status", "approved")
        .order("created_at", { ascending: false })
        .limit(250);
      if (selectedTrainer) request = request.eq("user_id", selectedTrainer);
      if (focus.length) request = request.contains("discovery_focus_tags", focus);
      const { data, error } = await request.abortSignal(signal);
      if (error) throw error;
      return data as Uploaded[];
    },
  });
  const rows = catalog.isError ? emptyWorkouts : (catalog.data ?? emptyWorkouts);
  const linkedId = contentId.safeParse(v).data?.toLowerCase();
  const linkFromCatalog = rows.find((row) => row.id === linkedId);
  const linkedWorkout = useQuery({
    queryKey: ["on-demand-linked-workout", linkedId],
    enabled: Boolean(linkedId) && !linkFromCatalog,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!linkedId) return null;
      const { data, error } = await supabase
        .from("public_workout_catalog")
        .select(workoutColumns)
        .eq("id", linkedId)
        .eq("review_status", "approved")
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw error;
      return data as Uploaded | null;
    },
  });


  function clearFilters() {
    setQuery("");
    setSort("recommended");
    setSelectedTrainer("");
    setFocus([]);
    setCat([]);
    setEq([]);
    setNeeds([]);
    setLvl("All levels");
    setDur("Any length");
  }

  useEffect(() => {
    let active = true;
    setCommunityTags({});
    if (rows.length)
      void supabase
        .rpc("workout_community_tags", { p_ids: rows.map((x) => x.id) })
        .then((r) => {
          if (active && !r.error)
            setCommunityTags(r.data as unknown as CommunityTags);
        });
    return () => {
      active = false;
    };
  }, [rows]);
  const linkedVideo = linkFromCatalog ?? linkedWorkout.data;
  useEffect(() => {
    if (!linkedId) return;
    const video = linkedVideo && isLaunchWorkout(linkedVideo) ? linkedVideo : null;
    setOpen(video ? { video, fromPublicWorkoutSearch: false } : null);
  }, [linkedId, linkedVideo]);
  const norm = (x: Uploaded): WorkoutMatch => ({
    ...x,
    pregnancySafe: x.pregnancy_safe,
    postpartum: x.level === "Postpartum",
  });
  const duration = DURATIONS.find((d) => d.label === dur);
  const preciseDuration = /^((?:Up to|Exactly)) (\d+) min$/.exec(dur);
  const matchesDuration = (minutes: number) =>
    preciseDuration
      ? preciseDuration[1] === "Exactly"
        ? minutes === Number(preciseDuration[2])
        : minutes <= Number(preciseDuration[2])
      : !duration || (minutes >= duration.min && minutes <= duration.max);
  const safe = rows.filter(
    (x) =>
      (!selectedTrainer || x.user_id === selectedTrainer) &&
      isLaunchWorkout(x) &&
      matchesDiscovery(x, focus) &&
      matchesWorkoutBrowseFilters(norm(x), preferences,{level:lvl,styles:cat,gear:eq,needs}) &&
      matchesDuration(x.minutes) &&
      (!query.trim() || [x.title,x.category,x.level,x.description].join(" ").toLowerCase().includes(query.trim().toLowerCase())),
  );
  const visible =
    tab === "later"
      ? safe.filter((x) => saved.includes(x.id))
      : tab === "history"
        ? safe.filter((x) => recent.includes(x.id))
        : safe;
  const best = visible.filter((x) => matchesWorkout(norm(x), preferences));
  const close = visible.filter(
    (x) =>
      !best.includes(x) &&
      (preferences.styles.includes(x.category) ||
        (preferences.goals?.length
          ? goalScore(norm(x), preferences.goals) > 0
          : false) ||
        (!preferences.styles.length &&
          !preferences.goals?.length &&
          (x.required_equipment ?? gearOf(x.equipment)).every(
            (g) => g === "No equipment" || preferences.gear.includes(g),
          ))),
  );
  const explore = visible.filter(
    (x) => !best.includes(x) && !close.includes(x),
  );
  const publicOutcomeEligible=!!viewer&&viewer===s.accountId&&!preferences.pregnant&&!preferences.postpartum&&!preferences.quiet&&!preferences.needs.length&&!needs.length&&rows.length<250;
  const demandKey = JSON.stringify({ focus, cat, lvl, eq, dur, tab, query, selectedTrainer });
  useEffect(() => {
    if (!catalog.isSuccess || !accountReady || tab !== "all" || selectedTrainer) return;
    const timer = setTimeout(() => {
      trackDiscoveryDemand({
        source: "workouts",
        query,
        tags: focus,
        categories: cat,
        equipment: eq,
        minutes: preciseDuration
          ? Number(preciseDuration[2])
          : (duration?.max ?? 0),
        minMinutes: preciseDuration ? 0 : (duration?.min ?? 0),
        exact: preciseDuration?.[1] === "Exactly",
        difficulty: lvl === "All levels" ? "" : lvl,
        ...(publicOutcomeEligible&&viewer?{observed:{owner:viewer,resultCount:visible.length}}:{}),
      });
    }, 600);
    return () => clearTimeout(timer); // explicit controls only; private profile preferences are excluded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demandKey, catalog.isSuccess, accountReady, tab, publicOutcomeEligible, visible.length]);
  const openVideo = (x: Uploaded, clickedLibraryResult = false) => {
    const fromPublicWorkoutSearch = clickedLibraryResult && publicOutcomeEligible
      && accountReady && s.role === "member" && tab === "all" && !selectedTrainer
      && catalog.isSuccess && x.access_scope === "public"
      && focus.length === 0 && cat.length === 0 && eq.length === 0
      && dur === "Any length" && lvl === "All levels"
      && isPublicWorkoutAttributionTerm(query);
    if (accountReady) watch(x.id);
    setOpen({ video: x, fromPublicWorkoutSearch });
  };
  const save = (id: string) => {
    if (!accountReady) {
      toast.error("Sign in to save workouts");
      return;
    }
    toggleWatchLater(id);
  };
  const renderGroup = (
    title: string,
    description: string,
    group: Uploaded[],
  ) => (
    <section className="mb-7" key={title}>
      <h2 className="mb-1 text-xl font-bold">
        {title} ({group.length})
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">{description}</p>
      {group.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No workouts in this group yet.
        </p>
      ) : (
        <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {group.map((x) => (
            <DiscoveryObservationCard className="group min-w-0 overflow-hidden rounded-xl border border-border bg-card" key={x.id} source="workouts" item={x.id} owner={publicOutcomeEligible&&s.role==="member"&&tab==="all"&&!v&&!selectedTrainer&&catalog.isSuccess&&x.access_scope==="public"&&!preferences.goals?.length&&!preferences.styles.length&&!preferences.gear.length&&!focus.length&&!cat.length&&!eq.length&&dur==="Any length"&&lvl==="All levels"&&(!query.trim()||isPublicWorkoutAttributionTerm(query))?viewer:null}>
              <button
                data-discovery-open="" onClick={() => openVideo(x, true)}
                className="relative grid aspect-video w-full place-items-center overflow-hidden bg-brand"
                aria-label={`Play ${x.title}`}
              >
                <WorkoutThumbnail key={x.id} id={x.id} path={x.path} category={x.category} className="h-full w-full object-cover" />
                <span className="absolute inset-0 grid place-items-center bg-black/10 transition-colors group-hover:bg-black/30">
                  <Play className="h-9 w-9 text-white drop-shadow" />
                </span>
                <span className="absolute bottom-2 right-2 rounded bg-black/80 px-2 py-1 text-xs font-semibold text-white">{x.minutes} min</span>
              </button>
              <div className="space-y-2 p-4">
                <p className="text-xs font-medium text-primary">{x.category} · {x.level}{x.pregnancy_safe ? " · Prenatal focus" : ""}</p>
                <button type="button" className="block max-w-full break-words text-left text-base font-semibold leading-snug hover:text-primary" data-discovery-open="" onClick={() => openVideo(x, true)}>{x.title}</button>
                <p className="line-clamp-2 break-words text-sm text-muted-foreground">{x.description}</p>
                {x.user_id&&<Link to="/programs" search={{trainer:x.user_id}} className="text-sm text-primary underline">Programs by this trainer</Link>}
                <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  <WorkoutEquipmentSummary required={x.required_equipment??gearOf(x.equipment)} optional={x.optional_equipment??[]}/>
                  <span>· {eligibleWaterBreakCount(x.breaks, x.minutes) ? `${eligibleWaterBreakCount(x.breaks, x.minutes)} water breaks` : "Ad-free"}</span>
                </div>
                <CommunityTagBadges value={communityTags[x.id]} />
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <button type="button" className="text-sm font-semibold text-primary" data-discovery-open="" onClick={() => openVideo(x, true)}>Watch workout →</button>
                  <button type="button" onClick={() => save(x.id)} aria-label={`${saved.includes(x.id) ? "Remove saved workout" : "Save workout"}: ${x.title}`} aria-pressed={saved.includes(x.id)} className="text-primary">
                    {saved.includes(x.id) ? <BookmarkCheck className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
                  </button>
                </div>
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Workout details & music</summary>
                  <p className="mt-2">Intensity: {x.intensity || "Not specified"}</p>
                  {x.access_scope === "public" && (
                    <Link to="/on-demand" search={{ v: x.id }} className="mt-2 inline-block text-primary underline">
                      Open workout link
                    </Link>
                  )}
                  {x.modification_notes && <p className="mt-1 whitespace-pre-wrap">{x.modification_notes}</p>}
                  {x.spotify_url?.startsWith("https://open.spotify.com/playlist/") && <a className="mt-2 inline-block text-primary underline" href={x.spotify_url} target="_blank" rel="noopener noreferrer">Spotify playlist</a>}
                </details>
              </div>
            </DiscoveryObservationCard>
          ))}
        </div>
      )}
    </section>
  );
  return (
    <div>
      <PageHeader
        eyebrow="Watch anytime · Free workouts"
        title="Find your next workout"
        sub="Discover trainer-led workouts that fit your time, equipment and goals. Ads appear only during water breaks, never mid-set."
      />
      <div className="card mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <label htmlFor="workout-search" className="sr-only">Search workouts</label>
        <input
          id="workout-search"
          type="search"
          className="field min-w-0 flex-1"
          maxLength={120}
          placeholder="Search workouts, styles and levels…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <span className="text-xs text-muted-foreground">Only approved trainer workouts are shown</span>
      </div>
      <QuickDiscoveryFilters label="Quick workout filters" value={dur} options={[["Any length","Any length"],["Up to 15 min","15 min or less"],["Up to 30 min","30 min or less"],["Up to 60 min","60 min or less"]]} onChange={setDur}/>
      <TrainerDiscoveryFilter value={selectedTrainer} onChange={setSelectedTrainer} />
      <DiscoveryFilters regionLabel="Workout library focus filters" value={focus} onChange={setFocus} showActive={false} />
      <PickForMe memberOwner={accountReady && s.role==="member" ? viewer : undefined} />
      <EverydayTryumphs />

      {v && !linkFromCatalog && linkedId && linkedWorkout.isPending && (
        <p role="status" className="mb-4 text-sm">Checking workout availability…</p>
      )}
      {linkedId && !linkFromCatalog && linkedWorkout.isError && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm">Could not load the linked workout.</p>
          <button type="button" className="btn btn-outline" onClick={() => void linkedWorkout.refetch()}>Retry linked workout</button>
        </div>
      )}
      {v && (!linkedId || (!linkedVideo && linkedWorkout.isSuccess) || (linkedVideo && !isLaunchWorkout(linkedVideo))) && (
        <p className="mb-4 text-sm" role="status">This workout isn’t available in the public library.</p>
      )}
      {open && (
        <>
          <OnDemandPlayer
            key={open.video.id}
            video={{ ...open.video, required_equipment: open.video.required_equipment ?? gearOf(open.video.equipment) }}
            fromPublicWorkoutSearch={open.fromPublicWorkoutSearch}
            memberOwner={accountReady && s.role==="member" ? viewer : undefined}
            onClose={() => setOpen(null)}
          />
          {open.video.user_id && open.video.access_scope === "public" && <WorkoutEquipmentStore key={open.video.id} trainerId={open.video.user_id} required={open.video.required_equipment??gearOf(open.video.equipment)} optional={open.video.optional_equipment??[]}/>}
        </>
      )}
      <nav className="mb-5 flex flex-wrap gap-2 border-b border-border pb-3" aria-label="Browse workout library">
        {(["all", "programs", "later", "history"] as Tab[])
          .filter((t) => accountReady || t === "all" || t === "programs")
          .map((t) => (
            <Button
              key={t}
              type="button"
              variant={tab === t ? "secondary" : "ghost"}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
            >
              {t === "all"
                ? "Library"
                : t === "programs"
                  ? "Programs"
                  : t === "later"
                    ? `Watch later (${saved.length})`
                    : "History"}
            </Button>
          ))}
      </nav>
      <details className="card mb-3 p-3"><summary className="cursor-pointer font-semibold">More workout filters</summary>
      <p className="mt-2 text-xs text-muted-foreground">These filters apply to this browsing session only. Saved safety restrictions remain in effect, even after resetting the filters.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <>
            <ChoiceDropdown
              label="Level"
              value={lvl}
              options={["All levels", ...LEVELS]}
              onChange={setLvl}
            />
            <MultiDropdown
              label="Style"
              values={cat}
              options={CATEGORIES}
              emptyLabel="All styles"
              onChange={setCat}
            />
            <MultiDropdown
              label="Gear"
              values={eq}
              options={EQUIPMENT}
              emptyLabel="Any equipment"
              exclusive="No equipment"
              onChange={setEq}
            />
            <MultiDropdown
              label="Safety"
              values={needs}
              options={SAFETY_OPTIONS}
              emptyLabel="No preferences"
              onChange={setNeeds}
            />
          </>
        <ChoiceDropdown
          label="Time"
          value={dur}
          options={[
            "Any length",
            ...DURATIONS.map((d) => d.label),
            ...[5, 10, 15, 20, 30, 45, 60, 90].flatMap((min) => [
              `Up to ${min} min`,
              `Exactly ${min} min`,
            ]),
          ]}
          onChange={setDur}
        />
        {accountReady && (
          <Link className="btn btn-ghost" to="/account">
            Edit workout preferences
          </Link>
        )}
      </div>
      </details>
      <label className="block mb-3">Sort within workout match groups<select className="field" value={sort} onChange={e=>setSort(e.target.value)}><option value="recommended">Recommended / newest</option><option value="short">Shortest first</option><option value="long">Longest first</option><option value="name">Title A–Z</option></select></label>
      <ActiveDiscoveryFilters clearLabel="Clear workout filters" label="Active workout filters" clear={clearFilters} filters={[
        ...(sort!=="recommended"?[{id:"sort",label:({short:"Shortest first",long:"Longest first",name:"Title A–Z"} as Record<string,string>)[sort]??sort,remove:()=>setSort("recommended")}]:[]),
        ...(query.trim()?[{id:"query",label:"Search: "+query,remove:()=>setQuery("")}]:[]),
        ...(selectedTrainer?[{id:"trainer",label:"Selected trainer",remove:()=>setSelectedTrainer("")}]:[]),
        ...activeFocusFilters(focus, id => setFocus(old => old.filter(value => value !== id))),
        ...(lvl!=="All levels"?[{id:"level",label:lvl,remove:()=>setLvl("All levels")}]:[]),
        ...(dur!=="Any length"?[{id:"time",label:dur,remove:()=>setDur("Any length")}]:[]),
        ...cat.map(v=>({id:"style:"+v,label:v,remove:()=>setCat(old=>old.filter(x=>x!==v))})),
        ...eq.map(v=>({id:"gear:"+v,label:v,remove:()=>setEq(old=>old.filter(x=>x!==v))})),
        ...needs.map(value => ({id:"safety:"+value,label:value,remove:()=>setNeeds(old=>old.filter(item=>item!==value))}))
      ]}/>
      {tab === "programs" ? (
        <>
          <section className="card p-5 space-y-2"><h2 className="text-xl font-bold">Discover structured programs</h2><p>Explore programs by format, price, duration and fitness focus, or open your personal program library.</p><Link to="/programs" search={selectedTrainer?{trainer:selectedTrainer}:{}} className="btn btn-primary">Open Programs directory</Link></section>
          <PublicPrograms onPlay={openVideo} workouts={safe} />
        </>
      ) : (
        <>
          <DiscoveryResultState label="Workout results" pending={catalog.isPending} error={catalog.isError}
            count={visible.length} loadingText="Loading approved workouts…"
            errorText="Approved workouts are unavailable right now."
            emptyText={tab === "later"
              ? "No saved workouts match these filters. Browse the library to save a workout."
              : tab === "history"
                ? "No workout history matches these filters. Your history will appear here when you open workouts."
                : "No approved workouts match your current preferences. Safety preferences are never automatically relaxed."}
            resultText={`${visible.length} approved workouts match your current browsing filters.`}
            onRetry={() => void catalog.refetch()} retryLabel="Retry workouts"
            onReset={clearFilters} resetLabel="Reset workout filters" />
          {!catalog.isPending && !catalog.isError && <>
          {renderGroup(
            "Best Matches",
            "Meets your workout and safety preferences.",
            sortWorkoutResults(best,sort),
          )}
          {renderGroup(
            "Close Matches",
            "Review level and equipment before starting.",
            sortWorkoutResults(close,sort),
          )}
          {renderGroup(
            "Explore All",
            "Additional approved workouts that pass your safety preferences.",
            sortWorkoutResults(explore,sort),
          )}
          </>}
        </>
      )}
    </div>
  );
}

function PublicPrograms({
  onPlay,
  workouts,
}: {
  onPlay: (video: Uploaded) => void;
  workouts: Uploaded[];
}) {
  const [programs, setPrograms] = useState<
    { id: string; title: string; description: string }[]
  >([]);
  const [ordered, setOrdered] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await supabase
        .from("trainer_programs")
        .select("id,title,description")
        .eq("published", true)
        .eq("builder_version", 1);
      if (error || !active) return;
      setPrograms(data ?? []);
      const { data: items } = await supabase
        .from("trainer_program_workouts")
        .select("program_id,video_id,position")
        .in(
          "program_id",
          (data ?? []).map((x) => x.id),
        )
        .order("position");
      if (!active) return;
      const map: Record<string, string[]> = {};
      for (const row of items ?? [])
        (map[row.program_id] ??= []).push(row.video_id);
      setOrdered(map);
    })();
    return () => {
      active = false;
    };
  }, []);
  if (!programs.length)
    return (
      <p className="card p-6 text-muted-foreground">
        Legacy public playlists will appear here.
      </p>
    );
  return (
    <div className="space-y-4">
      {programs.map((p) => (
        <section key={p.id} className="card p-5">
          <h2 className="text-xl font-bold">{p.title}</h2>
          <p className="text-sm text-muted-foreground">{p.description}</p>
          <ol className="mt-3 space-y-2">
            {(ordered[p.id] ?? []).map((id, i) => {
              const video = workouts.find((v) => v.id === id);
              return video ? (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 border-t pt-2"
                >
                  <span>
                    {i + 1}. {video.title} · {video.minutes} min
                  </span>
                  <button
                    className="btn btn-outline"
                    onClick={() => onPlay(video)}
                  >
                    Play
                  </button>
                </li>
              ) : null;
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
