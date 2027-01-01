// @vitest-environment node
import { createHash } from "node:crypto";
import { AccessToken, ParticipantInfo_State, TokenVerifier } from "livekit-server-sdk";
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  listParticipants: vi.fn(),
  from: vi.fn(),
  upsert: vi.fn(),
  billedAttendance: vi.fn(),
  authorize: vi.fn(),
  sendRecording: vi.fn(),
}));

vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (key: string) => f.env[key],
}));
vi.mock("livekit-server-sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("livekit-server-sdk")>()),
  RoomServiceClient: class {
    listParticipants = f.listParticipants;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: f.from },
}));
vi.mock("./live-access.server", () => ({ authorizeLiveRoom: f.authorize }));
vi.mock("./attendance.server", () => ({
  handleVerifiedAttendance: f.billedAttendance,
}));
vi.mock("cloudflare:workers", () => ({
  env: { RECORDING_IMPORTS: { send: f.sendRecording } },
}));

import { qaPrivatePaymentRoom, qaSandboxRoomService } from "./qa-livekit.server";
import { QA_LIVEKIT_ROOM } from "./qa-livekit-room";
import { issueLiveRoomToken } from "./live-token.server";
import { Route } from "@/routes/api/public/webhooks/livekit";

const identity = "454d3acf-8878-4590-8f12-87c3dd908ef5";
const key = "qa-livekit-key";
const secret = "qa-livekit-fixture-secret-32-bytes";
const { POST } = Route.options.server!.handlers as {
  POST(context: { request: Request }): Promise<Response>;
};

async function deliver(
  room: string,
  event = "participant_joined",
  user = identity,
  valid = true,
  egress: {
    status?: string;
    fileResults?: { filename: string; size: string }[];
  } = {},
) {
  const body = JSON.stringify({
    event,
    room: { name: room },
    participant: { identity: user },
    egressInfo: { roomName: room, egressId: "egress-test", ...egress },
  });
  const token = new AccessToken(key, valid ? secret : "incorrect-secret");
  token.sha256 = createHash("sha256").update(body).digest("base64");
  return POST({
    request: new Request("https://qa.example/livekit", {
      method: "POST",
      body,
      headers: { Authorization: await token.toJwt() },
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  f.env = {
    APP_ORIGIN: "https://tryumph-qa.mackenzie-anne-ryan.workers.dev",
    SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
    LIVEKIT_QA_ATTENDANCE_ONLY: "true",
    LIVEKIT_URL: "wss://rooms.example",
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
    STRIPE_EXPECTED_MODE: "test",
    CREATOR_MEMBERSHIPS_ENABLED: "false",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
    STRIPE_RECONCILIATION_ENABLED: "false",
  };
  f.listParticipants.mockResolvedValue([{ identity, state: ParticipantInfo_State.ACTIVE }]);
  f.from.mockReturnValue({ upsert: f.upsert });
  f.upsert.mockResolvedValue({ error: null });
});

it("preserves completed recordings during late events and retries a failed queue delivery", async () => {
  f.env = { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret };
  const session = "11111111-1111-4111-8111-111111111111";
  const room = `live-${session}`;
  const objectKey = `live-recordings/${session}/recording.mp4`;
  let status = "processing";
  const update = vi.fn((change: { status: string }) => ({
    eq: () => ({
      eq: (_column: string, state: string) => {
        if (status === state) status = change.status;
        return { error: null };
      },
      neq: (_column: string, state: string) => {
        if (status !== state) status = change.status;
        return { error: null };
      },
    }),
  }));
  f.from.mockReturnValue({
    select: () => ({
      eq: () => ({
        maybeSingle: () => ({
          data: { session_id: session, object_key: objectKey },
          error: null,
        }),
      }),
    }),
    update,
  });
  f.sendRecording.mockRejectedValueOnce(new Error("temporary failure"));
  const complete = () =>
    deliver(room, "egress_ended", identity, true, {
      status: "EGRESS_COMPLETE",
      fileResults: [{ filename: objectKey, size: "1024" }],
    });

  expect((await complete()).status).toBe(500);
  expect(status).toBe("completed");
  expect((await deliver(room, "egress_updated")).status).toBe(200);
  expect(update).toHaveBeenCalledTimes(1);
  expect(
    (
      await deliver(room, "egress_ended", identity, true, {
        status: "EGRESS_FAILED",
      })
    ).status,
  ).toBe(200);
  expect(status).toBe("completed");
  expect(f.sendRecording).toHaveBeenCalledTimes(1);
  expect((await complete()).status).toBe(200);
  expect(status).toBe("completed");
  expect(f.sendRecording).toHaveBeenCalledTimes(2);
});

it("ignores signed foreign rooms, egress, and unrelated identities before provider or database access", async () => {
  for (const [room, event, user] of [
    [
      "live-11111111-1111-4111-8111-111111111111",
      "participant_joined",
      identity,
    ],
    [
      "oneonone-11111111-1111-4111-8111-111111111111-2026-12-03-12:00",
      "participant_joined",
      identity,
    ],
    [QA_LIVEKIT_ROOM + "-other", "participant_joined", identity],
    [QA_LIVEKIT_ROOM, "egress_ended", identity],
    [QA_LIVEKIT_ROOM, "participant_joined", "foreign-user"],
  ])
    expect((await deliver(room!, event, user)).status).toBe(200);
  expect(
    (await deliver(QA_LIVEKIT_ROOM, undefined, identity, false)).status,
  ).toBe(401);
  expect(f.listParticipants).not.toHaveBeenCalled();
  expect(f.from).not.toHaveBeenCalled();
  expect(f.billedAttendance).not.toHaveBeenCalled();
});

it("records only current signed QA attendance with an idempotent insert", async () => {
  f.listParticipants.mockResolvedValueOnce([]);
  f.listParticipants.mockResolvedValueOnce([{ identity, state: ParticipantInfo_State.JOINED }]);
  expect((await deliver(QA_LIVEKIT_ROOM)).status).toBe(200);
  expect((await deliver(QA_LIVEKIT_ROOM)).status).toBe(200);
  expect(f.from).not.toHaveBeenCalled();

  expect((await deliver(QA_LIVEKIT_ROOM)).status).toBe(200);
  expect(f.listParticipants).toHaveBeenLastCalledWith(QA_LIVEKIT_ROOM);
  expect(f.from).toHaveBeenCalledExactlyOnceWith("qa_livekit_attendance");
  expect(f.upsert).toHaveBeenCalledExactlyOnceWith(
    { room_name: QA_LIVEKIT_ROOM, user_id: identity },
    { onConflict: "room_name,user_id", ignoreDuplicates: true },
  );
  expect(f.billedAttendance).not.toHaveBeenCalled();
});

it("issues join-only room grants and fails closed when any QA safety gate is missing", async () => {
  const result = await issueLiveRoomToken(identity, QA_LIVEKIT_ROOM, "QA");
  const claims = await new TokenVerifier(key, secret).verify(result.token);
  expect(claims.video).toMatchObject({
    room: QA_LIVEKIT_ROOM,
    roomJoin: true,
    canPublish: false,
    canPublishData: false,
    canSubscribe: false,
    roomAdmin: false,
    roomRecord: false,
  });
  await expect(
    issueLiveRoomToken(identity, "live-foreign", "QA"),
  ).rejects.toThrow("denied");
  await expect(
    issueLiveRoomToken("foreign-user", QA_LIVEKIT_ROOM, "QA"),
  ).rejects.toThrow("denied");

  for (const [binding, value] of Object.entries({
    APP_ORIGIN: "https://unexpected.example",
    SUPABASE_URL: "https://unexpected.example",
    STRIPE_EXPECTED_MODE: "live",
    STRIPE_AUTO_RECONCILE_TRANSFERS: "true",
    STRIPE_RECONCILIATION_ENABLED: "true",
    CREATOR_MEMBERSHIPS_ENABLED: "true",
    LIVEKIT_QA_ATTENDANCE_ONLY: "false",
  })) {
    const previous = f.env[binding]!;
    f.env[binding] = value;
    await expect(
      issueLiveRoomToken(identity, QA_LIVEKIT_ROOM, "QA"),
    ).rejects.toThrow("denied");
    expect((await deliver(QA_LIVEKIT_ROOM)).status).toBe(200);
    f.env[binding] = previous;
  }
  expect(f.listParticipants).not.toHaveBeenCalled();
  expect(f.from).not.toHaveBeenCalled();
});

it("only dispatches a signed test payment room inside the approved window", async () => {
  const logical =
    "oneonone-aef066d4-3bd6-4c22-905d-64dd13fbe162-2026-12-03-12:00";
  const providerRoom = "tryumph-qa-nrnivekaxbmkkpvyuwyp-pay-" + logical;
  f.env["LIVEKIT_QA_SANDBOX_ROOM"] = logical;
  f.env["LIVEKIT_QA_SANDBOX_UNTIL"] = new Date(
    Date.now() + 600_000,
  ).toISOString();
  f.env["STRIPE_SECRET_KEY"] = "sk_test_fixture";

  expect((await deliver(providerRoom)).status).toBe(200);
  expect(f.billedAttendance).not.toHaveBeenCalled();

  f.env["LIVEKIT_QA_SANDBOX_PAYMENTS"] = "true";
  expect((await deliver(logical)).status).toBe(200);
  expect((await deliver(providerRoom + "-other")).status).toBe(200);
  expect(
    (await deliver(providerRoom, "participant_joined", "outside-fixture"))
      .status,
  ).toBe(200);
  expect((await deliver(providerRoom, "egress_ended")).status).toBe(200);
  expect(f.billedAttendance).not.toHaveBeenCalled();

  expect((await deliver(providerRoom)).status).toBe(200);
  expect(f.billedAttendance).toHaveBeenCalledExactlyOnceWith(logical, identity);

  f.billedAttendance.mockClear();
  f.env["STRIPE_SECRET_KEY"] = "sk_live_fixture";
  expect((await deliver(providerRoom)).status).toBe(200);
  f.env["STRIPE_SECRET_KEY"] = "sk_test_fixture";
  f.env["LIVEKIT_QA_SANDBOX_UNTIL"] = new Date(Date.now() - 1).toISOString();
  expect((await deliver(providerRoom)).status).toBe(200);
  expect(f.billedAttendance).not.toHaveBeenCalled();
  expect(f.listParticipants).not.toHaveBeenCalled();
  expect(f.from).not.toHaveBeenCalled();
});

it("confines provider methods to the exact namespaced QA room", async () => {
  const logical = "live-11111111-1111-4111-8111-111111111111";
  f.env["LIVEKIT_QA_SANDBOX_PAYMENTS"] = "true";
  f.env["LIVEKIT_QA_SANDBOX_ROOM"] = logical;
  f.env["LIVEKIT_QA_SANDBOX_UNTIL"] = new Date(
    Date.now() + 600_000,
  ).toISOString();
  f.env["STRIPE_SECRET_KEY"] = "sk_test_fixture";

  const room = await qaSandboxRoomService(logical, identity);
  expect(() => room.listParticipants("live-production")).toThrow("closed");
  expect(f.listParticipants).not.toHaveBeenCalled();
  await room.listParticipants(logical);
  expect(f.listParticipants).toHaveBeenCalledExactlyOnceWith(
    "tryumph-qa-nrnivekaxbmkkpvyuwyp-pay-" + logical,
  );
  f.env["LIVEKIT_QA_SANDBOX_PAYMENTS"] = "false";
  expect(() => room.listParticipants(logical)).toThrow("closed");
  expect(f.listParticipants).toHaveBeenCalledTimes(1);
});

it("lets only the two approved private booking actors use the exact timed payment room under the global hold", () => {
  const trainer = "aef066d4-3bd6-4c22-905d-64dd13fbe162";
  const logical = `oneonone-${trainer}-2027-01-01-12:00`;
  Object.assign(f.env, {
    STRIPE_NEW_COLLECTION_PAUSED: "true",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    LIVEKIT_QA_SANDBOX_PAYMENTS: "true",
    LIVEKIT_QA_SANDBOX_ROOM: logical,
    LIVEKIT_QA_SANDBOX_UNTIL: new Date(Date.now() + 3600_000).toISOString(),
  });
  expect(qaPrivatePaymentRoom(logical, identity, trainer)).not.toBeNull();
  expect(qaPrivatePaymentRoom(logical, trainer, trainer)).toBeNull();
  expect(qaPrivatePaymentRoom(logical, "outsider", trainer)).toBeNull();
  expect(qaPrivatePaymentRoom(logical, identity, "outsider")).toBeNull();
  expect(qaPrivatePaymentRoom(logical.replace("12:00", "12:15"), identity, trainer)).toBeNull();
  f.env["LIVEKIT_QA_SANDBOX_UNTIL"] = new Date(Date.now() - 1000).toISOString();
  expect(qaPrivatePaymentRoom(logical, identity, trainer)).toBeNull();
});

it("keeps the approved test token in the QA provider namespace and uses normal entitlement checks", async () => {
  const logical = "live-11111111-1111-4111-8111-111111111111";
  const deadline = Date.now() + 600_000;
  f.env["LIVEKIT_QA_SANDBOX_PAYMENTS"] = "true";
  f.env["LIVEKIT_QA_SANDBOX_ROOM"] = logical;
  f.env["LIVEKIT_QA_SANDBOX_UNTIL"] = new Date(deadline).toISOString();
  f.env["STRIPE_SECRET_KEY"] = "sk_test_fixture";
  f.authorize.mockResolvedValue({
    isHost: false,
    isPrivate: false,
    waiting: true,
    expiresAt: Date.now() + 900_000,
  });
  const result = await issueLiveRoomToken(identity, logical, "QA");
  expect(f.authorize).toHaveBeenCalledExactlyOnceWith(identity, logical);
  const claims = await new TokenVerifier(key, secret).verify(result.token);
  expect(claims.video).toMatchObject({
    room: "tryumph-qa-nrnivekaxbmkkpvyuwyp-pay-" + logical,
    roomJoin: true,
    canPublish: false,
    canSubscribe: false,
    roomAdmin: false,
    roomRecord: false,
  });
  expect(claims.exp).toBeLessThanOrEqual(Math.floor(deadline / 1000));
});

it("allows a configured QA member only in the fixed attendance room", async () => {
  const member = "00000000-0000-4000-8000-000000000001";
  f.env["LIVEKIT_QA_ATTENDANCE_MEMBER_ID"] = member;
  const result = await issueLiveRoomToken(member, QA_LIVEKIT_ROOM, "QA");
  const claims = await new TokenVerifier(key, secret).verify(result.token);
  expect(claims.video).toMatchObject({
    room: QA_LIVEKIT_ROOM,
    roomJoin: true,
    canPublish: false,
    roomRecord: false,
  });
  f.listParticipants.mockResolvedValue([{ identity: member, state: ParticipantInfo_State.ACTIVE }]);
  expect(
    (await deliver(QA_LIVEKIT_ROOM, "participant_joined", member)).status,
  ).toBe(200);
  expect(f.upsert).toHaveBeenCalledWith(
    expect.objectContaining({ user_id: member }),
    expect.anything(),
  );
  await expect(
    issueLiveRoomToken(
      member,
      "live-11111111-1111-4111-8111-111111111111",
      "QA",
    ),
  ).rejects.toThrow();
  expect(f.billedAttendance).not.toHaveBeenCalled();
});

it("accepts concurrent active QA participants and replays only into the attendance ledger", async () => {
  const member = "00000000-0000-4000-8000-000000000001";
  f.env["LIVEKIT_QA_ATTENDANCE_MEMBER_ID"] = member;
  f.listParticipants.mockResolvedValue([identity, member].map((participant) => ({
    identity: participant, state: ParticipantInfo_State.ACTIVE,
  })));
  const joined = (participant: string) => deliver(QA_LIVEKIT_ROOM, "participant_joined", participant);
  const responses = await Promise.all([joined(identity), joined(member), joined(member)]);
  expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
  expect(f.from.mock.calls).toEqual(Array.from({ length: 3 }, () => ["qa_livekit_attendance"]));
  for (const participant of [identity, member])
    expect(f.upsert).toHaveBeenCalledWith(
      { room_name: QA_LIVEKIT_ROOM, user_id: participant },
      { onConflict: "room_name,user_id", ignoreDuplicates: true },
    );
  expect(f.billedAttendance).not.toHaveBeenCalled();
  expect(f.sendRecording).not.toHaveBeenCalled();
});
