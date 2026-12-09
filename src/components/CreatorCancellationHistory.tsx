import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {z} from "zod";
import {supabase} from "@/integrations/supabase/client";
const count=z.number().int().nonnegative().safe().nullable();
const schema=z.object({from:z.string(),until:z.string(),coverageStartedAt:z.string(),liveClasses:count,privateBookings:count,memberWithdrawals:count,renewalStops:count,membershipCancellations:count});
export function CreatorCancellationHistory({owner}:{owner:string}){
 return <Report key={owner} owner={owner}/>;
}
function Report({owner}:{owner:string}){
 const [days,setDays]=useState(30);
 const query=useQuery({queryKey:["creator-cancellation-history",owner,days],gcTime:0,retry:false,queryFn:async({signal})=>{
  const r=await supabase.rpc("creator_cancellation_report",{p_owner:owner,p_days:days}).abortSignal(signal);
  if(r.error)throw r.error;
  return schema.parse(r.data);
 }});
 const report=query.data;
 return <section aria-label="Historical cancellation events" className="card space-y-3 p-4">
  <h3 className="text-lg font-semibold">Historical cancellation events</h3>
  <p className="text-sm text-muted-foreground">Counts changes when they are recorded, not the scheduled session date or current booking state. No member identities are collected. Earlier cancellations are not reconstructed.</p>
  <label className="block">Cancellation reporting period<select className="field" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(value=><option value={value} key={value}>Last {value} complete UTC days</option>)}</select></label>
  {query.isPending&&<p role="status">Loading cancellation history…</p>}
  {query.isError&&<p role="alert">Cancellation history unavailable. <button className="underline" type="button" onClick={()=>void query.refetch()}>Retry cancellation history</button></p>}
  {query.isSuccess&&report&&<>
   <p className="text-sm">Collection began {new Date(report.coverageStartedAt).toLocaleString()}. {report.from>=report.until?"No complete reporting days yet.":report.from+" to "+report.until+" UTC (exclusive)."}</p>
   <dl className="grid gap-2 sm:grid-cols-2">{([["Live class cancellation events",report.liveClasses],["Private booking cancellation events",report.privateBookings],["Member-initiated live reservation removals",report.memberWithdrawals],["Membership renewal-stop events",report.renewalStops],["Membership billing cancellation events",report.membershipCancellations]] as const).map(([label,value],i)=><div key={label} className="rounded border p-3"><dt className="text-sm">{label}</dt><dd className="font-semibold">{value===null?"Not reportable":i===0?value:"At least "+value}</dd></div>)}</dl>
   <p className="text-xs text-muted-foreground">Member-related event counts below ten are hidden and other counts round down to tens. These are events, not unique people. Withdrawal counts cover explicit member-authenticated removals of unentered upcoming reservations. Renewal stops are distinct from billing cancellations; categories can overlap. No subscription, reservation or payment is modified by this report.</p>
  </>}
 </section>;
}
