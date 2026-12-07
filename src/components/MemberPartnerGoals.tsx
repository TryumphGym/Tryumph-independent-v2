import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";

type Partner={partner_id:string;partner_name:string};
export function MemberPartnerGoals({owner,partners}:{owner:string;partners:Partner[]}) {
  return <PartnerGoals key={owner} owner={owner} partners={partners}/>;
}
function PartnerGoals({owner,partners}:{owner:string;partners:Partner[]}) {
  const client=useQueryClient();
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState("");
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  const goals=useQuery({
    queryKey:["partner-goal-summaries",owner],enabled:open,gcTime:0,retry:false,refetchInterval:open?5000:false,
    queryFn:async({signal})=>{
      const r=await supabase.rpc("list_member_partner_goals",{p_owner:owner}).abortSignal(signal);
      if(r.error)throw r.error;
      return r.data;
    },
  });
  const activePartners=new Set(partners.map(p=>p.partner_id));
  const rows=goals.isSuccess?goals.data.filter(g=>activePartners.has(g.partner_id)):[];
  const outgoing=rows.filter(g=>g.outgoing);
  const incoming=rows.filter(g=>!g.outgoing);
  async function save(partner:string,summary:string|null){
    if(lock.current||!partner)return;
    if(summary!==null&&(!activePartners.has(partner)||!summary.trim()))return;
    lock.current=true;setBusy(true);setMessage("");
    try{
      const r=await supabase.rpc("set_member_partner_goal",{p_owner:owner,p_partner:partner,p_summary:summary?.trim()??null});
      if(r.error)throw r.error;
      await client.cancelQueries({queryKey:["partner-goal-summaries",owner]});
      if(summary===null)client.setQueryData<typeof goals.data>(["partner-goal-summaries",owner],old=>old?.filter(g=>!(g.outgoing&&g.partner_id===partner)));
      await client.invalidateQueries({queryKey:["partner-goal-summaries",owner]});
      setMessage(summary===null?"Shared goal withdrawn.":"Goal summary shared with your selected partner.");
      setDraft("");setSelected("");
    }catch{setMessage("Could not update your shared goal. Retry before relying on the new setting.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <details className="rounded border border-border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Share a fitness goal with a partner</summary>
    {open&&<div className="mt-3 space-y-3">
      <p className="text-sm text-muted-foreground">Write a separate, optional summary for one mutual accountability partner. Nothing is copied from your private fitness goals or progress. Avoid including sensitive information. You can withdraw access later, but a recipient may remember or save what they saw.</p>
      {goals.isPending?<p role="status">Loading shared goals…</p>:goals.isError?<p role="alert">Shared goals unavailable. <button type="button" className="underline" onClick={()=>void goals.refetch()}>Retry shared goals</button></p>:<>
        {partners.length>0&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void save(selected,draft);}}>
          <label className="block text-sm">Choose a mutual partner<select className="field" disabled={busy} value={selected} onChange={e=>{const id=e.currentTarget.value;setSelected(id);setDraft(outgoing.find(g=>g.partner_id===id)?.summary??"");}} required><option value="">Choose partner</option>{partners.map(p=><option key={p.partner_id} value={p.partner_id}>{p.partner_name}</option>)}</select></label>
          <label className="block text-sm">Goal summary to share<textarea className="field" maxLength={300} value={draft} onChange={e=>setDraft(e.target.value)} disabled={busy} required/></label>
          <button className="btn btn-outline" type="submit" disabled={busy||!activePartners.has(selected)||!draft.trim()}>Share goal summary</button>
        </form>}
        {partners.length===0&&<p className="text-sm">A mutually accepted accountability partner is required.</p>}
        <h3 className="font-semibold text-sm">Your shared goals</h3>
        {outgoing.length?outgoing.map(g=><article key={g.partner_id} className="rounded border p-3 text-sm"><p className="font-medium">Shared with {g.partner_name}</p><p className="break-words whitespace-pre-wrap">{g.summary}</p><button type="button" className="btn btn-outline mt-2" disabled={busy} onClick={()=>void save(g.partner_id,null)}>Withdraw shared goal</button></article>):<p className="text-sm">No goals shared by you.</p>}
        <h3 className="font-semibold text-sm">Goals shared with you</h3>
        {incoming.length?incoming.map(g=><article key={g.partner_id} className="rounded border p-3 text-sm"><p className="font-medium">{g.partner_name}</p><p className="break-words whitespace-pre-wrap">{g.summary}</p></article>):<p className="text-sm">No partner goals shared with you.</p>}
      </>}
      {message&&<p role="status" className="text-sm">{message}</p>}
    </div>}
  </details>;
}
