const clientVariables = new Set([
  "VITE_BUNNY_STREAM_CDN_HOSTNAME",
  "VITE_POSTHOG_KEY",
  "VITE_POSTHOG_REGION",
  "VITE_STRIPE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_URL",
  "VITE_VAPID_PUBLIC_KEY",
]);

function isPublicSupabaseKey(value: string) {
  if (/^sb_publishable_[\w-]+$/.test(value)) return true;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1]!, "base64url").toString("utf8"),
    );
    return payload?.role === "anon";
  } catch {
    return false;
  }
}

function isPublicOrigin(value: string) {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      url.pathname === "/" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

export function checkPublicBuildEnv(env: Record<string, string>) {
  // Vite embeds prefixed variables in the browser build. Never print a value
  // from the environment on failure, even when setup is incorrect.
  if (Object.keys(env).some((key) => !clientVariables.has(key))) {
    throw new Error(
      "Unrecognized VITE_ variable. Keep private credentials in server bindings.",
    );
  }

  const supabaseKey = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (supabaseKey && !isPublicSupabaseKey(supabaseKey)) {
    throw new Error(
      "VITE_SUPABASE_PUBLISHABLE_KEY needs a Supabase publishable or legacy anon key.",
    );
  }

  const stripeKey = env["VITE_STRIPE_PUBLISHABLE_KEY"];
  if (stripeKey && !/^pk_(?:test|live)_[\w]+$/.test(stripeKey)) {
    throw new Error(
      "VITE_STRIPE_PUBLISHABLE_KEY needs a Stripe publishable key.",
    );
  }

  const supabaseUrl = env["VITE_SUPABASE_URL"];
  if (supabaseUrl && !isPublicOrigin(supabaseUrl)) {
    throw new Error(
      "VITE_SUPABASE_URL needs a public origin without credentials.",
    );
  }

  const cdn = env["VITE_BUNNY_STREAM_CDN_HOSTNAME"];
  if (cdn && !isPublicOrigin(cdn.includes("://") ? cdn : `https://${cdn}`)) {
    throw new Error(
      "VITE_BUNNY_STREAM_CDN_HOSTNAME needs a public hostname without credentials.",
    );
  }

  const posthog = env["VITE_POSTHOG_KEY"];
  if (posthog && !/^phc_[\w-]+$/.test(posthog)) {
    throw new Error("VITE_POSTHOG_KEY needs a public PostHog project key.");
  }

  const vapid = env["VITE_VAPID_PUBLIC_KEY"];
  if (vapid && !/^B[\w-]{86}=?$/.test(vapid)) {
    throw new Error("VITE_VAPID_PUBLIC_KEY needs an uncompressed public key.");
  }
}
