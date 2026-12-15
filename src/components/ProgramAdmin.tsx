import { ProgramAssetAdmin } from "./ProgramDownloads";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { programSchema } from "@/lib/programs";
import {
  approveProgramTerms,
  getProgramCommercialTerms,
  grantExternalProgram,
  moderateFitnessProgram,
  requestProgramRefund,
  reviewFitnessProgram,
  reviewProgramImage,
} from "@/lib/programs.functions";
import { ProgramOutline } from "./ProgramOutline";
import { PrivateVideoPreview } from "./PrivateVideoPreview";
import { ProgramImagePreview } from "./ProgramImagePreview";
import { ProgramFinancialReport } from "./ProgramFinancialReport";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Program admin action failed";
export function ProgramAdmin({ owner }: { owner: string }) {
  return <ProgramAdminForOwner key={owner} owner={owner} />;
}

function ProgramAdminForOwner({ owner }: { owner: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState("");
  const [member, setMember] = useState("");
  const [reference, setReference] = useState("");
  const [verified, setVerified] = useState(false);
  const [version, setVersion] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [approved, setApproved] = useState(false);
  const mounted = useRef(false);
  const writing = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const queue = useQuery({
    queryKey: ["admin-program-review", owner],
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const auth = await supabase.auth.getUser();
      if (auth.error || signal.aborted) throw new Error("Program review access unavailable.");
      if (auth.data.user?.id !== owner || auth.data.user.is_anonymous) return { allowed: false } as const;
      const role = await supabase.rpc("has_role", { _user_id: owner, _role: "admin" }).abortSignal(signal);
      if (role.error) throw role.error;
      if (role.data !== true) return { allowed: false } as const;

      const [editions, orders, terms, images] = await Promise.all([
        supabase.from("program_editions").select("*").order("created_at", { ascending: false }).limit(100).abortSignal(signal),
        supabase.from("program_orders").select("*").not("paid_at", "is", null)
          .order("created_at", { ascending: false }).limit(50).abortSignal(signal),
        getProgramCommercialTerms({ data: { owner }, signal }),
        supabase.from("program_images").select("*").order("created_at", { ascending: false }).limit(100).abortSignal(signal),
      ]);
      if (editions.error || orders.error || images.error) throw new Error("Program review unavailable.");
      return { allowed: true, editions: editions.data, orders: orders.data, terms, images: images.data } as const;
    },
  });

  async function act(run: () => Promise<unknown>) {
    if (writing.current || queue.isFetching || !queue.data?.allowed) return;
    writing.current = true;
    setBusy(true);
    try {
      await run();
      if (!mounted.current) return;
      toast.success("Program action recorded");
      setVerified(false);
      setApproved(false);
      await queue.refetch();
    } catch (error) {
      if (mounted.current) toast.error(message(error));
    } finally {
      writing.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (!queue.isSuccess || !queue.data.allowed) {
    return <section className="card space-y-3 p-5" aria-label="Program review workspace">
      <h2 className="text-xl font-bold">Program review, access and payments</h2>
      {queue.isPending && <p role="status">Loading program reviews…</p>}
      {queue.isError && <>
        <p role="alert">Could not load program reviews.</p>
        <button type="button" className="btn btn-outline" disabled={queue.isFetching}
          onClick={() => void queue.refetch()}>Retry program reviews</button>
      </>}
      {queue.isSuccess && <p>Administrator access is required to review programs.</p>}
    </section>;
  }
  const { editions, orders, terms, images } = queue.data;
  const edition = editions.find((e) => e.id === selected);
  const parsed = edition ? programSchema.safeParse(edition.document) : null;
  return (
    <section className="card space-y-4 p-6">
      <h2 className="text-xl font-bold">Program review, access and payments</h2>
      <ProgramAssetAdmin />
      {queue.isFetching && <p role="status">Refreshing program reviews…</p>}
      <button
        className="btn btn-outline"
        disabled={busy || queue.isFetching}
        onClick={() => void queue.refetch()}
      >
        Refresh programs
      </button>
      {!editions.length && <p>No program editions to review.</p>}
      {!!editions.length && <label className="block">
        Edition to review
        <select
          className="field"
          value={selected ?? ""}
          onChange={(e) => setSelected(e.target.value || null)}
        >
          <option value="">Choose an edition</option>
          {editions.map((e) => (
            <option key={e.id} value={e.id}>
              {String((e.document as Record<string, unknown>)["title"])} · v
              {e.version} · {e.review_status}
            </option>
          ))}
        </select>
      </label>}
      {edition && parsed?.success && (
        <details className="rounded border p-4">
          <summary>Preview schedule and media</summary>
          <ProgramOutline document={parsed.data} />
          {[
            ...new Set(
              parsed.data.weeks.flatMap((w) =>
                w.days.flatMap((d) =>
                  d.workouts.flatMap((s) =>
                    [
                      ...(s.variations ?? []),
                      ...(s.exercises ?? []).flatMap((ex) => [
                        ex,
                        ...(ex.variations ?? []),
                      ]),
                    ].map((v) => v.image_id),
                  ),
                ),
              ),
            ),
          ]
            .filter((id): id is string => !!id)
            .map((id) => (
              <ProgramImagePreview key={id} id={id} />
            ))}
          {[
            ...new Set(
              parsed.data.weeks.flatMap((w) =>
                w.days.flatMap((d) =>
                  d.workouts.flatMap((s) => [
                    s.video_id,
                    ...(s.variations ?? []).map((v) => v.video_id),
                    ...(s.exercises ?? []).flatMap((ex) => [
                      ex.video_id,
                      ...(ex.variations ?? []).map((v) => v.video_id),
                    ]),
                  ]),
                ),
              ),
            ),
          ]
            .filter((id): id is string => !!id)
            .map((id) => (
              <PrivateVideoPreview key={id} id={id} />
            ))}
        </details>
      )}
      <label className="block">
        Review / moderation / refund reason
        <textarea
          className="field"
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {edition && (
        <div className="flex flex-wrap gap-2">
          {(["approved", "rejected", "revoked"] as const).map((status) => (
            <button
              key={status}
              className="btn btn-outline"
              disabled={
                busy ||
                (status === "approved" && edition.review_status !== "pending")
              }
              onClick={() =>
                void act(() =>
                  reviewFitnessProgram({
                    data: { owner, editionId: edition.id, status, note },
                  }),
                )
              }
            >
              {status === "approved"
                ? "Approve and publish"
                : status === "rejected"
                  ? "Reject edition"
                  : "Revoke edition access"}
            </button>
          ))}
          <button
            className="btn btn-ghost"
            disabled={busy || note.trim().length < 3}
            onClick={() =>
              void act(() =>
                moderateFitnessProgram({
                  data: { owner, id: edition.program_id, blocked: true, note },
                }),
              )
            }
          >
            Block whole program
          </button>
          <button
            className="btn btn-ghost"
            disabled={busy || note.trim().length < 3}
            onClick={() =>
              void act(() =>
                moderateFitnessProgram({
                  data: { owner, id: edition.program_id, blocked: false, note },
                }),
              )
            }
          >
            Remove program block
          </button>
        </div>
      )}
      {edition && parsed?.success && parsed.data.mode === "external" && (
        <fieldset className="space-y-2 rounded border p-4" disabled={busy}>
          <legend>External receipt review</legend>
          <p className="text-sm">
            Independently verify the seller’s receipt and account identity
            before granting access. A click, screenshot alone, or self-reported
            payment is not automatic purchase verification. No external revenue
            is recorded or split by Tryumph.
          </p>
          <label className="block">
            Member account ID
            <input
              className="field"
              value={member}
              onChange={(e) => setMember(e.target.value)}
            />
          </label>
          <label className="block">
            Verified receipt / case reference
            <input
              className="field"
              maxLength={500}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <label className="block">
            Confirmed purchase time (from independently verified receipt)
            <input
              className="field"
              type="datetime-local"
              value={confirmedAt}
              onChange={(e) => setConfirmedAt(e.target.value)}
            />
          </label>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />
            I independently verified this receipt and identity
          </label>
          <button
            className="btn btn-outline"
            disabled={!verified || !confirmedAt}
            onClick={() =>
              void act(() =>
                grantExternalProgram({
                  data: {
                    owner,
                    editionId: edition.id,
                    memberId: member,
                    reference,
                    verified: true,
                    confirmedAt: new Date(confirmedAt).toISOString(),
                  },
                }),
              )
            }
          >
            Grant reviewed external access
          </button>
        </fieldset>
      )}
      <details>
        <summary className="font-bold">
          Private demonstration image review
        </summary>
        {!images.length && <p>No demonstration images to review.</p>}
        {images.map((i) => (
          <div key={i.id} className="my-3 space-y-2 rounded border p-3">
            <p>
              {i.object_path.split("/").at(-1)} · {i.review_status}
            </p>
            <ProgramImagePreview id={i.id} />
            <button
              className="btn btn-outline"
              disabled={busy || i.trainer_id === owner}
              onClick={() =>
                void act(() =>
                  reviewProgramImage({
                    data: { owner, id: i.id, status: "approved" },
                  }),
                )
              }
            >
              Approve image
            </button>
            <button
              className="btn btn-ghost"
              disabled={busy || i.trainer_id === owner}
              onClick={() =>
                void act(() =>
                  reviewProgramImage({
                    data: { owner, id: i.id, status: "rejected" },
                  }),
                )
              }
            >
              Reject / withdraw image approval
            </button>
          </div>
        ))}
      </details>
      <ProgramFinancialReport owner={owner} />
      <details>
        <summary className="font-bold">
          Verified native purchases / refunds
        </summary>
        <p className="my-2 text-sm">
          Refund requests revoke access and hold payouts immediately. The
          provider worker must confirm actual refunds; a queued request is not a
          completed refund.
        </p>
        {!orders.length && <p>No paid native program orders.</p>}
        {orders.map((o) => (
          <div
            key={o.id}
            className="my-2 flex flex-wrap items-center justify-between gap-2 rounded border p-3"
          >
            <span className="min-w-0 break-all text-sm">
              {o.id} · ${(o.price_cents / 100).toFixed(2)} · refunded $
              {(o.refunded_cents / 100).toFixed(2)} ·{" "}
              {o.refund_pending ? "refund requested" : o.status}
            </span>
            <button
              className="btn btn-outline"
              disabled={
                busy ||
                note.trim().length < 3 ||
                o.refund_pending ||
                o.status === "refunded"
              }
              onClick={() =>
                void act(() =>
                  requestProgramRefund({
                    data: { owner, orderId: o.id, reason: note },
                  }),
                )
              }
            >
              Request full refund
            </button>
          </div>
        ))}
      </details>
      <details>
        <summary className="font-bold">Owner commercial approval</summary>
        <p className="mt-2 text-sm">
          Current commission:{" "}
          {terms?.commission_bps == null
            ? "Not decided"
            : `${terms.commission_bps / 100}% of revenue after actual processing fees`}
          . Terms: {terms?.terms_version ?? "Not approved"}. Database checkout:{" "}
          {terms?.enabled ? "enabled" : "disabled"}. Runtime gate:{" "}
          {terms?.runtimeEnabled ? "enabled" : "disabled"}.
        </p>
        {terms?.ownerCanApprove ? (
          <fieldset className="mt-3 space-y-3" disabled={busy}>
            <p className="text-sm">
              Commission is 10% after confirmed processing fees. This applies to future orders.
            </p>
            <label className="block">
              Approved terms version / reference
              <input
                className="field"
                maxLength={120}
                value={version}
                onChange={(e) => setVersion(e.target.value)}
              />
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Enable new native orders in database
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
              />
              I am the owner and approve these commercial terms
            </label>
            <button
              className="btn btn-outline"
              disabled={!approved || version.trim().length < 3}
              onClick={() =>
                void act(() =>
                  approveProgramTerms({
                    data: {
                    owner,
                      enabled,
                      commissionBps: 1000,
                      termsVersion: version,
                      approved: true,
                    },
                  }),
                )
              }
            >
              Record owner approval
            </button>
          </fieldset>
        ) : (
          <p className="mt-2 text-sm">
            Only the explicitly configured owner account can approve commercial
            terms. Native checkout stays disabled until that setup and approval
            are complete.
          </p>
        )}
      </details>
    </section>
  );
}
