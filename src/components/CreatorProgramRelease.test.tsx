// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {CreatorProgramRelease} from "./CreatorProgramRelease";
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc}}));
afterEach(()=>{cleanup();rpc.mockReset();});
const props={owner:"owner-a",program:"program-a",edition:"edition-a",published:false,blocked:false};
function expand(){
 const details=screen.getByText("Schedule approved program release").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
}
it("loads only when opened, saves the exact edition and offers cancellation for a scheduled release",async()=>{
 const when=new Date(Date.now()+86400000);
 const local=new Date(when.getTime()-when.getTimezoneOffset()*60000).toISOString().slice(0,16);
 rpc.mockResolvedValueOnce({data:[],error:null});
 rpc.mockResolvedValueOnce({data:null,error:null});
 rpc.mockResolvedValueOnce({data:[{edition_id:props.edition,scheduled_at:when.toISOString(),state:"scheduled"}],error:null});
 rpc.mockResolvedValueOnce({data:null,error:null});
 rpc.mockResolvedValueOnce({data:[{edition_id:props.edition,scheduled_at:when.toISOString(),state:"cancelled"}],error:null});
 render(<CreatorProgramRelease {...props}/>);
 expect(rpc).not.toHaveBeenCalled();
 expand();
 await screen.findByText("No release scheduled.");
 fireEvent.change(screen.getByLabelText("Scheduled release time (local)"),{target:{value:local}});
 fireEvent.click(screen.getByRole("button",{name:"Save scheduled release"}));
 await screen.findByRole("button",{name:"Cancel scheduled release"});
 expect(rpc).toHaveBeenCalledWith("set_creator_program_release",{p_owner:props.owner,p_program:props.program,p_edition:props.edition,p_at:new Date(local).toISOString()});
 fireEvent.click(screen.getByRole("button",{name:"Cancel scheduled release"}));
 await waitFor(()=>expect(screen.getByText(/Latest release:.*cancelled/)).toBeInTheDocument());
 expect(rpc).toHaveBeenCalledWith("set_creator_program_release",{p_owner:props.owner,p_program:props.program,p_edition:props.edition,p_at:null,p_expected_at:when.toISOString()});
});
it("does not allow scheduled publication of already published or blocked programs",async()=>{
 rpc.mockResolvedValue({data:[],error:null});
 render(<CreatorProgramRelease {...props} published/>);
 expand();await screen.findByText(/Unpublish the approved edition first/);
 expect(screen.getByRole("button",{name:"Save scheduled release"})).toBeDisabled();
 expect(screen.getByLabelText("Scheduled release time (local)")).toBeDisabled();
});

it("requires a fresh read after an unconfirmed change and does not cancel a schedule for a different edition", async () => {
  const when = new Date(Date.now() + 86400000);
  const local = new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  rpc.mockResolvedValueOnce({ data: [], error: null });
  rpc.mockResolvedValueOnce({ data: null, error: new Error("response lost") });
  rpc.mockResolvedValueOnce({
    data: [{ edition_id: "edition-b", scheduled_at: when.toISOString(), state: "scheduled" }],
    error: null,
  });
  render(<CreatorProgramRelease {...props} />);
  expand();
  await screen.findByText("No release scheduled.");
  fireEvent.change(screen.getByLabelText("Scheduled release time (local)"), { target: { value: local } });
  fireEvent.click(screen.getByRole("button", { name: "Save scheduled release" }));
  await screen.findByText(/Could not confirm the schedule change/);
  expect(screen.getByRole("button", { name: "Save scheduled release" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Refresh release status" }));
  await screen.findByText(/Latest release:.*scheduled/);
  expect(screen.queryByRole("button", { name: "Cancel scheduled release" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Scheduled release time (local)")).toHaveValue(local);
});
