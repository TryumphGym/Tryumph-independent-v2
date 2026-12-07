// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import type { ReactNode } from "react";
const f=vi.hoisted(()=>({range:vi.fn(),eq:vi.fn(),order:vi.fn(),failure:false}));
vi.mock("@tanstack/react-router",()=>({Link:({children,to,search}:{children:ReactNode;to:string;search?:Record<string,string>})=><a href={to+(search?"?"+new URLSearchParams(search):"")}>{children}</a>}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>{
 let owner="",start=0,end=0;
 const q={
  select:()=>q,eq:(field:string,value:string)=>{f.eq(field,value);if(field==="user_id")owner=value;return q;},
  order:(field:string)=>{f.order(field);return q;},
  range:(from:number,to:number)=>{f.range(from,to);start=from;end=to;return q;},
  abortSignal:async()=>({error:f.failure?new Error("offline"):null,data:Array.from({length:Math.max(0,Math.min(end+1,owner==="a"?14:1)-start)},(_,i)=>({id:owner+"-"+(start+i),title:owner+" workout "+(start+i),minutes:20,category:"Strength",level:"Beginner"}))}),
 };
 return q;
}}}));
import {TrainerPublicWorkouts} from "./TrainerPublicWorkouts";
afterEach(()=>{cleanup();vi.clearAllMocks();f.failure=false;});
it("paginates only approved public trainer workouts and resets when trainer changes",async()=>{
 const client=new QueryClient();
 const view=render(<QueryClientProvider client={client}><TrainerPublicWorkouts trainerId="a"/></QueryClientProvider>);
 await screen.findByText("a workout 0");
 expect(screen.getAllByRole("link",{name:"View workout"})).toHaveLength(12);
 expect(f.eq).toHaveBeenCalledWith("review_status","approved");
 expect(f.eq).toHaveBeenCalledWith("access_scope","public");
 expect(f.order).toHaveBeenCalledWith("id");
 expect(f.range).toHaveBeenCalledWith(0,12);
 fireEvent.click(screen.getByRole("button",{name:"Next workouts"}));
 await screen.findByText("a workout 12");
 expect(f.range).toHaveBeenCalledWith(12,24);
 expect(screen.getAllByRole("link",{name:"View workout"})).toHaveLength(2);
 view.rerender(<QueryClientProvider client={client}><TrainerPublicWorkouts trainerId="b"/></QueryClientProvider>);
 expect(screen.queryByText("a workout 12")).toBeNull();
 await screen.findByText("b workout 0");
 expect(f.range).toHaveBeenLastCalledWith(0,12);
 expect(screen.queryByRole("button",{name:"Next workouts"})).toBeNull();
});
it("recovers after a failed workout catalog request",async()=>{
 f.failure=true;
 render(<QueryClientProvider client={new QueryClient()}><TrainerPublicWorkouts trainerId="a"/></QueryClientProvider>);
 await screen.findByRole("alert");
 f.failure=false;
 fireEvent.click(screen.getByRole("button",{name:"Retry workouts"}));
 await screen.findByText("a workout 0");
 await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
});
