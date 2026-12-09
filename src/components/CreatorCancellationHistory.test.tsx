// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {CreatorCancellationHistory} from "./CreatorCancellationHistory";
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc}}));
afterEach(()=>{cleanup();rpc.mockReset();});
const report={from:"2026-01-01",until:"2026-01-08",coverageStartedAt:"2025-12-31T12:00:00Z",liveClasses:2,privateBookings:null,memberWithdrawals:10,renewalStops:null,membershipCancellations:null};
it("does not invent counts before collection, retries failure and preserves suppressed values",async()=>{
 rpc.mockReturnValueOnce({abortSignal:async()=>({error:new Error("offline"),data:null})});
 rpc.mockReturnValueOnce({abortSignal:async()=>({error:null,data:{...report,from:report.until,liveClasses:null,memberWithdrawals:null}})});
 rpc.mockReturnValueOnce({abortSignal:async()=>({error:null,data:report})});
 const client=new QueryClient();
 render(<QueryClientProvider client={client}><CreatorCancellationHistory owner="trainer-fixture"/></QueryClientProvider>);
 expect(await screen.findByRole("alert")).toHaveTextContent("Cancellation history unavailable");
 fireEvent.click(screen.getByRole("button",{name:"Retry cancellation history"}));
 expect(await screen.findByText(/No complete reporting days yet/)).toBeInTheDocument();
 expect(screen.getAllByText("Not reportable")).toHaveLength(5);
 fireEvent.change(screen.getByLabelText("Cancellation reporting period"),{target:{value:"7"}});
 await waitFor(()=>expect(screen.getByText("At least 10")).toBeInTheDocument());
 expect(screen.getAllByText("Not reportable")).toHaveLength(3);
 expect(rpc).toHaveBeenLastCalledWith("creator_cancellation_report",{p_owner:"trainer-fixture",p_days:7});
});
