// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import LiveRoom from "./LiveRoom";
const f=vi.hoisted(()=>({owner:"member" as string|null,token:vi.fn(),start:vi.fn(),connect:vi.fn(),disconnect:vi.fn(),rooms:[] as {handlers:Map<string,(...args:unknown[])=>void>}[]}));
vi.mock("@/lib/store",()=>({useStore:()=>({s:{accountId:f.owner,name:"Fixture member"}})}));
vi.mock("@/lib/livekit.functions",()=>({getLiveKitToken:f.token,setLiveMemberCameraPermission:vi.fn()}));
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
 expect(screen.getByRole("status")).toHaveTextContent("Reconnecting to the room");
 expect(screen.queryByText("● LIVE")).not.toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Camera off"})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Leave room"})).toBeEnabled();
 act(()=>handlers.get("reconnected")!());
 expect(screen.getByText("Water break connection 2")).toBeInTheDocument();
 act(()=>handlers.get("signalReconnecting")!());
 expect(screen.queryByText(/Water break connection/)).not.toBeInTheDocument();
 expect(screen.getByRole("status")).toHaveTextContent("Reconnecting to the room");
 expect(screen.queryByText("● LIVE")).not.toBeInTheDocument();
 expect(f.connect).toHaveBeenCalledOnce();
 for (const prefix of ["oneonone-","qa-attendance-"]) {
  ui.rerender(<LiveRoom {...props} roomId={props.roomId.replace("live-",prefix)}/>);
  expect(await screen.findByText("● LIVE")).toBeInTheDocument();
  expect(screen.queryByText(/Water break connection/)).not.toBeInTheDocument();
 }
});

it("keeps the member camera opt-in after permission is granted and never enables a member microphone",async()=>{
 f.token.mockResolvedValue({token:"fixture",url:"wss://fixture.invalid",isHost:false,isPrivate:false,waiting:false,classroomChat:false,classroomCameras:true,hostIdentity:"trainer"});
 render(<LiveRoom {...props}/>);
 await screen.findByText("● LIVE");
 const room=f.rooms[0] as unknown as {localParticipant:{permissions:{canPublish:boolean;canSubscribe:boolean};setCameraEnabled:ReturnType<typeof vi.fn>;setMicrophoneEnabled:ReturnType<typeof vi.fn>};handlers:Map<string,(...args:unknown[])=>void>};
 expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled();
 expect(screen.getByRole("button",{name:"Camera off"})).toBeDisabled();
 room.localParticipant.permissions.canPublish=true;
 act(()=>room.handlers.get("permissions")!());
 expect(screen.getByRole("button",{name:"Camera off"})).toBeEnabled();
 expect(screen.getByRole("button",{name:"Mic off"})).toBeDisabled();
 expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Camera off"}));
 await screen.findByRole("button",{name:"Camera on"});
 expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
 expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
 room.localParticipant.permissions.canPublish=false;
 act(()=>room.handlers.get("permissions")!());
 expect(screen.getByRole("button",{name:"Camera off"})).toBeDisabled();
 expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(false);
});
it("places optional member video in a separate gallery and never attaches member audio",async()=>{
 f.token.mockResolvedValue({token:"fixture",url:"wss://fixture.invalid",isHost:false,isPrivate:false,waiting:false,classroomChat:false,classroomCameras:true,hostIdentity:"trainer"});
 const ui=render(<LiveRoom {...props}/>);await screen.findByText("● LIVE");
 const handlers=f.rooms[0]!.handlers;
 const trainer=document.createElement("video"),member=document.createElement("video"),audio=document.createElement("audio");
 const track=(kind:string,element:HTMLMediaElement)=>({kind,attach:()=>element,detach:vi.fn()});
 act(()=>{
  handlers.get("subscribed")!(track("video",trainer),{}, {identity:"trainer",name:"Trainer"});
  handlers.get("subscribed")!(track("video",member),{}, {identity:"member-two",name:"Second member"});
  handlers.get("subscribed")!(track("audio",audio),{}, {identity:"member-two",name:"Second member"});
 });
 expect(trainer.isConnected).toBe(true);
 expect(screen.getByLabelText("Optional member cameras")).toContainElement(member);
 expect(screen.getByLabelText("Optional member cameras")).not.toContainElement(trainer);
 expect(ui.container.querySelectorAll("audio")).toHaveLength(0);
});

it("requires an account before requesting a token and binds the retry to that account",async()=>{
 f.owner=null;
 const view=render(<LiveRoom {...props}/>);
 expect(screen.getByRole("link",{name:"Sign in to join the room"})).toHaveAttribute("href","/account");
 expect(f.token).not.toHaveBeenCalled();
 f.owner="second-member";
 view.rerender(<LiveRoom {...props}/>);
 await screen.findByText("● LIVE");
 expect(f.token).toHaveBeenCalledOnce();
 expect(f.token).toHaveBeenCalledWith({data:{owner:"second-member",room:props.roomId,name:"Fixture member"}});
});
