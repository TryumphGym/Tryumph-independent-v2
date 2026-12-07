import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const progressSchema = z.object({ position: z.number().int().nonnegative().max(18000), completed: z.boolean() });
type PlaybackProps = {
  owner:string; videoId:string; duration:number;
  getPosition:()=>number; seek:(seconds:number)=>void; ready:boolean;
};
export function MemberWorkoutPlaybackProgress(props: PlaybackProps) {
  return <PlaybackProgress key={JSON.stringify([props.owner,props.videoId])} {...props}/>;
}
function PlaybackProgress({owner,videoId,duration,getPosition,seek,ready}: PlaybackProps) {
  const lock = useRef(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState(false);
  const args = {p_owner:owner,p_video:videoId};
  const progress = useQuery({
    queryKey:["private-workout-playback",owner,videoId],gcTime:0,retry:false,
    queryFn:async ({signal})=>{
      const result=await supabase.rpc("read_member_workout_playback",args).abortSignal(signal);
      if(result.error) throw result.error;
      return result.data===null?null:progressSchema.parse(result.data);
    },
  });
  const saved=progress.isSuccess?progress.data:null;
  async function change(action:"save"|"complete"|"clear") {
    if(lock.current || !progress.isSuccess || (!ready && action!=="clear")) return;
    lock.current=true;setBusy(true);setError(false);setNotice("");
    try {
      // Clearing does not need a working media player. Saving requires finite playback metadata.
      const current=action==="clear"?0:getPosition();
      if(action!=="clear"&&(!Number.isFinite(current)||!Number.isFinite(duration)||duration<=0)) throw new Error("Playback unavailable");
      const position=action==="clear"?0:Math.floor(Math.min(duration,18000,Math.max(0,current)));
      const result=action==="clear"
        ? await supabase.rpc("clear_member_workout_playback",args)
        : await supabase.rpc("save_member_workout_playback",{...args,p_position:position,p_completed:action==="complete"||Boolean(saved?.completed)});
      if(result.error) throw result.error;
      const updated=await progress.refetch();
      if(updated.isError) throw updated.error;
      setNotice(action==="clear"?"Saved progress removed.":action==="complete"?"Workout marked complete by you.":"Playback position saved.");
    } catch {setError(true);} finally {lock.current=false;setBusy(false);}
  }
  const position=saved&&Number.isFinite(duration)&&duration>0?Math.min(saved.position,Math.max(0,Math.floor(duration)-1)):0;
  return <section className="space-y-2 p-4" aria-label="Private workout playback progress">
    <h3 className="font-semibold">Your workout progress</h3>
    <p className="text-xs text-muted-foreground">Save your place to resume later. Completion is self-reported, not verified exercise or trainer earnings.</p>
    {progress.isPending&&<p role="status">Loading saved progress…</p>}
    {progress.isError&&<p role="alert">Saved progress unavailable. <button type="button" className="underline" onClick={()=>void progress.refetch()}>Retry</button></p>}
    {progress.isSuccess&&<>
      {saved&&<p>{saved.completed?"Marked complete · ":""}Saved at {Math.floor(position/60)}:{String(position%60).padStart(2,"0")}</p>}
      <div className="flex flex-wrap gap-2">
        {saved&&position>0&&<button type="button" className="btn btn-outline" disabled={!ready||busy} onClick={()=>seek(position)}>Resume saved position</button>}
        <button type="button" className="btn btn-outline" disabled={!ready||busy} onClick={()=>seek(0)}>Restart playback</button>
        <button type="button" className="btn btn-outline" disabled={!ready||busy} onClick={()=>void change("save")}>Save current position</button>
        <button type="button" className="btn btn-outline" disabled={!ready||busy||saved?.completed} onClick={()=>void change("complete")}>Mark workout complete</button>
        {saved&&<button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>void change("clear")}>Clear saved progress</button>}
      </div>
    </>}
    {saved?.completed&&<CompletionMetricConsent key={owner+":"+videoId} owner={owner} videoId={videoId}/>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">Could not update saved progress. Retry or reload your saved position.</p>}
  </section>;
}

function CompletionMetricConsent({owner,videoId}:{owner:string;videoId:string}){
 const args={p_owner:owner,p_video:videoId};
 const lock=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const q=useQuery({queryKey:["workout-completion-metric-consent",owner,videoId],gcTime:0,retry:false,queryFn:async({signal})=>{
  const result=await supabase.rpc("my_workout_completion_metric_consent",args).abortSignal(signal);
  if(result.error||typeof result.data!=="boolean")throw new Error("Permission unavailable");return result.data;
 }});
 async function change(share:boolean){
  if(lock.current||!q.isSuccess)return;
  lock.current=true;setBusy(true);setError(false);
  try{const r=await supabase.rpc("set_workout_completion_metric_consent",{...args,p_share:share});if(r.error)throw r.error;const next=await q.refetch();if(next.isError||next.data!==share)throw new Error("Permission unconfirmed");}
  catch{setError(true);}finally{lock.current=false;setBusy(false);}
 }
 return <div className="rounded border p-3 space-y-2">
  <p className="text-sm">Optional: contribute this completion mark to the trainer's rounded group totals. Your name, notes, measurements and individual workout history are not shown. Available for approved public workouts only; withdraw any time.</p>
  {q.isPending?<p role="status">Checking optional analytics permission…</p>:q.isError?<p role="alert">Analytics permission unavailable. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry permission</button></p>:<label className="flex gap-2"><input type="checkbox" checked={q.data===true} disabled={busy||q.isFetching} onChange={e=>void change(e.target.checked)}/>Include this completion in aggregate trainer analytics</label>}
  {error&&<p role="alert">Could not confirm this optional permission. Refresh before retrying.</p>}
 </div>;
}
