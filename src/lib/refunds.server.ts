import {
  confirmedRefundCents,
  recoverStripeRefund,
} from "./stripe-refund-recovery.server";
import { createStripeClient, requireStripeMode, stripeRuntimeIsQa } from "./stripe-client.server";
import { runtimeEnv } from "./runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
export function qaRefundDispatchPaused() {
  if (!stripeRuntimeIsQa()) return false;
  if (runtimeEnv("STRIPE_QA_REFUNDS_ENABLED") !== "true" || runtimeEnv("STRIPE_EXPECTED_MODE") !== "test")
    return true;
  try {
    requireStripeMode(runtimeEnv("STRIPE_SECRET_KEY"), "test", true);
    return false;
  } catch {
    return true;
  }
}

/** Persisted jobs + stable Stripe keys survive network/process failures. */
export async function processRefundJobs() {
  if (qaRefundDispatchPaused()) return { completed: 0, failed: 0, paused: true };
  const key = runtimeEnv("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe is not configured; refund remains queued");
  const { stripe } = createStripeClient();
  const jobs = await supabaseAdmin
    .from("refund_jobs")
    .select("checkout_id,target_cents,attempts,reason")
    .is("completed_at", null)
    .limit(100);
  if (jobs.error) throw jobs.error;
  let completed = 0,
    failed = 0;
  for (const job of jobs.data ?? []) {
    try {
      const session = job.checkout_id.startsWith("pi_")
        ? null
        : await stripe.checkout.sessions.retrieve(job.checkout_id);
      const intent = session
        ? typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id
        : job.checkout_id;
      if (!intent || (session && session.payment_status !== "paid")) continue;
      const intentRecord = await stripe.paymentIntents.retrieve(intent, {
        expand: ["latest_charge"],
      });
      const charge = intentRecord.latest_charge;
      if (!charge || typeof charge === "string")
        throw new Error("Charge not available for refund");
      const target = job.target_cents ?? intentRecord.amount_received;
      let providerId = charge.id;
      if (target > (await confirmedRefundCents(stripe, charge))) {
        const refund = await recoverStripeRefund(stripe, {
          key: `refund-job:${job.checkout_id}:${target}`,
          intent,
          target,
        });
        if (refund?.status !== "succeeded") continue;
        providerId = refund.id;
        if (
          (await confirmedRefundCents(
            stripe,
            await stripe.charges.retrieve(charge.id),
          )) < target
        )
          continue;
      }
      if (providerId === charge.id) {
        const prior = await supabaseAdmin
          .from("stripe_refund_operations")
          .select("provider_id")
          .eq("operation_key", `refund-job:${job.checkout_id}:${target}`)
          .maybeSingle();
        if (prior.error) throw prior.error;
        providerId = prior.data?.provider_id ?? providerId;
      }
      const saved = await supabaseAdmin.rpc("apply_checkout_refund", {
        p_checkout_id: job.checkout_id,
        p_refund_cents: target,
        p_fully_refunded: target === intentRecord.amount_received,
      });
      if (saved.error) throw saved.error;
      // Unfulfillable checkouts may have no settlement row; Stripe metadata still
      // identifies the authenticated purchaser without trusting a browser claim.
      const purchaser = session?.metadata?.["userId"];
      if (
        ["paid_booking_unfulfillable", "subscription_included_live"].includes(
          job.reason,
        ) &&
        purchaser &&
        /^[0-9a-f-]{36}$/i.test(purchaser)
      ) {
        const notice = await supabaseAdmin.rpc("notify_account", {
          p_user: purchaser,
          p_key: `refund-confirmed:${job.checkout_id}:${target}`,
          p_category: "session",
          p_body: `Refund confirmed: $${(target / 100).toFixed(2)} refunded in total for this payment.`,
          p_href: "/account",
        });
        if (notice.error) throw notice.error;
      }
      let doneQuery = supabaseAdmin
        .from("refund_jobs")
        .update({
          completed_at: new Date().toISOString(),
          provider_id: providerId,
          last_error: null,
          attempts: job.attempts + 1,
        })
        .eq("checkout_id", job.checkout_id);
      doneQuery =
        job.target_cents === null
          ? doneQuery.is("target_cents", null)
          : doneQuery.eq("target_cents", job.target_cents);
      const done = await doneQuery;
      if (done.error) throw done.error;
      completed++;
    } catch (error) {
      failed++;
      const saved = await supabaseAdmin
        .from("refund_jobs")
        .update({
          attempts: job.attempts + 1,
          last_error:
            "Refund not confirmed. Retained for retry; inspect provider event and server logs.",
        })
        .eq("checkout_id", job.checkout_id);
      if (saved.error) throw saved.error;
      console.error("Refund job retained for retry", job.checkout_id, error);
    }
  }
  const { processProgramRefunds } = await import("./program-payments.server");
  const programs = await processProgramRefunds(stripe);
  const { processCreatorRefunds } = await import("./creator-payments.server");
  const creators = await processCreatorRefunds(stripe);
  return {
    completed: completed + programs.completed + creators.completed,
    failed: failed + programs.failed + creators.failed,
    paused: false,
  };
}
