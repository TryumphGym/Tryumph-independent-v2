import { memberProgressMetrics } from "@/lib/member-progress-metrics";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MemberGoalMilestones } from "./MemberGoalMilestones";
import { MemberProgressHistory } from "./MemberProgressHistory";
import type { Units } from "./Units";

type GoalMetric = keyof typeof memberProgressMetrics;

function isGoalMetric(metric: string): metric is GoalMetric {
  return Object.hasOwn(memberProgressMetrics, metric);
}

export function MemberFitnessGoals({
  userId,
  units = "us",
}: {
  userId: string;
  units?: Units;
}) {
  const heading = useId();
  const field = useId();
  const [title, setTitle] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [openProgress, setOpenProgress] = useState<string>();
  const [openMilestones, setOpenMilestones] = useState<string>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<{
    id: string;
    title: string;
    metrics: string[];
  } | null>(null);
  const goals = useQuery({
    queryKey: ["member-fitness-goals", userId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("member_fitness_goals")
        .select("id,title,completed,metrics")
        .eq("user_id", userId)
        .order("completed")
        .order("created_at", { ascending: false })
        .order("id")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  function clearEditor() {
    pending.current = null;
    setEditing(undefined);
    setTitle("");
    setMetrics([]);
  }

  async function change(
    request: () => PromiseLike<{ error: unknown }>,
    message: string,
    clear = false,
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await request();
      if (result.error) throw result.error;
      if (clear) clearEditor();
      setNotice(message);
      await goals.refetch();
    } catch {
      setError("Could not update your goals. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    if (editing) {
      void change(
        () =>
          supabase
            .from("member_fitness_goals")
            .update({ title: trimmed, metrics })
            .eq("user_id", userId)
            .eq("id", editing)
            .select("id")
            .single(),
        "Goal updated.",
        true,
      );
      return;
    }
    const entry =
      pending.current?.title === trimmed &&
      pending.current.metrics.join() === metrics.join()
        ? pending.current
        : { title: trimmed, metrics, id: crypto.randomUUID() };
    pending.current = entry;
    void change(
      () =>
        supabase
          .from("member_fitness_goals")
          .upsert(
            { ...entry, user_id: userId },
            { onConflict: "user_id,id", ignoreDuplicates: true },
          ),
      "Goal added.",
      true,
    );
  }

  return (
    <section className="card mb-6 space-y-4 p-5" aria-labelledby={heading}>
      <h2 id={heading} className="text-lg font-semibold">
        Fitness goals
      </h2>
      <p className="text-sm text-muted-foreground">
        Track several goals privately, from building strength to having more
        energy for everyday life.
      </p>
      {goals.isPending && <p role="status">Loading fitness goals…</p>}
      {goals.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void goals.refetch()}
        >
          Retry loading fitness goals
        </button>
      )}
      {goals.isSuccess && (
        <>
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label htmlFor={field}>{editing ? "Edit goal" : "New goal"}</label>
            <div className="flex flex-wrap gap-2">
              <input
                id={field}
                className="field min-w-0 flex-1"
                maxLength={120}
                required
                value={title}
                disabled={busy}
                onChange={(event) => setTitle(event.currentTarget.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || !title.trim()}
              >
                {editing ? "Save changes" : "Add goal"}
              </button>
              {editing && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={clearEditor}
                >
                  Cancel
                </button>
              )}
            </div>
            <fieldset
              disabled={busy}
              className="flex flex-wrap gap-x-4 gap-y-2"
            >
              <legend>Progress to track for this goal (optional)</legend>
              {Object.entries(memberProgressMetrics).map(([metric, label]) => (
                <label key={metric} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={metrics.includes(metric)}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setMetrics((previous) =>
                        checked
                          ? [...previous, metric]
                          : previous.filter((value) => value !== metric),
                      );
                    }}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          </form>
          {goals.data.length === 0 && <p>No fitness goals yet.</p>}
          <ul className="space-y-2">
            {goals.data.map((goal) => {
              const allowedMetrics = goal.metrics.filter(isGoalMetric);
              const expanded = openProgress === goal.id;
              return (
                <li
                  key={goal.id}
                  className="space-y-2 rounded border border-border p-3"
                >
                  <p className="break-words font-medium">{goal.title}</p>
                  <p className="text-sm">
                    {goal.completed ? "Completed" : "In progress"}
                  </p>
                  {allowedMetrics.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm">
                        Tracking{" "}
                        {allowedMetrics
                          .map((metric) => memberProgressMetrics[metric])
                          .join(", ")}
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline"
                        aria-expanded={expanded}
                        onClick={() =>
                          setOpenProgress(expanded ? undefined : goal.id)
                        }
                      >
                        {expanded ? "Close" : "Open"} progress for {goal.title}
                      </button>
                      {expanded && (
                        <MemberProgressHistory
                          key={`${goal.id}:${allowedMetrics.join(",")}`}
                          userId={userId}
                          units={units}
                          goal={{
                            id: goal.id,
                            title: goal.title,
                            metrics: allowedMetrics,
                          }}
                        />
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() =>
                      setOpenMilestones(
                        openMilestones === goal.id ? undefined : goal.id,
                      )
                    }
                    aria-expanded={openMilestones === goal.id}
                  >
                    {openMilestones === goal.id ? "Close" : "Open"} milestones
                    for {goal.title}
                  </button>
                  {openMilestones === goal.id && (
                    <MemberGoalMilestones
                      key={goal.id}
                      userId={userId}
                      goalId={goal.id}
                      goalTitle={goal.title}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      aria-label={`${goal.completed ? "Reopen" : "Complete"} ${goal.title}`}
                      onClick={() =>
                        void change(
                          () =>
                            supabase
                              .from("member_fitness_goals")
                              .update({ completed: !goal.completed })
                              .eq("user_id", userId)
                              .eq("id", goal.id)
                              .select("id")
                              .single(),
                          goal.completed ? "Goal reopened." : "Goal completed.",
                        )
                      }
                    >
                      {goal.completed ? "Reopen" : "Complete"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      aria-label={`Edit ${goal.title}`}
                      onClick={() => {
                        setEditing(goal.id);
                        setTitle(goal.title);
                        setMetrics(goal.metrics ?? []);
                        document.getElementById(field)?.focus();
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      aria-label={`Delete ${goal.title}`}
                      onClick={() => {
                        if (
                          !window.confirm(
                            "Delete this goal and its milestones? Your progress entries will stay in your private journal.",
                          )
                        )
                          return;
                        void change(
                          () =>
                            supabase
                              .from("member_fitness_goals")
                              .delete()
                              .eq("user_id", userId)
                              .eq("id", goal.id),
                          "Goal deleted.",
                          editing === goal.id,
                        );
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
