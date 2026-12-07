import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

const PAGE_SIZE=12;
export function TrainerPublicWorkouts({ trainerId }: { trainerId: string }) {
  return <TrainerWorkouts key={trainerId} trainerId={trainerId}/>;
}
function TrainerWorkouts({trainerId}:{trainerId:string}) {
  const [page,setPage]=useState(0);
  const workouts = useQuery({
    queryKey: ["trainer-public-workouts", trainerId,page],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("public_workout_catalog")
        .select("id,title,category,level,minutes")
        .eq("user_id", trainerId)
        .eq("review_status", "approved")
        .eq("access_scope", "public")
        .order("created_at", { ascending: false })
        .order("id",{ascending:false})
        .range(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const rows=workouts.isSuccess?workouts.data.slice(0,PAGE_SIZE):[];
  return <section className="space-y-3" aria-label="Free trainer workouts">
    <h2 className="text-xl font-bold">Free workouts</h2>
    {workouts.isPending && <p role="status">Loading workouts…</p>}
    {workouts.isError && <p role="alert">Workouts unavailable. <button type="button" className="underline" onClick={() => void workouts.refetch()}>Retry workouts</button></p>}
    {workouts.isSuccess && (rows.length ? (
      <ul className="grid gap-3 sm:grid-cols-2">{rows.map(workout => workout.id && (
        <li key={workout.id} className="card space-y-2 p-4">
          <h3 className="font-semibold">{workout.title}</h3>
          <p>{workout.minutes} min · {workout.category} · {workout.level}</p>
          <Link to="/on-demand" search={{ v: workout.id }} className="btn btn-outline">View workout</Link>
        </li>
      ))}</ul>
    ) : <p>{page===0?"No approved free workouts are currently listed.":"No workouts remain on this page."}</p>)}
    {(page>0||(workouts.isSuccess&&workouts.data.length>PAGE_SIZE))&&<nav className="flex flex-wrap items-center gap-2" aria-label="Trainer workout pages">
      <button type="button" className="btn btn-outline" disabled={page===0||workouts.isFetching} onClick={()=>setPage(p=>p-1)}>Previous workouts</button>
      <span>Page {page+1}</span>
      <button type="button" className="btn btn-outline" disabled={!workouts.isSuccess||workouts.isFetching||workouts.data.length<=PAGE_SIZE} onClick={()=>setPage(p=>p+1)}>Next workouts</button>
    </nav>}
    <Link to="/on-demand" className="text-sm underline">Browse all on-demand workouts</Link>
  </section>;
}
