import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {z} from "zod";
import {supabase} from "@/integrations/supabase/client";
const count=z.number().int().safe().nonnegative().nullable();
const schema=z.object({from:z.string(),until:z.string(),rows:z.array(z.object({source:z.enum(["workouts","programs","live"]),impressedMembers:count,impressionDays:count,openingMembers:count,openRateFloor:z.number().int().min(0).max(100).nullable(),actingMembers:count,actionRateFloor:z.number().int().min(0).max(100).nullable()}))});
const names={workouts:"Public workouts",programs:"Public program listings",live:"Public live classes"};
export function CreatorDiscoveryObservations({owner}:{owner:string}) {
 return <Report key={owner} owner={owner}/>;
}
function Report({owner}:{owner:string}){
 const [days,setDays]=useState(30);
 const query=useQuery({queryKey:["creator-discovery-observations",owner,days],gcTime:0,retry:false,queryFn:async({signal})=>{
  const r=await supabase.rpc("creator_public_discovery_report",{p_owner:owner,p_days:days}).abortSignal(signal);
  if(r.error)throw r.error;
  const report=schema.parse(r.data);
  if(report.rows.length!==3||new Set(report.rows.map(row=>row.source)).size!==3)throw new Error("Invalid discovery report");
  return report;
 }});
 return <section className="card p-4 space-y-3" aria-label="Public discovery impressions and conversion">
  <h3 className="text-lg font-semibold">Discovery impressions and detail opens</h3>
  <p className="text-sm text-muted-foreground">Observed signed-in members who saw an eligible listing and subsequently opened that same content on the same UTC day. Matched detail opens are browser observations; matched platform actions use subsequent authorized playback, enrollment or reservation records. Neither is proof of causal attribution, a sale, attendance or completed viewing. Anonymous and private/personalized browsing is excluded.</p>
  <label className="block">Discovery measurement period<select className="field" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(n=><option value={n} key={n}>Last {n} complete UTC days</option>)}</select></label>
  {query.isPending&&<p role="status">Loading discovery observations…</p>}
  {query.isError&&<p role="alert">Discovery observations unavailable. <button type="button" className="underline" onClick={()=>void query.refetch()}>Retry discovery report</button></p>}
  {query.isSuccess&&<><p className="text-xs">{query.data.from} to {query.data.until} UTC (exclusive). Collection begins when this feature is deployed; no earlier events are reconstructed.</p>
   <div className="grid gap-3 sm:grid-cols-2">{query.data.rows.map(row=><article key={row.source} className="rounded border p-3"><h4 className="font-semibold">{names[row.source]}</h4><dl className="space-y-2 text-sm">
    <div><dt>Members with an observed impression</dt><dd>{row.impressedMembers===null?"Insufficient data":"At least "+row.impressedMembers}</dd></div>
    <div><dt>Observed card impressions (one per member, item and day)</dt><dd>{row.impressionDays===null?"Insufficient data":"At least "+row.impressionDays}</dd></div>
    <div><dt>Members opening impressed content</dt><dd>{row.openingMembers===null?"Insufficient data":"At least "+row.openingMembers}</dd></div>
    <div><dt>Matched detail-open rate</dt><dd>{row.openRateFloor===null?"Insufficient data":row.openRateFloor===0?"Below 10%":"At least "+row.openRateFloor+"%"}</dd></div>
    <div><dt>Members with a subsequent recorded {row.source==="workouts"?"playback start":row.source==="programs"?"enrollment":"reservation"}</dt><dd>{row.actingMembers===null?"Insufficient data":"At least "+row.actingMembers}</dd></div>
    <div><dt>Matched recorded-action rate</dt><dd>{row.actionRateFloor===null?"Insufficient data":row.actionRateFloor===0?"Below 10%":"At least "+row.actionRateFloor+"%"}</dd></div>
   </dl></article>)}</div>
   <p className="text-xs text-muted-foreground">Member counts are distinct per source; impression counts deduplicate member/item/day. Counts and rates round down; each rate requires at least 20 members in both its converted and unconverted groups. Browser observations may be incomplete and are not independently verified. Do not combine source cohorts to infer unique members.</p>
  </>}
 </section>;
}
