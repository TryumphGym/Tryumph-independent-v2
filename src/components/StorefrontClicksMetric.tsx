import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function StorefrontClicksMetric({
  accountId,
  firstDay,
  lastDay,
}: {
  accountId: string;
  firstDay: string;
  lastDay: string;
}) {
  const report = useQuery({
    queryKey: ["trainer-storefront-clicks", accountId, firstDay, lastDay],
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("my_trainer_store_clicks", {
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
      <p className="text-sm">External storefront clicks</p>
      {report.isSuccess ? (
        <strong className="text-2xl">
          {report.data.toLocaleString("en-US")}
        </strong>
      ) : report.isError ? (
        <p>Unavailable</p>
      ) : (
        <p role="status">Loading clicks…</p>
      )}
      <p className="mt-2 text-sm text-muted-foreground">
        Approximate outbound clicks by signed-in visitors, grouped by UTC day.
        Sales and commissions take place with the external seller.
      </p>
    </div>
  );
}
