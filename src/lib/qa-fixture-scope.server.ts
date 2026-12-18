import { runtimeEnv } from "./runtime-env.server";

export const QA_ORIGIN = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
export const QA_DATABASE = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
export const QA_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function qaFixtureRuntime() {
  return runtimeEnv("APP_ORIGIN") === QA_ORIGIN &&
    runtimeEnv("SUPABASE_URL") === QA_DATABASE &&
    runtimeEnv("CREATOR_MEMBERSHIPS_ENABLED") === "false" &&
    runtimeEnv("STRIPE_EXPECTED_MODE") === "test" &&
    runtimeEnv("STRIPE_AUTO_RECONCILE_TRANSFERS") === "false" &&
    runtimeEnv("STRIPE_RECONCILIATION_ENABLED") === "false" &&
    runtimeEnv("LIVEKIT_QA_ATTENDANCE_ONLY") === "true" &&
    runtimeEnv("LIVEKIT_QA_SANDBOX_PAYMENTS") !== "true";
}
