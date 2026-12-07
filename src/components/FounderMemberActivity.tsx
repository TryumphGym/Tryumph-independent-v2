import type { getFounderHQSnapshot } from "@/lib/founder-hq.functions";

type MemberActivity = Awaited<
  ReturnType<typeof getFounderHQSnapshot>
>["memberActivity"];

const rate = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function FounderMemberActivity({
  activity,
}: {
  activity: MemberActivity;
}) {
  return (
    <section
      className="space-y-3 rounded-lg border p-4"
      aria-labelledby="founder-member-activity"
    >
      <h3 id="founder-member-activity" className="font-semibold">
        Member activity
      </h3>
      {activity ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(
              [
                ["Registered members", activity.registeredMembers],
                ["Active today", activity.dailyActiveMembers],
                ["Active in 7 days", activity.weeklyActiveMembers],
                ["Active in 30 days", activity.monthlyActiveMembers],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-secondary p-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-xl font-bold tabular-nums">
                  {value.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            This counts current member profiles and distinct signed-in visits
            recorded in UTC, including today. Trainer and administrator accounts
            are excluded.
          </p>
          <div>
            <h4 className="font-medium">
              Signup cohort · {activity.cohortStart} to {activity.cohortEnd} UTC
            </h4>
            {activity.cohort ? (
              <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt>Visited in first week</dt>
                  <dd className="font-semibold">
                    {rate.format(
                      activity.cohort.activated / activity.cohort.signups,
                    )}{" "}
                    ({activity.cohort.activated} of {activity.cohort.signups}{" "}
                    signups)
                  </dd>
                </div>
                <div>
                  <dt>Returned in second week</dt>
                  <dd className="font-semibold">
                    {activity.cohort.returned === null ? (
                      "Requires at least 10 first-week visitors"
                    ) : (
                      <>
                        {rate.format(
                          activity.cohort.returned / activity.cohort.activated,
                        )}{" "}
                        ({activity.cohort.returned} of{" "}
                        {activity.cohort.activated} first-week visitors)
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Cohort results require at least 10 signups.
              </p>
            )}
          </div>
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Member activity could not be verified. Use Refresh to try again.
        </p>
      )}
    </section>
  );
}
