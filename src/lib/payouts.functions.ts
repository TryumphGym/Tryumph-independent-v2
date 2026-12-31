import { appOrigin } from "./app-origin.server";
import { productionStripeOperationPaused } from "./commerce-hold.server";
import { runtimeEnv } from "./runtime-env.server";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createStripeClient } from "./stripe-client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function stripe() {
  const key = runtimeEnv("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe is not configured yet.");
  return createStripeClient().stripe;
}

// Trainer: create (or reuse) their Stripe payout account and return the bank-linking page.
export const startPayoutOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ owner: z.uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (data.owner !== context.userId) throw new Error("Your account changed. Open payouts again.");
    if (productionStripeOperationPaused("connectOnboarding"))
      throw new Error("Stripe payout onboarding is currently unavailable.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const { data: prof, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", context.userId)
      .single();
    if (profileError || prof?.role !== "trainer")
      throw new Error("Only trainers can set up payouts.");
    const { data: acct, error: accountError } = await supabaseAdmin
      .from("trainer_accounts")
      .select("stripe_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (accountError) throw new Error("Could not verify your linked payout account.");
    const s = stripe();
    const origin = appOrigin();
    let id = acct?.stripe_account_id ?? null;
    if (!id) {
      const email = (context.claims as { email?: string }).email;
      const a = await s.accounts.create(
        {
          type: "express",
          ...(email ? { email } : {}),
          capabilities: { transfers: { requested: true } },
          metadata: { user_id: context.userId },
        },
        { idempotencyKey: `connect:${context.userId}` },
      );
      const accounts = supabaseAdmin.from("trainer_accounts");
      const saved = acct
        ? await accounts.update({ stripe_account_id: a.id }).eq("user_id", context.userId).is("stripe_account_id", null)
        : await accounts.upsert({ user_id: context.userId, stripe_account_id: a.id }, { onConflict: "user_id", ignoreDuplicates: true });
      if (saved.error) throw new Error("Could not save your payout account. Try again.");
      const linked = await supabaseAdmin.from("trainer_accounts").select("stripe_account_id")
        .eq("user_id", context.userId).single();
      if (linked.error || !linked.data?.stripe_account_id)
        throw new Error("Could not verify your linked payout account.");
      id = linked.data.stripe_account_id;
    }
    const link = await s.accountLinks.create({
      account: id,
      type: "account_onboarding",
      refresh_url: `${origin}/studio?section=earnings-payouts&payouts=retry`,
      return_url: `${origin}/studio?section=earnings-payouts&payouts=done`,
    });
    return { url: link.url };
  });

// Trainer: refresh payout status and summarise earnings (all after fees).
export const getPayoutStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ owner: z.uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (data.owner !== context.userId) throw new Error("Your account changed. Open payouts again.");
    const { supabaseAdmin } =
      await import("@/integrations/supabase/client.server");
    const profile = await supabaseAdmin.from("profiles").select("role").eq("id", context.userId).single();
    if (profile.error || profile.data?.role !== "trainer") throw new Error("Trainer payout report access required.");
    const { data: acct, error: accountError } = await supabaseAdmin
      .from("trainer_accounts")
      .select("*")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (accountError) throw new Error("Could not verify your linked payout account.");
    let enabled = false;
    if (acct?.stripe_account_id) {
      const { refreshStripeAccount } = await import("./stripe-reconciliation.server");
      await refreshStripeAccount(stripe(), acct.stripe_account_id, context.userId);
      const current = await supabaseAdmin.from("trainer_accounts").select("payouts_enabled")
        .eq("user_id", context.userId).eq("stripe_account_id", acct.stripe_account_id).maybeSingle();
      if (current.error || !current.data) throw new Error("Your linked account changed. Refresh payouts.");
      enabled = current.data.payouts_enabled;
    }
    const slugs = [context.userId, acct?.slug].filter(Boolean) as string[];
    const { data: rows, error: earningsError } = await supabaseAdmin
      .from("trainer_earnings")
      .select(
        "source, gross_cents, fee_cents, payout_cents, reversal_target_cents, status, created_at",
      )
      .in("trainer_slug", slugs);
    if (earningsError) throw new Error("Unable to load verified earnings");
    const sum = (f: (r: NonNullable<typeof rows>[number]) => boolean) =>
      (rows ?? [])
        .filter(f)
        .reduce(
          (a, r) => a + Math.max(0, r.payout_cents - r.reversal_target_cents),
          0,
        );
    const programResult = await context.supabase.rpc("program_metrics");
    if (
      programResult.error &&
      !["PGRST202", "42883"].includes(programResult.error.code)
    )
      throw new Error("Unable to load program payout totals");
    const programMetrics = Object.values(
      (programResult.data ??
        {}) as unknown as import("./programs").ProgramMetrics,
    );
    const programPending = programMetrics.reduce(
      (n, p) => n + Math.max(0, p.payable - p.transferred),
      0,
    );
    const programTransferred = programMetrics.reduce(
      (n, p) => n + p.transferred,
      0,
    );
    const programPayable = programMetrics.reduce((n, p) => n + p.payable, 0);
    const monthAgo = Date.now() - 30 * 864e5;
    const recent = (rows ?? []).filter(
      (r) => new Date(r.created_at).getTime() >= monthAgo,
    );
    // Real follower count: members whose saved "followed" list includes this coach.
    let followers = 0;
    for (const sl of slugs) {
      const { count } = await supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .contains("extra", { followed: [sl] });
      followers += count ?? 0;
    }
    const membership = await supabaseAdmin
      .from("trybe_memberships")
      .select("user_id", { count: "exact", head: true })
      .eq("trybe_id", `coach-${context.userId}`);
    const trybeMembers = membership.count ?? 0;
    const classCount = await supabaseAdmin
      .from("live_sessions")
      .select("id", { count: "exact", head: true })
      .eq("trainer_id", context.userId)
      .in("status", ["live", "ended"])
      .gte("starts_at", new Date(monthAgo).toISOString())
      .lte("starts_at", new Date().toISOString());
    const privateCount = await supabaseAdmin
      .from("private_session_access")
      .select("checkout_id", { count: "exact", head: true })
      .eq("trainer_id", context.userId)
      .eq("status", "paid")
      .or("payment_version.eq.1,delivered_at.not.is.null");
    const attendance = await supabaseAdmin.rpc("trainer_attendance_count", {
      p_trainer_id: context.userId,
    });
    if (
      membership.error ||
      classCount.error ||
      attendance.error ||
      privateCount.error
    )
      throw new Error("Unable to load verified trainer statistics");
    const financialResult = await supabaseAdmin.rpc(
      "stripe_trainer_financial_summary",
      {
        p_trainer: context.userId,
      },
    );
    if (financialResult.error) throw financialResult.error;
    const financial = financialResult.data as unknown as {
      pendingCents: number;
      availableCents: number;
      transferredCents: number;
      bankPayouts: { currency: string; amount: number }[];
      bankPayoutsTracked: boolean;
    };
    return {
      linked: !!acct?.stripe_account_id,
      enabled,
      onboardingPaused: productionStripeOperationPaused("connectOnboarding"),
      financial,
      pending: sum((r) => r.status === "pending") + programPending,
      paid: sum((r) => r.status === "paid") + programTransferred,
      bySource: {
        oneonone: sum((r) => r.source === "oneonone"),
        live: sum((r) => r.source === "live"),
        ads: sum((r) => r.source === "ads"),
        programs: programPayable,
      },
      fees:
        (rows ?? []).reduce((a, r) => a + r.fee_cents, 0) +
        programMetrics.reduce((n, p) => n + p.fees, 0),
      stats: {
        liveAttendanceMonth: attendance.data ?? 0,
        liveClassesMonth: classCount.count ?? 0,
        oneononeSessions: privateCount.count ?? 0,
        followers,
        trybeMembers,
      },
    };
  });

// Earnings are created only by signed, server-side payment settlement.
// A browser request must never mint a trainer earning or initiate a transfer.
export const recordLiveAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ liveId: z.string() }).parse(d))
  .handler(async () => {
    throw new Error(
      "Live attendance is settled from verified payments, not the browser.",
    );
  });

// Transfer dispatch uses the existing provider operation ledger and environment gates.
export const payOutPending = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ owner: z.uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    if (data.owner !== context.userId) throw new Error("Your account changed. Open operations again.");
    const { data: admin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || !admin) throw new Error("Admins only");
    const { reconcilePendingTrainerTransfers } =
      await import("@/lib/transfer-reconciliation.server");
    return reconcilePendingTrainerTransfers();
  });
