import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

const schema = z.object({
  completions: z
    .number()
    .int()
    .min(10)
    .refine((value) => value % 10 === 0)
    .nullable(),
});
const monthLabel = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function CreatorWorkoutCompletionMetric({ owner }: { owner: string }) {
  const [months] = useState(() => {
    const now = new Date();
    return Array.from({ length: 12 }, (_, index) => {
      const month = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index - 1, 1),
      );
      return {
        value: month.toISOString().slice(0, 10),
        label: monthLabel.format(month),
      };
    });
  });
  const [month, setMonth] = useState(months[0]!.value);
  const report = useQuery({
    queryKey: ["creator-workout-completions", owner, month],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("creator_workout_completion_metric", {
          p_owner: owner,
          p_month: month,
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return schema.parse(result.data);
    },
  });

  return (
    <section
      className="card p-4 space-y-2"
      aria-label="Opt-in workout completion metrics"
    >
      <h3 className="font-semibold">Self-reported workout completions</h3>
      <label className="grid gap-1 text-sm sm:max-w-xs">
        Completed UTC calendar month
        <select
          className="field"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
        >
          {months.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {report.isPending ? (
        <p role="status">Loading completion metrics…</p>
      ) : report.isError ? (
        <p role="alert">
          Completion metrics unavailable.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void report.refetch()}
          >
            Retry completions
          </button>
        </p>
      ) : (
        <p className="text-xl font-semibold">
          {report.data.completions === null
            ? "Insufficient data"
            : `At least ${report.data.completions}`}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Counts current completion marks voluntarily shared during this completed
        UTC calendar month for approved public workouts. Requires at least ten
        distinct members, rounded down to tens. Withdrawn marks disappear. These
        counts describe self-reported marks and do not determine earnings.
      </p>
    </section>
  );
}
