import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function MemberAccountability({ userId }: { userId: string }) {
  return <ActivityForMember key={userId} userId={userId} />;
}

function ActivityForMember({ userId }: { userId: string }) {
  const heading = useId();
  const goalInputId = useId();
  const workoutInputId = useId();
  const workoutInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [goalDraft, setGoalDraft] = useState<string>();
  const [workout, setWorkout] = useState("");
  const [activityOn, setActivityOn] = useState("");
  const [duration, setDuration] = useState("");
  const [intensity, setIntensity] = useState("");
  const [notes, setNotes] = useState("");
  const [editing, setEditing] = useState<string>();
  useEffect(() => {
    if (editing) workoutInput.current?.focus();
  }, [editing]);
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);
  const [page, setPage] = useState(0);
  const pendingWorkout = useRef<{ id: string; fingerprint: string } | null>(
    null,
  );
  const activity = useQuery({
    queryKey: ["private-member-activity", userId, page],
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const [goal, workouts] = await Promise.all([
        supabase
          .from("member_personal_goals")
          .select("goal")
          .eq("user_id", userId)
          .abortSignal(signal)
          .maybeSingle(),
        supabase
          .from("member_workout_log")
          .select(
            "id,title,logged_at,activity_on,duration_minutes,intensity,notes",
          )
          .eq("user_id", userId)
          .order("logged_at", { ascending: false })
          .order("id", { ascending: false })
          .range(page * 5, page * 5 + 5)
          .abortSignal(signal),
      ]);
      if (goal.error) throw goal.error;
      if (workouts.error) throw workouts.error;
      return {
        goal: goal.data?.goal ?? "",
        workouts: workouts.data.slice(0, 5),
        hasNext: workouts.data.length > 5,
      };
    },
  });

  const data = activity.isSuccess ? activity.data : undefined;
  const summary = useQuery({
    queryKey: ["private-manual-workout-summary", userId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("manual_workout_summary_for_account", { p_owner: userId })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data[0] ?? null;
    },
  });

  async function saveGoal() {
    if (goalDraft === undefined || !data || updating.current) return;
    updating.current = true;
    setBusy(true);
    try {
      const { error } = await supabase.from("member_personal_goals").upsert({
        user_id: userId,
        goal: goalDraft.trim(),
      });
      if (error) throw error;
      if (!mounted.current) return;
      await activity.refetch();
      if (!mounted.current) return;
      setGoalDraft(undefined);
      toast.success("Goal saved");
    } catch {
      if (mounted.current) toast.error("Could not save your goal");
    } finally {
      updating.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function resetWorkout() {
    pendingWorkout.current = null;
    setEditing(undefined);
    setWorkout("");
    setActivityOn("");
    setDuration("");
    setIntensity("");
    setNotes("");
  }

  async function logWorkout() {
    const title = workout.trim();
    if (!title || !data || updating.current) return;
    updating.current = true;
    setBusy(true);
    const fields = {
      title,
      activity_on: activityOn || null,
      duration_minutes: duration ? Number(duration) : null,
      intensity: intensity || null,
      notes: notes.trim(),
    };
    const fingerprint = JSON.stringify(fields);
    const id =
      pendingWorkout.current?.fingerprint === fingerprint
        ? pendingWorkout.current.id
        : crypto.randomUUID();
    pendingWorkout.current = { id, fingerprint };
    try {
      const { error } = editing
        ? await supabase
            .from("member_workout_log")
            .update(fields)
            .eq("user_id", userId)
            .eq("id", editing)
            .select("id")
            .single()
        : await supabase
            .from("member_workout_log")
            .upsert(
              { user_id: userId, id, ...fields },
              { onConflict: "user_id,id", ignoreDuplicates: true },
            );
      if (error) throw error;
      if (!mounted.current) return;
      resetWorkout();
      if (!editing && page > 0) setPage(0);
      else await activity.refetch();
      if (!mounted.current) return;
      void summary.refetch();
      toast.success(editing ? "Workout updated" : "Workout logged");
    } catch {
      if (mounted.current) toast.error("Could not save your workout. Try again.");
    } finally {
      updating.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function deleteWorkout(id: string) {
    if (!data?.workouts.some((entry) => entry.id === id) || updating.current ||
      !window.confirm("Delete this private workout?")) return;
    updating.current = true;
    setBusy(true);
    try {
      const result = await supabase
        .from("member_workout_log")
        .delete()
        .eq("user_id", userId)
        .eq("id", id)
        .select("id")
        .single();
      if (result.error) throw result.error;
      if (!mounted.current) return;
      if (editing === id) resetWorkout();
      if (page > 0 && data?.workouts.length === 1) setPage(page - 1);
      else await activity.refetch();
      if (!mounted.current) return;
      void summary.refetch();
      toast.success("Workout deleted");
    } catch {
      if (mounted.current) toast.error("Could not delete your workout. Try again.");
    } finally {
      updating.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section
      className="card mb-6 min-w-0 space-y-4 p-4 sm:p-5"
      aria-labelledby={heading}
    >
      <h2 id={heading} className="text-lg font-semibold">
        Private goals and workouts
      </h2>
      <p className="text-sm text-muted-foreground">
        Your self-reported workouts are private and tracked separately from your
        login streak.
      </p>
      <div aria-label="Self-reported workout totals">
        {summary.isPending && <p role="status">Loading workout totals…</p>}
        {summary.isError && (
          <p role="alert">
            Workout totals are unavailable.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void summary.refetch()}
            >
              Retry totals
            </button>
          </p>
        )}
        {summary.isSuccess && !summary.data && <p>No workout totals available yet.</p>}
        {summary.isSuccess && summary.data && (
          <>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt>Last 7 days</dt>
                <dd className="font-semibold">{summary.data.week_workouts}</dd>
              </div>
              <div>
                <dt>Last 30 days</dt>
                <dd className="font-semibold">{summary.data.month_workouts}</dd>
              </div>
              <div>
                <dt>All time</dt>
                <dd className="font-semibold">
                  {summary.data.lifetime_workouts}
                </dd>
              </div>
            </dl>
            <p className="mt-1 text-xs text-muted-foreground">
              Self-reported workouts only. Date boundaries use UTC.
            </p>
          </>
        )}
      </div>
      {activity.isPending && <p role="status">Loading goals and workouts…</p>}
      {activity.isError && (
        <div role="alert" className="space-y-2">
          <p>Could not load your private goals and workouts.</p>
          <button type="button" className="btn btn-outline" disabled={activity.isFetching}
            onClick={() => void activity.refetch()}>Retry loading goals and workouts</button>
        </div>
      )}
      {data && (
        <>
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveGoal();
            }}
          >
            <label htmlFor={goalInputId}>My current goal</label>
            <div className="flex flex-wrap gap-2">
              <input
                id={goalInputId}
                className="field min-w-0 flex-1"
                maxLength={200}
                disabled={busy}
                value={goalDraft ?? data.goal}
                onChange={(event) => setGoalDraft(event.target.value)}
              />
              <button
                className="btn btn-outline"
                disabled={busy || goalDraft === undefined}
              >
                Save goal
              </button>
            </div>
          </form>
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void logWorkout();
            }}
          >
            <label htmlFor={workoutInputId}>Workout description</label>
            <div className="flex flex-wrap gap-2">
              <input
                id={workoutInputId}
                ref={workoutInput}
                className="field min-w-0 flex-1"
                maxLength={120}
                disabled={busy}
                value={workout}
                onChange={(event) => setWorkout(event.target.value)}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <label>
                Activity date
                <input
                  className="field"
                  type="date"
                  min="1900-01-01"
                  value={activityOn}
                  disabled={busy}
                  onChange={(event) => setActivityOn(event.currentTarget.value)}
                />
              </label>
              <label>
                Duration (minutes)
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={1440}
                  value={duration}
                  disabled={busy}
                  onChange={(event) => setDuration(event.currentTarget.value)}
                />
              </label>
              <label>
                Intensity
                <select
                  className="field"
                  value={intensity}
                  disabled={busy}
                  onChange={(event) => setIntensity(event.currentTarget.value)}
                >
                  <option value="">Unspecified</option>
                  <option value="light">Light</option>
                  <option value="moderate">Moderate</option>
                  <option value="vigorous">Vigorous</option>
                </select>
              </label>
            </div>
            <label className="block">
              Private notes
              <textarea
                className="field"
                value={notes}
                maxLength={1000}
                disabled={busy}
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn btn-primary"
                disabled={busy || !workout.trim()}
              >
                {editing ? "Save workout changes" : "Log workout"}
              </button>
              {editing && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={busy}
                  onClick={resetWorkout}
                >
                  Cancel workout editing
                </button>
              )}
            </div>
          </form>
          {data.workouts.length === 0 && <p>No private workouts logged yet.</p>}
          {data.workouts.length > 0 && (
            <div>
              <h3 className="font-medium">Recent workouts</h3>
              <ul className="space-y-1 text-sm">
                {data.workouts.map((entry) => (
                  <li key={entry.id} className="break-words [overflow-wrap:anywhere]">
                    {entry.title} ·{" "}
                    {entry.activity_on ??
                      new Date(entry.logged_at).toLocaleDateString()}
                    {entry.duration_minutes != null &&
                      ` · ${entry.duration_minutes} min`}
                    {entry.intensity && ` · ${entry.intensity}`}
                    {entry.notes && (
                      <p className="break-words">{entry.notes}</p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        className="underline"
                        disabled={busy}
                        aria-label={`Edit workout ${entry.title}`}
                        onClick={() => {
                          resetWorkout();
                          setEditing(entry.id);
                          setWorkout(entry.title);
                          setActivityOn(entry.activity_on ?? "");
                          setDuration(entry.duration_minutes?.toString() ?? "");
                          setIntensity(entry.intensity ?? "");
                          setNotes(entry.notes);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="underline"
                        disabled={busy}
                        aria-label={`Delete workout ${entry.title}`}
                        onClick={() => void deleteWorkout(entry.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(page > 0 || data.hasNext) && (
            <nav
              className="flex flex-wrap items-center gap-3"
              aria-label="Private workout history pages"
            >
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || !!editing || page === 0}
                onClick={() => setPage(page - 1)}
              >
                Newer workouts
              </button>
              <span>Page {page + 1}</span>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || !!editing || !data.hasNext}
                onClick={() => setPage(page + 1)}
              >
                Older workouts
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
