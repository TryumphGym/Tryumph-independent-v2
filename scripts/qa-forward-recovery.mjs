// Used only as a separate, reviewed Worker artifact after the QA schema upgrade.
// Delegate application requests to the pinned compatible bundle so database
// privileges, signed PDF review, and account checks stay in the application.
const origin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const database = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
const required = {
  APP_ORIGIN: origin,
  SUPABASE_URL: database,
  STRIPE_EXPECTED_MODE: "test",
  STRIPE_NEW_COLLECTION_PAUSED: "true",
  LIVEKIT_QA_ATTENDANCE_ONLY: "true",
};
const closedGates = [
  "CREATOR_MEMBERSHIPS_ENABLED",
  "PROGRAM_NATIVE_CHECKOUT_ENABLED",
  "PROGRAM_DOWNLOADS_VERIFIED",
  "BUNNY_PROGRAM_MEDIA_VERIFIED",
  "COMMUNITY_PHOTOS_VERIFIED",
  "COMMUNITY_FEED_ADS_VERIFIED",
  "MEMBER_PROGRESS_PHOTOS_ENABLED",
  "MEMBER_PROGRESS_PHOTO_SHARING_ENABLED",
  "LIVE_CLASS_WATER_BREAK_ADS_ENABLED",
  "LIVEKIT_QA_SANDBOX_PAYMENTS",
  "QA_MEMBERSHIP_CHECKOUT_ENABLED",
  "QA_RECORDING_ENABLED",
  "QA_RECORDING_CLEANUP_ENABLED",
  "STRIPE_CONNECT_V2_QA_WEBHOOK_ENABLED",
  "STRIPE_RECONCILIATION_ENABLED",
  "STRIPE_AUTO_RECONCILE_TRANSFERS",
  "STRIPE_QA_TRANSFERS_ENABLED",
  "STRIPE_QA_REFUNDS_ENABLED",
  "ACCOUNT_NOTICE_EMAIL_ENABLED",
  "CONTACT_QA_SENDER_ENABLED",
];

function unavailable() {
  return new Response("QA recovery is temporarily unavailable for this request.", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "300" },
  });
}

export function createQaForwardRecovery(application, withBindings) {
  return {
    fetch(request, env, ctx) {
      const url = new URL(request.url);
      if (url.origin !== origin ||
          Object.entries(required).some(([name, value]) => env?.[name] !== value) ||
          closedGates.some((name) => env?.[name] !== undefined && env[name] !== "false") ||
          env.R2_RECORDINGS || env.RECORDING_IMPORTS) return unavailable();

      let path;
      try {
        path = decodeURIComponent(url.pathname).replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
      } catch {
        return unavailable();
      }
      // Return a retriable response so upstream providers can deliver again.
      // No scheduled or queue handler delegates into the application.
      if (path.startsWith("/api/") && path !== "/api/public/trainers") return unavailable();
      const appEnv = {
        ...required,
        ...Object.fromEntries(closedGates.map((name) => [name, "false"])),
        SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
        PROGRAM_TERMS_OWNER_ID: env.PROGRAM_TERMS_OWNER_ID,
        CREATOR_PORTAL_CONFIGURATION_ID: env.CREATOR_PORTAL_CONFIGURATION_ID,
      };
      return withBindings(appEnv, () => application.fetch(request, appEnv, ctx));
    },
    scheduled() {
      // Leave the configured cron intact while background execution is paused.
    },
    queue(batch) {
      batch.retryAll({ delaySeconds: 300 });
    },
  };
}
