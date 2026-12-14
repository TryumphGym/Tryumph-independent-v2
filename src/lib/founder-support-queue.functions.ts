import {createServerFn} from "@tanstack/react-start";
import {setResponseHeader} from "@tanstack/react-start/server";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {prepareSupportDeliveryQueue,supportQueueScope} from "./support-delivery-queue";

export const readFounderSupportDeliveryQueue=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(z.object({owner:z.uuid(),scope:supportQueueScope}))
 .handler(async({context,data})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const {requireFounderAccess}=await import("./founder-access.server");
  await requireFounderAccess(context.userId,data.owner,context.supabase);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const now=new Date().toISOString();
  const result=await supabaseAdmin.rpc("read_prioritized_support_delivery",{p_scope:data.scope});
  if(result.error)throw new Error("Support delivery queue unavailable");
  return prepareSupportDeliveryQueue(result.data,now);
 });
