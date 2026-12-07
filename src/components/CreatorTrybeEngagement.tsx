export function CreatorTrybeEngagement({
  participants,
  comments,
  ballots,
}: {
  participants: number | null;
  comments: number | null;
  ballots: number | null;
}) {
  return (
    <section aria-labelledby="creator-trybe-engagement">
      <h3 id="creator-trybe-engagement" className="mb-3 text-xl font-bold">
        Your trainer Trybe engagement
      </h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { label: "Members who commented or voted", total: participants },
          { label: "Visible member comments", total: comments },
          {
            label: "Current poll ballots last updated in period",
            total: ballots,
          },
        ].map(({ label, total }) => (
          <div className="card p-4" key={label}>
            <p className="text-sm">{label}</p>
            <strong className="text-2xl">
              {total === null ? "Insufficient data" : `At least ${total}`}
            </strong>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Counts use currently visible posts and exclude your own activity. Small
        groups are hidden and published counts are rounded down to tens.
        Reactions are outside this report.
      </p>
    </section>
  );
}
