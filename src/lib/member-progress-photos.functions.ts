import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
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
