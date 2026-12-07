import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

const kinds:Record<string,string>={live:"Live class",workout_release:"Workout public release",trybe_post:"Trybe post"};
export function CreatorContentSchedule({owner}:{owner:string}) {
  const [month,setMonth]=useState(()=>{const now=new Date();return new Date(now.getFullYear(),now.getMonth(),1);});
  const from=month.toISOString();
  const until=new Date(month.getFullYear(),month.getMonth()+1,1).toISOString();
  const schedule=useQuery({
    queryKey:["creator-content-schedule",owner,from,until],gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const r=await supabase.rpc("my_creator_content_schedule",{p_owner:owner,p_from:from,p_until:until}).abortSignal(signal);
      if(r.error)throw r.error;
      return r.data;
    },
  });
  const changeMonth=(offset:number)=>setMonth(current=>new Date(current.getFullYear(),current.getMonth()+offset,1));
  return <section className="card space-y-3 p-5" aria-label="Unified content schedule">
    <h2 className="text-xl font-bold">Upcoming content schedule</h2>
    <p className="text-sm text-muted-foreground">Review your live classes, scheduled Trybe posts and early-access workout release dates in one place. Dates use your device time zone. A planned release does not guarantee approval or publication.</p>
    <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Content schedule months">
      <button type="button" className="btn btn-outline" onClick={()=>changeMonth(-1)}>Previous month</button>
      <strong>{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</strong>
      <button type="button" className="btn btn-outline" onClick={()=>changeMonth(1)}>Next month</button>
    </nav>
    {schedule.isPending&&<p role="status">Loading schedule…</p>}
    {schedule.isError&&<p role="alert">Schedule unavailable. <button className="underline" type="button" onClick={()=>void schedule.refetch()}>Retry schedule</button></p>}
    {schedule.isSuccess&&(schedule.data.length?<ul className="space-y-2">{schedule.data.slice(0,500).map(row=><li key={row.kind+row.item_id} className="rounded border p-3">
      <p className="text-xs text-muted-foreground">{kinds[row.kind]??row.kind} · {new Date(row.scheduled_for).toLocaleString()}</p>
      <h3 className="break-words font-medium">{row.title}</h3><p className="text-sm">Status: {row.state}</p>
      <Link className="text-sm underline" to="/studio" search={row.kind==="live"?{section:"live-studio",view:"classes"}:row.kind==="workout_release"?{section:"content-library",view:"visibility"}:{section:"trybe-community",view:"posts"}}>Manage in Studio</Link>
    </li>)}</ul>:<p>No scheduled content in this month.</p>)}
    {schedule.isSuccess&&schedule.data.length>500&&<p>Only the first 500 items in this month are shown.</p>}
    <p className="text-xs text-muted-foreground">Program scheduled publication is not available here. Use Bookings &amp; Clients for private appointments. This view never publishes, cancels or changes an item.</p>
  </section>;
}
