// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({ single:vi.fn(), rpc:vi.fn(), sign:vi.fn(), header:vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder,
      handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader:f.header }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({requireSupabaseAuth:{}}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => {
    const query = {select:()=>query, eq:()=>query, single:f.single};
    return query;
  } },
}));
vi.mock("./program-media.server", () => ({signProgramPath:f.sign}));
import { getPrivateVideoUrl } from "./videos.functions";

const owner = "11111111-1111-4111-8111-111111111111";
const foreign = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
function request(account = owner, expected = owner) {
  // The mocked builder exposes the handler, with the authenticated context
  // normally supplied by Supabase middleware.
  const fn = getPrivateVideoUrl as unknown as (input: {
    data:{id:string;owner:string};
    context:{userId:string;claims:object;supabase:{rpc:typeof f.rpc}};
  }) => Promise<string>;
  return fn({data:{id, owner:expected},context:{userId:account,claims:{},supabase:{rpc:f.rpc}}});
}
beforeEach(() => {
  vi.resetAllMocks();
  f.single.mockResolvedValue({ data:{ path:"fixture",user_id:owner,access_scope:"program" } });
  f.sign.mockResolvedValue("https://iframe.mediadelivery.net/embed/1/fixture");
});

it("rejects stale and inactive reviewer identities before reading or signing private media", async () => {
  await expect(request(foreign)).rejects.toThrow("preview access required");
  expect(f.rpc).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({data:false});
  await expect(request()).rejects.toThrow("preview access required");
  expect(f.single).not.toHaveBeenCalled();
  expect(f.sign).not.toHaveBeenCalled();
});
it("keeps private previews owner or admin scoped and out of response caches", async () => {
  f.rpc.mockResolvedValueOnce({data:true}).mockResolvedValueOnce({data:false});
  await expect(request(foreign,foreign)).rejects.toThrow("Not your private workout");
  expect(f.sign).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({data:true});
  await expect(request(foreign,foreign)).resolves.toContain("iframe.mediadelivery.net");
  expect(f.rpc).toHaveBeenLastCalledWith("has_role",{_user_id:foreign,_role:"admin"});
  expect(f.sign).toHaveBeenCalledWith("fixture","program",300);
  expect(f.header).toHaveBeenCalledWith("Cache-Control","private, no-store");
});
