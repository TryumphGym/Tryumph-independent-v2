// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {PrivatePhotoSharing,CoachSharedPhotos} from "./PrivatePhotoSharing";
const api=vi.hoisted(()=>({grants:vi.fn(),change:vi.fn(),list:vi.fn(),read:vi.fn(),report:vi.fn(),getUser:vi.fn()}));
vi.mock("@/lib/member-progress-photos.functions",()=>({listProgressPhotoGrants:api.grants,setProgressPhotoGrant:api.change,listCoachProgressPhotos:api.list,readCoachProgressPhoto:api.read,reportCoachProgressPhoto:api.report}));
vi.mock("@/lib/community",()=>({useUserId:()=>"coach"}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{auth:{getUser:api.getUser}}}));
const photo={id:"a1760000-0000-4000-8000-000000000004",takenOn:"2026-12-05",angle:"front"} as const;
const grant={trainer_id:"coach",trainer_name:"Fixture trainer",shared:true};
beforeEach(()=>{
 api.grants.mockReset();
 api.change.mockReset().mockResolvedValue(true);
 api.list.mockReset();
 api.read.mockReset();
 api.report.mockReset().mockResolvedValue(undefined);
 api.getUser.mockReset().mockResolvedValue({data:{user:{id:"coach"}},error:null});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it("allows existing photo access to be withdrawn while new sharing is closed",async()=>{
 api.grants.mockResolvedValueOnce({enabled:false,grants:[grant,{...grant,trainer_id:"other",trainer_name:"Other trainer",shared:false}]}).mockResolvedValue({enabled:false,grants:[{...grant,shared:false}]});
 const client=new QueryClient();
 render(<QueryClientProvider client={client}><PrivatePhotoSharing owner="member" photo={photo}/></QueryClientProvider>);
 const shared=await screen.findByRole("checkbox",{name:"Share with Fixture trainer"});
 expect(shared).toBeChecked();
 expect(screen.getByRole("checkbox",{name:"Share with Other trainer"})).toBeDisabled();
 fireEvent.click(shared);
 await screen.findByText(/Existing permissions can still be withdrawn/);
 expect(api.change).toHaveBeenCalledExactlyOnceWith({data:{owner:"member",...photo,trainer:"coach",share:false}});
});
it("does not share when the member declines explicit confirmation",async()=>{
 api.grants.mockResolvedValue({enabled:true,grants:[{...grant,shared:false}]});
 vi.spyOn(window,"confirm").mockReturnValue(false);
 const client=new QueryClient();
 render(<QueryClientProvider client={client}><PrivatePhotoSharing owner="member" photo={photo}/></QueryClientProvider>);
 fireEvent.click(await screen.findByRole("checkbox",{name:"Share with Fixture trainer"}));
 expect(api.change).not.toHaveBeenCalled();
});
it("reports by reference and clears the authorized photo on trainer identity change",async()=>{
 api.list.mockResolvedValue({enabled:true,photos:[photo]});
 api.read.mockResolvedValue("QUJD");
 const client=new QueryClient();
 const wrap=(trainer:string)=><QueryClientProvider client={client}><CoachSharedPhotos trainer={trainer} member="member"/></QueryClientProvider>;
 const view=render(wrap("coach"));
 const details=screen.getByText("Member-shared progress photos").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 fireEvent.click(await screen.findByRole("button",{name:/View 2026-12-05/}));
 expect(await screen.findByRole("img",{name:"Member-shared progress photo"})).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Report shared photo"}));
 expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
 fireEvent.change(screen.getByRole("combobox",{name:"Why are you reporting this?"}),{target:{value:"harassment"}});
 fireEvent.click(screen.getByRole("button",{name:"Submit report"}));
 await waitFor(()=>expect(api.report).toHaveBeenCalledExactlyOnceWith({
  data:{trainer:"coach",member:"member",...photo,reason:"harassment"},
 }));
 view.rerender(wrap("other"));
 expect(screen.queryByRole("img")).not.toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Report shared photo"})).not.toBeInTheDocument();
});
