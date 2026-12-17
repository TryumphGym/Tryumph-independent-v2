import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminQueueStatus } from "./AdminQueueStatus";
import { getRetentionReview } from "@/lib/retention-review.functions";

export function FounderRetentionReview({ owner }: { owner: string }) {
  const [open,setOpen] = useState(false);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)} className="card min-w-0 space-y-3 p-4">
    <summary className="cursor-pointer font-semibold">Retention review</summary>
    {open && <RetentionPreview key={owner} owner={owner} />}
  </details>;
}

function RetentionPreview({ owner }: { owner: string }) {
  const report = useQuery({
    queryKey: ["retention-review", owner], retry: false, gcTime: 0,
    queryFn: () => getRetentionReview({ data: { owner } }),
  });
  const state = report.isFetching || report.isPending ? "loading" : report.isError ? "error" : "ready";
  return <section aria-label="Retention review preview" className="space-y-3">
    <p className="text-sm">Review-only counts for the proposed policy. No records or objects are scheduled for removal.</p>
    <AdminQueueStatus state={state} label="retention preview" retry={() => void report.refetch()}>
      {report.data && <dl className="grid gap-3 sm:grid-cols-2">
        <div><dt>Unlinked completed recordings at 30 days since update</dt><dd>{report.data.unlinkedRecordingCandidates}</dd></div>
        <div><dt>Public discovery observations older than 90 UTC days</dt><dd>{report.data.olderDiscoveryObservations}</dd></div>
        <div><dt>Open deletion cases at the proposed 30-day target</dt><dd>{report.data.deletionCasesAtTarget}</dd></div>
        <div><dt>Deletion cases on hold</dt><dd>{report.data.deletionCasesOnHold}</dd></div>
      </dl>}
    </AdminQueueStatus>
    <p className="text-sm text-muted-foreground">
      This preview covers selected database metadata. Attached recordings, private objects, provider copies,
      security logs, financial records and backups require separate inventory and review.
    </p>
  </section>;
}
