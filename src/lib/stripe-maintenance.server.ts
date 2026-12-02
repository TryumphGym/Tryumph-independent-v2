import type Stripe from "stripe";
import { runtimeEnv } from "./runtime-env.server";
import { createStripeClient } from "./stripe-client.server";
import { dispatchPlatformStripeEvent } from "./stripe-platform-events.server";
import {
  platformStripeEvents,
  processStripeEvent,
  reconcileLinkedStripeAccounts,
  reconcilePrivateBalanceFailure,
  scanStripePages,
} from "./stripe-reconciliation.server";
import {
  reconcileKnownStripeTransfers,
  reconcileStripeTransfers,
} from "./stripe-transfers.server";
import { reconcilePendingTrainerTransfers } from "./transfer-reconciliation.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export async function replayPlatformStripeEvents(
  stripe: Stripe,
  live: boolean,
  types: readonly (typeof platformStripeEvents)[number][],
  events: readonly Stripe.Event[],
) {
  for (const event of [...events].reverse()) {
    if (!(types as readonly string[]).includes(event.type)) continue;
    if (event.livemode !== live || event.account)
      throw new Error("Unexpected Stripe event scope or mode");
    await processStripeEvent(event, () =>
      dispatchPlatformStripeEvent(stripe, event),
    );
  }
}

export async function maintainStripeReconciliation() {
  if (runtimeEnv("STRIPE_RECONCILIATION_ENABLED") !== "true") return;
  const { stripe, live } = createStripeClient();
  // Sweep a stable window. Only advance the durable cursor after the whole page
  // succeeds; verified deliveries and replay share the same idempotent dispatcher.
  const results = await Promise.allSettled([
    ...[platformStripeEvents.slice(0, 16), platformStripeEvents.slice(16)].map(
      (types, index) =>
        scanStripePages(
          `platform_events:${index}`,
          async (since, until, after) => {
            const page = await stripe.events.list({
              types: [...types],
              limit: 35,
              created: { gte: since, lte: until },
              ...(after && { starting_after: after }),
            });
            await replayPlatformStripeEvents(stripe, live, types, page.data);
            return page.has_more ? page.data.at(-1)!.id : null;
          },
        ),
    ),
    reconcileLinkedStripeAccounts(stripe),
    reconcileStripeTransfers(stripe),
    reconcileKnownStripeTransfers(stripe),
    scanStripePages(
      "private_balance_intents",
      async (_since, _until, after) => {
        let query = supabaseAdmin
          .from("private_balance_operations")
          .select("booking_id,intent_id")
          .not("intent_id", "is", null)
          .in("status", ["pending", "processing", "requires_action"])
          .order("booking_id")
          .limit(15);
        if (after) query = query.gt("booking_id", after);
        const { data, error } = await query;
        if (error) throw error;
        for (const row of data)
          await reconcilePrivateBalanceFailure(stripe, row.intent_id!);
        return data.length === 15 ? data.at(-1)!.booking_id : null;
      },
    ),
  ]);
  for (const result of results)
    if (result.status === "rejected")
      console.error("Stripe reconciliation will retry", result.reason);
  // Settlements can be reconstructed without moving funds. Automatic transfers
  // and reversals need their own explicit opt-in.
  if (
    results.every((r) => r.status === "fulfilled") &&
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") === "true"
  )
    await reconcilePendingTrainerTransfers();
}
