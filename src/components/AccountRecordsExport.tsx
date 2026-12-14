import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { downloadOwnJson } from "@/lib/account-data-download";

const sections = {
  profile: "Account profile",
  posts: "Your Trybe posts",
  sent_messages: "Messages you sent",
  class_admissions: "Live class reservations and attendance",
  program_purchases: "Program purchase receipts",
  membership_payments: "Membership payment receipts",
  checkout_receipts: "Token, live class and legacy booking receipts",
  private_receipts: "Private coaching receipts",
  coaching_access: "Coaching data access history",
  live_completion_marks: "Your private live class completion marks",
};
const schema = z.object({
  section: z.string(),
  records: z.array(z.json()),
  next_cursor: z.uuid().nullable(),
});

export function AccountRecordsExport({ owner, member = false }: { owner: string; member?: boolean }) {
  const [section, setSection] = useState<keyof typeof sections>("profile");
  const [cursor, setCursor] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const heading = useId();
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current || done) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(false);
    setStatus("");
    try {
      const result = await supabase
        .rpc("export_my_account_records", {
          p_account: owner,
          p_section: section,
          ...(cursor ? { p_after: cursor } : {}),
        })
        .abortSignal(controller.signal);
      controller.signal.throwIfAborted();
      if (result.error) throw result.error;
      const payload = schema.parse(result.data);
      if (payload.section !== section)
        throw new Error("Unexpected record section");
      if (payload.records.length) {
        await downloadOwnJson(
          owner,
          controller.signal,
          `tryumph-${section}-${page}.json`,
          {
            section,
            page,
            records: payload.records,
          },
        );
        setStatus(
          payload.next_cursor
            ? "Download started. More records are available."
            : "Download started. This is the last page.",
        );
      } else {
        setStatus("No records are available in this section.");
      }
      setCursor(payload.next_cursor);
      setPage(page + 1);
      setDone(!payload.next_cursor);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function reset() {
    setCursor(null);
    setPage(1);
    setDone(false);
    setStatus("");
    setError(false);
  }
  return (
    <section className="card mb-6 space-y-3 p-5" aria-labelledby={heading}>
      <h2 id={heading} className="text-lg font-semibold">
        Download account records
      </h2>
      <p className="text-sm text-muted-foreground">
        Choose a record type to download up to 100 records at a time. Keep these
        files private. Payment summaries exclude payment methods. Message
        exports contain your own sent text.
      </p>
      <label className="block">
        Record type
        <select
          className="field"
          value={section}
          disabled={busy}
          onChange={(event) => {
            setSection(event.target.value as keyof typeof sections);
            reset();
          }}
        >
          {Object.entries(sections).filter(([key]) => member || key !== "live_completion_marks").map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn btn-outline"
        disabled={busy}
        onClick={() => {
          if (done) reset();
          else void download();
        }}
      >
        {busy
          ? "Preparing download…"
          : done
            ? "Start over"
            : `Download page ${page}`}
      </button>
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert">Could not prepare your account records. Try again.</p>
      )}
    </section>
  );
}
