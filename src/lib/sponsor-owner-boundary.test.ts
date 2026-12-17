// @vitest-environment node
import { expect, it, vi } from "vitest";
import { listSponsorCampaigns, saveSponsorCampaign } from "./sponsor-admin.functions";
import { listLiveSponsorConfiguration, saveLiveSponsorConfiguration } from "./live-sponsor-admin.functions";

const database = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database }));

it("rejects stale owner sessions before sponsor inventory access or mutations", async () => {
  for (const handler of [listSponsorCampaigns, saveSponsorCampaign, listLiveSponsorConfiguration, saveLiveSponsorConfiguration]) {
    await expect(handler({ data: { owner: "previous-founder" }, context: { userId: "current-founder" } } as never))
      .rejects.toThrow("account changed");
  }
  expect(database.rpc).not.toHaveBeenCalled();
  expect(database.from).not.toHaveBeenCalled();
});
