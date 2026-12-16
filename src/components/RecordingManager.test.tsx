// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {RecordingManager} from "./RecordingManager";
const api=vi.hoisted(()=>({owner:"first",fetch:vi.fn(),retry:vi.fn()}));
vi.mock("@/lib/community",()=>({useUserId:()=>api.owner}));
vi.mock("@/lib/recordings.functions",()=>({retryRecordingImport:api.retry}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>{
 let owner="";const b={select:()=>b,eq:(_key:string,id:string)=>{owner=id;return b;},order:()=>b,abortSignal:()=>api.fetch(owner)};return b;
}}}));
const row={egress_id:"first-job",created_at:"2026-12-01T00:00:00Z",status:"completed",import_status:"failed",trainer_id:"first"};
beforeEach(()=>{api.owner="first";api.fetch.mockReset();api.retry.mockReset();vi.clearAllMocks();});
afterEach(cleanup);
it("distinguishes load failure, empty and private owner-specific recording results",async()=>{
 api.fetch.mockResolvedValueOnce({error:new Error("offline")}).mockResolvedValueOnce({data:[row,{...row,egress_id:"foreign",trainer_id:"second"}],error:null}).mockResolvedValueOnce({data:[],error:null});
 const client=new QueryClient();const view=()=> <QueryClientProvider client={client}><RecordingManager/></QueryClientProvider>;
 const ui=render(view());
 expect(await screen.findByRole("alert")).toHaveTextContent("Class recordings unavailable");
 expect(screen.queryByText("No class recordings yet.")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Retry recordings"}));
 expect(await screen.findAllByRole("button",{name:"Retry import"})).toHaveLength(1);
 api.owner="second";ui.rerender(view());
 expect(screen.queryByRole("button",{name:"Retry import"})).not.toBeInTheDocument();
 expect(await screen.findByText("No class recordings yet.")).toBeInTheDocument();
 expect(api.fetch).toHaveBeenLastCalledWith("second");
});
it("serializes an import request and displays review state only after refresh",async()=>{
 api.fetch.mockResolvedValueOnce({data:[row],error:null}).mockResolvedValueOnce({data:[{...row,import_status:"ready"}],error:null});
 let finish!:(value:unknown)=>void;
 api.retry.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 const client=new QueryClient();
 render(<QueryClientProvider client={client}><RecordingManager/></QueryClientProvider>);
 const button=await screen.findByRole("button",{name:"Retry import"});
 fireEvent.click(button);fireEvent.click(button);
 expect(api.retry).toHaveBeenCalledExactlyOnceWith({data:{egressId:"first-job",owner:"first"}});
 expect(screen.getByRole("button",{name:"Requesting import…"})).toBeDisabled();
 await act(async()=>finish({ok:true}));
 expect(await screen.findByText(/Submitted for review/)).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Retry import"})).not.toBeInTheDocument();
});

it("does not refresh or announce another account's completed import",async()=>{
 api.fetch.mockResolvedValueOnce({data:[row],error:null}).mockResolvedValueOnce({data:[],error:null});
 let finish!:()=>void;
 api.retry.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
 const client=new QueryClient();
 const view=()=> <QueryClientProvider client={client}><RecordingManager/></QueryClientProvider>;
 const ui=render(view());
 fireEvent.click(await screen.findByRole("button",{name:"Retry import"}));
 api.owner="second";ui.rerender(view());
 expect(await screen.findByText("No class recordings yet.")).toBeInTheDocument();
 await act(async()=>finish());
 expect(screen.queryByText("Recording submitted for review.")).not.toBeInTheDocument();
 expect(api.fetch.mock.calls).toEqual([["first"],["second"]]);
});

it("confirms a committed review submission even when the import response is lost", async () => {
  api.fetch.mockResolvedValueOnce({ data: [row], error: null })
    .mockResolvedValueOnce({ data: [{ ...row, import_status: "ready" }], error: null });
  api.retry.mockRejectedValue(new Error("Synthetic response lost"));
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><RecordingManager /></QueryClientProvider>);

  fireEvent.click(await screen.findByRole("button", { name: "Retry import" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Recording submitted for review.");
  expect(screen.queryByRole("button", { name: "Retry import" })).not.toBeInTheDocument();
  expect(api.retry).toHaveBeenCalledOnce();
});

it("requires a current status before permitting another import", async () => {
  api.fetch.mockResolvedValueOnce({ data: [row], error: null })
    .mockResolvedValueOnce({ data: null, error: new Error("Synthetic status read failure") })
    .mockResolvedValueOnce({ data: [{ ...row, import_status: "ready" }], error: null });
  api.retry.mockResolvedValue({ videoId: "fixture-review" });
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><RecordingManager /></QueryClientProvider>);

  fireEvent.click(await screen.findByRole("button", { name: "Retry import" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry recordings" }));
  expect(await screen.findByText(/Submitted for review/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Retry import" })).not.toBeInTheDocument();
  expect(api.retry).toHaveBeenCalledOnce();
});

it("retains the support instruction for an unresolved provider allocation", async () => {
  const hold = "Bunny allocation could not be confirmed. Contact support before retrying.";
  api.fetch.mockResolvedValue({ data: [{ ...row, import_status: "importing" }], error: null });
  api.retry.mockRejectedValue(new Error(hold));
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><RecordingManager /></QueryClientProvider>);

  fireEvent.click(await screen.findByRole("button", { name: "Retry import" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(hold);
  expect(api.retry).toHaveBeenCalledOnce();
});
