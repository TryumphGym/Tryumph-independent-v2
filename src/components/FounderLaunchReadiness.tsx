import {useState} from "react";
import type { LaunchReadinessSummary } from "@/lib/launch-readiness-summary";
const percent=(n:number,d:number)=>(100*n/d).toFixed(1)+"%";
export function FounderLaunchReadiness({report}:{report:LaunchReadinessSummary|null}){
 const [milestone,setMilestone]=useState(90);
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Documented launch readiness">
  <h3 className="font-semibold">Launch readiness</h3>
  <p className="text-sm text-muted-foreground">Evidence snapshot bundled with this build, not a live deployment or provider health check. Implementation, hosted acceptance and release approval are separate.</p>
  {!report?<p role="status">Readiness evidence unavailable or inconsistent. Check the generated repository tracker.</p>:<>
   <dl className="grid gap-3 sm:grid-cols-3">{([
    ["Implemented",report.implemented],["Hosted acceptance",report.hosted],["Release-ready",report.releaseReady],
   ] as const).map(([label,n])=><div key={label} className="rounded border p-3"><dt>{label}</dt><dd className="text-xl font-semibold">{percent(n,report.total)}</dd><p className="text-sm">{n} of {report.total}</p></div>)}</dl>
   <div className="rounded border p-3 space-y-2">
     <label className="block text-sm">Implementation milestone<select className="field" value={milestone} onChange={e=>setMilestone(Number(e.target.value))}>{[80,85,90,95,100].map(target=><option key={target} value={target}>{target}%</option>)}</select></label>
     <p role="status" className="text-sm">{Math.max(0,Math.ceil(report.total*milestone/100)-report.implemented)} requirements to the {milestone}% implementation milestone ({Math.ceil(report.total*milestone/100)} of {report.total}). {report.total-report.reviewed} not yet reviewed.</p>
     <progress aria-label="Overall documented implementation" className="w-full" max={report.total} value={report.implemented}/>
   </div>
   <section aria-label="Outstanding technical requirements" className="rounded border p-3 space-y-2"><h4 className="font-semibold">Outstanding technical requirements</h4><p className="text-sm">{report.blockedImplementation} confirmed missing requirements · {report.blockedRelease} explicit release blockers. Counts may overlap. This is a repository evidence snapshot, not live issue tracking.</p><ul className="space-y-1">{[...report.areas].filter(row=>row.implemented<row.total).sort((a,b)=>(b.total-b.implemented)-(a.total-a.implemented)||a.name.localeCompare(b.name)).slice(0,5).map(row=><li key={row.name} className="text-sm break-words">{row.name}: {row.total-row.implemented} open implementation rows</li>)}</ul><a className="underline text-sm" href="https://github.com/TryumphGym/Tryumph-independent-v2/blob/chatgpt/qa-feature-integration/docs/launch/FEATURE_COMPLETION_TRACKER.md" target="_blank" rel="noreferrer">Open detailed evidence tracker</a></section>
   <details><summary className="cursor-pointer font-medium">Progress by product area</summary>
    <ul className="space-y-2 mt-3">{report.areas.map(row=><li key={row.name} className="rounded border p-3">
     <p className="font-medium break-words">{row.name}</p><p className="text-sm">{row.implemented}/{row.total} implemented · {row.hosted}/{row.total} hosted verified</p>
     <progress aria-label={row.name+" implementation"} value={row.implemented} max={row.total} className="w-full"/>
    </li>)}</ul>
   </details>
  </>}
  <p className="text-xs text-muted-foreground">A high implementation percentage does not authorize release. Deferred requirements remain in the denominator; this view changes no feature gates.</p>
 </section>;
}
