import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { CoachingRequest } from "./CoachingRelationships";

export function MembershipCoachingPanel({owner,trainer}:{owner:string;trainer:string}){
 const client=useQueryClient();
 const [question,setQuestion]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const lock=useRef(false),request=useRef<{id:string;body:string}|null>(null);
 const status=useQuery({queryKey:["membership-coaching-status",owner,trainer],retry:false,gcTime:0,refetchInterval:15000,queryFn:async({signal})=>{
  const r=await supabase.rpc("my_membership_coaching_status",{p_owner:owner,p_trainer:trainer}).abortSignal(signal);
  if(r.error)throw r.error;
  return r.data[0]??null;
 }});
 if(status.isPending)return <p role="status">Checking included coaching…</p>;
 if(status.isError)return <p role="alert">Included coaching unavailable. <button type="button" className="underline" onClick={()=>void status.refetch()}>Retry coaching</button></p>;
 if(!status.data)return null;
 const benefit=status.data;
 return <section className="rounded border p-3 space-y-3" aria-label="Included written coaching">
 <h3 className="font-semibold">Your included written coaching</h3>
 <p>{benefit.remaining} of {benefit.allowance} check-ins remaining through {new Date(benefit.period_end).toLocaleDateString()}.</p>
 <p className="text-sm">A check-in is one private written question and response, not a live appointment. You choose what to share.</p>
 {!benefit.relationship_active?<><p>First establish a mutual coaching relationship.</p><CoachingRequest userId={owner} trainerId={trainer}/></>:benefit.remaining>0?<form className="space-y-2" onSubmit={async e=>{
 e.preventDefault();const body=question.trim();if(lock.current||!body||body.length>1200)return;
 lock.current=true;setBusy(true);setError("");setNotice("");
 if(request.current?.body!==body)request.current={id:crypto.randomUUID(),body};
 try{const r=await supabase.rpc("request_membership_coaching",{p_owner:owner,p_trainer:trainer,p_request:request.current.id,p_question:body});if(r.error)throw r.error;
 request.current=null;setQuestion("");setNotice("Written check-in requested.");await client.invalidateQueries({queryKey:["membership-coaching-status",owner]});await client.invalidateQueries({queryKey:["membership-coaching-inbox",owner]});
 }catch{setError("Could not confirm this check-in. Refresh your allowance and retry.");}finally{lock.current=false;setBusy(false);}
 }}><label className="block">Your private coaching question<textarea className="field" required maxLength={1200} disabled={busy} value={question} onChange={e=>setQuestion(e.target.value)}/></label><button className="btn btn-primary" type="submit" disabled={busy||!question.trim()}>Request included check-in</button></form>:<p>No remaining check-ins in this paid period.</p>}
 <Link className="underline" to="/account">View or withdraw requested check-ins in your account</Link>
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
export function MembershipCoachingInbox({owner,trainer=false}:{owner:string;trainer?:boolean}){
 const [page,setPage]=useState(0);const client=useQueryClient();
 const list=useQuery({queryKey:["membership-coaching-inbox",owner,page],gcTime:0,retry:false,refetchInterval:15000,queryFn:async({signal})=>{
  const r=await supabase.rpc("list_membership_coaching",{p_owner:owner,p_page:page}).abortSignal(signal);if(r.error)throw r.error;return r.data;
 }});
 const refresh=async()=>{await client.invalidateQueries({queryKey:["membership-coaching-inbox",owner]});await client.invalidateQueries({queryKey:["membership-coaching-status",owner]});};
 return <section className="card p-5 space-y-3" aria-label={trainer?"Included coaching requests":"My included coaching check-ins"}>
 <h2 className="font-semibold text-lg">{trainer?"Included coaching requests":"My included coaching check-ins"}</h2>
 {list.isPending&&<p role="status">Loading check-ins…</p>}
 {list.isError&&<p role="alert">Check-ins unavailable. <button type="button" className="underline" onClick={()=>void list.refetch()}>Retry check-ins</button></p>}
 {list.isSuccess&&!list.data.length&&<p>No check-ins on this page.</p>}
 {list.isSuccess&&list.data.slice(0,25).map(row=><CheckIn key={row.id+":"+row.state} owner={owner} trainer={trainer} row={row} refresh={refresh}/>)}
 {(page>0||(list.isSuccess&&list.data.length>25))&&<nav className="flex gap-2 flex-wrap" aria-label="Check-in pages"><button type="button" className="btn btn-outline" disabled={page===0||list.isFetching} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1}</span><button type="button" className="btn btn-outline" disabled={!list.isSuccess||list.data.length<=25||list.isFetching} onClick={()=>setPage(n=>n+1)}>Next</button></nav>}
 </section>;
}
function CheckIn({owner,trainer,row,refresh}:{owner:string;trainer:boolean;row:{id:string;other_name:string;question:string|null;state:string;created_at:string};refresh:()=>Promise<void>}){
 const [body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");const lock=useRef(false);
 async function submit(){if(lock.current||row.state!=="pending"||(trainer&&!body.trim()))return;lock.current=true;setBusy(true);setError("");try{
 const r=trainer?await supabase.rpc("fulfill_membership_coaching",{p_owner:owner,p_request:row.id,p_body:body.trim()}):await supabase.rpc("withdraw_membership_coaching",{p_owner:owner,p_request:row.id});
 if(r.error)throw r.error;await refresh();
 }catch{setError("Unable to confirm this change. Refresh before retrying.");}finally{lock.current=false;setBusy(false);}}
 return <article className="rounded border p-3 space-y-2"><h3 className="font-semibold">{row.other_name} · {row.state}</h3><time className="text-xs" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>{row.question&&<p className="whitespace-pre-wrap break-words">{row.question}</p>}
 {row.state==="pending"&&(trainer?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void submit();}}><label className="block">Private written response<textarea className="field" required maxLength={1200} disabled={busy} value={body} onChange={e=>setBody(e.target.value)}/></label><button className="btn btn-primary" type="submit" disabled={busy||!body.trim()}>Send response and fulfill check-in</button></form>:<button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void submit()}>Withdraw check-in</button>)}
 {!trainer&&row.state==="fulfilled"&&<p>Response available in Coaching feedback below.</p>}{error&&<p role="alert">{error}</p>}
 </article>;
}
