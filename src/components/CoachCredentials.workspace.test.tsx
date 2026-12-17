// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CertManager } from "./CoachCredentials";

const api = vi.hoisted(() => ({ owner: "trainer-a", read: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => api.owner }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ s: { name: "Synthetic" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let owner: string;
      const builder = {
        select: () => builder,
        eq: (_field: string, value: string) => { owner = value; return builder; },
        order: () => builder,
        abortSignal: (signal: AbortSignal) => api.read(owner, signal),
      };
      return builder;
    },
  },
}));
afterEach(() => { cleanup(); api.owner = "trainer-a"; vi.resetAllMocks(); });

it("waits for the credential list and retries failed reads without implying the current status", async () => {
  let finish!: (result: unknown) => void;
  api.read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValue({ data: [], error: null });
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><CertManager /></QueryClientProvider>);
  expect(screen.getByRole("status")).toHaveTextContent("Loading your credentials");
  expect(screen.queryByText(/verification required|No credentials submitted/)).not.toBeInTheDocument();
  await act(async () => finish({ data: null, error: new Error("Synthetic read failure") }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your credentials");
  expect(screen.queryByRole("button", { name: "Submit credential" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry your credentials" }));
  expect(await screen.findByText("No credentials submitted yet.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Submit credential" })).toBeDisabled();
});

it("aborts the prior account's pending credential request on an account switch", async () => {
  let started!: AbortSignal;
  api.read.mockImplementation((owner: string, signal: AbortSignal) => {
    if (owner === "trainer-a") {
      started = signal;
      return new Promise(() => {});
    }
    return Promise.resolve({ data: [], error: null });
  });
  const client = new QueryClient();
  const renderTree = () => <QueryClientProvider client={client}><CertManager /></QueryClientProvider>;
  const view = render(renderTree());
  expect(await screen.findByRole("status")).toBeVisible();
  api.owner = "trainer-b";
  view.rerender(renderTree());
  expect(started.aborted).toBe(true);
  expect(await screen.findByText("No credentials submitted yet.")).toBeVisible();
  expect(api.read).toHaveBeenLastCalledWith("trainer-b", expect.any(AbortSignal));
});
