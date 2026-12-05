import type Stripe from "stripe";

export const stripeV2AccountEvents = [
  "v2.core.account.created",
  "v2.core.account.updated",
  "v2.core.account.closed",
  "v2.core.account[requirements].updated",
  "v2.core.account[configuration.recipient].updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
] as const;

type AccountState = "ready" | "restricted" | "deleted";
type AccountObservation = {
  accountId: string;
  trainerId: string;
  status: AccountState;
  observedAt: string;
};

type AccountNoticeStore = {
  trainerForAccount(accountId: string): Promise<string | null>;
  processEvent(eventId: string, dispatch: () => Promise<void>): Promise<void>;
  observeAccount(observation: AccountObservation): Promise<void>;
};

export class StripeV2NoticeError extends Error {
  constructor(
    public readonly status: 400 | 401,
    message: string,
  ) {
    super(message);
  }
}

function recipientState(account: Stripe.V2.Core.Account): AccountState {
  if (account.closed === true) return "deleted";
  const recipient = account.configuration?.recipient;
  const balance = recipient?.capabilities?.stripe_balance;
  return account.applied_configurations?.includes("recipient") &&
    recipient?.applied === true &&
    balance?.stripe_transfers?.status === "active" &&
    balance.payouts?.status === "active"
    ? "ready"
    : "restricted";
}

/** Sandbox candidate. The supplied store records account state only. */
export async function processStripeV2AccountNotice(
  stripe: Stripe,
  delivery: { body: string; signature: string },
  config: { signingSecret: string; expectedContext: string | null },
  store: AccountNoticeStore,
) {
  if (!config.signingSecret) throw new Error("Thin event secret is missing");
  let event: Stripe.V2.Core.EventNotification;
  try {
    event = await stripe.parseEventNotificationAsync(
      delivery.body,
      delivery.signature,
      config.signingSecret,
    );
  } catch {
    throw new StripeV2NoticeError(401, "Invalid thin event signature");
  }
  if (
    event.object !== "v2.core.event" ||
    event.livemode !== false ||
    (event.context?.toString() ?? null) !== config.expectedContext
  ) {
    throw new StripeV2NoticeError(400, "Unexpected thin event mode or context");
  }
  if (!(stripeV2AccountEvents as readonly string[]).includes(event.type))
    return "ignored";

  const related = "related_object" in event ? event.related_object : null;
  if (
    related?.type !== "v2.core.account" ||
    !("id" in related) ||
    typeof related.id !== "string" ||
    !/^acct_[A-Za-z0-9]+$/.test(related.id) ||
    !/^evt_[A-Za-z0-9_]+$/.test(event.id)
  )
    throw new StripeV2NoticeError(400, "Unexpected thin event identity");
  const accountId = related.id;
  const trainerId = await store.trainerForAccount(accountId);
  if (!trainerId) return "unmapped";

  await store.processEvent(event.id, async () => {
    const observedAt = new Date().toISOString();
    // Use the SDK endpoint and mapped ID, never the payload's related_object.url.
    const account = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ["configuration.recipient", "requirements"],
    });
    if (
      account.object !== "v2.core.account" ||
      account.id !== accountId ||
      account.livemode !== false
    )
      throw new Error("Unexpected Stripe account response");
    if (event.type === "v2.core.account.closed" && account.closed !== true)
      throw new Error("Stripe account closure has not been verified");
    await store.observeAccount({
      accountId,
      trainerId,
      status: recipientState(account),
      observedAt,
    });
  });
  return "handled";
}
