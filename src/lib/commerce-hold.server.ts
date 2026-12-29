import { runtimeEnv } from "./runtime-env.server";

/** Holds new collection. Existing entitlement, event processing and refund handling stay available. */
export function newCollectionPaused() {
  return runtimeEnv("STRIPE_NEW_COLLECTION_PAUSED") === "true";
}

export function requireNewCollection() {
  if (newCollectionPaused()) throw new Error("New paid purchases are currently unavailable.");
}
