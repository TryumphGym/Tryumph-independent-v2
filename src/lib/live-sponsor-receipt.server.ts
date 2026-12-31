import { z } from "zod";
import { runtimeEnv } from "@/lib/runtime-env.server";

const sourceName = z.string().regex(/^[a-z0-9_-]{2,40}$/);
const cents = z.number().int().min(0).max(2_147_483_647);
const receipt = z.strictObject({
  source: sourceName,
  receiptReference: z.string().regex(/^[A-Za-z0-9._:-]{3,200}$/),
  deliverySlot: z.uuid(),
  revision: z.number().int().min(1).max(2_147_483_647),
  evidenceReference: z.string().trim().min(1).max(250).regex(/^[A-Za-z0-9._:/-]+$/),
  grossCents: cents,
  feeCents: cents,
  timestamp: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
}).refine((event) => event.feeCents <= event.grossCents);

const maximumBodyBytes = 8192;
const signingWindowMs = 300_000;

async function readBoundedBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const bytes = new Uint8Array(maximumBodyBytes);
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return bytes.slice(0, length);
      if (length + part.value.byteLength > maximumBodyBytes) {
        await reader.cancel();
        return null;
      }
      bytes.set(part.value, length);
      length += part.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function handleLiveSponsorReceipt(request: Request): Promise<Response> {
  if (runtimeEnv("LIVE_SPONSOR_RECEIPTS_ENABLED") !== "true")
    return new Response("Not found", { status: 404 });

  const source = sourceName.safeParse(runtimeEnv("LIVE_SPONSOR_RECEIPT_SOURCE"));
  const secret = runtimeEnv("LIVE_SPONSOR_RECEIPT_SECRET");
  // Keep the live sponsor trust boundary separate from on-demand advertising.
  if (!source.success || !secret || secret.length < 32
    || secret === runtimeEnv("AD_SETTLEMENT_WEBHOOK_SECRET"))
    return new Response("Live sponsorship receipts not configured", { status: 503 });

  const signature = request.headers.get("x-tryumph-signature") ?? "";
  if (!/^[a-f0-9]{64}$/i.test(signature))
    return new Response("Unauthorized", { status: 401 });

  const body = await readBoundedBody(request);
  if (!body) return new Response("Receipt too large", { status: 413 });

  const signatureBytes = new Uint8Array(32);
  for (let index = 0; index < signatureBytes.length; index++)
    signatureBytes[index] = Number.parseInt(signature.slice(index * 2, index * 2 + 2), 16);
  const signingKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  if (!(await crypto.subtle.verify("HMAC", signingKey, signatureBytes, body)))
    return new Response("Unauthorized", { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return new Response("Invalid receipt", { status: 400 });
  }
  const event = receipt.safeParse(payload);
  if (!event.success || event.data.source !== source.data
    || Math.abs(Date.now() - event.data.timestamp) > signingWindowMs)
    return new Response("Invalid receipt", { status: 400 });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await supabaseAdmin.rpc("record_live_sponsor_reconciliation", {
    p_source: event.data.source,
    p_receipt: event.data.receiptReference,
    p_slot: event.data.deliverySlot,
    p_revision: event.data.revision,
    p_evidence: event.data.evidenceReference,
    p_gross: event.data.grossCents,
    p_fee: event.data.feeCents,
  });
  // Permit retries after transient failures or out-of-order delivery. The RPC
  // owns replay identity, receipt order and eligible delivery attribution.
  if (result.error || typeof result.data !== "string")
    return new Response("Receipt could not be recorded", { status: 503 });

  return Response.json({ accepted: true }, { headers: { "Cache-Control": "no-store" } });
}
