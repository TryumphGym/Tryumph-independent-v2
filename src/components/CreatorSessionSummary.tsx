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

export function CreatorSessionSummary({
  summary,
  failed,
}: {
  summary: SessionSummary | null;
  failed: boolean;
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
