export type ContentOutcomes={
 reportedWatchMinutes:number|null;nearEndPercent:number|null;
 paidProgramOrders:number;fullyRefundedOrders:number;partlyRefundedOrders:number;flaggedOrders:number;retainedPaidOrders:number;
};
export function CreatorContentOutcomes({report,failed}:{report:ContentOutcomes|null;failed:boolean}){
 return <section className="card p-4 space-y-3" aria-label="Workout viewing and program sales">
  <h3 className="text-lg font-semibold">Workout viewing and program sales</h3>
  {!report?<p role={failed?"alert":"status"}>{failed?"Content outcomes unavailable. Retry the report.":"Loading content outcomes…"}</p>:<>
   <dl className="grid gap-3 sm:grid-cols-2">
    {([
     ["Reported watch minutes (rounded)",report.reportedWatchMinutes===null?"Insufficient data":report.reportedWatchMinutes.toLocaleString()],
     ["Sessions reaching 90% of video duration",report.nearEndPercent===null?"Insufficient data":"About "+report.nearEndPercent+"%"],
     ["Recorded paid program orders",report.paidProgramOrders],["Fully refunded orders",report.fullyRefundedOrders],
     ["Partially refunded orders",report.partlyRefundedOrders],["Pending refunds or open/lost disputes",report.flaggedOrders],
     ["Remaining paid orders without flagged disputes or pending refunds",report.retainedPaidOrders]
    ] as const).map(([label,value])=><div key={label} className="rounded border p-3"><dt className="text-sm">{label}</dt><dd className="font-semibold text-xl">{value}</dd></div>)}
   </dl>
   <p className="text-xs text-muted-foreground">Viewing measures retained positive playback checkpoints for sessions started in the selected period; at least ten distinct signed-in viewers are required. Minutes round down to tens and near-end percentage to five points. This is reported playback, not verified exercise or exact elapsed watch time.</p>
   <p className="text-xs text-muted-foreground">Program orders use recorded paid dates and current refund/dispute state. Excludes free, external and membership enrollments. Refund and dispute categories can overlap; order counts do not represent revenue, profit or bank deposits.</p>
  </>}
 </section>;
}
