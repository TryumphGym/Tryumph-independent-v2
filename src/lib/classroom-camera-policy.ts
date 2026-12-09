export type ClassroomPresence={identity:string;active:boolean;canSubscribe:boolean};
export type ClassroomCameraContext={actor:string;target:string;host:string;enabled:boolean;group:boolean;hostPresent:ClassroomPresence|null;targetPresent:ClassroomPresence|null};
/** Permission only: no automatic camera capture, microphone grant, billing or entitlement change. */
export function assertClassroomCameraPermission(c:ClassroomCameraContext){
 if(!c.enabled||!c.group||c.actor!==c.host||c.target===c.actor||
    c.hostPresent?.identity!==c.actor||!c.hostPresent.active||!c.hostPresent.canSubscribe||
    c.targetPresent?.identity!==c.target||!c.targetPresent.active||!c.targetPresent.canSubscribe)
  throw new Error("Classroom camera permission unavailable");
}
