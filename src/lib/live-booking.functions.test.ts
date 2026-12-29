// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const io = vi.hoisted(() => ({ shutdown: vi.fn(), refunds: vi.fn() }));
vi.mock("./recording-control.server", () => ({ completeClassShutdown: io.shutdown }));
vi.mock("./refunds.server", () => ({ processRefundJobs: io.refunds }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database }));

import { createLiveClassCheckout, redeemLiveClassToken, saveLiveClassReservation } from "./live-booking.functions";
import { listClassRegistrations, manageClass } from "./session-management.functions";
import { createTokenCheckout } from "./stripe.functions";

const sessionId = "93f80000-0000-4000-8000-000000000001";
const owner = "93f80000-0000-4000-8000-000000000002";
const other = "93f80000-0000-4000-8000-000000000003";
beforeEach(() => {
  database.from.mockReset();
  database.rpc.mockReset();
  io.shutdown.mockReset();
  io.refunds.mockReset();
});
type Handler = (input: {
  context: { userId: string; supabase: { rpc: ReturnType<typeof vi.fn> } };
  data: { sessionId: string; owner: string; reserved: boolean };
}) => Promise<unknown>;

it("rejects a stale account intent before any reservation, wallet or checkout operation", async () => {
  const rpc = vi.fn();
  for (const operation of [saveLiveClassReservation, redeemLiveClassToken, createLiveClassCheckout]) {
    await expect((operation as unknown as Handler)({
      context: { userId: other, supabase: { rpc } },
      data: { sessionId, owner, reserved: true },
    })).rejects.toThrow("Your account changed");
  }
  expect(rpc).not.toHaveBeenCalled();
  expect(database.rpc).not.toHaveBeenCalled();
  expect(database.from).not.toHaveBeenCalled();
});

it("uses the authenticated reservation RPC for reserve and cancel without financial writes", async () => {
  const rpc = vi.fn().mockResolvedValue({ error: null });
  for (const reserved of [true, false]) {
    await (saveLiveClassReservation as unknown as Handler)({
      context: { userId: owner, supabase: { rpc } },
      data: { sessionId, owner, reserved },
    });
  }
  expect(rpc.mock.calls).toEqual([
    ["set_live_reservation", { p_session: sessionId, p_reserved: true }],
    ["set_live_reservation", { p_session: sessionId, p_reserved: false }],
  ]);
  expect(database.rpc).not.toHaveBeenCalled();
  expect(database.from).not.toHaveBeenCalled();
});

it("rejects a stale trainer roster read or class change before using privileged database access", async () => {
  const rpc = vi.fn();
  const context = { userId: other, supabase: { rpc } };
  await expect((listClassRegistrations as unknown as Handler)({
    context, data: { sessionId, owner, reserved: false },
  })).rejects.toThrow("Your account changed");
  const edit = manageClass as unknown as (input: {
    context: typeof context;
    data: { id: string; owner: string; action: "edit" };
  }) => Promise<unknown>;
  await expect(edit({ context, data: { id: sessionId, owner, action: "edit" } }))
    .rejects.toThrow("Your account changed");
  expect(rpc).not.toHaveBeenCalled();
  expect(database.from).not.toHaveBeenCalled();
});

it("rejects token checkout for a changed wallet account before looking up payment eligibility", async () => {
  const rpc = vi.fn();
  const checkout = createTokenCheckout as unknown as (input: {
    context: { userId: string; supabase: { rpc: typeof rpc } };
    data: { tokens: number; owner: string };
  }) => Promise<unknown>;
  await expect(checkout({
    context: { userId: other, supabase: { rpc } },
    data: { tokens: 1, owner },
  })).rejects.toThrow("Your account changed");
  expect(rpc).not.toHaveBeenCalled();
});

it("combines paid and membership attendance for the rightful trainer without duplicating the roster", async () => {
  const paidMember = "paid-member";
  const includedMember = "included-member";
  const includedFilter = vi.fn().mockResolvedValue({ error: null, data: [
    { user_id: paidMember, attended_at: "2026-12-14T10:00:00Z" },
    { user_id: includedMember, attended_at: null },
  ] });
  database.from.mockImplementation((table: string) => {
    if (table === "live_sessions") return { select: () => ({ eq: () => ({ single: async () => ({
      error: null, data: { trainer_id: owner, price_cents: 500 },
    }) }) }) };
    if (table === "live_room_access") return { select: () => ({ eq: async () => ({
      error: null, data: [{ user_id: paidMember, status: "paid", first_joined_at: null }],
    }) }) };
    if (table === "subscriber_live_access") return { select: () => ({ eq: () => ({ or: includedFilter }) }) };
    if (table === "profiles") return { select: () => ({ in: async () => ({
      error: null, data: [{ id: paidMember, name: "Paid name" }, { id: includedMember, name: "Included name" }],
    }) }) };
    throw new Error("Unexpected database operation");
  });
  await expect((listClassRegistrations as unknown as Handler)({
    context: { userId: owner, supabase: { rpc: vi.fn() } },
    data: { sessionId, owner, reserved: false },
  })).resolves.toEqual([
    { id: paidMember, name: "Paid name", status: "paid", attended: true },
    { id: includedMember, name: "Included name", status: "included with membership", attended: false },
  ]);
  expect(includedFilter).toHaveBeenCalledWith(expect.stringMatching(/^attended_at\.not\.is\.null,hold_until\.gt\./));
});

it("preserves a confirmed cancellation during a room outage and does not re-dispatch refunds on retry", async () => {
  let status = "scheduled";
  const update = vi.fn(({ status: next }: { status: string }) => {
    const filters: Record<string, string> = {};
    const builder = {
      eq: (column: string, value: string) => { filters[column] = value; return builder; },
      select: () => builder,
      maybeSingle: async () => {
        expect(filters).toEqual({ id: sessionId, trainer_id: owner, status });
        status = next;
        return { data: { id: sessionId }, error: null };
      },
    };
    return builder;
  });
  database.from.mockReturnValue({
    select: () => ({ eq: () => ({ single: async () => ({
      data: { trainer_id: owner, status }, error: null,
    }) }) }),
    update,
  });
  const cancel = manageClass as unknown as (input: {
    context: { userId: string };
    data: { id: string; owner: string; action: "cancel" | "end" };
  }) => Promise<unknown>;
  io.shutdown.mockRejectedValueOnce(new Error("interrupted")).mockResolvedValueOnce(true);
  io.refunds.mockResolvedValue({ paused: true });
  const request = { context: { userId: owner }, data: { owner, id: sessionId, action: "cancel" as const } };
  await expect(cancel(request)).resolves.toEqual({ ok: true, roomShutdownPending: true });
  await expect(cancel(request)).resolves.toEqual({ ok: true, roomShutdownPending: false });
  await expect(cancel({ ...request, data: { ...request.data, action: "end" } })).rejects.toThrow("different final status");
  expect(update).toHaveBeenCalledExactlyOnceWith({ status: "cancelled" });
  expect(io.refunds).toHaveBeenCalledTimes(1);
  expect(io.shutdown).toHaveBeenCalledTimes(2);
});

it("pauses new wallet funding and private deposits before database or Stripe work", async () => {
  const { createBookingCheckout } = await import("./stripe.functions");
  vi.stubEnv("STRIPE_NEW_COLLECTION_PAUSED", "true");
  try {
    const rpc = vi.fn();
    const request = { data: { owner, trainerId: other, tokens: 1 }, context: { userId: owner, supabase: { rpc } } };
    for (const action of [createTokenCheckout, createBookingCheckout]) {
      await expect((action as (args: unknown) => Promise<unknown>)(request))
        .rejects.toThrow("New paid purchases are currently unavailable");
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(database.from).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
