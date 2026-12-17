import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const count = z.number().int().nonnegative().safe();
const preview = z.object({
  asOf: z.iso.datetime({ offset: true }),
  unlinkedRecordingCandidates: count,
  olderDiscoveryObservations: count,
  deletionCasesAtTarget: count,
  deletionCasesOnHold: count,
});

export const getRetentionReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { runtimeEnv } = await import("./runtime-env.server");
    if (context.userId !== data.owner || runtimeEnv("PROGRAM_TERMS_OWNER_ID") !== data.owner)
      throw new Error("Founder access required");
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || role.data !== true) throw new Error("Founder access required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const report = await db.rpc("retention_review_preview");
    if (report.error) throw new Error("Retention preview unavailable");
    return preview.parse(report.data);
  });
