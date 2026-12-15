import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  approveCreatorTerms,
  getCreatorAdminReport,
  moderateCreatorOffer,
  requestCreatorRefund,
} from "@/lib/creator.functions";
export function CreatorAdmin({ owner }: { owner: string }) {
  return <CreatorAdminForOwner key={owner} owner={owner} />;
}
function CreatorAdminForOwner({ owner }: { owner: string }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [version, setVersion] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [approved, setApproved] = useState(false);
  const mounted = useRef(false);
  const working = useRef(false);
  const membership = useQuery({
    queryKey: ["admin-memberships", owner],
    queryFn: ({ signal }) => getCreatorAdminReport({ data: { owner }, signal }),
    gcTime: 0,
    retry: false,
  });
  const report = membership.isSuccess ? membership.data : null;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const act = async (fn: () => Promise<unknown>) => {
    if (!report || working.current || membership.isFetching) return;
    working.current = true;
    setBusy(true);
    try {
      await fn();
      if (!mounted.current) return;
      setApproved(false);
      toast.success("Membership action recorded");
      await membership.refetch();
    } catch {
      if (mounted.current) toast.error("Membership action could not be confirmed. Refresh and try again.");
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <section className="card space-y-4 p-6">
      <h2 className="text-xl font-bold">
        Optional memberships · review and payments
      </h2>
      {membership.isFetching && <p role="status">Loading membership administration…</p>}
      {membership.isError && <p role="alert">Could not load membership administration.</p>}
      <button type="button" className="btn btn-outline" disabled={busy || membership.isFetching}
        onClick={() => void membership.refetch()}>
        {membership.isError ? "Retry membership administration" : "Refresh memberships"}
      </button>
      {report && (
        <>
          <p>
            Latest 100 offers and latest 100 paid invoices. Invoice amounts
            below are actual settled gross and fees, not a forecast or total
            platform revenue.
          </p>
          <p>
            Commercial configuration:{" "}
            {report.terms.enabled ? "Enabled" : "Disabled"} ·{" "}
            {report.terms.commission_bps / 100}% platform ·{" "}
            {report.terms.terms_version ?? "Unapproved"}. Runtime activation is
            separately required.
          </p>
          {report.ownerCanApprove && (
            <details className="rounded border p-3">
              <summary className="cursor-pointer font-bold">Owner commercial approval</summary>
              <fieldset disabled={busy || membership.isFetching} className="mt-3 space-y-2">
              <p>
                Trainer 90% / platform 10% for standard tiers, and trainer 80% /
                platform 20% for tiers with included lives. Both apply after actual
                payment fees and before infrastructure. Existing prices and frozen terms
                remain unchanged. Legal and provider sandbox review are required
                before activation.
              </p>
              <label>
                Terms version
                <input
                  className="field"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                />
              </label>
              <label className="block">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />{" "}
                Enable new native checkouts
              </label>
              <label className="block">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                />{" "}
                I approve these commercial terms and have completed the required
                review
              </label>
              <button
                className="btn btn-outline"
                disabled={!approved || version.trim().length < 3}
                onClick={() =>
                  void act(() =>
                    approveCreatorTerms({
                      data: {
                        owner,
                        enabled,
                        commissionBps: 1000,
                        termsVersion: version,
                      },
                    }),
                  )
                }
              >
                Save owner approval
              </button>
              </fieldset>
            </details>
          )}
          {!!(report.offers.length || report.receipts.length) && <label className="block">
            Moderation / refund reason
            <textarea
              className="field"
              value={reason}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>}
          <h3 className="font-bold">Offers</h3>
          {!report.offers.length && <p>No membership offers to review.</p>}
          {report.offers.map((o) => (
            <div key={o.trainer_id} className="min-w-0 break-words border-t py-3">
              <p>
                {o.title} · Trainer {o.trainer_id} · $
                {(o.price_cents / 100).toFixed(2)}/month ·{" "}
                {o.blocked ? "Suspended" : o.enabled ? "Offered" : "Disabled"}
              </p>
              <button
                className="btn btn-outline"
                disabled={busy || membership.isFetching || reason.trim().length < 3}
                onClick={() =>
                  void act(() =>
                    moderateCreatorOffer({
                      data: {
                        owner,
                        trainerId: o.trainer_id,
                        blocked: !o.blocked,
                        reason,
                      },
                    }),
                  )
                }
              >
                {o.blocked
                  ? "Lift suspension"
                  : "Suspend offer and future renewals"}
              </button>
            </div>
          ))}
          <h3 className="font-bold">Paid invoice receipts</h3>
          {!report.receipts.length && <p>No paid membership invoices.</p>}
          {report.receipts.map((r) => (
            <div key={r.id} className="min-w-0 break-words border-t py-3">
              <p>
                {r.invoice_id} · ${(r.price_cents / 100).toFixed(2)} gross · $
                {(r.fee_cents / 100).toFixed(2)} actual fees · $
                {(r.refunded_cents / 100).toFixed(2)} refunded ·{" "}
                {r.refund_pending ? "Refund pending" : ""}
              </p>
              <button
                className="btn btn-outline"
                disabled={
                  busy || membership.isFetching ||
                  reason.trim().length < 3 ||
                  r.refunded_cents >= r.price_cents ||
                  r.refund_pending
                }
                onClick={() =>
                  void act(() =>
                    requestCreatorRefund({ data: { owner, receiptId: r.id, reason } }),
                  )
                }
              >
                Request reviewed refund
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
