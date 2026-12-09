import {expect,it} from "vitest";
import {assertClassroomCameraPermission,type ClassroomCameraContext} from "./classroom-camera-policy";
const context:ClassroomCameraContext={actor:"trainer",target:"member",host:"trainer",enabled:true,group:true,hostPresent:{identity:"trainer",active:true,canSubscribe:true},targetPresent:{identity:"member",active:true,canSubscribe:true}};
it("permits only a present authorized host and active subscribed member",()=>{
 expect(()=>assertClassroomCameraPermission(context)).not.toThrow();
 for(const change of [{enabled:false},{group:false},{host:"different"},{target:"trainer"},{hostPresent:null},{targetPresent:null},{targetPresent:{identity:"other",active:true,canSubscribe:true}},{hostPresent:{identity:"trainer",active:false,canSubscribe:true}},{targetPresent:{identity:"member",active:true,canSubscribe:false}}]){
  expect(()=>assertClassroomCameraPermission({...context,...change})).toThrow("Classroom camera permission unavailable");
 }
});
