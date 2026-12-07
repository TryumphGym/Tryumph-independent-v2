import { DISCOVERY } from "@/lib/discovery";

export type ActiveFilter={id:string;label:string;remove:()=>void};
/** Shared, keyboard-accessible filter summary. No search or data collection here. */
export function ActiveDiscoveryFilters({filters,clear,label="Active filters",clearLabel="Clear all filters"}:{filters:ActiveFilter[];clear:()=>void;label?:string;clearLabel?:string}){
 if(!filters.length)return null;
 return <div className="my-3 space-y-2 min-w-0" aria-label={label}>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <p className="text-sm font-semibold">{filters.length} active {filters.length===1?"filter":"filters"}</p>
   <button type="button" className="btn btn-outline" onClick={clear}>{clearLabel}</button>
  </div>
  <ul className="flex flex-wrap gap-2">{filters.map(f=><li key={f.id} className="min-w-0 max-w-full">
   <button className="chip chip-active max-w-full whitespace-normal break-words text-left" type="button" aria-label={"Remove "+f.label+" filter"} onClick={f.remove}>{f.label} <span aria-hidden="true">×</span></button>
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
