import { useEffect, useRef, useState } from "react";
import {
  loadStripe,
  type Stripe,
  type StripeCardElement,
} from "@stripe/stripe-js";
import { getPrivatePaymentState } from "@/lib/private-payments.functions";

/** This component never creates a payment. It can authenticate only the existing
 * balance intent created after provider-verified two-party attendance. */
export function PrivatePaymentGate(props: { room: string; owner: string }) {
  return <PrivatePaymentForOwner key={`${props.owner}:${props.room}`} {...props} />;
}

function PrivatePaymentForOwner({ room, owner }: { room: string; owner: string }) {
  const [state, setState] = useState(
    "Waiting for both participants to enter. Your balance has not been charged.",
  );
  const [secret, setSecret] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [replace, setReplace] = useState(false),
    [cardReady, setCardReady] = useState(false);
  const alive = useRef(false);
  const inFlight = useRef(false);
  const currentGrant = useRef<string | null>(null);
  const cardHost = useRef<HTMLDivElement>(null),
    card = useRef<StripeCardElement | null>(null),
    stripe = useRef<Stripe | null>(null);
  useEffect(() => {
    alive.current = true;
    let active = true,
      running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      try {
        const result = await getPrivatePaymentState({ data: { room, owner } });
        if (active) {
          currentGrant.current = result.clientSecret;
          setSecret(result.clientSecret);
          if (!result.clientSecret) setReplace(false);
          setState(
            result.status === "paid"
              ? "Payment confirmed. Your session is ready."
              : result.status === "payment_failed"
                ? "The balance payment was cancelled. Session access remains locked; cancel from your account for a full refund."
                : result.status === "credential_hold"
                  ? "Session paused for trainer credential verification. You can request a full refund from your account."
                  : result.clientSecret
                    ? "The balance needs your payment confirmation before the session can start."
                    : "Waiting for both participants and confirmed balance payment. Camera and audio remain off until confirmed.",
          );
        }
      } catch {
        if (active) {
          currentGrant.current = null;
          setSecret(null);
          setReplace(false);
          setState("Unable to confirm payment status. Session access remains locked. Rechecking automatically.");
        }
      } finally {
        running = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => {
      active = false;
      alive.current = false;
      currentGrant.current = null;
      clearInterval(timer);
    };
  }, [owner, room]);
  useEffect(() => {
    let active = true;
    setCardReady(false);
    if (!replace || !secret) return;
    const key = import.meta.env["VITE_STRIPE_PUBLISHABLE_KEY"];
    if (!key) {
      setState(
        "Payment confirmation is not configured. Contact support; session access remains locked.",
      );
      return;
    }
    void loadStripe(key).then((client) => {
      if (!active || !cardHost.current) return;
      if (!client) throw new Error("Cannot load payment form.");
      stripe.current = client;
      card.current = client.elements().create("card");
      card.current.mount(cardHost.current);
      setCardReady(true);
    }).catch(() => {
      if (active) setState("Could not load the replacement card form. Choose the saved card or try again.");
    });
    return () => {
      active = false;
      card.current?.destroy();
      card.current = null;
    };
  }, [replace, secret]);
  async function confirm() {
    if (!secret || currentGrant.current !== secret || inFlight.current || (replace && !card.current)) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const key = import.meta.env["VITE_STRIPE_PUBLISHABLE_KEY"];
      if (!key) throw new Error("Payment confirmation is not configured. Contact support.");
      const client = stripe.current ?? (await loadStripe(key));
      if (!alive.current || currentGrant.current !== secret) return;
      if (!client) throw new Error("Cannot load secure payment confirmation.");
      const replacementCard = replace ? card.current : null;
      if (replace && !replacementCard) return;
      const result = await client.confirmCardPayment(
        secret,
        replacementCard ? { payment_method: { card: replacementCard } } : undefined,
      );
      if (!alive.current || currentGrant.current !== secret) return;
      if (result.error) throw new Error(result.error.message ?? "Payment confirmation failed");
      currentGrant.current = null;
      setSecret(null);
      setState("Payment submitted. Waiting for secure confirmation.");
    } catch (error) {
      if (alive.current && currentGrant.current === secret)
        setState(error instanceof Error ? error.message : "Payment failed");
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section
      className="card space-y-3 p-4"
      aria-label="Private session payment"
    >
      <p role="status" className="text-sm">
        {state}
      </p>
      {secret && (
        <>
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={() => setReplace((x) => !x)}
          >
            {replace ? "Use saved card" : "Use another card"}
          </button>
          {replace && (
            <div
              ref={cardHost}
              className="rounded border bg-white p-4"
              aria-label="Secure card details"
            />
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (replace && !cardReady)}
            onClick={() => void confirm()}
          >
            {busy ? "Confirming…" : "Confirm remaining balance"}
          </button>
        </>
      )}
    </section>
  );
}
