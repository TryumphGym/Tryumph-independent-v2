import type {getFounderHQSnapshot} from "@/lib/founder-hq.functions";
type Activation=Awaited<ReturnType<typeof getFounderHQSnapshot>>["memberActivation"];
const percent=(n:number,d:number)=>d?new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:1}).format(n/d):"Not available";
export function FounderMemberActivation({activity}:{activity:Activation}){
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Member product activation">
  <h3 className="font-semibold">Member product activation</h3>
  <p className="text-sm text-muted-foreground">A core action is a recorded authorized workout playback start, program enrollment, live entry or delivered private session. These are usage signals, not verified exercise, paid conversion or acquisition attribution.</p>
  {!activity?<p role="status">Product activation report unavailable. Refresh to retry.</p>:<>
   <p className="text-sm">Mature signup cohort: {activity.cohortStart} through {activity.cohortEnd} UTC.</p>
   {!activity.cohort?<p>At least 10 current member signups are needed for cohort reporting.</p>:<dl className="grid gap-3 sm:grid-cols-2">
    <div className="rounded border p-3"><dt>Member signups</dt><dd className="text-xl font-semibold">{activity.cohort.signups}</dd></div>
    <div className="rounded border p-3"><dt>Core action in first week</dt><dd className="text-xl font-semibold">{percent(activity.cohort.activated,activity.cohort.signups)}</dd><p>{activity.cohort.activated} of {activity.cohort.signups}</p></div>
    <div className="rounded border p-3"><dt>Recorded visit followed by first-week core action</dt><dd className="text-xl font-semibold">{percent(activity.cohort.visitedThenActivated,activity.cohort.signups)}</dd><p>{activity.cohort.visitedThenActivated} of {activity.cohort.signups} signups</p><p className="text-xs text-muted-foreground">Ordered visit-to-action signal; not paid conversion.</p></div>
    <div className="rounded border p-3"><dt>Another core action in second week</dt><dd className="text-xl font-semibold">{activity.cohort.returned===null?"Insufficient data":percent(activity.cohort.returned,activity.cohort.activated)}</dd>{activity.cohort.returned!==null&&<p>{activity.cohort.returned} of {activity.cohort.activated} first-week users</p>}</div>
   </dl>}
  </>}
  <p className="text-xs text-muted-foreground">Uses current member roles and retained activity records. Administrator accounts are excluded. UTC calendar days; only mature cohorts are compared. Missing historical records may undercount activation. No identities, notes, health data or message contents appear here.</p>
 </section>;
}
