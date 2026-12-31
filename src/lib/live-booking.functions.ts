import { requireNewCollection } from "./commerce-hold.server";
import { createServerFn } from "@tanstack/react-start";
import { appOrigin } from "./app-origin.server";
import { z } from "zod";
import { createStripeClient } from "./stripe-client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runtimeEnv } from "@/lib/runtime-env.server";

const liveBookingIntent = z.object({ sessionId: z.string().uuid(), owner: z.string().uuid() });

export const saveLiveClassReservation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveBookingIntent.extend({ reserved: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { error } = await context.supabase.rpc("set_live_reservation", {
      p_session: data.sessionId,
      p_reserved: data.reserved,
    });
    if (error) throw new Error("Unable to save reservation. Please try again.");
  });

/** Checkout for a particular persisted class; the webhook alone grants room access. */
export const createLiveClassCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveBookingIntent.parse(d))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const { data: session, error } = await supabaseAdmin
      .from("live_sessions")
      .select("id,title,trainer_id,starts_at,status,minutes,session_type,price_cents")
      .eq("id", data.sessionId)
      .single();
    if (
      error ||
      !session ||
      !["scheduled", "live"].includes(session.status) ||
      new Date(session.starts_at).getTime() + session.minutes * 60000 <=
        Date.now()
    )
      throw new Error("Class is unavailable");
    const eligible = await supabaseAdmin.rpc("trainer_is_eligible", {
      p_user_id: session.trainer_id,
      p_live: true,
    });
    if (eligible.error || !eligible.data)
      throw new Error("Trainer is not currently eligible");
    if (session.trainer_id === context.userId)
      throw new Error("Hosts cannot book their own class");
    if(session.price_cents===0){
      const reservation=await supabaseAdmin.rpc("reserve_live_class",{p_user_id:context.userId,p_session_id:session.id});
      if(reservation.error)throw new Error(reservation.error.message);
      return {alreadyBooked:true,url:null};
    }
    const subscription = await supabaseAdmin.rpc("live_subscription_deadline", {
      p_user: context.userId,
      p_session: session.id,
    });
    if (subscription.error)
      throw new Error("Unable to verify subscription access");
    if (subscription.data && Date.parse(subscription.data) > Date.now()) {
      const reservation = await supabaseAdmin.rpc("reserve_live_class", {
        p_user_id: context.userId,
        p_session_id: session.id,
      });
      if (reservation.error) throw new Error(reservation.error.message);
      return { alreadyBooked: true, url: null };
    }
    if (session.session_type === "subscriber")
      throw new Error("Active subscription to this trainer required");
    const { data: existing } = await supabaseAdmin
      .from("live_room_access")
      .select("id")
      .eq("session_id", session.id)
      .eq("user_id", context.userId)
      .eq("status", "paid")
      .maybeSingle();
    if (existing) return { alreadyBooked: true, url: null };
    requireNewCollection("dropIn");
    const capacity=await supabaseAdmin.rpc("assert_live_seat_available",{p_user:context.userId,p_session:session.id});
    if(capacity.error)throw new Error(capacity.error.message);
    const key = runtimeEnv("STRIPE_SECRET_KEY");
    if (!key) throw new Error("Stripe not configured");
    const { stripe } = createStripeClient();
    const { checkCreatorConnect } = await import("./creator-payments.server");
    await checkCreatorConnect(session.trainer_id, stripe);
    const origin = appOrigin();
    const intent = await supabaseAdmin.rpc("get_live_checkout_intent", {
      p_user_id: context.userId,
      p_session_id: session.id,
    });
    if (intent.error || !intent.data)
      throw new Error("Unable to reserve checkout");
    const intentRow = await supabaseAdmin
      .from("live_checkout_intents")
      .select("expires_at")
      .eq("id", intent.data)
      .single();
    if (intentRow.error) throw intentRow.error;
    const checkout = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        expires_at: Math.floor(
          new Date(intentRow.data.expires_at).getTime() / 1000,
        ),
        allowed_payment_method_types: ["card"],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: 500,
              product_data: {
                name: String(session.title ?? "Tryumph live class"),
              },
            },
          },
        ],
        metadata: {
          type: "tokens",
          tokens: "1",
          userId: context.userId,
          sessionId: session.id,
        },
        success_url: `${origin}/live?booked=1`,
        cancel_url: `${origin}/live?cancelled=1`,
      },
      { idempotencyKey: `live:${intent.data}` },
    );
    return { alreadyBooked: false, url: checkout.url };
  });

/** Redeem one Stripe-funded wallet token atomically; only the server can grant room access. */
export const redeemLiveClassToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveBookingIntent.parse(d))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("redeem_paid_live_token", {
      p_user_id: context.userId,
      p_session_id: data.sessionId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
