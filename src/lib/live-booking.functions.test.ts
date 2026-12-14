// @vitest-environment node
import { expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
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

const sessionId = "93f80000-0000-4000-8000-000000000001";
const owner = "93f80000-0000-4000-8000-000000000002";
const other = "93f80000-0000-4000-8000-000000000003";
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
