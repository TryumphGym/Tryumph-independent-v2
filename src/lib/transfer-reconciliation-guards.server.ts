import type Stripe from "stripe";
export { assertNoTransferDiscrepancy } from "./stripe-transfers.server";

export async function refreshStripeTransferDestination(
  stripe: Stripe,
  destination: string,
) {
  const account = await stripe.accounts.retrieve(destination);
  if (
    account.id !== destination ||
    account.deleted ||
    !account.payouts_enabled ||
    account.capabilities?.transfers !== "active"
  )
    throw new Error("Payout account unavailable");
}
