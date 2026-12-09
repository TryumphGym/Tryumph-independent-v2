import {expect,it} from "vitest";
import {prepareSupportDeliveryQueue} from "./support-delivery-queue";
const now="2026-12-09T12:00:00Z";
const row={request_id:"a1990000-0000-4000-8000-000000000001",topic:"Report safety or abuse",status:"pending",attempts:2,created_at:"2026-12-09T11:00:00+00:00",lease_until:"2026-12-09T11:15:00+00:00"};
it("returns only operational metadata and classifies urgent expired leases",()=>{
 const result=prepareSupportDeliveryQueue([{...row,requester_hash:"private",payload_hash:"private",provider_id:"private",message:"private"}],now);
 expect(result).toEqual({checkedAt:now,truncated:false,rows:[{reference:row.request_id,topic:row.topic,status:"pending",attempts:2,createdAt:row.created_at,leaseUntil:row.lease_until,urgent:true,stale:true}]});
 expect(JSON.stringify(result)).not.toContain("private");
});
it("labels failed and uncategorized requests without inferring delivery or urgency",()=>{
 expect(prepareSupportDeliveryQueue([{...row,topic:null,status:"failed"}],now).rows[0]).toMatchObject({topic:"Uncategorized",urgent:false,stale:false});
 expect(()=>prepareSupportDeliveryQueue([{...row,status:"sent"}],now)).toThrow();
 expect(()=>prepareSupportDeliveryQueue([{...row,lease_until:"unknown"}],now)).toThrow();
});
it("limits the visible queue and distinguishes empty from truncated results",()=>{
 expect(prepareSupportDeliveryQueue([],now)).toEqual({checkedAt:now,truncated:false,rows:[]});
 const result=prepareSupportDeliveryQueue(Array.from({length:51},(_,i)=>({...row,request_id:"a1990000-0000-4000-8000-"+String(i+1).padStart(12,"0")})),now);
 expect(result.truncated).toBe(true);
 expect(result.rows).toHaveLength(50);
});
