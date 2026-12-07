import {useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
export const acquisitionLabels={trainer:"A trainer",friend_family:"A friend or family member",social:"Social media",search:"Online search",community:"Community or event",other:"Other"} as const;
export function MemberAcquisitionSource({owner}:{owner:string}){
 return <AcquisitionForOwner key={owner} owner={owner}/>;
}
function AcquisitionForOwner({owner}:{owner:string}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const lock=useRef(false);
 const query=useQuery({queryKey:["member-acquisition-source",owner],enabled:open,gcTime:0,retry:false,queryFn:async({signal})=>{
  const r=await supabase.rpc("my_member_acquisition_source",{p_owner:owner}).abortSignal(signal);
  if(r.error)throw r.error;
  return r.data??"";
 }});
 async function save(value:string){
  if(lock.current)return;
  lock.current=true;setBusy(true);setNotice("");
  try{
   const r=await supabase.rpc("set_my_member_acquisition_source",{p_owner:owner,p_source:value});
   if(r.error)throw r.error;
   const result=await query.refetch();if(result.isError||result.data!==value)throw new Error("Not confirmed");
   setNotice(value?"Your optional answer was saved.":"Your answer was removed.");
  }catch{setNotice("Could not confirm your answer. Refresh and retry.");}
  finally{lock.current=false;setBusy(false);}
 }
 return <details className="card mb-4 p-4 space-y-2" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">How did you discover Tryumph?</summary>
  <p className="text-sm">Optional. This helps Tryumph understand which broad sources reach members. No tracking links, names, contact information or health information are requested. You can change or remove this answer at any time, and it never affects your account access.</p>
  {open&&(query.isPending?<p role="status">Loading answer…</p>:query.isError?<p role="alert">Answer unavailable. <button type="button" className="underline" onClick={()=>void query.refetch()}>Retry</button></p>:<label className="block">Discovery source<select className="field" value={query.data} disabled={busy||query.isFetching} onChange={e=>void save(e.currentTarget.value)}><option value="">Prefer not to answer / remove answer</option>{Object.entries(acquisitionLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>)}
  {notice&&<p role="status">{notice}</p>}
 </details>;
}
