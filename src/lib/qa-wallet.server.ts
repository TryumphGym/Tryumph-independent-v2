import { QA_UUID, qaFixtureRuntime } from "./qa-fixture-scope.server";
import { runtimeEnv } from "./runtime-env.server";

export function qaWalletCheckoutScope(userId: string, now = Date.now()) {
  const buyer = runtimeEnv("QA_WALLET_CHECKOUT_BUYER");
  const windowEnds = Math.floor(Date.parse(runtimeEnv("QA_WALLET_CHECKOUT_UNTIL") ?? "") / 1000);
  const secondsRemaining = windowEnds - Math.floor(now / 1000);
  if (!qaFixtureRuntime() ||
    runtimeEnv("STRIPE_NEW_COLLECTION_PAUSED") !== "true" ||
    !/^(sk|rk)_test_/.test(runtimeEnv("STRIPE_SECRET_KEY") ?? "") ||
    !buyer || !QA_UUID.test(buyer) || buyer !== userId ||
    !(secondsRemaining >= 31 * 60 && secondsRemaining <= 60 * 60)) return null;

  // Stripe requires at least 30 minutes until expiration. The same Checkout is
  // returned on retries within the fixture window and cannot outlive it.
  return { expiresAt: windowEnds, idempotencyKey: `qa-wallet:${buyer}:${windowEnds}` };
}
