import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";

export function MemberPlatformActivityHistory({owner}:{owner:string}){
 return <History key={owner} owner={owner}/>;
}
function History({owner}:{owner:string}){
 const [open,setOpen]=useState(false);
 const [cursors,setCursors]=useState<string[]>([]);
 const before=cursors.at(-1);
 const q=useQuery({queryKey:["private-platform-history",owner,before??"latest"],enabled:open,gcTime:0,retry:false,queryFn:async({signal})=>{
  const r=await supabase.rpc("my_platform_activity_days",{p_owner:owner,...(before?{p_before:before}:{})}).abortSignal(signal);
  if(r.error)throw r.error;
  // Reject an incomplete or inconsistent page rather than presenting it as
  // trustworthy private activity or advancing an invalid pagination cursor.
  if(!Array.isArray(r.data)||r.data.length>31||!r.data.every((row,index,all)=>{
   if(!row||typeof row.activity_day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(row.activity_day))return false;
   const day=Date.parse(row.activity_day+"T00:00:00Z");
   if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==row.activity_day)return false;
   if((before&&row.activity_day>=before)||(index>0&&row.activity_day>=(all[index-1]?.activity_day??"")))return false;
   return [row.workouts,row.live_entries,row.private_deliveries,row.program_steps,row.program_downloads].every(n=>Number.isSafeInteger(n)&&n>=0);
  }))throw new Error("Invalid activity history response");
  return r.data;
 }});
 const rows=q.isSuccess&&!q.isFetching?q.data.slice(0,30):[];
 const hasNext=q.isSuccess&&!q.isFetching&&q.data.length>30;
 const oldest=rows.at(-1)?.activity_day;
 return <details className="rounded border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Automatically recorded platform activity</summary>
  {open&&<div className="space-y-3 mt-3">
   <p className="text-sm text-muted-foreground">Private history grouped by UTC date. Workout and program entries show when you marked them complete. Older entries can use an approximate date from saved progress. These marks are self-reported; verified live entry is not proof of finishing a class. Private delivery uses the existing delivery record. Categories can overlap and are not added together. Clearing a completion mark or removing an underlying record changes this history. No additional billing or manual workout entries are created.</p>
   {(q.isPending||q.isFetching)&&<p role="status">Loading activity history…</p>}
   {q.isError&&<p role="alert">Activity history unavailable. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry history</button></p>}
   {q.isSuccess&&!q.isFetching&&(rows.length?<ol className="space-y-2">{rows.map(row=><li className="rounded border p-3" key={row.activity_day}>
    <h3 className="font-semibold"><time dateTime={row.activity_day}>{row.activity_day} UTC</time></h3>
    <dl className="grid gap-2 sm:grid-cols-2 text-sm">{([
      ["Workouts marked complete",row.workouts],["Verified live entries",row.live_entries],
      ["Verified private deliveries",row.private_deliveries],["Program steps marked complete",row.program_steps],
      ["Program downloads marked complete",row.program_downloads]
    ] as const).filter(([,n])=>n>0).map(([label,n])=><div key={label}><dt>{label}</dt><dd className="font-medium">{n}</dd></div>)}</dl>
   </li>)}</ol>:<p>No recorded activity on this page.</p>)}
   {(cursors.length>0||hasNext)&&<nav aria-label="Activity history pages" className="flex flex-wrap gap-2">
    <button type="button" className="btn btn-outline" disabled={!cursors.length||q.isFetching} onClick={()=>setCursors(old=>old.slice(0,-1))}>Newer days</button>
    <button type="button" className="btn btn-outline" disabled={!hasNext||!oldest} onClick={()=>{if(oldest)setCursors(old=>[...old,oldest]);}}>Older days</button>
   </nav>}
   <button type="button" className="btn btn-ghost" disabled={q.isFetching} onClick={()=>{if(cursors.length)setCursors([]);else void q.refetch();}}>Refresh latest activity</button>
  </div>}
 </details>;
}
