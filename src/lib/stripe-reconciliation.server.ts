import type { Database } from "@/integrations/supabase/types";
import type Stripe from "stripe";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

export const platformStripeEvents = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.canceled",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.created",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "invoice.finalization_failed",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "transfer.created",
  "transfer.updated",
  "transfer.reversed",
] as const;

export const connectStripeEvents = [
  "account.updated",
  "capability.updated",
  "account.external_account.created",
  "account.external_account.updated",
  "account.external_account.deleted",
  "payout.created",
  "payout.updated",
  "payout.paid",
  "payout.failed",
  "payout.canceled",
  "payout.reconciliation_completed",
] as const;

export function isPlatformStripeEvent(type: string) {
  return (platformStripeEvents as readonly string[]).includes(type);
}

export function isConnectStripeEvent(type: string) {
  return (connectStripeEvents as readonly string[]).includes(type);
}

async function checked<T>(result: PromiseLike<{ data: T; error: unknown }>) {
  const { data, error } = await result;
  if (error) throw error;
  return data;
}

export async function processStripeEvent(
  event: Pick<Stripe.Event, "id">,
  dispatch: () => Promise<void>,
) {
  const lease = await checked(db.rpc("claim_stripe_event", { p_id: event.id }));
  if (lease === "done") return;
  if (!lease || lease === "busy")
    throw new Error("Stripe event currently being processed");
  try {
    await dispatch();
    await checked(
      db
        .from("stripe_event_processing")
        .update({ completed_at: new Date().toISOString() })
        .eq("id", event.id)
        .eq("lease_until", lease),
    );
  } catch (error) {
    await checked(
      db
        .from("stripe_event_processing")
        .update({ lease_until: new Date().toISOString() })
        .eq("id", event.id)
        .eq("lease_until", lease)
        .is("completed_at", null),
    );
    throw error;
  }
}

type ObservedState =
  Database["public"]["Functions"]["observe_stripe_state"]["Args"];
export async function observeStripeState(state: NonNullable<ObservedState>) {
  return checked(db.rpc("observe_stripe_state", state));
}

async function trainerForAccount(accountId: string) {
  return checked(
    db
      .from("trainer_accounts")
      .select("user_id")
      .eq("stripe_account_id", accountId)
      .maybeSingle(),
  );
}

export async function refreshStripeAccount(
  stripe: Stripe,
  accountId: string,
  trainerId: string,
) {
  const started = new Date().toISOString();
  const account = await stripe.accounts.retrieve(accountId);
  if (account.id !== accountId) throw new Error("Connect account mismatch");
  const ready =
    !account.deleted &&
    account.payouts_enabled === true &&
    account.capabilities?.transfers === "active";
  await observeStripeState({
    p_scope: accountId,
    p_id: accountId,
    p_kind: "account",
    p_status: ready ? "ready" : account.deleted ? "deleted" : "restricted",
    p_observed_at: started,
    p_trainer_id: trainerId,
  });
  return ready;
}

async function observePayout(
  account: string,
  trainer: string,
  payout: Stripe.Payout,
  observed: string,
) {
  if (payout.type !== "bank_account" && payout.type !== "card")
    throw new Error("Unknown payout destination");
  await observeStripeState({
    p_scope: account,
    p_id: payout.id,
    p_kind: "payout",
    p_status: payout.status,
    p_amount: payout.amount,
    p_currency: payout.currency,
    p_trainer_id: trainer,
    p_observed_at: observed,
    p_parent_id: payout.type,
  });
}

export async function dispatchConnectEvent(
  stripe: Stripe,
  event: Stripe.Event,
) {
  if (!event.account || !event.account.startsWith("acct_"))
    throw new Error("Connected account context required");
  if (!isConnectStripeEvent(event.type)) return;
  const trainer = await trainerForAccount(event.account);
  if (!trainer) {
    if (event.type === "account.updated") {
      // Account creation can emit an update before the onboarding request stores the linkage.
      const account = await stripe.accounts.retrieve(event.account);
      if (!account.deleted && account.metadata?.["user_id"])
        throw new Error("Connect linkage is pending");
    }
    return;
  }
  if (!event.type.startsWith("payout.")) {
    if (
      event.type === "account.updated" &&
      stripeEventObjectId(event) !== event.account
    )
      throw new Error("Connect account mismatch");
    await refreshStripeAccount(stripe, event.account, trainer.user_id);
    return;
  }
  const started = new Date().toISOString();
  const id = stripeEventObjectId(event);
  const payout = await stripe.payouts.retrieve(
    id,
    {},
    { stripeAccount: event.account },
  );
  if (payout.id !== id) throw new Error("Connect payout mismatch");
  await observePayout(event.account, trainer.user_id, payout, started);
}

export async function observeStripeRefund(stripe: Stripe, refundId: string) {
  const started = new Date().toISOString();
  const refund = await stripe.refunds.retrieve(refundId);
  const applied = await observeStripeState({
    p_scope: "platform",
    p_id: refund.id,
    p_kind: "refund",
    p_status: refund.status ?? "unknown",
    p_amount: refund.amount,
    p_currency: refund.currency,
    p_observed_at: started,
    ...(typeof refund.payment_intent === "string" && {
      p_parent_id: refund.payment_intent,
    }),
  });
  if (applied && (refund.status === "failed" || refund.status === "canceled")) {
    // Reopen only jobs that still reference this refund. A replacement may
    // already have claimed the job before a delayed failure event arrives.
    await Promise.all(
      (
        [
          "refund_jobs",
          "program_refund_requests",
          "creator_refund_jobs",
        ] as const
      ).map((table) =>
        checked(
          db
            .from(table)
            .update({ completed_at: null })
            .eq("provider_id", refund.id),
        ),
      ),
    );
  }
  return refund;
}

export async function reconcileLinkedStripeAccounts(stripe: Stripe) {
  await scanStripePages("linked_accounts", async (since, until, after) => {
    const started = new Date().toISOString();
    let query = db
      .from("trainer_accounts")
      .select("user_id,stripe_account_id")
      .not("stripe_account_id", "is", null)
      .order("user_id")
      .limit(8);
    if (after) query = query.gt("user_id", after);
    const rows = (await checked(query)) ?? [];
    for (const row of rows) {
      const account = row.stripe_account_id!;
      await refreshStripeAccount(stripe, account, row.user_id);
      await scanStripePages(
        `payouts:${account}`,
        async (payoutSince, payoutUntil, payoutAfter) => {
          // Sweep recent payouts, including older pending payouts changing state in a later window.
          const payouts = await stripe.payouts.list(
            {
              limit: 30,
              created: { gte: payoutSince, lte: payoutUntil },
              ...(payoutAfter && { starting_after: payoutAfter }),
            },
            { stripeAccount: account },
          );
          for (const payout of payouts.data)
            await observePayout(account, row.user_id, payout, started);
          const pending = await checked(
            db
              .from("stripe_provider_state")
              .select("id")
              .eq("scope", account)
              .eq("kind", "payout")
              .in("status", ["pending", "in_transit", "paid"])
              .order("observed_at")
              .limit(5),
          );
          for (const p of pending ?? []) {
            const observed = new Date().toISOString();
            await observePayout(
              account,
              row.user_id,
              await stripe.payouts.retrieve(
                p.id,
                {},
                { stripeAccount: account },
              ),
              observed,
            );
          }
          return payouts.has_more ? payouts.data.at(-1)!.id : null;
        },
      );
    }
    return rows.length === 8 ? rows.at(-1)!.user_id : null;
  });
}

export async function scanStripePages(
  scope: string,
  page: (
    since: number,
    until: number,
    after: string | null,
  ) => Promise<string | null>,
) {
  const now = Math.floor(Date.now() / 1000);
  const cursor = await checked(
    db
      .from("stripe_reconciliation_cursors")
      .select("*")
      .eq("scope", scope)
      .maybeSingle(),
  );
  const since = cursor?.since_epoch ?? now - 29 * 86400;
  const until = cursor?.after_id ? cursor.until_epoch : now;
  const after = await page(since, until, cursor?.after_id ?? null);
  await checked(
    db.from("stripe_reconciliation_cursors").upsert({
      scope,
      since_epoch: after ? since : Math.max(since, until - 900),
      until_epoch: until,
      after_id: after,
    }),
  );
}

export async function reconcileClosedCheckout(
  session: Stripe.Checkout.Session,
  eventType: string,
) {
  const metadata = session.metadata ?? {};
  if (session.payment_status === "paid") return;
  if (
    session.status !== "expired" &&
    !(
      eventType === "checkout.session.async_payment_failed" &&
      session.status === "complete"
    )
  )
    return;
  // Memberships can own an incomplete subscription. The provider confirmation is
  // required before replacing it, so a closed Checkout alone cannot cancel it.
  if (metadata["type"] === "trybe_membership" && session.subscription) {
    await observeStripeState({
      p_scope: "platform",
      p_id: session.id,
      p_kind: "checkout",
      p_status: "subscription_reconciliation_required",
      p_observed_at: new Date().toISOString(),
    });
    return;
  }
  if (metadata["type"] === "trybe_membership")
    await checked(
      db
        .from("creator_orders")
        .update({ state: "cancelled", billing_status: "incomplete_expired" })
        .eq("checkout_id", session.id)
        .eq("state", "pending")
        .is("subscription_id", null),
    );
  if (metadata["type"] === "program")
    await checked(
      db
        .from("program_orders")
        .update({ status: "cancelled" })
        .eq("checkout_id", session.id)
        .eq("status", "pending")
        .is("paid_at", null),
    );
  if (
    ["booking", "private_deposit"].includes(metadata["type"] ?? "") &&
    metadata["holdId"] &&
    metadata["userId"]
  )
    await checked(
      db.rpc("release_private_hold", {
        p_id: metadata["holdId"],
        p_member_id: metadata["userId"],
      }),
    );
}

export async function reconcilePrivateBalanceFailure(
  stripe: Stripe,
  id: string,
) {
  const started = new Date().toISOString();
  const intent = await stripe.paymentIntents.retrieve(id);
  const booking = intent.metadata["bookingId"];
  if (intent.metadata["type"] !== "private_balance" || !booking) return;
  if (intent.status === "succeeded") {
    const { settlePrivateBalance } = await import("./private-payments.server");
    await settlePrivateBalance(stripe, id);
    return;
  }
  if (!["canceled", "requires_payment_method"].includes(intent.status)) return;
  const applied = await observeStripeState({
    p_scope: "platform",
    p_id: id,
    p_kind: "balance",
    p_status: intent.status,
    p_parent_id: booking,
    p_observed_at: started,
  });
  if (applied)
    await checked(
      db
        .from("private_balance_operations")
        .update({
          status: intent.status === "canceled" ? "failed" : "requires_action",
          last_error: intent.status,
        })
        .eq("booking_id", booking)
        .eq("intent_id", id)
        .neq("status", "succeeded"),
    );
}

export function stripeEventObjectId(event: Stripe.Event) {
  const object = event.data.object;
  if (!("id" in object) || typeof object.id !== "string" || !object.id)
    throw new Error("Stripe event object identity unavailable");
  return object.id;
}
