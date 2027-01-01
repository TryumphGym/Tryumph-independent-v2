import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getCollectionStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { newCollectionPaused } = await import("./commerce-hold.server");
  const { qaFixtureRuntime } = await import("./qa-fixture-scope.server");
  return { paused: newCollectionPaused("wallet"), qaFixtureRuntime: qaFixtureRuntime() };
});

export const getQaWalletCheckoutStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { qaWalletCheckoutScope } = await import("./qa-wallet.server");
    return { available: qaWalletCheckoutScope(context.userId) !== null };
  });
