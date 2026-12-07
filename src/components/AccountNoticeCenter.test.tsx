// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({owner:"member-a",updates:vi.fn(),reads:vi.fn(),unread:true,href:"/account"}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.owner}));
vi.mock("./AudienceAnnouncements",()=>({AudienceAnnouncements:()=>null}));
vi.mock("sonner",()=>({toast:{error:vi.fn(),success:vi.fn()}}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:(table:string)=>{
  let owner="",id="",unread=false,write=false;
  const q={
    select:()=>q,eq:(key:string,value:string)=>{if(key==="user_id")owner=value;if(key==="id")id=value;return q;},
    order:()=>q,range:()=>q,is:()=>{unread=true;return q;},
    update:()=>{write=true;return q;},
    abortSignal:()=>q,
    maybeSingle:async()=>{if(write){f.updates(owner,id);f.unread=false;return {data:{id},error:null};}return {data:null,error:null};},
    then:(resolve:(value:unknown)=>void)=>{
      f.reads(owner,unread);
      const data=table!=="account_notifications"||owner!=="member-a"||(unread&&!f.unread)?[]:[{id:"notice-a",user_id:owner,body:"Member A private reminder",href:f.href,created_at:"2026-12-07T12:00:00Z",read_at:f.unread?null:"2026-12-07T12:01:00Z"}];
      return Promise.resolve({data,error:null}).then(resolve);
    },
  };
  return q;
}}}));
import {AccountNoticeCenter} from "./AccountNoticeCenter";
afterEach(()=>{cleanup();f.owner="member-a";f.unread=true;f.href="/account";vi.clearAllMocks();});

it("filters unread notifications and binds mutations to the expected owner",async()=>{
  render(<QueryClientProvider client={new QueryClient()}><AccountNoticeCenter/></QueryClientProvider>);
  await screen.findByText("Member A private reminder");
  fireEvent.click(screen.getByRole("button",{name:"Unread notices"}));
  await screen.findByText("Member A private reminder");
  expect(f.reads).toHaveBeenCalledWith("member-a",true);
  fireEvent.click(screen.getByRole("button",{name:"Mark read"}));
  await screen.findByText("No unread notifications on this page.");
  expect(f.updates).toHaveBeenCalledWith("member-a","notice-a");
});

it("does not render an earlier account's private inbox after switching accounts",async()=>{
  const client=new QueryClient();
  const ui=render(<QueryClientProvider client={client}><AccountNoticeCenter/></QueryClientProvider>);
  await screen.findByText("Member A private reminder");
  f.owner="member-b";
  ui.rerender(<QueryClientProvider client={client}><AccountNoticeCenter/></QueryClientProvider>);
  expect(screen.queryByText("Member A private reminder")).toBeNull();
  await screen.findByText("No notifications on this page.");
  await waitFor(()=>expect(f.reads).toHaveBeenCalledWith("member-b",false));
});

it.each(["//external.invalid", "/\t/external.invalid", "/\n/external.invalid", "/\\external.invalid", "https://external.invalid", "/\r/external.invalid"])("does not render unsafe notification links: %j",async(href)=>{
  f.href=href;
  render(<QueryClientProvider client={new QueryClient()}><AccountNoticeCenter/></QueryClientProvider>);
  await screen.findByText("Member A private reminder");
  expect(screen.queryByRole("link",{name:"View"})).toBeNull();
});
it("keeps valid internal notification links",async()=>{
  f.href="/account?tab=notifications#notice";
  render(<QueryClientProvider client={new QueryClient()}><AccountNoticeCenter/></QueryClientProvider>);
  expect((await screen.findByRole("link",{name:"View"})).getAttribute("href")).toBe(f.href);
});
