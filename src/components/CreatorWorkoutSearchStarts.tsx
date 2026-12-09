import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function CreatorWorkoutSearchStarts({
  accountId,
  days,
}: {
  accountId: string;
  days: number;
}) {
  const report = useQuery({
    queryKey: ["trainer-public-workout-search-starts", accountId, days],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("creator_public_workout_search_starts", { p_days: days })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  return (
    <section className="card space-y-2 p-4">
      <h3 className="font-bold">Members who started a workout from search</h3>
      {report.isSuccess ? (
        <strong className="text-xl">
          {report.data === null
            ? "Insufficient data"
            : `At least ${report.data}`}
        </strong>
      ) : report.isError ? (
        <p role="alert">
          Search playback report unavailable.{" "}
          <button type="button" className="underline" onClick={() => void report.refetch()}>
            Retry search playback report
          </button>
        </p>
      ) : (
        <p role="status">Loading search playback report…</p>
      )}
      <p className="text-sm text-muted-foreground">
        Counts signed-in members starting your public workouts from selected
        general searches. Reports use complete UTC days, hide cohorts under 20
        and round down to tens. The count covers starts, with no search-result
        impression denominator.
      </p>
    </section>
  );
}
