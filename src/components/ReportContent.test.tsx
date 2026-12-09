// @vitest-environment jsdom
import { act,cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import { ReportContent } from "./ReportContent";

const f=vi.hoisted(()=>({owner:"member-a",getUser:vi.fn(),insert:vi.fn(),rpc:vi.fn(),success:vi.fn(),error:vi.fn()}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.owner}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{
  auth:{getUser:f.getUser},
  from:()=>({insert:f.insert}),
  rpc:f.rpc,
}}));
vi.mock("sonner",()=>({toast:{success:f.success,error:f.error}}));
afterEach(()=>{cleanup();f.owner="member-a";vi.resetAllMocks();});
function open(){
  fireEvent.click(screen.getByRole("button",{name:"Report"}));
  fireEvent.change(screen.getByLabelText("Optional report details"),{target:{value:"Private report draft"}});
}
it("rejects a stale account before inserting a report",async()=>{
  f.getUser.mockResolvedValue({data:{user:{id:"member-b"}},error:null});
  render(<ReportContent targetType="user" targetId="target-a"/>);
  open();
  fireEvent.click(screen.getByRole("button",{name:"Submit report"}));
  await waitFor(()=>expect(f.error).toHaveBeenCalled());
  expect(f.insert).not.toHaveBeenCalled();
});
it("clears private drafts on account and target changes and ignores late auth responses",async()=>{
  let finish!:(result:{data:{user:{id:string}};error:null})=>void;
  f.getUser.mockReturnValue(new Promise(done=>{finish=done;}));
  const view=render(<ReportContent targetType="user" targetId="target-a"/>);
  open();
  fireEvent.click(screen.getByRole("button",{name:"Submit report"}));
  f.owner="member-b";
  view.rerender(<ReportContent targetType="user" targetId="target-a"/>);
  await act(async()=>{finish({data:{user:{id:"member-a"}},error:null});});
  expect(f.insert).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Optional report details")).toBeNull();
  open();
  view.rerender(<ReportContent targetType="post" targetId="target-b"/>);
  expect(screen.queryByLabelText("Optional report details")).toBeNull();
});
it("submits once, using the verified initiating account and selected target",async()=>{
  f.getUser.mockResolvedValue({data:{user:{id:"member-a"}},error:null});
  f.insert.mockResolvedValue({error:null});
  render(<ReportContent targetType="user" targetId="target-a"/>);
  open();
  const submit=screen.getByRole("button",{name:"Submit report"});
  fireEvent.click(submit);
  fireEvent.click(submit);
  await waitFor(()=>expect(f.success).toHaveBeenCalledTimes(1));
  expect(f.insert).toHaveBeenCalledTimes(1);
  expect(f.insert).toHaveBeenCalledWith({reporter_id:"member-a",target_type:"user",target_id:"target-a",reason:"inappropriate_content",details:"Private report draft"});
  expect(screen.queryByLabelText("Optional report details")).toBeNull();
});

it("routes group reports through the account-bound group RPC without creating a direct row",async()=>{
 f.getUser.mockResolvedValue({data:{user:{id:"member-a"}},error:null});
 f.rpc.mockResolvedValue({error:null});
 render(<ReportContent targetType="trybe" targetId="fixture-group"/>);
 open();
 fireEvent.click(screen.getByRole("button",{name:"Submit report"}));
 await waitFor(()=>expect(f.success).toHaveBeenCalledTimes(1));
 expect(f.rpc).toHaveBeenCalledWith("report_trybe_for_account",{p_owner:"member-a",p_trybe:"fixture-group",p_reason:"inappropriate_content",p_details:"Private report draft"});
 expect(f.insert).not.toHaveBeenCalled();
});

it("reports an exact store listing target and clears old drafts when listings change",async()=>{
 f.getUser.mockResolvedValue({data:{user:{id:"member-a"}},error:null});
 f.insert.mockResolvedValue({error:null});
 const renderReport=(id:string)=><ReportContent targetType="store_listing" targetId={id} label="Report store listing"/>;
 const view=render(renderReport("listing-one"));
 fireEvent.click(screen.getByRole("button",{name:"Report store listing"}));
 fireEvent.change(screen.getByLabelText("Optional report details"),{target:{value:"Old listing concern"}});
 view.rerender(renderReport("listing-two"));
 expect(screen.queryByLabelText("Optional report details")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Report store listing"}));
 fireEvent.change(screen.getByLabelText("Optional report details"),{target:{value:"Incorrect product claims"}});
 fireEvent.click(screen.getByRole("button",{name:"Submit report"}));
 await waitFor(()=>expect(f.success).toHaveBeenCalledTimes(1));
 expect(f.insert).toHaveBeenCalledExactlyOnceWith({reporter_id:"member-a",target_type:"store_listing",target_id:"listing-two",reason:"inappropriate_content",details:"Incorrect product claims"});
 expect(f.rpc).not.toHaveBeenCalled();
});
