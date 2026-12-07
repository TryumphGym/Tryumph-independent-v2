// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {TrainerWorkoutEditor} from "./TrainerWorkoutEditor";
const f=vi.hoisted(()=>({owner:"trainer-a",auth:vi.fn(),read:vi.fn(),write:vi.fn(),predicates:[] as [string,unknown][]}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.owner}));
vi.mock("./PrivateVideoPreview",()=>({PrivateVideoPreview:()=>null}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{
 auth:{getUser:()=>f.auth()},
 from:()=>{
  let patch:unknown;
  const b={select:()=>b,eq:(k:string,v:unknown)=>{f.predicates.push([k,v]);return b;},is:()=>b,contains:()=>b,containedBy:()=>b,update:(p:unknown)=>{patch=p;return b;},single:()=>f.read(),then:(resolve:(x:unknown)=>unknown)=>Promise.resolve(f.write(patch)).then(resolve)};
  return b;
 },
}}));
const initial={id:"workout",user_id:"trainer-a",title:"Reviewed workout",description:"Fixture description",minutes:20,category:"Strength",level:"Beginner",equipment:"No equipment",required_equipment:[],optional_equipment:[],pregnancy_safe:false,spotify_url:null,registration_required:false,breaks:[180],review_status:"approved"};
beforeEach(()=>{f.owner="trainer-a";f.auth.mockReset().mockImplementation(async()=>({data:{user:{id:f.owner}},error:null}));f.read.mockReset().mockResolvedValue({data:initial,error:null});f.write.mockReset().mockResolvedValue({data:[{id:"workout",review_status:"pending"}],error:null});f.predicates.length=0;});
afterEach(cleanup);
async function edit(onSaved?:()=>void){const r=render(<TrainerWorkoutEditor id="workout" {...(onSaved?{onSaved}:{})}/>);fireEvent.click(screen.getByRole("button",{name:"Edit workout"}));await screen.findByDisplayValue("Reviewed workout");return r;}
it("saves edited metadata against owner and previous reviewed values, with a refresh callback",async()=>{
 const refresh=vi.fn();await edit(refresh);
 fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Edited workout"}});
 fireEvent.click(screen.getByRole("button",{name:"Submit changes"}));
 await screen.findByText("Changes saved and pending independent review.");
 expect(f.write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({title:"Edited workout",breaks:[180],minutes:20}));
 expect(f.predicates).toContainEqual(["user_id","trainer-a"]);
 expect(f.predicates).toContainEqual(["title","Reviewed workout"]);
 expect(f.predicates).toContainEqual(["review_status","approved"]);
 expect(refresh).toHaveBeenCalledOnce();
});
it("blocks invalid durations and refuses a concurrent edit conflict",async()=>{
 await edit();
 fireEvent.change(screen.getByLabelText("Duration (minutes)"),{target:{value:"0"}});
 fireEvent.click(screen.getByRole("button",{name:"Submit changes"}));
 expect(f.write).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText("Duration (minutes)"),{target:{value:"20"}});
 f.write.mockResolvedValue({data:[],error:null});
 fireEvent.click(screen.getByRole("button",{name:"Submit changes"}));
 await screen.findByText(/Workout changed or could not be saved/);
 expect(screen.getByDisplayValue("Reviewed workout")).toBeInTheDocument();
});
it("clears the edit form on account change and refuses a mismatched authenticated owner",async()=>{
 const r=await edit();
 f.owner="trainer-b";r.rerender(<TrainerWorkoutEditor id="workout"/>);
 expect(screen.queryByDisplayValue("Reviewed workout")).toBeNull();
 f.auth.mockResolvedValue({data:{user:{id:"trainer-a"}},error:null});
 fireEvent.click(screen.getByRole("button",{name:"Edit workout"}));
 await screen.findByText("Sign in again to edit this workout.");
 await waitFor(()=>expect(screen.getByRole("button",{name:"Edit workout"})).toBeEnabled());
 expect(f.read).toHaveBeenCalledTimes(1);
 expect(f.write).not.toHaveBeenCalled();
});
