import type Stripe from "stripe";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { processStripeV2AccountNotice } from "./stripe-connect-v2.server";
import { processStripeEvent } from "./stripe-reconciliation.server";

/** Deliberately has no route or runtime binding. Records candidate state only. */
export async function journalStripeV2AccountNotice(
  stripe: Stripe,
  delivery: { body: string; signature: string },
  config: { signingSecret: string; expectedContext: string | null },
) {
  return processStripeV2AccountNotice(stripe, delivery, config, {
    async trainerForAccount(accountId) {
      const result = await supabaseAdmin
        .from("trainer_accounts")
        .select("user_id")
        .eq("stripe_account_id", accountId)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data?.user_id ?? null;
    },
    processEvent(eventId, dispatch) {
      return processStripeEvent({ id: `v2-account:${eventId}` }, dispatch);
    },
    async observeAccount({ accountId, trainerId, status, observedAt }) {
      const result = await supabaseAdmin.rpc("observe_stripe_v2_account", {
        p_account_id: accountId,
        p_trainer_id: trainerId,
        p_status: status,
        p_observed_at: observedAt,
      });
      if (result.error) throw result.error;
    },
  });
}
