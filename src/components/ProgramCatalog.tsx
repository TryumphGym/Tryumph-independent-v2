import { SpotlightDirectoryPlacement } from "./SpotlightPlacement";
import { DiscoveryResultState } from "./DiscoveryResultState";
import { DiscoveryObservationCard } from "@/components/DiscoveryObservationCard";
import { QuickDiscoveryFilters } from "@/components/QuickDiscoveryFilters";
import { ActiveDiscoveryFilters } from "./ActiveDiscoveryFilters";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { isPublicWorkoutAttributionTerm, trackDiscoveryDemand } from "@/lib/demand";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { DISCOVERY } from "@/lib/discovery";
import { EQUIPMENT } from "@/lib/data";
import { TrainerDiscoveryFilter } from "./TrainerDiscoveryFilter";

const directoryPage = z.array(z.object({
  id: z.uuid(), trainer_id: z.uuid(), trainer_name: z.string(), title: z.string(),
  description: z.string(), cover_url: z.string(), media_format: z.enum(["pdf", "video", "mixed", "other"]),
  duration_weeks: z.number().int().positive(), difficulty: z.string(),
  access_mode: z.enum(["free", "members", "native", "external"]),
  price_cents: z.number().int().nonnegative().nullable(), access_period: z.string(),
  daily_minutes: z.number().int().nullable(),
}).refine((row) => row.access_mode !== "native" || row.price_cents !== null)).max(13);
type Row = z.infer<typeof directoryPage>[number];
type Filters = { query:string; format:string; access:string; minPrice:string; maxPrice:string; difficulty:string; goals:string[]; equipment:string; weeks:string; daily:string; category:string; trainer:string; sort:string };
const defaults:Filters = {query:"",format:"all",access:"all",minPrice:"",maxPrice:"",difficulty:"all",goals:[],equipment:"",weeks:"52",daily:"0",category:"all",trainer:"",sort:"relevance"};
const levels=["Beginner","Intermediate","Advanced","All levels"];
const formats:Record<string,string>={pdf:"PDF only",video:"Video only",mixed:"PDF + video",other:"Structured program"};
export function ProgramCatalog({trainerId,initialTrainer}:{trainerId?: string | undefined;initialTrainer?: string | undefined}={}) {
  const me=useUserId();
  return <ProgramCatalogForAccount key={`${me??"guest"}:${trainerId??"all"}:${initialTrainer??""}`} me={me} trainerId={trainerId} initialTrainer={initialTrainer}/>;
}
function ProgramCatalogForAccount({me,trainerId,initialTrainer}:{me:string|null;trainerId?: string | undefined;initialTrainer?: string | undefined}) {
  const [view,setView]=useState<"browse"|"library">("browse");
  return <section className="space-y-4" aria-label="Programs marketplace">
    {trainerId
      ? <h2 className="text-2xl font-bold">Trainer programs</h2>
      : <h1 className="text-2xl font-bold">Discover Programs</h1>}
    {!trainerId&&<nav className="flex flex-wrap gap-2" aria-label="Program sections">
      <button type="button" className={`chip ${view==="browse"?"chip-active":""}`} aria-pressed={view==="browse"} onClick={()=>setView("browse")}>Discover programs</button>
      {me&&<button type="button" className={`chip ${view==="library"?"chip-active":""}`} aria-pressed={view==="library"} onClick={()=>setView("library")}>My program library</button>}
    </nav>}
    {view==="library"&&me&&!trainerId?<ProgramLibrary key={me} userId={me}/>:<Directory trainerId={trainerId} initialTrainer={initialTrainer} signedIn={!!me} owner={me}/>}
  </section>;
}
function Directory({trainerId,initialTrainer,signedIn,owner}:{trainerId?: string | undefined;initialTrainer?: string | undefined;signedIn:boolean;owner:string|null}) {
  const [f,setF]=useState<Filters>(()=>({...defaults,trainer:initialTrainer??""}));
  const [query,setQuery]=useState("");
  const [personal,setPersonal]=useState(false);
  const [preferredGoal,setPreferredGoal]=useState("");
  const [preferredDifficulty,setPreferredDifficulty]=useState("all");
  const [page,setPage]=useState(0);
  const [attempt,setAttempt]=useState(0);
  const [rows,setRows]=useState<Row[]>([]);
  const [completedKey,setCompletedKey]=useState("");
  const [failedKey,setFailedKey]=useState("");
  const [hasNext,setHasNext]=useState(false);
  const change=<K extends keyof Filters,>(key:K,value:Filters[K])=>{setPage(0);setF(old=>({...old,[key]:value}));};
  useEffect(()=>{const timer=window.setTimeout(()=>{setQuery(f.query.trim());setPage(0);},300);return()=>window.clearTimeout(timer);},[f.query]);
  const min=Math.round(Number(f.minPrice||0)*100),max=Math.round(Number(f.maxPrice||10000)*100);
  const valid=Number.isSafeInteger(min)&&Number.isSafeInteger(max)&&min>=0&&max>=min&&max<=1000000;
  const queryPending=f.query.trim()!==query;
  const requestKey=JSON.stringify([query,f.format,f.access,min,max,f.difficulty,f.goals,f.equipment,f.weeks,f.daily,f.category,f.trainer,f.sort,trainerId,signedIn,owner,personal,preferredGoal,preferredDifficulty,page,attempt,valid,queryPending]);
  const error=failedKey===requestKey;
  const loading=valid&&!error&&completedKey!==requestKey;
  useEffect(()=>{
    if(!valid||queryPending)return;
    const controller=new AbortController();
    let active=true;setRows([]);setHasNext(false);setFailedKey("");setCompletedKey("");
    void supabase.rpc("search_program_directory",{
      p_query:query,p_format:f.format,p_access:f.access,p_min_price:min,p_max_price:max,p_difficulty:f.difficulty,
      p_goals:f.goals,p_equipment:f.equipment,p_max_weeks:Number(f.weeks),p_max_daily_minutes:Number(f.daily),
      p_category:f.category,...((trainerId||f.trainer)?{p_trainer:trainerId||f.trainer}:{}),
      p_sort:f.sort,p_preferred_goal:personal?preferredGoal:"",p_preferred_difficulty:personal?preferredDifficulty:"all",p_page:page,
    }).abortSignal(controller.signal).then(result => {
      if (!active) return;
      const parsed = directoryPage.safeParse(result.data);
      if (result.error || !parsed.success) {
        setFailedKey(requestKey);
        return;
      }
      setRows(parsed.data.slice(0, 12));
      setHasNext(parsed.data.length > 12);
      if (signedIn && !trainerId && !f.trainer && !personal && page === 0) {
        trackDiscoveryDemand({
          source: "programs", query, tags: f.goals, equipment: f.equipment ? [f.equipment] : [],
          category: f.category === "all" ? "" : f.category, difficulty: f.difficulty === "all" ? "" : f.difficulty,
          ...(owner ? { observed: { owner, resultCount: parsed.data.length } } : {}),
        });
      }
      setCompletedKey(requestKey);
    }, () => { if (active) setFailedKey(requestKey); });
    return()=>{active=false;controller.abort();};
  },[query,f.format,f.access,min,max,f.difficulty,f.goals,f.equipment,f.weeks,f.daily,f.category,f.trainer,f.sort,trainerId,signedIn,owner,personal,preferredGoal,preferredDifficulty,page,attempt,valid,queryPending,requestKey]);
  function reset(){setF(defaults);setQuery("");setPersonal(false);setPreferredGoal("");setPreferredDifficulty("all");setPage(0);}
  return <section className="space-y-4" aria-label="Program discovery directory">
    <p className="text-sm text-muted-foreground">Explore published programs from currently verified trainers. Browsing never grants paid access.</p>
    <label className="block">Search programs<input className="field" type="search" maxLength={120} value={f.query} onChange={e=>change("query",e.target.value)} placeholder="Title, description or trainer"/></label>
    <QuickDiscoveryFilters label="Quick program filters" value={f.access} options={[["all","All programs"],["free","Free"],["paid","Paid"],["members","Members only"]]} onChange={v=>change("access",v)}/>
    <details className="card p-4"><summary className="cursor-pointer font-semibold">More program filters</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label>Format<select className="field" value={f.format} onChange={e=>change("format",e.target.value)}><option value="all">Any format</option>{Object.entries(formats).filter(([id])=>id!=="other").map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>Access<select className="field" value={f.access} onChange={e=>change("access",e.target.value)}>{[["all","All programs"],["free","Free"],["paid","Paid"],["members","Members only"],["native","Native purchase"],["external","External seller"]].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>Minimum price (USD)<input className="field" type="number" min="0" max="10000" step=".01" value={f.minPrice} onChange={e=>change("minPrice",e.target.value)}/></label>
        <label>Maximum price (USD)<input className="field" type="number" min="0" max="10000" step=".01" value={f.maxPrice} onChange={e=>change("maxPrice",e.target.value)}/></label>
        <label>Difficulty<select className="field" value={f.difficulty} onChange={e=>change("difficulty",e.target.value)}><option value="all">Any difficulty</option>{levels.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Equipment<select className="field" value={f.equipment} onChange={e=>change("equipment",e.target.value)}><option value="">Any equipment</option>{EQUIPMENT.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Program duration<select className="field" value={f.weeks} onChange={e=>change("weeks",e.target.value)}>{[1,2,4,8,12,24,52].map(v=><option key={v} value={v}>{v===52?"Any duration":`Up to ${v} weeks`}</option>)}</select></label>
        <label>Daily time commitment<select className="field" value={f.daily} onChange={e=>change("daily",e.target.value)}>{[0,10,15,20,30,45,60,90,120].map(v=><option key={v} value={v}>{v===0?"Any / not specified":`Up to ${v} minutes`}</option>)}</select></label>
        <label>Category<select className="field" value={f.category} onChange={e=>change("category",e.target.value)}><option value="all">All categories</option>{["Strength","Cardio","Mobility","Yoga","Pilates","Recovery","General Fitness"].map(v=><option key={v}>{v}</option>)}</select></label>
        {!trainerId&&<TrainerDiscoveryFilter value={f.trainer} onChange={v=>change("trainer",v)}/>}
      </div>
      <DiscoveryFilters value={f.goals} onChange={v=>change("goals",v)} showActive={false}/>
      <p className="text-xs text-muted-foreground">Price filters use known one-time prices; external and membership pricing is not comparable. Daily time is the longest scheduled training day with known durations, or the reviewed PDF-only estimate. Unknown durations are excluded when a time limit is selected.</p>
    </details>
    <label className="block">Sort programs<select className="field" value={f.sort} onChange={e=>{if(e.target.value!=="relevance")setPersonal(false);change("sort",e.target.value);}}><option value="relevance">Relevance</option><option value="newest">Newest</option><option value="price_low">Price: low to high</option><option value="price_high">Price: high to low</option><option value="popularity">Popularity (where data is sufficient)</option></select></label>
    <details className="card p-4"><summary className="cursor-pointer font-semibold">Optional recommendations</summary>
      <label className="flex gap-2 mt-3"><input type="checkbox" checked={personal} onChange={e=>{setPersonal(e.target.checked);change("sort","relevance");}}/>Rank programs by preferences I choose here</label>
      {personal&&<div className="mt-2 grid gap-3 sm:grid-cols-2"><label>Preferred fitness focus<select className="field" value={preferredGoal} onChange={e=>{setPreferredGoal(e.target.value);setPage(0);}}><option value="">Any</option>{DISCOVERY.goal.filter(([id])=>id!=="weight_loss").map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Preferred difficulty<select className="field" value={preferredDifficulty} onChange={e=>{setPreferredDifficulty(e.target.value);setPage(0);}}><option value="all">Any</option>{levels.map(v=><option key={v}>{v}</option>)}</select></label></div>}
      <p className="text-xs text-muted-foreground">Optional session-only selections affect relevance ranking, not access. We do not read your private fitness goals, progress, medical information or matching preferences. Turn this off to browse without personalized ranking. Ordinary non-personalized searches may contribute to existing allowlisted aggregate demand metrics; recommendation choices are never sent to that analytics endpoint.</p>
    </details>
    <ActiveDiscoveryFilters clearLabel="Clear program filters" label="Active program filters" clear={reset} filters={[
      ...(f.query.trim()?[{id:"search",label:"Search: "+f.query,remove:()=>change("query","")}]:[]),
      ...(f.format!=="all"?[{id:"format",label:formats[f.format]??f.format,remove:()=>change("format","all")}]:[]),
      ...(f.access!=="all"?[{id:"access",label:({free:"Free",paid:"Paid",members:"Members only",native:"Native purchase",external:"External seller"} as Record<string,string>)[f.access]??f.access,remove:()=>change("access","all")}]:[]),
      ...(f.minPrice?[{id:"minPrice",label:"Minimum price: $"+f.minPrice,remove:()=>change("minPrice","")}]:[]),
      ...(f.maxPrice?[{id:"maxPrice",label:"Maximum price: $"+f.maxPrice,remove:()=>change("maxPrice","")}]:[]),
      ...(f.difficulty!=="all"?[{id:"difficulty",label:f.difficulty,remove:()=>change("difficulty","all")}]:[]),
      ...(f.equipment?[{id:"equipment",label:f.equipment,remove:()=>change("equipment","")}]:[]),
      ...(f.weeks!=="52"?[{id:"weeks",label:"Up to "+f.weeks+" weeks",remove:()=>change("weeks","52")}]:[]),
      ...(f.daily!=="0"?[{id:"daily",label:"Up to "+f.daily+" minutes per day",remove:()=>change("daily","0")}]:[]),
      ...(f.category!=="all"?[{id:"category",label:f.category,remove:()=>change("category","all")}]:[]),
      ...(f.trainer?[{id:"trainer",label:"Selected trainer",remove:()=>change("trainer","")}]:[]),
      ...Object.values(DISCOVERY).flat().filter(([id])=>f.goals.includes(id)).map(([id,label])=>({id:"goal:"+id,label,remove:()=>change("goals",f.goals.filter(v=>v!==id))})),
      ...(f.sort!=="relevance"?[{id:"sort",label:({newest:"Newest",price_low:"Price: low to high",price_high:"Price: high to low",popularity:"Popularity"} as Record<string,string>)[f.sort]??f.sort,remove:()=>change("sort","relevance")}]:[]),
      ...(personal?[{id:"personal",label:"Optional recommendations",remove:()=>{setPersonal(false);setPage(0);}}]:[])
    ]}/>
    {owner && !trainerId && !personal && page === 0 && !loading && !error &&
      Object.entries(defaults).every(([key,value])=>JSON.stringify(f[key as keyof Filters])===JSON.stringify(value)) &&
      <SpotlightDirectoryPlacement owner={owner} surface="programs" />}
    {!valid ? <p role="alert">Choose a valid price range.</p> : (
      <DiscoveryResultState label="Program results" pending={loading || queryPending} error={error} count={rows.length}
        loadingText="Loading programs…" errorText="Programs are unavailable right now."
        emptyText="No published programs match these filters yet."
        resultText={`${rows.length} matching programs on this page${hasNext ? "; more results available" : ""}.`}
        onRetry={() => setAttempt(n => n + 1)} retryLabel="Retry programs" onReset={reset}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map(row=><DirectoryCard key={row.id} row={row} observationOwner={!trainerId&&!personal&&Object.entries(defaults).every(([key,value])=>key==="query"||JSON.stringify(f[key as keyof Filters])===JSON.stringify(value))&&(!query.trim()||isPublicWorkoutAttributionTerm(query))?owner:null}/>)}</div>
      </DiscoveryResultState>
    )}
    {f.sort==="popularity"&&<p className="text-xs text-muted-foreground">Popularity uses distinct active-state enrollments and recorded membership enrollments, rounded down in groups of ten. Programs with insufficient data appear after measured programs, newest first. Not a count of sales.</p>}
    <nav className="flex flex-wrap items-center gap-3" aria-label="Program catalog pages"><button type="button" className="btn btn-outline" disabled={page===0||loading||queryPending||error||!valid} onClick={()=>setPage(n=>n-1)}>Previous page</button><span>Page {page+1}</span><button type="button" className="btn btn-outline" disabled={!hasNext||loading||queryPending||error||!valid||page>=1000} onClick={()=>setPage(n=>n+1)}>Next page</button></nav>
  </section>;
}
function DirectoryCard({row,observationOwner}:{row:Row;observationOwner:string|null}) {
  return <DiscoveryObservationCard source="programs" item={row.id} owner={observationOwner} className="card min-w-0 break-words overflow-hidden p-5 space-y-2">
    {row.cover_url?<img src={row.cover_url} alt="" referrerPolicy="no-referrer" loading="lazy" className="aspect-video w-full rounded object-cover"/>:<div className="aspect-video rounded bg-secondary grid place-items-center text-sm">Program</div>}
    <h3 className="text-lg font-bold"><Link data-discovery-open="" to="/programs/$id" params={{id:row.id}}>{row.title}</Link></h3>
    <Link className="text-sm underline" to="/trainers/$id" params={{id:row.trainer_id}}>{row.trainer_name}</Link>
    <p className="line-clamp-3 text-sm text-muted-foreground">{row.description}</p>
    <p className="text-sm">{formats[row.media_format]??"Program"} · {row.duration_weeks} weeks · {row.difficulty}</p>
    <p className="text-sm">{row.daily_minutes==null?"Daily time not specified":row.media_format==="pdf"?`Trainer estimate: ${row.daily_minutes} minutes per day`:`Up to ${row.daily_minutes} minutes per scheduled training day`}</p>
    <p className="font-semibold">{row.access_mode==="free"?"Free enrollment":row.access_mode==="members"?"Membership required":row.access_mode==="external"?"External seller · confirm price":`$${((row.price_cents ?? 0)/100).toFixed(2)} · one-time purchase`}</p>
    <p className="text-xs">{row.access_mode==="members"?"Access depends on eligible membership":row.access_period==="lifetime"?"Lifetime access":`${row.access_period} days from confirmation`}</p>
    <Link data-discovery-open="" className="btn btn-outline" to="/programs/$id" params={{id:row.id}}>View program</Link>
  </DiscoveryObservationCard>;
}

const libraryRows = z.array(z.object({
  id: z.string().min(1), title: z.string(), description: z.string(),
  summary: z.object({
    cover_url: z.string().nullable().optional(), duration_weeks: z.number().int().positive(),
    difficulty: z.string(), access_period: z.union([z.string(), z.number()]),
    mode: z.enum(["free","members","external","native"]), price_cents: z.number().int().nonnegative().optional(),
  }).refine(summary => summary.mode !== "native" || summary.price_cents !== undefined),
})).max(20);
type LibraryRow = z.infer<typeof libraryRows>[number];

function programCard(p: LibraryRow) {
  const s = p.summary;
  return (
    <article key={p.id} className="card overflow-hidden">
      <Link to="/programs/$id" params={{ id: p.id }} className="block p-5">
        {s.cover_url && (
          <img
            src={s.cover_url}
            alt=""
            referrerPolicy="no-referrer"
            className="mb-3 aspect-video w-full rounded object-cover"
            loading="lazy"
          />
        )}
        <h3 className="text-lg font-bold">{p.title}</h3>
        <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
          {p.description}
        </p>
        <p className="mt-3 text-sm">
          {s.duration_weeks} weeks · {s.difficulty} ·{" "}
          {s.mode === "free"
            ? "Free enrollment"
            : s.mode === "members"
              ? "Members Only"
              : s.mode === "external"
                ? "External seller"
                : `$${((s.price_cents ?? 0) / 100).toFixed(2)}`}
        </p>
        <p className="text-xs">
          {s.access_period === "lifetime"
            ? "Lifetime access"
            : `${s.access_period} days from confirmation`}
        </p>
        <p className="mt-2 text-primary">View program →</p>
      </Link>
    </article>
  );
}


function ProgramLibrary({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{
    page: number;
    rows: LibraryRow[];
    hasNext: boolean;
  } | null>(null);
  const [errorPage, setErrorPage] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setErrorPage(null);
    const load = async () => {
      const enrollments = await supabase
        .from("program_member_enrollments")
        .select("program_id")
        .eq("user_id", userId)
        .eq("state", "active")
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("created_at", { ascending: false })
        .order("program_id", { ascending: false })
        .range(page * 20, page * 20 + 20)
        .abortSignal(request.signal);
      if (request.signal.aborted) return;
      if (enrollments.error || !Array.isArray(enrollments.data)) throw new Error();
      const ids = Array.from(new Set(enrollments.data.slice(0,20).flatMap(row => row.program_id ? [row.program_id] : [])));
      if (!ids.length) {
        setResult({ page, rows: [], hasNext: false });
        return;
      }
      const programs = await supabase
        .from("trainer_programs")
        .select("id,title,description,summary")
        .in("id", ids)
        .abortSignal(request.signal);
      if (request.signal.aborted) return;
      const parsed = libraryRows.safeParse(programs.data);
      if (programs.error || !parsed.success || parsed.data.some(program => !ids.includes(program.id)))
        throw new Error();
      const byId = new Map(parsed.data.map(program => [program.id, program]));
      setResult({
        page,
        rows: ids.flatMap(id => byId.get(id) ?? []),
        hasNext: enrollments.data.length > 20,
      });
    };
    void load().catch(() => { if (!request.signal.aborted) setErrorPage(page); });
    return () => request.abort();
  }, [userId, page, attempt]);

  const current = result?.page === page ? result : null;
  if (current && !current.rows.length && page === 0 && !current.hasNext)
    return <p className="card p-5">Your enrolled programs will appear here. Browse the directory to find a program.</p>;

  return (
    <section aria-label="My programs">
      <h3 className="mb-3 text-lg font-bold">My programs · resume</h3>
      {errorPage === page ? (
        <p role="alert">
          Your program library could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setErrorPage(null);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !current ? (
        <p role="status">Loading your programs…</p>
      ) : current.rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {current.rows.map(programCard)}
        </div>
      ) : (
        <p>No programs are available on this page.</p>
      )}
      {(page > 0 || current?.hasNext) && (
        <nav
          aria-label="My program library pages"
          className="mt-3 flex flex-wrap gap-3"
        >
          <button
            type="button"
            className="btn btn-outline"
            disabled={page === 0}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous in library
          </button>
          <span>Library page {page + 1}</span>
          <button
            type="button"
            className="btn btn-outline"
            disabled={!current?.hasNext}
            onClick={() => setPage((value) => value + 1)}
          >
            More in library
          </button>
        </nav>
      )}
    </section>
  );
}
