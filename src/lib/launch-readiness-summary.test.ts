import {expect,it} from "vitest";
import {parseLaunchReadiness} from "./launch-readiness-summary";
import tracker from "../../docs/launch/FEATURE_COMPLETION_TRACKER.md?raw";
it("reconciles all area totals against the generated build evidence",()=>{
 const result=parseLaunchReadiness(tracker);
 expect(result).not.toBeNull();
 expect(result!.total).toBeGreaterThan(0);
 expect(result!.areas.length).toBeGreaterThan(0);
 expect(result!.areas.reduce((n,row)=>n+row.implemented,0)).toBe(result!.implemented);
 expect(result!.releaseReady).toBeLessThanOrEqual(result!.total);
 expect(JSON.stringify(result)).not.toContain("Remaining work / dependencies");
});
it("fails closed for inconsistent or missing generated evidence",()=>{
 expect(parseLaunchReadiness("No report")).toBeNull();
 const corrupt=tracker.replace(/Documented implementation: \d+\//,"Documented implementation: 0/");
 expect(parseLaunchReadiness(corrupt)).toBeNull();
});

it("reports explicit blockers and rejects corrupt status totals",()=>{
 const result=parseLaunchReadiness(tracker)!;
 expect(result.blockedImplementation).toBeGreaterThanOrEqual(0);
 expect(result.blockedRelease).toBeGreaterThanOrEqual(result.blockedImplementation);
 expect(parseLaunchReadiness(tracker.replace(/^\| Production \| .*$/m,"| Production | 0 | 0 | 1 | 0 | 0 |"))).toBeNull();
});
