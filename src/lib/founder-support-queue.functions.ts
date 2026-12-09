import {createServerFn} from "@tanstack/react-start";
import {setResponseHeader} from "@tanstack/react-start/server";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {prepareSupportDeliveryQueue,supportQueueScope,urgentSupportTopics} from "./support-delivery-queue";

export const readFounderSupportDeliveryQueue=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(z.object({owner:z.uuid(),scope:supportQueueScope}))
 .handler(async({context,data})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const {runtimeEnv}=await import("./runtime-env.server");
  if(context.userId!==data.owner||runtimeEnv("PROGRAM_TERMS_OWNER_ID")!==context.userId)
   throw new Error("Founder-only access required");
  const role=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  const active=await context.supabase.rpc("account_can_act",{p_id:context.userId,p_content:false});
  if(role.error||role.data!==true||active.error||active.data!==true)throw new Error("Founder-only access required");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const now=new Date().toISOString();
  let query=supabaseAdmin.from("contact_delivery_requests").select("request_id,topic,status,attempts,created_at,lease_until").in("status",["pending","failed"]);
  if(data.scope==="urgent")query=query.in("topic",[...urgentSupportTopics]);
  if(data.scope==="failed")query=query.eq("status","failed");
  if(data.scope==="stale")query=query.eq("status","pending").lte("lease_until",now);
  const result=await query.order("created_at",{ascending:true}).order("request_id",{ascending:true}).limit(51);
  if(result.error)throw new Error("Support delivery queue unavailable");
  return prepareSupportDeliveryQueue(result.data,now);
 });
