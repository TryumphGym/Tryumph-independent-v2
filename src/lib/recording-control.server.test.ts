// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";

const mock = vi.hoisted(() => ({
  from: vi.fn(), isolation: vi.fn(), list: vi.fn(), stop: vi.fn(), close: vi.fn(),
}));
vi.mock("./qa-livekit.server", () => ({ usesQaLiveKitIsolation: mock.isolation }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: () => "fixture" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mock.from } }));
vi.mock("livekit-server-sdk", () => ({
  EgressClient: class { listEgress = mock.list; stopEgress = mock.stop; },
  RoomServiceClient: class { deleteRoom = mock.close; },
}));

import { completeClassShutdown } from "./recording-control.server";

const session = "synthetic-class";
const trainer = "synthetic-trainer";
let completed: string | null;
let status: string;
const save = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  completed = null;
  status = "ended";
  save.mockImplementation(async () => { completed = "saved"; return { error: null }; });
  mock.from.mockImplementation((table: string) => table === "live_sessions" ? {
    select: () => ({ eq: () => ({ single: async () => ({ data: { status, trainer_id: trainer }, error: null }) }) }),
  } : {
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { completed_at: completed }, error: null }) }) }),
    update: () => ({ eq: () => ({ is: save }) }),
  });
  mock.list.mockResolvedValue([{ egressId: "fixture-egress" }]);
  mock.stop.mockResolvedValue(null);
});

it("preserves attendance-only isolation and rejects an unclosed class or unrelated owner before any provider call", async () => {
  mock.isolation.mockReturnValueOnce(true);
  await expect(completeClassShutdown(session, trainer)).resolves.toBe(false);
  expect(mock.from).not.toHaveBeenCalled();
  await expect(completeClassShutdown(session, "other")).rejects.toThrow("class owner");
  status = "live";
  await expect(completeClassShutdown(session, trainer)).rejects.toThrow("End the class");
  expect(mock.list).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it("keeps a failed closure pending, recognizes missing rooms and never repeats completed shutdown", async () => {
  mock.close.mockRejectedValueOnce(new Error("provider interrupted")).mockRejectedValueOnce(new Error("room not found"));
  await expect(completeClassShutdown(session, trainer)).rejects.toThrow("provider interrupted");
  expect(save).not.toHaveBeenCalled();
  await expect(completeClassShutdown(session, trainer)).resolves.toBe(true);
  await expect(completeClassShutdown(session, trainer)).resolves.toBe(true);
  expect(mock.list).toHaveBeenCalledTimes(2);
  expect(mock.close).toHaveBeenLastCalledWith("live-synthetic-class");
  expect(save).toHaveBeenCalledExactlyOnceWith("completed_at", null);
});
