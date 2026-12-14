import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MemberPlatformActivityHistory } from "./MemberPlatformActivityHistory";
import { MemberLiveCompletionMarks } from "./MemberLiveCompletionMarks";

const labels: Record<string,string> = {
  workout_viewing: "Workouts with at least 90% reported viewing",
  live_attendance: "Verified live class entries",
  private_delivery: "Verified private session deliveries",
  program_completion: "Program steps marked complete",
};

export function MemberPlatformActivity({userId}:{userId:string}) {
  const summary = useQuery({
    queryKey: ["private-platform-activity",userId],
    gcTime:0, retry:false,
    queryFn: async ({signal}) => {
      const result = await supabase.rpc("my_platform_activity_summary",{p_owner:userId}).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return <section className="card mb-6 space-y-3 p-5" aria-label="Private platform activity">
    <h2 className="text-lg font-semibold">Activity on Tryumph</h2>
    <p className="text-sm text-muted-foreground">These records are private and separate from your manually logged workouts.</p>
    <MemberPlatformActivityHistory owner={userId} />
    <MemberLiveCompletionMarks owner={userId} />
    {summary.isPending && <p role="status">Loading platform activity…</p>}
    {summary.isError && <p role="alert">Platform activity is unavailable. <button type="button" className="underline" onClick={()=>void summary.refetch()}>Retry activity</button></p>}
    {summary.isSuccess && <div className="space-y-3">
      {summary.data.map(row => <div key={row.kind} className="rounded border border-border p-3">
        <h3 className="font-medium">{labels[row.kind] ?? "Platform activity"}</h3>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <div><dt>Last 7 days</dt><dd className="font-semibold">{row.week_count}</dd></div>
          <div><dt>Last 30 days</dt><dd className="font-semibold">{row.month_count}</dd></div>
          <div><dt>All time</dt><dd className="font-semibold">{row.lifetime_count}</dd></div>
        </dl>
      </div>)}
      <p className="text-xs text-muted-foreground">Dates use UTC. Video totals count a qualifying reported viewing per workout per day, not proof of exercise. Live entry is not proof of completing a class. Program totals use the latest saved progress date of steps marked complete. These categories may overlap and are not summed.</p>
    </div>}
  </section>;
}
