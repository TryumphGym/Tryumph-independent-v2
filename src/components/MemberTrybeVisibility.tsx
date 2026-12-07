import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
export function MemberTrybeVisibility({owner}:{owner:string}){
 return <VisibilityEditor key={owner} owner={owner}/>;
}
function VisibilityEditor({owner}:{owner:string}){
 const client=useQueryClient();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const lock=useRef(false);
 const key=["member-trybe-visibility",owner];
 const q=useQuery({queryKey:key,enabled:open,gcTime:0,retry:false,queryFn:async({signal})=>{
  const r=await supabase.rpc("list_my_trybe_visibility",{p_owner:owner}).abortSignal(signal);
  if(r.error)throw r.error;
  return r.data;
 }});
 async function save(id:string,share:boolean){
  if(lock.current)return;
  lock.current=true;setBusy(true);setStatus("");
  try{
   const r=await supabase.rpc("set_my_trybe_visibility",{p_owner:owner,p_trybe:id,p_share:share});
   if(r.error)throw r.error;
   await client.invalidateQueries({queryKey:key});
   const refreshed=await q.refetch();
   if(refreshed.isError||!refreshed.data?.some(row=>row.trybe_id===id&&row.shared===share))throw new Error("Setting not confirmed");
   setStatus(share?"Affiliation shared with accepted friends.":"Affiliation hidden from friend profiles.");
  }catch{setStatus("Could not confirm your setting. Refresh and retry.");}
  finally{lock.current=false;setBusy(false);}
 }
 return <details className="card p-5 mb-6" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Trybe affiliation privacy</summary>
  <p className="text-sm mt-2">Your profile affiliations are hidden by default. Choose individual public member Trybes to show accepted friends. Private and invitation-only communities are never shown here. This does not hide your own posts or participation from their authorized audience.</p>
  {open&&(q.isPending?<p role="status">Loading affiliations…</p>:q.isError?<p role="alert">Affiliations unavailable. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry</button></p>:q.data.length?<ul className="space-y-2 mt-3">{q.data.map(row=><li key={row.trybe_id}><label className="flex gap-2 items-start"><input type="checkbox" checked={row.shared} disabled={busy||q.isFetching} onChange={e=>void save(row.trybe_id,e.currentTarget.checked)}/><span className="break-words">Share affiliation with {row.name}</span></label></li>)}</ul>:<p>No eligible public member Trybe memberships.</p>)}
  {status&&<p role="status">{status}</p>}
 </details>;
}
export function FriendSharedTrybes({viewer,memberId}:{viewer:string;memberId:string}){
 return <FriendAffiliations key={viewer+":"+memberId} viewer={viewer} memberId={memberId}/>;
}
function FriendAffiliations({viewer,memberId}:{viewer:string;memberId:string}){
 const [open,setOpen]=useState(false);
 const q=useQuery({queryKey:["friend-shared-trybes",viewer,memberId],enabled:open,gcTime:0,retry:false,staleTime:0,refetchInterval:10000,queryFn:async({signal})=>{
  const r=await supabase.rpc("read_friend_shared_trybes",{p_viewer:viewer,p_member:memberId}).abortSignal(signal);
  if(r.error)throw r.error;
  return r.data;
 }});
 return <details className="basis-full text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer">Shared Trybe affiliations</summary>
  {open&&(q.isPending||q.isFetching?<p role="status">Checking shared affiliations…</p>:q.isError?<p role="alert">Shared affiliations unavailable.</p>:q.data.length?<ul className="list-disc pl-5">{q.data.map(row=><li className="break-words" key={row.trybe_id}>{row.name}</li>)}</ul>:<p>No shared affiliations.</p>)}
 </details>;
}
