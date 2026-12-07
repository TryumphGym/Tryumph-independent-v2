export type MembershipGrowth={startingMembers:number|null;endingMembers:number|null;firstRetainedPayers:number|null;coverageGained:number|null;coverageLost:number|null};
export function CreatorMembershipGrowth({report,failed}:{report:MembershipGrowth|null;failed:boolean}){
 return <section className="space-y-3" aria-label="Paid membership growth">
  <h3 className="text-xl font-bold">Paid membership growth</h3>
  {!report?<p role={failed?"alert":"status"}>{failed?"Membership growth unavailable. Retry the report.":"Loading membership growth…"}</p>:<>
   <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {([["Paid coverage at start",report.startingMembers],["Paid coverage at end",report.endingMembers],["First retained payment in period",report.firstRetainedPayers],["Members gaining coverage",report.coverageGained],["Members losing coverage",report.coverageLost]] as const).map(([label,value])=><div className="card p-4" key={label}><dt className="text-sm">{label}</dt><dd className="text-2xl font-semibold">{value===null?"Insufficient data":"At least "+value.toLocaleString()}</dd></div>)}
   </dl>
   <p className="text-xs text-muted-foreground">Distinct members with retained, fulfillable paid receipts, excluding pending refunds, refunds and open or lost disputes. Coverage gained includes returning members. First retained payment is not necessarily the first historical purchase. Current receipt state can revise past periods. Small groups are hidden; counts round down to tens. Do not subtract rounded totals to infer exact growth.</p>
  </>}
 </section>;
}
export function CreatorMembershipMetrics({
  renewals,
  coverageLoss,
}: {
  renewals: number | null;
  coverageLoss: number | null;
}) {
  return (
    <section aria-labelledby="creator-membership-metrics">
      <h3 id="creator-membership-metrics" className="mb-3 text-xl font-bold">
        Membership renewals and churn
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <p className="text-sm">Paid membership renewals</p>
          <strong className="text-2xl">
            {renewals === null ? "Insufficient data" : `At least ${renewals}`}
          </strong>
        </div>
        <div className="card p-4">
          <p className="text-sm">
            Starting paid members without coverage at period end
          </p>
          <strong className="text-2xl">
            {coverageLoss === null
              ? "Insufficient data"
              : coverageLoss === 0
                ? "Below 10%"
                : `At least ${coverageLoss}%`}
          </strong>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Renewals count paid periods that follow a paid period on the same
        subscription. Churn compares valid paid coverage at the start and end of
        the selected period, through today. Small groups are hidden and
        displayed figures are rounded down to tens.
      </p>
    </section>
  );
}
