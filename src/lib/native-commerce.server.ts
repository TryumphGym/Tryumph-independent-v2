import { assertNoTransferDiscrepancy, refreshStripeTransferDestination } from "./transfer-reconciliation-guards.server";
import { qaTransferDispatchPaused } from "./stripe-client.server";
import type Stripe from "stripe";
/** Shared Connect execution for program and recurring-invoice ledgers. Claims/targets stay transactional in SQL. */
export async function executeConnectOperation(
  stripe: Stripe,
  op: {
    kind: string;
    amount: number;
    transfer_id: string | null;
    destination: string;
    idempotencyKey: string;
    group: string;
    metadata?: Record<string, string>;
  },
) {
  if (qaTransferDispatchPaused()) throw new Error("Trainer transfers are paused in QA.");
  await assertNoTransferDiscrepancy(op.destination);
  if (op.kind === "reversal") {
    if (!op.transfer_id) throw new Error("Missing original transfer");
    const r = await stripe.transfers.createReversal(
      op.transfer_id,
      { amount: op.amount, metadata: { tryumph_operation: op.idempotencyKey } },
      { idempotencyKey: op.idempotencyKey },
    );
    if (r.amount !== op.amount)
      throw new Error("Reversal confirmation mismatch");
    return r.id;
  }
  if (
    op.kind !== "transfer" ||
    !Number.isSafeInteger(op.amount) ||
    op.amount <= 0
  )
    throw new Error("Invalid payout operation");
  await refreshStripeTransferDestination(stripe, op.destination);
  const t = await stripe.transfers.create(
    {
      amount: op.amount,
      currency: "usd",
      destination: op.destination,
      transfer_group: op.group,
      metadata: { ...op.metadata, tryumph_operation: op.idempotencyKey },
    },
    { idempotencyKey: op.idempotencyKey },
  );
  if (t.amount !== op.amount) throw new Error("Transfer confirmation mismatch");
  return t.id;
}
