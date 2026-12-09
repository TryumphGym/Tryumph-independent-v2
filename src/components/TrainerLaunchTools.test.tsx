// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {TrainerStoreManager} from "./TrainerLaunchTools";
const f=vi.hoisted(()=>({owner:"first",read:vi.fn(),write:vi.fn()}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.owner}));
vi.mock("sonner",()=>({toast:{error:vi.fn()}}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>{
 let owner="",record:unknown;const b={select:()=>b,eq:(key:string,value:string)=>{if(key==="trainer_id")owner=value;return b;},order:()=>b,abortSignal:()=>f.read(owner),insert:(value:unknown)=>{record=value;return b;},single:()=>f.write(record)};return b;
}}}));
const fixture={id:"item",trainer_id:"first",title:"Fixture listing",description:"",price_cents:0,external_url:"https://seller.example/item",image_url:null,item_type:"product",published:false};
beforeEach(()=>{f.owner="first";f.read.mockReset().mockResolvedValue({data:[],error:null});f.write.mockReset().mockResolvedValue({data:{id:"item"},error:null});});
afterEach(cleanup);
function setup(){const client=new QueryClient();const view=()=> <QueryClientProvider client={client}><TrainerStoreManager/></QueryClientProvider>;return {view,ui:render(view())};}
it("distinguishes unavailable listings and keeps old account listings out of the next account",async()=>{
 f.read.mockResolvedValueOnce({error:new Error("offline")}).mockResolvedValueOnce({data:[fixture],error:null}).mockResolvedValueOnce({data:[],error:null});
 const {ui,view}=setup();
 expect(await screen.findByRole("alert")).toHaveTextContent("Store listings unavailable");
 expect(screen.queryByText("No store listings yet.")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Retry listings"}));
 expect(await screen.findByText("Fixture listing")).toBeInTheDocument();
 f.owner="second";ui.rerender(view());
 expect(screen.queryByText("Fixture listing")).not.toBeInTheDocument();
 expect(await screen.findByText("No store listings yet.")).toBeInTheDocument();
});
it("supports an explicit unpublished draft without creating a payment or publishing a listing",async()=>{
 setup();
 fireEvent.change(await screen.findByLabelText("Product name"),{target:{value:"Resistance band"}});
 fireEvent.change(screen.getByLabelText("External purchase link"),{target:{value:"https://seller.example/band"}});
 fireEvent.click(screen.getByRole("button",{name:"Save draft"}));
 expect(await screen.findByText("Draft listing saved.")).toBeInTheDocument();
 expect(f.write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({trainer_id:"first",title:"Resistance band",published:false}));
});

it("explains a listing hold and disables republishing and removal without writing anything",async()=>{
 f.read.mockResolvedValue({data:[{...fixture,moderation_held:true}],error:null});
 setup();
 expect(await screen.findByText(/Held for safety review/)).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Publish",exact:true})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Remove",exact:true})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Edit",exact:true})).toBeEnabled();
 expect(f.write).not.toHaveBeenCalled();
});
