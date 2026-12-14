// @vitest-environment node
import { expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({getClaims:vi.fn(),next:vi.fn()}));
vi.mock("@tanstack/react-start", () => ({createMiddleware: () => ({ server: (handler: unknown) => handler })}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://fixture.invalid/request",{headers:{authorization:"Bearer fixture.payload.signature"}}),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({auth:{getClaims:f.getClaims}}) }));
vi.mock("../../lib/runtime-env.server", () => ({runtimeEnv: () => "fixture-config"}));
import { requireSupabaseAuth } from "./auth-middleware";

it("rejects a signed anonymous session before calling an account-bound handler", async () => {
  const run = requireSupabaseAuth as unknown as (request: {next: typeof f.next}) => Promise<void>;
  f.getClaims.mockResolvedValueOnce({ data:{claims:{sub:"signed-user",is_anonymous:true}} });
  await expect(run({next:f.next})).rejects.toThrow("Registered account required");
  expect(f.next).not.toHaveBeenCalled();
  f.getClaims.mockResolvedValueOnce({ data:{claims:{sub:"signed-user",is_anonymous:false}} });
  await run({next:f.next});
  expect(f.next).toHaveBeenCalledWith({context:expect.objectContaining({userId:"signed-user"})});
});
