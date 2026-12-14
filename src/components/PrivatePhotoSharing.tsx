import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {listProgressPhotoGrants,setProgressPhotoGrant,listCoachProgressPhotos,readCoachProgressPhoto,reportCoachProgressPhoto} from "@/lib/member-progress-photos.functions";
import { ReportContent } from "./ReportContent";
import {progressPhotoKey,type ProgressPhotoIdentity} from "@/lib/member-progress-photos";
export function PrivatePhotoSharing({owner,photo}:{owner:string;photo:ProgressPhotoIdentity}){
 const q=useQuery({queryKey:["private-photo-grants",owner,progressPhotoKey(photo)],gcTime:0,retry:false,queryFn:({signal})=>listProgressPhotoGrants({data:{owner,...photo},signal})});
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const lock=useRef(false);
 async function change(trainer:string,share:boolean){
  if(lock.current||!q.isSuccess||(share&&!q.data.enabled))return;
  if(share&&!window.confirm("Share this individual photo with this trainer? They may see or copy the image. You can revoke future access, but cannot recall a copy."))return;
  lock.current=true;setBusy(true);setError(false);
  try{await setProgressPhotoGrant({data:{owner,...photo,trainer,share}});const r=await q.refetch();if(r.isError)throw r.error;}
  catch{setError(true);}finally{lock.current=false;setBusy(false);}
 }
 if(q.isPending)return <p role="status">Loading photo permissions…</p>;
 if(q.isError)return <p role="alert">Photo permissions unavailable. <button type="button" onClick={()=>void q.refetch()}>Retry permissions</button></p>;
 
 return <section className="space-y-2" aria-label="Individual photo permissions">
 {!q.data.enabled&&<p>New trainer photo sharing is currently unavailable. Existing permissions can still be withdrawn.</p>}
 <p className="text-sm">Only trainers you explicitly select can view this photo. Your notes and measurements are not shared. You can revoke future access at any time.</p>
 {!q.data.grants.length&&<p>No eligible active coaching relationships.</p>}
 {q.data.grants.map(g=><label key={g.trainer_id} className="flex gap-2"><input type="checkbox" checked={g.shared} disabled={busy||q.isFetching||(!q.data.enabled&&!g.shared)} onChange={e=>void change(g.trainer_id,e.target.checked)}/>Share with {g.trainer_name}</label>)}
 {error&&<p role="alert">Permission change could not be confirmed. Refresh before retrying.</p>}
 </section>;
}
export function CoachSharedPhotos({trainer,member}:{trainer:string;member:string}){
 return <CoachPhotoList key={trainer+":"+member} trainer={trainer} member={member}/>;
}
function CoachPhotoList({trainer,member}:{trainer:string;member:string}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<ProgressPhotoIdentity|null>(null),[image,setImage]=useState<string|null>(null),[error,setError]=useState(false);
 const req=useRef<AbortController|null>(null);
 const q=useQuery({queryKey:["coach-shared-photos",trainer,member],enabled:open,gcTime:0,retry:false,refetchInterval:5000,queryFn:({signal})=>listCoachProgressPhotos({data:{trainer,member},signal})});
 const key=selected&&progressPhotoKey(selected);
 const valid=!!key&&q.isSuccess&&q.data.enabled&&q.data.photos.some(p=>progressPhotoKey(p)===key);
 useEffect(()=>{if(!valid){req.current?.abort();setSelected(null);setImage(null);}},[valid]);
 useEffect(()=>()=>req.current?.abort(),[]);
 async function view(photo:ProgressPhotoIdentity){
  req.current?.abort();const controller=new AbortController();req.current=controller;setSelected(photo);setImage(null);setError(false);
  try{const bytes=await readCoachProgressPhoto({data:{trainer,member,...photo},signal:controller.signal});if(!controller.signal.aborted)setImage(bytes);}
  catch{if(!controller.signal.aborted)setError(true);}
 }
 return <details onToggle={e=>{setOpen(e.currentTarget.open);if(!e.currentTarget.open){req.current?.abort();setSelected(null);setImage(null);setError(false);}}}>
 <summary>Member-shared progress photos</summary>
 {open&&q.isPending&&<p role="status">Loading shared photos…</p>}
 {open&&q.isError&&<p role="alert">Shared photos unavailable. <button type="button" onClick={()=>void q.refetch()}>Retry shared photos</button></p>}
 {open&&q.isSuccess&&(!q.data.enabled?<p>Photo sharing is currently unavailable.</p>:<>
 {!q.data.photos.length&&<p>No individually shared photos.</p>}
 {q.data.photos.map(p=><button className="btn btn-outline" type="button" key={progressPhotoKey(p)} onClick={()=>void view(p)}>View {p.takenOn} · {p.angle}</button>)}
 {valid&&image&&<img className="max-h-96 max-w-full" alt="Member-shared progress photo" src={"data:image/webp;base64,"+image}/>}
 {valid && image && selected && <ReportContent label="Report shared photo"
   targetType="progress_photo" targetId={progressPhotoKey(selected)}
   reportPhoto={reason => reportCoachProgressPhoto({data:{trainer,member,...selected,
     reason,
   }})} />}
 {valid&&!image&&!error&&<p role="status">Loading authorized photo…</p>}
 {error&&<p role="alert">Photo access could not be confirmed.</p>}
 {selected&&<button type="button" className="btn btn-outline" onClick={()=>{req.current?.abort();setSelected(null);setImage(null);setError(false);}}>Close shared photo</button>}
 </>)}
 </details>;
}
