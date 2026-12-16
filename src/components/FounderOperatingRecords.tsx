import {useId,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useUserId} from "@/lib/community";
import {readFounderOperatingRecords,saveFounderCost,removeFounderCost,saveFounderProviderObservation} from "@/lib/founder-operating-records.functions";
const providers=["Supabase","Cloudflare","Bunny.net","LiveKit","Stripe","Resend","AdSense","Other"] as const;
const units=["","minutes","GB","requests","emails","USD","other"] as const;
type Provider=typeof providers[number];
type Unit=typeof units[number];
const money=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
const dollars=(s:string)=>s.trim()&&/^\d+(\.\d{1,2})?$/.test(s.trim())?Math.round(Number(s)*100):NaN;
type CostCategory="hosting"|"operating";
type CostBasis="reported"|"estimate";
// A positive sum proves there is an entry. A zero sum does not, especially
// when the snapshot contains only the newest 100 records.
export function describeOperatingCostTotal(
 total:number,category:CostCategory,basis:CostBasis,basisCount:number,
 costCount:number,costs:readonly {category:CostCategory;basis:CostBasis}[],
){
 if(total>0||costs.some(row=>row.category===category&&row.basis===basis))return money(total);
 if(basisCount===0||costs.length===costCount)return "No entries";
 return "Zero recorded sum · entry count unavailable";
}
export function FounderOperatingRecords(){
 const owner=useUserId();
 return owner?<Records key={owner} owner={owner}/>:null;
}
function Records({owner}:{owner:string}){
 const formGroup=useId();
 const [open,setOpen]=useState(false);
 const [month,setMonth]=useState(()=>new Date().toISOString().slice(0,7));
 const [category,setCategory]=useState<"hosting"|"operating">("hosting");
 const [basis,setBasis]=useState<"reported"|"estimate">("reported");
 const [label,setLabel]=useState("");
 const [amount,setAmount]=useState("");
 const [provider,setProvider]=useState<Provider>("Supabase");
 const [observed,setObserved]=useState(()=>new Date().toISOString().slice(0,10));
 const [usage,setUsage]=useState("");
 const [limit,setLimit]=useState("");
 const [unit,setUnit]=useState<Unit>("");
 const [credit,setCredit]=useState("");
 const [expiry,setExpiry]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState(false);
 const [refreshRequired,setRefreshRequired]=useState(false);
 const lock=useRef(false);
 const retry=useRef<{fingerprint:string;id:string}|null>(null);
 const q=useQuery({queryKey:["founder-operating-records",owner,month],enabled:open&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month),gcTime:0,retry:false,queryFn:({signal})=>readFounderOperatingRecords({data:{owner,month},signal})});
 async function change(action:()=>Promise<unknown>,success:string){
  if(lock.current||refreshRequired||!q.isSuccess||q.isFetching)return;
  lock.current=true;setBusy(true);setNotice("");setError(false);
  try{
   await action();
   const refreshed=await q.refetch();
   if(refreshed.isError)throw refreshed.error;
   setNotice(success);
  }catch{
   setRefreshRequired(true);setError(true);
   setNotice("Unable to confirm the current records. Refresh before retrying.");
  }
  finally{lock.current=false;setBusy(false);}
 }
 async function refresh(){
  const result=await q.refetch();
  if(result.isSuccess){setRefreshRequired(false);setNotice("");}
 }
 const saveCost=()=>{if(lock.current||refreshRequired)return;const cents=dollars(amount);if(!label.trim()||!Number.isSafeInteger(cents)||cents<0||cents>100000000){setError(true);setNotice("Enter a description and a valid USD amount.");return;}
  if(basis==="reported"&&month>new Date().toISOString().slice(0,7)){setError(true);setNotice("Invoice-reported costs cannot be dated in a future month. Use an estimate instead.");return;}
  const fingerprint=JSON.stringify([month,category,basis,label.trim(),cents]);
  const pending=retry.current?.fingerprint===fingerprint?retry.current:{fingerprint,id:crypto.randomUUID()};
  retry.current=pending;
  void change(async()=>{await saveFounderCost({data:{owner,id:pending.id,month,category,basis,label,cents}});retry.current=null;setLabel("");setAmount("");},"Manual cost saved.");
 };
 const saveProvider=()=>{if(lock.current||refreshRequired)return;const u=usage.trim()?Number(usage):null,l=limit.trim()?Number(limit):null,c=credit.trim()?dollars(credit):null;
  if((u===null&&c===null)||(u!==null&&(!Number.isFinite(u)||u<0||!unit))||(u===null&&(l!==null||unit!==""))||(l!==null&&(!Number.isFinite(l)||l<=0))||(c!==null&&(!Number.isSafeInteger(c)||c<0))||(expiry&&c===null)){setError(true);setNotice("Enter usage with matching units, a credit balance, or both. An expiration requires a credit balance.");return;}
  void change(()=>saveFounderProviderObservation({data:{owner,provider,observed,amount:u,limit:l,unit,credit:c,expiry:expiry||null}}),"Manual provider observation saved.");
 };
 return <details className="min-w-0 rounded-lg border p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Operating costs, provider usage and startup credits</summary>
  {open&&<div className="mt-3 space-y-4">
   <p className="text-sm text-muted-foreground">Founder-entered records only. Invoice-reported costs are not independently verified. Estimates are separate. This register does not move money, consume credits or calculate profit or cash flow.</p>
   <label className="block">Cost reporting month<input type="month" className="field min-w-0" value={month} disabled={busy||refreshRequired} onChange={e=>setMonth(e.currentTarget.value)}/></label>
   {!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)?<p role="status">Choose a valid reporting month.</p>:q.isPending&&<p role="status">Loading manual operating records…</p>}
   {q.isError&&<p role="alert">Operating records unavailable. <button type="button" className="underline" disabled={q.isFetching} onClick={()=>void refresh()}>Retry operating records</button></p>}
   {notice&&<p role={error?"alert":"status"}>{notice}</p>}
   {refreshRequired&&!q.isError&&<button type="button" className="btn btn-outline" disabled={q.isFetching}
     onClick={()=>void refresh()}>Refresh operating records</button>}
   {q.isSuccess&&<>
    <dl className="grid gap-2 sm:grid-cols-2">{([
      ["Invoice-reported hosting",q.data.totals.reportedHosting,"hosting","reported",q.data.totals.reportedCount],
      ["Invoice-reported operating",q.data.totals.reportedOperating,"operating","reported",q.data.totals.reportedCount],
      ["Estimated hosting",q.data.totals.estimatedHosting,"hosting","estimate",q.data.totals.estimateCount],
      ["Estimated operating",q.data.totals.estimatedOperating,"operating","estimate",q.data.totals.estimateCount],
    ] as const).map(([name,value,category,basis,count])=><div key={name} className="rounded border p-3"><dt className="text-sm">{name}</dt><dd className="font-semibold">{describeOperatingCostTotal(value,category,basis,count,q.data.costCount,q.data.costs)}</dd></div>)}</dl>
    <p className="text-xs text-muted-foreground">Totals cover entered records only; missing invoices or credits are not assumed to be zero. Estimates may overlap invoice-reported entries and are never added to them.</p>
    <details name={formGroup} className="min-w-0 rounded border p-3">
     <summary className="cursor-pointer font-semibold">Record a cost</summary>
     <form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();saveCost();}}>
     <fieldset disabled={busy||refreshRequired||q.isFetching} className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label>Category<select className="field min-w-0" value={category} onChange={e=>setCategory(e.target.value as typeof category)}><option value="hosting">Hosting / infrastructure</option><option value="operating">Other operating expense</option></select></label>
      <label>Basis<select className="field min-w-0" value={basis} onChange={e=>setBasis(e.target.value as typeof basis)}><option value="reported">Invoice-reported (manual)</option><option value="estimate">Estimate / forecast</option></select></label>
      <label>Description<input className="field min-w-0" required maxLength={100} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Provider or expense name"/></label>
      <label>USD amount<input className="field min-w-0" required type="number" min="0" max="1000000" step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <button type="submit" className="btn btn-outline">Save manual cost</button>
     </fieldset>
     </form>
    </details>
    {q.data.costCount===0?<p>No costs recorded for this month.</p>:<ul className="space-y-2">{q.data.costs.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2"><span className="min-w-0 break-words [overflow-wrap:anywhere]">{row.label} · {row.category} · {row.basis==="reported"?"Invoice-reported":"Estimate"} · {money(row.cents)}</span><button type="button" className="btn btn-outline" disabled={busy||refreshRequired||q.isFetching} aria-label={"Remove "+row.label} onClick={()=>{if(window.confirm("Remove this manual cost record? This does not affect any payment."))void change(()=>removeFounderCost({data:{owner,id:row.id}}),"Manual record removed.");}}>Remove</button></li>)}</ul>}
    {q.data.costCount>100&&<p>Showing newest 100 of {q.data.costCount} costs; totals include all entries.</p>}
    <h3 className="font-semibold">Latest manual provider observations</h3>
    {q.data.providers.length===0?<p>Provider usage and credits unavailable until manually recorded.</p>:<ul className="space-y-2">{q.data.providers.map(p=><li key={p.provider} className="rounded border p-3 space-y-1">
     <strong>{p.provider}</strong><p className="text-sm">Observed {p.observed_on} · manually entered</p>
     <p>{p.usage_amount===null?"Usage unavailable":p.usage_amount+" "+p.usage_unit+(p.usage_limit===null?" · limit unknown":" of "+p.usage_limit)}</p>
     {p.usage_amount!==null&&p.usage_limit!==null&&p.usage_amount>=p.usage_limit*.8&&<p role="status">Recorded usage is at least 80% of the entered limit. Confirm the provider dashboard.</p>}
     <p>{p.credit_cents===null?"Credit balance unavailable":money(p.credit_cents)+" recorded credit balance"}</p>
     {p.credit_expires&&<p>Recorded expiration: {p.credit_expires}{p.credit_expires<new Date().toISOString().slice(0,10)?" · expired date; verify current balance":""}</p>}
    </li>)}</ul>}
    <details name={formGroup} className="min-w-0 rounded border p-3">
     <summary className="cursor-pointer font-semibold">Record or replace a provider observation</summary>
     <form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();saveProvider();}}>
     <p className="text-xs text-muted-foreground">Use matching usage and limit units and periods from the provider dashboard. Omit unknown fields. Saving replaces the current observation for that provider.</p>
     <fieldset disabled={busy||refreshRequired||q.isFetching} className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label>Provider<select className="field min-w-0" value={provider} onChange={e=>setProvider(e.target.value as Provider)}>{providers.map(p=><option key={p}>{p}</option>)}</select></label>
      <label>Observed date<input className="field min-w-0" type="date" required max={new Date().toISOString().slice(0,10)} value={observed} onChange={e=>setObserved(e.target.value)}/></label>
      <label>Usage (optional)<input className="field min-w-0" type="number" min="0" step="any" value={usage} onChange={e=>setUsage(e.target.value)}/></label>
      <label>Usage unit<select className="field min-w-0" value={unit} onChange={e=>setUnit(e.target.value as Unit)}>{units.map(u=><option key={u} value={u}>{u||"Unknown"}</option>)}</select></label>
      <label>Matching usage limit (optional)<input className="field min-w-0" type="number" min="0.000001" step="any" value={limit} onChange={e=>setLimit(e.target.value)}/></label>
      <label>Remaining credit (USD, optional)<input className="field min-w-0" type="number" min="0" max="1000000" step=".01" value={credit} onChange={e=>setCredit(e.target.value)}/></label>
      <label>Credit expiration (optional)<input className="field min-w-0" type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label>
      <button type="submit" className="btn btn-outline">Save provider observation</button>
     </fieldset>
     </form>
    </details>
   </>}
  </div>}
 </details>;
}
