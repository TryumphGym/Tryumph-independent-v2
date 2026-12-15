import { isBoundedStorageGrant } from "./storage-grant.server";
import { runtimeEnv } from "./runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export function videoGrantExpiresAt(seconds: number, expiresBy?: number) {
  const now = Date.now();
  const expiry =
    Math.floor(Math.min(now + seconds * 1000, expiresBy ?? Infinity) / 1000) *
    1000;
  if (!Number.isFinite(expiry) || expiry - now < 1000)
    throw new Error("Program access expired");
  return expiry;
}

export async function signVideoPath(
  path: string,
  seconds = 3600,
  expiresBy?: number,
) {
  const expiry = videoGrantExpiresAt(seconds, expiresBy);
  if (path.startsWith("bunny:")) {
    const match = /^bunny:(\d+):([a-f0-9-]{36})$/i.exec(path);
    const key = runtimeEnv("BUNNY_STREAM_TOKEN_KEY");
    if (!match || !key || match[1] !== runtimeEnv("BUNNY_STREAM_LIBRARY_ID")
      || match[1] === runtimeEnv("BUNNY_PROGRAM_LIBRARY_ID"))
      throw new Error("Secure video playback is not configured");
    const expires = expiry / 1000;
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${key}${match[2]}${expires}`),
    );
    const token = [...new Uint8Array(bytes)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
    return `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}?token=${token}&expires=${expires}&autoplay=true`;
  }
  const url = await signBoundedMediaObject("videos", path, expiry);
  if (!url) throw new Error("Unable to open this workout");
  return url;
}

export async function signBoundedMediaObject(
  bucket: "videos" | "program-demonstrations",
  path: string,
  deadline: number,
) {
  const baseUrl = runtimeEnv("SUPABASE_URL");
  const ttl = Math.floor((deadline - Date.now()) / 1000) - 3;
  if (!baseUrl || ttl < 1) return null;
  const signed = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, ttl);
  const url = signed.data?.signedUrl;
  return !signed.error && url && isBoundedStorageGrant(url, baseUrl, bucket, path, deadline)
    ? url
    : null;
}
