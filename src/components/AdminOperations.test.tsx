import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminOperations } from "./AdminOperations";

const fixture = vi.hoisted(() => ({ operations: vi.fn(), dispatch: vi.fn(), transfers: vi.fn() }));
vi.mock("@/lib/admin-operations.functions", () => ({ getOperations: fixture.operations }));
vi.mock("@/lib/session-management.functions", () => ({ retryPendingRefunds: fixture.dispatch }));

vi.mock("@/lib/payouts.functions", () => ({ payOutPending: fixture.transfers }));

const empty = { transfersPaused: true, refunds: [], earnings: [], balances: [], shutdowns: [], disputes: [] };
beforeEach(() => vi.resetAllMocks());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function view(owner: string) {
  const client = new QueryClient();
  const component = (current: string) => <QueryClientProvider client={client}><AdminOperations owner={current} /></QueryClientProvider>;
  const result = render(component(owner));
  return { changeOwner: (current: string) => result.rerender(component(current)) };
}

it("shows loading, recoverable read errors and real empty results while withholding paused refund dispatch", async () => {
  fixture.operations.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ...empty, refundsPaused: true });
  view("admin-a");
  expect(screen.getByRole("status")).toHaveTextContent("Loading operational records");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load payment operations");
  expect(screen.queryByText("No refund requests.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry operations read" }));
  expect(await screen.findByText("No refund requests.")).toBeVisible();
  expect(screen.getByText("No private rooms waiting to close.")).toBeVisible();
  expect(screen.getByText("Refund dispatch is paused. Queued jobs are retained.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Retry queued refunds" })).toBeNull();
  expect(fixture.dispatch).not.toHaveBeenCalled();
  expect(screen.getByText("Trainer transfers are paused in QA.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Process trainer transfers" })).toBeNull();
  expect(fixture.transfers).not.toHaveBeenCalled();
});

it("binds refund actions to the active admin and ignores another admin’s response", async () => {
  fixture.operations.mockResolvedValueOnce({ ...empty, refundsPaused: false })
    .mockResolvedValueOnce({ ...empty, refundsPaused: true });
  let finish!: (result: { completed: number; failed: number; paused: boolean }) => void;
  fixture.dispatch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { changeOwner } = view("admin-a");
  const dispatch = await screen.findByRole("button", { name: "Retry queued refunds" });
  fireEvent.click(dispatch);
  fireEvent.click(dispatch);
  expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith({ data: { owner: "admin-a" } });
  changeOwner("admin-b");
  await waitFor(() => expect(fixture.operations).toHaveBeenLastCalledWith({ data: { owner: "admin-b" } }));
  expect(await screen.findByText("Refund dispatch is paused. Queued jobs are retained.")).toBeVisible();
  await act(async () => finish({ completed: 1, failed: 0, paused: false }));
  expect(screen.queryByText(/1 refunds confirmed/)).toBeNull();
  expect(fixture.operations).toHaveBeenCalledTimes(2);
});

it("requires confirmation and uses the active admin for an available transfer action", async () => {
  fixture.operations.mockResolvedValue({ ...empty, refundsPaused: true, transfersPaused: false });
  fixture.transfers.mockResolvedValue({ paid: 1, reversed: 0, waiting: 2 });
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  view("admin-a");
  const button = await screen.findByRole("button", { name: "Process trainer transfers" });
  fireEvent.click(button);
  expect(fixture.transfers).not.toHaveBeenCalled();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(fixture.transfers).toHaveBeenCalledExactlyOnceWith({ data: { owner: "admin-a" } });
  expect(await screen.findByText("1 transfers confirmed. 0 reversals confirmed. 2 operations waiting.")).toBeVisible();
});
