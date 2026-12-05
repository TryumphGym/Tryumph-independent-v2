// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  enabled: true,
  role: "member",
  bucket: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handle: unknown) => handle,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    name === "MEMBER_PROGRESS_PHOTOS_ENABLED" && f.enabled ? "true" : undefined,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { role: f.role } }) }),
      }),
    }),
    storage: { from: f.bucket },
  },
}));
import {
  deleteProgressPhoto,
  readProgressPhoto,
  saveProgressPhoto,
} from "./member-progress-photos.functions";
import {
  cleanProgressPhoto,
  parseProgressPhotoKey,
} from "./member-progress-photos";

const photo = {
  owner: "member",
  id: "10000000-0000-4000-8000-000000000001",
  angle: "front",
  takenOn: "2026-12-05",
};
const request = { data: photo, context: { userId: "member" } };
type Handler = (input: typeof request) => Promise<unknown>;
const read = readProgressPhoto as unknown as Handler;
const remove = deleteProgressPhoto as unknown as Handler;
beforeEach(() => {
  f.enabled = true;
  f.role = "member";
  f.bucket
    .mockClear()
    .mockReturnValue({
      download: f.download,
      remove: f.remove,
      upload: f.upload,
    });
  f.download
    .mockReset()
    .mockResolvedValue({ data: new Blob(["test"]), error: null });
  f.remove.mockReset().mockResolvedValue({ data: [], error: null });
});
it("denies another account, non-members and disabled reads before accessing private storage", async () => {
  await expect(
    read({ ...request, context: { userId: "other" } }),
  ).rejects.toThrow("access denied");
  await expect(
    remove({ ...request, context: { userId: "other" } }),
  ).rejects.toThrow("access denied");
  f.role = "trainer";
  await expect(read(request)).rejects.toThrow("access denied");
  f.role = "member";
  f.enabled = false;
  await expect(read(request)).rejects.toThrow("unavailable");
  expect(f.bucket).not.toHaveBeenCalled();
});
it("returns inline data only and attempts deletion in the verified owner's folder", async () => {
  const path =
    "member/2026-12-05_front_10000000-0000-4000-8000-000000000001.webp";
  expect(await read(request)).toBe("dGVzdA==");
  expect(f.download).toHaveBeenCalledWith(path);
  expect(await remove(request)).toBe(true);
  expect(f.remove).toHaveBeenCalledWith([path]);
});
it("accepts only well-formed photo keys and rejects unsupported input before storage", () => {
  expect(
    parseProgressPhotoKey(
      "2026-12-05_front_10000000-0000-4000-8000-000000000001.webp",
    ),
  ).toMatchObject({ takenOn: photo.takenOn, angle: photo.angle });
  expect(parseProgressPhotoKey("../photo.webp")).toBeNull();
  expect(() => cleanProgressPhoto(new Uint8Array([1, 2, 3]))).toThrow();
});

it("accepts a still synthetic WebP and writes it only under the verified owner", async () => {
  const save = saveProgressPhoto as unknown as (input: {
    data: typeof photo & { webp: string };
    context: typeof request.context;
  }) => Promise<unknown>;
  f.upload.mockReset().mockResolvedValue({ error: null });
  const webp =
    "UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoCAAIAAgA0JaACdLoAA5gA/vmTb/+QH/+QH/+QH/8gP+IXeyAwAA==";
  await expect(save({ ...request, data: { ...photo, webp } })).resolves.toBe(
    true,
  );
  expect(f.upload).toHaveBeenCalledWith(
    `member/${photo.takenOn}_front_${photo.id}.webp`,
    expect.any(Uint8Array),
    { contentType: "image/webp", upsert: false, cacheControl: "0" },
  );
});
