import {describe,expect,it} from "vitest";
import {describeOperatingCostTotal} from "./FounderOperatingRecords";

describe("founder operating cost display",()=>{
 it("does not imply zero expenses in a category with no records",()=>{
  expect(describeOperatingCostTotal(0,"operating","reported",1,1,[{category:"hosting",basis:"reported"}])).toBe("No entries");
 });
 it("distinguishes an explicitly recorded zero from no entry",()=>{
  expect(describeOperatingCostTotal(0,"hosting","reported",1,1,[{category:"hosting",basis:"reported"}])).toBe("$0.00");
  expect(describeOperatingCostTotal(1250,"hosting","reported",1,101,[])).toBe("$12.50");
 });
 it("does not infer absent category entries from a truncated snapshot",()=>{
  expect(describeOperatingCostTotal(0,"hosting","reported",1,101,[])).toBe("Zero recorded sum · entry count unavailable");
  expect(describeOperatingCostTotal(0,"hosting","estimate",0,101,[])).toBe("No entries");
 });
});
