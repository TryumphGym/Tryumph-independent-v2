import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountDeletionRequest } from "./AccountDeletionRequest";

const fixture = vi.hoisted(() => ({ read: vi.fn(), submit: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args: Record<string, unknown>) => name === "account_deletion_receipt"
      ? { abortSignal: () => fixture.read(args) }
      : fixture.submit(args),
  },
}));
const caseReceipt = { case_id: "synthetic-case", review_state: "reviewing" };

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function mount() {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><AccountDeletionRequest accountId="first" /></QueryClientProvider>);
  screen.getByText("Account deletion", { exact: true }).closest("details")!.open = true;
}
async function submit() {
  fireEvent.change(await screen.findByLabelText("Type DELETE to confirm your request"), { target: { value: "DELETE" } });
  fireEvent.click(screen.getByRole("button", { name: "Request account deletion" }));
}

it("rechecks the receipt after a lost write response and suppresses another submission when it finds a case", async () => {
  fixture.read.mockResolvedValueOnce({ data: [], error: null })
    .mockResolvedValueOnce({ data: [caseReceipt], error: null });
  fixture.submit.mockRejectedValue(new Error("response lost"));
  mount();
  await submit();
  expect(await screen.findByText("Your deletion request is being reviewed.")).toBeVisible();
  expect(screen.getByText("Case synthetic-case")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Request account deletion" })).not.toBeInTheDocument();
  expect(fixture.submit).toHaveBeenCalledExactlyOnceWith({ p_account: "first", p_confirmation: "DELETE" });
});

it("shows a confirmed submission and lets the member recover an unavailable receipt", async () => {
  fixture.read.mockResolvedValueOnce({ data: [], error: null })
    .mockResolvedValueOnce({ data: null, error: new Error("unavailable") })
    .mockResolvedValueOnce({ data: [caseReceipt], error: null });
  fixture.submit.mockResolvedValue({ data: "2026-12-01", error: null });
  mount();
  await submit();
  expect(await screen.findByText("Your deletion request was received.")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Retry status check" }));
  expect(await screen.findByText("Your deletion request is being reviewed.")).toBeVisible();
  expect(fixture.submit).toHaveBeenCalledTimes(1);
});
