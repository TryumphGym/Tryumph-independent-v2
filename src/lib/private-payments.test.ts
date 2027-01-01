// @vitest-environment node
import { ParticipantInfo_State } from "livekit-server-sdk";
import { beforeEach, describe, it, expect, vi } from "vitest";
import type { RoomServiceClient } from "livekit-server-sdk";
const f = vi.hoisted(() => ({
  rows: [] as unknown[],
  rpcs: [] as unknown[],
  calls: [] as string[],
  create: vi.fn(),
  retrieve: vi.fn(),
  enable: vi.fn(),
  env: {} as Record<string, string>,
}));
vi.mock("stripe", () => ({
  default: class {
    paymentIntents = { create: f.create, retrieve: f.retrieve };
  },
}));
vi.mock("./runtime-env.server", () => ({ runtimeEnv: (name: string) => f.env[name] }));
vi.mock("./attendance.server", () => ({ enablePrivateParticipants: f.enable }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (name: string) => {
      f.calls.push(name);
      const result = { data: f.rows.shift(), error: null };
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        is: () => builder,
        update: () => builder,
        single: async () => result,
        maybeSingle: async () => result,
        then: (cb: (v: unknown) => unknown) => Promise.resolve(result).then(cb),
      };
      return builder;
    },
    rpc: async (name: string) => {
      f.calls.push(name);
      return { data: f.rpcs.shift(), error: null };
    },
  },
}));
import { advancePrivateAttendance } from "./private-payments.server";
const room = "oneonone-11111111-1111-4111-8111-111111111111-2026-10-27-09:00";
const trainer = "11111111-1111-4111-8111-111111111111",
  member = "22222222-2222-4222-8222-222222222222";
const b = {
  checkout_id: "cs_deposit",
  trainer_id: trainer,
  member_id: member,
  status: "deposit_paid",
  balance_cents: 7500,
};
function service() {
  return {
    deleteRoom: vi.fn(),
    listParticipants: vi
      .fn()
      .mockResolvedValue([{ identity: trainer, state: ParticipantInfo_State.ACTIVE }, { identity: member, state: ParticipantInfo_State.ACTIVE }]),
  };
}
beforeEach(() => {
  f.env = { STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_EXPECTED_MODE: "test" };
  f.rows = [];
  f.rpcs = [];
  f.calls = [];
  f.create.mockReset();
  f.retrieve.mockReset();
  f.enable.mockReset();
});
describe("private provider orchestration (mocked providers, real orchestration)", () => {
  it("limits a held QA private balance to $15 for the scoped two-party session", async () => {
    const qaTrainer = "aef066d4-3bd6-4c22-905d-64dd13fbe162";
    const qaMember = "454d3acf-8878-4590-8f12-87c3dd908ef5";
    const qaRoom = `oneonone-${qaTrainer}-2027-01-01-12:00`;
    const qb = { ...b, trainer_id: qaTrainer, member_id: qaMember };
    Object.assign(f.env, {
      APP_ORIGIN: "https://tryumph-qa.mackenzie-anne-ryan.workers.dev",
      SUPABASE_URL: "https://nrnivekaxbmkkpvyuwyp.supabase.co",
      STRIPE_NEW_COLLECTION_PAUSED: "true",
      STRIPE_AUTO_RECONCILE_TRANSFERS: "false",
      STRIPE_RECONCILIATION_ENABLED: "false",
      CREATOR_MEMBERSHIPS_ENABLED: "false",
      LIVEKIT_QA_ATTENDANCE_ONLY: "true",
      LIVEKIT_QA_SANDBOX_PAYMENTS: "true",
      LIVEKIT_QA_SANDBOX_ROOM: qaRoom,
      LIVEKIT_QA_SANDBOX_UNTIL: new Date(Date.now() + 600_000).toISOString(),
    });
    const s = service() as unknown as RoomServiceClient;
    f.rows = [qb];
    f.rpcs = [true];
    await advancePrivateAttendance(qaRoom, [qaTrainer, qaMember], s);
    expect(f.create).not.toHaveBeenCalled();
    expect(f.calls).not.toContain("claim_private_balance");

    f.rows = [{ ...qb, balance_cents: 1500 }, { customer_id: "cus_test", payment_method_id: "pm_test" }, null];
    f.rpcs = [true, true, [{ booking_id: qb.checkout_id, operation_key: "balance-fixture", intent_id: null, created_at: new Date().toISOString() }]];
    f.create.mockResolvedValue({ id: "pi_test_balance", status: "requires_action" });
    await advancePrivateAttendance(qaRoom, [qaTrainer, qaMember], s);
    expect(f.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ amount: 1500, confirm: true, off_session: true }),
      { idempotencyKey: "balance-fixture" },
    );
    expect(f.enable).not.toHaveBeenCalled();
  });
  it("does not create a charge for one-party attendance", async () => {
    f.rows = [b];
    const s = service();
    await advancePrivateAttendance(
      room,
      [member],
      s as unknown as RoomServiceClient,
    );
    expect(f.create).not.toHaveBeenCalled();
    expect(f.calls).not.toContain("record_private_both_present");
    expect(f.enable).not.toHaveBeenCalled();
  });
  it("blocks newly expired trainers before charging or enabling media", async () => {
    f.rows = [b];
    f.rpcs = [false];
    const s = service();
    await advancePrivateAttendance(
      room,
      [trainer, member],
      s as unknown as RoomServiceClient,
    );
    expect(s.deleteRoom).toHaveBeenCalledWith(room);
    expect(f.create).not.toHaveBeenCalled();
    expect(f.enable).not.toHaveBeenCalled();
  });
  it("never charges an existing fully paid legacy booking", async () => {
    f.rows = [{ ...b, status: "paid", payment_version: 1 }, null];
    f.rpcs = [true];
    const s = service();
    await advancePrivateAttendance(
      room,
      [trainer, member],
      s as unknown as RoomServiceClient,
    );
    expect(f.enable).toHaveBeenCalledOnce();
    expect(f.create).not.toHaveBeenCalled();
  });
  it("creates a stable balance intent after verified presence and keeps SCA locked", async () => {
    f.rows = [
      b,
      { customer_id: "cus_test", payment_method_id: "pm_test" },
      null,
    ];
    f.rpcs = [
      true,
      true,
      [
        {
          booking_id: b.checkout_id,
          operation_key: "balance:cs_deposit",
          intent_id: null,
          created_at: new Date().toISOString(),
        },
      ],
    ];
    f.create.mockResolvedValue({ id: "pi_balance", status: "requires_action" });
    const s = service();
    await advancePrivateAttendance(
      room,
      [trainer, member],
      s as unknown as RoomServiceClient,
    );
    expect(f.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 7500,
        confirm: true,
        off_session: true,
      }),
      { idempotencyKey: "balance:cs_deposit" },
    );
    expect(f.enable).not.toHaveBeenCalled();
    expect(f.calls).toContain("record_private_both_present");
  });
  it("retrieves the existing intent after a retry instead of creating another", async () => {
    f.rows = [
      b,
      { customer_id: "cus_test", payment_method_id: "pm_test" },
      null,
    ];
    f.rpcs = [
      true,
      true,
      [
        {
          booking_id: b.checkout_id,
          operation_key: "balance:cs_deposit",
          intent_id: "pi_balance",
        },
      ],
    ];
    f.retrieve.mockResolvedValue({
      id: "pi_balance",
      status: "requires_action",
    });
    const s = service();
    await advancePrivateAttendance(
      room,
      [trainer, member],
      s as unknown as RoomServiceClient,
    );
    expect(f.retrieve).toHaveBeenCalledWith("pi_balance");
    expect(f.create).not.toHaveBeenCalled();
    expect(f.enable).not.toHaveBeenCalled();
  });
  it("fails closed on an ambiguous creation beyond Stripe idempotency retention", async () => {
    f.rows = [b, { customer_id: "cus_test", payment_method_id: "pm_test" }];
    f.rpcs = [
      true,
      true,
      [
        {
          booking_id: b.checkout_id,
          operation_key: "balance:cs_deposit",
          intent_id: null,
          created_at: new Date(Date.now() - 24 * 3600000).toISOString(),
        },
      ],
    ];
    await expect(
      advancePrivateAttendance(
        room,
        [trainer, member],
        service() as unknown as RoomServiceClient,
      ),
    ).rejects.toThrow("reconciliation");
    expect(f.create).not.toHaveBeenCalled();
  });
});
