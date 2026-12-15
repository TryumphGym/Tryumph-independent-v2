import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
export const getLiveKitToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        owner: z.uuid(),
        room: z.string().min(5).max(140),
        name: z.string().max(80).default("Member"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the room again.");
    const { issueLiveRoomToken } = await import("./live-token.server");
    return issueLiveRoomToken(context.userId, data.room, data.name);
  });

export const setLiveMemberCameraPermission=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(z.object({session:z.uuid(),target:z.uuid(),allow:z.boolean()}))
 .handler(async({data,context})=>{
  const {setClassroomCameraPermission}=await import("./classroom-camera.server");
  return setClassroomCameraPermission(context.userId,data.session,data.target,data.allow);
 });
