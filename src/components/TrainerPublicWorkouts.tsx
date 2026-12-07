import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export function TrainerPublicWorkouts({ trainerId }: { trainerId: string }) {
  const workouts = useQuery({
    queryKey: ["trainer-public-workouts", trainerId],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("public_workout_catalog")
        .select("id,title,category,level,minutes")
        .eq("user_id", trainerId)
        .eq("review_status", "approved")
        .eq("access_scope", "public")
        .order("created_at", { ascending: false })
        .limit(100).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return <section className="space-y-3" aria-label="Free trainer workouts">
    <h2 className="text-xl font-bold">Free workouts</h2>
    {workouts.isPending && <p role="status">Loading workouts…</p>}
    {workouts.isError && <p role="alert">Workouts unavailable. <button type="button" className="underline" onClick={() => void workouts.refetch()}>Retry workouts</button></p>}
    {workouts.isSuccess && (workouts.data.length ? (
      <ul className="grid gap-3 sm:grid-cols-2">{workouts.data.map(workout => workout.id && (
        <li key={workout.id} className="card space-y-2 p-4">
          <h3 className="font-semibold">{workout.title}</h3>
          <p>{workout.minutes} min · {workout.category} · {workout.level}</p>
          <Link to="/on-demand" search={{ v: workout.id }} className="btn btn-outline">View workout</Link>
        </li>
      ))}</ul>
    ) : <p>No approved free workouts are currently listed.</p>)}
  </section>;
}
