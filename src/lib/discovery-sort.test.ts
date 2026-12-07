import {expect,it} from "vitest";
import {compareTrainerRates,sortWorkoutResults} from "./discovery-sort";
it("sorts only already eligible workout results without modifying source order",()=>{
 const items=[{title:"B",minutes:30},{title:"A",minutes:45},{title:"C",minutes:10}];
 expect(sortWorkoutResults(items,"short").map(x=>x.title)).toEqual(["C","B","A"]);
 expect(sortWorkoutResults(items,"long").map(x=>x.title)).toEqual(["A","B","C"]);
 expect(sortWorkoutResults(items,"name").map(x=>x.title)).toEqual(["A","B","C"]);
 expect(sortWorkoutResults(items,"recommended")).toEqual(items);
 expect(items[0]?.title).toBe("B");
});
it("puts unquoted trainer rates last in both directions",()=>{
 const rows=[{name:"Unknown",rate:0},{name:"B",rate:40},{name:"A",rate:40},{name:"C",rate:80}];
 expect([...rows].sort((a,b)=>compareTrainerRates(a,b,"low")).map(x=>x.name)).toEqual(["A","B","C","Unknown"]);
 expect([...rows].sort((a,b)=>compareTrainerRates(a,b,"high")).map(x=>x.name)).toEqual(["C","A","B","Unknown"]);
});
