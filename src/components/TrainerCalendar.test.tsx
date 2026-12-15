import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrainerCalendar } from "./TrainerCalendar";

const mock = vi.hoisted(() => ({ read: vi.fn(), insert: vi.fn(), delete: vi.fn(), identity: vi.fn(), extra: vi.fn() }));
vi.mock("./SessionJoin", () => ({ SessionJoinButton: () => <button>Join fixture</button> }));
vi.mock("@/lib/store", () => ({
  useStore: () => ({
    s: { name: "Trainer", extra: { trainer: { blocks: [
      { id: "old", date: "2027-01-25", kind: "personal", time: "07:00", label: "Unconfirmed profile block" },
    ] } } },
    setExtra: mock.extra,
    uid: () => "new-block",
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: mock.identity },
    from: () => {
      const del = { eq: (...args: unknown[]) => { mock.delete(...args); return del; },
        then: (cb: (value: unknown) => void) => cb({ error: null }) };
      const select = { eq: () => select, gte: () => select, lt: () => select,
        order: () => select, abortSignal: mock.read };
      return { select: () => select, insert: mock.insert, delete: () => del };
    },
  },
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.identity.mockResolvedValue({ data: { user: { id: "trainer-a" } }, error: null });
});
afterEach(cleanup);
function display() {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}><TrainerCalendar owner="trainer-a" /></QueryClientProvider>);
}

it("does not replay profile blocks and distinguishes an unavailable read from an empty calendar", async () => {
  mock.read.mockResolvedValueOnce({ data: null, error: { code: "offline" } }).mockResolvedValue({ data: [], error: null });
  display();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load trainer availability");
  expect(screen.queryByText("No events or personal blocks this month.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry calendar" }));
  expect(await screen.findByText("No events or personal blocks this month.")).toBeVisible();
  expect(mock.insert).not.toHaveBeenCalled();
  expect(mock.extra).not.toHaveBeenCalled();
});

it("reports rejected saves truthfully and removes only confirmed personal blocks", async () => {
  mock.read.mockResolvedValue({ data: [
    { day: "2027-01-25", time: "07:00", source: "booked" },
    { day: "2027-01-25", time: "09:00", source: "personal" },
  ], error: null });
  mock.insert.mockResolvedValue({ error: { code: "23505" } });
  display();
  await screen.findByRole("button", { name: "Join fixture" });
  expect(screen.queryByText("Unconfirmed profile block")).toBeNull();
  fireEvent.change(screen.getByLabelText("Date to block"), { target: { value: "2027-01-25" } });
  fireEvent.click(screen.getByRole("button", { name: "Block time" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already blocked or reserved");
  expect(mock.extra).not.toHaveBeenCalled();
  const remove = screen.getByRole("button", { name: "Remove block for 2027-01-25 at 09:00" });
  await waitFor(() => expect(remove).toBeEnabled());
  fireEvent.click(remove);
  expect(await screen.findByText("Personal block removed.")).toBeVisible();
  expect(mock.delete.mock.calls).toEqual([["trainer_id", "trainer-a"], ["source", "personal"], ["day", "2027-01-25"], ["time", "09:00"]]);
});

it("denies writes if an account switched after loading the calendar", async () => {
  mock.read.mockResolvedValue({ data: [], error: null });
  mock.identity.mockResolvedValue({ data: { user: { id: "trainer-b" } }, error: null });
  display();
  await screen.findByText("No events or personal blocks this month.");
  fireEvent.change(screen.getByLabelText("Date to block"), { target: { value: "2027-01-25" } });
  fireEvent.click(screen.getByRole("button", { name: "Block time" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Your account changed");
  expect(mock.insert).not.toHaveBeenCalled();
});
