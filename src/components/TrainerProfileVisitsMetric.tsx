import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function TrainerProfileVisitsMetric({
  accountId,
  firstDay,
  lastDay,
}: {
  accountId: string;
  firstDay: string;
  lastDay: string;
}) {
  const report = useQuery({
    queryKey: ["trainer-profile-visits", accountId, firstDay, lastDay],
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("my_trainer_profile_visits", {
          p_first_day: firstDay,
          p_last_day: lastDay,
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  return (
    <div className="card p-4">
      <p className="text-sm">Public trainer profile visits</p>
      {report.isSuccess ? (
        <strong className="text-2xl">
          {report.data === null
            ? "Insufficient data"
            : `At least ${report.data.toLocaleString("en-US")}`}
        </strong>
      ) : report.isError ? (
        <p>Unavailable</p>
      ) : (
        <p role="status">Loading visits…</p>
      )}
      <p className="mt-2 text-sm text-muted-foreground">
        Approximate signed-in profile visits by UTC day. Repeat visits can
        count. Small totals are hidden and displayed totals are rounded down to
        tens.
      </p>
    </div>
  );
}
