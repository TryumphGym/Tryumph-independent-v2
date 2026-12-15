import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { TRAINING_TIMES } from "@/lib/data";
import { useStore } from "@/lib/store";
import type { BusyRow } from "@/lib/availability";
import { SessionJoinButton } from "./SessionJoin";

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function TrainerCalendar({ owner }: { owner: string }) {
  return <CalendarForOwner key={owner} owner={owner} />;
}

function CalendarForOwner({ owner }: { owner: string }) {
  const { s, setExtra, uid } = useStore();
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [date, setDate] = useState("");
  const [time, setTime] = useState("ALL");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const mounted = useRef(false);
  const writing = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const calendar = useQuery({
    queryKey: ["trainer-availability", owner, dateKey(month)],
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const end = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 1));
      const result = await supabase.from("trainer_busy").select("day,time,source")
        .eq("trainer_id", owner).gte("day", dateKey(month)).lt("day", end)
        .order("day").order("time").abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const items = calendar.isSuccess ? calendar.data : [];
  const nameOf = (item: BusyRow) => {
    const kind = item.source === "booked" ? "oneonone" : item.source;
    const matching = s.extra.trainer.blocks.find((b) =>
      b.date === item.day && (b.time ?? "ALL") === item.time && b.kind === kind);
    if (item.source === "booked") return "1-on-1 session";
    if (item.source === "live") return matching?.label ?? "Live class";
    return matching?.label ?? "Personal block";
  };

  async function changeBlock(day: string, slot: string, remove = false) {
    if (writing.current || calendar.isFetching || !calendar.isSuccess) return;
    writing.current = true;
    setSaving(true);
    setNotice(undefined);
    try {
      const { data, error } = await supabase.auth.getUser();
      if (!mounted.current) return;
      if (error || data.user?.id !== owner || data.user.is_anonymous)
        throw new Error("Your account changed. Open the calendar again.");
      const result = remove
        ? await supabase.from("trainer_busy").delete().eq("trainer_id", owner)
          .eq("source", "personal").eq("day", day).eq("time", slot)
        : await supabase.from("trainer_busy").insert({ trainer_id: owner, day, time: slot, source: "personal" });
      if (!mounted.current) return;
      if (result.error) throw result.error.code === "23505"
        ? new Error("This time is already blocked or reserved. Choose a different time.")
        : new Error(remove ? "Could not remove the block. Try again." : "Could not block this time. Try again.");
      setExtra((current) => ({
        ...current,
        trainer: {
          ...current.trainer,
          blocks: [
            ...current.trainer.blocks.filter((b) =>
              b.kind !== "personal" || b.date !== day || (b.time ?? "ALL") !== slot),
            ...(remove ? [] : [{
              id: uid(), date: day, label: label.trim() || "Personal block",
              kind: "personal" as const, time: slot === "ALL" ? undefined : slot,
            }]),
          ],
        },
      }));
      if (!remove) setLabel("");
      setNotice({ error: false, text: remove ? "Personal block removed." : "Personal time blocked." });
      const selected = new Date(`${day}T12:00:00`);
      if (selected.getMonth() !== month.getMonth() || selected.getFullYear() !== month.getFullYear())
        setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
      else await calendar.refetch();
    } catch (error) {
      if (mounted.current) {
        setNotice({ error: true, text: error instanceof Error ? error.message : "Calendar change failed. Try again." });
        await calendar.refetch();
      }
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  function block(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (date) void changeBlock(date, time);
  }

  const duration = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: duration }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1));

  return (
    <section className="min-w-0 space-y-4" aria-label="Trainer availability calendar">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost" aria-label="Previous month" disabled={saving}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>←</button>
        <h2 className="font-display text-xl font-bold" aria-live="polite">
          {month.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </h2>
        <button type="button" className="btn btn-ghost" aria-label="Next month" disabled={saving}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>→</button>
      </div>
      <form className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-4" onSubmit={block}>
        <label className="min-w-0 text-sm">Date to block
          <input type="date" className="field block w-full" value={date} required disabled={saving} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="min-w-0 text-sm">Time to block
          <select className="field block w-full" value={time} disabled={saving} onChange={(e) => setTime(e.target.value)}>
            <option value="ALL">All day</option>
            {TRAINING_TIMES.map((slot) => <option key={slot}>{slot}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm">Private label (optional)
          <input className="field block w-full" maxLength={100} value={label} disabled={saving} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary self-end" disabled={!date || saving || calendar.isFetching || !calendar.isSuccess}>
          {saving ? "Saving…" : "Block time"}
        </button>
      </form>
      <p className="text-sm text-muted-foreground">Calendar blocks prevent new private bookings. Open Class management to change a live class.</p>
      {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      {calendar.isFetching && <p role="status">Loading calendar…</p>}
      {calendar.isError && <div className="space-y-2">
        <p role="alert">Could not load trainer availability.</p>
        <button type="button" className="btn btn-outline" disabled={calendar.isFetching}
          onClick={() => void calendar.refetch()}>Retry calendar</button>
      </div>}
      {calendar.isSuccess && items.length > 0 && (
        <details className="card min-w-0 p-3">
          <summary className="cursor-pointer font-semibold">Month grid</summary>
          <div className="mt-3 overflow-x-auto" role="region" aria-label="Availability by day" tabIndex={0}>
            <div className="grid min-w-[36rem] grid-cols-7 gap-1 text-sm">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <span className="p-1 text-center text-muted-foreground" key={day}>{day}</span>
              ))}
              {Array.from({ length: month.getDay() }, (_, i) => <div key={`offset-${i}`} aria-hidden="true" />)}
              {cells.map((day) => (
                <div className="min-w-0 rounded border border-border p-1" key={dateKey(day)}>
                  <time dateTime={dateKey(day)} className="font-semibold">{day.getDate()}</time>
                  {items.filter((entry) => entry.day === dateKey(day)).map((entry) => (
                    <p className="break-words text-xs" key={entry.time}>{nameOf(entry)}</p>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </details>
      )}
      {calendar.isSuccess && (items.length ? (
        <ul className="space-y-2">
          {items.map((entry) => (
            <li className="card flex flex-wrap items-center justify-between gap-2 p-3" key={`${entry.day}-${entry.time}`}>
              <div className="min-w-0 break-words">
                <p className="font-semibold">{nameOf(entry)}</p>
                <p className="text-sm text-muted-foreground">{entry.day} · {entry.time === "ALL" ? "All day" : `${entry.time} Central`}</p>
              </div>
              {entry.source === "booked" && <SessionJoinButton trainerId={owner}
                date={entry.day} time={entry.time} title="1-on-1 session" hostName={s.name} isTrainer />}
              {entry.source === "personal" && <button type="button" className="btn btn-outline"
                aria-label={`Remove block for ${entry.day} at ${entry.time === "ALL" ? "all day" : entry.time}`}
                disabled={saving || calendar.isFetching} onClick={() => void changeBlock(entry.day, entry.time, true)}>Remove block</button>}
            </li>
          ))}
        </ul>
      ) : <p>No events or personal blocks this month.</p>)}
    </section>
  );
}
