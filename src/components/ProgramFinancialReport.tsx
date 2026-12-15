import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getProgramAdminReport } from "@/lib/programs.functions";
import { estimateProgramUsage } from "@/lib/programs";
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
export function ProgramFinancialReport({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  const financials = useQuery({
    queryKey: ["admin-program-financial-report", owner],
    queryFn: ({ signal }) => getProgramAdminReport({ data: { owner }, signal }),
    enabled: open,
    gcTime: 0,
    retry: false,
  });
  const report = financials.isSuccess ? financials.data : null;
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="font-bold">
        Program sales, Tryumph revenue and estimated delivery costs
      </summary>
      <button type="button" className="btn btn-ghost my-3" disabled={financials.isFetching}
        onClick={() => void financials.refetch()}>
        {financials.isError ? "Retry report" : "Refresh report"}
      </button>
      <p className="text-sm">
        Native program sales only. Processing fees use confirmed Stripe charges.
        Allocations precede hosting costs; held refunds/disputes are flagged
        separately and not available for payout. External-store sales are not
        processed or counted here.
      </p>
      <p className="mt-2 text-sm">
        Usage is client-reported active timer time at playback checkpoints, not
        actual Bunny billing or metered bytes. Missing checkpoints, background
        playback and encoding bitrate can change actual consumption. Estimates
        require configured GB/hour, USD/GB and USD/1,000 playback-session rates;
        hosting is never deducted before the trainer split.
      </p>
      {financials.isFetching && <p role="status">Loading program financial report…</p>}
      {financials.isError && <p role="alert">Program financial report unavailable.</p>}
      {report?.rows.length === 0 && <p>No program financial activity to show.</p>}
      {report && (
        <>
          <p className="my-3 text-xs">
            Estimate rates: {report.gbPerHour ?? "not configured"} GB/hour ·{" "}
            {report.usdPerGb ?? "not configured"} USD/GB ·{" "}
            {report.usdPerThousandSessions ?? "not configured"} USD/1,000
            sessions.
          </p>
          <div className="overflow-x-auto" role="region" aria-label="Program financial results" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Program",
                    "Sales",
                    "Gross",
                    "Refunded",
                    "Processing",
                    "Trainer allocation",
                    "Tryumph allocation",
                    "Held orders",
                    "Usage",
                    "Estimated delivery",
                  ].map((c) => (
                    <th scope="col" className="p-2" key={c}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => {
                  const estimate = estimateProgramUsage(r, report);
                  return (
                    <tr key={r.program_id} className="border-t">
                      <th scope="row" className="p-2">{r.title}</th>
                      <td className="p-2">{r.sales}</td>
                      <td className="p-2">{usd(r.gross_cents)}</td>
                      <td className="p-2">{usd(r.refunded_cents)}</td>
                      <td className="p-2">{usd(r.processing_cents)}</td>
                      <td className="p-2">{usd(r.trainer_cents)}</td>
                      <td className="p-2">{usd(r.platform_cents)}</td>
                      <td className="p-2">{r.held_orders}</td>
                      <td className="p-2">
                        {(r.reported_seconds / 3600).toFixed(2)} reported hours
                        · {r.playback_sessions} sessions
                      </td>
                      <td className="p-2">
                        {estimate.estimatedGb === null
                          ? "GB estimate unavailable"
                          : `${estimate.estimatedGb.toFixed(3)} GB estimated`}
                        <br />
                        {estimate.estimatedBandwidthUsd === null
                          ? "Bandwidth estimate unavailable"
                          : `$${estimate.estimatedBandwidthUsd.toFixed(4)} bandwidth estimate`}
                        <br />
                        {estimate.estimatedInfrastructureUsd === null
                          ? "Infrastructure estimate unavailable"
                          : `$${estimate.estimatedInfrastructureUsd.toFixed(4)} infrastructure estimate`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}
