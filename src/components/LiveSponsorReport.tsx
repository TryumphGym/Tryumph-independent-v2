import { useEffect, useState } from "react";
import { getLiveSponsorReport } from "@/lib/live-sponsor-report.functions";

type Report = Awaited<ReturnType<typeof getLiveSponsorReport>>;

export function LiveSponsorReport({ view }: { view: "trainer" | "founder" }) {
  const [report, setReport] = useState<Report>();
  const [request, setRequest] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getLiveSponsorReport({ data: { view } })
      .then((result) => {
        if (!current) return;
        setReport(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [request, view]);

  return (
    <section className="card space-y-3 p-5">
      <h3 className="text-lg font-bold">Live sponsorships</h3>
      <p className="text-sm text-muted-foreground">
        Delivery in the last 30 days. Sponsorship receipt reconciliation is separate from live admission and payout balances.
      </p>
      {failed ? (
        <>
          <p role="alert">The sponsorship report could not be loaded.</p>
          <button
            className="btn btn-outline"
            onClick={() => {
              setFailed(false);
              setRequest((value) => value + 1);
            }}
          >
            Retry report
          </button>
        </>
      ) : !report ? (
        <p role="status">Loading sponsorship delivery…</p>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <dt>Assigned placements</dt>
              <dd className="font-bold">{report.issued}</dd>
            </div>
            <div>
              <dt>Eligible impressions</dt>
              <dd className="font-bold">{report.impressions}</dd>
            </div>
            <div>
              <dt>Completed views</dt>
              <dd className="font-bold">{report.completions}</dd>
            </div>
          </dl>
          {report.campaigns.length === 0 ? (
            <p>No measured campaign delivery in this period.</p>
          ) : (
            <ul className="divide-y">
              {report.campaigns.map((campaign) => (
                <li
                  key={campaign.id}
                  className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                >
                  <span className="break-all font-medium">
                    {campaign.title}
                  </span>
                  <span>
                    {campaign.issued} assigned · {campaign.impressions}{" "}
                    impressions · {campaign.completions} completed
                  </span>
                </li>
              ))}
            </ul>
          )}
          <section className="space-y-2 border-t pt-3" aria-label="Live sponsorship reconciliation">
            <h4 className="font-semibold">Receipt reconciliation</h4>
            <p className="text-sm text-muted-foreground">
              The trainer and Tryumph each receive 50% after applicable transaction fees and before hosting costs.
              Reconciliation does not trigger transfers or payouts.
            </p>
            {report.reconciliation.receipts === 0 ? <p>No verified receipts recorded.</p> : (
              <dl className="grid gap-2 sm:grid-cols-2">
                <div><dt>Verified receipts</dt><dd>{report.reconciliation.receipts}</dd></div>
                <div><dt>Gross proceeds</dt><dd>${(report.reconciliation.grossCents / 100).toFixed(2)}</dd></div>
                <div><dt>Verified fees</dt><dd>${(report.reconciliation.feeCents / 100).toFixed(2)}</dd></div>
                <div><dt>Trainer allocation</dt><dd>${(report.reconciliation.trainerCents / 100).toFixed(2)}</dd></div>
                {view === "founder" && <div><dt>Tryumph allocation</dt><dd>${(report.reconciliation.platformCents / 100).toFixed(2)}</dd></div>}
              </dl>
            )}
          </section>
        </>
      )}
    </section>
  );
}
