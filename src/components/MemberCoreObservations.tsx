import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { asLocalCalendarInput } from "@/lib/member-calendar";

const observationFields = {
  symptoms_discomfort: "Symptoms and discomfort",
  strength_stability: "Core strength and stability",
  doming_coning: "Doming or coning",
  breathing_exercise_progress: "Breathing and core exercise progress",
  healthcare_professional_notes:
    "Notes from a qualified healthcare professional",
} as const;

const observationSections = Object.keys(
  observationFields,
) as (keyof typeof observationFields)[];

export function MemberCoreObservations({ userId }: { userId: string }) {
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const updating = useRef(false);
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
        .select(
          "id,observed_on,method,above_cm,at_cm,below_cm,notes,symptoms_discomfort,strength_stability,doming_coning,breathing_exercise_progress,healthcare_professional_notes",
        )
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
    if (updating.current) return;
    updating.current = true;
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
      updating.current = false;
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
            entries are private by default. Under Coaching relationships you can share measurement
            values and dates with an individual trainer. Your notes and symptoms stay private.
            These entries do not diagnose a condition or establish recovery.
          </p>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (updating.current) return;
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
                symptoms_discomfort: String(
                  values.get("symptoms_discomfort") ?? "",
                ).trim(),
                strength_stability: String(
                  values.get("strength_stability") ?? "",
                ).trim(),
                doming_coning: String(values.get("doming_coning") ?? "").trim(),
                breathing_exercise_progress: String(
                  values.get("breathing_exercise_progress") ?? "",
                ).trim(),
                healthcare_professional_notes: String(
                  values.get("healthcare_professional_notes") ?? "",
                ).trim(),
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
              {observationSections.map((key) => (
                <label key={key}>
                  {observationFields[key]} (optional)
                  <textarea
                    name={key}
                    rows={2}
                    maxLength={1200}
                    className="field block w-full"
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
                  {observationSections.some((key) => entry[key]) && (
                    <dl className="space-y-2 text-sm">
                      {observationSections.map(
                        (key) =>
                          entry[key] && (
                            <div key={key}>
                              <dt className="font-medium">
                                {observationFields[key]}
                              </dt>
                              <dd className="whitespace-pre-wrap break-words">
                                {entry[key]}
                              </dd>
                            </div>
                          ),
                      )}
                    </dl>
                  )}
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
                            .eq("id", entry.id)
                            .select("id")
                            .single(),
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
