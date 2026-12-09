import {z} from "zod";
import {contactTopics} from "./contact-schema";
export const urgentSupportTopics=["Report safety or abuse","Billing question","Refund request"] as const;
export const supportQueueScope=z.enum(["urgent","all","failed","stale"]);
export const supportDeliveryRow=z.object({
 request_id:z.uuid(),topic:z.enum(contactTopics).nullable(),status:z.enum(["pending","failed"]),
 attempts:z.number().int().nonnegative(),created_at:z.iso.datetime({offset:true}),lease_until:z.iso.datetime({offset:true})
});
export type SupportDeliveryRow=z.infer<typeof supportDeliveryRow>;
export function prepareSupportDeliveryQueue(raw:unknown,now:string){
 const rows=z.array(supportDeliveryRow).max(51).parse(raw);
 const time=Date.parse(now);
 if(!Number.isFinite(time))throw new Error("Invalid support snapshot time");
 return {checkedAt:now,truncated:rows.length>50,rows:rows.slice(0,50).map(row=>({
  reference:row.request_id,topic:row.topic??"Uncategorized",status:row.status,attempts:row.attempts,
  createdAt:row.created_at,leaseUntil:row.lease_until,
  urgent:urgentSupportTopics.some(topic=>topic===row.topic),
  stale:row.status==="pending"&&Date.parse(row.lease_until)<=time
 }))};
}
