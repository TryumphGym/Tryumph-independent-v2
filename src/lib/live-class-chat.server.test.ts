// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { ParticipantInfo_State } from "livekit-server-sdk";

const fixture = vi.hoisted(() => ({
  enabled: true,
  qa: false,
  getParticipant: vi.fn(),
  roomService: vi.fn(),
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    name === "LIVE_CLASS_CHAT_ENABLED" && fixture.enabled ? "true" : undefined,
}));
vi.mock("./qa-livekit.server", () => ({
  usesQaLiveKitIsolation: () => fixture.qa,
}));
vi.mock("./attendance.server", () => ({ roomService: fixture.roomService }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { classroomChatActor } from "./live-class-chat.server";

const session = "11111111-1111-4111-8111-111111111111";
beforeEach(() => {
  vi.clearAllMocks();
  fixture.enabled = true;
  fixture.qa = false;
  fixture.roomService.mockReturnValue({
    getParticipant: fixture.getParticipant,
  });
});

it("fails closed before LiveKit for an off gate, a QA room or a non-class room", async () => {
  fixture.enabled = false;
  await expect(classroomChatActor("member", session)).rejects.toThrow(
    "unavailable",
  );
  fixture.enabled = true;
  fixture.qa = true;
  await expect(classroomChatActor("member", session)).rejects.toThrow(
    "unavailable",
  );
  fixture.qa = false;
  await expect(
    classroomChatActor("member", `oneonone-${session}`),
  ).rejects.toThrow("unavailable");
  expect(fixture.roomService).not.toHaveBeenCalled();
});

it("requires the connected actor in the exact classroom with subscriber media grant", async () => {
  for (const participant of [
    {
      identity: "someone-else",
      state: ParticipantInfo_State.ACTIVE,
      permission: { canSubscribe: true },
    },
    {
      identity: "member",
      state: ParticipantInfo_State.ACTIVE,
      permission: { canSubscribe: false },
    },
    {
      identity: "member",
      state: ParticipantInfo_State.DISCONNECTED,
      permission: { canSubscribe: true },
    },
  ]) {
    fixture.getParticipant.mockResolvedValueOnce(participant);
    await expect(classroomChatActor("member", session)).rejects.toThrow(
      "Connect",
    );
  }
  fixture.getParticipant.mockResolvedValueOnce({
    identity: "member",
    state: ParticipantInfo_State.ACTIVE,
    permission: { canSubscribe: true },
  });
  await expect(classroomChatActor("member", session)).resolves.toMatchObject({
    scope: { p_actor: "member", p_session: session },
  });
  expect(fixture.getParticipant).toHaveBeenLastCalledWith(
    `live-${session}`,
    "member",
  );
});
