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
