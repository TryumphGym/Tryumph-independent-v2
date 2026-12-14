import { expect, it } from "vitest";
import { measuredCount, reportedGate, sumMeasuredCounts } from "./founder-panel-status";
it("distinguishes measured zero and disabled from absent, rejected or faulty reports", async () => {
  const [zero, noCount, failure, disabled, missingGate] = await Promise.allSettled([
    Promise.resolve({error:null,count:0}),
    Promise.resolve({error:null,count:null}),
    Promise.reject(new Error("Unavailable")),
    Promise.resolve({error:null,data:{enabled:false}}),
    Promise.resolve({error:{message:"Unavailable"},data:null}),
  ] as const);
  expect(measuredCount(zero)).toBe(0);
  expect(measuredCount(noCount)).toBeNull();
  expect(measuredCount(failure)).toBeNull();
  expect(sumMeasuredCounts(3,null)).toBeNull();
  expect(sumMeasuredCounts(3,0)).toBe(3);
  expect(reportedGate(disabled)).toBe(false);
  expect(reportedGate(missingGate)).toBeNull();
});
