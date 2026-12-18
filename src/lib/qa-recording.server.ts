import { AccessToken, EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType,
  ParticipantInfo_State, RoomServiceClient, S3Upload, TrackSource, type EgressInfo } from "livekit-server-sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { QA_UUID, qaFixtureRuntime } from "./qa-fixture-scope.server";
import { QA_RECORDING_PREFIX } from "./qa-recording-room";
import { matchesTrainerRecording } from "./recording-capture.server";
import { runtimeEnv } from "./runtime-env.server";

const db = supabaseAdmin as unknown as SupabaseClient;
const rowSchema = z.object({
  id: z.uuid(), trainer: z.uuid(), observer: z.uuid(), opens_at: z.iso.datetime({ offset: true }),
  closes_at: z.iso.datetime({ offset: true }), endpoint: z.string(), bucket: z.string(), library: z.string(),
  capture: z.enum(["idle", "starting", "processing", "completed", "failed"]), egress_id: z.string().nullable(),
  object_bytes: z.number().int().positive().safe().nullable(), bunny_guid: z.uuid().nullable(),
  import_state: z.enum(["pending", "allocating", "uploading", "imported"]),
  room_closed: z.boolean(), cleanup_started: z.boolean(), cleaned: z.boolean(),
});
type Row = z.infer<typeof rowSchema>;

type PrivateObjects = {
  get(key: string): Promise<{ size: number; body: ReadableStream<Uint8Array> } | null>;
  delete(key: string): Promise<void>;
};

function destination() {
  const id = runtimeEnv("QA_RECORDING_FIXTURE_ID") ?? "";
  const bucket = runtimeEnv("QA_RECORDING_R2_BUCKET") ?? "";
  const endpoint = runtimeEnv("QA_RECORDING_R2_ENDPOINT") ?? "";
  const library = runtimeEnv("QA_RECORDING_BUNNY_LIBRARY_ID") ?? "";
  const objects = (env as unknown as Record<string, Partial<PrivateObjects>>)["R2_QA_RECORDINGS"];
  if (!qaFixtureRuntime() || runtimeEnv("QA_RECORDING_ENABLED") !== "true" ||
    runtimeEnv("QA_RECORDING_PRIVATE_DESTINATION_VERIFIED") !== "true" ||
    !QA_UUID.test(id) || !/^tryumph-qa-recordings(?:-[a-z0-9-]+)?$/.test(bucket) ||
    !/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint) ||
    !/^[1-9][0-9]+$/.test(library) || library === "789649" ||
    library === runtimeEnv("BUNNY_STREAM_LIBRARY_ID") || library === runtimeEnv("BUNNY_PROGRAM_LIBRARY_ID") ||
    typeof objects?.get !== "function" || typeof objects.delete !== "function") return null;
  return { id, bucket, endpoint, library, objects: objects as PrivateObjects,
    room: QA_RECORDING_PREFIX + id, file: `qa-recording/${id}/trainer.mp4` };
}

async function fixture(user?: string, draining = false) {
  const target = destination();
  if (!target) throw new Error("QA recording is closed");
  const result = await db.from("qa_recording_fixtures").select("*").eq("id", target.id).maybeSingle();
  if (result.error || !result.data) throw new Error("QA recording fixture unavailable");
  const row = rowSchema.parse(result.data);
  const expires = Date.parse(row.closes_at);
  const now = Date.now();
  if (row.id !== target.id || row.endpoint !== target.endpoint || row.bucket !== target.bucket ||
    row.library !== target.library || now < Date.parse(row.opens_at) ||
    now > expires + (draining ? 24 * 3600_000 : 0) ||
    (user !== undefined && user !== row.trainer && user !== row.observer))
    throw new Error("QA recording fixture unavailable");
  if (user && (await supabaseAdmin.rpc("account_can_act", { p_id: user, p_content: false })).data !== true)
    throw new Error("QA recording access denied");
  return { ...target, row, expires };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

async function compare(row: Row, change: Partial<Row>) {
  const result = await db.from("qa_recording_fixtures").update(change).eq("id", row.id)
    .eq("capture", row.capture).eq("import_state", row.import_state)
    .eq("room_closed", row.room_closed).eq("cleanup_started", row.cleanup_started).eq("cleaned", row.cleaned).select("id").maybeSingle();
  if (result.error) throw new Error("Could not confirm QA recording state");
  return Boolean(result.data);
}

function credentials() {
  const url = runtimeEnv("LIVEKIT_URL") ?? "";
  const key = runtimeEnv("LIVEKIT_API_KEY");
  const secret = runtimeEnv("LIVEKIT_API_SECRET");
  if (!/^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/.test(url) || !key || !secret)
    throw new Error("QA LiveKit is unavailable");
  return { url, key, secret };
}

function provider() {
  const { url, key, secret } = credentials();
  const base = url.replace(/^wss:/, "https:");
  return { egress: new EgressClient(base, key, secret), rooms: new RoomServiceClient(base, key, secret) };
}

function output(scope: Fixture) {
  const accessKey = runtimeEnv("QA_RECORDING_R2_ACCESS_KEY");
  const secret = runtimeEnv("QA_RECORDING_R2_SECRET_KEY");
  if (!accessKey || !secret) throw new Error("Private QA Egress output is unavailable");
  return new EncodedFileOutput({
    fileType: EncodedFileType.MP4, filepath: scope.file,
    output: { case: "s3", value: new S3Upload({
      accessKey, secret, endpoint: scope.endpoint, bucket: scope.bucket, region: "auto", forcePathStyle: true,
    }) },
  });
}

function verify(scope: Fixture, job: EgressInfo) {
  // Match exact output without needing to inspect or log storage credentials.
  const file = new EncodedFileOutput({
    fileType: EncodedFileType.MP4, filepath: scope.file,
    output: { case: "s3", value: new S3Upload({ endpoint: scope.endpoint, bucket: scope.bucket }) },
  });
  return matchesTrainerRecording(job, scope.room, scope.row.trainer, file);
}

export async function issueQaRecordingToken(user: string, name: string) {
  const scope = await fixture(user);
  if (scope.row.room_closed) throw new Error("QA room has closed");
  const trainer = user === scope.row.trainer;
  if (trainer && (await supabaseAdmin.rpc("trainer_is_eligible", { p_user_id: user, p_live: true })).data !== true)
    throw new Error("QA trainer is ineligible");
  const { url, key, secret } = credentials();
  const ttl = Math.floor((scope.expires-Date.now())/1000);
  if (ttl < 1) throw new Error("QA recording is closed");
  const token = new AccessToken(key, secret, { identity: user, name: name.slice(0, 80), ttl: Math.min(ttl, 120) });
  token.addGrant({ room: scope.room, roomJoin: true, canPublish: trainer, canSubscribe: true,
    canPublishSources: trainer ? [TrackSource.CAMERA, TrackSource.MICROPHONE] : [],
    canPublishData: false, roomAdmin: false, roomRecord: false,
  });
  return { token: await token.toJwt(), url, isHost: trainer, isPrivate: false, waiting: false,
    hostIdentity: scope.row.trainer, classroomChat: false, classroomCameras: false };
}

async function recordResult(scope: Fixture, job: EgressInfo) {
  if (!verify(scope, job)) throw new Error("QA recording identity mismatch");
  const results = job.fileResults;
  const file = results[0];
  const size = Number(file?.size);
  const completed = job.status === EgressStatus.EGRESS_COMPLETE && results.length === 1 &&
    file?.filename === scope.file && Number.isSafeInteger(size) && size > 0;
  const ended = job.status >= EgressStatus.EGRESS_COMPLETE;
  return compare(scope.row, { egress_id: job.egressId, capture: completed ? "completed" : ended ? "failed" : "processing",
    object_bytes: completed ? size : null });
}

export async function startQaRecording(user: string) {
  const scope = await fixture(user);
  if (scope.row.trainer !== user || scope.row.room_closed ||
    (await supabaseAdmin.rpc("trainer_is_eligible", { p_user_id: user, p_live: true })).data !== true)
    throw new Error("Only the QA class trainer may record");
  if (["processing","completed"].includes(scope.row.capture)) return;
  if (scope.row.capture === "failed") throw new Error("Use a reviewed new fixture after a failed recording");
  const { rooms, egress } = provider();
  if (scope.row.capture === "starting") {
    const jobs = (await egress.listEgress({ roomName: scope.room })).filter((job) => verify(scope, job));
    if (jobs.length !== 1 || !(await recordResult(scope, jobs[0]!)))
      throw new Error("Recording start is unconfirmed. Retry verification without creating another recording.");
    return;
  }
  const file = output(scope);
  const participant = await rooms.getParticipant(scope.room, user);
  if (participant.identity !== user || participant.state !== ParticipantInfo_State.ACTIVE ||
    participant.permission?.canPublish !== true)
    throw new Error("Join the QA room as the trainer before starting");
  if ((await egress.listEgress({ roomName: scope.room })).length !== 0)
    throw new Error("An existing provider recording requires reconciliation");
  if (scope.expires <= Date.now() || !(await compare(scope.row, { capture: "starting" })))
    throw new Error("QA recording changed. Retry status.");
  const job = await egress.startParticipantEgress(scope.room, user, { file }, { screenShare: false });
  if (!(await recordResult({ ...scope, row: { ...scope.row, capture: "starting" } }, job)))
    throw new Error("Recording start is unconfirmed. Retry verification.");
}

export async function acceptQaRecordingCompletion(job: EgressInfo) {
  const target = destination();
  if (!target || job.roomName !== target.room) return;
  const scope = await fixture(undefined, true);
  if (!verify(scope, job) || ["completed","failed"].includes(scope.row.capture)) return;
  if (scope.row.capture === "starting" && !scope.row.egress_id)
    throw new Error("QA recording start is being confirmed");
  if (scope.row.capture !== "processing" || scope.row.egress_id !== job.egressId) return;
  if (!(await recordResult(scope, job))) throw new Error("QA recording completion requires retry");
}

function bunny(scope: Fixture, guid?: string) {
  const key = runtimeEnv("QA_RECORDING_BUNNY_API_KEY");
  if (!key || (guid && !QA_UUID.test(guid))) throw new Error("Private QA video destination unavailable");
  const url = `https://video.bunnycdn.com/library/${scope.library}/videos${guid ? "/" + guid : ""}`;
  return { url, headers: { AccessKey: key } };
}

export async function importQaRecording(user: string) {
  const scope = await fixture(user);
  const { row } = scope;
  if (row.trainer !== user || row.capture !== "completed" || row.cleanup_started)
    throw new Error("Only the QA trainer can import a completed recording");
  if (row.import_state === "imported") return;
  if (row.import_state === "allocating")
    throw new Error("QA video allocation is unconfirmed. Reconcile its exact provider record before retrying.");
  const source = await scope.objects.get(scope.file);
  if (!source || source.size !== row.object_bytes) throw new Error("Private recording bytes do not match completion");
  let guid = row.bunny_guid;
  if (!guid) {
    const pending = bunny(scope);
    if (scope.expires <= Date.now() || !(await compare(row, { import_state: "allocating" })))
      throw new Error("QA import state changed");
    const created = await fetch(pending.url, { method: "POST", headers: { ...pending.headers, "Content-Type": "application/json" },
      body: JSON.stringify({ title: `QA recording ${scope.id}` }) });
    if (!created.ok) throw new Error("QA video allocation is unconfirmed");
    guid = z.object({ guid: z.uuid() }).parse(await created.json()).guid;
    if (!(await compare({ ...row, import_state: "allocating" }, { import_state: "uploading", bunny_guid: guid })))
      throw new Error("QA video allocation is unconfirmed");
  }
  const upload = bunny(scope, guid);
  if (scope.expires <= Date.now()) throw new Error("QA import window ended");
  const response = await fetch(upload.url, { method: "PUT", headers: { ...upload.headers, "Content-Type": "video/mp4" },
    body: source.body });
  if (!response.ok || !(await compare({ ...row, import_state: "uploading" }, { import_state: "imported" })))
    throw new Error("QA import was not confirmed. Retry the same private allocation.");
}

function missing(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "not_found";
}

async function closeScopedRoom(scope: Fixture) {
  if (scope.row.room_closed) return;
  const { rooms, egress } = provider();
  const active = await egress.listEgress({ roomName: scope.room, active: true });
  if (active.some((job) => !verify(scope, job) || (scope.row.egress_id !== null && scope.row.egress_id !== job.egressId)))
    throw new Error("Unexpected Egress job in the QA room. Reconcile before cleanup.");
  // Disconnect everyone so a delayed trainer recording start cannot capture more media.
  await rooms.deleteRoom(scope.room).catch((error: unknown) => { if (!missing(error)) throw error; });
  for (const job of active) await egress.stopEgress(job.egressId).catch(async (error: unknown) => {
    const pending = await egress.listEgress({ roomName: scope.room, active: true });
    if (pending.some((candidate) => candidate.egressId === job.egressId)) throw error;
  });
  const result = await db.from("qa_recording_fixtures").update({ room_closed: true }).eq("id", scope.id).eq("cleaned", false);
  if (result.error) throw new Error("QA hangup could not be confirmed");
}

export async function maintainQaRecordingDeadline() {
  if (!destination()) return;
  const scope = await fixture(undefined, true).catch(() => null);
  if (scope && Date.now() >= scope.expires) await closeScopedRoom(scope);
}

function cleanupAvailable(row: Row) {
  return runtimeEnv("QA_RECORDING_CLEANUP_ENABLED") === "true" && row.room_closed && !row.cleaned &&
    ["idle","completed","failed"].includes(row.capture) && ["pending","imported"].includes(row.import_state);
}

export async function qaRecordingAction(user: string, action: "read" | "start" | "close" | "import" | "cleanup") {
  const scope = await fixture(user, true);
  if (action !== "read" && (user !== scope.row.trainer || scope.row.cleaned)) throw new Error("Only the QA trainer may manage recording");
  if (action === "start") await startQaRecording(user);
  if (action === "import") await importQaRecording(user);
  if (action === "close") await closeScopedRoom(scope);
  if (action === "cleanup") {
    if (!cleanupAvailable(scope.row))
      throw new Error("QA cleanup awaits closed-room and artifact confirmation");
    if (!scope.row.cleanup_started && !(await compare(scope.row, { cleanup_started: true })))
      throw new Error("QA artifacts changed. Refresh before cleanup.");
    if (scope.row.bunny_guid) {
      const deleteVideo = bunny(scope, scope.row.bunny_guid);
      const response = await fetch(deleteVideo.url, { method: "DELETE", headers: deleteVideo.headers });
      if (!response.ok && response.status !== 404) throw new Error("QA video cleanup was not confirmed");
    }
    await scope.objects.delete(scope.file);
    if (!(await compare({ ...scope.row, cleanup_started: true }, { cleaned: true }))) throw new Error("QA cleanup was not confirmed");
    return { trainer: true, capture: scope.row.capture, importState: scope.row.import_state, closed: true, cleaned: true, cleanupAvailable: false };
  }
  const current = await fixture(user, true);
  return { trainer: user === current.row.trainer, capture: current.row.capture, importState: current.row.import_state,
    closed: current.row.room_closed, cleaned: current.row.cleaned,
    cleanupAvailable: cleanupAvailable(current.row) && user === current.row.trainer };
}
