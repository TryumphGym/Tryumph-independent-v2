import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { changeEducationQualification, readEducationQualifications } from "@/lib/education-qualifications.functions";
import { AdminQueueStatus } from "./AdminQueueStatus";

type Change = Parameters<typeof changeEducationQualification>[0]["data"];

export function FounderEducationQualifications({ owner }: { owner: string }) {
  const [subject, setSubject] = useState("");
  const [lookupError, setLookupError] = useState(false);
  const [open, setOpen] = useState(false);
  return <details className="card min-w-0 space-y-3 p-4" onToggle={(event) => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setSubject("");
  }}>
    <summary className="cursor-pointer font-semibold">Education qualifications</summary>
    {open && <>
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault();
        const field = new FormData(event.currentTarget).get("subject");
        const id = z.uuid().safeParse(typeof field === "string" ? field.trim().toLowerCase() : field);
        setLookupError(!id.success);
        if (id.success) setSubject(id.data);
      }}>
        <label className="block">Exact account ID
          <input name="subject" className="field block" required pattern="[a-fA-F0-9-]{36}" maxLength={36}
            title="Enter the 36-character account UUID" onChange={() => { setSubject(""); setLookupError(false); }} />
        </label>
        {lookupError && <p role="alert">Enter a valid account ID.</p>}
        <button type="submit" className="btn btn-outline">Find qualifications</button>
      </form>
      {subject && <SubjectDesk key={subject} owner={owner} subject={subject} />}
    </>}
  </details>;
}

function SubjectDesk({ owner, subject }: { owner: string; subject: string }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string>();
  const pending = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const lock = useRef(false);
  const query = useQuery({
    queryKey: ["education-qualifications", owner, subject],
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: () => readEducationQualifications({ data: { owner, subject } }),
  });
  const state = query.isFetching || query.isPending ? "loading" : query.isError ? "error" : "ready";

  async function change(data: Omit<Extract<Change, { action: "attest" }>, "requestId"> |
    Omit<Extract<Change, { action: "revoke" }>, "requestId">, onSuccess?: () => void) {
    if (lock.current || state !== "ready") return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const signature = JSON.stringify(data);
    if (pending.current?.signature !== signature) pending.current = { signature, requestId: crypto.randomUUID() };
    try {
      await changeEducationQualification({ data: { ...data, requestId: pending.current.requestId } });
      pending.current = undefined;
      setConfirm(undefined);
      onSuccess?.();
      setNotice(data.action === "attest" ? "Qualification recorded." : "Qualification revoked.");
      await query.refetch();
    } catch {
      setError("Could not confirm the change. Check the record or retry the same action.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function attest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const expiry = Date.parse(String(fields.get("expires")) + "T00:00:00Z");
    const reference = String(fields.get("reference")).trim();
    if (!reference || !Number.isFinite(expiry) || expiry <= Date.now()) {
      setError("Enter a verified reference and a future expiration date.");
      return;
    }
    const kind = fields.get("kind") === "reviewer" ? "reviewer" : "author";
    const scope = fields.get("scope") === "clinical_education" ? "clinical_education" : "fitness_education";
    void change({ owner, subject, action: "attest", kind, scope, reference, expiresAt: new Date(expiry).toISOString() }, () => form.reset());
  }

  return <section aria-label="Qualification records" className="space-y-3">
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <AdminQueueStatus state={state} label="qualification records" retry={() => void query.refetch()}>
      {query.data === null && <p>No matching account was found.</p>}
      {query.data && <>
        <h3 className="font-semibold break-words">{query.data.name} · {query.data.role}</h3>
        {query.data.records.length === 0 && <p>No qualifications recorded.</p>}
        <ul className="space-y-2">{query.data.records.map((row) => {
          const revoked = row.revokedAt !== null;
          const expired = Date.parse(row.expiresAt) <= Date.now();
          return <li key={row.id} className="rounded border p-3">
            <p>{row.kind === "author" ? "Author" : "Reviewer"} · {row.scope === "fitness_education" ? "Fitness education" : "Clinical education"}</p>
            <p>{revoked ? "Revoked" : expired ? "Expired" : "Current"} · Expires {row.expiresAt.slice(0, 10)} UTC</p>
            {!revoked && subject !== owner && (confirm === row.id ? <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() =>
                void change({ owner, subject, action: "revoke", kind: row.kind, qualification: row.id })}>Confirm revocation</button>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setConfirm(undefined)}>Keep qualification</button>
            </div> : <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setConfirm(row.id)}>
              Revoke {row.kind} qualification
            </button>)}
          </li>;
        })}</ul>
        {subject === owner ? <p>Another authorized operator must manage your qualifications.</p> : <form onSubmit={attest}>
          <fieldset disabled={busy} className="grid min-w-0 gap-2">
            <legend className="font-semibold">Record a verified qualification</legend>
            <p>Record only evidence that has already been independently verified. This does not approve or publish educational material.</p>
            <label>Permission<select className="field block" name="kind">
              {query.data.role === "trainer" && <option value="author">Author</option>}
              <option value="reviewer">Reviewer</option>
            </select></label>
            <label>Professional scope<select className="field block" name="scope">
              <option value="fitness_education">Fitness education</option>
              <option value="clinical_education">Clinical education</option>
            </select></label>
            <label>Verified evidence reference<input className="field block" name="reference" required maxLength={500} /></label>
            <label>Expiration date (UTC)<input className="field block" name="expires" type="date" required /></label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" required />
              I have independently verified the evidence and its scope.
            </label>
            <button type="submit" className="btn btn-primary">{busy ? "Confirming…" : "Record qualification"}</button>
          </fieldset>
        </form>}
      </>}
    </AdminQueueStatus>
  </section>;
}
