import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { downloadTrainerInsuranceEvidence } from "@/lib/trainer-insurance.functions";
import { AdminQueueStatus } from "./AdminQueueStatus";

const evidence = z.array(z.object({
  id: z.uuid(),
  issuer: z.string(),
  expires_on: z.iso.date(),
  status: z.enum(["pending", "verified", "rejected"]),
  review_note: z.string().optional(),
}));
const db = supabase as unknown as SupabaseClient;
const bucket = "trainer-certificates";
const day = 86400000;

export function TrainerInsuranceEvidence({ owner, review = false }: { owner: string; review?: boolean }) {
  const [open, setOpen] = useState(false);
  return <details className="card min-w-0 space-y-3 p-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{review ? "Review trainer insurance" : "Professional liability insurance"}</summary>
    {open && <InsuranceDesk key={`${owner}:${review}`} owner={owner} review={review} />}
  </details>;
}

function InsuranceDesk({ owner, review }: { owner: string; review: boolean }) {
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const preview = useRef<Window | null>(null);
  useEffect(() => () => { preview.current?.close(); }, []);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // Keep the exact uploaded path across an interrupted registration response.
  const pending = useRef<{ file: File; path: string } | null>(null);
  const entries = useQuery({
    queryKey: ["trainer-insurance-evidence", owner, review],
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const query = db.from("trainer_insurance_evidence")
        .select("id,issuer,expires_on,status,review_note");
      const result = await (review ? query.eq("status", "pending") : query.eq("trainer_id", owner))
        .order("submitted_at", { ascending: false }).limit(50).abortSignal(signal);
      if (result.error) throw result.error;
      return evidence.parse(result.data);
    },
  });
  const state = entries.isFetching || entries.isPending ? "loading" : entries.isError ? "error" : "ready";
  async function action(operation: () => Promise<void>, success: string) {
    if (lock.current || !entries.isSuccess || entries.isFetching) return;
    lock.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== owner) throw new Error("Account changed");
      await operation();
      setFeedback({ text: success, error: false });
      await entries.refetch();
    } catch {
      setFeedback({ text: "Could not confirm the action. Verify your account and review the evidence before retrying.", error: true });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = form.querySelector<HTMLInputElement>('input[name="document"]')?.files?.[0];
    if (!file || !file.size || file.size > 10485760 ||
      !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFeedback({ text: "Choose a PDF or supported image under 10 MB.", error: true });
      return;
    }
    void action(async () => {
      if (pending.current?.file !== file) {
        const path = `${owner}/insurance/${crypto.randomUUID()}`;
        const uploaded = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
        if (uploaded.error) throw uploaded.error;
        pending.current = { file, path };
      }
      const submitted = await db.rpc("submit_trainer_insurance_evidence", {
        p_owner: owner, p_issuer: fields.get("issuer"), p_expires: fields.get("expires"), p_path: pending.current.path,
      });
      if (submitted.error) throw submitted.error;
      pending.current = null;
      form.reset();
    }, "Insurance evidence submitted for review.");
  }
  return <section aria-label={review ? "Insurance review queue" : "My insurance evidence"} className="space-y-3">
    <p className="text-sm text-muted-foreground">Evidence and renewal reminders only. This workspace does not change trainer eligibility.</p>
    {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
    <AdminQueueStatus state={state} label="insurance evidence" retry={() => void entries.refetch()}>
      {entries.data?.length === 0 && <p>{review ? "No insurance evidence is waiting for review." : "No insurance evidence submitted yet."}</p>}
      {entries.data?.map((row) => {
        const remaining = Math.floor((Date.parse(row.expires_on) - Date.now()) / day);
        return <article key={row.id} className="space-y-2 rounded border p-3 [overflow-wrap:anywhere]">
          <p>{row.issuer} · {row.status} · Expires {row.expires_on}</p>
          {!review && row.status === "verified" && remaining < 30 &&
            <p>{remaining < 0 ? "Coverage date passed. Submit updated evidence." : "Renewal is due within 30 days."}</p>}
          {row.review_note && <p className="whitespace-pre-wrap">Reviewer feedback: {row.review_note}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline" disabled={busy}
              onClick={async () => {
                if (lock.current) return;
                const tab = window.open("", "_blank");
                if (!tab) {
                  setFeedback({ error: true, text: "Allow a new tab to open the private document." });
                  return;
                }
                tab.opener = null;
                preview.current?.close();
                preview.current = tab;
                lock.current = true;
                setBusy(true);
                try {
                  const auth = await supabase.auth.getUser();
                  if (auth.error || auth.data.user?.id !== owner) throw new Error("Account changed");
                  const grant = await downloadTrainerInsuranceEvidence({ data: { owner, id: row.id } });
                  if (tab.closed) throw new Error("Evidence unavailable");
                  const stillAuthorized = await supabase.auth.getUser();
                  if (stillAuthorized.error || stillAuthorized.data.user?.id !== owner || tab.closed)
                    throw new Error("Account changed");
                  tab.location.replace(grant);
                } catch {
                  tab.close();
                  setFeedback({ error: true, text: "Could not open the private document. Review your session and try again." });
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              }}>Download private evidence</button>
          </div>
          {review && <fieldset className="space-y-2" disabled={busy}>
            <label className="block">Feedback for the trainer
              <textarea className="field block" maxLength={1000} value={notes[row.id] ?? ""}
                onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))} />
            </label>
            <div className="flex flex-wrap gap-2">
              {([true, false] as const).map((approve) => <button key={String(approve)} type="button"
                className="btn btn-outline" disabled={approve ? remaining < 0 : !(notes[row.id] ?? "").trim()}
                onClick={() => void action(async () => {
                  const result = await db.rpc("review_trainer_insurance_evidence_with_feedback", {
                    p_owner: owner, p_id: row.id, p_approved: approve, p_note: (notes[row.id] ?? "").trim(),
                  });
                  if (result.error) throw result.error;
                }, approve ? "Evidence verified." : "Evidence rejected.")}>{approve ? "Verify evidence" : "Reject evidence"}</button>)}
            </div>
          </fieldset>}
        </article>;
      })}
      {!review && <form onSubmit={submit}>
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label>Insurer <input className="field" name="issuer" maxLength={160} required /></label>
          <label>Expiration date <input className="field" type="date" name="expires" required /></label>
          <label>Private policy document <input className="field" type="file" name="document"
            accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
          <button type="submit" className="btn btn-primary">{busy ? "Submitting evidence…" : "Submit insurance evidence"}</button>
        </fieldset>
      </form>}
    </AdminQueueStatus>
  </section>;
}
