import type { getFounderHQSnapshot } from "@/lib/founder-hq.functions";
type Report=Awaited<ReturnType<typeof getFounderHQSnapshot>>["marketplaceReceipts"];
const labels={checkout:"Token purchase receipts",live_checkout:"Direct live checkout receipts",legacy_booking:"Legacy booking checkout receipts",recognized_ads:"Verified ad settlement records",private:"Private booking payments",programs:"Native program purchases",memberships:"Creator membership receipts"};
const money=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
type ReceiptRow=NonNullable<Report>["rows"][number];
/** Source-specific subtotal only; never an accounting revenue or cash flow figure. */
export function recordedReceiptSubtotal(row:ReceiptRow):number|null{
 if(row.receipts<=0||row.missingFees!==0||row.source==="recognized_ads")return null;
 if(![row.gross,row.refunds,row.knownFees].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 if(row.refunds>row.gross)return null;
 const remainder=row.gross-row.refunds-row.knownFees;
 return Number.isSafeInteger(remainder)?remainder:null;
}
export function FounderMarketplaceReceipts({report}:{report:Report}){
 const feesComplete=report!==null&&report.rows.every(row=>row.missingFees===0);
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
     <div><dt>Current refunds against these receipts</dt><dd>{row.source==="recognized_ads"?"Not tracked by this source":money(row.refunds)}</dd></div>
     <div><dt>Known processing fees</dt><dd>{money(row.knownFees)}{row.missingFees>0?" · incomplete":""}</dd></div>
     {row.missingFees>0&&<div><dt>Receipts with unknown fees</dt><dd>{row.missingFees}</dd></div>}
     <div><dt>Recorded subtotal after refunds and processing fees</dt><dd>{recordedReceiptSubtotal(row)===null?"Unavailable — incomplete source evidence":money(recordedReceiptSubtotal(row)!)}</dd></div>

    </dl>}
   </article>)}</div>
   <p className="text-xs text-muted-foreground">Subtotals exclude trainer obligations, operating expenses and other untracked adjustments. Negative subtotals are possible when fees are retained after a refund. No cross-source total is calculated before receipt reconciliation. Refunds may occur after the reporting period. This report excludes external sales, unrecorded provider transactions and any ad revenue not present in verified settlement records. Token purchases are not earned live-class revenue.</p>
  </>}
  <section aria-label="Accounting measures" className="space-y-2 border-t pt-3">
   <h4 className="font-semibold">Accounting measures</h4>
   <dl className="grid gap-2 sm:grid-cols-2">{([["Recorded transaction and ad processing fees",report?(feesComplete?"Recorded source fees shown above; completeness not reconciled":"Some fees unavailable; known source fees shown above"):"Unavailable"],["Actual platform revenue","Not reconciled"],["Trainer obligations","Not reconciled"],["Customer acquisition cost","Unavailable — attributable acquisition and reconciled channel spend required"],["Customer lifetime value","Unavailable — mature cohorts and reconciled net revenue required"],["Profit by revenue stream","Unavailable — revenue and costs not reconciled"],["Accounting profit","Unavailable — recognized revenue less expenses"],["Cash flow","Unavailable — cash receipts less cash disbursements"]] as const).map(([label,status])=><div key={label} className="rounded border p-3"><dt className="font-medium">{label}</dt><dd className="text-sm text-muted-foreground">{status}</dd></div>)}</dl>
   <p className="text-xs">Profit and cash flow are distinct accounting measures. Zero recorded receipts never proves zero revenue, expenses, or bank activity. Voluntary discovery-source responses cannot establish paid acquisition costs; a receipt total is not customer lifetime value. No cross-source total is produced before reconciliation.</p>
  </section>
 </section>;
}
