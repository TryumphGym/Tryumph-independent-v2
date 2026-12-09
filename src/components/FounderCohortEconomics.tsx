import {useState} from "react";

const money=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
const parseMoney=(value:string):number|null=>{
 if(!/^-?\d{1,10}(\.\d{1,2})?$/.test(value.trim()))return null;
 const cents=Math.round(Number(value)*100);
 return Number.isSafeInteger(cents)?cents:null;
};
const parseCount=(value:string):number|null=>{
 if(!/^\d{1,9}$/.test(value.trim()))return null;
 const count=Number(value);
 return Number.isSafeInteger(count)&&count>0?count:null;
};
export function cohortEconomics(input:{amount:string;customers:string;confirmed:boolean;kind:"cac"|"ltv"}):number|null{
 if(!input.confirmed)return null;
 const amount=parseMoney(input.amount),customers=parseCount(input.customers);
 if(amount===null||customers===null)return null;
 if(input.kind==="cac"&&amount<0)return null;
 if(input.kind==="ltv"&&customers<20)return null;
 return Math.round(amount/customers);
}
const sources=["Paid search","Paid social","Paid creator campaign","Other attributable campaign"] as const;

function Calculator({kind}:{kind:"cac"|"ltv"}){
 const [amount,setAmount]=useState("");
 const [customers,setCustomers]=useState("");
 const [source,setSource]=useState("");
 const [from,setFrom]=useState("");
 const [until,setUntil]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [closurePolicy,setClosurePolicy]=useState("");
 const today=new Date().toISOString().slice(0,10);
 const validPeriod=Boolean(from&&until&&from<=until&&until<today);
 const validSource=kind==="ltv"?closurePolicy.trim().length>=10:sources.some(value=>value===source);
 const value=cohortEconomics({amount,customers,confirmed:confirmed&&validPeriod&&validSource,kind});
 const label=kind==="cac"?"Customer acquisition cost":"Historical customer lifetime value";
 const clear=()=>{setAmount("");setCustomers("");setSource("");setFrom("");setUntil("");setClosurePolicy("");setConfirmed(false);};
 return <section className="rounded border p-3 space-y-3" aria-label={label}>
  <h4 className="font-semibold">{label}</h4>
  <p className="text-xs text-muted-foreground">{kind==="cac"?"Use reconciled acquisition spend and independently attributed new paying customers for the same channel and completed period. Voluntary signup answers are not attribution.":"Use an independently reconciled cohort of at least 20 paying customers whose entire customer lifetimes have ended under your documented closure policy. Include every paying customer in the cohort, from first purchase through final recognized revenue and adjustments. Enter total retained Tryumph revenue after applicable refunds, reversals, fees and trainer obligations. Do not enter gross marketplace receipts. A calendar period ending does not mean customers have finished their lifetimes. This is historical realized lifetime revenue per customer, not forecast lifetime value or profit."}</p>
  {kind==="cac"&&<label className="block">Acquisition channel<select className="field" value={source} onChange={e=>{setSource(e.target.value);setConfirmed(false);}}><option value="">Choose measured channel</option>{sources.map(s=><option key={s}>{s}</option>)}</select></label>}
  <div className="grid gap-3 sm:grid-cols-2">
   <label>{kind==="cac"?"Period start (UTC)":"Cohort measurement start (UTC)"}<input type="date" className="field" value={from} max={today} onChange={e=>{setFrom(e.target.value);setConfirmed(false);}}/></label>
   <label>{kind==="cac"?"Period end (UTC, inclusive)":"Closed cohort end (UTC, inclusive)"}<input type="date" className="field" value={until} max={today} onChange={e=>{setUntil(e.target.value);setConfirmed(false);}}/></label>
   <label>{kind==="cac"?"Reconciled acquisition spend (USD)":"Reconciled retained platform revenue (USD)"}<input type="text" inputMode="decimal" className="field" value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false);}}/></label>
   <label>{kind==="cac"?"Attributed new paying customers":"All paying customers in closed cohort"}<input type="text" inputMode="numeric" className="field" value={customers} onChange={e=>{setCustomers(e.target.value);setConfirmed(false);}}/></label>
  </div>
  {kind==="ltv"&&<label className="block text-sm">Documented customer lifetime closure policy (no customer identifiers)<textarea className="field" value={closurePolicy} maxLength={1000} onChange={e=>{setClosurePolicy(e.target.value);setConfirmed(false);}}/></label>}
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>{kind==="cac"?"I reconciled the costs and independently verified customer attribution for this same completed period and channel.":"I verified under our documented closure policy that every customer lifetime in the cohort has ended, all paying customers and their complete lifetime revenue are included, and all adjustments have been reconciled."}</span></label>
  <p role="status" className="font-semibold">{value===null?"Unavailable — complete and confirm valid reconciled inputs":money(value)+(kind==="ltv"?" realized lifetime revenue per paying customer":" per paying customer")}</p>
  {confirmed&&value===null&&<p role="alert" className="text-sm">Use a completed date range, valid USD amount and positive whole customer count{kind==="ltv"?" of at least 20, and document the lifetime closure policy":", and select a measured channel"}.</p>}
  <button type="button" className="btn btn-outline" onClick={clear}>Clear {kind==="cac"?"acquisition":"cohort"} inputs</button>
 </section>;
}

/** Only mounted after the owner-authorized Founder HQ snapshot has succeeded.
 * Local, ephemeral aggregate inputs; no network, storage, attribution or payment writes. */
export function FounderCohortEconomics(){
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Manual cohort economics">
  <h3 className="font-semibold">Manual cohort economics</h3>
  <p className="text-sm text-muted-foreground">Optional founder calculations from your own independently reconciled aggregate records. Inputs are not saved or transmitted, and results do not become verified dashboard metrics. Never enter customer identifiers.</p>
  <Calculator kind="cac"/><Calculator kind="ltv"/>
 </section>;
}
