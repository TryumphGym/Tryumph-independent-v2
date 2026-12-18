import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { qaMembership } from "@/lib/qa-membership.functions";
import { useUserId } from "@/lib/community";

export const Route = createFileRoute("/qa-membership")({ component: QaMembership });

function QaMembership() {
  const owner = useUserId();
  return <section aria-labelledby="qa-membership-heading" className="mx-auto max-w-xl space-y-3 p-5">
    <h1 id="qa-membership-heading" className="text-2xl font-bold">QA sandbox membership</h1>
    {owner ? <Fixture key={owner} owner={owner} /> : <a className="btn btn-outline" href="/account">Sign in as the approved test member</a>}
  </section>;
}
type Status = Extract<Awaited<ReturnType<typeof qaMembership>>, { result: "status" }>;
function Fixture({ owner }: { owner: string }) {
  const [data, setData] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkout, setCheckout] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const lock = useRef(false);
  const check = useRef<HTMLButtonElement>(null);
  const confirmCancel = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (confirm) confirmCancel.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      (cancel.current ?? check.current)?.focus();
    }
  }, [confirm]);
  async function request(action: "read" | "checkout" | "cancel") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setCheckout(undefined);
    try {
      const result = await qaMembership({ data: { owner, action } });
      if (result.result === "status") {
        setData(result);
        if (action === "cancel") restoreFocus.current = true;
        setConfirm(false);
      } else {
        const url = new URL(result.url);
        if (url.origin !== "https://checkout.stripe.com") throw new Error("Checkout unavailable");
        setCheckout(url.href);
      }
    } catch {
      setError("Could not confirm this action. Recheck your sandbox fixture status.");
      setData(undefined);
      if (confirm) { restoreFocus.current = true; setConfirm(false); }
    } finally { lock.current = false; setBusy(false); }
  }
  return <section aria-label="Sandbox membership evidence" className="space-y-3">
    <p>Use only the approved Stripe test-clock customer and a Stripe test card. Public membership checkout stays disabled.</p>
    <button ref={check} type="button" className="btn btn-outline" onClick={() => void request("read")} disabled={busy}>Check membership fixture</button>
    {busy && <p role="status">Checking sandbox membership…</p>}
    {error && <p role="alert">{error}</p>}
    {data && <div className="space-y-2">
      <p role="status">{data.access ? "Membership access active." : "No active membership access."}</p>
      {data.order && <p>Test-clock entitlement: {data.clockAccess ? "active" : "inactive"}</p>}
      {data.order && <p>Billing status: {data.order.status.replaceAll("_", " ")}{data.order.cancelAtPeriodEnd ? " · Ends at the close of the paid period" : ""}</p>}
      {(!data.order || data.order.state === "pending") && <button type="button" className="btn btn-primary"
        disabled={busy} onClick={() => void request("checkout")}>Create or resume sandbox checkout</button>}
      {checkout && <a className="btn btn-outline" href={checkout} rel="noreferrer">Open Stripe sandbox checkout</a>}
      {data.order?.cancellable && (confirm ? <div className="flex flex-wrap gap-2">
        <button ref={confirmCancel} type="button" className="btn btn-outline" disabled={busy} onClick={() => void request("cancel")}>Confirm cancellation at period end</button>
        <button type="button" className="btn btn-outline" onClick={() => { restoreFocus.current = true; setConfirm(false); }}>Keep membership</button>
      </div> : <button ref={cancel} type="button" className="btn btn-outline" onClick={() => setConfirm(true)}>Cancel future renewals</button>)}
      {data.receipts.length > 0 && <ul aria-label="Synthetic receipts">
        {data.receipts.map((row) => <li key={row.id}>Period ends {row.period_end.slice(0, 10)} · gross {row.price_cents}¢ · fees {row.fee_cents}¢ · refunded {row.refunded_cents}¢ · Tryumph share {row.commission_bps / 100}%</li>)}
      </ul>}
    </div>}
  </section>;
}
