import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClassManager } from "./ClassManager";

const mocks = vi.hoisted(() => ({
  owner: "95ca0000-0000-4000-8000-000000000001",
  read: vi.fn(),
  registrations: vi.fn(),
  manage: vi.fn(),
}));
vi.mock("@/lib/community", () => ({ useUserId: () => mocks.owner }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: mocks.owner } }, error: null }) },
    from: () => ({ select: () => ({ eq: (_column: string, owner: string) => ({
      order: () => ({ abortSignal: () => mocks.read(owner) }),
    }) }) }),
  },
}));
vi.mock("@/lib/session-management.functions", () => ({
  listClassRegistrations: mocks.registrations,
  manageClass: mocks.manage,
}));

const firstOwner = "95ca0000-0000-4000-8000-000000000001";
const nextOwner = "95ca0000-0000-4000-8000-000000000002";
const sessionId = "95ca0000-0000-4000-8000-000000000003";
const classRow = {
  id: sessionId, trainer_id: firstOwner, starts_at: "2027-01-02T12:00:00Z",
  status: "scheduled", price_cents: 500, session_type: "scheduled", seat_capacity: null,
  title: "First trainer class", description: "", recording_enabled: false,
};

beforeEach(() => {
  mocks.owner = firstOwner;
  mocks.read.mockReset();
  mocks.registrations.mockReset();
  mocks.manage.mockReset();
});
afterEach(cleanup);

it("distinguishes a class read failure from a confirmed empty schedule", async () => {
  mocks.read.mockResolvedValueOnce({ data: null, error: new Error("offline") })
    .mockResolvedValue({ data: [], error: null });
  render(<ClassManager />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading your live classes");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your live classes");
  expect(screen.queryByText("No scheduled classes yet.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry classes" }));
  expect(await screen.findByText("No scheduled classes yet.")).toBeInTheDocument();
});

it("retries registrations with the current owner and clears them on identity change", async () => {
  mocks.read.mockResolvedValueOnce({ data: [classRow], error: null })
    .mockResolvedValue({ data: [], error: null });
  mocks.registrations.mockRejectedValueOnce(new Error("temporary outage"))
    .mockResolvedValueOnce([{ id: "member", name: "Private registration", status: "paid", attended: true }]);
  const rendered = render(<ClassManager />);
  fireEvent.click(await screen.findByRole("button", { name: "View registrations" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load registrations");
  fireEvent.click(screen.getByRole("button", { name: "Retry registrations" }));
  expect(await screen.findByText(/Private registration/)).toBeInTheDocument();
  expect(mocks.registrations).toHaveBeenLastCalledWith({ data: { sessionId, owner: firstOwner } });
  mocks.owner = nextOwner;
  rendered.rerender(<ClassManager />);
  expect(screen.queryByText(/Private registration/)).not.toBeInTheDocument();
  await waitFor(() => expect(mocks.read).toHaveBeenLastCalledWith(nextOwner));
  expect(mocks.manage).not.toHaveBeenCalled();
});
