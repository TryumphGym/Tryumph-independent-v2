import type { LaunchReadinessSummary } from "@/lib/launch-readiness-summary";
const percent=(n:number,d:number)=>(100*n/d).toFixed(1)+"%";
export function FounderLaunchReadiness({report}:{report:LaunchReadinessSummary|null}){
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Documented launch readiness">
  <h3 className="font-semibold">Launch readiness</h3>
  <p className="text-sm text-muted-foreground">Evidence snapshot bundled with this build, not a live deployment or provider health check. Implementation, hosted acceptance and release approval are separate.</p>
  {!report?<p role="status">Readiness evidence unavailable or inconsistent. Check the generated repository tracker.</p>:<>
   <dl className="grid gap-3 sm:grid-cols-3">{([
    ["Implemented",report.implemented],["Hosted acceptance",report.hosted],["Release-ready",report.releaseReady],
   ] as const).map(([label,n])=><div key={label} className="rounded border p-3"><dt>{label}</dt><dd className="text-xl font-semibold">{percent(n,report.total)}</dd><p className="text-sm">{n} of {report.total}</p></div>)}</dl>
   <p className="text-sm">{Math.max(0,Math.ceil(report.total*.8)-report.implemented)} requirements to the 80% implementation milestone. {report.total-report.reviewed} not yet reviewed.</p>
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
