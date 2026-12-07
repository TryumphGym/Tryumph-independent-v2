import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef,useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { discoveryLabels, DISCOVERY } from "@/lib/discovery";
import { ReportContent } from "./ReportContent";

const options=DISCOVERY.goal.filter(([id])=>id!=="weight_loss");

export function MemberPartnerDiscovery({owner,onRequest}:{owner:string;onRequest:(id:string,name:string)=>Promise<void>}) {
  return <PartnerDirectory key={owner} owner={owner} onRequest={onRequest}/>;
}

function PartnerDirectory({owner,onRequest}:{owner:string;onRequest:(id:string,name:string)=>Promise<void>}) {
  const client=useQueryClient();
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<string|null>(null);
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  const profile=useQuery({
    queryKey:["partner-discovery-profile",owner],enabled:open,gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const result=await supabase.rpc("read_member_partner_discovery",{p_owner:owner}).abortSignal(signal);
      if(result.error)throw result.error;
      if(result.data===null)return null;
      const value=result.data;
      if(typeof value!=="object"||Array.isArray(value)||typeof value["interest"]!=="string")throw new Error("Invalid directory profile");
      return {interest:value["interest"]};
    }
  });
  const enrolled=profile.isSuccess&&profile.data!==null;
  const interest=draft??profile.data?.interest??"";
  const candidates=useQuery({
    queryKey:["partner-discovery-candidates",owner,search,page],enabled:open&&enrolled,gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const result=await supabase.rpc("list_member_partner_candidates",{p_owner:owner,p_query:search.trim(),p_page:page}).abortSignal(signal);
      if(result.error)throw result.error;
      return result.data;
    }
  });
  async function save(enabled:boolean) {
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage("");
    try{
      const result=await supabase.rpc("set_member_partner_discovery",{p_owner:owner,p_enabled:enabled,p_interest:enabled?interest:""});
      if(result.error)throw result.error;
      await Promise.all([
        client.cancelQueries({queryKey:["partner-discovery-profile",owner]}),
        client.cancelQueries({queryKey:["partner-discovery-candidates",owner]}),
      ]);
      client.setQueryData(["partner-discovery-profile",owner],enabled?{interest}:null);
      if(!enabled)client.removeQueries({queryKey:["partner-discovery-candidates",owner]});
      setDraft(null);setPage(0);
      setMessage(enabled?"Your voluntary listing is saved.":"Your listing has been removed from discovery.");
      if(enabled)await client.invalidateQueries({queryKey:["partner-discovery-candidates",owner]});
    }catch{setMessage("Could not update your listing. Retry before relying on the new setting.");}
    finally{lock.current=false;setBusy(false);}
  }
  async function request(id:string,name:string) {
    if(lock.current||profile.isFetching||candidates.isFetching||!enrolled||!candidates.data?.some(row=>row.member_id===id))return;
    lock.current=true;setBusy(true);setMessage("");
    try{await onRequest(id,name);const refreshed=await candidates.refetch();if(refreshed.isError)throw refreshed.error;}
    catch{setMessage("Could not refresh friend request status. Retry the directory before sending again.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <details className="card p-5" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Find accountability partners · voluntary directory</summary>
    <p className="mt-3 text-sm">Joining is optional. Other opted-in members can see your display name and one general fitness interest you deliberately select here. Private matching answers, goals, health information and location are never shown or used to rank candidates.</p>
    {open&&(profile.isPending||profile.isFetching?<p role="status">Loading discovery settings…</p>:profile.isError?<p role="alert">Discovery settings unavailable. <button type="button" className="underline" onClick={()=>void profile.refetch()}>Retry settings</button></p>:<>
      <p className="my-2 text-sm font-medium">{enrolled?"Your listing is visible to other opted-in members.":"Your listing is not visible. Join to browse other volunteers."}</p>
      <label className="block text-sm">General fitness interest to share<select className="field" disabled={busy} value={interest} onChange={e=>setDraft(e.target.value)}><option value="">No specific interest</option>{options.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void save(true)}>{enrolled?"Update my listing":"Join voluntary directory"}</button>{enrolled&&<button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void save(false)}>Leave directory</button>}</div>
      {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
      {enrolled&&<div className="mt-4 space-y-2">
        <label className="block text-sm">Search volunteers<input type="search" disabled={busy} maxLength={80} className="field" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>
        <p className="text-xs text-muted-foreground">Matching uses only the interest you share in this directory. A friend request is not an accepted partnership or permission to share private activities.</p>
        {candidates.isPending||candidates.isFetching?<p role="status">Loading volunteers…</p>:candidates.isError?<p role="alert">Volunteers unavailable. <button type="button" className="underline" onClick={()=>void candidates.refetch()}>Retry volunteers</button></p>:candidates.data.length?<ul className="space-y-2">{candidates.data.slice(0,12).map(row=><li className="rounded border p-2 flex flex-wrap items-center justify-between gap-2 text-sm" key={row.member_id}><span>{row.display_name}{row.interest&&<span className="block text-xs">{discoveryLabels([row.interest]).join("")}</span>}</span><button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void request(row.member_id,row.display_name)}>Send friend request</button><ReportContent targetType="user" targetId={row.member_id} label="Report volunteer"/></li>)}</ul>:<p>No available volunteers match your search.</p>}
        <nav className="flex flex-wrap gap-2" aria-label="Volunteer directory pages"><button type="button" className="btn btn-outline" disabled={busy||page===0||candidates.isFetching} onClick={()=>setPage(n=>n-1)}>Previous</button><button type="button" className="btn btn-outline" disabled={busy||candidates.isFetching||!candidates.data||candidates.data.length<=12} onClick={()=>setPage(n=>n+1)}>Next</button></nav>
      </div>}
    </>)}
  </details>;
}
