// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
const state = vi.hoisted(() => ({
  recording: {
    egress_id: "EG_test",
    session_id: "session",
    trainer_id: "trainer",
    status: "completed",
    object_key: "live-recordings/session/video.mp4",
    bunny_guid: "bunny-guid",
    import_status: "pending",
    import_lease_until: "2026-12-01T00:00:00Z",
    trainer_video_id: null as string | null,
  },
  claimed: true,
  storedGuid: "bunny-guid" as string | null,
  claimCount: 0,
  objectExists: true,
  allocationSaved: true,
  collision: false,
  subscriber: false,
  protectedVerified: true,
  tables: [] as string[],
  mutations: [] as { table: string; value: Record<string, unknown> }[],
  inserted: null as null | Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => {
      state.claimCount++;
      return {
        data: state.claimed ? [{ ...state.recording, bunny_guid: state.storedGuid }] : [],
        error: null,
      };
    },
    from: (table: string) => {
      state.tables.push(table);
      let update: Record<string, unknown> | undefined;
      const b = {
        select: () => b,
        eq: () => b,
        neq: () => b,
        is: () => b,
        maybeSingle: async () => {
          if (!update) return { data: state.recording, error: null };
          if ("bunny_guid" in update && !state.allocationSaved) return { data: null, error: new Error("lost write") };
          if (typeof update["import_status"] === "string") state.recording.import_status = update["import_status"];
          return { data: { egress_id: state.recording.egress_id }, error: null };
        },
        single: async () => ({
          data:
            table === "live_sessions"
              ? {
                  session_type: state.subscriber ? "subscriber" : "scheduled",
                  title: "Class",
                  category: "Strength",
                  level: "Beginner",
                  minutes: 45,
                }
              : { ...state.inserted, id: "stable-id", ...(state.collision ? { user_id: "other" } : {}) },
          error: null,
        }),
        upsert: async (value: Record<string, unknown>) => {
          state.mutations.push({ table, value });
          if (table === "trainer_videos") state.inserted = value;
          return { error: null };
        },
        update: (values: Record<string, unknown>) => { update = values; return b; },
        then: (resolve: (result: unknown) => void) => resolve({ error: null }),
      };
      return b;
    },
  },
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    name === "BUNNY_STREAM_LIBRARY_ID"
      ? "123"
      : name === "BUNNY_PROGRAM_LIBRARY_ID"
        ? "999"
        : name === "BUNNY_PROGRAM_MEDIA_VERIFIED"
          ? String(state.protectedVerified)
          : "test-only-api-key",
}));
vi.mock("cloudflare:workers", () => ({
  env: { R2_RECORDINGS: { get: async () => state.objectExists ? { body: new ReadableStream() } : null } },
}));
import { finishRecordedClass } from "./recordings.server";
beforeEach(() => {
  state.recording.import_status = "pending";
  state.recording.trainer_video_id = null;
  state.claimed = true;
  state.claimCount = 0;
  state.objectExists = true;
  state.allocationSaved = true;
  state.collision = false;
  state.storedGuid = "bunny-guid";
  state.recording.bunny_guid = "bunny-guid";
  state.subscriber = false;
  state.protectedVerified = true;
  state.tables = [];
  state.mutations = [];
  state.inserted = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 200 })),
  );
});
describe("recording pipeline", () => {
  it("imports completed media into pending review, with zero automatic ads", async () => {
    await finishRecordedClass("EG_test");
    expect(fetch).toHaveBeenCalledOnce();
    expect(state.inserted).toMatchObject({
      review_status: "pending",
      breaks: [],
      break_seconds: 0,
      user_id: "trainer",
    });
  });
  it("does not reset an already imported and reviewed video on webhook retries", async () => {
    state.recording.import_status = "ready";
    state.recording.trainer_video_id = "existing-video";
    expect(await finishRecordedClass("EG_test")).toEqual({
      videoId: "existing-video",
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(state.inserted).toBeNull();
  });
  it("rejects concurrent imports before contacting Bunny", async () => {
    state.claimed = false;
    await expect(finishRecordedClass("EG_test")).rejects.toThrow(
      "already running",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});

it("imports subscriber recordings into the protected library and subscriber audience, pending review with no automatic ads", async () => {
  state.subscriber = true;
  await finishRecordedClass("EG_test");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining("library/999/videos"),
    expect.anything(),
  );
  expect(state.inserted).toMatchObject({
    access_scope: "program",
    review_status: "pending",
    breaks: [],
  });
  expect(state.mutations).toContainEqual({
    table: "creator_video_access",
    value: {
      video_id: "stable-id",
      trainer_id: "trainer",
      audience: "subscribers",
    },
  });
});
it("refuses subscriber recording import before protected media verification, without contacting Bunny", async () => {
  state.subscriber = true;
  state.protectedVerified = false;
  await expect(finishRecordedClass("EG_test")).rejects.toThrow(
    "independently verified",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("recovers a previously initialized import even when the first read missed its provider ID", async () => {
  state.recording.bunny_guid = "";
  state.storedGuid = "already-initialized";
  await finishRecordedClass("EG_test", "trainer");
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/videos\/already-initialized$/),
    expect.objectContaining({ method: "PUT" }),
  );
  expect(state.inserted).toMatchObject({ review_status: "pending" });
});

it("rejects an import request from another trainer before acquiring the lease", async () => {
  await expect(finishRecordedClass("EG_test", "another-trainer")).rejects.toThrow("unavailable");
  expect(state.claimCount).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
  expect(state.mutations).toEqual([]);
});

it("does not create a Bunny asset when the private source object is missing", async () => {
  state.recording.bunny_guid = "";
  state.storedGuid = null;
  state.objectExists = false;
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("R2 recording object not found");
  expect(fetch).not.toHaveBeenCalled();
  expect(state.mutations).toEqual([]);
});

it("holds an ambiguous provider allocation and never creates a duplicate on retry", async () => {
  state.recording.bunny_guid = "";
  state.storedGuid = null;
  vi.mocked(fetch).mockRejectedValueOnce(new Error("response lost after provider accepted"));
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("allocation could not be confirmed");
  expect(state.recording.import_status).toBe("importing");
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("needs provider confirmation");
  expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ method: "POST" }));
  expect(state.claimCount).toBe(1);
  expect(state.inserted).toBeNull();
});

it("holds a confirmed Bunny allocation if writing its ID failed and never uploads to an unbound asset", async () => {
  state.recording.bunny_guid = "";
  state.storedGuid = null;
  state.allocationSaved = false;
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ guid: "663d0000-0000-4000-8000-000000000022" }));
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("allocation could not be confirmed");
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("needs provider confirmation");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(state.inserted).toBeNull();
});

it("does not bind a completed recording to a conflicting trainer video", async () => {
  state.collision = true;
  await expect(finishRecordedClass("EG_test", "trainer")).rejects.toThrow("Unable to submit recording for approval");
  expect(state.recording.import_status).not.toBe("ready");
});
