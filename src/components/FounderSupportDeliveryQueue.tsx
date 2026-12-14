import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useUserId} from "@/lib/community";
import {readFounderSupportDeliveryQueue} from "@/lib/founder-support-queue.functions";
import type {z} from "zod";
import type {supportQueueScope} from "@/lib/support-delivery-queue";
type Scope=z.infer<typeof supportQueueScope>;
const scopes:Record<Scope,string>={urgent:"Safety and payment requests",all:"All unconfirmed requests",failed:"Failed delivery",stale:"Expired processing lease"};
export function FounderSupportDeliveryQueue(){
 const owner=useUserId();
 return owner?<Queue key={owner} owner={owner}/>:null;
}
function Queue({owner}:{owner:string}){
 const [open,setOpen]=useState(false);
 const [scope,setScope]=useState<Scope>("urgent");
 const query=useQuery({queryKey:["founder-support-delivery-queue",owner,scope],enabled:open,retry:false,gcTime:0,queryFn:({signal})=>readFounderSupportDeliveryQueue({data:{owner,scope},signal})});
 return <details className="rounded border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Investigate individual delivery requests</summary>
  {open&&<section className="mt-3 space-y-3" aria-label="Support delivery investigation">
   <p className="text-sm text-muted-foreground">Safety requests come first, followed by payment requests. Within each priority, the oldest request comes first. Delivery status is not case resolution, and a provider receipt does not establish inbox delivery. Only request metadata is shown; no message, email address or private account record is retrieved.</p>
   <label className="block text-sm">Delivery queue filter<select className="field" value={scope} onChange={e=>setScope(e.target.value as Scope)}>{Object.entries(scopes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <button type="button" className="btn btn-outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh delivery queue</button>
   {query.isPending&&<p role="status">Checking delivery requests…</p>}
   {query.isError&&<p role="alert">Delivery queue unavailable. Refresh to retry.</p>}
   {query.isSuccess&&<>
    <p role="status">{query.data.rows.length} displayed request(s). Checked {new Date(query.data.checkedAt).toLocaleString()}.</p>
    {!query.data.rows.length?<p>No unconfirmed requests in this filtered queue.</p>:<ol className="space-y-2">{query.data.rows.map(row=><li className="rounded border p-3 space-y-1 min-w-0" key={row.reference}>
     <h4 className="font-semibold">{row.topic}{row.urgent?" · Priority":""}</h4>
     <p className="text-sm">{row.status==="failed"?"Delivery unconfirmed after failure":row.stale?"Processing lease expired":"Processing lease active"} · Attempts: {row.attempts}</p>
     <p className="text-xs">Created: {new Date(row.createdAt).toLocaleString()} · Lease: {new Date(row.leaseUntil).toLocaleString()}</p>
     <p className="text-xs break-all">Request reference: {row.reference}</p>
    </li>)}</ol>}
    {query.data.truncated&&<p className="text-sm">More than 50 matching requests exist. This is not the complete queue.</p>}
   </>}
   <p className="text-xs text-muted-foreground">Use the request reference to investigate existing provider and application records. This panel cannot retry email, change delivery state, issue a refund, or mark a support case resolved.</p>
  </section>}
 </details>;
}
