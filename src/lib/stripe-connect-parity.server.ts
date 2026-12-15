import { runtimeEnv } from "./runtime-env.server";

export function stripeConnectParityVisible(userId: string) {
  return runtimeEnv("PROGRAM_TERMS_OWNER_ID") === userId &&
    runtimeEnv("APP_ORIGIN") === "https://tryumph-qa.mackenzie-anne-ryan.workers.dev" &&
    runtimeEnv("SUPABASE_URL") === "https://nrnivekaxbmkkpvyuwyp.supabase.co" &&
    runtimeEnv("STRIPE_EXPECTED_MODE") === "test" &&
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") === "false";
}
