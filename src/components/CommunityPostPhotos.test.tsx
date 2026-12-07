// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AuthorizedPhoto,CommunityPostPhotos} from "./CommunityPostPhotos";
const api=vi.hoisted(()=>({viewer:"member" as string|null,privateRead:vi.fn(),publicRead:vi.fn(),rpc:vi.fn(),availability:vi.fn()}));
vi.mock("@/lib/community",()=>({useUserId:()=>api.viewer}));
vi.mock("@/lib/community-media.functions",()=>({getCommunityPhoto:api.privateRead,getPublicCommunityPhoto:api.publicRead,communityPhotoAvailability:api.availability,prepareCommunityPhoto:vi.fn(),finishCommunityPhoto:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:api.rpc}}));
vi.mock("./ReportContent",()=>({ReportContent:({targetType,targetId,label}:{targetType:string;targetId:string;label:string})=><button data-target={targetType+":"+targetId}>{label}</button>}));
vi.mock("sonner",()=>({toast:{success:vi.fn(),error:vi.fn()}}));
const image=(alt:string)=>({alt,url:"https://fixture.invalid/full",thumbnail:"https://fixture.invalid/thumb"});
beforeEach(()=>{api.viewer="member";api.privateRead.mockReset();api.publicRead.mockReset();api.rpc.mockReset();api.availability.mockReset().mockResolvedValue(false);});
afterEach(cleanup);
it("drops a previously authorized private photo as the identity changes",async()=>{
 api.privateRead.mockResolvedValueOnce(image("Private synthetic image"));
 let finish!:(value:unknown)=>void;
 api.publicRead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const ui=render(<AuthorizedPhoto id="photo"/>);
 expect(await screen.findByRole("img",{name:"Private synthetic image"})).toBeInTheDocument();
 api.viewer=null;ui.rerender(<AuthorizedPhoto id="photo"/>);
 expect(screen.queryByRole("img")).not.toBeInTheDocument();
 await act(async()=>finish(image("Public synthetic image")));
 expect(await screen.findByRole("img",{name:"Public synthetic image"})).toBeInTheDocument();
});
it("rechecks photo authorization instead of reusing a rejected signed URL",async()=>{
 api.privateRead.mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce(image("Recovered image"));
 render(<AuthorizedPhoto id="photo"/>);
 fireEvent.click(await screen.findByRole("button",{name:"Retry photo access"}));
 expect(await screen.findByRole("img",{name:"Recovered image"})).toBeInTheDocument();
 expect(api.privateRead).toHaveBeenCalledTimes(2);
});
it("shows a retryable post-photo listing failure and locks upload while the result is unknown",async()=>{
 api.availability.mockResolvedValue(true);
 api.rpc.mockResolvedValueOnce({error:new Error("offline")}).mockResolvedValueOnce({data:[],error:null});
 render(<CommunityPostPhotos postId="post" canEdit onChange={()=>{}}/>);
 expect(await screen.findByRole("alert")).toHaveTextContent("Post photos unavailable");
 await waitFor(()=>expect(screen.getByLabelText("Add photo")).toBeDisabled());
 fireEvent.click(screen.getByRole("button",{name:"Retry photos"}));
 await waitFor(()=>expect(screen.queryByRole("alert")).not.toBeInTheDocument());
 expect(api.rpc).toHaveBeenCalledWith("read_post_photos",{p_posts:["post"]});
});

it("routes visible photo reports to the existing post safety queue, without offering anonymous or pending reports",async()=>{
 api.privateRead.mockResolvedValue(image("Visible photo"));
 api.rpc.mockResolvedValue({data:[{id:"photo",postId:"post",alt:"Visible photo",status:"approved"}],error:null});
 const view=render(<CommunityPostPhotos postId="post" canEdit={false} onChange={()=>{}}/>);
 expect(await screen.findByRole("button",{name:"Report photo or post"})).toHaveAttribute("data-target","post:post");
 api.viewer=null;api.publicRead.mockResolvedValue(image("Visible photo"));
 view.rerender(<CommunityPostPhotos postId="post" canEdit={false} onChange={()=>{}}/>);
 expect(screen.queryByRole("button",{name:"Report photo or post"})).not.toBeInTheDocument();
 api.viewer="other";api.rpc.mockResolvedValue({data:[{id:"pending",postId:"post",status:"pending",alt:"Pending"}],error:null});
 view.rerender(<CommunityPostPhotos postId="post" canEdit={false} onChange={()=>{}}/>);
 await screen.findByText(/Your post stays private/);
 expect(screen.queryByRole("button",{name:"Report photo or post"})).not.toBeInTheDocument();
});
