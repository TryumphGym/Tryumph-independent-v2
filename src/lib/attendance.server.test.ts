// @vitest-environment node
import { ParticipantInfo_State } from "livekit-server-sdk";
import { beforeEach, expect, it, vi } from "vitest";
import { handleVerifiedAttendance } from "./attendance.server";

const fixture = vi.hoisted(() => ({
  participants: vi.fn(), updateParticipant: vi.fn(), privateAttendance: vi.fn(),
  from: vi.fn(), query: vi.fn(), rpc: vi.fn(),
}));
vi.mock("livekit-server-sdk", async (original) => ({
  ...(await original<typeof import("livekit-server-sdk")>()),
  RoomServiceClient: class {
    listParticipants = fixture.participants;
    updateParticipant = fixture.updateParticipant;
  },
}));
vi.mock("./qa-livekit.server", () => ({ usesQaLiveKitIsolation: () => false }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: () => "https://fixture.example.invalid" }));
vi.mock("./private-payments.server", () => ({ advancePrivateAttendance: fixture.privateAttendance }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: fixture.from, rpc: fixture.rpc },
}));
const trainer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const live = "live-33333333-3333-4333-8333-333333333333";
const privateLesson = `oneonone-${trainer}-2026-12-15-09:30`;

beforeEach(() => {
  vi.resetAllMocks();
  fixture.rpc.mockResolvedValue({ data: true, error: null });
  fixture.query.mockResolvedValue({ data: { trainer_id: trainer, status: "live" }, error: null });
  const builder = { select: () => builder, eq: () => builder, single: fixture.query };
  fixture.from.mockReturnValue(builder);
});

it("ignores unrecognized rooms and identities before reading provider or app data", async () => {
  await handleVerifiedAttendance("live-other-room", member);
  await handleVerifiedAttendance(live, "provider-agent");
  await handleVerifiedAttendance(`oneonone-${trainer}-bad-timestamp`, member);
  expect(fixture.participants).not.toHaveBeenCalled();
  expect(fixture.from).not.toHaveBeenCalled();
  expect(fixture.privateAttendance).not.toHaveBeenCalled();
});

it("treats signalling-only and disconnected participants as non-attendees", async () => {
  fixture.participants.mockResolvedValueOnce([{ identity: member, state: ParticipantInfo_State.JOINED }]);
  fixture.participants.mockResolvedValueOnce([{ identity: member, state: ParticipantInfo_State.DISCONNECTED }]);
  await handleVerifiedAttendance(live, member);
  await handleVerifiedAttendance(live, member);
  expect(fixture.from).not.toHaveBeenCalled();
  expect(fixture.rpc).not.toHaveBeenCalled();
  expect(fixture.updateParticipant).not.toHaveBeenCalled();

  fixture.participants.mockResolvedValueOnce([{ identity: member, state: ParticipantInfo_State.ACTIVE }]);
  await handleVerifiedAttendance(live, member);
  expect(fixture.rpc).toHaveBeenCalledExactlyOnceWith("consume_attended_live_token", {
    p_user_id: member, p_session_id: live.slice(5),
  });
  expect(fixture.updateParticipant).toHaveBeenCalledWith(live, member, {
    permission: { canSubscribe: true, canPublish: false, canPublishData: false },
  });
});

it("only forwards simultaneous active private participants for the two-person attendance check", async () => {
  fixture.participants.mockResolvedValueOnce([
    { identity: trainer, state: ParticipantInfo_State.JOINING },
    { identity: member, state: ParticipantInfo_State.ACTIVE },
  ]).mockResolvedValueOnce([
    { identity: trainer, state: ParticipantInfo_State.ACTIVE },
    { identity: member, state: ParticipantInfo_State.ACTIVE },
  ]);
  await handleVerifiedAttendance(privateLesson, member);
  await handleVerifiedAttendance(privateLesson, trainer);
  expect(fixture.privateAttendance).toHaveBeenNthCalledWith(1, privateLesson, [member], expect.anything());
  expect(fixture.privateAttendance).toHaveBeenNthCalledWith(2, privateLesson, [trainer, member], expect.anything());
  expect(fixture.from).not.toHaveBeenCalled();
});
