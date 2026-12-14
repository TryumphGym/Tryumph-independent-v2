import { useId } from "react";
import type { getFounderHQSnapshot } from "@/lib/founder-hq.functions";

type Snapshot = Awaited<ReturnType<typeof getFounderHQSnapshot>>;
type AlertCounts = Pick<
  Snapshot,
  "openReports" | "openAppeals" | "pendingRefunds" | "supportDelivery"
>;

type AlertDestination = "hq-safety" | "hq-operations" | "hq-support-delivery";
type OperationalAlert = {
  label: string;
  count: number;
  detail: string;
  destination: AlertDestination;
};

function alertsFromCounts(counts: AlertCounts): OperationalAlert[] {
  const support = counts.supportDelivery;
  return [
    {
      label: "Safety reports to review",
      count: counts.openReports,
      detail: "Review open safety and community reports.",
      destination: "hq-safety" as const,
    },
    {
      label: "Urgent support requests with unconfirmed delivery",
      count: support?.urgentUnconfirmed ?? null,
      detail: "Check the delivery status of safety, billing and refund requests.",
      destination: "hq-support-delivery" as const,
    },
    {
      label: "Refund operations waiting for review",
      count: counts.pendingRefunds,
      detail: "Review outstanding refund records in Operations.",
      destination: "hq-operations" as const,
    },
    {
      label: "Moderation appeals to review",
      count: counts.openAppeals,
      detail: "Open the moderation appeal queue.",
      destination: "hq-safety" as const,
    },
    {
      label: "Support emails with failed delivery",
      count: support?.failed ?? null,
      detail: "Check recent delivery failures by support category.",
      destination: "hq-support-delivery" as const,
    },
    {
      label: "Support deliveries past their processing window",
      count: support?.stalePending ?? null,
      detail: "Check whether processing stalled before any manual retry.",
      destination: "hq-support-delivery" as const,
    },
  ].filter((entry): entry is OperationalAlert => entry.count !== null && entry.count > 0);
}

export function FounderOperationalAlerts({
  counts,
  onOpenSection,
}: {
  counts: AlertCounts;
  onOpenSection: (destination: AlertDestination) => void;
}) {
  const headingId = useId();
  const alerts = alertsFromCounts(counts);
  const missing = [
    counts.openReports === null && "safety reports",
    counts.openAppeals === null && "moderation appeals",
    counts.pendingRefunds === null && "refund operations",
  ].filter(Boolean);

  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby={headingId}>
      <h3 id={headingId} className="font-semibold">Operational alerts</h3>
      <p className="text-sm text-muted-foreground">
        Start with safety and payment items. Support delivery counts can overlap
        and describe email processing status.
      </p>
      {counts.supportDelivery === null && (
        <p role="status" className="text-sm">
          Support delivery status is unavailable. Refresh the overview to try again.
        </p>
      )}
      {missing.length > 0 && <p role="status" className="text-sm">Unavailable sources: {missing.join(", ")}.</p>}
      {alerts.length > 0 ? (
        <ol className="space-y-2">
          {alerts.map(({ label, count, detail, destination }) => (
            <li key={label} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-secondary px-3 py-2">
              <div>
                <p className="font-medium">{label} <span className="tabular-nums">({count})</span></p>
                <p className="text-sm text-muted-foreground">{detail}</p>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                aria-label={`Review ${label.toLowerCase()}`}
                onClick={() => onOpenSection(destination)}
              >
                Review
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm">
          {missing.length === 3 && counts.supportDelivery === null
            ? "No operational queue could be checked."
            : "No alerts in the queues checked."}
        </p>
      )}
    </section>
  );
}
