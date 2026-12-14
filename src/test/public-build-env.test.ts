import { describe, expect, it } from "vitest";
import { checkPublicBuildEnv } from "../../scripts/check-public-build-env";

const supabaseLegacyKey = (role: string) =>
  `fixture.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;

describe("browser build credential boundary", () => {
  it("accepts public Stripe and Supabase configuration, including the legacy anon role", () => {
    expect(() =>
      checkPublicBuildEnv({
        VITE_STRIPE_PUBLISHABLE_KEY: "pk_test_fixture",
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_qa",
        VITE_SUPABASE_URL: "http://127.0.0.1:43179",
        VITE_BUNNY_STREAM_CDN_HOSTNAME: "fixture.invalid",
        VITE_POSTHOG_KEY: "phc_fixture",
        VITE_VAPID_PUBLIC_KEY: "B" + "A".repeat(86),
      }),
    ).not.toThrow();
    expect(() =>
      checkPublicBuildEnv({
        VITE_SUPABASE_PUBLISHABLE_KEY: supabaseLegacyKey("anon"),
      }),
    ).not.toThrow();
  });

  it.each([
    [{ VITE_VAPID_PUBLIC_KEY: "canary" }, "public key"],
    [{ VITE_POSTHOG_KEY: "phx_canary" }, "public PostHog project key"],
    [
      { VITE_SUPABASE_URL: "https://user:canary@example.invalid" },
      "public origin",
    ],
    [
      { VITE_BUNNY_STREAM_CDN_HOSTNAME: "user:canary@example.invalid" },
      "public hostname",
    ],
    [
      { VITE_STRIPE_SECRET_KEY: "secret_canary" },
      "Unrecognized VITE_ variable",
    ],
    [
      { VITE_STRIPE_PUBLISHABLE_KEY: "sk_test_canary" },
      "Stripe publishable key",
    ],
    [
      { VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_canary" },
      "Supabase publishable",
    ],
    [
      { VITE_SUPABASE_PUBLISHABLE_KEY: supabaseLegacyKey("service_role") },
      "Supabase publishable",
    ],
  ])(
    "rejects private configuration without emitting the assigned value",
    (env, message) => {
      expect(() => checkPublicBuildEnv(env)).toThrow(message);
      try {
        checkPublicBuildEnv(env);
      } catch (error) {
        expect(String(error)).not.toContain(Object.values(env)[0]);
      }
    },
  );
});
