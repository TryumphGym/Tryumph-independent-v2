// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EgressInfo,
  EncodedFileOutput,
  EncodedFileType,
  ParticipantEgressRequest,
  ParticipantInfo,
  ParticipantInfo_State,
  RoomCompositeEgressRequest,
  S3Upload,
} from "livekit-server-sdk";
import { startTrainerRecording } from "./recording-capture.server";

const mocks = vi.hoisted(() => ({
  isolated: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  getParticipant: vi.fn(),
  listEgress: vi.fn(),
  start: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("./qa-livekit.server", () => ({
  usesQaLiveKitIsolation: mocks.isolated,
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (key: string) =>
    ({
      LIVEKIT_URL: "wss://qa.invalid",
      R2_S3_ENDPOINT: "https://r2.invalid",
      R2_RECORDINGS_BUCKET: "synthetic-bucket",
    })[key] ?? "synthetic",
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc },
}));
vi.mock("livekit-server-sdk", async (original) => ({
  ...(await original<typeof import("livekit-server-sdk")>()),
  RoomServiceClient: class {
    getParticipant = mocks.getParticipant;
  },
  EgressClient: class {
    listEgress = mocks.listEgress;
    startParticipantEgress = mocks.start;
  },
}));

const sessionId = "a24d138b-b927-49ad-a612-9d2830fb5953";
const roomName = `live-${sessionId}`;
const filepath = `live-recordings/${sessionId}/trainer.mp4`;
const trainer = "trainer";
const activeTrainer = new ParticipantInfo({
  identity: trainer,
  state: ParticipantInfo_State.ACTIVE,
  permission: { canPublish: true },
});
let session: {
  status: string;
  starts_at: string;
  trainer_id: string;
  recording_enabled: boolean;
};
let existing: { egress_id: string; status: string; object_key: string } | null;
let readError: Error | null;
let eligible: boolean;
let reserved: boolean;

function participantEgress(overrides: Partial<ParticipantEgressRequest> = {}) {
  return new EgressInfo({
    egressId: "egress-existing",
    roomName,
    request: {
      case: "participant",
      value: new ParticipantEgressRequest({
        roomName,
        identity: trainer,
        fileOutputs: [
          new EncodedFileOutput({
            fileType: EncodedFileType.MP4,
            filepath,
            output: {
              case: "s3",
              value: new S3Upload({
                endpoint: "https://r2.invalid",
                bucket: "synthetic-bucket",
              }),
            },
          }),
        ],
        ...overrides,
      }),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  session = {
    status: "live",
    starts_at: new Date().toISOString(),
    trainer_id: trainer,
    recording_enabled: true,
  };
  existing = null;
  readError = null;
  eligible = true;
  reserved = true;
  mocks.isolated.mockReturnValue(false);
  mocks.rpc.mockImplementation(async (fn: string) => ({
    data: fn === "trainer_is_eligible" ? eligible : reserved,
    error: null,
  }));
  mocks.from.mockImplementation((table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      limit: () => chain,
      maybeSingle: async () =>
        table === "live_sessions"
          ? { data: session, error: null }
          : { data: existing, error: readError },
      upsert: mocks.upsert,
    };
    return chain;
  });
  mocks.getParticipant.mockResolvedValue(activeTrainer);
  mocks.listEgress.mockResolvedValue([]);
  mocks.start.mockResolvedValue(
    new EgressInfo({ ...participantEgress(), egressId: "egress-new" }),
  );
  mocks.upsert.mockResolvedValue({ error: null });
});

describe("trainer-only classroom capture", () => {
  it("denies QA before database or LiveKit operations", async () => {
    mocks.isolated.mockReturnValue(true);
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "QA attendance",
    );
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.getParticipant).not.toHaveBeenCalled();
  });

  it("denies an attendee before the provider and refuses disabled, ended and ineligible sessions", async () => {
    await expect(startTrainerRecording(sessionId, "member")).rejects.toThrow(
      "class trainer",
    );
    session.recording_enabled = false;
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "class trainer",
    );
    session.recording_enabled = true;
    session.status = "ended";
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "class trainer",
    );
    session.status = "live";
    eligible = false;
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "no longer eligible",
    );
    expect(mocks.getParticipant).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("fails closed on an invalid schedule timestamp", async () => {
    session.starts_at = "invalid";
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "Outside the scheduled recording window",
    );
    expect(mocks.getParticipant).not.toHaveBeenCalled();
  });

  it("requires the exact connected and publishing trainer before reserving or starting", async () => {
    for (const participant of [
      new ParticipantInfo({
        identity: "member",
        state: ParticipantInfo_State.ACTIVE,
        permission: { canPublish: true },
      }),
      new ParticipantInfo({
        identity: trainer,
        state: ParticipantInfo_State.DISCONNECTED,
        permission: { canPublish: true },
      }),
      new ParticipantInfo({
        identity: trainer,
        state: ParticipantInfo_State.ACTIVE,
        permission: { canPublish: false },
      }),
    ]) {
      mocks.getParticipant.mockResolvedValue(participant);
      await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
        "Connect as the trainer",
      );
    }
    expect(mocks.listEgress).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "reserve_class_recording",
      expect.anything(),
    );
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("targets only the trainer camera and microphone and registers the private file", async () => {
    await expect(startTrainerRecording(sessionId, trainer)).resolves.toEqual({
      egressId: "egress-new",
      alreadyRecording: false,
    });
    expect(mocks.getParticipant).toHaveBeenCalledWith(roomName, trainer);
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(
      roomName,
      trainer,
      {
        file: expect.objectContaining({
          filepath,
          fileType: EncodedFileType.MP4,
        }),
      },
      { screenShare: false },
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: sessionId,
        trainer_id: trainer,
        object_key: filepath,
      }),
      { onConflict: "egress_id", ignoreDuplicates: true },
    );
  });

  it("recovers only the matching orphaned participant job after an interrupted registration", async () => {
    mocks.listEgress.mockResolvedValue([participantEgress()]);
    await expect(startTrainerRecording(sessionId, trainer)).resolves.toEqual({
      egressId: "egress-existing",
      alreadyRecording: true,
    });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ egress_id: "egress-existing" }),
      expect.anything(),
    );
  });

  it("requires provider confirmation of a fresh trainer-only request before registration", async () => {
    mocks.start.mockResolvedValue(new EgressInfo({ egressId: "egress-new" }));
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "did not confirm trainer-only capture",
    );
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("never starts another recording while a registered job awaits provider confirmation", async () => {
    existing = {
      egress_id: "egress-existing",
      status: "processing",
      object_key: filepath,
    };
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "awaiting confirmation",
    );
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
    mocks.listEgress.mockResolvedValue([participantEgress()]);
    await expect(startTrainerRecording(sessionId, trainer)).resolves.toEqual({
      egressId: "egress-existing",
      alreadyRecording: true,
    });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("rejects composite, wrong identity, wrong room, screenshare, wrong destination, and ambiguous jobs", async () => {
    const wrongDestination = participantEgress();
    if (wrongDestination.request.case === "participant") {
      const output = wrongDestination.request.value.fileOutputs[0]!.output;
      if (output.case === "s3") output.value.bucket = "other";
    }
    for (const recordings of [
      [
        new EgressInfo({
          egressId: "legacy",
          roomName,
          request: {
            case: "roomComposite",
            value: new RoomCompositeEgressRequest(),
          },
        }),
      ],
      [participantEgress({ identity: "member" })],
      [participantEgress({ roomName: "other-room" })],
      [participantEgress({ screenShare: true })],
      [wrongDestination],
      [participantEgress(), participantEgress()],
    ]) {
      mocks.listEgress.mockResolvedValue(recordings);
      await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
        "unrecognized recording",
      );
    }
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("preserves completed legacy files, avoids active legacy reuse and refuses lookup errors", async () => {
    existing = {
      egress_id: "legacy",
      status: "completed",
      object_key: "old-path",
    };
    await expect(startTrainerRecording(sessionId, trainer)).resolves.toEqual({
      egressId: "legacy",
      alreadyRecording: true,
    });
    existing.status = "processing";
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "earlier recording",
    );
    readError = new Error("database unavailable");
    await expect(startTrainerRecording(sessionId, trainer)).rejects.toThrow(
      "status unavailable",
    );
    expect(mocks.getParticipant).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("never starts a duplicate when another request holds the reservation", async () => {
    reserved = false;
    await expect(startTrainerRecording(sessionId, trainer)).resolves.toEqual({
      egressId: null,
      alreadyRecording: true,
    });
    expect(mocks.listEgress).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
  });
});
