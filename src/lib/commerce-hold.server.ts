import { runtimeEnv } from "./runtime-env.server";

export function isProductionStripeRuntime() {
  const origin = runtimeEnv("APP_ORIGIN");
  return origin === "https://tryumphgym.com" ||
    origin === "https://www.tryumphgym.com" ||
    runtimeEnv("SUPABASE_URL") === "https://ptdoswinanmsldyefsjs.supabase.co";
}

const productionReleaseFlags = {
  wallet: "STRIPE_LIVE_WALLET_ENABLED",
  dropIn: "STRIPE_LIVE_DROP_IN_ENABLED",
  privateTraining: "STRIPE_LIVE_PRIVATE_TRAINING_ENABLED",
  connectOnboarding: "STRIPE_LIVE_CONNECT_ONBOARDING_ENABLED",
  transfers: "STRIPE_LIVE_TRANSFERS_ENABLED",
  refunds: "STRIPE_LIVE_REFUNDS_ENABLED",
} as const;

export function productionStripeOperationPaused(operation: keyof typeof productionReleaseFlags) {
  return isProductionStripeRuntime() && runtimeEnv(productionReleaseFlags[operation]) !== "true";
}

/** Holds new collection. Existing entitlement, event processing and refund handling stay available. */
export function newCollectionPaused(operation?: "wallet" | "dropIn" | "privateTraining") {
  const hold = runtimeEnv("STRIPE_NEW_COLLECTION_PAUSED");
  return hold === "true" || (isProductionStripeRuntime() && hold !== "false") ||
    (operation !== undefined && productionStripeOperationPaused(operation));
}

export function requireNewCollection(operation?: "wallet" | "dropIn" | "privateTraining") {
  if (newCollectionPaused(operation)) throw new Error("New paid purchases are currently unavailable.");
}
