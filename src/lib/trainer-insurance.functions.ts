import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isBoundedStorageGrant } from "./storage-grant.server";

const bucket = "trainer-certificates";

export const downloadTrainerInsuranceEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ owner: z.uuid(), id: z.uuid() }))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (context.userId !== data.owner) throw new Error("Account changed");
    const db = context.supabase as unknown as SupabaseClient;
    const access = await db.rpc("account_can_act", { p_id: data.owner, p_content: false });
    if (access.error || access.data !== true) throw new Error("Private evidence access denied");
    // Both the row and the object are read through the caller's RLS.
    const row = await db.from("trainer_insurance_evidence")
      .select("document_path")
      .eq("id", data.id).maybeSingle();
    if (row.error || !row.data) throw new Error("Private evidence access denied");
    const path = z.string().regex(/^[a-f0-9-]{36}\/insurance\/[a-f0-9-]{36}$/).parse(row.data["document_path"]);
    const { runtimeEnv } = await import("./runtime-env.server");
    const storageUrl = runtimeEnv("SUPABASE_URL");
    if (!storageUrl) throw new Error("Private evidence unavailable");
    const maxExpiry = Date.now() + 65_000;
    const grant = await db.storage.from(bucket).createSignedUrl(path, 60, { download: true });
    if (grant.error || !grant.data?.signedUrl ||
      !isBoundedStorageGrant(grant.data.signedUrl, storageUrl, bucket, path, maxExpiry))
      throw new Error("Private evidence unavailable");
    return grant.data.signedUrl;
  });
