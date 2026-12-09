// @vitest-environment node
import {beforeEach,expect,it,vi} from "vitest";
import {ParticipantInfo_State,TrackSource} from "livekit-server-sdk";
import {setClassroomCameraPermission} from "./classroom-camera.server";
const f=vi.hoisted(()=>({enabled:false,qa:false,authorize:vi.fn(),get:vi.fn(),update:vi.fn(),service:vi.fn()}));
vi.mock("./runtime-env.server",()=>({runtimeEnv:(name:string)=>name==="LIVE_CLASS_MEMBER_CAMERAS_ENABLED"&&f.enabled?"true":undefined}));
vi.mock("./qa-livekit.server",()=>({usesQaLiveKitIsolation:()=>f.qa}));
vi.mock("./live-access.server",()=>({authorizeLiveRoom:f.authorize}));
vi.mock("./attendance.server",()=>({roomService:f.service}));
const session="a1990000-0000-4000-8000-000000000010",trainer="a1990000-0000-4000-8000-000000000001",member="a1990000-0000-4000-8000-000000000002";
beforeEach(()=>{
 vi.clearAllMocks();f.enabled=false;f.qa=false;
 f.authorize.mockReset().mockResolvedValue({isHost:true,isPrivate:false,waiting:false});
 f.get.mockReset().mockImplementation(async(_room:string,identity:string)=>({identity,state:ParticipantInfo_State.ACTIVE,permission:{canSubscribe:true}}));
 f.update.mockReset().mockResolvedValue({});
 f.service.mockReturnValue({getParticipant:f.get,updateParticipant:f.update});
});
it("denies disabled gates and isolated QA before provider contact",async()=>{
 await expect(setClassroomCameraPermission(trainer,session,member,true)).rejects.toThrow(/unavailable/);
 f.enabled=true;f.qa=true;
 await expect(setClassroomCameraPermission(trainer,session,member,true)).rejects.toThrow(/unavailable/);
 expect(f.authorize).not.toHaveBeenCalled();expect(f.service).not.toHaveBeenCalled();
});
it("authorizes the connected host and grants only camera publication, then revokes it",async()=>{
 f.enabled=true;
 expect(await setClassroomCameraPermission(trainer,session,member,true)).toEqual({allowed:true});
 expect(f.authorize).toHaveBeenCalledWith(trainer,"live-"+session);
 expect(f.update).toHaveBeenLastCalledWith("live-"+session,member,{permission:{canSubscribe:true,canPublish:true,canPublishData:false,canPublishSources:[TrackSource.CAMERA]}});
 expect(await setClassroomCameraPermission(trainer,session,member,false)).toEqual({allowed:false});
 expect(f.update).toHaveBeenLastCalledWith("live-"+session,member,{permission:{canSubscribe:true,canPublish:false,canPublishData:false,canPublishSources:[]}});
});
it("denies a non-host, a waiting participant and a mismatched identity without changing provider grants",async()=>{
 f.enabled=true;f.authorize.mockResolvedValueOnce({isHost:false,isPrivate:false,waiting:false});
 await expect(setClassroomCameraPermission(trainer,session,member,true)).rejects.toThrow(/active class trainer/);
 f.get.mockImplementationOnce(async()=>({identity:trainer,state:ParticipantInfo_State.ACTIVE,permission:{canSubscribe:true}})).mockImplementationOnce(async()=>({identity:member,state:ParticipantInfo_State.ACTIVE,permission:{canSubscribe:false}}));
 await expect(setClassroomCameraPermission(trainer,session,member,true)).rejects.toThrow(/unavailable/);
 f.get.mockImplementationOnce(async()=>({identity:trainer,state:ParticipantInfo_State.ACTIVE,permission:{canSubscribe:true}})).mockImplementationOnce(async()=>({identity:"another",state:ParticipantInfo_State.ACTIVE,permission:{canSubscribe:true}}));
 await expect(setClassroomCameraPermission(trainer,session,member,true)).rejects.toThrow(/unavailable/);
 expect(f.update).not.toHaveBeenCalled();
});
