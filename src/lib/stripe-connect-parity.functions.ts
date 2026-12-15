import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getStripeConnectParity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ owner: z.uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { stripeConnectParityVisible } = await import("./stripe-connect-parity.server");
    if (data.owner !== context.userId || !stripeConnectParityVisible(context.userId))
      throw new Error("Connect parity is available to the owner in isolated QA.");
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || role.data !== true) throw new Error("Administrator access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("stripe_connect_candidate_parity");
    if (result.error) throw new Error("Could not read Connect parity observations.");
    return result.data;
  });
