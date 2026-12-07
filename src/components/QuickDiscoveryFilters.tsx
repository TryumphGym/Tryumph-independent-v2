export function QuickDiscoveryFilters({label,value,options,onChange}:{label:string;value:string;options:readonly (readonly [string,string])[];onChange:(value:string)=>void}){
 return <div role="group" aria-label={label} className="flex flex-wrap gap-2 my-2 min-w-0">
  {options.map(([id,name])=><button key={id} type="button" aria-pressed={value===id} className={`chip min-w-0 max-w-full whitespace-normal ${value===id?"chip-active":""}`} onClick={()=>onChange(id)}>{name}</button>)}
 </div>;
}
