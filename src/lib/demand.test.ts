import { beforeEach, it, expect, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { isPublicWorkoutAttributionTerm, trackDiscoveryDemand } from "./demand";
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

it("records only bucketed outcomes for explicit allowlisted public searches, without raw search text or result identities",()=>{
 trackDiscoveryDemand({source:"programs",query:"Pilates",observed:{owner:"member",resultCount:0}});
 expect(rpc).toHaveBeenCalledWith("record_public_search_outcome",{p_owner:"member",p_source:"programs",p_outcome:"zero"});
 trackDiscoveryDemand({source:"live",tags:["strength"],observed:{owner:"member",resultCount:3}});
 expect(rpc).toHaveBeenCalledWith("record_public_search_outcome",{p_owner:"member",p_source:"live",p_outcome:"sparse"});
 trackDiscoveryDemand({source:"workouts",query:"Yoga",observed:{owner:"member",resultCount:8}});
 expect(rpc).toHaveBeenCalledWith("record_public_search_outcome",{p_owner:"member",p_source:"workouts",p_outcome:"many"});
 rpc.mockClear();
 trackDiscoveryDemand({source:"programs",query:"private medical note",observed:{owner:"member",resultCount:0}});
 trackDiscoveryDemand({source:"programs",tags:["postpartum"],observed:{owner:"member",resultCount:0}});
 expect(rpc).not.toHaveBeenCalled();
 trackDiscoveryDemand({source:"programs",query:"weight loss",observed:{owner:"member",resultCount:0}});
 trackDiscoveryDemand({source:"programs",observed:{owner:"member",resultCount:0}});
 trackDiscoveryDemand({source:"workouts",tags:["weight_loss","strength"]});
 expect(rpc).not.toHaveBeenCalledWith("record_discovery_demand",expect.objectContaining({p_query:"weight loss"}));
 expect(rpc).not.toHaveBeenCalledWith("record_discovery_demand",expect.objectContaining({p_tags:expect.arrayContaining(["weight_loss"])}));
 expect(rpc.mock.calls.filter(c=>c[0]==="record_public_search_outcome")).toHaveLength(0);
});

it("limits workout attribution to allowlisted general search terms", () => {
  expect(isPublicWorkoutAttributionTerm("  General    Wellness ")).toBe(true);
  expect(isPublicWorkoutAttributionTerm("weight loss")).toBe(false);
  expect(isPublicWorkoutAttributionTerm("prenatal yoga")).toBe(false);
  expect(isPublicWorkoutAttributionTerm("fitness@example.invalid")).toBe(false);
  expect(isPublicWorkoutAttributionTerm("")).toBe(false);
});
