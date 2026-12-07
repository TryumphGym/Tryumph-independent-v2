// @vitest-environment jsdom
import { QueryClient,QueryClientProvider } from "@tanstack/react-query";
import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
const fixture=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:fixture.rpc}}));
import { MemberWorkoutPlaybackProgress } from "./MemberWorkoutPlaybackProgress";
afterEach(()=>{cleanup();vi.resetAllMocks();});

it("resumes only on request, saves a private position, and labels completion as self-reported",async()=>{
  let data: {position:number;completed:boolean}|null={position:90,completed:false};
  fixture.rpc.mockImplementation((method:string,args:Record<string,unknown>)=>{
    if(method==="read_member_workout_playback") return {abortSignal:async()=>({data,error:null})};
    if(method==="my_workout_completion_metric_consent")return {abortSignal:async()=>({data:false,error:null})};
    if(method==="clear_member_workout_playback") data=null;
    else data={position:Number(args["p_position"]),completed:Boolean(args["p_completed"])};
    return Promise.resolve({error:null});
  });
  const seek=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <MemberWorkoutPlaybackProgress owner="member-a" videoId="video-a" duration={600} getPosition={()=>123.8} seek={seek} ready />
  </QueryClientProvider>);
  const resume=await screen.findByRole("button",{name:"Resume saved position"});
  expect(seek).not.toHaveBeenCalled();
  fireEvent.click(resume);
  expect(seek).toHaveBeenCalledWith(90);
  fireEvent.click(screen.getByRole("button",{name:"Restart playback"}));
  expect(seek).toHaveBeenCalledWith(0);
  fireEvent.click(screen.getByRole("button",{name:"Save current position"}));
  await screen.findByText("Playback position saved.");
  expect(fixture.rpc).toHaveBeenCalledWith("save_member_workout_playback",{p_owner:"member-a",p_video:"video-a",p_position:123,p_completed:false});
  fireEvent.click(screen.getByRole("button",{name:"Mark workout complete"}));
  await screen.findByText("Workout marked complete by you.");
  expect(fixture.rpc).toHaveBeenCalledWith("save_member_workout_playback",{p_owner:"member-a",p_video:"video-a",p_position:123,p_completed:true});
  expect(screen.getByText(/Completion is self-reported/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Clear saved progress"}));
  await screen.findByText("Saved progress removed.");
  await waitFor(()=>expect(screen.queryByRole("button",{name:"Resume saved position"})).toBeNull());
});


it("clears saved progress without reading an unavailable player and rejects invalid saved positions",async()=>{
  let data: {position:number;completed:boolean}|null={position:30,completed:false};
  fixture.rpc.mockImplementation((method:string)=>{
    if(method==="read_member_workout_playback")return {abortSignal:async()=>({data,error:null})};
    if(method==="clear_member_workout_playback")data=null;
    return Promise.resolve({error:null});
  });
  const getPosition=vi.fn(()=>NaN);
  const client=new QueryClient();
  const view=render(<QueryClientProvider client={client}>
    <MemberWorkoutPlaybackProgress owner="member-a" videoId="video-a" duration={600} getPosition={getPosition} seek={vi.fn()} ready />
  </QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button",{name:"Save current position"}));
  await screen.findByRole("alert");
  expect(fixture.rpc.mock.calls.some(([name])=>name==="save_member_workout_playback")).toBe(false);
  getPosition.mockClear();
  view.rerender(<QueryClientProvider client={client}>
    <MemberWorkoutPlaybackProgress owner="member-a" videoId="video-a" duration={600} getPosition={getPosition} seek={vi.fn()} ready={false} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole("button",{name:"Clear saved progress"}));
  await screen.findByText("Saved progress removed.");
  expect(getPosition).not.toHaveBeenCalled();
  expect(fixture.rpc).toHaveBeenCalledWith("clear_member_workout_playback",{p_owner:"member-a",p_video:"video-a"});
});

it("does not contribute a private completion unless the member explicitly opts in and allows withdrawal",async()=>{
 let shared=false;
 fixture.rpc.mockImplementation((method:string,args:Record<string,unknown>)=>{
  if(method==="read_member_workout_playback")return {abortSignal:async()=>({data:{position:600,completed:true},error:null})};
  if(method==="my_workout_completion_metric_consent")return {abortSignal:async()=>({data:shared,error:null})};
  if(method==="set_workout_completion_metric_consent"){shared=Boolean(args["p_share"]);return Promise.resolve({data:shared,error:null});}
  throw new Error("Unexpected operation "+method);
 });
 render(<QueryClientProvider client={new QueryClient()}><MemberWorkoutPlaybackProgress owner="member-a" videoId="video-a" duration={600} getPosition={()=>600} seek={vi.fn()} ready/></QueryClientProvider>);
 const checkbox=await screen.findByRole("checkbox",{name:"Include this completion in aggregate trainer analytics"});
 expect(checkbox).not.toBeChecked();
 expect(fixture.rpc.mock.calls.some(([name])=>name==="set_workout_completion_metric_consent")).toBe(false);
 fireEvent.click(checkbox);
 await waitFor(()=>expect(checkbox).toBeChecked());
 expect(fixture.rpc).toHaveBeenCalledWith("set_workout_completion_metric_consent",{p_owner:"member-a",p_video:"video-a",p_share:true});
 fireEvent.click(checkbox);
 await waitFor(()=>expect(checkbox).not.toBeChecked());
 expect(fixture.rpc).toHaveBeenCalledWith("set_workout_completion_metric_consent",{p_owner:"member-a",p_video:"video-a",p_share:false});
});
