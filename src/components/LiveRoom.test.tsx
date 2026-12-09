// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import LiveRoom from "./LiveRoom";
const f=vi.hoisted(()=>({owner:"member",token:vi.fn(),start:vi.fn(),connect:vi.fn(),disconnect:vi.fn(),rooms:[] as {handlers:Map<string,(...args:unknown[])=>void>}[]}));
vi.mock("@/lib/store",()=>({useStore:()=>({s:{accountId:f.owner,name:"Fixture member"}})}));
vi.mock("@/lib/livekit.functions",()=>({getLiveKitToken:f.token}));
vi.mock("@/lib/recordings.functions",()=>({startClassRecording:f.start}));
vi.mock("./PrivatePaymentGate",()=>({PrivatePaymentGate:()=>null}));
vi.mock("./LiveClassChat",()=>({LiveClassChat:()=>null}));
vi.mock("./LiveWaterBreak",()=>({LiveWaterBreak:({connectionEpoch}:{connectionEpoch:number})=><div>Water break connection {connectionEpoch}</div>}));
vi.mock("sonner",()=>({toast:{error:vi.fn()}}));
vi.mock("livekit-client",()=>({
 RoomEvent:{ParticipantPermissionsChanged:"permissions",Disconnected:"disconnect",Reconnecting:"reconnecting",SignalReconnecting:"signalReconnecting",Reconnected:"reconnected",ParticipantConnected:"join",ParticipantDisconnected:"leave",TrackSubscribed:"subscribed",TrackUnsubscribed:"unsubscribed",LocalTrackPublished:"localPublished",LocalTrackUnpublished:"localUnpublished"},
 Room:class{
  handlers=new Map<string,(...args:unknown[])=>void>();
  remoteParticipants=new Map();
  localParticipant={permissions:{canPublish:false,canSubscribe:true},setCameraEnabled:vi.fn(),setMicrophoneEnabled:vi.fn()};
  constructor(){f.rooms.push(this);}
  on(event:string,cb:(...args:unknown[])=>void){this.handlers.set(event,cb);}
  connect=f.connect;
  disconnect=f.disconnect;
 }
}));
const props={roomId:"live-a24d138b-b927-49ad-a612-9d2830fb5953",title:"Fixture class",hostName:"Trainer",onLeave:vi.fn()};
beforeEach(()=>{f.owner="member";f.rooms.length=0;f.token.mockReset().mockResolvedValue({token:"fixture",url:"wss://fixture.invalid",isHost:false,isPrivate:false,waiting:false,classroomChat:false});f.connect.mockReset().mockResolvedValue(undefined);f.disconnect.mockReset();f.start.mockReset();});
afterEach(cleanup);
it("retries an unsuccessful room connection without showing a false live indicator or starting recording",async()=>{
 f.connect.mockRejectedValueOnce(new Error("offline"));
 render(<LiveRoom {...props}/>);
 expect(await screen.findByRole("alert")).toHaveTextContent("Room connection unavailable");
 expect(screen.queryByText("● LIVE")).not.toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Camera off"})).toBeDisabled();
 fireEvent.click(screen.getByRole("button",{name:"Retry connection"}));
 expect(await screen.findByText("● LIVE")).toBeInTheDocument();
 expect(f.token).toHaveBeenCalledTimes(2);
 expect(f.start).not.toHaveBeenCalled();
});
it("keeps remote audio attached when video arrives, and removes both on account change",async()=>{
 const ui=render(<LiveRoom {...props}/>);
 await screen.findByText("● LIVE");
 const handlers=f.rooms[0]!.handlers;
 const audio=document.createElement("audio"),video=document.createElement("video");
 const a={kind:"audio",attach:()=>audio,detach:vi.fn()},v={kind:"video",attach:()=>video,detach:vi.fn()};
 act(()=>{handlers.get("subscribed")!(a);handlers.get("subscribed")!(v);handlers.get("subscribed")!(a);});
 expect(audio.isConnected).toBe(true);expect(video.isConnected).toBe(true);
 expect(ui.container.querySelectorAll("audio")).toHaveLength(1);
 f.owner="another";ui.rerender(<LiveRoom {...props}/>);
 expect(audio.isConnected).toBe(false);expect(video.isConnected).toBe(false);
 expect(a.detach).toHaveBeenCalledWith(audio);
 expect(v.detach).toHaveBeenCalledWith(video);
 await screen.findByText("● LIVE");
 expect(f.start).not.toHaveBeenCalled();
});
it("labels trainer-only capture and resets controls after a provider disconnect",async()=>{
 render(<LiveRoom {...props}/>);
 await screen.findByText("● LIVE");
 expect(screen.getByText(/Member audio and video are not included/)).toBeInTheDocument();
 act(()=>f.rooms[0]!.handlers.get("disconnect")!());
 expect(screen.getByRole("alert")).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Mic off"})).toBeDisabled();
 expect(screen.queryByText("● LIVE")).not.toBeInTheDocument();
});

it("withholds water-break content on reconnect and excludes private and QA rooms",async()=>{
 const ui=render(<LiveRoom {...props}/>);
 expect(await screen.findByText("Water break connection 1")).toBeInTheDocument();
 const handlers=f.rooms[0]!.handlers;
 act(()=>handlers.get("reconnecting")!());
 expect(screen.queryByText(/Water break connection/)).not.toBeInTheDocument();
 expect(screen.getByText("● LIVE")).toBeInTheDocument();
 act(()=>handlers.get("reconnected")!());
 expect(screen.getByText("Water break connection 2")).toBeInTheDocument();
 act(()=>handlers.get("signalReconnecting")!());
 expect(screen.queryByText(/Water break connection/)).not.toBeInTheDocument();
 expect(screen.getByText("● LIVE")).toBeInTheDocument();
 for (const prefix of ["oneonone-","qa-attendance-"]) {
  ui.rerender(<LiveRoom {...props} roomId={props.roomId.replace("live-",prefix)}/>);
  expect(await screen.findByText("● LIVE")).toBeInTheDocument();
  expect(screen.queryByText(/Water break connection/)).not.toBeInTheDocument();
 }
});
