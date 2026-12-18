import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const casesPerPage = 25;
const caseStates = ["received", "reviewing", "on_hold"] as const;
const holdReasons = [
  "identity",
  "retention",
  "shared_content",
  "financial",
] as const;

async function assertOperator(
  userId: string,
  supabase: SupabaseClient<Database>,
) {
  const { runtimeEnv } = await import("./runtime-env.server");
  if (runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== userId)
    throw new Error("Founder-only access required");
  const role = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (role.error || role.data !== true)
    throw new Error("Founder-only access required");
}

export const listAccountDeletionReviews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        state: z.enum(caseStates),
        page: z.number().int().nonnegative().max(1_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertOperator(context.userId, context.supabase);
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const offset = data.page * casesPerPage;
    const cases = await supabaseAdmin
      .from("account_deletion_cases")
      .select(
        "case_id,requested_at,review_state,hold_reason,review_revision,updated_at",
      )
      .eq("review_state", data.state)
      .order("requested_at", { ascending: true })
      .order("case_id", { ascending: true })
      .range(offset, offset + casesPerPage);
    if (cases.error)
      throw new Error("Unable to load account deletion review queue");
    return {
      rows: cases.data.slice(0, casesPerPage),
      hasMore: cases.data.length > casesPerPage,
    };
  });

export const reviewAccountDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .discriminatedUnion("state", [
        z.object({
          id: z.uuid(),
          revision: z.number().int().nonnegative(),
          state: z.literal("reviewing"),
        }),
        z.object({
          id: z.uuid(),
          revision: z.number().int().nonnegative(),
          state: z.literal("on_hold"),
          reason: z.enum(holdReasons),
        }),
      ])
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertOperator(context.userId, context.supabase);
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("review_account_deletion_case", {
      p_actor: context.userId,
      p_case_id: data.id,
      p_expected_revision: data.revision,
      p_state: data.state,
      ...(data.state === "on_hold" ? { p_hold_reason: data.reason } : {}),
    });
    if (result.error)
      throw new Error(
        "Unable to save review status. Refresh the case and retry.",
      );
    return result.data;
  });

export const previewAccountDeletionInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid(), id: z.uuid(), revision: z.number().int().nonnegative() }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await (supabaseAdmin as unknown as SupabaseClient).rpc("preview_deletion_case_inventory", {
      p_actor: context.userId, p_case: data.id, p_revision: data.revision,
    });
    if (result.error) throw new Error("The case inventory could not be confirmed");
    const count = z.number().int().safe().nonnegative();
    return z.object({
      linked: z.boolean(), onHold: z.boolean(), fitnessGoals: count, progressEntries: count,
      manualWorkouts: count, knownPrivateObjects: count, authoredPosts: count, ownedTrybes: count,
      privateBookings: count, classPaymentReferences: count,
    }).parse(result.data);
  });
