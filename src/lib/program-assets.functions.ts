import { isBoundedStorageGrant } from "./storage-grant.server";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const registerProgramAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ owner: z.uuid(),
        path: z.string().min(38).max(300),
        title: z.string().trim().min(1).max(160),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the program again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    if (data.path.split("/")[0] !== context.userId)
      throw new Error("Not your folder");
    const file = await supabaseAdmin.storage
      .from("program-downloads")
      .download(data.path);
    if (file.error || file.data.size > 10485760)
      throw new Error("PDF unavailable or oversized");
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    const sample = new TextDecoder("latin1").decode(bytes);
    if (
      !sample.startsWith("%PDF-") ||
      /\/(JavaScript|JS\b|Launch|EmbeddedFile)/i.test(sample)
    )
      throw new Error(
        "Use a plain PDF without scripts, launch actions or embedded files",
      );
    const r = await context.supabase.rpc("register_program_asset", {
      p_path: data.path,
      p_title: data.title,
    });
    if (r.error) throw new Error(r.error.message);
    return r.data;
  });
export const reviewProgramAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ owner: z.uuid(),
        id: z.string().uuid(),
        status: z.enum(["approved", "rejected"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the program again.");
    const { runtimeEnv } = await import("./runtime-env.server");
    if (
      data.status === "approved" &&
      runtimeEnv("PROGRAM_DOWNLOADS_VERIFIED") !== "true"
    )
      throw new Error(
        "Verify the private PDF security and malware-review workflow before approving downloads",
      );
    const r = await context.supabase.rpc("review_program_asset", {
      p_id: data.id,
      p_status: data.status,
    });
    if (r.error) throw new Error(r.error.message);
    return true;
  });
export const getProgramDownload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ owner: z.uuid(),
        editionId: z.string().uuid(),
        assetId: z.string().uuid(),
        disposition: z.enum(["view", "download"]).default("download"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the program again.");
    setResponseHeader("Cache-Control", "private, no-store");
    const { runtimeEnv } = await import("./runtime-env.server");
    if (runtimeEnv("PROGRAM_DOWNLOADS_VERIFIED") !== "true")
      throw new Error("Protected PDF delivery awaits verified setup");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const storageUrl = runtimeEnv("SUPABASE_URL");
    if (!storageUrl) throw new Error("Download unavailable");
    const access = await supabaseAdmin.rpc("program_asset_access", {
      p_user: context.userId,
      p_edition: data.editionId,
      p_asset: data.assetId,
    });
    if (access.error || !access.data[0])
      throw new Error("Purchased file access denied");
    const asset = access.data[0];
    const deadline =
      asset.deadline === null ? null : Date.parse(asset.deadline);
    const seconds =
      deadline === null
        ? 120
        : Math.min(120, Math.floor((deadline - Date.now()) / 1000));
    if (!Number.isFinite(seconds) || seconds < 1)
      throw new Error("Access expired");
    const maxExpiry = Math.min(deadline ?? Infinity, Date.now() + 125_000);
    const r = await supabaseAdmin.storage
      .from("program-downloads")
      .createSignedUrl(
        asset.path,
        seconds,
        data.disposition === "download" ? { download: true } : undefined,
      );
    if (
      r.error || !r.data?.signedUrl ||
      !isBoundedStorageGrant(
        r.data.signedUrl,
        storageUrl,
        "program-downloads",
        asset.path,
        maxExpiry,
      )
    )
      throw new Error("Download unavailable");
    return r.data.signedUrl;
  });
export const previewProgramAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ owner: z.uuid(), id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open the program again.");
    setResponseHeader("Cache-Control", "private, no-store");
    const { runtimeEnv } = await import("./runtime-env.server");
    const storageUrl = runtimeEnv("SUPABASE_URL");
    if (!storageUrl) throw new Error("Private PDF preview unavailable");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc("program_pdf_review_path", {
      p_user: context.userId,
      p_asset: data.id,
    });
    if (r.error || !r.data)
      throw new Error(
        "Private PDF preview requires ownership or a clean scan and reviewer access",
      );
    const maxExpiry = Date.now() + 125_000;
    const signed = await supabaseAdmin.storage
      .from("program-downloads")
      .createSignedUrl(r.data, 120, {
        // The owner can retrieve their original file before review. Only the
        // independent reviewer branch of the RPC requires a clean scan.
        download: r.data.split("/")[0] === context.userId,
      });
    if (signed.error || !signed.data?.signedUrl ||
      !isBoundedStorageGrant(signed.data.signedUrl, storageUrl, "program-downloads", r.data, maxExpiry))
      throw new Error("Private PDF preview unavailable");
    return signed.data.signedUrl;
  });
