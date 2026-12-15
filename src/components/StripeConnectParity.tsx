import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getStripeConnectParity } from "@/lib/stripe-connect-parity.functions";

const stateNames: Record<string, string> = {
  ready: "Ready",
  restricted: "Restricted",
  deleted: "Closed",
  unobserved: "No observation",
};

export function StripeConnectParity({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  const report = useQuery({
    queryKey: ["stripe-connect-parity", owner],
    queryFn: ({ signal }) => getStripeConnectParity({ data: { owner }, signal }),
    enabled: open,
    gcTime: 0,
    retry: false,
  });
  return (
    <details className="rounded-lg border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Stripe Accounts v2 parity</summary>
      <p className="my-2 text-sm">
        This compares recorded payout readiness with candidate webhook observations for current trainer mappings.
        Settlement still uses the existing account path.
      </p>
      {report.isFetching && <p role="status">Loading Connect parity observations…</p>}
      {report.isError && <p role="alert">Could not load Connect parity observations.</p>}
      {report.isSuccess && (report.data.length === 0
        ? <p>No connected trainer mappings found.</p>
        : <ul className="space-y-2">
          {report.data.map((row) => (
            <li key={`${row.snapshot_payout_ready}:${row.candidate_state}`} className="rounded border p-2">
              <p className="font-semibold">
                {row.trainer_count} trainer{row.trainer_count === 1 ? "" : "s"} · {stateNames[row.candidate_state] ?? "Unknown state"}
              </p>
              <p className="text-sm text-muted-foreground">
                Recorded payout readiness is {row.snapshot_payout_ready ? "enabled" : "disabled"}.
                {row.last_observed_at && <> Latest candidate observation <time dateTime={row.last_observed_at}>
                  {new Date(row.last_observed_at).toLocaleString()}</time>.</>}
              </p>
            </li>
          ))}
        </ul>)}
      {open && <button type="button" className="btn btn-outline mt-3" disabled={report.isFetching}
        onClick={() => void report.refetch()}>{report.isError ? "Retry parity read" : "Refresh observations"}</button>}
    </details>
  );
}
