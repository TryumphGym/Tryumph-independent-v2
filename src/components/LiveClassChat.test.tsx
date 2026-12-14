// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {LiveClassChat} from "./LiveClassChat";
const api=vi.hoisted(()=>({read:vi.fn(),send:vi.fn(),moderate:vi.fn(),report:vi.fn()}));
vi.mock("@/lib/live-class-chat.functions",()=>({getLiveClassChat:api.read,sendLiveClassChat:api.send,moderateLiveClassChat:api.moderate,reportLiveClassChat:api.report}));
const data={isHost:false,paused:false,canSend:true,messages:[]};
const message={id:"fixture",name:"Trainer",text:"Synthetic question",mine:false,sentAt:"2026-12-01"};
beforeEach(()=>{api.read.mockReset().mockResolvedValue(data);api.send.mockReset();api.moderate.mockReset();api.report.mockReset();});
afterEach(cleanup);
function open(value=true){const el=screen.getByText("Class text chat").closest("details")!;el.open=value;fireEvent(el,new Event("toggle"));}
function view(userId="member",session="session"){return <LiveClassChat userId={userId} session={session}/>;}
function setup(){const client=new QueryClient();const wrap=(userId="member",session="session")=><QueryClientProvider client={client}>{view(userId,session)}</QueryClientProvider>;const ui=render(wrap());open();return {ui,wrap};}
it("retries an authorization error and distinguishes it from empty chat",async()=>{
 api.read.mockRejectedValueOnce(new Error("offline"));
 setup();
 expect(await screen.findByRole("alert")).toHaveTextContent("Classroom access could not be confirmed");
 expect(screen.queryByRole("button",{name:"Send message"})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Retry chat"}));
 expect(await screen.findByText("No class messages yet.")).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Send message"})).toBeDisabled();
});
it("reuses the same message identity after a lost response and a close/reopen",async()=>{
 api.send.mockRejectedValueOnce(new Error("lost response")).mockResolvedValueOnce(true);
 setup();
 const fill=async()=>{fireEvent.change(await screen.findByLabelText("Class message"),{target:{value:"Question"}});fireEvent.click(screen.getByRole("button",{name:"Send message"}));};
 await fill();
 expect(await screen.findByText("Could not update classroom chat. Try again.")).toBeInTheDocument();
 open(false);open(true);
 await fill();
 await waitFor(()=>expect(api.send).toHaveBeenCalledTimes(2));
 expect(api.send.mock.calls[0]![0]).toEqual(api.send.mock.calls[1]![0]);
});
it("clears old messages on an identity change and never offers member moderation",async()=>{
 api.read.mockResolvedValueOnce({...data,messages:[message]});
 const {ui,wrap}=setup();
 expect(await screen.findByText("Synthetic question")).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Hide message"})).not.toBeInTheDocument();
 ui.rerender(wrap("other"));
 expect(screen.queryByText("Synthetic question")).not.toBeInTheDocument();
 open();
 expect(await screen.findByText("No class messages yet.")).toBeInTheDocument();
});
it("locks report fields and suppresses a duplicate report until the first submission completes",async()=>{
 api.read.mockResolvedValue({...data,messages:[message]});
 let finish!:(value:unknown)=>void;
 api.report.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 setup();
 fireEvent.click(await screen.findByRole("button",{name:"Report message"}));
 fireEvent.change(screen.getByLabelText("Optional details"),{target:{value:"Synthetic report"}});
 const button=screen.getByRole("button",{name:"Submit report"});
 fireEvent.click(button);fireEvent.click(button);
 expect(api.report).toHaveBeenCalledTimes(1);
 expect(screen.getByLabelText("Reason")).toBeDisabled();
 expect(screen.getByLabelText("Optional details")).toBeDisabled();
 await act(async()=>finish(true));
 expect(await screen.findByText("Report sent to the safety team.")).toBeInTheDocument();
});

it("lets the host mute active participants and shows the restricted member an accurate status", async () => {
  const participant = { id: "22222222-2222-4222-8222-222222222222", name: "Member fixture" };
  const session = "33333333-3333-4333-8333-333333333333";
  api.read.mockResolvedValue({ ...data, isHost: true, mutedParticipants: [] });
  api.moderate.mockImplementation(async () => {
    api.read.mockResolvedValue({ ...data, isHost: true, mutedParticipants: [participant.id] });
    return true;
  });
  const client = new QueryClient();
  const view = (userId: string) => (
    <QueryClientProvider client={client}>
      <LiveClassChat userId={userId} session={session} participants={[participant]} />
    </QueryClientProvider>
  );
  const ui = render(view("host"));
  open();
  const section = await screen.findByText("Manage participant text chat");
  section.closest("details")!.open = true;
  fireEvent.click(screen.getByRole("button", { name: "Mute text chat for Member fixture" }));
  expect(api.moderate).toHaveBeenCalledWith({ data: {
    session, action: "mute", participant: participant.id, value: true,
  } });
  expect(await screen.findByRole("button", { name: "Unmute text chat for Member fixture" })).toBeInTheDocument();
  api.read.mockResolvedValue({ ...data, canSend: false, muted: true });
  ui.rerender(view("member"));
  open();
  expect(await screen.findByText("The trainer muted your text chat for this class.")).toBeInTheDocument();
  expect(screen.queryByText("Manage participant text chat")).not.toBeInTheDocument();
});
