import type { ReactNode } from "react";

export type AdminQueueState = "loading" | "error" | "ready";

export function AdminQueueStatus({
  state,
  label,
  retry,
  children,
}: {
  state: AdminQueueState;
  label: string;
  retry: () => void;
  children?: ReactNode;
}) {
  if (state === "loading") return <p role="status">Loading {label}…</p>;
  if (state === "error")
    return (
      <div className="space-y-2">
        <p role="alert">Could not load {label}.</p>
        <button type="button" className="btn btn-outline" onClick={retry}>
          Retry {label}
        </button>
      </div>
    );
  return children;
}
