import {ParticipantInfo_State,TrackSource} from "livekit-server-sdk";
import {authorizeLiveRoom} from "./live-access.server";
import {roomService} from "./attendance.server";
import {usesQaLiveKitIsolation} from "./qa-livekit.server";
import {runtimeEnv} from "./runtime-env.server";
import {assertClassroomCameraPermission} from "./classroom-camera-policy";

export function classroomCamerasEnabled(){
 return !usesQaLiveKitIsolation()&&runtimeEnv("LIVE_CLASS_MEMBER_CAMERAS_ENABLED")==="true";
}
export async function setClassroomCameraPermission(actor:string,session:string,target:string,allow:boolean){
 if(!classroomCamerasEnabled()||actor===target)throw new Error("Classroom camera permission unavailable");
 const room="live-"+session;
 const access=await authorizeLiveRoom(actor,room);
 if(!access.isHost||access.isPrivate||access.waiting)throw new Error("Only the active class trainer can manage cameras");
 const service=roomService();
 const [host,member]=await Promise.all([service.getParticipant(room,actor),service.getParticipant(room,target)]);
 const presence=(p:typeof host)=>({identity:p.identity,active:p.state===ParticipantInfo_State.ACTIVE,canSubscribe:p.permission?.canSubscribe===true});
 assertClassroomCameraPermission({actor,target,host:actor,enabled:classroomCamerasEnabled(),group:!access.isPrivate,hostPresent:presence(host),targetPresent:presence(member)});
 // A camera grant is permission, not consent to turn the camera on.
 // The member must opt in themselves. Microphone/data publishing stay disabled.
 await service.updateParticipant(room,target,{permission:{canSubscribe:true,canPublish:allow,canPublishData:false,canPublishSources:allow?[TrackSource.CAMERA]:[]}});
 return {allowed:allow};
}
