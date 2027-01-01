import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TOKEN_PRICE } from "@/lib/data";
import { useStore } from "@/lib/store";
import { getCollectionStatus, getQaWalletCheckoutStatus } from "@/lib/collection-status.functions";
import { createTokenCheckout } from "@/lib/stripe.functions";
import { PageHeader } from "@/components/Avatar";
import { useUserId } from "@/lib/community";

export const Route = createFileRoute("/wallet")({
  head: () => ({
    meta: [
      { title: "Wallet — Tryumph Gym" },
      {
        name: "description",
        content: "Buy tokens for live class drop-ins. No subscriptions.",
      },
      { property: "og:title", content: "Wallet — Tryumph Gym" },
      { property: "og:description", content: "Pay as you go with tokens." },
    ],
  }),
  loader: () => getCollectionStatus(),
  component: Wallet,
});

function Wallet() {
  const owner = useUserId();
  const { paused, qaFixtureRuntime } = Route.useLoaderData();
  return <WalletForAccount key={owner ?? "public"} owner={owner} paused={paused} qaFixtureRuntime={qaFixtureRuntime} />;
}

function WalletForAccount({ owner, paused: publicHold, qaFixtureRuntime }: {
  owner: string | null;
  paused: boolean;
  qaFixtureRuntime: boolean;
}) {
  const { s, profileStatus, retryProfile } = useStore();
  const accountReady = owner !== null && s.signedIn && s.accountId === owner && profileStatus === "ready";
  const fixture = useQuery({
    queryKey: ["qa-wallet-checkout", owner],
    queryFn: ({ signal }) => getQaWalletCheckoutStatus({ signal }),
    enabled: qaFixtureRuntime && publicHold && accountReady,
    gcTime: 0,
    retry: false,
  });
  const fixtureAvailable = publicHold && accountReady && fixture.data?.available === true;
  const paused = publicHold && !fixtureAvailable;
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<"session" | "checkout">();
  const locked = useRef(false);
  const mounted = useRef(false);
  const popup = useRef<Window | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; popup.current?.close(); };
  }, []);

  useEffect(() => {
    if (accountReady && new URLSearchParams(window.location.search).get("paid")) {
      toast(
        "Confirming your checkout — wallet credits appear after payment verification.",
      );
      window.history.replaceState({}, "", "/wallet");
    }
    return undefined;
  }, [accountReady]);

  const buy = async (n: number) => {
    if (paused || !accountReady || locked.current) return;
    locked.current = true;
    setBusy(true);
    setCheckoutError(undefined);
    const tab = window.self !== window.top ? window.open("", "_blank") : null;
    popup.current = tab;
    try {
      const { url } = await createTokenCheckout({ data: { tokens: n, owner } });
      if (!mounted.current) {
        tab?.close();
        return;
      }
      if (!url) throw new Error("no url");
      popup.current = null;
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e) {
      tab?.close();
      if (!mounted.current) return;
      const msg = e instanceof Error ? e.message : "";
      setCheckoutError(/auth|unauthor|401|sign/i.test(msg) ? "session" : "checkout");
    } finally {
      popup.current = null;
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <div>
      <PageHeader
        eyebrow={paused ? "Account" : "Pay as you go"}
        title="Wallet"
        sub={paused ? "New token purchases are currently unavailable."
          : "Tokens are only for live class drop-ins (1 token = 1 class). 1-on-1s are paid by card. Tokens never expire."}
      />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="card bg-brand p-6 text-primary-foreground">
          <Coins className="h-6 w-6" />
          {accountReady ? <>
            <p className="mt-4 font-display text-5xl font-extrabold">{s.tokens}</p>
            <p>tokens · ${s.tokens * TOKEN_PRICE} value</p>
          </> : owner && profileStatus === "error" ? (
            <div className="mt-4 space-y-2">
              <p role="alert">Could not load your wallet.</p>
              <button type="button" className="btn btn-outline" onClick={retryProfile}>Retry wallet</button>
            </div>
          ) : owner ? <p role="status">Loading your wallet…</p> : (
            <p className="mt-4">Sign in to see your balance.</p>
          )}
        </div>
        {!paused && <div className="grid gap-4 sm:grid-cols-3">
          {(fixtureAvailable ? [1] : [1, 5, 10]).map((n) => (
            <div key={n} className="card p-6 text-center">
              <p className="font-display text-3xl font-bold">{n}</p>
              <p className="text-muted-foreground">token{n > 1 ? "s" : ""}</p>
              {owner ? <button
                type="button"
                className="btn btn-primary mt-4 w-full"
                disabled={!accountReady || busy}
                aria-label={`Buy ${n} token${n === 1 ? "" : "s"} for $${n * TOKEN_PRICE}`}
                onClick={() => buy(n)}
              >
                ${n * TOKEN_PRICE}
              </button> : (
                <Link className="btn btn-outline mt-4 w-full" to="/account"
                  aria-label={`Sign in to buy ${n} token${n === 1 ? "" : "s"} for $${n * TOKEN_PRICE}`}>
                  Sign in · ${n * TOKEN_PRICE}
                </Link>
              )}
            </div>
          ))}
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Stripe processes checkout. Tokens are added after the server verifies payment.
          </p>
        </div>}
      </div>
      {!paused && busy && <p className="mt-4" role="status">Opening secure checkout…</p>}
      {!paused && checkoutError === "session" && <div className="mt-4">
        <p role="alert">Your session expired. Sign in again to open checkout.</p>
        <Link className="underline" to="/account">Sign in</Link>
      </div>}
      {!paused && checkoutError === "checkout" && <p className="mt-4" role="alert">Could not open checkout. Choose a token amount to try again.</p>}
      {accountReady && <><h2 className="mb-3 mt-10 text-xl font-bold">History</h2>
      <div className="card divide-y">
        {s.ledger.length === 0 && (
          <p className="p-6 text-muted-foreground">No transactions yet.</p>
        )}
        {s.ledger.map((l) => (
          <div key={l.id} className="flex justify-between gap-3 p-4 text-sm">
            <span className="min-w-0 break-words">
              {l.label.replace(/^(Payment refund \$\d+\.\d{2})0+$/, "$1")}
              <span className="ml-2 text-muted-foreground">{l.date}</span>
            </span>
            <span
              className={
                l.tokens > 0 ? "text-success" : "text-muted-foreground"
              }
            >
              {l.tokens > 0 ? "+" : ""}
              {l.tokens}
            </span>
          </div>
        ))}
      </div></>}
    </div>
  );
}
