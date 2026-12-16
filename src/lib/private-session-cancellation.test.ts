// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { cancelPrivateSession } from "./session-management.functions";

const fixture = vi.hoisted(() => ({
  rpc: vi.fn(),
  closeRooms: vi.fn(),
  processRefunds: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: fixture.rpc } }));
vi.mock("./maintenance.server", () => ({ closePrivateRooms: fixture.closeRooms }));
vi.mock("./refunds.server", () => ({ processRefundJobs: fixture.processRefunds }));

const owner = "a1980000-0000-4000-8000-000000000021";

beforeEach(() => {
  vi.resetAllMocks();
});

function cancel(userId: string) {
  return cancelPrivateSession({
    data: { owner, checkoutId: "sandbox-booking" },
    context: { userId },
  } as never);
}

it("rejects a stale actor before database or provider work", async () => {
  await expect(cancel("a1980000-0000-4000-8000-000000000022")).rejects.toThrow("account changed");
  expect(fixture.rpc).not.toHaveBeenCalled();
  expect(fixture.closeRooms).not.toHaveBeenCalled();
  expect(fixture.processRefunds).not.toHaveBeenCalled();
});

it("only dispatches recovery jobs after the cancellation commits", async () => {
  const refused = new Error("Cancellation denied");
  fixture.rpc.mockResolvedValue({ error: refused });
  await expect(cancel(owner)).rejects.toThrow(refused);
  expect(fixture.closeRooms).not.toHaveBeenCalled();
  expect(fixture.processRefunds).not.toHaveBeenCalled();

  fixture.rpc.mockResolvedValue({ error: null });
  fixture.closeRooms.mockRejectedValue(new Error("Synthetic LiveKit outage"));
  fixture.processRefunds.mockRejectedValue(new Error("Synthetic Stripe outage"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(cancel(owner)).resolves.toEqual({ ok: true });
    expect(fixture.rpc).toHaveBeenLastCalledWith("cancel_private_session", {
      p_checkout_id: "sandbox-booking",
      p_user_id: owner,
    });
    expect(fixture.closeRooms).toHaveBeenCalledOnce();
    expect(fixture.processRefunds).toHaveBeenCalledOnce();
  } finally {
    log.mockRestore();
  }
});
