import {useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {supabase} from "@/integrations/supabase/client";
export function LiveReservationSharing({owner,session,privateReservation}:{owner:string;session:string;privateReservation:boolean}){
 return <ShareEditor key={owner+":"+session+":"+privateReservation} owner={owner} session={session} privateReservation={privateReservation}/>;
}
function ShareEditor({owner,session,privateReservation}:{owner:string;session:string;privateReservation:boolean}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const lock=useRef(false);
 const q=useQuery({queryKey:["live-share-options",owner,session],enabled:open&&!privateReservation,gcTime:0,retry:false,refetchOnWindowFocus:"always",queryFn:async({signal})=>{
  const r=await supabase.rpc("my_live_share_options",{p_owner:owner,p_session:session}).abortSignal(signal);if(r.error)throw r.error;return r.data;
 }});
 async function change(audience:string,target:string,share:boolean){
  if(lock.current||privateReservation)return;
  lock.current=true;setBusy(true);setNotice("");
  try{
   const r=await supabase.rpc("set_my_live_share",{p_owner:owner,p_session:session,p_audience:audience,p_target:target,p_share:share});
   if(r.error)throw r.error;
   const refreshed=await q.refetch();
   if(refreshed.isError||!refreshed.data?.some(row=>row.audience===audience&&row.target===target&&row.shared===share))throw new Error("Unable to confirm");
   setNotice(share?"Reservation shared with the selected audience.":"Reservation sharing withdrawn.");
  }catch{setNotice("Could not confirm the sharing change. Refresh and retry.");}
  finally{lock.current=false;setBusy(false);}
 }
 if(privateReservation)return <p className="text-xs">Private reservation: friend and Trybe shares are disabled and withdrawn.</p>;
 return <details className="rounded border p-3 space-y-2" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-medium">Share this live reservation</summary>
  <p className="text-xs">Optional individual friends and joined member Trybes. Select any combination. Only your name and the public class details are shared; others must reserve independently. Cancellation, class rescheduling or the private switch withdraws these shares.</p>
  {open&&(q.isPending?<p role="status">Loading sharing choices…</p>:q.isError?<p role="alert">Sharing unavailable. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry</button></p>:q.data.length?<fieldset disabled={busy||q.isFetching}><legend className="sr-only">Reservation audiences</legend>{q.data.map(row=><label key={row.audience+":"+row.target} className="flex items-start gap-2 py-1"><input type="checkbox" checked={row.shared} onChange={e=>void change(row.audience,row.target,e.currentTarget.checked)}/><span className="break-words">{row.audience==="friend"?"Friend":"Trybe"}: {row.label}</span></label>)}</fieldset>:<p>No eligible sharing choices for this reservation.</p>)}
  {notice&&<p role="status">{notice}</p>}
 </details>;
}
export function SharedLiveReservations({viewer,trybe}:{viewer:string;trybe?:string}){
 return <SharedReservations key={viewer+":"+(trybe??"friends")} viewer={viewer} {...(trybe?{trybe}:{})}/>;
}
function SharedReservations({viewer,trybe}:{viewer:string;trybe?:string}){
 const [open,setOpen]=useState(false);
 const q=useQuery({queryKey:["shared-live-reservations",viewer,trybe??null],enabled:open,gcTime:0,retry:false,refetchInterval:5000,refetchOnWindowFocus:"always",queryFn:async({signal})=>{
  const r=await supabase.rpc("read_shared_live_reservations",{p_viewer:viewer,...(trybe?{p_trybe:trybe}:{})}).abortSignal(signal);if(r.error)throw r.error;return r.data;
 }});
 return <details className="card p-4 space-y-2" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer font-semibold">{trybe?"Live reservations shared in this Trybe":"Live reservations shared by friends"}</summary>
  <p className="text-xs text-muted-foreground">These are voluntary shares, not a reservation for you. Open a class to check eligibility and reserve separately.</p>
  {open&&(q.isPending||q.isFetching?<p role="status">Checking shared reservations…</p>:q.isError?<p role="alert">Shared reservations unavailable.</p>:q.data.length?<ul className="space-y-2">{q.data.map((r,i)=><li className="rounded border p-2" key={r.session_id+":"+i}><p className="break-words">{r.member_name} · {r.title}</p><time dateTime={r.starts_at}>{new Date(r.starts_at).toLocaleString()}</time><p><Link className="underline" to="/live" search={{classId:r.session_id}}>View live class</Link></p></li>)}</ul>:<p>No currently shared upcoming reservations.</p>)}
 </details>;
}
