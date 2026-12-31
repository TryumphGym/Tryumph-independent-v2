import type Stripe from "stripe";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { refundDispatchPaused } from "./stripe-client.server";

export async function confirmedRefundCents(
  stripe: Stripe,
  charge: Stripe.Charge,
) {
  if (!charge.amount_refunded) return 0;
  let cents = 0;
  for await (const refund of stripe.refunds.list({
    charge: charge.id,
    limit: 100,
  }))
    if (refund.status === "succeeded") cents += refund.amount;
  return cents;
}

export async function recoverStripeRefund(
  stripe: Stripe,
  input: {
    key: string;
    intent: string;
    target: number;
    priorId?: string | null;
    createdAt?: string;
  },
): Promise<Stripe.Refund | null> {
  if (refundDispatchPaused()) return null;
  const { key, intent, target, priorId, createdAt } = input;
  const read = () =>
    db
      .from("stripe_refund_operations")
      .select("*")
      .eq("operation_key", key)
      .maybeSingle();
  const loaded = await read();
  if (loaded.error) throw loaded.error;
  let record = loaded.data;
  if (record && (record.intent_id !== intent || record.target_cents !== target))
    throw new Error("Refund operation identity mismatch");

  const knownId = record?.provider_id ?? (!record ? priorId : null);
  let failedId: string | undefined;
  if (knownId?.startsWith("re_")) {
    const previous = await stripe.refunds.retrieve(knownId);
    const owner =
      typeof previous.payment_intent === "string"
        ? previous.payment_intent
        : previous.payment_intent?.id;
    if (owner !== intent) throw new Error("Refund payment identity mismatch");
    if (previous.status !== "failed" && previous.status !== "canceled")
      return previous;
    failedId = previous.id;
  }

  const generation = failedId
    ? `${key}:retry:${failedId}`
    : (record?.attempt_key ?? key);
  let existing: Stripe.Refund | undefined;
  let succeeded = 0;
  let waiting = false;
  for await (const refund of stripe.refunds.list({
    payment_intent: intent,
    limit: 100,
  })) {
    if (refund.status === "succeeded") succeeded += refund.amount;
    if (refund.status === "pending" || refund.status === "requires_action")
      waiting = true;
    if (refund.metadata?.["tryumph_operation"] === generation)
      existing = refund;
  }
  if (!existing && (succeeded >= target || waiting)) return null;
  if (!record) {
    // Older jobs from before tracking might already have attempted a create.
    if (
      !failedId &&
      !existing &&
      createdAt &&
      Date.parse(createdAt) < Date.now() - 23 * 3600000
    )
      throw new Error("Ambiguous refund requires provider reconciliation");
    const saved = await db.from("stripe_refund_operations").upsert(
      {
        operation_key: key,
        intent_id: intent,
        target_cents: target,
        attempt_key: generation,
        attempt_cents: existing?.amount ?? target - succeeded,
      },
      { onConflict: "operation_key", ignoreDuplicates: true },
    );
    if (saved.error) throw saved.error;
  } else if (failedId) {
    const changed = await db
      .from("stripe_refund_operations")
      .update({
        attempt_key: generation,
        attempt_cents: existing?.amount ?? target - succeeded,
        started_at: new Date().toISOString(),
        provider_id: null,
      })
      .eq("operation_key", key)
      .eq("provider_id", failedId);
    if (changed.error) throw changed.error;
  }
  const refreshed = await read();
  if (refreshed.error) throw refreshed.error;
  record = refreshed.data;
  if (
    !record ||
    record.attempt_key !== generation ||
    record.intent_id !== intent ||
    record.target_cents !== target ||
    !record.attempt_cents
  )
    throw new Error("Refund attempt changed; retry reconciliation");
  if (!existing && Date.parse(record.started_at) < Date.now() - 23 * 3600000)
    throw new Error("Ambiguous refund requires provider reconciliation");
  const refund =
    existing ??
    (await stripe.refunds.create(
      {
        payment_intent: intent,
        amount: record.attempt_cents,
        metadata: { tryumph_operation: generation },
      },
      { idempotencyKey: generation },
    ));
  const saved = await db
    .from("stripe_refund_operations")
    .update({ provider_id: refund.id })
    .eq("operation_key", key)
    .eq("attempt_key", generation);
  if (saved.error) throw saved.error;
  return refund;
}
