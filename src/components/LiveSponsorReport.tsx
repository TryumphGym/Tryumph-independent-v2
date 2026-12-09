import { useEffect, useState } from "react";
import {
  getLiveSponsorReport,
  saveLiveSponsorDraftShare,
} from "@/lib/live-sponsor-report.functions";

type Report = Awaited<ReturnType<typeof getLiveSponsorReport>>;

export function LiveSponsorReport({ view }: { view: "trainer" | "founder" }) {
  const [report, setReport] = useState<Report>();
  const [request, setRequest] = useState(0);
  const [failed, setFailed] = useState(false);
  const [share, setShare] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let current = true;
    getLiveSponsorReport({ data: { view } })
      .then((result) => {
        if (!current) return;
        setReport(result);
        if (result.trainerShareBps !== null)
          setShare(String(result.trainerShareBps / 100));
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
        Last 30 days. Sponsorship revenue and trainer earnings are unavailable
        while settlement is disabled.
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
          {report.trainerShareBps !== null && (
            <form
              className="space-y-2 border-t pt-3"
              onSubmit={async (event) => {
                event.preventDefault();
                if (saving) return;
                const trainerShareBps = Math.round(Number(share) * 100);
                setSaving(true);
                setFeedback("");
                try {
                  await saveLiveSponsorDraftShare({
                    data: { trainerShareBps },
                  });
                  setFeedback("Draft saved.");
                } catch {
                  setFeedback("Could not save the draft. Please try again.");
                } finally {
                  setSaving(false);
                }
              }}
            >
              <p className="font-semibold">Draft live sponsorship split</p>
              <p className="text-sm text-muted-foreground">
                Proposed split applies after transaction fees and before hosting
                costs. Founder approval and separate settlement work are still
                required.
              </p>
              <label className="block text-sm">
                Trainer share (%)
                <input
                  className="input ml-2 w-24"
                  aria-label="Trainer share (%)"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={share}
                  onChange={(event) => setShare(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="btn btn-outline"
                disabled={saving}
              >
                {saving ? "Saving…" : "Save draft"}
              </button>
              {feedback && <p role="status">{feedback}</p>}
            </form>
          )}
        </>
      )}
    </section>
  );
}
