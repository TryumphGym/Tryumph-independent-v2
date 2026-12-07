import { beforeEach, it, expect, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { trackDiscoveryDemand } from "./demand";
beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
});
it("normalizes an allowed fitness search without waiting for telemetry", () => {
  expect(
    trackDiscoveryDemand({
      source: "programs",
      query: "  GENERAL   Wellness  ",
      tags: ["wellness"],
    }),
  ).toBeUndefined();
  expect(rpc).toHaveBeenCalledWith(
    "record_discovery_demand",
    expect.objectContaining({
      p_query: "general wellness",
      p_tags: ["wellness"],
    }),
  );
});
it("never sends unrecognized contact/health searches or sensitive filter selections to optional analytics", () => {
  trackDiscoveryDemand({
    source: "programs",
    query: "myname@example.invalid prenatal diagnosis",
  });
  trackDiscoveryDemand({ source: "workouts", tags: ["postpartum", "core"] });
  expect(rpc).not.toHaveBeenCalled();
});
it("keeps discovery non-blocking when optional telemetry rejects", async () => {
  rpc.mockRejectedValue(new Error("Unavailable"));
  trackDiscoveryDemand({ source: "workouts", tags: ["strength"] });
  await Promise.resolve();
  expect(rpc).toHaveBeenCalledOnce();
});

it("blocks all non-allowlisted analytics fields before transmission",()=>{
 for(const input of [
  {category:"prenatal diagnosis"},{categories:["Strength","private-note"]},{equipment:["my personal medical device"]},{difficulty:"Postpartum"},{minutes:123456},{minMinutes:46,minutes:15},{tags:["private-health"]},
 ])trackDiscoveryDemand({source:"workouts",...input});
 expect(rpc).not.toHaveBeenCalled();
 trackDiscoveryDemand({source:"workouts",query:"Pilates",categories:["Pilates"],equipment:["Mat"],minutes:30,difficulty:"Beginner"});
 expect(rpc).toHaveBeenCalledOnce();
 expect(rpc).toHaveBeenCalledWith("record_discovery_demand",expect.objectContaining({p_query:"pilates",p_equipment:["Mat"],p_categories:["Pilates"]}));
});
