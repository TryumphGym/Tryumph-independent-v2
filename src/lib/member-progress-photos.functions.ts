import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { contentReportReasons } from "./content-report";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  cleanProgressPhoto,
  parseProgressPhotoKey,
  progressPhotoIdentity,
  progressPhotoKey,
  progressPhotoStoredLimit,
  progressPhotoAnnotation,
} from "./member-progress-photos";

const identity = progressPhotoIdentity.extend({ owner: z.uuid() });
const bucketName = "member-progress-photos";

async function enabled() {
  const { runtimeEnv } = await import("./runtime-env.server");
  return runtimeEnv("MEMBER_PROGRESS_PHOTOS_ENABLED") === "true";
}

async function ownedPhotos(viewer: string, requestedOwner: string) {
  if (viewer !== requestedOwner) throw new Error("Private photo access denied");
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const result = await supabaseAdmin
    .from("profiles")
    .select("role")
    .eq("id", viewer)
    .maybeSingle();
  if (result.error || result.data?.role !== "member")
    throw new Error("Private photo access denied");
  return supabaseAdmin.storage.from(bucketName);
}

export const listProgressPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid() }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!(await enabled())) return { enabled: false, photos: [] };
    const bucket = await ownedPhotos(context.userId, data.owner);
    const result = await bucket.list(context.userId, {
      limit: 24,
      sortBy: { column: "name", order: "desc" },
    });
    if (result.error) throw new Error("Could not load private photos");
    return {
      enabled: true,
      photos: result.data.flatMap((row) => {
        const photo = parseProgressPhotoKey(row.name);
        return photo ? [photo] : [];
      }),
    };
  });

export const readProgressPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(identity)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!(await enabled())) throw new Error("Private photos unavailable");
    const bucket = await ownedPhotos(context.userId, data.owner);
    const result = await bucket.download(
      `${context.userId}/${progressPhotoKey(data)}`,
    );
    if (result.error || result.data.size > progressPhotoStoredLimit)
      throw new Error("Photo unavailable");
    return Buffer.from(await result.data.arrayBuffer()).toString("base64");
  });

export const saveProgressPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    identity.extend({
      webp: z
        .string()
        .min(1)
        .max(Math.ceil(progressPhotoStoredLimit / 3) * 4),
    }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!(await enabled())) throw new Error("Private photos unavailable");
    const bucket = await ownedPhotos(context.userId, data.owner);
    const photo = cleanProgressPhoto(Buffer.from(data.webp, "base64"));
    const result = await bucket.upload(
      `${context.userId}/${progressPhotoKey(data)}`,
      photo,
      {
        contentType: "image/webp",
        upsert: false,
        cacheControl: "0",
      },
    );
    if (result.error && result.error.statusCode !== "409")
      throw new Error("Could not save private photo");
    return true;
  });

export const deleteProgressPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(identity)
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const bucket = await ownedPhotos(context.userId, data.owner);
    const result = await bucket.remove([
      `${context.userId}/${progressPhotoKey(data)}`,
    ]);
    if (result.error) throw new Error("Could not delete private photo");
    return true;
  });

export const readProgressPhotoAnnotation=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth]).inputValidator(identity)
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  if(!(await enabled()))throw new Error("Private photos unavailable");
  await ownedPhotos(context.userId,data.owner);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const key=progressPhotoKey(data);
  const result=await supabaseAdmin.from("member_progress_photo_annotations").select("note,measurement_kind,measurement_value").eq("owner_id",context.userId).eq("photo_key",key).maybeSingle();
  if(result.error)throw new Error("Private photo notes unavailable");
  const row=result.data;
  return progressPhotoAnnotation.parse({note:row?.note??"",measurement:row?.measurement_kind?{kind:row.measurement_kind,value:row.measurement_value}:null});
 });
export const saveProgressPhotoAnnotation=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth]).inputValidator(identity.extend({annotation:progressPhotoAnnotation}))
 .handler(async({data,context})=>{
  setResponseHeader("Cache-Control","private, no-store");
  if(!(await enabled()))throw new Error("Private photos unavailable");
  await ownedPhotos(context.userId,data.owner);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const annotation=progressPhotoAnnotation.parse(data.annotation);
  const result=await supabaseAdmin.rpc("save_private_progress_photo_annotation",{p_owner:context.userId,p_photo_key:progressPhotoKey(data),p_note:annotation.note,p_kind:annotation.measurement?.kind??null,p_value:annotation.measurement?.value??null});
  if(result.error)throw new Error("Could not save private photo notes");
  return true;
 });

async function sharingEnabled(){
 const {runtimeEnv}=await import("./runtime-env.server");
 return await enabled()&&runtimeEnv("MEMBER_PROGRESS_PHOTO_SHARING_ENABLED")==="true";
}
export const listProgressPhotoGrants=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(identity)
.handler(async({data,context})=>{
 setResponseHeader("Cache-Control","private, no-store");
 await ownedPhotos(context.userId,data.owner);
 const canShare=await sharingEnabled();
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const r=await supabaseAdmin.rpc("list_private_photo_grants",{p_member:context.userId,p_key:progressPhotoKey(data)});
 if(r.error)throw new Error("Photo sharing unavailable");
 return {enabled:canShare,grants:r.data??[]};
});
export const setProgressPhotoGrant=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(identity.extend({trainer:z.uuid(),share:z.boolean()}))
.handler(async({data,context})=>{
 setResponseHeader("Cache-Control","private, no-store");
 await ownedPhotos(context.userId,data.owner);
 if(data.share&&!await sharingEnabled())throw new Error("Photo sharing unavailable");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const r=await supabaseAdmin.rpc("set_private_photo_grant",{p_member:context.userId,p_trainer:data.trainer,p_key:progressPhotoKey(data),p_enabled:data.share});
 if(r.error)throw new Error("Photo permission could not be changed");
 return true;
});
const coachPhotoOwner=z.object({trainer:z.uuid(),member:z.uuid()});
export const listCoachProgressPhotos=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(coachPhotoOwner)
.handler(async({data,context})=>{
 setResponseHeader("Cache-Control","private, no-store");
 if(context.userId!==data.trainer||!await sharingEnabled())return {enabled:false,photos:[]};
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const r=await supabaseAdmin.rpc("list_coach_private_photos",{p_trainer:context.userId,p_member:data.member});
 if(r.error)throw new Error("Shared photos unavailable");
 return {enabled:true,photos:(r.data??[]).flatMap(row=>{const p=parseProgressPhotoKey(row.photo_key);return p?[p]:[];})};
});
export const readCoachProgressPhoto=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(progressPhotoIdentity.extend({trainer:z.uuid(),member:z.uuid()}))
.handler(async({data,context})=>{
 setResponseHeader("Cache-Control","private, no-store");
 if(context.userId!==data.trainer||!await sharingEnabled())throw new Error("Private photo access denied");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const key=progressPhotoKey(data),args={p_trainer:context.userId,p_member:data.member,p_key:key};
 const before=await supabaseAdmin.rpc("authorize_coach_private_photo",{...args,p_audit:false});
 if(before.error||!before.data)throw new Error("Private photo access denied");
 const r=await supabaseAdmin.storage.from(bucketName).download(data.member+"/"+key);
 if(r.error||r.data.size>progressPhotoStoredLimit)throw new Error("Shared photo unavailable");
 const bytes=Buffer.from(await r.data.arrayBuffer()).toString("base64");
 const after=await supabaseAdmin.rpc("authorize_coach_private_photo",{...args,p_audit:true});
 if(after.error||after.data!==before.data||!await sharingEnabled())throw new Error("Private photo access denied");
 return bytes;
});


export const reportCoachProgressPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(progressPhotoIdentity.extend({
    trainer: z.uuid(), member: z.uuid(),
    reason: z.enum(contentReportReasons),
  }))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.trainer || !await sharingEnabled())
      throw new Error("Private photo report unavailable");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("report_shared_progress_photo", {
      p_trainer: context.userId, p_member: data.member,
      p_key: progressPhotoKey(data), p_reason: data.reason,
    });
    if (result.error) throw new Error("Private photo report unavailable");
  });
