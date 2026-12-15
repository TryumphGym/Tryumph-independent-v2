import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrivatePaymentGate } from "./PrivatePaymentGate";

const mock = vi.hoisted(() => ({ status: vi.fn(), load: vi.fn(), confirm: vi.fn() }));
vi.mock("@/lib/private-payments.functions", () => ({ getPrivatePaymentState: mock.status }));
vi.mock("@stripe/stripe-js", () => ({ loadStripe: mock.load }));

const room = "fixture-private-room";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VITE_STRIPE_PUBLISHABLE_KEY", "test-browser-fixture");
  mock.status.mockResolvedValue({ status: "balance_pending", clientSecret: "mock-intent-token" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it("does not confirm the saved card if the member selected a replacement form that has not loaded", async () => {
  let load!: (client: unknown) => void;
  mock.load.mockReturnValue(new Promise((resolve) => { load = resolve; }));
  render(<PrivatePaymentGate owner="member-a" room={room} />);
  fireEvent.click(await screen.findByRole("button", { name: "Use another card" }));
  const confirm = screen.getByRole("button", { name: "Confirm remaining balance" });
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(mock.confirm).not.toHaveBeenCalled();
  const card = { mount: vi.fn(), destroy: vi.fn() };
  mock.confirm.mockResolvedValue({});
  await act(async () => load({ confirmCardPayment: mock.confirm, elements: () => ({ create: () => card }) }));
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(mock.confirm).toHaveBeenCalledExactlyOnceWith("mock-intent-token", { payment_method: { card } });
});

it("does not confirm a previous member's balance after the Stripe client finishes loading", async () => {
  let load!: (client: unknown) => void;
  mock.load.mockReturnValue(new Promise((resolve) => { load = resolve; }));
  mock.status.mockResolvedValueOnce({ status: "balance_pending", clientSecret: "only-member-a" })
    .mockResolvedValueOnce({ status: "paid", clientSecret: null });
  const view = render(<PrivatePaymentGate owner="member-a" room={room} />);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm remaining balance" }));
  await waitFor(() => expect(mock.load).toHaveBeenCalledOnce());
  view.rerender(<PrivatePaymentGate owner="member-b" room={room} />);
  expect(await screen.findByText("Payment confirmed. Your session is ready.")).toBeVisible();
  await act(async () => load({ confirmCardPayment: mock.confirm }));
  expect(mock.confirm).not.toHaveBeenCalled();
  expect(mock.status.mock.calls).toEqual([[{ data: { owner: "member-a", room } }], [{ data: { owner: "member-b", room } }]]);
  expect(screen.queryByRole("button", { name: "Confirm remaining balance" })).toBeNull();
});
