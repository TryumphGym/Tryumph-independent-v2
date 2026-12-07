import { useQuery } from "@tanstack/react-query";
import { MemberAchievementSharing } from "./MemberAchievementSharing";
import { supabase } from "@/integrations/supabase/client";

const badges = [
  [
    "first_step",
    "First Step",
    "Recorded a workout or marked a program activity complete.",
  ],
  [
    "showing_up",
    "Showing Up",
    "Visited Tryumph on seven recorded days, not necessarily consecutive.",
  ],
  ["first_goal", "My First Tryumph", "Marked a personal goal complete."],
  [
    "making_time",
    "Making Time",
    "Recorded sixty minutes of personal activity over time.",
  ],
  ["fresh_start", "Fresh Start", "Returned after at least seven days away."],
] as const;
export function MemberEarnedTryumphs({ owner }: { owner: string }) {
  return <EarnedTryumphs key={owner} owner={owner} />;
}
function EarnedTryumphs({ owner }: { owner: string }) {
  const result = useQuery({
    queryKey: ["earned-tryumphs", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await supabase
        .rpc("my_earned_tryumphs", { p_owner: owner })
        .abortSignal(signal);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const earned = new Set(
    result.isSuccess ? result.data.map((row) => row.achievement) : [],
  );
  return (
    <section className="card mb-6 space-y-3 p-5" aria-label="Your Tryumphs">
      <h2 className="text-lg font-semibold">Your Tryumphs</h2>
      <p className="text-sm text-muted-foreground">
        Small wins are worth recognizing. No rankings, required exercise, weight
        comparisons or rewards for pushing through discomfort. Earned milestones
        stay with you even when a streak ends.
      </p>
      {result.isPending && <p role="status">Loading your Tryumphs…</p>}
      {result.isError && (
        <p role="alert">
          Your Tryumphs are unavailable.{" "}
          <button
            className="underline"
            type="button"
            onClick={() => void result.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {result.isSuccess && (
        <>
          {earned.size === 0 ? (
            <p>
              Nothing you need to catch up on. Your recorded milestones will
              appear here.
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {badges
                .filter(([id]) => earned.has(id))
                .map(([id, title, description]) => (
                  <li key={id} className="rounded-lg border p-3">
                    <h3 className="font-semibold">✦ {title}</h3>
                    <p className="text-sm">{description}</p>
                  </li>
                ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            These are private recognitions, not verified exercise, health
            outcomes or paid entitlements. You may choose to share a generic
            celebration without revealing underlying activity.
          </p>

          <button
            type="button"
            className="btn btn-ghost"
            disabled={result.isFetching}
            onClick={() => void result.refetch()}
          >
            Refresh milestones
          </button>
        </>
      )}
      <MemberAchievementSharing
        owner={owner}
        achievements={badges
          .filter(([id]) => earned.has(id))
          .map(([id, title]) => ({ id, title }))}
      />
    </section>
  );
}
