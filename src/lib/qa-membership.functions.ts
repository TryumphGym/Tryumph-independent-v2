import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const qaMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid(), action: z.enum(["read", "checkout", "cancel"]) }))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner) throw new Error("Account changed");
    const { readQaMembershipFixture, qaMembershipClock } = await import("./qa-membership.server");
    const fixture = await readQaMembershipFixture(context.userId);
    if (!fixture) throw new Error("QA membership fixture unavailable");
    const { createQaCreatorCheckout, cancelCreatorMembership } = await import("./creator-payments.server");
    if (data.action === "checkout") return { result: "checkout" as const, ...await createQaCreatorCheckout(context.userId) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: orders, error } = await (supabaseAdmin as unknown as SupabaseClient).from("creator_orders")
      .select("id,billing_status,state,cancel_at_period_end,price_cents,commission_bps,subscription_id")
      .eq("qa_fixture_id", fixture.id).eq("user_id", context.userId).eq("trainer_id", fixture.trainer)
      .order("created_at", { ascending: false }).limit(1);
    if (error) throw new Error("QA order unavailable");
    const order = orders?.[0];
    if (data.action === "cancel") {
      if (!order) throw new Error("QA order unavailable");
      await cancelCreatorMembership(context.userId, order["id"]);
    }
    const [access, clockAccess, receipts] = await Promise.all([
      supabaseAdmin.rpc("creator_has_access", { p_user: context.userId, p_trainer: fixture.trainer }),
      order ? qaMembershipClock(fixture).then((at) => (supabaseAdmin as unknown as SupabaseClient)
        .rpc("qa_membership_access_at", { p_order: order["id"], p_buyer: context.userId, p_at: at })) : null,
      order ? supabaseAdmin.from("creator_receipts").select("id,period_end,price_cents,fee_cents,refunded_cents,commission_bps")
        .eq("order_id", order["id"]).order("period_end", { ascending: false }).limit(12) : null,
    ]);
    if (access.error || clockAccess?.error || receipts?.error) throw new Error("QA membership state unavailable");
    return {
      result: "status" as const,
      order: order ? {
        status: String(order["billing_status"]), state: String(order["state"]), cancellable: !!order["subscription_id"] && !order["cancel_at_period_end"] &&
          order["billing_status"] !== "canceled" && data.action !== "cancel",
        cancelAtPeriodEnd: Boolean(order["cancel_at_period_end"]) || data.action === "cancel",
        price: Number(order["price_cents"]), commission: Number(order["commission_bps"]),
      } : null,
      access: access.data === true, clockAccess: clockAccess?.data === true, receipts: receipts?.data ?? [],
    };
  });
