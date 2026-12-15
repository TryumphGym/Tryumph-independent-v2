import { usesQaLiveKitIsolation } from "./qa-livekit.server";
import { assertProgramMediaReady } from "./program-media.server";
import { runtimeEnv } from "@/lib/runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { env } from "cloudflare:workers";

/** R2 binding is defined in wrangler; raw recording never becomes a public URL. */
function recordingsBucket(): {
  get(key: string): Promise<{ body: ReadableStream<Uint8Array> } | null>;
} {
  const bucket = (env as unknown as Record<string, unknown>)["R2_RECORDINGS"];
  if (!bucket || typeof (bucket as { get?: unknown }).get !== "function")
    throw new Error("R2_RECORDINGS binding not configured");
  return bucket as ReturnType<typeof recordingsBucket>;
}

/** Stream the R2 recording to Bunny. Never expose the raw object or provider keys in the browser. */
export async function finishRecordedClass(egressId: string, expectedTrainer?: string) {
  if (usesQaLiveKitIsolation())
    throw new Error("Recording disabled for QA attendance");
  const { data: priorRecording, error } = await supabaseAdmin
    .from("live_recordings")
    .select("*")
    .eq("egress_id", egressId)
    .maybeSingle();
  if (error || !priorRecording ||
      (expectedTrainer && priorRecording.trainer_id !== expectedTrainer))
    throw new Error("Recording is unavailable");
  if (priorRecording.import_status === "ready" && priorRecording.bunny_guid)
    return { videoId: priorRecording.trainer_video_id };
  if (priorRecording.status !== "completed")
    throw new Error("Recording is not ready to import");
  if (priorRecording.import_status === "importing" && !priorRecording.bunny_guid)
    throw new Error("An earlier recording import needs provider confirmation. Contact support before retrying.");
  const sourceSession = await supabaseAdmin
    .from("live_sessions")
    .select("session_type")
    .eq("id", priorRecording.session_id)
    .single();
  if (sourceSession.error)
    throw new Error("Original class visibility unavailable");
  const protectedRecording = sourceSession.data.session_type === "subscriber";
  const libraryId = protectedRecording
    ? assertProgramMediaReady()
    : runtimeEnv("BUNNY_STREAM_LIBRARY_ID");
  const apiKey = runtimeEnv(
    protectedRecording ? "BUNNY_PROGRAM_API_KEY" : "BUNNY_STREAM_API_KEY",
  );
  if (!libraryId || !apiKey) throw new Error("Bunny Stream is not configured");
  const claim = await supabaseAdmin.rpc("claim_recording_import", {
    p_egress_id: egressId,
  });
  const recording = claim.data?.[0];
  if (claim.error || !recording)
    throw new Error("Import already running; retry after lease expiry");
  if (
    recording.egress_id !== egressId ||
    recording.session_id !== priorRecording.session_id ||
    recording.trainer_id !== priorRecording.trainer_id ||
    recording.status !== "completed" ||
    !recording.object_key ||
    !recording.object_key.startsWith(
      `live-recordings/${recording.session_id}/`,
    ) ||
    !recording.object_key.endsWith(".mp4") ||
    recording.object_key.includes("..")
  )
    throw new Error("Recording is not ready to import");
  if (recording.import_status === "importing" && !recording.bunny_guid)
    throw new Error("An earlier recording import needs provider confirmation. Contact support before retrying.");
  const lease = recording.import_lease_until;
  if (!lease) throw new Error("Recording import lease unavailable");
  const source = await recordingsBucket().get(recording.object_key);
  if (!source) throw new Error("R2 recording object not found");
  let guid: string | null = recording.bunny_guid;
  if (!guid) {
    const { data: session } = await supabaseAdmin
      .from("live_sessions")
      .select("title")
      .eq("id", recording.session_id)
      .single();
    // Bunny's create endpoint does not give us a durable idempotency key.
    // Reserve the allocation before sending a request whose response can be lost.
    const allocation = await supabaseAdmin.from("live_recordings")
      .update({ import_status: "importing", updated_at: new Date().toISOString() })
      .eq("egress_id", egressId).eq("import_lease_until", lease)
      .neq("import_status", "importing").is("bunny_guid", null)
      .select("egress_id").maybeSingle();
    if (allocation.error || allocation.data?.egress_id !== egressId)
      throw new Error("Recording import allocation could not be confirmed.");
    let allocated: string | undefined;
    try {
      const response = await fetch(
        `https://video.bunnycdn.com/library/${libraryId}/videos`,
        {
          method: "POST",
          headers: { AccessKey: apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ title: session?.title ?? "Recorded Tryumph class" }),
        },
      );
      if (response.ok) {
        const result = (await response.json()) as { guid?: unknown };
        if (typeof result.guid === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(result.guid))
          allocated = result.guid;
      }
    } catch {
      // An interrupted response cannot tell us whether the provider created it.
    }
    if (!allocated)
      throw new Error("Bunny allocation could not be confirmed. Contact support before retrying.");
    guid = allocated;
    const saved = await supabaseAdmin
      .from("live_recordings")
      .update({
        bunny_guid: guid,
        import_status: "importing",
        updated_at: new Date().toISOString(),
      })
      .eq("egress_id", egressId).eq("import_lease_until", lease)
      .eq("import_status", "importing").is("bunny_guid", null)
      .select("egress_id").maybeSingle();
    if (saved.error || saved.data?.egress_id !== egressId)
      throw new Error("Bunny allocation could not be confirmed. Contact support before retrying.");
  }
  const uploaded = await fetch(
    `https://video.bunnycdn.com/library/${libraryId}/videos/${encodeURIComponent(guid)}`,
    {
      method: "PUT",
      headers: { AccessKey: apiKey, "Content-Type": "video/mp4" },
      body: source.body,
    },
  );
  if (!uploaded.ok)
    throw new Error(`Bunny video upload failed (${uploaded.status})`);
  // Review is mandatory; no recording is visible in On-Demand until the admin approves it.
  const { data: session, error: sessionError } = await supabaseAdmin
    .from("live_sessions")
    .select("title,category,level,minutes")
    .eq("id", recording.session_id)
    .single();
  if (sessionError || !session) throw new Error("Original class not found");
  // Derive a stable UUID from the unique egress ID so webhook retries cannot create duplicates.
  const hash = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(recording.egress_id),
    ),
  );
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = [...hash.slice(0, 16)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const stableVideoId =
    recording.trainer_video_id ??
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  if (protectedRecording) {
    const upload = await supabaseAdmin.from("video_uploads").upsert(
      {
        guid,
        user_id: recording.trainer_id,
        library_id: libraryId,
        access_scope: "program",
      },
      { onConflict: "guid", ignoreDuplicates: true },
    );
    if (upload.error) throw upload.error;
  }
  const { error: videoError } = await supabaseAdmin
    .from("trainer_videos")
    .upsert(
      {
        id: stableVideoId,
        user_id: recording.trainer_id,
        title: `${session.title} (live recording)`,
        category: session.category,
        level: session.level,
        minutes: session.minutes,
        path: `bunny:${libraryId}:${guid}`,
        breaks: [],
        break_seconds: 0,
        review_status: "pending",
        access_scope: protectedRecording ? "program" : "public",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (videoError) throw videoError;
  const existing = await supabaseAdmin
    .from("trainer_videos")
    .select("id,user_id,path,access_scope")
    .eq("id", stableVideoId)
    .single();
  const video = existing.data;
  if (existing.error || !video || video.user_id !== recording.trainer_id ||
      video.path !== `bunny:${libraryId}:${guid}` ||
      video.access_scope !== (protectedRecording ? "program" : "public"))
    throw new Error(
      existing.error?.message ?? "Unable to submit recording for approval",
    );
  if (protectedRecording) {
    const visibility = await supabaseAdmin.from("creator_video_access").upsert(
      {
        video_id: video.id,
        trainer_id: recording.trainer_id,
        audience: "subscribers",
      },
      { onConflict: "video_id", ignoreDuplicates: true },
    );
    if (visibility.error) throw visibility.error;
  }
  const marked = await supabaseAdmin
    .from("live_recordings")
    .update({
      trainer_video_id: video.id,
      import_status: "ready",
      import_lease_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq("egress_id", egressId).eq("import_lease_until", lease)
    .select("egress_id").maybeSingle();
  if (marked.error || marked.data?.egress_id !== egressId)
    throw new Error("Could not confirm the recording import. Check its status before retrying.");
  return { videoId: video.id };
}
