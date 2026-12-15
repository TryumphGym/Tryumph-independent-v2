import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FounderHQ } from "./FounderHQ";

const fixture = vi.hoisted(() => ({ snapshot: vi.fn() }));
vi.mock("@/lib/founder-hq.functions", () => ({ getFounderHQSnapshot: fixture.snapshot }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("cancels stale founder overview reads and retries only for the active owner", async () => {
  let rejectOld!: (error: Error) => void;
  fixture.snapshot.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; }))
    .mockRejectedValue(new Error("unavailable"));
  const client = new QueryClient();
  const view = (owner: string) => <QueryClientProvider client={client}><FounderHQ owner={owner} /></QueryClientProvider>;
  const mounted = render(view("owner-a"));
  await waitFor(() => expect(fixture.snapshot).toHaveBeenCalledTimes(1));
  const initial = fixture.snapshot.mock.calls[0]![0];
  expect(initial.data).toEqual({ owner: "owner-a" });
  expect(screen.getByRole("status")).toHaveTextContent("Checking your operational queues");
  mounted.rerender(view("owner-b"));
  expect(initial.signal.aborted).toBe(true);
  await act(async () => rejectOld(new Error("Old account details")));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the owner overview.");
  expect(screen.queryByText("Old account details")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry overview" }));
  await waitFor(() => expect(fixture.snapshot).toHaveBeenCalledTimes(3));
  expect(fixture.snapshot.mock.calls.slice(1).map(([request]) => request.data))
    .toEqual([{ owner: "owner-b" }, { owner: "owner-b" }]);
});
