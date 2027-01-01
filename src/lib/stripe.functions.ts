import { requireNewCollection } from "./commerce-hold.server";
import type Stripe from "stripe";
import { offersPrivateCoaching } from "./trainer-services";
import { runtimeEnv } from "./runtime-env.server";
import { createServerFn } from "@tanstack/react-start";
import { appOrigin } from "./app-origin.server";
import { z } from "zod";
import { createStripeClient } from "./stripe-client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TOKEN_PRICE } from "./data";
import { isTaken, type BusyRow } from "./availability";
import { qaWalletCheckoutScope } from "./qa-wallet.server";
import { QA_PRIVATE_SESSION_PRICE_CENTS, qaPrivatePaymentRoom } from "./qa-livekit.server";

function stripe() {
  const key = runtimeEnv("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe is not configured yet.");
  return createStripeClient().stripe;
}

export const createTokenCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ tokens: z.number().int().min(1).max(100), owner: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Try again.");
    const fixture = qaWalletCheckoutScope(context.userId);
    if (fixture && (data.tokens !== 1 || TOKEN_PRICE !== 5))
      throw new Error("The QA wallet fixture can purchase exactly one $5 token.");
    if (!fixture) requireNewCollection("wallet");
    const active = await context.supabase.rpc("account_can_act", {
      p_id: context.userId,
      p_content: false,
    });
    if (active.error || !active.data)
      throw new Error("This account cannot start a checkout.");
    const s = stripe();
    const origin = appOrigin();
    const session = await s.checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      expires_at: fixture?.expiresAt ?? Math.floor(Date.now() / 1000) + 30 * 60,
      line_items: [
        {
          quantity: data.tokens,
          price_data: {
            currency: "usd",
            unit_amount: TOKEN_PRICE * 100,
            product_data: {
              name: "Tryumph Live Class Token",
              description: "1 token = 1 live class drop-in. Never expires.",
            },
          },
        },
      ],
      metadata: {
        type: "tokens",
        userId: context.userId,
        tokens: String(data.tokens),
      },
      success_url: `${origin}/wallet?paid=1`,
      cancel_url: `${origin}/wallet`,
    }, fixture ? { idempotencyKey: fixture.idempotencyKey } : undefined);
    return { url: session.url };
  });

export const createBookingCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        trainerId: z.string().uuid(),
        date: z.string(),
        time: z.string(),
        terms: z.literal("private-deposit-v1"),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const qaRoom = qaPrivatePaymentRoom(
      `oneonone-${data.trainerId}-${data.date}-${data.time}`, context.userId, data.trainerId,
    );
    if (!qaRoom) requireNewCollection("privateTraining");
    if (qaRoom && qaRoom.expiresAt - Date.now() < 31 * 60_000)
      throw new Error("The QA booking window is too short for Stripe Checkout.");
    if (context.userId === data.trainerId)
      throw new Error("You cannot book yourself.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const { data: profile, error: trainerError } = await supabaseAdmin
      .from("profiles")
      .select("id,name,role,extra")
      .eq("id", data.trainerId)
      .eq("role", "trainer")
      .maybeSingle();
    if (trainerError || !profile) throw new Error("Trainer is not available.");
    const eligibility = await supabaseAdmin.rpc("trainer_is_eligible", {
      p_user_id: data.trainerId,
      p_live: false,
    });
    if (eligibility.error || !eligibility.data)
      throw new Error("Trainer credentials are not current.");
    const extra =
      profile.extra &&
      typeof profile.extra === "object" &&
      !Array.isArray(profile.extra)
        ? (profile.extra as Record<string, unknown>)
        : {};
    const trainerData =
      extra["trainer"] &&
      typeof extra["trainer"] === "object" &&
      !Array.isArray(extra["trainer"])
        ? (extra["trainer"] as Record<string, unknown>)
        : {};
    if (
      !offersPrivateCoaching({
        rate: trainerData["rate"],
        services: trainerData["services"],
      })
    )
      throw new Error(
        "This trainer is not accepting new private coaching bookings.",
      );
    const rate = Number(trainerData["rate"]);
    if (!Number.isFinite(rate) || rate < 2 || rate > 1000)
      throw new Error(
        "This trainer has not published a valid private-session price.",
      );
    const t = {
      id: data.trainerId,
      name: String(profile.name ?? "Trainer"),
      rate,
    };
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      !/^\d{2}:\d{2}$/.test(data.time)
    )
      throw new Error("Pick a valid date and time.");
    if (data.date < new Date().toISOString().slice(0, 10))
      throw new Error("That date has already passed.");
    // The trainer's calendar is the source of truth: blocked time and paid sessions are off limits.
    const { data: busyRows, error: busyError } = await context.supabase
      .from("trainer_busy")
      .select("day, time, source")
      .eq("trainer_id", data.trainerId)
      .eq("day", data.date);
    if (busyError) throw new Error("Unable to check trainer availability.");
    if (
      isTaken(
        data.trainerId,
        data.date,
        data.time,
        (busyRows ?? []) as BusyRow[],
      )
    ) {
      throw new Error(
        `${t.name.split(" ")[0]} isn't available at ${data.time} on ${data.date}. Choose another open time.`,
      );
    }
    const s = stripe();
    const { checkCreatorConnect } = await import("./creator-payments.server");
    await checkCreatorConnect(data.trainerId, s);
    // Reserve the slot atomically before redirecting to paid checkout.
    const { data: holdId, error: holdError } = await supabaseAdmin.rpc(
      "prepare_deposit_booking",
      {
        p_trainer: data.trainerId,
        p_member: context.userId,
        p_terms: data.terms,
        p_day: data.date,
        p_time: data.time,
      },
    );
    if (holdError || !holdId)
      throw new Error(
        holdError?.message ?? "That session has just been reserved.",
      );
    const hold = await supabaseAdmin
      .from("private_booking_holds")
      .select("expires_at,total_cents")
      .eq("id", holdId)
      .single();
    if (hold.error) throw hold.error;
    const origin = appOrigin();
    let session: Stripe.Checkout.Session;
    try {
      const holdExpiresAt = Math.floor(new Date(hold.data.expires_at).getTime() / 1000) - 5 * 60;
      const expiresAt = qaRoom
        ? Math.min(holdExpiresAt, Math.floor(qaRoom.expiresAt / 1000))
        : holdExpiresAt;
      if (qaRoom && (hold.data.total_cents !== QA_PRIVATE_SESSION_PRICE_CENTS ||
        expiresAt - Math.floor(Date.now() / 1000) < 31 * 60))
        throw new Error("The QA private booking requires the approved $20 price and an active checkout window.");
      session = await s.checkout.sessions.create(
        {
          mode: "payment",
          customer_creation: "always",
          payment_intent_data: { setup_future_usage: "off_session" },
          custom_text: {
            submit: {
              message:
                "25% deposit now; remaining 75% only when both participants enter the waiting room. Card saved for that balance. Full refund for any unfulfilled session under launch policy.",
            },
          },
          allowed_payment_method_types: ["card"],
          expires_at: expiresAt,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: Math.floor((hold.data.total_cents! + 2) / 4),
                product_data: {
                  name: `25% deposit · 1-on-1 with ${t.name}`,
                  description: `${data.date} at ${data.time} · private video room`,
                },
              },
            },
          ],
          metadata: {
            type: "private_deposit",
            userId: context.userId,
            trainerId: t.id,
            date: data.date,
            time: data.time,
            price: String(hold.data.total_cents),
            termsVersion: data.terms,
            holdId,
          },
          success_url: `${origin}/trainers/${t.id}?booked=1&date=${encodeURIComponent(data.date)}&time=${encodeURIComponent(data.time)}`,
          cancel_url: `${origin}/trainers/${t.id}`,
        },
        { idempotencyKey: `private:${holdId}` },
      );
    } catch (error) {
      await supabaseAdmin.rpc("release_private_hold", {
        p_id: holdId,
        p_member_id: context.userId,
      });
      throw error;
    }
    return { url: session.url };
  });
