import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { asLocalCalendarInput } from "@/lib/member-calendar";

export function MemberCoreObservations({ userId }: { userId: string }) {
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const today = asLocalCalendarInput(new Date().toISOString()).slice(0, 10);
  const entries = useQuery({
    queryKey: ["member-core-observations", userId],
    enabled: open,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("member_core_observations")
        .select("id,observed_on,method,above_cm,at_cm,below_cm,notes")
        .eq("user_id", userId)
        .order("observed_on", { ascending: false })
        .order("id")
        .limit(50)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  async function change(
    run: () => PromiseLike<{ error: unknown }>,
    success: string,
    after?: () => void,
  ) {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setFailed(false);
    try {
      const result = await run();
      if (result.error) throw result.error;
      after?.();
      await entries.refetch();
      setStatus(success);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="card mb-6 space-y-4 p-5"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary id={heading} className="cursor-pointer font-semibold">
        Private diastasis recti observations
      </summary>
      {open && (
        <section aria-labelledby={heading} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Record approximate observations for your own reference. These
            entries are private and do not diagnose a condition or establish
            recovery.
          </p>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const optional = (field: string) => {
                const raw = String(values.get(field) ?? "").trim();
                return raw ? Number(raw) : null;
              };
              const row = {
                user_id: userId,
                observed_on: String(values.get("date") ?? ""),
                method: String(values.get("method") ?? "").trim(),
                above_cm: optional("above_cm"),
                at_cm: optional("at_cm"),
                below_cm: optional("below_cm"),
                notes: String(values.get("notes") ?? "").trim(),
              };
              const key = JSON.stringify(row);
              const id =
                pending.current?.key === key
                  ? pending.current.id
                  : crypto.randomUUID();
              pending.current = { key, id };
              void change(
                () =>
                  supabase
                    .from("member_core_observations")
                    .upsert(
                      { ...row, id },
                      { onConflict: "user_id,id", ignoreDuplicates: true },
                    ),
                "Observation saved.",
                () => {
                  pending.current = null;
                  form.reset();
                },
              );
            }}
          >
            <fieldset
              disabled={busy}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <label>
                Observation date
                <input
                  name="date"
                  type="date"
                  className="field block"
                  defaultValue={today}
                  min="1900-01-01"
                  max={today}
                  required
                />
              </label>
              <label>
                Measurement method
                <input
                  name="method"
                  className="field block"
                  maxLength={100}
                  required
                />
              </label>
              {(
                [
                  ["above_cm", "Above belly button (cm)"],
                  ["at_cm", "At belly button (cm)"],
                  ["below_cm", "Below belly button (cm)"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    name={key}
                    type="number"
                    min="0"
                    max="50"
                    step=".01"
                    className="field block"
                  />
                </label>
              ))}
              <label className="sm:col-span-2">
                Optional notes
                <textarea
                  name="notes"
                  rows={3}
                  maxLength={1200}
                  className="field block"
                  placeholder="Symptoms, stability, breathing, exercises, or notes from a healthcare professional"
                />
              </label>
              <button className="btn btn-primary" type="submit">
                Save observation
              </button>
            </fieldset>
          </form>
          {entries.isPending && (
            <p role="status">Loading private observations…</p>
          )}
          {entries.isError && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void entries.refetch()}
            >
              Retry loading observations
            </button>
          )}
          {entries.isSuccess && entries.data.length === 0 && (
            <p>No observations yet.</p>
          )}
          {entries.isSuccess && entries.data.length > 0 && (
            <ul className="space-y-2">
              {entries.data.map((entry) => (
                <li
                  className="space-y-1 rounded border border-border p-3"
                  key={entry.id}
                >
                  <p className="break-words">
                    <time dateTime={entry.observed_on}>
                      {entry.observed_on}
                    </time>{" "}
                    · {entry.method}
                  </p>
                  <p>
                    Above {entry.above_cm ?? "—"} · At {entry.at_cm ?? "—"} ·
                    Below {entry.below_cm ?? "—"} cm
                  </p>
                  {entry.notes && (
                    <p className="whitespace-pre-wrap break-words">
                      {entry.notes}
                    </p>
                  )}
                  <button
                    className="btn btn-outline"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm("Delete this private observation?"))
                        return;
                      void change(
                        () =>
                          supabase
                            .from("member_core_observations")
                            .delete()
                            .eq("user_id", userId)
                            .eq("id", entry.id),
                        "Observation deleted.",
                      );
                    }}
                  >
                    Delete observation
                  </button>
                </li>
              ))}
            </ul>
          )}
          {status && <p role="status">{status}</p>}
          {failed && <p role="alert">Could not save the change. Try again.</p>}
        </section>
      )}
    </details>
  );
}
