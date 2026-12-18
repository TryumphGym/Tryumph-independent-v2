import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const manageClass = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        owner: z.string().uuid(),
        action: z.enum(["cancel", "end", "edit"]),
        title: z.string().trim().min(1).max(160).optional(),
        description: z.string().max(4000).optional(),
        recordingEnabled: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const row = await supabaseAdmin
      .from("live_sessions")
      .select("trainer_id,status,starts_at")
      .eq("id", data.id)
      .single();
    if (row.error || row.data.trainer_id !== context.userId)
      throw new Error("Only the class trainer can manage this class");
    if (data.action === "edit") {
      if (row.data.status !== "scheduled" || new Date(row.data.starts_at).getTime() <= Date.now())
        throw new Error("Only upcoming classes may be edited");
      const saved = await supabaseAdmin
        .from("live_sessions")
        .update({
          ...(data.title ? { title: data.title } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.recordingEnabled !== undefined
            ? { recording_enabled: data.recordingEnabled }
            : {}),
        })
        .eq("id", data.id)
        .eq("trainer_id", context.userId)
        .eq("status", "scheduled")
        .eq("starts_at", row.data.starts_at)
        .select("id").maybeSingle();
      if (saved.error || !saved.data) throw new Error("The class changed. Refresh your schedule.");
      return { ok: true, roomShutdownPending: false };
    } else {
      const status = data.action === "cancel" ? "cancelled" : "ended";
      const changed = row.data.status !== status;
      if (changed) {
        if (!["scheduled", "live"].includes(row.data.status))
          throw new Error("This class already has a different final status");
        const saved = await supabaseAdmin
          .from("live_sessions")
          .update({ status })
          .eq("id", data.id)
          .eq("trainer_id", context.userId)
          .eq("status", row.data.status)
          .select("id").maybeSingle();
        if (saved.error || !saved.data) throw new Error("The class changed. Refresh your schedule.");
      }
      const { completeClassShutdown } = await import("./recording-control.server");
      const closed = await completeClassShutdown(data.id, context.userId).catch(() => false);
      if (changed && data.action === "cancel") {
        const { processRefundJobs } = await import("./refunds.server");
        await processRefundJobs().catch(() =>
          console.error("Class cancelled. Refund jobs remain queued for retry."),
        );
      }
      return { ok: true, roomShutdownPending: !closed };
    }
  });
export const cancelPrivateSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ owner: z.uuid(), checkoutId: z.string().min(3).max(200) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("cancel_private_session", {
      p_checkout_id: data.checkoutId,
      p_user_id: context.userId,
    });
    if (result.error) throw result.error;
    const { closePrivateRooms } = await import("./maintenance.server");
    await closePrivateRooms().catch((error) => console.error("Private room closure queued for retry", error));
    // Refund delivery is durable. A provider outage must not make a persisted cancellation look failed.
    const { processRefundJobs } = await import("./refunds.server");
    await processRefundJobs().catch((error) =>
      console.error("Refund queued for retry", error),
    );
    return { ok: true };
  });
export const retryPendingRefunds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ owner: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open operations again.");
    const admin = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (admin.error || !admin.data) throw new Error("Admins only");
    const { processRefundJobs } = await import("./refunds.server");
    return processRefundJobs();
  });

export const listClassRegistrations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid(), owner: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const session = await supabaseAdmin
      .from("live_sessions")
      .select("trainer_id,price_cents")
      .eq("id", data.sessionId)
      .single();
    if (session.error || session.data.trainer_id !== context.userId)
      throw new Error("Only the trainer can view registrations");
    const [registrations, included] = await Promise.all([
      supabaseAdmin.from("live_room_access").select("user_id,status,first_joined_at")
        .eq("session_id", data.sessionId),
      supabaseAdmin.from("subscriber_live_access").select("user_id,attended_at")
        .eq("session_id", data.sessionId)
        .or(`attended_at.not.is.null,hold_until.gt.${new Date().toISOString()}`),
    ]);
    if (registrations.error) throw registrations.error;
    if (included.error) throw included.error;
    const roster = new Map(registrations.data.map((row) => [row.user_id, {
      status: session.data.price_cents === 0 && row.status === "pending"
        ? "free reservation" : row.status,
      attended: row.first_joined_at !== null,
    }]));
    for (const row of included.data) {
      const existing = roster.get(row.user_id);
      roster.set(row.user_id, {
        status: existing?.status === "paid" ? "paid" : "included with membership",
        attended: !!existing?.attended || row.attended_at !== null,
      });
    }
    const ids = [...roster.keys()];
    if (!ids.length) return [];
    const profiles = await supabaseAdmin
      .from("profiles")
      .select("id,name")
      .in("id", ids);
    if (profiles.error) throw profiles.error;
    const names = new Map(profiles.data.map((profile) => [profile.id, profile.name]));
    return [...roster].map(([id, entry]) => ({
      id, name: names.get(id) ?? "Member", ...entry,
    }));
  });
