import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const classScope = z.object({ session: z.uuid() });
const classroomChat = z.object({
  isHost: z.boolean(),
  paused: z.boolean(),
  canSend: z.boolean(),
  muted: z.boolean().default(false),
  mutedParticipants: z.array(z.uuid()).default([]),
  messages: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        text: z.string(),
        sentAt: z.string(),
        mine: z.boolean(),
      }),
    )
    .max(80),
});

export const getLiveClassChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(classScope)
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { classroomChatActor } = await import("./live-class-chat.server");
    const { database, scope } = await classroomChatActor(
      context.userId,
      data.session,
    );
    const result = await database.rpc("read_live_class_chat", scope);
    if (result.error) throw new Error("Classroom chat unavailable");
    return classroomChat.parse(result.data);
  });

export const sendLiveClassChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    classScope.extend({
      id: z.uuid(),
      text: z.string().trim().min(1).max(300),
    }),
  )
  .handler(async ({ context, data }) => {
    const { classroomChatActor } = await import("./live-class-chat.server");
    const { database, scope } = await classroomChatActor(
      context.userId,
      data.session,
    );
    const result = await database.rpc("send_live_class_chat", {
      ...scope,
      p_id: data.id,
      p_text: data.text,
    });
    if (result.error) throw new Error("Could not send classroom message");
    return true;
  });

export const moderateLiveClassChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    classScope.and(
      z.discriminatedUnion("action", [
        z.object({ action: z.literal("pause"), value: z.boolean() }),
        z.object({ action: z.literal("hide"), message: z.uuid() }),
        z.object({ action: z.literal("mute"), participant: z.uuid(), value: z.boolean() }),
      ]),
    ),
  )
  .handler(async ({ context, data }) => {
    const { classroomChatActor } = await import("./live-class-chat.server");
    const { database, scope } = await classroomChatActor(
      context.userId,
      data.session,
    );
    if (data.action === "mute") {
      const result = await database.rpc("set_live_class_chat_mute", {
        ...scope, p_participant: data.participant, p_muted: data.value,
      });
      if (result.error) throw new Error("Could not update classroom chat");
      return true;
    }
    const result = await database.rpc("moderate_live_class_chat", {
      ...scope,
      p_action: data.action,
      p_value: data.action === "pause" ? data.value : true,
      ...(data.action === "hide" ? { p_message: data.message } : {}),
    });
    if (result.error) throw new Error("Could not update classroom chat");
    return true;
  });

export const reportLiveClassChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    classScope.extend({
      message: z.uuid(),
      reason: z.enum([
        "inappropriate_content",
        "harassment",
        "unsafe_fitness_advice",
        "spam",
        "other",
      ]),
      details: z.string().trim().max(1000),
    }),
  )
  .handler(async ({ context, data }) => {
    const { classroomChatActor } = await import("./live-class-chat.server");
    const { database, scope } = await classroomChatActor(
      context.userId,
      data.session,
    );
    const result = await database.rpc("report_live_class_chat", {
      ...scope,
      p_message: data.message,
      p_reason: data.reason,
      p_details: data.details,
    });
    if (result.error) throw new Error("Could not submit classroom report");
    return true;
  });
