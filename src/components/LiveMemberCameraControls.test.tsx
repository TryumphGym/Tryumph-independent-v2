// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {LiveMemberCameraControls} from "./LiveMemberCameraControls";
const {change}=vi.hoisted(()=>({change:vi.fn()}));
vi.mock("@/lib/livekit.functions",()=>({setLiveMemberCameraPermission:change}));
afterEach(()=>{cleanup();change.mockReset();});
const member={id:"a1990000-0000-4000-8000-000000000002",name:"Fixture member"};
it("requires a connected member selection and never treats provider failure as successful",async()=>{
 change.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({allowed:true});
 const ui=render(<LiveMemberCameraControls session="class-fixture" participants={[member]}/>);
 expect(screen.getByRole("button",{name:"Allow camera"})).toBeDisabled();
 fireEvent.change(screen.getByLabelText("Class member"),{target:{value:member.id}});
 fireEvent.click(screen.getByRole("button",{name:"Allow camera"}));
 expect(await screen.findByText(/Could not confirm camera permission/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Allow camera"}));
 expect(await screen.findByText(/The member must choose/)).toBeInTheDocument();
 expect(change).toHaveBeenLastCalledWith({data:{session:"class-fixture",target:member.id,allow:true}});
 ui.rerender(<LiveMemberCameraControls session="class-fixture" participants={[]}/>);
 expect(screen.getByText("No connected members to manage.")).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Allow camera"})).toBeNull();
});
