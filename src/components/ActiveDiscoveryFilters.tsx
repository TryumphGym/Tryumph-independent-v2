import { useEffect, useRef } from "react";
import { DISCOVERY } from "@/lib/discovery";

export type ActiveFilter={id:string;label:string;remove:()=>void};
/** Shared, keyboard-accessible filter summary. No search or data collection here. */
export function ActiveDiscoveryFilters({filters,clear,label="Active filters",clearLabel="Clear all filters"}:{filters:ActiveFilter[];clear:()=>void;label?:string;clearLabel?:string}){
 const container=useRef<HTMLDivElement>(null);
 const pendingFocus=useRef<{element:HTMLButtonElement;nextId:string|null;fallback:HTMLElement|null}|null>(null);
 useEffect(()=>{
  const pending=pendingFocus.current;
  if(!pending)return;
  // Wait until the removed control actually disappears; a failed removal
  // must leave focus where it was, rather than move it unexpectedly.
  if(pending.element.isConnected)return;
  pendingFocus.current=null;
  if(document.activeElement!==document.body)return;
  const next=Array.from(container.current?.querySelectorAll<HTMLButtonElement>("button[data-filter-id]")??[])
   .find(button=>button.dataset["filterId"]===pending.nextId);
  const target=next??container.current?.querySelector<HTMLButtonElement>("button[data-clear-filters]")??pending.fallback;
  target?.focus();
 },[filters]);
 function rememberFocus(element:HTMLButtonElement,nextId:string|null){
  if(document.activeElement!==element)return;
  pendingFocus.current={element,nextId,fallback:container.current?.closest<HTMLElement>("main")??null};
 }
 if(!filters.length)return null;
 return <div ref={container} className="my-3 space-y-2 min-w-0" role="group" aria-label={label}>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <p className="text-sm font-semibold" role="status">{filters.length} active {filters.length===1?"filter":"filters"}</p>
   <button type="button" className="btn btn-outline" data-clear-filters="" onClick={event=>{rememberFocus(event.currentTarget,null);clear();}}>{clearLabel}</button>
  </div>
  <ul className="flex flex-wrap gap-2">{filters.map((f,index)=><li key={f.id} className="min-w-0 max-w-full">
   <button className="chip chip-active max-w-full whitespace-normal break-words text-left" type="button" aria-label={"Remove "+f.label+" filter"} data-filter-id={f.id} onClick={event=>{rememberFocus(event.currentTarget,filters[index+1]?.id??filters[index-1]?.id??null);f.remove();}}>{f.label} <span aria-hidden="true">×</span></button>
  </li>)}</ul>
 </div>;
}

/** Keep the visible summary aligned with each actual selected focus value. */
export function activeFocusFilters(values: readonly string[], remove: (id: string) => void): ActiveFilter[] {
  return Object.values(DISCOVERY).flatMap(items =>
    items.filter(([id]) => values.includes(id)).map(([id, label]) => ({
      id: "focus:" + id,
      label,
      remove: () => remove(id),
    })),
  );
}
