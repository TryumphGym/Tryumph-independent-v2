import { setResponseHeader } from "@tanstack/react-start/server";
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
const monthSchema=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const cents=z.number().int().min(0).max(100000000);
const category=z.enum(["hosting","operating"]);
const basis=z.enum(["reported","estimate"]);
const provider=z.enum(["Supabase","Cloudflare","Bunny.net","LiveKit","Stripe","Resend","AdSense","Other"]);
const unit=z.enum(["","minutes","GB","requests","emails","USD","other"]);
const date=z.iso.date();
const snapshotSchema=z.object({
 costs:z.array(z.object({id:z.uuid(),category,label:z.string(),basis,cents,updated_at:z.string()})),
 costCount:z.number().int().nonnegative(),
 totals:z.object({reportedHosting:z.number().nonnegative(),estimatedHosting:z.number().nonnegative(),reportedOperating:z.number().nonnegative(),estimatedOperating:z.number().nonnegative(),reportedCount:z.number().int().nonnegative(),estimateCount:z.number().int().nonnegative()}),
 providers:z.array(z.object({provider,observed_on:date,usage_amount:z.number().nonnegative().nullable(),usage_limit:z.number().positive().nullable(),usage_unit:unit,credit_cents:cents.nullable(),credit_expires:date.nullable()}))
});
async function founder(userId:string,expected:string,client:SupabaseClient<Database>){
 const {requireFounderAccess}=await import("./founder-access.server");
 await requireFounderAccess(userId,expected,client);
 return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
export const readFounderOperatingRecords=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({owner:z.uuid(),month:monthSchema}).parse(d))
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const db=await founder(context.userId,data.owner,context.supabase);
  const r=await db.rpc("founder_operating_snapshot",{p_owner:context.userId,p_month:data.month+"-01"});
  if(r.error)throw new Error("Unable to load manual operating records");
  return snapshotSchema.parse(r.data);
 });
export const saveFounderCost=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({owner:z.uuid(),id:z.uuid(),month:monthSchema,category,label:z.string().trim().min(1).max(100),basis,cents}).parse(d))
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const db=await founder(context.userId,data.owner,context.supabase);
  const r=await db.rpc("save_founder_operating_cost",{p_owner:context.userId,p_id:data.id,p_month:data.month+"-01",p_category:data.category,p_label:data.label,p_basis:data.basis,p_cents:data.cents});
  if(r.error)throw new Error("Unable to save manual cost");
 });
export const removeFounderCost=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({owner:z.uuid(),id:z.uuid()}).parse(d))
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const db=await founder(context.userId,data.owner,context.supabase);
  const r=await db.rpc("remove_founder_operating_cost",{p_owner:context.userId,p_id:data.id});
  if(r.error)throw new Error("Unable to remove manual cost");
 });
export const saveFounderProviderObservation=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({owner:z.uuid(),provider,observed:date,amount:z.number().min(0).max(1e12).nullable(),limit:z.number().min(.000001).max(1e12).nullable(),unit,credit:cents.nullable(),expiry:date.nullable()}).parse(d))
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  const db=await founder(context.userId,data.owner,context.supabase);
  const r=await db.rpc("save_founder_provider_observation",{p_owner:context.userId,p_provider:data.provider,p_observed:data.observed,p_amount:data.amount,p_limit:data.limit,p_unit:data.unit,p_credit:data.credit,p_expiry:data.expiry});
  if(r.error)throw new Error("Unable to save provider observation. Check the date and values.");
 });
