import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReminderWatcher } from "./ReminderWatcher";

const f = vi.hoisted(() => ({
  actor: "account-a", stored: "account-a", rpc: vi.fn(), toast: vi.fn(),
}));
vi.mock("@/lib/store", () => ({
  useStore: () => ({ s: { signedIn: true, accountId: f.stored, extra: { joinedTrybes: [] } } }),
}));
vi.mock("@/lib/community", () => ({ useUserId: () => f.actor }));
vi.mock("sonner", () => ({ toast: f.toast }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_key: string, owner: string) => ({
          maybeSingle: async () => ({ data: { session_updates: owner === "account-a" } }),
        }),
      }),
    }),
    rpc: f.rpc,
  },
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  localStorage.clear();
});

it("uses the owning account and opt-outs and tolerates corrupt device reminder history", async () => {
  localStorage.setItem("tryumph-fired:account-a", "invalid JSON");
  f.rpc.mockReturnValue({ abortSignal: async () => ({
    data: [{ id: "class", title: "Reserved class", starts_at: new Date(Date.now()+9*60_000).toISOString() }],
  }) });
  const client = new QueryClient();
  const tree = () => <QueryClientProvider client={client}><ReminderWatcher /></QueryClientProvider>;
  const view = render(tree());
  await waitFor(() => expect(f.toast).toHaveBeenCalledWith(expect.stringContaining("Reserved class")));
  expect(f.rpc).toHaveBeenCalledWith("my_live_reminder_classes", { p_owner: "account-a" });
  f.actor = "account-b";
  view.rerender(tree());
  f.stored = "account-b";
  view.rerender(tree());
  await waitFor(() => expect(client.getQueryState(["live-reminder-classes","account-b"])?.fetchStatus).toBe("idle"));
  expect(f.rpc).toHaveBeenCalledTimes(1);
  expect(f.toast).toHaveBeenCalledTimes(1);
});
