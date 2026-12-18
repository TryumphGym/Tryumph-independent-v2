import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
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
    setResponseHeader("Cache-Control", "private, no-store");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const report = await db.rpc("retention_review_preview");
    if (report.error) throw new Error("Retention preview unavailable");
    return preview.parse(report.data);
  });
