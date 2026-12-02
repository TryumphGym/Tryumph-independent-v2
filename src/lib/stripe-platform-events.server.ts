import { confirmedRefundCents } from "./stripe-refund-recovery.server";
import type Stripe from "stripe";
import {
  isPlatformStripeEvent,
  observeStripeRefund,
  observeStripeState,
  reconcileClosedCheckout,
  reconcilePrivateBalanceFailure,
  stripeEventObjectId,
} from "./stripe-reconciliation.server";
import { reconcileStripeTransfer } from "./stripe-transfers.server";
import { split, sessionFee } from "./payouts.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safeDay = /^\d{4}-\d{2}-\d{2}$/;
const safeTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

async function settleCheckout(
  stripe: Stripe,
  session: Stripe.Checkout.Session,
) {
  const kind = session.metadata?.["type"];
  if (
    !kind ||
    !["program", "tokens", "private_deposit", "booking", "live"].includes(kind)
  )
    return;
  if (kind === "program") {
    const { settleProgramCheckout } =
      await import("@/lib/program-payments.server");
    await settleProgramCheckout(stripe, session);
    return;
  }
  if (session.currency !== "usd")
    throw new Error("Unsupported checkout currency");
  if (session.mode !== "payment" || session.payment_status !== "paid") return;
  const disputed = await supabaseAdmin
    .from("payment_disputes")
    .select("id")
    .eq("checkout_id", session.id)
    .in("status", ["open", "lost"])
    .limit(1);
  if (disputed.error) throw disputed.error;
  if (disputed.data?.length) return;
  const meta = session.metadata ?? {};
  if (!meta["userId"] || !uuid.test(meta["userId"]))
    throw new Error("Invalid payment customer");
  const { gross, fee, refunded } = await sessionFee(stripe, session);
  if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(fee) || fee > gross)
    throw new Error("Invalid payment fee");
  const settle = (kind: string, args: Record<string, string | number>) =>
    supabaseAdmin.rpc("settle_paid_checkout", {
      p_kind: kind,
      p_args: args,
      p_refunded: refunded,
    });
  let result: { error: { message: string } | null };
  if (meta["type"] === "tokens") {
    const tokens = Number(meta["tokens"]);
    if (!Number.isInteger(tokens) || tokens < 1 || tokens > 100)
      throw new Error("Invalid token count");
    result = await settle("tokens", {
      p_checkout_id: session.id,
      p_user_id: meta["userId"],
      p_tokens: tokens,
      p_gross_cents: gross,
      p_fee_cents: fee,
      ...(meta["sessionId"] && uuid.test(meta["sessionId"])
        ? { p_session_id: meta["sessionId"] }
        : {}),
    });
  } else if (meta["type"] === "private_deposit") {
    if (!uuid.test(meta["holdId"] ?? ""))
      throw new Error("Invalid deposit hold");
    const intentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
    if (!intentId) throw new Error("Missing deposit intent");
    const intent = await stripe.paymentIntents.retrieve(intentId);
    const customer =
      typeof intent.customer === "string"
        ? intent.customer
        : intent.customer?.id;
    const method =
      typeof intent.payment_method === "string"
        ? intent.payment_method
        : intent.payment_method?.id;
    if (!customer || !method)
      throw new Error("Reusable payment method missing");
    result = await settle("deposit", {
      p_checkout: session.id,
      p_hold: meta["holdId"]!,
      p_member: meta["userId"],
      p_gross: gross,
      p_fee: fee,
      p_customer: customer,
      p_method: method,
      p_intent: intentId,
    });
  } else if (meta["type"] === "booking") {
    if (
      !meta["trainerId"] ||
      !uuid.test(meta["trainerId"]) ||
      !meta["holdId"] ||
      !uuid.test(meta["holdId"]) ||
      !safeDay.test(meta["date"] ?? "") ||
      !safeTime.test(meta["time"] ?? "")
    )
      throw new Error("Invalid booking");
    result = await settle("booking", {
      p_checkout_id: session.id,
      p_user_id: meta["userId"],
      p_trainer_id: meta["trainerId"],
      p_day: meta["date"]!,
      p_time: meta["time"]!,
      p_gross_cents: gross,
      p_fee_cents: fee,
      p_trainer_cents: split(gross, fee, "oneonone").payout,
      p_hold_id: meta["holdId"],
    });
  } else if (meta["type"] === "live") {
    if (!meta["sessionId"] || !uuid.test(meta["sessionId"]))
      throw new Error("Invalid class");
    result = await settle("live", {
      p_checkout_id: session.id,
      p_user_id: meta["userId"],
      p_session_id: meta["sessionId"],
      p_gross_cents: gross,
      p_fee_cents: fee,
    });
  } else {
    return;
  }
  if (
    !result.error &&
    meta["type"] === "tokens" &&
    uuid.test(meta["sessionId"] ?? "")
  ) {
    const reserved = await supabaseAdmin.rpc("reserve_live_class", {
      p_user_id: meta["userId"],
      p_session_id: meta["sessionId"]!,
    });
    // Purchased tokens remain available even when the class has since closed.
    if (reserved.error)
      console.warn(
        "Class reservation unavailable; purchased token remains in wallet",
      );
  }
  if (result.error) {
    if (
      (meta["type"] === "booking" ||
        meta["type"] === "live" ||
        meta["type"] === "private_deposit") &&
      "code" in result.error &&
      result.error.code === "P0001"
    ) {
      const refund = await supabaseAdmin
        .from("refund_jobs")
        .upsert(
          { checkout_id: session.id, reason: "paid_booking_unfulfillable" },
          { onConflict: "checkout_id", ignoreDuplicates: true },
        );
      if (refund.error) throw refund.error;
      return;
    }
    throw new Error(result.error.message);
  }
}

async function handleRefund(stripe: Stripe, charge: Stripe.Charge) {
  const { adjustCreatorCharge } = await import("@/lib/creator-payments.server");
  if (await adjustCreatorCharge(stripe, charge)) return;
  const { adjustProgramCharge } = await import("@/lib/program-payments.server");
  if (await adjustProgramCharge(stripe, charge)) return;
  const paymentIntent =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  if (!paymentIntent) return;
  const sessions = await stripe.checkout.sessions.list({
    payment_intent: paymentIntent,
    limit: 10,
  });
  const installment = await supabaseAdmin
    .from("private_booking_payments")
    .select("payment_id")
    .eq("intent_id", paymentIntent)
    .maybeSingle();
  if (installment.error) throw installment.error;
  const ids = new Set(sessions.data.map((s) => s.id));
  if (installment.data) ids.add(installment.data.payment_id);
  const refunded = await confirmedRefundCents(stripe, charge);
  for (const id of ids) {
    const { error } = await supabaseAdmin.rpc("apply_checkout_refund", {
      p_checkout_id: id,
      p_refund_cents: refunded,
      p_fully_refunded: refunded >= charge.amount,
    });
    if (error) throw new Error(error.message);
  }
}

export async function dispatchPlatformStripeEvent(
  stripe: Stripe,
  event: Stripe.Event,
) {
  if (event.account)
    throw new Error("Unexpected connected-account event on platform");
  if (!isPlatformStripeEvent(event.type)) return;
  if (
    event.type === "invoice.payment_failed" ||
    event.type === "invoice.payment_action_required" ||
    event.type === "invoice.finalization_failed"
  ) {
    const observed = new Date().toISOString();
    const invoice = await stripe.invoices.retrieve(stripeEventObjectId(event));
    await observeStripeState({
      p_scope: "platform",
      p_id: invoice.id,
      p_kind: "invoice",
      p_status: invoice.status === "paid" ? "paid" : event.type,
      p_observed_at: observed,
    });
  }
  if (event.type.startsWith("transfer.")) {
    await reconcileStripeTransfer(stripe, stripeEventObjectId(event));
    return;
  }
  if (event.type.startsWith("refund.")) {
    const refund = await observeStripeRefund(
      stripe,
      stripeEventObjectId(event),
    );
    if (refund.status === "succeeded" && refund.charge) {
      const chargeId =
        typeof refund.charge === "string" ? refund.charge : refund.charge.id;
      await handleRefund(stripe, await stripe.charges.retrieve(chargeId));
    }
    return;
  }
  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = await stripe.checkout.sessions.retrieve(
      stripeEventObjectId(event),
    );
    if (session.payment_status === "paid")
      await settleCheckout(stripe, session);
    else await reconcileClosedCheckout(session, event.type);
    return;
  }
  if (
    event.type === "payment_intent.payment_failed" ||
    event.type === "payment_intent.canceled"
  ) {
    await reconcilePrivateBalanceFailure(stripe, stripeEventObjectId(event));
    return;
  }
  const { handleCreatorBillingEvent } =
    await import("@/lib/creator-payments.server");
  if (await handleCreatorBillingEvent(stripe, event)) return;
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    await settleCheckout(
      stripe,
      await stripe.checkout.sessions.retrieve(stripeEventObjectId(event)),
    );
  }
  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object as Stripe.PaymentIntent;
    if (intent.metadata["type"] === "private_balance") {
      const { settlePrivateBalance } =
        await import("@/lib/private-payments.server");
      await settlePrivateBalance(stripe, intent.id);
    }
  }
  if (event.type === "charge.refunded")
    await handleRefund(
      stripe,
      await stripe.charges.retrieve(stripeEventObjectId(event)),
    );
  if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.updated" ||
    event.type === "charge.dispute.closed"
  ) {
    const dispute = await stripe.disputes.retrieve(stripeEventObjectId(event));
    const charge =
      typeof dispute.charge === "string"
        ? await stripe.charges.retrieve(dispute.charge)
        : dispute.charge;
    const { adjustCreatorCharge } =
      await import("@/lib/creator-payments.server");
    if (await adjustCreatorCharge(stripe, charge, dispute)) return;
    const { adjustProgramCharge } =
      await import("@/lib/program-payments.server");
    if (await adjustProgramCharge(stripe, charge, dispute)) return;
    const intent =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    if (intent) {
      const sessions = await stripe.checkout.sessions.list({
        payment_intent: intent,
        limit: 10,
      });
      const installment = await supabaseAdmin
        .from("private_booking_payments")
        .select("payment_id")
        .eq("intent_id", intent)
        .maybeSingle();
      if (installment.error) throw installment.error;
      const ids = new Set(sessions.data.map((s) => s.id));
      if (installment.data) ids.add(installment.data.payment_id);
      for (const checkoutId of ids) {
        const status =
          dispute.status === "won" || dispute.status === "lost"
            ? dispute.status
            : "open";
        const applied = await supabaseAdmin.rpc("apply_payment_dispute", {
          p_id: dispute.id,
          p_checkout_id: checkoutId,
          p_status: status,
        });
        if (applied.error) throw applied.error;
        if (status === "won") {
          const checkout = sessions.data.find((s) => s.id === checkoutId);
          if (checkout) await settleCheckout(stripe, checkout);
          const restored = await supabaseAdmin.rpc("restore_won_disputes", {});
          if (restored.error) throw restored.error;
        }
      }
    }
  }
}
