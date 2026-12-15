import type Stripe from "stripe";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  observeStripeState,
  scanStripePages,
} from "./stripe-reconciliation.server";

async function checked<T>(result: PromiseLike<{ data: T; error: unknown }>) {
  const { data, error } = await result;
  if (error) throw error;
  return data;
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function reconcileStripeTransfer(
  stripe: Stripe,
  transferId: string,
) {
  const observed = new Date().toISOString();
  const transfer = await stripe.transfers.retrieve(transferId);
  if (transfer.id !== transferId) throw new Error("Stripe transfer mismatch");
  const destination =
    typeof transfer.destination === "string"
      ? transfer.destination
      : transfer.destination?.id;
  if (!destination || transfer.currency !== "usd") return;
  const trainer = await checked(
    db
      .from("trainer_accounts")
      .select("user_id,slug")
      .eq("stripe_account_id", destination)
      .maybeSingle(),
  );
  if (!trainer) return;
  const metadata = transfer.metadata;
  const earningId = metadata["earning_id"];
  const legacy = await checked(
    (earningId && uuid.test(earningId)
      ? db.from("trainer_earnings").select("*").eq("id", earningId)
      : db.from("trainer_earnings").select("*").eq("transfer_id", transferId)
    ).maybeSingle(),
  );
  let tracked = false;
  let expectedReversals = 0;
  if (
    legacy &&
    (legacy.trainer_slug === trainer.user_id ||
      legacy.trainer_slug === trainer.slug)
  ) {
    if (
      !legacy.transfer_id &&
      legacy.operation_kind === "transfer" &&
      legacy.operation_key === metadata["tryumph_operation"] &&
      legacy.operation_amount === transfer.amount &&
      legacy.operation_key
    ) {
      await checked(
        db.rpc("finish_earning_operation", {
          p_id: legacy.id,
          p_key: legacy.operation_key,
          p_provider_id: transfer.id,
        }),
      );
      tracked = true;
    } else if (legacy.transfer_id === transferId) {
      tracked = true;
      if (legacy.operation_kind === "reversal" && legacy.operation_key) {
        const reversal = await findReversal(
          stripe,
          transferId,
          legacy.operation_key,
        );
        if (reversal && reversal.amount === legacy.operation_amount)
          await checked(
            db.rpc("finish_earning_operation", {
              p_id: legacy.id,
              p_key: legacy.operation_key,
              p_provider_id: reversal.id,
            }),
          );
      }
    }
    if (tracked)
      expectedReversals =
        (
          await checked(
            db
              .from("trainer_earnings")
              .select("transfer_reversed_cents")
              .eq("id", legacy.id)
              .single(),
          )
        )?.transfer_reversed_cents ?? 0;
  }
  if (!tracked) {
    const group = transfer.transfer_group?.split(":") ?? [];
    const [kind, orderId] = group;
    if (
      (kind === "program" || kind === "membership") &&
      orderId &&
      uuid.test(orderId)
    ) {
      const parent =
        kind === "program"
          ? await checked(
              db
                .from("program_orders")
                .select("trainer_id,destination")
                .eq("id", orderId)
                .maybeSingle(),
            )
          : await checked(
              db
                .from("creator_receipts")
                .select("trainer_id,destination")
                .eq("id", orderId)
                .maybeSingle(),
            );
      if (
        parent?.destination === destination &&
        parent.trainer_id === trainer.user_id
      ) {
        const table =
          kind === "program"
            ? "program_payout_operations"
            : "creator_transfer_operations";
        const finish =
          kind === "program"
            ? "finish_program_payout"
            : "finish_creator_payout";
        const operations =
          (await checked(
            db
              .from(table)
              .select("id,kind,amount,provider_id,transfer_id")
              .eq("order_id", orderId),
          )) ?? [];
        const operation = operations.find(
          (o) =>
            o.kind === "transfer" &&
            (o.provider_id === transfer.id ||
              (!o.provider_id &&
                o.amount === transfer.amount &&
                metadata["tryumph_operation"] ===
                  `${kind === "program" ? "program" : "creator"}-payout:${o.id}`)),
        );
        if (operation) {
          if (!operation.provider_id)
            await checked(
              db.rpc(finish, {
                p_operation: operation.id,
                p_provider: transfer.id,
              }),
            );
          tracked = true;
          for (const op of operations) {
            if (op.kind !== "reversal" || op.transfer_id !== transfer.id)
              continue;
            if (op.provider_id) expectedReversals += op.amount;
            else {
              const reversal = await findReversal(
                stripe,
                transfer.id,
                `${kind === "program" ? "program" : "creator"}-payout:${op.id}`,
              );
              if (reversal && reversal.amount === op.amount) {
                await checked(
                  db.rpc(finish, {
                    p_operation: op.id,
                    p_provider: reversal.id,
                  }),
                );
                expectedReversals += op.amount;
              }
            }
          }
        }
      }
    }
  }
  await observeStripeState({
    p_scope: "platform",
    p_id: transfer.id,
    p_kind: "transfer",
    p_status: !tracked
      ? "unmatched"
      : expectedReversals !== transfer.amount_reversed
        ? "manual_reversal_review"
        : "matched",
    p_amount: transfer.amount - transfer.amount_reversed,
    p_currency: transfer.currency,
    p_parent_id: destination,
    p_trainer_id: trainer.user_id,
    p_observed_at: observed,
  });
}

async function findReversal(stripe: Stripe, transferId: string, key: string) {
  for await (const reversal of stripe.transfers.listReversals(transferId, {
    limit: 100,
  }))
    if (reversal.metadata?.["tryumph_operation"] === key) return reversal;
  return null;
}

export async function reconcileStripeTransfers(stripe: Stripe) {
  await scanStripePages("platform_transfers", async (since, until, after) => {
    const page = await stripe.transfers.list({
      limit: 30,
      created: { gte: since, lte: until },
      ...(after && { starting_after: after }),
    });
    for (const transfer of page.data)
      await reconcileStripeTransfer(stripe, transfer.id);
    return page.has_more ? page.data.at(-1)!.id : null;
  });
}

export async function reconcileKnownStripeTransfers(stripe: Stripe) {
  await scanStripePages("known_transfers", async (_since, _until, after) => {
    const rows = await checked(
      db.rpc("stripe_known_transfer_page", {
        ...(after && { p_after: after }),
      }),
    );
    for (const row of rows ?? []) await reconcileStripeTransfer(stripe, row.id);
    return rows?.length === 15 ? rows.at(-1)!.id : null;
  });
}

export async function assertNoTransferDiscrepancy(destination: string) {
  const rows = await checked(
    db
      .from("stripe_provider_state")
      .select("id")
      .eq("kind", "transfer")
      .eq("parent_id", destination)
      .in("status", ["manual_reversal_review", "unmatched"])
      .limit(1),
  );
  if (rows?.length)
    throw new Error("Stripe transfers require ledger reconciliation");
}
