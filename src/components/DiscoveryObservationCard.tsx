import {useEffect,useRef,type ReactNode,type MouseEvent} from "react";
import {supabase} from "@/integrations/supabase/client";
type Source="workouts"|"programs"|"live";
/** Only enabled by general public discovery surfaces; never a private library,
 * personalized program ranking, or a member safety-filtered workout result. */
export function DiscoveryObservationCard({owner,source,item,className,children}:{owner:string|null;source:Source;item:string;className?:string;children:ReactNode}){
 const element=useRef<HTMLElement>(null);
 const observation=useRef<{owner:string;source:Source;item:string;request:Promise<boolean>}|null>(null);
 useEffect(()=>{
  observation.current=null;
  const node=element.current;
  if(!owner||!node||typeof IntersectionObserver==="undefined")return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let visible=false,active=true;
  const clear=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
  const maybeObserve=()=>{
   clear();
   if(!active||!visible||document.visibilityState!=="visible"||observation.current)return;
   timer=setTimeout(()=>{
    timer=undefined;
    if(!active||!visible||document.visibilityState!=="visible")return;
    const request=Promise.resolve(supabase.rpc("observe_public_discovery",{p_owner:owner,p_source:source,p_item:item,p_open:false})).then(r=>!r.error,()=>false);
    observation.current={owner,source,item,request};
   },500);
  };
  const observer=new IntersectionObserver(entries=>{
   const entry=entries.find(e=>e.target===node);
   if(!entry)return;
   visible=entry.isIntersecting&&entry.intersectionRatio>=.25;
   maybeObserve();
  },{threshold:[0,.25]});
  observer.observe(node);
  document.addEventListener("visibilitychange",maybeObserve);
  return()=>{active=false;clear();observer.disconnect();document.removeEventListener("visibilitychange",maybeObserve);};
 },[owner,source,item]);
 function capture(event:MouseEvent<HTMLElement>){
  if(!(event.target instanceof Element)||!event.target.closest("[data-discovery-open]"))return;
  const measured=observation.current;
  if(!owner||!measured||measured.owner!==owner||measured.source!==source||measured.item!==item)return;
  // Link navigation and normal playback never wait for telemetry.
  void measured.request.then(ok=>{if(ok)return supabase.rpc("observe_public_discovery",{p_owner:owner,p_source:source,p_item:item,p_open:true});return undefined;}).catch(()=>{});
 }
 return <article ref={element} className={className} onClickCapture={capture}>{children}</article>;
}
