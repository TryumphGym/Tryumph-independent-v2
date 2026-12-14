import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { runtimeEnv } from "./runtime-env.server";

export async function requireFounderAccess(
  userId: string,
  expectedId: string,
  client: Pick<SupabaseClient<Database>, "rpc">,
) {
  if (!userId || userId !== expectedId || runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== userId)
    throw new Error("Founder-only access required");

  const [role, active] = await Promise.all([
    client.rpc("has_role", { _user_id: userId, _role: "admin" }),
    client.rpc("account_can_act", { p_id: userId, p_content: false }),
  ]);
  if (role.error || role.data !== true || active.error || active.data !== true)
    throw new Error("Founder-only access required");
}
