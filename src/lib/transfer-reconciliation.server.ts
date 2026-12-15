import { createStripeClient, qaTransferDispatchPaused } from "./stripe-client.server";
import {
  assertNoTransferDiscrepancy,
  refreshStripeTransferDestination,
} from "./transfer-reconciliation-guards.server";
import { runtimeEnv } from "./runtime-env.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Only an authenticated admin calls this. Amounts and durable operation keys come from locked DB records. */
export async function reconcilePendingTrainerTransfers() {
  if (qaTransferDispatchPaused()) throw new Error("Trainer transfers are paused in QA.");
  const { stripe } = createStripeClient();
  const restored = await supabaseAdmin.rpc("restore_won_disputes", {});
  if (restored.error) throw restored.error;
  const result = await supabaseAdmin
    .from("trainer_earnings")
    .select("id,trainer_slug,transfer_id")
    .in("status", ["pending", "transferring", "reversal_due"])
    .order("created_at")
    .limit(100);
  if (result.error) throw result.error;
  let paid = 0,
    reversed = 0,
    waiting = 0;
  for (const candidate of result.data ?? []) {
    const account = await supabaseAdmin
      .from("trainer_accounts")
      .select("stripe_account_id,payouts_enabled")
      .eq("user_id", candidate.trainer_slug)
      .maybeSingle();
    if (
      !candidate.transfer_id &&
      (!account.data?.stripe_account_id || !account.data.payouts_enabled)
    ) {
      waiting++;
      continue;
    }
    if (account.error) throw account.error;
    if (account.data?.stripe_account_id) {
      try {
        await assertNoTransferDiscrepancy(account.data.stripe_account_id);
      } catch (error) {
        console.error("Earning operation paused", candidate.id, error);
        waiting++;
        continue;
      }
    }
    const claim = await supabaseAdmin.rpc("claim_earning_operation", {
      p_id: candidate.id,
    });
    if (claim.error) throw claim.error;
    const row = claim.data?.[0];
    if (!row?.operation_key || !row.operation_amount) {
      waiting++;
      continue;
    }
    let confirmation: string;
    if (row.operation_kind === "reversal" && row.transfer_id) {
      const reversal = await stripe.transfers.createReversal(
        row.transfer_id,
        {
          amount: row.operation_amount,
          metadata: { tryumph_operation: row.operation_key },
        },
        { idempotencyKey: row.operation_key },
      );
      confirmation = reversal.id;
      reversed++;
    } else {
      await refreshStripeTransferDestination(
        stripe,
        account.data!.stripe_account_id!,
      );
      const transfer = await stripe.transfers.create(
        {
          amount: row.operation_amount,
          currency: "usd",
          destination: account.data!.stripe_account_id!,
          metadata: {
            earning_id: row.id,
            tryumph_operation: row.operation_key,
          },
        },
        { idempotencyKey: row.operation_key },
      );
      confirmation = transfer.id;
      paid++;
    }
    const saved = await supabaseAdmin.rpc("finish_earning_operation", {
      p_id: row.id,
      p_key: row.operation_key,
      p_provider_id: confirmation,
    });
    if (saved.error) throw saved.error;
  }
  const { reconcileProgramTransfers } =
    await import("./program-payments.server");
  const programs = await reconcileProgramTransfers(stripe);
  const { reconcileCreatorTransfers } =
    await import("./creator-payments.server");
  const creators = await reconcileCreatorTransfers(stripe);
  return {
    paid: paid + programs.paid + creators.paid,
    reversed: reversed + programs.reversed + creators.reversed,
    waiting: waiting + programs.waiting + creators.waiting,
  };
}
