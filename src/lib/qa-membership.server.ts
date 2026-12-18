import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { QA_UUID, qaFixtureRuntime } from "./qa-fixture-scope.server";
import { runtimeEnv } from "./runtime-env.server";
import { requireStripeMode } from "./stripe-client.server";

const record = z.object({
  id: z.uuid(), buyer: z.uuid(), trainer: z.uuid(), tier: z.number().int().min(1).max(3),
  revision: z.number().int().negative(), destination: z.string().regex(/^acct_[A-Za-z0-9]+$/),
  customer: z.string().regex(/^cus_[A-Za-z0-9]+$/),
  opens_at: z.iso.datetime({ offset: true }), closes_at: z.iso.datetime({ offset: true }),
});
export type QaMembershipFixture = z.infer<typeof record>;

export async function readQaMembershipFixture(userId: string) {
  const fixtureId = runtimeEnv("QA_MEMBERSHIP_FIXTURE_ID") ?? "";
  if (!qaFixtureRuntime() || !QA_UUID.test(fixtureId) ||
      runtimeEnv("QA_MEMBERSHIP_CHECKOUT_ENABLED") !== "true") return null;
  requireStripeMode(runtimeEnv("STRIPE_SECRET_KEY"), "test", true);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const result = await db.from("qa_membership_fixtures")
    .select("id,buyer,trainer,tier,revision,destination,customer,opens_at,closes_at")
    .eq("id", fixtureId).eq("buyer", userId).maybeSingle();
  if (result.error) throw new Error("QA membership fixture unavailable");
  if (!result.data) return null;
  const fixture = record.parse(result.data);
  const now = Date.now();
  if (fixture.id !== fixtureId || fixture.buyer !== userId || Date.parse(fixture.opens_at) > now || Date.parse(fixture.closes_at) <= now ||
      Date.parse(fixture.closes_at) > now + 3600_000) return null;
  return fixture;
}

export async function qaMembershipClock(fixture: QaMembershipFixture) {
  const { programStripe } = await import("./program-payments.server");
  const stripe = programStripe();
  const customer = await stripe.customers.retrieve(fixture.customer);
  if (customer.deleted || customer.livemode !== false || customer.metadata["creator_user"] !== fixture.buyer ||
      !customer.test_clock) throw new Error("Synthetic Stripe clock unavailable");
  const clock = await stripe.testHelpers.testClocks.retrieve(
    typeof customer.test_clock === "string" ? customer.test_clock : customer.test_clock.id,
  );
  if (clock.livemode !== false || !Number.isSafeInteger(clock.frozen_time))
    throw new Error("Synthetic Stripe clock unavailable");
  return new Date(clock.frozen_time * 1000).toISOString();
}
