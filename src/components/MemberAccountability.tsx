import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function MemberAccountability({ userId }: { userId: string }) {
  const [goalDraft, setGoalDraft] = useState<string>();
  const [workout, setWorkout] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingWorkout = useRef<{ id: string; title: string } | null>(null);
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["private-member-activity", userId],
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
          .select("id,title,logged_at")
          .eq("user_id", userId)
          .order("logged_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(5)
          .abortSignal(signal),
      ]);
      if (goal.error) throw goal.error;
      if (workouts.error) throw workouts.error;
      return { goal: goal.data?.goal ?? "", workouts: workouts.data };
    },
  });

  async function saveGoal() {
    if (goalDraft === undefined) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("member_personal_goals").upsert({
        user_id: userId,
        goal: goalDraft.trim(),
      });
      if (error) throw error;
      await refetch();
      setGoalDraft(undefined);
      toast.success("Goal saved");
    } catch {
      toast.error("Could not save your goal");
    } finally {
      setBusy(false);
    }
  }

  async function logWorkout() {
    const title = workout.trim();
    if (!title) return;
    setBusy(true);
    const entry =
      pendingWorkout.current?.title === title
        ? pendingWorkout.current
        : { id: crypto.randomUUID(), title };
    pendingWorkout.current = entry;
    try {
      const { error } = await supabase
        .from("member_workout_log")
        .upsert(
          { user_id: userId, ...entry },
          { onConflict: "user_id,id", ignoreDuplicates: true },
        );
      if (error) throw error;
      pendingWorkout.current = null;
      setWorkout("");
      await refetch();
      toast.success("Workout logged");
    } catch {
      toast.error("Could not save your workout. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="card mb-6 space-y-4 p-5"
      aria-labelledby="private-activity-heading"
    >
      <h2 id="private-activity-heading" className="text-lg font-semibold">
        Private goals and workouts
      </h2>
      <p className="text-sm text-muted-foreground">
        Your self-reported workouts are private and tracked separately from your
        login streak.
      </p>
      {isPending && <p role="status">Loading goals and workouts…</p>}
      {isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void refetch()}
        >
          Retry loading goals and workouts
        </button>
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
            <label htmlFor="personal-goal">My current goal</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="personal-goal"
                className="field flex-1"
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
            <label htmlFor="personal-workout">Workout description</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="personal-workout"
                className="field flex-1"
                maxLength={120}
                disabled={busy}
                value={workout}
                onChange={(event) => setWorkout(event.target.value)}
              />
              <button
                className="btn btn-primary"
                disabled={busy || !workout.trim()}
              >
                Log workout
              </button>
            </div>
          </form>
          {data.workouts.length > 0 && (
            <div>
              <h3 className="font-medium">Recent workouts</h3>
              <ul className="space-y-1 text-sm">
                {data.workouts.map((entry) => (
                  <li key={entry.id}>
                    {entry.title} ·{" "}
                    {new Date(entry.logged_at).toLocaleDateString()}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
