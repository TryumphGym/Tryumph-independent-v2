// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {MemberTrybeVisibility,FriendSharedTrybes} from "./MemberTrybeVisibility";
const api=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:api}));
let shared=false;
beforeEach(()=>{
 shared=false;
 api.rpc.mockReset().mockImplementation((name:string,args:Record<string,unknown>)=>{
  if(name==="set_my_trybe_visibility"){shared=args["p_share"]===true;return Promise.resolve({error:null});}
  return {abortSignal:async()=>({error:null,data:name==="list_my_trybe_visibility"?(args["p_owner"]==="member-a"?[{trybe_id:"group-a",name:"Public fixture",shared}]:[]):(args["p_viewer"]==="friend-a"&&shared?[{trybe_id:"group-a",name:"Public fixture"}]:[])})};
 });
});
afterEach(cleanup);
function open(label:string){const details=screen.getByText(label,{exact:true}).closest("details")!;details.open=true;fireEvent(details,new Event("toggle"));}
it("starts private, confirms a selected public affiliation and hides it on revocation",async()=>{
 const client=new QueryClient();
 const view=(owner:string)=><QueryClientProvider client={client}><MemberTrybeVisibility owner={owner}/></QueryClientProvider>;
 const r=render(view("member-a"));
 try{
  open("Trybe affiliation privacy");
  const check=await screen.findByRole("checkbox",{name:"Share affiliation with Public fixture"});
  expect(check).not.toBeChecked();
  fireEvent.click(check);
  await screen.findByText("Affiliation shared with accepted friends.");
  expect(check).toBeChecked();
  expect(api.rpc).toHaveBeenCalledWith("set_my_trybe_visibility",{p_owner:"member-a",p_trybe:"group-a",p_share:true});
  fireEvent.click(check);
  await screen.findByText("Affiliation hidden from friend profiles.");
  expect(check).not.toBeChecked();
  r.rerender(view("member-b"));
  expect(screen.queryByRole("checkbox",{name:"Share affiliation with Public fixture"})).toBeNull();
  open("Trybe affiliation privacy");
  await screen.findByText("No eligible public member Trybe memberships.");
 }finally{r.unmount();client.clear();}
});
it("does not reuse friend affiliation results across viewers",async()=>{
 shared=true;
 const client=new QueryClient();
 const view=(viewer:string)=><QueryClientProvider client={client}><FriendSharedTrybes viewer={viewer} memberId="member-a"/></QueryClientProvider>;
 const r=render(view("friend-a"));
 try{
  open("Shared Trybe affiliations");
  await screen.findByText("Public fixture",{exact:true});
  r.rerender(view("friend-b"));
  expect(screen.queryByText("Public fixture",{exact:true})).toBeNull();
  open("Shared Trybe affiliations");
  await screen.findByText("No shared affiliations.");
  await waitFor(()=>expect(api.rpc).toHaveBeenCalledWith("read_friend_shared_trybes",{p_viewer:"friend-b",p_member:"member-a"}));
 }finally{r.unmount();client.clear();}
});
