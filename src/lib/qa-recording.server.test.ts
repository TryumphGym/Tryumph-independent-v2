// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  config: {} as Record<string,string>, row: {} as Record<string,unknown>, rpc: vi.fn(),
  from: vi.fn(), list: vi.fn(), start: vi.fn(), participant: vi.fn(),
  close: vi.fn(), stop: vi.fn(), get: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: f.from, rpc: f.rpc } }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (key: string) => f.config[key] }));
vi.mock("cloudflare:workers", () => ({ env: { R2_QA_RECORDINGS: { get: f.get, delete: f.remove } } }));
vi.mock("livekit-server-sdk", async (original) => ({
  ...await original<typeof import("livekit-server-sdk")>(),
  EgressClient: class { listEgress = f.list; startParticipantEgress = f.start; stopEgress = f.stop; },
  RoomServiceClient: class { getParticipant = f.participant; deleteRoom = f.close; },
}));
import { EgressInfo, EgressStatus, ParticipantEgressRequest, ParticipantInfo_State } from "livekit-server-sdk";
import { QA_DATABASE, QA_ORIGIN } from "./qa-fixture-scope.server";
import { QA_RECORDING_PREFIX } from "./qa-recording-room";
import { acceptQaRecordingCompletion, issueQaRecordingToken, qaRecordingAction, startQaRecording } from "./qa-recording.server";

const id = "a6410000-0000-4000-8000-000000000001";
const trainer = "a6410000-0000-4000-8000-000000000002";
const observer = "a6410000-0000-4000-8000-000000000003";
const guid = "a6410000-0000-4000-8000-000000000004";
const other = "a6410000-0000-4000-8000-000000000005";
const room = QA_RECORDING_PREFIX + id;
const file = `qa-recording/${id}/trainer.mp4`;
let initial: EgressInfo;

beforeEach(() => {
  vi.resetAllMocks();
  f.config = {
    APP_ORIGIN: QA_ORIGIN, SUPABASE_URL: QA_DATABASE, CREATOR_MEMBERSHIPS_ENABLED: "false",
    STRIPE_EXPECTED_MODE: "test", STRIPE_AUTO_RECONCILE_TRANSFERS: "false", STRIPE_RECONCILIATION_ENABLED: "false",
    LIVEKIT_QA_ATTENDANCE_ONLY: "true", QA_RECORDING_ENABLED: "true", QA_RECORDING_PRIVATE_DESTINATION_VERIFIED: "true",
    QA_RECORDING_FIXTURE_ID: id, QA_RECORDING_R2_BUCKET: "tryumph-qa-recordings-unit",
    QA_RECORDING_R2_ENDPOINT: "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com",
    QA_RECORDING_BUNNY_LIBRARY_ID: "800999", QA_RECORDING_R2_ACCESS_KEY: "fake", QA_RECORDING_R2_SECRET_KEY: "fake",
    QA_RECORDING_BUNNY_API_KEY: "fake", LIVEKIT_URL: "wss://fixture.livekit.cloud", LIVEKIT_API_KEY: "fake",
    LIVEKIT_API_SECRET: "fake-fake-fake-fake-fake-fake-fake-fake",
  };
  f.row = { id, trainer, observer, opens_at: new Date(Date.now()-1000).toISOString(),
    closes_at: new Date(Date.now()+120_000).toISOString(), bucket: f.config["QA_RECORDING_R2_BUCKET"],
    endpoint: f.config["QA_RECORDING_R2_ENDPOINT"], library: "800999", capture: "idle", egress_id: null,
    object_bytes: null, import_state: "pending", bunny_guid: null, room_closed: false, cleanup_started: false, cleaned: false,
  };
  f.from.mockImplementation(() => {
    const matches: Record<string, unknown> = {};
    let update: Record<string,unknown> | undefined;
    const b = {
      select: () => b,
      eq: (key: string, value: unknown) => { matches[key] = value; return b; },
      update: (value: Record<string,unknown>) => { update = value; return b; },
      maybeSingle: async () => {
        if (Object.entries(matches).some(([key,value]) => f.row[key] !== value)) return { data: null, error: null };
        if (update) Object.assign(f.row,update);
        return { data: { ...f.row }, error: null };
      },
      then: (resolve: (value: unknown) => unknown) => {
        if (update) Object.assign(f.row,update);
        return Promise.resolve({ data: null, error: null }).then(resolve);
      },
    };
    return b;
  });
  f.rpc.mockResolvedValue({ data: true });
  f.list.mockResolvedValue([]);
  f.participant.mockResolvedValue({ identity: trainer, state: ParticipantInfo_State.ACTIVE, permission: { canPublish: true } });
  f.start.mockImplementation(async (roomName, identity, output) => {
    initial = new EgressInfo({
      egressId: "EG_verified_fixture", roomName, status: EgressStatus.EGRESS_ACTIVE,
      request: { case: "participant", value: new ParticipantEgressRequest({
        roomName, identity, fileOutputs: [output.file], screenShare: false,
      }) },
    });
    return initial;
  });
});
afterEach(() => vi.unstubAllGlobals());

it("denies the wrong target or participant before reaching capture and gives the observer no publishing or recording grant", async () => {
  await expect(startQaRecording(other)).rejects.toThrow("unavailable");
  await expect(startQaRecording(observer)).rejects.toThrow("trainer");
  expect(f.list).not.toHaveBeenCalled();
  const token = (await issueQaRecordingToken(observer, "Synthetic observer")).token;
  expect(JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString())).toMatchObject({
    sub: observer, video: { room, canPublish: false, roomRecord: false, roomAdmin: false },
  });
  f.config["QA_RECORDING_R2_BUCKET"] = "tryumph-recordings";
  f.from.mockClear();
  await expect(startQaRecording(trainer)).rejects.toThrow("closed");
  expect(f.from).not.toHaveBeenCalled();
});

it("recovers an interrupted start, accepts only the trainer output, retries the same private import, and cleans exactly the registered assets", async () => {
  const issue = f.start.getMockImplementation()!;
  f.start.mockImplementationOnce(async (...args) => { await issue(...args); throw new Error("interrupted"); });
  await expect(startQaRecording(trainer)).rejects.toThrow("interrupted");
  expect(f.row["capture"]).toBe("starting");
  f.list.mockResolvedValueOnce([initial!]);
  await startQaRecording(trainer);
  expect(f.start).toHaveBeenCalledTimes(1);
  expect(f.start).toHaveBeenCalledWith(room, trainer, expect.anything(), { screenShare: false });
  const completed = new EgressInfo({ ...initial!, status: EgressStatus.EGRESS_COMPLETE, fileResults: [{ filename: file, size: 4n }] });
  const foreign = new EgressInfo({ ...completed, request: { case: "participant", value: new ParticipantEgressRequest({
    ...initial!.request.value, roomName: room, identity: observer,
  }) } });
  await acceptQaRecordingCompletion(foreign);
  expect(f.row["capture"]).toBe("processing");
  await acceptQaRecordingCompletion(completed);
  await acceptQaRecordingCompletion(completed);
  expect(f.row).toMatchObject({ capture: "completed", object_bytes: 4 });
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ guid }))
    .mockResolvedValueOnce(new Response(null,{ status: 503 }))
    .mockResolvedValueOnce(new Response(null,{ status: 200 }))
    .mockResolvedValueOnce(new Response(null,{ status: 204 }));
  vi.stubGlobal("fetch",fetch);
  f.get.mockImplementation(async () => ({ size: 4, body: new ReadableStream() }));
  await expect(qaRecordingAction(trainer,"import")).rejects.toThrow("was not confirmed");
  expect(await qaRecordingAction(trainer,"import")).toMatchObject({ importState: "imported" });
  expect(fetch.mock.calls.map((call) => call[1].method)).toEqual(["POST","PUT","PUT"]);
  f.close.mockResolvedValue(undefined);
  await qaRecordingAction(trainer,"close");
  await expect(qaRecordingAction(trainer,"cleanup")).rejects.toThrow("awaits");
  f.config["QA_RECORDING_CLEANUP_ENABLED"] = "true";
  expect(await qaRecordingAction(trainer,"cleanup")).toMatchObject({ cleaned: true });
  expect(f.close).toHaveBeenCalledExactlyOnceWith(room);
  expect(f.remove).toHaveBeenCalledExactlyOnceWith(file);
  expect(fetch.mock.lastCall?.[0]).toBe(`https://video.bunnycdn.com/library/800999/videos/${guid}`);
});
