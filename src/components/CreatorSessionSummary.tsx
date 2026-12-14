export type SessionSummary = {
  liveRegistrations: number;
  liveAttendances: number;
  liveClassesCancelled: number;
  repeatLiveAttendees: number | null;
  repeatPrivateClients?: number | null;
  privateBooked: number;
  privateDelivered: number;
  privateCancelled: number;
  privateRefunded: number;
};

export type SessionComparison={current:SessionSummary;previous:SessionSummary;previousStart:string;previousEnd:string};

export function CreatorSessionSummary({
  summary,
  failed,
  previous=null,
  previousRange="",
}: {
  summary: SessionSummary | null;
  failed: boolean;
  previous?: SessionSummary | null;
  previousRange?: string;
}) {
  const counts = summary
    ? [
        ["Recorded live registrations", summary.liveRegistrations],
        ["Verified live attendances", summary.liveAttendances],
        ["Cancelled live classes", summary.liveClassesCancelled],
        [
          "Repeat live attendees",
          summary.repeatLiveAttendees === null
            ? "Insufficient data"
            : `At least ${summary.repeatLiveAttendees}`,
        ],
        ["Repeat private clients", summary.repeatPrivateClients == null ? "Insufficient data" : `At least ${summary.repeatPrivateClients}`],
        ["Current private bookings", summary.privateBooked],
        ["Verified private deliveries", summary.privateDelivered],
        ["Private bookings marked cancelled", summary.privateCancelled],
        ["Private bookings marked refunded", summary.privateRefunded],
      ]
    : [];

  return (
    <section aria-labelledby="creator-session-summary">
      <h3 id="creator-session-summary" className="mb-3 text-xl font-bold">
        Attendance and bookings
      </h3>
      {summary ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {counts.map(([label, value]) => (
              <div className="card p-4" key={label}>
                <p className="text-sm">{label}</p>
                <strong className="text-2xl">{value}</strong>
              </div>
            ))}
          </div>
          {previous&&<details className="card p-4 mt-3">
            <summary className="cursor-pointer font-semibold">Compare with the preceding reporting period</summary>
            <p className="mt-2 text-sm text-muted-foreground">Previous period: {previousRange}. Same elapsed duration as your selection. Counts reflect current record state for the scheduled dates, not an immutable cancellation history.</p>
            <div className="overflow-x-auto mt-3" role="region" aria-label="Attendance and booking period comparison" tabIndex={0}><table className="w-full text-sm"><thead><tr><th scope="col" className="text-left">Metric</th><th scope="col">Current</th><th scope="col">Previous</th><th scope="col">Change</th></tr></thead>
            <tbody>{([
              ["Live registrations","liveRegistrations"],["Live attendances","liveAttendances"],
              ["Cancelled live classes","liveClassesCancelled"],["Private bookings","privateBooked"],
              ["Private deliveries","privateDelivered"],["Cancelled private bookings","privateCancelled"],
              ["Refunded private bookings","privateRefunded"]
            ] as const).map(([name,key])=>{const delta=summary[key]-previous[key];return <tr key={key} className="border-t"><th scope="row" className="text-left py-2">{name}</th><td className="text-center">{summary[key]}</td><td className="text-center">{previous[key]}</td><td className="text-center">{delta>0?"+":""}{delta}</td></tr>;})}</tbody></table></div>
          </details>}
          <p className="mt-2 text-sm text-muted-foreground">
            Reports use the scheduled date and current status. Live
            registrations include entries recorded at admission and exclude
            cancelled classes. Withdrawn reservations can disappear from the
            records. Repeat attendance counts different classes and is grouped
            in tens for privacy. Repeat private clients have verified deliveries at two or more distinct scheduled times during the period, with the same privacy threshold.
          </p>
        </>
      ) : (
        <p role={failed ? "alert" : "status"}>
          {failed
            ? "Attendance and booking totals are unavailable."
            : "Loading attendance and bookings…"}
        </p>
      )}
    </section>
  );
}
