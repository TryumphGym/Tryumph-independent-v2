// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ rpc: vi.fn(), single: vi.fn(), sign: vi.fn(), bucket: vi.fn(), header: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: f.header }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: () => "https://qa-storage.example.invalid" }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { from: f.bucket } },
}));
import { previewProgramImage } from "./programs.functions";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let approvedUrl: string;
const fixtureUrl = () => {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 240 })).toString("base64url");
  return `https://qa-storage.example.invalid/storage/v1/object/sign/program-demonstrations/fixture/image.png?token=test.${payload}.test`;
};
const id = "33333333-3333-4333-8333-333333333333";
function request(account = owner, expected = owner, anonymous = false) {
  const query = { select: () => query, eq: () => query, single: f.single };
  const fn = previewProgramImage as unknown as (input: {
    data: { id: string; owner: string };
    context: { userId: string; claims: { is_anonymous: boolean }; supabase: { rpc: typeof f.rpc; from: () => typeof query } };
  }) => Promise<string>;
  return fn({ data: { id, owner: expected }, context: { userId: account, claims: { is_anonymous: anonymous }, supabase: { rpc: f.rpc, from: () => query } } });
}
beforeEach(() => {
  vi.resetAllMocks();
  f.rpc.mockResolvedValue({ data: true, error: null });
  f.single.mockResolvedValue({ data: { object_path: "fixture/image.png" }, error: null });
  f.bucket.mockReturnValue({ createSignedUrl: f.sign });
  approvedUrl = fixtureUrl();
  f.sign.mockResolvedValue({ data: { signedUrl: approvedUrl }, error: null });
});

it("rejects changed, anonymous and inactive accounts before reading an image", async () => {
  await expect(request(other)).rejects.toThrow("Image access denied");
  await expect(request(owner, owner, true)).rejects.toThrow("Image access denied");
  expect(f.rpc).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({ data: false, error: null });
  await expect(request()).rejects.toThrow("Image access denied");
  expect(f.single).not.toHaveBeenCalled();
  expect(f.sign).not.toHaveBeenCalled();
});

it("preserves row-level access denial and signs only an authorized image path", async () => {
  f.single.mockResolvedValueOnce({ data: null, error: new Error("denied") });
  await expect(request()).rejects.toThrow("Image access denied");
  expect(f.sign).not.toHaveBeenCalled();
  await expect(request()).resolves.toBe(approvedUrl);
  expect(f.rpc).toHaveBeenCalledWith("account_can_act", { p_id: owner, p_content: false });
  expect(f.bucket).toHaveBeenCalledWith("program-demonstrations");
  expect(f.sign).toHaveBeenCalledExactlyOnceWith("fixture/image.png", expect.any(Number));
  expect(f.sign.mock.calls[0]?.[1]).toBeLessThan(300);
  expect(f.header).toHaveBeenCalledWith("Cache-Control", "private, no-store");
});


it("rejects a signed preview returned for a different object", async () => {
  f.sign.mockResolvedValueOnce({ data: { signedUrl: fixtureUrl().replace("image.png", "foreign.png") }, error: null });
  await expect(request()).rejects.toThrow("Image preview unavailable");
});
