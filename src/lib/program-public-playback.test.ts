// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
const f = vi.hoisted(() => ({
  result: {} as { data: unknown; error: unknown },
  filters: [] as unknown[],
  sign: vi.fn(),
  authorize: vi.fn(),
  protectedSign: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = {
      inputValidator: () => b,
      middleware: () => b,
      handler: (handler: unknown) => handler,
    };
    return b;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  setResponseHeader: vi.fn(),
  getRequest: () => ({
    headers: new Headers({ authorization: "Bearer fixture-token" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: f.authorize,
    auth: { getUser: f.getUser },
    from: () => {
      const b = {
        select: () => b,
        eq: (...a: unknown[]) => {
          f.filters.push(a);
          return b;
        },
        maybeSingle: async () => f.result,
        single: async () => f.result,
      };
      return b;
    },
  },
}));
vi.mock("./video-playback.server", () => ({
  signVideoPath: f.sign,
  videoGrantExpiresAt: (seconds: number) => Date.now() + seconds * 1000,
}));
vi.mock("./program-media.server", () => ({ signProgramPath: f.protectedSign }));
import { getVideoUrl } from "./videos.functions";
import { getCreatorVideo } from "./creator.functions";
beforeEach(() => {
  f.filters = [];
  f.getUser.mockReset();
  f.authorize.mockReset().mockResolvedValue({ data: [], error: null });
  f.protectedSign.mockReset().mockResolvedValue("signed-release");
  f.sign.mockReset().mockResolvedValue("signed-public-url");
});
describe("legacy public playback cannot bypass premium program access", () => {
  it("refuses a protected row even if a privileged response ignores the query filter", async () => {
    f.result = {
      data: {
        path: "bunny:999:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        access_scope: "program",
      },
      error: null,
    };
    await expect(
      getVideoUrl({ data: { id: "11111111-1111-4111-8111-111111111111" } }),
    ).rejects.toThrow("not found");
    expect(f.sign).not.toHaveBeenCalled();
  });
  it("continues signing approved public workouts and requires approved status", async () => {
    f.result = {
      data: {
        path: "bunny:123:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        access_scope: "public",
      },
      error: null,
    };
    expect(
      await getVideoUrl({
        data: { id: "11111111-1111-4111-8111-111111111111" },
      }),
    ).toBe("signed-public-url");
    expect(f.authorize).not.toHaveBeenCalled();
    expect(f.filters).toContainEqual(["review_status", "approved"]);
  });
});

it("creator issuance honors the paused catalog before granting playback", async () => {
  f.authorize.mockResolvedValueOnce({
    data: [{ path: "fixture", is_public: true }],
    error: null,
  });
  f.result = {
    data: { category: "Nutrition", registration_required: false },
    error: null,
  };
  await expect(
    getCreatorVideo({
      data: { videoId: "11111111-1111-4111-8111-111111111111" },
      context: { userId: "member" },
    } as Parameters<typeof getCreatorVideo>[0]),
  ).rejects.toThrow("not available");
  expect(f.protectedSign).not.toHaveBeenCalled();
});

it("creator issuance refuses when the registered viewer and authorized viewer differ", async () => {
  f.authorize
    .mockResolvedValueOnce({
      data: [{ path: "fixture", is_public: true }],
      error: null,
    })
    .mockResolvedValueOnce({ data: true, error: null });
  f.getUser.mockResolvedValueOnce({
    data: { user: { id: "other", is_anonymous: false } },
    error: null,
  });
  f.result = {
    data: { category: "Strength", registration_required: true },
    error: null,
  };
  await expect(
    getCreatorVideo({
      data: { videoId: "11111111-1111-4111-8111-111111111111" },
      context: { userId: "member" },
    } as Parameters<typeof getCreatorVideo>[0]),
  ).rejects.toThrow("Free account registration required");
  expect(f.protectedSign).not.toHaveBeenCalled();
});
