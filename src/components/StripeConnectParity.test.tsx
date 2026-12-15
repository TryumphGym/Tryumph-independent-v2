import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StripeConnectParity } from "./StripeConnectParity";

const mock = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/stripe-connect-parity.functions", () => ({ getStripeConnectParity: mock.read }));
afterEach(() => { cleanup(); mock.read.mockReset(); });

it("opens the read-only report on demand and keeps unobserved accounts distinct from restricted accounts", async () => {
  mock.read.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([
    { snapshot_payout_ready: true, candidate_state: "unobserved", trainer_count: 1, last_observed_at: null },
    { snapshot_payout_ready: false, candidate_state: "restricted", trainer_count: 2, last_observed_at: "2026-12-14T19:00:00Z" },
  ]);
  render(<QueryClientProvider client={new QueryClient()}><StripeConnectParity owner="owner" /></QueryClientProvider>);
  expect(mock.read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Stripe Accounts v2 parity"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load Connect parity");
  fireEvent.click(screen.getByRole("button", { name: "Retry parity read" }));
  expect(await screen.findByText("1 trainer · No observation")).toBeVisible();
  expect(screen.getByText("2 trainers · Restricted")).toBeVisible();
  expect(mock.read).toHaveBeenCalledWith({ data: { owner: "owner" }, signal: expect.any(AbortSignal) });
});
