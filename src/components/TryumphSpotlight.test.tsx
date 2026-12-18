import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SpotlightAdmin, TryumphSpotlight } from "./TryumphSpotlight";
import { toast } from "sonner";

const api=vi.hoisted(()=>({read:vi.fn(),rpc:vi.fn(),write:vi.fn(), review:vi.fn(), update:vi.fn(), manager:vi.fn()}));
vi.mock("@/lib/community",()=>({useUserId:()=>"owner"}));
vi.mock("@/lib/spotlight-placement.functions", async (original) => ({
  ...(await original<typeof import("@/lib/spotlight-placement.functions")>()),
  canManageSpotlightPackages: api.manager,
  reviewSpotlightDraft: api.review,
  updateSpotlightTestPackage: api.update,
}));
vi.mock("sonner",()=>({toast:{success:vi.fn(),error:vi.fn()}}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{
  rpc:api.rpc,
  from:(table:string)=>{
    const filters:Record<string,unknown>={};
    let payload:unknown;
    const builder={
      select:()=>builder, eq:(key:string,value:unknown)=>{filters[key]=value;return builder;},
      gt:()=>builder, order:()=>builder, limit:()=>builder,
      update:(value:unknown)=>{payload=value;return builder;},
      then:(resolve:(value:unknown)=>unknown,reject:(error:unknown)=>unknown)=>Promise.resolve().then(()=>payload===undefined?api.read(table):api.write(table,payload,filters)).then(resolve,reject),
    };
    return builder;
  }
}}));

const pkg={id:"package",days:7,price_cents:500};
const oldDraft={id:"draft",status:"draft",updated_at:"2026-12-01T00:00:00Z",target_type:"workout",target_id:"removed",package_id:"old",budget_cents:500,tags:[],admin_eligible:false,admin_note:""};
function data(table:string,packages:unknown[]=[pkg],drafts:unknown[]=[]){
  return {data:table==="spotlight_packages"?packages:table==="spotlight_campaigns"?drafts:[],error:null};
}
beforeEach(()=>{api.read.mockReset();api.rpc.mockReset();api.write.mockReset();api.review.mockReset();api.update.mockReset();api.manager.mockReset().mockResolvedValue(true);vi.mocked(toast.error).mockClear();api.rpc.mockResolvedValue({data:"draft",error:null});});

describe("Spotlight draft recovery",()=>{
  it("does not permit saving when no packages exist",async()=>{
    api.read.mockImplementation((table:string)=>data(table,[]));
    render(<TryumphSpotlight/>);
    expect(await screen.findByText(/No test packages are configured/)).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Save draft — no charge"})).toBeDisabled();
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it("retries a rejected load without sending a draft or payment",async()=>{
    let offline=true;
    api.read.mockImplementation((table:string)=>{if(offline)throw new Error("offline");return data(table);});
    render(<TryumphSpotlight/>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Spotlight planning unavailable");
    expect(screen.getByRole("button",{name:"Save draft — no charge"})).toBeDisabled();
    offline=false;
    fireEvent.click(screen.getByRole("button",{name:"Retry"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Save draft — no charge"})).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it("requires explicit replacement of an unavailable draft target and package",async()=>{
    api.read.mockImplementation((table:string)=>data(table,[pkg],[oldDraft]));
    render(<TryumphSpotlight/>);
    const draft=await screen.findByRole("option",{name:/Unavailable content/});
    expect(draft).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Campaign draft"),{target:{value:"draft"}});
    expect(screen.getByText(/Choose an eligible replacement/)).toBeInTheDocument();
    const target=screen.getByLabelText("Promote"),pack=screen.getByLabelText("Test package");
    expect(target).toHaveValue("");
    expect(pack).toHaveValue("");
    expect(api.rpc).not.toHaveBeenCalled();
    fireEvent.change(target,{target:{value:"profile:owner"}});
    fireEvent.change(pack,{target:{value:"package"}});
    fireEvent.click(screen.getByRole("button",{name:"Save draft — no charge"}));
    await waitFor(()=>expect(api.rpc).toHaveBeenCalledWith("save_spotlight_draft_for_account",expect.objectContaining({p_owner:"owner",p_type:"profile",p_target:"owner",p_package:"package",p_id:"draft",p_cancel:false,p_updated_at:oldDraft.updated_at})));
    expect(api.rpc).toHaveBeenCalledTimes(1);
  });
  it("reloads a winning revision after a stale edit before allowing a second write", async () => {
    const fresh = { ...oldDraft, target_type: "profile", target_id: "owner", package_id: "package" };
    let current = fresh;
    api.read.mockImplementation((table: string) => data(table, [pkg], [current]));
    api.rpc.mockImplementationOnce(async () => {
      current = { ...fresh, updated_at: "2026-12-01T00:01:00Z", budget_cents: 900 };
      return { error: { code: "40001" } };
    });
    render(<TryumphSpotlight />);
    const list = await screen.findByRole("combobox", { name: "Campaign draft" });
    await within(list).findByRole("option", { name: /My trainer profile/ });
    fireEvent.change(list, { target: { value: "draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft — no charge" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This draft changed");
    expect(screen.getByRole("button", { name: "Cancel selected draft" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reload campaigns" }));
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Maximum draft budget (USD)" })).toHaveValue(9));
    fireEvent.click(screen.getByRole("button", { name: "Save draft — no charge" }));
    await waitFor(() => expect(api.rpc).toHaveBeenLastCalledWith(
      "save_spotlight_draft_for_account", expect.objectContaining({ p_updated_at: current.updated_at, p_budget: 900 }),
    ));
  });

});

describe("Spotlight administration recovery",()=>{
  it("recovers a rejected admin load without exposing stale review actions",async()=>{
    let offline=true;
    api.read.mockImplementation((table:string)=>{if(offline)throw new Error("offline");return data(table,[],[]);});
    render(<SpotlightAdmin/>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Spotlight administration unavailable");
    expect(screen.queryByRole("button",{name:"Save eligibility"})).not.toBeInTheDocument();
    offline=false;
    fireEvent.click(screen.getByRole("button",{name:"Retry administration"}));
    expect(await screen.findByText("No test packages configured.")).toBeInTheDocument();
    expect(screen.getByText("No campaigns awaiting review.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it("does not display partial results when a review read fails",async()=>{
    api.read.mockImplementation((table:string)=>table==="spotlight_campaigns"?{data:[oldDraft],error:new Error("denied")}:data(table));
    render(<SpotlightAdmin/>);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Save eligibility"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Save test package"})).not.toBeInTheDocument();
  });
});

it("does not review a cancelled campaign and rejects a stale draft update",async()=>{
 const draft={...oldDraft,updated_at:"2026-12-01T00:00:00Z"};
 const cancelled={...draft,id:"cancelled",status:"cancelled"};
 let rows=[draft,cancelled];
 api.read.mockImplementation((table:string)=>data(table,[],rows));
 api.review.mockImplementation(async()=>{rows=[cancelled];throw new Error("Campaign changed or is no longer a draft. Review the refreshed details.");});
 render(<SpotlightAdmin/>);
 const review=await screen.findByRole("button",{name:"Save eligibility"});
 expect(screen.getAllByRole("button",{name:"Save eligibility"})).toHaveLength(1);
 fireEvent.click(review);
 await waitFor(()=>expect(api.review).toHaveBeenCalledWith({data:{owner:"owner",campaignId:"draft",updatedAt:draft.updated_at,eligible:false,note:""}}));
 expect(await screen.findByText("No campaigns awaiting review.")).toBeInTheDocument();
 expect(toast.error).toHaveBeenCalledWith("Campaign changed or is no longer a draft. Review the refreshed details.");
 expect(api.rpc).not.toHaveBeenCalled();
});


it("lets moderators read draft eligibility while all commercial controls remain founder-only", async () => {
  api.read.mockImplementation((table: string) => data(table, [pkg], [oldDraft]));
  api.manager.mockResolvedValue(false);
  render(<SpotlightAdmin />);
  expect(await screen.findByText(/Eligibility pending/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save eligibility" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Save test package" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Manage placement" })).toBeNull();
  expect(api.update).not.toHaveBeenCalled();
});
