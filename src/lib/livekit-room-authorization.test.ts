// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { getLiveKitToken } from "./livekit.functions";
import { startClassRecording } from "./recordings.functions";

const fixture = vi.hoisted(() => ({ token: vi.fn(), recording: vi.fn(), header: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: fixture.header }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./live-token.server", () => ({ issueLiveRoomToken: fixture.token }));
vi.mock("./recording-capture.server", () => ({ startTrainerRecording: fixture.recording }));

beforeEach(() => vi.clearAllMocks());

it("rejects requests from a previous account before requesting a room grant or capture", async () => {
  const context = { userId: "new-owner" };
  await expect(getLiveKitToken({
    data: { owner: "previous-owner", room: "fixture-room", name: "Fixture member" }, context,
  } as never)).rejects.toThrow("Your account changed");
  await expect(startClassRecording({
    data: { owner: "previous-owner", sessionId: "fixture-class" }, context,
  } as never)).rejects.toThrow("Your account changed");
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.recording).not.toHaveBeenCalled();
});

it("passes only the current verified principal to room authorization and marks the grant no-store", async () => {
  const userId = "current-owner";
  fixture.token.mockResolvedValue({ token: "synthetic-grant" });
  await expect(getLiveKitToken({
    data: { owner: userId, room: "fixture-room", name: "Fixture member" }, context: { userId },
  } as never)).resolves.toEqual({ token: "synthetic-grant" });
  expect(fixture.token).toHaveBeenCalledExactlyOnceWith(userId, "fixture-room", "Fixture member");
  expect(fixture.header).toHaveBeenCalledWith("Cache-Control", "private, no-store");
});
