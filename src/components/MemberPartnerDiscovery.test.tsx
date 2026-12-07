// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {MemberPartnerDiscovery} from "./MemberPartnerDiscovery";
const api=vi.hoisted(()=>({read:vi.fn(),list:vi.fn(),save:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:(name:string,args:unknown)=>{
 if(name==="save_friend_discovery_profile")return api.save(args);
 return {abortSignal:()=>name==="read_friend_discovery_profile"?api.read(args):api.list(args)};
}}}));
vi.mock("./ReportContent",()=>({ReportContent:()=>null}));
const owner="a1780000-0000-4000-8000-000000000001",other="a1780000-0000-4000-8000-000000000002";
const profile={interest:"strength",username:"fixture_a",connections:false};
const candidate={member_id:other,display_name:"Fixture B",interest:"strength",username:"fixture_b",shared_public_trybe:true,mutual_connection:true};
beforeEach(()=>{api.read.mockReset().mockResolvedValue({data:profile,error:null});api.list.mockReset().mockResolvedValue({data:[candidate],error:null});api.save.mockReset().mockResolvedValue({error:null});});
afterEach(cleanup);
function setup(focus?:string){
 const client=new QueryClient();const request=vi.fn().mockResolvedValue(undefined);
 const view=(id:string)=><QueryClientProvider client={client}><MemberPartnerDiscovery owner={id} focusedMember={focus} onRequest={request}/></QueryClientProvider>;
 const result=render(view(owner));
 if(!focus){const details=screen.getByText(/Find friends and accountability partners/).closest("details")!;details.open=true;fireEvent(details,new Event("toggle"));}
 return {result,view,request};
}
it("loads a shared listing through the account-bound query and searches by username",async()=>{
 setup(other);
 expect(await screen.findByText("@fixture_b")).toBeInTheDocument();
 expect(screen.getByText("Shared public Trybe")).toBeInTheDocument();
 expect(screen.getByText("Mutual opted-in connection")).toBeInTheDocument();
 expect(api.list).toHaveBeenCalledWith(expect.objectContaining({p_owner:owner,p_target:other}));
 fireEvent.change(screen.getByLabelText("Search by display name or username"),{target:{value:"@fixture_b"}});
 await waitFor(()=>expect(api.list).toHaveBeenLastCalledWith({p_owner:owner,p_query:"@fixture_b",p_page:0}));
});
it("keeps opt-in connection suggestions off until the member explicitly saves",async()=>{
 setup();
 const handle=await screen.findByLabelText("Optional discovery username");
 fireEvent.change(handle,{target:{value:"NEW_handle"}});
 const opt=screen.getByRole("checkbox",{name:/Suggest connections using shared public/});
 expect(opt).not.toBeChecked();
 fireEvent.click(opt);
 expect(api.save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Update my listing"}));
 expect(await screen.findByText("Your voluntary listing is saved.")).toBeInTheDocument();
 expect(api.save).toHaveBeenCalledWith({p_owner:owner,p_enabled:true,p_interest:"strength",p_username:"new_handle",p_connections:true});
});
it("does not render a previous account's listing when the linked viewer changes",async()=>{
 const {result,view}=setup(other);
 expect(await screen.findByText("@fixture_b")).toBeInTheDocument();
 api.read.mockResolvedValue({data:null,error:null});
 result.rerender(view("new-account"));
 expect(screen.queryByText("@fixture_b")).not.toBeInTheDocument();
 expect(await screen.findByText(/Your listing is not visible/)).toBeInTheDocument();
});
