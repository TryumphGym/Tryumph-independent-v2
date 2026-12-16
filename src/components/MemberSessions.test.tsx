import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemberSessions } from "./MemberSessions";

const fixture = vi.hoisted(() => ({
  owner: "first",
  bookings: vi.fn(),
  requests: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/lib/community", () => ({ useUserId: () => fixture.owner }));
vi.mock("./SessionJoin", () => ({ SessionJoinButton: () => <button>Open room</button> }));
vi.mock("@/lib/session-management.functions", () => ({ cancelPrivateSession: fixture.cancel }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: fixture.getUser },
    rpc: fixture.rpc,
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          order: () => ({
            abortSignal: (signal: AbortSignal) =>
              (table === "private_session_access" ? fixture.bookings : fixture.requests)(column, value, signal),
          }),
        }),
      }),
    }),
  },
}));

const session = {
  checkout_id: "fixture-session",
  trainer_id: "trainer",
  member_id: "first",
  day: "2026-12-01",
  time: "10:00",
  starts_at: "2026-12-01T16:00:00Z",
  status: "paid",
  payment_version: 2,
  both_present_at: "2026-12-01T16:00:00Z",
};
function mount(trainer = false) {
  const client = new QueryClient();
  const view = () => <QueryClientProvider client={client}><MemberSessions trainer={trainer} /></QueryClientProvider>;
  const rendered = render(view());
  return () => rendered.rerender(view());
}
beforeEach(() => {
  vi.resetAllMocks();
  fixture.owner = "first";
  fixture.requests.mockResolvedValue({ data: [], error: null });
});
afterEach(cleanup);

it("keeps the empty state and booking controls hidden until both reads succeed", async () => {
  fixture.bookings.mockResolvedValue({ data: [session], error: null });
  fixture.requests.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  mount();
  expect(screen.getByRole("status")).toHaveTextContent("Loading private sessions");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load private sessions");
  expect(screen.queryByText("No confirmed sessions yet.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open room" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry private sessions" }));
  expect(await screen.findByRole("button", { name: "Open room" })).toBeVisible();
  expect(fixture.bookings).toHaveBeenLastCalledWith("member_id", "first", expect.any(AbortSignal));
});

it("aborts old reads and clears prior sessions when the account changes", async () => {
  let respond!: (result: { data: (typeof session)[]; error: null }) => void;
  fixture.bookings.mockImplementationOnce(() => new Promise((resolve) => { respond = resolve; }))
    .mockResolvedValue({ data: [], error: null });
  const rerender = mount();
  await waitFor(() => expect(fixture.bookings).toHaveBeenCalledTimes(1));
  const priorSignal = fixture.bookings.mock.calls[0]![2] as AbortSignal;
  fixture.owner = "second";
  rerender();
  expect(priorSignal.aborted).toBe(true);
  await act(async () => respond({ data: [session], error: null }));
  expect(await screen.findByText("No confirmed sessions yet.")).toBeVisible();
  expect(screen.queryByText(/2026-12-01/)).not.toBeInTheDocument();
  expect(fixture.requests).not.toHaveBeenCalled();
});

it("blocks stale-account updates even when the previous account's booking is still visible", async () => {
  fixture.bookings.mockResolvedValue({ data: [session], error: null });
  fixture.getUser.mockResolvedValue({ data: { user: { id: "different" } }, error: null });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Cancel and request full refund" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Refresh the current session");
  expect(screen.getByRole("button", { name: "Cancel and request full refund" })).toBeDisabled();
  expect(fixture.cancel).not.toHaveBeenCalled();
  expect(fixture.rpc).not.toHaveBeenCalled();
});

it("offers delivery confirmation only to the member", async () => {
  fixture.owner = "trainer";
  fixture.bookings.mockResolvedValue({ data: [session], error: null });
  mount(true);
  expect(await screen.findByRole("button", { name: "Open room" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /Confirm session received/ })).not.toBeInTheDocument();
  expect(fixture.bookings).toHaveBeenLastCalledWith("trainer_id", "trainer", expect.any(AbortSignal));
});
