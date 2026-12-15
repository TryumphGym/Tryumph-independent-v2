import { StripeConnectParity } from "./StripeConnectParity";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { payOutPending } from "@/lib/payouts.functions";
import { getOperations } from "@/lib/admin-operations.functions";
import { retryPendingRefunds } from "@/lib/session-management.functions";

function QueueSection({ title, empty, children }: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {children.length ? <ul className="break-words text-sm">{children}</ul>
        : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

export function AdminOperations({ owner }: { owner: string }) {
  return <OperationsForOwner key={owner} owner={owner} />;
}

function OperationsForOwner({ owner }: { owner: string }) {
  const active = useRef(false);
  const pending = useRef(false);
  const [dispatching, setDispatching] = useState<"refunds" | "transfers">();
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean }>();
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const operations = useQuery({
    queryKey: ["admin-payment-operations", owner],
    queryFn: () => getOperations({ data: { owner } }),
    gcTime: 0,
    retry: false,
  });
  const data = operations.isSuccess ? operations.data : null;

  async function dispatch(kind: "refunds" | "transfers") {
    if (pending.current || operations.isFetching || !data) return;
    if (kind === "refunds" && data.refundsPaused) return;
    if (kind === "transfers" && (data.transfersPaused ||
      !window.confirm("Process eligible trainer transfers and reversals in the configured Stripe environment?"))) return;
    pending.current = true;
    setFeedback(undefined);
    setDispatching(kind);
    try {
      const input = { data: { owner } };
      const text = kind === "refunds"
        ? await retryPendingRefunds(input).then((r) => r.paused
          ? "Refund dispatch is paused. Queued jobs are retained."
          : `${r.completed} refunds confirmed. ${r.failed} failed attempts remain queued.`)
        : await payOutPending(input).then((r) =>
          `${r.paid} transfers confirmed. ${r.reversed} reversals confirmed. ${r.waiting} operations waiting.`);
      if (!active.current) return;
      setFeedback({ failed: false, text });
      await operations.refetch();
    } catch {
      if (active.current) setFeedback({
        failed: true,
        text: kind === "refunds"
          ? "Refund processing could not be confirmed. Refresh the queue before retrying."
          : "Trainer transfer processing could not be confirmed. Refresh operations before retrying.",
      });
    } finally {
      pending.current = false;
      if (active.current) setDispatching(undefined);
    }
  }
  return (
    <section className="card min-w-0 space-y-4 p-5" aria-label="Payments and operational records">
      <h2 className="text-xl font-bold">Payments and operational records</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" disabled={operations.isFetching || !!dispatching}
          onClick={() => void operations.refetch()}>{operations.isError ? "Retry operations read" : "Refresh operations"}</button>
        {data && !data.refundsPaused && (
          <button type="button" className="btn btn-outline" disabled={!!dispatching || operations.isFetching}
            onClick={() => void dispatch("refunds")}>Retry queued refunds</button>
        )}
        {data && !data.transfersPaused && (
          <button type="button" className="btn btn-outline" disabled={!!dispatching || operations.isFetching}
            onClick={() => void dispatch("transfers")}>Process trainer transfers</button>
        )}
      </div>
      {operations.isFetching && <p role="status">Loading operational records…</p>}
      {operations.isError && <p role="alert">Could not load payment operations.</p>}
      {dispatching && <p role="status">{dispatching === "refunds" ? "Checking queued refunds…" : "Processing trainer transfers…"}</p>}
      {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.text}</p>}
      {data?.stripeConnectParityAvailable && <StripeConnectParity owner={owner} />}
      {data && <>
        {data.transfersPaused && <p role="status">Trainer transfers are paused in QA.</p>}
        {data.refundsPaused && <p role="status">Refund dispatch is paused. Queued jobs are retained.</p>}
        <QueueSection title="Refund requests" empty="No refund requests.">
          {data.refunds.map((row) => (
            <li key={row.checkout_id}>
              {row.reason}{row.last_error ? ` · ${row.last_error} (${row.attempts} attempts)` : ""}
              {" · "}{row.completed_at ? "Confirmed by Stripe" : "Queued"}
            </li>
          ))}
        </QueueSection>
        <QueueSection title="Earnings and reversals" empty="No earnings or reversals in the current records.">
          {data.earnings.map((row) => (
            <li className="border-b py-2" key={row.id}>
              {row.source} · ${(row.payout_cents / 100).toFixed(2)} original share
              · {row.status} · ${(row.reversal_target_cents / 100).toFixed(2)} reversal target
            </li>
          ))}
        </QueueSection>
        <QueueSection title="Private balance operations" empty="No private balance operations.">
          {data.balances.map((row) => (
            <li key={row.booking_id}>
              {row.booking_id} · {row.status} · {row.last_error ?? ""}
            </li>
          ))}
        </QueueSection>
        <QueueSection title="Pending private room shutdowns" empty="No private rooms waiting to close.">
          {data.shutdowns.map((row) => (
            <li key={row.booking_id}>{row.booking_id} · {row.last_error ?? "Awaiting maintenance"}</li>
          ))}
        </QueueSection>
        <QueueSection title="Payment disputes" empty="No payment disputes in the current records.">
          {data.disputes.map((row) => (
            <li key={row.id}>
              {row.id} · {row.status} · {row.reconciled ? "Reconciled" : "Awaiting reconciliation"}
            </li>
          ))}
        </QueueSection>
      </>}
    </section>
  );
}
