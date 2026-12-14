// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:f.rpc}}));
import {MemberPlatformActivityHistory} from "./MemberPlatformActivityHistory";
afterEach(()=>{cleanup();f.rpc.mockReset();});
const row=(day:string)=>({activity_day:day,workouts:1,live_entries:0,private_deliveries:0,program_steps:0,program_downloads:0});
it("only loads when opened, pages by date and clears prior account history",async()=>{
 const days=Array.from({length:31},(_,i)=>row(new Date(Date.UTC(2026,11,31-i)).toISOString().slice(0,10)));
 f.rpc.mockImplementation((_name:string,args:{p_owner:string;p_before?:string})=>({abortSignal:async()=>({error:null,data:args.p_owner==="a"?(args.p_before?[row("2026-12-01")]:days):[]})}));
 const client=new QueryClient();
 const view=render(<QueryClientProvider client={client}><MemberPlatformActivityHistory owner="a"/></QueryClientProvider>);
 expect(f.rpc).not.toHaveBeenCalled();
 const details=screen.getByText("Automatically recorded platform activity").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 await screen.findByText("2026-12-31 UTC");
 expect(screen.getAllByRole("listitem")).toHaveLength(30);
 fireEvent.click(screen.getByRole("button",{name:"Older days"}));
 await screen.findByText("2026-12-01 UTC");
 expect(f.rpc).toHaveBeenCalledWith("my_platform_activity_days",{p_owner:"a",p_before:"2026-12-02"});
 fireEvent.click(screen.getByRole("button",{name:"Newer days"}));
 await screen.findByText("2026-12-31 UTC");
 view.rerender(<QueryClientProvider client={client}><MemberPlatformActivityHistory owner="b"/></QueryClientProvider>);
 expect(screen.queryByText("2026-12-31 UTC")).toBeNull();
 const next=screen.getByText("Automatically recorded platform activity").closest("details")!;
 next.open=true;fireEvent(next,new Event("toggle"));
 await screen.findByText("No recorded activity on this page.");
 expect(f.rpc).toHaveBeenCalledWith("my_platform_activity_days",{p_owner:"b"});
});
it("displays a recoverable error instead of treating a failed query as empty history",async()=>{
 f.rpc.mockReturnValueOnce({abortSignal:async()=>({error:new Error("offline"),data:null})}).mockReturnValue({abortSignal:async()=>({error:null,data:[row("2026-12-01")]})});
 render(<QueryClientProvider client={new QueryClient()}><MemberPlatformActivityHistory owner="a"/></QueryClientProvider>);
 const details=screen.getByText("Automatically recorded platform activity").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 await screen.findByRole("alert");
 fireEvent.click(screen.getByRole("button",{name:"Retry history"}));
 await screen.findByText("2026-12-01 UTC");
 await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
});

it.each([
 {name:"null response",data:null},
 {name:"negative activity count",data:[{...row("2026-12-01"),workouts:-1}]},
 {name:"impossible date",data:[row("2026-02-30")]},
 {name:"duplicate dates",data:[row("2026-12-01"),row("2026-12-01")]},
 {name:"out-of-order dates",data:[row("2026-12-01"),row("2026-12-02")]},
])("rejects $name without showing partial history, then recovers",async({data})=>{
 f.rpc.mockReturnValueOnce({abortSignal:async()=>({error:null,data})}).mockReturnValue({abortSignal:async()=>({error:null,data:[row("2026-12-03")]})});
 render(<QueryClientProvider client={new QueryClient()}><MemberPlatformActivityHistory owner="a"/></QueryClientProvider>);
 const details=screen.getByText("Automatically recorded platform activity").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 await screen.findByRole("alert");
 expect(screen.queryByRole("listitem")).toBeNull();
 expect(screen.queryByText("No recorded activity on this page.")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Retry history"}));
 await screen.findByText("2026-12-03 UTC");
 await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
});
