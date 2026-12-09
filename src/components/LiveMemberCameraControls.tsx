import {useEffect,useRef,useState} from "react";
import {setLiveMemberCameraPermission} from "@/lib/livekit.functions";
type Participant={id:string;name:string};
export function LiveMemberCameraControls({session,participants}:{session:string;participants:Participant[]}){
 const [target,setTarget]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const lock=useRef(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const eligible=participants.filter(p=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.id));
 const selected=eligible.some(p=>p.id===target)?target:"";
 async function change(allow:boolean){
  if(lock.current||!selected)return;
  lock.current=true;setBusy(true);setNotice("");
  try{
   const result=await setLiveMemberCameraPermission({data:{session,target:selected,allow}});
   if(result.allowed!==allow)throw new Error("Unexpected result");
   if(active.current)setNotice(allow?"Camera permission granted. The member must choose to turn on their own camera.":"Camera permission revoked.");
  }catch{if(active.current)setNotice("Could not confirm camera permission. Check the participant is still in the room and retry.");}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 return <section className="mt-3 space-y-2 border-t pt-3" aria-label="Manage member cameras">
  <h3 className="font-semibold">Member camera permissions</h3>
  <p className="text-xs text-muted-foreground">Allow a connected member to choose whether to share video, or revoke that permission. Member microphones remain disabled. Permission resets on a fresh room join. This does not record members or change bookings.</p>
  {!eligible.length?<p className="text-sm">No connected members to manage.</p>:<>
  <label className="block text-sm">Class member<select className="field" value={selected} disabled={busy} onChange={e=>{setTarget(e.target.value);setNotice("");}}><option value="">Choose a member</option>{eligible.map(p=><option key={p.id} value={p.id}>{p.name} ({p.id.slice(-6)})</option>)}</select></label>
  <div className="flex flex-wrap gap-2">
   <button type="button" className="btn btn-outline" disabled={busy||!selected} onClick={()=>void change(true)}>Allow camera</button>
   <button type="button" className="btn btn-outline" disabled={busy||!selected} onClick={()=>void change(false)}>Revoke camera</button>
  </div></>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
 </section>;
}
