// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {FounderSupportDeliveryQueue} from "./FounderSupportDeliveryQueue";
const f=vi.hoisted(()=>({read:vi.fn(),owner:"a1990000-0000-4000-8000-000000000001"}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.owner}));
vi.mock("@/lib/founder-support-queue.functions",()=>({readFounderSupportDeliveryQueue:f.read}));
afterEach(()=>{cleanup();f.read.mockReset();});
it("loads priority requests on demand, retries failure, and switches queue scopes",async()=>{
 const now="2026-12-09T12:00:00Z";
 f.read.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({checkedAt:now,truncated:true,rows:[{reference:"fixture-reference",topic:"Report safety or abuse",status:"pending",attempts:1,createdAt:now,leaseUntil:now,urgent:true,stale:true}]}).mockResolvedValueOnce({checkedAt:now,truncated:false,rows:[]});
 const client=new QueryClient();
 render(<QueryClientProvider client={client}><FounderSupportDeliveryQueue/></QueryClientProvider>);
 expect(f.read).not.toHaveBeenCalled();
 const details=screen.getByText("Investigate individual delivery requests").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 expect(await screen.findByRole("alert")).toHaveTextContent("Delivery queue unavailable");
 fireEvent.click(screen.getByRole("button",{name:"Refresh delivery queue"}));
 expect(await screen.findByText(/Report safety or abuse · Priority/)).toBeInTheDocument();
 expect(screen.getByText(/More than 50 matching requests exist/)).toBeInTheDocument();
 fireEvent.change(screen.getByLabelText("Delivery queue filter"),{target:{value:"stale"}});
 expect(await screen.findByText("No unconfirmed requests in this filtered queue.")).toBeInTheDocument();
 await waitFor(()=>expect(f.read).toHaveBeenLastCalledWith(expect.objectContaining({data:{owner:f.owner,scope:"stale"}})));
});
