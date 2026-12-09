// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { CreatorContentSchedule } from "./CreatorContentSchedule";
const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:mock}));
vi.mock("@tanstack/react-router",()=>({Link:({children,search}:{children:ReactNode;search:unknown})=><a data-destination={JSON.stringify(search)}>{children}</a>}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
it("filters all four schedule sources, changes month and isolates the next trainer",async()=>{
 mock.rpc.mockImplementation((_name:string,args:{p_owner:string;p_from:string})=>({
  abortSignal:async()=>({error:null,data:args.p_owner==="trainer-a"?[
   {kind:"live",item_id:"1",title:"Synthetic live",scheduled_for:args.p_from,state:"scheduled"},
   {kind:"workout_release",item_id:"2",title:"Synthetic release",scheduled_for:args.p_from,state:"pending"},
   {kind:"trybe_post",item_id:"3",title:"Synthetic post",scheduled_for:args.p_from,state:"scheduled"},
   {kind:"program_release",item_id:"4",title:"Synthetic program release",scheduled_for:args.p_from,state:"scheduled"},
  ]:[]}),
 }));
 const client=new QueryClient();
 const view=(owner:string)=><QueryClientProvider client={client}><CreatorContentSchedule owner={owner}/></QueryClientProvider>;
 const r=render(view("trainer-a"));
 try{
  await screen.findByText("Synthetic live");
  expect(screen.getByText("Synthetic release")).toBeInTheDocument();
  expect(screen.getByText("Synthetic post")).toBeInTheDocument();
  expect(screen.getByText("Synthetic program release")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Content type"),{target:{value:"program_release"}});
  expect(screen.getByText("Synthetic program release")).toBeInTheDocument();
  expect(screen.getByText("Manage in Studio")).toHaveAttribute("data-destination",JSON.stringify({section:"programs",view:"builder"}));
  fireEvent.change(screen.getByLabelText("Content type"),{target:{value:"workout_release"}});
  expect(screen.queryByText("Synthetic live")).toBeNull();
  expect(screen.getByText("Synthetic release")).toBeInTheDocument();
  const first=mock.rpc.mock.calls[0]![1].p_from;
  fireEvent.click(screen.getByRole("button",{name:"Next month"}));
  await waitFor(()=>expect(mock.rpc.mock.calls.at(-1)?.[1].p_from).not.toBe(first));
  fireEvent.click(screen.getByRole("button",{name:"Current month"}));
  await waitFor(()=>expect(mock.rpc.mock.calls.at(-1)?.[1].p_from).toBe(first));
  r.rerender(view("trainer-b"));
  expect(screen.queryByText("Synthetic release")).toBeNull();
  expect(screen.getByLabelText("Content type")).toHaveValue("all");
  await screen.findByText("No scheduled content in this month.");
 }finally{r.unmount();client.clear();}
});
