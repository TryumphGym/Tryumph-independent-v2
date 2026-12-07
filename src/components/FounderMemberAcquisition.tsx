import type {getFounderHQSnapshot} from "@/lib/founder-hq.functions";
import {acquisitionLabels} from "./MemberAcquisitionSource";
type Report=Awaited<ReturnType<typeof getFounderHQSnapshot>>["memberAcquisition"];
export function FounderMemberAcquisition({report}:{report:Report}){
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Member acquisition sources">
  <h3 className="font-semibold">Member acquisition sources</h3>
  <p className="text-sm text-muted-foreground">Optional, self-reported discovery categories, not measured ad attribution or referral commissions. Reports cover a mature signup cohort and first-week recorded core actions.</p>
  {!report?<p role="status">Acquisition report unavailable. Refresh to retry.</p>:<>
   <p>Signup cohort: {report.cohortStart} through {report.cohortEnd} UTC.</p>
   {report.signups===null?<p>Insufficient signup data.</p>:<><p>{report.signups} current member signups in cohort · {report.attributed===null?"Attributed count suppressed":`at least ${report.attributed} optional answers`}</p>
   {!report.rows.length?<p>Not enough voluntary answers in any source category.</p>:<ul className="space-y-2">{report.rows.map(r=><li key={r.source} className="rounded border p-3"><h4 className="font-medium">{acquisitionLabels[r.source]}</h4><p>At least {r.signups} signups · {r.activated===null?"Activation count suppressed":`at least ${r.activated} recorded first-week core actions (distinct members)`}</p></li>)}</ul>}</>}
  </>}
  <p className="text-xs text-muted-foreground">Small source cohorts and small activation or non-activation counts are suppressed. Displayed source counts round down to tens. Answers may be changed or withdrawn and historic activity may be incomplete. Do not infer exact conversion rates or missing sources from rounded data.</p>
 </section>;
}
