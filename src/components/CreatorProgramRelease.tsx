import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
const unconfirmedChange = "Could not confirm the schedule change. Refresh and verify the current state before retrying.";
type Release={edition_id:string;scheduled_at:string;state:string};
type Props={owner:string;program:string;edition:string;published:boolean;blocked:boolean};
export function CreatorProgramRelease(props:Props){
 return <Planner key={props.owner+":"+props.program+":"+props.edition} {...props}/>;
}
function Planner({owner,program,edition,published,blocked}:Props){
 const [open,setOpen]=useState(false);
 const [release,setRelease]=useState<Release|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [loading,setLoading]=useState(true);
 const [needsRefresh,setNeedsRefresh]=useState(false);
 const [busy,setBusy]=useState(false);
 const [date,setDate]=useState("");
 const [attempt,setAttempt]=useState(0);
 const lock=useRef(false);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{
  if(!open)return;
  let current=true;setLoading(true);setError("");setRelease(null);
  void Promise.resolve(supabase.rpc("my_creator_program_release",{p_owner:owner,p_program:program})).then(r=>{
   if(!current)return;
   if(r.error)throw r.error;
   setRelease(r.data?.[0]??null);
   setNeedsRefresh(false);
   setNotice(currentNotice=>currentNotice===unconfirmedChange?"":currentNotice);
  }).catch(()=>{if(current)setError("Release schedule unavailable.");}).finally(()=>{if(current)setLoading(false);});
  return()=>{current=false;};
 },[open,owner,program,edition,published,blocked,attempt]);
 async function save(cancel:boolean){
  if(lock.current||loading||!!error||needsRefresh||(!cancel&&(published||blocked)))return;
  if(cancel&&(release?.state!=="scheduled"||release.edition_id!==edition))return;
  const when=new Date(date);
  if(!cancel&&(!Number.isFinite(when.getTime())||when.getTime()<Date.now()+5*60000||when.getTime()>Date.now()+90*86400000)){
   setNotice("Choose a release between 5 minutes and 90 days from now.");return;
  }
  lock.current=true;setBusy(true);setNotice("");
  try{
   const result=await supabase.rpc("set_creator_program_release",{p_owner:owner,p_program:program,p_edition:edition,p_at:cancel?null:when.toISOString(),
    ...(cancel && release ? {p_expected_at:release.scheduled_at} : {}),
   });
   if(result.error)throw result.error;
   if(active.current){setNotice(cancel?"Scheduled release cancelled.":"Scheduled release saved for this exact approved edition.");setDate("");setAttempt(n=>n+1);}
  }catch{if(active.current){setNeedsRefresh(true);setNotice(unconfirmedChange);}}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 return <details className="card p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">Schedule approved program release</summary>
  {open&&<section className="mt-3 min-w-0 space-y-3" aria-label="Approved program release schedule">
   <p className="text-sm">Schedule an exact approved, unpublished edition using your device time zone. This does not submit a new draft or approve content. The release is processed by the separately enabled maintenance scheduler; changes to publication or moderation invalidate old schedules. Existing member entitlements and prices are unchanged.</p>
   {loading&&<p role="status">Checking release schedule…</p>}
   {error&&<p role="alert">{error} <button type="button" className="underline" onClick={()=>setAttempt(n=>n+1)}>Retry release schedule</button></p>}
   {!loading&&!error&&<>
    {release?<p>Latest release: {new Date(release.scheduled_at).toLocaleString()} · {release.state}</p>:<p>No release scheduled.</p>}
    {(published||blocked)&&<p className="text-sm">Unpublish the approved edition first. Blocked programs cannot be scheduled.</p>}
    <fieldset disabled={busy||published||blocked||needsRefresh} className="min-w-0 space-y-2">
     <label className="block">Scheduled release time (local)<input className="field min-w-0" type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
     <button type="button" className="btn btn-primary" disabled={!date} onClick={()=>void save(false)}>Save scheduled release</button>
    </fieldset>
    {release?.state==="scheduled"&&release.edition_id===edition&&<button className="btn btn-outline" type="button" disabled={busy||needsRefresh} onClick={()=>void save(true)}>Cancel scheduled release</button>}
    <button className="btn btn-ghost" type="button" disabled={busy} onClick={()=>setAttempt(n=>n+1)}>Refresh release status</button>
   </>}
   {notice&&<p role={needsRefresh?"alert":"status"}>{notice}</p>}
  </section>}
 </details>;
}
