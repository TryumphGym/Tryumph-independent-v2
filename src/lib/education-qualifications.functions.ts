import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const identities = z.object({ owner: z.uuid(), subject: z.uuid() });
const kind = z.enum(["author", "reviewer"]);
const scope = z.enum(["fitness_education", "clinical_education"]);
const date = z.iso.datetime({ offset: true });
const desk = z.object({
  name: z.string(),
  role: z.string(),
  records: z.array(z.object({
    id: z.uuid(), kind, scope, verifiedAt: date, expiresAt: date, revokedAt: date.nullable(),
  })),
}).nullable();

export const readEducationQualifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(identities)
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await (supabaseAdmin as unknown as SupabaseClient)
      .rpc("read_education_qualification_desk", { p_actor: context.userId, p_subject: data.subject });
    if (result.error) throw new Error("Could not load education qualifications");
    return desk.parse(result.data);
  });

const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("attest"), scope, reference: z.string().trim().min(1).max(500), expiresAt: date }),
  z.object({ action: z.literal("revoke"), qualification: z.uuid() }),
]);

export const changeEducationQualification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(identities.extend({ kind, requestId: z.uuid() }).and(change))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { requireFounderAccess } = await import("./founder-access.server");
    await requireFounderAccess(context.userId, data.owner, context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await (supabaseAdmin as unknown as SupabaseClient).rpc("manage_education_qualification", {
      p_actor: context.userId, p_subject: data.subject, p_kind: data.kind, p_action: data.action,
      p_request: data.requestId, p_qualification: data.action === "revoke" ? data.qualification : null,
      p_scope: data.action === "attest" ? data.scope : null, p_reference: data.action === "attest" ? data.reference : null,
      p_expires: data.action === "attest" ? data.expiresAt : null,
    });
    if (result.error) throw new Error("Could not confirm the qualification action");
    return z.uuid().parse(result.data);
  });
