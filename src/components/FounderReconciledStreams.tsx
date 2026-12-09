import {useState} from "react";

const categories=[
 ["live","Live class drop-ins",true],
 ["private","Private training",true],
 ["programs","Programs",true],
 ["memberships","Trainer memberships",true],
 ["ads","Recognized advertising",false],
 ["spotlight","Spotlight promotions",false],
 ["other","Other recognized platform revenue",false],
] as const;
type Category=typeof categories[number][0];
type Input={gross:string;revenue:string;obligations:string;expense:string};
type Inputs=Record<Category,Input>;
const blank=():Inputs=>Object.fromEntries(categories.map(([key])=>[key,{gross:"",revenue:"",obligations:"",expense:""}])) as Inputs;
const money=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
function parseCents(value:string,negative=false):number|null{
 if(!/^-?\d{1,10}(\.\d{1,2})?$/.test(value.trim()))return null;
 const n=Math.round(Number(value)*100);
 return Number.isSafeInteger(n)&&(negative||n>=0)?n:null;
}
export function reconcileStreams(inputs:Inputs,confirmed:boolean){
 if(!confirmed)return null;
 const rows=categories.map(([key,label,marketplace])=>{
  const entry=inputs[key];
  const gross=marketplace?parseCents(entry.gross):0;
  const revenue=parseCents(entry.revenue,true);
  const obligations=parseCents(entry.obligations);
  const expense=parseCents(entry.expense);
  if(gross===null||revenue===null||obligations===null||expense===null)return null;
  return {key,label,marketplace,gross,revenue,obligations,expense,contribution:revenue-expense};
 });
 if(rows.some(row=>row===null))return null;
 const valid=rows.filter(row=>row!==null);
 const totals=valid.reduce((sum,row)=>({
  gross:sum.gross+row.gross,revenue:sum.revenue+row.revenue,
  obligations:sum.obligations+row.obligations,expense:sum.expense+row.expense,
  contribution:sum.contribution+row.contribution,
 }),{gross:0,revenue:0,obligations:0,expense:0,contribution:0});
 if(!Object.values(totals).every(Number.isSafeInteger))return null;
 return {rows:valid,totals};
}
export function FounderReconciledStreams(){
 const [open,setOpen]=useState(false);
 const [from,setFrom]=useState("");
 const [until,setUntil]=useState("");
 const [inputs,setInputs]=useState<Inputs>(blank);
 const [confirmed,setConfirmed]=useState(false);
 const today=new Date().toISOString().slice(0,10);
 const periodValid=Boolean(from&&until&&from<=until&&until<today);
 const report=reconcileStreams(inputs,confirmed&&periodValid);
 function edit(key:Category,field:keyof Input,value:string){
  setInputs(current=>({...current,[key]:{...current[key],[field]:value}}));
  setConfirmed(false);
 }
 function reset(){setInputs(blank());setFrom("");setUntil("");setConfirmed(false);}
 function exportReport(){
  if(!report)return;
  const payload={basis:"Founder-entered reconciled recognized revenue; not independently verified by Tryumph",currency:"USD",from,until,periodEndInclusive:true,unit:"cents",contributionBasis:"Operating profit after all direct and allocated operating expenses; before tax and non-operating items",...report};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download="tryumph-reconciled-streams-"+from+"-"+until+".json";
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  URL.revokeObjectURL(url);
 }
 return <details className="rounded-lg border p-4" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Reconciled financial report by revenue stream</summary>
  {open&&<section className="mt-3 space-y-4" aria-label="Manual reconciled financial report">
   <p className="text-sm text-muted-foreground">Manual founder-entered actuals from independently reconciled records. No provider verification, payment action, automatic revenue recognition or storage. Do not enter customer identifiers. This report is separate from automated receipt summaries and estimates.</p>
   <p className="text-sm">Use the same completed reporting period and recognized revenue basis. Enter 0 only for confirmed zero amounts. Marketplace volume counts actual member purchases once, before refunds, excluding unused token purchases, external sales and advertising. Recognized platform revenue is the amount belonging to Tryumph after applicable trainer shares, refunds and processing fees under the approved accounting basis. Trainer obligations are unpaid earned balances at period end, not another deduction from recognized revenue. Expenses must include all direct and allocated operating expenses for the stream, including its share of common costs, but exclude amounts already deducted from revenue. Do not count expenses twice across streams.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label>Reporting start (UTC)<input className="field" type="date" value={from} max={today} onChange={e=>{setFrom(e.target.value);setConfirmed(false);}}/></label>
    <label>Reporting end (UTC, inclusive)<input className="field" type="date" value={until} max={today} onChange={e=>{setUntil(e.target.value);setConfirmed(false);}}/></label>
   </div>
   {categories.map(([key,label,marketplace])=><fieldset key={key} className="rounded border p-3 grid gap-2 sm:grid-cols-2">
    <legend className="font-semibold px-1">{label}</legend>
    {marketplace&&<label>Gross member purchase volume (USD)<input inputMode="decimal" className="field" value={inputs[key].gross} onChange={e=>edit(key,"gross",e.target.value)}/></label>}
    <label>Recognized Tryumph revenue (USD)<input inputMode="decimal" className="field" value={inputs[key].revenue} onChange={e=>edit(key,"revenue",e.target.value)}/></label>
    <label>Unpaid trainer obligations at period end (USD)<input inputMode="decimal" className="field" value={inputs[key].obligations} onChange={e=>edit(key,"obligations",e.target.value)}/></label>
    <label>Direct and allocated expenses not already deducted (USD)<input inputMode="decimal" className="field" value={inputs[key].expense} onChange={e=>edit(key,"expense",e.target.value)}/></label>
   </fieldset>)}
   <label className="flex gap-2 items-start"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I reconciled every category for this period, excluded duplicates and unearned funds, allocated all operating expenses once, and confirmed all zero amounts.</span></label>
   {!report?<p role="status">Unavailable — all category amounts, a completed period and reconciliation confirmation are required.</p>:<>
    <dl className="grid gap-2 sm:grid-cols-2" aria-label="Reconciled financial totals">
     {([["Gross marketplace transaction volume",report.totals.gross],["Actual platform revenue · manual reconciled",report.totals.revenue],["Trainer obligations at period end",report.totals.obligations],["Allocated expenses",report.totals.expense],["Stream operating profit · manual reconciled",report.totals.contribution]] as const).map(([label,value])=><div className="rounded border p-3" key={label}><dt className="text-sm">{label}</dt><dd className="font-semibold tabular-nums">{money(value)}</dd></div>)}
    </dl>
    <h4 className="font-semibold">Revenue and profitability by product category</h4>
    <ul className="space-y-2">{report.rows.map(row=><li key={row.key} className="rounded border p-3"><strong>{row.label}</strong><dl className="grid gap-2 sm:grid-cols-2 text-sm"><div><dt>Recognized platform revenue</dt><dd>{money(row.revenue)}</dd></div><div><dt>Unpaid obligations</dt><dd>{money(row.obligations)}</dd></div><div><dt>Allocated expenses</dt><dd>{money(row.expense)}</dd></div><div><dt>Operating profit after allocated expenses</dt><dd>{money(row.contribution)}</dd></div></dl></li>)}</ul>
    <p className="text-xs text-muted-foreground">Stream operating profit is calculated as recognized platform revenue less all attributed and allocated operating expenses. It is a founder-entered management measure, not independently verified net income or cash flow. If any operating expenses cannot be allocated, do not confirm the report. Taxes, non-operating items and timing differences may change net income and cash flow.</p>
    <button type="button" className="btn btn-outline" onClick={exportReport}>Export reconciled report (JSON)</button>
   </>}
   <button type="button" className="btn btn-ghost" onClick={reset}>Clear financial inputs</button>
  </section>}
 </details>;
}
