// @vitest-environment node
import { expect, it, vi } from "vitest";

const privileged = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: () => "founder-fixture" }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: privileged }));

import { listAccountDeletionReviews, reviewAccountDeletion } from "./account-deletion-review.functions";

it("denies a changed or restricted founder session before listing or moving a deletion case", async () => {
  const rpc = vi.fn(async (name: string) => ({ data: name === "has_role", error: null }));
  for (const action of [listAccountDeletionReviews, reviewAccountDeletion]) {
    const invoke = action as (request: unknown) => Promise<unknown>;
    const context = { userId: "founder-fixture", supabase: { rpc } };
    await expect(invoke({ context, data: { owner: "previous-fixture" } })).rejects.toThrow("Founder-only");
    expect(rpc).not.toHaveBeenCalled();
    await expect(invoke({ context, data: { owner: "founder-fixture" } })).rejects.toThrow("Founder-only");
    expect(rpc).toHaveBeenCalledWith("account_can_act", { p_id: "founder-fixture", p_content: false });
    rpc.mockClear();
  }
  expect(privileged.from).not.toHaveBeenCalled();
  expect(privileged.rpc).not.toHaveBeenCalled();
});
