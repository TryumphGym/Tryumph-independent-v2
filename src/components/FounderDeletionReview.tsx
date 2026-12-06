import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useUserId } from "@/lib/community";
import {
  listAccountDeletionReviews,
  reviewAccountDeletion,
} from "@/lib/account-deletion-review.functions";

const states = {
  received: "Received",
  reviewing: "In review",
  on_hold: "On hold",
} as const;
type State = keyof typeof states;
const reasons = {
  identity: "Identity verification",
  retention: "Retention review",
  shared_content: "Shared content or ownership",
  financial: "Open financial obligations",
} as const;
type HoldReason = keyof typeof reasons;
type Case = Awaited<
  ReturnType<typeof listAccountDeletionReviews>
>["rows"][number];

function ReviewCard({
  item,
  refresh,
}: {
  item: Case;
  refresh: () => Promise<unknown>;
}) {
  const [reason, setReason] = useState<HoldReason | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function update(state: "reviewing" | "on_hold") {
    if (state === "on_hold" && !reason) return;
    setBusy(true);
    setError("");
    try {
      const base = { id: item.case_id, revision: item.review_revision };
      await (state === "on_hold" && reason
        ? reviewAccountDeletion({ data: { ...base, state, reason } })
        : reviewAccountDeletion({ data: { ...base, state: "reviewing" } }));
      await refresh();
    } catch {
      setError("Unable to save. Refresh the queue and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-2 rounded-lg border p-3 text-sm">
      <p className="break-all font-medium">Case {item.case_id}</p>
      <p>
        Received{" "}
        <time dateTime={item.requested_at}>
          {new Date(item.requested_at).toLocaleString()}
        </time>
      </p>
      {item.hold_reason && (
        <p>Hold: {reasons[item.hold_reason as HoldReason]}</p>
      )}
      {item.review_state !== "reviewing" && (
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={() => void update("reviewing")}
        >
          {item.review_state === "on_hold" ? "Resume review" : "Start review"}
        </button>
      )}
      {item.review_state !== "on_hold" && (
        <div className="flex flex-wrap items-end gap-2">
          <label>
            Hold reason
            <select
              className="field mt-1"
              value={reason}
              disabled={busy}
              onChange={(event) =>
                setReason(event.target.value as HoldReason | "")
              }
            >
              <option value="">Choose a reason</option>
              {Object.entries(reasons).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy || !reason}
            onClick={() => void update("on_hold")}
          >
            Put on hold
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

function ReviewQueue({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>("received");
  const [page, setPage] = useState(0);
  const queue = useQuery({
    queryKey: ["founder-deletion-review", userId, state, page],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      listAccountDeletionReviews({ data: { state, page }, signal }),
  });

  return (
    <details
      className="rounded-lg border p-4"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Account deletion requests
      </summary>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            Review or hold intake cases. This queue updates case status only.
          </p>
          <label className="block text-sm">
            Review status
            <select
              className="field mt-1"
              value={state}
              onChange={(event) => {
                setState(event.target.value as State);
                setPage(0);
              }}
            >
              {Object.entries(states).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {queue.isPending && (
            <p role="status">Loading deletion review cases…</p>
          )}
          {queue.isError && (
            <p role="alert">
              Could not load review cases.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void queue.refetch()}
              >
                Retry
              </button>
            </p>
          )}
          {queue.isSuccess && !queue.data.rows.length && (
            <p>No cases in this review status.</p>
          )}
          {queue.isSuccess &&
            queue.data.rows.map((item) => (
              <ReviewCard
                key={`${item.case_id}:${item.review_revision}`}
                item={item}
                refresh={queue.refetch}
              />
            ))}
          {(page > 0 || queue.data?.hasMore) && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="btn btn-outline"
                disabled={page === 0 || queue.isFetching}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span className="text-sm">Page {page + 1}</span>
              <button
                type="button"
                className="btn btn-outline"
                disabled={!queue.data?.hasMore || queue.isFetching}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </details>
  );
}

export function FounderDeletionReview() {
  const userId = useUserId();
  return userId ? <ReviewQueue key={userId} userId={userId} /> : null;
}
