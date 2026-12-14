import { DiscoveryResultState } from "@/components/DiscoveryResultState";
import { useUserId } from "@/lib/community";
import { SpotlightDirectoryPlacement } from "@/components/SpotlightPlacement";
import { QuickDiscoveryFilters } from "@/components/QuickDiscoveryFilters";
import { compareTrainerRates } from "@/lib/discovery-sort";
import { ActiveDiscoveryFilters, activeFocusFilters } from "@/components/ActiveDiscoveryFilters";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Avatar, PageHeader } from "@/components/Avatar";
import { isPublicTrainerDirectory, trainerExperienceLabel, type PublicTrainer } from "@/lib/public-trainers";
import { DiscoveryFilters } from "@/components/DiscoveryFilters";
import { matchesDiscovery } from "@/lib/discovery";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/trainers/")({
  head: () => ({
    meta: [
      { title: "Fitness Trainers — Tryumph Gym" },
      {
        name: "description",
        content: "Meet verified fitness trainers on Tryumph Gym.",
      },
    ],
  }),
  component: Trainers,
});
const SPECS = [
  "Postpartum",
  "Prenatal",
  "Core",
  "Pilates",
  "Strength",
  "HIIT",
  "Yoga",
  "Mobility",
  "Low impact",
];
const PRICES = [
  { label: "Any price", max: Infinity },
  { label: "Under $50", max: 50 },
  { label: "Under $60", max: 60 },
  { label: "Under $75", max: 75 },
];
function Trainers() {
  const account = useUserId();
  return <TrainerDirectory key={account ?? "guest"} account={account} />;
}
function TrainerDirectory({ account }: { account: string | null }) {
  const { s } = useStore();
  const accountReady = account !== null && s.signedIn && s.accountId === account;
  const [trainers, setTrainers] = useState<PublicTrainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [focus, setFocus] = useState<string[]>([]);
  const [service, setService] = useState("all");
  const [query, setQuery] = useState("");
  const [spec, setSpec] = useState("All");
  const [price, setPrice] = useState("Any price");
  const [sort, setSort] = useState("name");
  const [attempt, setAttempt] = useState(0);
  const [pageSelection,setPageSelection]=useState({key:"",page:0});
  const filterKey=JSON.stringify([query.trim(),spec,price,sort,focus,service,attempt]);
  const page=pageSelection.key===filterKey?pageSelection.page:0;
  const pageSize=12;
  const resultsHeading=useRef<HTMLHeadingElement>(null);
  const moveResultsFocus=useRef(false);
  const changePage=(next:number)=>{moveResultsFocus.current=true;setPageSelection({key:filterKey,page:next});};
  useEffect(()=>{if(moveResultsFocus.current){moveResultsFocus.current=false;resultsHeading.current?.focus();}},[page]);
  useEffect(()=>{setPageSelection(old=>old.key===filterKey?old:{key:filterKey,page:0});},[filterKey]);
  function clearFilters() { setFocus([]); setService("all"); setQuery(""); setSpec("All"); setPrice("Any price"); setSort("name"); }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setTrainers([]);
    fetch("/api/public/trainers", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("Directory unavailable");
        return r.json() as Promise<{ trainers: PublicTrainer[] }>;
      })
      .then((r) => {
        if (controller.signal.aborted) return;
        if (!isPublicTrainerDirectory(r)) throw new Error("Invalid trainer directory");
        setTrainers(r.trainers);
        setError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);
  const max = PRICES.find((p) => p.label === price)!.max;
  const list = trainers
    .filter(
      (t) =>
        spec === "All" ||
        t.specialties.some((x) => x.toLowerCase().includes(spec.toLowerCase())),
    )
    .filter(
      (t) =>
        (max === Infinity || (t.services?.includes("coaching") && t.rate > 0 && t.rate < max)) &&
        matchesDiscovery(t, focus) &&
        (service === "all" || t.services?.includes(service)) &&
        `${t.name} ${t.bio} ${t.specialties.join(" ")}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "low" || sort === "high"
        ? compareTrainerRates({...a,rate:a.services?.includes("coaching")?a.rate:0},{...b,rate:b.services?.includes("coaching")?b.rate:0},sort)
        : a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
  const visible=list.slice(page*pageSize,(page+1)*pageSize);
  return (
    <div>
      <PageHeader
        eyebrow="Directory"
        title="Fitness Trainers"
        sub="Discover independent fitness creators, programs, communities, workouts and coaching."
      />
      {!(accountReady && s.role === "trainer") && (
        <div className="card mb-6 flex flex-col gap-3 border-primary/40 bg-primary/5 p-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="font-display text-lg font-bold">
              Are you a certified fitness trainer?
            </p>
            <p className="text-sm text-muted-foreground">
              Set your own rates, teach from home, and host live classes on your
              schedule.
            </p>
          </div>
          <Link to="/for-trainers" className="btn btn-primary">
            Apply to Teach
          </Link>
        </div>
      )}
      {accountReady && !loading && !error && !query.trim()
        && !focus.length && service === "all" && spec === "All" && price === "Any price" && sort==="name" && page===0 && (
          <SpotlightDirectoryPlacement key={account} owner={account} />
        )}
      <label className="block">
        Search trainers
        <input
          type="search"
          maxLength={120}
          className="field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <QuickDiscoveryFilters label="Quick trainer filters" value={service} options={[["all","All services"],["workouts","Workouts"],["coaching","Coaching"],["programs","Programs"]]} onChange={setService}/>
      <details className="card p-3 my-3"><summary className="cursor-pointer font-semibold">More trainer filters</summary>
      <DiscoveryFilters value={focus} onChange={setFocus} showActive={false} />
      <label className="block my-3">
        Services available
        <select
          className="field"
          value={service}
          onChange={(e) => setService(e.target.value)}
        >
          {[
            ["all", "All services"],
            ["programs", "Hosted programs"],
            ["live", "Live classes"],
            ["coaching", "One-on-one coaching"],
            ["workouts", "On-demand workouts"],
            ["community", "Free Trybe"],
            ["membership", "Optional membership"],
          ].map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="mb-3 flex flex-wrap gap-2">
        {["All", ...SPECS].map((r) => (
          <button
            key={r}
            className={`chip ${spec === r ? "chip-active" : ""}`}
            type="button"
            aria-pressed={spec === r}
            onClick={() => setSpec(r)}
          >
            {r === "All" ? "All specialties" : r}
          </button>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {PRICES.map((p) => (
          <button
            key={p.label}
            className={`chip ${price === p.label ? "chip-active" : ""}`}
            type="button"
            aria-pressed={price === p.label}
            onClick={() => setPrice(p.label)}
          >
            {p.label}
          </button>
        ))}
      </div>
      </details>
      <label className="block mb-3">Sort trainers<select
          className="field"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort"
        >
          <option value="name">Name</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
        </select></label>
      <ActiveDiscoveryFilters label="Active trainer filters" clear={clearFilters} filters={[
        ...(query.trim()?[{id:"query",label:"Search: "+query,remove:()=>setQuery("")}]:[]),
        ...(service!=="all"?[{id:"service",label:"Service: "+({programs:"Hosted programs",live:"Live classes",coaching:"Coaching",workouts:"On-demand workouts",community:"Free Trybe",membership:"Optional membership"} as Record<string,string>)[service],remove:()=>setService("all")}]:[]),
        ...(spec!=="All"?[{id:"specialty",label:spec,remove:()=>setSpec("All")}]:[]),
        ...(price!=="Any price"?[{id:"price",label:price,remove:()=>setPrice("Any price")}]:[]),
        ...(sort!=="name"?[{id:"sort",label:sort==="low"?"Price: low to high":"Price: high to low",remove:()=>setSort("name")}]:[]),
        ...activeFocusFilters(focus, id => setFocus(old => old.filter(value => value !== id)))
      ]}/>
      <DiscoveryResultState headingRef={resultsHeading} label="Trainer results" pending={loading} error={error} count={list.length}
        loadingText="Loading verified trainers…" errorText="Unable to load trainers right now."
        emptyText="No verified coaches match those filters yet." resultText={`${list.length} verified trainers match your filters. ${list.length>pageSize?`Showing ${page*pageSize+1}–${Math.min((page+1)*pageSize,list.length)}.`:""}`}
        onRetry={() => setAttempt(n => n + 1)} onReset={clearFilters} retryLabel="Retry trainers" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy={loading}>
        {!loading && !error && visible.map((t) => (
          <article key={t.id} className="card min-w-0 break-words p-5 transition hover:border-primary">
            {t.avatarUrl ? (
              <img
                src={t.avatarUrl}
                alt=""
                className="h-16 w-16 rounded-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <Avatar
                initials={t.name
                  .split(/\s+/)
                  .map((x) => x[0] ?? "")
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
                size="lg"
              />
            )}
            <h3 className="mt-4 font-display text-lg font-bold">
              <Link to="/trainers/$id" params={{ id: t.id }} className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-primary">{t.name}</Link>
            </h3>
            <p className="text-sm text-primary">Verified trainer</p>
            {t.experienceYears!=null&&<p className="text-xs text-muted-foreground">Coaching experience (self-reported): {trainerExperienceLabel(t.experienceYears)}</p>}
            <p className="mt-2 text-sm text-muted-foreground">
              Self-described focus: {t.specialties.join(" · ") || "See profile"}
            </p>
            <p className="mt-2 text-xs">
              Verified qualifications: {t.qualifications.join(" · ")}
            </p>
            <div className="mt-4 text-sm font-semibold">
              {t.rate > 0 && t.services?.includes("coaching")
                ? `$${t.rate}/coaching session`
                : "Explore available services"}
            </div>
            {t.services?.some((service) => ["workouts", "live", "programs", "community"].includes(service)) && <nav aria-label={`Available services from ${t.name}`} className="mt-3 flex flex-wrap gap-2 border-t pt-3 text-sm">
              {t.services?.includes("workouts")&&<Link className="underline text-primary" to="/on-demand" search={{trainer:t.id}}>Workouts</Link>}
              {t.services?.includes("live")&&<Link className="underline text-primary" to="/live" search={{trainer:t.id}}>Live classes</Link>}
              {t.services?.includes("programs")&&<Link className="underline text-primary" to="/programs" search={{trainer:t.id}}>Programs</Link>}
              {t.services?.includes("community")&&<Link className="underline text-primary" to="/trybes" search={{t:`coach-${t.id}`}}>Trybe</Link>}
            </nav>}
          </article>
        ))}
      </div>
      {!loading&&!error&&list.length>pageSize&&<nav className="mt-4 flex flex-wrap items-center gap-2" aria-label="Trainer directory pages"><button type="button" className="btn btn-outline" disabled={page===0} onClick={()=>changePage(page-1)}>Previous trainers</button><span role="status">Page {page+1} of {Math.ceil(list.length/pageSize)}</span><button type="button" className="btn btn-outline" disabled={(page+1)*pageSize>=list.length} onClick={()=>changePage(page+1)}>Next trainers</button></nav>}
    </div>
  );
}
