import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useRef,useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { AudienceAnnouncements } from "./AudienceAnnouncements";
import { toast } from "sonner";

// Reject control characters and whitespace before URL parsing: browsers
// normalize tabs/newlines and could otherwise turn a path into an external URL.
function internalNoticeHref(value: string): string | null {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") ||
      Array.from(value).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return null;
  try {
    const origin = "https://tryumph.invalid";
    const url = new URL(value, origin);
    return url.origin === origin && !url.username && !url.password ? value : null;
  } catch { return null; }
}

export function AccountNoticeCenter(_props: { trainer?: boolean }) {
  const owner=useUserId();
  return owner?<NoticeInbox key={owner} owner={owner}/>:null;
}
function NoticeInbox({owner}:{owner:string}) {
  const client=useQueryClient();
  const [unread,setUnread]=useState(false);
  const [page,setPage]=useState(0);
  const [appeal,setAppeal]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const notices=useQuery({
    queryKey:["private-account-notices",owner,unread,page],gcTime:0,retry:false,refetchInterval:30000,
    queryFn:async({signal})=>{
      let q=supabase.from("account_notifications").select("*").eq("user_id",owner)
        .order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*25,page*25+25);
      if(unread)q=q.is("read_at",null);
      const result=await q.abortSignal(signal);
      if(result.error)throw result.error;
      return result.data;
    },
  });
  const restricted=useQuery({
    queryKey:["private-account-restriction",owner],gcTime:0,retry:false,refetchInterval:30000,
    queryFn:async({signal})=>{
      const result=await supabase.from("account_restrictions").select("*").eq("user_id",owner).eq("active",true).abortSignal(signal).maybeSingle();
      if(result.error)throw result.error;
      return result.data;
    },
  });
  const restriction=restricted.isSuccess?restricted.data:null;
  async function markRead(id:string){
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{
      const result=await supabase.from("account_notifications").update({read_at:new Date().toISOString()})
        .eq("id",id).eq("user_id",owner).select("id").maybeSingle();
      if(result.error||!result.data)throw new Error("Notice unavailable");
      await client.invalidateQueries({queryKey:["private-account-notices",owner]});
    }catch{toast.error("Unable to mark read");}
    finally{lock.current=false;setBusy(false);}
  }
  async function submitAppeal(){
    if(lock.current||!restriction||!appeal.trim())return;
    lock.current=true;setBusy(true);
    try{
      const result=await supabase.from("moderation_appeals").insert({user_id:owner,body:appeal.trim()});
      if(result.error)throw result.error;
      setAppeal("");toast.success("Appeal submitted for independent review");
    }catch{toast.error("Unable to submit appeal");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="card mb-6 space-y-3 p-5" aria-label="Your notification center">
    <h2 className="text-xl font-bold">Notifications &amp; announcements</h2>
    {restricted.isError&&<p role="alert">Account restriction status unavailable. <button type="button" className="underline" onClick={()=>void restricted.refetch()}>Retry restriction status</button></p>}
    {restriction&&<div className="rounded border border-destructive p-3">
      <p>Your account has an active {restriction.scope} restriction: {restriction.reason}</p>
      <label className="block">Appeal<textarea className="field" maxLength={2000} value={appeal} disabled={busy} onChange={e=>setAppeal(e.target.value)}/></label>
      <button type="button" className="btn btn-outline" disabled={busy||!appeal.trim()} onClick={()=>void submitAppeal()}>Submit appeal</button>
    </div>}
    <nav className="flex flex-wrap gap-2" aria-label="Notification filters">
      <button type="button" className={`chip ${!unread?"chip-active":""}`} aria-pressed={!unread} onClick={()=>{setUnread(false);setPage(0);}}>All notices</button>
      <button type="button" className={`chip ${unread?"chip-active":""}`} aria-pressed={unread} onClick={()=>{setUnread(true);setPage(0);}}>Unread notices</button>
      <button type="button" className="btn btn-outline" disabled={notices.isFetching} onClick={()=>void notices.refetch()}>Refresh notices</button>
    </nav>
    {notices.isPending&&<p role="status">Loading notifications…</p>}
    {notices.isError&&<p role="alert">Notifications could not be loaded. <button type="button" className="underline" onClick={()=>void notices.refetch()}>Retry</button></p>}
    {notices.isSuccess&&<>
      {notices.data.slice(0,25).map(n=><article key={n.id} className={`rounded border p-3 text-sm ${n.read_at?"text-muted-foreground":""}`}>
        <p className="break-words">{n.body}</p>
        <div className="mt-2 flex flex-wrap gap-4 text-xs">
          {internalNoticeHref(n.href)&&<a className="underline" href={n.href}>View</a>}
          {!n.read_at&&<button type="button" className="underline" disabled={busy} onClick={()=>void markRead(n.id)}>Mark read</button>}
          <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleString()}</time>
        </div>
      </article>)}
      {!notices.data.length&&<p className="text-sm text-muted-foreground">{unread?"No unread notifications on this page.":"No notifications on this page."}</p>}
    </>}
    <nav className="flex flex-wrap items-center gap-2" aria-label="Notification pages">
      <button type="button" className="btn btn-outline" disabled={page===0||notices.isFetching} onClick={()=>setPage(n=>n-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="btn btn-outline" disabled={notices.isFetching||!notices.isSuccess||notices.data.length<=25} onClick={()=>setPage(n=>n+1)}>Next</button>
    </nav>
    <AudienceAnnouncements key={owner}/>
  </section>;
}
