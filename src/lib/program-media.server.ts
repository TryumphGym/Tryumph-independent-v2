import { runtimeEnv } from "./runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { signBoundedMediaObject, signVideoPath, videoGrantExpiresAt } from "./video-playback.server";
import { assertWorkoutPlaybackAllowed } from "./workout-registration.server";

export function assertProgramMediaReady() {
  const library = runtimeEnv("BUNNY_PROGRAM_LIBRARY_ID");
  if (
    runtimeEnv("BUNNY_PROGRAM_MEDIA_VERIFIED") !== "true" ||
    !library ||
    library === runtimeEnv("BUNNY_STREAM_LIBRARY_ID") ||
    !runtimeEnv("BUNNY_PROGRAM_TOKEN_KEY")
  )
    throw new Error(
      "Protected program delivery is not configured and independently verified.",
    );
  return library;
}
export async function signProgramPath(
  path: string,
  scope: string,
  seconds = 900,
  expiresBy?: number,
) {
  if (scope === "public") return signVideoPath(path, seconds, expiresBy);
  const library = assertProgramMediaReady(),
    match = /^bunny:(\d+):([a-f0-9-]{36})$/i.exec(path);
  if (!match || match[1] !== library)
    throw new Error("Protected video library mismatch");
  const expires = videoGrantExpiresAt(seconds, expiresBy) / 1000;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      `${runtimeEnv("BUNNY_PROGRAM_TOKEN_KEY")}${match[2]}${expires}`,
    ),
  );
  const token = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `https://iframe.mediadelivery.net/embed/${library}/${match[2]}?token=${token}&expires=${expires}&autoplay=true`;
}
export async function programPlayback(
  userId: string,
  editionId: string,
  stepId: string,
  variationId?: string,
) {
  const access = await supabaseAdmin.rpc("program_media_access", {
    p_user: userId,
    p_edition: editionId,
    p_step: stepId,
    ...(variationId ? { p_variation: variationId } : {}),
  });
  if (access.error || !access.data?.[0])
    throw new Error("Program access denied or approved workout unavailable");
  const video = access.data[0];
  const deadline =
    video.access_expires_at == null
      ? undefined
      : Date.parse(video.access_expires_at);
  videoGrantExpiresAt(900, deadline);
  const metadata = await supabaseAdmin
    .from("trainer_videos")
    .select(
      "id,title,minutes,breaks,break_seconds,category,registration_required",
    )
    .eq("id", video.id)
    .eq("path", video.path)
    .eq("access_scope", video.access_scope)
    .eq("review_status", "approved")
    .single();
  if (metadata.error || !metadata.data)
    throw new Error("Approved workout unavailable");
  await assertWorkoutPlaybackAllowed(metadata.data, userId);
  const {
    id,
    title,
    minutes,
    breaks,
    break_seconds: breakSeconds,
    registration_required: registered,
  } = metadata.data;
  const seconds = registered ? 300 : 900;
  if (video.access_scope !== "public") assertProgramMediaReady();
  let imageUrl: string | null = null;
  if (video.image_path) {
    imageUrl = await signBoundedMediaObject(
      "program-demonstrations", video.image_path, videoGrantExpiresAt(300, deadline),
    );
    if (!imageUrl) throw new Error("Approved image unavailable");
  }
  const expiresAt = videoGrantExpiresAt(seconds, deadline);
  const url = await signProgramPath(video.path, video.access_scope, seconds, expiresAt);
  videoGrantExpiresAt(seconds, expiresAt);
  const usage = await supabaseAdmin.rpc("start_bound_program_usage", {
    p_user: userId,
    p_edition: editionId,
    p_step: stepId,
    p_expected: {
      video: video.id, path: video.path, scope: video.access_scope,
      ads: video.ads_allowed ?? false, image: video.image_path ?? null,
      registration: registered ?? false, category: metadata.data.category,
    },
    p_grant_expires: new Date(expiresAt).toISOString(),
    ...(variationId ? { p_variation: variationId } : {}),
  });
  if (usage.error || !usage.data)
    throw new Error("Program playback authorization unavailable");
  videoGrantExpiresAt(seconds, expiresAt);
  return {
    imageUrl,
    usageId: usage.data,
    url: url + (variationId ? "&loop=true" : ""),
    expiresAt,
    video: {
      id,
      title,
      minutes,
      break_seconds: breakSeconds,
      breaks: video.ads_allowed ? breaks : [],
    },
  };
}
