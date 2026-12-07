import type { getFounderHQSnapshot } from "@/lib/founder-hq.functions";
type Report=Awaited<ReturnType<typeof getFounderHQSnapshot>>["marketplaceReceipts"];
const labels={checkout:"Checkout receipts (including token purchases)",private:"Private booking payments",programs:"Native program purchases",memberships:"Creator membership receipts"};
const money=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
export function FounderMarketplaceReceipts({report}:{report:Report}){
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Marketplace receipt reporting">
  <h3 className="font-semibold">Marketplace receipts · last 30 days</h3>
  <p className="text-sm text-muted-foreground">Recorded purchase amounts, current refunds and known processing fees by receipt source. These amounts are not Tryumph revenue, profit, cash flow or trainer obligations.</p>
  {!report?<p role="status">Receipt reporting unavailable. Refresh the overview to retry.</p>:<>
   <p className="text-xs">{new Date(report.from).toLocaleString()} to {new Date(report.until).toLocaleString()} (exclusive).</p>
   <div className="grid gap-3 sm:grid-cols-2">{report.rows.map(row=><article key={row.source} className="rounded border p-3 space-y-2">
    <h4 className="font-semibold">{labels[row.source]}</h4>
    {row.receipts===0?<p>No receipt records in this period.</p>:<dl className="space-y-1 text-sm">
     <div><dt>Recorded receipts</dt><dd>{row.receipts}</dd></div>
     <div><dt>Gross recorded volume</dt><dd className="font-semibold tabular-nums">{money(row.gross)}</dd></div>
     <div><dt>Current refunds against these receipts</dt><dd>{money(row.refunds)}</dd></div>
     <div><dt>Known processing fees</dt><dd>{money(row.knownFees)}{row.missingFees>0?" · incomplete":""}</dd></div>
     {row.missingFees>0&&<div><dt>Receipts with unknown fees</dt><dd>{row.missingFees}</dd></div>}
    </dl>}
   </article>)}</div>
   <p className="text-xs text-muted-foreground">No cross-source total is calculated before receipt reconciliation. Refunds may occur after the reporting period. This report excludes external sales, advertising and unrecorded provider transactions.</p>
  </>}
  <p className="text-xs">Recognized platform revenue, trainer obligations, bank cash flow and profit require reconciled accounting data and are not inferred here.</p>
 </section>;
}
