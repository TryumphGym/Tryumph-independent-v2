import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {z} from "zod";
const schema=z.object({completions:z.number().int().min(10).refine(v=>v%10===0).nullable()});
export function CreatorWorkoutCompletionMetric({owner,start,end}:{owner:string;start:string;end:string}){
 const q=useQuery({queryKey:["creator-workout-completions",owner,start,end],gcTime:0,retry:false,queryFn:async({signal})=>{
 const r=await supabase.rpc("creator_workout_completion_metric",{p_owner:owner,p_start:start,p_end:end}).abortSignal(signal);
 if(r.error)throw r.error;return schema.parse(r.data);
 }});
 return <section className="card p-4 space-y-2" aria-label="Opt-in workout completion metrics">
 <h3 className="font-semibold">Self-reported workout completions</h3>
 {q.isPending?<p role="status">Loading completion metrics…</p>:q.isError?<p role="alert">Completion metrics unavailable. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry completions</button></p>:<p className="text-xl font-semibold">{q.data.completions===null?"Insufficient data":"At least "+q.data.completions}</p>}
 <p className="text-xs text-muted-foreground">Current completion marks voluntarily shared during the selected period for approved public workouts. Requires at least ten distinct members, rounded down to tens. Withdrawn marks disappear. Not verified exercise, a completion rate, or an earnings calculation.</p>
 </section>;
}
