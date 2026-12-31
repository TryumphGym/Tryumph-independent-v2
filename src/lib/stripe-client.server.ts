import Stripe from "stripe";
import { isProductionStripeRuntime, productionStripeOperationPaused } from "./commerce-hold.server";
import { runtimeEnv } from "./runtime-env.server";

export const STRIPE_API_VERSION =
  "2026-11-18.endive" satisfies Stripe.LatestApiVersion;

export function requireStripeMode(
  key: string | undefined,
  expected: string | undefined,
  qa: boolean,
) {
  if (!key) throw new Error("Stripe not configured");
  const mode = expected || (qa ? "test" : "live");
  if ((mode !== "test" && mode !== "live") || (qa && mode !== "test"))
    throw new Error("Invalid Stripe runtime mode");
  if (!key.startsWith(`sk_${mode}_`) && !key.startsWith(`rk_${mode}_`))
    throw new Error("Stripe key does not match the runtime mode");
  return mode === "live";
}

export function stripeRuntimeIsQa() {
  return (runtimeEnv("APP_ORIGIN")?.startsWith("https://tryumph-qa.") ?? false) ||
    runtimeEnv("SUPABASE_URL")?.includes("nrnivekaxbmkkpvyuwyp.supabase.co") === true;
}

export function qaTransferDispatchPaused() {
  if (!stripeRuntimeIsQa()) return false;
  if (
    runtimeEnv("APP_ORIGIN") !== "https://tryumph-qa.mackenzie-anne-ryan.workers.dev" ||
    runtimeEnv("SUPABASE_URL") !== "https://nrnivekaxbmkkpvyuwyp.supabase.co" ||
    runtimeEnv("STRIPE_QA_TRANSFERS_ENABLED") !== "true" ||
    runtimeEnv("STRIPE_EXPECTED_MODE") !== "test" ||
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") !== "false"
  ) return true;
  try {
    requireStripeMode(runtimeEnv("STRIPE_SECRET_KEY"), "test", true);
    return false;
  } catch {
    return true;
  }
}

export function createStripeClient() {
  const key = runtimeEnv("STRIPE_SECRET_KEY");
  const expected = runtimeEnv("STRIPE_EXPECTED_MODE");
  const qa = stripeRuntimeIsQa();
  if (isProductionStripeRuntime() && (qa || expected !== "live" ||
    runtimeEnv("APP_ORIGIN") !== "https://tryumphgym.com" ||
    runtimeEnv("SUPABASE_URL") !== "https://ptdoswinanmsldyefsjs.supabase.co"))
    throw new Error("Invalid Stripe production configuration");
  const live = requireStripeMode(key, expected, qa);
  return { stripe: new Stripe(key!, { apiVersion: STRIPE_API_VERSION }), live };
}

export function trainerTransferDispatchPaused() {
  return productionStripeOperationPaused("transfers") || qaTransferDispatchPaused();
}

export function requireTrainerTransferDispatch() {
  if (productionStripeOperationPaused("transfers")) throw new Error("Trainer transfers are paused.");
  if (qaTransferDispatchPaused()) throw new Error("Trainer transfers are paused in QA.");
}

export function refundDispatchPaused() {
  if (productionStripeOperationPaused("refunds")) return true;
  if (!stripeRuntimeIsQa()) return false;
  if (runtimeEnv("APP_ORIGIN") !== "https://tryumph-qa.mackenzie-anne-ryan.workers.dev" ||
    runtimeEnv("SUPABASE_URL") !== "https://nrnivekaxbmkkpvyuwyp.supabase.co" ||
    runtimeEnv("STRIPE_QA_REFUNDS_ENABLED") !== "true" ||
    runtimeEnv("STRIPE_EXPECTED_MODE") !== "test") return true;
  try {
    requireStripeMode(runtimeEnv("STRIPE_SECRET_KEY"), "test", true);
    return false;
  } catch {
    return true;
  }
}

export function stripeEventScopeMatches(
  event: Pick<Stripe.Event, "livemode" | "account">,
  live: boolean,
  connected: boolean,
) {
  return (
    event.livemode === live &&
    (connected ? event.account?.startsWith("acct_") === true : !event.account)
  );
}
