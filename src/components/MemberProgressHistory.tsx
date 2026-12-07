import { memberProgressMetrics as tracks } from "@/lib/member-progress-metrics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fromDisplayWeight, type Units } from "./Units";
import { asLocalCalendarInput } from "@/lib/member-calendar";

type Metric = keyof typeof tracks;
const bodyLocations = {
  waist: "Waist",
  hips: "Hips",
  chest: "Chest",
  upper_arm: "Upper arm",
  thigh: "Thigh",
};
type BodyLocation = keyof typeof bodyLocations;
const numberFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

function metricDisplay(metric: Metric, units: Units) {
  if (metric === "weight" || metric === "strength") {
    return {
      unit: units === "us" ? "lb" : "kg",
      factor: fromDisplayWeight(1, units),
    };
  }
  if (metric === "body_measurement") {
    return {
      unit: units === "us" ? "in" : "cm",
      factor: units === "us" ? 2.54 : 1,
    };
  }
  if (metric === "endurance") {
    return {
      unit: units === "us" ? "mi" : "km",
      factor: units === "us" ? 1.609344 : 1,
    };
  }
  return { unit: "/ 5", factor: 1 };
}

export function MemberProgressHistory({
  userId,
  units,
  goal,
}: {
  userId: string;
  units: Units;
  goal?: { id: string; title: string; metrics: Metric[] };
}) {
  const client = useQueryClient();
  const [metric, setMetric] = useState<Metric>(goal?.metrics[0] ?? "energy");
  const [date, setDate] = useState(() =>
    asLocalCalendarInput(new Date().toISOString()).slice(0, 10),
  );
  const [amount, setAmount] = useState("");
  const [detail, setDetail] = useState("");
  const [exercise, setExercise] = useState("");
  const [location, setLocation] = useState<BodyLocation>("waist");
  const [series, setSeries] = useState("");
  const [busy, setBusy] = useState(false);
  const retryId = useRef<{ fingerprint: string; id: string } | null>(null);
  const updating = useRef(false);
  const today = asLocalCalendarInput(new Date().toISOString()).slice(0, 10);
  const measurement = metricDisplay(metric, units);
  const history = useQuery({
    queryKey: ["private-member-progress", userId, metric, goal?.id ?? null],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const query = supabase
        .from("member_progress_entries")
        .select("id,measured_on,label,value,repetitions,minutes")
        .eq("user_id", userId)
        .eq("metric", metric)
        .order("measured_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(150);
      if (goal) query.eq("goal_id", goal.id);
      const result = await query.abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const entries = history.isSuccess ? history.data : [];
  const exerciseNames = [...new Set(entries.map((entry) => entry.label))];
  const active =
    series && exerciseNames.includes(series) ? series : exerciseNames[0];
  const chartEntries = entries
    .filter((entry) =>
      metric === "body_measurement"
        ? entry.label === location
        : metric === "strength"
          ? entry.label === active
          : true,
    )
    .flatMap((entry) =>
      entry.value === null
        ? []
        : [
            {
              day: entry.measured_on,
              value: Number((entry.value / measurement.factor).toFixed(2)),
            },
          ],
    )
    .reverse();

  async function modify(
    run: () => PromiseLike<{ error: unknown }>,
    onSaved?: () => void,
  ) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    try {
      const { error } = await run();
      if (error) throw error;
      const progressQuery = {
        queryKey: ["private-member-progress", userId, metric],
      };
      await client.cancelQueries(progressQuery);
      onSaved?.();
      await client.invalidateQueries(progressQuery);
    } catch {
      toast.error("Could not save the change to your progress history.");
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }

  function save() {
    if (updating.current) return;
    if (!date || date > today) {
      toast.error("Choose today or an earlier date.");
      return;
    }
    const numeric = Number(amount);
    const secondary = Number(detail);
    if (metric !== "victory" && (!amount.trim() || !Number.isFinite(numeric))) {
      toast.error("Enter a valid measurement.");
      return;
    }
    if (
      (metric === "strength" &&
        (!exercise.trim() || !Number.isInteger(secondary) || secondary < 1)) ||
      (metric === "endurance" &&
        (!Number.isFinite(secondary) || secondary <= 0)) ||
      (metric === "victory" && !detail.trim())
    ) {
      toast.error("Complete the details for this entry.");
      return;
    }
    const label =
      metric === "strength"
        ? exercise.trim()
        : metric === "body_measurement"
          ? location
          : metric === "victory"
            ? detail.trim()
            : "";
    const payload = {
      p_metric: metric,
      p_measured_on: date,
      p_label: label,
      ...(metric !== "victory"
        ? { p_value: numeric * measurement.factor }
        : {}),
      ...(metric === "strength" ? { p_repetitions: secondary } : {}),
      ...(metric === "endurance" ? { p_minutes: secondary } : {}),
    };
    const fingerprint = JSON.stringify([userId, goal?.id ?? null, payload]);
    const id = retryId.current?.fingerprint === fingerprint
      ? retryId.current.id
      : crypto.randomUUID();
    retryId.current = { fingerprint, id };
    const values = { ...payload, p_id: id };
    void modify(
      () =>
        goal
          ? supabase.rpc("save_member_goal_progress_entry", {
              ...values,
              p_goal: goal.id,
            })
          : supabase.rpc("save_member_progress_entry", values),
      () => {
        retryId.current = null;
        setAmount("");
        setDetail("");
        if (metric === "strength") setSeries(label);
      },
    );
  }

  return (
    <section
      className="card mb-6 space-y-4 p-5"
      aria-label={
        goal ? `Progress for ${goal.title}` : "Private progress history"
      }
    >
      {goal ? (
        <h3 className="text-lg font-semibold">Progress for {goal.title}</h3>
      ) : (
        <h2 className="text-lg font-semibold">Private progress history</h2>
      )}
      <p className="text-sm text-muted-foreground">
        {goal
          ? "Only entries linked to this goal appear here."
          : "Choose the measurements or victories that matter to you."}{" "}
        Your progress history is private.
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="flex flex-col gap-1">
          Progress type
          <select
            className="field"
            value={metric}
            disabled={busy}
            onChange={(event) => {
              setMetric(event.target.value as Metric);
              setAmount("");
              setDetail("");
              setSeries("");
              retryId.current = null;
            }}
          >
            {(goal?.metrics ?? (Object.keys(tracks) as Metric[])).map((key) => (
              <option key={key} value={key}>
                {tracks[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Entry date
          <input
            className="field"
            type="date"
            value={date}
            min="1900-01-01"
            max={today}
            required
            disabled={busy}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        {metric === "body_measurement" && (
          <label className="flex flex-col gap-1">
            Measurement location
            <select
              className="field"
              value={location}
              disabled={busy}
              onChange={(event) =>
                setLocation(event.target.value as BodyLocation)
              }
            >
              {Object.entries(bodyLocations).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {metric === "strength" && (
          <label className="flex flex-col gap-1">
            Exercise
            <input
              className="field"
              autoComplete="off"
              maxLength={80}
              value={exercise}
              required
              disabled={busy}
              onChange={(event) => setExercise(event.target.value)}
            />
          </label>
        )}
        {metric !== "victory" && (
          <label className="flex flex-col gap-1">
            {metric === "strength"
              ? "Resistance"
              : metric === "endurance"
                ? "Distance"
                : metric === "energy"
                  ? "Energy rating"
                  : "Measurement"}{" "}
            ({measurement.unit})
            <input
              className="field"
              type="number"
              min={metric === "energy" ? 1 : 0}
              max={metric === "energy" ? 5 : undefined}
              step={metric === "energy" ? 1 : "any"}
              value={amount}
              required
              disabled={busy}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
        )}
        {metric === "strength" || metric === "endurance" ? (
          <label className="flex flex-col gap-1">
            {metric === "strength" ? "Repetitions" : "Duration (minutes)"}
            <input
              className="field"
              type="number"
              min={metric === "strength" ? 1 : 0.01}
              max={metric === "strength" ? 999 : 1440}
              step={metric === "strength" ? 1 : 0.01}
              required
              value={detail}
              disabled={busy}
              onChange={(event) => setDetail(event.target.value)}
            />
          </label>
        ) : metric === "victory" ? (
          <label className="flex flex-col gap-1">
            What felt like a win?
            <input
              className="field"
              autoComplete="off"
              maxLength={200}
              required
              value={detail}
              disabled={busy}
              onChange={(event) => setDetail(event.target.value)}
            />
          </label>
        ) : null}
        <button className="btn btn-primary" disabled={busy}>
          Save private entry
        </button>
      </form>

      {history.isPending && <p role="status">Loading progress history…</p>}
      {history.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void history.refetch()}
        >
          Retry progress history
        </button>
      )}
      {history.isSuccess && !entries.length && (
        <p className="text-sm">No entries for this progress type yet.</p>
      )}
      {metric === "strength" && exerciseNames.length > 1 && (
        <label className="flex flex-wrap items-center gap-2">
          Chart exercise
          <select
            className="field"
            value={active}
            onChange={(event) => setSeries(event.target.value)}
          >
            {exerciseNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {chartEntries.length > 1 && (
        <div
          className="h-56 min-w-0"
          role="img"
          aria-label={`${tracks[metric]} entries over time`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartEntries} margin={{ left: -18, right: 14 }}>
              <CartesianGrid stroke="var(--border)" />
              <XAxis dataKey="day" interval="preserveStartEnd" />
              <YAxis domain={["auto", "auto"]} />
              <Tooltip />
              <Line
                name={tracks[metric]}
                dataKey="value"
                stroke="var(--primary)"
                unit={measurement.unit}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {entries.length > 0 && (
        <ul className="space-y-2" aria-label="Recent progress entries">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2"
            >
              <p>
                <time dateTime={entry.measured_on}>{entry.measured_on}</time>
                {" · "}
                {metric === "body_measurement"
                  ? `${bodyLocations[entry.label as BodyLocation]} · `
                  : metric === "strength"
                    ? `${entry.label} · `
                    : ""}
                {entry.value === null
                  ? entry.label
                  : `${numberFormat.format(entry.value / measurement.factor)} ${measurement.unit}`}
                {entry.repetitions !== null && ` · ${entry.repetitions} reps`}
                {entry.minutes !== null && ` · ${entry.minutes} min`}
                {metric === "endurance" &&
                  entry.minutes !== null &&
                  entry.value !== null && entry.value > 0 &&
                  ` · ${numberFormat.format((entry.minutes * measurement.factor) / entry.value)} min/${measurement.unit}`}
              </p>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Delete this private progress entry?")) {
                    void modify(() =>
                      supabase.rpc("delete_member_progress_entry", {
                        p_id: entry.id,
                      }),
                    );
                  }
                }}
              >
                Delete entry
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
